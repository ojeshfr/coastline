/**
 * Coastline camera rig: original, render-only cinematic framing.
 * Input `sim` is metres, radians, m/s (x, z, heading, speed, lateralSpeed,
 * steer, shake). Driving physics is never modified. Cameras face negative Z.
 *
 * const rig = new CameraRig();
 * rig.update(camera, sim, {dt, mode:'chase'|'cockpit', carHeight:1.25,
 *   chaseStyle:'close'|'wide', driftAware:true, carLength:4.62, carWidth:1.91,
 *   first:false, reducedMotion:false, aspect:camera.aspect, intensity:1});
 * - Style is a follow framing preset, not a speed multiplier. Style changes
 *   blend continuously; do not pass first/reset for a close/wide switch.
 * - Default close for desktop-like aspect >=1.45, otherwise wide. Portrait
 *   uses a conservative wide-derived fit, even when close is selected.
 * - Optional sim.velocityHeading (radians) guides only chase during actual
 *   slip; cockpit stays vehicle-aligned and physics is never touched.
 * - `dt` is elapsed seconds. `first` snaps the springs after an intentional cut.
 * - `intensity` 0..1; reducedMotion overrides it to zero (fixed FOV/dolly,
 *   vehicle-aligned heading, no procedural movement or collision shake).
 * - Garage framing is the caller's responsibility. Mode 'garage' is untouched.
 * - Returns false on invalid input/garage, true when the camera was updated.
 * - Call `reset()` to discard all camera history. Mode changes and jumps reset
 *   automatically. Update camera aspect/view offset in the caller's resize.
 */
import * as THREE from './vendor/three.module.js';
import {roadY,roadSlope,roadPitch,roadRoll} from './road.js';
import {sampleGroundHeight} from './offroad-surface.js';

