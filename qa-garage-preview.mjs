import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import { createHash } from 'node:crypto';
import {createCar} from './docs/cars.js';
import * as T from './docs/vendor/three.module.js';
import {presentGaragePreview,garagePreviewText} from './docs/garage-preview.js';

const expectedAssets = new Map([
 ['alta-original-v9.glb','ada7d50f8c8bd24ca48abd41f2da2ef5b0971cc666aa5bfcb9cd4a0bfeae8327'],
 ['alta-original-v7-compact.glb','8c63368dd50c25e533383af05246ddef4b5a15b5e6a48c697d95203c79180305'],
 ['vela-original-v10.glb','228475ccb860a207c4e704f9fae45fdb9bca9fa746b0eb2ef4c4ce441e038a3a'],
 ['suv-hd.glb',null],
 ['sports-hd.glb',null],
 ['linea-sport-sedan-v11.glb','1958c570c69a35207256d563291da499eb5107a8b680d0932117dc78e45bc061'],
 ['sedan-hd.glb',null],
]);
const root = new URL('./docs/assets/cars/',import.meta.url);
const nativeFetch = globalThis.fetch;
globalThis.self=globalThis;
let fetches, gates, fails, imports=0;
globalThis.fetch=async input=>{
 const url=new URL(typeof input==='string'?input:input?.url||input?.href);
 if(url.protocol==='blob:'){assert.ok(url.href.startsWith('blob:nodedata:'));return nativeFetch(input);}
 assert.ok(url.href.startsWith(root.href),'unexpected external request');
 const file=url.pathname.split('/').pop();
 assert.ok(expectedAssets.has(file),'unexpected asset '+file);
 fetches.set(file,(fetches.get(file)||0)+1);
 if(gates.has(file))await gates.get(file).promise;
 if(fails.has(file))return new Response(null,{status:404});
 const bytes=readFileSync(fileURLToPath(url));
 const hash=expectedAssets.get(file);
 if(hash)assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
 return new Response(bytes,{headers:{'content-length':String(bytes.length)}});
};
function gate(file){
 let release;
 const promise=new Promise(r=>release=r);
 gates.set(file,{promise,release});
 return release;
}
async function main(){
 const newApi=async()=>{
  fetches=new Map();gates=new Map();fails=new Set();
  return import('./docs/realcars.js?test='+ ++imports);
 };
 const scene=new T.Scene();
 const select=(id)=>{
  const car=createCar(id,id==='suv'?'#6a8971':'#ffbf39');
  scene.add(car);
  return car;
 };
 function fixture(){
  let text='', writes=0;
  const label={get textContent(){return text},set textContent(v){text=v;writes++}};
  return {label,writes:()=>writes};
 }
 function visibleDetailMeshes(car){
  let count=0;
  for(const child of car.children){
   if(!child.name.startsWith('coastline-detailed-'))continue;
   child.traverseVisible(node=>{if(node.isMesh)count++;});
  }
  return count;
 }
 const options={quality:'high',heroQuality:'low',garage:true};
 let passed=0;
 const test=async(name,fn)=>{await fn();console.log('PASS',name);passed++};
 await test('garage cold Alta fallback visible; delayed real GLTF mounts without changing selection, movement or overlay',async()=>{
  const api=await newApi();
  const car=select('suv');
  const f=fixture();
  const release=gate('alta-original-v9.glb');
  const started=performance.now();
  const pending=api.requestDetailedCar(car,'suv',options);
  const sync=()=>presentGaragePreview(f.label,api.detailedCarStatus(car));
  sync();
  assert.equal(api.detailedCarStatus(car).active,'procedural');
  assert.equal(visibleDetailMeshes(car),0);
  assert.equal(f.label.textContent,'Loading detailed model…');
  assert.ok(api.detailedCarStatus(car).pending);
  assert.ok(car.children.some(n=>n.name==='paint'&&n.visible));
  sync();assert.equal(f.writes(),1,'repeat paused frames must not reannounce loading');
  const p=car.position.clone();
  release();assert.equal(await pending,true);
  api.updateDetailedCar(car,{speed:0,dt:0,suspensionActive:false});
  assert.ok(car.position.equals(p));
  assert.equal(api.detailedCarStatus(car).assetKey,'suv-alta-v9');
  assert.equal(visibleDetailMeshes(car),19);
  sync();assert.equal(f.label.textContent,'Detailed vehicle preview');
  assert.equal(f.writes(),2);sync();assert.equal(f.writes(),2);
  assert.equal(fetches.get('alta-original-v9.glb'),1);
  console.log('  isolated local SHA check + GLTF parse/mount after gate',Math.round(performance.now()-started),'ms');
  api.disposeDetailedCar(car);scene.remove(car);
  const again=select('suv');
  assert.equal(await api.requestDetailedCar(again,'suv',options),true);
  assert.equal(fetches.get('alta-original-v9.glb'),1,'warm selection should use shared verified source');
  api.disposeDetailedCar(again);scene.remove(again);
 });
 await test('rapid car switching while Alta pending: late Alta never replaces currently selected Vela or its label',async()=>{
  const api=await newApi(),f=fixture();
  let selected=select('suv');
  const old=selected,release=gate('alta-original-v9.glb');
  const oldRequest=api.requestDetailedCar(old,'suv',options);
  const sync=()=>presentGaragePreview(f.label,api.detailedCarStatus(selected));
  sync();assert.equal(f.label.textContent,'Loading detailed model…');
  api.disposeDetailedCar(old);scene.remove(old);
  selected=select('apex');
  const newRequest=api.requestDetailedCar(selected,'apex',options);
  sync();assert.equal(f.writes(),1);
  await newRequest;sync();assert.equal(f.label.textContent,'Detailed vehicle preview');
  assert.equal(api.detailedCarStatus(selected).assetKey,'apex-vela-v10');
  assert.equal(visibleDetailMeshes(selected),20);
  release();assert.equal(await oldRequest,false);sync();
  assert.equal(f.writes(),2);assert.equal(visibleDetailMeshes(old),0);
  assert.equal(api.detailedCarStatus(selected).assetKey,'apex-vela-v10');
  api.disposeDetailedCar(selected);scene.remove(selected);
 });
 await test('closing garage to adaptive Low during delayed request cannot leak a detailed model',async()=>{
  const api=await newApi(),car=select('suv'),release=gate('alta-original-v9.glb'),f=fixture();
  const req=api.requestDetailedCar(car,'suv',options);
  assert.equal(api.setDetailedCarVisible(car,false),false);
  release();assert.equal(await req,false);assert.equal(visibleDetailMeshes(car),0);
  assert.equal(await api.requestDetailedCar(car,'suv',options),true);
  presentGaragePreview(f.label,api.detailedCarStatus(car));
  assert.equal(f.label.textContent,'Detailed vehicle preview');
  assert.equal(fetches.get('alta-original-v9.glb'),1);api.disposeDetailedCar(car);scene.remove(car);
 });
 await test('preferred asset failure falls back to prior verified Alta; all detail failures show truthful basic label',async()=>{
  const api=await newApi(),f=fixture(),car=select('suv');
  fails.add('alta-original-v9.glb');
  assert.equal(await api.requestDetailedCar(car,'suv',options),true);
  presentGaragePreview(f.label,api.detailedCarStatus(car));
  assert.equal(api.detailedCarStatus(car).assetKey,'suv-alta-original');
  assert.equal(f.label.textContent,'Detailed vehicle preview');
  api.disposeDetailedCar(car);scene.remove(car);
  const api2=await newApi(),other=select('suv');
  for(const name of ['alta-original-v9.glb','alta-original-v7-compact.glb','suv-hd.glb'])fails.add(name);
  assert.equal(await api2.requestDetailedCar(other,'suv',options),false);
  presentGaragePreview(f.label,api2.detailedCarStatus(other));
  assert.equal(f.label.textContent,'Basic preview · detail unavailable');
  api2.disposeDetailedCar(other);scene.remove(other);
 });
 await test('legacy Linea and 2D use separate honest labels; repeated label sync does no DOM rewrite',async()=>{
  const api=await newApi(),f=fixture(),car=select('sedan');fails.add('linea-sport-sedan-v11.glb');
  assert.equal(await api.requestDetailedCar(car,'sedan',options),true);
  presentGaragePreview(f.label,api.detailedCarStatus(car));assert.equal(f.label.textContent,'Standard vehicle preview');
  presentGaragePreview(f.label,null,true);assert.equal(f.label.textContent,'2D vehicle preview');
  for(let i=0;i<10;i++)presentGaragePreview(f.label,null,true);
  assert.equal(f.writes(),2);
  assert.equal(garagePreviewText({pending:true},false),'Loading detailed model…');
  api.disposeDetailedCar(car);scene.remove(car);
 });
 console.log('Passed '+passed+' garage loader/status tests with real GLTFs');
}
try{await main()}finally{globalThis.fetch=nativeFetch}
