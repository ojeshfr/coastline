import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import * as T from './docs/vendor/three.module.js';
import {swardTag,SWARD_FILES,createSwardUniforms} from './docs/sward-material.js';import {coastRegion} from './docs/coast-regions.js';
const expected=['36589f70c919c369f35a3eadfdff5b60efdb00b42a8f302684e88a12773ffd19','87c77c3d7c6e8ab6f7849ca1c962da2974ef41ab08edad8af43d8fff500e9488'];
for(let i=0;i<SWARD_FILES.length;i++){
 const [k,file,size,isColor]=SWARD_FILES[i],b=fs.readFileSync(new URL('./docs/assets/environment/'+file,import.meta.url)),chunk=b.toString('ascii',12,16);
 assert.equal(b.toString('ascii',8,12),'WEBP');assert.equal(createHash('sha256').update(b).digest('hex'),expected[i]);
 if(chunk==='VP8X'){assert.equal(1+b.readUIntLE(24,3),size);assert.equal(1+b.readUIntLE(27,3),size);assert.equal(!!(b[20]&16),isColor);}
 else{assert.equal(chunk,'VP8L');assert.equal(b[20],0x2f);const dims=b.readUInt32LE(21);assert.equal((dims&0x3fff)+1,size);assert.equal(((dims>>>14)&0x3fff)+1,size);}
}
const r=coastRegion(-10.5*192);let count=0,peak=0;
for(let z=-10_000;z<=10000;z+=19.3)for(const o of [-60,-9,0,7.82,8.3,10.2,11,14,18,40,70,110,150,190,244,245,400]){
 const c=coastRegion(z),w=swardTag(o,1,-11.6,c,0,0,0,.54,.63);
 assert(w.every(x=>Number.isFinite(x)&&x>=0&&x<=1));if(o<=10.2||o>=245)assert.deepEqual(w,[0,0]);peak=Math.max(peak,w[0]);count++;
 for(const closure of [[1,0,0],[0,0,.3],[0,1,0]]){const a=swardTag(o,1,-11.6,c,...closure,.54,.63);if(closure[0]||closure[2]||o<36.6)assert.deepEqual(a,[0,0]);}
 assert.deepEqual(swardTag(o,-20,-11.6,c,0,0,0,.54,.63),[0,0]);
}
assert(peak>.55);
const url=new URL('./docs/world.js',import.meta.url);
let source=fs.readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {Batch,drawTerrain,landMaterial,roadX,terrainOffsets,cliffTag,rightCut};').toString('base64'));
const material=m.landMaterial(createSwardUniforms()),shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};material.onBeforeCompile(shader);
assert.equal(material.customProgramCacheKey(),'coast-terrain-strata-11-sward-warp-beds-habitat');for(const key of Object.keys(createSwardUniforms()))assert(key in shader.uniforms);
assert(shader.vertexShader.includes('attribute vec3 coastSwardTag'));assert(shader.vertexShader.includes('vCoastSward=coastSwardTag'));
for(const s of ['swardGrade(vec4 texel','swardStrength','uCoastSwardColor','uCoastSwardNormal','swardNormalStrength','#include <normal_fragment_maps>'])assert(shader.fragmentShader.includes(s));
assert(shader.vertexShader.includes('varying float vSeaward;'));assert(shader.vertexShader.includes('vSeaward=step(vCoastP.x,25.*sin(seaZ/158.)'));
for(const phrase of ['float seaFace=vSeaward*step(.001,vCoastCliff.x)','rockUV=vec2(p.z*.126+p.y*.034','cliffUV=vec2(p.z*.218+p.y*.019','if(seaFace>.5)diffuseColor.rgb=mix(diffuseColor.rgb,bedrock*slate,.39*cliffStrength)','float swardSide=mix(1.,(1.-smoothstep(.002,.045,vCoastCliff.x))*(1.-smoothstep(.01,.035,floorG)),step(.5,vSeaward));','overlapGate*swardSide'])assert(shader.fragmentShader.includes(phrase),phrase);
const again={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};material.onBeforeCompile(again);assert.equal(again.vertexShader,shader.vertexShader);assert.equal(again.fragmentShader,shader.fragmentShader);
assert.equal(shader.fragmentShader.match(/texture2DGradEXT\(uCoastSwardColor/g).length,1);assert.equal(shader.fragmentShader.match(/texture2DGradEXT\(uCoastSwardNormal/g).length,1);material.dispose();
// Actual High batch material field, left and crag masks zero. Low keeps
// no extra geometry attributes and no photo-material request on cold Low.
let tagged=0,vertices=0;
for(const id of [-11,-10,-4,-3,-1,0])for(const mobile of [true,false]){
 const t={mobile,ground:new m.Batch(),road:new m.Batch()};m.drawTerrain(t,id*192,mobile);
 const g=t.ground.geo(),rd=t.road.geo();assert(!rd.getAttribute('coastSwardTag'));
 const sw=g.getAttribute('coastSwardTag');if(mobile)assert(!sw);else{
  assert.equal(sw.count,g.getAttribute('position').count);assert.equal(sw.itemSize,3);const p=g.getAttribute('position'),cliff=g.getAttribute('coastCliffTag');
  for(let i=0;i<sw.count;i++){const w=sw.getX(i),climate=sw.getY(i),o=p.getX(i)-m.roadX(p.getZ(i)),y=p.getY(i);assert(w>=0&&w<=1&&climate>=0&&climate<=1);assert.equal(sw.getZ(i),0);if(Math.abs(o)<=10.1999||cliff.getX(i)>.04501||(o<0&&y<=-9.95))assert.equal(w,0);tagged+=w>.01?1:0;vertices++;}
 }
 g.dispose();rd.dispose();
}
assert(tagged>100);
// Exact two-texture pack lifecycle using the real world loader, no DOM
// rendering or network. Failed image dimensions don't enable sward.
const load=T.TextureLoader.prototype.load,oldDoc=globalThis.document;
let callbacks=[];
T.TextureLoader.prototype.load=function(path,ok,prog,fail){const map=new T.Texture();callbacks.push({path,ok,fail,map});return map;};
globalThis.document={};try{
 const setup=q=>Object.assign(Object.create(m.World.prototype),{quality:q,_disposed:false,_assetTextures:new Set(),_photoUniforms:createSwardUniforms()});
 let w=setup('low');w._loadSwardPhotos();assert.equal(callbacks.length,0);
 w.quality='high';w._loadSwardPhotos();assert.equal(callbacks.length,2);w._loadSwardPhotos();assert.equal(callbacks.length,2);
 for(let i=0;i<2;i++){const o=callbacks[i];o.map.image={width:SWARD_FILES[i][2],height:SWARD_FILES[i][2]};o.ok(o.map);assert.equal(o.map.colorSpace,i?T.NoColorSpace:T.SRGBColorSpace);}
 assert(w._swardAttached);assert.equal(w._photoUniforms.uCoastSwardMix.value,0);for(const {map} of callbacks)map.dispose();
 callbacks=[];w=setup('high');w._loadSwardPhotos();callbacks[0].map.image={width:768,height:700};callbacks[0].ok(callbacks[0].map);assert.equal(w._photoUniforms.uCoastSwardColor.value,null);
 callbacks[1].map.image={width:512,height:512};callbacks[1].ok(callbacks[1].map);assert(!w._swardAttached);for(const {map} of callbacks)map.dispose();
 callbacks=[];w=setup('high');w._loadSwardPhotos();w._disposed=true;callbacks[0].map.image={width:768,height:768};callbacks[0].ok(callbacks[0].map);assert.equal(w._photoUniforms.uCoastSwardColor.value,null);for(const {map} of callbacks)map.dispose();
}finally{T.TextureLoader.prototype.load=load;if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;}
console.log('PASS '+count+' sward habitat samples; '+tagged+' tagged among '+vertices+' High vertices; pin/format, shader hooks and texture pack lifecycle. Actual WebGL link/visual acceptance still required.');