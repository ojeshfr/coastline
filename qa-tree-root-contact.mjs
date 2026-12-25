
import assert from 'node:assert/strict';import * as T from './docs/vendor/three.module.js';import {World} from './docs/world.js';
const f=Math.fround,key=(x,y,z)=>[f(x),f(y),f(z)].join(',');
const world=new World(new T.Scene(),'high');world.update(-2025,.016,.57);
let roots=0,maxError=0,props=0;
for(const t of world.tiles.values()){
 const mature=t.plants.filter(p=>p[0]<5),centers=new Map();
 for(const p of mature){const [,x,y,z]=p,e=Math.abs(world.planarSurfaceHeight(x,z)-y-.05);assert(e<.00004);maxError=Math.max(maxError,e);roots++;centers.set(key(x,y+.071,z),p);}
 const m=t.group.children.find(m=>m.material===world.propMatHigh);if(!m)continue;props++;
 const a=m.geometry.attributes.position;
 for(let i=0;i<a.count-7;i++){const p=centers.get(key(a.getX(i),a.getY(i),a.getZ(i)));if(!p)continue;const [,x,,z,w]=p,s=w*.16;
  let fan=true;for(let k=0;k<=6;k++){const q=-k*Math.PI*2/6;if(a.getX(i+k+1)!==f(x+s*Math.cos(q))||a.getZ(i+k+1)!==f(z+s*.8*Math.sin(q))){fan=false;break;}}
  assert(!fan,'raised contact hex unexpectedly returned');
 }
}
assert(roots>300&&props>0);
const olive=world._oliveHero.sites[0].plant;assert.equal(olive,world.tiles.get(-11).plants[63]);assert.equal(olive[0],0);
assert(world.foliage.slice(0,5).every(m=>m.castShadow&&m.count>0));
world.setQuality('low');world.update(-2025,.016,.57);assert(world.foliage.every(m=>!m.castShadow));world.dispose();
console.log(JSON.stringify({actualMatureRoots:roots,maxRootErrorMm:maxError*1000,oldRaisedHexFans:0,existingMatureShadowCasters:true,nearOliveSiteUnchanged:true,qualitySwitch:true},null,2));
