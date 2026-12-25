// Portable CPU water refinement regression. No fixture, image or filesystem writes.
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {windAtlas,waterFragment,planarWaterFragment,surfFragment,createCoastalWater} from './docs/coastal-water.js';
import {World} from './docs/world.js';
import {roadX} from './docs/road.js';
const t=windAtlas(),a=windAtlas(),data=t.image.data;
assert.equal(t.image.width,128);assert.equal(t.image.height,128);assert.equal(data.length,65536);
assert.deepEqual(data,a.image.data);assert.equal(t.wrapS,T.RepeatWrapping);assert.equal(t.wrapT,T.RepeatWrapping);assert.equal(t.minFilter,T.LinearMipmapLinearFilter);assert.ok(t.generateMipmaps);
let x=0,z=0,xx=0,zz=0,xz=0,n=data.length/4;for(let i=0;i<data.length;i+=4){const u=data[i]/255-.5,v=data[i+1]/255-.5;x+=u;z+=v;xx+=u*u;zz+=v*v;xz+=u*v;}
const cxx=xx/n-(x/n)**2,czz=zz/n-(z/n)**2,cxz=xz/n-x*z/(n*n),tr=cxx+czz,disc=Math.hypot(cxx-czz,2*cxz),anisotropy=(tr+disc)/(tr-disc);
assert.ok(anisotropy>1&&anisotropy<2.15,'crossed-wave atlas became highly directional');assert.ok(Math.sqrt(cxx)>.12&&Math.sqrt(czz)>.12,'flat wind spectrum');
const sampleCount=s=>(s.match(/texture(?:2D|Grad)\(/g)||[]).length;
assert.equal(sampleCount(waterFragment),2);assert.equal(sampleCount(planarWaterFragment),3);assert.equal(sampleCount(surfFragment),2);
for(const code of [waterFragment,planarWaterFragment]){
 assert.ok(code.includes('broadSlope')&&code.includes('crossSlope')&&code.includes('filteredMu')&&code.includes('filteredH'));assert.ok(code.includes('smoothstep(1550.,2480.,dist)'));
}
assert.ok(!waterFragment.includes('uPlanarMap')&&planarWaterFragment.includes('wp+roughRay*reach'));assert.ok(surfFragment.includes('float broken=')&&surfFragment.includes('fBed')&&surfFragment.includes('shallowAlpha'));
const dummy={};for(const n of ['Cloud','Rain','Mist','SunDir','SkyZenith','SkySun'])dummy['uRoad'+n]={value:0};
const w0=createCoastalWater(dummy);assert.equal(w0.water.uniforms.uWindAtlas.value,null);assert.equal(w0.surf.uniforms.uWindAtlas,w0.water.uniforms.uWindAtlas);assert.equal(w0.surf.forceSinglePass,true);assert.ok(w0.surf.transparent&&!w0.surf.depthWrite);w0.water.dispose();w0.surf.dispose();
const low=new World(new T.Scene(),'low');low.update(-2400,0,.5);
assert.equal(low.waterMat.uniforms.uWindAtlas.value,null);
for(const t of low.tiles.values())assert.ok(!t.group.children.some(m=>m.material===low.foamMat));
assert.ok(low.water.geometry===low.waterGeoLow&&low.water.material===low.waterMatLow);
assert.ok(low.water.geometry.getAttribute('color'));low.dispose();
const high=new World(new T.Scene(),'high');high.update(-2400,0,.5);assert.equal(high.water.geometry,high.waterGeo);assert.equal(high.water.material,high.waterMat);let pairs=0,samples=0,maxDepth=0,nearDry=0,offWet=0;
for(const tile of high.tiles.values())for(const mesh of tile.group.children){
 if(mesh.material!==high.foamMat)continue;const g=mesh.geometry,p=g.getAttribute('position'),uv=g.getAttribute('uv'),col=g.getAttribute('color');assert.ok(p&&uv&&col);assert.equal(p.count%2,0);
 for(let i=0;i<p.count;i+=2){
  assert.equal(uv.getX(i),0);assert.equal(uv.getX(i+1),1);assert.ok(Math.abs(p.getZ(i)-p.getZ(i+1))<1e-4);assert.ok(Math.abs(p.getY(i)+11.52)<1e-4);
  const d0=uv.getY(i),d1=uv.getY(i+1);assert.ok(Number.isFinite(d0)&&Number.isFinite(d1)&&d0>=0&&d1>=0);maxDepth=Math.max(maxDepth,d0,d1);if(d0<.025)nearDry++;if(d1>.15)offWet++;pairs++;
  for(let j=0;j<2;j++)assert.ok([col.getX(i+j),col.getY(i+j),col.getZ(i+j)].every(v=>Number.isFinite(v)&&v>=0));
  if(p.getZ(i)>-2500&&p.getZ(i)<-2300)samples++;
 }
}
assert.ok(pairs>100&&nearDry>0&&offWet>0&&maxDepth>.6&&samples>5);
const clamp=x=>Math.min(1,Math.max(0,x)),sm=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const alpha=(depth,x,mu,day,rain,mist,eyeD,a,b)=>sm(.025,.16,depth)*(1-sm(.77,1.75,depth))*sm(.035,.17,x)*(1-sm(.68,.98,x))*sm(-.09,.19,day)*(1-(.0204+.9796*(1-mu)**5))*(1-.78*rain)*(1-.48*mist)*(1-sm(48,106,eyeD))*.42*(.84+.16*a+.08*b);
const clear=alpha(.55,.44,.67,.87,0,.08,40,.5,.5),rain=alpha(.55,.44,.67,.87,.88,.84,40,.5,.5);
assert.ok(clear>.2&&clear<.44&&rain<clear*.23);
for(const n of [alpha(0,.4,.7,.87,0,0,40,.5,.5),alpha(1.8,.4,.7,.87,0,0,40,.5,.5),alpha(.6,.4,0,.87,0,0,40,.5,.5),alpha(.6,.4,.7,-.87,0,0,40,.5,.5),alpha(.6,.4,.7,.87,0,0,107,.5,.5)])assert.equal(n,0);
let atlasDisposed=0;high.waterMat.uniforms.uWindAtlas.value.addEventListener('dispose',()=>atlasDisposed++);high.dispose();assert.equal(atlasDisposed,1);t.dispose();a.dispose();
console.log('PASS crossed-water atlas, exact 2/3/2 sampler counts, Low no wave texture/shore draws, true coastal strip depth, physical shelf gates and one atlas disposal.',{anisotropy,pairs,maxDepth,nearDry,offWet});
