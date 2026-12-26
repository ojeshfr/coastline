import {reverseV180Road} from './qa-support/v180-world-pin.mjs';
import {reverseV178World} from './qa-support/v178-world-pin.mjs';
import {reverseV172Shoulder} from './qa-support/v172-shoulder-pin.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {roadX} from './docs/road.js';
import {stonegateReserved} from './docs/stonegate-terrain.js';
import {WATER,queryDrivability} from './docs/offroad-surface.js';
import {reverseV177InlandRock} from './qa-support/v177-inland-rock-pin.mjs';
import {inlandRockWeight,inlandRockGain,inlandRockDesktop,INLAND_ROCK_MEAN} from './docs/inland-rock-material.js';
const sha=s=>createHash('sha256').update(s).digest('hex');
const src=readFileSync('./docs/world.js','utf8'),old=reverseV177InlandRock(src),exactV171=reverseV172Shoulder(reverseV178World(reverseV180Road(src)));assert.equal(sha(exactV171),'ebc63c62c861ec8ac9b98476eb617cf5cee5b85cf0231681981f45fa57d3e5d2');
assert.equal(sha(readFileSync('./docs/assets/environment/cliff-strata-albedo.webp')),'8c3b279a3c4f5836b6e44f8269daa84e78ec1d8964eb900c46f1f344c97076e4');
const url=new URL('./docs/world.js',import.meta.url),baseline=await import('data:text/javascript;base64,'+Buffer.from(old.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href))).toString('base64'));
const w=new World(new T.Scene(),'high'),prior=new baseline.World(new T.Scene(),'high');
assert.equal(w.rocks.material,w.rockMatHigh);assert.notEqual(w.rocks.material,w.propMat);assert.equal(w.rockMatHigh.side,w.propMat.side);assert.equal(w.rockMatHigh.vertexColors,w.propMat.vertexColors);assert.equal(w.rockMatHigh.type,w.propMat.type);
const shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};w.rockMatHigh.onBeforeCompile(shader);
assert.equal(shader.uniforms.uInlandRockMap,w._photoUniforms.uCoastCliffAlbedo);assert.equal(shader.uniforms.uInlandRockMix,w._photoUniforms.uCoastCliffMix);assert.equal(shader.uniforms.uInlandRockMix.value,0);
assert.equal((shader.fragmentShader.match(/texture2D\(uInlandRockMap/g)||[]).length,3);assert.equal(shader.fragmentShader.includes('if(vInlandRockWeight>.001&&uInlandRockMix>.001)'),true);assert.match(shader.vertexShader,/if\(ro>12\.\+rr\)/);assert.equal(w.propMat.onBeforeCompile,T.Material.prototype.onBeforeCompile);assert.ok(!w.rockMatHigh.map&&!w.rockMatHigh.normalMap);
assert.ok(inlandRockGain(INLAND_ROCK_MEAN).every(x=>Math.abs(x-1)<1e-5));assert.deepEqual(inlandRockGain([0,0,0],0),[1,1,1]);assert.ok(inlandRockGain([0,0,0]).every(x=>x>.45&&x<.5));assert.ok(inlandRockGain([1,1,1]).every(x=>x<2));
const pose=new T.Object3D();pose.position.set(roadX(0)-60,0,0);pose.scale.set(3,2,3);pose.updateMatrix();assert.equal(inlandRockWeight(pose.matrix,pose.position.toArray()),0);pose.position.x=30;pose.updateMatrix();assert.equal(inlandRockWeight(pose.matrix,pose.position.toArray()),1);assert.equal(inlandRockWeight(pose.matrix,[30,0,120]),0);
const pool=m=>({count:m.count,mat:m.instanceMatrix.array.slice(0,m.count*16),color:m.instanceColor?.array.slice(0,m.count*3),geometryPos:m.geometry.attributes.position.array,geometryCol:m.geometry.attributes.color.array});
const snap=w=>JSON.stringify([...w.tiles].map(([id,t])=>[id,t.rocks,t.woodlandRocks||[],t.stonegate?true:false]));
function budget(root){let draws=0,triangles=0;root.traverseVisible(o=>{if(!o.isMesh||!o.geometry?.attributes.position)return;const n=o.isInstancedMesh?o.count:1;if(!n)return;const g=o.geometry,c=Math.min(g.index?.count??g.attributes.position.count,g.drawRange.count);draws+=Array.isArray(o.material)?Math.max(1,g.groups.length):1;triangles+=Math.floor(c/3)*n;});return{draws,triangles};}
let sampled=0,minOffset=Infinity,maxSelected=0,stonegate=0,shore=0,all=[];
const m=new T.Matrix4(),v=new T.Vector3(),c=new T.Vector3();
w.stonegatePreview=prior.stonegatePreview=true;
for(const z of [-6888,-6800,-6750,-6700,-6600,-6552,-768,0,768]){
 w.refill(z);prior.refill(z);assert.deepEqual(pool(w.rocks),pool(prior.rocks));assert.equal(snap(w),snap(prior));assert.deepEqual(budget(w.root),budget(prior.root));
 const p=w.rocks.geometry.attributes.position;let near=0;const cam=[roadX(z)+((z<=-6552&&z>=-6888)?30:0),8,z];
 for(let i=0;i<w.rocks.count;i++){
  w.rocks.getMatrixAt(i,m);c.setFromMatrixPosition(m);const k=inlandRockWeight(m,cam);
  if(c.x-roadX(c.z)<0){assert.equal(k,0);shore++;}if(!(k>.001))continue;near++;
  for(let j=0;j<p.count;j++){
   v.fromBufferAttribute(p,j).applyMatrix4(m);const o=v.x-roadX(v.z);minOffset=Math.min(minOffset,o);sampled++;assert.ok(o>10,'inland-only conservative clearance');assert.ok(v.y>WATER+.3,'not underwater');assert.ok(!queryDrivability(v.x,v.z).drivable,'no highway/pull-off collidable driving zone');
   if(z<=-6552&&z>=-6888){assert.ok(!stonegateReserved(o,v.z,0),'does not alter reserved Stonegate road);');stonegate++;}
  }
 }
 assert.ok(near>0);maxSelected=Math.max(maxSelected,near);all.push({z,near,budget:budget(w.root)});
 assert.equal(w.rocks.material,w.rockMatHigh);w.root.traverse(o=>{if(o!==w.rocks&&o.isMesh)assert.notEqual(o.material,w.rockMatHigh);});
}
const fake=new T.Texture(),normal=new T.Texture();w._photoUniforms.uCoastCliffAlbedo.value=fake;w._photoUniforms.uCoastCliffNormal.value=normal;w._photoUniforms.uCoastCliffMix.value=1;assert.equal(shader.uniforms.uInlandRockMap.value,fake);assert.equal(shader.uniforms.uInlandRockMix.value,1);let materialDisposed=0,textureDisposed=0;w.rockMatHigh.addEventListener('dispose',()=>materialDisposed++);fake.addEventListener('dispose',()=>textureDisposed++);
w.setQuality('low');prior.setQuality('low');w.refill(0);prior.refill(0);assert.equal(w.rocks.material,w.propMat);assert.deepEqual(pool(w.rocks),pool(prior.rocks));assert.deepEqual(budget(w.root),budget(prior.root));w.setQuality('high');assert.equal(w.rocks.material,w.rockMatHigh);w.dispose();prior.dispose();assert.equal(materialDisposed,1);assert.equal(textureDisposed,0);
const oldMatch=globalThis.matchMedia;globalThis.matchMedia=()=>({matches:true});assert.equal(inlandRockDesktop(),false);const mobile=new World(new T.Scene(),'high');assert.equal(mobile.rocks.material,mobile.propMat);mobile.dispose();globalThis.matchMedia=oldMatch;
console.log(JSON.stringify({status:'PASS',exactV171:sha(exactV171),immediateComparator:sha(old),sameAssetSHA:'8c3b279a3c4f5836b6e44f8269daa84e78ec1d8964eb900c46f1f344c97076e4',sampledVertices:sampled,shoreFallbackInstances:shore,stonegateSampledVertices:stonegate,minOriginalClearance:minOffset,maxNearRockInstances:maxSelected,extraDraws:0,extraTriangles:0,newFetches:0,extraSamples:'3 albedo samples eligible near desktop High only',shader:'actual Lambert template injection; native WebGL compile/pixels NOT tested',all}));
