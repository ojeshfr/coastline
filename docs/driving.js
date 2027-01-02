// Coastline — deterministic vehicle dynamics, SI units throughout. The
// renderer cannot alter steering, speed, road limits or the simulation clock.
import {roadX,roadSlope,roadY,roadGrade,roadPitch,roadRoll} from './road.js';
import {
 FIRST_OVERLOOK_ZONE,OVERLOOK_OBSTACLES,OFFROAD_LIMITS,
 isInOverlookSpan,isInOverlookZone,lookoutWeight,cliffEdge,
 sampleFreeRoamSurface,sampleSurfaceHeightAtOffset,sampleGroundHeight,
 sampleGroundNormalAndSlope,checkOverlookObstacles,queryDrivability,overlookZoneAt,overlookObstacleSides
} from './offroad-surface.js';
import {inTownWindow,onTownBranch,townMoveApplies,resolveTownMove,updateTownRoute,townNavRoute as baseTownNavRoute,townRouteTangent} from './town-branch-physics.js';
import {inRidgeSpurWindow,onRidgeSpur,ridgeSpurMoveApplies,resolveRidgeSpurMove,updateRidgeSpurRoute,ridgeSpurNavActive,ridgeSpurRouteTangent,RIDGE_SPUR_DISPLAY} from './ridge-spur-physics.js';
import {inStonegateWindow,onStonegate,stonegateFootprintPaved,stonegateMoveApplies,resolveStonegateMove,updateStonegateRoute,stonegateNavActive,connectedStonegateRoadTangent,STONEGATE_DISPLAY} from './stonegate-physics.js';
export function townNavRoute(sim){return stonegateNavActive(sim)?STONEGATE_DISPLAY:ridgeSpurNavActive(sim)?RIDGE_SPUR_DISPLAY:baseTownNavRoute(sim);}
export {updateStonegateRoute};
export {FIRST_OVERLOOK_ZONE,OVERLOOK_OBSTACLES,OFFROAD_LIMITS,queryDrivability,sampleGroundHeight};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,k)=>a+(b-a)*k;
const ease=(rate,dt)=>1-Math.exp(-rate*dt);
const finite=(n,fallback=0)=>Number.isFinite(n)?n:fallback;
const G=9.80665,ROAD_EDGE=6.62,MAX_STEP=.1;

// Fictional vehicle class calibrations, not any manufacturer's test data.
// Traction: wheel-force/mass cap (m/s²); power: usable wheel-power/mass (W/kg).
// Rolling plus speed-squared aero resistance is calibrated so maximum power
// equals resistance at each garage model's published *in-game* top speed.
// Combined brake+drag deceleration is limited to the stated tyre grip budget.
const PROFILES=Object.freeze({
 gt:   Object.freeze({traction:6.50,power:143,rolling:.14,brakeG:.94}),
 apex: Object.freeze({traction:11.8,power:405,rolling:.135,brakeG:1.16}),
 sedan:Object.freeze({traction:7.30,power:180,rolling:.15,brakeG:1.02}),
 suv:  Object.freeze({traction:5.95,power:126,rolling:.17,brakeG:.95}),
 porsche:Object.freeze({traction:10.6,power:344,rolling:.14,brakeG:1.12}),
});
const DEFAULT=Object.freeze({traction:4.8,power:95,rolling:.15,brakeG:.87});
const profileFor=car=>PROFILES[car?.id]||DEFAULT;
const maxFor=car=>Math.max(1,finite(car?.maxSpeed,180)/3.6);
const realSurface=surface=>!!surface&&surface.enabled!==false;
const unit=x=>clamp(finite(x),0,1);
const smooth=x=>{const t=unit(x);return t*t*(3-2*t);};

// Generic road-tyre friction calibration, not a hydroplaning model or a
// measured tyre brand. Wet asphalt reduces available friction smoothly,
// more at highway speeds; the power band itself is not artificially slowed.
export function wetGripFactor(speed,wetness=0){
 const w=unit(wetness);if(w===0)return 1;
 return 1-w*(.16+.12*smooth(Math.max(0,finite(speed))/42));
}
// Generic compacted-snow tyre calibration (~0.55–0.68 at snow = 0.92), not a
// physical tyre brand or real-world safety specification. Separate snow channel
// keeps dry/wet road calibration and telemetry untouched.
export function snowGripFactor(speed,snow=0){
 const s=unit(snow);if(s===0)return 1;
 return 1-s*(.36+.08*smooth(Math.max(0,finite(speed))/36));
}
function surfaceGripMultiplier(speed,wetness=0,snow=0){
 return wetGripFactor(speed,wetness)*snowGripFactor(speed,snow);
}

// Average the road shader's noisy edges over a tyre footprint. The 3.5 m
// lanes have two darker, swept paths 0.78 m either side of centre. No
// renderer samples or quality settings participate in the fixed step.
function wheelPack(x,z){
 const end=Math.min(z+570,-180-z);
 if(end<=0)return 0;
 const offset=Math.abs(x-roadX(z));
 const edge=9.5+5*smooth((offset-1.8)/5.1);
 const cover=smooth((end-edge)/27)*(1-smooth((offset-7.05)/.45));
 const rut=Math.abs(Math.abs(offset%3.5-1.75)-.78);
 const swept=(1-smooth((rut-.16)/.48))*(1-smooth((offset-6.45)/.57));
 return cover*(.19-.13*swept);
}
export function packedGripScale(x,z,heading,profile,snow,rain){
 if(!snow||z<=-573||z>=-177)return 1;
 const amount=smooth((snow-.12)/.60)*(1-smooth((rain-.02)/.16));
 if(!amount)return 1;
 const s=Math.sin(heading),c=Math.cos(heading),dx=c*profile.track*.5,dz=-s*profile.track*.5;
 const fx=x-s*profile.a,fz=z-c*profile.a,rx=x+s*profile.b,rz=z+c*profile.b;
 const front=wheelPack(fx-dx,fz-dz)+wheelPack(fx+dx,fz+dz);
 const rear=wheelPack(rx-dx,rz-dz)+wheelPack(rx+dx,rz+dz);
 return 1-amount*.5*(front*profile.b+rear*profile.a)/(profile.a+profile.b);
}
// Ground-track projection on the actual analytic longitudinal road slope.
// z decreases forward, so positive dy/dz means downhill in the forward
// direction. Gravity acts outside the tyre force budget.
export function gradeAlongAcceleration(grade,heading=0){
 const k=clamp(finite(grade),-.15,.15)*Math.cos(finite(heading));
 return G*k/Math.hypot(1,k);
}
function gradeSideAcceleration(grade,heading){
 return G*grade*Math.sin(heading)/(Math.hypot(1,grade)*Math.hypot(1,grade*Math.cos(heading)));
}
// Pair-of-tyres load sensitivity: each tyre carries a sublinear force
// increase with load. Transfer is a *fraction of total vehicle normal load*
// shifted from the inner to outer tyre of this axle; all coefficients are
// fictional class tuning, not production-car tire data.
export function axleLoadGripFactor(load,staticLoad,transfer){
 const f=clamp(finite(load,.5),.04,.96),ref=clamp(finite(staticLoad,.5),.04,.96)*.5;
 const d=clamp(Math.abs(finite(transfer)),0,f*.495),inner=f*.5-d,outer=f*.5+d;
 const exponent=.90;
 return clamp(ref*(Math.pow(inner/ref,exponent)+Math.pow(outer/ref,exponent))/f,.82,1.12);
}


function acceleration(profile,limit,v,gas,brake,gripScale=1,dragScale=1,driveline){
 const {traction,power,rolling,brakeG}=profile;
 // F = P/v in the power band; torque/traction limits dominate low speeds.
 // A gentle 0–18 km/h launch ramp avoids delivering peak force from rest.
 const launch=.92+.08*Math.min(v/5,1),
       gearForce=driveline?power*driveline.drivePerPower:Infinity,
       wheelForce=Math.min(traction*gripScale*launch,power/Math.max(1,v),gearForce);
 const pedal=gas*(1-brake), // Brake overrides opposing throttle at full input.
       drive=wheelForce*pedal;
 const k=Math.max(0,(power/limit-rolling)/(limit*limit));
 const drag=rolling*dragScale+k*v*v;
 // Close the throttle to reflect engine drag through the selected ratio.
 // The service brakes take over progressively. Full braking keeps its
 // existing tire-limited stop, regardless of the selected gear.
 const overrun=driveline?driveline.overrun*(1-smooth(gas/.25))*(1-brake):0;
 const engine=(.16+.004*v)*(1-pedal)+overrun;
 const tireBrake=G*brakeG*gripScale;
 return clamp(drive-drag-engine-tireBrake*brake,-tireBrake,traction*gripScale);
}

/** v and return value are m/s, dt in seconds, pedals in [0,1].
 * Midpoint integration keeps response consistent at the simulation's 60 Hz
 * and alternate 30/120 Hz test rates. A single tick is bounded to 100 ms. */
function speedCore(car,v,gas,brake,dt,wet=0,scale=1,gravity=0,dragScale=1,snow=0,driveline){
 const limit=maxFor(car),profile=profileFor(car),seconds=clamp(finite(dt),0,MAX_STEP);
 v=clamp(finite(v),0,limit);gas=unit(gas);brake=unit(brake);
 // Explicit automatic hill hold at standstill; no reverse or creeping
 // away after Reset. Once rolling, grade can accelerate a coast downhill.
 if(v===0&&gas===0&&gravity!==0)return 0;
 const a=acceleration(profile,limit,v,gas,brake,scale*surfaceGripMultiplier(v,wet,snow),dragScale,driveline)+gravity;
 const mid=clamp(v+a*seconds*.5,0,limit);
 return clamp(v+(acceleration(profile,limit,mid,gas,brake,scale*surfaceGripMultiplier(mid,wet,snow),dragScale,driveline)+gravity)*seconds,0,limit);
}
/** Optional surface test/telemetry conditions in the longitudinal-only API:
 * {wetness, snow, grade: dy/dz, heading, gradeGravity:true, shoulderGrip}. Existing
 * five-argument callers retain the original calibrated flat/dry dynamics. */
export function stepSpeed(car,v,gas,brake,dt,surface){
 if(!realSurface(surface))return speedCore(car,v,gas,brake,dt);
 const grade=clamp(finite(surface.grade),-.15,.15),scale=clamp(finite(surface.shoulderGrip,1),.55,1)/Math.hypot(1,grade);
 const gravity=surface.gradeGravity===true?gradeAlongAcceleration(grade,surface.heading):0;
 return speedCore(car,v,gas,brake,dt,unit(surface.wetness),scale,gravity,1,unit(surface.snow),surface.driveline);
}

// Nominal automatic gear ranges for HUD use; these do not control the physics
// or imply a simulated gearbox. All cars use nominal six forward gears.
export function gearForSpeed(car,v){
 const speed=clamp(finite(v),0,maxFor(car));if(speed<1/3.6)return 'N';
 const r=speed/maxFor(car);return r<.22?1:r<.37?2:r<.51?3:r<.65?4:r<.80?5:6;
}

/** The road is level across its width; pitch and roll align the car's local
 * Y axis with the tilted surface even when it is turning across the grade.
 * Call this at initial/reset poses as well as after simulation movement. Euler
 * order for vehicle children and contact shadows is YXZ. */
