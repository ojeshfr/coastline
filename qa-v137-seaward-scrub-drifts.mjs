import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {MAX_TILE_DRIFT,MAX_VISIBLE_DRIFT,seawardDriftCandidates} from './docs/groundcover.js';
import {roadX} from './docs/road.js';
import {cliffEdge,scenicKind,WATER,h2} from './docs/offroad-surface.js';
import {woodlandCorridor} from './docs/woodland-pocket.js';

// Differential baseline: the same current sources with only the drift
// attachment removed, driven through the actual World tile build.
function load(path,edit=s=>s){
 const url=new URL(path,import.meta.url);
 const src=edit(readFileSync(url,'utf8')).replace(/(from\s*['"])(\.\.?\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
 return 'data:text/javascript;base64,'+Buffer.from(src).toString('base64');
}
const attach='if(drifts.length)cover.drifts=drifts;';
const coverURL=load('./docs/groundcover.js',s=>{assert(s.includes(attach),'attachment marker moved');return s.replace(attach,'');});
const spec="'./groundcover.js'";
const {World:Baseline}=await import(load('./docs/world.js',s=>{assert(s.includes(spec));return s.replace(spec,"'"+coverURL+"'");}));

const tex=new T.Texture();
function build(Kind,z,quality='high'){
 const w=new Kind(new T.Scene(),quality);w.update(z,.016,.57);
 if(quality==='high'){w.foliageMap=tex;w.foliageMat.map=tex;w._groundCover.request(w,{load(u,cb){cb({width:768,height:1536});}});}
 return w;
}
const keys=['plants','rocks','groundcover','landmarkGroves','successionCover','woodlandCanopy','woodlandUnderstory','woodlandRocks','heroes','rockfallGallery'];
// JSON drops the non-index `drifts` property, so this compares legacy entries
// and their order only.
const snap=t=>JSON.stringify(keys.map(k=>t[k]??null));

let total=0,tilesWith=0,maxVisible=0;
for(const z of [-300,-700,-3100,-3300]){
 const w=build(World,z),b=build(Baseline,z),again=build(World,z);
 assert.deepEqual([...w.tiles.keys()],[...b.tiles.keys()]);
 for(const [id,t] of w.tiles){
  assert.equal(snap(t),snap(b.tiles.get(id)),'legacy placement changed in tile '+id);
  assert(!b.tiles.get(id).groundcover?.drifts);
  const drifts=t.groundcover?.drifts||[];
  assert.deepEqual(drifts,again.tiles.get(id).groundcover?.drifts||[],'non-deterministic tile '+id);
  if(!drifts.length)continue;
  tilesWith++;total+=drifts.length;
  assert(drifts.length<=MAX_TILE_DRIFT);
  assert.equal(scenicKind(id),'');assert.notEqual(((id%16)+16)%16,14);
  for(const [i,p] of drifts.entries()){
   const [slot,x,y,zz,width,height,,,band]=p,o=x-roadX(zz),half=width*.56;
   assert([1,4,5].includes(slot)&&band===6&&height<.9);
   assert(zz>=id*192&&zz<(id+1)*192);
   assert(o+half<=-11.6+1e-9,'rail / apron / pier clearance');
   for(const s of [zz-half,zz,zz+half])assert(o-half>=-(cliffEdge(s)-1.1)-1e-9,'cliff brow clearance');
   assert(woodlandCorridor(zz,0,0)<=.05);
   const ground=w.planarSurfaceHeight(x,zz);
   assert(Math.abs(ground-y-.034)<.00003,'root off surface');assert(ground>=WATER+2-.00003);
   const clear=(px,pz,r)=>assert(Math.hypot(x-px,zz-pz)+1e-6>=r,'overlap in tile '+id);
   for(const [rx,,rz,rw,,rd] of t.rocks)clear(rx,rz,Math.max(rw,rd)*1.15+half);
   for(const [ps,px,,pz,pw] of t.plants)clear(px,pz,pw*(ps<5?.07:.36)+width*.3);
   const own=Math.max(.14,width*.26);
   for(const [,px,,pz,pw] of t.groundcover)clear(px,pz,own+Math.max(.115,Math.min(.75,pw*.17)));
   for(const q of drifts.slice(0,i))clear(q[1],q[3],own+Math.max(.14,q[4]*.26));
  }
 }
 // Legacy visible pool is an exact prefix; drifts only follow it.
 const m=w._groundCover.mesh,n=b._groundCover.mesh;
 assert(m&&n&&!m.castShadow&&!m.receiveShadow);assert.equal(m.instanceMatrix.count,n.instanceMatrix.count);
 const added=m.count-n.count;maxVisible=Math.max(maxVisible,added);
 const available=[w.zone,w.zone-1,w.zone+1].reduce((k,id)=>k+(w.tiles.get(id)?.groundcover?.drifts?.length||0),0);
 assert.equal(added,Math.min(available,MAX_VISIBLE_DRIFT,m.instanceMatrix.count-n.count));
 const same=(a,c,size)=>assert.deepEqual(a.array.slice(0,n.count*size),c.array.slice(0,n.count*size));
 same(m.instanceMatrix,n.instanceMatrix,16);same(m.instanceColor,n.instanceColor,3);same(m.geometry.attributes.coverRow,n.geometry.attributes.coverRow,1);
 assert.equal(w.root.children.length,b.root.children.length);
 w.dispose();b.dispose();again.dispose();
}
assert(total>0&&maxVisible>0,'no drifts were placed');

const open=()=>({bridge:0,village:0,edge:27});
assert(seawardDriftCandidates(-4,h2,open).length>0);
assert.equal(seawardDriftCandidates(-2,h2,open).length,0,'periodic lighthouse reserve stays clear');
for(const at of [()=>({bridge:1,village:0,edge:27}),()=>({bridge:0,village:1,edge:27}),()=>({bridge:0,village:0,edge:12})])assert.equal(seawardDriftCandidates(-4,h2,at).length,0);
assert.equal(seawardDriftCandidates(-1,h2,open).length,0,'pull-off tile stays clear');

const low=build(World,-300,'low');for(const t of low.tiles.values())assert(!t.groundcover);low.dispose();
console.log(JSON.stringify({drifts:total,tilesWith,maxVisibleAdded:maxVisible,legacyExact:true,lowUnchanged:true}));
