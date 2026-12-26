import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {seawardBedMaterial} from './docs/seaward-geology.js';
import {createSwardUniforms} from './docs/sward-material.js';
const smooth=(a,b,n)=>{const t=Math.max(0,Math.min(1,(n-a)/(b-a)));return t*t*(3-2*t);};
let analytic=0;
for(const strength of [0,.06,.30,.82,1])for(const mask of [0,.45,.99,1]){
 let last=Infinity;
 for(let i=0;i<=560;i++){
  const t=i/100,[coverage,offset]=seawardBedMaterial(t,strength,mask);
  assert(Number.isFinite(coverage)&&Number.isFinite(offset));
  assert(coverage>=0&&coverage<=strength*mask&&offset>=0&&offset<=1.098);
  if(t<=.24||t>=5.55)assert.equal(coverage,0);
  if(t>=5.59999||strength===0)assert.equal(offset,0);
  assert(offset<=last+1e-12);last=offset;analytic++;
 }
 for(const t of [-10,-.001,5.6,8,15])assert.deepEqual(seawardBedMaterial(t,strength,mask),[0,0]);
}
const path=new URL('./docs/world.js',import.meta.url),text=readFileSync(path,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,path).href+b).replaceAll('import.meta.url',JSON.stringify(path.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(text+'\nexport {Batch,drawTerrain,landMaterial,roadX,cliffEdge};').toString('base64'));
const mat=m.landMaterial(createSwardUniforms()),shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};mat.onBeforeCompile(shader);
for(const term of ['attribute vec2 coastBedTag','vCoastBed=coastBedTag'])assert(shader.vertexShader.includes(term));
for(const term of ['float bedFace=seaFace*smoothstep(0.,.73,vCoastBed.x)','cliffFace=max(cliffFace,bedFace);','+.09*sin(p.z*.127)+vCoastBed.y);','cn.xy*=cliffStrength*.72'])assert(shader.fragmentShader.includes(term));
assert.equal(shader.fragmentShader.match(/texture2D\(uCoastCliffAlbedo/g)?.length,2);
assert.equal(shader.fragmentShader.match(/texture2D\(uCoastCliffNormal/g)?.length,1);
assert.equal(mat.customProgramCacheKey(),'coast-terrain-strata-11-sward-warp-beds-habitat');mat.dispose();
const ids=[-49,-31,-14,-13,-12,-9,-8,-7,-3,-1,23],batches=new Map(),metrics={upper:[],lower:[]};let vertices=0,active=0,protectedFaces=0,seams=0;
for(const id of ids)for(const mobile of [true,false]){
 const t={mobile,ground:new m.Batch(),road:new m.Batch()};m.drawTerrain(t,id*192,mobile);const g=t.ground.geo(),rd=t.road.geo(),p=g.attributes.position,b=g.attributes.coastBedTag,a=g.attributes.coastCliffTag,stride=t.terrainStride;
 assert(!rd.attributes.coastBedTag);assert.equal(stride,mobile?23:55);assert.equal(g.index.count,6*t.terrainCount*(stride-2));
 if(mobile){assert(!b);g.dispose();rd.dispose();continue;}
 assert.equal(b.count,p.count);assert.equal(b.itemSize,2);vertices+=b.count;
 for(let i=0;i<b.count;i++){
  const c=i%stride,u=b.getX(i),v=b.getY(i),tag=a.getX(i);
  assert(u>=0&&u<=tag+1e-6&&v>=0&&v<=1.098);
  if(c<4||c>7){assert.equal(u,0);assert.equal(v,0);}
  if(c===7)assert.equal(u,0);
  if(u>.001){active++;assert(c>=4&&c<=6);assert(p.getX(i)<m.roadX(p.getZ(i)));}
 }
 const i=g.index;
 for(let j=0;j<i.count;j+=3){const ii=[i.getX(j),i.getX(j+1),i.getX(j+2)],cols=ii.map(x=>x%stride),band=Math.min(...cols);
  if(band<3||band>=8){for(const k of ii){assert.equal(b.getX(k),0);assert.equal(b.getY(k),0);}protectedFaces++;continue;}
  if(id!==-13||!([3,5].includes(band)))continue;
  const vs=ii.map(k=>new T.Vector3(p.getX(k),p.getY(k),p.getZ(k))),n=vs[1].clone().sub(vs[0]).cross(vs[2].clone().sub(vs[0])).normalize();
  if(Math.abs(n.y)<.90)continue;
  const midpoint=vs[0].clone().add(vs[1]).add(vs[2]).multiplyScalar(1/3),tag=ii.reduce((acc,k)=>acc+a.getX(k),0)/3,moss=ii.reduce((acc,k)=>acc+a.getY(k),0)/3,bed=ii.reduce((acc,k)=>acc+b.getX(k),0)/3;
  const old=smooth(.20,.65,1-Math.abs(n.y))*tag,now=Math.max(old,smooth(0,.73,bed)*(.68+.12*(1-moss)));
  let first,second;for(let q=0;q<3;q++)for(let r=q+1;r<3;r++)if(vs[q].z===vs[r].z){first=q;second=r;}
  assert(first!==undefined);
  const dx=vs[second].x-vs[first].x,dy=vs[second].y-vs[first].y,du=(b.getY(ii[second])-b.getY(ii[first]))/dx;
  const prior=.014+(.30+.039*Math.cos(midpoint.z*.033+midpoint.y*.15))*(dy/dx);
  assert(du>.14,'oblique UV follows the true cross-shelf world distance');
  assert(Math.abs(prior+du)>Math.abs(prior));
  metrics[band===5?'upper':'lower'].push({old,now,dOld:Math.abs(prior),dNew:Math.abs(prior+du)});
 }
 const first=Array.from(b.array.slice(0,stride*2)),last=Array.from(b.array.slice(-stride*2));if(batches.has(id-1)){assert.deepEqual(batches.get(id-1),first);seams++;}batches.set(id,last);
 g.dispose();rd.dispose();
}
const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];const summary=Object.fromEntries(Object.entries(metrics).map(([k,a])=>[k,{actualFaces:a.length,oldMedian:median(a.map(x=>x.old)),newMedian:median(a.map(x=>x.now)),oldCrossShelfUVPerM:median(a.map(x=>x.dOld)),newCrossShelfUVPerM:median(a.map(x=>x.dNew))}]));
assert(summary.upper.actualFaces>70&&summary.lower.actualFaces>70);
assert.equal(summary.upper.oldMedian,0);assert.equal(summary.lower.oldMedian,0);
assert(summary.upper.newMedian>.60&&summary.lower.newMedian>.30);
for(const g of Object.values(summary))assert(g.newCrossShelfUVPerM>g.oldCrossShelfUVPerM*2.2);
assert(active>1000&&seams>=3&&protectedFaces>10000);
console.log(JSON.stringify({analytic,vertices,active,protectedFaces,seams,harbour:summary,scope:'exact emitted shelf material masks; same topology and sampler count, Low/road/shore/right tag zero; native rendering pending'}));
