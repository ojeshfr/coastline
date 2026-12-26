import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';import {GLTFLoader} from './docs/vendor/loaders/GLTFLoader.js';
import {HAZEL_CAP,HazelNear,hazelSites,selectHazelSites,validateHazelGLB} from './docs/hazel-near.js';
import {hazelFloorTint,hazelIndirectFill} from './docs/hazel-indirect-light.js';
import {sampleAtmosphere} from './docs/atmosphere.js';
import {setCanopyLight} from './docs/canopy-light.js';import {createLeafResponse,updateLeafResponse} from './docs/foliage-light-response.js';

const bytes=fs.readFileSync(new URL('./docs/assets/environment/hazel-shrub-near.glb',import.meta.url)),ab=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
assert.equal(createHash('sha256').update(bytes).digest('hex'),'7549138e7a397f0cd0d940051aca6017b40e160eb703986f02df8d4b5eeedcec');
assert(validateHazelGLB(ab));assert(!validateHazelGLB(ab.slice(0,100)));assert(!validateHazelGLB(null));
globalThis.self=globalThis;let decoded=[];
globalThis.createImageBitmap=async blob=>{const a=new Uint8Array(await blob.arrayBuffer()),v=new DataView(a.buffer);assert.equal(blob.type,'image/png');assert.equal(v.getUint32(0),0x89504e47);const width=v.getUint32(16),height=v.getUint32(20);decoded.push([width,height]);return {width,height,close(){}};};
const gltf=await new GLTFLoader().parseAsync(ab,'');assert.equal(decoded.length,2);assert(decoded.some(([w,h])=>w===32&&h===128));assert(decoded.some(([w,h])=>w===512&&h===512));
const actual=new World(new T.Scene(),'high');actual.update(-2016,.016,.57);
const near=actual._hazelNear,m=actual.foliage[5],oldRGB=m.instanceColor.array.slice(),oldMatrix=m.instanceMatrix.array.slice(),count=m.count;
const plant=JSON.stringify([...actual.tiles].map(([i,t])=>[i,t.plants,t.landmarkGroves,t.groundcover]));
const others=actual.foliage.map((x,i)=>i===5?null:[x.count,x.castShadow,x.instanceMatrix.array.slice(),x.instanceColor?.array.slice()]);
const roots=actual.root.children.length,originalSites=near.sites.length;assert(originalSites>0);assert.equal(m.castShadow,false);assert.equal(near.active.length,0);
assert(near.attach(gltf.scene));assert.equal(near.parts.length,2);assert(near.parts.every(x=>!x.visible&&x.count===0));assert.deepEqual(m.instanceColor.array,oldRGB);
actual.foliageMap=new T.Texture();actual.foliageMat.map=actual.foliageMap;actual._foliageViews.request(actual,{load(u,cb){cb({width:2880,height:640});}});assert(actual._foliageViews.mat);
near.sync(-2016);assert.equal(near.active.length,HAZEL_CAP);
const sites=near.active.map(s=>({index:s.index,x:s.x,y:s.y,z:s.z,w:s.w,h:s.h,off:s.off,rgb:s.rgb}));
// Additional slot-5 verge cards precede the original high-detail hazels by 88 pool entries; geographic identity is unchanged.
assert.deepEqual(sites.map(s=>s.index),[729,730,731]);assert.deepEqual(sites.map(s=>Math.round(s.z*1000)),[-2020573,-2014573,-2018573]);
assert.equal(m.count,count);assert.equal(m.castShadow,false);assert.deepEqual(m.instanceMatrix.array,oldMatrix);
assert.equal(actual.root.children.length,roots+2);assert.equal(near.parts.reduce((n,p)=>n+p.count*p.geometry.index.count/3,0),7662);
assert(near.parts.every(p=>p.count===3&&p.visible&&!p.castShadow&&!p.receiveShadow&&p.isInstancedMesh&&p.material.isMeshLambertMaterial));
const changed=Array.from(m.instanceColor.array).flatMap((x,i)=>x===oldRGB[i]?[]:[i]);assert.deepEqual(changed,sites.map(s=>3*s.index));assert(changed.every(i=>m.instanceColor.array[i]===-1));
assert.equal(JSON.stringify([...actual.tiles].map(([i,t])=>[i,t.plants,t.landmarkGroves,t.groundcover])),plant);
for(let i=0;i<others.length;i++)if(others[i]){let p=actual.foliage[i],a=others[i];assert.equal(p.count,a[0]);assert.equal(p.castShadow,a[1]);assert.deepEqual(p.instanceMatrix.array,a[2]);assert.deepEqual(p.instanceColor?.array,a[3]);}
const v=new T.Vector3(),M=new T.Matrix4(),bounds=[];let maximalRadiusOver=0,minClearance=Infinity;
for(let i=0;i<sites.length;i++){
 const s=sites[i];let lo=Infinity,hi=-Infinity;
 for(const p of near.parts){p.getMatrixAt(i,M);const a=p.geometry.attributes.position;
  for(let j=0;j<a.count;j++){v.fromBufferAttribute(a,j).applyMatrix4(M);lo=Math.min(lo,v.y);hi=Math.max(hi,v.y);maximalRadiusOver=Math.max(maximalRadiusOver,Math.hypot(v.x-s.x,v.z-s.z)-s.w*.5);}
  const col=new T.Color();p.getColorAt(i,col);assert.deepEqual(col.toArray(),s.rgb);
 }
 assert(lo<s.y);assert(Math.abs(hi-(s.y+s.h))<.00002);minClearance=Math.min(minClearance,s.off-8.5-s.w*.5);bounds.push({lo,hi,planted:s.y,top:s.y+s.h});
}
assert(maximalRadiusOver<.00003&&minClearance>0);
const shade={uniforms:{},vertexShader:T.ShaderLib.basic.vertexShader,fragmentShader:T.ShaderLib.basic.fragmentShader};actual._foliageViews.mat.onBeforeCompile(shade);assert(shade.vertexShader.includes('if(instanceColor.r<0.)gl_Position'));assert(!T.ShaderLib.depth.vertexShader.includes('instanceColor.r<0.'));
for(const p of near.parts){const sh={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};p.material.onBeforeCompile(sh);
 assert(sh.fragmentShader.includes('reflectedLight.indirectDiffuse+=')&&sh.fragmentShader.includes('uCoastHazelCanopy'));
 assert.equal(sh.fragmentShader.match(/texture2D\(/g)?.length,T.ShaderLib.lambert.fragmentShader.match(/texture2D\(/g)?.length);assert.equal(sh.uniforms.uCoastHazelCanopy.value,actual.foliageMat.color);
}
let lighting=0;for(const leaf of [false,true])for(const n of [0,.01,.12,.3,.8,1.4,2.5])for(const d of [0,.02,.1,.2,1,4])for(const i of [0,.02,.1,.4,1]){
 const diffuse=[.05,.09,.012],direct=[d,d*.8,d*.5],indirect=[i,i,i],canopy=[n,n*.85,n*.7],bounce=n?[.12,.21,.05]:[0,0,0],floor=hazelFloorTint(canopy,bounce,leaf),a=hazelIndirectFill(diffuse,direct,indirect,canopy,bounce,leaf);
 assert(floor.every(x=>x>=0&&x<=1.18));assert(a.every((v,k)=>v>=0&&v<=diffuse[k]*floor[k]&&Number.isFinite(v)));if(n===0)assert.deepEqual(a,[0,0,0]);lighting++;
}
const sun=new T.DirectionalLight(),hemi=new T.HemisphereLight(),canopy=new T.Color(),leafLight=createLeafResponse(),dir=new T.Vector3();
let atmosphere=0,night=0,maxNight=0,maxDay=0;
for(let p=0;p<=720;p++)for(const weather of ['changing','clear','partly','overcast','rain'])for(const time of [0,27,133]){
 const phase=p/720,s=sampleAtmosphere(phase,time,weather);
 sun.color.setRGB(...s.colors.sun);sun.intensity=s.sunIntensity;hemi.color.setRGB(...s.colors.ambient);hemi.groundColor.setRGB(...s.colors.ground);hemi.intensity=s.ambientIntensity;dir.fromArray(s.keyDir);
 const c=setCanopyLight(canopy,sun,hemi,1,true).toArray();updateLeafResponse(leafLight,sun,hemi,phase,dir);const b=leafLight.uCoastLeafBounce.value.toArray();
 const dark=.87*Math.sin((phase-.25)*Math.PI*2)<=-.025;if(dark){assert.deepEqual(b,[0,0,0]);night++;}
 for(const [leaf,d] of [[true,[.04667,.09163,.00988]],[false,[.09005,.06697,.04522]]]){
  const floor=hazelFloorTint(c,b,leaf);assert(floor.every(v=>Number.isFinite(v)&&v>=0&&v<=1.18));if(dark)maxNight=Math.max(maxNight,...floor);else maxDay=Math.max(maxDay,...floor);
  const a=d.map(v=>v*.28),h=d.map(v=>v*.19),fill=hazelIndirectFill(d,a,h,c,b,leaf),more=hazelIndirectFill(d,a.map(v=>v+.003),h,c,b,leaf);
  assert(more.every((v,i)=>.003+v-fill[i]>=.003*(leaf?.415:.3932)-1e-12));
  assert.deepEqual(hazelIndirectFill(d,d.map(v=>v*2),h,c,b,leaf),[0,0,0]);
  if(dark)assert(fill.every((v,i)=>v<=d[i]*c[i]*(leaf?.92:1.04)+1e-12));
 }
 atmosphere++;
}
assert(maxNight<.32&&maxDay>1.0);
const version=m.instanceColor.version;near.sync(-2015);assert.equal(m.instanceColor.version,version,'sub-STEP should not upload');
near.sync(-5000);assert.equal(near.active.length,0);assert(near.parts.every(x=>!x.visible&&x.count===0));assert.deepEqual(m.instanceColor.array,oldRGB);
near.sync(-2016);assert.equal(near.active.length,3);near.beginRefill();assert.deepEqual(m.instanceColor.array,oldRGB);assert(!near.active.length&&!near.sites.length);near.collect();near.sync(-2016);assert.equal(near.active.length,3);
actual.zone=Infinity;actual.update(-2016,.016,.57);assert.equal(near.active.length,3);assert.equal(near.parts.length,2);
actual.setQuality('low');assert.deepEqual(m.instanceColor.array,oldRGB);assert.equal(near.parts.length,0);assert(!near.sites.length);actual.update(-2016,.016,.57);assert(actual.foliage.every(x=>x.material===actual.foliageMat));assert(!near.active.length);actual.dispose();
const host={quality:'low',root:new T.Group(),foliage:[],_foliageViews:{mat:null}};let requested=0,cb,parsed=0;
const loader=new HazelNear(host,{browser:true,fetcher:async()=>{requested++;return {ok:true,headers:new Headers(),arrayBuffer:async()=>ab};},loaderFactory:()=>({parse(data,path,done){parsed++;cb=done;}})});
await loader.request();assert.equal(requested,0);host.quality='high';await loader.request();assert.equal(parsed,1);
host.quality='low';loader.suspend();const stale=(await new GLTFLoader().parseAsync(ab,'')).scene;let released=0;stale.children[0].geometry.addEventListener('dispose',()=>released++);cb({scene:stale});assert.equal(released,1);assert.equal(loader.parts.length,0);
host.quality='high';assert(!loader.attach(new T.Group()));loader.dispose();
const bad=new HazelNear(host,{browser:true,fetcher:async()=>({ok:false})});await bad.request();assert(bad.failed&&!bad.active.length&&!bad.parts.length);bad.dispose();
console.log(JSON.stringify({assetBytes:bytes.length,sourceTriangles:2554,activeSubmittedTriangles:7662,sourceParts:2,addedDraws:2,addedShadowCasters:0,originalSlot5Count:count,eligibleSiteCount:originalSites,sites,bounds,maximalRadiusOver,minClearance,lightCases:lighting,atmosphere,night,maxNightFloorTint:maxNight,maxDayFloorTint:maxDay,realGLTFLoaderParse:true,bitmapPixelDecodeStub:true,oldMatrixAndColorRestorationExact:true,lowNoLoad:true,staleSceneDisposed:true},null,2));
