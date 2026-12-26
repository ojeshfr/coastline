import {reverseV180Road} from './qa-support/v180-world-pin.mjs';
import {reverseV178World} from './qa-support/v178-world-pin.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {stonegateShoulderVisual,STONEGATE_SHOULDER_TAG} from './docs/stonegate-shoulder-material.js';
import {reverseV172Shoulder} from './qa-support/v172-shoulder-pin.mjs';
import {reverseV171World} from './qa-support/v171-world-pin.mjs';
import {roadX} from './docs/road.js';
import {stonegateRibbonContains} from './docs/stonegate-render.js';

const exact='c8e540f6040145bc2a2eb83dc5376ac324739b51';
const oldFile=p=>execFileSync('git',['show',exact+':'+p],{encoding:'utf8',cwd:new URL('.',import.meta.url)});
const baseWorld=oldFile('docs/world.js'),candidate=fs.readFileSync(new URL('./docs/world.js',import.meta.url),'utf8');
const beforeWorld=reverseV172Shoulder(candidate.replaceAll('\r\n','\n'));
const exactV171=reverseV172Shoulder(reverseV178World(reverseV180Road(candidate)));
const exactV171Hash=createHash('sha256').update(exactV171).digest('hex');
assert.equal(exactV171Hash,'ebc63c62c861ec8ac9b98476eb617cf5cee5b85cf0231681981f45fa57d3e5d2','exact V171 recovered by reversing just shoulder hooks');
const sourcePin=reverseV171World(exactV171)===baseWorld.replaceAll('\r\n','\n');
assert(sourcePin,'exact V168 source recovered by reversing independently verified preceding lanes');
function importSource(source,file,overrides={},exports=''){
 const url=new URL(file,import.meta.url);
 const expanded=source.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+(overrides[p]||new URL(p,url).href)+b).replaceAll('import.meta.url',JSON.stringify(url.href));
 return 'data:text/javascript;base64,'+Buffer.from(expanded+'\n'+exports).toString('base64');
}
const exactPriorDetail=oldFile('docs/stonegate-road-detail.js');
assert.equal(createHash('sha256').update(exactPriorDetail).digest('hex'),'45121e84ca687e24bdc6f4342f68d071937df436709886840549fbb5d084a212','exact unchanged prior road-detail source');
const beforeDetail=importSource(exactPriorDetail,'./docs/stonegate-road-detail.js');
const previous=await import(importSource(beforeWorld,'./docs/world.js',{'./stonegate-road-detail.js':beforeDetail},'export {makeTile,masonryMaterial};'));
const live=await import(importSource(candidate,'./docs/world.js',{},'export {makeTile,masonryMaterial};'));
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
function host(quality,stonegatePreview){return {quality,stonegatePreview,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshBasicMaterial({side:T.DoubleSide})]))};}
function equal(a,b,label){assert.equal(a.length,b.length,label);for(let i=0;i<a.length;i++)assert.equal(a[i],b[i],label+' '+i);}
let changed=0,triangles=0,area=0,roadChecks=0,duplicate=0,otherVertices=0,lowVertices=0;
const seam=new Map(),seamRows=new Map();
for(const quality of ['high','low'])for(const preview of [true,false])for(const id of [-36,-35,-13,0]){
 const w=host(quality,preview),a=previous.makeTile(w,id),b=live.makeTile(w,id);
 assert.equal(a.group.children.length,b.group.children.length);
 assert.deepEqual(a.stonegateDetails,b.stonegateDetails);
 const active=quality==='high'&&preview&&[-36,-35].includes(id);
 for(let k=0;k<b.group.children.length;k++){
  const ga=a.group.children[k].geometry,gb=b.group.children[k].geometry;
  assert.equal(a.group.children[k].material,b.group.children[k].material);
  assert.deepEqual(Object.keys(ga.attributes).sort(),Object.keys(gb.attributes).sort());
  equal(ga.index.array,gb.index.array,'indices');
  const prop=active&&b.group.children[k].material===w.propMatHigh;
  const r=prop?b.stonegateDetails.ranges.shoulder:null;
  for(const key of Object.keys(gb.attributes)){
   const x=ga.attributes[key],y=gb.attributes[key];assert.equal(x.count,y.count);
   if(!r||!['color','coastStoneUv'].includes(key)){equal(x.array,y.array,key);continue;}
   for(let i=0;i<x.count;i++){
    if(i<r.vertexStart||i>=r.vertexStart+r.vertexCount){
      for(let j=0;j<x.itemSize;j++)assert.equal(x.array[i*x.itemSize+j],y.array[i*y.itemSize+j],key+' protected '+i);
      otherVertices++;
    }
   }
  }
  if(quality==='low')lowVertices+=gb.attributes.position.count;
  if(prop){
   const p=gb.attributes.position,s=gb.attributes.coastStoneUv,old=ga.attributes.coastStoneUv,c=gb.attributes.color;
   for(let i=r.vertexStart;i<r.vertexStart+r.vertexCount;i++){
    const pos=[p.getX(i),p.getY(i),p.getZ(i)],tag=s.getZ(i),outer=tag===8.25;
    assert(tag===8||outer);assert.equal(old.getZ(i),0);changed++;
    const d=stonegateShoulderVisual(pos,outer);assert(Math.abs(s.getX(i)-d.uv[0])<.00015&&Math.abs(s.getY(i)-d.uv[1])<.00015);
    // Exact repeated endpoint tag/UV/colour, including shared chunk seam.
    const xyz=pos.map(x=>x.toFixed(5)).join(','),visual=[s.getX(i),s.getY(i),tag,c.getX(i),c.getY(i),c.getZ(i)];
    if(seam.has(xyz)){assert.deepEqual(visual,seam.get(xyz));duplicate++;}seam.set(xyz,visual);
    if(Math.abs(pos[2]+6720)<2){const v=seamRows.get(xyz)||new Set();v.add(id);seamRows.set(xyz,v);}
   }
   for(let j=r.indexStart;j<r.indexStart+r.indexCount;j+=3){
    const ix=[gb.index.getX(j),gb.index.getX(j+1),gb.index.getX(j+2)];
    assert(ix.every(i=>i>=r.vertexStart&&i<r.vertexStart+r.vertexCount));
    const q=ix.map(i=>[p.getX(i),p.getY(i),p.getZ(i)]);
    const A=Math.abs((q[1][0]-q[0][0])*(q[2][2]-q[0][2])-(q[1][2]-q[0][2])*(q[2][0]-q[0][0]))*.5;
    assert(A>0);area+=A;triangles++;
    // Probe interior (not shared asphalt edge). The overlay's old geometry
    // remains outside both canonical road ribbons and C1 shoulder.
    for(const [u,v] of [[.2,.2],[.3,.3],[.6,.2],[.2,.6]]){
     const x=q[0][0]+u*(q[1][0]-q[0][0])+v*(q[2][0]-q[0][0]),z=q[0][2]+u*(q[1][2]-q[0][2])+v*(q[2][2]-q[0][2]);
     assert(!stonegateRibbonContains(x,z));assert(x-roadX(z)>8.2);roadChecks++;
    }
   }
  }
  ga.dispose();gb.dispose();
 }
 for(const m of mats)w[m].dispose();
}
const sharedSeam=[...seamRows.values()].filter(v=>v.size===2).length;
assert.equal(changed,798);assert.equal(triangles,398);assert(Math.abs(area-294.1906732)<.001);assert.equal(duplicate,396);assert.equal(sharedSeam,4);
const u={uCoastMineral:{value:null},uCoastMineralNormal:{value:null},uCoastFloorMix:{value:0}},
 wet={uApronWetness:{value:0}},previousMat=previous.masonryMaterial(wet,u,{}),mat=live.masonryMaterial(wet,u,{});
