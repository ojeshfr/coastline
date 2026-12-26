import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { validTownPropGLB, prepareTownPropInstanced } from './town-photoreal-props.js';

export const PEOPLE_PRELOAD = 190;
export const PEOPLE_ENTER = 76;
export const PEOPLE_LEAVE = 88;
export const PEOPLE_MAX_VISIBLE = 4;
export const PEOPLE_MAX_TRIANGLES = 9800;
const spec = (kind,bytes,triangles,sha256,sx,sy,sz)=>Object.freeze({
  key:kind,file:'town-person-'+kind+'.glb',
  url:new URL('./assets/environment/town-person-'+kind+'.glb',import.meta.url),
  bytes,triangles,sha256,meshes:1,materials:1,images:1,maxInstances:PEOPLE_MAX_VISIBLE,requireMaskAlpha:false,
  bounds:{minX:-sx/2-.005,maxX:sx/2+.005,minY:-.005,maxY:sy+.005,minZ:-sz/2-.005,maxZ:sz/2+.005,
    sizeX:[sx-.008,sx+.008],sizeY:[sy-.008,sy+.008],sizeZ:[sz-.008,sz+.008]}
});
export const PERSON_SPECS = Object.freeze({
  blue:spec('blue',368848,2450,'6cac1ef91a92794e6b4484b90b6f7314a11215a5ce7b75c3840412d8b17e9ced',.683378,1.669714,.646754),
  green:spec('green',406896,2448,'4674bc79320b8a28e61f8b20784bbf0f6b0c45581fa7fda96f0ad08d8992a7dd',.533561,1.708315,.452455)
});
export function choosePeople(tiles,z,visibleIds=new Set()){
  if(!Number.isFinite(z))return [];
  const found=[];
  for(const [id,tile] of tiles){
    for(const p of tile?.coastalTown?.people||[]){
      if(!PERSON_SPECS[p.kind]||![p.x,p.y,p.z,p.angle].every(Number.isFinite))continue;
      const key=id+':'+p.z+':'+p.kind;
      const gap=Math.abs(p.z-z);
      if(gap<=(visibleIds.has(key)?PEOPLE_LEAVE:PEOPLE_ENTER))found.push({...p,id,key,gap});
    }
  }
  return found.sort((a,b)=>a.gap-b.gap||a.key.localeCompare(b.key)).slice(0,PEOPLE_MAX_VISIBLE);
}
function dispose(root){
  const gs=new Set(),ms=new Set(),ts=new Set(),ims=new Set();
  root?.traverse(o=>{
    if(o.geometry)gs.add(o.geometry);
    if(o.isInstancedMesh)o.dispose();
    for(const mat of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){
      ms.add(mat);for(const v of Object.values(mat))if(v?.isTexture)ts.add(v);
    }
  });
  for(const g of gs)g.dispose();
  for(const m of ms)m.dispose();
  for(const t of ts){if(t.image?.close)ims.add(t.image);t.dispose();}
  for(const im of ims)im.close();
}
export function preparePerson(scene,sp){
  // Shared importer bakes the real node transforms and validates exact dimensions.
  // Blender export includes vertex color scan metadata; the rendered diffuse
  // texture already contains the real color so use only that map, not both.
  const parts=prepareTownPropInstanced(scene,sp);
  if(!parts||parts.length!==1){for(const p of parts||[])dispose(p);return null;}
  const part=parts[0];
  if(!part.material.map||!part.geometry.attributes.uv){dispose(part);return null;}
  part.material.vertexColors=false;
  part.material.needsUpdate=true;
  part.name='HSRD-100 town person '+sp.key;
  part.castShadow=false; // no additional shadow pass cost
  return part;
}
export class TownPeople{
  constructor(world,{browser=typeof document!=='undefined',
      desktop=!(typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches),
      fetcher=globalThis.fetch?.bind(globalThis),loader=()=>new GLTFLoader(),
      digest=globalThis.crypto?.subtle?.digest.bind(globalThis.crypto.subtle)}={}){
    this.w=world;this.browser=browser;this.desktop=desktop;this.fetcher=fetcher;this.loader=loader;this.digest=digest;
    this.parts={};this.requested=false;this.failed=false;this.disposed=false;this.generation=0;this.latestZ=0;this.visibleIds=new Set();this._signature='';
    this.obj=new THREE.Object3D();
  }
  eligible(){return this.browser&&this.desktop&&this.w.quality==='high'&&!this.disposed;}
  hide(){
    for(const p of Object.values(this.parts)){p.count=0;p.visible=false;}
    this.visibleIds.clear();this._signature='';
  }
  suspend(){
    this.generation++;this.controller?.abort();this.controller=null;this.requested=false;this.hide();
    for(const p of Object.values(this.parts)){this.w.root.remove(p);dispose(p);}
    this.parts={};this.failed=false;
  }
  dispose(){if(this.disposed)return;this.disposed=true;this.suspend();}
  async request(){
    if(!this.eligible()||this.requested||this.failed||!this.fetcher||!this.digest||Object.keys(this.parts).length)return;
    this.requested=true;const token=++this.generation,controller=this.controller=new AbortController();
    const load=this.loader(),pending=[];
    const current=()=>this.eligible()&&token===this.generation;
    try{
      const results=await Promise.allSettled(Object.entries(PERSON_SPECS).map(async([kind,sp])=>{
        const res=await this.fetcher(sp.url.href,{signal:controller.signal,mode:'same-origin',credentials:'same-origin'});
        if(!res.ok||!current())throw Error('Unavailable');
        const ab=await res.arrayBuffer();
        if(!validTownPropGLB(ab,sp))throw Error('Invalid scan');
        const bytes=new Uint8Array(await this.digest('SHA-256',ab));
        if(Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')!==sp.sha256||!current())throw Error('Invalid scan hash');
        const scene=await new Promise((resolve,reject)=>load.parse(ab,'',g=>resolve(g.scene),reject));
        if(!current()){dispose(scene);throw Error('Stale scan');}
        const part=preparePerson(scene,sp);
        if(!part){dispose(scene);throw Error('Invalid scan geometry');}
        pending.push(part);return [kind,part];
      }));
      if(!current()||results.some(x=>x.status==='rejected')){
        for(const p of pending)dispose(p);
        if(current())this.failed=true;
        return;
      }
      for(const result of results){const [kind,p]=result.value;this.parts[kind]=p;this.w.root.add(p);}
      this.sync(this.latestZ);
    }catch(e){for(const p of pending)dispose(p);if(current())this.failed=true;}
    finally{if(this.controller===controller)this.controller=null;}
  }
  sync(z){
    if(!Number.isFinite(z))return;
    this.latestZ=z;
    if(!this.eligible()){if(this.requested||Object.keys(this.parts).length)this.suspend();return;}
    const sites=[...this.w.tiles.values()].flatMap(t=>t?.coastalTown?.people||[]);
    const near=sites.some(p=>Math.abs(p.z-z)<=PEOPLE_PRELOAD);
    if(near&&!this.requested&&!this.failed&&!Object.keys(this.parts).length)void this.request();
    if(!this.parts.blue||!this.parts.green){this.hide();return;}
    const chosen=choosePeople(this.w.tiles,z,this.visibleIds),sig=chosen.map(p=>p.key).join('|');
    if(sig===this._signature)return;
    const counts={blue:0,green:0};
    for(const p of chosen){
      this.obj.position.set(p.x,p.y+.003,p.z);this.obj.rotation.set(0,p.angle,0);
      this.obj.updateMatrix();this.parts[p.kind].setMatrixAt(counts[p.kind]++,this.obj.matrix);
    }
    for(const [kind,part] of Object.entries(this.parts)){
      part.count=counts[kind];part.visible=part.count>0;part.instanceMatrix.needsUpdate=true;
    }
    this.visibleIds=new Set(chosen.map(p=>p.key));this._signature=sig;
  }
}
