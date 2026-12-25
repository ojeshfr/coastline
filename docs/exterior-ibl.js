// Project-local exterior reflection correction; no texture creation or
// reflection camera. Only the visible player's paint and opaque glass.
import * as T from './vendor/three.module.js';

const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{let t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const scalar=(v,f=0)=>Number.isFinite(v)?clamp(v):f;
function validColor(a){return Array.isArray(a)&&a.length>=3&&Number.isFinite(a[0])&&Number.isFinite(a[1])&&Number.isFinite(a[2]);}
const setColor=(target,v)=>{if(validColor(v))target.setRGB(clamp(v[0],0,2),clamp(v[1],0,2),clamp(v[2],0,2));};
export function exteriorWeatherUniforms(){
 return {uCoastSkyBlend:{value:0},uCoastHorizon:{value:new T.Color('#c5d8de')},uCoastZenith:{value:new T.Color('#2865a6')},uCoastGround:{value:new T.Color('#a7ac96')},uCoastSolar:{value:new T.Vector3(-.65,.67,-.36).normalize()},uCoastSunTint:{value:new T.Color('#fff4dc')},uCoastAmbient:{value:new T.Color('#8da2cf')},uCoastWarm:{value:0},uCoastStorm:{value:0},uCoastNight:{value:0}};
}
export function updateExteriorWeather(u,state={},out={film:0,rain:0}){
 state=state||{};
 const warm=scalar(state.warm),night=scalar(state.night),rain=scalar(state.rain),wet=scalar(state.wetness),cloud=scalar(state.cloudCover);
 const storm=Math.max(smooth(.45,.94,cloud)*.95,rain*.98);
 // Clear and partly cloudy daytime remain the existing HDR exactly.
 u.uCoastSkyBlend.value=Math.max(warm*.83,smooth(.03,.75,night),storm*.83);
 u.uCoastWarm.value=warm;u.uCoastStorm.value=storm;u.uCoastNight.value=night;
 const c=state.colors; if(c){setColor(u.uCoastHorizon.value,c.horizon);setColor(u.uCoastZenith.value,c.zenith);setColor(u.uCoastGround.value,c.ground);setColor(u.uCoastSunTint.value,c.sun);setColor(u.uCoastAmbient.value,c.ambient);}
 const d=state.sunDir;if(validColor(d)&&Math.hypot(d[0],d[1],d[2])>.001)u.uCoastSolar.value.set(d[0],d[1],d[2]).normalize();
 out.film=Math.max(rain*.90,wet*.72);out.rain=rain;return out;
}

export const IBL_ADAPT_GLSL=`
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
uniform float uCoastSkyBlend,uCoastWarm,uCoastStorm,uCoastNight;
uniform vec3 uCoastHorizon,uCoastZenith,uCoastGround,uCoastSolar,uCoastSunTint,uCoastAmbient;
vec3 coastSkyRadiance(vec3 source,vec3 worldDirection,float rough){
 if(uCoastSkyBlend<=.00001)return source;
 vec3 dir=worldDirection;
 float y=dir.y,above=smoothstep(-.26,.075,y),skyY=max(y,0.);
 vec3 sky=mix(uCoastHorizon,uCoastZenith,1.-exp(-skyY*3.1));
 float az=dot(dir.xz,uCoastSolar.xz)*inversesqrt(max(.003,dot(uCoastSolar.xz,uCoastSolar.xz)));
 float glow=smoothstep(.15,.94,az)*exp(-skyY*4.8)*uCoastWarm*(1.-uCoastStorm)*(1.-uCoastNight);
 // Broad atmospheric aureole only. The existing direct sun/moon light still
 // owns concentrated highlights. Do not invent a mirrored second sun.
 sky=mix(sky,uCoastSunTint*.82,glow*.26);
 vec3 road=uCoastGround*vec3(.31,.32,.35)*mix(1.,.43,uCoastNight);
 vec3 wanted=mix(road,sky*.88,above);
 wanted*=1.+(1.-uCoastNight)*(.41+.25*uCoastWarm+.18*uCoastStorm);
 // Coherent broad nighttime bounce from the game's existing ambient
 // palette keeps the chosen car profile legible without restoring the
 // midday sun or introducing a fictitious nearby reflection.
 wanted+=uCoastAmbient*uCoastNight*mix(.34,.55,above);
 // The prefiltered midday map contributes subdued fine structure, not its
 // misplaced sun disk. Limit luminance excursions before bringing them in.
 float sourceY=dot(max(source,vec3(0.)),vec3(.2126,.7152,.0722));
 float atlasRef=mix(.155,.37,above);
 float ratio=clamp(sourceY/atlasRef,.55,1.47);
 float residual=(1.-uCoastStorm*.70)*(1.-uCoastNight*.93)*mix(.29,.12,rough);
 wanted*=mix(1.,ratio,residual);
 // Remove a concentrated source hotspot during transition to cloud/dusk.
 // Exactly neutral during clear noon (early return above).
 float hot=max(1.,sourceY/max(.83,2.8*atlasRef));
 vec3 safeSource=source/mix(1.,hot,uCoastSkyBlend);
 float blend=uCoastSkyBlend*(1.-.21*(1.-uCoastNight)*rough);
 return max(vec3(0.),mix(safeSource,wanted,blend));
}
#endif
`;
function weatherChunk(original){
 const diffuse='return PI * envMapColor.rgb * envMapIntensity;',gloss='return envMapColor.rgb * envMapIntensity;';
 if(!original.includes(diffuse)||!original.includes(gloss))return null;
 return IBL_ADAPT_GLSL+original.replace(diffuse,'return PI * coastSkyRadiance( envMapColor.rgb, worldNormal, 1.0 ) * envMapIntensity;')
  .replace(gloss,'return coastSkyRadiance( envMapColor.rgb, reflectVec, roughness ) * envMapIntensity;');
}
const CHUNK=weatherChunk(T.ShaderChunk.envmap_physical_pars_fragment);
export const exteriorIBLAvailable=!!CHUNK;
export function adaptExteriorShader(shader,uniforms){
 if(!CHUNK||!shader.fragmentShader.includes('#include <envmap_physical_pars_fragment>'))return false;
 Object.assign(shader.uniforms,uniforms);
 shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',CHUNK);return true;
}

export function weatherRoughness(mat,role,base,film,rain){
 // Never edit colour, metalness, IOR, geometry, textures, head/tail emission.
 // Base-layer metallic flakes remain almost unchanged under a thin wet coat.
 const coated=base.coat!==null;
 mat.roughness=role==='paint'?mix(base.rough,Math.max(.065,base.rough*(coated?.95:.83)),film):
  mix(base.rough,Math.min(.45,base.rough+.047),rain);
 if(coated)mat.clearcoatRoughness=role==='paint'?mix(base.coat,Math.max(.065,base.coat*.78),film):mix(base.coat,Math.min(.45,base.coat+.025),rain);
}

// No shared source/traffic/cabin materials are changed. Every installed
// clone is owned here. Scene swaps detach their old materials normally;
// an abandoned clone is still disposed on the following update/reset.
export class ExteriorReflections {
 constructor(){this.uniforms=exteriorWeatherUniforms();this.car=null;this.detail=null;this.bindings=[];this.materials=[];this.weather={film:0,rain:0};}
 reset(){
  for(const b of this.bindings)if(b.node.material===b.material)b.node.material=b.source;
  for(const b of this.materials)b.material.dispose();
  this.bindings.length=this.materials.length=0;this.car=this.detail=null;
 }
 update(car,state,enabled=true){
  if(!enabled||!CHUNK||!car?.isGroup||car.userData?.wheels?.length!==4||!car.visible){if(this.car)this.reset();return;}
  const detail=car.children.find(n=>n.visible&&n.userData?.detailVariant)||null;
  if(this.car!==car||this.detail!==detail){
   this.reset();this.car=car;this.detail=detail;
   const variants=new Map();
   const visit=node=>{
    if(!node.isMesh||!node.visible)return;
    const source=node.material;
    if(!source?.isMeshStandardMaterial||source.transparent||source.transmission>0||source.onBeforeCompile!==T.Material.prototype.onBeforeCompile)return;
    const role=detail?(source.userData?.exteriorRole||source.name):node.name;if(role!=='paint'&&role!=='glass')return;
    // Clone stock MeshStandard/MeshPhysical and retain all source textures.
    // customProgramCacheKey must not vary with uniforms, role or time.
    const key=source.uuid+role;let own=variants.get(key);
    if(!own){
     const material=source.clone();material.onBeforeCompile=s=>adaptExteriorShader(s,this.uniforms);
     material.customProgramCacheKey=()=> 'coastline-player-exterior-ibl-r180-v1';
     own={material,role,base:{rough:source.roughness,coat:source.isMeshPhysicalMaterial&&source.clearcoat>0?source.clearcoatRoughness:null}};
     variants.set(key,own);this.materials.push(own);
    }
    node.material=own.material;this.bindings.push({node,source,material:own.material});
   };
   if(detail)detail.traverseVisible(visit);else for(const node of car.children)visit(node);
  }
  const {film,rain}=updateExteriorWeather(this.uniforms,state,this.weather);
  for(const b of this.materials)weatherRoughness(b.material,b.role,b.base,film,rain);
 }
 dispose(){this.reset();}
}
