
import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {coastRegion} from './coast-regions.js';
import {installOliveIndirect} from './olive-indirect-light.js';

const L=192, BURIED=.20000000298023224, ABOVE=5.826634630767792, DIAMETER=9.804826674949577;
const ENTER=65, LEAVE=86, PRELOAD=520, MAX_BYTES=1200000;
const URI=new URL('./assets/environment/olive-tree-hero.glb',import.meta.url);
const finite=Number.isFinite;

// The grove window already has mature, deterministically placed near-tier
// olives. Do not invent an extra trunk or replace another species.
export function planOliveAnchor(tile,roadX){
 if(!tile||tile.mobile||(((-tile.id%18)+18)%18)!==11)return null;
 const target=tile.id*L+87;let best=null,score=Infinity;
 for(const a of tile.woodlandTrees||[]){
  if(a.tier!==0)continue;
  const p=tile.plants[a.index];if(!p||p[0]!==0)continue;
  const [,x,y,z,w,h,yaw,k]=p,off=x-roadX(z),distance=Math.abs(z-target);
  if(![x,y,z,w,h,yaw,k,off].every(finite)||distance>24||off<14||off>25||h<6||h>12||w<=0||w>10||off<8.5+w||coastRegion(z).woodland<.58)continue;
  const cost=distance+.55*Math.abs(off-19);
  if(cost<score){score=cost;best={plantIndex:a.index,plant:p};}
 }
 return best;
}
function release(scene){
 const gs=new Set(),ms=new Set(),ts=new Set(),ims=new Set();
 scene?.traverse(o=>{if(o.geometry)gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){ms.add(m);for(const x of Object.values(m))if(x?.isTexture)ts.add(x);}});
 for(const g of gs)g.dispose();for(const m of ms)m.dispose();
 for(const t of ts){if(t.image?.close)ims.add(t.image);t.dispose();}for(const im of ims)im.close();
}
export function validateOliveGLB(ab){
 if(!(ab instanceof ArrayBuffer)||ab.byteLength<32||ab.byteLength>MAX_BYTES)return false;
 const d=new DataView(ab);if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==ab.byteLength)return false;
 const n=d.getUint32(12,true);if(n<2||20+n+8>ab.byteLength||d.getUint32(16,true)!==0x4e4f534a||n%4||d.getUint32(20+n,true)!==ab.byteLength-(28+n)||d.getUint32(24+n,true)!==0x004e4942)return false;
 let j;try{j=JSON.parse(new TextDecoder().decode(new Uint8Array(ab,20,n)));}catch{return false;}
 if(!j||j.asset?.version!=='2.0'||j.extensionsRequired?.length||j.extensionsUsed?.length||j.animations?.length||j.skins?.length||
  j.nodes?.length!==2||j.meshes?.length!==2||j.materials?.length!==2||j.images?.length!==2||j.textures?.length!==2||
  j.buffers?.length!==1||j.buffers[0].uri!=null||j.buffers[0].byteLength!==ab.byteLength-(28+n))return false;
 if(j.nodes.some((o,i)=>o.mesh!==i||o.translation||o.rotation||o.scale||o.matrix||o.children?.length||o.skin!=null))return false;
 if(j.images.some((o,i)=>o.uri!=null||!Number.isInteger(o.bufferView)||!j.bufferViews?.[o.bufferView]||o.mimeType!==['image/jpeg','image/png'][i]))return false;
 if(j.bufferViews?.some(v=>v.buffer!==0||(v.byteOffset||0)<0||!Number.isInteger(v.byteLength)||v.byteLength<1||(v.byteOffset||0)+v.byteLength>j.buffers[0].byteLength))return false;
 if(j.materials[0].alphaMode&&j.materials[0].alphaMode!=='OPAQUE'||j.materials[1].alphaMode!=='MASK'||j.materials[1].alphaCutoff!==.5||!j.materials[1].doubleSided)return false;
 for(let i=0;i<2;i++){const p=j.meshes[i].primitives?.[0],a=p?.attributes;
  if(!p||j.meshes[i].primitives.length!==1||p.material!==i||p.mode!=null&&p.mode!==4||p.targets?.length||j.textures[i].source!==i||j.materials[i].pbrMetallicRoughness?.baseColorTexture?.index!==i)return false;
  const count=[2773,7224][i],tri=[3784,3612][i];
  if(j.accessors?.[p.indices]?.count!==tri*3||j.accessors?.[p.indices]?.componentType!==5123)return false;
  for(const [k,type,comp] of [['POSITION','VEC3',5126],['NORMAL','VEC3',5126],['TEXCOORD_0','VEC2',5126],['COLOR_0','VEC3',5121]]){
   const a0=j.accessors?.[a?.[k]];if(a0?.type!==type||a0.componentType!==comp||a0.count!==count||k==='COLOR_0'&&!a0.normalized)return false;
  }
 }
 return true;
}

