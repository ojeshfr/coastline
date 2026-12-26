import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {remoteCape,remoteIsletGuard,foldedCrest,remoteRangeOrigin} from './docs/massif-shapes.js';

const RANGES=[[735,111],[1125,211],[1480,311]];
const EPS_C0=1e-5;
const H_COARSE=1e-3; // normalized cell fraction du
const H_FINE=5e-4;

// 1. Exact guard, cape endpoints, open bays and deterministic origin.
for(let i=-50;i<=50;i++){
 const center=-3*192+71+i*17*192;
 for(const d of [-184,-170,0,170,184])assert.equal(remoteIsletGuard(center+d),0,'islet guard must remain zero in reserve');
 for(const d of [-280,-278,278,280])assert.equal(remoteIsletGuard(center+d),1,'islet guard must reach 1 outside reserve');
}
assert.equal(remoteCape(-3070),0.88,'first cape peak preserved');
assert.equal(remoteCape(-9500),0.71,'second cape peak preserved');
for(const z of [-16000,-12890,-9780,-9145,-6210,-3800,-3540,-2460,0,16000]){
 assert.equal(remoteCape(z),0,`open bay or cape endpoint must be zero at z=${z}`);
}
for(const z of [-48000,-2200,0,48000]){
 assert.equal(remoteRangeOrigin(z,31.7,0),31.7,'origin preserved when guard=0');
 assert.equal(remoteRangeOrigin(z,31.7,1),remoteRangeOrigin(z,31.7,1),'origin deterministic');
}

// 2. Global cell-boundary C0 and C1 continuity (normalized df/du units).
let maxSeamJump=0,maxSeamSlopeJump=0;
for(let i=-50;i<=50;i++){
 for(const [span,seed] of RANGES){
  const x=i*span;
  const lo=foldedCrest(x-EPS_C0,span,seed),hi=foldedCrest(x+EPS_C0,span,seed);
  const jump=Math.abs(lo-hi);
  maxSeamJump=Math.max(maxSeamJump,jump);
  assert.ok(jump<1e-6,`C0 seam discontinuity ${jump} at x=${x}`);

  const dz=H_COARSE*span;
  const sL=(foldedCrest(x,span,seed)-foldedCrest(x-dz,span,seed))/H_COARSE;
  const sR=(foldedCrest(x+dz,span,seed)-foldedCrest(x,span,seed))/H_COARSE;
  const sJump=Math.abs(sR-sL);
  maxSeamSlopeJump=Math.max(maxSeamSlopeJump,sJump);
  assert.ok(sJump<0.25,`C1 seam slope jump ${sJump} at x=${x}`);
 }
}

// 3. Interior smoothness (no spikes / angular kinks) and range bounds.
let samples=0,minVal=Infinity,maxVal=-Infinity,maxSlope=0;
let maxSlopeJumpCoarse=0,maxSlopeJumpFine=0;
for(let i=-20;i<=20;i++){
 for(const [span,seed] of RANGES){
  const x0=i*span;
  for(let j=1;j<256;j++){
   const x=x0+j*span/256;
   const y=foldedCrest(x,span,seed);
   assert.ok(Number.isFinite(y)&&y>=0.27&&y<=1,`out of bounds y=${y} at x=${x}`);
   minVal=Math.min(minVal,y);maxVal=Math.max(maxVal,y);samples++;

   const dzC=H_COARSE*span,dzF=H_FINE*span;
   const yLC=foldedCrest(x-dzC,span,seed),yRC=foldedCrest(x+dzC,span,seed);
   const sLC=(y-yLC)/H_COARSE,sRC=(yRC-y)/H_COARSE;
   maxSlope=Math.max(maxSlope,Math.abs(sLC),Math.abs(sRC));
   maxSlopeJumpCoarse=Math.max(maxSlopeJumpCoarse,Math.abs(sRC-sLC));

   const yLF=foldedCrest(x-dzF,span,seed),yRF=foldedCrest(x+dzF,span,seed);
   const sLF=(y-yLF)/H_FINE,sRF=(yRF-y)/H_FINE;
   maxSlopeJumpFine=Math.max(maxSlopeJumpFine,Math.abs(sRF-sLF));
  }
 }
}
assert.ok(maxSlope<8,`steep spike slope ${maxSlope}`);
assert.ok(maxSlopeJumpCoarse<0.25,`angular kink detected at coarse step: ${maxSlopeJumpCoarse}`);
assert.ok(maxSlopeJumpFine<0.13,`non-C1 corner detected at fine step: ${maxSlopeJumpFine}`);
assert.ok(maxSlopeJumpFine<maxSlopeJumpCoarse*0.6,'slope jump must shrink linearly with step (C1)');

