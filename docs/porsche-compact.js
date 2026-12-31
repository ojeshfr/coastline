/** Locally bundled, simplified CC BY 4.0 911 exterior for mobile/Low.
 * The exact, attributed source and reproducible reduction are in the project.
 * No full cabin geometry or desktop preview request on the compact path.
 */
import * as THREE from './vendor/three.module.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {PORSCHE_PREVIEW_ASSET,disposeRejectedPorscheScene} from './porsche-preview.js';
export const PORSCHE_COMPACT_ASSET=Object.freeze({key:'porsche-911-compact',file:'porsche-992-compact.glb',bytes:2787144,hash:'dc31c9e37fbc63c2543f69ccc2f53609a9c8ed5086d0d31b313da06586e26cc1',triangles:74059,meshes:21,images:2,materials:12});
const wheelNames=PORSCHE_PREVIEW_ASSET.wheelNames,loader=new GLTFLoader();
let cached=null,failed=false;
const fail=()=>{throw new Error('Compact 911 asset validation failed');};
export function validatePorscheCompactGlb(buffer){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength!==PORSCHE_COMPACT_ASSET.bytes)fail();
 const v=new DataView(buffer);if(v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==buffer.byteLength||v.getUint32(16,true)!==0x4e4f534a)fail();
 const n=v.getUint32(12,true);if(n<1||20+n+8>buffer.byteLength||v.getUint32(24+n,true)!==0x004e4942||28+n+v.getUint32(20+n,true)!==buffer.byteLength)fail();
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n)));
 if(doc.buffers?.length!==1||doc.images?.length!==PORSCHE_COMPACT_ASSET.images||doc.meshes?.length!==PORSCHE_COMPACT_ASSET.meshes||doc.materials?.length!==PORSCHE_COMPACT_ASSET.materials||doc.extensionsUsed?.length||doc.extensionsRequired?.length)fail();
 if([...doc.buffers,...doc.images].some(x=>x.uri!==undefined)||doc.images.some(x=>x.mimeType!=='image/jpeg'||!Number.isInteger(x.bufferView)))fail();
 let tris=0;
 for(const m of doc.meshes){if(m.primitives?.length!==1)fail();const p=m.primitives[0];if(p.mode!==4||typeof p.indices!=='number'||typeof p.attributes?.POSITION!=='number')fail();const a=doc.accessors[p.indices];if(!a||a.type!=='SCALAR'||a.count<3||a.count%3)fail();tris+=a.count/3;}
 if(tris!==PORSCHE_COMPACT_ASSET.triangles||doc.nodes.filter(n=>wheelNames.includes(n.name)).length!==4)fail();
 return doc;
}
async function boundedBytes(response){
 if(Number(response.headers?.get('content-length'))>PORSCHE_COMPACT_ASSET.bytes)fail();
 if(!response.body?.getReader){const b=await response.arrayBuffer();if(b.byteLength!==PORSCHE_COMPACT_ASSET.bytes)fail();return b;}
 const reader=response.body.getReader(),parts=[];let total=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>PORSCHE_COMPACT_ASSET.bytes){await reader.cancel();fail();}parts.push(value);}if(total!==PORSCHE_COMPACT_ASSET.bytes)fail();const b=new Uint8Array(total);let i=0;for(const part of parts){b.set(part,i);i+=part.byteLength;}return b.buffer;}
 finally{reader.releaseLock();}
}
export async function verifyPorscheCompactHash(buffer){
 if(!globalThis.crypto?.subtle?.digest)fail();const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',buffer)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==PORSCHE_COMPACT_ASSET.hash)fail();return hash;
}
export function validatePorscheCompactScene(scene){
 scene.updateMatrixWorld(true);const root=scene.getObjectByName('PorscheCompact');if(!root||root.parent!==scene)fail();
 const box=new THREE.Box3().setFromObject(scene,true),size=box.getSize(new THREE.Vector3());const [w,h,l]=size.toArray();if(![w,h,l,box.min.y].every(Number.isFinite)||w<1.65||w>2.4||h<1.1||h>1.55||l<4.0||l>4.9||Math.abs(box.min.y)>.15)fail();
 const wheels=wheelNames.map(name=>root.getObjectByName(name));if(wheels.some((node,i)=>!node||node.parent!==root||node.position.toArray().some((v,j)=>Math.abs(v-PORSCHE_PREVIEW_ASSET.wheelPivots[wheelNames[i]][j])>.006)))fail();
 let triangles=0,meshes=0;scene.traverse(n=>{if(!n.isMesh)return;meshes++;const g=n.geometry,p=g.attributes.position;if(!p?.array||!g.index?.array||g.index.count%3)fail();for(const x of p.array)if(!Number.isFinite(x))fail();for(const i of g.index.array)if(i<0||i>=p.count)fail();triangles+=g.index.count/3;});if(meshes!==PORSCHE_COMPACT_ASSET.meshes||triangles!==PORSCHE_COMPACT_ASSET.triangles)fail();return {scene,box,size,wheels,triangles,meshes,assetKey:PORSCHE_COMPACT_ASSET.key,variant:'porsche-compact'};
}
export function resetPorscheCompactCache(){cached=null;failed=false;}
export function loadPorscheCompactAsset({retry=false}={}){
 if(retry&&failed)resetPorscheCompactCache();if(cached)return cached;
 const job=(async()=>{const url=new URL('./assets/cars/'+PORSCHE_COMPACT_ASSET.file,import.meta.url);const response=await fetch(url,{mode:'same-origin',credentials:'same-origin',redirect:'error'});if(!response.ok)fail();const b=await boundedBytes(response);validatePorscheCompactGlb(b);await verifyPorscheCompactHash(b);const gltf=await loader.parseAsync(b,'');try{return validatePorscheCompactScene(gltf.scene);}catch(error){disposeRejectedPorscheScene(gltf.scene);throw error;}})();
 cached=job;job.catch(()=>{if(cached===job)failed=true;});return job;
}
const xAxis=new THREE.Vector3(1,0,0),yAxis=new THREE.Vector3(0,1,0),yaw=new THREE.Quaternion(),roll=new THREE.Quaternion();
export function buildPorscheCompactInstance(asset){
 const root=new THREE.Group(),model=asset.scene.clone(true);root.name='coastline-detailed-porsche-compact';root.add(model);
 const c=asset.box.getCenter(new THREE.Vector3());model.position.set(-c.x,-asset.box.min.y,-c.z);root.updateMatrixWorld(true);
 const wheels=wheelNames.map((name,i)=>{const node=model.getObjectByName(name);return {node,base:node.quaternion.clone(),radius:i<2?.336:.3535,front:i<2,angle:0};});
 const ownedMaterials=[],tailLamps=[],copies=new Map();model.traverse(n=>{if(!n.isMesh)return;const m=n.material;if(m.name==='tail'||m.name==='headlight'){if(!copies.has(m)){const copy=m.clone();if(m.name==='tail'){copy.emissiveIntensity=.65;tailLamps.push(copy);}copies.set(m,copy);ownedMaterials.push(copy);}n.material=copies.get(m);}n.castShadow=m.name==='paint';n.receiveShadow=m.name==='paint'||m.name==='tyre';});
 root.userData.detailVariant='porsche-compact';root.userData.detailAssetKey=asset.assetKey;root.visible=false;
 return {root,body:null,wheels,tailLamps,ownedMaterials,triangles:asset.triangles,meshes:asset.meshes,assetKey:asset.assetKey,variant:'porsche-compact'};
}
export function updatePorscheCompactInstance(detail,{speed=0,steer=0,wheelSteer,dt=0,brake=false}={}){
 const clamp=(v,l,h)=>Math.max(l,Math.min(h,Number.isFinite(v)?v:0)),t=clamp(dt,0,.25),s=Number.isFinite(speed)?speed:0,a=Number.isFinite(wheelSteer)?clamp(wheelSteer,-.55,.55):clamp(steer,-1,1)*.36;
 for(const w of detail.wheels){w.angle=(w.angle-s*t/w.radius)%(Math.PI*2);yaw.setFromAxisAngle(yAxis,w.front?-a:0);roll.setFromAxisAngle(xAxis,w.angle);w.node.quaternion.copy(yaw).multiply(roll).multiply(w.base);}
 for(const lamp of detail.tailLamps)lamp.emissiveIntensity=brake?2.2:.65;
}
