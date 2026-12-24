import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import { GLTFLoader } from './docs/vendor/loaders/GLTFLoader.js';
import { World } from './docs/world.js';
// Real Three GLTFLoader binary parser. Node has no image decoder; PIL has
// independently decoded each actual embedded JPEG. This shim validates sizes
// and tracks bitmap release rather than pretending to be a GPU browser.
globalThis.self=globalThis;
let decoded=[],closed=[];
globalThis.createImageBitmap=async function(blob){
 const b=new Uint8Array(await blob.arrayBuffer());assert.equal(b[0],255);assert.equal(b[1],216);
 let w=0,h=0;
 for(let p=2;p<b.length;){if(b[p]!==255){p++;continue;}const k=b[p+1];if(k===0xc0||k===0xc2){h=b[p+5]*256+b[p+6];w=b[p+7]*256+b[p+8];break;}if(k===0xd9||k===0xda)break;const n=b[p+2]*256+b[p+3];p+=2+n;}
 assert.ok(w&&h);const ix=decoded.length;decoded.push([w,h]);return {width:w,height:h,close(){closed.push(ix);}};
};
const buf=fs.readFileSync(new URL('./docs/assets/environment/mountainside-hero.glb',import.meta.url)),arr=buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength);
const gltf=await new GLTFLoader().parseAsync(arr,'');
const mesh=gltf.scene.children[0];assert.equal(mesh.geometry.attributes.position.count,5839);assert.equal(mesh.geometry.index.count,27600);assert.ok(mesh.material.map&&mesh.material.normalMap&&mesh.material.roughnessMap);
assert.equal(mesh.material.map.colorSpace,T.SRGBColorSpace);assert.equal(mesh.material.normalMap.colorSpace,T.NoColorSpace);
const w=new World(new T.Scene(),'high');assert.ok(w._attachHeroModel(gltf.scene));assert.ok(w.heroes.count>0&&w.heroes.count<=8);
w.setWeather({wetness:1,rain:.72,mist:.4,cloudCover:.9,colors:{horizon:[.3,.4,.5],zenith:[.1,.2,.3],sun:[1,.56,.22]},sunDir:[-.6,.6,.3]});
w.update(-50000,.02,.71);assert.equal(w._roadWetUniforms.uRoadWetness.value,1);assert.equal(w._roadWetUniforms.uRoadRain.value,.72);assert.ok(w.roadMat.isMeshPhysicalMaterial);
w.setQuality('low');w.update(0,.02,.5);assert.ok(w.roadMat.isMeshLambertMaterial&&!w.roadMat.normalMap&&w.heroes.count===0&&!w.heroes.visible);
w.setQuality('high');w.update(0,.02,.5);assert.ok(w.roadMat.isMeshPhysicalMaterial&&w.heroes.visible&&w.heroes.count>0);
w.dispose();assert.equal(new Set(closed).size,decoded.length);assert.equal(closed.length,decoded.length);
console.log(JSON.stringify({realThreeGLTFLoader:true,meshVertices:5839,meshTriangles:9200,decodedHeaders:decoded,closedBitmaps:closed.length,combinedWetRoad:true}));
