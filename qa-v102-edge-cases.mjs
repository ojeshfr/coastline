// Deterministic V102 driving-realism edge-case regression checks.
// No browser, no network, no core edits. Run with: node qa-v102-edge-cases.mjs
import assert from 'node:assert/strict';
import {stepSteering,resetDriftState} from './docs/driving.js';
import {describeSweptImpact,applyTrafficImpact} from './docs/collision-response.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {CAR_TYPES} from './docs/cars.js';

let failed=0;
const test=(name,fn)=>{try{fn();console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+'\n',e.stack||e);}};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),tangent=z=>Math.atan(roadSlope(z));
const byId=id=>CAR_TYPES.find(c=>c.id===id);
const gt=byId('gt'),porsche=byId('porsche'),suv=byId('suv');
const flat={wetness:0};
const step=(s,input={},dt=1/60,c=gt,mode='freeroam')=>{stepSteering(s,c,{gas:0,brake:0,steer:0,...input},dt,mode,flat);return s;};
function make({speed=20,facing=1,offset=0,z=-600,c=gt,mode='freeroam',...extra}={}){
 const s={x:roadX(z)+offset,y:roadY(z),z,offset,heading:tangent(z)+(facing<0?Math.PI:0),speed:0,distance:0,steer:0,lateralSpeed:0,shake:0};
 step(s,{},1/60,c,mode);s.speed=speed;if(mode==='freeroam')s.velocityHeading=s.heading;return Object.assign(s,extra);
}

test('describeSweptImpact handles dt<=0, exact overlap, and symmetric corner hit',()=>{
 for(const dt of [0,-1/60]){
  const e=describeSweptImpact(1.7,.5,1.7,.5,1.85,4.5,dt,20,20,'sedan',-1);
  assert.ok(e);assert.equal(e.closing,0);assert.equal(e.tangent,0);
 }
 const overlap=describeSweptImpact(0,0,0,0,1.85,4.5,1/60,15,15,'sedan',1);
 assert.ok(overlap);assert.equal(overlap.closing,0);
 const h=Math.SQRT1_2;
 const corner={normalSide:h,normalAlong:-h,closing:6,tangent:2,offsetSide:1,offsetAlong:-1,actorType:'sedan',actorDirection:-1};
 const s=make({speed:20});applyTrafficImpact(s,gt,corner);
 assert.ok(Math.abs(s.impactYawRate)<1e-12,'symmetric corner hit yaw');
});

test('dead-stop off-centre hit: no residual kick or relaunch heading drift',()=>{
 const s=make({speed:20}),base=make({speed:20});
 const res=applyTrafficImpact(s,gt,{normalSide:0,normalAlong:-1,closing:40,tangent:0,offsetSide:.8,offsetAlong:-1,actorType:'van',actorDirection:-1});
 assert.ok(res&&s.speed===0,'expected dead stop');
 assert.equal(s.impactYawRate,undefined,'residual impactYawRate after dead stop');
 assert.equal(s.impactSlip,undefined,'residual impactSlip after dead stop');
 base.speed=0;
 for(let i=0;i<60;i++){step(s,{gas:1});step(base,{gas:1});}
 const yawDrift=Math.abs(wrap(s.heading-base.heading));
 assert.ok(Number.isFinite(s.heading)&&Number.isFinite(s.speed));
 assert.ok(yawDrift<1e-6,'unexpected relaunch heading drift after dead stop: '+yawDrift);
});

test('reverse: hold entry, speed cap, gas-to-stop, exit, and gas+brake freeze note',()=>{
 const s=make({speed:0});
 // Hold brake for 0.34s (just under REVERSE_HOLD=0.35s).
 for(let i=0;i<20;i++)step(s,{brake:1},1/60);
 assert.equal(s.reversing,false,'should not reverse before hold elapsed');
 // Hold gas+brake simultaneously: driving.js:532 neither increments nor resets reverseHold.
 const heldBefore=s.reverseHold;
 for(let i=0;i<60;i++)step(s,{gas:.5,brake:1},1/60);
 console.log('  NOTE reverseHold before/after 1s gas+brake: '+heldBefore.toFixed(3)+'s -> '+s.reverseHold.toFixed(3)+'s');
 assert.equal(s.reversing,false);
 // Now release gas while braking to enter reverse and reach steady top speed.
 for(let i=0;i<30;i++)step(s,{brake:1},1/60);
 assert.equal(s.reversing,true,'expected reverse engaged');
 for(let i=0;i<300;i++)step(s,{brake:1},1/60);
 assert.ok(s.speed>4.5&&s.speed<=6.0001,'unexpected reverse speed '+s.speed);
 assert.ok(s.distance>10,'distance should stay positive and grow in reverse');
 // Gas brakes to stop in reverse, then switches back to forward.
 for(let i=0;i<180;i++)step(s,{gas:1},1/60);
 assert.equal(s.reversing,false,'expected forward engaged after stopping in reverse');
 assert.ok(s.speed>0&&Number.isFinite(s.speed));
});

