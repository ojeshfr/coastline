import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {roadX} from './docs/road.js';
const scene=new T.Scene(),w=new World(scene,'high');
w.update(-96,0,.57);
let tagged=0;
for(const [id,t] of w.tiles)for(const mesh of t.group.children){
 const uv=mesh.geometry.attributes.coastStoneUv,p=mesh.geometry.attributes.position;
 if(!uv)continue;
 for(let i=0;i<uv.count;i++)if(uv.getZ(i)===6){
  tagged++;assert.equal(id,-1);assert.equal(mesh.material,w.propMatHigh);
  assert.ok(p.getZ(i)>=-150&&p.getZ(i)<=-42);
  assert.ok(p.getX(i)-roadX(p.getZ(i))<-8.0);
  assert.ok(Math.abs(p.getX(i)-uv.getX(i))<.001);
  assert.ok(Math.abs(p.getZ(i)-uv.getY(i))<.001);
 }
}
assert.equal(tagged,72);
assert.equal(w._masonryUniforms.uApronMap.value,w.roadMap);
assert.equal(w._masonryUniforms.uApronWetness,w._roadWetUniforms.uRoadWetness);
const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>'};
w.propMatHigh.onBeforeCompile(shader);
assert.match(shader.fragmentShader,/texture2D\(uApronMap,auv\)/);
assert.match(shader.fragmentShader,/vCoastStoneUv.z>4.5&&vCoastStoneUv.z<5.5\)totalEmissiveRadiance/);
w.setQuality('low');w.update(-96,0,.57);
for(const t of w.tiles.values())for(const mesh of t.group.children)assert.ok(!mesh.geometry.attributes.coastStoneUv);
w.dispose();assert.equal(w._masonryUniforms.uApronMap.value,null);
console.log('PASS first-pull-off only, exact metre UVs, same atlas, no new mesh; High-only material and disposal');
