// Coastline — deterministic arcade-sim dynamics, SI units throughout. The
// renderer cannot alter steering, speed, road limits or the simulation clock.
import {roadX,roadSlope,roadY,roadGrade,roadPitch,roadRoll} from './road.js';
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
 apex: Object.freeze({traction:8.50,power:225,rolling:.135,brakeG:.98}),
 sedan:Object.freeze({traction:4.75,power:93,rolling:.15,brakeG:.88}),
 suv:  Object.freeze({traction:3.80,power:67,rolling:.17,brakeG:.83}),
});
const DEFAULT=Object.freeze({traction:4.8,power:95,rolling:.15,brakeG:.87});
const profileFor=car=>PROFILES[car?.id]||DEFAULT;
const maxFor=car=>Math.max(1,finite(car?.maxSpeed,180)/3.6);

function acceleration(profile,limit,v,gas,brake){
 const {traction,power,rolling,brakeG}=profile;
 // F = P/v in the power band; torque/traction limits dominate low speeds.
 // A gentle 0–18 km/h launch ramp avoids delivering peak force from rest.
 const launch=.84+.16*Math.min(v/5,1),
       wheelForce=Math.min(traction*launch,power/Math.max(1,v));
 const pedal=gas*(1-brake), // Brake overrides opposing throttle at full input.
       drive=wheelForce*pedal;
 const k=Math.max(0,(power/limit-rolling)/(limit*limit));
 const drag=rolling+k*v*v;
 // Closed-throttle engine braking is modest; no speed hold or hidden boost.
 const engine=(.16+.004*v)*(1-pedal);
 const tireBrake=G*brakeG;
 return clamp(drive-drag-engine-tireBrake*brake,-tireBrake,traction);
}

/** v and return value are m/s, dt in seconds, pedals in [0,1].
 * Midpoint integration keeps response consistent at the simulation's 60 Hz
 * and alternate 30/120 Hz test rates. A single tick is bounded to 100 ms. */
export function stepSpeed(car,v,gas,brake,dt){
 const limit=maxFor(car),profile=profileFor(car),seconds=clamp(finite(dt),0,MAX_STEP);
 v=clamp(finite(v),0,limit);gas=clamp(finite(gas),0,1);brake=clamp(finite(brake),0,1);
 const a=acceleration(profile,limit,v,gas,brake);
 const mid=clamp(v+a*seconds*.5,0,limit);
 return clamp(v+acceleration(profile,limit,mid,gas,brake)*seconds,0,limit);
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
 sim.y=roadY(z);sim.roadGrade=roadGrade(z);
 sim.roadPitch=roadPitch(z,heading);sim.roadRoll=roadRoll(z,heading);
 return sim;
}

// Solve true three-dimensional displacement for a requested lane offset.
// Both scenery derivatives enter the tangent estimate and exact chord root.
// Curves, grades and lateral movement share the same physical metres budget
// (e.g. 100 km/h = 27.777... m/s even on a hill). Engine/braking calibration
// remains level-based: this gentle terrain pass does not simulate gravity.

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
 gt:Object.freeze({a:1.25,b:1.44,mu:1.04,rearDrive:.90,powerSlide:1,cf:42,cr:44,inertia:1.54,cg:.46,halfW:.955,halfL:2.31}),
 apex:Object.freeze({a:1.44,b:1.24,mu:1.10,rearDrive:.84,powerSlide:.93,cf:47,cr:59,inertia:1.47,cg:.40,halfW:1.00,halfL:2.27}),
 sedan:Object.freeze({a:1.20,b:1.57,mu:.98,rearDrive:.30,powerSlide:.12,cf:39,cr:45,inertia:1.73,cg:.50,halfW:.915,halfL:2.32}),
 suv:Object.freeze({a:1.22,b:1.54,mu:.94,rearDrive:.52,powerSlide:.28,cf:35,cr:40,inertia:2.04,cg:.65,halfW:.97,halfL:2.29}),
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

/** Clear optional drift state on reset, garage selection and mode changes.
 * `heading` is body yaw; `velocityHeading` is the actual horizontal ground
 * velocity direction. Positive slipAngle and positive driftYawRate signify
 * rightward velocity relative to the body, and rightward yaw respectively. */
