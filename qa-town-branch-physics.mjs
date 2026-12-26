// Private Stage 2c: opt-in free roam on the town service street.
// Run from repository root: node qa-town-branch-physics.mjs
import assert from 'node:assert/strict';
import {stepSteering} from './docs/driving.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {CAR_TYPES} from './docs/cars.js';
import {branchOffset,TOWN_BRANCH_DESCRIPTOR,ROUTE_GRAPH} from './docs/town-route-graph.js';
import {planTownChunk} from './docs/coastal-town.js';
import {h2} from './docs/offroad-surface.js';

let failed=0;
const test=(name,fn)=>{try{const note=fn();console.log('PASS '+name+(note?' — '+note:''));}catch(e){failed++;console.error('FAIL '+name+'\n',e.stack||e);}};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const tangent=z=>Math.atan(roadSlope(z));
const dry={wetness:0,gradeGravity:true},wet={wetness:1,gradeGravity:true};
const HALF={gt:[.955,2.31],apex:[1,2.27],sedan:[.915,2.32],suv:[.97,2.29],porsche:[.95,2.27]};

// Independent pavement oracle: a dense polyline of the street, not the solver.
const line=[];for(let z=-3828;z<=-3660+1e-9;z+=.1)line.push([roadX(z)+branchOffset(Math.min(z,-3660)),z]);
const streetDistance=(x,z)=>{let best=Infinity;const lo=Math.max(0,Math.floor((z+3828-6)/.1)-2),hi=Math.min(line.length-1,Math.ceil((z+3828+6)/.1)+2);for(let j=lo;j<=hi;j++){const [px,pz]=line[j];if(Math.abs(pz-z)>6)continue;best=Math.min(best,Math.hypot(px-x,pz-z));}return best;};
function assertPaved(sim,car){
 const [w,l]=HALF[car.id],c=Math.cos(sim.heading),s=Math.sin(sim.heading);
 for(const a of [-w,0,w])for(let i=-4;i<=4;i++){
  const b=i/4*l,x=sim.x+a*c-b*s,z=sim.z-a*s-b*c;
  if(Math.abs(x-roadX(z))<=7.47)continue;
  const d=streetDistance(x,z);assert.ok(d<=3.26,`off pavement: o=${x-roadX(z)} z=${z} street=${d}`);
 }
}
const start=(z,o,heading=tangent(z),speed=0,enabled=true)=>({x:roadX(z)+o,y:roadY(z),z,offset:o,heading,speed,distance:0,steer:0,lateralSpeed:0,shake:0,townBranchEnabled:enabled});
function tick(sim,car,input,surface=dry,check=true,dt=1/60){
 const old={...sim};stepSteering(sim,car,{gas:0,brake:0,steer:0,...input},dt,'freeroam',surface);
 for(const k of ['x','y','z','speed','heading','offset','distance'])assert.ok(Number.isFinite(sim[k]),k+' not finite');
 const moved=Math.hypot(sim.x-old.x,sim.y-old.y,sim.z-old.z),top=Math.max(old.speed,sim.speed)+12*dt;
 assert.ok(moved<=top*dt*1.02+1e-6,'moved farther than speed allows: '+moved);
 assert.ok(Math.abs(sim.y-roadY(sim.z))<1e-9,'height left the pavement');
 assert.ok(Math.abs(sim.x-roadX(sim.z)-sim.offset)<1e-8);
 if(check)assertPaved(sim,car);
}
// Pure pursuit using only pedals and steering. `street` picks the line to follow.
function follow(sim,car,facing,target,surface){
 const z=sim.z-facing*7,o=z<=-3660&&z>=-3828?branchOffset(z):5.25;
 const want=Math.atan2(sim.x-roadX(z)-o,sim.z-z);
 tick(sim,car,{gas:sim.speed<target?.6:0,brake:sim.speed>target+1?.3:0,steer:clamp(2.5*wrap(sim.heading-want),-1,1)},surface);
}

test('static geometry graph never activates gameplay',()=>{assert.equal(TOWN_BRANCH_DESCRIPTOR.enabled,false);assert.equal(ROUTE_GRAPH.branchEnabled,false);});

test('flag off keeps C1 bounds; flag on away from the town is identical',()=>{
 for(const car of CAR_TYPES){
  for(const z of [-3665,-3744,-3825]){
   const sim=start(z,5.25,tangent(z),14,false);
   for(let i=0;i<240;i++){tick(sim,car,{gas:.5,steer:1});assert.ok(sim.offset<=6.6200001);}
  }
  const a=start(-600,5.25,tangent(-600),20,false),b=start(-600,5.25,tangent(-600),20,true);
  for(let i=0;i<360;i++){const input={gas:.6,steer:Math.sin(i/40)};tick(a,car,input,wet,false);tick(b,car,input,wet,false);
   assert.deepEqual({...b,townBranchEnabled:false},a);}
 }
});

