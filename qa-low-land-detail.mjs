import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {LowLandDetail,LOW_LAND_DETAIL_SPEC as spec,lowLandProjection,lowLandFade,lowLandFactor} from './docs/low-land-detail.js';
import {createSwardUniforms} from './docs/sward-material.js';

const bytes=readFileSync(spec.url),source=readFileSync(new URL('./docs/assets/environment/coast_ground.webp',import.meta.url));
const hash=b=>createHash('sha256').update(b).digest('hex');
assert.equal(bytes.length,20346);assert.equal(hash(bytes),spec.sha256);
assert.equal(source.length,67694);assert.equal(hash(source),'009675a34a16888c237518a8411033ee69617a074cb322fa6ea309f1eac0cb34');
const receipt=JSON.parse(readFileSync(new URL('./docs/licenses/coast-ground-low-detail-receipt.json',import.meta.url),'utf8'));
assert.equal(receipt.output.sha256,spec.sha256);assert.equal(receipt.source.sha256,hash(source));
assert.equal(receipt.license,'CC0');assert.equal(receipt.output.size[0],512);assert.equal(receipt.output.size[1],512);
let gpu=0;
for(let n=spec.width;n>=1;n>>=1)gpu+=n*n*4;
assert.equal(gpu,spec.maxGPUMipBytes);assert.ok(gpu<1.4e6);
assert.ok(bytes.length<source.length/3);
const ab=()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
const digest=webcrypto.subtle.digest.bind(webcrypto.subtle);
const micro=()=>new Promise(r=>setTimeout(r,0));