export function resetDriftState(sim){
 sim.driftActive=false;sim.drifting=false;sim.spinRecovery=false;
 sim.velocityHeading=finite(sim.heading,Math.atan(roadSlope(finite(sim.z))));
 sim.slipAngle=0;sim.driftYawRate=0;sim.frontSlip=0;sim.rearSlip=0;
 sim.driftLateralG=0;sim.driftGrip=1;sim.frontGrip=1;sim.rearGrip=1;sim.powerSlip=0;sim.handbrake=0;sim.wheelSteer=0;sim.driftTravelBudget=0;
 sim._sportVehicle=null;sim._sportX=finite(sim.x);sim._sportZ=finite(sim.z);
 return sim;
}

function sportSubstep(sim,car,profile,gas,brake,steer,hand,h){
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
 const roadGrip=1-.43*smooth01((Math.abs(off)+footprint-6.80)/.68);
 const grip=profile.mu*G*roadGrip;sim.driftGrip=roadGrip;
 // Preserve the existing calibrated power envelope in the straight-line
 // case. Handbrake physically drains speed and breaks rear-axle lateral grip.
 const raw=stepSpeed(car,speed,gas*(1-.78*hb),brake,h);
 const baseA=(raw-speed)/h,handDrag=hb*(2.35+1.05*smooth01(speed/12));
 const requested=clamp(baseA-handDrag,-grip,grip);
 const lateralBudget=Math.sqrt(Math.max(0,grip*grip-requested*requested));
 const frontLoad=clamp(profile.b/wb-requested/G*profile.cg/wb,.34,.72);
 const rearLoad=1-frontLoad;
 const drive=Math.max(0,baseA),decel=Math.max(0,-requested);
 const frontUse=(drive*(1-profile.rearDrive)+decel*.66)/(grip*frontLoad+.001);
 const rearUse=(drive*profile.rearDrive+decel*.34)/(grip*rearLoad+.001);
 const frontCap=lateralBudget*frontLoad*combinedFactor(frontUse);
 // Rear torque near its axle traction limit can push a driven tyre from
 // peak adhesion into sliding rubber. This simplified extra rear saturation
 // permits throttle-initiated oversteer in the two fictional sport cars (but
 // cannot create forward power or a slide with zero lateral demand).
 const drivenUsage=drive*profile.rearDrive/(grip*rearLoad+.001);
 // Power-oversteer is easiest at low/mid speed. As acceleration becomes
 // power-limited, the high-speed lateral response stays more progressive.
 const slideRange=1-.65*smooth01((speed-25)/25);
 const powerSlip=profile.powerSlide*slideRange*smooth01((drivenUsage-.55)/.43);
 sim.powerSlip=powerSlip;
 const rearCap=lateralBudget*rearLoad*combinedFactor(rearUse)*(1-.43*powerSlip)*(1-.73*hb);
 sim.frontGrip=frontCap/Math.max(.001,grip*frontLoad);sim.rearGrip=rearCap/Math.max(.001,grip*rearLoad);
 // Body-relative virtual front/rear tyres, right positive. A smooth nonlinear
 // tyre curve caps lateral force; high rear slip loses additional grip rather
 // than indefinitely increasing cornering force beyond tyre saturation.
 const u=Math.max(2.6,speed*Math.cos(beta)),v=speed*Math.sin(beta);
 const af=delta-Math.atan2(v+profile.a*r,u),ar=-Math.atan2(v-profile.b*r,u);
 sim.frontSlip=af;sim.rearSlip=ar;
 const movingGrip=smooth01(speed/4.0);
 const ff=slipForce(af,frontCap,profile.cf,.10)*movingGrip;
 const fr=slipForce(ar,rearCap,profile.cr,.23)*movingGrip;
 const fy=ff*Math.cos(delta)+fr,fx=-ff*Math.sin(delta);
 let sideAccel=clamp(fy*Math.cos(beta)-(fx+requested)*Math.sin(beta),-grip,grip);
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
 let yawDot=(profile.a*ff*Math.cos(delta)-profile.b*fr)/profile.inertia-(.73+.52*counter+speedDamping)*r+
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
 const effectiveSide=clamp(mix(speed*kinematicR,sideAccel,speedBlend),-grip,grip);
 const longitudinalBudget=Math.sqrt(Math.max(0,grip*grip-effectiveSide*effectiveSide));
 const accel=clamp(along,-longitudinalBudget,longitudinalBudget);
 let nextSpeed=clamp(speed+accel*h,0,maxFor(car));
 // Stationary/straight/perfectly coupled state stays on the original power
 // curve, including normal calibrated braking. No tyre drift can add speed.
 if(roadGrip===1&&Math.abs(delta)<1e-9&&Math.abs(beta)<1e-9&&Math.abs(r)<1e-9&&hb<1e-9)nextSpeed=raw;
 let elapsed=h;if(speed>0&&nextSpeed===0&&accel<0)elapsed=Math.min(h,speed/-accel);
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
 sim.driftLateralG=effectiveSide/G;return travel;
}

