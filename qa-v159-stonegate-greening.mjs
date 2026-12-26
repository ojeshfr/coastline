import {reverseV180Road} from './qa-support/v180-world-pin.mjs';
import {reverseV178World} from './qa-support/v178-world-pin.mjs';
import {reverseV172Shoulder} from './qa-support/v172-shoulder-pin.mjs';
import {reverseV171World} from './qa-support/v171-world-pin.mjs';
import {reverseV164Massif} from './qa-support/v164-massif-pin.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import { roadX } from './docs/road.js';
import { STONEGATE_CHUNK_IDS, projectStonegate } from './docs/stonegate-route.js';
import { stonegateReserved } from './docs/stonegate-terrain.js';
import { stonegateMeadowFields, stonegateHillsideWeight, STONEGATE_GREEN_LIMITS } from './docs/stonegate-greening.js';

const url=new URL('./docs/world.js',import.meta.url);
const raw=readFileSync(url,'utf8');
const rawLF=raw.replaceAll('\r\n','\n'),sha=x=>createHash('sha256').update(x.replaceAll('\n','\r\n')).digest('hex');
let pinned=reverseV171World(reverseV172Shoulder(reverseV178World(reverseV180Road(rawLF))));for(const a of ["import { buildStonegateGreening, appendStonegateGreening } from './stonegate-greening.js';\n","if(bypass&&!mobile)tile.stonegateGreening=buildStonegateGreening(tile,{z0,surface:props.surface,water:WATER,allowed:(o,z,pad)=>!blocked(o,z,pad)});\n"," if(!mobile)appendStonegateGreening(this);\n"]){assert.equal(pinned.split(a).length,2);pinned=pinned.replace(a,'');}
assert.equal(sha(reverseV164Massif(pinned)),'44c26bb46d75bd09c136e5891cb049fefc6b3d9a0818fcb1eaaa0b2f20052bd1','independent lamp+road world excluding greening');
let exactV156=reverseV164Massif(pinned);for(const a of ["\nimport {TownScanLamps,registerScanLampFallback} from './town-scan-lamps.js';","if(b===tile.prop&&tile.townScanLampSites)registerScanLampFallback(tile,geo);","this._townScanLamps=new TownScanLamps(this);","this._townScanLamps?.suspend();","this._townScanLamps?.beforeEvict(t);","this._townScanLamps?.sync(z,phase);","this._townScanLamps?.dispose();","\nimport {buildStonegateDetails} from './stonegate-road-detail.js';","if(bypass)tile.stonegateDetails=buildStonegateDetails(tile,id,mobile,{surface:props.surface,box,tint,mult});\n"]){assert.equal(exactV156.split(a).length,2);exactV156=exactV156.replace(a,'');}
assert.equal(sha(exactV156),'12c350353722ab2c448fb440622bb501560fa48f8f7412c4087e39c5a2d481c1','exact V156 still pinned');
const source=raw.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const before=source.replace(/^import \{ buildStonegateGreening, appendStonegateGreening \} from .*\r?\n/m,'')
 .replace(/^if\(bypass&&!mobile\)tile\.stonegateGreening=buildStonegateGreening\([^\n]*\r?\n/m,'')
 .replace(/^ if\(!mobile\)appendStonegateGreening\(this\);\r?\n/m,'');
assert.notEqual(before,source);assert.ok(!before.includes('buildStonegateGreening')&&!before.includes('appendStonegateGreening'));
const load=async src=>import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {makeTile,tileSurface};').toString('base64'));
const a=await load(before),b=await load(source);
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
function host(quality,preview){return {quality,stonegatePreview:preview,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshLambertMaterial()]))};}
function make(mod,h,id){const t=mod.makeTile(h,id);const ground=t.group.children.find(m=>m.material===h.landMat||m.material===h.landMatLow);return {tile:t,ground:ground.geometry};}
function sameArray(x,y,msg){assert.equal(x.length,y.length,msg);for(let i=0;i<x.length;i++)assert.equal(x[i],y[i],`${msg} ${i}`);}
function geometryEqual(x,y,except=[]){
 const keys=Object.keys(x.attributes).sort();assert.deepEqual(keys,Object.keys(y.attributes).sort());
 sameArray(x.index.array,y.index.array,'indices');
 for(const k of keys)if(!except.includes(k))sameArray(x.attributes[k].array,y.attributes[k].array,k);
}
function unchanged(x,y){
 assert.equal(x.tile.group.children.length,y.tile.group.children.length);
 for(let i=0;i<x.tile.group.children.length;i++)geometryEqual(x.tile.group.children[i].geometry,y.tile.group.children[i].geometry);
 for(const k of ['plants','groundcover','rocks','woodlandCanopy','woodlandUnderstory'])assert.deepEqual(x.tile[k],y.tile[k],k);
}
const report={};
const on=host('high',true);const lush=new Map();
for(const id of STONEGATE_CHUNK_IDS){
 const old=make(a,on,id),now=make(b,on,id),p=now.tile.stonegateGreening;
 assert.ok(p?.vertices>500&&p.trees.length>80&&p.shrubs.length>120);
 assert.ok(p.trees.length<=STONEGATE_GREEN_LIMITS.treesPerTile&&p.shrubs.length<=STONEGATE_GREEN_LIMITS.shrubsPerTile);
 const rebuilt=make(b,on,id);assert.deepEqual(rebuilt.tile.stonegateGreening,p,'deterministic seeded placement');
 assert.equal(now.tile.group.children.length,old.tile.group.children.length,'no added tile draws');
 geometryEqual(old.ground,now.ground,['color','coastSwardTag']);
 for(let i=0;i<old.tile.group.children.length;i++){const mesh=old.tile.group.children[i];if(mesh.geometry!==old.ground)geometryEqual(mesh.geometry,now.tile.group.children[i].geometry);}
 for(const k of ['plants','groundcover','rocks','woodlandCanopy','woodlandUnderstory'])assert.deepEqual(old.tile[k],now.tile[k],k+' unchanged');
 const pos=now.ground.attributes.position.array,c0=old.ground.attributes.color.array,c1=now.ground.attributes.color.array,s0=old.ground.attributes.coastSwardTag.array,s1=now.ground.attributes.coastSwardTag.array,cl=old.ground.attributes.coastCliffTag.array,gravel=old.ground.attributes.coastFloorTag.array;
 let touched=0,oldGreen=0,newGreen=0,oldClimate=0,newClimate=0,minClear=Infinity,nearTrees=0,nearShrubs=0,maxRootError=0,maxSlope=0;
 const stride=now.tile.terrainStride;
 for(let i=0;i<pos.length/3;i++){const j=i*3;if(c0[j]===c1[j]&&c0[j+1]===c1[j+1]&&c0[j+2]===c1[j+2]&&s0[j]===s1[j]&&s0[j+1]===s1[j+1]&&s0[j+2]===s1[j+2])continue;
  const x=pos[j],z=pos[j+2],o=x-roadX(z);assert.ok(stonegateHillsideWeight(o,z)>0);assert.ok(!stonegateReserved(o,z,.6));assert.ok(cl[i*2]<.04501&&gravel[i*2+1]<=.02501);
  const slope=Math.max(Math.abs((pos[j+1]-pos[j-2])/(pos[j]-pos[j-3])),Math.abs((pos[j+4]-pos[j+1])/(pos[j+3]-pos[j])));assert.ok(slope<1.361);
  touched++;oldGreen+=c0[j+1]/Math.max(.001,c0[j]);newGreen+=c1[j+1]/Math.max(.001,c1[j]);oldClimate+=s0[j+1];newClimate+=s1[j+1];
 }
 assert.equal(touched,p.vertices);assert.ok(newGreen>oldGreen*1.14);assert.ok(newClimate>oldClimate*1.12);
 const probe={...now.tile,ground:{p:pos}},surface=(x,z)=>b.tileSurface(probe,id*192,x,z);
 for(const kind of ['trees','shrubs'])for(const site of p[kind]){
  const [slot,x,y,z,width,h,yaw,tint]=site,pad=width*.56,o=x-roadX(z),dist=projectStonegate(x,z).distance;
  assert.ok(kind==='trees'?[0,1,3,4].includes(slot):slot===5);assert.ok(Number.isFinite(y+h+yaw+tint)&&o>8.6+pad*1.2);
  assert.ok(!stonegateReserved(o,z,pad+.65)&&dist-pad>5.5);minClear=Math.min(minClear,dist-pad);
  const rootError=Math.abs(y+.05-surface(x,z));assert.ok(rootError<.0025);maxRootError=Math.max(maxRootError,rootError);
  const r=kind==='trees'?.55:.38,slope=Math.hypot((surface(x+r,z)-surface(x-r,z))/(2*r),(surface(x,z+r)-surface(x,z-r))/(2*r));assert.ok(slope<(kind==='trees'?.882:1.162));maxSlope=Math.max(maxSlope,slope);
  const rootRadius=Math.min(kind==='trees'?2.15:1.05,width*(kind==='trees'?.18:.24));
  for(const [rx,,rz,w,,len] of [...now.tile.rocks,...(now.tile.woodlandRocks||[])])assert.ok(Math.hypot(x-rx,z-rz)>=rootRadius+1.4*Math.max(w,len)-1e-6,'rock exclusion');
  if(o<75){if(kind==='trees')nearTrees++;else nearShrubs++;}
 }
 lush.set(id,now);report[id]={touched,trees:p.trees.length,shrubs:p.shrubs.length,nearTrees,nearShrubs,greenRatioBefore:+(oldGreen/touched).toFixed(3),greenRatioAfter:+(newGreen/touched).toFixed(3),climateBefore:+(oldClimate/touched).toFixed(3),climateAfter:+(newClimate/touched).toFixed(3),minClear,maxRootError,maxSlope};
 old.tile.group.traverse(o=>o.geometry?.dispose());rebuilt.tile.group.traverse(o=>o.geometry?.dispose());
}
const l=lush.get(-36),r=lush.get(-35),stride=l.tile.terrainStride;
for(const name of ['position','normal','color','coastSwardTag']){const left=l.ground.attributes[name].array,right=r.ground.attributes[name].array;for(let i=0;i<stride*3;i++)assert.ok(Math.abs(left[l.tile.terrainCount*stride*3+i]-right[i])<1e-4,name+' seam');}
for(const [quality,preview,ids] of [['high',false,[-36,-35]],['low',true,[-36,-35]],['high',true,[-37,-34]]]){
 const h=host(quality,preview);for(const id of ids){const x=make(a,h,id),y=make(b,h,id);assert.equal(y.tile.stonegateGreening,undefined);unchanged(x,y);x.tile.group.traverse(o=>o.geometry?.dispose());y.tile.group.traverse(o=>o.geometry?.dispose());}for(const m of mats)h[m].dispose();
}
for(const x of [0,33,100,-300])for(const z of [-6720,-6720+.0001,-6720-.0001]){const f=stonegateMeadowFields(x,z);assert.ok(Object.values(f).every(v=>v>=0&&v<=1));}
// Actual streamed Three.js foliage instances, not a synthetic pool. Append after
// all prior owners and compare every pre-existing transform/color prefix.
const wa=new a.World(new T.Scene(),'high'),wb=new b.World(new T.Scene(),'high');wa.stonegatePreview=wb.stonegatePreview=true;
const windows=[];
for(const facing of [1,-1])for(let id=-43;id<=-28;id++){
 const z=id*192+.5;wa.refill(z,facing);wb.refill(z,facing);
 const present=STONEGATE_CHUNK_IDS.filter(id=>wb.tiles.has(id));
 let baselineInstances=0,newInstances=0,extraTris=0,extraDraws=0;
 for(let slot=0;slot<wa.foliage.length;slot++){
  const old=wa.foliage[slot],now=wb.foliage[slot];assert.ok(now.count>=old.count);
  sameArray(old.instanceMatrix.array.slice(0,old.count*16),now.instanceMatrix.array.slice(0,old.count*16),'existing matrices');
  if(old.instanceColor)sameArray(old.instanceColor.array.slice(0,old.count*3),now.instanceColor.array.slice(0,old.count*3),'existing colors');
  baselineInstances+=old.count;newInstances+=now.count;
  extraTris+=(now.count-old.count)*now.geometry.index.count/3*(now.castShadow?2:1);
  if(now.count&&!old.count)extraDraws+=now.castShadow?2:1;
 }
 const adds=newInstances-baselineInstances,expected=present.reduce((sum,id)=>{const p=wb.tiles.get(id).stonegateGreening;return sum+(p?.trees.length||0)+(p?.shrubs.length||0);},0);
 assert.ok(extraTris<=25000&&extraDraws<=3);
 assert.equal(adds,expected,'no frame-distance or pool-cap pop when resident');
 windows.push({z,facing,resident:present,baselineInstances,newInstances,added:adds,extraTrisIncludingShadow:extraTris,extraDrawsIncludingShadow:extraDraws});
}
assert.ok(windows.some(w=>w.added===590));
report.stream=windows;
const sites=[...lush.values()].flatMap(({tile})=>[...tile.stonegateGreening.trees,...tile.stonegateGreening.shrubs]);
assert.equal(new Set(sites.map(p=>`${p[1]},${p[3]}`)).size,sites.length,'unique jittered world cells');
let maxLocalMacroDelta=0,macroLow=1,macroHigh=0;
for(let z=-6840;z<=-6600;z+=5)for(let x=0;x<=175;x+=5){const m=stonegateMeadowFields(x,z).macro;macroLow=Math.min(macroLow,m);macroHigh=Math.max(macroHigh,m);maxLocalMacroDelta=Math.max(maxLocalMacroDelta,Math.abs(m-stonegateMeadowFields(x+.25,z).macro));}
assert.ok(macroHigh-macroLow>.45&&maxLocalMacroDelta<.05,'broad continuous non-uniform macro field');
report.density={uniqueWorldSites:sites.length,macroLow,macroHigh,maxLocalMacroDelta};
wa.dispose();wb.dispose();for(const {tile} of lush.values())tile.group.traverse(o=>o.geometry?.dispose());for(const k of mats)on[k].dispose();
console.log(JSON.stringify({ok:true,...report},null,2));
