import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import * as T from './docs/vendor/three.module.js';
import {GroundCover,coverGeometry,coverCandidates,plantCover,groundcoverMaterial,COVER_WIDTH as W,COVER_HEIGHT as H} from './docs/groundcover.js';
import {coastRegion} from './docs/coast-regions.js';
const f=fs.readFileSync(new URL('./docs/assets/environment/groundcover-views.webp',import.meta.url));assert.equal(f.toString('ascii',8,12),'WEBP');assert.equal(createHash('sha256').update(f).digest('hex'),'a1033afcaf0aa2d430cb726860fc8b62cba2be95ce17485baf9dc1913ad07ce7');
assert.equal(f.toString('ascii',12,16),'VP8X');assert.equal(1+f.readUIntLE(24,3),W);assert.equal(1+f.readUIntLE(27,3),H);assert(f[20]&16);
const geo=coverGeometry();assert.equal(geo.attributes.position.count,12);assert.equal(geo.index.count,18);const uv=geo.attributes.uv;
assert(geo.attributes.coverRow.isInstancedBufferAttribute);assert.equal(geo.attributes.coverRow.count,1024);
for(let s=0;s<6;s++)for(let a=0;a<3;a++)for(let i=0;i<4;i++){
 const u=uv.getX(a*4+i),v=uv.getY(a*4+i)-s/6;assert(u>a/3&&u<(a+1)/3);assert(v<1-s/6&&v>1-(s+1)/6);
}
geo.dispose();
const map=new T.Texture(),col=new T.Color(.6,.8,.7),mat=groundcoverMaterial(map,col);
assert.equal(mat.map,map);assert.equal(mat.color,col);assert(mat.forceSinglePass&&mat.alphaTest>0&&mat.alphaTest<.5);let shader={vertexShader:T.ShaderLib.basic.vertexShader};
mat.onBeforeCompile(shader);assert(shader.vertexShader.includes('attribute float coverRow;'));assert(shader.vertexShader.includes('vMapUv.y -= coverRow;'));assert(shader.vertexShader.includes('#include <uv_vertex>'));assert(T.ShaderChunk.uv_vertex.includes('vMapUv'));assert(T.ShaderChunk.uv_pars_vertex.includes('vMapUv'));
assert.equal(mat.customProgramCacheKey(),'coastline-cover-rows-v1');mat.dispose();
function makeWorld(){
 const w={quality:'high',foliageMap:map,foliageMat:{color:col},root:new T.Group(),zone:0,tiles:new Map()};
 for(let i=-4;i<=4;i++)w.tiles.set(i,{id:i,mobile:false,groundcover:[[0,10,1,i*192,.5,.9,0,1,1],[2,12,1,i*192,1.1,1.8,1,.9,0]]});
 return w;
}
const w=makeWorld(),c=new GroundCover();let cb,url;const l={load(u,f){url=u;cb=f;}};
w.quality='low';c.request(w,l);assert(!c.requested);
w.quality='high';c.request(w,l);assert(url.endsWith('groundcover-views.webp'));w.quality='low';cb({width:W,height:H});assert.equal(c.mesh,null);
w.quality='high';w.tiles.get(0).mobile=true;c.sync(w);const m=c.mesh;assert(m.isInstancedMesh&&m.visible);assert.equal(m.count,0);assert(!m.castShadow&&!m.receiveShadow);assert.equal(c.zone,null);
w.tiles.get(0).mobile=false;c.refill(w,0);assert.equal(m.count,12);assert.equal(c.zone,0);assert.equal(w.root.children.length,1);
assert.equal(m.geometry.attributes.coverRow.getX(0),0);assert(Math.abs(m.geometry.attributes.coverRow.getX(1)-2/6)<1e-6);
let version=m.instanceMatrix.version;c.refill(w,0);assert.equal(m.instanceMatrix.version,version,'no same-zone rebuild');
w.quality='low';c.sync(w);assert(!m.visible&&m.count===0);assert.equal(c.zone,null);
w.quality='high';c.sync(w);assert(m.visible&&m.count===12);
let d=0;for(const o of [m,m.geometry,m.material,m.material.map])o.addEventListener('dispose',()=>d++);c.dispose(w);c.dispose(w);assert.equal(d,4);assert.equal(w.root.children.length,0);
// Stale callbacks and wrong images remain fail-closed.
for(const late of [false,true]){const n=new GroundCover();n.request(w,l);if(late)n.dispose(w);cb({width:late?W:W-1,height:H});assert.equal(n.mesh,null);assert.equal(n.image,null);}
function seed(i,j,k){let a=Math.imul(i,73856093)^Math.imul(j,19349663)^Math.imul(k,83492791);a=Math.imul(a^(a>>>16),2246822507);return((a^(a>>>13))>>>0)/4294967296;}
let count=0;for(let i=-35;i<5;i++){
 const at=z=>({r:coastRegion(z),village:z<-1000&&z>-5000?.3:0,bridge:0,edge:27,cut:{weight:.3,toe:13.1}});
 const all=coverCandidates(i,seed,at);assert.deepEqual(all,coverCandidates(i,seed,at));assert(all.every(o=>o.z>=i*192&&o.z<(i+1)*192&&o.w>0&&o.h>0&&o.slot>=0&&o.slot<6));count+=all.length;
 const options={id:i,h2:seed,at,surface:()=>1,roadX:()=>0,allowed:()=>true,rocks:[],plants:[],water:-11.5};assert(plantCover(options).length>0);assert.equal(plantCover({...options,allowed:()=>false}).length,0);assert.equal(plantCover({...options,surface:()=>-20}).length,0);assert.equal(plantCover({...options,surface:(x,z)=>x*20+10000}).length,0);
 assert.equal(coverCandidates(i,seed,z=>({...at(z),bridge:1})).length,0);
}
console.log('PASS six-species 18-view pinned alpha atlas, 6-triangle geometry with instance UV row, shader hook contract, late-load failure and same-zone Low re-enable, deterministic/ground-slope/bridge constraints ('+count+' candidates).');