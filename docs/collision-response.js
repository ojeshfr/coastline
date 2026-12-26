// Optional, forward-only traffic contact feedback. A conservative player
// impulse approximation, NOT a rigid-body collision solver: AI is scripted,
// no damage/deformation, no rebound/teleport, no full momentum conservation.
import {roadSlope} from './road.js';
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),abs=Math.abs;
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));
const smooth=t=>t*t*(3-2*t);
// Fictional vehicle class masses (kg), not attributed OEM specifications.
const MASS=Object.freeze({gt:1560,apex:1390,sedan:1510,suv:2060,porsche:1580,van:2450});
const massFor=id=>Object.hasOwn(MASS,id)?MASS[id]:MASS.sedan;

export function describeSweptImpact(x0,y0,x1,y1,w,h,dt,playerSpeed,actorSpeed,actorType,actorDir){
  if(![x0,y0,x1,y1,w,h,dt].every(Number.isFinite)||w<=0||h<=0)return null;
  const dx=x1-x0,dy=y1-y0;
  // Slab entry times on the EXISTING expanded box. Normal points from the
  // player toward the other body. Simultaneous corner entries choose a blend.
  const sx=abs(dx)>1e-8?-Math.sign(dx):0,sy=abs(dy)>1e-8?-Math.sign(dy):0;
  const tx=sx?(sx*w-x0)/dx:-Infinity,ty=sy?(sy*h-y0)/dy:-Infinity;
  let nx=0,ny=0,t=clamp(Math.max(tx,ty),0,1);
  if(abs(x0)<=w&&abs(y0)<=h){
    // Already overlapping at the first observed contact: use closest face.
    const px=w-abs(x0),py=h-abs(y0);
    if(px<py){nx=Math.sign(x0)||sx||1;}
    else{ny=Math.sign(y0)||sy||-1;}
    t=0;
  }else if(abs(tx-ty)<.015&&sx&&sy){nx=sx*Math.SQRT1_2;ny=sy*Math.SQRT1_2;}
  else if(tx>ty){nx=sx;}
  else{ny=sy;}
  if(nx===0&&ny===0)return null;
  // Relative motion is sampled along the actual swept road-plane trajectory,
  // not a sum of scalar speeds (same-direction traffic differs from oncoming).
  // Protection against respawn/jump artefacts: no closure above total speeds.
  const vcap=clamp(finite(playerSpeed),0,150)+clamp(finite(actorSpeed),0,100)+2;
  const relX=dt>0?clamp(dx/dt,-vcap,vcap):0,relY=dt>0?clamp(dy/dt,-vcap,vcap):0;
  const closing=clamp(-(relX*nx+relY*ny),0,vcap);
  const tangent=clamp(abs(-relX*ny+relY*nx),0,vcap);
  return Object.freeze({normalSide:nx,normalAlong:ny,closing,tangent,
    offsetSide:clamp((x0+t*dx)/w,-1,1),offsetAlong:clamp((y0+t*dy)/h,-1,1),
    actorType:Object.hasOwn(MASS,actorType)?actorType:'sedan',actorDirection:actorDir<0?-1:1});
}