test('both directions: C1 into the street and back, every car, wet and dry',()=>{
 for(const car of CAR_TYPES)for(const surface of [dry,wet])for(const facing of [1,-1]){
  const z0=facing>0?-3630:-3858,sim=start(z0,5.25,tangent(z0)+(facing>0?0:Math.PI));
  const done=()=>facing>0?sim.z<-3852:sim.z>-3636;
  let peak=0,contacts=0;
  for(let i=0;i<60*60&&!done();i++){follow(sim,car,facing,10,surface);peak=Math.max(peak,sim.offset);if(sim.railContact)contacts++;}
  assert.ok(done(),`${car.id} facing ${facing} stopped at z=${sim.z} o=${sim.offset}`);
  assert.ok(peak>26,'never took the street: '+peak);assert.equal(contacts,0);assert.ok(Math.abs(sim.offset)<7,'did not rejoin C1');
 }
 return '16 runs, no contact';
});

test('street asphalt has full grip and normal drag',()=>{
 const sim=start(-3744,28,tangent(-3744),10);tick(sim,CAR_TYPES[0],{},dry);
 assert.ok(sim.surfaceGrip>.99,'street grip '+sim.surfaceGrip);assert.equal(sim.surfaceType,'asphalt');
});

test('the grass between C1 and the street is blocked, and fast hits lose energy',()=>{
 for(const car of CAR_TYPES)for(const surface of [dry,wet])for(const v of [3,14,50]){
  // After a hit the car may slide on along the street, so its lower bound there
  // only rules out reaching C1 through the middle.
  for(const [o,turn,low,high] of [[3,-Math.PI/2,-8,7.5],[28,Math.PI/2,12,33],[28,-Math.PI/2,12,33]]){
   const sim=start(-3744,o,tangent(-3744)+turn,v);let hit=false,slowest=v;
   for(let i=0;i<180;i++){tick(sim,car,{gas:1},surface);hit||=sim.railContact;slowest=Math.min(slowest,sim.speed);assert.ok(sim.offset>low&&sim.offset<high,`crossed: ${o} -> ${sim.offset}`);}
   assert.ok(hit,'no contact');if(v>=14)assert.ok(slowest<v*.7,'kept energy '+slowest);
  }
 }
});

test('nose into an edge: reverse backs away and throttle drives out again',()=>{
 for(const car of CAR_TYPES)for(const turn of [-Math.PI/2,Math.PI/2]){
  const sim=start(-3744,28,tangent(-3744)+turn,5);
  for(let i=0;i<120;i++)tick(sim,car,{gas:.6});
  for(let i=0;i<600&&!sim.reversing;i++)tick(sim,car,{brake:1});
  assert.ok(sim.reversing,'reverse not selected');
  const x=sim.x,z=sim.z;
  for(let i=0;i<90;i++)tick(sim,car,{brake:1});assert.ok(Math.hypot(sim.x-x,sim.z-z)>.5,car.id+' trapped in reverse');
  for(let i=0;i<180;i++)tick(sim,car,{gas:1,steer:.6});
  assert.ok(!sim.reversing&&sim.speed>0,car.id+' trapped going forward');
 }
});

test('erratic input near the street never leaves the pavement',()=>{
 let ticks=0;
 for(const car of CAR_TYPES)for(const z of [-3662,-3690,-3705,-3744,-3790,-3826])for(const v of [6,30,60]){
  const slope=Math.atan(roadSlope(z)+(branchOffset(z+.01)-branchOffset(z-.01))/.02);
  const sim=start(z,branchOffset(z),slope,v);
  for(let i=0;i<360;i++,ticks++){const k=Math.floor(i/45);tick(sim,car,{gas:k%3===2?0:1,brake:k%5===4?1:0,steer:Math.sin(k*2.3+v)>0?1:-1},k%2?wet:dry);}
 }
 return ticks+' checked ticks';
});

test('buildings, lamps and trees stay off the street asphalt',()=>{
 const plan=planTownChunk(-20,{surface:(x,z)=>roadY(z)+.9,roadX,roadSlope,h2});
 assert.ok(plan.buildings.length>0);
 for(const b of plan.buildings)for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){
  const [x,z]=b.toWorld((i/8-.5)*b.w,(j/8-.5)*b.d);assert.ok(streetDistance(x,z)>3.25&&x-roadX(z)>7.5,'building on pavement');
 }
 for(const p of [...plan.lamps,...plan.streetTrees])assert.ok(streetDistance(p.x,p.z)>3.25,'prop on pavement');
});

if(failed){console.error(failed+' failed');process.exitCode=1;}else console.log('All town-branch physics checks passed.');
