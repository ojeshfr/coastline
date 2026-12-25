// CPU-only regression: exercises the real streamed terrain. No renderer, downloads or files written.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const worldFile=process.argv[2]?pathToFileURL(resolve(process.argv[2])):new URL('./docs/world.js',import.meta.url);
const deps=process.argv[3]?pathToFileURL(resolve(process.argv[3])):worldFile;
const source=readFileSync(worldFile,'utf8');
async function loadWorld(text){
 text=text.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,deps).href+b).replaceAll('import.meta.url',JSON.stringify(deps.href));
 return import('data:text/javascript;base64,'+Buffer.from(text+'\nexport {Batch,drawTerrain,tileSurface,terrainHeight,terrainRow,terrainOffsets,terrainAppearance,cliffTag,rightCut,roadY,roadX,ground,L};').toString('base64'));
}
const m=await loadWorld(source);
const mix=(a,b,f)=>a+(b-a)*f,clamp01=x=>Math.min(1,Math.max(0,x));
// Original first-containing-cell walker: independent of the new indexing path.
function oracle(t,z0,x,z){
 if(z<z0||z>z0+m.L)return m.terrainHeight(x-m.roadX(z),z,t.mobile);
 const p=t.ground?.p||t.vergeTerrain,s=t.terrainStride,dy=t.terrainStep,r=Math.min(t.terrainCount-1,Math.floor((z-z0)/dy)),f=(z-z0-r*dy)/dy;
 for(let i=0;i<s-1;i++){
  const a=(r*s+i)*3,d=a+3,b=a+s*3,c=b+3,left=mix(p[a],p[b],f),right=mix(p[d],p[c],f);
  if(x<left-1e-6||x>right+1e-6)continue;
  if(i===(t.mobile?7:10))return m.roadY(z);
  const diag=mix(p[d],p[b],f),yl=mix(p[a+1],p[b+1],f),yr=mix(p[d+1],p[c+1],f),yd=mix(p[d+1],p[b+1],f);
  return x<=diag?mix(yl,yd,clamp01((x-left)/Math.max(1e-7,diag-left))):mix(yd,yr,clamp01((x-diag)/Math.max(1e-7,right-diag)));
 }
 return m.terrainHeight(x-m.roadX(z),z,t.mobile);
}
let checks=0,seed=0xC0A57;
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
function check(t,z0,x,z,mod=m){assert.ok(Object.is(mod.tileSurface(t,z0,x,z),oracle(t,z0,x,z)),`surface mismatch at x=${x} z=${z} origin=${z0}`);checks++;}
for(const id of [-261,-14,-11,-8,-5,-1,0,129,1024])for(const mobile of [false,true]){
 const z0=id*m.L,t={mobile,ground:new m.Batch(),road:new m.Batch()};m.drawTerrain(t,z0,mobile);
 assert.equal(t.surfaceOrdered,mobile?undefined:true);
 for(const resident of [false,true]){
  const p=resident?new Float32Array(t.ground.p):t.ground.p;
  const tile=resident?{...t,ground:null,vergeTerrain:p}:t;
  const s=t.terrainStride,dy=t.terrainStep;
  for(const row of [0,1,t.terrainCount-1])for(const f of [0,.3125,.5,1]){
   const z=z0+(row+f)*dy;
   for(let i=0;i<s;i++){
    const a=(row*s+i)*3,b=a+s*3,x=mix(p[a],p[b],f);
    for(const d of [-1.0001e-6,-1e-6,-.9999e-6,0,.9999e-6,1e-6,1.0001e-6])check(tile,z0,x+d,z);
    if(i<s-1){const d=mix(p[a+3],p[b],f);for(const delta of [-1e-7,0,1e-7])check(tile,z0,d+delta,z);}
   }
  }
  for(let j=0;j<600;j++){const z=z0+rand()*m.L;check(tile,z0,m.roadX(z)+(rand()-.25)*300,z);}
  for(const z of [z0-.00001,z0,z0+m.L,z0+m.L+.00001])for(const x of [-5000,0,7.42,5000])check(tile,z0,x,z);
 }
 for(let j=0;j<500;j++){
  const z=z0+rand()*m.L,o=j<10?[95-1e-9,95,95+1e-9,360-1e-9,360,360+1e-9,0,8,-8,1200][j]:(rand()-.1)*1900;
  assert.ok(Object.is(m.ground(o,z,false),m.ground(o,z,true)),'analytic hillside parity');checks++;
 }
}
// Exact High per-row field reuse must produce the same analytic geometry,
 // undergrowth floor colors and cross-section offsets without context.
let rowChecks=0;
for(const id of [-311,-14,-11,-8,-5,-1,0,129,1024])for(const d of [0,.1,15.24,48,71.3,137.63,191.99,192]){
 const z=id*m.L+d,row=m.terrainRow(z,m.roadX(z)),cut=m.rightCut(z);
 const offsets=m.terrainOffsets(z,false,cut);
 assert.deepEqual(m.terrainOffsets(z,false,cut,row),offsets);
 for(const o of [...offsets,-95,-8.3,95-1e-9,95,95+1e-9,360-1e-9,360,360+1e-9]){
  assert.ok(Object.is(m.ground(o,z,true),m.ground(o,z,true,row)),'row ground parity');
  const y=m.terrainHeight(o,z,false,cut);assert.ok(Object.is(y,m.terrainHeight(o,z,false,cut,row)),'row height parity');
  const tag=m.cliffTag(o,z,cut);assert.deepEqual(m.terrainAppearance(o,z,y,false,cut,tag),m.terrainAppearance(o,z,y,false,cut,tag,row),'row color parity');
  rowChecks++;
 }
}
console.log('PASS '+rowChecks+' exact cached-vs-analytic row points/terrain colors.');
// Deliberately reverse an authored row: building the tile must DISABLE the search,
// not merely perform a scan when a test manually sets the flag.
const needle='const i=land.v([rx+o,vy,z]';
assert.ok(source.includes(needle),'terrain fixture anchor');
const hacked=source.replace('for(let n=0;n<os.length;n++){','if(!mobile&&j===1){const swap=os[20];os[20]=os[21];os[21]=swap;}\n  for(let n=0;n<os.length;n++){');
assert.notEqual(hacked,source);
const alt=await loadWorld(hacked),tile={mobile:false,ground:new alt.Batch(),road:new alt.Batch()};alt.drawTerrain(tile,0,false);assert.equal(tile.surfaceOrdered,false);
for(let i=0;i<500;i++){const z=rand()*4;check(tile,0,alt.roadX(z)+rand()*42,z,alt);}
console.log(`PASS ${checks} streamed terrain/analytic hillside parity checks, including generated unordered-row fallback.`);
