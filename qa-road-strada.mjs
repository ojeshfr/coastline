// Deterministic tests for MIT Strada packed chip asphalt integration.
// Covers asset integrity/attribution, real-metre UV & wrap precision, flags,
// channel packing/mask/sign/clamping, wet/dry attenuation, distance/footprint
// fade, High-only single-sampler shader contract, and sampler lifecycle/fallback.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {STRADA_CHIP_SPEC,roadStradaGLSL,roadStradaNormalGLSL,roadStradaUV,roadStradaReference as ref} from './docs/road-strada.js';

const root=path.dirname(fileURLToPath(import.meta.url));
const dist=path.join(root,'docs');

// 1. Original packed PNG binary integrity (read-only) and MIT attribution notice.
const png=fs.readFileSync(path.join(dist,'assets','environment','strada-chip.png'));
assert.equal(createHash('sha256').update(png).digest('hex'),'2f63f9f55971623bfcadf13e2659e5fe627681385f0614b4220077d8731780a4','upstream asset hash changed');
assert.deepEqual([...png.subarray(0,8)],[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a],'invalid PNG signature');
assert.equal(png.toString('ascii',12,16),'IHDR','missing PNG IHDR');
const pngW=png.readUInt32BE(16),pngH=png.readUInt32BE(20),bitDepth=png[24],colorType=png[25];
assert.equal(pngW,1024,'strada-chip width must be 1024');
assert.equal(pngH,1024,'strada-chip height must be 1024');
assert.equal(bitDepth,8,'strada-chip bit depth must be 8');
assert.equal(colorType,6,'strada-chip must be RGBA');

const sha='49c6e860c5370dbeac152e8b1a59f57cb88c219a';
const notice=fs.readFileSync(path.join(dist,'assets','environment','STRADA-ATTRIBUTION.txt'),'utf8');
for(const expected of ['MIT License','Leonxlnx and Strada contributors',sha,'docs/assets/environment/strada-chip.png','art/surfaces.py','.359','.129','.166','NoColorSpace','change'])assert.ok(notice.toLowerCase().includes(expected.toLowerCase()),'missing attribution detail: '+expected);

// 2. Real-metre UV, upstream scales, wrap period precision, and seam continuity.
assert.equal(STRADA_CHIP_SPEC.colorSpace,'NoColorSpace');
assert.equal(STRADA_CHIP_SPEC.wrap,'RepeatWrapping');
assert.equal(STRADA_CHIP_SPEC.flipY,true);
assert.equal(STRADA_CHIP_SPEC.scaleA,.359);
assert.deepEqual([...STRADA_CHIP_SPEC.scaleB],[.129,.166]);
assert.equal(STRADA_CHIP_SPEC.offsetB,.418);
assert.equal(STRADA_CHIP_SPEC.wrapPeriod,5000);
assert.deepEqual(STRADA_CHIP_SPEC.rotation,[.8,.6]);
for(const scale of [.359,.129,.166])for(const c of [.8,.6]){
 const shift=STRADA_CHIP_SPEC.wrapPeriod*scale*c;
 assert.ok(Math.abs(shift-Math.round(shift))<1e-10,'non-integral rotated wrap phase');
}
const fract=x=>x-Math.floor(x),wrapDist=(a,b)=>{const d=Math.abs(fract(a)-fract(b));return Math.min(d,1-d);};
for(const z of [-100000,-7500,-2500,-192,-.001,0,.001,192,2500,7500,100000])for(const x of [-100000,-2500,-4,3.5,2500,100000]){
 const u=roadStradaUV(x,z);
 assert.ok(u.wrapX>=-2500&&u.wrapX<2500&&u.wrapZ>=-2500&&u.wrapZ<2500,'centered wrap range');
 assert.ok(u.uvA.every(v=>Math.abs(v)<1257),'bounded float32 uvA');
 assert.ok(u.uvB.every(v=>Math.abs(v)<583),'bounded float32 uvB');
 const A=[(.8*x-.6*z)*.359,(.6*x+.8*z)*.359],B=[(.8*x+.6*z)*.129+.418,(-.6*x+.8*z)*.166+.418];
 for(let i=0;i<2;i++){assert.ok(wrapDist(u.uvA[i],A[i])<1e-9);assert.ok(wrapDist(u.uvB[i],B[i])<1e-9);}
}
for(const z of [-240,-48,0,96]){
 const a=roadStradaUV(1.75,z),b=roadStradaUV(1.75,z+48);
 assert.ok(Math.hypot(...a.uvA.map((v,i)=>wrapDist(v,b.uvA[i])))>.05,'scaleA repeats old 48m atlas phase');
 assert.ok(Math.hypot(...a.uvB.map((v,i)=>wrapDist(v,b.uvB[i])))>.01,'scaleB repeats old 48m atlas phase');
}

