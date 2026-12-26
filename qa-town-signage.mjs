import {reverseV181StreetDetail,townModuleURL} from './qa-support/v181-street-detail-pin.mjs';
import {reverseV174Balcony} from './qa-support/v174-balcony-pin.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {regionEntry,regionAtlasUV,createWayfindingAtlas,SHOP_SIGN_LABELS,shopLabelIndex,shopArtworkRect,shopLabelAtlasUV} from './docs/wayfinding.js';
const baseline='e3ae7412b03fb67809a572971d368cd8e4d5457f';
const url=new URL('./docs/world.js',import.meta.url),world=readFileSync(url,'utf8');
const rewrite=(source,u)=>source.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,u).href+b).replaceAll('import.meta.url',JSON.stringify(u.href));
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const oldTown=execFileSync('git',['show',baseline+':docs/coastal-town.js'],{encoding:'utf8'});
const baseTownURL=data(rewrite(oldTown,new URL('./docs/coastal-town.js',import.meta.url)));
const old=rewrite(world,url).replace(new URL('./coastal-town.js',url).href,baseTownURL);
const mod=s=>import(data(s+'\nexport {makeTile,roadX};'));

// Reverse just the three verified facade-helper hunks in the live V160 town,
// retaining every other source byte, including V157 lamp metadata.
// Independent source pins prevent normalizing away unrelated changes.
const townURL=new URL('./docs/coastal-town.js',import.meta.url);
const priorTown=reverseV181StreetDetail(readFileSync(townURL,'utf8'));
const currentTown=reverseV174Balcony(priorTown);
const sourceHash=x=>createHash('sha256').update(x.replaceAll('\r\n','\n').replaceAll('\n','\r\n')).digest('hex');
const one=(x,from,to='')=>{assert.equal(x.split(from).length,2,'unexpected or repeated scoped facade hunk');return x.replace(from,to);};
const helperStart='// Raised masonry casing with a genuine shallow return to the inset glass.';
const helperEnd='// Slim angled wrought-iron struts supporting sloped canvas awnings.';
assert.equal(currentTown.split(helperStart).length,2);assert.equal(currentTown.split(helperEnd).length,2);
const helper=currentTown.slice(currentTown.indexOf(helperStart),currentTown.indexOf(helperEnd));
let preFacade=one(currentTown,helper);
preFacade=one(preFacade,"      const windowStyle = Math.floor(h2(s.seed, f * 53 + i, 5391) * 3) % 3;\n      addInsetUpperWindow(b, p, faceX, -1, wcy, wz, ww, wh, trim, glass, mult, isLit, windowStyle);\n      if (stats && isLit) stats.litPanes++;\n      bx(faceX - 0.14, wcy - wh * 0.54, wz, 0.22, 0.09, ww + 0.26, trim, true);","      // Stone surround + recessed glass\n      bx(faceX - 0.05, wcy, wz, 0.10, wh + 0.18, ww + 0.18, trim);\n      bx(faceX - 0.08, wcy, wz, 0.04, wh, ww, darkRecess);\n      bx(faceX - 0.10, wcy, wz, 0.025, wh * 0.84, ww * 0.82, glass, isLit ? 5 : false);\n      if (stats && isLit) stats.litPanes++;\n      // Crossbar muntins + sill\n      bx(faceX - 0.115, wcy, wz, 0.03, wh, 0.055, trim);\n      bx(faceX - 0.115, wcy + 0.08, wz, 0.03, 0.045, ww, trim);\n      bx(faceX - 0.14, wcy - wh * 0.54, wz, 0.22, 0.09, ww + 0.26, trim);");
preFacade=one(preFacade,"        const windowStyle = Math.floor(h2(s.seed, f * 47 + Math.round(zz * 4), 5392) * 3) % 3;\n        addInsetUpperWindow(b, p, rear, 1, y, zz, 0.87, 1.06, trim, glass, mult, lit, windowStyle);","        bx(rear + 0.04, y, zz, 0.09, 1.25, 1.07, trim);\n        bx(rear + 0.09, y, zz, 0.035, 1.06, 0.87, glass, lit ? 5 : false);\n        bx(rear + 0.12, y, zz, 0.025, 1.03, 0.045, trim);");
assert.equal(sourceHash(preFacade),'ff0780b694990be2c972a050f67f32902d5f38046f03a3d6f31b9ba733d4e9dd','exact independently verified pre-facade/lamp-only town source');
let exactV156=preFacade;
for(const hunk of ["\nimport {planScanLamp} from './town-scan-lamps.js';", "      const lampStartVertex=b.p.length/3;\n      const lampSite=planScanLamp(b,peopleWalkRange,lp,id,{roadX,roadSlope,streetTrees:plan.streetTrees,streetLife,branchFurniture});\n", "\n      if(lampSite){(tile.townScanLampSites??=[]).push({...lampSite,vertexStart:lampStartVertex,vertexCount:b.p.length/3-lampStartVertex});}"])exactV156=one(exactV156,hunk);
assert.equal(sourceHash(exactV156),'d9f68db3e0406a20e91b2b9b8003257722df56056009592bf71fac2abd684c06','exact V156 town source still pinned');
const preFacadeWorld=rewrite(world,url).replace(new URL('./coastal-town.js',url).href,data(rewrite(preFacade,townURL)));

