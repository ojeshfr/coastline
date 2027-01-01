import assert from 'node:assert/strict';
import {stepSteering} from './docs/driving.js';
import {SnowBed,DEPTH,FRESH} from './docs/snow-bed.js';
import {roadX,roadSlope,roadY} from './docs/road.js';
import {GARAGE_CAR_TYPES as cars} from './docs/cars.js';
const state=(speed=21,z=-15)=>({speed,x:roadX(z),z,y:roadY(z),heading:Math.atan(roadSlope(z)),offset:0,distance:0});
const dry={snow:0,wetness:0},rain={snow:0,wetness:.98,rain:.88},snow={snow:.92,wetness:0};
const apex=cars.find(c=>c.id==='apex');
const fresh=()=>({...snow,snowBed:new SnowBed()});
const step=(s,car,input,env,hz=60,mode='freeroam')=>stepSteering(s,car,input,1/hz,mode,env);
assert.ok(DEPTH>=.025&&DEPTH<=.05);
let checks=0;
for(const car of cars)for(const mode of ['freeroam','drift','manual','assisted'])for(const env of [dry,rain]){
 const a=state(),b=state(),surface={...env,snowBed:new SnowBed()};
 for(let i=0;i<90;i++){
  const input={gas:i<53?1:0,steer:i<15?.4:0,brake:i>=75?1:0,handbrake:i===5?1:0};
  step(a,car,input,env,60,mode);step(b,car,input,surface,60,mode);
  delete b.snowSpray;assert.deepEqual(b,a);
 }
 assert.equal(surface.snowBed.tiles.size,0);checks++;
}
function slide(car,hz,sign,mode){
 const s=state(),env=fresh();
 let peak=0,spray=0,load=0,transfer=0;
 for(let i=0;i<2*hz;i++){
  const t=i/hz;
  step(s,car,{gas:t<.6?1:0,steer:t<.4?sign:t<.7?-sign:0,handbrake:t<.2?1:0},env,hz,mode);
  peak=Math.max(peak,Math.abs(s.slipAngle));
  spray=Math.max(spray,s.snowSpray);
  load=Math.max(load,s.frontLoad);transfer=Math.max(transfer,mode==='freeroam'?Math.abs(s.tyreLateralG):s.lateralLoadTransfer);
  assert.ok(Number.isFinite(s.speed+s.x+s.z+s.heading+s.slipAngle+s.snowSpray));
 }
 assert.ok(spray>.15);
 if(mode==='freeroam')assert.ok(peak>.105&&peak<.54&&Math.abs(s.slipAngle)<.04);
 else{
  // Sport mode has distinct torque splits. Keep a bound against each
  // car's V298 steering reversal peak at 21 m/s on this cambered turn.
  const reference={apex:sign<0?.21447:.18026,sedan:.05593,suv:.05987,porsche:.12222};
  assert.ok(Math.abs(peak-reference[car.id])<.01);
  if(car.id!=='apex'||sign>0)assert.ok(Math.abs(s.slipAngle)<.04);
 }
 assert.ok(load>.3&&transfer>0);
 return {peak,spray,d:s.distance,load,transfer};
}
let delta=0,angleDelta=0;
for(const car of cars)for(const mode of ['freeroam','drift'])for(const sign of [-1,1]){
 const runs=[30,60,120].map(hz=>slide(car,hz,sign,mode));
 for(const a of runs){
  delta=Math.max(delta,Math.abs(a.d-runs[1].d));
  angleDelta=Math.max(angleDelta,Math.abs(a.peak-runs[1].peak));
 }
 if(car.id==='apex'&&sign===1)console.log(mode,runs[1]);
 checks+=3;
}
console.log({checks,delta,angleDelta});
assert.ok(delta<.03&&angleDelta<.002);
function stop(env){
 const s=state(20);
 for(let i=0;i<600&&s.speed>.1;i++)step(s,apex,{brake:1},env,120,'assisted');
 assert.ok(s.speed<.11);return s.distance;
}
const env=fresh(),bed=env.snowBed;
const stops=[stop(dry),stop(rain),stop(env),stop(env)];
console.log('braking from 20 m/s, dry, wet, fresh, second pass',stops);
assert.ok(stops[0]<stops[1]&&stops[1]<stops[3]&&stops[3]+.3<stops[2]);
assert.ok(bed.pixels.some(v=>v>FRESH+90)&&bed.pixels.some(v=>v<FRESH));
const snapshot=bed.pixels.slice(),home=-15;
bed.focus(-8192);
assert.ok(bed.pixels.every(v=>v===FRESH));
bed.focus(home);assert.deepEqual(bed.pixels,snapshot);
const parked=state(0),rev=bed.revision;
for(let i=0;i<3600;i++)step(parked,apex,{},env);
assert.equal(bed.revision,rev);assert.equal(parked.snowSpray,0);
const reverse=fresh(),back=state(0);
for(let i=0;i<150;i++)step(back,apex,{brake:1},reverse);
assert.ok(back.reversing&&back.z>home&&reverse.snowBed.tiles.size>0);
step(parked,apex,{},{...rain,snowBed:bed});assert.equal(bed.tiles.size,0);
for(let i=0;i<250;i++){bed.focus(-i*16);bed.stamp(.8,-i*16,.8);}
assert.equal(bed.tiles.size,192);
console.log('history, reverse, idle, weather washout and storage cap passed');
