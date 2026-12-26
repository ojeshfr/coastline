// V138: traffic headlamps glow from the existing trim draw at night.
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {createCar,setTrafficVisualDistance,setTrafficHeadlamps,updateCarVisual} from './docs/cars.js';
import {Traffic} from './docs/traffic.js';

const types=['gt','apex','sedan','suv','van'];
const compile=material=>{
 const std=T.ShaderLib.standard,shader={uniforms:{},vertexShader:std.vertexShader,fragmentShader:std.fragmentShader};
 material.onBeforeCompile(shader);return shader;
};
const trim=car=>car.getObjectByName('trim');

// Shader hooks exist in the vendored renderer, and the uniform is shared.
const probe=createCar('sedan','#777777',{traffic:true}),lampMaterial=trim(probe).material,shader=compile(lampMaterial);
assert.match(shader.vertexShader,/vCoastLamp=coastLamp;/);
assert.match(shader.fragmentShader,/totalEmissiveRadiance\+=diffuseColor\.rgb\*/);
const level=shader.uniforms.coastLampLevel;

// Day is dark, night is full, day rain is partial, bad input is safe.
setTrafficHeadlamps({night:0,rain:0});assert.equal(level.value,0);
setTrafficHeadlamps({night:1,rain:0});assert.equal(level.value,1);
setTrafficHeadlamps({night:0,rain:1});assert.ok(level.value>0&&level.value<1);
setTrafficHeadlamps({night:NaN,rain:undefined});assert.equal(level.value,0);
const viaTraffic=new Traffic(new T.Scene(),'high');
viaTraffic.setAtmosphere({night:1,rain:1});assert.equal(level.value,1);
viaTraffic.setAtmosphere({night:0,rain:0});assert.equal(level.value,0);

// Masked triangles are on the nose only, on both sides, and unobstructed head-on.
function checkLamps(car,label){
 const mesh=trim(car),g=mesh.geometry,mask=g.getAttribute('coastLamp'),pos=g.getAttribute('position'),idx=g.index;
 assert.ok(mask&&mask.count===pos.count,label+': lamp mask');
 assert.ok(mask.array.every(v=>v===0||v===1),label+': binary mask');
 car.updateMatrixWorld(true);
 const ray=new T.Raycaster(),forward=new T.Vector3(0,0,1),visible=new Set();let lit=0;
 for(let i=0;i<idx.count;i+=3){
  const ids=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)],n=ids.reduce((s,k)=>s+mask.getX(k),0);
  assert.ok(n===0||n===3,label+': triangle mixes lamp and trim');
  if(!n)continue;lit++;
  const c=ids.reduce((s,k)=>s.add(new T.Vector3().fromBufferAttribute(pos,k)),new T.Vector3()).divideScalar(3);
  assert.ok(c.z<-car.userData.length*.35,label+': lamp not on front fascia');
  ray.set(new T.Vector3(c.x,c.y,c.z-2),forward);
  const hit=ray.intersectObject(car,true)[0];
  if(hit?.object===mesh&&mask.getX(hit.face.a)===1)visible.add(Math.sign(c.x));
 }
 assert.ok(lit>0,label+': no lit triangles');
 assert.ok(visible.has(-1)&&visible.has(1),label+': a headlamp is hidden behind bodywork');
}

for(const id of types){
 const car=createCar(id,'#647884',{traffic:true}),other=createCar(id,'#883322',{traffic:true});
 // Exactly the baseline three draws; one trim material for all traffic.
 assert.deepEqual(car.children.map(m=>m.name),['paint','trim','tails']);
 assert.ok(car.children.every(m=>m.isMesh&&!Array.isArray(m.material)));
 assert.equal(trim(car).material,lampMaterial);assert.equal(trim(other).material,lampMaterial);
 assert.equal(trim(car).geometry,trim(other).geometry);
 car.traverse(o=>assert.ok(!o.isLight));
 checkLamps(car,id+' near');

 const tail=car.userData.tailLights,idle=tail.material;
 updateCarVisual(car,{brake:true});const brake=tail.material;assert.notEqual(brake,idle);
 for(const night of [0,1]){setTrafficHeadlamps({night});assert.equal(tail.material,brake);assert.equal(trim(car).material,lampMaterial);}
 assert.equal(setTrafficVisualDistance(car,130),true);
 assert.equal(car.children.length,3);assert.equal(trim(car).material,lampMaterial);assert.equal(tail.material,brake);
 checkLamps(car,id+' far');
 updateCarVisual(car,{brake:false});assert.equal(tail.material,idle);
}

// Player cars keep their own trim material and carry no traffic mask.
for(const id of [...types.filter(t=>t!=='van'),'porsche']){
 const player=createCar(id);
 player.traverse(o=>{if(!o.isMesh)return;assert.notEqual(o.material,lampMaterial);assert.equal(o.geometry.getAttribute('coastLamp'),undefined);});
}

// Low and High traffic: night changes no scene object, mesh, material or light count.
for(const quality of ['low','high']){
 const scene=new T.Scene(),traffic=new Traffic(scene,quality);
 const census=()=>{const materials=new Set();let meshes=0,lights=0,shadows=0;scene.traverseVisible(o=>{if(o.isLight)lights++;if(o.isMesh){meshes++;materials.add(o.material);if(o.castShadow)shadows++;}});return [scene.children.length,meshes,materials.size,lights,shadows];};
 traffic.setAtmosphere({night:0});const day=census();
 traffic.setAtmosphere({night:1,rain:1});assert.deepEqual(census(),day);
 assert.equal(day[3],0);
 assert.equal(scene.children.filter(o=>o.name==='Traffic • indicators').length,1);
 for(const a of traffic.actors){assert.equal(a.model.children.length,3);assert.equal(trim(a.model).material,lampMaterial);}
}
setTrafficHeadlamps();
console.log('PASS V138 traffic headlamps: day off, night on, near/far masks visible, player untouched, draw/material/light counts unchanged');
