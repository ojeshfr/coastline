import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import * as T from './docs/vendor/three.module.js';
import {sampleAtmosphere} from './docs/atmosphere.js';import {setCanopyLight} from './docs/canopy-light.js';
import {createLeafResponse,updateLeafResponse,leafMask,leafGain,installLeafResponse} from './docs/foliage-light-response.js';import {FoliageViews} from './docs/foliage-views.js';
const atlas=fs.readFileSync(new URL('./docs/assets/environment/foliage-orthoviews.webp',import.meta.url));
assert.equal(createHash('sha256').update(atlas).digest('hex'),'6a3e5d2d19586bbc6d9bb9e7525e95ea0458bcf4dcc76cfa35caca75fe7e64f7');
const u=createLeafResponse(),sun=new T.DirectionalLight(),hemi=new T.HemisphereLight(),dir=new T.Vector3(),canopy=new T.Color();
let count=0,night=0,maxGain=[1,1,1],maxLeaf=0;
const green=[.04,.08,.018],bark=[.08,.055,.026],spruce=[.012,.030,.008];
assert(leafMask(green,1)>.7);assert(leafMask(spruce,1)>.85);assert.equal(leafMask(bark,1),0);assert.equal(leafMask([.06,.06,.06],1),0);assert(leafMask(green,.43)<leafMask(green,1));
for(let p=0;p<=720;p++)for(const mode of ['changing','clear','partly','overcast','rain'])for(const time of [0,27,133]){
 const phase=p/720,state=sampleAtmosphere(phase,time,mode);
 sun.color.setRGB(...state.colors.sun);sun.intensity=state.sunIntensity;hemi.color.setRGB(...state.colors.ambient);hemi.groundColor.setRGB(...state.colors.ground);hemi.intensity=state.ambientIntensity;dir.fromArray(state.keyDir);
 updateLeafResponse(u,sun,hemi,phase,dir);
 const elev=.87*Math.sin((phase-.25)*Math.PI*2),bounce=u.uCoastLeafBounce.value.toArray(),trans=u.uCoastLeafTransmission.value.toArray();
 assert(bounce.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=[.23,.26,.20][i]));
 assert(trans.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=[.45,.62,.25][i]));
 if(elev<=-.025){assert.deepEqual(bounce,[0,0,0]);assert.deepEqual(trans,[0,0,0]);night++;}
 for(const c of [green,bark,spruce,[.06,.06,.06]])for(const alpha of [.43,.67,1]){
  const front=leafGain(c,alpha,0,u),back=leafGain(c,alpha,1,u);assert(front.every((v,i)=>Number.isFinite(v)&&v>=1&&v<=back[i]));
  assert(back.every((v,i)=>v>=1&&v<=[1.68,1.88,1.45][i]+1e-12));
  if(c===bark||c[0]===c[1]&&c[1]===c[2])assert.deepEqual(back,[1,1,1]);
  maxGain=maxGain.map((v,i)=>Math.max(v,back[i]));maxLeaf=Math.max(maxLeaf,leafMask(c,alpha));
 }
 count++;
}
sun.intensity=NaN;updateLeafResponse(u,sun,hemi,.5,dir);assert.deepEqual(u.uCoastLeafBounce.value.toArray(),[0,0,0]);assert.deepEqual(u.uCoastLeafTransmission.value.toArray(),[0,0,0]);
const m=new T.MeshBasicMaterial({alphaTest:.43,map:new T.Texture(),side:T.DoubleSide});const version=m.version;installLeafResponse(m,u);
const makeShader=()=>({uniforms:{},vertexShader:T.ShaderLib.basic.vertexShader,fragmentShader:T.ShaderLib.basic.fragmentShader});
let s=makeShader();m.onBeforeCompile(s);const repeated=makeShader();m.onBeforeCompile(repeated);
assert.equal(s.fragmentShader,repeated.fragmentShader);assert.equal(s.vertexShader,repeated.vertexShader);assert.equal(m.version,version);assert.equal(m.alphaTest,.43);assert.equal(m.transparent,false);
assert.equal(s.fragmentShader.match(/#include <map_fragment>/g).length,1);assert.equal(s.fragmentShader.match(/#include <alphatest_fragment>/g).length,1);assert.equal((s.fragmentShader.match(/texture2D\(/g)||[]).length,(T.ShaderLib.basic.fragmentShader.match(/texture2D\(/g)||[]).length);assert(s.vertexShader.includes('vCoastLeafBack=coastLeafForward*coastLeafForward'));
assert(s.fragmentShader.indexOf('coastLeafRGB=')>s.fragmentShader.indexOf('#include <alphatest_fragment>'));assert(s.fragmentShader.includes('sampledDiffuseColor.a'));assert(!s.fragmentShader.includes('diffuseColor.a='));
assert.notEqual(s.fragmentShader,T.ShaderLib.basic.fragmentShader);
assert.equal(s.uniforms.uCoastLeafTransmission,u.uCoastLeafTransmission);assert.equal(m.customProgramCacheKey(),'coast-orthoview-leaf-response-v3-rooted-wind');m.dispose();
const old=new T.MeshBasicMaterial({alphaTest:.43,map:new T.Texture(),color:new T.Color(.81,.94,.68),side:T.DoubleSide});old.forceSinglePass=true;const oldVersion=old.version;
const geo=()=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(36),3));g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(24),2));g.setIndex([0,1,2,0,2,3,4,5,6,4,6,7,8,9,10,8,10,11]);return g;};
const w={quality:'high',foliageMap:old.map,foliageMat:old,foliageHigh:Array.from({length:8},geo),foliageLow:Array.from({length:8},geo),foliage:[]};
w.foliage=w.foliageHigh.map(g=>new T.InstancedMesh(g,old,2));const f=new FoliageViews();let ready;
f.request(w,{load(path,cb){ready=cb;}});ready({width:2880,height:640});assert(f.mat);assert.equal(f.mat.color,old.color);assert.equal(f.mat.alphaTest,old.alphaTest);assert.notEqual(f.mat.customProgramCacheKey(),old.customProgramCacheKey());assert.equal(w.foliage[6].material,old);assert.equal(w.foliage[7].material,old);
w.quality='low';f.sync(w);for(let i=0;i<8;i++)assert.equal(w.foliage[i].material,old);assert.equal(old.alphaTest,.43);assert.equal(old.version,oldVersion);
f.dispose();for(const x of [...w.foliageHigh,...w.foliageLow])x.dispose();old.dispose();old.map.dispose();
console.log('PASS '+count+' atmosphere samples, '+night+' exact no-transmission night cases; source hash/cutoff/Low unchanged, leaf/bark gain bounds, zero new texture lookups, alpha-discard before extra ALU, idempotent real Three Basic shader hooks. Peak component gains: '+maxGain.map(x=>x.toFixed(3)).join('/'));