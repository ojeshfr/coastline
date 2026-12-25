// CC0 Tevy moored yacht, exact native model at the first harbor.
// Same property-batch fallback, no physics changes or transmission pass.
import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';
import {roadX} from './road.js';
const ID=-13,WATER=-11.6,S=.82,ENTER=270,LEAVE=350,PRELOAD=620,URI=new URL('./assets/environment/yacht-runtime.glb',import.meta.url);
export function planYacht(id,x,z,surface){
 if(id!==ID)return null;const X=x-1.5,Z=z;let depth=Infinity,gap=Infinity;
 // Uniform actual source footprint, surge/roll allowance and keel depth.
 for(let i=0;i<=12;i++)for(let j=0;j<=26;j++){
  const xx=X+(-2.14+4.28*i/12)*S,zz=Z+(-7.11+14.74*j/26)*S,d=WATER-surface(xx,zz);
  if(!Number.isFinite(d)||zz<id*192||zz>(id+1)*192)return null;
  depth=Math.min(depth,d);gap=Math.min(gap,roadX(zz)-xx-8.4);
 }
 // Existing pier western edge x(original boat)+1.30; the adjusted boat
 // needs full positive pier separation and a metre of under-keel room.
 const pierGap=2.8-2.14*S;
 if(depth<2.27*S+1||gap<15||pierGap<1)return null;
 return {id,x:X,z:Z,y:WATER+.045,scale:S,depth,gap,pierGap};
}
export function validYachtGLB(ab){
 if(!(ab instanceof ArrayBuffer)||ab.byteLength!==237572)return false;const d=new DataView(ab);
 if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==ab.byteLength)return false;
 const n=d.getUint32(12,true);if(n%4||20+n+8>ab.byteLength||d.getUint32(16,true)!==0x4e4f534a)return false;
 let j;try{j=JSON.parse(new TextDecoder().decode(new Uint8Array(ab,20,n)));}catch{return false;}
 if(j.asset?.version!=='2.0'||j.animations?.length||j.skins?.length||j.nodes?.length!==23||j.meshes?.length!==12||j.materials?.length!==7||j.images?.length!==2||j.buffers?.length!==1||j.buffers[0].uri!=null||j.extensionsRequired?.some(x=>x!=='KHR_mesh_quantization')||j.images.some(i=>i.uri!=null||!Number.isInteger(i.bufferView)||i.bufferView<0||i.bufferView>=j.bufferViews.length))return false;
 let tri=0;for(const m of j.meshes)for(const p of m.primitives){const c=j.accessors?.[p.indices]?.count;if(!Number.isInteger(c)||c<=0||c%3||p.mode!=null&&p.mode!==4||p.targets?.length)return false;tri+=c/3;}return tri===5455;
}
function disposeModel(s){
 const gs=new Set,ms=new Set,ts=new Set,is=new Set;
 s?.traverse(o=>{if(o.geometry)gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){ms.add(m);for(const t of Object.values(m))if(t?.isTexture)ts.add(t);}});
 for(const g of gs)g.dispose();for(const m of ms)m.dispose();for(const t of ts){if(t.image?.close)is.add(t.image);t.dispose();}for(const im of is)im.close();
}
function float(a){const b=new Float32Array(a.count*a.itemSize);for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++)b[i*a.itemSize+k]=a.getComponent(i,k);return new T.BufferAttribute(b,a.itemSize);}
export function prepareMooredYacht(scene){
 scene.updateMatrixWorld(true);let triangles=0,count=0,ok=true;const pts=new Map,used=new Set,removed=[],srcs=[];
 const bounds=new T.Box3().setFromObject(scene);
 if(!bounds.min.toArray().concat(bounds.max.toArray()).every(Number.isFinite)||bounds.min.x< -2.14||bounds.max.x>2.14||bounds.min.y< -2.31||bounds.max.y>19.9||bounds.min.z< -7.11||bounds.max.z>7.63)return null;
 scene.traverse(o=>{if(!o.isMesh)return;const g=o.geometry,p=g?.attributes?.position,n=g?.attributes?.normal,ix=g?.index;
  if(!p||!n||!ix||!p.array.every(Number.isFinite)||!n.array.every(Number.isFinite)||!ix.array.every(i=>i>=0&&i<p.count)||!o.material||Array.isArray(o.material)||o.isSkinnedMesh){ok=false;return;}
  count++;triangles+=ix.count/3;srcs.push(g);
  if(/mainsail_set|genoa_set/i.test(o.name)){removed.push(o);return;}
  const copy=new T.BufferGeometry();for(const [k,a] of Object.entries(g.attributes))copy.setAttribute(k,float(a));copy.setIndex(ix.clone());copy.applyMatrix4(o.matrixWorld);
  const m=o.material;used.add(m);if(!pts.has(m))pts.set(m,[]);pts.get(m).push(copy);
 });
 if(!ok||count!==16||triangles!==5455||removed.length!==2||pts.size!==6){for(const l of pts.values())for(const g of l)g.dispose();return null;}
 const out=new T.Group();out.name='Moored CC0 cruising yacht';let n=0;
 for(const [m,l] of pts){const g=mergeGeometries(l,false);for(const x of l)x.dispose();if(!g){out.traverse(o=>o.geometry?.dispose());return null;}
  if(m.transmission>0){m.transmission=0;m.transparent=true;m.opacity=.25;m.depthWrite=false;m.needsUpdate=true;}if(m.emissiveIntensity>1.4)m.emissiveIntensity=1.4;
  const mesh=new T.Mesh(g,m);mesh.castShadow=false;mesh.receiveShadow=false;out.add(mesh);n+=g.index.count/3;
 }
 if(n!==5359){out.traverse(o=>o.geometry?.dispose());return null;}
 // Original source geometry is replaced by exact static world-baked merged
 // groups. Keep only their shared materials and textures alive.
 for(const g of new Set(srcs))g.dispose();for(const o of removed){if(!used.has(o.material))o.material.dispose();}
 return out;
}
export class YachtHero{
 constructor(w,{browser=typeof document!=='undefined',fetcher=globalThis.fetch?.bind(globalThis),loader=()=>new GLTFLoader()}={}){Object.assign(this,{w,browser,fetcher,loader,asset:null,active:null,generation:0,requested:false,failed:false,disposed:false,latestZ:0,controller:null});}
 _restore(){if(this.active){const s=this.active;s.geometry.setDrawRange(0,s.fallbackCount+s.commonCount);this.active=null;}if(this.asset)this.asset.visible=false;}
 beforeEvict(t){if(t.yacht===this.active)this._restore();}
 suspend(){this.generation++;this.controller?.abort();this.controller=null;this.requested=false;this._restore();if(this.asset){this.w.root.remove(this.asset);disposeModel(this.asset);this.asset=null;}}
 dispose(){if(this.disposed)return;this.disposed=true;this.suspend();}
 attach(scene){if(this.disposed||this.w.quality!=='high'||this.asset){disposeModel(scene);return false;}const y=prepareMooredYacht(scene);if(!y){disposeModel(scene);return false;}this.asset=y;y.visible=false;this.w.root.add(y);this.sync(this.latestZ);return true;}
 async request(){
  if(!this.browser||!this.fetcher||this.requested||this.failed||this.disposed||this.w.quality!=='high')return;this.requested=true;const token=++this.generation,ct=this.controller=new AbortController;
  try{const r=await this.fetcher(URI.href,{signal:ct.signal,mode:'same-origin',credentials:'same-origin'});if(token!==this.generation||this.disposed)return;if(!r.ok||Number(r.headers?.get?.('Content-Length')||0)>237572)throw Error('unavailable yacht');const b=await r.arrayBuffer();if(token!==this.generation||this.disposed)return;if(!validYachtGLB(b))throw Error('invalid yacht');
   this.loader().parse(b,'',v=>{if(token!==this.generation||this.disposed||this.w.quality!=='high'){disposeModel(v.scene);return;}if(!this.attach(v.scene))this.failed=true;},()=>{if(token===this.generation)this.failed=true;});
  }catch(e){if(token===this.generation&&!this.disposed&&e?.name!=='AbortError')this.failed=true;}finally{if(this.controller===ct)this.controller=null;}
 }
 sync(z,elapsed=0){if(this.disposed)return;this.latestZ=Number.isFinite(z)?z:0;if(this.w.quality!=='high'){if(this.asset||this.requested)this.suspend();return;}
  const s=this.w.tiles.get(ID)?.yacht,gap=s?Math.abs(this.latestZ-s.z):Infinity;if(s?.geometry&&gap<=PRELOAD&&!this.asset)this.request();
  if(!s?.geometry||!this.asset||gap>(s===this.active?LEAVE:ENTER)){this._restore();return;}
  if(this.active!==s){this._restore();this.asset.scale.setScalar(s.scale);this.asset.visible=true;s.geometry.setDrawRange(s.fallbackCount,s.commonCount);this.active=s;}
  this.asset.position.set(s.x,s.y+.045*Math.sin(elapsed*.71),s.z);this.asset.rotation.set(.004*Math.sin(elapsed*.64),0,.008*Math.sin(elapsed*.87));
 }
}
