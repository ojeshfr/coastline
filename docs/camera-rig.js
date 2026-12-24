/**
 * Coastline camera rig: original, render-only cinematic framing.
 * Input `sim` is metres, radians, m/s (x, z, heading, speed, lateralSpeed,
 * steer, shake). Driving physics is never modified. Cameras face negative Z.
 *
 * const rig = new CameraRig();
 * rig.update(camera, sim, {dt, mode:'chase'|'cockpit', carHeight:1.25,
 *   first:false, reducedMotion:false, aspect:camera.aspect, intensity:1});
 * - `dt` is elapsed seconds. `first` snaps the springs after an intentional cut.
 * - `intensity` 0..1; reducedMotion overrides it to zero (fixed FOV/dolly,
 *   vehicle-aligned heading, no procedural movement or collision shake).
 * - Garage framing is the caller's responsibility. Mode 'garage' is untouched.
 * - Returns false on invalid input/garage, true when the camera was updated.
 * - Call `reset()` to discard all camera history. Mode changes and jumps reset
 *   automatically. Update camera aspect/view offset in the caller's resize.
 */
import * as THREE from './vendor/three.module.js';
import {roadY,roadSlope} from './road.js';

const TAU=Math.PI*2, DEG=Math.PI/180;
const cap=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const finite=(n,fallback=0)=>Number.isFinite(n)?n:fallback;
const ease=(rate,dt)=>1-Math.exp(-rate*dt);
const angle=n=>((n+Math.PI)%TAU+TAU)%TAU-Math.PI;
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
    this._pitch=new Spring();this._look=new THREE.Vector3();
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
    const {x,z}=sim,y=roadY(z),heading=angle(finite(sim.heading,Math.atan(roadSlope(z))));
    const speed=cap(finite(sim.speed),0,125),steer=cap(finite(sim.steer),-1,1);
    const lateral=cap(finite(sim.lateralSpeed),-14,14);
    const carHeight=cap(finite(options.carHeight,1.25),.75,2.5);
    const aspect=cap(finite(options.aspect,finite(camera.aspect,1.6)),.32,4);
    const portrait=cap((1.23-aspect)/.68,0,1);
    const motion=options.reducedMotion?0:cap(finite(options.intensity,1),0,1);
    const cockpit=mode==='cockpit';
    const cut=!!options.first||!this._ready||mode!==this._mode||
      Math.hypot(x-this._x,z-this._z)>60+speed*.18;
    if(cut){this._clock=0;this._accel=0;this._rate=0;this._yaw.snap(heading);}
    else if(dt>0){
      const accel=cap((speed-this._speed)/Math.max(.001,dt),-20,13);
      const yawRate=cap(angle(heading-this._prevHeading)/Math.max(.001,dt),-2.2,2.2);
      this._accel+=(accel-this._accel)*ease(6,dt);
      this._rate+=(yawRate-this._rate)*ease(7,dt);
      this._clock+=dt;
    }
    this._mode=mode;this._ready=true;this._x=x;this._z=z;this._speed=speed;this._prevHeading=heading;

    const power=Math.pow(cap(speed/73,0,1),.88),velocity=cap(speed/12,0,1);
    const push=cap(this._accel/7,0,1),brake=cap(-this._accel/11,0,1);
    const turn=cap(.53*steer-.47*this._rate/.85,-1,1)*velocity;
    // Chase yaw is allowed to trail the car enough to reveal lateral drift,
    // but bounded in radians. Cockpit remains effectively vehicle-aligned.
    let yaw=heading;
    if(!cut&&motion>0){
      yaw=this._yaw.step(this._yaw.value+angle(heading-this._yaw.value),cockpit?27:9.5,dt);
      const limit=(cockpit?.026:.165)*motion,lag=angle(yaw-heading);
      if(Math.abs(lag)>limit)yaw=this._yaw.snap(heading+cap(lag,-limit,limit));
    }else this._yaw.snap(heading);

    const sideTarget=motion*(cockpit?cap(-lateral*.005,-.045,.045):cap(-lateral*.092,-.74,.74));
    const rangeTarget=cockpit?0:7.05+.62*portrait+Math.max(0,carHeight-1.25)*.30+
      motion*(1.35*power+.38*push-.28*brake);
    const heightTarget=cockpit?Math.max(1.08,carHeight*.83)+motion*(-.024*push+.025*brake):
      2.63+.44*carHeight+motion*(.60*power-.135*push+.11*brake);
    // Retain the existing cockpit perspective at rest. Chase gets a noticeable
    // speed expansion, with a very short acceleration/braking zoom response.
    const baseFov=cockpit?62+10*portrait:55.8+10.2*portrait;
    const fovTarget=baseFov+motion*(cockpit?power*(4.1-portrait)+.55*push-.40*brake:
      power*(14.2-5.1*portrait)+1.85*push-1.25*brake);
    const rollTarget=motion*(-turn*(cockpit?.60:2.1)*DEG);
    const pitchTarget=motion*(cockpit?(.016*push-.014*brake):(.12*push-.09*brake));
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
    const wave=motion*power*(Math.sin(z*.169)*.62+Math.sin(z*.391)*.38);
    const bob=(cockpit?.014:.039)*wave;
    const impact=cut?0:motion*cap(finite(sim.shake),0,1);
    const shX=impact*Math.sin(this._clock*43.7)*(cockpit?.022:.094);
    const shY=impact*Math.cos(this._clock*36.1)*(cockpit?.016:.082);
    const shRoll=impact*Math.sin(this._clock*38.6)*(cockpit?.16:.53)*DEG;
    const a=Math.sin(heading),b=Math.cos(heading);
    if(cockpit){
      // Anchor seating to the actual vehicle heading, not the lagged chase
      // yaw. The cockpit model is attached to the camera by the caller.
      camera.position.set(x-.12*a+(-.29+side+shX)*b,y+height+bob+shY,
        z-.12*b-(-.29+side+shX)*a);
      this._look.set(camera.position.x-34*Math.sin(yaw),camera.position.y-.10+pitch,
        camera.position.z-34*Math.cos(yaw));
    }else{
      const sy=Math.sin(yaw),cy=Math.cos(yaw);
      camera.position.set(x+range*sy+(side+shX)*cy,y+height+bob+shY,
        z+range*cy-(side+shX)*sy);
      const ahead=13.5+motion*power*16;
      // A restrained tangent preview anticipates the next bend; blended rather
      // than locked to the lane, so manual steering still feels connected.
      const preview=cap(angle(Math.atan(roadSlope(z-ahead))-heading),-.32,.32);
      const lookHeading=heading+.28*angle(yaw-heading)+motion*power*.18*preview;
      this._look.set(x-Math.sin(lookHeading)*ahead,y+.86+.18*carHeight+pitch,
        z-Math.cos(lookHeading)*ahead);
    }
    camera.up?.set(0,1,0);camera.lookAt(this._look);
    if(roll+shRoll!==0)camera.rotateZ?.(roll+shRoll);
    const safeFov=cap(fov,50,79);
    if(cut||Math.abs(finite(camera.fov)-safeFov)>.018){
      camera.fov=safeFov;camera.updateProjectionMatrix?.();
    }
    return true;
  }
}
