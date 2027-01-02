import assert from 'node:assert/strict';
import {Powertrain,POWERTRAIN_PROFILES,lockedEngineRpm} from './docs/powertrain.js';
import {stepSpeed,stepSteering} from './docs/driving.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {GARAGE_CAR_TYPES as cars} from './docs/cars.js';
import {SnowBed} from './docs/snow-bed.js';

const dry={wetness:0,snow:0},wet={wetness:.98,rain:.88,snow:0},snow={snow:.92,wetness:0};
function boxIn(car,gear){
 const b=new Powertrain(car);
 for(let g=1;g<gear;g++)for(let i=0;i<40;i++)b.beginStep(car,0,0,0,1/120,true,true,+!i);
 assert.equal(b.telemetry().gear,gear);
 return b;
}
const state=(speed=16,z=-15)=>({speed,x:roadX(z),y:roadY(z),z,heading:Math.atan(roadSlope(z)),offset:0,distance:0});
function simulation(car,gear,mode,weather,seconds,controls,hz=120,start=16){
 const s=state(start),box=boxIn(car,gear),surface={...weather,snowBed:new SnowBed()};
 let peak=0,maxUse=0;
 for(let i=0;i<seconds*hz;i++){
  const input=controls(i/hz);
  const gas=box.beginStep(car,s.speed,input.gas||0,input.brake||0,1/hz,mode==='freeroam'||mode==='drift',true,input.shift||0);
  surface.driveline=input.engineOff||s.reversing?null:box.driveline;
  stepSteering(s,car,{...input,gas},1/hz,mode,surface);
  peak=Math.max(peak,Math.abs(s.slipAngle));
  maxUse=Math.max(maxUse,s.tyreUtilization);
  assert.ok(Number.isFinite(s.x+s.z+s.speed+s.distance+peak+maxUse));
  assert.ok(s.speed>=0&&s.speed<=car.maxSpeed/3.6+1e-9);
 }
 return {...s,peak,maxUse,bed:surface.snowBed};
}
const throttle=()=>({gas:1}),brake=()=>({brake:1}),lift=()=>({gas:0});
const steer=()=>({steer:1,gas:1});
const drift=t=>({gas:t<.6?1:0,steer:t<.4?1:t<.7?-1:0,handbrake:t<.2?1:0});
let count=0,rateDelta=0;
for(const car of cars){
 for(const mode of ['freeroam','manual','assisted','drift']){
  const run=(gear,pedals,weather=dry,seconds=.4)=>simulation(car,gear,mode,weather,seconds,pedals);
  assert.ok(run(2,throttle).speed>run(4,throttle).speed+.25,car.id+' '+mode+' pull');
  assert.ok(run(2,lift).speed<run(4,lift).speed-.07,car.id+' '+mode+' lift');
  for(const surface of [dry,wet,snow]){
   const x=run(2,brake,surface),y=run(4,brake,surface);
   assert.ok(Math.abs(x.speed-y.speed)<1e-8,car.id+' '+mode+' full brake');
   assert.ok(x.maxUse<1.00001&&y.maxUse<1.00001);
   count++;
  }
 }
 const second=simulation(car,2,'freeroam',dry,.35,steer);
 const fourth=simulation(car,4,'freeroam',dry,.35,steer);
 assert.ok(second.frontGrip<fourth.frontGrip);
 for(const surface of [dry,wet,snow]){
  const runs=[30,60,120].map(hz=>simulation(car,2,'freeroam',surface,2,drift,hz,21));
  for(const r of runs){
   assert.ok(r.peak>.105&&r.peak<.54&&Math.abs(r.slipAngle)<.04);
   assert.ok(r.maxUse<1.00001);
   if(surface===snow)assert.ok(r.bed.tiles.size>0);
   rateDelta=Math.max(rateDelta,Math.abs(r.distance-runs[1].distance));
  }
 }
 const reverse=simulation(car,4,'freeroam',snow,2,brake,60,0);
 assert.ok(reverse.reversing&&reverse.z>-15);
 const rest=simulation(car,4,'freeroam',dry,1,lift,60,0);
 assert.equal(rest.speed,0);
 const p=POWERTRAIN_PROFILES[car.id];
 const limit=p.redline/lockedEngineRpm(p,1,1);
 const b=boxIn(car,1);let speed=0;
 for(let i=0;i<600;i++){
  const gas=b.beginStep(car,speed,1,0,1/60,true,true);
  speed=stepSpeed(car,speed,gas,0,1/60,{driveline:b.driveline});
 }
 assert.ok(speed<=limit&&speed>=limit*.96);
 console.log(car.id,'2nd and 4th gear front grip',second.frontGrip,fourth.frontGrip,'manual limiter km/h',speed*3.6);
}
assert.ok(rateDelta<.06,rateDelta);
console.log(count,'full brake pairs, 36 drift recoveries, reverse, idle, manual limiter, all driving modes passed. Max distance delta',rateDelta);
