// Private opt-in Stage: free-roam physics and navigation on the second Ridge Market spur.
// Run from repository root: node qa-ridge-spur-physics.mjs
import assert from 'node:assert/strict';
import {stepSteering,townNavRoute,routeDirection,resetDriftState} from './docs/driving.js';
import {roadX,roadY,roadSlope,roadGrade} from './docs/road.js';
import {CAR_TYPES} from './docs/cars.js';
import {
 SPUR_ID,SPUR_Z_START,SPUR_Z_END,SPUR_ASPHALT_HALF_WIDTH,
 spurOffset,spurOffsetDeriv,SPUR_SOUTH_JUNCTION,SPUR_NORTH_JUNCTION
} from './docs/ridge-spur-route.js';
import {RIDGE_MARKET_FUTURE_CORRIDOR} from './docs/ridge-market.js';
import {onRidgeSpur} from './docs/ridge-spur-physics.js';
import {branchOffset} from './docs/town-route-graph.js';
import {sampleGroundHeight} from './docs/offroad-surface.js';

let failed=0;
const test=(name,fn)=>{try{const note=fn();console.log('PASS '+name+(note?' — '+note:''));}catch(e){failed++;console.error('FAIL '+name+'\n',e.stack||e);}};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const tangent=z=>Math.atan(roadSlope(z));
const spurTangent=z=>Math.atan(roadSlope(z)+(spurOffsetDeriv(z)??0));
const dry={wetness:0,gradeGravity:true},wet={wetness:1,gradeGravity:true};
const HALF={gt:[.955,2.31],apex:[1,2.27],sedan:[.915,2.32],suv:[.97,2.29],porsche:[.95,2.27]};

// Independent pavement oracle: dense polyline of the finite spur asphalt, not the solver.
const step=0.1;
const line=[];
for(let z=SPUR_Z_END;z<=SPUR_Z_START+1e-9;z+=step){
 const zc=clamp(z,SPUR_Z_END,SPUR_Z_START);
 line.push([roadX(zc)+spurOffset(zc),zc]);
}
const spurDistance=(x,z)=>{
 let best=Infinity;
 const lo=Math.max(0,Math.floor((z-SPUR_Z_END-6)/step)-2);
 const hi=Math.min(line.length-1,Math.ceil((z-SPUR_Z_END+6)/step)+2);
 for(let j=lo;j<=hi;j++){
  const [px,pz]=line[j];
  if(Math.abs(pz-z)>6)continue;
  best=Math.min(best,Math.hypot(px-x,pz-z));
 }
 return best;
};
function assertPaved(sim,car){
 const [w,l]=HALF[car.id],c=Math.cos(sim.heading),s=Math.sin(sim.heading);
 for(const a of [-w,0,w])for(let i=-4;i<=4;i++){
  const b=i/4*l,x=sim.x+a*c-b*s,z=sim.z-a*s-b*c;
  if(Math.abs(x-roadX(z))<=7.47)continue;
  const d=spurDistance(x,z);
  assert.ok(d<=SPUR_ASPHALT_HALF_WIDTH+.02,`off spur pavement: o=${(x-roadX(z)).toFixed(3)} z=${z.toFixed(3)} spurDist=${d.toFixed(3)}`);
 }
}
const start=(z,o,heading=tangent(z),speed=0,extra={})=>({
 x:roadX(z)+o,y:roadY(z),z,offset:o,heading,speed,
 distance:0,steer:0,lateralSpeed:0,shake:0,
 ridgeSpurEnabled:true,...extra
});
const pavement=sim=>roadY(sim.z),shared=sim=>sampleGroundHeight(sim.x,sim.z);
function tick(sim,car,input,surface=dry,check=true,dt=1/60,mode='freeroam',height=pavement){
 const old={...sim};
 stepSteering(sim,car,{gas:0,brake:0,steer:0,...input},dt,mode,surface);
 for(const k of ['x','y','z','speed','heading','offset','distance'])assert.ok(Number.isFinite(sim[k]),k+' not finite');
 const moved=Math.hypot(sim.x-old.x,sim.y-old.y,sim.z-old.z),top=Math.max(old.speed,sim.speed)+12*dt;
 assert.ok(moved<=top*dt*1.02+1e-6,'moved farther than speed allows: '+moved);
 assert.ok(Math.abs(sim.y-height(sim))<1e-9,height===pavement?'height left the pavement':'height left the shared ground');
 assert.ok(Math.abs(sim.x-roadX(sim.z)-sim.offset)<1e-8);
 if(check)assertPaved(sim,car);
}
function follow(sim,car,facing,target,surface){
 const z=sim.z-facing*6.5;
 const o=z<=SPUR_Z_START&&z>=SPUR_Z_END?spurOffset(z):5.25;
 const want=Math.atan2(sim.x-roadX(z)-o,sim.z-z);
 tick(sim,car,{gas:sim.speed<target?.65:0,brake:sim.speed>target+1?.3:0,steer:clamp(2.8*wrap(sim.heading-want),-1,1)},surface);
}

