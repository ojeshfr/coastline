import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {createLeafResponse,updateLeafWind,leafWindDisplacement,installLeafResponse,LEAF_WIND_MAX_LOCAL,LEAF_WIND_MAX_WORLD} from './docs/foliage-light-response.js';
import {FoliageViews} from './docs/foliage-views.js';
const u=createLeafResponse(),v=u.uCoastLeafWind.value;
const clear={rain:0,cloudCover:.14,wind:[.012,.0038]},rain={rain:.88,cloudCover:.96,wind:[.012,.0038]};
for(let k=0;k<180;k++)updateLeafWind(u,k/60,1/60,clear,false);
const dry=v.clone();assert.ok(dry.w>.30&&dry.w<.40);
for(let k=180;k<360;k++)updateLeafWind(u,k/60,1/60,rain,false);
const wet=v.clone();assert.ok(wet.w>.85&&wet.w<.90);
assert.ok(wet.w>dry.w*2);
const paused=wet.toArray();updateLeafWind(u,6,0,{rain:1,cloudCover:1,wind:[-.04,.07]});assert.deepEqual(v.toArray(),paused);
updateLeafWind(u,6,0,rain,true);assert.equal(v.w,0);
assert.deepEqual(leafWindDisplacement(10,-200,1,5,0,v),[0,0]);
updateLeafWind(u,6,1/60,rain,false);assert.ok(v.w>0&&v.w<.1,'smooth return from accessibility setting');
updateLeafWind(u,NaN,Infinity,{rain:NaN,cloudCover:NaN,wind:[NaN,Infinity]},false);
assert.ok(v.toArray().every(Number.isFinite));
const wrap=2*Math.PI/1.38;const before=createLeafResponse(),after=createLeafResponse();
for(const q of [before,after])q.uCoastLeafWind.value.w=.83;
updateLeafWind(before,wrap-1e-7,1/60,rain,false);updateLeafWind(after,wrap+1e-7,1/60,rain,false);
const delta=leafWindDisplacement(33,-300,1,4,0,before.uCoastLeafWind.value).map((x,i)=>x-leafWindDisplacement(33,-300,1,4,0,after.uCoastLeafWind.value)[i]);
assert.ok(Math.hypot(...delta)<1e-6,'clock wrap continuously periodic');
const q=new T.Vector4(.952424,.304776,0,1); // normalize horizontal direction only
const len=Math.hypot(q.x,q.y);q.x/=len;q.y/=len;
function worldDelta(x,z,y,w,a,wind){
 const [dx,dz]=leafWindDisplacement(x,z,y,w,a,wind);
 return [w*(dx*Math.cos(a)+dz*Math.sin(a)),w*(-dx*Math.sin(a)+dz*Math.cos(a))];
}
let maxLocal=0,maxWorld=0,checks=0;
for(const width of [.05,.25,.8,1.4,2.6,3.7,5,12,25])
for(const x of [-500,-7,0,30,1300])for(const z of [-100000,-4224,-3956,0,9000])
for(let k=0;k<75;k++){
 q.z=k/75*Math.PI*2;
 const reference=worldDelta(x,z,1,width,0,q);
 for(const angle of [0,Math.PI/3,Math.PI*2/3,-2.4,Math.PI]){
  const shift=leafWindDisplacement(x,z,1,width,angle,q),world=worldDelta(x,z,1,width,angle,q);
  assert.deepEqual(leafWindDisplacement(x,z,0,width,angle,q),[0,0]);
  assert.deepEqual(leafWindDisplacement(x,z,-1,width,angle,q),[0,0]);
  assert.deepEqual(leafWindDisplacement(x,z,1,width,angle,q),shift,'same anchor/phase deterministic');
  assert.ok(Math.hypot(...shift)<=LEAF_WIND_MAX_LOCAL+1e-12);
  assert.ok(Math.hypot(...world)<=LEAF_WIND_MAX_WORLD+1e-12);
  assert.ok(Math.hypot(world[0]-reference[0],world[1]-reference[1])<1e-12,'all crossed views and instance rotations share same world sway');
  const half=leafWindDisplacement(x,z,.5,width,angle,q);
  assert.ok(Math.hypot(...half)<=Math.hypot(...shift)*.251+1e-12);
  maxLocal=Math.max(maxLocal,Math.hypot(...shift));maxWorld=Math.max(maxWorld,Math.hypot(...world));checks++;
 }
}
assert.ok(maxLocal>.035&&maxWorld>.117);
q.z=.7;
const nearA=worldDelta(14,-3956,1,3,0,q),nearB=worldDelta(14.2,-3956.2,1,3,0,q);
assert.ok(Math.hypot(nearA[0]-nearB[0],nearA[1]-nearB[1])<.004,'spatially smooth coherent gust');

// Exact original fragment source and original lighting/shadow material preserved.
const old=execFileSync('git',['show','b03c07d77ebd653e30fd568feb2e9487ad9be347:docs/foliage-light-response.js'],{encoding:'utf8'})
  .replace("'./vendor/three.module.js'",JSON.stringify(new URL('./docs/vendor/three.module.js',import.meta.url).href));
