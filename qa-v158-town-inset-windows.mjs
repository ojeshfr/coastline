import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const url=new URL('./docs/coastal-town.js',import.meta.url);
const src=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b);
const {addInsetUpperWindow}=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {addInsetUpperWindow};').toString('base64'));
const tint=[.86,.82,.76],glass=[.36,.45,.48],mult=(c,n)=>c.map(v=>v*n),p=(x,y,z)=>[x,y,z];
const variants=new Set();
for(const dir of [-1,1])for(const style of [0,1,2])for(const lit of [false,true]){
 const faces=[],b={face(a,b,c,d,col,tag){faces.push({v:[a,b,c,d],col,tag});}};
 addInsetUpperWindow(b,p,0,dir,2,3,.92,1.18,tint,glass,mult,lit,style);
 assert.equal(faces.length,19,'19 opaque quads = 38 triangles without redundant backing slabs');
 const faceDepth=f=>f.v.map(v=>v[0]*dir);
 for(const f of faces){assert.ok(f.v.flat().every(Number.isFinite));assert.ok(f.col.every(v=>Number.isFinite(v)&&v>=0&&v<=1));assert.ok(faceDepth(f).every(x=>x>=0&&x<=.145+1e-10));assert.ok(f.v.every(v=>v[1]>=2-.59-.09-1e-9&&v[1]<=2+.59+.09+1e-9&&v[2]>=3-.46-.09-1e-9&&v[2]<=3+.46+.09+1e-9));}
 // Exactly four front casing quads, four inner reveals, four casing returns,
 // four panes plus three sash regions. The glass and trim do not share a plane.
 const front=faces.filter(f=>faceDepth(f).every(v=>Math.abs(v-.145)<1e-10));assert.equal(front.length,4);
 const recess=faces.filter(f=>faceDepth(f).every(v=>Math.abs(v-.045)<1e-10));assert.equal(recess.length,7);
 assert.equal(faces.filter(f=>f.tag?.tag===5).length,lit?4:0,'existing lit-pane tag only on the glass');
 const area=f=>{const ys=f.v.map(v=>v[1]),zs=f.v.map(v=>v[2]);return (Math.max(...ys)-Math.min(...ys))*(Math.max(...zs)-Math.min(...zs));};
 assert.ok(Math.abs(recess.reduce((n,f)=>n+area(f),0)-.92*1.18)<1e-9,'pane+sash tiles full opening exactly');
 for(let i=0;i<recess.length;i++)for(let j=0;j<i;j++){
  const a=recess[i].v,b=recess[j].v,over=k=>Math.min(Math.max(...a.map(v=>v[k])),Math.max(...b.map(v=>v[k])))-Math.max(Math.min(...a.map(v=>v[k])),Math.min(...b.map(v=>v[k])));
  assert.ok(over(1)<=1e-10||over(2)<=1e-10,'no coplanar pane/sash overlap');
 }
 // Facing quads must actually point outward for both street sides.
 for(const f of [...front,...recess]){
  const [a,b,c]=f.v,u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);assert.ok((u[1]*v[2]-u[2]*v[1])*dir>0,'wrong outward winding');
 }
 if(dir===-1&&!lit)variants.add(JSON.stringify(recess.map(f=>[f.v,f.col])));
}
assert.equal(variants.size,3,'different sash proportions and glass shades');
console.log('PASS both real facade sides, 3 window styles, 38 opaque tris per window, 10cm reveal, exact non-overlapping panes, lit tags and normals');
