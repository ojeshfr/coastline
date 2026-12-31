// Borrow the existing CC0 cliff/lichen photograph without owning a texture.
// Only this procedural rock pool receives the material; scan rocks and props
// keep their existing shaders. The original vertex palette is the fallback.
import {roadX} from './road.js';
export const INLAND_ROCK_MEAN=Object.freeze([.134316,.109462,.090786]);
export const INLAND_ROCK_LUMA=.113397;
export const INLAND_ROCK_NEAR=45,INLAND_ROCK_FAR=120;
export function inlandRockDesktop(){return typeof matchMedia!=='function'||(!matchMedia('(pointer:coarse)').matches&&!matchMedia('(any-pointer:coarse)').matches);}
// CPU equivalent for placement/budget QA. The matrix is the unchanged local
// instance transform in the world root (identity transform on this pool).
export function inlandRockWeight(matrix,camera){
 const m=matrix.elements??matrix,x=m[12],y=m[13],z=m[14];
 const r=1.6*Math.max(Math.hypot(m[0],m[1],m[2]),Math.hypot(m[4],m[5],m[6]),Math.hypot(m[8],m[9],m[10]));
 if(!(x-roadX(z)>12+r))return 0;
 const d=Math.hypot(x-camera[0],y-camera[1],z-camera[2]),t=Math.max(0,Math.min(1,(d-INLAND_ROCK_NEAR)/(INLAND_ROCK_FAR-INLAND_ROCK_NEAR)));
 return 1-t*t*(3-2*t);
}
export function inlandRockGain(rgb,amount=1){
 const l=Math.max(.35,Math.min(2.2,(rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722)/INLAND_ROCK_LUMA));
 return rgb.map((v,i)=>1+(.84*l+.16*Math.max(.35,Math.min(2.2,v/INLAND_ROCK_MEAN[i]))-1)*.82*amount);
}
export function createInlandRockMaterial(base,owner){
 const material=base.clone();material.name='Inland procedural rock / borrowed CC0 albedo';
 material.onBeforeCompile=shader=>{
  shader.uniforms.uInlandRockMap=owner.uCoastCliffAlbedo;
  shader.uniforms.uInlandRockMix=owner.uCoastCliffMix;
  shader.uniforms.uInlandRockSnow=owner.uCoastSnow;
  shader.vertexShader='varying vec3 vInlandRockP,vInlandRockCenter; varying float vInlandRockWeight;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
  vInlandRockWeight=0.;vInlandRockP=vec3(0.);vInlandRockCenter=vec3(0.);
  #ifdef USE_INSTANCING
   vInlandRockP=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
   vInlandRockCenter=(modelMatrix*instanceMatrix[3]).xyz;
   float rz=vInlandRockCenter.z;
   float ro=vInlandRockCenter.x-(25.*sin(rz/158.)+10.*sin(rz/73.)+65.*sin(rz/530.));
   float rr=1.60*max(length(instanceMatrix[0].xyz),max(length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)));
   if(ro>12.+rr)vInlandRockWeight=1.-smoothstep(45.,120.,distance(vInlandRockCenter,cameraPosition));
  #endif`);
  shader.fragmentShader='varying vec3 vInlandRockP,vInlandRockCenter; varying float vInlandRockWeight; uniform sampler2D uInlandRockMap; uniform float uInlandRockMix,uInlandRockSnow;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
  if(vInlandRockWeight>.001&&uInlandRockMix>.001){
   // Continuous radial weights, rather than polygon face normals, prevent
   // a hard texture seam on the pre-existing faceted geometry. World metres
   // anchor the borrowed grain as the instance pool is compacted/refilled.
   vec3 rp=vInlandRockP*.60, rw=abs(vInlandRockP-vInlandRockCenter)+vec3(.0001);
   rw=rw*rw;rw=rw*rw;rw/=max(dot(rw,vec3(1.)),1.e-8);
   vec3 ph=texture2D(uInlandRockMap,rp.yz).rgb*rw.x+texture2D(uInlandRockMap,rp.xz).rgb*rw.y+texture2D(uInlandRockMap,rp.xy).rgb*rw.z;
   float lg=clamp(dot(ph,vec3(.2126,.7152,.0722))/.113397,.35,2.2);
   vec3 gain=mix(vec3(lg),clamp(ph/vec3(.134316,.109462,.090786),vec3(.35),vec3(2.2)),.16);
   diffuseColor.rgb*=mix(vec3(1.),gain,.82*vInlandRockWeight*uInlandRockMix);
  }
  vec3 irCross=cross(dFdx(vInlandRockP),dFdy(vInlandRockP));
  vec3 irWorldN=irCross*inversesqrt(max(dot(irCross,irCross),1.e-8));
  if(uInlandRockSnow>.001){
   float irTop=smoothstep(.30,.72,abs(irWorldN.y))*smoothstep(-.2,.5,normalize(vInlandRockP-vInlandRockCenter+vec3(0.,.001,0.)).y)*uInlandRockSnow;
   float irL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(irL)*vec3(.84,.90,.99),uInlandRockSnow*.35);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.68,.77),clamp(irTop*.90,0.,.90));
  }`);
 };
 material.customProgramCacheKey=()=>'coast-inland-rock-photo-v177';
 return material;
}
