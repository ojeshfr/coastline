/* A bounded camera/sun response for the existing prelit orthographic leaf
   cards, NOT a physical leaf BSDF/true subsurface scattering. No new
   texture sample, normal map, draw, shadow material or alpha change.
   The subtle color-pass wind shifts the crossed cards as a coherent rooted
   canopy sheet, not simulated individual leaves. */
import * as T from './vendor/three.module.js';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const rgbValid=c=>!!c&&Number.isFinite(c.r+c.g+c.b)&&c.r>=0&&c.g>=0&&c.b>=0;
export function createLeafResponse(){
 return {
  uCoastLeafSunDirection:{value:new T.Vector3(0,1,0)},
  uCoastLeafWind:{value:new T.Vector4(.952424,.304776,0,0)},
  uCoastLeafBounce:{value:new T.Color(0,0,0)},
  uCoastLeafTransmission:{value:new T.Color(0,0,0)},
  uCoastValleyHaze:{value:new T.Vector4(0,0,0,0)},
  uCoastValleyHorizon:{value:new T.Color(.62,.72,.76)},
  uCoastValleySun:{value:new T.Color(1,.95,.84)},
  uCoastLeafSnow:{value:0}
 };
}
export function updateLeafResponse(u,sun,hemi,phase,direction,valley=null){
 const dir=u.uCoastLeafSunDirection.value,bounce=u.uCoastLeafBounce.value,transmit=u.uCoastLeafTransmission.value;
 bounce.setRGB(0,0,0);transmit.setRGB(0,0,0);
 if(u.uCoastValleyHaze){
  if(valley&&Number.isFinite(valley.mist+valley.cloud)){
   const elev=.87*Math.sin((phase-.25)*Math.PI*2),day=smooth(-.10,.16,elev);
   u.uCoastValleyHaze.value.set(clamp(valley.mist),clamp(valley.cloud),day,1);
   if(valley.horizon?.isColor)u.uCoastValleyHorizon.value.copy(valley.horizon);
   if(valley.sun?.isColor)u.uCoastValleySun.value.copy(valley.sun);
  }else u.uCoastValleyHaze.value.set(0,0,0,0);
 }
 if(!sun||!hemi||!rgbValid(sun.color)||!rgbValid(hemi.color)||!rgbValid(hemi.groundColor)||!Number.isFinite(sun.intensity+hemi.intensity+phase)||
 !direction||!Number.isFinite(direction.x+direction.y+direction.z)||direction.x*direction.x+direction.y*direction.y+direction.z*direction.z<1e-8)return;
 dir.copy(direction).normalize();
 // Keep the existing phase-based sky's moon proxy from illuminating
 // nighttime leaves as if direct sunlight passed through them.
 const elevation=.87*Math.sin((phase-.25)*Math.PI*2),day=smooth(-.025,.10,elevation);
 if(day<=0)return;
 const direct=clamp(sun.intensity/2.68)*day,skyEnergy=clamp(hemi.intensity/1.58,0,1.2);
 // Relative correction for light scattered inside leaf cards that were
 // baked under neutral illumination. The existing canopy tint still
 // provides the scene's diffuse average, including weather and dusk.
 const fill=clamp((.065+.155*skyEnergy)*(.91+.09*(1-direct))*day,0,.24);
 const hr=.68*hemi.color.r+.32*hemi.groundColor.r,hg=.68*hemi.color.g+.32*hemi.groundColor.g,hb=.68*hemi.color.b+.32*hemi.groundColor.b;
 const hl=Math.max(.08,.2126*hr+.7152*hg+.0722*hb),sl=Math.max(.08,.2126*sun.color.r+.7152*sun.color.g+.0722*sun.color.b);
 bounce.setRGB(clamp(fill*.80*clamp(hr/hl,.68,1.24),0,.23),clamp(fill*1.02*clamp(hg/hl,.68,1.24),0,.26),clamp(fill*.72*clamp(hb/hl,.68,1.24),0,.20));
 // Green/yellow-biased transmission, chromatically attenuated by the
 // actual sun spectrum & intensity. Strongest looking toward the sun
 // through the canopy; no emissive tint and no additional light source.
 transmit.setRGB(clamp(direct*.34*clamp(sun.color.r/sl,.50,1.30),0,.45),clamp(direct*.58*clamp(sun.color.g/sl,.50,1.30),0,.62),clamp(direct*.16*clamp(sun.color.b/sl,.45,1.30),0,.25));
}
// CPU reference mirrors the tiny fragment expression for asset diagnostics.
export function leafMask(rgb,alpha){
 const [r,g,b]=rgb,den=Math.max(.012,r,g,b);
 const leaf=smooth(.015,.19,(g-.65*r-.35*b)/den)*smooth(-.16,.035,(g-r)/den);
 const shade=.48+.52*(1-smooth(.035,.16,.2126*r+.7152*g+.0722*b));
 const edge=.40+.60*smooth(.43,.82,alpha);
 return leaf*shade*edge;
}
export function leafGain(rgb,alpha,back,u){
 const t=clamp(back)**2,m=leafMask(rgb,alpha),a=u.uCoastLeafBounce.value,b=u.uCoastLeafTransmission.value;
 return [1+m*(a.r+t*b.r),1+m*(a.g+t*b.g),1+m*(a.b+t*b.b)];
}
export const LEAF_WIND_MAX_LOCAL=.036, LEAF_WIND_MAX_WORLD=.12;
const WIND_RATE=1.38, WIND_TAU=Math.PI*2;
const DEFAULT_WIND=[.012,.0038];
// Existing world elapsed is the only clock. Integral harmonics of one wrapped
// phase stay smooth across the wrap even after long drives. Paused updates
// (dt=0) retain the same phase and gust strength; accessibility disables
// displacement immediately. No wall clock or per-instance animation work.
export function updateLeafWind(u,elapsed,dt,weather={},reducedMotion=false){
 const v=u.uCoastLeafWind.value,seconds=Number.isFinite(dt)?clamp(dt,0,.12):0;
 if(reducedMotion){v.w=0;return;}
 if(seconds<=0||!Number.isFinite(elapsed))return;
 const wind=Array.isArray(weather.wind)&&weather.wind.length>=2&&Number.isFinite(weather.wind[0])&&Number.isFinite(weather.wind[1])?weather.wind:DEFAULT_WIND;
 const speed=Math.hypot(wind[0],wind[1]);
 const direction=speed>1e-6?wind:DEFAULT_WIND,len=Math.hypot(direction[0],direction[1]);
 v.x=direction[0]/len;v.y=direction[1]/len;
 v.z=((elapsed*WIND_RATE)%WIND_TAU+WIND_TAU)%WIND_TAU;
 const rain=Number.isFinite(weather.rain)?clamp(weather.rain):0,cloud=Number.isFinite(weather.cloudCover)?clamp(weather.cloudCover):0;
 const target=clamp(.30+.48*rain+.10*cloud+.10*clamp(speed/.02));
 v.w=clamp(v.w+(target-v.w)*(1-Math.exp(-3*seconds)));
}
// CPU reference for the existing uniform, upright equal-width crossed cards.
// Angled slots use their own instance axes but share one world-facing sway.
export function leafWindDisplacement(x,z,y,width,angle,wind){
 if(![x,z,y,width,angle,wind?.x,wind?.y,wind?.z,wind?.w].every(Number.isFinite)||width<=0||y<=0||wind.w<=0)return [0,0];
 const phase=x*.10+z*.066;
 const wave=.72*Math.sin(wind.z+phase)+.28*Math.sin(2*wind.z+phase*1.618+.8);
 const worldShift=Math.min(LEAF_WIND_MAX_LOCAL*width,LEAF_WIND_MAX_WORLD)*clamp(wind.w)*wave*clamp(y)**2;
 const dx=wind.x*worldShift,dz=wind.y*worldShift,c=Math.cos(angle),n=Math.sin(angle);
 return [(dx*c-dz*n)/width,(dx*n+dz*c)/width];
}

