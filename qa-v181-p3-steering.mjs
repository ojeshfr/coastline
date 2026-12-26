// V181 P3: free-roam progressive steering rack. Run from the source root:
//   node qa-v181-p3-steering.mjs
// The V180 baseline is rebuilt in memory by swapping the one new rack line back
// to the V180 expression; no file is written.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as next from './docs/driving.js';
import {roadX,roadSlope} from './docs/road.js';
import {isInOverlookZone} from './docs/offroad-surface.js';

const NEW_RACK='const delta=rackCap<FREE_LOCK/rackShape?sim.steer*rackCap:sim.steer*FREE_LOCK/rackShape;';
const OLD_RACK='const delta=sim.steer*FREE_LOCK/(1+(speed/16)**2);';
const moduleURL=new URL('./docs/driving.js',import.meta.url);
const source=readFileSync(moduleURL,'utf8');
assert.equal(source.split(NEW_RACK).length,2,'rack line must appear exactly once');
const baselineSource=source.replace(NEW_RACK,OLD_RACK)
 .replace(/from '(\.\/[^']+)'/g,(_,path)=>`from '${new URL(path,moduleURL).href}'`);
const old=await import('data:text/javascript;base64,'+Buffer.from(baselineSource).toString('base64'));

// Mirrors the SPORT wheelbase (a+b) and mu values in driving.js.
const CARS={gt:{wb:2.69,mu:1.04},apex:{wb:2.68,mu:1.10},sedan:{wb:2.77,mu:.98},suv:{wb:2.76,mu:.94},porsche:{wb:2.45,mu:1.08}};
const carFor=id=>({id,maxSpeed:300,handling:1});
const RATES=[30,60,120];
const SURFACES={legacy:undefined,dry:{wetness:0,gradeGravity:true},wet:{wetness:1,gradeGravity:true}};
const G=9.80665;

function makeSim({z=0,off=0,speed=0,steer=0,...rest}={}){
 return {x:roadX(z)+off,z,offset:off,heading:Math.atan(roadSlope(z)),speed,steer,shake:0,distance:0,lateralSpeed:0,
  freeRoam:true,reversing:false,reverseHold:0,...rest};
}
const clone=sim=>structuredClone(sim);
function step(mod,sim,id,input,hz,surface,mode='freeroam'){
 mod.stepSteering(sim,carFor(id),input,1/hz,mode,surface);return sim;
}
/** Lock-step V180 vs V181. wheelSteer is the one field allowed to differ when
 * `rackMayDiffer`; everything else must be bit-identical on every tick. */
function parity(start,id,input,hz,surface,{seconds=1.5,rackMayDiffer=false,mode='freeroam'}={}){
 const a=clone(start),b=clone(start);let contacts=0;
 for(let i=0;i<Math.round(seconds*hz);i++){
  step(old,a,id,input,hz,surface,mode);step(next,b,id,input,hz,surface,mode);
  const label=`${id} ${mode} ${hz}Hz tick ${i} speed ${start.speed} off ${start.offset} input ${JSON.stringify(input)} ${JSON.stringify(surface)}`;
  if(rackMayDiffer){
   assert.ok(Math.abs(b.wheelSteer)<=Math.abs(a.wheelSteer),`rack grew: ${label}`);
   assert.deepStrictEqual({...b,wheelSteer:0},{...a,wheelSteer:0},label);
  }else assert.deepStrictEqual(b,a,label);
  for(const key of ['x','z','heading','speed'])assert.ok(Number.isFinite(b[key]),`${key} not finite: ${label}`);
  if(b.railContact)contacts++;
 }
 return contacts;
}

let lookoutZ=null;
for(let z=2000;z>=-20000;z-=5)if([-20,0,20].every(d=>isInOverlookZone(-9,z+d))){lookoutZ=z;break;}
assert.notEqual(lookoutZ,null,'no overlook span found for off-road coverage');

// 1. Full lock: same cornering, speed, contact and impact results as V180.
let contacts=0;
for(const id of Object.keys(CARS))for(const surface of Object.values(SURFACES))for(const hz of RATES)for(const dir of [-1,1]){
 for(const speed of [0,4,8,9.5,12,20,30,45,60])for(const brake of [0,1]){
  contacts+=parity(makeSim({speed,steer:dir}),id,{gas:1-brake,brake,steer:dir},hz,surface,{rackMayDiffer:true});
 }
 const input={gas:.5,brake:0,steer:dir};
 // shoulder, traffic-impact motion and the scenic pull-off
 contacts+=parity(makeSim({off:6.3,speed:25,steer:dir}),id,input,hz,surface,{rackMayDiffer:true});
 contacts+=parity(makeSim({speed:25,steer:dir,impactYawRate:.7*dir,impactSlip:-.15*dir}),id,input,hz,surface,{rackMayDiffer:true});
 contacts+=parity(makeSim({z:lookoutZ,off:-9,speed:14,steer:dir}),id,input,hz,surface,{rackMayDiffer:true});
}
assert.ok(contacts>0,'parity matrix never exercised rail contact');