const [a,b,c,d,e]=await Promise.all([mod(rewrite(world,url).replace(new URL('./coastal-town.js',url).href,data(rewrite(currentTown,townURL)))),mod(old),mod(preFacadeWorld),mod(rewrite(world,url).replace(townURL.href,townModuleURL(priorTown,townURL))),mod(rewrite(world,url))]);
const names=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const makeHost=q=>({quality:q,_cottage:{variant:'sculta'},...Object.fromEntries(names.map(k=>[k,new T.MeshBasicMaterial({side:T.DoubleSide})]))});
function sha(g){
 const h=createHash('sha256');
 for(const name of Object.keys(g.attributes).sort()){
  const v=g.attributes[name].array;h.update(name);h.update(Buffer.from(v.buffer,v.byteOffset,v.byteLength));
 }
 const ix=g.index.array;h.update(Buffer.from(ix.buffer,ix.byteOffset,ix.byteLength));
 return h.digest('hex');
}
// The V147 courtyard is an intentional appended prop range. Remove only
// its exact vertex/triangle interval, remap the remaining indices and compare
// every pre-existing attribute byte and index with the historical baseline.
function shaWithoutCourtyard(g,yard,indexType=g.index.array.constructor){
 const {vertexStart,vertexCount,triangles}=yard,end=vertexStart+vertexCount;
 assert.ok(Number.isInteger(vertexStart)&&Number.isInteger(vertexCount)&&vertexCount>0);
 const h=createHash('sha256');
 for(const name of Object.keys(g.attributes).sort()){
  const a=g.attributes[name],v=a.array,first=vertexStart*a.itemSize,last=end*a.itemSize;
  assert.ok(last<=v.length);const out=new v.constructor(v.length-(last-first));
  out.set(v.slice(0,first));out.set(v.slice(last),first);
  h.update(name);h.update(Buffer.from(out.buffer,out.byteOffset,out.byteLength));
 }
 const ix=g.index.array,kept=[];let removed=0;
 for(let i=0;i<ix.length;i+=3){
  const tri=[ix[i],ix[i+1],ix[i+2]],inside=tri.map(v=>v>=vertexStart&&v<end);
  assert.ok(inside.every(Boolean)||inside.every(v=>!v),'courtyard triangles share legacy vertices');
  if(inside[0])removed++;else kept.push(...tri.map(v=>v>=end?v-vertexCount:v));
 }
 assert.equal(removed,triangles,'exact intentional courtyard triangles removed');
 const out=new indexType(kept);for(let i=0;i<kept.length;i++)assert.equal(out[i],kept[i],'index remap must be lossless');h.update(Buffer.from(out.buffer,out.byteOffset,out.byteLength));
 return h.digest('hex');
}
let added=0,faces=0,rays=0,clearance=Infinity;const labelUse=new Set(),summary={};
for(const q of ['high','low'])for(const id of [-24,-23,-22,-21,-20,-19]){
 const h=makeHost(q),t=a.makeTile(h,id),o=b.makeTile(h,id),pre=c.makeTile(h,id),live=d.makeTile(h,id),actualLive=e.makeTile(h,id);
 const byMat=(tile,m)=>tile.group.children.find(x=>x.material===h[m]);
 const town=[-22,-21,-20].includes(id),signs=byMat(actualLive,q==='high'?'signMatHigh':'signMat'),oldSigns=byMat(o,q==='high'?'signMatHigh':'signMat');
 // Historical hash comparison uses pre-balcony source; actual V175 prop
 // bytes outside precisely the new assembly interval and actual sign rays
 // are independently checked here.
 assert.equal(live.group.children.length,t.group.children.length);
 const ranges=live.coastalTown?.balconyLife??[];
 for(const name of names){
  const actual=byMat(live,name),prior=byMat(t,name);assert.equal(!!actual,!!prior);
  if(!actual)continue;
  if(q==='high'&&town&&name==='propMatHigh'){
   assert.ok(ranges.length>0);
   const r={vertexStart:ranges[0].vertexStart,vertexCount:0,triangles:0};
   for(const v of ranges){assert.equal(v.vertexStart,r.vertexStart+r.vertexCount);r.vertexCount+=v.vertexCount;r.triangles+=v.triangles;}
   const ag=actual.geometry,pg=prior.geometry;
   if(ag.index.array.constructor!==pg.index.array.constructor){
    assert.equal(id,-21,'only actual V174 high-density chunk crosses Uint16 max');
    assert.equal(pg.index.array.constructor,Uint16Array);assert.equal(ag.index.array.constructor,Uint32Array);
    assert.ok(pg.attributes.position.count<=65535&&ag.attributes.position.count>65535);
   }
   assert.equal(shaWithoutCourtyard(ag,r,pg.index.array.constructor),sha(pg),'exact props outside appended V174 balcony interval; lossless original index width');
  }else assert.equal(sha(actual.geometry),sha(prior.geometry),'actual V175 unchanged non-balcony buffers');
 }
 assert.deepEqual(actualLive.coastalTown?.shopSignage,live.coastalTown?.shopSignage,'actual P2 signage metadata unchanged');
 if(town)assert.deepEqual(live.coastalTown.shopSignage,t.coastalTown.shopSignage,'actual V175 signage metadata unchanged');
 for(const name of names.filter(k=>!k.startsWith('sign'))){
  const m=byMat(t,name),p=byMat(o,name),beforeFacade=byMat(pre,name);assert.equal(!!m,!!p);assert.equal(!!m,!!beforeFacade);
  if(m){
   const changedFacade=q==='high'&&town&&name==='propMatHigh';
   const comparator=changedFacade?beforeFacade:m;
   const courtyard=id===-20&&name===(q==='high'?'propMatHigh':'propMat')?(changedFacade?pre:t).coastalTown?.courtyard:null;
   if(courtyard)assert.equal(shaWithoutCourtyard(comparator.geometry,courtyard),sha(p.geometry),'all historical prop bytes outside exact courtyard and verified facade replacement');
   else assert.equal(sha(comparator.geometry),sha(p.geometry),'original terrain/road/prop index and attributes unchanged');
   if(changedFacade){
    assert.equal(beforeFacade.geometry.index.count-m.geometry.index.count,3*({'-20':480,'-21':1200,'-22':912}[id]),'exact verified facade-only triangle reduction');
    if(courtyard)assert.equal(t.coastalTown.courtyard.triangles,courtyard.triangles);
   }else assert.equal(sha(m.geometry),sha(beforeFacade.geometry),'actual non-facade buffers remain exact');
  }
 }
 const preSigns=byMat(pre,q==='high'?'signMatHigh':'signMat');assert.equal(!!signs,!!preSigns);if(signs)assert.equal(sha(signs.geometry),sha(preSigns.geometry),'actual signage bytes unchanged by facade');
 if(q==='low'||!town){assert.equal(!!signs,!!oldSigns);if(signs)assert.equal(sha(signs.geometry),sha(oldSigns.geometry));assert.equal(t.group.children.length,o.group.children.length);}
 else {
  const records=t.coastalTown.shopSignage;assert.deepEqual(records,pre.coastalTown.shopSignage,'actual signage metadata unchanged by facade');
  assert.ok(records.length>=15&&records.length<=45);
  const g=signs.geometry,prop=byMat(actualLive,'propMatHigh');prop.updateMatrixWorld(true);signs.updateMatrixWorld(true);
  const oldUV=oldSigns?.geometry.attributes.uv.array||[],oldP=oldSigns?.geometry.attributes.position.array||[];
  assert.deepEqual(Array.from(g.attributes.uv.array.slice(0,oldUV.length)),Array.from(oldUV));
  assert.deepEqual(Array.from(g.attributes.position.array.slice(0,oldP.length)),Array.from(oldP));
  assert.equal(g.index.count,(oldSigns?.geometry.index.count||0)+records.length*6);
  added+=t.group.children.length-o.group.children.length;faces+=records.length;
  summary[id]={faces:records.length,labels:[...new Set(records.map(s=>s.label))],draws:t.group.children.length};
  const groups=new Map();
  for(const s of records){
   labelUse.add(s.label);assert.equal(s.index,shopLabelIndex(s.shopType,s.seed));assert.equal(s.label,SHOP_SIGN_LABELS[s.index].label);
   assert.deepEqual(s.uv,shopLabelAtlasUV(s.index,s.kind));
   const uv=s.uv;assert.ok(uv[0]>.5&&uv[2]<1&&uv[1]>0&&uv[3]<.25);
   const p=s.points.map(v=>new T.Vector3(...v)),right=p[1].clone().sub(p[0]),up=p[3].clone().sub(p[0]),normal=right.clone().cross(up).normalize();
   assert.ok(up.y>0&&Math.abs(right.y)<1e-7&&Math.abs(normal.y)<1e-7);
   if(s.kind==='fascia'){
    assert.ok(normal.x<-.85);assert.ok(s.local.fx<s.local.faceX-.165);
    assert.ok(Math.abs(s.local.hi-s.local.sy)<.18&&Math.abs(s.local.lo-s.local.sy)<.18);
   }else{
    assert.equal(Math.sign(normal.z),s.side==='positive-z'?1:-1);
    assert.ok(Math.abs(s.local.z-s.local.sz)>.045&&s.local.lo>s.local.sy-.22&&s.local.hi<s.local.sy+.18);
    const key=s.seed+':'+s.local.dir;const pair=groups.get(key)||[];pair.push({s,normal,right});groups.set(key,pair);
   }
   // Metadata describes exact world quad, UVs ordered left-right-bottom-top
   // so the outward viewer sees the same unmirrored wording on each side.
   const expected=[uv[0],uv[1],uv[2],uv[1],uv[2],uv[3],uv[0],uv[3]];
   assert.deepEqual(Array.from(g.attributes.uv.array.slice(s.firstVertex*2,s.firstVertex*2+8)),Array.from(new Float32Array(expected)));
   for(let j=0;j<4;j++)assert.ok(new T.Vector3().fromBufferAttribute(g.attributes.position,s.firstVertex+j).distanceTo(p[j])<.001);
   // Independently raycast against the actual prop and sign batches. The
   // facing label must be the first hit, immediately in front of the original
   // board and motif, not floating in street or buried in awning/trim.
   for(const [u,v] of [[.5,.5],[.18,.18],[.82,.18],[.18,.82],[.82,.82]]){
    const point=p[0].clone().addScaledVector(right,u).addScaledVector(up,v);
    const ray=new T.Raycaster(point.clone().addScaledVector(normal,.10),normal.clone().negate(),0,.35);
    const sh=ray.intersectObject(signs,false)[0],ph=ray.intersectObject(prop,false)[0];
    assert.ok(sh&&ph,'actual board and label hit '+s.label);
    assert.ok(Math.abs(sh.distance-.10)<.001,'label not at expected plane');
    const gap=ph.distance-sh.distance;
    assert.ok(gap>.001&&gap<.04,JSON.stringify({id,s:s.kind,side:s.side,gap,label:s.label}));
    clearance=Math.min(clearance,gap);rays++;
   }
  }
  for(const pair of groups.values()){
   assert.equal(pair.length,2);assert.ok(pair[0].normal.dot(pair[1].normal)<-.9999);
   assert.ok(pair[0].right.clone().normalize().dot(pair[1].right.clone().normalize())<-.9999);
   assert.deepEqual(pair[0].s.uv,pair[1].s.uv);
  }
 }
 for(const tile of [t,o,pre,live,actualLive])tile.group.traverse(m=>m.geometry?.dispose());for(const name of names)h[name].dispose();
}
assert.equal(added,2);assert.ok(faces<=120&&faces>=60);assert.equal(labelUse.size,8);

