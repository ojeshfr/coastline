import assert from 'node:assert/strict';
import{readFileSync}from'node:fs';
import{createHash}from'node:crypto';
import{reverseV188HazelWorld,V185_WORLD_SHA,V188_WORLD_SHA}from'./qa-support/v188-hazel-world-pin.mjs';
import{reverseV191RailWorld,V191_RAIL_WORLD_SHA}from'./qa-support/v191-rail-world-pin.mjs';
import{pathToFileURL}from'node:url';
import path from 'node:path';
// Stage may remain source-only: use the exact V180 host read-only by setting
// COASTLINE_P4_WORLD_ROOT, or use the host alongside this test after merging.
const root=process.env.COASTLINE_P4_WORLD_ROOT?pathToFileURL(path.resolve(process.env.COASTLINE_P4_WORLD_ROOT)+path.sep):new URL('./',import.meta.url);
const worldURL=new URL('./docs/world.js',root),baselineURL=new URL('./qa-support/v180-hamlet-forecourt.js',import.meta.url),liveURL=new URL('./docs/hamlet-forecourt.js',import.meta.url);
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(readFileSync(baselineURL)),'44b88bdaeb27fd4aa5f7347c04b497880c86c90d6db146316b469ce152b8b353','raw V180 baseline source pin');
const raw=readFileSync(worldURL),rawSha=sha(raw),rawExact=rawSha===V185_WORLD_SHA;
// Exact V180 world is byte-identical in V185. Keep strict old numerical assertions
// for that raw base and the one reviewed V188 reversal; runtime A/B uses raw current world.
const exact=rawExact||((rawSha===V188_WORLD_SHA||rawSha===V191_RAIL_WORLD_SHA)&&sha(reverseV188HazelWorld(reverseV191RailWorld(raw.toString('utf8'))))===V185_WORLD_SHA);
if(process.argv.includes('--exact-v180'))assert(exact,'raw V180/V185 world or exact V188/V191 reversal pin');
const T=await import(new URL('./docs/vendor/three.module.js',root));
const old=await import(baselineURL),current=await import(liveURL);
async function hostModule(moduleURL){
 let s=raw.toString('utf8'),a="from './hamlet-forecourt.js';";assert.equal(s.split(a).length,2,'exact integration point');
 s=s.replace(a,"from '"+moduleURL.href+"';").replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,worldURL).href+b).replaceAll('import.meta.url',JSON.stringify(worldURL.href));
 return import('data:text/javascript;base64,'+Buffer.from(s+'\nexport {Batch,drawTerrain,tileSurface,roadX,makeTile};').toString('base64'));
}
const A=await hostModule(baselineURL),B=await hostModule(liveURL),z0=-576,zc=-480;
const terrain={mobile:false,ground:new B.Batch(),road:new B.Batch()};B.drawTerrain(terrain,z0,false);
const tint=c=>new T.Color(c).toArray(),mult=(c,k)=>c.map(v=>v*k),ctx={roadX:B.roadX,tint,mult},oldBatch=new A.Batch(true),newBatch=new B.Batch(true);
const ref=old.addHamletForecourt(oldBatch,terrain.ground,zc,ctx),result=current.addHamletForecourt(newBatch,terrain.ground,zc,ctx);
assert(ref&&result);assert.equal(result.triangles-ref.triangles,result.added);assert(result.added>0&&result.added<=2500);assert(result.border&&result.courses);assert.equal(result.lift,.032);assert(Math.abs(result.area-ref.area)<1e-6);assert.equal(result.vertexCount,result.triangles*3);assert.equal(result.count,result.triangles*3);
if(exact){assert.equal(ref.triangles,970);assert.equal(result.triangles,2864);assert.equal(result.added,1894);assert(Math.abs(result.area-547.2134531447273)<1e-6);}
for(let i=2;i<oldBatch.stone.length;i+=3)assert.equal(oldBatch.stone[i],1);
const signed=([a,b,c])=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
function boundary(tris){
 const pts=[],grid=new Map();
 const weld=v=>{
  const i=Math.floor(v[0]*100),j=Math.floor(v[2]*100);
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const n of grid.get((i+a)+','+(j+b))||[])
   if(Math.hypot(pts[n][0]-v[0],pts[n][1]-v[2])<1e-6)return n;
  const n=pts.push([v[0],v[2]])-1,key=i+','+j;
  if(!grid.has(key))grid.set(key,[]);grid.get(key).push(n);return n;
 };
 const faces=tris.map(t=>t.map(weld));
 const order=pts.map((_,n)=>n).sort((a,b)=>pts[a][1]-pts[b][1]);
 const from=z=>{let l=0,h=order.length;while(l<h){const m=(l+h)>>1;if(pts[order[m]][1]<z)l=m+1;else h=m;}return l;};
 const net=new Map();
 for(const f of faces)for(let e=0;e<3;e++){
  const u=f[e],v=f[(e+1)%3];if(u===v)continue;
  const [ax,az]=pts[u],[bx,bz]=pts[v],dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz),on=[[0,u],[1,v]];
  for(let k=from(Math.min(az,bz)-1e-6);k<order.length&&pts[order[k]][1]<=Math.max(az,bz)+1e-6;k++){
   const n=order[k];if(n===u||n===v)continue;
   const px=pts[n][0]-ax,pz=pts[n][1]-az,t=(px*dx+pz*dz)/(len*len);
   if(t>0&&t<1&&Math.abs(px*dz-pz*dx)/len<1e-6)on.push([t,n]);
  }
  on.sort((a,b)=>a[0]-b[0]);
  for(let k=1;k<on.length;k++){
   const a=on[k-1][1],b=on[k][1],key=a<b?a+','+b:b+','+a;
   net.set(key,(net.get(key)||0)+(a<b?1:-1));
  }
 }
 const segments=[];
 for(const [key,count]of net){
  if(!count)continue;
  assert.equal(Math.abs(count),1,'overlapping boundary layers');
  const [a,b]=key.split(',').map(Number);
  segments.push(count>0?[pts[a],pts[b]]:[pts[b],pts[a]]);
 }
 return segments;
}
const length=segments=>segments.reduce((s,[a,b])=>s+Math.hypot(b[0]-a[0],b[1]-a[1]),0);
function distance(x,z,[a,b]){
 const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
 return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);
}
const nearest=(x,z,segments)=>segments.reduce((m,s)=>Math.min(m,distance(x,z,s)),Infinity);

