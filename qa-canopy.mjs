import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {sampleAtmosphere} from './docs/atmosphere.js';
import {setCanopyLight} from './docs/canopy-light.js';
const old=new T.Color(),mat=new T.MeshBasicMaterial(),sun=new T.DirectionalLight(),hemi=new T.HemisphereLight(),v=mat.version;
let count=0;const cases=[];
function run(s){
 sun.color.setRGB(...s.colors.sun);sun.intensity=s.sunIntensity;hemi.color.setRGB(...s.colors.ambient);hemi.groundColor.setRGB(...s.colors.ground);hemi.intensity=s.ambientIntensity;
 const b=Math.min(1.12,Math.max(.28,.25+.36*Math.max(0,s.sunIntensity)));
 old.setScalar(b);setCanopyLight(mat.color,sun,hemi,b,false);assert.deepEqual(mat.color.toArray(),old.toArray());
 setCanopyLight(mat.color,sun,hemi,b,true);
 assert.equal(mat.version,v);assert.ok(mat.color.toArray().every(c=>Number.isFinite(c)&&c>=.035&&c<=1.16));count++;
 return {old:old.toArray(),next:mat.color.toArray()};
}
for(let i=0;i<=720;i++)for(const mode of ['changing','clear','partly','overcast','rain'])for(const time of [0,27,133])run(sampleAtmosphere(i/720,time,mode));
setCanopyLight(mat.color,sun,null,.7,true);assert.deepEqual(mat.color.toArray(),[.7,.7,.7]);sun.intensity=NaN;setCanopyLight(mat.color,sun,hemi,.7,true);assert.deepEqual(mat.color.toArray(),[.7,.7,.7]);mat.dispose();
console.log('PASS canopy lighting finite across '+count+' atmosphere cases, exact Low and stable material versions.');
