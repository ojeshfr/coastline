// Real production GLTF parser, near village swap, hysteresis, eviction and Low budget.
import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';import {GLTFLoader} from './docs/vendor/loaders/GLTFLoader.js';import {World} from './docs/world.js';import {validBeaconGLB,planBeacon} from './docs/lighthouse-hero.js';
globalThis.self=globalThis;const images=[],closed=[];
globalThis.createImageBitmap=async blob=>{const b=new Uint8Array(await blob.arrayBuffer());let w=0,h=0;
 if(b[0]===137&&b[1]===80){const d=new DataView(b.buffer);w=d.getUint32(16);h=d.getUint32(20);}
 else{assert.equal(b[0],255);for(let p=2;p<b.length;){if(b[p]!==255){p++;continue;}const k=b[p+1];if([0xc0,0xc2].includes(k)){h=b[p+5]*256+b[p+6];w=b[p+7]*256+b[p+8];break;}if(k===0xd9||k===0xda)break;const n=b[p+2]*256+b[p+3];p+=2+n;}}
 assert.ok(w&&h);const i=images.length;images.push([w,h]);return {width:w,height:h,close(){closed.push(i)}};};
const bytes=fs.readFileSync(new URL('./docs/assets/environment/lighthouse-runtime.glb',import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),'43e14e37c163728a9587c636043e193464d097ccde0afdb3c2538ea97631d270');
const ab=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);assert.ok(validBeaconGLB(ab));assert.ok(!validBeaconGLB(ab.slice(0,-5)));const model=await new GLTFLoader().parseAsync(ab,'');
let tri=0,draw=0;model.scene.traverse(o=>{if(o.isMesh){tri+=o.geometry.index.count/3;draw++;}});assert.equal(tri,9802);assert.equal(draw,14);
const scene=new T.Scene(),w=new World(scene,'high');w.update(-1632,.016,.58);const site=w.tiles.get(-9).beacon;assert.ok(site?.geometry);assert.ok(site.clear>6);assert.ok(site.max-site.min<.4);assert.equal(site.geometry.drawRange.start,0);assert.equal(site.geometry.drawRange.count,site.fallbackCount+site.commonCount);
assert.ok(w._beacon.attach(model.scene));assert.equal(w._beacon.active,site);assert.equal(site.geometry.drawRange.start,site.fallbackCount);assert.equal(site.geometry.drawRange.count,site.commonCount);
model.scene.traverse(o=>{if(o.isMesh){assert.equal(o.castShadow,false);assert.ok(!o.material.transmission);}});
w._beacon.sync(site.z+300);assert.equal(w._beacon.active,site);w._beacon.sync(site.z+331);assert.equal(w._beacon.active,null);assert.equal(site.geometry.drawRange.start,0);w._beacon.sync(site.z+265);assert.equal(w._beacon.active,site);
let disposed=false;site.geometry.addEventListener('dispose',()=>{assert.equal(site.geometry.drawRange.start,0);disposed=true});w.update(-100000,.01,.58);assert.ok(disposed&&w._beacon.active===null);
w.setQuality('low');w.update(-1632,.01,.58);assert.equal(w._beacon.asset,null);assert.equal(w._beacon.requested,false);assert.equal(w.tiles.get(-9).beacon,undefined);assert.equal(new Set(closed).size,images.length);w.dispose();assert.equal(scene.children.length,0);
console.log('PASS first beacon exact 9,802 triangles / 14 draws; grounded, no transmission pass, near/far fallback, eviction and Low disposal.', {images:images.length,ground:site.max-site.min,clear:site.clear});