// 4. Geographic distinctiveness: asymmetry, two-peak/saddle relief, cell diversity.
let asymSum=0,asymCount=0,saddleReliefCount=0;
const cellPeaks=[];
for(let i=-20;i<=20;i++){
 for(const [span,seed] of RANGES){
  const x0=i*span;
  const vals=[];
  for(let j=0;j<=128;j++)vals.push(foldedCrest(x0+j*span/128,span,seed));
  const lo=Math.min(...vals),hi=Math.max(...vals);
  assert.ok(hi-lo>0.20,`flat cell i=${i} span=${span}: relief=${hi-lo}`);
  cellPeaks.push(hi);

  // Recognizable dual-shoulder / saddle profile: check interior dip between
  // the two peak zones [0.12..0.40] and [0.64..0.90] through [0.40..0.64].
  const leftMax=Math.max(...vals.slice(15,52));
  const midMin=Math.min(...vals.slice(51,83));
  const rightMax=Math.max(...vals.slice(82,116));
  if(leftMax-midMin>0.06&&rightMax-midMin>0.03)saddleReliefCount++;

  // Left-right mirror asymmetry inside each cell.
  let cellAsym=0;
  for(let j=1;j<64;j++)cellAsym+=Math.abs(vals[j]-vals[128-j]);
  asymSum+=cellAsym/63;asymCount++;
 }
}
const meanAsym=asymSum/asymCount;
const peakMean=cellPeaks.reduce((a,b)=>a+b,0)/cellPeaks.length;
const peakStd=Math.sqrt(cellPeaks.reduce((a,b)=>a+(b-peakMean)**2,0)/cellPeaks.length);
assert.ok(meanAsym>0.04,`crest too symmetric: meanAsym=${meanAsym}`);
assert.ok(saddleReliefCount>=90,`expected recognizable peak-saddle-peak profiles, got ${saddleReliefCount}/123`);
assert.ok(peakStd>0.04,`cells too uniform in height: peakStd=${peakStd}`);

// 5. Read-only docs/world.js integration checks (no extra rows/vertices/materials).
const url=new URL('./docs/world.js',import.meta.url);
const source=readFileSync(url,'utf8')
 .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b)
 .replaceAll('import.meta.url',JSON.stringify(url.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {massifProfile,massifGeometry,massifHeight,massifMaterial,roadX,WATER};').toString('base64'));

let profiles=0,open=0,maxProfileJump=0;
for(let z=0;z>=-15000;z-=12){
 const p=m.massifProfile(z);
 assert.equal(p.xs.length,34);
 assert.equal(p.xs[0],175);
 assert.equal(p.xs.at(-1),2880);
 assert.ok(p.xs.every((v,i)=>Number.isFinite(v)&&(!i||v>p.xs[i-1])));
 for(const v of [p.A,p.B,p.C])assert.ok(Number.isFinite(v)&&v>=0&&v<620);
 assert.equal(m.massifHeight(175,z,p),m.WATER-16);
 assert.equal(m.massifHeight(2880,z,p),m.WATER-16);
 if(p.near<0.05)open++;
 profiles++;
}
assert.ok(open>=140,'open bays must remain preserved');
assert.ok(m.massifProfile(-3070).A>130&&m.massifProfile(-3070).near>0.80,'first headland preserved');
assert.ok(m.massifProfile(-3310).middle>0.63,'companion range preserved');
assert.equal(m.massifProfile(-3600).near,0,'open water follows first cape');

// Check actual world massifProfile continuity across global crest cell boundaries.
for(const [span,offset] of [[735,91],[1125,-254],[1480,330]]){
 for(let i=-12;i<=2;i++){
  const z=i*span-offset;
  if(z>0||z<-15000)continue;
  const pL=m.massifProfile(z-0.01),pR=m.massifProfile(z+0.01);
  for(const k of ['A','B','C','a','b','c'])maxProfileJump=Math.max(maxProfileJump,Math.abs(pR[k]-pL[k]));
 }
}
assert.ok(maxProfileJump<0.5,`world massifProfile discontinuity ${maxProfileJump}`);

const cache={raw:new Map(),shaded:new Map()};
const gA=m.massifGeometry(-11,cache),gB=m.massifGeometry(-12,cache);
assert.equal(gA.index.count/3,14784);
assert.equal(gB.index.count/3,14784);
assert.equal(gA.attributes.position.count,225*34);
assert.equal(gB.attributes.position.count,225*34);
assert.deepEqual(gA.index.array,gB.index.array);
for(const k of ['position','color']){
 assert.deepEqual(gA.attributes[k].array.slice(0,-8*34*3),gB.attributes[k].array.slice(8*34*3));
}
let minOff=Infinity;
for(const g of [gA,gB]){
 const p=g.attributes.position;
 for(let i=0;i<p.count;i++)if(p.getY(i)>m.WATER)minOff=Math.min(minOff,m.roadX(p.getZ(i))-p.getX(i));
 assert.ok(g.attributes.position.array.every(Number.isFinite));
 assert.ok(g.attributes.color.array.every(Number.isFinite));
 g.dispose();
}
assert.ok(minOff>=180,'remote land cannot intrude on nearby shore');
const mat=m.massifMaterial({});
assert.equal(mat.customProgramCacheKey(),'coast-massif-airlight-4-ecotones');
assert.equal(mat.fog,false);
mat.dispose();

console.log(JSON.stringify({
 samples,
 minVal:+minVal.toFixed(4),
 maxVal:+maxVal.toFixed(4),
 maxSeamJump,
 maxSeamSlopeJump:+maxSeamSlopeJump.toFixed(6),
 maxSlope:+maxSlope.toFixed(4),
 maxSlopeJumpCoarse:+maxSlopeJumpCoarse.toFixed(6),
 maxSlopeJumpFine:+maxSlopeJumpFine.toFixed(6),
 meanAsym:+meanAsym.toFixed(4),
 saddleReliefCount,
 peakStd:+peakStd.toFixed(4),
 profiles,
 nearOpenStations:open,
 maxProfileJump:+maxProfileJump.toFixed(6),
 minimumEmergedOffset:+minOff.toFixed(2),
 triangles:14784,
 vertices:225*34,
 status:'ok'
}));
