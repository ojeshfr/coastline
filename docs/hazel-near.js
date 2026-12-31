import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {roadX} from './road.js';
import {installHazelIndirect} from './hazel-indirect-light.js';

export const HAZEL_CAP=3;
export const HAZEL_DESKTOP_CAP=6;
const BURIED=.040003256574370885,ABOVE=4.494152260639501,DIAMETER=7.004179683429874;
const ENTER=34,LEAVE=44,PRELOAD=520,STEP=3,MAX_BYTES=400000;
const URI=new URL('./assets/environment/hazel-shrub-near.glb',import.meta.url);
const finite=Number.isFinite, COUNTS=[1311,2132], TRIS=[1488,1066], SIZES=[[32,128],[512,512]];
const local=new T.Matrix4().makeScale(1/DIAMETER,1/ABOVE,1/DIAMETER);
local.elements[13]=-BURIED/ABOVE;

export function validateHazelGLB(ab){
 if(!(ab instanceof ArrayBuffer)||ab.byteLength<32||ab.byteLength>MAX_BYTES)return false;
 const d=new DataView(ab);if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==ab.byteLength)return false;
 const n=d.getUint32(12,true);if(n<2||20+n+8>ab.byteLength||n%4||d.getUint32(16,true)!==0x4e4f534a||d.getUint32(20+n,true)!==ab.byteLength-(28+n)||d.getUint32(24+n,true)!==0x004e4942)return false;
 let j;try{j=JSON.parse(new TextDecoder().decode(new Uint8Array(ab,20,n)));}catch{return false;}
 if(!j||j.asset?.version!=='2.0'||j.extensionsRequired?.length||j.extensionsUsed?.length||j.animations?.length||j.skins?.length||
  j.nodes?.length!==2||j.meshes?.length!==2||j.materials?.length!==2||j.images?.length!==2||j.textures?.length!==2||
  j.buffers?.length!==1||j.buffers[0].uri!=null||j.buffers[0].byteLength!==ab.byteLength-(28+n))return false;
 if(j.nodes.some((o,i)=>o.mesh!==i||o.translation||o.rotation||o.scale||o.matrix||o.children?.length||o.skin!=null))return false;
 if(j.images.some(o=>o.uri!=null||o.mimeType!=='image/png'||!Number.isInteger(o.bufferView)||!j.bufferViews?.[o.bufferView]))return false;
 if(!Array.isArray(j.bufferViews)||j.bufferViews.some(v=>v.buffer!==0||(v.byteOffset||0)<0||!Number.isInteger(v.byteLength)||v.byteLength<1||(v.byteOffset||0)+v.byteLength>j.buffers[0].byteLength))return false;
 if((j.materials[0].alphaMode&&j.materials[0].alphaMode!=='OPAQUE')||j.materials[1].alphaMode!=='MASK'||j.materials[1].alphaCutoff!==.5||!j.materials[1].doubleSided)return false;
 for(let i=0;i<2;i++){const p=j.meshes[i].primitives?.[0],a=p?.attributes;
  if(!p||j.meshes[i].primitives.length!==1||p.material!==i||(p.mode!=null&&p.mode!==4)||p.targets?.length||j.textures[i].source!==i||j.materials[i].pbrMetallicRoughness?.baseColorTexture?.index!==i)return false;
  if(j.accessors?.[p.indices]?.count!==TRIS[i]*3||j.accessors?.[p.indices]?.componentType!==5123)return false;
  for(const [k,type,comp] of [['POSITION','VEC3',5126],['NORMAL','VEC3',5126],['TEXCOORD_0','VEC2',5126],['COLOR_0','VEC3',5121]]){
   const a0=j.accessors?.[a?.[k]];if(a0?.type!==type||a0.componentType!==comp||a0.count!==COUNTS[i]||k==='COLOR_0'&&!a0.normalized)return false;
  }
 }
 return true;
}

function releaseScene(scene){
 const gs=new Set(),ms=new Set(),ts=new Set(),ims=new Set();
 scene?.traverse(o=>{if(o.geometry)gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){ms.add(m);for(const x of Object.values(m))if(x?.isTexture)ts.add(x);}});
 for(const g of gs)g.dispose();for(const m of ms)m.dispose();
 for(const t of ts){if(t.image?.close)ims.add(t.image);t.dispose();}for(const im of ims)im.close();
}

