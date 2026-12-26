
import assert from 'node:assert/strict';import fs from 'node:fs';import * as T from './docs/vendor/three.module.js';import {World} from './docs/world.js';import {roadX} from './docs/road.js';import {woodlandSubstrateWeights} from './docs/woodland-ground-fields.js';
let samples=0;
for(const f of [.15,.45,.8,1])for(const g of [.03,.3,.6,1])for(const climate of [0,.3,.7,1])for(const wet of [0,.4,1])for(const dry of [0,.5,1])for(const hollow of [-.45,0,.45]){
 let prev=null;
 for(let i=0;i<=20;i++){const x=woodlandSubstrateWeights(f,g,climate,i/20,wet,dry,hollow);assert(x.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  if(prev){assert(x[0]>=prev[0]-1e-12);assert(x[1]<=prev[1]+1e-12);}prev=x;samples++;
 }
}
const w=new World(new T.Scene(),'high');w.update(-2016,.016,.57);let modified=0,checks=0,maxCell=0,trees=0,oldProtected=0;
for(const [id,t] of w.tiles){
 const m=t.group.children.find(m=>m.material===w.landMat);assert(m);
 const p=m.geometry.attributes.position,sw=m.geometry.attributes.coastSwardTag,f=m.geometry.attributes.coastFloorTag,cl=m.geometry.attributes.coastCliffTag,bed=m.geometry.attributes.coastBedTag;
 assert.equal(sw.itemSize,3);assert.equal(sw.count,p.count);assert(bed&&bed.count===p.count);
 let marks=0;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),z=p.getZ(i),o=x-roadX(z),q=sw.getZ(i),local=z-id*192;
  assert([sw.getX(i),sw.getY(i),q,f.getX(i),f.getY(i)].every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  const protectedVertex=o<=11.3999||o>=105.0001||p.getY(i)<=-10.6001||local<=2.9999||local>=189.0001||cl.getX(i)>=.04501||f.getY(i)>.02501||t.feature&&t.feature!=='grove';
  if(protectedVertex){assert.equal(q,0);oldProtected++;}
  if(q>0){assert(o>11.39&&o<105.01&&cl.getX(i)<.04501);assert.equal(bed.getX(i),0);marks++;}
 }
 if(t.woodlandSubstrate){assert.equal(t.woodlandSubstrate.vertices,marks);modified+=marks;checks+=t.woodlandSubstrate.checks;maxCell=Math.max(maxCell,t.woodlandSubstrate.maxCell);trees+=t.woodlandSubstrate.crowns;}else assert.equal(marks,0);
}
const t=w.tiles.get(-11),g=t.group.children.find(m=>m.material===w.landMat).geometry,p=g.attributes.position,f=g.attributes.coastFloorTag,s=g.attributes.coastSwardTag,cl=g.attributes.coastCliffTag;
const actualTrees=t.plants.filter(a=>a[0]<5&&a[1]-roadX(a[3])>7.9&&a[1]-roadX(a[3])<130),under=[],open=[];
for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),o=x-roadX(z),sw=s.getX(i),fo=f.getX(i);if(o<10.6||o>105||sw<=.001||cl.getX(i)>.045||z-t.id*192<10||z-t.id*192>182)continue;
 let d2=Infinity;for(const [,xx,,zz,ww] of actualTrees){const r=ww*.56+2.4;d2=Math.min(d2,((x-xx)**2+(z-zz)**2)/(r*r));}
 const a=[fo,sw,sw/(fo+sw+1e-6)];if(d2<.58**2)under.push(a);else if(d2>1.18**2)open.push(a);
}
const median=(a,k)=>a.map(p=>p[k]).sort((a,b)=>a-b)[Math.floor(a.length/2)];
const u=[0,1,2].map(k=>median(under,k)),v=[0,1,2].map(k=>median(open,k));assert(u[0]>v[0]*1.5);assert(v[1]>u[1]*1.4);
const material=w.landMat,shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};material.onBeforeCompile(shader);
assert.equal(material.customProgramCacheKey(),'coast-terrain-strata-11-sward-warp-beds-habitat');assert(shader.vertexShader.includes('attribute vec3 coastSwardTag'));
const a=shader.fragmentShader.indexOf('float habitatMacro='),b=shader.fragmentShader.indexOf('// Real CC0 sedimentary cliff',a);assert(a>0&&b>a);
const macro=shader.fragmentShader.slice(a,b);assert(macro.includes('vCoastSward.z')&&macro.includes('vSeaward')&&macro.includes('vCoastCliff.x'));assert(!macro.match(/texture2D|texture\(|sampler|reflectedLight|totalEmissiveRadiance/));assert(shader.fragmentShader.includes('cliffFace=max(cliffFace,bedFace)')); // retain accepted seaward bed continuity
assert(t.successionCover.members.length===80&&w._oliveHero.sites[0].plant===t.plants[63]);
w.setQuality('low');w.update(-2016,.016,.57);for(const q of w.tiles.values()){assert(!q.woodlandSubstrate);assert(q.group.children.every(m=>!m.geometry.attributes.coastSwardTag));}
w.dispose();console.log(JSON.stringify({weightCases:samples,modified,checks,maxCell,crowns:trees,protectedVertices:oldProtected,actualUnder:{count:under.length,medianForest:u[0],medianSward:u[1],relativeSward:u[2]},actualOpen:{count:open.length,medianForest:v[0],medianSward:v[1],relativeSward:v[2]},noNewSamplerShadeLight:true,protectedBedAndLow:true},null,2));
