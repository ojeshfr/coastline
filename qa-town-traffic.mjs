// Stage 3a: opt-in AI traffic on the town service street.
// Run from repository root: node qa-town-traffic.mjs
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {Traffic} from './docs/traffic.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {branchOffset,branchOffsetDeriv} from './docs/town-route-graph.js';
import {footprintPaved} from './docs/town-branch-physics.js';
import {TOWN_HOLD_Z,townMergeClear,townAdvance} from './docs/town-traffic.js';

let failed=0;
const test=(name,fn)=>{try{fn();console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+'\n',e.stack||e);}};
const dt=1/60,dry={wetness:0},wet={wetness:1};
const driver=(z,o,extra={})=>({x:roadX(z)+o,z,speed:0,heading:Math.atan(roadSlope(z)),
 freeRoam:true,townBranchEnabled:true,townBranchTrafficEnabled:true,...extra});
const onStreet=z=>driver(z,branchOffset(z),{heading:Math.atan(roadSlope(z)+branchOffsetDeriv(z))});
// Parked in a southbound lane, so it never affects northbound traffic.
const bystander=()=>driver(-3700,-5.25);
function put(t,i,z,v,route=null){
 const a=t.actors[i];
 Object.assign(a,{active:true,lane:3,target:3,z,v,desired:Math.max(20,v),acc:0,drive:0,relax:1e9,brain:1e9,
  signalLead:0,signalSide:0,signalOn:false,laneTime:0,haveRelative:false,counted:false,touch:false,touched:false,
  wander:0,route,commit:false,roadV:v,latV:0});
 a.lateral=route==='on'?branchOffset(z):5.25;t._render(a,0);return a;
}
// Actor 0 (northbound) is the subject. Actor 2 is an optional northbound C1 car;
// actor 1 is southbound and never interacts.
function rig(player,count=1){
 const t=new Traffic(new T.Scene(),'sparse');t.reset(player.z);t._count=count;
 if(count>1){const s=t.actors[1];s.lane=s.target=0;s.lateral=-5.25;}
 return t;
}
function step(t,a,player,surface){
 const old={x:a.x,y:a.y,z:a.z,v:a.v,yaw:a.yaw};
 const result=t.update(player,dt,surface);
 assert.ok(a.active,'actor left the simulation');
 const moved=Math.hypot(a.x-old.x,a.y-old.y,a.z-old.z);
 assert.ok(moved<=Math.max(old.v,a.v)*dt*1.03+1e-4,'position jump '+moved+' at z '+a.z);
 assert.ok(Math.abs(a.v-old.v)<=8*dt+1e-6,'speed jump '+(a.v-old.v)+' at z '+a.z);
 assert.ok(Math.abs(Math.atan2(Math.sin(a.yaw-old.yaw),Math.cos(a.yaw-old.yaw)))<=.9*dt+1e-6,'yaw jump at z '+a.z);
 assert.ok(footprintPaved(a.x,a.z,a.yaw,a.width*.5,a.length*.5),'off pavement at z '+a.z+' lateral '+a.lateral);
 assert.ok(Math.abs(a.model.position.y-roadY(a.z)-.01)<1e-9&&Math.abs(a.model.position.x-a.x)<1e-9,'rendered pose');
 return result;
}

test('without the exact opt-in every actor matches and none takes a route',()=>{
 const variants=[{townBranchTrafficEnabled:undefined},{townBranchTrafficEnabled:1},{townBranchEnabled:false}];
 const runs=variants.map(()=>new Traffic(new T.Scene(),'high'));
 const snap=t=>[t._seed,...t.actors.map(a=>[a.active,a.x,a.z,a.v,a.lane,a.target,a.route,a.model.position.toArray(),a.model.quaternion.toArray()])];
 for(const t of runs)t.reset(-3550);
 for(let i=0;i<2400;i++){
  const z=-3550-12*i*dt;
  runs.forEach((t,j)=>t.update(driver(z,-5.25,{speed:12,...variants[j]}),dt,dry));
  assert.deepEqual(snap(runs[1]),snap(runs[0]));assert.deepEqual(snap(runs[2]),snap(runs[0]));
  assert.ok(runs[0].actors.every(a=>a.route===null));
 }
});

for(const [label,surface] of [['dry',dry],['wet',wet]])test(label+': continuous C1, street peak and C1 route, on pavement',()=>{
 const p=bystander(),t=rig(p),a=put(t,0,-3565,16),pool=t.actors.length;
 let entered=false,peak=false,done=false;
 for(let i=0;i<3600&&!done;i++){
  step(t,a,p,surface);
  if(a.route==='on'){entered=true;if(Math.abs(a.z+3744)<1&&Math.abs(a.lateral-28)<.05)peak=true;}
  if(entered&&a.route===null&&a.z<-3860)done=true;
 }
 assert.ok(entered&&peak&&done,JSON.stringify({entered,peak,done,z:a.z}));
 assert.ok(Math.abs(a.lateral-5.25)<.1);assert.equal(a.lane,3);assert.equal(t.actors.length,pool);
});

test('opting out on the street finishes the route without a jump',()=>{
 const t=rig(bystander()),a=put(t,0,-3740,9,'on');let p=bystander();
 for(let i=0;i<1800;i++){
  if(i===30)p={...p,townBranchTrafficEnabled:false,townBranchEnabled:false};
  step(t,a,p,dry);
  if(i>30&&a.route===null)break;
 }
 assert.equal(a.route,null);assert.ok(a.z<=-3828);
});

