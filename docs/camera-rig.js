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
 * - Optional velocityHeading guides chase and a bounded cockpit glance.
 *   options.glance is an explicit look command, from -1 (left) to 1 (right).
 * - `dt` is elapsed seconds. `first` snaps the springs after an intentional cut.
 * - `intensity` 0..1; reducedMotion overrides it to zero (fixed FOV/dolly,
 *   vehicle-aligned heading, no procedural movement or collision shake).
 * - Garage framing is the caller's responsibility. Mode 'garage' is untouched.
 * - Returns false on invalid input/garage, true when the camera was updated.
 * - Call `reset()` to discard all camera history. Mode changes and jumps reset
 *   automatically. Update camera aspect/view offset in the caller's resize.
 */
import * as THREE from './vendor/three.module.js';
import {roadX,roadY,roadSlope,roadPitch,roadRoll} from './road.js';
import {sampleGroundHeight} from './offroad-surface.js';

const TAU=Math.PI*2, DEG=Math.PI/180;
const cap=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const finite=(n,fallback=0)=>Number.isFinite(n)?n:fallback;
const ease=(rate,dt)=>1-Math.exp(-rate*dt);
const angle=n=>((n+Math.PI)%TAU+TAU)%TAU-Math.PI;
const smoothstep=(lo,hi,n)=>{const t=cap((n-lo)/(hi-lo),0,1);return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
const DEFAULTS=Object.freeze({});

// A render sample trails the fixed simulation by one tick. Capture only the
// continuous components. Flags, contact events and score stay on the live car.
const LINEAR=['x','y','z','speed','steer','lateralSpeed','shake','roadPitch','roadRoll',
  'acceleration','lateralAcceleration','impactKickSide','impactKickFront','simSeconds'];
const ANGULAR=['heading','velocityHeading','slipAngle'];
export class DrivePose {
  constructor(sim){this.live=sim;this.view=Object.create(sim);this.prev={};this.valid=false;}
  reset(){this.valid=false;}
  remember(){
    const s=this.live,p=this.prev;
    for(const k of LINEAR)p[k]=s[k];
    for(const k of ANGULAR)p[k]=s[k];
    this.valid=true;
  }
  sample(alpha){
    const s=this.live,p=this.prev,v=this.view,t=cap(alpha,0,1);
    if(!this.valid||Math.hypot(s.x-p.x,s.z-p.z)>4||Math.abs(angle(s.heading-p.heading))>.8)return s;
    for(const k of LINEAR)v[k]=Number.isFinite(p[k])&&Number.isFinite(s[k])?mix(p[k],s[k],t):s[k];
    for(const k of ANGULAR)v[k]=Number.isFinite(p[k])&&Number.isFinite(s[k])?p[k]+angle(s[k]-p[k])*t:s[k];
    return v;
  }
}

// Exact critically damped response to a linearly moving target. Integrating
// relative to its velocity avoids giving 30 Hz an extra half-frame of lead.
class Spring {
  constructor(){this.snap(0);}
  snap(target){this.target=this.value=target;this.velocity=0;return target;}
  step(target,omega,dt){
    if(dt<=0)return this.value;
    const speed=(target-this.target)/dt;
    const e=this.value-this.target,v=this.velocity-speed,c=v+omega*e,s=Math.exp(-omega*dt);
    this.value=target+(e+c*dt)*s;
    this.velocity=speed+(v-omega*c*dt)*s;
    this.target=target;
    return this.value;
  }
}

/** Manage one camera's drive pose. All work is arithmetic, one lookAt and
 * reusable state; no additional draw calls, DOM access, timers or allocations. */
export class CameraRig {
  constructor(){
    this._yaw=new Spring();this._side=new Spring();this._distance=new Spring();
    this._height=new Spring();this._fov=new Spring();this._roll=new Spring();
    this._pitch=new Spring();this._chaseStyle=new Spring();this._glance=new Spring();this._gaze=new Spring();this._look=new THREE.Vector3();
    this._seat=new THREE.Vector3();this._seatRotation=new THREE.Euler(0,0,0,'YXZ');
    this.reset();
  }
  reset(){
    this._ready=false;this._mode=null;this._x=0;this._z=0;
    this._speed=0;this._prevPath=0;this.headYaw=0;this._accel=0;this._rate=0;this._clock=0;
  }
  update(camera,sim,options=DEFAULTS){
    if(!camera?.position||!sim||!Number.isFinite(sim.x)||!Number.isFinite(sim.z))return false;
    const mode=options.mode||'chase';
    if(mode==='garage'){this.reset();return false;}
    if(mode!=='chase'&&mode!=='cockpit')return false;
    const dt=cap(finite(options.dt,1/60),0,.10);
    const {x,z}=sim,offroad=sim.freeRoam===true&&sim.offroad===true,y=offroad&&Number.isFinite(sim.y)?sim.y:roadY(z),heading=angle(finite(sim.heading,Math.atan(roadSlope(z))));
    const speed=cap(finite(sim.speed),0,125);
    const lateral=cap(finite(sim.lateralSpeed),-14,14);
    const carHeight=cap(finite(options.carHeight,1.25),.75,2.5);
    const carLength=cap(finite(options.carLength,4.62),3.2,6),carWidth=cap(finite(options.carWidth,1.91),1.2,2.5);
    const aspect=cap(finite(options.aspect,finite(camera.aspect,1.6)),.32,4);
    const portrait=cap((1.23-aspect)/.68,0,1);
    // Unusually narrow windows need more steering margin than normal phones.
    // Keep normal iPhone framing unchanged; protect the full car at ~.32–.42.
    const narrow=cap((.42-aspect)/.10,0,1);
    const motion=options.reducedMotion?0:cap(finite(options.intensity,1),0,1);
    const cockpit=mode==='cockpit',rear=!cockpit&&!!options.rear;
    const cut=!!options.first||!this._ready||mode!==this._mode||Math.abs(aspect-this._aspect)>.20||
      Math.hypot(x-this._x,z-this._z)>Math.max(12,8+(Math.max(speed,this._speed)+14)*Math.max(dt,1/60));
    // Separate tyre direction from nose yaw before filtering. A quick tail
    // flick should not swing the horizon into the outside wall and back.
    const slip=Number.isFinite(sim.velocityHeading)&&!sim.reversing&&
      (sim.driftActive||sim.freeRoam||sim._directSlip)?cap(angle(sim.velocityHeading-heading),-.84,.84):0;
    const moving=smoothstep(2,12,speed),path=heading+slip*moving;
    const slide=smoothstep(.04,.48,Math.abs(slip))*moving*motion;
    if(cut){this._clock=0;this._accel=0;this._rate=0;}
    else if(dt>0){
      const accel=cap((speed-this._speed)/Math.max(.001,dt),-20,13);
      const yawRate=cap(angle(path-this._prevPath)/Math.max(.001,dt),-1.65,1.65);
      this._accel+=(accel-this._accel)*ease(9,dt);
      this._rate+=(yawRate-this._rate)*ease(10,dt);
      this._clock+=dt;
    }
    this._mode=mode;this._aspect=aspect;this._ready=true;this._x=x;this._z=z;this._speed=speed;this._prevPath=path;
    const selectedStyle=options.chaseStyle==='wide'?'wide':options.chaseStyle==='close'?'close':aspect>=1.45?'close':'wide';
    const targetClose=!cockpit&&selectedStyle==='close'?smoothstep(.65,1.42,aspect):0;
    // The style blend itself transitions gently, and the camera's existing
    // range/height/FOV springs continue tracking without resetting yaw/history.
    // Reduced motion deliberately snaps the user-selected framing, not the road.
    const close=cut||motion===0?this._chaseStyle.snap(targetClose):this._chaseStyle.step(targetClose,9,dt);


    // A wider chase lens builds through the power band. Keep the cockpit
    // lens steady at ordinary speeds so instruments remain easy to read.
    const expansion=cockpit?smoothstep(50/3.6,300/3.6,speed):smoothstep(14/3.6,208/3.6,speed);
    const travel=cap(speed/50,0,1);
    const push=cap(this._accel/7,0,1),brake=cap(-this._accel/11,0,1);
    const turn=cap(this._rate*speed/10,-1,1)*moving;
    const snap=cut||motion===0;
    const glanceInput=cap(finite(options.glance),-1,1);
    const glance=snap?this._glance.snap(glanceInput):this._glance.step(glanceInput,17,dt);
    // At speed the rear can rotate past the chase axis. Stay with the
    // tyres on entry and give back a little angle as the body catches up.
    const follow=options.driftAware===false?0:motion*(cockpit?.28:.96+.18*slide);
    const pathTarget=heading+follow*slip*moving;
    const yaw=snap?this._yaw.snap(pathTarget):
      this._yaw.step(this._yaw.target+angle(pathTarget-this._yaw.target),cockpit?30:mix(11.6,12.4,close),dt);
    // Look through the turn. A little rate compensation keeps the apex
    // visible without feeding steering inputs or countersteer into the lens.
    const lead=motion*moving*cap(this._rate*(cockpit?.136:.168),-.134,.134);
    const gaze=snap?this._gaze.snap(lead):this._gaze.step(lead,18,dt);
    const sideTarget=motion*(cockpit?cap(.017*turn-lateral*.0012,-.026,.026):
      cap(.12*turn-lateral*.008,-.24,.24)*(1-.55*portrait));
    // Scale the near chase arm for long or tall cars.
    const shapeAdjust=(carLength-4.62)*.48+(carWidth-1.91)*.52;
    // The horizontal field of view shrinks with aspect. Fit the swept
    // rectangle of the car, including broadside glances, on thin screens.
    const fit=.5*Math.hypot(carLength,carWidth)*Math.hypot(1,1.75/aspect);
    const wideRange=Math.max(fit,7.33+.48*portrait+Math.max(0,carHeight-1.25)*.66)+
      motion*(.42*expansion+.44*push-.23*brake);
    const closeRange=4.88+shapeAdjust+Math.max(0,carHeight-1.27)*.32+motion*(.30*expansion+.49*push-.16*brake);
    const rangeTarget=cockpit?0:mix(wideRange,closeRange+.40,close)+.63*slide+.46*Math.abs(glance);
    const wideHeight=2.63+.44*carHeight+motion*(-.55-.095*expansion-.081*push+.047*brake);
    const closeHeight=1.66+.41*(carHeight-1.27)+motion*(-.125-.092*expansion-.088*push+.055*brake);
    const heightTarget=cockpit?Math.max(1.08,carHeight*.83)+motion*(-.014*push+.014*brake):mix(wideHeight,closeHeight+.19,close)+.28*slide;
    // Keep the same moderate base lens in both chase views, and limit the extra
    // high-speed opening in close mode so its composition remains distinct.
    const baseFov=cockpit?62+10*portrait:55.8+10.2*portrait;
    const fovTarget=baseFov+motion*(cockpit?expansion*(1.9-.6*portrait)+.24*push-.18*brake:
      expansion*mix(12.8-4*portrait,12.6,close)+1.72*push-.78*brake+.94*slide+3.5*narrow);
    const rollTarget=motion*turn*(cockpit?.32:1.06+.36*slide)*DEG;
    const pitchTarget=motion*(cockpit?(.009*push-.008*brake):(.092*push-.047*brake));
    const side=snap?this._side.snap(sideTarget):this._side.step(sideTarget,cockpit?19:9,dt);
    const range=snap?this._distance.snap(rangeTarget):this._distance.step(rangeTarget,11,dt);
    const height=snap?this._height.snap(heightTarget):this._height.step(heightTarget,cockpit?20:10,dt);
    const fov=snap?this._fov.snap(fovTarget):this._fov.step(fovTarget,cockpit?7.5:8.6,dt);
    const pitch=snap?this._pitch.snap(pitchTarget):this._pitch.step(pitchTarget,cockpit?14:9.5,dt);
    const roll=snap?this._roll.snap(rollTarget):this._roll.step(rollTarget,cockpit?19:10,dt);

    // Suspension washboard and short collision feedback are procedural but
    // deterministic: no wall clock/randomness. Both are small and absent in
    // reduced motion; travel bob vanishes at rest. The scene stays stable
    // because the camera anchor follows z directly rather than smearing speed.
    const wave=motion*travel*(Math.sin(z*.169)*.62+Math.sin(z*.391)*.38);
    const bob=(cockpit?.003:.009)*wave;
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
    this.headYaw=0;
    if(cockpit){
      // Eye rotation is bounded relative to the seat, including during a
      // slide. The camera-mounted dashboard cancels this rotation in main.
      this.headYaw=cap(angle(yaw-heading)+gaze,-.145,.145)-glance*(.32-.14*portrait);
      const seat=options.seat;
      if(seat){
        camera.position.copy(seat.position);
        this._look.copy(seat.lookAt);
        terrainRoll=seat.roll;
      }else{
        // Seat transform matches the vehicle's surface-plane YXZ yaw/pitch/roll.
        // Eye height is relative to the actual terrain/road, not the global plane.
        const seatPitch=offroad&&Number.isFinite(sim.roadPitch)?sim.roadPitch:roadPitch(z,heading);
        const seatRoll=offroad&&Number.isFinite(sim.roadRoll)?sim.roadRoll:roadRoll(z,heading);
        this._seatRotation.set(seatPitch,heading,seatRoll,'YXZ');
        this._seat.set(-.29+side+shX,height+bob+shY,-.12).applyEuler(this._seatRotation);
        camera.position.set(x+this._seat.x,y+this._seat.y,z+this._seat.z);
        const lookX=camera.position.x-34*Math.sin(heading),lookZ=camera.position.z-34*Math.cos(heading);
        // Look along the actual grade ahead, keeping the eye-to-road height
        // consistent through crests. The analytic secant is smooth, with no
        // artificial acceleration or motion lag; reduced motion still follows hills.
        const dy=roadY(lookZ)-roadY(camera.position.z);
        this._look.set(lookX,camera.position.y+dy-.10+pitch,lookZ);
        terrainRoll=offroad&&Number.isFinite(sim.roadRoll)?sim.roadRoll:roadRoll(z,heading);
      }
    }else{
      // Move the boom around the car for a manual glance. Aim back through
      // the car so it stays centred even in portrait and during a drift.
      // A rear check cuts immediately without sweeping through the side
      // scenery. Its release restores the current spring state.
      const orbit=yaw+(rear?Math.PI:0)-glance*(.91-.44*portrait);
      const sy=Math.sin(orbit),cy=Math.cos(orbit);
      let camX=x+range*sy+(side+shX)*cy,camZ=z+range*cy-(side+shX)*sy;
      const mainRoad=motion>0&&!offroad&&!sim.townBranchRoute&&!sim.ridgeSpurRoute&&!sim.stonegateRoute&&
        Math.abs(x-roadX(z))<7.7;
      if(mainRoad){
        // Soften the arm at the roadside before it reaches lamps, rock
        // faces and gallery pillars. Preserve radius around the bend.
        const slope=roadSlope(z),axis=Math.atan(slope),metric=Math.hypot(1,slope);
        const offset=x-roadX(z),across=camX-x-(camZ-z)*slope;
        const edge=offset+across,excess=Math.abs(edge)-6.95;
        if(excess>0){
          const radius=Math.hypot(camX-x,camZ-z);
          const normal=(Math.sign(edge)*(6.95+.83*Math.tanh(excess/.83))-offset)/metric;
          const tangent=(camX-x)*Math.sin(axis)+(camZ-z)*Math.cos(axis);
          // Fade protection out when turning across the road. That avoids
          // flipping sides at a perpendicular heading during a U-turn.
          const blend=smoothstep(.08,.53,Math.abs(tangent)/radius);
          const along=Math.sign(tangent)*Math.sqrt(Math.max(0,radius*radius-normal*normal));
          const safe=axis+Math.atan2(normal,along);
          const start=Math.atan2(camX-x,camZ-z);
          const a=start+angle(safe-start)*blend;
          camX=x+radius*Math.sin(a);
          camZ=z+radius*Math.cos(a);
        }
      }
      const camGround=offroad?Math.max(sampleGroundHeight(camX,camZ),y-.65):roadY(camZ);
      camera.position.set(camX,camGround+height+bob+shY,camZ);
      const ahead=mix(13.5+motion*expansion*5.5,5.1+motion*expansion*1.2,close);
      const arm=Math.atan2(camX-x,camZ-z);
      const lookHeading=arm+(rear?0:gaze*(1-.78*Math.abs(glance))*(1-.6*portrait));
      const lookX=x-Math.sin(lookHeading)*ahead,lookZ=z-Math.cos(lookHeading)*ahead;
      const lookHeight=mix(.86+.18*carHeight-motion*.10+pitch,.38+.15*(carHeight-1.27)+pitch*.7,close);
      const lookGround=offroad?Math.max(sampleGroundHeight(lookX,lookZ),y-1.2):roadY(lookZ);
      this._look.set(lookX,lookGround+lookHeight,lookZ);
      // Level chase horizon; the elevation itself conveys the hill.
    }
    camera.up?.set(0,1,0);camera.lookAt(this._look);
    if(terrainRoll+roll+shRoll!==0)camera.rotateZ?.(terrainRoll+roll+shRoll);
    if(cockpit&&this.headYaw)camera.rotateY(this.headYaw);
    const safeFov=cap(fov,50,79);
    if(cut||(motion===0?camera.fov!==safeFov:Math.abs(finite(camera.fov)-safeFov)>.001)){
      camera.fov=safeFov;camera.updateProjectionMatrix?.();
    }
    return true;
  }
}
