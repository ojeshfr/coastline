// Regression for Web-IDL receiver validation and fallback. No network access.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {YachtHero,validYachtGLB} from './docs/yacht-hero.js';
const realFetch=globalThis.fetch,oldSelf=globalThis.self,oldBitmap=globalThis.createImageBitmap;
const source=fs.readFileSync(new URL('./docs/assets/environment/yacht-runtime.glb',import.meta.url));
assert.equal(createHash('sha256').update(source).digest('hex'),'86c678189f6b5006d24f3330ad3ac9ac06b9c51e22b50a454af2f37c450a6e2d');
const ab=source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength);assert.ok(validYachtGLB(ab));
const closed=[],images=[];
globalThis.self=globalThis;
globalThis.createImageBitmap=async b=>{const d=new Uint8Array(await b.arrayBuffer());let w=0,h=0;if(d[0]===137&&d[1]===80){const v=new DataView(d.buffer);w=v.getUint32(16);h=v.getUint32(20);}else{assert.equal(d[0],255);for(let p=2;p<d.length;){if(d[p]!==255){p++;continue;}const k=d[p+1];if(k===0xc0||k===0xc2){h=d[p+5]*256+d[p+6];w=d[p+7]*256+d[p+8];break;}if(k===0xd9||k===0xda)break;p+=2+d[p+2]*256+d[p+3];}}assert.ok(w&&h);const i=images.length;images.push([w,h]);return{width:w,height:h,close(){closed.push(i);}};};
const make=()=>{const root=new T.Group(),geometry=new T.BufferGeometry(),site={id:-13,x:-30.3225,y:-11.555,z:-2399.4,scale:.82,geometry,fallbackCount:60,commonCount:300};geometry.setDrawRange(0,360);return{w:{root,tiles:new Map([[-13,{yacht:site}]]),quality:'high'},site};};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const settle=async predicate=>{for(let i=0;i<80;i++){if(predicate())return;await sleep(10);}throw Error('asset did not settle');};
let attempts=0,actualRequests=0;
const strictFetch=function(url,opts){const address=url?.url||String(url);if(address.startsWith("blob:nodedata:")||address.startsWith("data:"))return realFetch.call(globalThis,url,opts);attempts++;if(this!==globalThis)throw new TypeError('Illegal invocation');actualRequests++;assert.ok(String(url).endsWith('/assets/environment/yacht-runtime.glb'));assert.equal(opts.mode,'same-origin');assert.equal(opts.credentials,'same-origin');assert.equal(opts.signal.aborted,false);return Promise.resolve({ok:true,headers:{get:()=>String(ab.byteLength)},arrayBuffer:async()=>ab});};
try{
 globalThis.fetch=strictFetch;
 const {w,site}=make(),hero=new YachtHero(w,{browser:true});hero.sync(-2400,0);
 await settle(()=>hero.asset||hero.failed);
 assert.equal(attempts,1);assert.equal(actualRequests,1,'native fetch never reached network due invalid receiver');
 assert.ok(hero.asset&&!hero.failed&&hero.active===site&&hero.asset.visible);assert.equal(site.geometry.drawRange.start,60);assert.equal(site.geometry.drawRange.count,300);
 assert.equal(hero.asset.children.length,6);hero.sync(site.z+360);assert.equal(site.geometry.drawRange.start,0);assert.equal(site.geometry.drawRange.count,360);assert.ok(!hero.asset.visible);hero.sync(-2400);assert.ok(hero.asset.visible);hero.dispose();assert.equal(w.root.children.length,0);assert.equal(new Set(closed).size,images.length);
 // Injected fetcher retained unchanged (mock fallback controls remain supported).
 const b=make();let injected=0;const mock=function(){injected++;assert.equal(this,missing);return Promise.resolve({ok:false,headers:{get:()=>0}});};const missing=new YachtHero(b.w,{browser:true,fetcher:mock});assert.equal(missing.fetcher,mock);missing.sync(-2400);await settle(()=>missing.failed);assert.equal(injected,1);assert.ok(!missing.asset);assert.equal(b.site.geometry.drawRange.start,0);assert.equal(b.site.geometry.drawRange.count,360);missing.dispose();
 const lowFixture=make();lowFixture.w.quality='low';const low=new YachtHero(lowFixture.w,{browser:true});low.sync(-2400);assert.equal(low.requested,false);assert.equal(actualRequests,1);low.dispose();
 console.log('PASS native Window receiver simulation → valid GLB request/parse/6-draw swap; fallback restored; injected mock and Low preserved.');
}finally{globalThis.fetch=realFetch;if(oldSelf===undefined)delete globalThis.self;else globalThis.self=oldSelf;if(oldBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=oldBitmap;}
