// Deterministic free-roam yaw-lag and contact-motion checks. No browser/network.
import assert from 'node:assert/strict';
import {stepSteering,resetDriftState} from './docs/driving.js';
import {applyTrafficImpact} from './docs/collision-response.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {CAR_TYPES} from './docs/cars.js';

let failed=0;
const test=(name,fn)=>{try{fn();console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+'\n',e.stack||e);}};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),tangent=z=>Math.atan(roadSlope(z));
const CARS=CAR_TYPES.filter(c=>['gt','apex','sedan','suv','porsche'].includes(c.id)),car=CARS[0];
const HALF={gt:[.955,2.31],apex:[1,2.27],sedan:[.915,2.32],suv:[.97,2.29],porsche:[.95,2.27]};
const flat={wetness:0};
const reach=(s,c)=>{const [w,l]=HALF[c.id],k=roadSlope(s.z),a=Math.cos(s.heading),b=Math.sin(s.heading);return Math.abs(s.offset)+Math.abs(a+k*b)*w+Math.abs(-b+k*a)*l;};
const step=(s,input={},dt=1/60,c=car,mode='freeroam')=>{stepSteering(s,c,{gas:0,brake:0,steer:0,...input},dt,mode,flat);return s;};
function make({speed=20,facing=1,offset=0,z=-600,c=car,...extra}={}){
 const s={x:roadX(z)+offset,y:roadY(z),z,offset,heading:tangent(z)+(facing<0?Math.PI:0),speed:0,distance:0,steer:0,lateralSpeed:0,shake:0};
 step(s,{},1/60,c);s.speed=speed;return Object.assign(s,extra);
}

test('zero contact fields are identical to absent ones',()=>{
 const a=make(),b=make({impactYawRate:0,impactSlip:0});
 for(let i=0;i<60;i++){step(a,{gas:.4,steer:.3});step(b,{gas:.4,steer:.3});}
 for(const k of ['x','z','heading','speed','velocityHeading','distance'])assert.equal(a[k],b[k],k);
});
test('yaw is right-positive and slip left-positive, forward and reversing',()=>{
 for(const reversing of [false,true]){
  const options={speed:5,reversing},input=reversing?{brake:1}:{},base=step(make(options),input);
  const right=step(make({...options,impactYawRate:.5}),input),left=step(make({...options,impactSlip:.2}),input);
  assert.ok(wrap(right.heading-base.heading)<-1e-4,'yaw sign');
  assert.ok(Math.abs(wrap(left.heading-base.heading))<1e-9,'slip turned the body');
  assert.ok(wrap(left.velocityHeading-base.velocityHeading)>.05,'slip sign');
  // Heading-positive is left of travel: route left forward, route right in reverse.
  assert.ok((left.offset-base.offset)*(reversing?1:-1)>0,'slip displacement');
 }
});
test('contact motion fades away and is deleted',()=>{
 const s=make({impactYawRate:.3,impactSlip:.1});for(let i=0;i<180;i++)step(s,{gas:.2});
 assert.ok(!('impactYawRate' in s)&&!('impactSlip' in s));
});
test('worst-case contact motion stays inside rails and the travel budget',()=>{
 for(const c of CARS)for(const speed of [3,14,28,50])for(const facing of [1,-1])for(const yaw of [-.9,.9])for(const slip of [-.22,.22]){
  const s=make({speed,facing,c,offset:5.25*facing});
  for(let i=0;i<240;i++){
   s.impactYawRate=yaw;s.impactSlip=slip;const o={...s};step(s,{},1/60,c);
   for(const k of ['x','y','z','heading','velocityHeading','speed'])assert.ok(Number.isFinite(s[k]),k);
   const moved=Math.hypot(s.x-o.x,s.y-o.y,s.z-o.z),top=Math.max(o.speed,s.speed)+12/60;
   assert.ok(moved<=top/60*1.02+1e-6,'travel '+moved);
   assert.ok(reach(s,c)<=7.46,c.id+' reach '+reach(s,c));assert.ok(Math.abs(s.offset)<=6.6200001);
  }
 }
});
test('a car at rest neither moves nor rotates',()=>{
 const s=make({speed:0,impactYawRate:.9,impactSlip:.22}),o={...s};for(let i=0;i<60;i++)step(s,{steer:1});
 assert.equal(s.x,o.x);assert.equal(s.z,o.z);assert.ok(Math.abs(wrap(s.heading-o.heading))<1e-12);
});
test('30, 60 and 120 Hz agree',()=>{
 const runs=[30,60,120].map(hz=>{const s=make({impactYawRate:.3,impactSlip:.1});for(let i=0;i<hz;i++)step(s,{gas:.3,steer:.15},1/hz);return s;});
 for(const s of runs)for(const k of ['x','z','heading','speed'])assert.ok(Math.abs(s[k]-runs[0][k])<1e-6,k);
});
test('yaw builds progressively at speed and directly at crawl',()=>{
 const turn=(speed,lag)=>{const s=step(make({speed}));s.steer=1;if(!lag)delete s._freeYaw;const h=s.heading;step(s,{steer:1});return Math.abs(wrap(s.heading-h));};
 assert.ok(turn(30,true)<.5*turn(30,false),'no lag at speed');
 assert.ok(turn(30,true)>0);assert.equal(turn(4,true),turn(4,false));
});
test('reset and mode change clear transient state',()=>{
 for(const clear of [s=>resetDriftState(s),s=>step(s,{},1/60,car,'assisted'),s=>step(s,{},1/60,car,'drift')]){
  const s=make({impactYawRate:.5,impactSlip:.1});step(s);assert.ok('_freeYaw' in s);clear(s);
  for(const k of ['impactYawRate','impactSlip','_freeYaw','_freeCar'])assert.ok(!(k in s),k);
 }
});
test('an actual off-centre hit rotates and deflects the car without adding speed',()=>{
 const base=make({speed:22}),s=make({speed:22}),v=s.speed;
 applyTrafficImpact(s,car,{normalSide:1,normalAlong:0,closing:3,tangent:4,offsetSide:1,offsetAlong:-.5,actorType:'sedan',actorDirection:-1});
 assert.ok(s.speed<=v);for(let i=0;i<12;i++){step(s);step(base);}
 assert.ok(wrap(s.heading-base.heading)>.01,'no rotation');assert.ok(s.offset<base.offset-.05,'no deflection');
});
if(failed){console.error(failed+' failed');process.exitCode=1;}else console.log('All V102 driving checks passed.');