// 3. Channel packing, neutral identity, derivative sign, clamps, and masks.
const neutral=ref({o:1.75,z:-48});
assert.equal(neutral.albedoGain,1);
assert.equal(neutral.roughDelta,0);
assert.deepEqual(neutral.deriv,[0,0]);
assert.ok(Math.abs(neutral.atlasAtten-.46)<1e-12);

const off=ref({o:1.75,z:-48,mixStrength:0,chipA:[1,1,1,1],chipB:[1,1,1,1]});
assert.equal(off.albedoGain,1);
assert.equal(off.roughDelta,0);
assert.deepEqual(off.deriv,[0,0]);
assert.equal(off.atlasAtten,1);
assert.deepEqual(off.worldDelta,[0,0,0]);

// Source tangents must be transformed by each octave's inverse
// rotation: positive R/G follow its actual world direction under flipY=true.
const nearA=[.5,.5,.476,.503];
const near=(chipA,chipB)=>ref({o:1.75,z:-48,chipA,chipB});
let a=near([.75,.5,.476,.503],nearA);
assert.ok(Math.abs(a.deriv[0]-.8*.5*.72*.42)<1e-12&&Math.abs(a.deriv[1]+.6*.5*.72*.42)<1e-12);
a=near([.5,.75,.476,.503],nearA);
assert.ok(Math.abs(a.deriv[0]-.6*.5*.72*.42)<1e-12&&Math.abs(a.deriv[1]-.8*.5*.72*.42)<1e-12);
a=near(nearA,[.75,.5,.476,.503]);
assert.ok(Math.abs(a.deriv[0]-.8*.5*.38*.42)<1e-12&&Math.abs(a.deriv[1]-.6*.5*.38*.42)<1e-12);
a=near(nearA,[.5,.75,.476,.503]);
assert.ok(Math.abs(a.deriv[0]+.6*.5*.38*.42)<1e-12&&Math.abs(a.deriv[1]-.8*.5*.38*.42)<1e-12);

// Extreme channel inputs remain strictly clamped.
for(const v of [[0,0,0,0],[1,1,1,1]]){
 const ex=ref({o:1.75,z:-48,chipA:v,chipB:v});
 assert.ok(ex.albedoGain>=.74&&ex.albedoGain<=1.28,'albedoGain out of bounds: '+ex.albedoGain);
 assert.ok(ex.roughDelta>=-.14&&ex.roughDelta<=.14,'roughDelta out of bounds: '+ex.roughDelta);
 assert.ok(Math.abs(ex.deriv[0])<=.189+1e-9&&Math.abs(ex.deriv[1])<=.189+1e-9,'deriv out of bounds');
 assert.ok(Math.hypot(...ex.worldDelta)<=.35+1e-9,'worldDelta out of bounds');
}

// Lane markings protect paint contrast, roughness, and normal relief.
for(const o of [-7.02,-3.5,-.13,.13,3.5,7.02]){
 const z=Math.abs(o)===3.5?-38:-48;
 const bare=ref({o:1.75,z,chipA:[.9,.9,.9,.9],chipB:[.9,.9,.9,.9]});
 const paint=ref({o,z,luma:.65,chipA:[.9,.9,.9,.9],chipB:[.9,.9,.9,.9]});
 assert.equal(paint.protect,1,'line mask failed at o='+o);
 assert.ok(Math.abs(paint.albedoGain-1)<Math.abs(bare.albedoGain-1)*.25,'paint albedo not protected');
 assert.ok(Math.abs(paint.roughDelta)<Math.abs(bare.roughDelta)*.30,'paint roughness not protected');
 assert.ok(Math.hypot(...paint.deriv)<Math.hypot(...bare.deriv)*.25,'paint normal not protected');
}