// Inspect only completed slot-5 rows, including the authored groups appended
// after the original plant pool. No terrain queries, RNG or new placements.
export function hazelSites(mesh,coastalFit=null){
 if(!mesh?.instanceColor||mesh.castShadow)return [];
 const a=mesh.instanceMatrix.array,c=mesh.instanceColor.array,sites=[];
 for(let i=0;i<mesh.count;i++){
  const j=i*16,x=a[j+12],y=a[j+13],z=a[j+14],h=a[j+5],w=Math.hypot(a[j],a[j+2]),off=x-roadX(z),k=3*i;
  if(!finite(x+y+z+h+w+off+c[k]+c[k+1]+c[k+2])||c[k]<0||h<1||h>4.4||w<1.5||w>5.5)continue;
  const s={index:i,x,y,z,w,h,off,rgb:[c[k],c[k+1],c[k+2]]};
  if(off<0){if(!coastalFit||-off<Math.max(10.5,8.5+w*.5)||-off>36||!coastalFit(s))continue;}
  else if(off<Math.max(10.5,8.5+w*.5)||off>36)continue;
  sites.push(s);
 }
 return sites.sort((a,b)=>a.z-b.z||a.index-b.index);
}

// Projected-size proxy with a road-centered distance, independent of camera.
// Hysteresis keeps an existing shrub until a meaningfully closer/larger one wins.
export function selectHazelSites(sites,z,active=[]){
 const ranked=[];
 for(const a of sites){if(a.z<z-LEAVE)continue;if(a.z>z+LEAVE)break;
  const old=active.includes(a),distance=Math.hypot(a.off,a.z-z);
  if(distance>(old?LEAVE:ENTER))continue;
  const score=distance/(.65+.25*a.w)-(old?2.7:0);
  ranked.push({a,score});
 }
 return ranked.sort((a,b)=>a.score-b.score||a.a.index-b.a.index).slice(0,HAZEL_CAP).map(x=>x.a).sort((a,b)=>a.index-b.index);
}

