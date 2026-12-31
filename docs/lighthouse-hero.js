// Single grounded CC0 hero at the actual first beacon, legacy fallback intact.
import * as THREE from './vendor/three.module.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {applyRoofSnow} from './winter-architecture.js';
import {roadX} from './road.js';
const Z=-1632,ID=-9,YAW=-Math.PI/2,S=.48,ENTER=270,LEAVE=330,PRELOAD=650;
const URI=new URL('./assets/environment/lighthouse-runtime.glb',import.meta.url);
export function planBeacon(id,surface){
 if(id!==ID)return null;
 const x=roadX(Z)-24,co=Math.cos(YAW),si=Math.sin(YAW);let min=Infinity,max=-Infinity,clear=Infinity;
 for(let i=0;i<=32;i++)for(let j=0;j<=24;j++){
  const a=(-9.82+25*i/32)*S,b=(-8.87+17.2*j/24)*S,X=x+a*co+b*si,z=Z-a*si+b*co;
  const y=surface(X,z),gap=roadX(z)-X-8.4;
  if(!Number.isFinite(y)||gap<6||y<0)return null;
  min=Math.min(min,y);max=Math.max(max,y);clear=Math.min(clear,gap);
 }
 if(max-min>.40)return null;
 return {id,x,z:Z,y:min+.035,yaw:YAW,scale:S,min,max,clear};
}
export function moveBeaconIndices(indices,start,count){
 if(start<0||count<=0||start+count>indices.length||[start,count,indices.length].some(n=>n%3))throw Error('lighthouse fallback range');
 const common=indices.slice(0,start).concat(indices.slice(start+count));return {indices:indices.slice(start,start+count).concat(common),fallbackCount:count,commonCount:common.length};
}
export function validBeaconGLB(ab){
 if(!(ab instanceof ArrayBuffer)||ab.byteLength!==574404)return false;
 const d=new DataView(ab);if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==ab.byteLength)return false;
 const len=d.getUint32(12,true);if(len<2||20+len+8>ab.byteLength||d.getUint32(16,true)!==0x4e4f534a||len%4)return false;
 let j;try{j=JSON.parse(new TextDecoder().decode(new Uint8Array(ab,20,len)));}catch{return false;}
 if(j.asset?.version!=='2.0'||j.animations?.length||j.skins?.length||j.meshes?.length!==14||j.materials?.length!==12||j.nodes?.length!==18||j.images?.length!==21||j.buffers?.length!==1||j.buffers[0].uri!=null||j.extensionsRequired?.some(x=>x!=='KHR_mesh_quantization')||j.images.some(i=>i.uri!=null||!Number.isInteger(i.bufferView)||i.bufferView<0||i.bufferView>=j.bufferViews.length))return false;
 let n=0;for(const m of j.meshes){if(m.primitives?.length!==1)return false;const p=m.primitives[0],c=j.accessors?.[p.indices]?.count;if(!Number.isInteger(c)||c%3||c<=0||p.targets?.length||p.mode!=null&&p.mode!==4)return false;n+=c/3;}return n===9802;
}
function release(scene){
 const gs=new Set,ms=new Set,ts=new Set,is=new Set;
 scene?.traverse(o=>{if(o.geometry)gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){ms.add(m);for(const t of Object.values(m))if(t?.isTexture)ts.add(t);}});
 for(const x of gs)x.dispose();for(const x of ms)x.dispose();for(const x of ts){if(x.image?.close)is.add(x.image);x.dispose();}for(const x of is)x.close();
}
export class LighthouseHero{
 constructor(w,{browser=typeof document!=='undefined',fetcher=globalThis.fetch?.bind(globalThis),loader=()=>new GLTFLoader()}={}){this.w=w;this.browser=browser;this.fetcher=fetcher;this.loader=loader;this.generation=0;this.requested=false;this.failed=false;this.disposed=false;this.latestZ=0;this.asset=null;this.active=null;}
 _restore(){if(this.active){const s=this.active;s.geometry.setDrawRange(0,s.fallbackCount+s.commonCount);this.active=null;}if(this.asset)this.asset.visible=false;}
 beforeEvict(t){if(t.beacon===this.active)this._restore();}
 suspend(){this.generation++;this.controller?.abort();this.controller=null;this.requested=false;this._restore();if(this.asset){this.w.root.remove(this.asset);release(this.asset);this.asset=null;}}
 dispose(){if(this.disposed)return;this.disposed=true;this.suspend();}
 attach(scene){
  if(this.disposed||this.w.quality!=='high'||this.asset){release(scene);return false;}
  scene.updateMatrixWorld(true);let tris=0,ok=true;const meshes=[],materials=new Set;
  scene.traverse(o=>{if(!o.isMesh)return;meshes.push(o);const g=o.geometry,p=g?.attributes?.position,n=g?.attributes?.normal,idx=g?.index;
   if(!p||!n||!idx||!p.array.every(Number.isFinite)||!n.array.every(Number.isFinite)||!idx.array.every(i=>i>=0&&i<p.count)||Array.isArray(o.material)||!o.material||o.isSkinnedMesh||o.morphTargetInfluences?.length||!o.matrixWorld.elements.every(Number.isFinite)){ok=false;return;}
   tris+=idx.count/3;materials.add(o.material);o.castShadow=false;o.receiveShadow=true;
  });
  const b=new THREE.Box3().setFromObject(scene);if(!ok||meshes.length!==14||tris!==9802||materials.size!==12||!b.min.toArray().concat(b.max.toArray()).every(Number.isFinite)||b.min.x< -9.82||b.max.x>15.18||b.min.y<-.06||b.max.y>29.7||b.min.z< -8.87||b.max.z>8.35){release(scene);return false;}
  for(const m of materials){if(m.transmission>0){m.transmission=0;if(m.name==='glass_l1'){m.transparent=true;m.opacity=.24;m.depthWrite=false;}m.needsUpdate=true;}if(m.emissiveIntensity>2)m.emissiveIntensity=2;}
  applyRoofSnow(meshes,'body_slate','slate_l1',this.w._snowUniform);
  scene.name='First beacon — CC0 lighthouse';scene.visible=false;this.w.root.add(scene);this.asset=scene;this.sync(this.latestZ);return true;
 }
 async request(){
  if(!this.browser||!this.fetcher||this.requested||this.failed||this.disposed||this.w.quality!=='high')return;
  this.requested=true;const token=++this.generation,ct=this.controller=new AbortController;
  try{const r=await this.fetcher(URI.href,{signal:ct.signal,mode:'same-origin',credentials:'same-origin'});if(token!==this.generation||this.disposed)return;
   if(!r.ok||Number(r.headers?.get?.('Content-Length')||0)>574404)throw Error('lighthouse asset unavailable');
   const ab=await r.arrayBuffer();if(token!==this.generation||this.disposed)return;if(!validBeaconGLB(ab))throw Error('invalid lighthouse');
   this.loader().parse(ab,'',v=>{if(token!==this.generation||this.disposed||this.w.quality!=='high'){release(v.scene);return;}if(!this.attach(v.scene))this.failed=true;},()=>{if(token===this.generation)this.failed=true;});
  }catch(e){if(token===this.generation&&!this.disposed&&e?.name!=='AbortError')this.failed=true;}finally{if(this.controller===ct)this.controller=null;}
 }
 sync(z){
  if(this.disposed)return;this.latestZ=Number.isFinite(z)?z:0;if(this.w.quality!=='high'){if(this.asset||this.requested)this.suspend();return;}
  const s=this.w.tiles.get(ID)?.beacon,gap=Math.abs(this.latestZ-Z);
  if(s?.geometry&&gap<=PRELOAD&&!this.asset)this.request();
  if(!s?.geometry||!this.asset||gap>(s===this.active?LEAVE:ENTER)){this._restore();return;}
  if(this.active===s)return;this._restore();this.asset.position.set(s.x,s.y,s.z);this.asset.rotation.set(0,s.yaw,0);this.asset.scale.setScalar(s.scale);this.asset.visible=true;
  s.geometry.setDrawRange(s.fallbackCount,s.commonCount);this.active=s;
 }
}
