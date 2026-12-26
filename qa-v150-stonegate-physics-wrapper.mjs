// Stonegate physics wrapper, source-only stage.
// Run from repository root: node qa-v150-stonegate-physics-wrapper.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {roadX,roadSlope} from './docs/road.js';
import * as R from './docs/stonegate-route.js';
import {stonegateChunkMesh} from './docs/stonegate-render.js';
import * as P from './docs/stonegate-physics.js';

let failed=0;
const test=(name,fn)=>{try{const note=fn();console.log('PASS '+name+(note?' — '+note:''));}catch(e){failed++;console.error('FAIL '+name+'\n',e.stack||e);}};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const Z0=R.STONEGATE_Z_START,Z1=R.STONEGATE_Z_END,MID=R.STONEGATE_SEAM_Z;
const tangent=z=>Math.atan(roadSlope(z));
// Body half sizes, copied from the driving.js profiles.
const CARS={gt:[.955,2.31],apex:[1,2.27],sedan:[.915,2.32],suv:[.97,2.29],porsche:[.95,2.27]};

// Independent pavement oracle: its own containment over the rendered triangles,
// plus analytic C1 (7.55 covers the chord deviation and join tolerance).
const buckets=new Map();
for(const id of R.STONEGATE_CHUNK_IDS){
 const {positions,indices}=stonegateChunkMesh(id);
 for(let i=0;i<indices.length;i+=3){
  const tri=[0,1,2].map(k=>positions[indices[i+k]]),zs=tri.map(p=>p[2]);
  for(let b=Math.floor(Math.min(...zs)/2);b<=Math.floor(Math.max(...zs)/2);b++){
   if(!buckets.has(b))buckets.set(b,[]);
   buckets.get(b).push(tri);
  }
 }
}
const edge=(a,b,x,z)=>((b[0]-a[0])*(z-a[2])-(b[2]-a[2])*(x-a[0]))/(Math.hypot(b[0]-a[0],b[2]-a[2])||1);
const inMesh=(x,z)=>(buckets.get(Math.floor(z/2))||[]).some(([a,b,c])=>{
 const area=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
 if(Math.abs(area)<1e-8)return false;
 const s=Math.sign(area);
 return edge(a,b,x,z)*s>=-.002&&edge(b,c,x,z)*s>=-.002&&edge(c,a,x,z)*s>=-.002;
});
const paved=(x,z)=>Math.abs(x-roadX(z))<=7.55||inMesh(x,z);
// The solver samples edges about .58 m apart and sweeps at .2 m, so a corner of
// unpaved ground can enter slightly between samples. TOL bounds that.
const TOL=.4;
const nearPaved=(x,z)=>{
 if(paved(x,z))return true;
 for(const r of [TOL/2,TOL])for(let i=0;i<24;i++){
  const a=i*Math.PI/12;
  if(paved(x+r*Math.cos(a),z+r*Math.sin(a)))return true;
 }
 return false;
};
function assertBody(x,z,heading,[halfW,halfL],label){
 const c=Math.cos(heading),s=Math.sin(heading),nw=Math.ceil(halfW*2/.2),nl=Math.ceil(halfL*2/.2);
 for(let i=0;i<=nw;i++)for(let j=0;j<=nl;j++){
  const w=-halfW+2*halfW*i/nw,l=-halfL+2*halfL*j/nl;
  const px=x+w*c-l*s,pz=z-w*s-l*c;
  assert.ok(nearPaved(px,pz),`${label}: unpaved body point o=${(px-roadX(pz)).toFixed(3)} z=${pz.toFixed(3)}`);
 }
}