// Wet/dry physical behavior: dry > wet film > standing puddle.
const dry=ref({o:1.75,z:-48,chipA:[.8,.8,.8,.8],chipB:[.8,.8,.8,.8]});
const film=ref({o:1.75,z:-48,wetFilm:1,chipA:[.8,.8,.8,.8],chipB:[.8,.8,.8,.8]});
const pool=ref({o:1.75,z:-48,wetFilm:1,wetPuddle:1,chipA:[.8,.8,.8,.8],chipB:[.8,.8,.8,.8]});
assert.ok(dry.deriv[0]>film.deriv[0]&&film.deriv[0]>pool.deriv[0],'wet normal attenuation');
assert.ok(dry.roughDelta>film.roughDelta&&film.roughDelta>pool.roughDelta,'wet roughness attenuation');
assert.ok(pool.deriv[0]<=dry.deriv[0]*.05+1e-9,'puddle should flatten chip relief');

// 4. Distance and footprint fade (monotonicity and far zero-fetch gate).
let prevA=1,prevB=1;
for(let d=0;d<=140;d+=5){
 const s=ref({o:1.75,z:-48,dist:d,foot:.01});
 assert.ok(s.fadeA<=prevA+1e-9&&s.fadeB<=prevB+1e-9,'non-monotonic distance fade at '+d);
 prevA=s.fadeA;prevB=s.fadeB;
 if(d<=26)assert.equal(s.fadeA,1);
 if(d>=72){assert.equal(s.fadeA,0);assert.equal(s.atlasAtten,1);}
 if(d>=110){assert.equal(s.fadeB,0);assert.equal(s.albedoGain,1);assert.equal(s.roughDelta,0);assert.deepEqual(s.deriv,[0,0]);}
}
const wideFoot=ref({o:1.75,z:-48,dist:10,foot:.35});
assert.equal(wideFoot.fadeA,0);
assert.equal(wideFoot.fadeB,0);
assert.equal(wideFoot.atlasAtten,1);

// 5. High-only single-sampler shader contract.
const contractWorld=new World(new T.Scene(),'high');
const high={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};
const low={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};
contractWorld.roadMatHigh.onBeforeCompile(high);
contractWorld.roadMatLow.onBeforeCompile(low);
assert.ok(high.fragmentShader.includes(roadStradaGLSL.trim()),'missing roadStradaGLSL');
assert.ok(high.fragmentShader.includes(roadStradaNormalGLSL.trim()),'missing roadStradaNormalGLSL');
assert.equal((high.fragmentShader.match(/sampler2D\s+uRoadChipMap\b/g)||[]).length,1,'expected one uRoadChipMap sampler');
assert.ok(high.fragmentShader.includes('chipNormalBlend'),'missing atlas normal attenuation');
assert.equal(high.uniforms.uRoadChipMap,contractWorld._roadChipUniforms.uRoadChipMap);
assert.equal(high.uniforms.uRoadChipMix,contractWorld._roadChipUniforms.uRoadChipMix);
assert.ok(!low.fragmentShader.includes('ROAD-STRADA')&&!low.fragmentShader.includes('uRoadChipMap')&&!low.fragmentShader.includes('uRoadChipMix'),'Low leaked chip sampler');
contractWorld.dispose();

