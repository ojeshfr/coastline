// Struck-traffic reaction. A bounded, scripted approximation, not a rigid-body
// solver: it reads the frozen impact record that traffic.js already built and
// changes only the struck actor. Pure math, no randomness, no new meshes.
// Frame: (side, along) = (route right, route +z); the normal points from the
// player to the actor, so the actor is pushed along +normal.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),abs=Math.abs;
const smooth=t=>t*t*(3-2*t);
// Same fictional class masses as collision-response.js. The player's class is
// not known to traffic, so it is taken as a nominal sedan.
const MASS=Object.freeze({gt:1560,apex:1390,sedan:1510,suv:2060,porsche:1580,van:2450});
const PLAYER_MASS=MASS.sedan,LANE_HALF=1.75,EDGE=.05,PEAK=.45,FADE=2.5;

export const HIT_TIME=3.5,HIT_BRAKE_TIME=1.4,HIT_BRAKE=-2.6;
export const MAX_SHOVE=.9,MAX_KICK=.12,MAX_GAIN=6,MAX_LOSS=12;

/** Start a reaction. Changes a.v at once and returns the new hit record, or
 * null for a barely-closing contact. `lateral` false means longitudinal only
 * (town route). A repeat hit starts from the present offset, without a jump. */
export function startHit(a,event,lateral){
  if(!event||![event.normalSide,event.normalAlong,event.closing,event.offsetSide,event.offsetAlong].every(Number.isFinite))return null;
  const closing=clamp(event.closing,0,150);
  if(closing<.3)return null;
  const nx=event.normalSide,ny=event.normalAlong;
  const mass=Object.hasOwn(MASS,event.actorType)?MASS[event.actorType]:MASS.sedan;
  const impulse=closing*1.06*PLAYER_MASS/(PLAYER_MASS+mass);
  // Positive along the struck car's own travel (rear hit). Never reverses.
  a.v=Math.max(0,a.v+clamp(impulse*ny*a.dir,-MAX_LOSS,MAX_GAIN));
  const gate=smooth(clamp((closing-.3)/1.7,0,1));
  // Contact point relative to the actor is minus the recorded offset. Result is
  // a three.js yaw (rotation about +Y), independent of travel direction.
  const lever=clamp(event.offsetSide*ny-event.offsetAlong*nx,-1,1);
  const old=a.hit;
  return {t:0,lateral:!!lateral,
    carryShove:lateral&&old?old.offset:0,carryKick:lateral&&old?old.yaw:0,
    shove:lateral?clamp(impulse*nx*.25,-MAX_SHOVE,MAX_SHOVE):0,
    kick:lateral?MAX_KICK*lever*gate:0,
    offset:lateral&&old?old.offset:0,yaw:lateral&&old?old.yaw:0,
    applied:old?old.applied:0,
    side:(Math.sign(nx)||1)*(a.dir<0?1:-1)};
}

/** Advance the decaying shove and yaw pulses. False once the hit is over. */
export function advanceHit(hit,dt){
  hit.t+=dt;
  if(hit.t>=HIT_TIME){hit.offset=0;hit.yaw=0;return false;}
  const u=hit.t/PEAK,pulse=u*Math.exp(1-u),keep=Math.exp(-u);
  const fade=1-smooth(clamp((hit.t-FADE)/(HIT_TIME-FADE),0,1));
  hit.offset=clamp(hit.carryShove*keep+hit.shove*pulse,-MAX_SHOVE,MAX_SHOVE)*fade;
  hit.yaw=clamp(hit.carryKick*keep+hit.kick*pulse,-MAX_KICK,MAX_KICK)*fade;
  return true;
}

/** Shoved lateral position. The yawed body stays inside the lane (or the two
 * reserved lanes, `laneA`..`laneB`, during a change). Never moves `base` inward. */
export function shovedLateral(base,hit,laneA,laneB,width,length){
  const k=abs(hit.yaw);
  const room=Math.max(0,LANE_HALF-width*.5*Math.cos(k)-length*.5*Math.sin(k)-EDGE);
  const lo=Math.min(base,Math.min(laneA,laneB)-room),hi=Math.max(base,Math.max(laneA,laneB)+room);
  return clamp(base+hit.offset,lo,hi);
}