// One substep. Outside the wrapper's gate this stands in for the C1 solver by
// accepting a paved destination and otherwise holding still.
function step(car,pose,dist,turn){
 const [halfW,halfL]=CARS[car];
 const mid=pose.heading+turn*.5;
 const move={x:pose.x,z:pose.z,heading:pose.heading,dx:-Math.sin(mid)*dist,dz:-Math.cos(mid)*dist,turn,halfW,halfL};
 const before={...move},budget=Math.abs(dist),pivot=.03;
 let next,held=false,contact=false;
 if(P.stonegateMoveApplies(move)){
  next=P.resolveStonegateMove(move,budget,pivot);
  assert.ok(next,'applied move did not resolve');
  contact=next.contact;
 }else if(P.stonegateFootprintPaved(move.x+move.dx,move.z+move.dz,move.heading+turn,halfW,halfL)){
  next={x:move.x+move.dx,z:move.z+move.dz,heading:move.heading+turn};
 }else{next={x:move.x,z:move.z,heading:move.heading};held=true;}
 assert.deepEqual(move,before,'move was mutated');
 for(const k of ['x','z','heading'])assert.ok(Number.isFinite(next[k]),k+' not finite');
 assert.ok(Math.hypot(next.x-pose.x,next.z-pose.z)<=budget+1e-9,'moved farther than budget');
 const yaw=wrap(next.heading-pose.heading);
 assert.ok(Math.abs(yaw)<=Math.max(Math.abs(turn),pivot)+1e-9,'turned farther than allowed');
 if(!held){
  const n=Math.max(1,Math.ceil(Math.hypot(next.x-pose.x,next.z-pose.z)/.25));
  for(let k=1;k<=n;k++){
   const t=k/n;
   assertBody(pose.x+(next.x-pose.x)*t,pose.z+(next.z-pose.z)*t,pose.heading+yaw*t,CARS[car],car+' swept');
  }
 }
 return {pose:{x:next.x,z:next.z,heading:next.heading},contact,held};
}

test('runtime activation is gated; world has no physics import and NPC uses only the read-only lateral query',()=>{
 const read=f=>readFileSync(new URL('./docs/'+f,import.meta.url),'utf8');
 const historical=execFileSync('git',['show','6e7ba24ccde4a45f84ff8609387e7bb435a5adfd:docs/traffic.js']);
 assert.equal(createHash('sha256').update(historical).digest('hex'),'96bfe9348f2b5e3829ca10b32486ef643b524a3442113fd37de9051859540004');
 assert.ok(!historical.toString('utf8').includes('stonegate-physics'),'historical V160 NPC had no player physics import');
 assert.ok(!read('world.js').includes('stonegate-physics'),'world.js still independent');
 const traffic=read('traffic.js');
 const query="import {stonegateLateral as stonegatePlayerLateral} from './stonegate-physics.js';";
 assert.equal(traffic.split(query).length,2,'exact one read-only query import');
 assert.ok(!traffic.replace(query,'').includes('stonegate-physics'),'no other direct player physics imports');
 assert.ok(!read('stonegate-traffic.js').includes('stonegate-physics'),'NPC route math independent of player resolver');
 assert.match(traffic,/const side=stonegatePlayerLateral\(p\.x,p\.z\),gap=/);
 assert.equal((traffic.match(/\bstonegatePlayerLateral\b/g)||[]).length,2,'alias used only for NPC sensing');
 assert.match(read('stonegate-physics.js'),/export function stonegateLateral\(px,pz\)\{return stonegateSolver\.lateral\(px,pz\);\}/);
 assert.match(read('driving.js'),/sim\.stonegateEnabled===true&&inStonegateWindow\(z\)/);
 assert.match(read('main.js'),/if\(!fallback\)world\.stonegatePreview=sim\.stonegateEnabled;/);
});

test('off window: no apply, no resolve, C1-only predicates',()=>{
 for(const z of [-600,-4512,-6500,Z0+6.5,Z1-6.5,-7400]){
  assert.equal(P.inStonegateWindow(z),false);
  assert.equal(P.stonegateLateral(roadX(z)+8,z),null);
  assert.equal(P.onStonegate(roadX(z)+5.25,z),false);
  for(const [car,[halfW,halfL]] of Object.entries(CARS)){
   assert.equal(P.stonegateFootprintPaved(roadX(z)+5.25,z,tangent(z),halfW,halfL),true,car);
   assert.equal(P.stonegateFootprintPaved(roadX(z)+9,z,tangent(z),halfW,halfL),false,car);
   const move={x:roadX(z)+6.3,z,heading:tangent(z),dx:.5,dz:-.2,turn:.01,halfW,halfL};
   assert.equal(P.stonegateMoveApplies(move),false,car+' applied off window');
   assert.equal(P.resolveStonegateMove(move,1,.03),null);
  }
 }
});

test('non-finite input fails closed',()=>{
 const [halfW,halfL]=CARS.gt;
 const good={x:roadX(MID)+24,z:MID,heading:tangent(MID),dx:0,dz:-.2,turn:0,halfW,halfL};
 for(const key of Object.keys(good))for(const bad of [NaN,Infinity,-Infinity]){
  const move={...good,[key]:bad};
  assert.equal(P.stonegateMoveApplies(move),false,key);
  assert.equal(P.resolveStonegateMove(move,1,.03),null,key);
 }
 assert.equal(P.resolveStonegateMove(good,NaN,.03),null);
 assert.equal(P.resolveStonegateMove(good,1,NaN),null);
 assert.equal(P.stonegateFootprintPaved(NaN,MID,0,halfW,halfL),false);
});

