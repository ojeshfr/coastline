import assert from 'node:assert/strict';
import {Powertrain,POWERTRAIN_PROFILES as profiles,lockedEngineRpm} from './docs/powertrain.js';

function select(car,g){
 const box=new Powertrain(car);
 for(let j=1;j<g;j++)for(let i=0;i<40;i++)box.beginStep(car,0,0,0,1/120,true,true,i===0?1:0);
 assert.equal(box.telemetry().gear,g);
 return box;
}
let samples=0;
for(const [id,p] of Object.entries(profiles)){
 const car={id};
 const first=select(car,1),second=select(car,2),fourth=select(car,4);
 for(const box of [first,second,fourth]){
  assert.equal(box.driveline.overrun,0);
  const memory=box.driveline;
  const gear=box.telemetry().gear;
  const limit=p.redline/lockedEngineRpm(p,gear,1);
  let drag=0;
  for(let i=0;i<=200;i++){
   const speed=limit*i/200;
   const gas=box.beginStep(car,speed,1,0,1/120,true,true);
   const tx=box.telemetry(speed);
   assert.ok(tx.rpm>=p.idle&&tx.rpm<=p.redline+1e-6);
   if(speed>p.lockSpeed)assert.ok(Math.abs(tx.rpm-lockedEngineRpm(p,gear,speed))<1e-6);
   assert.ok(memory===box.driveline&&memory.drivePerPower>0);
   assert.ok(memory.overrun>=drag&&memory.overrun<3);
   if(tx.lockedRpm<p.idle)assert.equal(memory.overrun,0);
   drag=memory.overrun;
   if(i===200)assert.ok(gas<1e-8);
   samples++;
  }
 }
 for(const box of [second,fourth])box.beginStep(car,16,1,0,1/120,true,true);
 assert.ok(second.driveline.drivePerPower>fourth.driveline.drivePerPower);
 assert.ok(second.driveline.overrun>fourth.driveline.overrun);
 const cut=[];
 for(const hz of [30,60,120]){
  const b=select(car,2),v=p.redline*1.035/lockedEngineRpm(p,1,1);
  const before=b.telemetry().shiftCount;
  b.beginStep(car,v,.7,0,1/hz,true,true,-1);
  assert.equal(b.telemetry().shiftCount,before,'unsafe downshift must be rejected');
  let lost=0,ratio=b.telemetry().ratio,force=b.driveline.drivePerPower;
  for(let i=0;i<hz;i++){
   const output=b.beginStep(car,v,.7,0,1/hz,true,true,i===0?1:0),tx=b.telemetry();
   assert.ok(output>=0&&output<=.7&&tx.ratio<=ratio);
   assert.ok(b.driveline.drivePerPower<=force+1e-12);
   ratio=tx.ratio;force=b.driveline.drivePerPower;
   lost+=(1-output/.7)/hz;
  }
  assert.equal(b.telemetry().gear,3);
  assert.ok(Math.abs(lost-p.shiftSeconds*.78*p.shiftDepth/2)<1e-8);
  cut.push(lost);
 }
 second.reset(car,0);assert.equal(second.driveline.overrun,0);
 assert.deepEqual(second.driveline,new Powertrain(car).driveline);
 console.log(id,'integrated cut in seconds at 30/60/120 Hz',cut.map(t=>+t.toFixed(6)));
}
console.log(samples,'ratio, limiter, idle clutch and overrun samples passed');