test('static player route descriptors active without AI',()=>{
 assert.equal(RIDGE_MARKET_FUTURE_CORRIDOR.enabled,true);
 assert.equal(RIDGE_MARKET_FUTURE_CORRIDOR.drivableInCurrentBuild,true);
 assert.equal(RIDGE_MARKET_FUTURE_CORRIDOR.physicsActivated,true);
 assert.equal(SPUR_SOUTH_JUNCTION.enabled,true);
 assert.equal(SPUR_NORTH_JUNCTION.enabled,true);
 assert.equal(SPUR_ID,'ridge-market-24-future-spur');
});

test('flag off/undefined keeps C1 bounds; flag on outside window is bit-exact',()=>{
 for(const car of CAR_TYPES){
  for(const z of [-4460,-4512,-4565]){
   for(const flag of [undefined,false]){
    const sim=start(z,5.25,tangent(z),14,{ridgeSpurEnabled:flag});
    for(let i=0;i<240;i++){
     tick(sim,car,{gas:.5,steer:1},dry,false);
     assert.ok(sim.offset<=6.6200001,`${car.id} escaped C1 with flag=${flag}: ${sim.offset}`);
     assert.equal(townNavRoute(sim).id,'c1-main');
     assert.equal(sim.ridgeSpurRoute,undefined);
    }
   }
  }
  for(const z of [-600,-3744,-4300,-4700]){
   const townOn=z===-3744;
   const a=start(z,5.25,tangent(z),20,{ridgeSpurEnabled:false,townBranchEnabled:townOn});
   const b=start(z,5.25,tangent(z),20,{ridgeSpurEnabled:true,townBranchEnabled:townOn});
   for(let i=0;i<180;i++){
    const input={gas:.6,steer:Math.sin(i/40)};
    tick(a,car,input,wet,false);
    tick(b,car,input,wet,false);
    assert.deepEqual({...b,ridgeSpurEnabled:false},a);
   }
  }
 }
});

test('ridge flag requires freeRoam true',()=>{
 for(const mode of ['assisted','manual','drift']){
  const sim=start(-4512,5.25,tangent(-4512),14,{ridgeSpurEnabled:true,ridgeSpurRoute:true});
  assert.equal(townNavRoute(sim).id,'c1-main');
  tick(sim,CAR_TYPES[0],{gas:.5,steer:.6},dry,false,1/60,mode);
  assert.notEqual(sim.freeRoam,true);
  assert.equal(sim.ridgeSpurRoute,undefined);
  assert.equal(townNavRoute(sim).id,'c1-main');
 }
});