const original=await import('data:text/javascript;base64,'+Buffer.from(old).toString('base64'));
const shader=()=>({uniforms:{},vertexShader:T.ShaderLib.basic.vertexShader,fragmentShader:T.ShaderLib.basic.fragmentShader});
const m=new T.MeshBasicMaterial({alphaTest:.43,side:T.DoubleSide,map:new T.Texture()});
const oldm=m.clone();original.installLeafResponse(oldm,original.createLeafResponse());installLeafResponse(m,u);
const s1=shader(),s0=shader();m.onBeforeCompile(s1);oldm.onBeforeCompile(s0);
assert.equal(s1.fragmentShader,s0.fragmentShader,'original color, transmission, alpha and fog behavior exact');
assert.equal((s1.vertexShader.match(/texture2D\(/g)||[]).length,(s0.vertexShader.match(/texture2D\(/g)||[]).length);
assert.ok(s1.vertexShader.includes('min(.036*leafWidth,.12)'));
assert.ok(s1.vertexShader.includes('transformed.y>0.'));
assert.ok(s1.vertexShader.indexOf('transformed.x+=')<s1.vertexShader.indexOf('#include <project_vertex>'));
assert.ok(s1.vertexShader.includes('vCoastValleyWorld=(modelMatrix*coastValleyLocal).xyz'));
assert.ok(s1.vertexShader.includes('if(instanceColor.r<0.)gl_Position=vec4(2.,2.,2.,1.)'));
assert.equal(s1.uniforms.uCoastLeafWind,u.uCoastLeafWind);assert.equal(m.alphaTest,.43);
assert.equal(m.transparent,false);assert.equal(m.side,oldm.side);
m.dispose();oldm.dispose();m.map.dispose();

// Real crossed-card geometry and FoliageViews quality/fallback ownership.
const url=new URL('./docs/world.js',import.meta.url);
const source=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const mod=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {planeAtlas,makeTile};').toString('base64'));
const base=new T.MeshBasicMaterial({alphaTest:.43,map:new T.Texture(),side:T.DoubleSide});base.forceSinglePass=true;
const h={quality:'high',foliageMap:base.map,foliageMat:base,foliageHigh:Array.from({length:8},(_,i)=>mod.planeAtlas(i)),foliageLow:Array.from({length:8},(_,i)=>mod.planeAtlas(i,2)),foliage:[]};
h.foliage=h.foliageHigh.map(g=>new T.InstancedMesh(g,base,5));for(const p of h.foliage){p.count=3;p.castShadow=true;}
const fingerprint=g=>createHash('sha256').update(Buffer.from(g.attributes.position.array.buffer)).update(Buffer.from(g.index.array.buffer)).digest('hex');
const baseGeometry=h.foliageHigh.map(fingerprint);
const lowGeometry=h.foliageLow.map(fingerprint);
const baseProgram=base.customProgramCacheKey();
let queries=0;const mq={matches:false};const oldQuery=globalThis.matchMedia;globalThis.matchMedia=q=>{queries++;assert.equal(q,'(prefers-reduced-motion: reduce)');return mq;};
const f=new FoliageViews();assert.equal(queries,1);
f.updateWind(2,.1,rain);assert.equal(f.light.uCoastLeafWind.value.w,0,'original fallback remains static');
let attach;f.request(h,{load(path,cb){attach=cb;}});attach({width:2880,height:640});
assert.ok(f.mat);assert.equal(h.foliage.length,8);
for(let i=0;i<8;i++){
 const p=h.foliage[i];assert.equal(p.count,3);assert.equal(p.castShadow,true);
 assert.equal(fingerprint(p.geometry),baseGeometry[i],'no position or index changes');
 if(i<6)assert.equal(p.material,f.mat);else assert.equal(p.material,base);
}
for(let i=0;i<60;i++)f.updateWind(i/60,1/60,rain);
assert.ok(f.light.uCoastLeafWind.value.w>.8);assert.equal(queries,1);
mq.matches=true;f.updateWind(1,0,rain);assert.equal(f.light.uCoastLeafWind.value.w,0);
h.quality='low';f.sync(h);for(let i=0;i<6;i++){
 assert.equal(h.foliage[i].material,base);assert.equal(fingerprint(h.foliage[i].geometry),lowGeometry[i]);
}
assert.equal(base.customProgramCacheKey(),baseProgram);assert.equal(base.alphaTest,.43);
f.dispose();if(oldQuery===undefined)delete globalThis.matchMedia;else globalThis.matchMedia=oldQuery;
for(const g of [...h.foliageHigh,...h.foliageLow])g.dispose();base.map.dispose();base.dispose();

// Bounds measured against actual generated High trees, not a guessed width.
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const host={quality:'high',_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshBasicMaterial()]))};
let realTrees=0,realWidth=0,realMaxWorld=0;
for(const id of [-21,-14,-3,0]){
 const t=mod.makeTile(host,id);
 for(const [slot,x,y,z,w,h,angle] of t.plants){
  if(slot>=6)continue;
  realTrees++;realWidth=Math.max(realWidth,w);
  for(let j=0;j<64;j++){q.z=j/64*Math.PI*2;realMaxWorld=Math.max(realMaxWorld,Math.hypot(...worldDelta(x,z,1,w,angle,q)));}
 }
 t.group.traverse(o=>o.geometry?.dispose());
}
assert.ok(realTrees>100);assert.ok(realMaxWorld<=.12+1e-10);
console.log(JSON.stringify({ok:true,checks,maxLocal,maxWorld,realTrees,realWidth,realMaxWorld,clearStrength:dry.w,rainStrength:wet.w,additionalTextures:0,additionalDraws:0,additionalTriangles:0,rootPinned:true,fragmentExact:true,lowFallbackExact:true,reducedMotionQueries:queries}));
