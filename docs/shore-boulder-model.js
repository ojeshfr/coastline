/* Genuine CC0 Poly Haven Boulder 01. Replace existing nearby seaward rock pool
   entries only; the procedural pool is otherwise byte-identical. */
import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {validTownPropGLB} from './town-photoreal-props.js';
import {roadX} from './road.js';
import {WATER} from './offroad-surface.js';

export const SHORE_BOULDER_LIMIT=6,SHORE_BOULDER_ENTER=145,SHORE_BOULDER_LEAVE=170,SHORE_BOULDER_PRELOAD=235;
export const BOULDER_SPEC=Object.freeze({url:new URL('./assets/environment/boulder_01.glb',import.meta.url),bytes:510604,sha256:'6fb0fb3c348f20b366c2909e4566b7602979470f118cf3719ec3ec96fe4e36ea',triangles:2420,meshes:1,materials:1,images:3,requireMaskAlpha:false});
export const BOULDER_GAIN=Object.freeze([1.35,1.55,1.75]);
export const BOULDER_BOUNDS=Object.freeze([-.636067808,0,-.915167093,.636067808,1.003830194,.915167093]);
const fin=Number.isFinite,near=(a,b)=>Math.abs(a-b)<.00005;
export function validateBoulderGLB(ab){
 if(!validTownPropGLB(ab,BOULDER_SPEC))return false;
 try{
  const d=new DataView(ab),n=d.getUint32(12,true),j=JSON.parse(new TextDecoder().decode(new Uint8Array(ab,20,n))),p=j.meshes[0].primitives[0],mat=j.materials[0],node=j.nodes?.[0];
  if(j.nodes?.length!==1||node.mesh!==0||node.translation||node.rotation||node.scale||node.matrix||node.children?.length||j.scenes?.length!==1||j.scenes[0].nodes?.length!==1||j.scenes[0].nodes[0]!==0||j.meshes[0].primitives.length!==1||j.extensionsUsed?.length||j.extensionsRequired?.length||j.textures?.length!==3||j.images.some(i=>i.mimeType!=='image/jpeg'))return false;
  if(mat.name!=='boulder_01'||mat.alphaMode&&mat.alphaMode!=='OPAQUE'||mat.doubleSided!==false||mat.pbrMetallicRoughness?.metallicFactor!==0||mat.pbrMetallicRoughness?.baseColorTexture?.index!==1||mat.pbrMetallicRoughness?.metallicRoughnessTexture?.index!==2||mat.normalTexture?.index!==0||mat.occlusionTexture?.index!==2)return false;
  const pos=j.accessors[p.attributes.POSITION],normal=j.accessors[p.attributes.NORMAL],uv=j.accessors[p.attributes.TEXCOORD_0],idx=j.accessors[p.indices];
  return pos?.type==='VEC3'&&pos.componentType===5126&&pos.count===2119&&normal?.type==='VEC3'&&normal.count===pos.count&&uv?.type==='VEC2'&&uv.count===pos.count&&idx?.count===7260&&idx.componentType===5123&&[...pos.min,...pos.max].every((v,i)=>near(v,BOULDER_BOUNDS[i]));
 }catch{return false;}
}
function disposeRoots(roots){
 const gs=new Set(),ms=new Set(),ts=new Set(),images=new Set();
 for(const root of roots)root?.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.isInstancedMesh)o.dispose();for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){ms.add(m);for(const v of Object.values(m))if(v?.isTexture)ts.add(v);}});
 for(const g of gs)g.dispose();for(const m of ms)m.dispose();for(const t of ts){if(t.image?.close)images.add(t.image);t.dispose();}for(const i of images)i.close();
}
export function prepareBoulder(scene){
 const parts=[];scene?.traverse(o=>{if(o.isMesh)parts.push(o);});
 if(parts.length!==1)return null;
 const p=parts[0],g=p.geometry,m=p.material,a=g?.attributes;
 if(!a?.position||!a.normal||!a.uv||a.position.count!==2119||a.normal.count!==2119||a.uv.count!==2119||g.index?.count!==7260||Array.isArray(m)||m?.name!=='boulder_01'||!m.isMeshStandardMaterial||m.transparent||m.side!==T.FrontSide||![m.map,m.normalMap,m.roughnessMap,m.aoMap].every(x=>x?.isTexture&&x.image?.width===512&&x.image?.height===512))return null;
 if(![a.position,a.normal,a.uv].every(x=>x.array.every(fin))||!g.index.array.every(i=>i>=0&&i<a.position.count))return null;
 scene.updateMatrixWorld(true);if(!p.matrixWorld.elements.every(fin))return null;
 g.applyMatrix4(p.matrixWorld);g.computeBoundingBox();const b=g.boundingBox,vals=[b.min.x,b.min.y,b.min.z,b.max.x,b.max.y,b.max.z];
 if(!vals.every((v,i)=>near(v,BOULDER_BOUNDS[i])))return null;
 const center=b.getCenter(new T.Vector3()),size=b.getSize(new T.Vector3());
 // Exact unit-box normalization before using the existing instance radii; no
 // extra rotation, translation, or altered water-level/terrain placement.
 g.translate(-center.x,-center.y,-center.z);g.scale(2/size.x,2/size.y,2/size.z);g.computeBoundingBox();g.computeBoundingSphere();
 const q=g.boundingBox;if(![q.min.x,q.min.y,q.min.z,q.max.x,q.max.y,q.max.z].every((v,i)=>near(v,i<3?-1:1)))return null;
 // Area-weighted photographic albedo is darker/redder than the existing
 // tan rock palette. A restrained linear gain preserves the source detail
 // and brown/grey mineral variation, without tinting any fallback rocks.
 m.color.setRGB(...BOULDER_GAIN);m.metalness=0;m.envMapIntensity=.12;m.roughness=1;
 for(const t of new Set([m.map,m.normalMap,m.roughnessMap,m.aoMap])){t.anisotropy=4;t.needsUpdate=true;}
 const mesh=new T.InstancedMesh(g,m,SHORE_BOULDER_LIMIT);mesh.name='CC0 near shoreline boulder replacements';mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
 return {scene,mesh};
}
export function isShoreRock(row,roadAt,water=WATER){
 if(!Array.isArray(row)||row.length<8||!row.slice(0,8).every(fin)||!fin(roadAt))return false;
 const [x,y,z,w,h,len]=row;
 // Only the existing seaward shore rocks breaking through or immediately
 // adjacent to water, never inland, shoulder, woodland or newly placed rocks.
 return x-roadAt< -10&&w>.30&&h>.30&&len>.30&&y-h<=water+1.1&&y+h>=water+.35;
}
async function digestMatches(ab){const d=await globalThis.crypto?.subtle?.digest('SHA-256',ab);return !!d&&[...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')===BOULDER_SPEC.sha256;}
export async function readBoulderBounded(res){
 const len=res.headers?.get('content-length'),encoding=res.headers?.get('content-encoding'),compressed=encoding!=null&&encoding.toLowerCase()!=='identity';
 if(len!=null&&(!/^\d+$/.test(len)||Number(len)<=0||Number(len)>BOULDER_SPEC.bytes||!compressed&&Number(len)!==BOULDER_SPEC.bytes))throw Error('boulder byte count');
 if(res.body?.getReader){const reader=res.body.getReader(),out=new Uint8Array(BOULDER_SPEC.bytes);let used=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||used+value.length>out.length)throw Error('boulder oversized');out.set(value,used);used+=value.length;}if(used!==out.length)throw Error('boulder truncated');return out.buffer;}
  catch(e){try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock?.();}
 }
 if(compressed||Number(len)!==BOULDER_SPEC.bytes)throw Error('boulder unbounded response');
 const ab=await res.arrayBuffer();if(!(ab instanceof ArrayBuffer)||ab.byteLength!==BOULDER_SPEC.bytes)throw Error('boulder byte count');return ab;
}
function mobilePointer(){return typeof matchMedia==='function'&&(matchMedia('(pointer:coarse)').matches||matchMedia('(any-pointer:coarse)').matches);}
export class ShoreBoulders{
 constructor(world,{browser=typeof document!=='undefined',desktop=!mobilePointer(),fetcher=globalThis.fetch?.bind(globalThis),loader=()=>new GLTFLoader(),digest=digestMatches,road=roadX,water=WATER}={}){
  this.w=world;this.browser=browser;this.desktop=desktop;this.fetcher=fetcher;this.loader=loader;this.digest=digest;this.road=road;this.water=water;this.generation=0;this.controller=null;this.failed=false;this.requested=false;this.disposed=false;this.model=null;this.sites=[];this.snapshot=null;this.active=[];this.latestZ=Infinity;this.lastMatrix=new T.Matrix4();this.point=new T.Vector3();
 }
 eligible(){return this.browser&&this.desktop&&!this.disposed&&!this.w._disposed&&this.w.quality==='high';}
 restore(){
  if(!this.active.length)return true;
  const s=this.snapshot,m=this.w.rocks,ok=s&&s.mesh===m&&s.matrix===m.instanceMatrix&&s.color===m.instanceColor;
  if(ok){m.instanceMatrix.array.set(s.matrices,0);if(s.colors)m.instanceColor.array.set(s.colors,0);m.count=s.count;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
  this.active=[];return !!ok;
 }
 hide(){if(this.model){this.model.mesh.count=0;this.model.mesh.visible=false;}return this.restore();}
 beginRefill(){this.hide();this.snapshot=null;this.sites=[];}
 register(row,index,roadAt,water=this.water){
  if(!this.eligible()||!isShoreRock(row,roadAt,water)||!Number.isInteger(index)||index<0||this.sites.length>=450)return;
  this.sites.push({index,row:row.slice(0,8),fits:null});
 }
 endRefill(){
  if(!this.eligible()||!this.sites.length)return;
  const m=this.w.rocks,a=m?.instanceMatrix,color=m?.instanceColor;
  if(!a||!Number.isInteger(m.count)||m.count<1||m.count>a.count||m.count>450||this.sites.some(s=>s.index>=m.count)||new Set(this.sites.map(s=>s.index)).size!==this.sites.length)return;
  this.snapshot={mesh:m,matrix:a,color,count:m.count,matrices:a.array.slice(0,m.count*16),colors:color?color.array.slice(0,m.count*3):null};
 }
 distance(s,z,roadAt=this.road(z)){return Math.hypot(s.row[0]-roadAt,s.row[2]-z);}
 fits(s){
  if(s.fits!==null)return s.fits;
  const a=this.model?.mesh.geometry.attributes.position,snap=this.snapshot;
  if(!a||!snap)return false;
  const [x,y,z,w,h,len]=s.row;this.lastMatrix.fromArray(snap.matrices,s.index*16);let lo=Infinity,hi=-Infinity,maxRad=0,clear=true;
  for(let i=0;i<a.count;i++){
   this.point.fromBufferAttribute(a,i).applyMatrix4(this.lastMatrix);const p=this.point;
   lo=Math.min(lo,p.y);hi=Math.max(hi,p.y);maxRad=Math.max(maxRad,Math.hypot(p.x-x,p.z-z));
   if(p.x-this.road(p.z)>=-8.2)clear=false;
  }
  // Reject any replacement whose actual transformed top submerges or whose
  // actual footprint violates the existing conservative 1.60 radius bound.
  return s.fits=clear&&maxRad<=1.60*Math.max(w,len)+.0001&&lo<=y-.10*h&&hi>=this.water+.30&&hi>=y+.72*h;
 }
 choose(z){
  if(!this.model||!this.snapshot)return [];
  const active=new Set(this.active),roadAt=this.road(z),c=this.sites.map(s=>({s,d:this.distance(s,z,roadAt)})).filter(({s,d})=>d<=(active.has(s.index)?SHORE_BOULDER_LEAVE:SHORE_BOULDER_ENTER)).sort((a,b)=>a.d-b.d||a.s.index-b.s.index);
  const chosen=[];for(const {s} of c){if(this.fits(s))chosen.push(s.index);if(chosen.length===SHORE_BOULDER_LIMIT)break;}return chosen.sort((a,b)=>a-b);
 }
 apply(chosen){
  const m=this.w.rocks,s=this.snapshot,p=this.model?.mesh;
  if(!s||!p||s.mesh!==m||s.matrix!==m.instanceMatrix||s.color!==m.instanceColor||chosen.length>SHORE_BOULDER_LIMIT||chosen.some(i=>!Number.isInteger(i)||i<0||i>=s.count)){this.hide();return false;}
  if(chosen.length===this.active.length&&chosen.every((k,i)=>k===this.active[i]))return true;
  // One synchronous compaction transaction: exclude only the selected
  // original pool matrix indices; preserve all other matrices and colors
  // byte-for-byte and draw the same count between the two instanced meshes.
  const selected=new Set(chosen);if(selected.size!==chosen.length){this.hide();return false;}
  let keep=0;for(let i=0;i<s.count;i++){if(selected.has(i))continue;
   m.instanceMatrix.array.set(s.matrices.subarray(i*16,i*16+16),keep*16);if(s.colors)m.instanceColor.array.set(s.colors.subarray(i*3,i*3+3),keep*3);keep++;
  }
  let n=0;for(const i of chosen){this.lastMatrix.fromArray(s.matrices,i*16);p.setMatrixAt(n++,this.lastMatrix);}
  m.count=keep;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;p.count=n;p.visible=n>0;p.instanceMatrix.needsUpdate=true;this.active=chosen;return true;
 }
 suspend(){this.generation++;this.controller?.abort();this.controller=null;this.requested=false;this.hide();this.snapshot=null;this.sites=[];if(this.model){this.w.root.remove(this.model.mesh);disposeRoots([this.model.scene,this.model.mesh]);this.model=null;}this.failed=false;}
 dispose(){if(this.disposed)return;this.disposed=true;this.suspend();}
 async request(){
  if(!this.eligible()||!this.fetcher||this.requested||this.failed||this.model||!this.snapshot||!fin(this.latestZ))return;
  const roadAt=this.road(this.latestZ);if(!this.sites.some(s=>this.distance(s,this.latestZ,roadAt)<=SHORE_BOULDER_PRELOAD))return;
  this.requested=true;const token=++this.generation,controller=this.controller=new AbortController(),current=()=>this.eligible()&&token===this.generation;
  let scene=null,model=null;
  try{
   const res=await this.fetcher(BOULDER_SPEC.url.href,{signal:controller.signal,mode:'same-origin',credentials:'same-origin',redirect:'error'});if(!current())return;if(!res.ok)throw Error('boulder unavailable');
   const ab=await readBoulderBounded(res);if(!current())return;if(!validateBoulderGLB(ab)||!await this.digest(ab))throw Error('boulder invalid');if(!current())return;
   scene=await new Promise((resolve,reject)=>this.loader().parse(ab,'',g=>resolve(g.scene),reject));if(!current()){disposeRoots([scene]);scene=null;return;}
   model=prepareBoulder(scene);if(!model)throw Error('boulder geometry invalid');if(!current()){disposeRoots([scene,model.mesh]);scene=null;model=null;return;}
   this.model=model;this.w.root.add(model.mesh);this.sync(this.latestZ);scene=null;model=null;
  }catch{if(current()){this.failed=true;this.hide();if(this.model){this.w.root.remove(this.model.mesh);disposeRoots([this.model.scene,this.model.mesh]);if(this.model===model){scene=null;model=null;}this.model=null;}}if(scene)disposeRoots([scene,model?.mesh]);}
  finally{if(this.controller===controller)this.controller=null;}
 }
 sync(z){if(!fin(z))return;this.latestZ=z;
  if(!this.eligible()){if(this.model||this.requested||this.snapshot||this.active.length)this.suspend();return;}
  if(!this.snapshot){this.hide();return;}if(!this.model){if(!this.requested&&!this.failed)void this.request();return;}
  // Keep the one shared mesh cached during High travel; far-away draw count
  // drops to zero, and reentry never re-downloads. Low/dispose releases it.
  this.apply(this.choose(z));
 }
}