// 2. Low speed and reverse: identical at every steering amount, wheel angle included.
for(const id of Object.keys(CARS))for(const hz of RATES)for(const steer of [-1,-.35,.1,.7,1]){
 // No throttle or gravity, so speed cannot climb past the crossover.
 for(const surface of [undefined,{wetness:1}])for(const speed of [0,.5,3,6,8.9])
  parity(makeSim({speed,steer}),id,{gas:0,brake:0,steer},hz,surface);
 for(const surface of Object.values(SURFACES)){
  for(const speed of [0,2,6])parity(makeSim({speed,reversing:true}),id,{gas:0,brake:1,steer},hz,surface);
  parity(makeSim(),id,{gas:0,brake:1,steer},hz,surface); // brake hold selects reverse
 }
}

// 3. Rack law: min(V180 rack, atan(1.5*dryYawCap*wheelbase/speed)).
const rackAt=(id,speed,extra={},surface)=>step(next,makeSim({speed,steer:1,...extra}),id,{gas:0,brake:extra.brake??0,steer:1},120,surface).wheelSteer;
for(const [id,{wb,mu}] of Object.entries(CARS)){
 for(const speed of [2,6,9,10,15,20,30,45,60,80]){
  const dryCap=.94*G*mu/Math.max(1,speed);
  const expected=Math.min(.54/(1+(speed/16)**2),Math.atan(1.5*dryCap*wb/speed));
  assert.ok(Math.abs(rackAt(id,speed)-expected)<1e-12,`${id} rack at ${speed} m/s`);
  // Weather, braking and the shoulder leave the wheel angle alone.
  for(const other of [rackAt(id,speed,{},SURFACES.wet),rackAt(id,speed,{brake:1}),rackAt(id,speed,{x:roadX(0)+6.3,offset:6.3})])
   assert.ok(Math.abs(other-expected)<1e-12,`${id} rack depends on conditions at ${speed} m/s`);
 }
 // Continuous and never increasing from rest to beyond top speed.
 let previous=rackAt(id,0);assert.equal(previous,.54);
 for(let i=1;i<=8300;i++){
  const rack=rackAt(id,i/100);
  assert.ok(rack<=previous+1e-12&&previous-rack<.0012,`${id} rack jump at ${i/100} m/s`);
  previous=rack;
 }
}

// 4. Response curve: progressive below saturation, wet and dry, 30/60/120 Hz.
function yawRate(id,speed,steer,hz,surface,brake=0){
 const sim=makeSim({speed,steer}),before=sim.heading;
 step(next,sim,id,{gas:0,brake,steer},hz,surface);
 assert.equal(sim.railContact,false);
 return Math.abs(sim.heading-before)*hz;
}
for(const id of Object.keys(CARS))for(const speed of [12,20,30,45]){
 // One 120 Hz tick from rest yaw state is the steady-state yaw target.
 const full=yawRate(id,speed,1,120),quarter=yawRate(id,speed,.25,120),half=yawRate(id,speed,.5,120);
 assert.ok(quarter>.3*full&&quarter<.45*full,`${id} ${speed}: quarter input ${quarter/full}`);
 assert.ok(half>.65*full&&half<.85*full,`${id} ${speed}: half input ${half/full}`);
 assert.ok(Math.abs(yawRate(id,speed,.75,120)-full)<1e-9,`${id} ${speed}: three-quarter input saturates`);
 assert.ok(yawRate(id,speed,1,120,{wetness:1})<full,`${id} ${speed}: wet full lock stays tyre limited`);
 assert.ok(Math.abs(yawRate(id,speed,.25,120,{wetness:1})-quarter)<1e-9,`${id} ${speed}: wet partial input`);
 assert.ok(Math.abs(yawRate(id,speed,.25,120,undefined,1)-quarter)<1e-9,`${id} ${speed}: braked partial input`);
}

// 5. Step input from centre: refresh-rate independent; bounded onset cost.
function stepResponse(mod,id,speed,target,hz,surface){
 const sim=makeSim({speed});const before=sim.heading;
 for(let i=0;i<hz/2;i++){
  step(mod,sim,id,{gas:0,brake:0,steer:target},hz,surface);
  assert.equal(sim.railContact,false);
 }
 return {sim,turned:Math.abs(sim.heading-before)};
}
for(const id of Object.keys(CARS))for(const surface of Object.values(SURFACES))for(const speed of [20,30])for(const target of [-1,-.4,.4,1]){
 const reference=stepResponse(next,id,speed,target,120,surface);
 for(const hz of [30,60]){
  const {sim}=stepResponse(next,id,speed,target,hz,surface);
  for(const key of ['x','z','heading','speed','steer'])
   assert.ok(Math.abs(sim[key]-reference.sim[key])<1e-6,`${id} ${speed} ${target}: ${key} differs at ${hz}Hz`);
 }
 const baseline=stepResponse(old,id,speed,target,120,surface);
 assert.ok(reference.turned<=baseline.turned+1e-9,`${id}: progressive rack turned further than V180`);
 if(Math.abs(target)===1)assert.ok(baseline.turned-reference.turned<.03,`${id} ${speed}: full-lock onset lost ${baseline.turned-reference.turned} rad`);
}

// 6. Assisted, manual, drift and sport are untouched.
for(const id of Object.keys(CARS))for(const hz of RATES)for(const surface of Object.values(SURFACES))
 for(const mode of ['assisted','manual','drift','sport'])for(const steer of [-1,.4])
  parity(makeSim({speed:25,freeRoam:false}),id,{gas:.6,brake:0,steer,handbrake:0},hz,surface,{mode});

console.log('V181 P3 steering: all checks passed');
