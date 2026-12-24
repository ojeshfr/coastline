// Coastline — deterministic arcade-sim dynamics, SI units throughout. The
// renderer cannot alter steering, speed, road limits or the simulation clock.
import {roadX,roadSlope} from './road.js';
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

// Solve the actual forward horizontal displacement for a requested lateral
// road offset. Analytic local tangent supplies a good starting root, then two
// bounded Newton corrections use the same roadX derivative as the scenery.
// This is important: lane steering and curved-road tracking must not add
// distance on top of the displayed speed (e.g. 100 km/h = 27.777... m/s).
function advanceAlongRoad(x,z,offset,travel){
 if(travel<1e-9)return z;
 const q=roadX(z)+offset-x,s=roadSlope(z),den=1+s*s;
 const disc=Math.max(0,den*travel*travel-q*q);
 let next=z+Math.min(0,(-s*q-Math.sqrt(disc))/den);
 for(let i=0;i<2;i++){
  const dx=roadX(next)+offset-x,dz=next-z;
  const deriv=2*(dx*roadSlope(next)+dz);
  if(Math.abs(deriv)>1e-9)next=clamp(next-(dx*dx+dz*dz-travel*travel)/deriv,z-travel,z);
 }
 return next;
}

export function stepSteering(sim,car,input,dt,mode='assisted'){
 dt=clamp(finite(dt),0,MAX_STEP);if(dt===0)return;
 const limit=maxFor(car),profile=profileFor(car),handling=clamp(finite(car?.handling,1),.5,1.5);
 const gas=clamp(finite(input?.gas),0,1),brake=clamp(finite(input?.brake),0,1);
 const oldSpeed=clamp(finite(sim.speed),0,limit);
 const oldZ=finite(sim.z),oldX=finite(sim.x,roadX(oldZ)+finite(sim.offset));
 const oldOff=oldX-roadX(oldZ),slope=roadSlope(oldZ),tangent=Math.atan(slope);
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
  const midHeading=(oldHeading+sim.heading)*.5;
  sim.x=oldX-Math.sin(midHeading)*travel;
  sim.z=oldZ-Math.cos(midHeading)*travel;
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
  const heading=Math.atan(roadSlope(sim.z))-Math.atan2(sim.lateralSpeed,Math.max(6,sim.speed));
  sim.heading=mix(oldHeading,heading,ease(7,dt));
 }
 // Shoulder friction/contact shares the same finite speed scale, never a
 // reverse impulse. Position and trip distance describe actual world metres.
 if(shoulder){sim.speed=Math.max(0,sim.speed-9*dt);sim.shake=Math.max(sim.shake,.11);}
 sim.distance=Math.max(0,finite(sim.distance))+Math.hypot(sim.x-oldX,sim.z-oldZ);
}