const triangles=b=>Array.from({length:b.i.length/3},(_,j)=>b.i.slice(j*3,j*3+3).map(k=>b.p.slice(k*3,k*3+3)));
const was=boundary(triangles(oldBatch)),now=boundary(triangles(newBatch));
assert(Math.abs(length(now)-length(was))<1e-4,'actual boundary length');
for(const [a,b]of now){const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2;assert(was.some(seg=>distance(x,z,seg)<2e-6&&(b[0]-a[0])*(seg[1][0]-seg[0][0])+(b[1]-a[1])*(seg[1][1]-seg[0][1])>0),'actual boundary moved or reversed');}
let maxError=0,samples=0,dark=0,light=0,areaF=0,minF=Infinity,maxDarkFromEdge=0;
const geo=newBatch.geo(),P=geo.attributes.position,baseTone=tint(0xb0a28d)[0];
for(let j=0;j<newBatch.i.length;j+=3){
 const ids=newBatch.i.slice(j,j+3),q=ids.map(i=>newBatch.p.slice(i*3,i*3+3)),qf=ids.map(i=>[P.getX(i),P.getY(i),P.getZ(i)]);
 const s=signed(q),sf=signed(qf);assert(s<0&&sf<0,'raw or Float32 zero/reversed triangle');minF=Math.min(minF,-sf);areaF-=sf*.5;
 const tone=newBatch.c[ids[0]*3]/baseTone;assert(ids.every(i=>Math.abs(newBatch.c[i*3]/baseTone-tone)<1e-10));
 const [cx,,cz]=q[0].map((v,i)=>(v+q[1][i]+q[2][i])/3),edge=nearest(cx,cz,was);
 if(tone<.7){assert(Math.abs(tone-.54)<1e-10&&edge<.9, 'border outside actual edge band '+edge);maxDarkFromEdge=Math.max(maxDarkFromEdge,edge);dark++;}else{assert(tone>=.96*.94-1e-10&&tone<=.96*1.06+1e-10);assert(edge>.08,'light inside drainage '+edge);light++;}
 for(let a=0;a<=3;a++)for(let b=0;b<=3-a;b++){const u=a/3,v=b/3,w=1-u-v,[x,y,z]=q[0].map((p,k)=>p*u+q[1][k]*v+q[2][k]*w),off=x-B.roadX(z),ground=B.tileSurface(terrain,z0,x,z);const err=Math.abs(y-ground-.032);maxError=Math.max(maxError,err);assert(err<.001&&off>=11.16&&off<=21.65&&z>=zc-40-1e-6&&z<=zc+40+1e-6);samples++;}
 for(const id of ids){const [x,,z]=newBatch.p.slice(id*3,id*3+3),[u,v,tag]=newBatch.stone.slice(id*3,id*3+3);assert.equal(tag,7);assert.equal(u,x/2);assert.equal(v,z/2);}
}
assert(dark&&light);assert(Math.abs(areaF-ref.area)<.001);if(exact)assert.equal(dark,814);
const directPosition=geo.attributes.position.array.slice(),directTag=geo.attributes.coastStoneUv.array.slice(),directIndices=Array.from(geo.index.array);geo.dispose();
// Actual integration: same group/draw count. The only modified vertex range
// is the forecourt; all remaining positions, tags/colors/normals and indices
// match the baseline after removing each forecourt's independently sized range.
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
function host(quality){return {quality,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshLambertMaterial()]))};}
function omit(array,first,count,size=1){return [...array.slice(0,first*size),...array.slice((first+count)*size)];}
function omitIndices(array,r){const end=r.first+r.vertexCount;return Array.from(array).filter(i=>i<r.first||i>=end).map(i=>i>=end?i-r.vertexCount:i);}
let unchangedVertices=0,integratedRangeVertices=0,integratedForecourtLinks=0,cottageCommonDelta=0;
for(const [quality,id]of [['high',-3],['low',-3],['high',-21]]){
 const w=host(quality),a=A.makeTile(w,id),b=B.makeTile(w,id);assert.equal(a.group.children.length,b.group.children.length);const active=quality==='high'&&id===-3;
 if(active){assert(a.hamletForecourt&&b.hamletForecourt&&a.cottage&&b.cottage);assert.equal(a.hamletForecourt.triangles,ref.triangles);assert.equal(b.hamletForecourt.triangles,result.triangles);assert.equal(a.hamletForecourt.first,b.hamletForecourt.first);
  assert.equal(a.cottage.fallbackCount,b.cottage.fallbackCount,'unchanged cottage fallback index count');
  assert.equal(a.cottage.padCount,b.cottage.padCount,'unchanged cottage pad index count');
  cottageCommonDelta=b.cottage.commonCount-a.cottage.commonCount;
  assert.equal(cottageCommonDelta,result.added*3,'forecourt triangle delta entirely in cottage common indices');
  if(exact)assert.equal(cottageCommonDelta,1894*3);
 }
 else{assert.equal(a.hamletForecourt,undefined);assert.equal(b.hamletForecourt,undefined);}
 for(let i=0;i<a.group.children.length;i++){
  const ma=a.group.children[i],mb=b.group.children[i],x=ma.geometry,y=mb.geometry;assert.equal(ma.material,mb.material);assert.deepEqual(Object.keys(x.attributes),Object.keys(y.attributes));
  if(active&&ma.material===w.propMatHigh){
   const r=a.hamletForecourt,t=b.hamletForecourt;
   for(const k of Object.keys(x.attributes)){const u=x.attributes[k],v=y.attributes[k];assert.equal(u.itemSize,v.itemSize);assert.deepEqual(omit(u.array,r.first,r.vertexCount,u.itemSize),omit(v.array,t.first,t.vertexCount,v.itemSize),k+' unrelated prop');}
   assert.deepEqual(omitIndices(x.index.array,r),omitIndices(y.index.array,t),'all unrelated prop indices');
   const tag=y.attributes.coastStoneUv;for(let j=t.first;j<t.first+t.vertexCount;j++)assert.equal(tag.getZ(j),7);
   assert.equal(t.vertexCount,result.vertexCount,'integrated direct range vertex count');
   const end=t.first+t.vertexCount;
   assert.deepEqual(y.attributes.position.array.slice(t.first*3,end*3),directPosition,'integrated forecourt position exactly direct Batch Float32');
   assert.deepEqual(tag.array.slice(t.first*3,end*3),directTag,'integrated forecourt UV/tag exactly direct Batch Float32');
   const links=Array.from(y.index.array).filter(i=>i>=t.first&&i<end);
   assert.equal(links.length,result.triangles*3,'integrated forecourt link count');
   assert.deepEqual(links.map(i=>i-t.first),directIndices,'integrated link mapping preserves direct triangle order');
   assert.equal(x.drawRange.start,y.drawRange.start,'same cottage draw start');
   assert.equal(y.drawRange.count-x.drawRange.count,cottageCommonDelta,'draw range includes every new common index');
   integratedRangeVertices+=t.vertexCount;integratedForecourtLinks+=links.length;unchangedVertices+=x.attributes.position.count-r.vertexCount;
  }else{assert.deepEqual(x.index.array,y.index.array);for(const k of Object.keys(x.attributes))assert.deepEqual(x.attributes[k].array,y.attributes[k].array,k);unchangedVertices+=x.attributes.position.count;}
  x.dispose();y.dispose();
 }
 for(const k of ['plants','rocks','groundcover','hamletTerraces']){
  // Terrace metadata first/index offsets shift with paving triangle count, but
  // its actual geometry is verified above. All non-geometry placement data exact.
  if(k!=='hamletTerraces')assert.deepEqual(a[k],b[k],k);
 }
 for(const m of mats)w[m].dispose();
}
console.log(JSON.stringify({ok:true,exactV180:exact,rawExactV180:rawExact,baselineTriangles:ref.triangles,triangles:result.triangles,added:result.added,area:result.area,areaDelta:result.area-ref.area,float32AreaDelta:areaF-ref.area,dark,light,maxDarkFromEdge,boundaryLengthDelta:length(now)-length(was),maxError,minFloat32TwiceArea:minF,samples,unchangedVertices,integratedRangeVertices,integratedForecourtLinks,cottageCommonDelta,lowExact:true,noNewDraw:true,actualTag:7},null,2));
