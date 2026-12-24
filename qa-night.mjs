// Coastline V11 night road visibility regressions. Local actual Three source,
// actual geometry/shader hooks, real Canvas projection with mock draw sink.
// No browser pixel, GPU time or photometric measurement claim.
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {sampleAtmosphere} from './docs/atmosphere.js';
import {World} from './docs/world.js';
import {CanvasWorld} from './docs/fallback.js';
import {roadX,roadSlope} from './docs/road.js';
import {createHash} from 'node:crypto';
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
let checks=0,zero=0,maxAmbientNight=0,maxLamp=0;
for(const mode of ['clear','partly','overcast','rain','changing']){
 let last;
 for(let i=0;i<=1000;i++){
  const p=i/1000,s=sampleAtmosphere(p,120,mode),grey=smooth(.45,.95,s.cloudCover);
  const old={
   sunIntensity:lerp(.09,2.68,smooth(-.035,.22,s.sunDir[1]))*(1-grey*.86),
   ambientIntensity:lerp(.59,1.58,s.day)*(1-.18*grey),
   environmentIntensity:lerp(.11,.51,s.day)*(1-.31*grey),
   headlightIntensity:760*Math.max(1-s.day,s.rain*.42),
  };
  for(const k of Object.keys(old))assert.ok(Number.isFinite(s[k])&&s[k]>=old[k]-1e-10);
  if(s.night<=.55){for(const k of Object.keys(old))assert.ok(Math.abs(s[k]-old[k])<1e-10,'day/golden grading changed '+k);assert.equal(s.roadRetroStrength,0);assert.equal(s.headlightRange,90);zero++;}
  if(s.night===1){assert.ok(s.sunIntensity<=.115001&&s.ambientIntensity<=.8&&s.environmentIntensity<.15);maxAmbientNight=Math.max(maxAmbientNight,s.ambientIntensity);}
  assert.ok(s.roadRetroStrength>=0&&s.roadRetroStrength<=1&&s.headlightRange>=90&&s.headlightRange<=108&&s.headlightIntensity<=1500);
  if(last)assert.ok(Math.abs(s.headlightIntensity-last.headlightIntensity)<90,'light step discontinuity');
  maxLamp=Math.max(maxLamp,s.headlightIntensity);last=s;checks++;
 }
}
assert.ok(sampleAtmosphere(.93,0,'clear').headlightIntensity>1300);
assert.equal(sampleAtmosphere(.50,0,'clear').headlightIntensity,0);
assert.ok(sampleAtmosphere(.93,0,'rain').roadRetroStrength<sampleAtmosphere(.93,0,'clear').roadRetroStrength);
const stats=s=>{let triangles=0,meshes=0,draws=0;s.traverse(o=>{if(!o.isMesh)return;const n=o.isInstancedMesh?o.count:1;triangles+=n*(o.geometry.index?.count||o.geometry.attributes.position.count)/3;meshes++;if(o.visible&&n)draws++;});return {triangles,meshes,draws};};
const hashGeo=g=>{const h=createHash('sha256');for(const [k,a] of Object.entries(g.attributes)){h.update(k);h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));}if(g.index)h.update(Buffer.from(g.index.array.buffer,g.index.array.byteOffset,g.index.array.byteLength));return h.digest('hex');};
let tiles=0;
for(const q of ['high','low']){
 const scene=new T.Scene(),w=new World(scene,q),u=w._roadRetroUniforms;
 const st=sampleAtmosphere(.93,0,'rain');w.setWeather(st);assert.equal(u.uRoadRetroStrength.value,st.roadRetroStrength);
 const pos=new T.Vector3(3,5,-2),target=new T.Vector3(4,5,-23);
 assert.ok(w.setHeadlight(pos,target));assert.deepEqual(u.uRoadLampPosition.value.toArray(),pos.toArray());assert.ok(Math.abs(u.uRoadLampDirection.value.length()-1)<1e-12);
 assert.equal(w.setHeadlight(new T.Vector3(NaN,0,0),target),false);assert.equal(w.setHeadlight(pos,pos),false);assert.ok(u.uRoadLampPosition.value.equals(pos));
 const high={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};
 const low={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};
 w.roadMatHigh.onBeforeCompile(high);w.roadMatLow.onBeforeCompile(low);
 for(const s of [high,low]){assert.equal(s.uniforms.uRoadRetroStrength,u.uRoadRetroStrength);assert.equal(s.uniforms.uRoadLampDirection,u.uRoadLampDirection);assert.match(s.fragmentShader,/totalEmissiveRadiance\+=roadRetroRadiance/);assert.match(s.fragmentShader,/if\(uRoadRetroStrength<=\.001\)return vec3\(0\.\);/);assert.equal((s.fragmentShader.match(/vec3 roadRetroRadiance/g)||[]).length,1);}
 assert.match(high.fragmentShader,/WET-MASK-BEGIN/);assert.match(high.fragmentShader,/material.clearcoatF0=vec3\(\.0204\)/);assert.doesNotMatch(low.fragmentShader,/WET-MASK-BEGIN/);
 assert.ok(w.roadMatLow.isMeshLambertMaterial&&w.roadMatHigh.isMeshPhysicalMaterial);
 for(const z of [0,-400,-1100,-2600,-50000,50000]){
  w.setWeather(sampleAtmosphere(.50,0,'clear'));w.update(z,0,.5);const pre=stats(scene),geos=new Map();
  for(const [id,t] of w.tiles)geos.set(id,t.group.children.map(o=>hashGeo(o.geometry)));
  w.setWeather(st);w.update(z,0,.93);assert.deepEqual(stats(scene),pre);
  for(const [id,t] of w.tiles){assert.deepEqual(t.group.children.map(o=>hashGeo(o.geometry)),geos.get(id));tiles++;}
  assert.equal(scene.children.filter(o=>o.isLight).length,0,'road added a scene light');
 }
 w.setWeather(sampleAtmosphere(.50,0,'clear'));assert.equal(u.uRoadRetroStrength.value,0);
 w.setQuality(q==='high'?'low':'high');w.update(0,.01,.5);assert.equal(w.roadMat,q==='high'?w.roadMatLow:w.roadMatHigh);
 w.dispose();assert.equal(scene.children.length,0);
}
const rgb=c=>c.match(/\d+/g).map(Number),sum=c=>rgb(c).reduce((a,b)=>a+b);
function canvasFixture(){
 let calls=0,colors=[];const ctx=new Proxy({createLinearGradient(){return {addColorStop(){}}},createRadialGradient(){return {addColorStop(){}}},measureText(v){return {width:String(v).length*6}},getLineDash(){return []}},
 {get:(o,k)=>k in o?o[k]:(...a)=>{for(const n of a)if(typeof n==='number')assert.ok(Number.isFinite(n));calls++;},set:(o,k,v)=>{if(k==='fillStyle'&&typeof v==='string')colors.push(v);o[k]=v;return true;}});
 return {world:new CanvasWorld({width:1024,height:576,getContext(){return ctx;},getBoundingClientRect(){return {width:1024,height:576}}}),get calls(){return calls;},colors};
}
const compatibility={};
for(const [phase,mode] of [[.50,'clear'],[.715,'rain'],[.93,'clear'],[.93,'rain']]){
 const a=canvasFixture(),b=canvasFixture(),z=-300,sim={x:roadX(z)+5.25,z,heading:Math.atan(roadSlope(z)),speed:20,steer:0,lateralSpeed:0},state=sampleAtmosphere(phase,0,mode);
 a.world.render(sim,{phase,weather:state,first:true});b.world.render(sim,{phase,weather:{...state,roadRetroStrength:0},first:true});assert.equal(a.calls,b.calls,'extra Canvas draw calls');
 if(state.roadRetroStrength===0){assert.deepEqual(a.colors,b.colors);continue;}
 const w=a.world,newNear=w.roadTint('#f1eee2',23,z-18,7.03,0,true),oldNear=b.world.tint('#f1eee2',23);assert.ok(sum(newNear)>sum(oldNear));
 assert.equal(w.roadTint('#f1eee2',160,z-160,7.03,0,true),b.world.tint('#f1eee2',160));assert.equal(w.roadTint('#f1eee2',5,z+8,7.03,0,true),b.world.tint('#f1eee2',5));
 compatibility[mode]={identicalDrawCount:a.calls,nearBefore:oldNear,nearAfter:newNear};
}
console.log(JSON.stringify({weatherPhaseChecks:checks,noGradingChange:zero,maxAmbientNight,maxLamp,tileGeometryChecks:tiles,compatibility},null,2));
console.log('Night visibility regressions passed.');
