import {reverseV180Road} from './qa-support/v180-world-pin.mjs';
import {reverseV178World} from './qa-support/v178-world-pin.mjs';
import {reverseV172Shoulder} from './qa-support/v172-shoulder-pin.mjs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import * as T from './docs/vendor/three.module.js';
import {GroundCover,coverGeometry} from './docs/groundcover.js';
import {STONEGATE_COVER_LIMITS} from './docs/stonegate-understory.js';
import {reverseV176Understory} from './qa-support/v176-understory-pin.mjs';
import {roadX} from './docs/road.js';
import {projectStonegate,stonegateOffset} from './docs/stonegate-route.js';
import {stonegateReserved} from './docs/stonegate-terrain.js';
import {stonegateRibbonContains} from './docs/stonegate-render.js';
// The pre-V176 GroundCover file is byte-identical in V160 and V171;
// reuse the local historical object and independently pin its exact SHA.
const base='6e7ba24ccde4a45f84ff8609387e7bb435a5adfd',oldFile=p=>execFileSync('git',['show',base+':'+p],{encoding:'utf8',cwd:new URL('.',import.meta.url)});
const source=fs.readFileSync(new URL('./docs/world.js',import.meta.url),'utf8'),beforeWorld=reverseV176Understory(source.replaceAll('\r\n','\n'));
const exactV171=reverseV172Shoulder(reverseV178World(reverseV180Road(source)));
const sourcePin=createHash('sha256').update(exactV171).digest('hex')==='ebc63c62c861ec8ac9b98476eb617cf5cee5b85cf0231681981f45fa57d3e5d2';
assert(sourcePin,'exact V171 source restored after reversing independently verified combined overlays');
function data(src,path,replacements={},exports=''){
 const url=new URL(path,import.meta.url);
 return 'data:text/javascript;base64,'+Buffer.from(src.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+(replacements[p]||new URL(p,url).href)+b).replaceAll('import.meta.url',JSON.stringify(url.href))+'\n'+exports).toString('base64');
}
const priorCover=oldFile('docs/groundcover.js');
assert.equal(createHash('sha256').update(priorCover).digest('hex'),'c596dfb20feb9f3d096a360931902556d5301b3614bd95ac6f4435e0c416fa4e');
const beforeCoverURL=data(priorCover,'./docs/groundcover.js'),oldCover=await import(beforeCoverURL);
const previous=await import(data(beforeWorld,'./docs/world.js',{'./groundcover.js':beforeCoverURL},'export {makeTile,tileSurface};'));
const current=await import(data(source,'./docs/world.js',{},'export {makeTile,tileSurface};'));
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
function host(quality,stonegatePreview){return {quality,stonegatePreview,_cottage:{variant:'sculta'},tiles:new Map(),...Object.fromEntries(mats.map(k=>[k,new T.MeshBasicMaterial({side:T.DoubleSide})]))};}
let verticesCompared=0,cardCount=0,footprintChecks=0,rootChecks=0,minRoad=Infinity,minC1=Infinity,minSpacing=Infinity,maxRootYError=0,area=0;
const mapA=new Map(),mapB=new Map(),highA=host('high',true),highB=host('high',true);
function eq(x,y,label){assert.equal(x.length,y.length,label);assert.deepEqual(x,y,label);}
function tileEqual(a,b){
 assert.equal(a.group.children.length,b.group.children.length);
 for(let i=0;i<a.group.children.length;i++){const x=a.group.children[i].geometry,y=b.group.children[i].geometry;
  eq(x.index.array,y.index.array,'indices');assert.deepEqual(Object.keys(x.attributes).sort(),Object.keys(y.attributes).sort());
  for(const k of Object.keys(x.attributes))eq(x.attributes[k].array,y.attributes[k].array,k);
  verticesCompared+=x.attributes.position.count;
 }
 for(const k of ['plants','groundcover','rocks','woodlandCanopy','woodlandUnderstory','woodlandRocks','stonegateGreening','stonegateDetails','landmarkGroves','successionCover','heroes'])assert.deepEqual(a[k],b[k],k);
}
const tileMetrics=[];
const t0=performance.now();for(let id=-43;id<=-28;id++)mapA.set(id,previous.makeTile(highA,id));const t1=performance.now();
for(let id=-43;id<=-28;id++)mapB.set(id,current.makeTile(highB,id));const t2=performance.now();
const all=[];
for(const [id,b] of mapB){
 tileEqual(mapA.get(id),b);
 if(![-36,-35].includes(id)){assert.equal(b.stonegateUnderstory,undefined);continue;}
 const p=b.stonegateUnderstory,again=current.makeTile(highB,id);
 assert.deepEqual(p,again.stonegateUnderstory,'determinism');assert.equal(p.length,STONEGATE_COVER_LIMITS.tile);
 for(const m of again.group.children)m.geometry.dispose();
 const longitudinal=new Set(),lateral=new Set(),species={},bands={};let tileArea=0;
 const obst=[...b.plants,...(b.landmarkGroves?.members||[]),...(b.woodlandCanopy||[]),...(b.woodlandUnderstory||[]),...b.stonegateGreening.trees,...b.stonegateGreening.shrubs]
  .map(([s,x,,z,w])=>[x,z,Math.max(.14,Math.min(1.30,w*(s<5?.08:.32)))]);
 obst.push(...[...b.groundcover,...(b.groundcover.drifts||[]),...(b.successionCover?.members||[])].map(([s,x,,z,w])=>[x,z,Math.max(.14,Math.min(1.1,w*.34))]));
 obst.push(...[...b.rocks,...(b.woodlandRocks||[])].map(([x,,z,w,,d])=>[x,z,Math.max(.15,Math.min(5.2,Math.max(w,d)*.95))]));
 for(const row of p){
  const [slot,x,y,z,w,h,a,k,band]=row,o=x-roadX(z),lat=o-stonegateOffset(z),pad=w*.60+.13,rootR=Math.max(.20,Math.min(.72,w*.36));
  assert([0,1,4,5].includes(slot)&&w>0&&h>=.26&&h<=.78&&k>=.84&&k<=.99&&z>id*192+1.25&&z<(id+1)*192-1.25);
  assert(lat>=6.9&&lat<=47&&o-pad>9.2&&!stonegateReserved(o,z,pad+.70));minC1=Math.min(minC1,o-pad);
  const proj=projectStonegate(x,z);minRoad=Math.min(minRoad,Math.abs(proj.lateral)-pad);assert(Math.abs(proj.lateral)-pad>5.5);
  const actualY=current.tileSurface(b,id*192,x,z),err=Math.abs(actualY-y-.034);maxRootYError=Math.max(err,maxRootYError);assert(err<.001);
  for(let j=0;j<8;j++){const a=j*Math.PI/4,px=x+Math.cos(a)*pad,pz=z+Math.sin(a)*pad;assert(!stonegateRibbonContains(px,pz)&&px-roadX(pz)>8.3);footprintChecks++;}
  for(const [px,pz,r] of obst){assert(Math.hypot(x-px,z-pz)+1e-8>=r+rootR,'existing plant/rock clearance');rootChecks++;}
  for(const other of all){const R=Math.max(.20,Math.min(.72,other[4]*.36)),dist=Math.hypot(x-other[1],z-other[3]);assert(dist+1e-8>=R+rootR,'new root overlap');minSpacing=Math.min(minSpacing,dist);}
  all.push(row);longitudinal.add(Math.floor(z/12));lateral.add(Math.floor(lat/4));species[slot]=(species[slot]||0)+1;bands[band]=(bands[band]||0)+1;cardCount++;tileArea+=w*h;area+=w*h;
 }
 assert(longitudinal.size>=12&&lateral.size>=9);
 assert(species[1]>95&&species[0]+species[4]>20);
 assert.equal(bands[6],104);assert.equal(bands[7],56);
 tileMetrics.push({id,count:p.length,area:tileArea,species,bands,zBins:longitudinal.size,lateralBins:lateral.size});
}
// Nearby card spacing varies widely rather than evenly spaced rows.
const nearest=all.map((a,i)=>Math.min(...all.filter((_,j)=>i!==j).map(b=>Math.hypot(a[1]-b[1],a[3]-b[3])))).sort((a,b)=>a-b);
assert(nearest[Math.floor(.8*nearest.length)]-nearest[Math.floor(.2*nearest.length)]>.6);
for(const quality of ['low','high'])for(const preview of [false,true])if(quality==='low'||!preview){
 const A=host(quality,preview),B=host(quality,preview);
 for(const id of [-36,-35,0]){const a=previous.makeTile(A,id),b=current.makeTile(B,id);tileEqual(a,b);assert.equal(b.stonegateUnderstory,undefined);for(const t of [a,b])for(const m of t.group.children)m.geometry.dispose();}
}
function cover(C,G){const c=new C();c.mesh=new T.InstancedMesh(G(),new T.MeshBasicMaterial(),1024);return c;}
let maxExtra=0,maxCount=0,prefixChecks=0;
const windows=[];
for(let id=-39;id<=-32;id++)for(const face of [-1,1]){
 const lo=id-(face<0?2:6),hi=id+(face<0?6:2);
 const a={...highA,tiles:new Map([...mapA].filter(([z])=>z>=lo&&z<=hi))},b={...highB,tiles:new Map([...mapB].filter(([z])=>z>=lo&&z<=hi))};
 const A=cover(oldCover.GroundCover,oldCover.coverGeometry),B=cover(GroundCover,coverGeometry);
 A.refill(a,id);B.refill(b,id);const old=A.mesh.count,now=B.mesh.count,extra=now-old;
 const target=[id,id-1,id+1].reduce((n,t)=>n+(b.tiles.get(t)?.stonegateUnderstory?.length||0),0);
 assert.equal(extra,Math.min(target,1024-old,STONEGATE_COVER_LIMITS.visible));
 for(const [k,x,y,size] of [['matrix',A.mesh.instanceMatrix,B.mesh.instanceMatrix,16],['color',A.mesh.instanceColor,B.mesh.instanceColor,3],['row',A.mesh.geometry.attributes.coverRow,B.mesh.geometry.attributes.coverRow,1]]){eq(x.array.slice(0,old*size),y.array.slice(0,old*size),'baseline '+k);prefixChecks+=old;}
 assert.equal(B.mesh.geometry.index.count,18);assert.equal(B.mesh.instanceMatrix.count,1024);
 const version=B.mesh.instanceMatrix.version;B.refill(b,id);assert.equal(B.mesh.instanceMatrix.version,version);
 // Preview disabled: no authored additions, no displacement of baseline.
 b.stonegatePreview=false;B.refill(b,id);assert.equal(B.mesh.count,old);
 b.quality='low';B.sync(b);assert.equal(B.mesh.count,0);assert.equal(B.mesh.visible,false);
 maxExtra=Math.max(maxExtra,extra);maxCount=Math.max(maxCount,now);windows.push({id,face,old,now,extra});
 for(const c of [A,B]){c.mesh.geometry.dispose();c.mesh.material.dispose();c.mesh.dispose();}
}
assert.equal(cardCount,320);assert.equal(maxExtra,320);assert(maxCount<=1024);
for(const t of [...mapA.values(),...mapB.values()])for(const m of t.group.children)m.geometry.dispose();
console.log(JSON.stringify({ok:true,sourcePin,cardCount,newTriangles:maxExtra*6,maxCount,maxExtra,verticesCompared,rootChecks,footprintChecks,prefixChecks,minRoad,minC1,minSpacing,maxRootYError,area,nearestP20:nearest[64],nearestP80:nearest[256],tiles:tileMetrics,windows,build16TileMs:[t1-t0,t2-t1],nativeVisualQA:false},null,2));