export function applyTrafficImpact(sim,car,event){
  if(!sim)return null;
  if(!event||![event.normalSide,event.normalAlong,event.closing,event.tangent].every(Number.isFinite)||
    abs(Math.hypot(event.normalSide,event.normalAlong)-1)>.015){
    // Identical response if an older traffic adapter supplies only a boolean.
    sim.speed*=.42;sim.shake=.72;sim.lateralSpeed*=.3;return null;
  }
  const before=Math.max(0,finite(sim.speed)),route=Math.atan(roadSlope(finite(sim.z)));
  const body=finite(sim.heading,route),velocity=sim.driftActive||sim.freeRoam?finite(sim.velocityHeading,body):body;
  const rel=wrap(velocity-route),bodyRel=wrap(body-route);
  const nx=event.normalSide,ny=event.normalAlong;
  const fside=-Math.sin(rel),falong=-Math.cos(rel);
  const bodySide=nx*Math.cos(bodyRel)-ny*Math.sin(bodyRel);
  const bodyFront=-nx*Math.sin(bodyRel)-ny*Math.cos(bodyRel);
  const approach=clamp(nx*fside+ny*falong,-1,1);
  const closing=clamp(event.closing,0,150),tangent=clamp(event.tangent,0,150);
  const massShare=massFor(event.actorType)/(massFor(car?.id)+massFor(event.actorType));
  // Collision normal: low restitution against the fictional mass ratio.
  // The AI is deliberately not shoved into other traffic; add a stronger
  // absorbing response for front contacts against its scripted lane path.
  const impulse=closing*(1.06*massShare);
  const forwardLoss=closing*clamp(.76+.48*(massShare-.5),.64,.88)*Math.max(0,approach);
  // Small tangential scrub only on genuine closing contact, no drag simply
  // because two co-travelling broadphase boxes overlap. A rear impact cannot
  // boost the player; losses remain at or below its actual current speed.
  const scrub=.10*impulse*(1-abs(approach))*smooth(clamp(tangent/5,0,1));
  const loss=clamp(forwardLoss+scrub,0,before);
  sim.speed=before-loss;
  const severity=smooth(clamp(impulse/15,0,1));
  const shake=clamp(.055+.80*Math.sqrt(severity),.055,.855);
  sim.shake=Math.max(finite(sim.shake),shake);
  const pulse=clamp(.045+.70*Math.sqrt(severity),0,.745);
  sim.impactKickSide=clamp(finite(sim.impactKickSide)-bodySide*pulse,-1,1);
  sim.impactKickFront=clamp(finite(sim.impactKickFront)+bodyFront*pulse,-1,1);
  sim.lateralSpeed=finite(sim.lateralSpeed)*(1-.65*severity);
  if(sim.driftActive&&sim.speed>1.5&&closing>.04){
    // Bounded change to ACTUAL travel direction and yaw rate, not body pose
    // or steering input. Steering and V11 wet tyre recovery stay in charge.
    const componentSide=before*fside-nx*impulse,componentForward=-before*falong+ny*impulse;
    let delta=componentForward>0?wrap(-Math.atan2(componentSide,componentForward)-rel):0;
    delta=clamp(delta,-.13,.13)*smooth(clamp((sim.speed-1.5)/5,0,1));
    const candidate=clamp(rel+delta,-Math.max(.96,abs(rel)),Math.max(.96,abs(rel)));
    const next=route+candidate,prior=abs(wrap(body-velocity));
    // Never enlarge an existing severe slip envelope.
    if(abs(wrap(body-next))<=Math.max(.96,prior)){
      sim.velocityHeading=next;sim.slipAngle=wrap(body-next);
    }
    const frontArm=-clamp(finite(event.offsetAlong),-1,1);
    const sideArm=clamp(finite(event.offsetSide),-1,1);
    const yawLever=clamp(-frontArm*bodySide+sideArm*bodyFront,-1,1);
    sim.driftYawRate=clamp(finite(sim.driftYawRate)+yawLever*Math.min(.21,impulse*.034),-1.34,1.34);
  }
  return Object.freeze({closing,impulse,loss,severity,direction:bodySide,frontal:bodyFront});
}

// Once per fixed tick, not per rendered frame. No new writes in an untouched
// simulation before its first contact; clear residual values on car reset.
export function decayImpactFeedback(sim,dt){
  const k=Math.exp(-9.5*clamp(finite(dt),0,.1));
  for(const name of ['impactKickSide','impactKickFront']){
    if(!Object.hasOwn(sim,name))continue;const value=finite(sim[name])*k;
    if(abs(value)<1e-5)delete sim[name];else sim[name]=value;
  }
}
export function resetImpactFeedback(sim){
  for(const name of ['impactKickSide','impactKickFront'])if(Object.hasOwn(sim,name))delete sim[name];
}