// Exact region cell policy and narrow nonoverlapping clip rectangles.
assert.equal(SHOP_SIGN_LABELS.length,8);
for(let i=0;i<8;i++)for(const k of ['fascia','blade']){
 const r=shopArtworkRect(i,k);assert.ok(r.x>=515&&r.y>=531&&r.x+r.w<=1021&&r.y+r.h<=701);
 for(let j=0;j<8;j++)for(const k2 of ['fascia','blade']){
  if(i===j&&k===k2)continue;const s=shopArtworkRect(j,k2);
  assert.ok(r.x+r.w<s.x||s.x+s.w<r.x||r.y+r.h<s.y||s.y+s.h<r.y);
 }
}
const ops=[],clips=[];
const ctx=new Proxy({measureText:v=>({width:String(v).length*9}),fillText:(v,x,y)=>ops.push({v,x,y}),rect:(x,y,w,h)=>clips.push([x,y,w,h])},{get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>{o[k]=v;return true;}});
const atlas=createWayfindingAtlas((width,height)=>({width,height,getContext:()=>ctx}));
assert.equal(atlas.image.width,1024);assert.equal(atlas.image.height,704);assert.equal(ops.length,37);
assert.deepEqual(ops.slice(21).map(x=>x.v),SHOP_SIGN_LABELS.flatMap(s=>[s.label,s.label]));
assert.deepEqual(clips[7],[515,531,506,170]);
assert.ok(ops.slice(21).every(x=>x.x>515&&x.x<1021&&x.y>531&&x.y<701));
atlas.dispose();
console.log(JSON.stringify({ok:true,faces,addedTriangles:faces*2,addedDrawMeshes:added,rays,minSignToBoardGap:clearance,labels:[...labelUse],summary,baselineGeometryParity:true,oldDistrictUVParity:true,atlasPixels:'clip boundaries verified; native visual pending'}));
