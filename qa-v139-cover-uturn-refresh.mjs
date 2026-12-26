// Headless check: a U-turn inside one zone swaps far tiles under an unchanged
// zone id, and the High groundcover pool must follow. Uses the real World tile
// stream with a stub atlas image; no GPU and nothing about appearance.
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {COVER_WIDTH as W,COVER_HEIGHT as H,MAX_VISIBLE_DRIFT} from './docs/groundcover.js';
import {MAX_VISIBLE_SUCCESSION} from './docs/succession-pockets.js';

const L=192,POOL=1024;
const world=new World(new T.Scene(),'high');
world.foliageMap=new T.Texture();world.foliageMat.map=world.foliageMap;
world.update(0,.016,.57);
const cover=world._groundCover;
cover.request(world,{load(url,done){done({width:W,height:H});}});
const m=cover.mesh;assert(m);
const row=m.geometry.attributes.coverRow,obj=new T.Object3D(),matrix=new T.Matrix4(),color=new T.Color();

// The pool contents, restated independently of the implementation.
function expected(id){
 const out=[];
 for(let d=0;d<=3;d++)for(const tileId of d===0?[id]:[id-d,id+d]){
  const t=world.tiles.get(tileId);if(!t||t.mobile||!t.groundcover)continue;
  for(const p of t.groundcover){
   if(p[0]!==2&&(d===3||d===2&&p[5]<.62))continue;if(out.length>=POOL)break;out.push(p);
  }
 }
 let extra=0;
 for(const tileId of [id,id-1,id+1])for(const p of world.tiles.get(tileId)?.successionCover?.members||[]){
  if(extra>=MAX_VISIBLE_SUCCESSION||out.length>=POOL)break;out.push(p);extra++;
 }
 let drift=0;
 for(const tileId of [id,id-1,id+1]){
  const t=world.tiles.get(tileId);if(!t||t.mobile)continue;
  for(const p of t.groundcover?.drifts||[]){
   if(drift>=MAX_VISIBLE_DRIFT||out.length>=POOL)break;out.push(p);drift++;
  }
 }
 return out;
}
function matrixOf([,x,y,z,width,height,a]){
 obj.position.set(x,y,z);obj.rotation.set(0,a,0);obj.scale.set(width,height,width);obj.updateMatrix();
 return Array.from(new Float32Array(obj.matrix.elements)).join();
}
function pool(){
 const out=[];for(let i=0;i<m.count;i++){m.getMatrixAt(i,matrix);out.push(matrix.elements.join());}return out;
}
function parity(id){
 const want=expected(id);assert.equal(m.count,want.length);assert(m.count<=POOL);
 assert.deepEqual(pool(),want.map(matrixOf),'transforms and order');
 for(const [i,[slot,,,,,,,k]] of want.entries()){
  assert.equal(row.getX(i),Math.fround(slot/6));
  m.getColorAt(i,color);assert.deepEqual(color.toArray(),Array.from(new Float32Array([k,k*.994,k*.98])));
 }
}
const versions=()=>[m.instanceMatrix.version,m.instanceColor.version,row.version];
// Junipers of one d=3 tile that are actually inside the capped pool.
function farJunipers(tileId){
 const shown=new Set(pool());
 return (world.tiles.get(tileId)?.groundcover||[]).filter(p=>p[0]===2).map(matrixOf).filter(k=>shown.has(k));
}

// Deterministic search for a zone with a visible ring-3 juniper both ways.
let id=null,z=0;
for(let n=-30;n<=30;n++){
 z=n*L+L/2;
 world.zone=Infinity;world.update(z,.016,.57,1);if(!farJunipers(n-3).length)continue;
 world.zone=Infinity;world.update(z,.016,.57,-1);if(!farJunipers(n+3).length)continue;
 id=n;break;
}
assert(id!==null,'no zone with ring-3 junipers on both sides');
assert.equal(world.zone,id);assert(world.tiles.has(id+3)&&!world.tiles.has(id-3));
parity(id);
const stale=farJunipers(id+3),mesh=m,geometry=m.geometry,children=world.root.children.filter(o=>o===m).length;

// Ordinary travel and repeated calls in the same window never touch buffers.
let before=versions();
for(const dz of [-40,0,25,60])world.update(z+dz,.016,.57,-1);
cover.refill(world,id);cover.sync(world);world.refill(z,-1);
assert.deepEqual(versions(),before,'same window, no rewrite');parity(id);

// The new nearest far tile arrives immediately: eviction and replacement must
// both reach the same-zone pool, while subsequent outside-range arrivals must not.
world.update(z,.016,.57,1);
assert.equal(world.zone,id);assert(!world.tiles.has(id+3)&&world.tiles.has(id-3));
assert(versions().every((v,i)=>v>before[i]),'eviction and arrival refresh pool');
const shown=new Set(pool()),fresh=farJunipers(id-3);
assert(fresh.length,'missing ring-3 juniper appears');
assert(stale.every(k=>!shown.has(k)),'stale ring-3 juniper removed');
parity(id);
before=versions();
for(let i=0;i<4;i++)world.update(z,.016,.57,1);
cover.refill(world,id);
assert.deepEqual(versions(),before,'outside-range arrivals and settled window do not rewrite');
parity(id);
assert.equal(cover.mesh,mesh);assert.equal(m.geometry,geometry);assert.equal(world.root.children.filter(o=>o===m).length,children,'no extra draw');

// Low releases tile data and stays empty; returning to High rebuilds.
world.setQuality('low');
assert(!m.visible&&m.count===0);assert(cover.seen.every(v=>v===null));
world.update(z,.016,.57,1);assert.equal(m.count,0);
world.setQuality('high');world.update(z,.016,.57,1);
assert(m.visible&&m.count>0);parity(id);

world.dispose();
assert.equal(cover.mesh,null);assert(cover.seen.every(v=>v===null));
cover.refill(world,id);cover.sync(world);cover.dispose(world);
console.log('PASS v139 same-zone U-turn refreshes groundcover (zone '+id+'): stale ring-3 removed, new ring-3 shown, unchanged window never rewrites.');
