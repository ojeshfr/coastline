import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {FoliageViews,FOLIAGE_ATLAS_WIDTH as W,FOLIAGE_ATLAS_HEIGHT as H} from './docs/foliage-views.js';
import {createStemIndex,hillsideCanopyField,coastalCandidates} from './docs/coastal-planting.js';
import {coastRegion} from './docs/coast-regions.js';
const path=new URL('./docs/assets/environment/foliage-orthoviews.webp',import.meta.url),webp=fs.readFileSync(path);
assert.equal(webp.toString('ascii',0,4),'RIFF');assert.equal(webp.toString('ascii',8,12),'WEBP');
assert.equal(createHash('sha256').update(webp).digest('hex'),'6a3e5d2d19586bbc6d9bb9e7525e95ea0458bcf4dcc76cfa35caca75fe7e64f7');
assert.equal(webp.toString('ascii',12,16),'VP8L');assert.equal(webp[20],0x2f);const bits=webp.readUInt32LE(21);assert.equal(1+(bits&0x3fff),W);assert.equal(1+((bits>>>14)&0x3fff),H);assert.ok((bits>>>28)&1,'alpha channel');
function host(){
 const cards=Array.from({length:8},(_,i)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:36},(_,j)=>i+j),3));g.setAttribute('uv',new T.Float32BufferAttribute(Array(24).fill(0),2));g.setIndex([0,1,3,1,2,3,4,5,7,5,6,7,8,9,11,9,10,11]);return g;});
 const foliageMap=new T.Texture(),foliageMat=new T.MeshBasicMaterial({map:foliageMap}),foliage=cards.map(g=>new T.InstancedMesh(g,foliageMat,2));
 return {quality:'high',foliageMap,foliageMat,foliageHigh:cards,foliageLow:cards.map((g,i)=>i<5?g.clone():null),foliage};}
const w=host(),f=new FoliageViews();let callback,url,pending=0;w._beginTextureLoad=()=>{pending++;let settled=false;return ()=>{if(!settled){pending--;settled=true;}};};
const loader={load(u,f){url=u;callback=f;}};
w.quality='low';f.request(w,loader);assert(!f.requested);assert.equal(pending,0);
w.quality='high';f.request(w,loader);assert.equal(pending,1);assert(url.endsWith('/assets/environment/foliage-orthoviews.webp'));w.quality='low';callback({width:W,height:H});assert.equal(pending,0);
for(let i=0;i<6;i++)assert.equal(w.foliage[i].material,w.foliageMat);
w.quality='high';f.sync(w);for(let i=0;i<8;i++){const m=w.foliage[i],orig=w.foliageHigh[i];if(i>=6){assert.equal(m.geometry,orig);assert.equal(m.material,w.foliageMat);continue;}
 assert.equal(m.material.color,w.foliageMat.color);assert.notEqual(m.material,w.foliageMat);assert.equal(m.material.map,f.map);
 assert.deepEqual(m.geometry.attributes.position.array,orig.attributes.position.array);assert.deepEqual(m.geometry.index.array,orig.index.array);
 const uv=m.geometry.attributes.uv;for(let a=0;a<3;a++){const col=i%3*3+a,row=Math.floor(i/3);for(let j=0;j<4;j++){const u=uv.getX(4*a+j),v=uv.getY(4*a+j);assert(u>col/9&&u<(col+1)/9&&v>1-(row+1)/2&&v<1-row/2);}}
}
let releases=0;for(const q of [f.mat,f.map,...f.geometry])q.addEventListener('dispose',()=>releases++);f.dispose();f.dispose();assert.equal(releases,8);
for(const mode of ['invalid','late']){const s=new FoliageViews();s.request(w,loader);if(mode==='late')s.dispose();callback({width:mode==='late'?W:W+1,height:H});assert.equal(s.mat,null);}
const idx=createStemIndex([[2,4,0,-1,8,10,0,1]]);assert(!idx.accept(4.1,-.9,2));assert(idx.accept(11,-.9,1));assert(!idx.accept(11,-.9,1));
function seed(i,j,k){let a=Math.imul(i,73856093)^Math.imul(j,19349663)^Math.imul(k,83492791);a=Math.imul(a^(a>>>16),2246822507);return((a^(a>>>13))>>>0)/4294967296;}
let count=0;for(let id=-32;id<5;id++){const zone=z=>({wood:.82,region:coastRegion(z),village:0,bridge:0,edge:38}),a=coastalCandidates(id,id*192,seed,zone);assert.deepEqual(a,coastalCandidates(id,id*192,seed,zone));for(const c of a){assert.ok(c.z>=id*192&&c.z<(id+1)*192&&c.slot>=0&&c.slot<6&&c.h>0&&c.w>0);assert.ok(hillsideCanopyField(c.off,c.z)>=0);count++;}assert.equal(coastalCandidates(id,id*192,seed,z=>({...zone(z),village:1})).length,0);}
console.log('PASS: pinned RGBA WebP, 18 atlas view cells, original geometry and Low/grass selection, load races/failure/disposal, deterministic habitat and spacing ('+count+' candidates).');