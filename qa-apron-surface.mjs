import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {roadX} from './docs/road.js';
const scene=new T.Scene(),w=new World(scene,'high');
// Every tagged apron vertex in the window must belong to the given pull-off tile.
function apron(zc,tileId,z0,z1){
 w.update(zc,0,.57);
 assert.ok(w.tiles.has(tileId),'missing tile '+tileId);
 let tagged=0;
 for(const [id,t] of w.tiles)for(const mesh of t.group.children){
  const uv=mesh.geometry.attributes.coastStoneUv,p=mesh.geometry.attributes.position;
  if(!uv)continue;
  for(let i=0;i<uv.count;i++)if(uv.getZ(i)===6){
   tagged++;assert.equal(id,tileId);assert.equal(mesh.material,w.propMatHigh);
   assert.ok(p.getZ(i)>=z0&&p.getZ(i)<=z1);
   assert.ok(p.getX(i)-roadX(p.getZ(i))<-8.0);
   assert.ok(Math.abs(p.getX(i)-uv.getX(i))<.001);
   assert.ok(Math.abs(p.getZ(i)-uv.getY(i))<.001);
  }
 }
 assert.equal(tagged,72);
}
apron(-96,-1,-150,-42);
apron(-2784,-15,-2838,-2730);
// Tile -19 is the next periodic overlook repeat: it is not drivable and stays flat.
w.update(-3552,0,.57);
const repeat=w.tiles.get(-19);
assert.equal(repeat.feature,'overlook');
for(const mesh of repeat.group.children){
 const uv=mesh.geometry.attributes.coastStoneUv;
 if(uv)for(let i=0;i<uv.count;i++)assert.notEqual(uv.getZ(i),6,'periodic repeat has detailed paving');
}
assert.equal(w._masonryUniforms.uApronMap.value,w.roadMap);
assert.equal(w._masonryUniforms.uApronWetness,w._roadWetUniforms.uRoadWetness);
const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>'};
w.propMatHigh.onBeforeCompile(shader);
assert.match(shader.fragmentShader,/texture2D\(uApronMap,auv\)/);
assert.match(shader.fragmentShader,/vCoastStoneUv.z>4.5&&vCoastStoneUv.z<5.5\)totalEmissiveRadiance/);
w.setQuality('low');
for(const z of [-96,-2784]){
 w.update(z,0,.57);
 for(const t of w.tiles.values())for(const mesh of t.group.children)assert.ok(!mesh.geometry.attributes.coastStoneUv);
}
w.dispose();assert.equal(w._masonryUniforms.uApronMap.value,null);
console.log('PASS two drivable pull-offs only, exact metre UVs, same atlas, no new mesh; High-only material and disposal');
