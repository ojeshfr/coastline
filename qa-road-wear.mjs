import assert from 'node:assert/strict';
import {dryWearReference,dryRoadWearGLSL} from './docs/road-wear.js';
import * as T from './docs/vendor/three.module.js';import {World} from './docs/world.js';
let min=Infinity,max=-Infinity,paintMin=1,paintMax=0,patches=0,tracks=0,edgeCount=0,n=0,repeat=0;
for(let z=-317;z<=317;z+=.53)for(let o=-7.5;o<=7.5001;o+=.125){
 const a=dryWearReference({o,z,luma:.075}),p=dryWearReference({o,z,luma:.65});
 min=Math.min(min,...a.gain);max=Math.max(max,...a.gain);paintMin=Math.min(paintMin,...p.gain);paintMax=Math.max(paintMax,...p.gain);
 if(a.patch>.6)patches++;if(a.track>.4)tracks++;if(a.edge>.35)edgeCount++;
 const nxt=dryWearReference({o,z:z+48,luma:.075});if(Math.abs(a.gain[0]-nxt.gain[0])>.018)repeat++;
 n++;
}
assert.ok(min>=.69&&max<=1.20,'unreasonable asphalt gain');assert.ok(max-min>.18);
assert.ok(paintMin>=.948&&paintMax<=1.00001,'paint too faded');
assert.ok(patches>100&&patches<n*.12);assert.ok(tracks>500&&edgeCount>100);assert.ok(repeat/n>.45,'shader repeats old atlas phase');
for(const z of [-1000,-192.001,0,192,481])for(const o of [-7.4,-3.5,0,5.6,7.4]){
 for(const wetness of [.002,.01,.3,1])assert.deepEqual(dryWearReference({o,z,luma:.52,wetness,sun:.7}).gain,[1,1,1]);
 for(const sun of [-.9,-.1,.01,.05])assert.deepEqual(dryWearReference({o,z,luma:.52,wetness:0,sun}).gain,[1,1,1]);
}
const w=new World(new T.Scene(),'high'),high={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader},low={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};
w.roadMatHigh.onBeforeCompile(high);w.roadMatLow.onBeforeCompile(low);
assert.ok(high.fragmentShader.includes(dryRoadWearGLSL.trim()));
assert.ok(!low.fragmentShader.includes('DRY-WEAR'));
assert.ok(!(dryRoadWearGLSL.match(/texture\w*\s*\(/)), 'new texture access');
assert.ok(!/roughnessFactor|normalScale|wetFilm\s*=|wetPuddle\s*=|gl_Position/.test(dryRoadWearGLSL));
assert.ok(high.fragmentShader.includes('WET-MASK-BEGIN')&&high.fragmentShader.includes('material.clearcoatF0=vec3(.0204)'));
assert.ok(w.roadMatHigh.isMeshPhysicalMaterial&&w.roadMatLow.isMeshLambertMaterial);
w.dispose();console.log(JSON.stringify({samples:n,asphaltMultiplier:[min,max],paintMultiplier:[paintMin,paintMax],visiblePatchFraction:patches/n,nonRepeatFraction48m:repeat/n,wetNightIdentity:true,newTextureSamples:0,geometryUnchanged:true}));
