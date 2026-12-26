import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {GLTFLoader} from './docs/vendor/loaders/GLTFLoader.js';
import {HAZEL_CAP,HAZEL_DESKTOP_CAP,hazelSites,selectHazelSites,selectBilateralHazelSites,validateHazelGLB,HazelNear} from './docs/hazel-near.js';
import {roadX} from './docs/road.js';
import {cliffEdge,WATER} from './docs/offroad-surface.js';
const bytes=fs.readFileSync(new URL('./docs/assets/environment/hazel-shrub-near.glb',import.meta.url));
const ab=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
assert.equal(createHash('sha256').update(bytes).digest('hex'),'7549138e7a397f0cd0d940051aca6017b40e160eb703986f02df8d4b5eeedcec');
assert(validateHazelGLB(ab));assert(!validateHazelGLB(ab.slice(0,100)));
assert.equal(HAZEL_CAP,3);assert.equal(HAZEL_DESKTOP_CAP,6);
// Synthetic selection proves bilateral cap and exact historical inland identities.
const synthetic=Array.from({length:14},(_,i)=>({index:i,z:Math.floor(i/2)-3,off:i%2?-13:13,w:3})).sort((a,b)=>a.z-b.z||a.index-b.index);
const a=selectHazelSites(synthetic.filter(s=>s.off>0),0),b=selectBilateralHazelSites(synthetic,0);
assert.equal(b.length,6);assert.deepEqual(b.filter(s=>s.off>0),a);assert.equal(b.filter(s=>s.off<0).length,3);
assert.deepEqual(selectBilateralHazelSites(synthetic,0,b),b);assert.equal(selectBilateralHazelSites(synthetic,100,b).length,0);
const host={quality:'low',root:new T.Group(),foliage:[],_foliageViews:{mat:null}};
let fetches=0;const low=new HazelNear(host,{desktop:true,browser:true,fetcher:async()=>{fetches++;return {ok:false};}});await low.request();assert.equal(fetches,0);low.dispose();
assert.equal(new HazelNear(host,{desktop:false}).cap,3);
// Real GLTFLoader geometry parse; Node replaces only actual pixel decode.
globalThis.self=globalThis;globalThis.createImageBitmap=async blob=>{const v=new DataView(await blob.arrayBuffer());assert.equal(v.getUint32(0),0x89504e47);return {width:v.getUint32(16),height:v.getUint32(20),close(){}}};
const model=()=>new GLTFLoader().parseAsync(ab,'');
const atlas=w=>{w.foliageMap=new T.Texture();w.foliageMat.map=w.foliageMap;w._foliageViews.request(w,{load(u,cb){cb({width:2880,height:640});}});assert(w._foliageViews.mat);};
const match=globalThis.matchMedia;globalThis.matchMedia=q=>({matches:q==='(pointer:fine)'});
const w=new World(new T.Scene(),'high');w.update(-2016,.016,.57);
const n=w._hazelNear,m=w.foliage[5];assert.equal(n.cap,6);assert(n.desktop);atlas(w);
const oldRGB=m.instanceColor.array.slice(),oldMatrix=m.instanceMatrix.array.slice(),oldCount=m.count,rootCount=w.root.children.length;
const oldSites=hazelSites(m);assert.deepEqual(n.sites.filter(s=>s.off>0),oldSites);
const left=n.sites.filter(s=>s.off<0);assert(left.length>0,'no real seaward candidates at streamed woodland; HOLD rather than invent sites');
for(const s of left){assert(w.coastalHazelFit(s));assert(!w.coastalHazelFit({...s,y:s.y+1}));assert(!w.coastalHazelFit({...s,x:roadX(s.z)-7.7,off:-7.7}));assert(s.y>WATER+.55);assert(-s.off>=8.5+s.w*.5);assert(-s.off+s.w*.5<cliffEdge(s.z));}
// Recompute footprint against independently queried actual streamed ground,
// and the pre-existing rock rows, without trusting the production predicate.
let supportSamples=0,rockRows=0;
for(const s of left){
 const root=w.tiles.get(Math.floor(s.z/192)),foot=s.w*.404/7.004179683429874+.02,crown=s.w*.5+.15;
 const low=s.y-.040003256574370885*s.h/4.494152260639501-.015,high=s.y+Math.min(.28,s.h*.12);
 assert(root?.vergeTerrain);assert(Math.abs(w.planarSurfaceHeight(s.x,s.z)-s.y-.05)<=.025);
 const surface=(x,z)=>{const tile=w.tiles.get(Math.floor(z/192)),off=x-roadX(z);assert(tile?.vergeTerrain&&!tile.mobile);assert(off< -8.5&&off>=-cliffEdge(z)+.60);const y=w.planarSurfaceHeight(x,z);assert(Number.isFinite(y)&&y>WATER+.60);supportSamples++;return y;};
 for(let i=0;i<16;i++){const angle=i*Math.PI/8,dx=Math.cos(angle),dz=Math.sin(angle);surface(s.x+crown*dx,s.z+crown*dz);const ground=surface(s.x+foot*dx,s.z+foot*dz);assert(ground>=low&&ground<=high,'actual rooted stool ring outside fit tolerance');}
 for(const id of [root.id-1,root.id,root.id+1]){const tile=w.tiles.get(id);if(!tile)continue;for(const bank of [tile.rocks||[],tile.woodlandRocks||[]])for(const [x,y,z,rx,ry,rz]of bank){rockRows++;assert(Math.hypot(x-s.x,z-s.z)>=Math.max(rx,rz)+foot+.15||y+ry<=low||y-ry>=high,'actual rock overlaps rooted stool');}}
}
assert.equal(supportSamples,left.length*32);assert(rockRows>0);
// Negative discriminator: insert one overlapping synthetic rock only in the
// test's existing candidate tile, restore it immediately, and prove rejection.
const supportSite=left[0],supportTile=w.tiles.get(Math.floor(supportSite.z/192)),rockCount=supportTile.rocks.length;
try{supportTile.rocks.push([supportSite.x,supportSite.y,supportSite.z,.5,.5,.5,0,0]);assert(!w.coastalHazelFit(supportSite),'overlapping rock was accepted');}
finally{supportTile.rocks.length=rockCount;}
assert(w.coastalHazelFit(supportSite),'fixture rock removal did not restore fit');
assert(n.attach((await model()).scene));assert.equal(n.parts.length,2);assert.equal(w.root.children.length,rootCount+2);
const plants=JSON.stringify([...w.tiles].map(([id,t])=>[id,t.plants,t.woodlandUnderstory,t.rocks]));
let real=0,max=0,peak=0,comparison=[];const v=new T.Vector3(),mat=new T.Matrix4();
for(let z=-2150;z<=-1870;z+=5){
 const previous=n.active.slice(),inland=n.sites.filter(s=>s.off>0);
 const expectedInland=selectHazelSites(inland,z,previous);n.sync(z);const selected=n.active;
 assert.deepEqual(selected.filter(s=>s.off>0),expectedInland);
 assert(selected.length<=6);assert(selected.filter(s=>s.off>0).length<=3);assert(selected.filter(s=>s.off<0).length<=3);
 assert.equal(m.count,oldCount);assert.deepEqual(m.instanceMatrix.array,oldMatrix);
 assert(n.parts.every(p=>p.count===selected.length&&p.visible===(selected.length>0)&&!p.castShadow&&!p.receiveShadow));
 const changes=Array.from(m.instanceColor.array).flatMap((x,i)=>x===oldRGB[i]?[]:[i]);assert.deepEqual(changes,selected.map(s=>3*s.index));
 const tris=n.parts.reduce((sum,p)=>sum+p.count*p.geometry.index.count/3,0);assert(tris<=15324);peak=Math.max(peak,tris);max=Math.max(max,selected.length);
 for(let i=0;i<selected.length;i++){
  const s=selected[i];if(s.off>=0)continue;real++;assert(w.coastalHazelFit(s));
  for(const p of n.parts){p.getMatrixAt(i,mat);const pos=p.geometry.getAttribute('position');for(let k=0;k<pos.count;k++){v.fromBufferAttribute(pos,k).applyMatrix4(mat);assert(Math.hypot(v.x-s.x,v.z-s.z)<=s.w*.5+.0001);const off=v.x-roadX(v.z);assert(off<-8.5&&off> -cliffEdge(v.z)+.4);}}
  comparison.push({cameraZ:z,plantZ:s.z,x:s.x,y:s.y,width:s.w,height:s.h});
 }
}
assert(real>0,'no actual selected coastal hazel; HOLD');assert.equal(JSON.stringify([...w.tiles].map(([id,t])=>[id,t.plants,t.woodlandUnderstory,t.rocks])),plants);
n.sync(-5000);assert.equal(n.active.length,0);assert.deepEqual(m.instanceColor.array,oldRGB);
const visibleZ=comparison[0].cameraZ;n.sync(visibleZ);assert(n.active.some(s=>s.off<0));n.beginRefill();assert.deepEqual(m.instanceColor.array,oldRGB);assert(!n.active.length);n.collect();n.sync(visibleZ);assert(n.active.some(s=>s.off<0));
w.setQuality('low');assert.equal(n.parts.length,0);assert(!n.sites.length&&!n.active.length);assert(!m.instanceColor.array.some(v=>v<0));w.dispose();
// Coarse/High keeps original allocation and right-only sites; automatic Low
// checks remain in qa-hazel-near.mjs and above.
globalThis.matchMedia=q=>({matches:q==='(pointer:coarse)'});const coarse=new World(new T.Scene(),'high');coarse.update(-2016,.016,.57);const cn=coarse._hazelNear;assert.equal(cn.cap,3);assert.deepEqual(cn.sites,hazelSites(coarse.foliage[5]));assert(cn.sites.every(s=>s.off>0));coarse.dispose();globalThis.matchMedia=match;
console.log(JSON.stringify({realCoastalEligible:left.length,supportSamples,rockRows,realCoastalSelectedSamples:real,totalCap:max,peakTriangles:peak,draws:2,comparison:comparison.slice(0,8),actualGLTFLoader:true,bitmapDecodeStub:true,coarseHighUnchanged:true,lowNoFetch:true,exactMatrixRestoration:true},null,2));