export function syncRoadPose(sim){
 const z=finite(sim.z),heading=finite(sim.heading,Math.atan(roadSlope(z)));
 if(sim.freeRoam===true){
  const x=finite(sim.x,roadX(z)+finite(sim.offset)),off=x-roadX(z);
  if(isInOverlookZone(off,z)&&off<-OFFROAD_LIMITS.roadEdge){
   const surf=sampleFreeRoamSurface(off,z),ns=sampleGroundNormalAndSlope(x,z);
   const nLen=Math.hypot(ns.gx,1,ns.gz)||1;
   sim.y=surf.y;sim.roadGrade=ns.gz;
   sim.roadPitch=Math.atan(-ns.gx*Math.sin(heading)-ns.gz*Math.cos(heading));
   sim.roadRoll=Math.asin(clamp((ns.gx*Math.cos(heading)-ns.gz*Math.sin(heading))/nLen,-.99,.99));
   sim.offroad=true;sim.offroadZone=overlookZoneAt(z).id;sim.surfaceType=surf.surfaceType;
   sim.terrainSlope=ns.slope;sim.surfaceGripFactor=surf.grip;sim.surfaceDragFactor=surf.rollingDrag;
   return sim;
  }
  sim.offroad=false;sim.offroadZone=null;sim.surfaceType='asphalt';
  sim.terrainSlope=Math.abs(roadGrade(z));sim.surfaceGripFactor=1;sim.surfaceDragFactor=1;
 }
 sim.y=roadY(z);sim.roadGrade=roadGrade(z);
 sim.roadPitch=roadPitch(z,heading);sim.roadRoll=roadRoll(z,heading);
 return sim;
}

// Solve true three-dimensional displacement for a requested lane offset.
// Both scenery derivatives enter the tangent estimate and exact chord root.
// Curves, grades and lateral movement share the same physical metres budget
// (e.g. 100 km/h = 27.777... m/s even on a hill). Engine/braking calibration
// remains level-based for the legacy contract; an explicit environment uses
// projected terrain gravity in the optional surface-coupled model.

function advanceAlongRoad(x,z,offset,travel){
 if(travel<1e-9)return z;
 const q=roadX(z)+offset-x,s=roadSlope(z),g=roadGrade(z),y=roadY(z),den=1+s*s+g*g;
 const disc=Math.max(0,den*travel*travel-q*q);
 let next=z+Math.min(0,(-s*q-Math.sqrt(disc))/den);
 for(let i=0;i<2;i++){
  const dx=roadX(next)+offset-x,dz=next-z,dy=roadY(next)-y;
  const deriv=2*(dx*roadSlope(next)+dz+dy*roadGrade(next));
  if(Math.abs(deriv)>1e-9)next=clamp(next-(dx*dx+dy*dy+dz*dz-travel*travel)/deriv,z-travel,z);
 }
 return next;
}

// In manual mode the requested heading fixes the horizontal direction. Solve
// its horizontal travel length given the vertical component along the road,
// rather than treating velocity as horizontal before tacking on elevation.
function manualRun(z,cosHeading,travel){
 if(travel<1e-9)return 0;
 const y=roadY(z),g=roadGrade(z);
 let run=travel/Math.hypot(1,g*cosHeading);
 for(let i=0;i<2;i++){
  const next=z-cosHeading*run,dy=roadY(next)-y;
  const deriv=2*(run-dy*roadGrade(next)*cosHeading);
  if(Math.abs(deriv)>1e-9)run=clamp(run-(run*run+dy*dy-travel*travel)/deriv,0,travel);
 }
 return run;
}


// Original optional Sport/Drift model. A nonlinear front/rear bicycle model
// shares ground-speed and SI displacement with the verified highway driver.
// Fictional axle/load/inertia parameters are for playability, not OEM data.
const SPORT=Object.freeze({
 gt:Object.freeze({a:1.25,b:1.44,mu:1.04,rearDrive:.90,powerSlide:1,cf:42,cr:44,inertia:1.54,cg:.46,track:1.63,rollFront:.53,brakeFront:.66,relaxFront:.31,relaxRear:.30,halfW:.955,halfL:2.31}),
 apex:Object.freeze({a:1.44,b:1.24,mu:1.22,rearDrive:.84,powerSlide:.93,cf:47,cr:59,inertia:1.47,cg:.40,track:1.72,rollFront:.48,brakeFront:.62,relaxFront:.27,relaxRear:.27,halfW:1.00,halfL:2.27}),
 sedan:Object.freeze({a:1.20,b:1.57,mu:1.06,rearDrive:.30,powerSlide:.12,cf:39,cr:45,inertia:1.73,cg:.50,track:1.55,rollFront:.59,brakeFront:.68,relaxFront:.36,relaxRear:.38,halfW:.915,halfL:2.32}),
 suv:Object.freeze({a:1.22,b:1.54,mu:.98,rearDrive:.52,powerSlide:.28,cf:35,cr:40,inertia:2.04,cg:.65,track:1.61,rollFront:.57,brakeFront:.65,relaxFront:.42,relaxRear:.47,halfW:.97,halfL:2.29}),
 porsche:Object.freeze({a:1.40,b:1.05,mu:1.16,rearDrive:.68,powerSlide:.72,cf:45,cr:53,inertia:1.37,cg:.43,track:1.59,rollFront:.50,brakeFront:.62,relaxFront:.28,relaxRear:.29,halfW:.95,halfL:2.27}),
});
const SPORT_STEP=1/120, SPORT_TRACK_LIMIT=.96, SPORT_SLIP_LIMIT=.96;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const smooth01=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
const angleMix=(a,b,t)=>a+wrap(b-a)*t;
const slipForce=(alpha,capGrip,stiffness,loss)=>{
 if(capGrip<1e-8)return 0;
 const sliding=1-loss*smooth01((Math.abs(alpha)-.13)/.60);
 return capGrip*Math.tanh(stiffness*alpha/capGrip)*sliding;
};
const combinedFactor=use=>Math.sqrt(Math.max(.10,1-Math.min(.96,Math.abs(use))**2));
const sportFootprint=(profile,heading,slope)=>{
 const c=Math.cos(heading),s=Math.sin(heading);
 return Math.abs(c+slope*s)*profile.halfW+Math.abs(-s+slope*c)*profile.halfL;
};

// Surface telemetry is read-only to rendering/HUD. A reset clears the
// transient tyre forces and no optional-mode state leaks to old callers.
export function resetSurfaceState(sim){
 sim.surfaceActive=false;sim.surfaceWetness=0;sim.wetGrip=1;sim.surfaceGrip=1;
 sim.gradeAcceleration=0;sim.gradeLateralAcceleration=0;
 sim.frontLoad=.5;sim.rearLoad=.5;sim.lateralLoadTransfer=0;
 sim.frontLoadGrip=1;sim.rearLoadGrip=1;sim.tyreLongG=0;sim.tyreLateralG=0;
 sim.tyreUtilization=0;sim._surfaceFrontForce=0;sim._surfaceRearForce=0;sim._surfaceLatG=0;
 return sim;
}
function recordSurface(sim,wetness,wet,scale,gravity,sideGravity,frontLoad,lateralTransfer,frontFactor,rearFactor,longA,lateralA,grip){
 sim.surfaceActive=true;sim.surfaceWetness=wetness;sim.wetGrip=wet;sim.surfaceGrip=scale;
 sim.gradeAcceleration=gravity;sim.gradeLateralAcceleration=sideGravity;
 sim.frontLoad=frontLoad;sim.rearLoad=1-frontLoad;sim.lateralLoadTransfer=lateralTransfer;
 sim.frontLoadGrip=frontFactor;sim.rearLoadGrip=rearFactor;
 sim.tyreLongG=longA/G;sim.tyreLateralG=lateralA/G;
 sim.tyreUtilization=Math.hypot(longA,lateralA)/Math.max(.001,grip);
 sim._surfaceLatG=sim.tyreLateralG;
}
/** Clear optional drift state on reset, garage selection and mode changes.
 * `heading` is body yaw; `velocityHeading` is the actual horizontal ground
 * velocity direction. Positive slipAngle and positive driftYawRate signify
 * rightward velocity relative to the body, and rightward yaw respectively. */
export function resetDriftState(sim){
 clearImpactMotion(sim);
 if(sim.freeRoam)clearFreeRoam(sim);
 else {if(sim.ridgeSpurRoute)delete sim.ridgeSpurRoute;if(sim.stonegateRoute)delete sim.stonegateRoute;}
 resetSlide(sim);
 sim.driftActive=false;sim.drifting=false;sim.spinRecovery=false;
 sim.velocityHeading=finite(sim.heading,Math.atan(roadSlope(finite(sim.z))));
 sim.slipAngle=0;sim.driftYawRate=0;sim.frontSlip=0;sim.rearSlip=0;
 sim.driftLateralG=0;sim.driftGrip=1;sim.frontGrip=1;sim.rearGrip=1;sim.powerSlip=0;sim.handbrake=0;sim.wheelSteer=0;sim.driftTravelBudget=0;
 sim._sportVehicle=null;sim._sportX=finite(sim.x);sim._sportZ=finite(sim.z);
 if(sim.surfaceActive===true)resetSurfaceState(sim);
 return sim;
}

