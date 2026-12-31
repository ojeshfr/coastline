/** V6 cabin host. The camera always holds this stable Group; it switches
 * between a synchronous fallback and validated, cached local cockpit GLBs.
 * Hide/cancel/vehicle selection never permits a stale async result to attach.
 */
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import {addCabinLiner,fitCabinDetail} from './cabin-detail.js';
import {refineCabinFinish} from './cabin-finish.js';
import {createCockpitInstruments,updateCockpitInstruments,updateCockpitSteering,setCockpitInstrumentQuality,getCockpitPaintedReadout} from './cockpit-instruments.js';
const ASSETS=Object.freeze({high:'./assets/cockpit/coastline-cockpit-high-v14.glb',low:'./assets/cockpit/coastline-cockpit-v6-low.glb'});
const LEVELS=new Set(Object.keys(ASSETS)),SIZE_LIMIT=8*1024*1024;
export const COCKPIT_ASSET_PATHS=ASSETS;
const own=(state,level)=>state.instances.get(level)||null;
const assetScene=asset=>asset?.scene||asset;
export function validateCockpitScene(asset){
 const root=assetScene(asset);if(!root?.isObject3D)throw new Error('Cabin GLB has no Three.js scene');
 const mounts=[],pivots=[];let meshes=0;root.traverse(o=>{if(o.name==='coastlineInstrumentMount')mounts.push(o);if(o.name==='coastlineSteeringPivot')pivots.push(o);if(o.isMesh)meshes++;});
 if(mounts.length!==1||pivots.length!==1||meshes<1)throw new Error('Cabin GLB must contain one instrument mount, one steering pivot and drawable geometry');
 for(const o of [...mounts,...pivots])if(!o.position.toArray().every(Number.isFinite)||!o.scale.toArray().every(v=>Number.isFinite(v)&&v>0)||!o.quaternion.toArray().every(Number.isFinite))throw new Error('Cabin mount transform is invalid');
 // Reject duplicated or out-of-calibration mount locations before using a GLB.
 root.updateMatrixWorld(true);const p=mounts[0].getWorldPosition(new THREE.Vector3()),q=root.worldToLocal(p);
 if(Math.abs(q.x)>.02||Math.abs(q.y+.182)>.03||Math.abs(q.z+.87)>.05)throw new Error('Cabin instrument mount outside calibrated location');
 return {root,mount:mounts[0],pivot:pivots[0]};
}
/** Verify this asset is a single embedded GLB; external resources from glTF
 * texture/buffer URIs are disallowed. Only a fixed local file is fetched. */
export function validateEmbeddedCockpitGlb(buffer){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<24||buffer.byteLength>SIZE_LIMIT)throw new Error('Cabin GLB size invalid');
 const view=new DataView(buffer);if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==buffer.byteLength||view.getUint32(16,true)!==0x4e4f534a)throw new Error('Cabin GLB header invalid');
 const jsonSize=view.getUint32(12,true);if(jsonSize<=0||20+jsonSize>buffer.byteLength)throw new Error('Cabin GLB JSON chunk invalid');
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonSize)));
 for(const resource of [...(doc.buffers||[]),...(doc.images||[])])if(resource.uri!=null&&!(typeof resource.uri==='string'&&resource.uri.startsWith('data:')))throw new Error('External GLB resources are not allowed');
 return doc;
}
async function loadApprovedAsset(level,path,{signal}={}){
 if(!LEVELS.has(level)||path!==ASSETS[level])throw new Error('Unknown cabin asset');
 const url=new URL(path,import.meta.url);const response=await fetch(url,{signal,mode:'same-origin',credentials:'same-origin',redirect:'error'});
 if(!response.ok)throw new Error(`Cabin ${level} unavailable (${response.status})`);
 const len=Number(response.headers.get('content-length'));if(Number.isFinite(len)&&len>SIZE_LIMIT)throw new Error('Cabin asset exceeds size limit');
 const bytes=await response.arrayBuffer();validateEmbeddedCockpitGlb(bytes);if(signal?.aborted)throw new Error('Cabin load cancelled');
 const loaded=await new GLTFLoader().parseAsync(bytes,new URL('.',url).href);if(signal?.aborted)throw new Error('Cabin load cancelled');return loaded;
}
/** Asset promises are shared across all type/quality hosts; successes are
 * cached for the page lifetime and concurrent consumers use one fetch. Failed
 * loads are retained until an explicit retry. Cancel a host independently,
 * so switching cars/overlays doesn't restart an already authorized shared fetch. */
