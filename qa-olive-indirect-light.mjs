
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {sampleAtmosphere} from './docs/atmosphere.js';
import {setCanopyLight} from './docs/canopy-light.js';
import {createLeafResponse,updateLeafResponse} from './docs/foliage-light-response.js';
import {oliveFloorTint,oliveIndirectFill,installOliveIndirect} from './docs/olive-indirect-light.js';
const sun=new T.DirectionalLight(),hemi=new T.HemisphereLight(),canopy=new T.Color(),leafLight=createLeafResponse(),dir=new T.Vector3();
const diffuse=[.06663,.08382,.03641],bark=[.05685,.05234,.04228];
function output(d,direct,indirect,c,b,leaf){const fill=oliveIndirectFill(d,direct,indirect,c,b,leaf);return fill.map((v,i)=>v+direct[i]+indirect[i]);}
let samples=0,night=0,maxNight=0,maxDay=0,maxFill=0;
for(let p=0;p<=720;p++)for(const weather of ['changing','clear','partly','overcast','rain'])for(const time of [0,27,133]){
 const phase=p/720,s=sampleAtmosphere(phase,time,weather);
 sun.color.setRGB(...s.colors.sun);sun.intensity=s.sunIntensity;hemi.color.setRGB(...s.colors.ambient);hemi.groundColor.setRGB(...s.colors.ground);hemi.intensity=s.ambientIntensity;dir.fromArray(s.keyDir);
 const c=setCanopyLight(canopy,sun,hemi,1,true).toArray();updateLeafResponse(leafLight,sun,hemi,phase,dir);const b=leafLight.uCoastLeafBounce.value.toArray();
 const dark=.87*Math.sin((phase-.25)*Math.PI*2)<=-.025;if(dark){assert.deepEqual(b,[0,0,0]);night++;}
 for(const [leaf,d] of [[true,diffuse],[false,bark]]){
  const floor=oliveFloorTint(c,b,leaf);assert(floor.every(v=>Number.isFinite(v)&&v>=0&&v<=1.30));
  if(dark)maxNight=Math.max(maxNight,...floor);else maxDay=Math.max(maxDay,...floor);
  for(const directScale of [0,.08,.28,.65,1.2,2]){
   const a=d.map(v=>v*directScale),h=d.map(v=>v*.19),fill=oliveIndirectFill(d,a,h,c,b,leaf),before=a.map((v,i)=>v+h[i]),after=output(d,a,h,c,b,leaf);
   assert(fill.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=d[i]*floor[i]+1e-12));assert(after.every((v,i)=>v>=before[i]));
   const brighter=a.map(v=>v+.003),more=output(d,brighter,h,c,b,leaf);
   // At least 40% leaf / 37.68% bark direct-normal contrast survives even
   // where the canopy correction is fully active; fully lit cases unchanged.
   assert(more.every((v,i)=>v-after[i]>=.003*(leaf?.4:.3768)-1e-12));
   if(directScale===2)assert.deepEqual(fill,[0,0,0]);
   if(dark)assert(fill.every((v,i)=>v<=d[i]*c[i]*(leaf?1.04:1.14)+1e-12));
   maxFill=Math.max(maxFill,...fill);
  }
  assert.deepEqual(oliveIndirectFill(d,[0,0,0],[0,0,0],[0,0,0],b,leaf),[0,0,0]);
 }
 samples++;
}
assert(maxNight<.38&&maxDay>1.2);
for(const leaf of [false,true]){
 const m=new T.MeshLambertMaterial({map:new T.Texture(),vertexColors:true,alphaTest:leaf?.5:0,side:leaf?T.DoubleSide:T.FrontSide});
 installOliveIndirect(m,leaf,canopy,leafLight.uCoastLeafBounce);
 const make=()=>({uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader}),a=make(),b=make();
 m.onBeforeCompile(a);m.onBeforeCompile(b);assert.equal(a.fragmentShader,b.fragmentShader);assert.equal(a.vertexShader,T.ShaderLib.lambert.vertexShader);assert.equal(a.uniforms.uCoastOliveCanopy.value,canopy);assert.equal(a.uniforms.uCoastOliveBounce,leafLight.uCoastLeafBounce);
 assert.equal(a.fragmentShader.match(/coastOliveDeficit=/g).length,1);assert(a.fragmentShader.indexOf('coastOliveDeficit=')>a.fragmentShader.indexOf('#include <aomap_fragment>'));
 assert(a.fragmentShader.indexOf('reflectedLight.indirectDiffuse+=')<a.fragmentShader.indexOf('vec3 outgoingLight ='));
 assert.equal((a.fragmentShader.match(/texture2D\(/g)||[]).length,(T.ShaderLib.lambert.fragmentShader.match(/texture2D\(/g)||[]).length);
 assert.equal((a.fragmentShader.match(/#include <map_fragment>/g)||[]).length,1);assert.equal(m.alphaTest,leaf?.5:0);assert.equal(m.emissive.getHex(),0);assert.equal(m.transparent,false);
 assert.equal(m.customProgramCacheKey(),leaf?'coast-olive-indirect-fill-v1-leaf':'coast-olive-indirect-fill-v1-bark');
 m.dispose();m.map.dispose();
}
console.log(JSON.stringify({samples,night,maxNightFloorTint:maxNight,maxDayFloorTint:maxDay,maxFillComponent:maxFill,directNormalContrastRetention:{leaf:.4,bark:.3768},sharedLiveUniforms:true,actualLambertHook:true,noExtraSampler:true,noEmission:true},null,2));