function sportSubstep(sim,car,profile,gas,brake,steer,hand,h,surface){
 const z=sim.z,x=sim.x,y=roadY(z),slope=roadSlope(z),roadHeading=Math.atan(slope),off=x-roadX(z);
 const speed=clamp(finite(sim.speed),0,maxFor(car)),heading=finite(sim.heading,roadHeading);
 const velocity=finite(sim.velocityHeading,heading),beta=wrap(heading-velocity),r=finite(sim.driftYawRate);
 const wb=profile.a+profile.b;
 // Palm-friendly input filtering without hiding the driver's countersteer.
 sim.steer=mix(clamp(finite(sim.steer),-1,1),steer,ease(11,h));
 sim.handbrake=mix(clamp(finite(sim.handbrake),0,1),hand,ease(hand>sim.handbrake?15:10,h));
 const hb=sim.handbrake;
 // Variable steering rack: generous at crawl speeds, finer above highway
 // speed, extra countersteering authority when the rear has broken away.
 const normalAngle=.43/(1+Math.pow(speed/11,1.65))+.025;
 const maxSteer=clamp(normalAngle+.72*Math.abs(beta)+.055*hb,.05,.54);
 const delta=sim.steer*maxSteer;sim.wheelSteer=delta;
 const footprint=sportFootprint(profile,heading,slope);
 const physical=realSurface(surface),wetness=physical?unit(surface.wetness):0,snow=physical?unit(surface.snow):0;
 const roadGrip=(1-.43*smooth01((Math.abs(off)+footprint-6.80)/.68))*packedGripScale(x,z,heading,profile,snow,unit(surface?.rain))*(surface?.snowBed?.grip??1);
 const grade=physical?roadGrade(z):0,normal=physical?1/Math.hypot(1,grade):1;
 const wet=physical?wetGripFactor(speed,wetness):1;
 const weatherGrip=physical?wet*snowGripFactor(speed,snow):1,surfaceScale=roadGrip*weatherGrip*normal;
 const grip=profile.mu*G*surfaceScale;sim.driftGrip=roadGrip;
 const gravity=physical&&surface.gradeGravity===true?gradeAlongAcceleration(grade,velocity):0;
 const sideGravity=physical&&surface.gradeGravity===true?gradeSideAcceleration(grade,velocity):0;
 // Preserve the calibrated power band and use only available friction on
 // launch/braking. Grade is an external force, not extra motor torque.
 const adjustedGas=gas*(1-.78*hb);
 const raw=physical?speedCore(car,speed,adjustedGas,brake,h,wetness,roadGrip*normal,gravity,1,snow,surface.driveline):stepSpeed(car,speed,adjustedGas,brake,h);
 const tireRaw=physical&&gravity!==0?speedCore(car,speed,adjustedGas,brake,h,wetness,roadGrip*normal,0,1,snow,surface.driveline):raw;
 const baseA=(tireRaw-speed)/h,handDrag=hb*(2.35+1.05*smooth01(speed/12))*(physical?Math.sqrt(surfaceScale):1);
 let requested=clamp(baseA-handDrag,-grip,grip);
 let lateralBudget=Math.sqrt(Math.max(0,grip*grip-requested*requested));
 const frontLoad=clamp(profile.b/wb-requested/(G*normal)*profile.cg/wb,.34,.72);
 const rearLoad=1-frontLoad;
 const drive=Math.max(0,baseA),decel=Math.max(0,-requested);
 // Body-relative virtual tyre slip angles, in the same right-positive frame.
 const u=Math.max(2.6,speed*Math.cos(beta)),v=speed*Math.sin(beta);
 const af=delta-Math.atan2(v+profile.a*r,u),ar=-Math.atan2(v-profile.b*r,u);
 const movingGrip=smooth01(speed/4.0);
 let frontFactor=1,rearFactor=1,loadTransfer=0,frontCap,rearCap,drivenUsage;
 if(physical){
  // Quasi-static longitudinal and previous tyre lateral load transfer.
  // Retain a small lateral friction reserve under max longitudinal demand;
  // this stands for basic road-car traction/brake modulation, not wheel ABS.
  loadTransfer=clamp(Math.abs(finite(sim._surfaceLatG))*profile.cg/(profile.track*normal),0,.43);
  frontFactor=axleLoadGripFactor(frontLoad,profile.b/wb,loadTransfer*profile.rollFront);
  rearFactor=axleLoadGripFactor(rearLoad,profile.a/wb,loadTransfer*(1-profile.rollFront));
  const frontTotal=grip*frontLoad*frontFactor,rearTotal=grip*rearLoad*rearFactor;
  const footBrake=Math.max(0,-baseA);
  const fLongReq=drive*(1-profile.rearDrive)-footBrake*profile.brakeFront;
  const rLongReq=drive*profile.rearDrive-footBrake*(1-profile.brakeFront)-handDrag;
  // Combined friction ellipse: the free lateral demand competes with
  // requested propulsion/braking for the same tyre force. At saturation
  // both demands are scaled, so cornering can scrub acceleration instead
  // of letting longitudinal torque erase all lateral grip. The rear
  // handbrake still reduces its separate available lateral cap below.
  const fFree=slipForce(af,frontTotal,profile.cf,.10)*movingGrip;
  const rFree=slipForce(ar,rearTotal,profile.cr,.23)*movingGrip;
  const fRatio=Math.max(1,Math.hypot(fLongReq,fFree)/Math.max(.001,frontTotal));
  const rRatio=Math.max(1,Math.hypot(rLongReq,rFree)/Math.max(.001,rearTotal));
  const fLong=clamp(fLongReq/fRatio,-frontTotal*.98,frontTotal*.98);
  const rLong=clamp(rLongReq/rRatio,-rearTotal*.98,rearTotal*.98);
  requested=clamp(fLong+rLong,-grip,grip);
  lateralBudget=Math.sqrt(Math.max(0,grip*grip-requested*requested));
  frontCap=Math.sqrt(Math.max(0,frontTotal*frontTotal-fLong*fLong));
  rearCap=Math.sqrt(Math.max(0,rearTotal*rearTotal-rLong*rLong));
  // One combined axle ellipse and one aggregate safety envelope, rather
  // than multiplying two independent global/axle grip cuts.
  const squeeze=Math.min(1,lateralBudget/Math.max(.001,frontCap+rearCap));
  frontCap*=squeeze;rearCap*=squeeze;
  drivenUsage=drive*profile.rearDrive/(rearTotal+.001);
 }else{
  const frontUse=(drive*(1-profile.rearDrive)+decel*.66)/(grip*frontLoad+.001);
  const rearUse=(drive*profile.rearDrive+decel*.34)/(grip*rearLoad+.001);
  frontCap=lateralBudget*frontLoad*combinedFactor(frontUse);
  rearCap=lateralBudget*rearLoad*combinedFactor(rearUse);
  drivenUsage=drive*profile.rearDrive/(grip*rearLoad+.001);
 }
 // Rear saturation still gives the original player-controlled power slide.
 // Extra tyre-force loss models sliding rubber; no free forward force.
 const slideRange=1-.65*smooth01((speed-25)/25);
 // Snow breaks away earlier under power. Lift or countersteer to regain
 // rear grip progressively while the tyre forces relax.
 const powerSlip=profile.powerSlide*slideRange*smooth01((drivenUsage-.55+.10*snow)/(.43+.05*snow));
 sim.powerSlip=powerSlip;
 rearCap=rearCap*(1-.43*powerSlip)*(1-.73*hb);
 sim.frontGrip=physical?unit(frontCap/Math.max(.001,grip*frontLoad)):frontCap/Math.max(.001,grip*frontLoad);
 sim.rearGrip=physical?unit(rearCap/Math.max(.001,grip*rearLoad)):rearCap/Math.max(.001,grip*rearLoad);
 // Body-relative virtual front/rear tyres, right positive. A smooth nonlinear
 // tyre curve caps lateral force; high rear slip loses additional grip rather
 // than indefinitely increasing cornering force beyond tyre saturation.
 sim.frontSlip=af;sim.rearSlip=ar;
 let ff=slipForce(af,frontCap,profile.cf,.10)*movingGrip;
 let fr=slipForce(ar,rearCap,profile.cr,.23)*movingGrip;
 if(physical){
  // Tire deformations build over a short relaxation length. Clamp old force
  // to the *current* grip as soon as a surface or pedal reduces capacity.
  ff=clamp(mix(finite(sim._surfaceFrontForce),ff,ease(Math.max(5,speed/profile.relaxFront),h)),-frontCap,frontCap);
  fr=clamp(mix(finite(sim._surfaceRearForce),fr,ease(Math.max(5,speed/profile.relaxRear),h)),-rearCap,rearCap);
  if(speed<.20)ff=fr=0;
  sim._surfaceFrontForce=ff;sim._surfaceRearForce=fr;
 }
 const fy=ff*Math.cos(delta)+fr,fx=-ff*Math.sin(delta);
 const tireSide=clamp(fy*Math.cos(beta)-(fx+requested)*Math.sin(beta),-grip,grip);
 const sideAccel=tireSide+sideGravity;
 const speedBlend=smooth01((speed-1.8)/3.2);
 // Extreme spinout envelope is an explicit arcade recovery, not a drift
 // assist during ordinary slides. It dissipates energy and limits backwards
 // spins in this forward-only highway environment, without snapping position.
 const spin=smooth01((Math.abs(beta)-.62)/.30);
 // Countersteer is real front-axle force. A small extra viscous damping
 // term only while the driver actually opposes the slip makes the arcade
 // tyre relaxation less twitchy without automatically turning for them.
 const counter=beta*delta>0?smooth01(Math.abs(beta)/.28)*smooth01(Math.abs(delta)/.22):0;
 const speedDamping=.64*smooth01((speed-27)/32)*(1-.75*hb);
 const catchSlide=snow*smooth01(Math.abs(beta)/.22)*(1-hb)*(.85*counter+.48*(1-gas));
 let yawDot=(profile.a*ff*Math.cos(delta)-profile.b*fr)/profile.inertia-(.73+.52*counter+speedDamping+catchSlide)*r+
  spin*(Math.sign(beta)*2.20-1.65*r);
 yawDot=clamp(yawDot,-4.2,4.2);
 const maxYaw=1.34-.39*smooth01((speed-28)/47);
 const dynamicR=clamp(r+yawDot*h,-maxYaw,maxYaw);
 const kinematicR=mix(r,speed*Math.tan(delta)/wb,ease(10,h));
 let nextR=clamp(mix(kinematicR,dynamicR,speedBlend),-maxYaw,maxYaw);
 let nextHeading=heading-nextR*h;
 // At low speed the tire model transitions to a conventional kinematic
 // bicycle without divisions by zero or a car rotating while stationary.
 const kinematicBeta=Math.atan((profile.b/wb)*Math.tan(delta));
 const lowVelocity=angleMix(velocity,nextHeading-kinematicBeta,ease(11,h));
 let nextVelocity=angleMix(lowVelocity,velocity-sideAccel/Math.max(speed,2.5)*h,speedBlend);
 let routeRel=wrap(nextVelocity-roadHeading),routeLimit=false;
 if(Math.abs(routeRel)>SPORT_TRACK_LIMIT){nextVelocity=roadHeading+clamp(routeRel,-SPORT_TRACK_LIMIT,SPORT_TRACK_LIMIT);routeLimit=true;}
 let nextBeta=wrap(nextHeading-nextVelocity);
 if(Math.abs(nextBeta)>SPORT_SLIP_LIMIT){
  // A bounded single-substep limit, not a teleport. The correction is active
  // only in an otherwise unrecoverable side/backwards spin.
  const target=nextVelocity+Math.sign(nextBeta)*SPORT_SLIP_LIMIT;
  const cut=clamp(wrap(target-heading),-maxYaw*h,maxYaw*h);
  nextHeading=heading+cut;nextR=-cut/h;nextBeta=wrap(nextHeading-nextVelocity);
 }
 // Project tyre force onto motion direction. Saturated tyres scrub speed;
 // positive lateral projections cannot provide free forward acceleration.
 const tyreAlong=Math.min(0,fx*Math.cos(beta)+fy*Math.sin(beta));
 const slipScrub=(hb<.01 ? .08 : .15)*speed*Math.min(.6,Math.abs(beta))**2+
   .40*Math.max(0,Math.abs(ar)-.20)+spin*3.6+(routeLimit?2.2:0);
 const along=(requested>0?requested*Math.cos(beta):requested)+tyreAlong-slipScrub;
 const effectiveSide=clamp(mix(speed*kinematicR,tireSide,speedBlend),-grip,grip);
 const longitudinalBudget=Math.sqrt(Math.max(0,grip*grip-effectiveSide*effectiveSide));
 const tireAccel=clamp(along,-longitudinalBudget,longitudinalBudget),accel=tireAccel+gravity;
 let nextSpeed=clamp(speed+accel*h,0,maxFor(car)),telemetryTire=tireAccel,stopAccel=accel;
 // Stationary/straight/perfectly coupled state stays on the original power
 // curve, including normal calibrated braking. No tyre drift can add speed.
 if(Math.abs(off)+footprint<=6.80&&Math.abs(delta)<1e-9&&Math.abs(beta)<1e-9&&Math.abs(r)<1e-9&&hb<1e-9){
  nextSpeed=raw;
  if(physical){
   telemetryTire=clamp((nextSpeed-speed)/h-gravity,-longitudinalBudget,longitudinalBudget);
   if(speed>0&&nextSpeed===0)stopAccel=acceleration(profileFor(car),maxFor(car),speed,adjustedGas,brake,surfaceScale,1,surface?.driveline)+gravity;
  }
 }
 if(physical&&speed===0&&gas===0){nextSpeed=0;telemetryTire=clamp(-gravity,-longitudinalBudget,longitudinalBudget);}
 let elapsed=h;if(speed>0&&nextSpeed===0&&stopAccel<0)elapsed=Math.min(h,speed/-stopAccel);
 const travel=(speed+nextSpeed)*.5*elapsed;
 const midVelocity=angleMix(velocity,nextVelocity,.5),cosHeading=Math.cos(midVelocity);
 const run=manualRun(z,cosHeading,travel);
 let nextX=x-Math.sin(midVelocity)*run,nextZ=z-cosHeading*run;
 let offNext=nextX-roadX(nextZ),contact=false;
 // The body uses more road width while sideways. The permitted centre bound
 // cannot shrink through the car in a single tick: contact removes outward
 // displacement, slows the car, and lets the driver steer it inward.
 const nextSlope=roadSlope(nextZ),bodyWidth=sportFootprint(profile,nextHeading,nextSlope);
 const edge=clamp(7.43-bodyWidth,4.40,ROAD_EDGE),allowed=Math.min(ROAD_EDGE,Math.max(edge,Math.abs(off)));
 if(Math.abs(offNext)>allowed){
  contact=true;const side=Math.sign(offNext),outward=Math.max(0,side*(offNext-off)/h);
  offNext=clamp(offNext,-allowed,allowed);nextX=roadX(nextZ)+offNext;
  if(Math.hypot(nextX-x,nextZ-z,roadY(nextZ)-y)>travel+1e-7){
   nextZ=advanceAlongRoad(x,z,offNext,travel);nextX=roadX(nextZ)+offNext;
  }
  // Guardrail/shoulder absorbs lateral energy; it does not turn a slide into
  // a speed boost or redirect full sideways speed into forward distance.
  nextSpeed=Math.max(0,nextSpeed-(2.0+.75*Math.min(12,outward))*h);
  const tangent=Math.atan(roadSlope(nextZ));let correction=clamp(wrap(nextVelocity-tangent),-2.3*h,2.3*h);
  // Friction against the road edge damps outward motion, but must not create
  // an additional 90-degree velocity/body separation. Limit that damping if
  // already in a severe spin; the car loses energy instead of snapping.
  const priorSlip=Math.abs(wrap(nextHeading-nextVelocity)),slipBound=Math.max(1.18,priorSlip);
  if(Math.abs(wrap(nextHeading-(nextVelocity-correction)))>slipBound){
   let lo=0,hi=1;for(let i=0;i<8;i++){const m=(lo+hi)*.5;if(Math.abs(wrap(nextHeading-(nextVelocity-correction*m)))<=slipBound)lo=m;else hi=m;}
   correction*=lo;
  }
  nextVelocity-=correction;
  nextR*=Math.exp(-5.5*h);sim.shake=Math.max(sim.shake,.12+.055*smooth01(outward/9));
 }
 // A sideways car must not rotate farther through a guardrail. At the solved
 // endpoint retain the largest portion of this tick's proposed body rotation
 // that fits the road. If a previous pose was already tight, never increase
 // its existing footprint penetration. This affects only actual edge contact.
 const finalSlope=roadSlope(nextZ),priorWidth=sportFootprint(profile,heading,finalSlope);
 const permittedWidth=Math.max(priorWidth,7.43-Math.abs(offNext));
 if(sportFootprint(profile,nextHeading,finalSlope)>permittedWidth+1e-7){
  const turn=wrap(nextHeading-heading);let lo=0,hi=1;
  for(let i=0;i<9;i++){const m=(lo+hi)*.5;if(sportFootprint(profile,heading+turn*m,finalSlope)<=permittedWidth)lo=m;else hi=m;}
  nextHeading=heading+turn*lo;nextR=-turn*lo/h;
  nextSpeed=Math.max(0,nextSpeed-1.6*h);sim.shake=Math.max(sim.shake,.11);contact=true;
 }
 sim.x=nextX;sim.z=Math.min(z,nextZ);sim.offset=offNext;sim.heading=nextHeading;
 sim.velocityHeading=nextVelocity;sim.driftYawRate=nextR;
 sim.slipAngle=wrap(nextHeading-nextVelocity);
 // An unrecovered nearly-sideways spin dissipates its remaining motion.
 // This is a braking/energy penalty, not a jump in steering direction.
 if(Math.abs(sim.slipAngle)>1.18)nextSpeed*=Math.exp(-2.8*smooth01((Math.abs(sim.slipAngle)-1.18)/.35)*h);
 sim.speed=nextSpeed;sim.spinRecovery=spin>.02||routeLimit||contact;
 sim.distance=Math.max(0,finite(sim.distance))+Math.hypot(sim.x-x,roadY(sim.z)-y,sim.z-z);
 sim.driftLateralG=(effectiveSide+sideGravity*speedBlend)/G;
 if(physical)recordSurface(sim,wetness,wet,surfaceScale,gravity,sideGravity,frontLoad,loadTransfer,frontFactor,rearFactor,telemetryTire,effectiveSide,grip);
 return travel;
}