export function createCockpitAssetPool({loadAsset=loadApprovedAsset}={}){
 const entries=new Map();
 function request(level,{retry=false}={}){
  if(!LEVELS.has(level))return Promise.reject(new Error('Unknown cabin detail level'));
  const previous=entries.get(level);if(previous&&(previous.status!=='failed'||!retry))return previous.promise;
  const controller=new AbortController(),entry={status:'pending',controller,promise:null,error:null};
  entry.promise=Promise.resolve().then(()=>loadAsset(level,ASSETS[level],{signal:controller.signal})).then(asset=>{
   if(controller.signal.aborted)throw new Error('Cabin load cancelled');const {root}=validateCockpitScene(asset);entry.status='ready';return root;
  }).catch(error=>{entry.status='failed';entry.error=error;throw error;});entries.set(level,entry);return entry.promise;
 }
 // Optional global cancellation for teardown, not ordinary per-host hiding.
 function abort(level){const entry=entries.get(level);if(entry?.status==='pending'){entry.controller.abort();entries.delete(level);return true;}return false;}
 return {request,abort,status:level=>entries.get(level)?.status||'idle'};
}
const sharedPool=createCockpitAssetPool();
function canCreateCanvas(state){return typeof state.canvasFactory==='function'||(typeof document!=='undefined'&&typeof HTMLCanvasElement==='function')||typeof OffscreenCanvas==='function';}
// A common purpose-built cabin shell gets distinct restrained model finishes.
// Clone only the affected materials; geometry & the leather-map texture stay
// shared, and source-cache materials can never be tinted by another car host.
const CAR_TRIM=Object.freeze({
 apex:{hide:'#394248',stitch:'#bfa17a'},porsche:{hide:'#303739',stitch:'#b4b6b8'},sedan:{hide:'#8b9092',stitch:'#c4c9c9'},suv:{hide:'#665541',stitch:'#bca98b'},
});
function tintCabin(instance,state){const palette=CAR_TRIM[state.typeId];if(!palette)return;const copies=new Map();
 const recolor=material=>{const name=String(material?.name||''),tint=name==='Cabin · warm saddle hide'?palette.hide:name==='Cabin · saddle stitching'?palette.stitch:null;if(!tint||!material?.color?.isColor)return material;if(copies.has(material))return copies.get(material);const copy=material.clone();copy.color.set(tint);copies.set(material,copy);state.ownedMaterials.add(copy);return copy;};
 instance.traverse(o=>{if(o.isMesh&&o.material)o.material=Array.isArray(o.material)?o.material.map(recolor):recolor(o.material);});
}
// The legacy synchronous cockpit has no named cluster anchor. Mount a scaled
// functional panel on its existing dash (840 sampled readout rays across four
// original cockpit shells cleared the selected location). New GLBs keep their
// separately validated physical anchors. The old merged wheel stays static;
// never invent an empty steering pivot or claim the fallback wheel animates.
function ensureFallbackMount(base){let mount=base.getObjectByName('coastlineInstrumentMount');if(mount)return mount;mount=new THREE.Group();mount.name='coastlineInstrumentMount';mount.position.set(0,-.19,-.77);mount.scale.setScalar(.85);base.add(mount);return mount;}
function attachInstruments(instance,state,level){
 const mount=instance.getObjectByName('coastlineInstrumentMount');if(!mount)return null;
 const existing=mount.getObjectByName('coastlineFunctionalInstruments');if(existing?.userData?.instrumentState)return existing;
 if(!canCreateCanvas(state))return null;
 try{const options={quality:level==='high'?'high':'low'};if(state.canvasFactory)options.canvasFactory=state.canvasFactory;const pack=createCockpitInstruments(state.typeId,options);if(level==='high'||level==='low')pack.position.z=.055;mount.add(pack);return pack;}
 catch(error){state.instrumentError=String(error?.message||error);return null;}
}
function select(state,level){
 const existing=own(state,level),chosen=existing?level:'fallback';for(const [key,part] of state.instances)part.visible=key===chosen;state.activeLevel=chosen;state.host.visible=state.visible;
}
/** Construct a stable, immediately usable host. `fallback` is the existing
 * local procedural cabin supplied by the caller. No asset load occurs here.
 * Tests may inject `assetPool` and `canvasFactory`; Node without Canvas skips
 * panel textures safely and still exercises selection/validation. */
export function createCockpitHost(typeId='gt',{fallback,assetPool=sharedPool,canvasFactory,allowLowAsset=true}={}){
 const host=new THREE.Group();host.name='coastlineCockpitHost';host.visible=false;
 const base=fallback?.isObject3D?fallback:new THREE.Group();base.name=base.name||'coastlineProceduralCockpit';host.add(base);
 const state={typeId,host,liner:addCabinLiner(host),assetPool,canvasFactory,allowLowAsset:!!allowLowAsset,instances:new Map([['fallback',base]]),packs:new Map(),paintedPack:null,ownedMaterials:new Set(),visible:false,activeLevel:'fallback',requestedLevel:null,ticket:0,pending:null,lastError:null,instrumentError:null,disposed:false};
 host.userData.cockpitHostState=state;ensureFallbackMount(base);const pack=attachInstruments(base,state,'fallback');if(pack)state.packs.set('fallback',pack);return host;
}
/** Set only the requested active view/quality. Resolves true for a validated
 * detailed cabin, false when hidden/fallback/stale/failed. Rapid repeated
 * updates and multi-host requests never duplicate the in-progress download. */
