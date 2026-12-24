// Pure deterministic arcade dynamics, metres/seconds/radians. The renderer
// cannot affect steering, speed, road boundaries, or the simulation clock.
import {roadX,roadSlope} from './road.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,k)=>a+(b-a)*k;
const ease=(rate,dt)=>1-Math.exp(-rate*dt);
const drag=v=>.19+.0031*v+.00053*v*v;
export function stepSpeed(car,v,gas,brake,dt){
 const limit=car.maxSpeed/3.6,r=clamp(v/limit,0,1),t=r**1.7;
 const thrust=(car.accel*(1-t)+drag(limit)*t)*clamp(gas,0,1);
 return clamp(v+(thrust-drag(v)-13.5*clamp(brake,0,1))*dt,0,limit);
}
export function stepSteering(sim,car,input,dt,mode='assisted'){
 const limit=car.maxSpeed/3.6;
 sim.steer=mix(sim.steer,clamp(input.steer,-1,1),ease(7,dt));
 sim.speed=stepSpeed(car,sim.speed,input.gas,input.brake,dt);
 const slope=roadSlope(sim.z),tangent=Math.atan(slope);
 if(mode==='manual'){
  // Forward-only highway steering with yaw controlled by the player, not lane locking.
  // The yaw envelope keeps driving legible at arcade speeds without permitting U-turns.
  const yawRate=(.28+.62*(1-clamp(sim.speed/limit,0,1)))*car.handling*Math.min(1,sim.speed/3);
  sim.heading=clamp(sim.heading-sim.steer*yawRate*dt,tangent-.60,tangent+.60);
  const before=sim.offset;sim.x-=Math.sin(sim.heading)*sim.speed*dt;sim.z-=Math.cos(sim.heading)*sim.speed*dt;
  let off=sim.x-roadX(sim.z);if(Math.abs(off)>6.62){
   off=clamp(off,-6.62,6.62);sim.x=roadX(sim.z)+off;sim.speed=Math.max(0,sim.speed-9*dt);
   sim.heading=mix(sim.heading,Math.atan(roadSlope(sim.z)),ease(3.5,dt));sim.shake=Math.max(sim.shake,.11);
  }
  sim.offset=off;sim.lateralSpeed=(off-before)/Math.max(dt,.001);
 }else{
  const lateralMax=(2.4+Math.min(sim.speed,45)*.144)*car.handling;
  const desired=sim.steer*lateralMax*Math.min(1,sim.speed/4);
  sim.lateralSpeed=mix(sim.lateralSpeed,desired,ease(6,dt));let off=sim.offset+sim.lateralSpeed*dt;
  if(Math.abs(off)>6.62){off=clamp(off,-6.62,6.62);sim.speed=Math.max(0,sim.speed-9*dt);sim.lateralSpeed=0;sim.shake=Math.max(sim.shake,.11);}
  sim.offset=off;sim.z-=sim.speed*dt/Math.sqrt(1+slope*slope);sim.x=roadX(sim.z)+off;
  const heading=Math.atan(roadSlope(sim.z))-Math.atan2(sim.lateralSpeed,Math.max(6,sim.speed));
  sim.heading=mix(sim.heading,heading,ease(7,dt));
 }
 sim.distance+=sim.speed*dt;
}