function stepSport(sim,car,input,dt,surface){
 const id=car?.id||'sedan',profile=SPORT[id]||SPORT.sedan;
 if(!sim.driftActive||sim._sportVehicle!==id||Math.hypot(finite(sim.x)-finite(sim._sportX),finite(sim.z)-finite(sim._sportZ))>6){
  resetDriftState(sim);sim.driftActive=true;sim._sportVehicle=id;
 }
 sim.x=finite(sim.x,roadX(finite(sim.z))+finite(sim.offset));sim.z=finite(sim.z);sim.shake=Math.max(0,finite(sim.shake));
 const oldOff=sim.x-roadX(sim.z),gas=clamp(finite(input?.gas),0,1),brake=clamp(finite(input?.brake),0,1);
 const steer=clamp(finite(input?.steer),-1,1),hand=clamp(finite(input?.handbrake),0,1);
 // Fixed fine substeps produce comparable results at 30/60/120 Hz rather
 // than an unstable high-speed bicycle integrator dependent on refresh rate.
 const n=Math.max(1,Math.ceil(dt/SPORT_STEP-1e-9)),h=dt/n;let g=0,budget=0;
 for(let i=0;i<n;i++){budget+=sportSubstep(sim,car,profile,gas,brake,steer,hand,h,surface);g+=sim.driftLateralG;}
 sim.lateralSpeed=(sim.offset-oldOff)/dt;sim.driftLateralG=g/n;sim.driftTravelBudget=budget;
 sim.drifting=sim.speed>6&&Math.abs(sim.slipAngle)>.105&&Math.abs(sim.rearSlip)>.10;
 sim._sportX=sim.x;sim._sportZ=sim.z;syncRoadPose(sim);
}

// ---- Free roam: unrestricted yaw on the existing two-way highway. ----
// Free roam uses a dynamic bicycle model with a low-speed kinematic blend.
// Speed is non-negative. Position follows velocity, including in reverse.
const FREE_LOCK=.54,RAIL_HALF=7.43,REVERSE_MAX=6,REVERSE_ACCEL=2.4,REVERSE_HOLD=.35;
/** Travel sense along the route: +1 = original direction (z falls), -1 = back.
 * The dead band around broadside prevents flicker during a turn. */