// 6. Sampler lifecycle: Low zero-fetch, High cache reuse, error/size/late-dispose fallback.
const oldDoc=globalThis.document,oldLoad=T.TextureLoader.prototype.load,jobs=[],worlds=[];
const chipJobs=()=>jobs.filter(j=>j.url.endsWith('/strada-chip.png'));
const fixture=()=>{if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;const w=new World(new T.Scene(),'low');worlds.push(w);return w;};
try{
 T.TextureLoader.prototype.load=function(url,success,progress,fail){
  const map=new T.Texture();let disposed=0;map.addEventListener('dispose',()=>disposed++);
  jobs.push({url,success,fail,map,get disposed(){return disposed;}});
  return map;
 };
 const w=fixture();globalThis.document={};
 w._loadRoadChip();
 assert.equal(chipJobs().length,0,'Low fetched strada-chip.png');
 assert.equal(w._roadChipUniforms.uRoadChipMap.value,null);
 assert.equal(w._roadChipUniforms.uRoadChipMix.value,0);

 w.setQuality('high');
 assert.equal(chipJobs().length,1,'High did not request strada-chip.png');
 assert.equal(w._roadChipUniforms.uRoadChipMix.value,0,'mix enabled before decode');
 const job=chipJobs()[0];
 job.map.image={naturalWidth:1024,naturalHeight:1024};
 job.success(job.map);
 assert.equal(w._roadChipAttached,true);
 assert.equal(w._roadChipUniforms.uRoadChipMap.value,job.map);
 assert.equal(w._roadChipUniforms.uRoadChipMix.value,1);
 assert.equal(job.map.colorSpace,T.NoColorSpace);
 assert.equal(job.map.wrapS,T.RepeatWrapping);
 assert.equal(job.map.wrapT,T.RepeatWrapping);
 assert.equal(job.map.flipY,true);
 assert.equal(job.map.anisotropy,4);

 w.setQuality('low');
 assert.equal(w.roadMat,w.roadMatLow);
 assert.equal(w._roadChipUniforms.uRoadChipMix.value,0,'Low kept chip mix active');
 w.setQuality('high');
 assert.equal(chipJobs().length,1,'cached strada-chip.png fetched again');
 assert.equal(w._roadChipUniforms.uRoadChipMix.value,1);
 assert.equal(w._roadChipUniforms.uRoadChipMap.value,job.map);
 w.dispose();
 assert.equal(job.disposed,1,'disposed world leaked chip texture');
 assert.equal(w._roadChipUniforms.uRoadChipMap.value,null);
 assert.equal(w._roadChipUniforms.uRoadChipMix.value,0);
 assert.equal(w._roadChipAttached,false);

 for(const scenario of ['fail','wrong','late']){
  const f=fixture();globalThis.document={};f.setQuality('high');
  const j=chipJobs().at(-1);
  if(scenario==='fail')j.fail(new Error('synthetic 404'));
  else if(scenario==='wrong'){j.map.image={naturalWidth:512,naturalHeight:512};j.success(j.map);}
  else{f.dispose();j.map.image={naturalWidth:1024,naturalHeight:1024};j.success(j.map);}
  assert.equal(f._roadChipAttached,false,'unexpected attach on '+scenario);
  assert.equal(f._roadChipUniforms.uRoadChipMap.value,null);
  assert.equal(f._roadChipUniforms.uRoadChipMix.value,0);
  assert.equal(j.disposed,1,'texture not disposed on '+scenario);
 }

 // Switch High -> Low while request is still in flight; cache cleanly inactive.
 const race=fixture();globalThis.document={};race.setQuality('high');
 const rj=chipJobs().at(-1);
 race.setQuality('low');
 rj.map.image={naturalWidth:1024,naturalHeight:1024};
 rj.success(rj.map);
 assert.equal(race._roadChipAttached,true);
 assert.equal(race._roadChipUniforms.uRoadChipMix.value,0,'in-flight High activated while on Low');
 race.setQuality('high');
 assert.equal(race._roadChipUniforms.uRoadChipMix.value,1);
 race.dispose();
 assert.equal(rj.disposed,1);
}finally{
 T.TextureLoader.prototype.load=oldLoad;
 if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;
 for(const w of worlds)if(!w._disposed)w.dispose();
}

console.log(JSON.stringify({asset:'1024x1024 RGBA PNG',mitAttribution:true,wrapPeriod:STRADA_CHIP_SPEC.wrapPeriod,scales:[.359,[.129,.166]],singleSampler:true,lowZeroFetch:true,lifecycle:'pass'}));
