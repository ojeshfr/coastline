import assert from 'node:assert/strict';
import {roadDetailReference as ref,roadDetailGLSL} from './docs/road-detail.js';
import {roadX,roadY} from './docs/road.js';
import * as T from './docs/vendor/three.module.js';import {World} from './docs/world.js';

// Parameter bounds over a metre-scale survey.
let n=0,min=Infinity,max=-Infinity,paintMin=1,fill=0,seal=0;
for(let z=-640;z<=640;z+=.47)for(let o=-7.45;o<=7.45;o+=.17){
 const a=ref({o,z}),p=ref({o,z,luma:.65});
 for(const v of Object.values(a))assert.ok(Number.isFinite(v));
 assert.ok(a.relief>=.5&&a.relief<=1.37,'relief '+a.relief);
 assert.ok(a.fill>=0&&a.fill<=1&&a.seal>=0&&a.seal<=1&&a.crack>=0&&a.crack<=1);
 min=Math.min(min,a.gain);max=Math.max(max,a.gain);
 paintMin=Math.min(paintMin,p.finish);assert.ok(p.finish<=1+1e-9,'paint brightened');
 if(a.fill>.9)fill++;if(a.seal>.3)seal++;n++;
}
assert.ok(min>=.22&&max<=1.3&&max-min>.25,'asphalt gain '+min+' '+max);
assert.ok(paintMin>=.869,'paint too worn '+paintMin);
assert.ok(fill/n>.002&&fill/n<.06,'patch coverage '+fill/n);assert.ok(seal>0);

// Edge cracks: present, confined inside the edge paint, and only a thin share.
const cracks=[];let edgeN=0;
for(let z=0;z>=-400;z-=.05)for(const side of [-1,1]){
 let best=null;
 for(let k=6.3;k<=6.9;k+=.008){const c=ref({o:side*k,z,footX:.008}).crack;edgeN++;if(c>.6&&(!best||c>best.c))best={o:side*k,z,c};}
 if(best)cracks.push(best);
}
assert.ok(cracks.length>500,'no edge cracks');
for(let z=-400;z<=0;z+=.31)for(let o=-6.15;o<=6.15;o+=.21)assert.equal(ref({o,z}).crack,0,'crack in travel lanes');
for(let z=-400;z<=0;z+=.11)for(const o of [-7.02,7.02])assert.ok(ref({o,z,luma:.65}).finish>=.869);

// Wet, damp and low sun are the previous road exactly; far field is neutral.
for(const z of [-1000,-192.001,0,481])for(const o of [-6.6,-3.5,0,1.75,6.6]){
 for(const s of [{wetness:.002},{wetness:.14},{wetness:.98},{sun:.05},{sun:-.5},{dist:120},{dist:400}]){
  const r=ref({o,z,...s});assert.deepEqual([r.finish,r.relief],[1,1]);
 }
}
// Antialias: a wide pixel footprint leaves no dark thin lines or fine grain.
for(const c of cracks.filter((_,i)=>i%11===0))assert.ok(ref({o:c.o,z:c.z,footX:.2,footZ:.6,dist:35}).crack<=.13);
for(let z=-60;z<=60;z+=.73)for(let o=-5.9;o<=5.9;o+=.31){
 const r=ref({o,z,dist:90,footX:.2,footZ:1});assert.equal(r.relief>1,false);
}
// Deterministic world-metre scaling with no 48 m atlas repeat.
let differs=0,total=0;
for(let z=-200;z<=200;z+=.83)for(let o=-6;o<=6;o+=.41){
 assert.deepEqual(ref({o,z}),ref({o,z}));
 if(Math.abs(ref({o,z}).gain-ref({o,z:z+48}).gain)>.015)differs++;total++;
}
assert.ok(differs/total>.5,'repeats atlas phase');

// Shader contract: High only, no new sample/output, same draw/material setup.
const w=new World(new T.Scene(),'high');
const high={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader},low={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};
w.roadMatHigh.onBeforeCompile(high);w.roadMatLow.onBeforeCompile(low);
assert.ok(high.fragmentShader.includes(roadDetailGLSL.trim()));
assert.ok(high.fragmentShader.indexOf('float rdRelief')<high.fragmentShader.indexOf('* rdRelief'));
assert.ok(!low.fragmentShader.includes('rdRelief')&&!low.fragmentShader.includes('ROAD-DETAIL'));
assert.ok(!/texture\w*\s*\(/.test(roadDetailGLSL),'new texture access');
assert.ok(!/roughnessFactor|wetFilm|wetPuddle|gl_Position|totalEmissive/.test(roadDetailGLSL));
w.dispose();

// Capture points for before/after comparison. World x/y from the road curve.
const at=(o,z)=>({o:+o.toFixed(2),z:+z.toFixed(2),worldX:+(roadX(z)+o).toFixed(2),roadY:+roadY(z).toFixed(2)});
const patches=[];
for(let z=-5;z>=-600&&patches.length<3;z-=.25)for(const o of [-5.25,-1.75,1.75,5.25]){
 if(ref({o,z}).fill>.99&&!patches.some(p=>p.o===o&&Math.abs(p.z-z)<8))patches.push(at(o,z));
}
const crackViews=[];
for(const c of cracks)if(c.c>.9&&crackViews.every(p=>Math.abs(p.z-c.z)>30)){crackViews.push(at(c.o,c.z));if(crackViews.length===3)break;}
console.log(JSON.stringify({samples:n,asphaltMultiplier:[min,max],paintMinimum:paintMin,patchCoverage:fill/n,patches,crackViews,wetIdentity:true,newTextureSamples:0,extraDraws:0}));
