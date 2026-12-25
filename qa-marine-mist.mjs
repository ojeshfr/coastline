import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {sampleAtmosphere,applyMarineFog,WEATHER_MODES,ATMOSPHERE_FRAGMENT,ATMOSPHERE_FRAGMENT_HIGH,generateCloudNoise} from './docs/atmosphere.js';
import {createCoastalWater,waterFragment,planarWaterFragment,surfFragment} from './docs/coastal-water.js';
import {Fog} from './docs/vendor/three.module.js';
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const fog=new Fog(0,150,1050),originalDensity=m=>.00090+.0022*m;
function quadrature(mist,height){
 const scale=28+28*mist,gate=smooth(.20,.72,mist),steps=2048;
 let mean=0; for(let j=0;j<steps;j++)mean+=Math.exp(-(j+.5)/steps*height/scale)/steps;
 return originalDensity(mist)*(1-gate)+(.00090+.00095*mist+(.00025+.0030*mist)*mean)*gate;
}
function neutral(state,quality,h){
 const density=applyMarineFog(fog,state,quality,h-11.6);assert.equal(density,-1);
 assert.equal(fog.near,(quality==='low'?125:150)*state.fogNearFactor);
 assert.equal(fog.far,(quality==='low'?560:1050)*state.fogFarFactor);
}
const phaseList=[.05,.25,.50,.715,.758,.93];
const heights=[0,.002,.05,2,23,45,100,150,300];
let cases=0;
for(const mode of WEATHER_MODES)for(let i=0;i<20;i++)for(const phase of phaseList){
 const state=sampleAtmosphere(phase,i*21,mode);neutral(state,'low',23);cases++;
 if(state.mist<=.20)neutral(state,'high',23);
 else{const d=applyMarineFog(fog,state,'high',23-11.6);assert.ok(d>0&&Number.isFinite(d));assert.ok(fog.near>40&&fog.far>fog.near);}
}
for(const mode of ['overcast','rain']){
 const state=sampleAtmosphere(.5,40,mode),old=originalDensity(state.mist);
 let previous=Infinity,near=0;
 for(const height of heights){
  const d=applyMarineFog(fog,state,'high',height-11.6);
  assert.ok(Math.abs(d-quadrature(state.mist,height))<2e-10);assert.ok(d<previous&&fog.near>=near);
  assert.ok(Number.isFinite(d+fog.far+fog.near)&&fog.near>40);
  if(height===0)assert.ok(d>old);if(height===300)assert.ok(d<old);
  previous=d;near=fog.near;
 }
 const clear=sampleAtmosphere(.5,40,'clear');neutral(clear,'high',23);
 const d=applyMarineFog(fog,state,'high',NaN);assert.ok(Number.isFinite(d));neutral(state,'low',23);
}
const neutralState=sampleAtmosphere(.5,40,'partly');
const edge=({...neutralState,mist:.20});neutral(edge,'high',23);
const next=applyMarineFog(fog,{...edge,mist:.200000001},'high',23-11.6);
assert.ok(Math.abs(next-originalDensity(.200000001))<1e-12);
const tex=/texture(?:2D|Grad)\(/g;
assert.deepEqual([waterFragment,planarWaterFragment,surfFragment].map(s=>(s.match(tex)||[]).length),[2,3,2]);
for(const src of [waterFragment,planarWaterFragment])assert.match(src,/uMarineDensity>0\.\?uMarineDensity:\(\.00090\+\.0022\*uMist\)/);
assert.match(surfFragment,/if\(uMarineDensity>0\.\)foam=mix\(foam,uSky,/);
const road={};for(const k of ['Cloud','Rain','Mist','SunDir','SkyZenith','SkySun'])road['uRoad'+k]={value:0};
const {water,surf}=createCoastalWater(road);
assert.equal(water.uniforms.uMarineDensity.value,-1);assert.equal(water.uniforms.uMarineDensity,surf.uniforms.uMarineDensity);
water.uniforms.uMarineDensity.value=.003;assert.equal(surf.uniforms.uMarineDensity.value,.003);
water.uniforms.uMarineDensity.value=-1;assert.equal(surf.uniforms.uMarineDensity.value,-1);
assert.equal(water.uniforms.uWindAtlas,surf.uniforms.uWindAtlas);water.dispose();surf.dispose();
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
console.log(`marine mist QA: ${cases} neutral/active weather states, ${heights.length*2} quadrature heights, exact Low/clear behavior, 2/3/2 texture reads and shared resettable uniform`);
console.log('sky fingerprints:',digest(ATMOSPHERE_FRAGMENT),digest(ATMOSPHERE_FRAGMENT_HIGH),digest(generateCloudNoise()));