export function setCockpitHostActive(host,{visible=true,quality='high',retry=false}={}){
 const state=host?.userData?.cockpitHostState;if(!state||state.disposed)return Promise.resolve(false);
 const desired=quality==='high'?'high':state.allowLowAsset?'low':'fallback',wasVisible=state.visible;
 state.visible=!!visible;state.host.visible=state.visible;
 if(!state.visible){state.paintedPack=null;state.ticket++;state.requestedLevel=null;state.pending=null;return Promise.resolve(false);}
 if(state.requestedLevel===desired&&!retry){if(state.pending)return state.pending;if(state.activeLevel===desired)return Promise.resolve(desired!=='fallback');if(state.lastError)return Promise.resolve(false);}
 const ticket=++state.ticket;state.requestedLevel=desired;state.pending=null;
 if(own(state,desired)){state.lastError=null;select(state,desired);const pack=state.packs.get(desired);if(pack)setCockpitInstrumentQuality(pack,quality);return Promise.resolve(desired!=='fallback');}
 state.lastError=null;select(state,'fallback');
 if(desired==='fallback')return Promise.resolve(false);
 const promise=state.assetPool.request(desired,{retry:retry||!wasVisible&&state.assetPool.status?.(desired)==='failed'}).then(source=>{
  // No mutation after cancellation, disposal, quality switch, or replacing selection.
  if(state.disposed||state.ticket!==ticket||!state.visible||state.requestedLevel!==desired)return false;
  const instance=source.clone(true);validateCockpitScene(instance);tintCabin(instance,state);if(desired==='high')refineCabinFinish(instance,state.typeId,state.ownedMaterials);instance.name=`coastline${desired==='high'?'High':'Low'}DetailCabin`;
  const pack=attachInstruments(instance,state,desired);if(pack)state.packs.set(desired,pack);
  if(desired==='high'&&pack)state.details=fitCabinDetail(instance,pack);
  state.instances.set(desired,instance);host.add(instance);select(state,desired);state.lastError=null;return true;
 }).catch(error=>{if(!state.disposed&&state.ticket===ticket){state.lastError=String(error?.message||error);select(state,'fallback');}return false;}).finally(()=>{if(state.ticket===ticket)state.pending=null;});
 state.pending=promise;return promise;
}
/** Per-host cancellation is logical: discard every late attachment but allow
 * the already-started shared local fetch to finish and serve future hosts. */
export function cancelCockpitHost(host){return setCockpitHostActive(host,{visible:false});}
export function updateCockpitHost(host,sample={}){
 const state=host?.userData?.cockpitHostState;if(!state?.visible||state.disposed)return null;
 const instance=own(state,state.activeLevel);updateCockpitSteering(instance,sample.steer);const pack=state.packs.get(state.activeLevel);if(!pack){state.paintedPack=null;return null;}
 const readout=updateCockpitInstruments(pack,state.paintedPack!==pack&&!sample.forceDisplay?{...sample,forceDisplay:true}:sample);if(state.activeLevel==='high'&&readout)state.details?.update(sample,getCockpitPaintedReadout(pack)||readout);state.paintedPack=pack;return readout;
}
/** Only report the actually refreshed active LCD; a newly attached or hidden
 * pack does not expose its old/default startup values. */
export function cockpitHostPaintedReadout(host){const s=host?.userData?.cockpitHostState;if(!s?.visible||s.disposed)return null;const pack=s.packs.get(s.activeLevel);return pack&&s.paintedPack===pack?getCockpitPaintedReadout(pack):null;}
export function cockpitHostStatus(host){const state=host?.userData?.cockpitHostState;if(!state)return null;return {active:state.activeLevel,requested:state.requestedLevel,visible:state.visible,pending:!!state.pending,functional:state.packs.has(state.activeLevel),error:state.lastError,instrumentError:state.instrumentError};}
/** Remove only host-owned instrument resources. Detailed GLB geometry and
 * static materials are shared by the asset pool, so never dispose those here. */
export function disposeCockpitHost(host){const s=host?.userData?.cockpitHostState;if(!s||s.disposed)return;s.disposed=true;s.visible=false;s.ticket++;s.pending=null;s.details?.dispose();s.liner.removeFromParent();s.liner.geometry.dispose();s.liner.material.dispose();for(const pack of s.packs.values()){pack.removeFromParent();pack.traverse(o=>{if(!o.isMesh)return;o.geometry?.dispose?.();for(const m of Array.isArray(o.material)?o.material:[o.material]){m?.map?.dispose?.();m?.dispose?.();}});}s.packs.clear();s.paintedPack=null;for(const material of s.ownedMaterials)material.dispose();s.ownedMaterials.clear();for(const instance of s.instances.values())host.remove(instance);s.instances.clear();host.visible=false;host.removeFromParent();}
