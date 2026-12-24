import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {createCar,updateCarVisual} from './docs/cars.js';
import {GLTFLoader} from './docs/vendor/loaders/GLTFLoader.js';
import {CameraRig} from './docs/camera-rig.js';
import {roadY,roadSlope,roadPitch,roadRoll} from './docs/road.js';
const home=path.dirname(fileURLToPath(import.meta.url));
const candidate='car-concept-exterior.glb',legacy='gt-hd.glb',suvCandidate='alta-original-v9.glb',suvFallback='alta-original-v7-compact.glb',suvLegacy='suv-hd.glb',apexCandidate='vela-original-v10.glb',apexLegacy='sports-hd.glb',sedanCandidate='linea-sport-sedan-v11.glb',sedanLegacy='sedan-hd.glb';
const target=path.join(home,'docs','assets','cars');
const bytes=readFileSync(path.join(target,candidate));
const buf=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const hash=b=>createHash('sha256').update(b).digest('hex');
const actualFetch=globalThis.fetch;
let sedanTamper=false,sedanOversized=false;
let fetches=new Map(), failures=new Set(), tamper=false, suvTamper=false, fallbackTamper=false, apexTamper=false, oversized=false, apexOversized=false, gates=new Map(), decodes=0, imports=0, canceledStreams=0;
const n=k=>fetches.get(k)||0;
const reset=()=>{sedanTamper=false;sedanOversized=false;fetches=new Map();failures=new Set();tamper=false;suvTamper=false;fallbackTamper=false;apexTamper=false;oversized=false;apexOversized=false;gates=new Map();decodes=0;canceledStreams=0;};
globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{
 const b=Buffer.from(await blob.arrayBuffer());
 assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(b.toString('ascii',12,16),'IHDR');
 const width=b.readUInt32BE(16),height=b.readUInt32BE(20);
 assert.deepEqual([width,height],[512,128]);decodes++;
 return {width,height,close(){}};
};
globalThis.fetch=async input=>{
 const url=new URL(typeof input==='string'?input:input?.url||input?.href);
 if(url.protocol==='blob:'){assert.ok(url.href.startsWith('blob:nodedata:'));return actualFetch(input);}
 assert.equal(url.protocol,'file:','unexpected external request');
 const file=fileURLToPath(url),name=path.basename(file);
 assert.equal(path.dirname(file),target);
 assert.ok([candidate,suvCandidate,suvFallback,legacy,apexCandidate,apexLegacy,sedanCandidate,sedanLegacy,suvLegacy].includes(name));
 fetches.set(name,n(name)+1);
 if(gates.has(name))await gates.get(name);
 if(failures.has(name))return {ok:false,status:404};
 if((name===candidate&&oversized)||(name===apexCandidate&&apexOversized)||(name===sedanCandidate&&sedanOversized)){
   const source=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(1000000));},cancel(){canceledStreams++;}});
   return new Response(source,{status:200});
 }
 const b=readFileSync(file);if((name===candidate&&tamper)||(name===suvCandidate&&suvTamper)||(name===suvFallback&&fallbackTamper)||(name===apexCandidate&&apexTamper)||(name===sedanCandidate&&sedanTamper))b[b.length-12]^=1;
 return new Response(b,{status:200,headers:{'content-length':String(b.length)}});
};
async function load(){reset();return import('./docs/realcars.js?case='+ ++imports);}
const make=(id='gt',paint='#287fbb',traffic=false)=>{const scene=new T.Scene(),car=createCar(id,paint,{traffic});scene.add(car);return {scene,car,originals:car.children.map(o=>[o,o.visible])};};
const detail=c=>c.children.find(o=>o.name?.startsWith('coastline-detailed-'));
const exactOriginals=f=>f.originals.every(([o,v])=>o.visible===v);
function stats(d){
 const wheels=[],roles=new Map(),geos=new Set();let tris=0,draws=0;
 d.traverse(o=>{
  if(/^wheel-(front|rear)-(left|right)$/.test(o.name))wheels.push(o);
  if(!o.isMesh)return;
  tris+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;draws++;
  geos.add(o.geometry);
  const m=o.material; if(!roles.has(m.name))roles.set(m.name,new Set());
  roles.get(m.name).add(m);
 });
 return {wheels,roles,tris,draws,geos};
}
let passed=0;
async function test(label,fn){await fn();passed++;console.log('PASS',label);}
await test('exact asset hash, topology and embedded PNG; external URI rejected at preflight',async()=>{
 const api=await load();assert.equal(hash(bytes),'74051b0cc5d9c41e9124d5487adab61f12143afb54735c937556603dee6d7b48');
 const doc=api.validateHeroExteriorGlb(buf(bytes));assert.equal(doc.meshes.length,25);assert.equal(doc.images.length,1);
 assert.equal(doc.images[0].name,'tread-normal-unbranded');
 const corrupted=Buffer.from(bytes),jsonLen=corrupted.readUInt32LE(12),newDoc=JSON.parse(corrupted.subarray(20,20+jsonLen).toString());
 delete newDoc.asset.generator;newDoc.buffers[0].uri='https://invalid.example/x';
 const json=Buffer.from(JSON.stringify(newDoc));assert.ok(json.length<=jsonLen);corrupted.fill(0x20,20,20+jsonLen);json.copy(corrupted,20);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(corrupted)),/External vehicle GLB resource/);
 const invalid=Buffer.from(bytes);invalid.writeUInt32LE(0,0);assert.throws(()=>api.validateHeroExteriorGlb(buf(invalid)),/header/);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(bytes.subarray(0,100))),/header/);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(bytes),'apex'),/manifest mismatch/);
 const alta=readFileSync(path.join(target,suvCandidate));assert.equal(hash(alta),'ada7d50f8c8bd24ca48abd41f2da2ef5b0971cc666aa5bfcb9cd4a0bfeae8327');
 const altaDoc=api.validateHeroExteriorGlb(buf(alta),'suv');assert.equal(altaDoc.meshes.length,19);assert.equal(altaDoc.images?.length||0,0);assert.equal(altaDoc.materials.length,8);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(alta),'gt'),/manifest mismatch/);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(alta),'suv','suv-alta-original'),/manifest mismatch/);
 const compact=readFileSync(path.join(target,suvFallback));assert.equal(hash(compact),'8c63368dd50c25e533383af05246ddef4b5a15b5e6a48c697d95203c79180305');
 assert.equal(api.validateHeroExteriorGlb(buf(compact),'suv','suv-alta-original').meshes.length,19);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(compact),'suv'),/manifest mismatch/);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(alta),'suv','unknown'),/Unapproved/);
});
await test('performance/low/compat and traffic never fetch a hero or legacy',async()=>{
 const api=await load();const f=make(),traffic=make('gt','#f00',true),suv=make('suv'),suvTraffic=make('suv','#f00',true);
 for(const quality of ['low','performance','compat']){
  assert.equal(await api.requestDetailedCar(f.car,'gt',{quality}),false);
  assert.equal(await api.requestDetailedCar(traffic.car,'gt',{quality:'high'}),false);
  assert.equal(await api.requestDetailedCar(suv.car,'suv',{quality}),false);
  assert.equal(await api.requestDetailedCar(suvTraffic.car,'suv',{quality:'high'}),false);
 }
 assert.equal(fetches.size,0);assert.ok(exactOriginals(f));assert.equal(detail(f.car),undefined);
});
await test('actual GLTFLoader hero mount, material roles, tread texture and collision fit',async()=>{
 const api=await load(),f=make();
 const dims=[f.car.userData.width,f.car.userData.height,f.car.userData.length];
 assert.equal(await api.requestDetailedCar(f.car,'gt',{quality:'high',heroQuality:'high'}),true,JSON.stringify(api.detailedCarStatus(f.car)));
 const d=detail(f.car),s=stats(d);assert.equal(api.detailedCarStatus(f.car).active,'hero');
 assert.equal(s.tris,43750);assert.equal(s.draws,25);assert.equal(s.wheels.length,4);assert.equal(decodes,1);assert.equal(n(candidate),1);assert.equal(n(legacy),0);
 const body=d.getObjectByName('coastline-body-suspension');assert.ok(body);
 assert.ok(s.wheels.every(w=>w.parent!==body&&w.children.length===3));
 const caliper=d.getObjectByName('body_caliper');assert.ok(caliper.parent===s.wheels[0].parent);
 const b=new T.Box3().setFromObject(d,true),size=b.getSize(new T.Vector3());
 assert.ok(Math.abs(b.min.y)<.01);assert.ok(Math.abs(size.y-dims[1])<.01);assert.ok(Math.abs(size.z-dims[2])<.02);
 assert.ok(size.x>dims[0]&&size.x<dims[0]+.10);assert.ok(Math.abs(d.scale.x*2.389108654-dims[0])<1e-6);
 assert.deepEqual([f.car.userData.width,f.car.userData.height,f.car.userData.length],dims);
 const painted=[...s.roles.get('paint')],glass=[...s.roles.get('glass')];
 assert.ok(painted.every(m=>m.isMeshPhysicalMaterial&&m.clearcoat===1&&m.color.equals(new T.Color('#287fbb'))));
 assert.ok(glass.every(m=>m.isMeshPhysicalMaterial&&!m.color.equals(painted[0].color)&&!m.transparent&&m.transmission===0));
 const front=[...s.roles.get('light')],rear=[...s.roles.get('accent')],tread=[...s.roles.get('tread')];
 assert.ok(front.every(m=>m.emissiveIntensity===1.25));assert.ok(rear.every(m=>m.emissiveIntensity===.5));
 assert.equal(tread.length,1);assert.ok(tread[0].normalMap&&tread[0].normalMap.colorSpace===T.NoColorSpace);
 let uv=0;d.traverse(o=>{if(o.isMesh&&o.material.name==='tread'){assert.ok(o.geometry.attributes.uv);uv++;}});assert.equal(uv,4);
 const before=s.wheels.map(w=>w.quaternion.clone()),anchors=s.wheels.map(w=>w.getWorldPosition(new T.Vector3()));
 api.updateDetailedCar(f.car,{speed:0,steer:1,dt:0,brake:true});
 for(let i=0;i<s.wheels.length;i++)assert.ok(s.wheels[i].quaternion.angleTo(before[i])>(s.wheels[i].name.includes('front')?.3:-1) && (s.wheels[i].name.includes('front')||s.wheels[i].quaternion.angleTo(before[i])<1e-6));
 assert.ok(rear.every(m=>m.emissiveIntensity===2.4));
 api.updateDetailedCar(f.car,{speed:18,steer:0,dt:.08,brake:false});
 assert.ok(s.wheels.every((w,i)=>w.quaternion.angleTo(before[i])>.1));
 assert.ok(rear.every(m=>m.emissiveIntensity===.5));
 for(let i=0;i<30;i++)api.updateDetailedCar(f.car,{speed:20,steer:.7,dt:1/60,acceleration:-7,lateralAcceleration:4,suspensionActive:true});
 assert.ok(body.rotation.x>.006&&body.rotation.z<-.006);
 assert.ok(s.wheels.every((w,i)=>w.getWorldPosition(new T.Vector3()).distanceTo(anchors[i])<1e-6));
 api.updateDetailedCar(f.car,{suspensionActive:false});assert.equal(body.rotation.x,0);assert.equal(body.rotation.z,0);
 console.log('  full width incl. mirrors',size.x.toFixed(3),'height',size.y.toFixed(3),'length',size.z.toFixed(3),'ground',b.min.y.toFixed(4));
 // Actual V6 chase pose: project every actual vertex of the detailed model on the
 // laptop and portrait/landscape mobile aspect, static/50/100/250 km/h.
 let maxX=0,maxY=0;
 for(const [width,height] of [[1920,1080],[932,430],[390,844],[320,900]])for(const kph of [0,50,100,250]){
  const camera=new T.PerspectiveCamera(60,width/height,.07,3800),rig=new CameraRig();
  const z=-120,x=0,heading=Math.atan(roadSlope(z));
  f.car.position.set(x,roadY(z),z);f.car.rotation.set(roadPitch(z,heading),heading,roadRoll(z,heading),'YXZ');
  assert.ok(rig.update(camera,{x,z,heading,speed:kph/3.6,steer:0,lateralSpeed:0},{first:true,dt:1/60,mode:'chase',carHeight:dims[1],aspect:width/height}));
  camera.updateMatrixWorld(true);f.scene.updateMatrixWorld(true);
  const point=new T.Vector3();
  d.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position;
   for(let i=0;i<a.count;i++){const p=point.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld).project(camera);
   assert.ok(Math.abs(p.x)<1.01&&Math.abs(p.y)<1.01&&Math.abs(p.z)<1.01,'chase cropped '+width+'x'+height+' @ '+kph+' '+p.toArray());maxX=Math.max(maxX,Math.abs(p.x));maxY=Math.max(maxY,Math.abs(p.y));
  }});

 }
 console.log('  worst projected chase vertices |x|/|y|',maxX.toFixed(3),maxY.toFixed(3));
 let garageX=0,garageY=0;
 for(const [w,h] of [[1920,1080],[932,430],[430,932],[390,844]]) {
  const z=-120,x=0,y=roadY(z),heading=Math.atan(roadSlope(z)),camera=new T.PerspectiveCamera(w<h?64:53,w/h,.07,3800);
  camera.setViewOffset(w,h,w>=h?w*.14:0,w<h?h*.19:0,w,h);
  f.car.position.set(x,y,z);f.car.rotation.set(roadPitch(z,heading),heading,roadRoll(z,heading),'YXZ');
  const fwd=new T.Vector3(-Math.sin(heading),0,-Math.cos(heading)),right=new T.Vector3(Math.cos(heading),0,-Math.sin(heading));
  camera.position.set(x,y,z).addScaledVector(fwd,5.7).addScaledVector(right,-4.6);
  camera.position.y=roadY(camera.position.z)+2.6;
  camera.lookAt(x,y+.78,z);camera.updateMatrixWorld(true);f.scene.updateMatrixWorld(true);
  const point=new T.Vector3();
  d.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position;
   for(let i=0;i<a.count;i++){const p=point.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld).project(camera);
   assert.ok(Math.abs(p.x)<1.01&&Math.abs(p.y)<1.01&&Math.abs(p.z)<1.01,'garage cropped '+w+'x'+h+' '+p.toArray());garageX=Math.max(garageX,Math.abs(p.x));garageY=Math.max(garageY,Math.abs(p.y));}
  });
 }
 console.log('  worst projected garage vertices |x|/|y|',garageX.toFixed(3),garageY.toFixed(3));
});
await test('shared fetch/cache, independent tint/brakes, owned materials released and tread reused',async()=>{
 const api=await load(),a=make(),b=make('gt','#c64425');
 const p=api.requestDetailedCar(a.car,'gt',{quality:'high'}),q=api.requestDetailedCar(b.car,'gt',{quality:'high'});
 assert.equal(await p,true);assert.equal(await q,true);assert.equal(n(candidate),1);assert.equal(decodes,1);
 const d1=detail(a.car),d2=detail(b.car),x=stats(d1),y=stats(d2);
 const m1=[...x.roles.get('paint')][0],m2=[...y.roles.get('paint')][0],t1=[...x.roles.get('tread')][0],t2=[...y.roles.get('tread')][0];
 assert.notEqual(m1,m2);assert.notEqual(m1.color.getHex(),m2.color.getHex());assert.equal(t1,t2);
 assert.ok([...x.geos].every(g=>y.geos.has(g)));
 api.updateDetailedCar(a.car,{brake:true});assert.ok([...y.roles.get('accent')].every(m=>m.emissiveIntensity===.5));
 let own=0,shared=0;m1.addEventListener('dispose',()=>own++);for(const g of x.geos)g.addEventListener('dispose',()=>shared++);
 api.setDetailedCarVisible(a.car,false);assert.equal(d1.parent,null);assert.equal(own,1);assert.equal(shared,0);assert.ok(exactOriginals(a));
 assert.equal(await api.requestDetailedCar(a.car,'gt',{quality:'performance'}),false);assert.equal(n(candidate),1);
 assert.equal(await api.requestDetailedCar(a.car,'gt',{quality:'low',garage:true}),true);assert.equal(n(candidate),1);
 assert.equal(await api.requestDetailedCar(a.car,'gt',{quality:'high',heroQuality:'low'}),true);assert.equal(api.detailedCarStatus(a.car).active,'legacy');assert.equal(n(candidate),1);assert.equal(n(legacy),1);
 assert.ok(stats(detail(a.car)).tris<20000);
});
await test('slow high request cancelled at Low, pending coalesces and source cache reused',async()=>{
 const api=await load(),f=make();let release;gates.set(candidate,new Promise(r=>release=r));
 const a=api.requestDetailedCar(f.car,'gt',{quality:'high'}),b=api.requestDetailedCar(f.car,'gt',{quality:'high'});
 assert.equal(n(candidate),1);assert.ok(exactOriginals(f));
 assert.equal(await api.requestDetailedCar(f.car,'gt',{quality:'low'}),false);
 release();gates.delete(candidate);assert.equal(await a,false);assert.equal(await b,false);assert.equal(detail(f.car),undefined);assert.ok(exactOriginals(f));
 assert.equal(await api.requestDetailedCar(f.car,'gt',{quality:'high'}),true);assert.equal(n(candidate),1);
});
await test('high to actual adaptive low while download pending never reattaches advanced; dispose is safe',async()=>{
 const api=await load(),f=make();let release;gates.set(candidate,new Promise(r=>release=r));
 const a=api.requestDetailedCar(f.car,'gt',{quality:'high',heroQuality:'high'});
 const b=api.requestDetailedCar(f.car,'gt',{quality:'high',heroQuality:'low'});
 assert.equal(await b,true);assert.equal(api.detailedCarStatus(f.car).active,'legacy');
 release();gates.delete(candidate);assert.equal(await a,false);assert.equal(api.detailedCarStatus(f.car).active,'legacy');
 assert.equal(await api.requestDetailedCar(f.car,'gt',{quality:'high'}),true);assert.equal(api.detailedCarStatus(f.car).active,'hero');
 api.disposeDetailedCar(f.car);assert.equal(detail(f.car),undefined);assert.ok(exactOriginals(f));
 const g=make();const pending=api.requestDetailedCar(g.car,'gt',{quality:'high'});g.scene.remove(g.car);api.disposeDetailedCar(g.car);assert.equal(await pending,false);assert.equal(detail(g.car),undefined);
});
await test('404 hero stays reliable original GT HD; explicit retry advances and two failures keep procedural',async()=>{
 const api=await load(),f=make();failures.add(candidate);
 assert.equal(await api.requestDetailedCar(f.car,'gt',{quality:'high'}),true);assert.equal(api.detailedCarStatus(f.car).active,'legacy');
 assert.match(api.detailedCarStatus(f.car).heroError,/unavailable/);assert.equal(n(candidate),1);assert.equal(n(legacy),1);assert.equal(decodes,0);
 assert.equal(await api.requestDetailedCar(f.car,'gt',{quality:'high'}),true);assert.equal(n(candidate),1);
 failures.delete(candidate);assert.equal(await api.requestDetailedCar(f.car,'gt',{quality:'high',retryHero:true}),true);
 assert.equal(api.detailedCarStatus(f.car).active,'hero');assert.equal(n(candidate),2);
 const api2=await load(),g=make();failures.add(candidate);failures.add(legacy);
 assert.equal(await api2.requestDetailedCar(g.car,'gt',{quality:'high'}),false);assert.equal(detail(g.car),undefined);assert.ok(exactOriginals(g));
});
await test('same-size tampered approved GLB falls back prior to image decode',async()=>{
 const api=await load(),f=make();tamper=true;
 assert.equal(await api.requestDetailedCar(f.car,'gt',{quality:'high'}),true);
 const st=api.detailedCarStatus(f.car);assert.equal(st.active,'legacy');assert.match(st.heroError,/SHA-256 mismatch/);assert.equal(decodes,0);
});
await test('over-budget streamed body without Content-Length cancels before parsing and reverts original GT',async()=>{
 const api=await load(),f=make();oversized=true;
 assert.equal(await api.requestDetailedCar(f.car,'gt',{quality:'high'}),true);
 assert.equal(api.detailedCarStatus(f.car).active,'legacy');assert.match(api.detailedCarStatus(f.car).heroError,/byte budget/);
 assert.equal(canceledStreams,1);assert.equal(decodes,0);
});
await test('legacy models still load without higher allowance; no unapproved hero downloads',async()=>{
 const api=await load();
 for(const car of ['gt','apex','sedan','suv']){
  const f=make(car);assert.equal(await api.requestDetailedCar(f.car,car,{quality:'high',heroQuality:'low'}),true);
  const s=stats(detail(f.car));assert.ok(s.tris<20000&&s.draws<=32);assert.equal(api.detailedCarStatus(f.car).active,'legacy');
  api.disposeDetailedCar(f.car);assert.ok(exactOriginals(f));
 }
 assert.equal(n(candidate),0);
});
await test('actual original Alta V9 SUV: exact bytes, four wheel rigs, materials/shadows, physical body/mirror width, original plate intact',async()=>{
 const api=await load(),f=make('suv','#6a8971');
 const dims=[f.car.userData.width,f.car.userData.height,f.car.userData.length];
 assert.equal(await api.requestDetailedCar(f.car,'suv',{quality:'high',heroQuality:'high'}),true,JSON.stringify(api.detailedCarStatus(f.car)));
 const d=detail(f.car),s=stats(d);assert.equal(api.detailedCarStatus(f.car).active,'hero');
 assert.equal(s.tris,21565);assert.equal(s.draws,19);assert.equal(api.detailedCarStatus(f.car).assetKey,'suv-alta-v9');assert.equal(n(suvFallback),0);assert.equal(s.wheels.length,4);assert.equal(decodes,0);assert.equal(n(suvCandidate),1);assert.equal(n(suvLegacy),0);assert.equal(n(candidate),0);
 const body=d.getObjectByName('coastline-body-suspension');assert.ok(body);
 assert.ok(s.wheels.every(w=>w.parent!==body&&w.children.length===3));
 const positions=s.wheels.map(w=>w.position.toArray());assert.ok(positions.every(p=>Math.abs(Math.abs(p[0])-.795)<.001&&Math.abs(p[1]-.355)<.001&&Math.min(Math.abs(p[2]-1.36),Math.abs(p[2]+1.41))<.001));
 for(const w of s.wheels)assert.deepEqual(w.children.map(o=>o.material.name).sort(),['brake','metal','rubber']);
 const b=new T.Box3().setFromObject(d,true),size=b.getSize(new T.Vector3());
 assert.ok(Math.abs(b.min.y)<.01);assert.ok(Math.abs(size.y-dims[1])<.01);assert.ok(Math.abs(size.z-dims[2])<.02);assert.ok(size.x>dims[0]&&size.x<dims[0]+.22);
 assert.ok(Math.abs(d.scale.x*1.9441849-dims[0])<1e-6);assert.deepEqual([f.car.userData.width,f.car.userData.height,f.car.userData.length],dims);
 const paints=[...s.roles.get('paint')],glass=[...s.roles.get('glass')],rear=[...s.roles.get('accent')],front=[...s.roles.get('light')];
 assert.ok(paints.every(m=>m.isMeshPhysicalMaterial&&m.clearcoat===1&&m.color.equals(new T.Color('#6a8971'))));
 assert.ok(glass.every(m=>m.isMeshPhysicalMaterial&&!m.color.equals(paints[0].color)&&!m.transparent&&m.transmission===0));
 assert.ok(front.every(m=>m.emissiveIntensity===1.25));assert.ok(rear.every(m=>m.emissiveIntensity===.5));
 let plates=0;d.traverse(o=>{if(!o.isMesh)return;
  if(o.material.name==='plate'){plates++;assert.equal(o.name,'Alta_plate');}
  if(o.material.name==='paint'){assert.ok(o.castShadow&&o.receiveShadow);}else assert.equal(o.castShadow,false);
  assert.equal(!!o.material.normalMap,false);
 });
 assert.equal(plates,1);
 const before=s.wheels.map(w=>w.quaternion.clone()),anchors=s.wheels.map(w=>w.getWorldPosition(new T.Vector3()));
 api.updateDetailedCar(f.car,{speed:0,steer:1,dt:0,brake:true});
 assert.ok(s.wheels.every((w,i)=>w.name.includes('front')?w.quaternion.angleTo(before[i])>.3:w.quaternion.angleTo(before[i])<1e-6));
 assert.ok(rear.every(m=>m.emissiveIntensity===2.4));
 api.updateDetailedCar(f.car,{speed:21,steer:0,dt:.075,brake:false});assert.ok(s.wheels.every((w,i)=>w.quaternion.angleTo(before[i])>.1));
 assert.ok(rear.every(m=>m.emissiveIntensity===.5));
 for(let i=0;i<30;i++)api.updateDetailedCar(f.car,{speed:20,steer:.7,dt:1/60,acceleration:-7,lateralAcceleration:4,suspensionActive:true});
 assert.ok(body.rotation.x>.015&&body.rotation.z<-.012);
 assert.ok(s.wheels.every((w,i)=>w.getWorldPosition(new T.Vector3()).distanceTo(anchors[i])<1e-6));
 api.updateDetailedCar(f.car,{suspensionActive:false});assert.equal(body.rotation.x,0);assert.equal(body.rotation.z,0);
 console.log('  Alta full width incl mirrors',size.x.toFixed(3),'height',size.y.toFixed(3),'length',size.z.toFixed(3),'ground',b.min.y.toFixed(4));
 let maxX=0,maxY=0;
 for(const [w,h] of [[1920,1080],[932,430],[390,844],[320,900]])for(const kph of [0,50,100,250]){
  const z=-120,x=0,heading=Math.atan(roadSlope(z)),cam=new T.PerspectiveCamera(60,w/h,.07,3800),rig=new CameraRig();
  f.car.position.set(x,roadY(z),z);f.car.rotation.set(roadPitch(z,heading),heading,roadRoll(z,heading),'YXZ');
  rig.update(cam,{x,z,heading,speed:kph/3.6,steer:0,lateralSpeed:0},{first:true,dt:1/60,mode:'chase',carHeight:dims[1],aspect:w/h});
  cam.updateMatrixWorld(true);f.scene.updateMatrixWorld(true);
  const point=new T.Vector3();
  d.traverse(o=>{if(o.isMesh){const a=o.geometry.attributes.position;for(let i=0;i<a.count;i++){
   const p=point.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld).project(cam);
   assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1,'Alta chase clipped '+w+'x'+h+' '+p.toArray());maxX=Math.max(maxX,Math.abs(p.x));maxY=Math.max(maxY,Math.abs(p.y));
  }}});
 }
 console.log('  Alta worst projected chase |x|/|y|',maxX.toFixed(3),maxY.toFixed(3));
});
await test('Alta V9 -> exact V8 compact -> legacy, independent cache, retry upgrades same hero classification and low downgrade',async()=>{
 const api=await load(),f=make('suv'),gt=make('gt');failures.add(suvCandidate);
 assert.equal(await api.requestDetailedCar(f.car,'suv',{quality:'high'}),true);assert.equal(api.detailedCarStatus(f.car).active,'hero');assert.equal(api.detailedCarStatus(f.car).assetKey,'suv-alta-original');
 assert.match(api.detailedCarStatus(f.car).heroError,/suv-alta-v9.*unavailable/);
 assert.equal(n(suvCandidate),1);assert.equal(n(suvFallback),1);assert.equal(n(suvLegacy),0);assert.equal(n(candidate),0);assert.equal(n(legacy),0);
 const old=detail(f.car),oldMat=[...stats(old).roles.get('paint')][0];let disposed=0;oldMat.addEventListener('dispose',()=>disposed++);
 assert.equal(await api.requestDetailedCar(f.car,'suv',{quality:'high'}),true);assert.equal(n(suvCandidate),1);
 assert.equal(await api.requestDetailedCar(gt.car,'gt',{quality:'high'}),true);assert.equal(api.detailedCarStatus(gt.car).active,'hero');
 assert.equal(n(candidate),1);assert.equal(n(suvCandidate),1);
 failures.delete(suvCandidate);assert.equal(await api.requestDetailedCar(f.car,'suv',{quality:'high',retryHero:true}),true);
 const current=detail(f.car);assert.notEqual(old,current);assert.equal(old.parent,null);assert.equal(disposed,1);
 assert.equal(api.detailedCarStatus(f.car).active,'hero');assert.equal(api.detailedCarStatus(f.car).assetKey,'suv-alta-v9');assert.equal(n(suvCandidate),2);assert.equal(n(suvFallback),1);assert.equal(n(suvLegacy),0);
 assert.equal(await api.requestDetailedCar(f.car,'suv',{quality:'performance'}),false);assert.equal(current.parent,null);assert.ok(exactOriginals(f));
 assert.equal(await api.requestDetailedCar(f.car,'suv',{quality:'low',garage:true}),true);assert.equal(n(suvCandidate),2);assert.equal(n(suvFallback),1);
 assert.equal(await api.requestDetailedCar(f.car,'suv',{quality:'high',heroQuality:'low'}),true);assert.equal(api.detailedCarStatus(f.car).active,'legacy');assert.equal(n(suvLegacy),1);assert.equal(n(suvCandidate),2);
 assert.equal(api.detailedCarStatus(gt.car).active,'hero');
});
await test('both approved Alta files missing or tampered: same-type legacy HD then procedural, failures cached independently',async()=>{
 const api=await load(),f=make('suv');failures.add(suvCandidate);failures.add(suvFallback);
 assert.equal(await api.requestDetailedCar(f.car,'suv',{quality:'high'}),true);assert.equal(api.detailedCarStatus(f.car).active,'legacy');
 assert.match(api.detailedCarStatus(f.car).heroError,/suv-alta-v9.*unavailable.*suv-alta-original.*unavailable/);
 assert.equal(n(suvCandidate),1);assert.equal(n(suvFallback),1);assert.equal(n(suvLegacy),1);
 const api2=await load(),g=make('suv');failures.add(suvCandidate);failures.add(suvFallback);failures.add(suvLegacy);
 assert.equal(await api2.requestDetailedCar(g.car,'suv',{quality:'high'}),false);assert.ok(exactOriginals(g));assert.equal(detail(g.car),undefined);
 const api3=await load(),h=make('suv');suvTamper=true;fallbackTamper=true;
 assert.equal(await api3.requestDetailedCar(h.car,'suv',{quality:'high'}),true);assert.equal(api3.detailedCarStatus(h.car).active,'legacy');
 assert.match(api3.detailedCarStatus(h.car).heroError,/suv-alta-v9.*SHA-256 mismatch.*suv-alta-original.*SHA-256 mismatch/);
 assert.equal(n(suvCandidate),1);assert.equal(n(suvFallback),1);assert.equal(n(suvLegacy),1);assert.equal(decodes,0);
});
await test('V9 full width rear signature is one accent draw and brake changes the entire strip; explicit drift wheelSteer preserved',async()=>{
 const api=await load(),f=make('suv');const alta=readFileSync(path.join(target,suvCandidate));
 const source=await new GLTFLoader().parseAsync(buf(alta),'');source.scene.updateMatrixWorld(true);
 const accent=source.scene.getObjectByName('Alta_accent');assert.ok(accent?.isMesh);assert.equal(accent.material.name,'accent');
 assert.equal(Array.isArray(accent.material),false);assert.equal(accent.geometry.groups.length,0);
 let hit=0;const ray=new T.Raycaster(),headings=[[-.76,.932],[-.53,.933],[-.25,.926],[0,.925],[.25,.926],[.53,.933],[.76,.932]];
 for(let i=0;i<=120;i++){
  const x=-.72+1.44*i/120;let j=0;while(j<headings.length-2&&x>headings[j+1][0])j++;
  const [a,b]=headings[j],[c,d]=headings[j+1],y=b+(d-b)*(x-a)/(c-a);
  ray.set(new T.Vector3(x,y,-5),new T.Vector3(0,0,1));
  const h=ray.intersectObject(source.scene,true)[0];if(h?.object.name==='Alta_accent')hit++;
 }
 assert.equal(hit,121,'continuous rear-facing signature obstructed');console.log('  V9 full rear signature visible in',hit,'/121 independently sampled rear rays');
 assert.equal(await api.requestDetailedCar(f.car,'suv',{quality:'high'}),true);
 const d=detail(f.car),s=stats(d),tail=d.getObjectByName('Alta_accent');
 assert.equal(s.roles.get('accent').size,1);assert.equal(s.roles.get('accent').has(tail.material),true);
 assert.equal(tail.material.emissiveIntensity,.5);api.updateDetailedCar(f.car,{brake:true});assert.equal(tail.material.emissiveIntensity,2.4);
 api.updateDetailedCar(f.car,{brake:false});assert.equal(tail.material.emissiveIntensity,.5);
 const anchors=s.wheels.map(w=>w.getWorldPosition(new T.Vector3()));
 api.updateDetailedCar(f.car,{speed:0,steer:-1,wheelSteer:.55,dt:0});
 for(const w of s.wheels){
  const q=new T.Vector3(0,0,1).applyQuaternion(w.quaternion);
  if(w.name.includes('front'))assert.ok(Math.abs(q.x+Math.sin(.55))<1e-6);
  else assert.ok(Math.abs(q.x)<1e-6);
 }
 api.updateDetailedCar(f.car,{speed:0,steer:1,wheelSteer:-1,dt:0});
 for(let i=0;i<s.wheels.length;i++){
  const w=s.wheels[i],q=new T.Vector3(0,0,1).applyQuaternion(w.quaternion);if(w.name.includes('front'))assert.ok(Math.abs(q.x-Math.sin(.55))<1e-6);else assert.ok(Math.abs(q.x)<1e-6);
  assert.ok(w.getWorldPosition(new T.Vector3()).distanceTo(anchors[i])<1e-6);
 }
 updateCarVisual(f.car,{speed:0,steer:-1,wheelSteer:.55,dt:0});assert.equal(f.car.userData.wheels[0].parent.rotation.y,-.55);
});
await test('Alta pending request canceled when car removed; cached approved source reused, no traffic or GT request',async()=>{
 const api=await load(),f=make('suv'),t=make('suv','#ff0',true);let release;gates.set(suvCandidate,new Promise(r=>release=r));
 const pending=api.requestDetailedCar(f.car,'suv',{quality:'high'}),duplicate=api.requestDetailedCar(f.car,'suv',{quality:'high'});
 assert.equal(n(suvCandidate),1);assert.equal(await api.requestDetailedCar(t.car,'suv',{quality:'high'}),false);
 f.scene.remove(f.car);api.disposeDetailedCar(f.car);release();gates.delete(suvCandidate);
 assert.equal(await pending,false);assert.equal(await duplicate,false);assert.equal(detail(f.car),undefined);assert.ok(exactOriginals(f));
 const g=make('suv');assert.equal(await api.requestDetailedCar(g.car,'suv',{quality:'high'}),true);assert.equal(n(suvCandidate),1);assert.equal(n(suvFallback),0);assert.equal(n(suvLegacy),0);assert.equal(n(candidate),0);
});
await test('Vela R Apex V10 uses exact, local, bounded original manifest and rejects mismatched identity/mesh counts',async()=>{
 const api=await load(),vela=readFileSync(path.join(target,apexCandidate)),credit=readFileSync(path.join(target,'VELA-V10-ATTRIBUTION.txt'),'utf8');
 assert.equal(vela.length,765736);assert.equal(hash(vela),'228475ccb860a207c4e704f9fae45fdb9bca9fa746b0eb2ef4c4ce441e038a3a');
 assert.match(credit,/Original project-created/);assert.ok(credit.includes(hash(vela))&&credit.includes(apexCandidate));
 const doc=api.validateHeroExteriorGlb(buf(vela),'apex');
 assert.equal(doc.meshes.length,20);assert.equal(doc.materials.length,9);assert.equal(doc.images?.length||0,0);assert.equal(doc.textures?.length||0,0);
 assert.deepEqual(doc.extensionsUsed,['KHR_materials_clearcoat']);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(vela),'gt'),/manifest mismatch/);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(vela),'suv'),/manifest mismatch/);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(vela),'apex','unknown'),/Unapproved/);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(readFileSync(path.join(target,apexLegacy))),'apex'),/manifest mismatch/);
 const changeDoc=edit=>{
  const b=Buffer.from(vela),size=b.readUInt32LE(12),json=JSON.parse(b.subarray(20,20+size).toString());
  delete json.asset.generator;edit(json);const text=Buffer.from(JSON.stringify(json));assert.ok(text.length<=size);
  b.fill(0x20,20,20+size);text.copy(b,20);return buf(b);
 };
 assert.throws(()=>api.validateHeroExteriorGlb(changeDoc(d=>{d.buffers[0].uri='https://invalid.example/0';}),'apex'),/External vehicle GLB resource/);
 assert.throws(()=>api.validateHeroExteriorGlb(changeDoc(d=>{d.accessors[d.meshes[0].primitives[0].indices].count+=3;}),'apex'),/topology manifest/);
 assert.throws(()=>api.validateHeroExteriorGlb(changeDoc(d=>{d.nodes.find(n=>n.name==='wheel-front-left').name='other';}),'apex'),/topology manifest/);
});
await test('Actual Vela High: exact material/plate/lighting/suspension roles, geometry, wheel anchors and unchanged collision dimensions',async()=>{
 const api=await load(),f=make('apex','#d89027');
 const dims=[f.car.userData.width,f.car.userData.height,f.car.userData.length];
 assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high',heroQuality:'high'}),true,JSON.stringify(api.detailedCarStatus(f.car)));
 const d=detail(f.car),s=stats(d),state=api.detailedCarStatus(f.car);
 assert.equal(state.active,'hero');assert.equal(state.assetKey,'apex-vela-v10');assert.equal(s.tris,35494);assert.equal(s.draws,20);
 assert.equal(n(apexCandidate),1);assert.equal(n(apexLegacy),0);assert.equal(n(candidate),0);assert.equal(n(suvCandidate),0);assert.equal(decodes,0);
 assert.equal(s.wheels.length,4);const body=d.getObjectByName('coastline-body-suspension'),host=d.getObjectByName('Vela_Original_V10');
 assert.ok(body&&host);assert.equal(body.children.length,8);assert.ok(s.wheels.every(w=>w.parent===host&&w.children.length===3));
 const expected={'wheel-front-left':[-.833,.345,1.34],'wheel-front-right':[.833,.345,1.34],'wheel-rear-left':[-.848,.345,-1.34],'wheel-rear-right':[.848,.345,-1.34]};
 for(const w of s.wheels){assert.ok(w.position.toArray().every((n,i)=>Math.abs(n-expected[w.name][i])<.00001));assert.deepEqual(w.children.map(c=>c.material.name).sort(),['brake','metal','rubber']);}
 const b=new T.Box3().setFromObject(d,true),size=b.getSize(new T.Vector3());
 assert.ok(Math.abs(b.min.y)<.01);assert.ok(Math.abs(size.y-dims[1])<.01);assert.ok(Math.abs(size.z-dims[2])<.02);assert.ok(size.x>dims[0]&&size.x<dims[0]+.12);
 assert.ok(Math.abs(d.scale.x*2.082061290740967-dims[0])<1e-7);
 assert.deepEqual([f.car.userData.width,f.car.userData.height,f.car.userData.length],dims);assert.equal(d.rotation.y,Math.PI);
 const paint=d.getObjectByName('Vela_paint'),glass=d.getObjectByName('Vela_glass'),tail=d.getObjectByName('Vela_accent'),front=d.getObjectByName('Vela_light'),plate=d.getObjectByName('Vela_plate');
 assert.ok(paint.material.isMeshPhysicalMaterial&&paint.material.clearcoat===1&&paint.material.color.equals(new T.Color('#d89027')));
 assert.ok(glass.material.isMeshPhysicalMaterial&&!glass.material.transparent&&glass.material.transmission===0);
 assert.equal(front.material.emissiveIntensity,1.25);assert.equal(tail.material.emissiveIntensity,.5);
 assert.equal(plate.material.name,'plate');assert.equal(s.roles.get('plate').size,1);assert.equal(s.roles.get('vent').size,1);
 d.traverse(o=>{if(o.isMesh){assert.equal(!!o.material.normalMap,false);assert.equal(o.castShadow,o===paint);for(const a of Object.values(o.geometry.attributes))for(const n of a.array)assert.ok(Number.isFinite(n));}});
 const before=s.wheels.map(w=>w.quaternion.clone()),anchors=s.wheels.map(w=>w.getWorldPosition(new T.Vector3()));
 api.updateDetailedCar(f.car,{speed:0,steer:-1,wheelSteer:.5,dt:0,brake:true});
 assert.equal(tail.material.emissiveIntensity,2.4);
 for(let i=0;i<s.wheels.length;i++){const w=s.wheels[i];assert.ok(w.name.includes('front')?w.quaternion.angleTo(before[i])>.49:w.quaternion.angleTo(before[i])<1e-6);}
 api.updateDetailedCar(f.car,{speed:22,steer:0,dt:.08,brake:false});
 assert.equal(tail.material.emissiveIntensity,.5);assert.ok(s.wheels.every((w,i)=>w.quaternion.angleTo(before[i])>.1));
 for(let i=0;i<30;i++)api.updateDetailedCar(f.car,{speed:21,wheelSteer:-.4,dt:1/60,acceleration:-7,lateralAcceleration:4,suspensionActive:true});
 assert.ok(body.rotation.x>.010&&body.rotation.x<=.022&&body.rotation.z<-.008&&body.rotation.z>=-.030);
 assert.ok(s.wheels.every((w,i)=>w.getWorldPosition(new T.Vector3()).distanceTo(anchors[i])<1e-6));
 api.updateDetailedCar(f.car,{suspensionActive:false});assert.equal(body.rotation.x,0);assert.equal(body.rotation.z,0);
 console.log('  Vela full width with mirrors',size.x.toFixed(3),'height',size.y.toFixed(3),'length',size.z.toFixed(3),'ground',b.min.y.toFixed(4));
 // Real game chase camera calibrated on every actual vertex at all four viewport shapes.
 let maxX=0,maxY=0;
 for(const [w,h] of [[1920,1080],[932,430],[390,844],[320,900]])for(const kph of [0,50,100,250]){
  const x=0,z=-120,heading=Math.atan(roadSlope(z)),cam=new T.PerspectiveCamera(60,w/h,.07,3800),rig=new CameraRig();
  f.car.position.set(x,roadY(z),z);f.car.rotation.set(roadPitch(z,heading),heading,roadRoll(z,heading),'YXZ');
  rig.update(cam,{x,z,heading,speed:kph/3.6,steer:0,lateralSpeed:0},{first:true,dt:1/60,mode:'chase',carHeight:dims[1],aspect:w/h});cam.updateMatrixWorld(true);f.scene.updateMatrixWorld(true);
  const point=new T.Vector3();d.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position;for(let i=0;i<a.count;i++){
   const p=point.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld).project(cam);
   assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1,'Vela chase cropped '+w+'x'+h+' @ '+kph+' '+p.toArray());maxX=Math.max(maxX,Math.abs(p.x));maxY=Math.max(maxY,Math.abs(p.y));
  }});
 }
 console.log('  Vela worst projected chase |x|/|y|',maxX.toFixed(3),maxY.toFixed(3));
});
await test('Vela lazy gate: no Low/Performance/Compat/traffic loads, actual adaptive Low mounts only legacy, garage upgrades and caches',async()=>{
 const api=await load(),f=make('apex'),traffic=make('apex','#ff0',true);
 for(const quality of ['low','performance','compat']){
  assert.equal(await api.requestDetailedCar(f.car,'apex',{quality}),false);
  assert.equal(await api.requestDetailedCar(traffic.car,'apex',{quality:'high'}),false);
  assert.equal(await api.requestDetailedCar(traffic.car,'apex',{quality:'low',garage:true}),false);
 }
 assert.equal(fetches.size,0);
 assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high',heroQuality:'low'}),true);assert.equal(api.detailedCarStatus(f.car).active,'legacy');assert.equal(n(apexLegacy),1);assert.equal(n(apexCandidate),0);
 const first=detail(f.car);assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'low',heroQuality:'low',garage:true}),true);assert.equal(api.detailedCarStatus(f.car).active,'hero');assert.equal(first.parent,null);
 assert.equal(n(apexCandidate),1);const hero=detail(f.car),paint=hero.getObjectByName('Vela_paint');let disposed=0;paint.material.addEventListener('dispose',()=>disposed++);
 assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'performance'}),false);assert.equal(hero.parent,null);assert.equal(disposed,1);assert.ok(exactOriginals(f));
 assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high'}),true);assert.equal(n(apexCandidate),1);assert.equal(n(apexLegacy),1);
 const other=make('apex','#66ddcc');assert.equal(await api.requestDetailedCar(other.car,'apex',{quality:'high'}),true);assert.notEqual(detail(other.car).getObjectByName('Vela_paint').material,detail(f.car).getObjectByName('Vela_paint').material);assert.equal(n(apexCandidate),1);
 assert.equal(await api.requestDetailedCar(other.car,'apex',{quality:'high',heroQuality:'low'}),true);assert.equal(api.detailedCarStatus(other.car).active,'legacy');
 const gt=make('gt'),suv=make('suv');
 assert.equal(await api.requestDetailedCar(gt.car,'gt',{quality:'high'}),true);assert.equal(api.detailedCarStatus(gt.car).assetKey,'gt-concept');
 assert.equal(await api.requestDetailedCar(suv.car,'suv',{quality:'high'}),true);assert.equal(api.detailedCarStatus(suv.car).assetKey,'suv-alta-v9');
 assert.equal(n(candidate),1);assert.equal(n(suvCandidate),1);assert.equal(n(suvFallback),0);assert.equal(n(apexCandidate),1);assert.equal(n(apexLegacy),1);
 api.disposeDetailedCar(f.car);assert.ok(exactOriginals(f));assert.equal(detail(f.car),undefined);
});
await test('Missing, same-size tampered, and oversized Vela bytes: cached failure, exact legacy or procedural, explicit retry only',async()=>{
 let api=await load(),f=make('apex');failures.add(apexCandidate);
 assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high'}),true);assert.equal(api.detailedCarStatus(f.car).active,'legacy');assert.match(api.detailedCarStatus(f.car).heroError,/apex-vela-v10.*unavailable/);
 assert.equal(n(apexCandidate),1);assert.equal(n(apexLegacy),1);
 assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high'}),true);assert.equal(n(apexCandidate),1);
 failures.delete(apexCandidate);assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high',retryHero:true}),true);assert.equal(api.detailedCarStatus(f.car).assetKey,'apex-vela-v10');assert.equal(n(apexCandidate),2);
 api=await load();f=make('apex');apexTamper=true;
 assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high'}),true);assert.equal(api.detailedCarStatus(f.car).active,'legacy');assert.match(api.detailedCarStatus(f.car).heroError,/SHA-256 mismatch/);
 assert.equal(n(apexCandidate),1);assert.equal(n(apexLegacy),1);assert.equal(decodes,0);
 api=await load();f=make('apex');apexOversized=true;
 assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high'}),true);assert.match(api.detailedCarStatus(f.car).heroError,/byte budget/);assert.equal(api.detailedCarStatus(f.car).active,'legacy');assert.equal(canceledStreams,1);
 api=await load();f=make('apex');failures.add(apexCandidate);failures.add(apexLegacy);
 assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high'}),false);assert.ok(exactOriginals(f));assert.equal(detail(f.car),undefined);assert.equal(n(candidate),0);assert.equal(n(suvCandidate),0);
});
await test('Vela late high request never replaces removed car, adaptive Low or disabled detail; cached source reusable',async()=>{
 const api=await load(),f=make('apex');let release;gates.set(apexCandidate,new Promise(r=>release=r));
 const pending=api.requestDetailedCar(f.car,'apex',{quality:'high'}),dup=api.requestDetailedCar(f.car,'apex',{quality:'high'});
 assert.equal(n(apexCandidate),1);assert.ok(exactOriginals(f));
 assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high',heroQuality:'low'}),true);
 assert.equal(api.detailedCarStatus(f.car).active,'legacy');release();gates.delete(apexCandidate);
 assert.equal(await pending,false);assert.equal(await dup,false);assert.equal(api.detailedCarStatus(f.car).active,'legacy');
 const old=detail(f.car);assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high'}),true);assert.equal(old.parent,null);assert.equal(n(apexCandidate),1);
 const api2=await load(),g=make('apex');let release2;gates.set(apexCandidate,new Promise(r=>release2=r));
 const stale=api2.requestDetailedCar(g.car,'apex',{quality:'high'});g.scene.remove(g.car);api2.disposeDetailedCar(g.car);release2();gates.delete(apexCandidate);
 assert.equal(await stale,false);assert.ok(exactOriginals(g));assert.equal(detail(g.car),undefined);assert.equal(n(apexLegacy),0);
 const again=make('apex');assert.equal(await api2.requestDetailedCar(again.car,'apex',{quality:'high'}),true);assert.equal(api2.detailedCarStatus(again.car).assetKey,'apex-vela-v10');assert.equal(n(apexCandidate),1);
});
await test('Vela valid hash but altered parsed body map is rejected and geometry disposed before same-type fallback',async()=>{
 const api=await load(),f=make('apex'),original=GLTFLoader.prototype.parseAsync;let disposed=0;
 GLTFLoader.prototype.parseAsync=async function(...args){
  const parsed=await original.apply(this,args);const vent=parsed.scene.getObjectByName('Vela_vent');
  if(vent){vent.name='Unexpected_vent';const geos=new Set();parsed.scene.traverse(o=>{if(o.isMesh)geos.add(o.geometry);});for(const g of geos)g.addEventListener('dispose',()=>disposed++);}
  return parsed;
 };
 try{
  assert.equal(await api.requestDetailedCar(f.car,'apex',{quality:'high'}),true);
  assert.match(api.detailedCarStatus(f.car).heroError,/body material map invalid/);assert.equal(api.detailedCarStatus(f.car).active,'legacy');assert.equal(disposed,20);assert.equal(n(apexLegacy),1);
 }finally{GLTFLoader.prototype.parseAsync=original;}
});
await test('Linea V11: reviewed hash, license chain, bounded local GLB; wrong identities/modified hierarchy rejected',async()=>{
 const api=await load(),raw=readFileSync(path.join(target,sedanCandidate)),old=readFileSync(path.join(target,sedanLegacy)),credit=readFileSync(path.join(target,'LINEA-V11-ATTRIBUTION.txt'),'utf8');
 assert.equal(hash(old),'4e110f8fc8bb4ef270d08b33524349020b727b129ca94858d5030e7a75bdebaa');
 assert.equal(raw.length,1375412);assert.equal(hash(raw),'1958c570c69a35207256d563291da499eb5107a8b680d0932117dc78e45bc061');
 const doc=api.validateHeroExteriorGlb(buf(raw),'sedan','sedan-linea-v11');
 for(const text of [sedanCandidate,hash(raw),'Sport Sedan by vinish.dev','https://vinish.dev/free-3d-models/realistic-cars','CC BY 4.0','https://creativecommons.org/licenses/by/4.0/','Modified for Coastline'])assert.ok(credit.includes(text),'missing public credit: '+text);
 assert.match(doc.asset.copyright,/vinish.dev, CC BY 4.0; modified for Coastline/);
 assert.equal(doc.meshes.length,24);assert.equal(doc.materials.length,13);assert.equal(doc.images?.length||0,0);assert.equal(doc.textures?.length||0,0);assert.deepEqual(doc.extensionsUsed,['KHR_materials_clearcoat']);
 for(const wrong of ['gt','apex','suv'])assert.throws(()=>api.validateHeroExteriorGlb(buf(raw),wrong),/manifest mismatch/);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(old),'sedan'),/manifest mismatch/);
 assert.throws(()=>api.validateHeroExteriorGlb(buf(raw),'sedan','sedan-unreviewed'),/Unapproved/);
 const mutate=edit=>{const b=Buffer.from(raw),k=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+k).toString());delete j.asset.copyright;edit(j);const t=Buffer.from(JSON.stringify(j));assert.ok(t.length<=k);b.fill(32,20,20+k);t.copy(b,20);return buf(b);};
 assert.throws(()=>api.validateHeroExteriorGlb(mutate(j=>{j.buffers[0].uri='external.glb';}),'sedan'),/External vehicle GLB resource/);
 assert.throws(()=>api.validateHeroExteriorGlb(mutate(j=>{j.accessors[j.meshes[0].primitives[0].indices].count+=3;}),'sedan'),/topology manifest/);
 assert.throws(()=>api.validateHeroExteriorGlb(mutate(j=>{j.nodes.find(n=>n.name==='wheel-front-left').name='bad';}),'sedan'),/topology manifest/);
});
await test('Actual Linea High: body fitted to existing footprint, paint, glass and authored plates, independent brake hardware and wheel motion',async()=>{
 const api=await load(),f=make('sedan','#bc412a'),c=f.car,dims=[c.userData.width,c.userData.height,c.userData.length];
 assert.equal(await api.requestDetailedCar(c,'sedan',{quality:'high'}),true,JSON.stringify(api.detailedCarStatus(c)));
 const st=api.detailedCarStatus(c),d=detail(c),s=stats(d);
 assert.deepEqual([st.active,st.assetKey,s.tris,s.draws],['hero','sedan-linea-v11',44006,24]);assert.deepEqual([...fetches],[[sedanCandidate,1]]);assert.equal(decodes,0);
 const body=d.getObjectByName('coastline-body-suspension'),host=d.getObjectByName('Linea_Vinish_V11');assert.ok(host&&body);
 assert.equal(body.children.length,10);assert.deepEqual(host.children.filter(n=>n.isMesh).map(n=>n.name).sort(),['Linea_brake','Linea_caliper']);
 const roles=['accent','brake','caliper','dark-red','dark-trim','glass','indicator','light','metal','paint','plate','rim','rubber'];
 assert.deepEqual([...s.roles.keys()].sort(),roles);
 assert.equal(s.wheels.length,4);for(const w of s.wheels){
  assert.equal(w.parent,host);assert.deepEqual(w.children.map(p=>p.material.name).sort(),['brake','rim','rubber']);
  const xyz=[w.name.endsWith('left')?-.8:.8,.345,w.name.includes('front')?1.43:-1.43];
  assert.ok(w.position.toArray().every((v,i)=>Math.abs(v-xyz[i])<1e-6));
 }
 const expectedWidth=2.103759527206421*dims[0]/1.9213945865631104,box=new T.Box3().setFromObject(d,true),size=box.getSize(new T.Vector3());
 assert.ok(Math.abs(box.min.y)<.001&&Math.abs(size.x-expectedWidth)<.001&&Math.abs(size.y-dims[1])<.001&&Math.abs(size.z-dims[2])<.001);
 assert.ok(Math.abs(d.scale.x*1.9213945865631104-dims[0])<1e-7);assert.deepEqual([c.userData.width,c.userData.height,c.userData.length],dims);
 const node=name=>d.getObjectByName('Linea_'+name),tail=node('accent').material,lamp=node('light').material,indicator=node('indicator').material,baseIndicator=indicator.emissiveIntensity;
 assert.ok(node('glass').material.isMeshPhysicalMaterial&&!node('glass').material.transparent);
 assert.ok(node('paint').material.color.equals(new T.Color('#bc412a'))&&node('paint').material.clearcoat===1);
 assert.equal(node('plate').parent,body);assert.equal(lamp.emissiveIntensity,1.25);assert.equal(tail.emissiveIntensity,.5);
 d.traverse(o=>{if(o.isMesh){for(const a of Object.values(o.geometry.attributes))for(const n of a.array)assert.ok(Number.isFinite(n));assert.equal(!!o.material.normalMap,false);}});
 const pivots=s.wheels.map(w=>w.getWorldPosition(new T.Vector3())),rest=s.wheels.map(w=>w.quaternion.clone());
 const fixed=['caliper','brake'].map(role=>[node(role),node(role).getWorldPosition(new T.Vector3()),node(role).getWorldQuaternion(new T.Quaternion())]);
 api.updateDetailedCar(c,{wheelSteer:.49,dt:0,brake:true});
 for(let i=0;i<4;i++)assert.ok(s.wheels[i].name.includes('front')?s.wheels[i].quaternion.angleTo(rest[i])>.48:s.wheels[i].quaternion.angleTo(rest[i])<1e-6);
 assert.equal(tail.emissiveIntensity,2.4);assert.equal(lamp.emissiveIntensity,1.25);assert.equal(indicator.emissiveIntensity,baseIndicator);
 for(let i=0;i<17;i++)api.updateDetailedCar(c,{speed:23,wheelSteer:-.34,dt:1/60,brake:false,acceleration:-7,lateralAcceleration:4,suspensionActive:true});
 assert.ok(body.rotation.x>.01&&body.rotation.z<-.01);
 for(let i=0;i<4;i++){const w=s.wheels[i];assert.ok(w.getWorldPosition(new T.Vector3()).distanceTo(pivots[i])<1e-6);assert.ok(w.quaternion.angleTo(rest[i])>.05);}
 for(const [n,at,q] of fixed){assert.equal(n.parent,host);assert.ok(n.getWorldPosition(new T.Vector3()).distanceTo(at)<1e-6);assert.ok(n.getWorldQuaternion(new T.Quaternion()).angleTo(q)<1e-6);}
 assert.equal(tail.emissiveIntensity,.5);api.updateDetailedCar(c,{suspensionActive:false});assert.equal(body.rotation.x,0);assert.equal(body.rotation.z,0);
 console.log('  Linea measured width including mirrors',size.x.toFixed(3),'x',size.y.toFixed(3),'x',size.z.toFixed(3),'m; ground',box.min.y.toFixed(4),'m');
});
await test('Linea quality and lifetime: traffic/Low make zero requests; garage, Auto downgrade, shared source and instance-only paint/lamps',async()=>{
 const api=await load(),f=make('sedan','#0576bd'),g=make('sedan','#556633'),traffic=make('sedan','#555555',true);
 for(const q of ['low','compat','performance']){assert.equal(await api.requestDetailedCar(f.car,'sedan',{quality:q}),false);assert.equal(await api.requestDetailedCar(traffic.car,'sedan',{quality:q,garage:true}),false);}
 assert.equal(await api.requestDetailedCar(traffic.car,'sedan',{quality:'high'}),false);assert.equal(fetches.size,0);
 assert.equal(await api.requestDetailedCar(f.car,'sedan',{quality:'low',heroQuality:'low',garage:true}),true);
 assert.equal(await api.requestDetailedCar(g.car,'sedan',{quality:'high'}),true);assert.equal(n(sedanCandidate),1);
 const a=detail(f.car),b=detail(g.car),paint=a.getObjectByName('Linea_paint'),other=b.getObjectByName('Linea_paint');
 assert.notEqual(paint.material,other.material);assert.equal(paint.geometry,other.geometry);assert.ok(!paint.material.color.equals(other.material.color));
 api.updateDetailedCar(f.car,{brake:true});assert.equal(a.getObjectByName('Linea_accent').material.emissiveIntensity,2.4);assert.equal(b.getObjectByName('Linea_accent').material.emissiveIntensity,.5);
 let freed=0;paint.material.addEventListener('dispose',()=>freed++);
 assert.equal(await api.requestDetailedCar(f.car,'sedan',{quality:'high',heroQuality:'low'}),true);assert.equal(freed,1);assert.equal(a.parent,null);assert.equal(api.detailedCarStatus(f.car).active,'legacy');
 api.disposeDetailedCar(f.car);api.disposeDetailedCar(g.car);assert.ok(exactOriginals(f)&&exactOriginals(g));
});
await test('Linea unavailable/tampered/oversize: same-type legacy then procedural, cached failure, retry, no unrelated car loads',async()=>{
 for(const failure of ['404','sha','budget','both']){
  const api=await load(),f=make('sedan');
  if(failure==='404'||failure==='both')failures.add(sedanCandidate);
  if(failure==='both')failures.add(sedanLegacy);if(failure==='sha')sedanTamper=true;if(failure==='budget')sedanOversized=true;
  assert.equal(await api.requestDetailedCar(f.car,'sedan',{quality:'high'}),failure!=='both');
  const st=api.detailedCarStatus(f.car);assert.match(st.heroError,failure==='sha'?/SHA-256 mismatch/:failure==='budget'?/byte budget/:/unavailable/);
  assert.equal(st.active,failure==='both'?'procedural':'legacy');assert.equal(n(sedanCandidate),1);assert.equal(n(sedanLegacy),1);assert.equal(fetches.size,2);assert.equal(decodes,0);
  if(failure==='budget')assert.equal(canceledStreams,1);
  if(failure==='both')assert.ok(exactOriginals(f));
  if(failure==='404'){failures.delete(sedanCandidate);assert.equal(await api.requestDetailedCar(f.car,'sedan',{quality:'high'}),true);assert.equal(n(sedanCandidate),1);assert.equal(await api.requestDetailedCar(f.car,'sedan',{quality:'high',retryHero:true}),true);assert.equal(api.detailedCarStatus(f.car).assetKey,'sedan-linea-v11');assert.equal(n(sedanCandidate),2);}
 }
});
await test('Linea pending High never replaces newer Low or car disposal, but exact source remains reusable',async()=>{
 for(const mode of ['low','disposed']){
  const api=await load(),f=make('sedan');let release;gates.set(sedanCandidate,new Promise(r=>release=r));
  const a=api.requestDetailedCar(f.car,'sedan',{quality:'high'}),b=api.requestDetailedCar(f.car,'sedan',{quality:'high'});
  assert.equal(n(sedanCandidate),1);
  if(mode==='low')assert.equal(await api.requestDetailedCar(f.car,'sedan',{quality:'low'}),false);
  else{f.scene.remove(f.car);api.disposeDetailedCar(f.car);}
  release();gates.delete(sedanCandidate);assert.equal(await a,false);assert.equal(await b,false);assert.ok(exactOriginals(f));assert.equal(detail(f.car),undefined);
  const other=make('sedan');assert.equal(await api.requestDetailedCar(other.car,'sedan',{quality:'high'}),true);assert.equal(api.detailedCarStatus(other.car).assetKey,'sedan-linea-v11');assert.equal(n(sedanCandidate),1);
 }
});
await test('Linea parsed role corruption fails closed and all rejected geometry disposed before fallback',async()=>{
 for(const mode of ['body','wheel']){
  const api=await load(),f=make('sedan'),orig=GLTFLoader.prototype.parseAsync;let disposals=0,expected=0;
  GLTFLoader.prototype.parseAsync=async function(...args){const p=await orig.apply(this,args),host=p.scene.getObjectByName('Linea_Vinish_V11');if(host){
   const gs=new Set();host.traverse(n=>{if(n.isMesh)gs.add(n.geometry);});expected=gs.size;for(const g of gs)g.addEventListener('dispose',()=>disposals++);
   if(mode==='body')host.getObjectByName('Linea_caliper').name='bad-caliper';
   else host.getObjectByName('wheel-front-left').position.x+=.05;
  }return p;};
  try{assert.equal(await api.requestDetailedCar(f.car,'sedan',{quality:'high'}),true);
   const s=api.detailedCarStatus(f.car);assert.equal(s.active,'legacy');assert.match(s.heroError,mode==='body'?/body material map invalid/:/wheel hierarchy invalid/);assert.ok(expected>0);assert.equal(disposals,expected);assert.equal(n(sedanLegacy),1);
  }finally{GLTFLoader.prototype.parseAsync=orig;}
 }
});

