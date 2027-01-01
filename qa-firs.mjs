import assert from 'node:assert/strict';
import * as THREE from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {roadX} from './docs/road.js';
import {L} from './docs/offroad-surface.js';
const scene=new THREE.Scene(),world=new World(scene);
let checked=0,max=0;
const known=new Map();
for(const quality of ['high','low','high']){
 world.setQuality(quality);
 for(const id of [0,-1,-2,-3,-4,-5,-6,-7,-8,-9,-10,-11,-12,-13,-14,-15,-16,-17,-18,-19,-20,0]){
  world.refill(L*(id+.5),1);
  const {mesh}=world._firs;
  const entries=[...world.tiles].filter(([i])=>Math.abs(i-id)<=(quality==='high'?2:1)).flatMap(([,t])=>t.firs);
  assert.equal(entries.length,mesh.count);
  assert.ok(mesh.count<=mesh.instanceMatrix.count);
  let key=quality+':'+id,sites=world.tiles.get(id).firs;
  if(known.has(key))assert.deepEqual(sites,known.get(key));
  known.set(key,sites);
  if(id===-4||id===-3||id===-7||id===-13)assert.equal(sites.length,0);
  for(const t of sites){
   assert.ok(Object.values(t).every(Number.isFinite));
   assert.ok(t.z-id*L>=3&&t.z-id*L<=L-3);
   assert.ok(Math.abs(t.z-id*L-91)>=7);
   if(t.z<0&&t.z>-554)assert.ok(Math.abs(t.z+14+44*Math.round((-t.z-14)/44))>=2.4);
   for(let j=0;j<8;j++){
    const a=j*Math.PI/4;
    const offset=t.x+.5*t.w*Math.cos(a)-roadX(t.z+.5*t.w*Math.sin(a));
    assert.ok(offset>8.24,'branch clearance '+offset);
   }
   checked++;
  }
  max=Math.max(max,mesh.count);
 }
}
assert.ok(checked>180);assert.ok(known.get('high:-1').length>=8);
assert.ok(world._firs.mesh.geometry===world._firs.high);
world.dispose();
assert.equal(scene.children.length,0);
console.log({checked,max,capacity:150,sites:known.size});
