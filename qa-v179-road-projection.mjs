import {createHash} from 'node:crypto';
import {reverseV180Road} from './qa-support/v180-world-pin.mjs';
import {reverseV178World} from './qa-support/v178-world-pin.mjs';
import {reverseV172Shoulder} from './qa-support/v172-shoulder-pin.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import * as T from './docs/vendor/three.module.js';
import {roadStradaUV,roadStradaGLSL,roadStradaNormalGLSL,roadStradaReference} from './docs/road-strada.js';
import {stonegateChunkMesh} from './docs/stonegate-render.js';
import {roadX} from './docs/road.js';
import {reverseV179Road} from './qa-support/v179-road-pin.mjs';
import {reverseV188HazelWorld} from './qa-support/v188-hazel-world-pin.mjs';
import {reverseV191RailWorld} from './qa-support/v191-rail-world-pin.mjs';
// Exact preceding road module is byte-identical in V160 and V171.
const exact='6e7ba24ccde4a45f84ff8609387e7bb435a5adfd';
const oldFile=p=>execFileSync('git',['show',exact+':'+p],{encoding:'utf8',cwd:new URL('.',import.meta.url)});
const source=fs.readFileSync(new URL('./docs/world.js',import.meta.url),'utf8'),beforeWorld=reverseV179Road(source.replaceAll('\r\n','\n'));
// Retain V188 in both runtime worlds; reverse only for the exact historical source oracle.
const pinnedBeforeWorld=reverseV179Road(reverseV188HazelWorld(reverseV191RailWorld(source)));
assert.equal(pinnedBeforeWorld,reverseV180Road(source),'exact immediate V178 comparator after V188 reversal');
const exactV171=reverseV172Shoulder(reverseV178World(pinnedBeforeWorld));
const sourcePin=createHash('sha256').update(exactV171).digest('hex')==='ebc63c62c861ec8ac9b98476eb617cf5cee5b85cf0231681981f45fa57d3e5d2';
assert(sourcePin,'exact historical V171 source pin');
const oldRoadSrc=oldFile('docs/road-strada.js');
assert.equal(createHash('sha256').update(oldRoadSrc).digest('hex'),'96377939b4f97cb1e7e3b40be8e17bea1d4aa3e5ee20f7f305601b5e0c09e86d');
const oldRoadURL='data:text/javascript;base64,'+Buffer.from(oldRoadSrc).toString('base64');
const oldRoad=await import(oldRoadURL);
function data(src,overrides={}){
 const url=new URL('./docs/world.js',import.meta.url);
 return 'data:text/javascript;base64,'+Buffer.from(src.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+(overrides[p]||new URL(p,url).href)+b).replaceAll('import.meta.url',JSON.stringify(url.href))+'\nexport {makeTile};').toString('base64');
}
const before=await import(data(beforeWorld,{'./road-strada.js':oldRoadURL})),after=await import(data(source));
const a=new before.World(new T.Scene(),'high'),b=new after.World(new T.Scene(),'high');
function shader(lib){return {uniforms:{},vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader};}
const ah=shader(T.ShaderLib.physical),bh=shader(T.ShaderLib.physical),al=shader(T.ShaderLib.lambert),bl=shader(T.ShaderLib.lambert);
a.roadMatHigh.onBeforeCompile(ah);b.roadMatHigh.onBeforeCompile(bh);a.roadMatLow.onBeforeCompile(al);b.roadMatLow.onBeforeCompile(bl);
assert.equal(ah.vertexShader,bh.vertexShader);
assert.equal(bh.fragmentShader.replace(roadStradaGLSL.trim(),oldRoad.roadStradaGLSL.trim()).replace(roadStradaNormalGLSL.trim(),oldRoad.roadStradaNormalGLSL.trim()),ah.fragmentShader,'exact unchanged High outside projection');
assert.equal(al.fragmentShader,bl.fragmentShader);assert.equal(al.vertexShader,bl.vertexShader);
assert.deepEqual(Object.keys(ah.uniforms).sort(),Object.keys(bh.uniforms).sort());
assert.equal(b.roadMatHigh.customProgramCacheKey(),a.roadMatHigh.customProgramCacheKey()+'-worldchip-v179');
assert.equal(b.roadMatLow.customProgramCacheKey(),a.roadMatLow.customProgramCacheKey());
assert.equal((bh.fragmentShader.match(/textureGrad\(uRoadChipMap,/g)||[]).length,2);
assert.equal((bh.fragmentShader.match(/sampler2D\s+uRoadChipMap\b/g)||[]).length,1);
assert(bh.fragmentShader.includes('vec2 chipMetre=vWetWorld.xz;'));
assert(bh.fragmentShader.includes('vec2 chipDx=dFdx(chipMetre),chipDy=dFdy(chipMetre);'));
assert(bh.fragmentShader.includes('vec2 chipWrap=mod(chipMetre+2500.,5000.)-2500.;'));
assert(bh.fragmentShader.includes('(chipRot*chipDx)*.359,(chipRot*chipDy)*.359'));
assert(bh.fragmentShader.includes('(chipRotT*chipDx)*vec2(.129,.166),(chipRotT*chipDy)*vec2(.129,.166)'));
assert(bh.fragmentShader.includes('(chipRotT*((chipA.rg-.5)*2.))*chipFadeA*.72+(chipRot*((chipB.rg-.5)*2.))*chipFadeB*.38'));
a.dispose();b.dispose();

const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
function host(quality,preview){return {quality,stonegatePreview:preview,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshBasicMaterial({side:T.DoubleSide})]))};}
let geometryVertices=0,roadRows=0,mainRows=0,maxMetricError=0,minOld=1,maxOld=0,minNew=Infinity,maxNew=0,maxStraightErr=0;
const checkWorldMetric=(p,q)=>{
 const uv0=roadStradaUV(p[0],p[2]).uvA,uv1=roadStradaUV(q[0],q[2]).uvA;
 const len=Math.hypot(q[0]-p[0],q[2]-p[2]),ratio=Math.hypot(uv1[0]-uv0[0],uv1[1]-uv0[1])/(len*.359);
 maxMetricError=Math.max(maxMetricError,Math.abs(ratio-1));assert(Math.abs(ratio-1)<1e-8);return ratio;
};
for(const id of [-36,-35]){
 const mesh=stonegateChunkMesh(id);
 for(let i=0;i<mesh.stations.length;i++){
  const p=mesh.positions[2*i],q=mesh.positions[2*i+1],w=Math.hypot(p[0]-q[0],p[2]-q[2]);if(w<6.49)continue;
  const old=(mesh.uvs[2*i+1][0]-mesh.uvs[2*i][0])*15/w;
  minOld=Math.min(old,minOld);maxOld=Math.max(old,maxOld);
  const oldA=oldRoad.roadStradaUV((mesh.uvs[2*i][0]-.5)*15,p[2]).uvA,oldB=oldRoad.roadStradaUV((mesh.uvs[2*i+1][0]-.5)*15,q[2]).uvA;
  const physicalBefore=Math.hypot(oldA[0]-oldB[0],oldA[1]-oldB[1])/(w*.359);
  assert(physicalBefore<.65,'branch texture physically stretched');
  const now=checkWorldMetric(p,q);minNew=Math.min(minNew,now);maxNew=Math.max(maxNew,now);roadRows++;
 }
}
for(const quality of ['high','low'])for(const id of [-36,-35,-13,0]){
 const w=host(quality,true),t=before.makeTile(w,id),u=after.makeTile(w,id);
 assert.equal(t.group.children.length,u.group.children.length);
 for(let i=0;i<t.group.children.length;i++){
  const A=t.group.children[i].geometry,B=u.group.children[i].geometry;
  assert.deepEqual(A.index.array,B.index.array);assert.deepEqual(Object.keys(A.attributes),Object.keys(B.attributes));
  for(const k of Object.keys(A.attributes))assert.deepEqual(A.attributes[k].array,B.attributes[k].array,k);
  geometryVertices+=B.attributes.position.count;
  if(u.group.children[i].material===w.roadMat){
   const p=B.attributes.position,uv=B.attributes.uv;
   for(let j=0;j<p.count-1;j+=2){if(Math.abs(uv.getX(j))>.0001||Math.abs(uv.getX(j+1)-1)>.0001)continue;
    const x=[p.getX(j),p.getY(j),p.getZ(j)],y=[p.getX(j+1),p.getY(j+1),p.getZ(j+1)];
    const width=Math.hypot(y[0]-x[0],y[2]-x[2]);if(Math.abs(width-15)>.005)continue;
    const old=(uv.getX(j+1)-uv.getX(j))*15/width;
    maxStraightErr=Math.max(maxStraightErr,Math.abs(old-1));checkWorldMetric(x,y);mainRows++;
   }
  }
  A.dispose();B.dispose();
 }
 for(const m of mats)w[m].dispose();
}
assert(roadRows>85&&mainRows>180);assert(minOld<.325&&maxOld<.325);
// Real projection's inverse rotation preserves gradient length and wet fade.
const neutral=[.5,.5,.476,.503],norm=(v)=>Math.hypot(...v.deriv);
for(let i=0;i<2048;i++){
 const theta=i*2*Math.PI/2048,u=.24*Math.cos(theta),v=.24*Math.sin(theta);
 for(const [key,f] of [['chipA',.72],['chipB',.38]]) {
  const opts={o:1.75,z:-6720,[key]:[.5+u/2,.5+v/2,.58,.63]},dry=roadStradaReference(opts),old=oldRoad.roadStradaReference(opts);
  assert(Math.abs(norm(dry)-norm(old))<1e-12);
  const film=roadStradaReference({...opts,wetFilm:1}),pool=roadStradaReference({...opts,wetFilm:1,wetPuddle:1});
  assert(norm(film)<norm(dry)&&norm(pool)<norm(film));
  const paint=roadStradaReference({...opts,o:7.02,luma:.65});
  assert(norm(paint)<norm(dry)*.25);
  assert.equal(dry.albedoGain,old.albedoGain);assert.equal(dry.roughDelta,old.roughDelta);
 }
}
console.log(JSON.stringify({ok:true,sourcePin,branchFullRows:roadRows,oldLateralUVMetreRatio:[minOld,maxOld],newWorldMetricRatio:[minNew,maxNew],maxMetricError,mainRows,maxStraightErr,geometryVertices,normalOrientationSamples:4096,unchangedPaintWetGains:true,highShaderOutsideProjectionExact:true,lowShaderExact:true,textureSamplesPerPixelMax:2,nativeVisualQA:false},null,2));