export function routeDirection(sim,previous=1){
 const tangent=stonegateNavActive(sim)?connectedStonegateRoadTangent(sim.z):ridgeSpurNavActive(sim)?ridgeSpurRouteTangent(sim):sim?.townBranchRoute?townRouteTangent(sim):Math.atan(roadSlope(finite(sim?.z)));
 const rel=Math.cos(finite(sim?.heading)-tangent);
 return rel>.3?1:rel<-.3?-1:previous<0?-1:1;
}
// Transient free-roam yaw state and traffic-contact motion. The contact fields
// are written by collision-response.js; only this solver applies/decays them.
const IMPACT_YAW_MAX=.9,IMPACT_SLIP_MAX=.22;
function clearImpactMotion(sim){delete sim.impactYawRate;delete sim.impactSlip;delete sim._freeYaw;delete sim._freeCar;}
function decayImpactMotion(sim,key,limit,tau,h){
 if(!(key in sim))return;
 const v=clamp(finite(sim[key]),-limit,limit)*Math.exp(-h/tau);
 if(Math.abs(v)<.001)delete sim[key];else sim[key]=v;
}
function clearFreeRoam(sim){
 clearImpactMotion(sim);
 resetSlide(sim);
 delete sim.townBranchRoute;
 delete sim.ridgeSpurRoute;
 delete sim.stonegateRoute;
 sim.freeRoam=false;sim.reversing=false;sim.reverseHold=0;sim.railContact=false;
 sim.offroad=false;sim.offroadZone=null;sim.surfaceType='asphalt';sim.terrainSlope=0;
 sim.surfaceGripFactor=1;sim.surfaceDragFactor=1;sim.obstacleContact=null;sim.offroadRejection=null;
}
const freeBound=(profile,z,heading)=>Math.min(ROAD_EDGE,RAIL_HALF-sportFootprint(profile,heading,roadSlope(z)));
const sportLongFootprint=(profile,heading)=>Math.abs(Math.sin(heading))*profile.halfW+Math.abs(Math.cos(heading))*profile.halfL;
function freeLeftBound(profile,z,heading){
 const latHalf=sportFootprint(profile,heading,roadSlope(z));
 const base=Math.min(ROAD_EDGE,RAIL_HALF-latHalf);
 if(!isInOverlookSpan(z)||lookoutWeight(z)<=0)return base;
 // The displaced rail tapers along z, so every part of the body is held to the
 // rail beside it, not to the rail beside the centre.
 const c=Math.cos(heading),s=Math.sin(heading),centreX=roadX(z);
 let limit=Infinity;
 for(const side of [-1,1])for(let i=-2;i<=2;i++){
  const w=side*profile.halfW,l=i*.5*profile.halfL,pz=z-w*s-l*c;
  limit=Math.min(limit,seawardLimit(pz)+w*c-l*s+centreX-roadX(pz));
 }
 return Math.max(base,limit);
}
/** Seaward distance from the road centre that bodywork may reach beside z. */
function seawardLimit(z){
 const look=lookoutWeight(z);
 if(look<=0)return RAIL_HALF;
 const railInner=OFFROAD_LIMITS.railInnerBase+OFFROAD_LIMITS.railExtraOverlook*look;
 return Math.min(mix(RAIL_HALF,railInner,smooth(look/.15)),cliffEdge(z)-OFFROAD_LIMITS.cliffMargin);
}
function freeBounds(profile,z,heading){return {left:-freeLeftBound(profile,z,heading),right:freeBound(profile,z,heading)};}
// Braking takes part of the tyre budget from cornering, so hard braking in a
// bend keeps usable deceleration. Nothing changes at or below 4 m/s (full share
// from 8 m/s) or in reverse, where the brake pedal is the throttle.
const BRAKE_YAW_SHARE=.62;
const brakeYawScale=(brake,speed,reversing)=>reversing?1:Math.sqrt(1-(BRAKE_YAW_SHARE*unit(brake)*smooth((speed-4)/4))**2);
export function resetHandbrake(sim){
 sim.handbrake=0;sim._pullTime=0;sim._pullSide=0;sim._pullPower=0;
 sim._pullHeld=false;sim._pullTurn=false;sim._directSlip=0;
}
// Rear wheel lock builds faster than it releases. A tap unloads the rear
// for a short window, then throttle can maintain the breakaway. With no
// steering input, bias the initial flick toward the open half of the road.
function pullRear(sim,hand,h,steer,gas,speed,grip,allowed){
 const down=hand>.2;
 const fresh=down&&!sim._pullHeld;
 sim._pullHeld=down;
 const pressure=clamp(finite(sim.handbrake),0,1);
 sim.handbrake=mix(pressure,hand,ease(hand>pressure?32:14,h));
 if(sim.handbrake<.001)sim.handbrake=0;
 if(!allowed||speed<6){
  sim._pullTime=0;sim._pullPower=0;sim._pullSide=0;return 0;
 }
 const directed=Math.abs(steer)>.12;
 if(fresh){
  const alignment=Math.cos(sim.heading-Math.atan(roadSlope(sim.z)));
  const towardCentre=sim.offset*alignment>0?-1:1;
  sim._pullSide=directed?Math.sign(steer):Math.abs(sim.steer)>.13?Math.sign(sim.steer):towardCentre;
  sim._pullTurn=directed;
  sim._pullTime=.22;sim._pullPower=1;
 }
 if(!sim._pullSide)return 0;
 if(directed&&!sim._pullTurn&&(down||sim._pullTime>0)){
  sim._pullSide=Math.sign(steer);sim._pullTurn=true;
 }
 const turn=steer*sim._pullSide;
 if(turn<-.1){
  sim._pullTime=0;sim._pullPower=Math.max(0,sim._pullPower-h*8);
 }else if(down)sim._pullPower=1;
 else if(sim._pullTime<=0){
  const decay=turn>.15?2.2-1.83*gas:2.65;
  sim._pullPower=Math.max(0,sim._pullPower-h*decay);
 }
 sim._pullTime=Math.max(0,sim._pullTime-h);
 if(!sim._pullPower){sim._pullSide=0;return 0;}
 const authority=mix(.62,1,smooth(Math.max(0,turn)*1.55));
 const fade=smooth((speed-6)/4)*(1-.31*smooth((speed-37)/39));
 return sim._pullSide*sim._pullPower*fade*authority*Math.min(1.10,1+.23*(1-grip));
}
function resetSlide(sim){
 sim._rearSkid=0;sim._lever=0;sim._surfaceFrontForce=0;sim._surfaceRearForce=0;delete sim._freeYaw;
 resetHandbrake(sim);
 sim.slipAngle=0;sim.drifting=false;sim.rearSlip=0;sim.rearGrip=1;sim.powerSlip=0;
 sim._brakeTime=0;sim._slide=0;sim._slideSide=0;
}
// Dynamic single-track model for forward free roam. Rightward yaw is
// positive. slip is the angle of the velocity to the right of the body.
// Forces are per unit mass (m/s²), profile.inertia is Iz / mass (m²).
// The velocity turns from net force. The body turns from axle moments.
// At parking speed the kinematic solution avoids dividing by near-zero v.
function freeAxles(sim,p,h,speed,rack,slip,grip,loaded,frontBite,rearBite,brake,lock,torque,snow,wetness,blend,kinematic,limit){
 const r=finite(sim._freeYaw),v=Math.max(3,speed);
 const u=v*Math.cos(slip),side=v*Math.sin(slip);
 // Allow more rack travel when the driver actively applies opposite lock.
 const counter=sim.steer*slip>0?smooth(Math.abs(slip)/.09):0;
 const extraLock=.16*lock+counter*(1.3*Math.abs(slip)+.17);
 // Kinematic lock falls with 1/v², but tyre deflection at a given
 // lateral load does not. Leave usable steering travel at highway speed.
 const staticF=p.b/(p.a+p.b),compliance=grip*staticF/p.cf;
 const tyreTravel=.31*compliance*smooth((speed-22)/27)*(1-.17*smooth((speed-45)/20));
 const delta=clamp(rack+sim.steer*(extraLock+tyreTravel),-FREE_LOCK,FREE_LOCK);
 sim.wheelSteer=delta;
 const af=delta-Math.atan2(side+p.a*r,u),ar=-Math.atan2(side-p.b*r,u);
 // Keep the rear contact patch sliding while its wheel speed recovers.
 // Rear drive can sustain that slip. Coasting lets the tyres hook up.
 const spin=torque*p.rearDrive;
 const rearUse=smooth((Math.abs(ar)-.038)/.14);
 const corner=smooth((Math.abs(af)-.012)/.039);
 const power=spin*smooth((spin-.48)/.32)*smooth((Math.abs(delta)-.032)/.046);
 const trail=brake*corner*smooth((loaded-staticF)/.092);
 const skid=Math.max(lock,trail,spin*rearUse*(.40+.14*snow+.05*wetness),
  power*(.19+.31*snow+.09*wetness));
 const old=finite(sim._rearSkid);
 const release=3.1-1.5*spin+counter*7+2*(1-torque)+10*(1-rearUse)*(1-old*old);
 sim._rearSkid=mix(old,skid,ease(skid>old?40:release,h));
 const frontCap=grip*loaded*frontBite;
 const rearCap=grip*(1-loaded)*rearBite*(1-.94*sim._rearSkid);
 // Each axle builds force over its own relaxation length. Clamp the
 // stored forces when a surface change or a pedal reduces available grip.
 const front=slipForce(af,frontCap,1.93*p.cf*loaded/staticF,.46);
 const rear=slipForce(ar,rearCap,2.25*p.cr*(1-loaded)/(1-staticF),.11);
 const ff=clamp(mix(finite(sim._surfaceFrontForce),front,ease(v/p.relaxFront,h)),-frontCap,frontCap);
 const fr=clamp(mix(finite(sim._surfaceRearForce),rear,ease(v/p.relaxRear,h)),-rearCap,rearCap);
 sim._surfaceFrontForce=ff;sim._surfaceRearForce=fr;
 sim.frontSlip=af;sim.rearSlip=ar;sim.frontGrip=frontBite;sim.rearGrip=rearBite*(1-.94*sim._rearSkid);
 sim.powerSlip=spin*rearUse;
 const fy=ff*Math.cos(delta)+fr;
 const fx=G*finite(sim.tyreLongG)-ff*Math.sin(delta);
 const path=clamp((fy*Math.cos(slip)-fx*Math.sin(slip))/v,-limit,limit);
 const yaw=mix(kinematic,path,blend);
 // Dampen the onset of a spin more than its recovery. Keep an outer
 // stability envelope for keys and touch, with no road-heading target.
 const excess=smooth((Math.abs(slip)-.135)/.35);
 const returning=smooth(r*slip/.06);
 const damping=.72+1.8*smooth((speed-27)/35)+3.8*smooth((speed-45)/22)+counter*mix(3.55,.42,returning)
  +3.2*(1-smooth(Math.abs(sim.steer)/.45))*(1-lock)*smooth(Math.abs(slip)/.045)*(1-.75*returning);
 const moment=(p.a*ff*Math.cos(delta)-p.b*fr)/p.inertia;
 const accel=moment-damping*r+excess*(Math.sign(slip)*7-3.5*r);
 const nextR=mix(kinematic,clamp(r+h*accel,-1.75,1.75),blend);
 const ds=h*(yaw-(r+nextR)*.5);
 const maxRate=1.55+.73*lock;
 const nextSlip=clamp(slip+clamp(ds,-maxRate*h,maxRate*h),-.53,.53);
 const angle=nextSlip*Math.exp(-h*14*(1-blend));
 sim._freeYaw=nextR;
 return {yaw,angle};
}

