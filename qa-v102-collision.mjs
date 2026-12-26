// Deterministic free-roam impact-response checks. No browser or network.
// Covers the fields written by collision-response.js, not their consumption.
import assert from 'node:assert/strict';
import {describeSweptImpact,applyTrafficImpact,decayImpactFeedback,resetImpactFeedback} from './docs/collision-response.js';
import {roadSlope} from './docs/road.js';

let failed=0;
const test=(name,fn)=>{try{fn();console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+'\n',e.stack||e);}};
const near=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-9,(msg||'')+' '+a+' != '+b);
const CAR={id:'gt'};
// rel is heading relative to the route tangent (positive left).
function make({rel=0,speed=14,reversing=false,...extra}={}){
 const heading=Math.atan(roadSlope(0))+rel;
 return {z:0,x:5.25,offset:5.25,heading,velocityHeading:heading+(reversing?Math.PI:0),speed,
  freeRoam:true,driftActive:false,driftYawRate:0,reversing,shake:0,lateralSpeed:0,...extra};
}
const hit=(nx,ny,offsetSide=0,offsetAlong=0,closing=6,actorType='sedan')=>
 ({normalSide:nx,normalAlong:ny,closing,tangent:4,offsetSide,offsetAlong,actorType,actorDirection:1});
const run=(event,options,car=CAR)=>{const sim=make(options);applyTrafficImpact(sim,car,event);return sim;};
const untouched=sim=>assert.ok(!('impactYawRate' in sim)&&!('impactSlip' in sim),'free-roam fields written');

