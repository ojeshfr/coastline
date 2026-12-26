// Launch working-gear QA. CPU only, no network or WebGL.
import assert from 'node:assert/strict';
import {addMooredLaunch} from './docs/harbour-dressing.js';

const tint=x=>x,mult=(x,f)=>x;
const BOX_TRIANGLES=10; // world.js box() emits five quads (no underside).
function build(variant,{gear,dock,x=0,z=0,water=0}={}){
 const faces=[],boxes=[],tris=[];
 const b={face:(...v)=>faces.push(v),tri:(...v)=>tris.push(v)};
 const meta=addMooredLaunch(b,{x,z,water,paint:1,variant,dock,gear},{box:(_,...v)=>boxes.push(v),tint,mult,surface:()=>water-8});
 return {faces,boxes,tris,meta};
}
const triangles=m=>m.faces.length*2+m.tris.length+m.boxes.length*BOX_TRIANGLES;
const corners=([x,y,z,w,h,d])=>[-1,1].flatMap(i=>[-1,1].flatMap(j=>[-1,1].map(k=>[x+i*w/2,y+j*h/2,z+k*d/2])));
const points=m=>[...m.faces.flatMap(f=>f.slice(0,4)),...m.tris.flatMap(t=>t.slice(0,3)),...m.boxes.flatMap(corners)];

// Exact added primitive counts: [faces, triangles, boxes].
const expected=[[4*19+3*23+2*18,2,3+2],[4*19+60,0,6],[0,0,0]];
let added=0;
for(let v=0;v<3;v++){
 const dock=[2,1.39,-2.8];
 const base=build(v,{gear:false,dock}),full=build(v,{dock});
 assert.deepEqual(full.meta,base.meta,'water contact unchanged');

 // Append only: hull, fittings and mooring line are byte-for-byte unchanged.
 const [nf,nt,nb]=expected[v],hull=base.faces.length-50;
 assert.equal(full.faces.length-base.faces.length,nf);
 assert.equal(full.tris.length-base.tris.length,nt);
 assert.equal(full.boxes.length-base.boxes.length,nb);
 assert.deepEqual(full.faces.slice(0,hull),base.faces.slice(0,hull));
 assert.deepEqual(full.faces.slice(-50),base.faces.slice(-50));
 assert.deepEqual(full.tris.slice(0,base.tris.length),base.tris);
 assert.deepEqual(full.boxes.slice(0,base.boxes.length),base.boxes);

 assert.deepEqual(build(v,{dock}),full,'deterministic');

 const extra={faces:full.faces.slice(hull,-50),tris:full.tris.slice(base.tris.length),boxes:full.boxes.slice(base.boxes.length)};
 added+=triangles(extra);
 for(const p of points(extra)){
  assert.ok(p.every(Number.isFinite));
  assert.ok(Math.abs(p[0])<=1.081,'beyond hull beam envelope');
  assert.ok(p[2]>=-2.901&&p[2]<=2.821,'beyond hull length envelope');
  assert.ok(p[1]>=SOLE_LIMIT()&&p[1]<=1.121,'gear touches water or exceeds marker staff');
 }

 // Placement is hull-relative: translating the boat translates every vertex.
 const moved=build(v,{dock:[13,4.39,-11.8],x:11,z:-9,water:3});
 const a=points(full),c=points(moved);
 assert.equal(c.length,a.length);
 for(let i=0;i<a.length;i++)for(const [k,off] of [11,3,-9].entries())assert.ok(Math.abs(c[i][k]-off-a[i][k])<1e-9);
}
function SOLE_LIMIT(){return .148;}

// Support: each group rests on real hull structure.
const gearBoxes=v=>build(v).boxes.slice(build(v,{gear:false}).boxes.length);
const [creelA,creelB,creelTop]=gearBoxes(0);
for(const c of [creelA,creelB]){
 assert.ok(Math.abs(c[1]-c[4]/2-.149)<1e-9,'creel sits on the sole');
 assert.ok(Math.abs(c[0])+c[3]/2<=.49,'creel inside the floor width');
}
assert.ok(Math.abs(creelTop[1]-creelTop[4]/2-(.149+.29))<1e-9,'stacked creel meets the lower hoop crowns');
const benches=build(1,{gear:false}).boxes.filter(p=>Math.abs(p[1]-.35)<.001);
for(const oar of gearBoxes(1)){
 assert.ok(Math.abs(oar[1]-oar[4]/2-(.35+.065/2))<1e-9,'oar rests at bench-top height');
 if(oar[5]>1)assert.ok(benches.filter(s=>Math.abs(s[2]-oar[2])<=oar[5]/2).length>=2,'oar shaft spans two bench slats');
}

assert.ok(added<=800,`added ${added} triangles`);
console.log(JSON.stringify({passed:'append-only deterministic launch gear inside hull envelopes, above water, supported',addedTriangles:added}));