test('connected lane helper is continuous at both mouths and fully paved',()=>{
 for(const z of [Z0,Z1]){
  assert.ok(Math.abs(P.connectedStonegateRoadX(z+1e-6)-P.connectedStonegateRoadX(z-1e-6))<1e-5);
  assert.ok(Math.abs(P.connectedStonegateRoadTangent(z+1e-6)-P.connectedStonegateRoadTangent(z-1e-6))<1e-5);
  assert.ok(Math.abs(P.connectedStonegateRoadMetric(z+1e-6)-P.connectedStonegateRoadMetric(z-1e-6))<1e-5);
 }
 let n=0;
 for(const [car,size] of Object.entries(CARS))for(let z=Z0+12;z>=Z1-12;z-=.5){
  const x=P.connectedStonegateRoadX(z),h=P.connectedStonegateRoadTangent(z);
  for(const heading of [h,h+Math.PI]){
   assert.ok(P.stonegateFootprintPaved(x,z,heading,...size),`${car} centreline refused at z=${z}`);n++;
  }
  assertBody(x,z,h,size,car+' centreline');
 }
 return n+' poses';
});

test('random poses: anything accepted is pavement in the independent oracle',()=>{
 let seed=12345,accepted=0,refused=0;
 const rnd=()=>(seed=(seed*48271)%2147483647)/2147483647;
 for(const [car,size] of Object.entries(CARS))for(let i=0;i<4000;i++){
  const z=Z1-8+rnd()*(Z0-Z1+16);
  const near=rnd()<.7,x=near?P.connectedStonegateRoadX(z)+(rnd()-.5)*8:roadX(z)-9+rnd()*40;
  const heading=near?P.connectedStonegateRoadTangent(z)+(rnd()-.5):rnd()*Math.PI*2;
  if(P.stonegateFootprintPaved(x,z,heading,...size)){accepted++;assertBody(x,z,heading,size,car+' random');}
  else refused++;
 }
 assert.ok(accepted>1000&&refused>1000,`weak sample ${accepted}/${refused}`);
 return `${accepted} accepted, ${refused} refused`;
});

test('every size: both directions through both mouths, stop, reverse out, rejoin',()=>{
 for(const car of Object.keys(CARS))for(const facing of [1,-1]){
  const z0=facing>0?Z0+30:Z1-30,end=facing>0?Z1-24:Z0+24;
  let pose={x:P.connectedStonegateRoadX(z0),z:z0,heading:tangent(z0)+(facing>0?0:Math.PI)};
  const trail=[pose];
  let peak=0;
  for(let i=0;i<4000&&facing*(pose.z-end)>0;i++){
   const tz=pose.z-facing*6.5;
   const want=Math.atan2(pose.x-P.connectedStonegateRoadX(tz),pose.z-tz);
   const r=step(car,pose,.23,clamp(wrap(want-pose.heading),-.04,.04));
   assert.ok(!r.contact&&!r.held,`${car} ${facing} blocked at z=${pose.z}`);
   pose=r.pose;trail.push(pose);
   peak=Math.max(peak,pose.x-roadX(pose.z));
   if(i%200===0){
    const stopped=step(car,pose,0,0);
    assert.ok(!stopped.contact&&!stopped.held);
    assert.deepEqual(stopped.pose,pose,'stopped car moved');
   }
  }
  assert.ok(facing*(pose.z-end)<=0,`${car} ${facing} did not finish`);
  assert.ok(peak>23,`${car} never reached the bypass peak: ${peak}`);
  assert.ok(Math.abs(pose.x-roadX(pose.z)-5.25)<.3,'did not rejoin the C1 lane');
  // Reverse back along the same path to the start.
  for(let i=trail.length-2;i>=0;i--){
   const to=trail[i],[halfW,halfL]=CARS[car];
   const move={x:pose.x,z:pose.z,heading:pose.heading,dx:to.x-pose.x,dz:to.z-pose.z,turn:wrap(to.heading-pose.heading),halfW,halfL};
   if(P.stonegateMoveApplies(move)){
    const r=P.resolveStonegateMove(move,Math.hypot(move.dx,move.dz),.03);
    assert.ok(!r.contact,`${car} reverse contact at z=${pose.z}`);
    pose={x:r.x,z:r.z,heading:r.heading};
   }else{
    assert.ok(P.stonegateFootprintPaved(to.x,to.z,to.heading,halfW,halfL),'reverse left pavement');
    pose=to;
   }
  }
  assert.ok(Math.hypot(pose.x-trail[0].x,pose.z-trail[0].z)<1e-6,'reverse did not return');
 }
});