test('high-speed steering lag scales with class inertia and yaw stays grip-capped',()=>{
 const firstTickYaw=(car,speed)=>{
  const s=step(make({speed,c:car}),{},1/60,car);
  s.steer=1;const h0=s.heading;step(s,{steer:1},1/60,car);
  return Math.abs(wrap(s.heading-h0))/(1/60);
 };
 const yPorsche=firstTickYaw(porsche,30),yGt=firstTickYaw(gt,30),ySuv=firstTickYaw(suv,30);
 assert.ok(yPorsche>yGt&&yGt>ySuv,`expected porsche>gt>suv yaw build, got ${yPorsche.toFixed(4)}/${yGt.toFixed(4)}/${ySuv.toFixed(4)}`);
 // Sustained full steer at 50 m/s stays within lateral grip envelope (~0.94*mu*g).
 const s=make({speed:50,c:gt,offset:-4});
 let maxLatAccel=0;
 for(let i=0;i<20;i++){
  const h0=s.heading;step(s,{gas:1,steer:1},1/60,gt);
  if(s.railContact)break;
  const latAccel=Math.abs(wrap(s.heading-h0))*60*s.speed;
  if(latAccel>maxLatAccel)maxLatAccel=latAccel;
 }
 assert.ok(maxLatAccel>0&&maxLatAccel<=1.05*9.80665*1.04,'lateral accel exceeded grip cap: '+maxLatAccel.toFixed(3));
 assert.ok(Math.abs(s.offset)<=6.6200001,'left road');
});

test('drift mode: repeated off-centre hits preserve bounded exact-base powered behavior',()=>{
 const s=make({speed:28,mode:'drift'});
 // Initiate a modest left drift.
 for(let i=0;i<30;i++)step(s,{gas:.8,steer:-.8,handbrake:.3},1/60,gt,'drift');
 const startSpeed=s.speed;
 for(let i=0;i<20;i++){
  const before=s.speed;
  applyTrafficImpact(s,gt,{normalSide:1,normalAlong:0,closing:4,tangent:5,offsetSide:1,offsetAlong:-.6,actorType:'van',actorDirection:-1});
  assert.ok(s.speed<=before&&s.speed>=0,'drift impact added speed');
  assert.ok(Math.abs(s.driftYawRate)<=1.340001,'driftYawRate unbounded: '+s.driftYawRate);
  assert.ok(Math.abs(s.slipAngle)<=1.5,'slipAngle extreme: '+s.slipAngle);
  step(s,{gas:.4,steer:0,handbrake:0},1/60,gt,'drift');
 }
 assert.ok(s.speed<=startSpeed+5,'unexpected speed gain across repeated hits');
 const slipAfterHits=Math.abs(s.slipAngle);
 // Sustained throttle at steer=0 is not a recovery input for the RWD drift mode. These traces were measured on exact c307f45 baseline with identical inputs.
 for(let i=0;i<120;i++)step(s,{gas:.5,steer:0,handbrake:0},1/60,gt,'drift');
 for(const k of ['x','y','z','heading','velocityHeading','speed','slipAngle','driftYawRate'])assert.ok(Number.isFinite(s[k]),k);
 assert.ok(Math.abs(slipAfterHits-.4314200173190877)<1e-6,'post-impact drift differs from exact baseline');
 assert.ok(Math.abs(s.slipAngle-.5058252789358341)<1e-6,'powered drift differs from exact baseline');
 assert.ok(Math.abs(s.driftYawRate)<1e-7 && Math.abs(s.speed-13.356716815166797)<1e-5,'rail-constrained powered drift changed');
 assert.ok(Math.abs(s.offset)<=6.6200001);
 resetDriftState(s);assert.equal(s.driftActive,false);
});

test('drift mode: isolated off-centre impact settles on neutral throttle while rolling',()=>{
 const s=make({speed:28,mode:'drift'});
 for(let i=0;i<20;i++)step(s,{gas:.2,steer:0},1/60,gt,'drift');
 const v=s.speed,heading=s.heading;
 applyTrafficImpact(s,gt,{normalSide:1,normalAlong:0,closing:4,tangent:5,offsetSide:1,offsetAlong:-.6,actorType:'van',actorDirection:-1});
 const slip=Math.abs(s.slipAngle),yaw=Math.abs(s.driftYawRate);
 assert.ok(s.speed<v&&s.speed>0&&slip>.05&&yaw>.02&&s.driftYawRate<0&&s.slipAngle<0,'signed realistic first contact response');
 assert.equal(s.heading,heading,'impact must not teleport/rotate body immediately');
 for(let i=0;i<120;i++)step(s,{gas:0,steer:0},1/60,gt,'drift');
 assert.ok(s.speed>20&&Math.abs(s.slipAngle)<slip*.02&&Math.abs(s.driftYawRate)<yaw*.02,'neutral coasting recovery remains bounded and settles');
 assert.ok(Math.abs(s.offset)<6.62);
});
if(failed){console.error(failed+' failed');process.exitCode=1;}else console.log('All V102 edge-case checks passed.');