function freeRoamSubstep(sim,car,profile,gas,brake,steer,h,surface,engineOff=false,hand=0){
 const physical=realSurface(surface),x=sim.x,z=sim.z,heading=sim.heading,off=x-roadX(z),grade=physical?roadGrade(z):0;
 // Unwind faster than turn-in, especially when the driver is catching
 // a sliding rear axle. Above centre the normal speed-sensitive gain takes
 // over, so a held correction cannot instantly fling the car the other way.
 const rackRate=10-3*smooth((sim.speed-25)/30);
 const active=physical&&!sim.reversing?smooth((sim.speed-6)/10):0;
 const correcting=sim.steer*steer<0;
 const releasing=correcting||Math.abs(steer)<Math.abs(sim.steer);
 const catchingRear=correcting?smooth(Math.abs(finite(sim.slipAngle))/.26):0;
 const unwind=active*(correcting?7+6*catchingRear:releasing?4:0);
 const precision=active*smooth((sim.speed-20)/32);
 const rackInput=steer*(1-precision*.27*(1-steer*steer));
 sim.steer=mix(sim.steer,rackInput,ease(rackRate+unwind,h));
 const speed=sim.speed;
 // Brake held at a standstill selects reverse; throttle selects forward.
 if(engineOff){sim.reverseHold=0;if(speed===0)sim.reversing=false;}
 else if(speed===0&&brake>.5&&gas<.1&&!sim.reversing){
  sim.reverseHold+=h;if(sim.reverseHold>=REVERSE_HOLD){sim.reversing=true;sim.reverseHold=0;}
 }else if(brake<=.5||speed>0)sim.reverseHold=0;
 if(sim.reversing&&speed===0&&gas>.1)sim.reversing=false;
 const dir=sim.reversing?-1:1,wetness=physical?unit(surface.wetness):0,snow=physical?unit(surface.snow):0;
 const surf=isInOverlookZone(off,z)&&off<-6.62?sampleFreeRoamSurface(off,z):null;
 const offroadSample=surf&&surf.drivable?surf:null;
 const ns=offroadSample&&off<-OFFROAD_LIMITS.roadEdge?sampleGroundNormalAndSlope(x,z):null;
 const localGrade=ns?ns.gz:grade,normal=ns?ns.ny:1/Math.hypot(1,grade);
 const wet=physical?wetGripFactor(speed,wetness):1,weatherGrip=physical?wet*snowGripFactor(speed,snow):1;
 // Private, explicit opt-in only: the town street and Ridge Market spur are ordinary asphalt.
 const town=sim.townBranchEnabled===true&&inTownWindow(z);
 const ridge=!town&&sim.ridgeSpurEnabled===true&&inRidgeSpurWindow(z);
 const stonegate=!town&&!ridge&&sim.stonegateEnabled===true&&inStonegateWindow(z);
 const shoulder=offroadSample?offroadSample.grip:(town&&onTownBranch(x,z))||(ridge&&onRidgeSpur(x,z))||(stonegate&&onStonegate(x,z))?1:1-.28*smooth((Math.abs(off)-5.9)/.72);
 const dragScale=offroadSample?offroadSample.rollingDrag:1;
 const scale=normal*shoulder*packedGripScale(x,z,heading,profile,snow,unit(surface?.rain))*(surface?.snowBed?.grip??1);
 const slip=physical&&dir>0&&speed>=1?clamp(finite(sim.slipAngle),-.54,.54):0;
 // A digital tap travels through a full lever stroke. Only pressure is
 // latched, never a turn direction. A centred car simply slows down.
 if(hand>.5&&!sim._pullHeld&&physical&&dir>0&&speed>8)sim._lever=.175;
 sim._pullHeld=hand>.5;
 const request=sim._lever>1e-7?1:hand;
 sim._lever=Math.max(0,finite(sim._lever)-h);
 const pressure=unit(finite(sim.handbrake));
 sim.handbrake=mix(pressure,request,ease(request>pressure?40:14,h));
 if(sim.handbrake<.001)sim.handbrake=0;
 const lock=sim.handbrake;
 if(request>0)sim._rearSkid=Math.max(finite(sim._rearSkid),request);
 const travelHeading=heading-slip+(dir<0?Math.PI:0),gravityOn=physical&&surface.gradeGravity===true;
 const gravity=gravityOn?(ns?G*(ns.gx*Math.sin(travelHeading)+ns.gz*Math.cos(travelHeading))*ns.ny:gradeAlongAcceleration(localGrade,travelHeading)):0;
 const sideGravity=gravityOn?gradeSideAcceleration(localGrade,travelHeading):0;
 // Full mechanical lock when manoeuvring; less rack at speed, then tyre grip.
 // Keep parking lock. At speed, use more of the available stick travel on
 // slippery roads instead of saturating the front tyres at half input.
 const atSpeed=physical&&!sim.reversing?smooth((speed-6)/9):0;
 // More turning authority at racing speeds. Preserve the bite difference
 // between the packed section, tyre paths, rain and ordinary pavement.
 const aero=({apex:.23,porsche:.18,sedan:.095,suv:.048})[car.id]??.14;
 const turnGrip=1+atSpeed*(.19+aero*smooth((speed-16)/44)+.13*snow);
 const wheelbase=profile.a+profile.b,dryYawCap=.94*G*profile.mu*turnGrip/Math.max(1,speed);
 const rackGrip=mix(1,weatherGrip,atSpeed*.85);
 const rackShape=1+(speed/16)**2,rackCap=Math.atan2(1.5*dryYawCap*rackGrip*wheelbase,speed);
 const delta=rackCap<FREE_LOCK/rackShape?sim.steer*rackCap:sim.steer*FREE_LOCK/rackShape;sim.wheelSteer=delta;
 const grip=G*profile.mu*turnGrip*scale*weatherGrip;
 // Estimate load from the last completed physics substep. Outer tyres
 // gain less than the lightened inner tyres lose. Braking and wheelspin
 // consume different shares of each axle's remaining cornering force.
 const staticF=profile.b/wheelbase;
 const loaded=clamp(staticF-finite(sim.tyreLongG)*profile.cg/(wheelbase*normal),.29,.73);
 const transfer=atSpeed*clamp(Math.abs(finite(sim.tyreLateralG))*profile.cg/(profile.track*normal),0,.43);
 const fFactor=axleLoadGripFactor(loaded,staticF,transfer*profile.rollFront);
 const rFactor=axleLoadGripFactor(1-loaded,1-staticF,transfer*(1-profile.rollFront));
 const drive=gas*(1-brake)*(1-lock);
 // Share the same gear ceiling with the combined-slip model. A tall
 // gear can leave grip for steering, even at full pedal. When traction
 // or P/v is the limit the existing axle balance stays intact.
 const motor=profileFor(car);
 const capacity=Math.min(motor.traction*scale*weatherGrip,motor.power/Math.max(1,speed));
 const delivery=surface?.driveline?Math.min(1,motor.power*surface.driveline.drivePerPower/Math.max(.001,capacity)):1;
 const torque=drive*delivery*Math.min(1,27/Math.max(1,speed));
 const frontShare=torque*(1-profile.rearDrive)+brake*profile.brakeFront;
 const rearShare=torque*profile.rearDrive+brake*(1-profile.brakeFront)+lock;
 // A front tyre entering loose powder while the rear is still in a rut
 // pushes wide. The opposite transition frees the rear under throttle.
 const bed=surface?.snowBed;
 const split=bed?.amount?bed.amount*(bed.front-bed.rear):0;
 const frontBite=fFactor*combinedFactor(.49*frontShare/loaded)*(1+.09*split);
 const rearBite=rFactor*combinedFactor(.54*rearShare/(1-loaded))*(1-.09*split);
 const limit=.94*grip/Math.max(1,speed)*brakeYawScale(brake,speed,sim.reversing);
 const kinematic=clamp(speed*Math.tan(delta)/wheelbase,-limit,limit);
 const blend=physical&&dir>0?smooth((speed-7)/6):0;
 let yawRate=kinematic,newSlip=0;
 if(blend>0){
  const motion=freeAxles(sim,profile,h,speed,delta,slip,grip,loaded,frontBite,rearBite,
   brake,lock,torque,snow,wetness,blend,kinematic,limit);
  yawRate=motion.yaw;newSlip=motion.angle;
 }else{
  sim._freeYaw=kinematic;sim._rearSkid=sim._surfaceFrontForce=sim._surfaceRearForce=0;
  sim.frontSlip=sim.rearSlip=sim.powerSlip=0;sim.frontGrip=frontBite;sim.rearGrip=rearBite;
  newSlip=slip*Math.exp(-14*h);
 }
 const lateralUse=Math.min(.94,Math.abs(yawRate)*speed/Math.max(.01,grip));
 const bodyDelta=newSlip-slip;
 // Contact motion redirects this tick's own travel; it adds no distance or
 // speed, fades out at rest, and stays subject to every constraint below.
 const fade=smooth(speed/4),impYaw=clamp(finite(sim.impactYawRate),-IMPACT_YAW_MAX,IMPACT_YAW_MAX)*fade;
 const impSlip=clamp(finite(sim.impactSlip),-IMPACT_SLIP_MAX,IMPACT_SLIP_MAX)*fade;
 const settleMotion=(hit,endSpeed)=>{
  sim.slipAngle=hit||endSpeed<1||Math.abs(newSlip)<1e-6?0:newSlip;
  sim.drifting=Math.abs(sim.slipAngle)>.105&&endSpeed>6;
  if(hit||endSpeed===0)resetSlide(sim);
  if(endSpeed===0){delete sim.impactYawRate;delete sim.impactSlip;return;}
  decayImpactMotion(sim,'impactYawRate',IMPACT_YAW_MAX,hit?.1:.35,h);
  decayImpactMotion(sim,'impactSlip',IMPACT_SLIP_MAX,hit?.1:.30,h);
 };
 // After a constrained tick report the direction actually travelled.
 const travelDirection=hit=>wrap((impSlip!==0||slip!==0)&&hit&&Math.hypot(sim.x-x,sim.z-z)>1e-9?
  Math.atan2(x-sim.x,z-sim.z):sim.heading+(dir<0?Math.PI:0)+impSlip-(hit||sim.speed<1?0:newSlip));
 const left=Math.sqrt(1-lateralUse*lateralUse);
 let nextSpeed;
 if(sim.reversing){
  const push=engineOff?0:brake*(1-gas)*(1-lock)*REVERSE_ACCEL*unit((REVERSE_MAX-speed)*2),stop=Math.min(G*profileFor(car).brakeG,grip*left)*Math.max(lock,engineOff?brake:gas);
  nextSpeed=speed===0&&push===0?0:clamp(speed+(push-stop-(speed>0?.5*dragScale+.12*speed:0)+gravity)*h,0,REVERSE_MAX);
 }else{
  nextSpeed=speedCore(car,speed,gas*(1-Math.max(lock,hand)),Math.max(brake,lock*.66),h,wetness,scale*left,gravity,dragScale,snow,surface?.driveline);
  // Dissipate work at both contact patches, even when opposite forces
  // cancel in a slide. Project each relaxed force onto local slip and
  // reserve the remaining friction circle for drive and braking.
  if(blend>0){
   const scrub=blend*(Math.max(0,sim._surfaceFrontForce*Math.sin(sim.frontSlip))+
    Math.max(0,sim._surfaceRearForce*Math.sin(sim.rearSlip)));
   const spare=Math.max(0,grip*left+(nextSpeed-speed)/h-gravity);
   nextSpeed=Math.max(0,nextSpeed-h*Math.min(scrub,spare));
   // Apply the remaining longitudinal budget to rolling drag and braking
   // together, including transitions across the weather band.
   nextSpeed=clamp(nextSpeed,Math.max(0,speed+(gravity-grip*left)*h),Math.min(maxFor(car),speed+(gravity+grip*left)*h));
  }
 }
 const travel=(speed+nextSpeed)*.5*h,slide=.6*travel;
 const motionOffset=impSlip-(slip+newSlip)*.5;
 let turn=-dir*yawRate*h-impYaw*h+bodyDelta,nextHeading=heading+turn,contact=false,railHit=false,obsHit=null,rejectReason=null;
 if(stonegate&&off>6.62&&!stonegateFootprintPaved(x,z,heading,profile.halfW,profile.halfL)){
  sim.speed=0;sim.railContact=true;sim.offroadRejection='stonegate-invalid-footprint';settleMotion(true,0);return;
 }
 if(town||ridge||stonegate){
  const mid=heading+turn*.5+motionOffset,run=manualRun(z,dir*Math.cos(mid),travel);
  const move={x,z,heading,dx:-dir*Math.sin(mid)*run,dz:-dir*Math.cos(mid)*run,turn,halfW:profile.halfW,halfL:profile.halfL};
  if(town?townMoveApplies(move):ridge?ridgeSpurMoveApplies(move):stonegateMoveApplies(move)){
   const pivot=1.6*h*unit(nextSpeed/1.2);
   const r=town?resolveTownMove(move,travel,pivot):ridge?resolveRidgeSpurMove(move,travel,pivot):resolveStonegateMove(move,travel,pivot);
   if(!r){sim.speed=0;sim.railContact=true;sim.offroadRejection='stonegate-invalid-footprint';settleMotion(true,0);return;}
   if(r.contact){
    const outward=speed*r.outward;
    nextSpeed=Math.max(0,nextSpeed-(.3+7*outward)*h);
    sim.shake=Math.max(sim.shake,.05+.10*smooth(outward/6));
    sim.railContact=true;sim.offroadRejection=town?'town-edge':ridge?'ridge-spur-edge':'stonegate-edge';
   }
   sim.z=r.z;sim.x=r.x;sim.offset=r.x-roadX(r.z);sim.heading=wrap(r.heading);sim.speed=nextSpeed;
   sim.velocityHeading=travelDirection(r.contact);settleMotion(r.contact,nextSpeed);
   sim.distance=Math.max(0,finite(sim.distance))+Math.hypot(r.x-x,roadY(r.z)-roadY(z),r.z-z);
   if(physical){
    const a=clamp((nextSpeed-speed)/h-gravity,-grip*left,grip*left),load=clamp(profile.b/wheelbase-dir*a/(G*normal)*profile.cg/wheelbase,.34,.72);
    recordSurface(sim,wetness,wet,scale*weatherGrip,gravity,sideGravity,load,transfer,fFactor,rFactor,a,yawRate*speed,grip);
   }
   return;
  }
 }
 // A bumper swinging into the rail must pivot the centre inward. Never use
 // more inward movement than this tick's own travel can physically provide.
 const boundAt=a=>{const b=freeBounds(profile,z,a);return off<0?-b.left:b.right;};
 const inward=a=>Math.abs(off)-boundAt(a),allowance=Math.max(slide,inward(heading));
 if(inward(nextHeading)>allowance){
  let lo=0,hi=1;for(let i=0;i<9;i++){const m=(lo+hi)*.5;if(inward(heading+turn*m)<=allowance)lo=m;else hi=m;}
  turn*=lo;nextHeading=heading+turn;contact=true;railHit=true;rejectReason='guardrail';
 }
 // Prevent rotating in place through solid pull-off structures.
 if(off<-10&&isInOverlookSpan(z)){
  const hitAt=a=>{const lh=sportFootprint(profile,a,roadSlope(z)),zh=sportLongFootprint(profile,a);return checkOverlookObstacles(off-lh,off+lh,z-zh,z+zh);};
  const prevObs=hitAt(heading),nextObs=hitAt(nextHeading);
  if(nextObs&&!prevObs){
   let lo=0,hi=1;for(let i=0;i<9;i++){const m=(lo+hi)*.5;if(!hitAt(heading+turn*m))lo=m;else hi=m;}
   turn*=lo;nextHeading=heading+turn;contact=true;obsHit=nextObs.id;rejectReason='obstacle:'+nextObs.id;
  }
 }
 const mid=heading+turn*.5+motionOffset,cos=dir*Math.cos(mid),sin=dir*Math.sin(mid),run=manualRun(z,cos,travel);
 const dx=-sin*run,dz=-cos*run;let nextZ=z+dz,nextOff=x+dx-roadX(nextZ);
 const bounds=freeBounds(profile,nextZ,nextHeading);
 const overLeft=nextOff<bounds.left,overRight=nextOff>bounds.right;
 if(overLeft||overRight){
  contact=true;railHit=true;rejectReason='guardrail';
  const side=overRight?1:-1,bound=overRight?bounds.right:-bounds.left;
  const s=roadSlope(z),along=(dx*s+dz)/(1+s*s);
  const room=bound-side*off,out=side*(nextOff-off);
  if(room>=0){
   // Keep only the part of the outward motion that reaches the rail.
   const f=out>1e-12?clamp(room/out,0,1):0;nextZ=z+along+(dz-along)*f;nextOff=side*Math.min(bound,side*off+out*f);
  }else{
   // The pull-off taper narrows while the car advances, so allow the whole
   // tick's travel to go inward there; elsewhere the usual slide limit holds.
   const cap=side<0&&isInOverlookSpan(z)?travel:slide;
   const pull=Math.min(-room,cap),keep=travel>0?Math.sqrt(Math.max(0,1-(pull/travel)**2)):0;
   nextZ=z+along*keep;nextOff=off-side*pull;
  }
  // Absorb outward energy only; scraping never adds speed. The nose is eased
  // toward the rail in proportion to motion, so nothing spins at rest.
  const outward=Math.max(0,out/h);
  nextSpeed=Math.max(0,nextSpeed-(.3+7*outward)*h);
  if(outward>.02){
   const rel=wrap(nextHeading-Math.atan(roadSlope(nextZ))),c=Math.cos(rel);
   // Broadside contact follows the steering wheel; otherwise the nearer way.
   const forward=Math.abs(c)<.12&&Math.abs(sim.steer)>.2?-dir*sim.steer*Math.sin(rel)<0:c>=0;
   const pivot=clamp(wrap((forward?0:Math.PI)-rel),-1.6*h,1.6*h)*unit(nextSpeed/1.2);
   let more=clamp(turn+pivot,-1.8*h,1.8*h)-turn;
   // From broadside a front corner must first swing past the bumper line. Let
   // it load the rail by millimetres; the next tick moves the centre inward.
   const currentBound=side<0?-freeBounds(profile,nextZ,nextHeading).left:freeBounds(profile,nextZ,nextHeading).right;
   const floor=Math.min(Math.abs(nextOff)-Math.min(slide,.006),currentBound);
   for(let i=0;i<8;i++,more*=.5){
    const nb=freeBounds(profile,nextZ,nextHeading+more);
    const check=side<0?-nb.left:nb.right;
    if(check>=floor){nextHeading+=more;break;}
   }
  }
  sim.shake=Math.max(sim.shake,.05+.10*smooth(outward/6));
 }
 // Solid obstacle rejection inside the scenic pull-off (pavilion, benches, plaque, bin, telescope).
 if(nextOff<-10&&isInOverlookSpan(nextZ)){
  const latH=sportFootprint(profile,nextHeading,roadSlope(nextZ)),longH=sportLongFootprint(profile,nextHeading);
  const obs=checkOverlookObstacles(nextOff-latH,nextOff+latH,nextZ-longH,nextZ+longH);
  if(obs){
   contact=true;obsHit=obs.id;rejectReason='obstacle:'+obs.id;
   const prevLatH=sportFootprint(profile,heading,roadSlope(z)),prevLongH=sportLongFootprint(profile,heading);
   const rawOff=nextOff,rawZ=nextZ;
   // Skewed solids: classify against the faces beside the old pose, then push
   // clear of the faces beside the new one. Static boxes return themselves.
   const was=overlookObstacleSides(obs,z-prevLongH,z+prevLongH),now=overlookObstacleSides(obs,nextZ-longH,nextZ+longH);
   const fromRoad=was!==null&&off>=was.maxO+prevLatH-1e-4;
   const fromSea=was!==null&&off<=was.minO-prevLatH+1e-4;
   const fromNorth=z<=obs.minZ-prevLongH+1e-4;
   const fromSouth=z>=obs.maxZ+prevLongH-1e-4;
   if(fromRoad)nextOff=Math.max(nextOff,now.maxO+latH);
   else if(fromSea)nextOff=Math.min(nextOff,now.minO-latH);
   else if(fromNorth)nextZ=Math.min(nextZ,obs.minZ-longH);
   else if(fromSouth)nextZ=Math.max(nextZ,obs.maxZ+longH);
   else{nextOff=off;nextZ=z;}
   // Rail pivoting can rotate a corner into a structure after the earlier
   // rotation check; if still overlapping, keep the last clear pose.
   const endLat=sportFootprint(profile,nextHeading,roadSlope(nextZ)),endLong=sportLongFootprint(profile,nextHeading);
   if(checkOverlookObstacles(nextOff-endLat,nextOff+endLat,nextZ-endLong,nextZ+endLong)){nextOff=off;nextZ=z;nextHeading=heading;}
   const outSpeed=Math.hypot(nextOff-rawOff,nextZ-rawZ)/h;
   nextSpeed=Math.max(0,nextSpeed-(.4+8*Math.min(12,outSpeed))*h);
   sim.shake=Math.max(sim.shake,.07+.10*smooth(outSpeed/6));
  }
 }
 // Defense-in-depth drivability check (slope, water, cliff edge, zone boundary).
 if(nextOff<-OFFROAD_LIMITS.roadEdge){
  const nextX=roadX(nextZ)+nextOff;
  const nextSurf=sampleFreeRoamSurface(nextOff,nextZ);
  const nextSlope=sampleGroundNormalAndSlope(nextX,nextZ).slope;
  if(!nextSurf.drivable||nextSlope>OFFROAD_LIMITS.maxSlope){
   contact=true;rejectReason=nextSurf.reason||'slope';
   nextOff=off;nextZ=z;nextSpeed=Math.max(0,nextSpeed-4*h);
  }
 }
 const heightAt=(o,zz)=>o<-OFFROAD_LIMITS.roadEdge&&isInOverlookSpan(zz)?sampleSurfaceHeightAtOffset(o,zz):roadY(zz);
 const prevY=heightAt(off,z);
 let nextY=heightAt(nextOff,nextZ);
 // Rail taper/collision resolution must not create extra physical movement:
 // interpolate in world coordinates, including actual terrain height.
 const proposedX=roadX(nextZ)+nextOff;
 const displacement=Math.hypot(proposedX-x,nextY-prevY,nextZ-z);
 if((contact||isInOverlookSpan(z)||isInOverlookSpan(nextZ))&&displacement>travel+1e-8){
  let lo=0,hi=1;
  const pos=t=>{const zz=mix(z,nextZ,t),xx=mix(x,proposedX,t),oo=xx-roadX(zz),yy=heightAt(oo,zz);return {zz,oo,yy,xx};};
  for(let i=0;i<12;i++){const m=(lo+hi)*.5,p=pos(m);if(Math.hypot(p.xx-x,p.yy-prevY,p.zz-z)<=travel)lo=m;else hi=m;}
  const p=pos(lo),candidateHeading=heading+wrap(nextHeading-heading)*lo;
  const b=freeBounds(profile,p.zz,candidateHeading);
  let safe=p.oo>=b.left-.002&&p.oo<=b.right+.002;
  if(safe&&p.oo<-OFFROAD_LIMITS.roadEdge){
   const surf=sampleFreeRoamSurface(p.oo,p.zz);
   safe=surf.drivable&&sampleGroundNormalAndSlope(p.xx,p.zz).slope<=OFFROAD_LIMITS.maxSlope;
   if(safe&&p.oo<-10&&isInOverlookSpan(p.zz)){
    const lat=sportFootprint(profile,candidateHeading,roadSlope(p.zz)),lon=sportLongFootprint(profile,candidateHeading);
    safe=!checkOverlookObstacles(p.oo-lat,p.oo+lat,p.zz-lon,p.zz+lon);
   }
  }
  if(safe){nextZ=p.zz;nextOff=p.oo;nextY=p.yy;nextHeading=candidateHeading;}
  else{nextZ=z;nextOff=off;nextY=prevY;nextHeading=heading;nextSpeed=Math.max(0,nextSpeed-3*h);}
 }

 sim.z=nextZ;sim.x=roadX(nextZ)+nextOff;sim.offset=nextOff;sim.heading=wrap(nextHeading);sim.speed=nextSpeed;
 sim.velocityHeading=travelDirection(contact);settleMotion(contact,nextSpeed);
 sim.railContact=sim.railContact||railHit;
 if(obsHit)sim.obstacleContact=obsHit;
 if(rejectReason)sim.offroadRejection=rejectReason;
 sim.distance=Math.max(0,finite(sim.distance))+Math.hypot(sim.x-x,nextY-prevY,sim.z-z);
 if(physical){
  // A barrier can dissipate extra energy. Report only the force the tyres
  // could supply once cornering has consumed its share.
  const a=clamp((nextSpeed-speed)/h-gravity,-grip*left,grip*left),load=clamp(profile.b/wheelbase-dir*a/(G*normal)*profile.cg/wheelbase,.34,.72);
  recordSurface(sim,wetness,wet,scale*weatherGrip,gravity,sideGravity,load,transfer,fFactor,rFactor,a,yawRate*speed,grip);
 }
}
export function stonegateModeResetRequired(sim){
 return sim.stonegateEnabled===true&&inStonegateWindow(sim.z)&&(sim.stonegateRoute===true||sim.offset>6.62);
}
export function stonegateGaragePoseAllowed(sim,car){
 if(sim.stonegateEnabled!==true||!inStonegateWindow(sim.z)||sim.offset<=5.25)return true;
 const profile=SPORT[car?.id]||SPORT.sedan;
 return stonegateFootprintPaved(sim.x,sim.z,sim.heading,profile.halfW,profile.halfL);
}
function stepFreeRoam(sim,car,input,dt,surface){
 const profile=SPORT[car?.id]||SPORT.sedan;
 if(sim.driftActive)resetDriftState(sim);
 if(!sim.freeRoam){clearFreeRoam(sim);sim.freeRoam=true;}
 if(sim._freeCar!==car?.id){delete sim._freeYaw;resetSlide(sim);sim._freeCar=car?.id;}
 if(!Number.isFinite(sim.x)||!Number.isFinite(sim.z)||!Number.isFinite(sim.offset)){
  const safeZ=0,safeOff=5.25;
  sim.z=safeZ;sim.offset=safeOff;sim.x=roadX(safeZ)+safeOff;sim.heading=Math.atan(roadSlope(safeZ));
  sim.speed=0;sim.lateralSpeed=0;clearFreeRoam(sim);sim.freeRoam=true;sim.offroadRejection='recovery';
  syncRoadPose(sim);return;
 }
 sim.z=finite(sim.z);sim.x=finite(sim.x,roadX(sim.z)+finite(sim.offset));sim.heading=wrap(finite(sim.heading,Math.atan(roadSlope(sim.z))));
 sim.speed=clamp(finite(sim.speed),0,maxFor(car));sim.steer=clamp(finite(sim.steer),-1,1);sim.shake=Math.max(0,finite(sim.shake));
 sim.railContact=false;sim.obstacleContact=null;sim.offroadRejection=null;
 const old=sim.x-roadX(sim.z),gas=unit(input?.gas),brake=unit(input?.brake),steer=clamp(finite(input?.steer),-1,1);
 const n=Math.max(1,Math.ceil(dt/SPORT_STEP-1e-9));
 for(let i=0;i<n;i++)freeRoamSubstep(sim,car,profile,gas,brake,steer,dt/n,surface,input?.engineOff===true,unit(input?.handbrake));
 // Safe recovery guard if any step ever produces non-finite coordinates.
 if(!Number.isFinite(sim.x)||!Number.isFinite(sim.z)||!Number.isFinite(sim.offset)){
  const safeZ=0,safeOff=5.25;
  sim.z=safeZ;sim.offset=safeOff;sim.x=roadX(safeZ)+safeOff;sim.heading=Math.atan(roadSlope(safeZ));
  sim.speed=0;sim.lateralSpeed=0;clearFreeRoam(sim);sim.freeRoam=true;sim.offroadRejection='recovery';
 }else sim.lateralSpeed=(sim.offset-old)/dt;
 updateTownRoute(sim);updateRidgeSpurRoute(sim);updateStonegateRoute(sim);syncRoadPose(sim);
}