// Add at most three independently ranked seaward slots. Inland selection is
// the original exact function, not displaced by the new closer coastal side.
export function selectBilateralHazelSites(sites,z,active=[]){
 const inland=selectHazelSites(sites.filter(s=>s.off>0),z,active),coastal=selectHazelSites(sites.filter(s=>s.off<0),z,active);
 return [...inland,...coastal].sort((a,b)=>a.index-b.index);
}
function desktopPointer(){try{return typeof matchMedia==='function'&&matchMedia('(pointer:fine)').matches&&!matchMedia('(pointer:coarse)').matches;}catch{return false;}}
export class HazelNear{
 constructor(w,{fetcher=globalThis.fetch?.bind(globalThis),loaderFactory=()=>new GLTFLoader(),browser=typeof document!=='undefined',desktop=desktopPointer()}={}){
  this.w=w;this.fetcher=fetcher;this.loaderFactory=loaderFactory;this.browser=browser;this.desktop=!!desktop;this.cap=this.desktop?HAZEL_DESKTOP_CAP:HAZEL_CAP;this.sites=[];this.parts=[];this.active=[];this.preferred=[];
  this.requested=false;this.failed=false;this.disposed=false;this.token=0;this.controller=null;this.latestZ=0;this.lastRank=NaN;
  this.matrix=new T.Matrix4();this.color=new T.Color();
 }
 _restore(){
  const m=this.w.foliage?.[5];if(this.active.length&&m?.instanceColor){
   const a=m.instanceColor.array;for(const s of this.active)a.set(s.rgb,3*s.index);m.instanceColor.needsUpdate=true;
  }
  this.active=[];this.lastRank=NaN;for(const p of this.parts){p.count=0;p.visible=false;}
 }
 beginRefill(){this.preferred=this.active.map(s=>({x:s.x,z:s.z}));this._restore();this.sites=[];}
 collect(){this.sites=this.w.quality==='high'?hazelSites(this.w.foliage[5],this.desktop&&typeof this.w.coastalHazelFit==='function'?s=>this.w.coastalHazelFit(s):null):[];
  // Remap only world-coordinate identity, never stale slot indices. Preserve
  // the existing choice at a tile boundary when the original shrub survives.
  this.preferred=this.sites.filter(s=>this.preferred.some(p=>p.x===s.x&&p.z===s.z));this.lastRank=NaN;
 }
 _release(){
  this._restore();const tex=new Set(),ims=new Set();
  for(const p of this.parts){this.w.root.remove(p);if(p.material.map)tex.add(p.material.map);p.geometry.dispose();p.material.dispose();p.dispose();}
  for(const t of tex){if(t.image?.close)ims.add(t.image);t.dispose();}for(const im of ims)im.close();this.parts=[];
 }
 suspend(){this.token++;this.controller?.abort();this.controller=null;this.requested=false;this._release();this.sites=[];this.preferred=[];}
 dispose(){if(this.disposed)return;this.disposed=true;this.suspend();}
 attach(scene){
  if(this.disposed||this.w.quality!=='high'||this.parts.length){releaseScene(scene);return false;}
  const p=[];scene?.traverse(o=>{if(o.isMesh)p.push(o);});
  p.sort((a,b)=>b.geometry?.index?.count-a.geometry?.index?.count);
  const check=(o,i)=>{const g=o?.geometry,m=o?.material,v=g?.attributes?.position,sz=SIZES[i];
   if(!v||v.count!==COUNTS[i]||g.index?.count!==TRIS[i]*3||g.attributes.normal?.count!==COUNTS[i]||g.attributes.uv?.count!==COUNTS[i]||g.attributes.color?.count!==COUNTS[i]||
    !m?.map||Array.isArray(m)||m.transparent||(i===1?m.alphaTest!==.5:m.alphaTest!==0)||m.map.image?.width!==sz[0]||m.map.image?.height!==sz[1])return false;
   for(const a of [v,g.attributes.normal,g.attributes.uv,g.attributes.color])for(const x of a.array)if(!finite(x))return false;
   for(const x of g.index.array)if(x<0||x>=v.count)return false;
   for(let j=0;j<v.count;j++)if(Math.hypot(v.getX(j),v.getZ(j))>DIAMETER*.5+.00001)return false;
   g.computeBoundingBox();return g.boundingBox.min.y>=-.00001&&g.boundingBox.max.y<=ABOVE+BURIED+.00002;
  };
  if(p.length!==2||!p.every(check)){releaseScene(scene);return false;}
  for(let i=0;i<2;i++){
   const src=p[i],prev=src.material,leaf=i===1,material=new T.MeshLambertMaterial({map:prev.map,vertexColors:true,side:leaf?T.DoubleSide:T.FrontSide,alphaTest:leaf?.5:0});
   material.forceSinglePass=true;material.map.anisotropy=4;material.map.needsUpdate=true;
   installHazelIndirect(material,leaf,this.w.foliageMat.color,this.w._foliageViews.light.uCoastLeafBounce,this.w._foliageViews.light.uCoastLeafSnow);prev.dispose();
   const mesh=new T.InstancedMesh(src.geometry,material,this.cap);mesh.name=leaf?'CC0 hazel near leaf clusters':'CC0 hazel near rooted wood';
   mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
   this.w.root.add(mesh);this.parts.push(mesh);
  }
  this.lastRank=NaN;this.sync(this.latestZ);return true;
 }
 async request(){
  if(this.disposed||this.requested||this.failed||this.parts.length||this.w.quality!=='high'||!this.browser||!this.fetcher)return;
  this.requested=true;const token=++this.token,ct=new AbortController();this.controller=ct;
  try{const r=await this.fetcher(URI.href,{signal:ct.signal});if(!r.ok)throw Error('hazel asset response');
   const size=Number(r.headers?.get('Content-Length'));if(finite(size)&&size>MAX_BYTES)throw Error('hazel asset size');
   const ab=await r.arrayBuffer();if(token!==this.token||this.disposed||this.w.quality!=='high')return;
   if(!validateHazelGLB(ab))throw Error('hazel asset validation');this.loaderFactory().parse(ab,'',v=>{
    if(token!==this.token||this.disposed||this.w.quality!=='high'){releaseScene(v.scene);return;}if(!this.attach(v.scene))this.failed=true;
   },()=>{if(token===this.token)this.failed=true;});
  }catch(e){if(token===this.token&&!this.disposed&&e?.name!=='AbortError')this.failed=true;}
  finally{if(this.controller===ct)this.controller=null;}
 }
 sync(z){
  if(this.disposed)return;this.latestZ=finite(z)?z:0;
  if(this.w.quality!=='high'){if(this.parts.length||this.requested)this.suspend();return;}
  if(!this.parts.length){if(!this.requested&&!this.failed&&this.sites.some(a=>Math.abs(a.z-this.latestZ)<=PRELOAD))this.request();return;}
  const m=this.w.foliage[5];
  if(!this.w._foliageViews.mat||m.material!==this.w._foliageViews.mat||m.castShadow){if(this.active.length)this._restore();return;}
  if(Math.abs(this.latestZ-this.lastRank)<STEP)return;this.lastRank=this.latestZ;
  const chosen=(this.desktop?selectBilateralHazelSites:selectHazelSites)(this.sites,this.latestZ,this.active.length?this.active:this.preferred);this.preferred=[];
  if(chosen.length===this.active.length&&chosen.every((s,i)=>s===this.active[i]))return;
  this._restore();this.lastRank=this.latestZ;this.active=chosen;
  const a=m.instanceColor.array;
  for(let i=0;i<chosen.length;i++){const s=chosen[i];m.getMatrixAt(s.index,this.matrix);this.matrix.multiply(local);this.color.setRGB(...s.rgb);
   for(const p of this.parts){p.setMatrixAt(i,this.matrix);p.setColorAt(i,this.color);}a[3*s.index]=-1;
  }
  m.instanceColor.needsUpdate=true;for(const p of this.parts){p.count=chosen.length;p.visible=chosen.length>0;p.instanceMatrix.needsUpdate=true;if(p.instanceColor)p.instanceColor.needsUpdate=true;}
 }
}
