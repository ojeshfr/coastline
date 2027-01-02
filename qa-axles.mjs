import assert from 'node:assert/strict';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {GARAGE_CAR_TYPES as cars} from './docs/cars.js';
import {stepSteering,resetDriftState} from './docs/driving.js';

const dry={snow:0,wetness:0},wet={snow:0,wetness:.98,rain:.88},snow={snow:.92,wetness:0};
const deg=a=>+(180*a/Math.PI).toFixed(2);
function run(car,surface,{speed=21,hz=120,direction=1,entry=.3,steer=1,gas=1,correction=-.36,duration=1,hand=.1}={}){
 const z=-15,offset=-3*direction,s={x:roadX(z)+offset,offset,z,y:roadY(z),speed,heading:Math.atan(roadSlope(z)),distance:0};
 let peak=0,onset=0,transfer=0,wall=false,rate=0,lateral=0;
 const samples=[];
 for(let i=0;i<Math.round(duration*hz);i++){
  const t=i/hz,previous=s.slipAngle||0;
  stepSteering(s,car,{gas:t<entry?1:gas,steer:direction*(t<entry?steer:correction),handbrake:+(t<hand)},1/hz,'freeroam',surface);
  assert.ok(Number.isFinite(s.heading+s.speed+s.slipAngle+s.distance+s.x+s.z));
  assert.ok(s.tyreUtilization<=1.000001&&s.speed>=0&&Math.abs(s.slipAngle)<.54);
  wall||=s.railContact;
  peak=Math.max(peak,Math.abs(s.slipAngle));
  if(Math.abs(s.slipAngle)>.105&&!onset)onset=(i+1)/hz;
  transfer=Math.max(transfer,s.lateralLoadTransfer);lateral=Math.max(lateral,Math.abs(s.tyreLateralG));
  rate=Math.max(rate,Math.abs(s.slipAngle-previous)*hz);
  if((i+1)%(hz/10)===0)samples.push(deg(-(direction||1)*s.slipAngle));
 }
 const out={peak:deg(peak),end:deg(s.slipAngle),entryMs:Math.round(onset*1000),rate,wall,samples,transfer,lateral,metres:s.distance,offset:s.offset,speed:s.speed};
 resetDriftState(s);assert.equal(s.slipAngle,0);assert.equal(s.handbrake,0);
 return out;
}
const vela=cars.find(c=>c.id==='apex');
const profiles={straight:{direction:0},power:{},lift:{gas:0},catch:{correction:-1,gas:0,duration:.8},late:{correction:0},tight:{correction:-.58},normal:{steer:.35,hand:0,correction:0,duration:.6}};
const examples=Object.fromEntries(Object.entries(profiles).map(([k,v])=>[k,run(vela,snow,v)]));
for(const [key,a] of Object.entries(examples))console.log(key,a.entryMs,a.peak,a.samples.join(','),a.wall);
const results=[];
for(const car of cars)for(const surface of [dry,wet,snow])for(const direction of [-1,1]){
 const turn=run(car,surface,{direction,entry:.4,gas:0,correction:-1,duration:.8});
 const line=run(car,surface,{direction:0});
 const road=run(car,surface,{speed:46,hand:0,direction,steer:.25,correction:0,duration:.8});
 const fast=run(car,surface,{speed:46,hand:0,direction,steer:.8,correction:0,duration:.8});
 const rates=[30,60,120].map(hz=>run(car,surface,{direction,hz}));
 results.push({car:car.id,surface,direction,turn,line,road,fast,rates});
 if(direction===1)console.log(car.id,surface.snow?'snow':surface.rain?'rain':'dry',turn.peak,turn.end,road.lateral.toFixed(2),fast.lateral.toFixed(2),rates[2].peak);
}

const {straight,power,lift,late,normal}=examples;
assert.equal(straight.peak,0,'Straight rear wheel lock must not pick a side');
assert.ok(straight.speed<run(vela,snow,{direction:0,hand:0}).speed);
assert.ok(normal.peak<2&&normal.lateral>.08);
assert.ok(power.entryMs>=150&&power.entryMs<450);
assert.ok(Math.abs(power.end)>7&&Math.abs(lift.end)<2);
assert.ok(late.peak>power.peak+2);
assert.ok(!Object.values(examples).some(a=>a.wall));
for(const {turn,line,road,fast,rates} of results){
 assert.equal(line.peak,0);
 assert.ok(turn.peak>6&&turn.transfer>0&&!turn.wall&&turn.rate<=2.281);
 assert.ok(road.lateral>.06&&fast.lateral>road.lateral*2&&road.peak<2);
 for(const a of rates){
  assert.ok(!a.wall);
  assert.ok(Math.abs(a.metres-rates[2].metres)<.003&&Math.abs(a.peak-rates[2].peak)<.04);
 }
}
const inSnow=results.find(a=>a.surface===snow&&a.direction===1&&a.car==='apex');
const truck=results.find(a=>a.surface===snow&&a.direction===1&&a.car==='suv');
assert.ok(inSnow.turn.peak>truck.turn.peak+4);
// Unassisted steering pulses at 36–230 km/h. Never count a rail reset
// as a successful catch. Compare contacts with the recorded V302 case.
let n=0,wall=0,peak=0,end=0;
for(const c of cars)for(const surface of [dry,wet,snow])for(const speed of [10,16,24,32,44,55,64])for(const steer of [.17,.4,.8,1])for(const gas of [0,1]){
 const a=run(c,surface,{speed,entry:.3,gas,steer,hand:0,correction:0,duration:1.5});
 if(a.wall){
  wall++;
  assert.deepEqual([c.id,surface,speed,steer,gas],['apex',dry,10,1,1]);
 }else{
  peak=Math.max(peak,a.peak);
  end=Math.max(end,Math.abs(a.end));
  assert.ok(Math.abs(a.end)<2,JSON.stringify({car:c.id,surface,speed,steer,gas,a}));
 }
 n++;
}
console.log({n,peak,end,wall});

assert.equal(n,672);
assert.ok(peak<6&&wall<=1);
console.log('Passed directional lock, throttle, steering, recovery, chassis, surface and timestep checks');
