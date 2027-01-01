import assert from 'node:assert/strict';
import {Scene,DataTexture,RedFormat} from './docs/vendor/three.module.js';
import {SnowBed,WIDTH,ROWS,FRESH} from './docs/snow-bed.js';
import {World} from './docs/world.js';
import {DriftEffects} from './docs/drift-effects.js';

const bed=new SnowBed(),map=new DataTexture(null,WIDTH,ROWS,RedFormat);
const target={_snowMap:map,_roadRetroUniforms:{uBedCenter:{value:null}}};
const upload=()=>World.prototype.syncSnowBed.call(target,bed);
bed.focus(-31);upload();const first=map.version;
upload();assert.equal(map.version,first);
bed.stamp(.8,-31,.82);bed.stamp(-.8,-31,.78);upload();
assert.equal(map.version,first+1);
const pixels=map.image.data;
assert.equal(pixels.length,393216);
const row=(-31*8&2047)*WIDTH;
for(const x of [-.8,.8]){
 const k=row+Math.floor((x/15+.5)*WIDTH);
 assert.ok(pixels[k]>180);
 assert.ok(pixels[k+2]<FRESH||pixels[k+3]<FRESH);
}
bed.focus(-287);upload();assert.ok(pixels.every(x=>x===FRESH));
bed.focus(-31);upload();assert.ok(pixels.some(x=>x>180));
map.dispose();
function plume(power){
 const scene=new Scene(),fx=new DriftEffects(scene);
 assert.ok(fx._snowParticle(0,-31,power,0,-25,0,0,0,1));
 const [,v,p]=fx._partAttrs;
 const result=[v.getX(0),v.getY(0),p.getX(0),p.getZ(0)];
 fx.dispose();assert.equal(scene.children.length,0);return result;
}
const a=plume(.18),b=plume(.96);
assert.ok(b.every((v,i)=>v>a[i]));
console.log('Two tire cuts, rims, world wrap, texture reuse and spray velocity, size and opacity passed',a,b);