function stepSport(sim,car,input,dt){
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
 for(let i=0;i<n;i++){budget+=sportSubstep(sim,car,profile,gas,brake,steer,hand,h);g+=sim.driftLateralG;}
 sim.lateralSpeed=(sim.offset-oldOff)/dt;sim.driftLateralG=g/n;sim.driftTravelBudget=budget;
 sim.drifting=sim.speed>6&&Math.abs(sim.slipAngle)>.105&&Math.abs(sim.rearSlip)>.10;
 sim._sportX=sim.x;sim._sportZ=sim.z;syncRoadPose(sim);
}

export function stepSteering(sim,car,input,dt,mode='assisted'){
 dt=clamp(finite(dt),0,MAX_STEP);if(dt===0){syncRoadPose(sim);return;}
 if(mode==='drift'||mode==='sport'){stepSport(sim,car,input,dt);return;}
 if(sim.driftActive)resetDriftState(sim);
 const limit=maxFor(car),profile=profileFor(car),handling=clamp(finite(car?.handling,1),.5,1.5);
 const gas=clamp(finite(input?.gas),0,1),brake=clamp(finite(input?.brake),0,1);
 const oldSpeed=clamp(finite(sim.speed),0,limit);
 const oldZ=finite(sim.z),oldX=finite(sim.x,roadX(oldZ)+finite(sim.offset));
 const oldOff=oldX-roadX(oldZ),oldY=roadY(oldZ),slope=roadSlope(oldZ),tangent=Math.atan(slope);
 const oldHeading=finite(sim.heading,tangent);
 sim.x=oldX;sim.z=oldZ;sim.heading=oldHeading;
 sim.steer=mix(clamp(finite(sim.steer),-1,1),clamp(finite(input?.steer),-1,1),ease(7,dt));
 sim.shake=Math.max(0,finite(sim.shake));
 sim.speed=stepSpeed(car,oldSpeed,gas,brake,dt);
 // Trapezoidal travel integrates the speed through an accelerating/decelerating
 // step. If braking finishes within this tick, use only its moving fraction.
 let moving=dt;
 if(oldSpeed>0&&sim.speed===0){
  const decel=-acceleration(profile,limit,oldSpeed,gas,brake);
  if(decel>1e-9)moving=Math.min(dt,oldSpeed/decel);
 }
 const travel=(oldSpeed+sim.speed)*.5*moving;
 let shoulder=false;
 if(mode==='manual'){
  // Forward-only, player-controlled yaw. The road-relative envelope and edge
  // guard prevent U-turns or crossing the cliff barrier at arcade speeds.
  const yawRate=(.28+.62*(1-clamp(sim.speed/limit,0,1)))*handling*Math.min(1,sim.speed/3);
  sim.heading=clamp(oldHeading-sim.steer*yawRate*dt,tangent-.60,tangent+.60);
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
  const desired=sim.steer*lateralMax*Math.min(1,sim.speed/4);
  const lat=mix(finite(sim.lateralSpeed),desired,ease(6,dt));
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
 if(shoulder){sim.speed=Math.max(0,sim.speed-9*dt);sim.shake=Math.max(sim.shake,.11);}
 syncRoadPose(sim);
 sim.distance=Math.max(0,finite(sim.distance))+Math.hypot(sim.x-oldX,sim.y-oldY,sim.z-oldZ);
}
