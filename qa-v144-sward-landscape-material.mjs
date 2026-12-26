import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {swardGroundField,swardEdgeMask,createSwardUniforms,SWARD_FILES,SWARD_GLSL} from './docs/sward-material.js';

// 1. Field bounds, neutral mean and useful range, including far-map coordinates.
const points=[];
for(const origin of [0,-10000,25000])for(let i=0;i<4000;i++){
 points.push([(i*7.6180339)%223-60,origin+(i*3.1415926)%977]);
}
for(const key of ['patch','clump']){
 let sum=0,lo=1,hi=0;
 for(const [x,z] of points){const v=swardGroundField(x,z)[key];assert(v>=0&&v<=1,`${key}=${v}`);sum+=v;lo=Math.min(lo,v);hi=Math.max(hi,v);}
 const mean=sum/points.length;
 assert(Math.abs(mean-.5)<.04,`${key} mean ${mean}`);
 assert(hi-lo>.7,`${key} range ${hi-lo}`);
}

// 2. No short-range repeat: texture-tile (2m multiples) and old-lattice lags.
function correlation(key,dx,dz){
 const a=[],b=[];
 for(const [x,z] of points){a.push(swardGroundField(x,z)[key]);b.push(swardGroundField(x+dx,z+dz)[key]);}
 const mean=v=>v.reduce((s,x)=>s+x,0)/v.length,ma=mean(a),mb=mean(b);
 let ab=0,aa=0,bb=0;
 for(let i=0;i<a.length;i++){ab+=(a[i]-ma)*(b[i]-mb);aa+=(a[i]-ma)**2;bb+=(b[i]-mb)**2;}
 return ab/Math.sqrt(aa*bb);
}
for(const [dx,dz] of [[4,0],[0,4],[8,0],[0,8],[3.4,2.6]])assert(Math.abs(correlation('clump',dx,dz))<.2,`clump repeats at ${dx},${dz}`);
for(const [dx,dz] of [[16,0],[0,16],[24,24]])assert(Math.abs(correlation('patch',dx,dz))<.2,`patch repeats at ${dx},${dz}`);

// 3. World-space continuity, across tile joins and the 512-cell hash wrap.
const lines=[-384,-192,0,192,1.7*512,-1.7*512,6.5*512,-10000];
for(const line of lines)for(let t=-40;t<=40;t+=1.37){
 for(const [ax,az,bx,bz] of [[t,line-.001,t,line+.001],[line-.001,t,line+.001,t]]){
  const a=swardGroundField(ax,az),b=swardGroundField(bx,bz);
  assert(Math.abs(a.patch-b.patch)<.01&&Math.abs(a.clump-b.clump)<.01,`seam at ${ax},${az}`);
 }
}

// 4. Antialiasing: fine octave goes neutral first, then the broad one.
for(const [x,z] of points.slice(0,500)){
 assert.equal(swardGroundField(x,z,1).clump,.5);
 assert.deepEqual(swardGroundField(x,z,4),{patch:.5,clump:.5});
 assert.equal(swardGroundField(x,z,1).patch,swardGroundField(x,z,0).patch);
}

// 5. Grass/soil mask: source soil stays soil, source leaf stays leaf, monotonic,
// and the breakup opens gaps and closes clumps only in the transition.
for(const patch of [0,.25,.5,.75,1])for(const clump of [0,.25,.5,.75,1]){
 assert.equal(swardEdgeMask(0,patch,clump),0);
 assert.equal(swardEdgeMask(1,patch,clump),1);
 let last=0;
 for(let i=0;i<=1000;i++){const v=swardEdgeMask(i/1000,patch,clump);assert(v>=0&&v<=1&&v>=last-1e-12);last=v;}
}
assert(swardEdgeMask(.32,.9,.9)-swardEdgeMask(.32,.1,.1)>.6);

// 6. Shader source contract and agreement with the JS mirrors.
for(const banned of ['texture','dFdx','dFdy','fwidth','uniform ','Math.'])assert(!SWARD_GLSL.includes(banned),banned);
for(const [open,close] of [['{','}'],['(',')']])assert.equal(SWARD_GLSL.split(open).length,SWARD_GLSL.split(close).length);
for(const phrase of [
 '(meso-.50)*.44+(tuft-.50)*.22','smoothstep(.06,.58,leaf+edgeBreak)',
 '.7986*p.x-.6018*p.y','.9336*p.x+.3584*p.y','vec2(w+19.7,7.3-w)',
 'smoothstep(.18,.55,footprint/6.5)','smoothstep(.18,.55,footprint/1.7)','mod(i,512.)'
])assert(SWARD_GLSL.includes(phrase),phrase);
assert(!/\bpatch\b/.test(SWARD_GLSL),'patch is a reserved word in GLSL ES 3.00');
assert.equal(SWARD_FILES.length,2);
assert.deepEqual(Object.keys(createSwardUniforms()),['uCoastSwardColor','uCoastSwardNormal','uCoastSwardMix']);

// 7. Actual World integration: same fetches and cache key, Low geometry untagged.
const url=new URL('./docs/world.js',import.meta.url);
const source=fs.readFileSync(url,'utf8')
 .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b)
 .replaceAll('import.meta.url',JSON.stringify(url.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {Batch,drawTerrain,landMaterial};').toString('base64'));
const material=m.landMaterial(createSwardUniforms());
const shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};
material.onBeforeCompile(shader);
const fs_=shader.fragmentShader;
assert(fs_.includes(SWARD_GLSL));
assert(fs_.indexOf('varying vec3 vCoastP;')<fs_.indexOf('float swardHash('));
for(const name of ['swardHash','swardNoise','swardGroundField','swardGrade'])
 assert.equal(fs_.match(new RegExp(`(float|vec2|vec3) ${name}\\(`,'g')).length,1,name);
assert.equal(fs_.match(/texture2DGradEXT\(uCoastSwardColor/g).length,1);
assert.equal(fs_.match(/texture2DGradEXT\(uCoastSwardNormal/g).length,1);
assert.equal(material.customProgramCacheKey(),'coast-terrain-strata-11-sward-warp-beds-habitat');
material.dispose();
const low={mobile:true,ground:new m.Batch(),road:new m.Batch()};
m.drawTerrain(low,0,true);
const geometry=low.ground.geo();
assert(!geometry.getAttribute('coastSwardTag'));
geometry.dispose();

console.log(`PASS qa-v144: ${points.length} field samples, repeat/seam/filter/mask/shader contracts. WebGL compile and visual acceptance not covered.`);
