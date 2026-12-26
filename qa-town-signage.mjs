import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {regionEntry,regionAtlasUV,createWayfindingAtlas,SHOP_SIGN_LABELS,shopLabelIndex,shopArtworkRect,shopLabelAtlasUV} from './docs/wayfinding.js';
const baseline='e3ae7412b03fb67809a572971d368cd8e4d5457f';
const url=new URL('./docs/world.js',import.meta.url),world=readFileSync(url,'utf8');
const rewrite=(source,u)=>source.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,u).href+b).replaceAll('import.meta.url',JSON.stringify(u.href));
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const oldTown=execFileSync('git',['show',baseline+':docs/coastal-town.js'],{encoding:'utf8'});
const baseTownURL=data(rewrite(oldTown,new URL('./docs/coastal-town.js',import.meta.url)));
const old=rewrite(world,url).replace(new URL('./coastal-town.js',url).href,baseTownURL);
const mod=s=>import(data(s+'\nexport {makeTile,roadX};'));
const [a,b]=await Promise.all([mod(rewrite(world,url)),mod(old)]);
const names=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const makeHost=q=>({quality:q,_cottage:{variant:'sculta'},...Object.fromEntries(names.map(k=>[k,new T.MeshBasicMaterial({side:T.DoubleSide})]))});
function sha(g){
 const h=createHash('sha256');
 for(const name of Object.keys(g.attributes).sort()){
  const v=g.attributes[name].array;h.update(name);h.update(Buffer.from(v.buffer,v.byteOffset,v.byteLength));
 }
 const ix=g.index.array;h.update(Buffer.from(ix.buffer,ix.byteOffset,ix.byteLength));
 return h.digest('hex');
}
// The V147 courtyard is an intentional appended prop range. Remove only
// its exact vertex/triangle interval, remap the remaining indices and compare
// every pre-existing attribute byte and index with the historical baseline.
function shaWithoutCourtyard(g,yard){
 const {vertexStart,vertexCount,triangles}=yard,end=vertexStart+vertexCount;
 assert.ok(Number.isInteger(vertexStart)&&Number.isInteger(vertexCount)&&vertexCount>0);
 const h=createHash('sha256');
 for(const name of Object.keys(g.attributes).sort()){
  const a=g.attributes[name],v=a.array,first=vertexStart*a.itemSize,last=end*a.itemSize;
  assert.ok(last<=v.length);const out=new v.constructor(v.length-(last-first));
  out.set(v.slice(0,first));out.set(v.slice(last),first);
  h.update(name);h.update(Buffer.from(out.buffer,out.byteOffset,out.byteLength));
 }
 const ix=g.index.array,kept=[];let removed=0;
 for(let i=0;i<ix.length;i+=3){
  const tri=[ix[i],ix[i+1],ix[i+2]],inside=tri.map(v=>v>=vertexStart&&v<end);
  assert.ok(inside.every(Boolean)||inside.every(v=>!v),'courtyard triangles share legacy vertices');
  if(inside[0])removed++;else kept.push(...tri.map(v=>v>=end?v-vertexCount:v));
 }
 assert.equal(removed,triangles,'exact intentional courtyard triangles removed');
 const out=new ix.constructor(kept);h.update(Buffer.from(out.buffer,out.byteOffset,out.byteLength));
 return h.digest('hex');
}
let added=0,faces=0,rays=0,clearance=Infinity;const labelUse=new Set(),summary={};
for(const q of ['high','low'])for(const id of [-24,-23,-22,-21,-20,-19]){
 const h=makeHost(q),t=a.makeTile(h,id),o=b.makeTile(h,id);
 const byMat=(tile,m)=>tile.group.children.find(x=>x.material===h[m]);
 const town=[-22,-21,-20].includes(id),signs=byMat(t,q==='high'?'signMatHigh':'signMat'),oldSigns=byMat(o,q==='high'?'signMatHigh':'signMat');
 for(const name of names.filter(k=>!k.startsWith('sign'))){
  const m=byMat(t,name),p=byMat(o,name);assert.equal(!!m,!!p);
  if(m){
   const courtyard=id===-20&&name===(q==='high'?'propMatHigh':'propMat')?t.coastalTown?.courtyard:null;
   if(courtyard)assert.equal(shaWithoutCourtyard(m.geometry,courtyard),sha(p.geometry),'all legacy town prop bytes unchanged outside exact courtyard');
   else assert.equal(sha(m.geometry),sha(p.geometry),'original terrain/road/prop index and attributes unchanged');
  }
 }
 if(q==='low'||!town){assert.equal(!!signs,!!oldSigns);if(signs)assert.equal(sha(signs.geometry),sha(oldSigns.geometry));assert.equal(t.group.children.length,o.group.children.length);}
 else {
  const records=t.coastalTown.shopSignage;
  assert.ok(records.length>=15&&records.length<=45);
  const g=signs.geometry,prop=byMat(t,'propMatHigh');prop.updateMatrixWorld(true);signs.updateMatrixWorld(true);
  const oldUV=oldSigns?.geometry.attributes.uv.array||[],oldP=oldSigns?.geometry.attributes.position.array||[];
  assert.deepEqual(Array.from(g.attributes.uv.array.slice(0,oldUV.length)),Array.from(oldUV));
  assert.deepEqual(Array.from(g.attributes.position.array.slice(0,oldP.length)),Array.from(oldP));
  assert.equal(g.index.count,(oldSigns?.geometry.index.count||0)+records.length*6);
  added+=t.group.children.length-o.group.children.length;faces+=records.length;
  summary[id]={faces:records.length,labels:[...new Set(records.map(s=>s.label))],draws:t.group.children.length};
  const groups=new Map();
  for(const s of records){
   labelUse.add(s.label);assert.equal(s.index,shopLabelIndex(s.shopType,s.seed));assert.equal(s.label,SHOP_SIGN_LABELS[s.index].label);
   assert.deepEqual(s.uv,shopLabelAtlasUV(s.index,s.kind));
   const uv=s.uv;assert.ok(uv[0]>.5&&uv[2]<1&&uv[1]>0&&uv[3]<.25);
   const p=s.points.map(v=>new T.Vector3(...v)),right=p[1].clone().sub(p[0]),up=p[3].clone().sub(p[0]),normal=right.clone().cross(up).normalize();
   assert.ok(up.y>0&&Math.abs(right.y)<1e-7&&Math.abs(normal.y)<1e-7);
   if(s.kind==='fascia'){
    assert.ok(normal.x<-.85);assert.ok(s.local.fx<s.local.faceX-.165);
    assert.ok(Math.abs(s.local.hi-s.local.sy)<.18&&Math.abs(s.local.lo-s.local.sy)<.18);
   }else{
    assert.equal(Math.sign(normal.z),s.side==='positive-z'?1:-1);
    assert.ok(Math.abs(s.local.z-s.local.sz)>.045&&s.local.lo>s.local.sy-.22&&s.local.hi<s.local.sy+.18);
    const key=s.seed+':'+s.local.dir;const pair=groups.get(key)||[];pair.push({s,normal,right});groups.set(key,pair);
   }
   // Metadata describes exact world quad, UVs ordered left-right-bottom-top
   // so the outward viewer sees the same unmirrored wording on each side.
   const expected=[uv[0],uv[1],uv[2],uv[1],uv[2],uv[3],uv[0],uv[3]];
   assert.deepEqual(Array.from(g.attributes.uv.array.slice(s.firstVertex*2,s.firstVertex*2+8)),Array.from(new Float32Array(expected)));
   for(let j=0;j<4;j++)assert.ok(new T.Vector3().fromBufferAttribute(g.attributes.position,s.firstVertex+j).distanceTo(p[j])<.001);
   // Independently raycast against the actual prop and sign batches. The
   // facing label must be the first hit, immediately in front of the original
   // board and motif, not floating in street or buried in awning/trim.
   for(const [u,v] of [[.5,.5],[.18,.18],[.82,.18],[.18,.82],[.82,.82]]){
    const point=p[0].clone().addScaledVector(right,u).addScaledVector(up,v);
    const ray=new T.Raycaster(point.clone().addScaledVector(normal,.10),normal.clone().negate(),0,.35);
    const sh=ray.intersectObject(signs,false)[0],ph=ray.intersectObject(prop,false)[0];
    assert.ok(sh&&ph,'actual board and label hit '+s.label);
    assert.ok(Math.abs(sh.distance-.10)<.001,'label not at expected plane');
    const gap=ph.distance-sh.distance;
    assert.ok(gap>.001&&gap<.04,JSON.stringify({id,s:s.kind,side:s.side,gap,label:s.label}));
    clearance=Math.min(clearance,gap);rays++;
   }
  }
  for(const pair of groups.values()){
   assert.equal(pair.length,2);assert.ok(pair[0].normal.dot(pair[1].normal)<-.9999);
   assert.ok(pair[0].right.clone().normalize().dot(pair[1].right.clone().normalize())<-.9999);
   assert.deepEqual(pair[0].s.uv,pair[1].s.uv);
  }
 }
 for(const tile of [t,o])tile.group.traverse(m=>m.geometry?.dispose());for(const name of names)h[name].dispose();
}
assert.equal(added,2);assert.ok(faces<=120&&faces>=60);assert.equal(labelUse.size,8);