test('all 4 profiles, dry/wet, both directions: enter C1 -> spur -> rejoin C1 with nav lifecycle',()=>{
 for(const car of CAR_TYPES)for(const surface of [dry,wet])for(const facing of [1,-1]){
  const z0=facing>0?SPUR_Z_START+30:SPUR_Z_END-30;
  const sim=start(z0,5.25,tangent(z0)+(facing>0?0:Math.PI),0);
  const done=()=>facing>0?sim.z<SPUR_Z_END-24:sim.z>SPUR_Z_START+24;
  let peak=0,contacts=0,sawActive=false,sawName=false,dirOk=true;
  for(let i=0;i<60*60&&!done();i++){
   follow(sim,car,facing,9,surface);
   peak=Math.max(peak,sim.offset);
   if(sim.railContact)contacts++;
   const nav=townNavRoute(sim);
   if(nav.id===SPUR_ID){
    sawActive=true;
    if(nav.routeName==='Ridge Market street')sawName=true;
    if(routeDirection(sim,facing)!==facing)dirOk=false;
   }
  }
  assert.ok(done(),`${car.id} facing ${facing} wet=${surface.wetness} stopped at z=${sim.z} o=${sim.offset}`);
  assert.ok(peak>27,`${car.id} never reached spur peak: ${peak}`);
  assert.equal(contacts,0,`${car.id} hit edge while following spur`);
  assert.ok(sawActive,'route never activated ridge-market-24-future-spur');
  assert.ok(sawName,'routeName was not Ridge Market street');
  assert.ok(dirOk,'routeDirection disagreed with derivative tangent');
  assert.ok(Math.abs(sim.offset)<7,'did not rejoin C1');
  assert.equal(sim.ridgeSpurRoute,undefined,'stale ridgeSpurRoute after rejoin');
  assert.equal(townNavRoute(sim).id,'c1-main','stale townNavRoute after rejoin');
 }
 return '16 runs, 0 contacts, route active and cleared on rejoin';
});

test('spur asphalt has full dry grip and preserves wet grip reduction',()=>{
 const a=start(-4512,29.5,spurTangent(-4512),14);tick(a,CAR_TYPES[0],{},dry);
 assert.ok(onRidgeSpur(a.x,a.z),'expected onRidgeSpur at mid-span');
 assert.ok(a.surfaceGrip>.99,'dry spur grip '+a.surfaceGrip);
 assert.equal(a.surfaceType,'asphalt');
 const b=start(-4512,29.5,spurTangent(-4512),14);tick(b,CAR_TYPES[0],{},wet);
 assert.ok(b.wetGrip<1&&b.surfaceGrip<a.surfaceGrip,'wet grip not reduced: '+b.surfaceGrip);
 assert.equal(townNavRoute(a).id,SPUR_ID);
 assert.equal(townNavRoute(a).routeName,'Ridge Market street');
});

test('grass shortcuts between C1 and spur and outer edges are rejected with energy loss',()=>{
 for(const car of CAR_TYPES)for(const surface of [dry,wet])for(const v of [3,14,50]){
  for(const [o,turn,low,high] of [[3,-Math.PI/2,-8,7.5],[29.5,Math.PI/2,12,34.5],[29.5,-Math.PI/2,12,34.5]]){
   const sim=start(-4512,o,tangent(-4512)+turn,v);
   let hit=false,slowest=v;
   for(let i=0;i<180;i++){
    tick(sim,car,{gas:1},surface);
    hit||=sim.railContact;
    slowest=Math.min(slowest,sim.speed);
    assert.ok(sim.offset>low&&sim.offset<high,`crossed median/edge: ${o} -> ${sim.offset}`);
   }
   assert.ok(hit,`no contact for ${car.id} v=${v} o=${o}`);
   if(v>=14)assert.ok(slowest<v*.7,`kept too much energy: ${slowest} from ${v}`);
  }
 }
});

