import {reverseV180Road} from './qa-support/v180-world-pin.mjs';
import {reverseV178World} from './qa-support/v178-world-pin.mjs';
import {reverseV172Shoulder} from './qa-support/v172-shoulder-pin.mjs';
import {reverseV171World} from './qa-support/v171-world-pin.mjs';
import {reverseV164Massif} from './qa-support/v164-massif-pin.mjs';
// Actual canonical pavement/terrain and exact pre-detail V156 world proof.
// No renderer required. Native matched road camera is a separate gate.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {roadX} from './docs/road.js';
import {stonegateChunkMesh,stonegateRibbonContains} from './docs/stonegate-render.js';
import {projectStonegate,STONEGATE_ASPHALT_HALF_WIDTH,STONEGATE_CHUNK_IDS} from './docs/stonegate-route.js';
import {stonegateDetailHeight,STONEGATE_DASH_PERIOD,STONEGATE_EDGE_CENTER} from './docs/stonegate-road-detail.js';
const sha=b=>createHash('sha256').update(b).digest('hex'),url=new URL('./docs/world.js',import.meta.url),src=readFileSync(url,'utf8').replaceAll('\r\n','\n');
let old=src,pinWorld=reverseV171World(reverseV172Shoulder(reverseV178World(reverseV180Road(src))));for(const x of ["\nimport {buildStonegateDetails} from './stonegate-road-detail.js';",'if(bypass)tile.stonegateDetails=buildStonegateDetails(tile,id,mobile,{surface:props.surface,box,tint,mult});\n']){assert.equal(old.split(x).length,2);old=old.replace(x,'');assert.equal(pinWorld.split(x).length,2);pinWorld=pinWorld.replace(x,'');}
assert.equal(sha(reverseV164Massif(pinWorld).replaceAll('\n','\r\n')),'59266ababe3c16cb625837926fb5b854864d482e4a817b5e9092484c06cfa850','independent lamp+greening world excluding road details');
let exactV156=reverseV164Massif(pinWorld);for(const a of ["\nimport {TownScanLamps,registerScanLampFallback} from './town-scan-lamps.js';","if(b===tile.prop&&tile.townScanLampSites)registerScanLampFallback(tile,geo);","this._townScanLamps=new TownScanLamps(this);","this._townScanLamps?.suspend();","this._townScanLamps?.beforeEvict(t);","this._townScanLamps?.sync(z,phase);","this._townScanLamps?.dispose();","import { buildStonegateGreening, appendStonegateGreening } from './stonegate-greening.js';\n","if(bypass&&!mobile)tile.stonegateGreening=buildStonegateGreening(tile,{z0,surface:props.surface,water:WATER,allowed:(o,z,pad)=>!blocked(o,z,pad)});\n"," if(!mobile)appendStonegateGreening(this);\n"]){assert.equal(exactV156.split(a).length,2);exactV156=exactV156.replace(a,'');}
assert.equal(sha(exactV156.replaceAll('\n','\r\n')),'12c350353722ab2c448fb440622bb501560fa48f8f7412c4087e39c5a2d481c1','exact V156 still pinned');
const load=s=>import('data:text/javascript;base64,'+Buffer.from(s.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href))+'\nexport {makeTile};').toString('base64'));
const now=await load(src),before=await load(old),mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const host=(quality,stonegatePreview)=>({quality,stonegatePreview,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshBasicMaterial({side:T.DoubleSide})]))});
const hash=g=>{const h=createHash('sha256');for(const n of Object.keys(g.attributes).sort())h.update(Buffer.from(g.attributes[n].array.buffer));if(g.index)h.update(Buffer.from(g.index.array.buffer));return h.digest('hex');};
const c1x=z=>{const a=Math.floor(z/6)*6;return roadX(a)+(roadX(a+6)-roadX(a))*(z-a)/6;};
const isClear=(x,z)=>x-c1x(z)>8.2&&!stonegateRibbonContains(x,z);
const sampleTri=(p,u,v)=>p[0].map((x,i)=>x+(p[1][i]-x)*u+(p[2][i]-x)*v);
function heightInTriangle(x,z,a,b,c){const bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2],det=bx*cz-bz*cx;if(Math.abs(det)<1e-12)return null;const u=((x-a[0])*cz-(z-a[2])*cx)/det,v=(bx*(z-a[2])-bz*(x-a[0]))/det;if(u< -1e-6||v< -1e-6||u+v>1+1e-6)return null;return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);}
// Independent pavement source; no use of detail module's bin implementation.
const originalTriangles=STONEGATE_CHUNK_IDS.flatMap(id=>{const m=stonegateChunkMesh(id),out=[];for(let i=0;i<m.indices.length;i+=3)out.push(m.indices.slice(i,i+3).map(j=>m.positions[j]));return out;});
function roadHeight(x,z){for(const t of originalTriangles){const h=heightInTriangle(x,z,...t);if(h!==null)return h;}return null;}
function terrainHeight(t,x,z){const p=t.g.attributes.position,pos=i=>[p.getX(i),p.getY(i),p.getZ(i)],{terrainStep:step,terrainStride:stride,terrainCount:count,id}=t.tile,j=Math.max(0,Math.min(count-1,Math.floor((z-id*192)/step)));for(let n=0;n<stride-1;n++){const a=j*stride+n,b=a+stride,d=a+1,c=b+1;for(const tri of [[a,b,d],[b,c,d]]){const h=heightInTriangle(x,z,...tri.map(pos));if(h!==null)return h;}}return null;}
function triangles(g,r){const p=g.attributes.position,ix=g.index,out=[];for(let k=r.indexStart;k<r.indexStart+r.indexCount;k+=3){const q=[ix.getX(k),ix.getX(k+1),ix.getX(k+2)].map(i=>[p.getX(i),p.getY(i),p.getZ(i)]);out.push(q);}return out;}
const probes=[[0,0],[1,0],[0,1],[.5,0],[0,.5],[.5,.5],[.25,.25],[1/3,1/3]];
const totals=[];let roadChecks=0,terrainChecks=0;
for(const quality of ['high','low']){
 const w=host(quality,true),made=new Map(),counts={quality,drawDelta:0,extraTriangles:0,center:0,edges:0,shoulder:0,repairs:0,posts:0,drains:0};
 for(const id of STONEGATE_CHUNK_IDS){const t=now.makeTile(w,id),base=before.makeTile(w,id),d=t.stonegateDetails;assert.ok(d&&d.centerQuads>=5&&d.edgeQuads>=20&&d.shoulderQuads>=20,'actual road detail missing '+JSON.stringify(d));assert.deepEqual(t.stonegate,base.stonegate);assert.equal(t.group.children.length,base.group.children.length);
  const prop=t.group.children.find(o=>o.material===(quality==='low'?w.propMat:w.propMatHigh)),other=base.group.children.find(o=>o.material===prop.material),ground=t.group.children.find(o=>o.material===(quality==='low'?w.landMatLow:w.landMat));assert.ok(prop&&other&&ground);
  for(const o of t.group.children){const b=base.group.children.find(x=>x.material===o.material);assert.ok(b);if(o!==prop){assert.equal(hash(o.geometry),hash(b.geometry),'original road/land/foam/sign exact');continue;}const g=o.geometry,oldg=b.geometry;assert.deepEqual(g.drawRange,oldg.drawRange);assert.equal(d.vertexStart,oldg.attributes.position.count);assert.equal(d.indexStart,oldg.index.count);for(const n of Object.keys(oldg.attributes)){assert.equal(g.attributes[n].itemSize,oldg.attributes[n].itemSize);assert.deepEqual(g.attributes[n].array.slice(0,oldg.attributes[n].array.length),oldg.attributes[n].array,'original prop prefix '+n);}assert.deepEqual(g.index.array.slice(0,oldg.index.count),oldg.index.array);assert.equal(g.index.count-oldg.index.count,d.indexCount);}
  made.set(id,{tile:t,g:ground.geometry,prop:prop.geometry,d});for(const g of base.group.children)g.geometry.dispose();counts.extraTriangles+=d.indexCount/3;counts.center+=d.centerQuads;counts.edges+=d.edgeQuads;counts.shoulder+=d.shoulderQuads;counts.repairs+=d.repairQuads;counts.posts+=d.posts.length;counts.drains+=d.drains.length;
 }
 const onTerrain=(x,z)=>{const id=Math.floor(z/192),t=made.get(id);return t?terrainHeight(t,x,z):null;};
 for(const {tile,prop,d} of made.values()){
  for(const k of ['paint','repair'])for(const tri of triangles(prop,d.ranges[k]))for(const [u,v] of probes){const [x,y,z]=sampleTri(tri,u,v),h=roadHeight(x,z);assert.ok(h!==null&&y-h>.006&&y-h<.029,"paint is not on exact paved triangles "+[x,y,z,h]);assert.ok(x-c1x(z)>8.0);assert.ok(Math.abs(stonegateDetailHeight(x,z)-h)<1e-6);roadChecks++;}
  for(const tri of triangles(prop,d.ranges.shoulder)){
   const [x,y,z]=sampleTri(tri,1/3,1/3),route=projectStonegate(x,z);assert.ok(route&&Math.abs(route.lateral)>3.245&&Math.abs(route.lateral)<4.03,'gravel overlaps active driving area');
   for(const [u,v] of probes){const [x,y,z]=sampleTri(tri,u,v),h=onTerrain(x,z);assert.ok(h!==null&&y-h>=-.025&&y-h<.125,'gravel floating/terrain overlap '+[x,y,z,h]);terrainChecks++;}
  }
  for(const s of d.posts){assert.ok(Math.abs(s.lateral)>4.4&&isClear(s.x,s.z));assert.ok(s.y<=s.supportMin-.024&&s.supportMax-s.supportMin<=.13);assert.ok(onTerrain(s.x,s.z)-s.y>=0&&onTerrain(s.x,s.z)-s.y<.16);}
  for(const tri of triangles(prop,d.ranges.posts))for(const [u,v] of probes){const [x,y,z]=sampleTri(tri,u,v);assert.ok(isClear(x,z),'post or reflector touches asphalt');}
  for(const tri of triangles(prop,d.ranges.drain))for(const [u,v] of probes){const [x,y,z]=sampleTri(tri,u,v),h=onTerrain(x,z);assert.ok(isClear(x,z)&&h!==null&&Math.abs(y-h)<.06,'floating/road-overlapping drainage grille');terrainChecks++;}
  // Actual appended geometry contains every declared seam edge corner.
  const attr=prop.attributes.position,r=d.ranges.paint;assert.equal(d.seamPoints.length,4);for(const p of d.seamPoints){let hit=false;for(let i=r.vertexStart;i<r.vertexStart+r.vertexCount;i++)if(Math.hypot(attr.getX(i)-p[0],attr.getY(i)-p[1],attr.getZ(i)-p[2])<.001){hit=true;break;}assert.ok(hit,'actual paint seam vertex missing');}
 }
 assert.deepEqual(made.get(-36).d.seamPoints,made.get(-35).d.seamPoints,'both actual chunk seams share exact paint coordinates');
 assert.ok(counts.posts>=2&&counts.extraTriangles<1600&&counts.drawDelta===0);
 if(quality==='low')assert.equal(counts.repairs+counts.drains,0);else assert.ok(counts.repairs>=2&&counts.drains>=1);
 totals.push(counts);for(const {tile} of made.values())tile.group.traverse(o=>o.geometry?.dispose());for(const n of mats)w[n].dispose();
 // Non-preview and neighboring tile must be EXACT untouched in both modes.
 for(const [id,sg] of [[-35,false],[-34,true]]){const h=host(quality,sg),t=now.makeTile(h,id),b=before.makeTile(h,id);assert.equal(t.stonegateDetails,undefined);assert.deepEqual(t.group.children.map(o=>hash(o.geometry)),b.group.children.map(o=>hash(o.geometry)));for(const g of [...t.group.children,...b.group.children])g.geometry.dispose();for(const n of mats)h[n].dispose();}
}
console.log(JSON.stringify({ok:true,totals,roadChecks,terrainChecks}));
