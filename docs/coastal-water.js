// Coastline: original shelf-water/shore shaders. Spatial units are metres.
// One small periodic slope atlas, generated on first High use. No network, reflection
// camera, RTT, height displacement, per-frame allocation or change to sea geometry.
import * as T from './vendor/three.module.js';

export function windAtlas(size=128) {
  const n=size, pixels=n*n, dx=new Float32Array(pixels), dz=new Float32Array(pixels);
  const curl=new Float32Array(pixels), envelope=new Float32Array(pixels);
  let seed=0x5c3af7; const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const k=2*Math.PI/n,sx=new Float32Array(n),cx=new Float32Array(n),sz=new Float32Array(n),cz=new Float32Array(n);
  // Integer wave vectors ensure the value and analytic derivatives match on all
  // four boundaries. Predominantly wind-oriented, plus crossing capillary waves.
  for(let j=0;j<25;j++){
    const freq=2+j*.59,angle=j%5===0?1.65+rnd()*.48:-.62+rnd()*1.13;
    const a=Math.round(freq*Math.cos(angle)),b=Math.round(freq*Math.sin(angle)),d=Math.hypot(a,b)||1;
    const p=rnd()*Math.PI*2, q=rnd()*Math.PI*2, amp=.050/(1+.055*j);
    for(let i=0;i<n;i++){sx[i]=Math.sin(i*k*a+p);cx[i]=Math.cos(i*k*a+p);sz[i]=Math.sin(i*k*b+q);cz[i]=Math.cos(i*k*b+q);}
    for(let y=0,h=0;y<n;y++)for(let x=0;x<n;x++,h++){
      const c=cx[x]*cz[y]-sx[x]*sz[y],s=sx[x]*cz[y]+cx[x]*sz[y];
      dx[h]+=a/d*amp*c;dz[h]+=b/d*amp*c;
      curl[h]+=s*(j<9?.145:.037);if(j<7)envelope[h]+=.15*c;
    }
  }
  const pack=x=>Math.round(Math.min(1,Math.max(0,x))*255), data=new Uint8Array(pixels*4);
  for(let i=0;i<pixels;i++){
    const o=i*4; data[o]=pack(.5+dx[i]*1.8);data[o+1]=pack(.5+dz[i]*1.8);
    data[o+2]=pack(.50+curl[i]*.68);data[o+3]=pack(.50+envelope[i]*.65);
  }
  const t=new T.DataTexture(data,n,n,T.RGBAFormat);t.name='Crosswind microfacet slopes / coast v12';
  t.colorSpace=T.NoColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;
  t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
}