// Exact region cell policy and narrow nonoverlapping clip rectangles.
assert.equal(SHOP_SIGN_LABELS.length,8);
for(let i=0;i<8;i++)for(const k of ['fascia','blade']){
 const r=shopArtworkRect(i,k);assert.ok(r.x>=515&&r.y>=531&&r.x+r.w<=1021&&r.y+r.h<=701);
 for(let j=0;j<8;j++)for(const k2 of ['fascia','blade']){
  if(i===j&&k===k2)continue;const s=shopArtworkRect(j,k2);
  assert.ok(r.x+r.w<s.x||s.x+s.w<r.x||r.y+r.h<s.y||s.y+s.h<r.y);
 }
}
const ops=[],clips=[];
const ctx=new Proxy({measureText:v=>({width:String(v).length*9}),fillText:(v,x,y)=>ops.push({v,x,y}),rect:(x,y,w,h)=>clips.push([x,y,w,h])},{get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>{o[k]=v;return true;}});
const atlas=createWayfindingAtlas((width,height)=>({width,height,getContext:()=>ctx}));
assert.equal(atlas.image.width,1024);assert.equal(atlas.image.height,704);assert.equal(ops.length,37);
assert.deepEqual(ops.slice(21).map(x=>x.v),SHOP_SIGN_LABELS.flatMap(s=>[s.label,s.label]));
assert.deepEqual(clips[7],[515,531,506,170]);
assert.ok(ops.slice(21).every(x=>x.x>515&&x.x<1021&&x.y>531&&x.y<701));
atlas.dispose();
console.log(JSON.stringify({ok:true,faces,addedTriangles:faces*2,addedDrawMeshes:added,rays,minSignToBoardGap:clearance,labels:[...labelUse],summary,baselineGeometryParity:true,oldDistrictUVParity:true,atlasPixels:'clip boundaries verified; native visual pending'}));
