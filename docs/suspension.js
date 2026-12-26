// Coastline V14: render-only sprung-body attitude, evolved at the game
// simulation's fixed tick. No writes to vehicle state, force feedback,
// wheel anchors, collision envelopes, body/world position or camera geometry.
const G=9.80665,TAU=2*Math.PI;
const cap=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),finite=(v,f=0)=>Number.isFinite(v)?v:f;
const abs=Math.abs;
const modal=(f,zeta,radius,lever,maxAngle)=>{
  const omega=TAU*f;
  // I=m_s*k², K=I*omega², C=2*zeta*I*omega. The static moment
  // m_s*a*lever gives theta = a*lever/(k²*omega²). m_s cancels.
  return Object.freeze({f,zeta,radius,lever,maxAngle,omega,decay:zeta*omega,
    damped:omega*Math.sqrt(1-zeta*zeta),gain:lever/(radius*radius*omega*omega)});
};
const profile=(pitch,roll,halfWheelbase,halfTrack,travel)=>Object.freeze({
  pitch:modal(...pitch),roll:modal(...roll),halfWheelbase,halfTrack,travel
});
// Fictional, deliberately conservative sprung-body modes. Different class
// frequencies and moment arms express platform stiffness, not copied OEM data.
// [frequency Hz, damping ratio, gyration radius m, effective moment arm m,
// angular stop rad]; wheelbase/track and angular bounds come from existing
// Coastline V11 handling dimensions and previous detailed visual limits.
export const SUSPENSION_PROFILES=Object.freeze({
  gt:profile([1.65,.76,1.08,.34,.030],[1.90,.74,.68,.28,.038],1.345,.815,.064),
  apex:profile([2.05,.78,1.02,.26,.022],[2.20,.78,.68,.19,.030],1.34,.86,.046),
  porsche:profile([1.95,.77,1.04,.28,.025],[2.06,.77,.68,.23,.033],1.2255,.79,.051),
  sedan:profile([1.50,.72,1.12,.37,.035],[1.63,.70,.70,.31,.045],1.385,.775,.077),
  suv:profile([1.32,.70,1.10,.43,.040],[1.45,.72,.77,.39,.050],1.38,.805,.091)
});
const idFor=car=>Object.hasOwn(SUSPENSION_PROFILES,car?.id)?car.id:'sedan';

export function bodyForcing(sim){
  if(!sim)return {longitudinal:0,lateral:0};
  // V11 records available longitudinal/lateral force per mass in the
  // travel frame. Remove gravity (it is already absent from these fields)
  // and rotate the actual tire force into the car body frame. Positive
  // beta means velocity to the body's right, and positive lateral is right.
  let longitudinal=finite(sim.acceleration),lateral=finite(sim.lateralAcceleration);
  if(sim.surfaceActive&&Number.isFinite(sim.tyreLongG)){
    longitudinal=G*sim.tyreLongG;
    if(sim.driftActive&&Number.isFinite(sim.tyreLateralG)){
      const ax=longitudinal,ay=G*sim.tyreLateralG,beta=cap(finite(sim.slipAngle),-1.25,1.25),c=Math.cos(beta),s=Math.sin(beta);
      longitudinal=ax*c-ay*s;
      lateral=ax*s+ay*c;
    }
    // Direct-steering modes intentionally lack a true lateral tire force.
    // Keep their existing bounded trajectory acceleration proxy instead.
  }
  // Brake-holding at rest / idle should not permanently squat, roll or pitch.
  // Allow a real braking pulse to persist as speed reaches zero; the spring
  // settles when the next stationary fixed tick's measured force becomes zero.
  return {longitudinal:cap(longitudinal,-1.15*G,1.15*G),lateral:cap(lateral,-1.15*G,1.15*G)};
}
function targetAngles(p,force){
  let pitch=cap(-force.longitudinal*p.pitch.gain,-p.pitch.maxAngle,p.pitch.maxAngle);
  let roll=cap(-force.lateral*p.roll.gain,-p.roll.maxAngle,p.roll.maxAngle);
  // Small-angle corner travel limit, shared between dive and roll so a
  // diagonal max-load combination cannot move the body twice the allowance.
  const travel=abs(pitch)*p.halfWheelbase+abs(roll)*p.halfTrack;
  if(travel>p.travel){const factor=p.travel/travel;pitch*=factor;roll*=factor;}
  return {pitch,roll};
}
function stepMode(position,velocity,target,dt,mode){
  // Analytic held-input underdamped second-order solution, no Euler drift;
  // exact across 30/60/120Hz for the same piecewise constant load.
  const e=position-target,a=mode.decay,w=mode.damped,p=mode.omega;
  const d=Math.exp(-a*dt),c=Math.cos(w*dt),s=Math.sin(w*dt);
  let next=target+d*(e*c+(velocity+a*e)*s/w);
  let rate=d*(velocity*c-(a*velocity+p*p*e)*s/w);
  if(abs(next)>mode.maxAngle){next=cap(next,-mode.maxAngle,mode.maxAngle);if(rate*next>0)rate=0;}
  return [next,rate];
}
export class SuspensionResponse {
  constructor(){this.state={pitch:0,roll:0};this.reset();}
  reset(car){
    this._id=car?idFor(car):null;this.state.pitch=0;this.state.roll=0;
    this._pitchRate=0;this._rollRate=0;return this.state;
  }
  // state is read-only to consumers by contract (mutated in place to avoid
  // per-frame snapshot allocation). Perception/physics remain decoupled.
  step(car,sim,dt,enabled=true){
    if(enabled!==true)return this.reset(car);
    const id=idFor(car),p=SUSPENSION_PROFILES[id];
    if(id!==this._id)this.reset(car);
    dt=cap(finite(dt),0,.1);if(!dt)return this.state;
    const target=targetAngles(p,bodyForcing(sim));
    let [pitch,pr]=stepMode(this.state.pitch,this._pitchRate,target.pitch,dt,p.pitch);
    let [roll,rr]=stepMode(this.state.roll,this._rollRate,target.roll,dt,p.roll);
    const travel=abs(pitch)*p.halfWheelbase+abs(roll)*p.halfTrack;
    if(travel>p.travel){
      // Dissipative bump stop for modest transient overshoot; no added
      // energy or feedback to the tyre model.
      const factor=p.travel/travel;pitch*=factor;roll*=factor;
      if(pitch*pr>0)pr=0;if(roll*rr>0)rr=0;
    }
    this.state.pitch=pitch;this.state.roll=roll;
    this._pitchRate=pr;this._rollRate=rr;return this.state;
  }
  snapshot(){return Object.freeze({pitch:this.state.pitch,roll:this.state.roll,
    pitchRate:this._pitchRate,rollRate:this._rollRate});}
}
