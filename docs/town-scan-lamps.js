// CC0 Poly Haven Street Lamp 01 by Josh Dean. Only existing High town
// sidewalk poles are upgraded, near the driver; no physics or punctual lights.
import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {validTownPropGLB,prepareTownPropInstanced} from './town-photoreal-props.js';
import {isInTownBranchReservedEnvelope} from './town-route-graph.js';

export const LAMP_MAX_INSTANCES=4,LAMP_PRELOAD=180,LAMP_ENTER=76,LAMP_LEAVE=92,LAMP_RELEASE=320;
const METAL='street_lamp_01',GLASS=METAL+'_glass',BULB=METAL+'_bulb';
export const LAMP_SPEC=Object.freeze({key:'street-lamp-01',url:new URL('./assets/environment/street_lamp_01.glb',import.meta.url),bytes:590764,sha256:'a28ea327dec2ec817c46a30e1561145a7b7444f53c8e24c4b62712fd45d6ec15',triangles:3960,meshes:3,materials:3,images:4,maxInstances:LAMP_MAX_INSTANCES,requireMaskAlpha:false,bounds:Object.freeze({minX:-.353,maxX:.353,minY:-.001,maxY:3.872,minZ:-.194,maxZ:.194,sizeX:[.703,.706],sizeY:[3.869,3.872],sizeZ:[.385,.388]})});
const finite=Number.isFinite,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v);};
const triangleCounts=Object.freeze({[METAL]:3400,[GLASS]:336,[BULB]:224});
// Source mesh is a centered classic lantern, not a sideways arm. The pole
// ground vertices occupy X [-.147825,.148656], Z [-.150763,.150763].
export const LAMP_BASE_HALF=.16,LAMP_BASE_RADIUS=.153,LAMP_PLINTH_RADIUS=.21,LAMP_PLINTH_TOP_RADIUS=.19,LAMP_PLINTH_MAX_HEIGHT=.23,LAMP_BOUND_X=.353,LAMP_BOUND_Z=.21;
const LAMP_PLINTH_SEGMENTS=16;
// The scan's four-lamp maximum gains one shared stone footing draw (64
// triangles per instance), never a standalone prop on an unloaded tile.
function makePlinth(){
 const g=new T.CylinderGeometry(LAMP_PLINTH_TOP_RADIUS,LAMP_PLINTH_RADIUS,1,LAMP_PLINTH_SEGMENTS,1,false),m=new T.MeshStandardMaterial({color:0x77766e,roughness:.95,metalness:0});
 const im=new T.InstancedMesh(g,m,LAMP_MAX_INSTANCES);im.name='Town lantern level stone footing';im.count=0;im.visible=false;im.frustumCulled=false;im.castShadow=false;im.receiveShadow=true;return im;
}
const supportSamples=Object.freeze([[0,0],...Array.from({length:32},(_,i)=>{const a=i*Math.PI/16;return [LAMP_PLINTH_RADIUS*Math.cos(a),LAMP_PLINTH_RADIUS*Math.sin(a)];}),...Array.from({length:16},(_,i)=>{const a=i*Math.PI/8;return [LAMP_BASE_RADIUS*Math.cos(a),LAMP_BASE_RADIUS*Math.sin(a)];})]);
export function validateLampGLB(ab){
 if(!validTownPropGLB(ab,LAMP_SPEC))return false;
 try{
  const dv=new DataView(ab),n=dv.getUint32(12,true),j=JSON.parse(new TextDecoder().decode(new Uint8Array(ab,20,n)));
  if(j.nodes?.length!==3||j.textures?.length!==9||j.extensionsUsed?.length||j.extensionsRequired?.length||j.images.some(i=>!['image/png','image/jpeg'].includes(i.mimeType)))return false;
  const names=new Set();for(const node of j.nodes){if(!Number.isInteger(node.mesh)||node.translation||node.rotation||node.scale||node.matrix||node.children?.length||node.skin!=null)return false;const mesh=j.meshes[node.mesh],p=mesh?.primitives?.[0],mat=j.materials[p?.material],name=mat?.name;if(!p||mesh.primitives.length!==1||name!==node.name||!triangleCounts[name]||names.has(name)||j.accessors[p.indices]?.count!==3*triangleCounts[name])return false;names.add(name);}
  return names.size===3&&j.materials.find(m=>m.name===GLASS)?.alphaMode==='BLEND'&&j.materials.find(m=>m.name===GLASS)?.doubleSided===false&&j.materials.find(m=>m.name===BULB)?.emissiveFactor?.length===3;
 }catch{return false;}
}
function disposeRoots(roots){
 const gs=new Set(),ms=new Set(),ts=new Set(),images=new Set();
 for(const root of roots)root?.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.isInstancedMesh)o.dispose();for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){ms.add(m);for(const v of Object.values(m))if(v?.isTexture)ts.add(v);}});
 for(const g of gs)g.dispose();for(const m of ms)m.dispose();for(const t of ts){if(t.image?.close)images.add(t.image);t.dispose();}for(const i of images)i.close();
}
export function prepareLamp(scene){
 const parts=prepareTownPropInstanced(scene,LAMP_SPEC);
 if(!parts)return null;
 const byName=new Map();let ok=true;for(const p of parts){const m=p.material,n=m.name;if(byName.has(n)||p.geometry.index.count!==triangleCounts[n]*3||!m.isMeshStandardMaterial||![m.map,m.normalMap,m.roughnessMap].every(x=>x?.isTexture&&x.image?.width===512&&x.image?.height===512)){ok=false;break;}byName.set(n,p);}
 const glass=byName.get(GLASS),bulb=byName.get(BULB),metal=byName.get(METAL);
 if(!ok||!glass||!bulb||!metal||!glass.material.transparent||glass.material.side!==T.FrontSide||!bulb.material.emissive?.isColor){disposeRoots(parts);return null;}
 // Ground pivot measured from real metal vertices after baking transforms;
 // reject any export update with a moved post base or oversized foot.
 const a=metal.geometry.attributes.position;let low=0;for(let i=0;i<a.count;i++)if(a.getY(i)<.018){low++;if(Math.hypot(a.getX(i),a.getZ(i))>LAMP_BASE_RADIUS||a.getY(i)<-.001){disposeRoots(parts);return null;}}
 if(low<12){disposeRoots(parts);return null;}
 glass.material.depthWrite=false;glass.material.forceSinglePass=true;bulb.material.emissiveIntensity=0;
 for(const p of parts){p.name='CC0 Poly Haven town lantern '+p.material.name;p.castShadow=false;p.receiveShadow=true;}
 const plinth=makePlinth();return {parts,bulb,plinth,renderParts:[...parts,plinth]};
}
// Exact rendered sidewalk top, from the pre-reorder batch. No assumptions about
// terrain uplift or interpolated centerline. Exclude curb side/vertical faces.
export function lampWalkHeight(batch,range,x,z){
 let h=null;const p=batch.p,ix=batch.i;
 for(let k=range.start;k<range.end;k+=3){const a=ix[k]*3,b=ix[k+1]*3,c=ix[k+2]*3,ax=p[a],az=p[a+2],bx=p[b]-ax,bz=p[b+2]-az,cx=p[c]-ax,cz=p[c+2]-az,det=bx*cz-bz*cx;if(Math.abs(det)<1e-9)continue;
  const u=((x-ax)*cz-(z-az)*cx)/det,v=(bx*(z-az)-bz*(x-ax))/det;if(u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7){const y=p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]);if(finite(y))h=h===null?y:Math.max(h,y);}}
 return h;
}
// Existing post remains exact. Full source envelope may not leave the existing
// sidewalk clearance, branch reserve, or conflict with any nearby occupants.
export function planScanLamp(batch,walkRange,lp,id,{roadX,roadSlope,streetTrees=[],streetLife=[],branchFurniture=[]}){
 const angle=Math.atan(roadSlope(lp.z)),c=Math.cos(angle),s=Math.sin(angle),world=(u,v)=>[lp.x+u*c+v*s,lp.z-u*s+v*c];
 if(![lp.x,lp.y,lp.z,angle].every(finite))return null;
 for(const u of [-LAMP_BOUND_X,0,LAMP_BOUND_X])for(const v of [-LAMP_BOUND_Z,0,LAMP_BOUND_Z]){const [x,z]=world(u,v),off=x-roadX(z);if(off<8.78||isInTownBranchReservedEnvelope(off,z,.08))return null;}
 if(streetTrees.some(t=>Math.hypot(t.x-lp.x,t.z-lp.z)<1.20)||[...streetLife,...branchFurniture].some(p=>Math.hypot(p.x-lp.x,p.z-lp.z)<(p.radius||.25)+.43))return null;
 // Seat a tiny vertical stone plinth in the actual sidewalk when the
 // cross slope is too steep for a flat cast-iron base. Keep original X/Z.
 const supports=[];for(const [u,v] of supportSamples){const [x,z]=world(u,v),y=lampWalkHeight(batch,walkRange,x,z);if(y===null)return null;supports.push(y);}
 const lo=Math.min(...supports),hi=Math.max(...supports),bottom=lo-.035,top=hi+.015;
 if(top-bottom>LAMP_PLINTH_MAX_HEIGHT||Math.abs(lo-lp.y)>.25)return null;
 const foundationMin=top,foundationMax=top;if(foundationMax-foundationMin>.08)return null;
 return {id,x:lp.x,y:top-.012,z:lp.z,angle,foundationMin,foundationMax,walkMin:lo,walkMax:hi,plinthBottom:bottom,plinthTop:top};
}
// Map by unique vertex IDs *after* all cottage/planter rearrangements. Runtime
// never modifies shared drawRange. All 30 exclusive triangles must be found.
export function registerScanLampFallback(tile,geometry){
 const sites=tile.townScanLampSites;if(!sites?.length||tile.mobile||!geometry?.index)return;
 const a=geometry.index.array,valid=[],owner=new Uint8Array(geometry.attributes.position.count),records=[];
 for(const site of sites){const lo=site.vertexStart,hi=lo+site.vertexCount;
  if(site.vertexCount!==60||lo<0||hi>owner.length||records.length>=254||owner.subarray(lo,hi).some(Boolean))continue;
  records.push({site,starts:[],original:[],ok:true});owner.fill(records.length,lo,hi);
 }
 for(let k=0;k<a.length;k+=3){const p=owner[a[k]],q=owner[a[k+1]],r=owner[a[k+2]];if(!p&&!q&&!r)continue;
  if(p===q&&q===r){const rec=records[p-1];rec.starts.push(k);rec.original.push(a[k],a[k+1],a[k+2]);}
  else for(const key of [p,q,r])if(key)records[key-1].ok=false;
 }
 for(const {site,starts,original,ok} of records)if(ok&&starts.length===30&&new Set(original).size===60){site.fallback={geometry,index:geometry.index,starts,original,hidden:false};valid.push(site);}
 tile.townScanLampSites=valid;
}
function stateMatches(site,hidden){const f=site.fallback;if(f.geometry.index!==f.index)return false;const a=f.index.array;for(let i=0;i<f.starts.length;i++){const k=f.starts[i],j=i*3,v=f.original[j];if(a[k]!==v||a[k+1]!==f.original[hidden?j:j+1]||a[k+2]!==f.original[hidden?j:j+2])return false;}return true;}
function drawn(site){const f=site.fallback,r=f.geometry.drawRange;return f.starts.every(k=>k>=r.start&&k+3<=r.start+r.count);}
export function setLampFallbackHidden(site,hide){const f=site.fallback;if(!f)return false;if(f.hidden===hide)return stateMatches(site,hide);if(!stateMatches(site,f.hidden)||hide&&!drawn(site))return false;
 const attr=f.geometry.index,a=attr.array;for(let i=0;i<f.starts.length;i++){const k=f.starts[i],j=i*3;a[k+1]=f.original[hide?j:j+1];a[k+2]=f.original[hide?j:j+2];}
 // Adjacent exact lamp ranges are usually contiguous, but use local ranges
 // to preserve any intervening unrelated triangles even after reordering.
 let start=f.starts[0],end=start+3;for(let i=1;i<f.starts.length;i++){const k=f.starts[i];if(k===end)end=k+3;else{attr.addUpdateRange(start,end-start);start=k;end=k+3;}}attr.addUpdateRange(start,end-start);attr.needsUpdate=true;f.hidden=hide;return true;
}
function sitesOf(tiles){return [...tiles.values()].flatMap(t=>t?.townScanLampSites||[]).filter(p=>p.fallback);}
export function chooseScanLamps(tiles,z,active=new Set()){return sitesOf(tiles).filter(p=>Math.abs(p.z-z)<=(active.has(p)?LAMP_LEAVE:LAMP_ENTER)&&drawn(p)&&stateMatches(p,p.fallback.hidden)).sort((a,b)=>Math.abs(a.z-z)-Math.abs(b.z-z)||a.z-b.z).slice(0,LAMP_MAX_INSTANCES);}
export function lampNight(phase){return 1-smooth((Math.sin((phase-.25)*Math.PI*2)+.09)/.22);}
async function digestMatches(ab){const bytes=await globalThis.crypto?.subtle?.digest('SHA-256',ab);return !!bytes&&[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('')===LAMP_SPEC.sha256;}
export class TownScanLamps{
 constructor(world,{browser=typeof document!=='undefined',desktop=!(typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches),fetcher=globalThis.fetch?.bind(globalThis),loader=()=>new GLTFLoader(),digest=digestMatches}={}){this.w=world;this.browser=browser;this.desktop=desktop;this.fetcher=fetcher;this.loader=loader;this.digest=digest;this.generation=0;this.controller=null;this.requested=false;this.failed=false;this.disposed=false;this.model=null;this.active=new Set();this.latestZ=Infinity;this.phase=.57;this.obj=new T.Object3D();}
 eligible(){return this.browser&&this.desktop&&!this.disposed&&this.w.quality==='high';}
 restore(site){if(!setLampFallbackHidden(site,false)){this.failed=true;return false;}return true;}
 hide(){for(const p of this.model?.renderParts||[]){p.count=0;p.visible=false;}for(const s of this.active)this.restore(s);this.active.clear();}
 suspend(){this.generation++;this.controller?.abort();this.controller=null;this.requested=false;this.hide();if(this.model){for(const p of this.model.renderParts)this.w.root.remove(p);disposeRoots(this.model.renderParts);this.model=null;}this.failed=false;}
 dispose(){if(this.disposed)return;this.disposed=true;this.suspend();}
 beforeEvict(tile){if([...this.active].some(s=>s.id===tile.id))this.hide();}
 async request(){if(!this.eligible()||!this.fetcher||this.requested||this.failed||this.model||!sitesOf(this.w.tiles).some(p=>Math.abs(p.z-this.latestZ)<=LAMP_PRELOAD))return;this.requested=true;const token=++this.generation,controller=this.controller=new AbortController(),current=()=>this.eligible()&&token===this.generation;
  try{const res=await this.fetcher(LAMP_SPEC.url.href,{signal:controller.signal,mode:'same-origin',credentials:'same-origin'});if(!current())return;if(!res.ok)throw Error('lamp unavailable');const ab=await res.arrayBuffer();if(!current())return;if(!validateLampGLB(ab)||!await this.digest(ab))throw Error('lamp invalid');if(!current())return;
   const scene=await new Promise((resolve,reject)=>this.loader().parse(ab,'',g=>resolve(g.scene),reject));if(!current()){disposeRoots([scene]);return;}
   const model=prepareLamp(scene);if(!model){disposeRoots([scene]);throw Error('lamp geometry invalid');}if(!current()){disposeRoots(model.renderParts);return;}
   this.model=model;for(const p of model.renderParts)this.w.root.add(p);this.sync(this.latestZ,this.phase);
  }catch(e){if(current()){this.failed=true;this.hide();if(this.model){for(const p of this.model.renderParts)this.w.root.remove(p);disposeRoots(this.model.renderParts);this.model=null;}}}finally{if(this.controller===controller)this.controller=null;}
 }
 sync(z,phase=.57){if(!finite(z))return;this.latestZ=z;this.phase=finite(phase)?phase:.57;if(!this.eligible()){if(this.model||this.requested||this.active.size)this.suspend();return;}
  const all=sitesOf(this.w.tiles),near=all.some(p=>Math.abs(p.z-z)<=LAMP_PRELOAD),within=all.some(p=>Math.abs(p.z-z)<=LAMP_RELEASE);
  if(!within){if(this.model||this.requested||this.failed)this.suspend();return;}if(near&&!this.model&&!this.requested&&!this.failed)void this.request();if(!this.model)return;
  this.model.bulb.material.emissiveIntensity=1.45*lampNight(this.phase);
  const chosen=chooseScanLamps(this.w.tiles,z,this.active);if(chosen.length===this.active.size&&chosen.every(s=>this.active.has(s)))return;
  // Update membership and transform as one synchronous operation. The renderer
  // cannot observe the new model alongside its corresponding procedural lamp.
  this.hide();if(this.failed)return;let count=0;for(const site of chosen){if(!setLampFallbackHidden(site,true))continue;this.active.add(site);this.obj.position.set(site.x,site.y,site.z);this.obj.rotation.set(0,site.angle,0);this.obj.scale.set(1,1,1);this.obj.updateMatrix();for(const p of this.model.parts)p.setMatrixAt(count,this.obj.matrix);
   this.obj.position.y=(site.plinthBottom+site.plinthTop)*.5;this.obj.scale.y=site.plinthTop-site.plinthBottom;this.obj.updateMatrix();this.model.plinth.setMatrixAt(count,this.obj.matrix);count++;}
  for(const p of this.model.renderParts){p.count=count;p.visible=count>0;p.instanceMatrix.needsUpdate=true;}this.model.plinth.boundingSphere=null;
 }
}
