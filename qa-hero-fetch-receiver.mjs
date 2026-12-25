// Browser-like receiver regression for original local hero loaders. No network, no writes.
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {YachtHero} from './docs/yacht-hero.js';
import {CottageHero} from './docs/cottage-hero.js';
import {LighthouseHero} from './docs/lighthouse-hero.js';
const savedFetch=globalThis.fetch;
const definitions=[
 [YachtHero,'request','yacht-runtime.glb'],
 [CottageHero,'_request','cottage-hero.glb'],
 [LighthouseHero,'request','lighthouse-runtime.glb']
];
const world=quality=>({root:new T.Group(),tiles:new Map(),quality});
let attempts=0,accepted=0;const wrong=[],received=[];
function strictWindowFetch(url,options){
 attempts++;if(this!==globalThis){wrong.push(String(url));throw new TypeError('Illegal invocation');}
 accepted++;received.push(String(url));assert.equal(options.mode,'same-origin');assert.equal(options.credentials,'same-origin');assert.equal(options.signal.aborted,false);
 // Explicit unavailable response proves that render fallback survives a
 // genuine request attempt. The separate actual asset tests decode GLBs.
 return Promise.resolve({ok:false,headers:{get(){return '0';}}});
}
try{
 globalThis.fetch=strictWindowFetch;
 for(const [Hero,method,asset] of definitions){
  const w=world('high'),h=new Hero(w,{browser:true}); // no injected fetcher
  await h[method]();
  assert.equal(h.requested,true);assert.equal(h.failed,true);assert.equal(h.asset,null);
  assert.equal(w.root.children.length,0);h.dispose();
 }
 assert.equal(attempts,3);assert.equal(accepted,3,'default native fetch did not receive Window/global receiver');assert.deepEqual(wrong,[]);
 for(const [, ,asset] of definitions)assert.ok(received.some(x=>x.endsWith('/assets/environment/'+asset)));
 // Preserve explicitly injected fetchers and no-network Economy.
 for(const [Hero,method] of definitions){
  let injected=0;const mock=function(){injected++;return Promise.resolve({ok:false,headers:{get(){return '0';}}});};
  const h=new Hero(world('high'),{browser:true,fetcher:mock});assert.strictEqual(h.fetcher,mock);await h[method]();assert.equal(injected,1);assert.equal(h.failed,true);h.dispose();
  const low=new Hero(world('low'),{browser:true});await low[method]();assert.equal(low.requested,false);low.dispose();
 }
 assert.equal(attempts,3);assert.equal(accepted,3);
 console.log('PASS all three default local hero constructors bind the Window receiver; expected unavailable fallback, injected fetcher identity and Low no-fetch preserved.');
}finally{globalThis.fetch=savedFetch;}