const waterVertex=`
varying vec3 wp;
void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}
`;
export const waterFragment=`
varying vec3 wp;
uniform sampler2D uWindAtlas;
uniform float uTime,uDay,uCloud,uRain,uMist;
uniform vec3 uSun,uSolar,uSky,uZenith,uTint;
vec3 safeDir(vec3 v){return v*inversesqrt(max(dot(v,v),1.e-8));}
float p5(float x){float a=x*x;return x*a*a;}
void main(){
 vec2 p=wp.xz; vec3 V=safeDir(cameraPosition-wp);float dist=length(cameraPosition.xz-p);
 // World space, not the travelling plane's UVs: no swimming at tile refills.
 // Two many-metre gravity swells, then wind slopes sampled at separate scales
 // and headings. Hardware trilinear filtering integrates subpixel capillaries.
 float q=dot(p,vec2(.238,.061))+uTime*.91;
 float r=dot(p,vec2(.081,-.184))+uTime*.69;
 vec2 uv0=p*vec2(.019,.027)+vec2(.014,-.005)*uTime;
 vec2 uv1=mat2(.84,.54,-.54,.84)*p*vec2(.063,.081)+vec2(-.018,.009)*uTime;
 vec4 a=texture2D(uWindAtlas,uv0);float nearRipples=1.-smoothstep(42.,115.,dist);
 vec4 b=vec4(.5);
 // The smaller spectrum cannot resolve in the far field. Explicit gradients
 // are computed BEFORE the non-uniform branch so mip selection stays defined.
 vec2 ux=dFdx(uv1),uy=dFdy(uv1);
 if(nearRipples>.001)b=textureGrad(uWindAtlas,uv1,ux,uy);
 float footprint=max(length(dFdx(p)),length(dFdy(p)));
 float waveResolve=1.-smoothstep(2.,10.,footprint);
 vec2 longSlope=(vec2(.046,.012)*cos(q+1.65*a.a)+vec2(.017,-.037)*cos(r+.91*a.b))*waveResolve;
 vec2 crossSlope=(mat2(.84,-.54,.54,.84)*(b.rg-.5))*(.18*nearRipples);
 vec2 slope=(longSlope+(a.rg-.5)*.41+crossSlope)*(.84+.56*uRain+.17*uCloud);
 vec3 N=safeDir(vec3(-slope.x,1.,-slope.y)),R=reflect(-V,N);
 float day=smoothstep(-.12,.17,uSolar.y),sunup=smoothstep(-.023,.07,uSolar.y);
 float mu=clamp(dot(N,V),0.,1.);
 // Water-air dielectric at normal incidence: F0 roughly 0.020.
 float fres=.0204+.9796*p5(1.-mu);
 float reflH=clamp(R.y,0.,1.);
 vec3 sky=mix(uSky,uZenith,smoothstep(0.,.69,reflH));
 // Swells become legible through a directional moving sky, not bright stripes.
 float faced=dot(R.xz,uSolar.xz)*inversesqrt(max(dot(uSolar.xz,uSolar.xz),.003));
 float warmAz=smoothstep(.30,1.,faced)*(1.-smoothstep(.015,.33,reflH))*sunup*(1.-uCloud*.89);
 sky=mix(sky,uTint*1.02,warmAz*.33);
 float storm=smoothstep(.45,.96,uCloud);
 vec3 body=mix(vec3(.011,.072,.084),vec3(.020,.058,.060),storm);
 body*=mix(.065,.75+.25*max(uSolar.y,0.),day);
 body*=.88+.2*a.a+.11*b.b;
 float crest=smoothstep(.56,.87,a.b)*smoothstep(.46,.77,b.b);
 body+=vec3(.010,.028,.025)*day*crest*(.27+.52*uRain);
 vec3 surf=mix(body,sky*(.78+.10*reflH),fres);
 // Finite deliberately filtered slope-distribution surrogate. High cloud
 // cover removes the solar path; moonlight is cooler and much weaker.
 vec3 L=safeDir(uSun), H=safeDir(V+L);
 float ndh=clamp(dot(N,H),0.,1.);
 float rough2=mix(.037,.009,(1.-storm)*(.45+.55*waveResolve));
 float lobe=rough2/(rough2+(1.-ndh*ndh));lobe*=lobe;float reflectance=.0204+.9796*p5(1.-clamp(dot(V,H),0.,1.));
 float transmission=1.-smoothstep(.35,.98,uCloud)*.97;
 surf+=uTint*lobe*reflectance*transmission*(1.8*sunup+.028*(1.-day));
 // Wind-driven breaking crests are sparse and never stark white at night.
 float white=smoothstep(.61,.86,a.b)*smoothstep(.70,.91,b.a)*waveResolve;
 surf=mix(surf,mix(body,uSky,.56),white*(.035+.24*uRain));
 float haze=(1.-exp(-dist*(.00090+.0022*uMist)))*.96;
 // Finish at the atmospheric horizon before the travelling ocean plane ends.
 haze=mix(haze,1.,smoothstep(1550.,2480.,dist));
 surf=mix(surf,uSky,haze);
 gl_FragColor=vec4(max(surf,vec3(0.)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

export const planarWaterFragment=`
varying vec3 wp;
uniform sampler2D uWindAtlas,uPlanarMap;
uniform mat4 uPlanarVP;uniform float uPlanarMix;
uniform float uTime,uDay,uCloud,uRain,uMist;
uniform vec3 uSun,uSolar,uSky,uZenith,uTint;
vec3 safeDir(vec3 v){return v*inversesqrt(max(dot(v,v),1.e-8));}
float p5(float x){float a=x*x;return x*a*a;}
void main(){
 vec2 p=wp.xz; vec3 V=safeDir(cameraPosition-wp);float dist=length(cameraPosition.xz-p);
 // World space, not the travelling plane's UVs: no swimming at tile refills.
 // Two many-metre gravity swells, then wind slopes sampled at separate scales
 // and headings. Hardware trilinear filtering integrates subpixel capillaries.
 float q=dot(p,vec2(.238,.061))+uTime*.91;
 float r=dot(p,vec2(.081,-.184))+uTime*.69;
 vec2 uv0=p*vec2(.019,.027)+vec2(.014,-.005)*uTime;
 vec2 uv1=mat2(.84,.54,-.54,.84)*p*vec2(.063,.081)+vec2(-.018,.009)*uTime;
 vec4 a=texture2D(uWindAtlas,uv0);float nearRipples=1.-smoothstep(42.,115.,dist);
 vec4 b=vec4(.5);
 // The smaller spectrum cannot resolve in the far field. Explicit gradients
 // are computed BEFORE the non-uniform branch so mip selection stays defined.
 vec2 ux=dFdx(uv1),uy=dFdy(uv1);
 if(nearRipples>.001)b=textureGrad(uWindAtlas,uv1,ux,uy);
 float footprint=max(length(dFdx(p)),length(dFdy(p)));
 float waveResolve=1.-smoothstep(2.,10.,footprint);
 vec2 longSlope=(vec2(.046,.012)*cos(q+1.65*a.a)+vec2(.017,-.037)*cos(r+.91*a.b))*waveResolve;
 vec2 crossSlope=(mat2(.84,-.54,.54,.84)*(b.rg-.5))*(.18*nearRipples);
 vec2 slope=(longSlope+(a.rg-.5)*.41+crossSlope)*(.84+.56*uRain+.17*uCloud);
 vec3 N=safeDir(vec3(-slope.x,1.,-slope.y)),R=reflect(-V,N);
 float day=smoothstep(-.12,.17,uSolar.y),sunup=smoothstep(-.023,.07,uSolar.y);
 float mu=clamp(dot(N,V),0.,1.);
 // Water-air dielectric at normal incidence: F0 roughly 0.020.
 float fres=.0204+.9796*p5(1.-mu);
 float reflH=clamp(R.y,0.,1.);
 vec3 sky=mix(uSky,uZenith,smoothstep(0.,.69,reflH));
 // Swells become legible through a directional moving sky, not bright stripes.
 float faced=dot(R.xz,uSolar.xz)*inversesqrt(max(dot(uSolar.xz,uSolar.xz),.003));
 float warmAz=smoothstep(.30,1.,faced)*(1.-smoothstep(.015,.33,reflH))*sunup*(1.-uCloud*.89);
 sky=mix(sky,uTint*1.02,warmAz*.33);
 // Optional actual geometry capture, not a skybox substitute. Keep the
 // original analytic sky for transparent/uncaptured parts of the mirror.
 if(uPlanarMix>.001){
  // Mirror camera projection of a bounded reflected-ray proxy. A flat normal
  // preserves the original projected position. This color-only capture has
  // no scene depth: the proxy is approximate, not traced ray intersections.
  vec3 flatRay=reflect(-V,vec3(0.,1.,0.));
  vec3 roughRay=safeDir(mix(flatRay,R,.42+.25*waveResolve));
  float reach=clamp(8.+.34*dist,8.,38.);
  vec4 clip=uPlanarVP*vec4(wp+roughRay*reach,1.);
  vec2 ru=clip.xy/max(clip.w,.001)*.5+.5;
  vec2 dx=dFdx(ru),dy=dFdy(ru);
  float edge=smoothstep(.005,.034,min(min(ru.x,ru.y),min(1.-ru.x,1.-ru.y)))*step(.001,clip.w);
  vec4 hit=textureGrad(uPlanarMap,clamp(ru,vec2(0.),vec2(1.)),dx,dy);
  sky=mix(sky,hit.rgb/max(.10,hit.a),hit.a*edge*uPlanarMix*(1.-uCloud*.18));
 }
 float storm=smoothstep(.45,.96,uCloud);
 vec3 body=mix(vec3(.011,.072,.084),vec3(.020,.058,.060),storm);
 body*=mix(.065,.75+.25*max(uSolar.y,0.),day);
 body*=.88+.2*a.a+.11*b.b;
 float crest=smoothstep(.56,.87,a.b)*smoothstep(.46,.77,b.b);
 body+=vec3(.010,.028,.025)*day*crest*(.27+.52*uRain);
 vec3 surf=mix(body,sky*(.78+.10*reflH),fres);
 // Finite deliberately filtered slope-distribution surrogate. High cloud
 // cover removes the solar path; moonlight is cooler and much weaker.
 vec3 L=safeDir(uSun), H=safeDir(V+L);
 float ndh=clamp(dot(N,H),0.,1.);
 float rough2=mix(.037,.009,(1.-storm)*(.45+.55*waveResolve));
 float lobe=rough2/(rough2+(1.-ndh*ndh));lobe*=lobe;float reflectance=.0204+.9796*p5(1.-clamp(dot(V,H),0.,1.));
 float transmission=1.-smoothstep(.35,.98,uCloud)*.97;
 surf+=uTint*lobe*reflectance*transmission*(1.8*sunup+.028*(1.-day));
 // Wind-driven breaking crests are sparse and never stark white at night.
 float white=smoothstep(.61,.86,a.b)*smoothstep(.70,.91,b.a)*waveResolve;
 surf=mix(surf,mix(body,uSky,.56),white*(.035+.24*uRain));
 float haze=(1.-exp(-dist*(.00090+.0022*uMist)))*.96;
 // Finish at the atmospheric horizon before the travelling ocean plane ends.
 haze=mix(haze,1.,smoothstep(1550.,2480.,dist));
 surf=mix(surf,uSky,haze);
 gl_FragColor=vec4(max(surf,vec3(0.)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export function setPlanarWater(water,enabled){
 const next=enabled?planarWaterFragment:waterFragment;if(!water||water.fragmentShader===next)return;water.fragmentShader=next;water.needsUpdate=true;
}

export const surfFragment=`
uniform sampler2D uWindAtlas;uniform float uTime,uDay,uRain,uCloud,uMist;uniform vec3 uSky,uSolar,uTint;varying vec2 fUV;varying vec3 fW,fBed;
void main(){
 vec2 p=fW.xz;float x=clamp(fUV.x,0.,1.);
 vec4 t=texture2D(uWindAtlas,p*vec2(.092,.054)+vec2(.013,.003)*uTime);
 vec4 detail=texture2D(uWindAtlas,p*vec2(.43,.21)+vec2(.014,-.012)*uTime);
 // Advancing/receding wash, perforated by advected cells. No unbroken
 // outlined coastline. x=0 is dry-side, x=1 is offshore on the real strip.
 float pulse=.5+.5*sin(p.y*.039+uTime*.78+3.5*t.a);
 float front=.23+.39*pulse+.16*(t.b-.5);
 float offset=x-front;
 float crest=exp(-offset*offset*113.);
 float tail=exp(-abs(offset+.18)*6.)*.46;
 float pores=smoothstep(.29,.68,.65*detail.b+.35*t.a);
 float envelope=smoothstep(.00,.105,x)*(1.-smoothstep(.77,.99,x));
 float range=1.-smoothstep(105.,345.,length(cameraPosition-fW));
 float alpha=envelope*range*clamp((crest*.78+tail)*(.12+.88*pores)*(.81+.14*uRain),0.,.93);
 // Foam scatters skylight at night; it should not draw a white emissive line.
 float foamDay=smoothstep(-.11,.19,uSolar.y);
 float foamWarm=(1.-smoothstep(.22,.70,uSolar.y))*foamDay*(1.-.84*uCloud);
 vec3 foamDiffuse=vec3(.62,.72,.70)*uDay*mix(.28,1.,foamDay);
 foamDiffuse=mix(foamDiffuse,foamDiffuse*clamp(uTint*1.16,vec3(.32),vec3(1.2)),foamWarm*.53);
 vec3 foam=mix(uSky,foamDiffuse,.50);
 // Sunlight focused over the actually shallow coastal shelf. This one-pass
 // overlaid surrogate does not claim traced optical rays or transparent
 // underwater geometry. Preserve existing wash where scattered light fades.
 float depth=max(0.,fUV.y);
 float footprint=max(length(dFdx(p)),length(dFdy(p)));
 float focusRange=1.-smoothstep(.17,.51,footprint);
 float clear=(1.-smoothstep(.17,.72,uCloud))*(1.-smoothstep(.06,.44,uRain))*(1.-smoothstep(.15,.66,uMist));
 float sunlight=smoothstep(.10,.48,uSolar.y)*clear;
 float shelf=smoothstep(.045,.20,depth)*(1.-smoothstep(.58,1.65,depth))*smoothstep(.05,.19,x)*(1.-smoothstep(.68,.98,x));
 float strength=focusRange*shelf*sunlight*(1.-smoothstep(62.,115.,length(cameraPosition-fW)));
 if(strength>.001){
   // Refracted directional ray shifts the projected cell pattern with
   // actual seabed depth; no new sampler/noise buffer, no deep-sea pattern.
   vec3 refracted=refract(-uSolar,vec3(0.,1.,0.),.7501875);
   vec2 q=(p+depth*refracted.xz/max(.25,-refracted.y))*vec2(3.6,4.2);
   float a=abs(sin(q.x+.68*sin(q.y*1.12+uTime*.82)+2.3*t.a+uTime*.50));
   float b=abs(sin(q.y-.87*sin(q.x*.83-uTime*.61)+2.4*detail.b-uTime*.38));
   float beams=pow(1.-min(a,b),5.);
   float junction=pow((1.-a)*(1.-b),2.);
   float ca=clamp((beams*.11+junction*.045)*strength,0.,.145);
   vec3 light=mix(vec3(.33,.58,.43),uTint*.50,.30);
   float total=alpha+ca*(1.-alpha);
   foam=(foam*alpha+light*ca*(1.-alpha))/max(.0001,total);
   alpha=total;
 }
 // Approximate light transmission from the actual terrain-colored shelf.
 // Bottom reflection diminishes at grazing angles, in weather, and with depth.
 float eyeD=max(length(cameraPosition-fW),.001);
 float mu=clamp((cameraPosition.y-fW.y)/eyeD,0.,1.);
 float edge=1.-mu,edge2=edge*edge;
 float F=.0204+.9796*edge2*edge2*edge;
 float daylight=smoothstep(-.09,.19,uSolar.y);
 float visibleShelf=smoothstep(.025,.16,depth)*(1.-smoothstep(.77,1.75,depth))*
   smoothstep(.035,.17,x)*(1.-smoothstep(.68,.98,x));
 float shallowAlpha=visibleShelf*daylight*(1.-F)*(1.-.78*uRain)*(1.-.48*uMist)*
   (1.-smoothstep(48.,106.,eyeD))*.42;
 if(shallowAlpha>.001){
   float optical=depth/(.38+.62*mu);
   vec3 transmission=exp(-optical*vec3(1.18,.56,.30));
   vec3 illumination=(uSky*.33+uTint*(.29+.25*max(0.,uSolar.y))*(1.-.80*uCloud))*daylight;
   vec3 waterScatter=mix(vec3(.022,.105,.117),vec3(.036,.083,.079),uCloud)*daylight;
   vec3 shelfColor=max(fBed,vec3(0.))*illumination*transmission+waterScatter*(1.-transmission);
   float total=alpha+shallowAlpha*(1.-alpha);
   // Wash stays in front. No new texture read or underwater render pass.
   foam=(foam*alpha+shelfColor*shallowAlpha*(1.-alpha))/max(.0001,total);
   alpha=total;
 }
 gl_FragColor=vec4(foam,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

export function createCoastalWater(road) {
  const source={value:null};
  const u={uWindAtlas:source,uPlanarMap:{value:null},uPlanarVP:{value:new T.Matrix4()},uPlanarMix:{value:0},uTime:{value:0},uDay:{value:1},uSun:{value:new T.Vector3(-.65,.67,-.36).normalize()},uSky:{value:new T.Color(0xa0b8be)},
    uCloud:road.uRoadCloud,uRain:road.uRoadRain,uMist:road.uRoadMist,uSolar:road.uRoadSunDir,uZenith:road.uRoadSkyZenith,uTint:road.uRoadSkySun};
  const water=new T.ShaderMaterial({uniforms:u,vertexShader:waterVertex,fragmentShader:waterFragment});
  water.name='Continental shelf / directional ocean';
  const surf=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,vertexColors:true,uniforms:{uWindAtlas:source,uTime:u.uTime,uDay:u.uDay,uRain:u.uRain,uSky:u.uSky,uSolar:u.uSolar,uCloud:u.uCloud,uMist:u.uMist,uTint:u.uTint},vertexShader:`
    varying vec2 fUV;varying vec3 fW,fBed;void main(){fUV=uv;fBed=color;fW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(fW,1.);}`,fragmentShader:surfFragment});
  surf.name='Rock shelf surf';
  // Coplanar shore wash (front/back have identical output), so one pass.
  surf.forceSinglePass=true;
  water.addEventListener('dispose',()=>{if(source.value){source.value.dispose();source.value=null;}});
  return {water,surf};
}
export function readyWater(water,high){
  const slot=water.uniforms.uWindAtlas;
  if(high&&!slot.value)slot.value=windAtlas();
}