/** Existing five arguments unchanged. Pass the existing weather state via
 * the optional final {wetness, snow, gradeGravity:true} for surface realism. */
export function stepSteering(sim,car,input,dt,mode='assisted',surface){
 const bed=realSurface(surface)&&surface.snowBed;
 if(!bed||!(dt>0))return integrateSteering(sim,car,input,dt,mode,surface);
 const profile=SPORT[car?.id]||SPORT.sedan;
 bed.begin(sim,profile,surface,input||{},Math.min(dt,MAX_STEP));
 integrateSteering(sim,car,input,dt,mode,surface);
 bed.finish(sim,profile);
}
function integrateSteering(sim,car,input,dt,mode,surface){
 if(input?.engineOff===true&&input.gas!==0)input={...input,gas:0};
 const physical=realSurface(surface);
 if(!physical&&sim.surfaceActive===true)resetSurfaceState(sim);
 dt=clamp(finite(dt),0,MAX_STEP);if(dt===0){syncRoadPose(sim);return;}
 if(mode==='freeroam'){stepFreeRoam(sim,car,input,dt,surface);return;}
 if(sim.freeRoam)clearFreeRoam(sim);
 else {if(sim.ridgeSpurRoute)delete sim.ridgeSpurRoute;if(sim.stonegateRoute)delete sim.stonegateRoute;}
 if(mode==='drift'||mode==='sport'){stepSport(sim,car,input,dt,surface);return;}
 if(sim.driftActive)resetDriftState(sim);
 const limit=maxFor(car),profile=profileFor(car),handling=clamp(finite(car?.handling,1),.5,1.5);
 const gas=clamp(finite(input?.gas),0,1),brake=clamp(finite(input?.brake),0,1);
 const oldSpeed=clamp(finite(sim.speed),0,limit);
 const oldZ=finite(sim.z),oldX=finite(sim.x,roadX(oldZ)+finite(sim.offset));
 const oldOff=oldX-roadX(oldZ),oldY=roadY(oldZ),slope=roadSlope(oldZ),tangent=Math.atan(slope);
 const previousSlip=finite(sim._directSlip);
 const oldHeading=finite(sim.heading,tangent)-previousSlip;
 sim.x=oldX;sim.z=oldZ;sim.heading=oldHeading;
 sim.steer=mix(clamp(finite(sim.steer),-1,1),clamp(finite(input?.steer),-1,1),ease(7,dt));
 sim.shake=Math.max(0,finite(sim.shake));
 // Tour/manual retain their intentionally accessible direct steering but
 // share the same longitudinal ground speed and wet/snow/grade friction envelope.
 const wetness=physical?unit(surface.wetness):0,snow=physical?unit(surface.snow):0,grade=physical?roadGrade(oldZ):0;
 const normal=physical?1/Math.hypot(1,grade):1,wet=physical?wetGripFactor(oldSpeed,wetness):1;
 const weatherGrip=physical?wet*snowGripFactor(oldSpeed,snow):1;
 const headingForGrade=mode==='manual'?oldHeading:tangent;
 const gravity=physical&&surface.gradeGravity===true?gradeAlongAcceleration(grade,headingForGrade):0;
 const sideGravity=physical&&surface.gradeGravity===true?gradeSideAcceleration(grade,headingForGrade):0;
 const shoulderScale=physical?1-.28*smooth((Math.abs(oldOff)-5.9)/.72):1;
 const scale=normal*shoulderScale*packedGripScale(oldX,oldZ,oldHeading,SPORT[car?.id]||SPORT.sedan,snow,unit(surface?.rain))*(surface?.snowBed?.grip??1);
 const hand=unit(input?.handbrake);
 const pull=pullRear(sim,hand,dt,finite(input?.steer),gas,oldSpeed,weatherGrip,physical&&!input?.engineOff);
 const throttle=gas*(1-Math.max(hand,sim.handbrake)),stop=Math.max(brake,.66*sim.handbrake);
 sim.speed=physical?speedCore(car,oldSpeed,throttle,stop,dt,wetness,scale,gravity,1,snow,surface.driveline):stepSpeed(car,oldSpeed,gas,brake,dt);
 // Trapezoidal travel integrates the speed through an accelerating/decelerating
 // step. If braking finishes within this tick, use only its moving fraction.
 let moving=dt;
 if(oldSpeed>0&&sim.speed===0){
  const decel=-(acceleration(profile,limit,oldSpeed,throttle,stop,scale*weatherGrip,1,surface?.driveline)+gravity);
  if(decel>1e-9)moving=Math.min(dt,oldSpeed/decel);
 }
 const travel=(oldSpeed+sim.speed)*.5*moving;
 let shoulder=false;
 if(mode==='manual'){
  // Forward-only, player-controlled yaw. The road-relative envelope and edge
  // guard prevent U-turns or crossing the cliff barrier at arcade speeds.
  const baseYaw=(.28+.62*(1-clamp(sim.speed/limit,0,1)))*handling*Math.min(1,sim.speed/3);
  const yawRate=physical?Math.min(baseYaw*weatherGrip,G*(SPORT[car?.id]?.mu||.98)*scale*weatherGrip/Math.max(3,sim.speed)):baseYaw;
  sim.heading=clamp(oldHeading-sim.steer*(1-.27*sim.handbrake)*yawRate*dt,tangent-.60,tangent+.60);
  const midHeading=(oldHeading+sim.heading)*.5,cosHeading=Math.cos(midHeading);
  const run=manualRun(oldZ,cosHeading,travel);
  sim.x=oldX-Math.sin(midHeading)*run;
  sim.z=oldZ-cosHeading*run;
  let off=sim.x-roadX(sim.z);
  if(Math.abs(off)>ROAD_EDGE){
   shoulder=true;off=clamp(off,-ROAD_EDGE,ROAD_EDGE);
   // Resolve at the boundary while retaining the original distance budget.
   sim.z=advanceAlongRoad(oldX,oldZ,off,travel);sim.x=roadX(sim.z)+off;
   sim.heading=mix(sim.heading,Math.atan(roadSlope(sim.z)),ease(3.5,dt));
  }
  sim.offset=off;sim.lateralSpeed=(off-oldOff)/dt;
 }else{
  // Assisted mode still follows the analytic road tangent. The existing
  // lateral assist remains responsive while keeping its shared speed budget.
  const lateralMax=(2.4+Math.min(sim.speed,45)*.144)*handling;
  const desired=sim.steer*(1-.27*sim.handbrake)*lateralMax*Math.min(1,sim.speed/4)*(physical?Math.sqrt(weatherGrip*scale):1);
  const lat=mix(finite(sim.lateralSpeed),desired,ease(6-3*sim.handbrake,dt));
  const shift=clamp(lat*dt,-travel*.72,travel*.72);
  let off=oldOff+shift;
  if(Math.abs(off)>ROAD_EDGE){shoulder=true;off=clamp(off,-ROAD_EDGE,ROAD_EDGE);}
  sim.z=advanceAlongRoad(oldX,oldZ,off,travel);sim.x=roadX(sim.z)+off;
  sim.offset=off;sim.lateralSpeed=shoulder?0:(off-oldOff)/dt;
  // This is the actual horizontal tangent of the solved motion. Smoothing
  // keeps automatic steering response continuous through bends and hill crests.
  const roadHeading=Math.atan(roadSlope(sim.z));
  const actualHeading=travel>1e-7?Math.atan2(oldX-sim.x,oldZ-sim.z):roadHeading;
  const heading=mix(roadHeading,actualHeading,clamp(sim.speed/6,0,1));
  sim.heading=mix(oldHeading,heading,ease(7,dt));
 }
 // Shoulder friction/contact shares the same finite speed scale, never a
 // reverse impulse. Position and trip distance describe actual world metres.
 if(shoulder){sim.speed=Math.max(0,sim.speed-9*dt);sim.shake=Math.max(sim.shake,.11);resetHandbrake(sim);}
 // Assisted steering owns the trajectory. Integrate body yaw separately
 // and remove only that offset before solving the next road tangent.
 sim.velocityHeading=sim.heading;
 const beta=shoulder||sim.speed<5?0:mix(previousSlip,-.44*pull,ease(pull?8:6,dt));
 sim._directSlip=sim.slipAngle=sim.rearSlip=Math.abs(beta)>.0001?beta:0;
 sim.heading+=sim._directSlip;
 sim.drifting=sim.speed>6&&Math.abs(sim.slipAngle)>.105;
 sim.rearGrip=(1-.69*sim.handbrake)*(1-.57*smooth(Math.abs(beta)/.4));
 sim.powerSlip=gas*smooth(Math.abs(beta)/.35);
 syncRoadPose(sim);
 sim.distance=Math.max(0,finite(sim.distance))+Math.hypot(sim.x-oldX,sim.y-oldY,sim.z-oldZ);
 if(physical){
  // Direct steering modes are trajectory assists. Report longitudinal
  // tyre/grade state, not invented lateral slip or per-wheel telemetry.
  const sp=SPORT[car?.id]||SPORT.sedan,tireA=(sim.speed-oldSpeed)/dt-gravity;
  const load=clamp(sp.b/(sp.a+sp.b)-tireA/(G*normal)*sp.cg/(sp.a+sp.b),.34,.72);
  recordSurface(sim,wetness,wet,scale*weatherGrip,gravity,sideGravity,load,0,1,1,clamp(tireA,-G*sp.mu*scale*weatherGrip,G*sp.mu*scale*weatherGrip),0,G*sp.mu*scale*weatherGrip);
 }
}