export class OliveHero{
 constructor(w,{fetcher=globalThis.fetch?.bind(globalThis),loaderFactory=()=>new GLTFLoader(),browser=typeof document!=='undefined'}={}){
  this.w=w;this.fetcher=fetcher;this.loaderFactory=loaderFactory;this.browser=browser;this.sites=[];this.asset=null;this.active=null;this.parts=[];
  this.requested=false;this.failed=false;this.disposed=false;this.token=0;this.controller=null;this.latestZ=0;this.color=new T.Color();
 }
 // The original card remains in the existing depth/shadow pass. A sentinel
 // in its already allocated instanceColor hides only that card's color pass;
 // restoring its exact original Float32 pigment requires no new attribute
 // buffer, shader sampler, depth material, caster or instanced pool.
 _restore(){
  const a=this.active;if(a){const m=this.w.foliage[0];m.setColorAt(a.poolIndex,a.color);m.instanceColor.needsUpdate=true;this.active=null;}
  if(this.asset)this.asset.visible=false;
 }
 beginRefill(){this._restore();this.sites.length=0;}
 register(anchor,poolIndex){if(!anchor||this.w.quality!=='high')return;const m=this.w.foliage[0];if(!m.instanceColor||poolIndex>=m.count)return;
  const c=new T.Color();m.getColorAt(poolIndex,c);this.sites.push({plant:anchor.plant,poolIndex,color:c});
 }
 _release(){this._restore();if(this.asset){this.w.root.remove(this.asset);release(this.asset);}this.asset=null;this.parts=[];}
 suspend(){this.token++;this.controller?.abort();this.controller=null;this.requested=false;this._release();this.sites.length=0;}
 dispose(){if(this.disposed)return;this.disposed=true;this.suspend();}
 attach(scene){
  if(this.disposed||this.w.quality!=='high'||this.asset){release(scene);return false;}
  const parts=[];scene?.traverse(o=>{if(o.isMesh)parts.push(o);});
  // Validate post-loader geometry, finite cast-free bounds, source textures
  // and matching leaf/trunk split before hiding any fallback card.
  if(parts.length!==2){release(scene);return false;}
  parts.sort((a,b)=>a.geometry?.index?.count-b.geometry?.index?.count);
  const [leaves,bark]=parts,check=(o,count,tri,mask)=>{const g=o.geometry,m=o.material,p=g?.attributes?.position;
   if(!p||p.count!==count||g.index?.count!==tri*3||g.attributes.normal?.count!==count||g.attributes.uv?.count!==count||g.attributes.color?.count!==count||!m?.map||
    !!m.transparent||Array.isArray(m)||mask&&m.alphaTest!==.5||m.map.image?.width!==(mask?1024:512)||m.map.image?.height!==(mask?1024:512))return false;
   for(const a of [p,g.attributes.normal,g.attributes.uv,g.attributes.color])for(const v of a.array)if(!finite(v))return false;
   for(let i=0;i<p.count;i++)if(Math.hypot(p.getX(i),p.getZ(i))>DIAMETER*.5+.00001)return false;
   g.computeBoundingBox();return g.boundingBox.min.y>=-.00001&&g.boundingBox.max.y<ABOVE+BURIED+.0002;
  };
  if(!check(bark,2773,3784,false)||!check(leaves,7224,3612,true)){release(scene);return false;}
  for(const p of parts){const prev=p.material,leaf=p===leaves;
   // Lambert uses true source normals and scene sun/hemi. One albedo
   // lookup; no normal texture, costly PBR feature or own shadow pass.
   p.material=new T.MeshLambertMaterial({map:prev.map,vertexColors:true,side:leaf?T.DoubleSide:T.FrontSide,alphaTest:leaf?.5:0});
   p.material.forceSinglePass=true;p.castShadow=false;p.receiveShadow=false;p.material.map.anisotropy=4;p.material.map.needsUpdate=true;
   installOliveIndirect(p.material,leaf,this.w.foliageMat.color,this.w._foliageViews.light.uCoastLeafBounce,this.w._foliageViews.light.uCoastLeafSnow);prev.dispose();
  }
  scene.name='CC0 olive rooted branch hero / near LOD';scene.visible=false;this.parts=parts;this.asset=scene;this.w.root.add(scene);this.sync(this.latestZ);return true;
 }
 async request(){
  if(this.disposed||this.requested||this.failed||this.asset||this.w.quality!=='high'||!this.browser||!this.fetcher)return;
  this.requested=true;const token=++this.token,ct=new AbortController();this.controller=ct;
  try{const r=await this.fetcher(URI.href,{signal:ct.signal});if(!r.ok)throw Error('olive asset response');const size=Number(r.headers?.get('Content-Length'));if(finite(size)&&size>MAX_BYTES)throw Error('olive asset size');
   const ab=await r.arrayBuffer();if(token!==this.token||this.disposed||this.w.quality!=='high')return;
   if(!validateOliveGLB(ab))throw Error('olive asset validation');
   this.loaderFactory().parse(ab,'',v=>{if(token!==this.token||this.disposed||this.w.quality!=='high'){release(v.scene);return;}if(!this.attach(v.scene))this.failed=true;},()=>{if(token===this.token)this.failed=true;});
  }catch(e){if(token===this.token&&!this.disposed&&e?.name!=='AbortError')this.failed=true;}
  finally{if(this.controller===ct)this.controller=null;}
 }
 sync(z){
  if(this.disposed)return;this.latestZ=finite(z)?z:0;
  if(this.w.quality!=='high'){if(this.asset||this.requested)this.suspend();return;}
  let site=null,dist=Infinity;
  for(const a of this.sites){const d=Math.abs(this.latestZ-a.plant[3]);if(d<dist){dist=d;site=a;}}
  if(!this.asset&&dist<=PRELOAD)this.request();
  const m=this.w.foliage[0];
  // Do not hide a procedural fallback atlas, stale pool index or card
  // before the matching validated hero and orthographic color hook exist.
  if(!site||!this.asset||dist>(site===this.active?LEAVE:ENTER)||!this.w._foliageViews.mat||m.material!==this.w._foliageViews.mat){this._restore();return;}
  if(site===this.active)return;
  this._restore();const [,x,y,z0,w,h,yaw,k]=site.plant,sy=h/ABOVE;
  this.asset.position.set(x,y-BURIED*sy,z0);this.asset.rotation.set(0,yaw,0);this.asset.scale.set(w/DIAMETER,sy,w/DIAMETER);
  for(const p of this.parts)p.material.color.setRGB(k,k*.994,k*.981);
  this.asset.visible=true;this.active=site;
  this.color.copy(site.color);this.color.r=-1;m.setColorAt(site.poolIndex,this.color);m.instanceColor.needsUpdate=true;
 }
}