export function installLeafResponse(material,u){
 material.customProgramCacheKey=()=> 'coast-orthoview-leaf-response-v3-rooted-wind';
 material.onBeforeCompile=s=>{
  Object.assign(s.uniforms,u);
  s.vertexShader='uniform vec3 uCoastLeafSunDirection; uniform vec4 uCoastLeafWind; varying float vCoastLeafBack,vCoastLeafY; varying vec3 vCoastValleyWorld;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   #ifdef USE_INSTANCING
    // The three local y=0..1 crossed cards share the same instance anchor and
    // world-projected displacement. Roots remain identical to depth cards;
    // the canopy travels no more than 3.6% local width / 12cm world distance.
    if(uCoastLeafWind.w>.0001&&transformed.y>0.){
     vec3 leafAnchor=(modelMatrix*instanceMatrix[3]).xyz;
     vec3 leafAxisX=mat3(modelMatrix)*instanceMatrix[0].xyz;
     vec3 leafAxisZ=mat3(modelMatrix)*instanceMatrix[2].xyz;
     float leafWidth=min(length(leafAxisX),length(leafAxisZ));
     float leafSpatialPhase=dot(leafAnchor.xz,vec2(.10,.066));
     float leafWave=.72*sin(uCoastLeafWind.z+leafSpatialPhase)+.28*sin(2.*uCoastLeafWind.z+leafSpatialPhase*1.618+.8);
     float leafTip=clamp(transformed.y,0.,1.);
     float leafShift=min(.036*leafWidth,.12)*uCoastLeafWind.w*leafWave*leafTip*leafTip;
     vec3 leafWorldShift=leafShift*vec3(uCoastLeafWind.x,0.,uCoastLeafWind.y);
     transformed.x+=dot(leafWorldShift,leafAxisX)/max(dot(leafAxisX,leafAxisX),.000001);
     transformed.z+=dot(leafWorldShift,leafAxisZ)/max(dot(leafAxisZ,leafAxisZ),.000001);
    }
   #endif
  `);
  s.vertexShader=s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
   vec4 coastValleyLocal=vec4(transformed,1.);
   #ifdef USE_INSTANCING
    coastValleyLocal=instanceMatrix*coastValleyLocal;
   #endif
   vCoastValleyWorld=(modelMatrix*coastValleyLocal).xyz;
   vCoastLeafY=clamp(position.y,0.,1.);
   vec3 coastEye=-mvPosition.xyz;
   coastEye*=inversesqrt(max(dot(coastEye,coastEye),.000001));
   vec3 coastSunView=mat3(viewMatrix)*uCoastLeafSunDirection;
   float coastLeafForward=clamp(-dot(coastEye,coastSunView),0.,1.);
   vCoastLeafBack=coastLeafForward*coastLeafForward;
   // The selected near olive's original card still casts its ordinary depth
   // shadow. Only the color program clips that card with its negative pigment.
   #ifdef USE_INSTANCING_COLOR
    if(instanceColor.r<0.)gl_Position=vec4(2.,2.,2.,1.);
   #endif
  `);
  s.fragmentShader='uniform vec3 uCoastLeafBounce,uCoastLeafTransmission,uCoastValleyHorizon,uCoastValleySun,uCoastLeafSunDirection; uniform vec4 uCoastValleyHaze; uniform float uCoastLeafSnow; varying float vCoastLeafBack,vCoastLeafY; varying vec3 vCoastValleyWorld;\n'+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
   #ifdef USE_MAP
    // The original sampledDiffuseColor is from the existing map_fragment.
    // Relative green-dominance isolates foliage in the actual photographed
    // view; desaturated bark/roots receive little or no correction.
    vec3 coastLeafRGB=max(sampledDiffuseColor.rgb,vec3(0.0));
    float coastLeafInv=1./max(.012,max(coastLeafRGB.r,max(coastLeafRGB.g,coastLeafRGB.b)));
    float coastLeafMask=smoothstep(.015,.19,(coastLeafRGB.g-.65*coastLeafRGB.r-.35*coastLeafRGB.b)*coastLeafInv)*
       smoothstep(-.16,.035,(coastLeafRGB.g-coastLeafRGB.r)*coastLeafInv);
    float coastLeafShade=.48+.52*(1.-smoothstep(.035,.16,dot(coastLeafRGB,vec3(.2126,.7152,.0722))));
    float coastLeafEdge=.40+.60*smoothstep(.43,.82,sampledDiffuseColor.a);
    diffuseColor.rgb*=vec3(1.0)+coastLeafMask*coastLeafShade*coastLeafEdge*
        (uCoastLeafBounce+vCoastLeafBack*uCoastLeafTransmission);
    if(uCoastLeafSnow>.001){
     float snL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(snL)*vec3(.86,.89,.92),uCoastLeafSnow*.76);
     float snNeedle=smoothstep(.014,.065,snL);
     float snBough=.5+.5*sin(vCoastValleyWorld.x*1.35+vCoastValleyWorld.y*2.1+vCoastValleyWorld.z*1.05);
     float snClump=.5+.5*cos(vCoastValleyWorld.x*.47-vCoastValleyWorld.z*.63+vCoastValleyWorld.y*.9);
     float snCanopy=smoothstep(.16,.72,vCoastLeafY)*(.55+.45*snClump);
     float snCap=clamp((snCanopy*.82+smoothstep(.52,.92,vCoastLeafY)*.35)*snNeedle*(.58+.42*snBough)*smoothstep(.43,.78,sampledDiffuseColor.a)*uCoastLeafSnow,0.,.86);
     diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.56,.59,.64),vec3(.68,.71,.75),snBough),snCap);
    }
   #endif
  `);
  s.fragmentShader=s.fragmentShader.replace('#include <tonemapping_fragment>',`
   if(uCoastValleyHaze.w>.5){
    float cvU=mod(-vCoastValleyWorld.z/192.,18.);
    if(cvU>8.90&&cvU<12.22){
     float cvW=smoothstep(8.90,9.65,cvU)*(1.-smoothstep(11.68,12.22,cvU));
     vec3 cvRay=vCoastValleyWorld-cameraPosition;float cvD=length(cvRay);
     if(cvD>30.){
      float cvFade=smoothstep(30.,190.,cvD)*cvW;
      float cvAmt=clamp((.12+.22*uCoastValleyHaze.x)*cvFade,0.,.32);
      vec3 cvMist=mix(uCoastValleyHorizon,uCoastValleyHorizon*vec3(.82,.94,.91),.62);
      float cvFwd=pow(max(dot(cvRay/cvD,uCoastLeafSunDirection),0.),6.)*(1.-.72*uCoastValleyHaze.y)*uCoastValleyHaze.z;
      cvMist+=uCoastValleySun*cvFwd*.15;
      gl_FragColor.rgb=mix(gl_FragColor.rgb,cvMist,cvAmt);
     }
    }
   }
   #include <tonemapping_fragment>
  `);
 };
}