let fetches=0,decodes=0,closed=0,disposals=0;
const options={browser:true,digest,fetcher:async url=>{
  fetches++;assert.equal(url,spec.url.href);return{ok:true,arrayBuffer:async()=>ab()};
},decoder:async()=>{decodes++;return{width:512,height:512,close(){closed++;}};}};
const effect=new LowLandDetail(options);
effect.setQuality('high');assert.equal(fetches,0);
assert.equal(effect.material.isMeshLambertMaterial,true);assert.equal(effect.material.vertexColors,true);
const shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};
effect.material.onBeforeCompile(shader);
assert.equal(shader.fragmentShader.match(/texture2D\(uLowLandMap,/g)?.length,1,'one additional lookup only');
assert.equal(shader.fragmentShader.match(/uniform sampler2D uLowLandMap/g)?.length,1);
assert.ok(shader.fragmentShader.includes('diffuseColor.rgb*=mix(1.,llGain,llFade*uLowLandMix)'));
assert.ok(shader.fragmentShader.includes('smoothstep(25.,110.'));
assert.ok(shader.vertexShader.includes('modelMatrix*vec4(transformed,1.)'));
assert.ok(shader.vertexShader.includes('vLowLandWorld.xz+vLowLandWorld.y'));
assert.ok(!shader.vertexShader.includes('tileId'));
assert.equal(effect.material.customProgramCacheKey(),'coastline-low-land-detail-v1');
assert.equal(shader.uniforms.uLowLandMix.value,0);
effect.setQuality('low');effect.setQuality('low');
assert.ok(await effect.promise);assert.equal(fetches,1);assert.equal(decodes,1);
const map=effect.map;assert.equal(effect.uniforms.uLowLandMap.value,map);
assert.equal(map.colorSpace,T.NoColorSpace);assert.equal(map.wrapS,T.RepeatWrapping);assert.equal(map.wrapT,T.RepeatWrapping);
assert.equal(map.minFilter,T.LinearMipmapLinearFilter);assert.equal(map.anisotropy,1);assert.equal(map.generateMipmaps,true);
map.addEventListener('dispose',()=>disposals++);
effect.update(.016);assert.ok(shader.uniforms.uLowLandMix.value>0&&shader.uniforms.uLowLandMix.value<.2);
for(let k=0;k<120;k++)effect.update(.016);
assert.ok(shader.uniforms.uLowLandMix.value>.999);
effect.setQuality('high');assert.equal(shader.uniforms.uLowLandMix.value,0);assert.equal(shader.uniforms.uLowLandMap.value,null);
effect.setQuality('low');assert.equal(effect.uniforms.uLowLandMap.value,map);assert.equal(fetches,1);
effect.dispose();effect.dispose();assert.equal(disposals,1);assert.equal(closed,1);assert.equal(effect.uniforms.uLowLandMap.value,null);
assert.equal(effect.uniforms.uLowLandMix.value,0);

// Decode arrives after switching to High: never attach to visible material.
let resolveDecode;
const late=new LowLandDetail({...options,decoder:()=>new Promise(r=>resolveDecode=r)});
late.setQuality('low');
for(let i=0;i<50&&!resolveDecode;i++)await micro();
assert.ok(resolveDecode);late.setQuality('high');resolveDecode({width:512,height:512,close(){}});
assert.equal(await late.promise,true);assert.equal(late.uniforms.uLowLandMap.value,null);
assert.equal(late.uniforms.uLowLandMix.value,0);
late.setQuality('low');assert.ok(late.uniforms.uLowLandMap.value);late.dispose();

// Decode arrives after disposal: no stale texture and image exactly released.
let release,lateCloses=0;
const aborted=new LowLandDetail({...options,decoder:()=>new Promise(r=>release=r)});
aborted.setQuality('low');for(let i=0;i<50&&!release;i++)await micro();
assert.ok(release);aborted.dispose();release({width:512,height:512,close(){lateCloses++;}});
assert.equal(await aborted.promise,false);assert.equal(lateCloses,1);assert.equal(aborted.map,null);
const corrupt=new LowLandDetail({...options,fetcher:async()=>{const b=ab();new Uint8Array(b)[32]^=1;return{ok:true,arrayBuffer:async()=>b};}});
corrupt.setQuality('low');assert.equal(await corrupt.promise,false);assert.equal(corrupt.failed,true);assert.equal(corrupt.map,null);
assert.equal(corrupt.uniforms.uLowLandMix.value,0);
const wrongSize=new LowLandDetail({...options,decoder:async()=>({width:1024,height:512,close(){lateCloses++;}})});
wrongSize.setQuality('low');assert.equal(await wrongSize.promise,false);assert.equal(wrongSize.map,null);assert.equal(lateCloses,2);
const missing=new LowLandDetail({...options,fetcher:async()=>({ok:false})});missing.setQuality('low');assert.equal(await missing.promise,false);
const noDOM=new LowLandDetail({...options,browser:false});noDOM.setQuality('low');assert.equal(noDOM.promise,null);
const noDigest=new LowLandDetail({...options,digest:null});noDigest.setQuality('low');assert.equal(noDigest.promise,null);
for(const e of [corrupt,wrongSize,missing,noDOM,noDigest]){e.dispose();e.material.dispose();}
for(const e of [effect,late,aborted])e.material.dispose();

// Scalar-modulation invariant: RGB hue ratios unchanged, neutral mean and
// beyond 110 m exactly original vertex-colour Lambert result.
assert.equal(lowLandFactor(.338,0),1);assert.equal(lowLandFactor(.9,110),1);
assert.equal(lowLandFactor(.2,0,0),1);assert.equal(lowLandFade(25),1);assert.equal(lowLandFade(110),0);
let prior=1;
for(let d=0;d<=200;d++){const f=lowLandFade(d);assert.ok(f<=prior+1e-9);prior=f;
 for(const lum of [0,.25,.338,.46,1]){const gain=lowLandFactor(lum,d);assert.ok(gain>=.73-1e-9&&gain<=1.33+1e-9);
 const col=[.18,.22,.084];const rgb=col.map(v=>v*gain);assert.ok(Math.abs(rgb[0]/rgb[1]-col[0]/col[1])<1e-12);}
}
assert.ok(Math.abs(lowLandFactor(.31,15)-lowLandFactor(.37,15))>.25,'real local luminance spread remains perceptible');

// Real Low tile adjacent rows and independent CPU projection at global seam.
const url=new URL('./docs/world.js',import.meta.url);
const text=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(text+'\nexport {Batch,drawTerrain,landMaterial};').toString('base64'));
const high=m.landMaterial(createSwardUniforms()),hs={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};high.onBeforeCompile(hs);
assert.ok(!hs.vertexShader.includes('vLowLandWorld')&&!hs.fragmentShader.includes('uLowLandMap'));
assert.equal(high.customProgramCacheKey(),'coast-terrain-strata-11-sward-warp-beds-habitat');
high.dispose();
let seams=0,triangles=0;
for(const id of [-22,-20,-8,-1,0,1024]){
 const a={mobile:true,ground:new m.Batch(),road:new m.Batch()},b={mobile:true,ground:new m.Batch(),road:new m.Batch()};
 m.drawTerrain(a,id*192,true);m.drawTerrain(b,(id+1)*192,true);
 assert.equal(a.terrainStride,23);
 const prev=a.ground.p.slice(-a.terrainStride*3),next=b.ground.p.slice(0,b.terrainStride*3);
 for(let i=0;i<prev.length;i+=3){
  assert.deepEqual(prev.slice(i,i+3),next.slice(i,i+3),'unchanged geometric tile seam');
  assert.deepEqual(lowLandProjection(...prev.slice(i,i+3)),lowLandProjection(...next.slice(i,i+3)));
  seams++;
 }
 const g=a.ground.geo(),r=a.road.geo();assert.equal(g.index.count,6*a.terrainCount*(a.terrainStride-2));
 assert.ok(!g.attributes.lowLandUv&&!r.attributes.lowLandUv);
 triangles+=g.index.count/3;g.dispose();r.dispose();
}
assert.equal(seams,138);
console.log(JSON.stringify({ok:true,sourceBytes:source.length,detailBytes:bytes.length,maxGPUMipBytes:gpu,additionalSamplersLow:1,additionalSamplersHigh:0,additionalDrawCalls:0,additionalTriangles:0,seamVertices:seams,existingLowTriangles:triangles,highShaderUntouched:true,textureDecode:'mocked lifecycle; native image decode pending'}));