test('sign convention: offset head-on and side hits',()=>{
 // Actor ahead and to the right: the right corner is pushed back, nose goes right.
 assert.ok(run(hit(0,-1,.5,-1)).impactYawRate>0);
 // Actor on the right, ahead of centre: nose and travel are pushed left.
 const side=run(hit(1,0,1,-.5,3));
 assert.ok(side.impactYawRate<0,'yaw');assert.ok(side.impactSlip>0,'slip');
 // Same side, behind centre: the tail is pushed left, so the nose goes right.
 assert.ok(run(hit(1,0,1,.5,3)).impactYawRate>0);
});
test('left/right mirror symmetry',()=>{
 const h=Math.SQRT1_2;
 for(const [nx,ny,s,a] of [[0,-1,.6,-1],[1,0,1,-.4],[h,-h,.8,-.5],[0,1,.3,1]])
  for(const rel of [0,.4,Math.PI])for(const reversing of [false,true]){
   const l=run(hit(nx,ny,s,a),{rel,reversing}),r=run(hit(-nx,ny,-s,a),{rel:-rel,reversing});
   near(l.impactYawRate,-r.impactYawRate,'yaw');near(l.impactSlip,-r.impactSlip,'slip');near(l.speed,r.speed,'speed');
  }
});
test('centred head-on and rear hits give no yaw or slip; off-centre does',()=>{
 for(const ny of [-1,1]){
  const c=run(hit(0,ny,0,ny));near(c.impactYawRate,0);near(c.impactSlip,0);
  assert.ok(Math.abs(run(hit(0,ny,.5,ny)).impactYawRate)>.1);
 }
 near(run(hit(1,0,1,0,3)).impactYawRate,0,'centred side');
});
test('facing back: the car-relative hit gives the car-relative result',()=>{
 const a=run(hit(1,0,1,-.5,3)),b=run(hit(-1,0,-1,.5,3),{rel:Math.PI});
 near(a.impactYawRate,b.impactYawRate,'yaw');near(a.impactSlip,b.impactSlip,'slip');
 // The same world event turns the body the same way whichever way it faces.
 const w=run(hit(1,0,1,-.5,3),{rel:Math.PI});
 near(w.impactYawRate,a.impactYawRate,'world yaw');assert.ok(w.impactSlip<0);
});
test('reversing: yaw unchanged, slip measured from heading+PI',()=>{
 const f=run(hit(1,0,1,-.5,3)),r=run(hit(1,0,1,-.5,3),{reversing:true});
 near(f.impactYawRate,r.impactYawRate);
 // Travelling +z and pushed toward route left is a right turn of travel.
 assert.ok(r.impactSlip<0);near(r.impactSlip,-f.impactSlip);
});
test('glancing is milder than head-on',()=>{
 const headOn=describeSweptImpact(.9,-5.5,.9,-4,1.85,4.5,.1,20,15,'sedan',1);
 const glance=describeSweptImpact(2.0,-1,1.75,-1.05,1.85,4.5,.1,20,19,'sedan',-1);
 assert.equal(headOn.normalAlong,-1);assert.equal(glance.normalSide,1);
 const a=run(headOn,{speed:20}),b=run(glance,{speed:20});
 assert.ok(a.speed>0,'moving head-on retains forward speed');
 assert.ok(Math.abs(b.impactYawRate)<Math.abs(a.impactYawRate));assert.ok(20-b.speed<20-a.speed);
});
test('heavy full-stop clears residual impact yaw and slip',()=>{
 const sim=run(hit(1,0,1,-.5,4),{speed:20});
 assert.ok(Math.abs(sim.impactYawRate)>0&&Math.abs(sim.impactSlip)>0);
 const stop=describeSweptImpact(.9,-6,.9,-3,1.85,4.5,.1,20,15,'sedan',1);
 applyTrafficImpact(sim,CAR,stop);
 assert.equal(sim.speed,0);
 untouched(sim);
});
test('heavier actor gives a larger kick',()=>{
 const light=run(hit(1,0,1,-.3,2,'apex')),heavy=run(hit(1,0,1,-.3,2,'van'));
 assert.ok(Math.abs(heavy.impactYawRate)>Math.abs(light.impactYawRate));assert.ok(heavy.impactSlip>light.impactSlip);
});
test('repeated hits stay inside the clamps and never add speed',()=>{
 for(const sign of [-1,1])for(const reversing of [false,true]){
  const sim=make({speed:40,reversing});
  for(let i=0;i<60;i++){const v=sim.speed;applyTrafficImpact(sim,CAR,hit(sign,0,sign,-1,2,'van'));
   assert.ok(sim.speed<=v&&sim.speed>=0);assert.ok(Math.abs(sim.impactYawRate)<=.9&&Math.abs(sim.impactSlip)<=.22);}
  near(Math.abs(sim.impactYawRate),.9);
 }
});
test('free roam writes no pose or drift state',()=>{
 const sim=make(),before={...sim};applyTrafficImpact(sim,CAR,hit(1,0,1,-.5));
 for(const k of ['x','z','offset','heading','velocityHeading','driftYawRate'])assert.equal(sim[k],before[k],k);
});
test('equal-speed overlap, tiny closing and near rest give no kick',()=>{
 const overlap=describeSweptImpact(1.7,.5,1.7,.5,1.85,4.5,1/60,20,20,'sedan',-1);
 assert.equal(overlap.closing,0);
 const same=run(overlap,{speed:20});untouched(same);assert.equal(same.speed,20);
 untouched(run(hit(1,0,1,-.5,.1)));
 untouched(run(hit(1,0,1,-.5,6),{speed:.3}));
 assert.ok(Math.abs(run(hit(1,0,1,-.5,.2)).impactYawRate)<.001,'not smooth at onset');
});
test('non-finite input never produces non-finite state',()=>{
 const check=sim=>{for(const k of ['speed','impactYawRate','impactSlip'])if(k in sim)assert.ok(Number.isFinite(sim[k]),k);};
 check(run(hit(1,0,NaN,Infinity)));
 check(run(hit(1,0,1,-.5),{impactYawRate:NaN,impactSlip:Infinity}));
 check(run(hit(1,0,1,-.5),{speed:NaN}));
 check(run(hit(1,0,1,-.5),{heading:NaN,velocityHeading:NaN}));
 for(const bad of [hit(NaN,0),hit(1,0,0,0,Infinity),null]){const sim=run(bad);untouched(sim);near(sim.speed,14*.42);}
});
test('decay leaves the new fields alone and reset deletes them',()=>{
 const sim=run(hit(1,0,1,-.5)),yaw=sim.impactYawRate,slip=sim.impactSlip;
 decayImpactFeedback(sim,.1);assert.equal(sim.impactYawRate,yaw);assert.equal(sim.impactSlip,slip);
 resetImpactFeedback(sim);untouched(sim);assert.ok(!('impactKickSide' in sim));
});
test('drift, manual and assisted do not gain the fields',()=>{
 untouched(run(hit(1,0,1,-.5),{freeRoam:false}));
 untouched(run(hit(1,0,1,-.5),{freeRoam:false,driftActive:true}));
 const plain=make();delete plain.freeRoam;applyTrafficImpact(plain,CAR,hit(1,0,1,-.5));untouched(plain);
});
if(failed){console.error(failed+' failed');process.exitCode=1;}else console.log('All collision checks passed.');