test('recycling and reset clear route state',()=>{
 const t=rig(bystander()),a=put(t,0,-3740,9,'on');a.commit=true;
 t._place(a,-3700,-66,0);assert.equal(a.route,null);assert.equal(a.commit,false);
 put(t,0,-3740,9,'on');t.reset(-3700);assert.equal(a.route,null);
});

test('a separated street car is invisible to C1 traffic',()=>{
 const p=bystander(),t=rig(p,3),a=put(t,0,-3744,0,'on'),b=put(t,2,-3720,20);
 for(let i=0;i<120;i++){t.update(p,dt,dry);assert.ok(b.v>19,'C1 braked for the street car: '+b.v);}
 assert.ok(b.z<a.z-10);
});

for(const [label,surface] of [['dry',dry],['wet',wet]])test(label+': unsafe merge yields at the line, then resumes',()=>{
 const p=bystander(),t=rig(p,3),a=put(t,0,-3780,8,'on'),b=put(t,2,-3640,20);
 let slowest=Infinity;
 for(let i=0;i<3600&&a.route;i++){
  step(t,a,p,surface);
  if(a.route&&!a.commit){assert.ok(a.z>=TOWN_HOLD_Z-1e-6,'passed the yield line '+JSON.stringify({z:a.z,route:a.route,commit:a.commit,v:a.v}));slowest=Math.min(slowest,a.v);}
  else assert.ok(b.z<a.z,'merged while the C1 car was still behind');
  assert.ok(Math.abs(a.z-b.z)>(a.length+b.length)*.5||Math.abs(a.x-b.x)>(a.width+b.width)*.5,'vehicles overlap');
 }
 assert.ok(slowest<1,'never yielded');assert.equal(a.route,null,'never resumed');
});

test('merge gap rule',()=>{
 const a={z:TOWN_HOLD_Z,v:0,length:4.6},car=(z,v)=>[{z,v,length:4.6}];
 assert.equal(townMergeClear(a,[],0),true);
 assert.equal(townMergeClear(a,car(a.z+20,22),0),false);
 assert.equal(townMergeClear(a,car(a.z,0),0),false);
 assert.equal(townMergeClear(a,car(-3835,0),0),false);
 assert.equal(townMergeClear(a,car(-3900,20),0),true);
 assert.equal(townMergeClear(a,car(a.z+320,22),0),true);
});

for(const [label,surface] of [['dry',dry],['wet',wet]])test(label+': stops behind a player on the street, no contact or near miss',()=>{
 const p=onStreet(-3760),t=rig(p),a=put(t,0,-3710,9,'on');
 for(let i=0;i<900;i++){const r=step(t,a,p,surface);assert.equal(r.collision,false);assert.equal(r.nearMisses,0);}
 assert.ok(a.v<.5,'still moving '+a.v);assert.ok(a.z-p.z>a.length*.5+2.3,'gap '+(a.z-p.z));
});

test('swept contact with a street car is still reported',()=>{
 const t=rig(onStreet(-3760)),a=put(t,0,-3730,0,'on');
 t.update(onStreet(-3760),dt,dry);
 const r=t.update(onStreet(a.z),dt,dry);
 assert.equal(r.collision,true);assert.equal(r.nearMisses,0);
});

test('full traffic: at most one routed actor and a stable pool',()=>{
 const t=new Traffic(new T.Scene(),'high'),p=bystander();t.reset(p.z);
 for(let i=0;i<18000;i++){
  t.update(p,dt,dry);
  assert.ok(t.actors.filter(a=>a.active&&a.route).length<=1);assert.equal(t.actors.length,18);
 }
});

const footprintOverlap=(a,b)=>{
 const axes=q=>[[Math.cos(q.yaw),-Math.sin(q.yaw)],[Math.sin(q.yaw),Math.cos(q.yaw)]];
 const aa=axes(a),bb=axes(b),dx=b.x-a.x,dz=b.z-a.z;
 const radius=(q,ax,dirs)=>q.width*.5*Math.abs(ax[0]*dirs[0][0]+ax[1]*dirs[0][1])+q.length*.5*Math.abs(ax[0]*dirs[1][0]+ax[1]*dirs[1][1]);
 return [...aa,...bb].every(v=>Math.abs(dx*v[0]+dz*v[1])<radius(a,v,aa)+radius(b,v,bb)-.04);
};
for(const [label,surface] of [['dry',dry],['wet',wet]])test('full normal traffic: observed routed AI footprint clearance '+label,()=>{
 const t=new Traffic(new T.Scene(),'high'),p=bystander();t.reset(p.z);
 let onTicks=0,merges=0;
 for(let i=0;i<18000;i++){
  const was=t.actors.find(a=>a.active&&a.route==='on');
  t.update(p,dt,surface);
  const a=t.actors.find(a=>a.active&&a.route==='on')||was;
  if(!a||!a.active||Math.abs(a.z+3744)>100)continue;
  if(a.route==='on')onTicks++;else merges++;
  for(const b of t.actors)if(b!==a&&b.active&&Math.abs(b.z-a.z)<9)
   assert.ok(!footprintOverlap(a,b),JSON.stringify({i,z:a.z,v:a.v,route:a.route,commit:a.commit,other:b.z,otherLane:b.lane,otherV:b.v}));
 }
 assert.ok(onTicks>120,'no routed traffic exercised');
 console.log('  observed branch ticks='+onTicks+' merges='+merges);
});
test('street distance step is metric',()=>{
 for(const z of [-3665,-3700,-3786]){
  const dz=townAdvance(z,.2),w=q=>[roadX(q)+branchOffset(q),roadY(q),q],a=w(z),b=w(z-dz);
  assert.ok(Math.abs(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])-.2)<1e-3);
 }
});

if(failed){console.error(failed+' failed');process.exit(1);}
console.log('All town traffic checks passed');
