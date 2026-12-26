import {reverseV181StreetDetail,townModuleURL} from './qa-support/v181-street-detail-pin.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
const url=new URL('./docs/world.js',import.meta.url);
const source=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const townURL=new URL('./docs/coastal-town.js',import.meta.url),priorTown=reverseV181StreetDetail(readFileSync(townURL,'utf8'));
const {terrainHeight:h,makeTile}=await import('data:text/javascript;base64,'+Buffer.from(source.replace(townURL.href,townModuleURL(priorTown,townURL))+'\nexport {terrainHeight,makeTile};').toString('base64'));
const digest=a=>createHash('sha256').update(JSON.stringify(a)).digest('hex');
let near=[],low=[],outside=[],far=[],cross=[],steep=[];
for(let z=-4224;z<=-3648;z+=4){for(let o=-50;o<=46;o+=.5)near.push(h(o,z,false));for(let o=-60;o<=170;o+=2)low.push(h(o,z,true));for(let o=132;o<=180;o+=1)far.push(h(o,z,false));}
for(const z of [-4600,-4400,-4300,-4240,-4224,-3648,-3630,-3600,-3400])for(let o=-50;o<=170;o+=1)outside.push(h(o,z,false));
// Exact V90 e1902ec baseline over these identical coordinates, not estimates.
assert.equal(digest(near),'ca66fa5767b054e7277d31b820def5fdd39ba1e4153434e2fd72bb1fcb2974e6');
assert.equal(digest(low),'cb14e6a15c241fc5ccf811a524fd1ac7a7db354680e1138d119e354adf67c8ad');
assert.equal(digest(outside),'32c2a77188b429a5573dd607670337e3380d9ee35fcc06d250b38b0debf5ea77');
assert.equal(digest(far),'7be54f54d2a6a02c866d5c1cc44508f1cb7b979689482546d3eb969299fbc8a6');
for(let z=-4223;z<-3648;z+=2)for(let o=46;o<132;o+=.5){const a=h(o,z,false),b=h(o+.5,z,false),s=Math.abs(b-a)/.5;assert.ok(Number.isFinite(s));cross.push(s);if(o<62)steep.push(s);}
const stats=a=>{a.sort((a,b)=>a-b);return {max:a.at(-1),p95:a[Math.floor(a.length*.95)]};};const slope=stats(steep),transition=stats(cross);
assert.ok(slope.p95<1.8&&slope.max<2.0,`town shelf grade ${JSON.stringify(slope)}`);
assert.ok(transition.p95<1.65&&transition.max<3,`whole transition grade ${JSON.stringify(transition)}`);
// No step introduced at lateral boundaries or at the town's z seams.
for(let z=-4223;z<-3648;z+=4)for(const o of [46,132])assert.ok(Math.abs(h(o+.001,z,false)-h(o-.001,z,false))<.025);
for(const z of [-4224,-3648])for(let o=46;o<=132;o+=2)assert.ok(Math.abs(h(o,z+.001,false)-h(o,z-.001,false))<.025);
// Actual production Float32 tiles: original building/sidewalk/prop counts and finite terrain.
const names=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];const host=q=>({quality:q,_cottage:{variant:'sculta'},...Object.fromEntries(names.map(k=>[k,new T.MeshLambertMaterial()]))});
let tiles=[];
for(const quality of ['high','low']){const w=host(quality);for(const id of [-20,-21,-22]){const t=makeTile(w,id),info=t.coastalTown;const floor=t.group.children.find(m=>m.material===(quality==='high'?w.landMat:w.landMatLow));assert.ok(floor&&floor.geometry.attributes.position.array.every(Number.isFinite));assert.equal(info.buildingCount,(quality==='high'?{'-20':11,'-21':11,'-22':12}:{'-20':9,'-21':11,'-22':12})[id]);const added=(info.balconyLife??[]).reduce((n,r)=>n+r.triangles,0);assert.equal(added,quality==='high'?{'-20':268,'-21':844,'-22':524}[id]:0,'exact independently verified V174 balcony additions only');assert.equal(info.triangles-added,(quality==='high'?{'-20':22594,'-21':22741,'-22':19325}:{'-20':468,'-21':408,'-22':406})[id],'original geometry count unchanged outside V174');if(quality==='high')assert.equal(info.doorstepAccessCount,{'-20':5,'-21':7,'-22':6}[id]);tiles.push({id,quality,triangles:floor.geometry.index.count/3,buildings:info.buildingCount});t.group.traverse(o=>o.geometry?.dispose());}for(const k of names)w[k].dispose();}
console.log(JSON.stringify({ok:true,slopeBefore:{p95:3.192551110247692,max:3.9023107304638245},slopeAfter:slope,wholeBefore:{p95:2.38925633506296,max:3.9023107304638245},wholeAfter:transition,exactNearSamples:near.length,exactLowSamples:low.length,exactOutsideSamples:outside.length,exactFarSamples:far.length,tiles}));
