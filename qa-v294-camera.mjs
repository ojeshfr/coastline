import assert from 'node:assert/strict';
import {CameraRig,DrivePose} from './docs/camera-rig.js';
import {PerspectiveCamera,Vector3,Euler} from './docs/vendor/three.module.js';
import {roadX,roadY,roadSlope,roadPitch,roadRoll} from './docs/road.js';

const rad=Math.PI/180,angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
const smooth=t=>.5-.5*Math.cos(Math.PI*Math.min(1,Math.max(0,t)));
const cameraAt=aspect=>new PerspectiveCamera(57,aspect,.07,3800);
const dimensions=[[2,4.54,1.15],[1.94,4.58,1.77],[1.9,4.54,1.30],[1.83,4.64,1.46]];
const yaw=c=>{const d=c.getWorldDirection(new Vector3());return Math.atan2(-d.x,-d.z)};
const approx=(x,y,eps)=>assert.ok(Math.abs(x-y)<=eps,x+' vs '+y);
function sample(t,back=false){
 const z=-540+(back?1:-1)*(25*t+4*Math.sin(1.7*t)),x=roadX(z)+3*Math.sin(2*t);
 const path=Math.atan(roadSlope(z))+(back?Math.PI:0)+.19*Math.cos(2*t);
 const slip=.52*(smooth((t-1)*3)-smooth((t-1.6)*3.5))-.43*(smooth((t-2.2)*3)-smooth((t-2.8)*3));
 return {x,z,y:roadY(z),heading:angle(path+slip),velocityHeading:angle(path),slipAngle:slip,
 speed:25+6.8*Math.cos(1.7*t),lateralSpeed:6*Math.cos(2*t),steer:-Math.sin(2*t),freeRoam:true};
}
function bounds(c,s,options){
 c.updateMatrixWorld(true);
 const {carWidth:w,carLength:l,carHeight:h}=options;
 const rot=new Euler(roadPitch(s.z,s.heading),s.heading,roadRoll(s.z,s.heading),'YXZ');
 let max=0;
 for(const x of [-.5,.5])for(const y of [0,1])for(const z of [-.5,.5]){
  const u=new Vector3(x*w,y*h,z*l).applyEuler(rot).add(new Vector3(s.x,s.y,s.z)).project(c);
  assert.ok(Number.isFinite(u.x)&&u.z<1&&u.z>0);
  max=Math.max(max,Math.abs(u.x),Math.abs(u.y));
 }
 return max;
}
let maxView=0,maxAngle=0,maxFov=0,maxDelta=0,checks=0,worst;
for(const mode of ['chase','cockpit'])for(const backwards of [false,true]){
 const timing=[];
 for(const hz of [30,60,120,144]){
  const c=cameraAt(16/9),rig=new CameraRig(),frames=[];
  for(let i=0;i<=hz*4;i++){
   const s=Object.freeze(sample(i/hz,backwards)),opts={mode,dt:1/hz};
   assert.ok(rig.update(c,s,opts));
   assert.ok(Number.isFinite(c.fov)&&c.fov<80);
   assert.ok(c.position.y-roadY(c.position.z)>.93);
   if(mode==='cockpit')assert.ok(Math.abs(rig.headYaw)<=.145);
   if(i%(hz/6)===0)frames.push([yaw(c),c.fov,c.position.clone()]);
   checks++;
  }
  timing.push(frames);
 }
 for(const list of timing)list.forEach(([y,f,pos],i)=>{
  const ref=timing[2][i];
  maxAngle=Math.max(maxAngle,Math.abs(angle(y-ref[0]))/rad);
  maxFov=Math.max(maxFov,Math.abs(f-ref[1]));
  maxDelta=Math.max(maxDelta,pos.distanceTo(ref[2]));
 });
}
for(const [carWidth,carLength,carHeight] of dimensions)for(const aspect of [.32,.4,.46,.56,.75,1,1.4,16/9,2.4])for(const chaseStyle of ['close','wide']){
 const c=cameraAt(aspect),rig=new CameraRig();
 for(let i=0;i<240;i++){
  const s=Object.freeze(sample(i/60)),opts={dt:1/60,mode:'chase',carWidth,carLength,carHeight,chaseStyle,glance:i>=66&&i<=112?1:i>125&&i<186?-1:0};
  rig.update(c,s,opts);
  const extent=bounds(c,s,opts);
  if(extent>maxView){maxView=extent;worst={aspect,chaseStyle,carHeight,i};}
  checks++;
 }
}
const state=sample(0),pose=new DrivePose(state);
state.heading=179*rad;pose.remember();state.heading=-179*rad;
approx(Math.abs(pose.sample(.5).heading),Math.PI,1e-9);
state.x+=60;assert.equal(pose.sample(.5),state);pose.reset();assert.equal(pose.sample(0),state);
const reduced=new CameraRig(),c=cameraAt(16/9);
for(const mode of ['chase','cockpit']){
 let fov;
 for(let i=0;i<180;i++){
  const s=sample(i/60);s.shake=1;
  reduced.update(c,s,{mode,dt:1/60,reducedMotion:true});
  approx(angle(yaw(c)-s.heading),0,.001);
  if(i)approx(c.fov,fov,1e-6);
  fov=c.fov;checks++;
 }
}
console.log({checks,maxAngleDegrees:maxAngle,maxFov,maxPositionMetres:maxDelta,maxView,worst});
assert.ok(maxAngle<.65&&maxFov<.15&&maxDelta<.09);
assert.ok(maxView<.98,'vehicle envelope outside safe frame');

