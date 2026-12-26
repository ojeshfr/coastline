import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import { swardTextureProjection, SWARD_GLSL, createSwardUniforms, SWARD_FILES } from './docs/sward-material.js';

let minSigma=Infinity,maxSigma=0,minDet=Infinity,maxJacError=0,maxSeam=0;
const delta=1e-4,measure=(u,v)=> Math.max(...u.map((x,i)=>Math.abs(x-v[i])));
const normalReorient=(J,n)=>[2*(J[0]*n[0]+J[2]*n[1]),2*(J[1]*n[0]+J[3]*n[1])];
const sites=[-6720,-2400,0,10000,-25000]; // Stonegate, harbour, other map reaches
for(const z0 of sites)for(let i=0;i<2400;i++){
  const x=(i*7.61803398875)%350-100,z=z0+(i*3.14159265)%800-400;
  const {uv,jac}=swardTextureProjection(x,z),J=jac;
  assert.deepEqual(swardTextureProjection(x,z),{uv,jac});
  const ax=swardTextureProjection(x-delta,z).uv,bx=swardTextureProjection(x+delta,z).uv;
  const az=swardTextureProjection(x,z-delta).uv,bz=swardTextureProjection(x,z+delta).uv;
  const fd=[(bx[0]-ax[0])/(2*delta),(bz[0]-az[0])/(2*delta),(bx[1]-ax[1])/(2*delta),(bz[1]-az[1])/(2*delta)];
  maxJacError=Math.max(maxJacError,measure(J,fd));
  // Relative to the original .5 UV/m. A nonsingular, bounded Jacobian
  // forbids folds, UV pinches and extreme texel-size stretching.
  const [a,b,c,d]=J.map(v=>v*2),det=a*d-b*c;
  const norm=a*a+b*b+c*c+d*d,root=Math.sqrt(Math.max(0,norm*norm-4*det*det));
  const lo=Math.sqrt((norm-root)*.5),hi=Math.sqrt((norm+root)*.5);
  minSigma=Math.min(minSigma,lo); maxSigma=Math.max(maxSigma,hi); minDet=Math.min(minDet,det);
  assert(lo>.40&&hi<1.60&&det>.52,'analytic projection distortion budget');
  // Chain-rule check for a tilted normal's XY component in original
  // unwarped tangent coordinates (linear height-plane derivative).
  const n=[.31,-.44],correct=normalReorient(J,n);
  const h=uv=>n[0]*uv[0]+n[1]*uv[1];
  assert(measure(correct,[(h(bx)-h(ax))/delta,(h(bz)-h(az))/delta])<2e-7);
}
assert(maxJacError<2e-7);
for(const boundary of [-6912,-6720,-6528,-2496,-2304,0,192,384,9984,-24960])
 for(let x=-100;x<250;x+=2.37){
   const a=swardTextureProjection(x,boundary-.0001),b=swardTextureProjection(x,boundary+.0001);
   const m=measure(a.uv,b.uv);maxSeam=Math.max(maxSeam,m);
   assert(m<.00017&&measure(a.jac,b.jac)<.00005,'world-space seam');
 }
// Real Three.js material injection. All fetches remain exactly one each,
// same UV/gradients, conditional normal conversion before legacy mixture.
const url=new URL('./docs/world.js',import.meta.url);
const source=fs.readFileSync(url,'utf8')
 .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b)
 .replaceAll('import.meta.url',JSON.stringify(url.href));
const M=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {Batch,drawTerrain,landMaterial};').toString('base64'));
const mat=M.landMaterial(createSwardUniforms());
const shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};
mat.onBeforeCompile(shader);const f=shader.fragmentShader;
assert(f.includes(SWARD_GLSL));assert.equal(mat.customProgramCacheKey(),'coast-terrain-strata-11-sward-warp-beds-habitat');
assert.equal(f.match(/\bvec2 swardTextureUV\(/g)?.length,1);
assert.equal(f.match(/texture2DGradEXT\(uCoastSwardColor,swardUV,swardDx,swardDy\)/g)?.length,1);
assert.equal(f.match(/texture2DGradEXT\(uCoastSwardNormal,swardUV,swardDx,swardDy\)/g)?.length,1);
const projection=f.slice(f.indexOf('vec2 swardTextureUV('),f.indexOf('vec3 swardGrade('));
assert(!/camera|time|elapsed|fract|mod\(|floor\(|dFdx|dFdy|texture\d/i.test(projection));
for(const term of ['const mat2 rot=mat2(.906307787,.422618262,-.422618262,.906307787)','vec4 wave=vec4(.43*q.y+1.2,.29*q.x+.18*q.y-.5,.46*q.x-.8,-.20*q.x+.31*q.y+1.7)','J=W*rot','.42*w.x+.25*w.y,.39*w.z+.22*w.w'])assert(projection.includes(term),term);
assert.equal(f.match(/swardUV=swardTextureUV\(vCoastP.xz,swardJac\);/g)?.length,1);
assert(f.includes('swardDx=swardJac*floorDx;swardDy=swardJac*floorDy;'));
assert(f.includes('floorDx=dFdx(vCoastP.xz),floorDy=dFdy(vCoastP.xz);'));
assert(f.indexOf('grassN.xy=vec2(.5)+transpose(swardJac)*(grassN.xy*2.-1.);')<f.indexOf('fn=mix(baseN,grassN,swardBlend);'));
assert(f.includes('if(swardBlend>0.){\n swardUV=swardTextureUV'));
assert.equal(SWARD_FILES.length,2);
assert.deepEqual(Object.keys(createSwardUniforms()),['uCoastSwardColor','uCoastSwardNormal','uCoastSwardMix']);
mat.dispose();
for(const id of [-36,-35,-13,-12,0]){const low={mobile:true,ground:new M.Batch(),road:new M.Batch()};M.drawTerrain(low,id*192,true);const geo=low.ground.geo();assert(!geo.getAttribute('coastSwardTag'));geo.dispose();const rd=low.road.geo();assert(!rd.getAttribute('coastSwardTag'));rd.dispose();}
console.log(JSON.stringify({pass:true,points:12000,minSigma,maxSigma,minDet,maxJacError,maxSeam,noNewTextureSamples:true,lowUntagged:true,nativeVisualQA:false},null,2));
