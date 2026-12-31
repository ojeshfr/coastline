/* Original coastal cottage integration, six shared opaque instanced materials.
   One hero per close village, existing procedural model retained in same
   prop drawRange for distance, failures and Economy. Exact local GLB only. */
import * as THREE from './vendor/three.module.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {applyRoofSnow} from './winter-architecture.js';
import {roadX,roadSlope} from './road.js';
const L=192,MAX_BYTES=8*1024*1024,ENTER=225,LEAVE=280,PRELOAD=650;
const URI=new URL('./assets/environment/cottage-hero.glb',import.meta.url);
const finite=Number.isFinite;
// Both original 7x5m designs, Blender-Z-up authored and glTF Y-up exported.
// The selected hybrid uses unchanged A mesh dimensions and its actual broad
// front terrace; B support spec remains available for isolated variant QA.
export const FOOTPRINTS={
 sculta:{x:[-3.78,3.78],z:[-2.48,3.06],step:[-.75,.75,3.045,3.57]},
 blender:{x:[-3.76,3.76],z:[-2.72,2.72],step:[-.74,.92,2.70,3.43]}
};
const BOUNDS={x:[-4.05,4.12],z:[-3.01,3.72],y:[-.02,7.25]};
function transform(site,a,b){return [site.x+a*site.co+b*site.si,site.z-a*site.si+b*site.co];}
export function planCottageSite(candidate,surface,variant='sculta'){
 const {o,z,id}=candidate;const yaw=-Math.PI/2+Math.atan(roadSlope(z));
 const site={id,x:roadX(z)+o,z,yaw,co:Math.cos(yaw),si:Math.sin(yaw),variant};
 let min=Infinity,max=-Infinity,roadClear=Infinity,wallClear=Infinity;
 // Exhaustive conservative footprint envelope. Exact sampled terrain on
 // the existing triangulated pad, not analytical terrain extrapolation.
 const [x0,x1]=BOUNDS.x,[z0,z1]=BOUNDS.z;
 for(let i=0;i<=24;i++)for(let j=0;j<=20;j++){
  const a=x0+(x1-x0)*i/24,b=z0+(z1-z0)*j/20,[x,zz]=transform(site,a,b),off=x-roadX(zz),g=surface(x,zz);
  if(!finite(g)||zz<id*L+4||zz>(id+1)*L-4)return null;
  min=Math.min(min,g);max=Math.max(max,g);roadClear=Math.min(roadClear,off-7.5);wallClear=Math.min(wallClear,33.75-off);
 }
 if(max-min>.85||roadClear<5||wallClear<2)return null;
 // Forecourt raised strip sits ~4.2cm above original ground. Offset the
 // hero base just above highest sample; its custom stone footing fills
 // all grade differences, and the source model itself remains unscaled.
 site.y=max+.09;site.min=min;site.max=max;site.roadClear=roadClear;site.wallClear=wallClear;
 return site;
}
export function appendCottageFooting(batch,site,surface,color){
 const F=FOOTPRINTS[site.variant]||FOOTPRINTS.sculta,top=site.y+.015;
 let minBurial=Infinity,points=0;
 function rect(x0,x1,z0,z1){
  const path=[[x0,z0],[x1,z0],[x1,z1],[x0,z1]],xyz=(a,b,y)=>{const [x,z]=transform(site,a,b);return [x,y,z];};
  const cap=path.map(([a,b])=>xyz(a,b,top));batch.face(cap[3],cap[2],cap[1],cap[0],color,'xz');
  for(let side=0;side<4;side++){
   const [a,b]=path[side],[c,d]=path[(side+1)%4],n=Math.ceil(Math.hypot(c-a,d-b)/.36);
   const make=i=>{const u=i/n,X=a+(c-a)*u,Z=b+(d-b)*u,[x,z]=transform(site,X,Z),gy=surface(x,z);
    points++;return {top:[x,top,z],bottom:[x,gy-.11,z]};};
   let last=make(0);
   for(let i=1;i<=n;i++){
    const next=make(i);batch.face(last.bottom,next.bottom,next.top,last.top,color,side%2?'zy':'xy');
    // Surface samples between the skirt anchors prove the straight
    // bottom edge remains buried at all actual terrain tri crossings.
    for(const t of [.25,.5,.75]){
     const p=last.bottom.map((x,j)=>x+(next.bottom[j]-x)*t);
     minBurial=Math.min(minBurial,surface(p[0],p[2])-p[1]);}
    last=next;
   }
  }
 }
 rect(...F.x,...F.z);rect(...F.step);
 if(minBurial<.035)throw Error('cottage footing would be partly exposed');
 return {minBurial,points};
}
// Arrange indices in three contiguous intervals: fallback, common, footing.
// drawRange selects fallback+common OR common+footing, both one opaque draw.
// All original triangles/attributes remain; no geometry resource swapping.
export function arrangeCottageIndices(indices,start,count,padStart){
 if(start<0||count<=0||start+count>padStart||padStart>=indices.length||
    [start,count,padStart,indices.length].some(n=>n%3))throw Error('cottage index range');
 const fallback=indices.slice(start,start+count),common=indices.slice(0,start).concat(indices.slice(start+count,padStart)),pad=indices.slice(padStart);
 return {indices:fallback.concat(common,pad),fallbackCount:fallback.length,commonCount:common.length,padCount:pad.length};
}
function disposeAsset(scene){
 const g=new Set(),m=new Set(),t=new Set(),images=new Set();
 scene?.traverse(o=>{if(o.geometry)g.add(o.geometry);for(const x of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){m.add(x);for(const v of Object.values(x))if(v?.isTexture)t.add(v);}});
 for(const x of g)x.dispose();for(const x of m)x.dispose();for(const x of t){if(x.image?.close)images.add(x.image);x.dispose();}for(const x of images)x.close();
}
export function validateCottageGLB(ab){
 if(!(ab instanceof ArrayBuffer)||ab.byteLength<32||ab.byteLength>MAX_BYTES)return false;
 const d=new DataView(ab);if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==ab.byteLength)return false;
 const n=d.getUint32(12,true);if(n<2||20+n+8>ab.byteLength||d.getUint32(16,true)!==0x4e4f534a||n%4)return false;
 let j;try{j=JSON.parse(new TextDecoder().decode(new Uint8Array(ab,20,n)));}catch{return false;}
 if(!j||j.asset?.version!=='2.0'||j.animations?.length||j.skins?.length||j.extensionsRequired?.length||
    j.meshes?.length!==6||j.materials?.length!==6||j.nodes?.length!==6||
    j.buffers?.length!==1||j.buffers[0].uri!=null||j.buffers[0].byteLength>ab.byteLength||
    j.images?.some(i=>i.uri!=null||!Number.isInteger(i.bufferView)||i.bufferView<0||i.bufferView>=(j.bufferViews?.length||0)))return false;
 if(j.nodes.some(o=>!Number.isInteger(o.mesh)||o.translation||o.rotation||o.scale||o.matrix||o.children?.length||o.skin!=null))return false;
 if(j.materials.some(m=>m.alphaMode&&m.alphaMode!=='OPAQUE'))return false;
 let tris=0;const mats=new Set();
 for(const m of j.meshes){if(m.primitives?.length!==1)return false;const p=m.primitives[0];
  if(p.mode!=null&&p.mode!==4||p.targets?.length||!Number.isInteger(p.material)||p.material<0||p.material>=6||mats.has(p.material))return false;
  mats.add(p.material);const c=j.accessors?.[p.indices]?.count;if(!Number.isInteger(c)||c<3||c%3)return false;tris+=c/3;
 }
 return tris===14908||tris===14758;
}
export class CottageHero{
 constructor(world,{variant='sculta',fetcher=globalThis.fetch?.bind(globalThis),loaderFactory=()=>new GLTFLoader(),browser=typeof document!=='undefined'}={}){
  this.w=world;this.variant=variant;this.fetcher=fetcher;this.loaderFactory=loaderFactory;this.browser=browser;this.parts=[];this.asset=null;this.active=null;this.controller=null;this.generation=0;this.requested=false;this.failed=false;this.disposed=false;this.latestZ=0;this.obj=new THREE.Object3D();
 }
 _restore(){
  if(this.active){const s=this.active;s.geometry.setDrawRange(0,s.fallbackCount+s.commonCount);this.active=null;}
  for(const p of this.parts){if(p.count||p.visible){p.count=0;p.visible=false;p.instanceMatrix.needsUpdate=true;}}
 }
 beforeEvict(tile){if(this.active&&tile.cottage===this.active)this._restore();}
 _release(){
  this._restore();
  for(const p of this.parts){this.w.root.remove(p);p.dispose();}
  this.parts=[];if(this.asset)disposeAsset(this.asset);this.asset=null;
 }
 suspend(){
  this.generation++;this.controller?.abort();this.controller=null;this.requested=false;this._release();
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.suspend();}
 attach(scene){
  if(this.disposed||this.w.quality!=='high'||this.asset){disposeAsset(scene);return false;}
  scene.updateMatrixWorld(true);
  const meshes=[];scene.traverse(o=>{if(o.isMesh)meshes.push(o);});
  let tri=0;const bounds=new THREE.Box3(),ident=new THREE.Matrix4();
  for(const m of meshes){
   const g=m.geometry;const p=g?.attributes?.position,n=g?.attributes?.normal,idx=g?.index;
   if(m.isSkinnedMesh||m.morphTargetInfluences?.length||Array.isArray(m.material)||!m.material||!p||!n||!idx||
      (m.material.map||m.material.normalMap)&&!g.attributes.uv||
      !m.matrixWorld.equals(ident)||!p.array.every(finite)||!n.array.every(finite)||!idx.array.every(i=>i>=0&&i<p.count)){
    disposeAsset(scene);return false;}
   tri+=idx.count/3;g.computeBoundingBox();bounds.union(g.boundingBox);
  }
  if(meshes.length!==6||!(tri===14908||tri===14758)||bounds.min.x<BOUNDS.x[0]||bounds.max.x>BOUNDS.x[1]||
      bounds.min.y<BOUNDS.y[0]||bounds.max.y>BOUNDS.y[1]||bounds.min.z<BOUNDS.z[0]||bounds.max.z>BOUNDS.z[1]){
   disposeAsset(scene);return false;}
  applyRoofSnow(meshes,'terracotta','Weathered fired terracotta',this.w._snowUniform);
  this.asset=scene;
  for(let i=0;i<meshes.length;i++){
   const m=meshes[i],p=new THREE.InstancedMesh(m.geometry,m.material,1);p.name='Coastal cottage hero material '+i;
   p.count=0;p.visible=false;p.frustumCulled=false;p.castShadow=false;p.receiveShadow=true;p.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   this.w.root.add(p);this.parts.push(p);
  }
  this.sync(this.latestZ);return true;
 }
 async _request(){
  if(this.disposed||this.requested||this.failed||this.asset||!this.browser||!this.fetcher||this.w.quality!=='high')return;
  this.requested=true;const token=++this.generation,ct=this.controller=new AbortController();
  try{
   const res=await this.fetcher(URI.href,{signal:ct.signal,mode:'same-origin',credentials:'same-origin'});
   if(token!==this.generation||this.disposed)return;
   if(!res.ok)throw Error('local cottage not available');
   const size=Number(res.headers?.get?.('Content-Length')||0);if(size>MAX_BYTES)throw Error('cottage asset budget');
   const data=await res.arrayBuffer();
   if(token!==this.generation||this.disposed)return;
   if(!validateCottageGLB(data))throw Error('unsupported cottage GLB');
   const loader=this.loaderFactory();
   loader.parse(data,'',value=>{
    if(token!==this.generation||this.disposed||this.w.quality!=='high'){disposeAsset(value.scene);return;}
    if(!this.attach(value.scene))this.failed=true;
   },()=>{if(token===this.generation)this.failed=true;});
  }catch(e){if(token===this.generation&&!this.disposed&&e?.name!=='AbortError')this.failed=true;}
  finally{if(this.controller===ct)this.controller=null;}
 }
 sync(z){
  if(this.disposed)return;this.latestZ=finite(z)?z:0;
  if(this.w.quality!=='high'){if(this.active||this.asset||this.requested)this.suspend();return;}
  let closest=null,d=Infinity;
  for(const t of this.w.tiles.values()){const s=t.cottage;if(!s?.geometry)continue;const gap=Math.abs(this.latestZ-s.z);if(gap<d){closest=s;d=gap;}}
  if(d<=PRELOAD&&!this.asset)this._request();
  if(!this.asset||this.parts.length!==6){this._restore();return;}
  const still=this.active&&this.w.tiles.get(this.active.id)?.cottage===this.active;
  if(still&&Math.abs(this.latestZ-this.active.z)<=LEAVE)return;
  this._restore();
  if(!closest||d>ENTER)return;
  this.obj.position.set(closest.x,closest.y,closest.z);this.obj.rotation.set(0,closest.yaw,0);this.obj.scale.setScalar(1);this.obj.updateMatrix();
  for(const p of this.parts){p.setMatrixAt(0,this.obj.matrix);p.count=1;p.visible=true;p.instanceMatrix.needsUpdate=true;}
  closest.geometry.setDrawRange(closest.fallbackCount,closest.commonCount+closest.padCount);this.active=closest;
 }
}
