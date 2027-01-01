import assert from 'node:assert/strict';
import {ShaderLib} from './docs/vendor/three.module.js';
import {setCompactSky,createCar,GARAGE_CAR_TYPES} from './docs/cars.js';
import {sampleAtmosphere} from './docs/atmosphere.js';
let states=0;
const materials=new Set();
for(const {id} of GARAGE_CAR_TYPES){
 const player=createCar(id);
 const traffic=createCar(id,null,{traffic:true});
 const paint=player.getObjectByName('paint').material;
 assert.notEqual(traffic.getObjectByName('paint').material,paint);
 for(const role of ['glass','paint']){
  const material=player.getObjectByName(role).material;
  assert.equal(!!material.defines?.COAST_COMPACT_GLASS,role==='glass');
  assert.ok(material.customProgramCacheKey().endsWith('-'+role));
  materials.add(material);
  const shader={...ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes('finishPoint=position'));
  assert.ok(shader.fragmentShader.includes('vec3 env=mix(bluff,sky,edge)'));
  const {uFinishZenith,uFinishHorizon,uFinishKey,uFinishWeather}=shader.uniforms;
  for(const mode of ['snow','rain','clear','changing']){
   for(let phase=0;phase<96;phase++){
    const state=sampleAtmosphere(phase/96,phase*5,mode);
    setCompactSky(state);
    assert.deepEqual(uFinishZenith.value.toArray(),state.colors.zenith);
    assert.deepEqual(uFinishHorizon.value.toArray(),state.colors.horizon);
    assert.ok(Math.abs(uFinishKey.value.length()-1)<1e-6);
    assert.ok(uFinishWeather.value.toArray().every(v=>v>=0&&v<=1));
    states++;
   }
  }
 }
}
console.log({states,materials:materials.size});
