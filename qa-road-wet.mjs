import assert from 'node:assert/strict';
import {wetRoadReference as ref,wetRoadMaskGLSL} from './docs/road-wet.js';
import * as T from './docs/vendor/three.module.js';import {World} from './docs/world.js';
import {sampleAtmosphere} from './docs/atmosphere.js';

const points=[];for(let z=-640;z<=640;z+=1.37)for(let o=-7.4;o<=7.4;o+=.19)points.push({o,z});
const survey=(wetness,rain=0)=>{
 let pool=0,rutPool=0,rutN=0,offPool=0,offN=0,film=0,rutFilm=0,offFilm=0;
 for(const p of points){
  const s=ref({...p,wetness,rain});
  for(const v of Object.values(s))assert.ok(Number.isFinite(v));
  assert.ok(s.film>=0&&s.film<=1&&s.puddle>=0&&s.puddle<=1&&s.damp>=s.puddle-1e-9);
  assert.ok(s.dark>=.35&&s.dark<=1,'darkening out of range '+s.dark);
  assert.ok(s.roughness>=.4&&s.roughness<=.91&&s.coatRoughness>=.0525&&s.clearcoat<=1&&s.specular>=.3);
  if(s.paint>.99)assert.ok(s.dark>=.8,'paint lost contrast');
  if(s.puddle>.5)pool++;film+=s.film;
  const local=((p.o+7)%3.5+3.5)%3.5-1.75;
  if(Math.abs(Math.abs(local)-.78)<.14&&Math.abs(p.o)<6.6){rutN++;rutFilm+=s.film;if(s.puddle>.5)rutPool++;}
  else if(Math.abs(Math.abs(local)-.78)>.5&&Math.abs(p.o)<5.5){offN++;offFilm+=s.film;if(s.puddle>.5)offPool++;}
 }
 return {pool:pool/points.length,rutPool:rutPool/rutN,offPool:offPool/offN,film:film/points.length,rutFilm:rutFilm/rutN,offFilm:offFilm/offN};
};
// Dry is exactly neutral, at every position.
for(const p of points){
 const s=ref({...p,wetness:0,rain:0});
 assert.deepEqual([s.film,s.damp,s.puddle,s.dark,s.clearcoat,s.specular],[0,0,0,1,0,1]);
 assert.equal(s.skyIntensity,.45);
 assert.equal(s.roughness,.91);
}
// Weather presets: overcast/dry damp has no pools and no full-radiance sky.
for(const p of points){const s=ref({...p,wetness:.14});assert.equal(s.puddle,0);assert.equal(s.skyIntensity,.45);}
const clearing=survey(.78,0),rain=survey(.98,.88);
assert.ok(clearing.pool>.04&&clearing.pool<.40,'clearing pools should be broken patches '+clearing.pool);
assert.ok(rain.pool>clearing.pool&&rain.pool<.65,'rain pools '+rain.pool);
assert.ok(clearing.rutPool>clearing.offPool*1.3,'ruts should pool first');
assert.ok(clearing.rutFilm<clearing.offFilm*.9,'tyres should dry the thin film in wheel paths');
assert.ok(Math.abs(rain.rutFilm/rain.offFilm-1)<.08,'no dried wheel paths during rain');
// Monotonic with wetness; no popping.
for(const p of points.filter((_,i)=>i%37===0)){
 let last=ref({...p,wetness:0});
 for(let i=1;i<=200;i++){
  const s=ref({...p,wetness:i/200});
  assert.ok(s.puddle>=last.puddle-1e-9&&s.damp>=last.damp-1e-9);
  assert.ok(Math.abs(s.puddle-last.puddle)<.2&&Math.abs(s.dark-last.dark)<.06&&Math.abs(s.skyIntensity-last.skyIntensity)<.12);
  last=s;
 }
}
// A pool is a rough submerged base under a smooth, bounded-radiance water coat.
const wetPool=points.map(p=>ref({...p,wetness:.98,rain:.88})).find(s=>s.puddle>.999);
assert.ok(wetPool&&wetPool.coatRoughness>=.074&&wetPool.coatRoughness<=.076&&wetPool.clearcoat===1&&wetPool.roughness>.45&&wetPool.skyIntensity>.67&&wetPool.skyIntensity<=.68+1e-9);

// Shader contract: High only, live weather uniforms, no new sampler or output.
const w=new World(new T.Scene(),'high');
const high={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader},low={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};
w.roadMatHigh.onBeforeCompile(high);w.roadMatLow.onBeforeCompile(low);
assert.ok(high.fragmentShader.includes(wetRoadMaskGLSL.trim()));
assert.ok(!low.fragmentShader.includes('wetPuddle'));
assert.ok(!/texture\w*\s*\(/.test(wetRoadMaskGLSL),'new texture access');
for(const text of ['material.specularColor*=mix(1.,.3,wetPuddle)','mix(envMapIntensity,max(envMapIntensity,.68),water)','if(uRoadWetness>.002)clearcoatNormal='])assert.ok(high.fragmentShader.includes(text),text);
for(const [phase,mode] of [[.5,'clear'],[.5,'rain'],[.69,'rain']]){
 const s=sampleAtmosphere(phase,0,mode);w.setWeather(s);
 assert.equal(w._roadWetUniforms.uRoadWetness.value,s.wetness);assert.equal(w._roadWetUniforms.uRoadCloud.value,s.cloudCover);
}
w.setQuality('low');assert.equal(w.roadMat,w.roadMatLow);
w.dispose();
console.log(JSON.stringify({samples:points.length,clearing,rain,dryNeutral:true,newTextureSamples:0,extraDraws:0}));
