import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {roadX} from './docs/road.js';
const scene=new T.Scene(),w=new World(scene,'high');
// Loaded windows may overlap: every detailed apron must belong to a known open tile.
function apron(zc,tileId,z0,z1){
 w.update(zc,0,.57);
 assert.ok(w.tiles.has(tileId),'missing tile '+tileId);
 let tagged=0; const counts=new Map(),bounds=new Map([[-1,[-150,-42]],[-15,[-2838,-2730]],[-19,[-3606,-3498]]]);
 for(const [id,t] of w.tiles)for(const mesh of t.group.children){
  const uv=mesh.geometry.attributes.coastStoneUv,p=mesh.geometry.attributes.position;
  if(!uv)continue;
  for(let i=0;i<uv.count;i++)if(uv.getZ(i)===6){
   assert.ok(bounds.has(id),`unexpected detailed apron on tile ${id}`); counts.set(id,(counts.get(id)||0)+1); if(id===tileId)tagged++; assert.equal(mesh.material,w.propMatHigh);
   const [lo,hi]=bounds.get(id); assert.ok(p.getZ(i)>=lo&&p.getZ(i)<=hi); if(id===tileId)assert.ok(p.getZ(i)>=z0&&p.getZ(i)<=z1);
   assert.ok(p.getX(i)-roadX(p.getZ(i))<-8.0);
   assert.ok(Math.abs(p.getX(i)-uv.getX(i))<.001);
   assert.ok(Math.abs(p.getZ(i)-uv.getY(i))<.001);
  }
 }
 assert.equal(tagged,72); for(const [id,count] of counts)assert.equal(count,72,`apron tile ${id}`);
}
apron(-96,-1,-150,-42);
apron(-2784,-15,-2838,-2730);
apron(-3552,-19,-3606,-3498);
// The next still-closed periodic overlook stays flat.
w.update(-6240,0,.57);
const repeat=w.tiles.get(-33);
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
for(const z of [-96,-2784,-3552]){
 w.update(z,0,.57);
 for(const t of w.tiles.values())for(const mesh of t.group.children)assert.ok(!mesh.geometry.attributes.coastStoneUv);
}
w.dispose();assert.equal(w._masonryUniforms.uApronMap.value,null);
console.log('PASS three drivable pull-offs only, exact metre UVs, same atlas, no new mesh; High-only material and disposal');