const shader=()=>({uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader});
const a=shader(),b=shader();previousMat.onBeforeCompile(a);mat.onBeforeCompile(b);
assert.deepEqual(Object.keys(a.uniforms).sort(),Object.keys(b.uniforms).sort(),'no new uniform objects');
for(const key of Object.keys(u))assert.equal(b.uniforms[key],a.uniforms[key]);
const f=b.fragmentShader;
assert.equal(mat.customProgramCacheKey(),previousMat.customProgramCacheKey()+'-stonegate-shoulder8');
assert.equal(b.vertexShader,a.vertexShader);
assert.equal(f.match(/texture2DGradEXT\(uCoastMineral,/g).length,1);
assert.equal(f.match(/texture2DGradEXT\(uCoastMineralNormal,/g).length,1);
assert.equal(f.match(/vCoastStoneUv.z>7.5&&vCoastStoneUv.z<8.5/g).length,2);
assert(f.includes('uCoastFloorMix>.001')&&f.includes('uCoastFloorMix>.01'));
assert(f.includes('sgGravelDx=dFdx(vCoastStoneUv.xy),sgGravelDy=dFdy(vCoastStoneUv.xy)'));
assert(f.includes('texture2DGradEXT(uCoastMineralNormal,vCoastStoneUv.xy,sgGravelDx,sgGravelDy)'));
assert(f.includes('1.-smoothstep(24.,72.,sgGravelRange)')&&f.includes('1.-smoothstep(35.,110.,sgGravelRange)'));
assert(f.includes('float sgWeather=clamp(uApronWetness,0.,1.)'));
const oldBranches=a.fragmentShader.slice(a.fragmentShader.indexOf('#include <color_fragment>')+'#include <color_fragment>'.length,a.fragmentShader.indexOf('#include <normal_fragment_maps>'));
assert(f.includes(oldBranches),'exact old color tag clauses');
const oldNormal=a.fragmentShader.slice(a.fragmentShader.indexOf('if(vCoastStoneUv.z>1.5&&vCoastStoneUv.z<2.5&&uCoastCliffMix>.01'),a.fragmentShader.indexOf('#include <emissivemap_fragment>'));
assert(f.includes(oldNormal),'exact old normal tag clauses');
mat.dispose();previousMat.dispose();
// Existing floor loader: exact same four map requests / repeat, mip and
// color-space settings, invalid dimension keeps fallback disabled.
const saved=T.TextureLoader.prototype.load,prior=globalThis.document;
let callbacks=[];T.TextureLoader.prototype.load=function(path,ok,prog,fail){const map=new T.Texture();callbacks.push({path,ok,fail,map});return map;};
globalThis.document={};try{
 const build=quality=>Object.assign(Object.create(live.World.prototype),{quality,_disposed:false,_assetTextures:new Set(),_loadSwardPhotos(){},_photoUniforms:Object.fromEntries(['uCoastForest','uCoastMineral','uCoastForestNormal','uCoastMineralNormal','uCoastFloorMix'].map(k=>[k,{value:k==='uCoastFloorMix'?0:null}]))});
 const lo=build('low');lo._loadFloorPhotos();assert.equal(callbacks.length,0);
 const hi=build('high');hi._loadFloorPhotos();hi._loadFloorPhotos();assert.equal(callbacks.length,4);
 for(const [i,x] of callbacks.entries()){x.map.image={width:768,height:768};x.ok(x.map);assert.equal(x.map.wrapS,T.RepeatWrapping);assert.equal(x.map.wrapT,T.RepeatWrapping);assert.equal(x.map.generateMipmaps,true);assert.equal(x.map.colorSpace,i<2?T.SRGBColorSpace:T.NoColorSpace);}
 assert(hi._floorAttached);assert.equal(hi._photoUniforms.uCoastFloorMix.value,0);
 callbacks=[];const broken=build('high');broken._loadFloorPhotos();
 for(const [i,x] of callbacks.entries()){x.map.image={width:i===1?700:768,height:768};x.ok(x.map);}
 assert(!broken._floorAttached);assert.equal(broken._photoUniforms.uCoastFloorMix.value,0);
}finally{T.TextureLoader.prototype.load=saved;if(prior===undefined)delete globalThis.document;else globalThis.document=prior;}
for(const [file,hash] of [['coast-mineral-color.webp','ccee0c946f130be412e56f8a93cbbe1bba3331782e90d41724ba3d0933a74606'],['coast-mineral-normal.webp','9d995dbee72532b971729f12de108f0e41fc11359ac068002401038a4d32ed9e']])assert.equal(createHash('sha256').update(fs.readFileSync(new URL('./docs/assets/environment/'+file,import.meta.url))).digest('hex'),hash);
console.log(JSON.stringify({ok:true,sourcePin,taggedHighVertices:changed,triangles,visibleAreaM2:area,roadChecks,duplicate,sharedSeam,otherVertices,lowVertices,noNewGeometryOrDraw:true,lowExact:true,mapsPinned:true,shaderGate:true,nativeVisualQA:false},null,2));
