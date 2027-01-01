import assert from 'node:assert/strict';
import * as THREE from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {roadX,roadY} from './docs/road.js';
import {L,lookoutWeight} from './docs/offroad-surface.js';

const scene=new THREE.Scene(),world=new World(scene);
const p=new THREE.Vector3(5,.55,0),aim=new THREE.Vector3(5,.1,-22);
world.setHeadlight(p,aim,true);
assert.ok(world._roadRetroUniforms.uRoadLampDirection.value.z<-.99);
world.setHeadlight(p,aim,false);
assert.equal(world._roadRetroUniforms.uRoadLampDirection.value.length(),0);
let vertices=0,minOffset=Infinity;
for(const quality of ['high','low']){
 world.setQuality(quality);
 for(const zone of [0,-2,-4,-6,-8,-10,-12,-14,-16,-18]){
  world.refill(zone*L+15);
  for(const id of [zone,zone-1]){
   const tile=world.tiles.get(id);
   const meshes=tile.group.children.filter(m=>m.geometry.attributes.coastLens);
   assert.equal(meshes.length,1);
   const {coastLens,position}=meshes[0].geometry.attributes;
   assert.equal(coastLens.count,position.count);
   const kinds=[0,0,0,0];
   for(let i=0;i<position.count;i++){
    const lens=coastLens.getX(i);
    if(!lens)continue;
    kinds[lens]++;vertices++;
    const z=position.getZ(i),y=position.getY(i)-roadY(z),off=position.getX(i)-roadX(z);
    minOffset=Math.min(minOffset,Math.abs(off));
    assert.ok(Math.abs(off)>8.12);
    if(lens===2){
     assert.ok(Math.abs(off+8.38+10.9*lookoutWeight(z))<1.3);
     assert.ok(y>.93&&y<1.16);
    }else{
     assert.ok(Math.abs(off-8.45)<.13);
     assert.ok(y>0&&y<2.35);
    }
   }
   assert.ok(kinds[1]>0);
   assert.equal(kinds[2],quality==='high'?128:64);
   if(id===-1)assert.equal(kinds[3],160);
   if([-3,-4,-7,-13].includes(id))assert.equal(kinds[3],0);
  }
 }
}
world.dispose();
assert.equal(scene.children.length,0);
console.log({vertices,minOffset});
