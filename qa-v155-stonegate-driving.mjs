import assert from 'node:assert/strict';
import {stepSteering,routeDirection,townNavRoute,resetDriftState,stonegateGaragePoseAllowed,stonegateModeResetRequired} from './docs/driving.js';
import {CAR_TYPES} from './docs/cars.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {STONEGATE_ID,STONEGATE_Z_START as Z0,STONEGATE_Z_END as Z1,STONEGATE_SEAM_Z as MID} from './docs/stonegate-route.js';
import {connectedStonegateRoadX,connectedStonegateRoadTangent,stonegateFootprintPaved} from './docs/stonegate-physics.js';
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const CARS=CAR_TYPES.filter(c=>['gt','apex','sedan','suv','porsche'].includes(c.id));
const HALF={gt:[.955,2.31],apex:[1,2.27],sedan:[.915,2.32],suv:[.97,2.29],porsche:[.95,2.27]};
const make=(z,o,heading=Math.atan(roadSlope(z)),speed=0,enabled=true)=>({x:roadX(z)+o,z,y:roadY(z),offset:o,heading,speed,distance:0,steer:0,lateralSpeed:0,shake:0,stonegateEnabled:enabled,townBranchEnabled:true,ridgeSpurEnabled:true});
const dt=1/60;
const tick=(s,c,input={},wetness=0,check=true,mode='freeroam')=>{const p={...s};stepSteering(s,c,{gas:0,brake:0,steer:0,...input},dt,mode,{wetness,gradeGravity:true});
 for(const k of ['x','y','z','heading','speed','distance','offset'])assert.ok(Number.isFinite(s[k]),k);
 assert.ok(Math.hypot(s.x-p.x,s.y-p.y,s.z-p.z)<=(Math.max(s.speed,p.speed)+12*dt)*dt*1.02+1e-6,'travel budget');
 if(check)assert.ok(stonegateFootprintPaved(s.x,s.z,s.heading,...HALF[c.id]),`${c.id} invalid body z=${s.z} off=${s.offset}`);
 assert.equal(s.y,roadY(s.z));assert.ok(Math.abs(s.x-roadX(s.z)-s.offset)<1e-8);
};
let runs=0,steps=0;
for(const car of CARS)for(const wet of [0,1])for(const dir of [1,-1]){
 const z=dir>0?Z0+12:Z1-12,end=dir>0?Z1-10:Z0+10,s=make(z,5.25,Math.atan(roadSlope(z))+(dir<0?Math.PI:0));let entered=false,peak=0;
 for(let i=0;i<5000&&dir*(s.z-end)>0;i++){
  const nz=s.z-dir*6.5,want=Math.atan2(s.x-connectedStonegateRoadX(nz),s.z-nz);
  tick(s,car,{gas:s.speed<9?.65:0,brake:s.speed>10?.3:0,steer:clamp(2.8*wrap(s.heading-want),-1,1)},wet);steps++;
  peak=Math.max(peak,s.offset);
  if(townNavRoute(s).id===STONEGATE_ID){entered=true;assert.equal(routeDirection(s),dir);assert.ok(s.stonegateRoute);assert.ok(!s.townBranchRoute&&!s.ridgeSpurRoute);assert.ok(Math.abs(townNavRoute(s).roadX(s.z)-connectedStonegateRoadX(s.z))<1e-9);}
 }
 assert.ok(dir*(s.z-end)<=0,`${car.id} failed dir=${dir} wet=${wet} z=${s.z} offset=${s.offset}`);
 assert.ok(entered&&peak>22,`${car.id} failed branch entry peak=${peak}`);assert.equal(townNavRoute(s).id,'c1-main');assert.ok(!s.stonegateRoute&&Math.abs(s.offset)<7);runs++;
}
console.log(`PASS ${runs} actual driving traversals, ${steps} ticks, all cars, both directions, dry/wet, route lifecycle`);
const car=CARS.find(c=>c.id==='porsche');
for(const z of [-600,-3744,-4512,Z0+50,Z1-50]){
 const a=make(z,5.25,Math.atan(roadSlope(z)),10,false),b={...a,stonegateEnabled:true};
 for(let i=0;i<120;i++){tick(a,car,{gas:.8,steer:.2},0,false);tick(b,car,{gas:.8,steer:.2},0,false);const {stonegateEnabled:af,...aa}=a,{stonegateEnabled:bf,...bb}=b;assert.deepEqual(aa,bb);}
}
console.log('PASS flag off / outside Stonegate window bit-exact');
const invalid=make(Z0-6,7.2,Math.atan(roadSlope(Z0-6))+Math.PI,10),before=[invalid.x,invalid.z,invalid.heading];tick(invalid,car,{gas:1},0,false);assert.equal(invalid.speed,0);assert.deepEqual([invalid.x,invalid.z,invalid.heading],before);assert.equal(invalid.offroadRejection,'stonegate-invalid-footprint');assert.equal(stonegateGaragePoseAllowed(invalid,car),false);
console.log('PASS invalid old sliver stops with no teleport; garage fit rejected');
const branch=make(MID,24,connectedStonegateRoadTangent(MID),0);tick(branch,car);assert.equal(townNavRoute(branch).id,STONEGATE_ID);assert.ok(stonegateGaragePoseAllowed(branch,car));const z=branch.z;
for(let i=0;i<120;i++)tick(branch,car,{brake:1});assert.ok(branch.reversing&&branch.z>z+.5);assert.equal(townNavRoute(branch).id,STONEGATE_ID);
resetDriftState(branch);assert.equal(townNavRoute(branch).id,'c1-main');assert.ok(!branch.stonegateRoute);
console.log('PASS actual reverse on branch and route reset lifecycle');
const disabled=make(MID,5.25,Math.atan(roadSlope(MID))-Math.PI/2,8,false);
for(let i=0;i<180;i++){tick(disabled,car,{gas:.8},0,false);assert.ok(disabled.offset<=6.6200001&&!disabled.stonegateRoute);}
console.log('PASS disabled branch C1 guard remains enforced');
const edge=make(MID,24,connectedStonegateRoadTangent(MID)+Math.PI/2,18);let hit=false,slow=18;
for(let i=0;i<180;i++){tick(edge,car,{gas:.8});hit||=edge.railContact;slow=Math.min(slow,edge.speed);assert.ok(edge.offset>15,'crossed grass median');}
assert.ok(hit&&slow<12.6,'actual branch edge did not absorb energy');
console.log('PASS actual Stonegate edge contact stops median escape and loses energy');
const sedan=CARS.find(c=>c.id==='sedan'),apex=CARS.find(c=>c.id==='apex');let narrow;
for(let d=1.5;d<3;d+=.005){const s=make(MID,24+d,connectedStonegateRoadTangent(MID),0);if(stonegateGaragePoseAllowed(s,sedan)&&!stonegateGaragePoseAllowed(s,apex)){narrow=s;break;}}
assert.ok(narrow,'no narrow garage fixture');assert.ok(stonegateGaragePoseAllowed(narrow,sedan));assert.equal(stonegateGaragePoseAllowed(narrow,apex),false);
console.log('PASS larger garage replacement rejected when previous body fits, including before freeRoam refresh');
const mouth=make(Z0-6,6.65,connectedStonegateRoadTangent(Z0-6),0);mouth.freeRoam=true;
assert.ok(stonegateFootprintPaved(mouth.x,mouth.z,mouth.heading,...HALF.porsche));assert.equal(townNavRoute(mouth).id,'c1-main');assert.ok(stonegateModeResetRequired(mouth),'mouth must reset when user leaves free roam before route hysteresis');
assert.equal(stonegateModeResetRequired({...mouth,stonegateEnabled:false}),false);
assert.equal(stonegateModeResetRequired(make(Z0+50,6.65)),false);
console.log('PASS explicit user mode-switch reset gate handles low-offset mouth, not flag-off or elsewhere');
