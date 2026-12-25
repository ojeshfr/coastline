// Real production GLTF parser, near village swap, hysteresis, eviction and Low budget.
import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';import {GLTFLoader} from './docs/vendor/loaders/GLTFLoader.js';import {World} from './docs/world.js';import {validYachtGLB,prepareMooredYacht} from './docs/yacht-hero.js';
globalThis.self=globalThis;const images=[],closed=[];
globalThis.createImageBitmap=async blob=>{const b=new Uint8Array(await blob.arrayBuffer());let w=0,h=0;
 if(b[0]===137&&b[1]===80){const d=new DataView(b.buffer);w=d.getUint32(16);h=d.getUint32(20);}
 else{assert.equal(b[0],255);for(let p=2;p<b.length;){if(b[p]!==255){p++;continue;}const k=b[p+1];if([0xc0,0xc2].includes(k)){h=b[p+5]*256+b[p+6];w=b[p+7]*256+b[p+8];break;}if(k===0xd9||k===0xda)break;const n=b[p+2]*256+b[p+3];p+=2+n;}}
 assert.ok(w&&h);const i=images.length;images.push([w,h]);return {width:w,height:h,close(){closed.push(i)}};};
const bytes=fs.readFileSync(new URL('./docs/assets/environment/yacht-runtime.glb',import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),'86c678189f6b5006d24f3330ad3ac9ac06b9c51e22b50a454af2f37c450a6e2d');
const ab=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);assert.ok(validYachtGLB(ab));assert.ok(!validYachtGLB(ab.slice(0,-5)));const model=await new GLTFLoader().parseAsync(ab,'');
const world=new World(new T.Scene(),'high');world.update(-2400,.016,.58);const site=world.tiles.get(-13).yacht;assert.ok(site?.geometry);assert.ok(site.depth>2.27*.82+1);assert.ok(site.pierGap>1);assert.equal(site.geometry.drawRange.start,0);
assert.ok(world._yacht.attach(model.scene));assert.equal(world._yacht.active,site);assert.equal(site.geometry.drawRange.start,site.fallbackCount);assert.equal(site.geometry.drawRange.count,site.commonCount);
let tris=0,draws=0;world._yacht.asset.traverse(o=>{if(o.isMesh){tris+=o.geometry.index.count/3;draws++;assert.ok(!o.material.transmission&&!o.castShadow);}});assert.equal(tris,5359);assert.equal(draws,6);
world._yacht.sync(site.z+330,2);assert.equal(world._yacht.active,site);world._yacht.sync(site.z+351,3);assert.equal(world._yacht.active,null);assert.equal(site.geometry.drawRange.start,0);
world._yacht.sync(site.z+200,4);assert.equal(world._yacht.active,site);world.setQuality('low');world.update(-2400,.01,.58);assert.equal(world._yacht.asset,null);assert.equal(world.tiles.get(-13).yacht,undefined);assert.equal(new Set(closed).size,images.length);world.dispose();console.log('PASS actual moored yacht asset, 5359 triangles/6 merged draws, depth '+site.depth.toFixed(2)+'m, pier gap '+site.pierGap.toFixed(2)+'m, fallback and Low');