await test('optional garage portrait distance guard: four approved exteriors and four legacy cars fit actual geometry',async()=>{
 const api=await load(),dimensions=[[1920,1080],[932,430],[430,932],[390,844],[320,900]];
 function frame(f,d,w,h,guard) {
  const z=-120,x=0,y=roadY(z),heading=Math.atan(roadSlope(z)),cam=new T.PerspectiveCamera(w<h?64:53,w/h,.07,3800);
  cam.setViewOffset(w,h,w>=h?w*.14:0,w<h?h*.19:0,w,h);
  f.car.position.set(x,y,z);f.car.rotation.set(roadPitch(z,heading),heading,roadRoll(z,heading),'YXZ');
  const fwd=new T.Vector3(-Math.sin(heading),0,-Math.cos(heading)),right=new T.Vector3(Math.cos(heading),0,-Math.sin(heading));
  const range=guard?Math.max(1,.54/Math.max(.32,cam.aspect)):1;
  cam.position.set(x,y,z).addScaledVector(fwd,5.7*range).addScaledVector(right,-4.6*range);
  cam.position.y=roadY(cam.position.z)+2.6;cam.lookAt(x,y+.78,z);
  cam.updateMatrixWorld(true);f.scene.updateMatrixWorld(true);
  let maxX=0,maxY=0;const point=new T.Vector3();
  d.traverse(o=>{if(o.isMesh){const a=o.geometry.attributes.position;for(let i=0;i<a.count;i++){
   const p=point.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld).project(cam);
   assert.ok(Math.abs(p.z)<1);maxX=Math.max(maxX,Math.abs(p.x));maxY=Math.max(maxY,Math.abs(p.y));
  }}});
  return [maxX,maxY];
 }
 let oldWorst=0,newWorst=0,newY=0;
 for(const [id,hero] of [['gt',true],['suv',true],['apex',true],['sedan',true],['gt',false],['apex',false],['sedan',false],['suv',false]]){
  const f=make(id);assert.equal(await api.requestDetailedCar(f.car,id,{quality:'high',heroQuality:hero?'high':'low'}),true);
  const d=detail(f.car);assert.equal(api.detailedCarStatus(f.car).active,hero?'hero':'legacy');
  for(const [w,h] of dimensions){
   const a=frame(f,d,w,h,false),b=frame(f,d,w,h,true);oldWorst=Math.max(oldWorst,a[0]);newWorst=Math.max(newWorst,b[0]);newY=Math.max(newY,b[1]);
   assert.ok(b[0]<1&&b[1]<1,'guarded garage cropped '+id+' '+hero+' '+w+'x'+h+' '+b);
  }
 }
 console.log('  current worst garage |x|='+oldWorst.toFixed(3)+'; proposed guard |x|='+newWorst.toFixed(3)+' |y|='+newY.toFixed(3));
});
console.log(passed+' focused integration cases passed, actual GLTFLoader; Node mocked pixel decoding by inspecting genuine embedded PNG bytes. No GPU/mobile FPS claim.');