test('nose into spur edge: reverse backs away, forward exits, and reset clears stale route',()=>{
 for(const car of CAR_TYPES)for(const turn of [-Math.PI/2,Math.PI/2]){
  const sim=start(-4512,29.5,tangent(-4512)+turn,5);
  for(let i=0;i<120;i++)tick(sim,car,{gas:.6});
  for(let i=0;i<600&&!sim.reversing;i++)tick(sim,car,{brake:1});
  assert.ok(sim.reversing,'reverse not selected');
  const x=sim.x,z=sim.z;
  for(let i=0;i<90;i++)tick(sim,car,{brake:1});
  assert.ok(Math.hypot(sim.x-x,sim.z-z)>.5,car.id+' trapped in reverse');
  for(let i=0;i<180;i++)tick(sim,car,{gas:1,steer:.6});
  assert.ok(!sim.reversing&&sim.speed>0,car.id+' trapped going forward');
  resetDriftState(sim);
  assert.equal(sim.ridgeSpurRoute,undefined,'stale ridgeSpurRoute after reset');
  assert.equal(townNavRoute(sim).id,'c1-main');
 }
});

test('opposing headings in spur yield correct routeDirection from derivative tangent',()=>{
 const sim=start(-4512,29.5,spurTangent(-4512),0);
 tick(sim,CAR_TYPES[0],{gas:0});
 assert.equal(routeDirection(sim,1),1);
 assert.equal(townNavRoute(sim).id,SPUR_ID);
 // Set opposite heading independently to check route-facing classification.
 sim.heading=wrap(spurTangent(-4512)+Math.PI);
 assert.equal(routeDirection(sim,1),-1);
 tick(sim,CAR_TYPES[0],{gas:.4});
 assert.equal(routeDirection(sim,-1),-1);
 assert.equal(townNavRoute(sim).id,SPUR_ID);
});

test('erratic input near spur junctions and mid-span never leaves paved union',()=>{
 let ticks=0;
 for(const car of CAR_TYPES)for(const z of [-4454,-4475,-4495,-4512,-4535,-4570])for(const v of [6,30,60]){
  const sim=start(z,spurOffset(z),spurTangent(z),v);
  for(let i=0;i<360;i++,ticks++){
   const k=Math.floor(i/45);
   tick(sim,car,{gas:k%3===2?0:1,brake:k%5===4?1:0,steer:Math.sin(k*2.3+v)>0?1:-1},k%2?wet:dry);
  }
 }
 return ticks+' checked ticks';
});

test('prior town service street and overlook pull-off remain unaffected',()=>{
 const town=start(-3744,branchOffset(-3744),tangent(-3744),10,{townBranchEnabled:true,ridgeSpurEnabled:true});
 tick(town,CAR_TYPES[0],{gas:.2},dry,false);
 assert.equal(townNavRoute(town).id,'town-20-service-street');
 assert.equal(townNavRoute(town).routeName,'Town street');
 assert.equal(town.ridgeSpurRoute,undefined);

 // Both open pull-offs, outside the ridge window, must match exactly with ridge flag off/on.
 for(const [z,zone] of [[-2800,'overlook-2'],[-96,'overlook-1']]){
  const y=sampleGroundHeight(roadX(z)-8.5,z);
  const a=start(z,-8.5,tangent(z),8,{y,ridgeSpurEnabled:false});
  const b=start(z,-8.5,tangent(z),8,{y,ridgeSpurEnabled:true});
  let visited=false;
  for(let i=0;i<180;i++){
   const input={gas:.35,steer:Math.sin(i/30)*.4};
   tick(a,CAR_TYPES[0],input,dry,false,1/60,'freeroam',shared);
   tick(b,CAR_TYPES[0],input,dry,false,1/60,'freeroam',shared);
   assert.deepEqual({...b,ridgeSpurEnabled:false},a);
   visited||=a.offroadZone===zone;
  }
  assert.ok(visited,'never drove on '+zone);
 }
});

if(failed){console.error(failed+' failed');process.exitCode=1;}else console.log('All ridge-spur physics checks passed.');
