import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {remoteCape,remoteIsletGuard,foldedCrest,remoteRangeOrigin} from './docs/massif-shapes.js';
let samples=0;
for(let i=-50;i<=50;i++){
 const center=-3*192+71+i*17*192;
 for(const d of [-184,-170,0,170,184])assert.equal(remoteIsletGuard(center+d),0);
 for(const d of [-280,-278,278,280])assert.equal(remoteIsletGuard(center+d),1);
 for(const [step,seed] of [[735,111],[1125,211],[1480,311]]){
  const x=i*step,lo=foldedCrest(x-1e-5,step,seed),hi=foldedCrest(x+1e-5,step,seed);assert.ok(Math.abs(lo-hi)<1e-6,'crest boundary discontinuity');
  for(let j=0;j<=128;j++){const a=foldedCrest(x+j*step/128,step,seed);assert.ok(Number.isFinite(a)&&a>=.27&&a<=1);samples++;}
 }
}
assert.ok(remoteCape(-3070)>.85&&remoteCape(-9500)>.69);
for(const z of [-16000,-12890,-6210,-3800,0,16000])assert.equal(remoteCape(z),0,'untouched open bays');
for(const z of [-48000,-2200,0,48000])assert.equal(remoteRangeOrigin(z,31.7,0),31.7);
const url=new URL('./docs/world.js',import.meta.url),source=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {massifProfile,massifGeometry,massifHeight,massifMaterial,roadX,WATER};').toString('base64'));
let profiles=0,open=0;
for(let z=0;z>=-15000;z-=12){
 const p=m.massifProfile(z);assert.equal(p.xs.length,34);assert.equal(p.xs[0],175);assert.equal(p.xs.at(-1),2880);assert(p.xs.every((v,i)=>Number.isFinite(v)&&(!i||v>p.xs[i-1])));
 for(const v of [p.A,p.B,p.C])assert.ok(Number.isFinite(v)&&v>=0&&v<620);
 assert.equal(m.massifHeight(175,z,p),m.WATER-16);assert.equal(m.massifHeight(2880,z,p),m.WATER-16);
 if(p.near<.05)open++;profiles++;
}
assert.ok(open>=140,'small capes must retain substantial open bays');
assert.ok(m.massifProfile(-3070).A>130&&m.massifProfile(-3070).near>.80,'actual first headland');
assert.ok(m.massifProfile(-3310).middle>.63,'actual companion range');
assert.equal(m.massifProfile(-3600).near,0,'open water follows first cape');
const cache={raw:new Map(),shaded:new Map()},a=m.massifGeometry(-11,cache),b=m.massifGeometry(-12,cache);
assert.equal(a.index.count/3,14784);assert.equal(b.index.count/3,14784);
assert.equal(a.attributes.position.count,225*34);assert.equal(b.attributes.position.count,225*34);
assert.deepEqual(a.index.array,b.index.array);
for(const k of ['position','color']){const u=a.attributes[k].array,v=b.attributes[k].array;assert.deepEqual(u.slice(0,-8*34*3),v.slice(8*34*3));}
let minOff=Infinity;
for(const g of [a,b]){
 const p=g.attributes.position;
 for(let i=0;i<p.count;i++)if(p.getY(i)>m.WATER){minOff=Math.min(minOff,m.roadX(p.getZ(i))-p.getX(i));}
 assert(g.attributes.position.array.every(Number.isFinite));assert(g.attributes.color.array.every(Number.isFinite));g.dispose();
}
assert.ok(minOff>=180,'remote land cannot intrude on nearby shore');
assert.ok(cache.raw.size<=227&&cache.shaded.size<=225);
const mat=m.massifMaterial({});assert.equal(mat.customProgramCacheKey(),'coast-massif-airlight-4-ecotones');assert.equal(mat.fog,false);mat.dispose();
console.log(JSON.stringify({samples,profiles,nearOpenStations:open,triangles:14784,vertices:225*34,streamingExact:true,minimumEmergedOffset:minOff,existingHazeProgram:true}));