const TAU=Math.PI*2, DEG=Math.PI/180;
const cap=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const finite=(n,fallback=0)=>Number.isFinite(n)?n:fallback;
const ease=(rate,dt)=>1-Math.exp(-rate*dt);
const angle=n=>((n+Math.PI)%TAU+TAU)%TAU-Math.PI;
const smoothstep=(lo,hi,n)=>{const t=cap((n-lo)/(hi-lo),0,1);return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
const DEFAULTS=Object.freeze({});

// Closed-form critically damped spring. With a held target it gives the same
// motion at 30, 60 and 120 Hz, unlike a frame-dependent lerp/integrator.
class Spring {
  constructor(){this.value=0;this.velocity=0;}
  snap(target){this.value=target;this.velocity=0;return target;}
  step(target,omega,dt){
    const e=this.value-target,c=this.velocity+omega*e,s=Math.exp(-omega*dt);
    this.value=target+(e+c*dt)*s;
    this.velocity=(this.velocity-omega*c*dt)*s;
    return this.value;
  }
}

/** Manage one camera's drive pose. All work is arithmetic, one lookAt and
 * reusable state; no additional draw calls, DOM access, timers or allocations. */
export class CameraRig {
  constructor(){
    this._yaw=new Spring();this._side=new Spring();this._distance=new Spring();
    this._height=new Spring();this._fov=new Spring();this._roll=new Spring();
    this._pitch=new Spring();this._chaseStyle=new Spring();this._drift=new Spring();this._look=new THREE.Vector3();
    this._seat=new THREE.Vector3();this._seatRotation=new THREE.Euler(0,0,0,'YXZ');
    this.reset();
  }
  reset(){
    this._ready=false;this._mode=null;this._x=0;this._z=0;
    this._speed=0;this._prevHeading=0;this._accel=0;this._rate=0;this._clock=0;
  }
  update(camera,sim,options=DEFAULTS){
    if(!camera?.position||!sim||!Number.isFinite(sim.x)||!Number.isFinite(sim.z))return false;
    const mode=options.mode||'chase';
    if(mode==='garage'){this.reset();return false;}
    if(mode!=='chase'&&mode!=='cockpit')return false;
    const dt=cap(finite(options.dt,1/60),0,.10);
    const {x,z}=sim,offroad=sim.freeRoam===true&&sim.offroad===true,y=offroad&&Number.isFinite(sim.y)?sim.y:roadY(z),heading=angle(finite(sim.heading,Math.atan(roadSlope(z))));
    const speed=cap(finite(sim.speed),0,125),steer=cap(finite(sim.steer),-1,1);
    const lateral=cap(finite(sim.lateralSpeed),-14,14);
    const carHeight=cap(finite(options.carHeight,1.25),.75,2.5);
    const carLength=cap(finite(options.carLength,4.62),3.2,6),carWidth=cap(finite(options.carWidth,1.91),1.2,2.5);
    const aspect=cap(finite(options.aspect,finite(camera.aspect,1.6)),.32,4);
    const portrait=cap((1.23-aspect)/.68,0,1);
    // Unusually narrow windows need more steering margin than normal phones.
    // Keep normal iPhone framing unchanged; protect the full car at ~.32–.42.
    const narrow=cap((.42-aspect)/.10,0,1);
    const motion=options.reducedMotion?0:cap(finite(options.intensity,1),0,1);
    const cockpit=mode==='cockpit';
    const cut=!!options.first||!this._ready||mode!==this._mode||
      Math.hypot(x-this._x,z-this._z)>Math.max(12,8+(Math.max(speed,this._speed)+14)*Math.max(dt,1/60));
    if(cut){this._clock=0;this._accel=0;this._rate=0;this._yaw.snap(heading);}
    else if(dt>0){
      const accel=cap((speed-this._speed)/Math.max(.001,dt),-20,13);
      const yawRate=cap(angle(heading-this._prevHeading)/Math.max(.001,dt),-2.2,2.2);
      this._accel+=(accel-this._accel)*ease(6,dt);
      this._rate+=(yawRate-this._rate)*ease(7,dt);
      this._clock+=dt;
    }
    this._mode=mode;this._ready=true;this._x=x;this._z=z;this._speed=speed;this._prevHeading=heading;
    const selectedStyle=options.chaseStyle==='wide'?'wide':options.chaseStyle==='close'?'close':aspect>=1.45?'close':'wide';
    const targetClose=!cockpit&&selectedStyle==='close'?smoothstep(.65,1.42,aspect):0;
    // The style blend itself transitions gently, and the camera's existing
    // range/height/FOV springs continue tracking without resetting yaw/history.
    // Reduced motion deliberately snaps the user-selected framing, not the road.
    const close=cut||motion===0?this._chaseStyle.snap(targetClose):this._chaseStyle.step(targetClose,9,dt);


    // The road has metre-scale lane paint and the simulation advances in m/s.
    // Do not fake extra optical flow by zooming at ordinary road speeds: keep
    // the lens virtually steady through 50–100 km/h, then gently open the view
    // for faster driving. At 50 km/h the camera travels 13.89 m/s; at 100 it
    // travels 27.78 m/s. Expansion begins only above 50 and saturates at 300.
    const expansion=smoothstep(50/3.6,300/3.6,speed);
    const travel=cap(speed/50,0,1),velocity=cap(speed/12,0,1);
    const push=cap(this._accel/7,0,1),brake=cap(-this._accel/11,0,1);
    const turn=cap(.53*steer-.47*this._rate/.85,-1,1)*velocity;
    // Use measured body-vs-velocity slip, not a scripted steering flourish.
    // A bounded fraction of the actual path heading stabilizes the forward road
    // during drift, while the body remains the main framing target. Bias is zero
    // at rest, in cockpit, without velocity data, or with reduced motion/off.
    const slip=Number.isFinite(sim.velocityHeading)?angle(sim.velocityHeading-heading):0;
    const driftAllowed=!cockpit&&options.driftAware!==false&&motion>0&&(sim.driftActive===true||sim.drifting===true);
    const driftTarget=driftAllowed?cap(slip*.38,-mix(.19,.135,close),mix(.19,.135,close))*smoothstep(.105,.58,Math.abs(slip))*smoothstep(4,13,speed)*motion*(1-.55*portrait-.12*narrow):0;
    const driftBias=cut||cockpit||motion===0?this._drift.snap(driftTarget):this._drift.step(driftTarget,6.8,dt);
    const yawTarget=heading+driftBias;
    let yaw=heading;
    if(!cut&&motion>0){
      yaw=this._yaw.step(this._yaw.value+angle(yawTarget-this._yaw.value),cockpit?27:11,dt);
      const baseLag=cockpit?.016:mix(.124,.095,close)-.042*portrait-.034*narrow;
      const limit=(baseLag+Math.abs(driftBias)*.78)*motion,lag=angle(yaw-heading);
      if(Math.abs(lag)>limit)yaw=this._yaw.snap(heading+cap(lag,-limit,limit));
    }else this._yaw.snap(heading);

    const sideTarget=motion*(cockpit?cap(-lateral*.0035,-.030,.030):
      cap(-lateral*.070,-.55,.55)*(1-.28*portrait-.32*narrow-.36*close));
    // Wide retains V7's scenic framing. Close is a physically nearer/lower
    // camera, not a fake world-speed boost or severe fisheye. The model's
    // physical dimensions add only a small safety correction in close mode.
    const shapeAdjust=(carLength-4.62)*.48+(carWidth-1.91)*.52;
    const wideRange=7.05+.62*portrait+Math.max(0,carHeight-1.25)*.30+
      motion*(.62*expansion+.17*push-.12*brake+1.4*narrow);
    const closeRange=4.90+shapeAdjust+Math.max(0,carHeight-1.27)*.20+motion*(.34*expansion+.085*push-.05*brake);
    const rangeTarget=cockpit?0:mix(wideRange,closeRange,close);
    const wideHeight=2.63+.44*carHeight+motion*(-.43-.055*expansion-.063*push+.047*brake);
    const closeHeight=1.66+.28*(carHeight-1.27)+motion*(-.025*expansion-.036*push+.03*brake);
    const heightTarget=cockpit?Math.max(1.08,carHeight*.83)+motion*(-.014*push+.014*brake):mix(wideHeight,closeHeight,close);
    // Keep the same moderate base lens in both chase views, and limit the extra
    // high-speed opening in close mode so its composition remains distinct.
    const baseFov=cockpit?62+10*portrait:55.8+10.2*portrait;
    const fovTarget=baseFov+motion*(cockpit?expansion*(1.9-.6*portrait)+.24*push-.18*brake:
      expansion*mix(9.4-2.6*portrait,6.55,close)+mix(.78,.52,close)*push-mix(.40,.29,close)*brake+3.5*narrow);
    const rollTarget=motion*(-turn*(cockpit?.34:1.25)*DEG);
    const pitchTarget=motion*(cockpit?(.009*push-.008*brake):(.065*push-.048*brake));
    const snap=cut||motion===0;
    const side=snap?this._side.snap(sideTarget):this._side.step(sideTarget,cockpit?19:9,dt);
    const range=snap?this._distance.snap(rangeTarget):this._distance.step(rangeTarget,6.2,dt);
    const height=snap?this._height.snap(heightTarget):this._height.step(heightTarget,cockpit?20:10,dt);
    const fov=snap?this._fov.snap(fovTarget):this._fov.step(fovTarget,cockpit?7.5:6.2,dt);
    const pitch=snap?this._pitch.snap(pitchTarget):this._pitch.step(pitchTarget,cockpit?14:9.5,dt);
    const roll=snap?this._roll.snap(rollTarget):this._roll.step(rollTarget,cockpit?19:10,dt);

    // Suspension washboard and short collision feedback are procedural but
    // deterministic: no wall clock/randomness. Both are small and absent in
    // reduced motion; travel bob vanishes at rest. The scene stays stable
    // because the camera anchor follows z directly rather than smearing speed.
    const wave=motion*travel*(Math.sin(z*.169)*.62+Math.sin(z*.391)*.38);
    const bob=(cockpit?.008:.025)*wave;
    const impact=cut?0:motion*cap(finite(sim.shake),0,1);
    // Road contact still provides the familiar isotropic vibration. Actual
    // traffic contact can optionally add a small signed, decaying body kick.
    // Reduced motion/camera cuts disable both; no change to chase aim/physics.
    const kickX=cut?0:motion*cap(finite(sim.impactKickSide),-1,1);
    const kickY=cut?0:motion*cap(finite(sim.impactKickFront),-1,1);
    const shX=impact*Math.sin(this._clock*43.7)*(cockpit?.022:.094)+kickX*(cockpit?.012:.048);
    const shY=impact*Math.cos(this._clock*36.1)*(cockpit?.016:.082)-kickY*(cockpit?.008:.024);
    const shRoll=(impact*Math.sin(this._clock*38.6)*(cockpit?.16:.53)+kickX*(cockpit?.11:.31))*DEG;
    let terrainRoll=0;
    if(cockpit){
      // Seat transform matches the vehicle's surface-plane YXZ yaw/pitch/roll.
      // Eye height is relative to the actual terrain/road, not the global plane.
      // The cabin remains unchanged in camera-local coordinates.
      const seatPitch=offroad&&Number.isFinite(sim.roadPitch)?sim.roadPitch:roadPitch(z,heading);
      const seatRoll=offroad&&Number.isFinite(sim.roadRoll)?sim.roadRoll:roadRoll(z,heading);
      this._seatRotation.set(seatPitch,heading,seatRoll,'YXZ');
      this._seat.set(-.29+side+shX,height+bob+shY,-.12).applyEuler(this._seatRotation);
      camera.position.set(x+this._seat.x,y+this._seat.y,z+this._seat.z);
      const lookX=camera.position.x-34*Math.sin(yaw),lookZ=camera.position.z-34*Math.cos(yaw);
      // Look along the actual grade ahead, keeping the eye-to-road height
      // consistent through crests. The analytic secant is smooth, with no
      // artificial acceleration or motion lag; reduced motion still follows hills.
      const dy=roadY(lookZ)-roadY(camera.position.z);
      this._look.set(lookX,camera.position.y+dy-.10+pitch,lookZ);
      terrainRoll=offroad&&Number.isFinite(sim.roadRoll)?sim.roadRoll:roadRoll(z,yaw);
    }else{
      const sy=Math.sin(yaw),cy=Math.cos(yaw),camX=x+range*sy+(side+shX)*cy,camZ=z+range*cy-(side+shX)*sy;
      // Anchor the chase camera to the actual surface below its own location,
      // clamping off-road samples so looking seaward over the guardrail never plunges down a cliff.
      const camGround=offroad?Math.max(sampleGroundHeight(camX,camZ),y-.65):roadY(camZ);
      camera.position.set(camX,camGround+height+bob+shY,camZ);
      const ahead=mix(13.5+motion*expansion*5.5,5.1+motion*expansion*1.2,close);
      const route=Math.atan(roadSlope(z-Math.cos(heading)*ahead)),back=sim.freeRoam===true&&Math.cos(heading-route)<0?Math.PI:0;
      const preview=cap(angle(route+back-heading),-.32,.32);
      const lookHeading=heading+.28*angle(yaw-heading)+.19*driftBias+motion*expansion*.12*preview;
      const lookX=x-Math.sin(lookHeading)*ahead,lookZ=z-Math.cos(lookHeading)*ahead;
      const lookHeight=mix(.86+.18*carHeight-motion*.10+pitch,.33+.15*(carHeight-1.27)+pitch*.7,close);
      const lookGround=offroad?Math.max(sampleGroundHeight(lookX,lookZ),y-1.2):roadY(lookZ);
      this._look.set(lookX,lookGround+lookHeight,lookZ);
      // Level chase horizon; the elevation itself conveys the hill.
    }
    camera.up?.set(0,1,0);camera.lookAt(this._look);
    if(terrainRoll+roll+shRoll!==0)camera.rotateZ?.(terrainRoll+roll+shRoll);
    const safeFov=cap(fov,50,79);
    if(cut||(motion===0?camera.fov!==safeFov:Math.abs(finite(camera.fov)-safeFov)>.018)){
      camera.fov=safeFov;camera.updateProjectionMatrix?.();
    }
    return true;
  }
}