test('no median or outer-edge escape at any tested speed',()=>{
 for(const car of Object.keys(CARS))for(const speed of [3,14,50,80])
 for(const [fromBranch,turnTo] of [[false,-Math.PI/2],[true,Math.PI/2],[true,-Math.PI/2]]){
  const x=fromBranch?P.connectedStonegateRoadX(MID):roadX(MID)+3;
  let pose={x,z:MID,heading:tangent(MID)+turnTo},hit=false;
  // At most 80 m of travel, so the median stays open throughout.
  for(let i=0;i<60;i++){
   const r=step(car,pose,speed/60,0);
   pose=r.pose;hit||=r.contact;
   const off=pose.x-roadX(pose.z);
   if(fromBranch){
    const d=P.stonegateLateral(pose.x,pose.z);
    assert.ok(d!==null&&Math.abs(d)<=3.14&&off>11,`${car} left bypass: off=${off}`);
   }else assert.ok(off<7.5,`${car} crossed median: off=${off}`);
  }
  if(speed>=14)assert.ok(hit,`${car} v=${speed} never met the edge`);
 }
});

test('tapered mouths reject the old sliver and deflect a paved edge start onto C1',()=>{
 const exactBody=(pose,[halfW,halfL])=>{
  const c=Math.cos(pose.heading),s=Math.sin(pose.heading);
  for(let a=0;a<=12;a++)for(let b=0;b<=28;b++){
   const w=-halfW+2*halfW*a/12,l=-halfL+2*halfL*b/28;
   if(!paved(pose.x+w*c-l*s,pose.z-w*s-l*c))return false;
  }
  return true;
 };
 for(const car of Object.keys(CARS))for(const [z,facing,end] of [[Z0-6,-1,Z0+8],[Z1+6,1,Z1-8]]){
  const old={x:roadX(z)+7.2,z,heading:tangent(z)+(facing>0?0:Math.PI)},[halfW,halfL]=CARS[car];
  assert.equal(exactBody(old,CARS[car]),false,car+' old blunt sliver is no longer pavement');
  assert.equal(P.stonegateFootprintPaved(old.x,z,old.heading,halfW,halfL),false,car+' invalid sliver accepted');
  const move={...old,dx:-Math.sin(old.heading)*.13,dz:-Math.cos(old.heading)*.13,turn:0,halfW,halfL};
  assert.equal(P.stonegateMoveApplies(move),false,car+' invalid sliver move accepted');
  const rejected=step(car,old,.13,0);
  assert.ok(rejected.held,car+' invalid sliver was moved');assert.deepEqual(rejected.pose,old);
  // Find the outermost centimetre-grid start whose whole body is independently paved.
  let pose=null,hit=false;
  for(let i=0;i<=100&&!pose;i++){
   const candidate={...old,x:roadX(z)+7.2-i*.01};
   if(exactBody(candidate,CARS[car])&&P.stonegateFootprintPaved(candidate.x,z,candidate.heading,halfW,halfL))pose=candidate;
  }
  assert.ok(pose&&pose.x-roadX(z)>6.5,car+' no valid paved edge start');
  for(let i=0;i<900&&facing*(pose.z-end)>0;i++){
   const r=step(car,pose,.13,clamp(wrap(tangent(pose.z)+(facing>0?0:Math.PI)-pose.heading),-.02,.02));
   pose=r.pose;hit||=r.contact;
  }
  assert.ok(hit,car+' expected an edge contact');
  assert.ok(facing*(pose.z-end)<=0,`${car} trapped at mouth z=${pose.z} off=${pose.x-roadX(pose.z)}`);
  assert.ok(pose.x-roadX(pose.z)<=6.62,car+' did not rejoin C1');
  assert.ok(P.stonegateFootprintPaved(pose.x,pose.z,pose.heading,halfW,halfL),car+' unpaved final pose');
 }
});

if(failed){console.error(failed+' failed');process.exitCode=1;}else console.log('All Stonegate physics wrapper checks passed.');
