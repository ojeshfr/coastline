// Coastline: original shelf-water/shore shaders. Spatial units are metres.
// One small periodic slope atlas, generated on first High use. No network, reflection
// camera, RTT, height displacement, per-frame allocation or change to sea geometry.
import * as T from './vendor/three.module.js';

export function windAtlas(size=128) {
  const n=size, pixels=n*n, dx=new Float32Array(pixels), dz=new Float32Array(pixels);
  const curl=new Float32Array(pixels), envelope=new Float32Array(pixels);
  let seed=0x5c3af7; const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const k=2*Math.PI/n,sx=new Float32Array(n),cx=new Float32Array(n),sz=new Float32Array(n),cz=new Float32Array(n);
  // Integer wave vectors preserve seamless slopes. Crossed wind sea:
  // retain a preferred wind direction but distribute energy among swell,
  // crossing gravity waves and shorter chop instead of one striped train.
  for(let j=0;j<28;j++){
    const freq=3+j*.67,branch=j%4;
    const angle=branch===0?1.15+(rnd()-.5)*1.10:branch===2?-.98+(rnd()-.5)*1.05:-.18+(rnd()-.5)*1.36;
    const a=Math.round(freq*Math.cos(angle)),b=Math.round(freq*Math.sin(angle)),d=Math.hypot(a,b)||1;
    const p=rnd()*Math.PI*2, q=rnd()*Math.PI*2, amp=.045/(1+.042*j);
    for(let i=0;i<n;i++){sx[i]=Math.sin(i*k*a+p);cx[i]=Math.cos(i*k*a+p);sz[i]=Math.sin(i*k*b+q);cz[i]=Math.cos(i*k*b+q);}
    for(let y=0,h=0;y<n;y++)for(let x=0;x<n;x++,h++){
      const c=cx[x]*cz[y]-sx[x]*sz[y],s=sx[x]*cz[y]+cx[x]*sz[y];
      dx[h]+=a/d*amp*c;dz[h]+=b/d*amp*c;
      curl[h]+=s*(j<9?.123:.051);if(j<8)envelope[h]+=.118*c;
    }
  }
  const pack=x=>Math.round(Math.min(1,Math.max(0,x))*255), data=new Uint8Array(pixels*4);
  for(let i=0;i<pixels;i++){
    const o=i*4; data[o]=pack(.5+dx[i]*1.8);data[o+1]=pack(.5+dz[i]*1.8);
    data[o+2]=pack(.50+curl[i]*.68);data[o+3]=pack(.50+envelope[i]*.65);
  }
  const t=new T.DataTexture(data,n,n,T.RGBAFormat);t.name='Crossed marine swell and chop / coast';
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
uniform float uTime,uDay,uCloud,uRain,uMist,uMarineDensity;
uniform vec3 uSun,uSolar,uSky,uZenith,uTint;
vec3 safeDir(vec3 v){return v*inversesqrt(max(dot(v,v),1.e-8));}
float p5(float x){float a=x*x;return x*a*a;}
void main(){
 vec2 p=wp.xz; vec3 V=safeDir(cameraPosition-wp);float dist=length(cameraPosition.xz-p);
 // World space, not the travelling plane's UVs: no swimming at tile refills.
 // Two low-amplitude gravity swells underneath the crossed texture field.
 // Metre-scale chop has its own travel and heading; both reads still use
 // the existing 128px periodic slope atlas and hardware mip filtering.
 float q=dot(p,vec2(.217,.084))-uTime*.79;
 float r=dot(p,vec2(.119,-.211))+uTime*.83;
 vec2 uv0=mat2(.94,.342,-.342,.94)*p*vec2(.029,.033)+vec2(-.020,-.008)*uTime;
 vec2 uv1=mat2(.45,.893,-.893,.45)*p*vec2(.091,.106)+vec2(.025,-.014)*uTime;
 vec4 a=texture2D(uWindAtlas,uv0);float nearRipples=1.-smoothstep(42.,115.,dist);
 vec4 b=vec4(.5);
 // The smaller spectrum cannot resolve in the far field. Explicit gradients
 // are computed BEFORE the non-uniform branch so mip selection stays defined.
 vec2 ux=dFdx(uv1),uy=dFdy(uv1);
 if(nearRipples>.001)b=textureGrad(uWindAtlas,uv1,ux,uy);
 float footprint=max(length(dFdx(p)),length(dFdy(p)));
 float waveResolve=1.-smoothstep(2.,10.,footprint);
 vec2 longSlope=(vec2(.023,.009)*cos(q+2.7*a.a-1.1*a.b)+vec2(.012,-.021)*cos(r+1.5*a.b+.8*a.a))*waveResolve;
 vec2 broadSlope=(mat2(.94,-.342,.342,.94)*(a.rg-.5))*.31;
 vec2 crossSlope=(mat2(.45,-.893,.893,.45)*(b.rg-.5))*(.30*nearRipples);
 vec2 slope=(longSlope+broadSlope+crossSlope)*(.80+.51*uRain+.16*uCloud);
 vec3 N=safeDir(vec3(-slope.x,1.,-slope.y)),R=reflect(-V,N);
 float day=smoothstep(-.12,.17,uSolar.y),sunup=smoothstep(-.023,.07,uSolar.y);
 float mu=clamp(dot(N,V),0.,1.);
 // Water-air dielectric at normal incidence: F0 roughly 0.020.
 // Unresolved microfacets are averaged toward the mean horizontal
 // surface. Near water keeps directional reflections; broad distant
 // grazing bands cannot jump abruptly between dark and white.
 float filteredMu=mix(mu,clamp(V.y,0.,1.),.18+.21*(1.-nearRipples)+.12*(1.-waveResolve));
 float fres=.0204+.9796*p5(1.-filteredMu);
 float reflH=clamp(R.y,0.,1.);
 float filteredH=mix(reflH,clamp(V.y,0.,1.),.12+.22*(1.-nearRipples));
 vec3 sky=mix(uSky,uZenith,smoothstep(0.,.73,filteredH));
 // Swells become legible through a directional moving sky, not bright stripes.
 float faced=dot(R.xz,uSolar.xz)*inversesqrt(max(dot(uSolar.xz,uSolar.xz),.003));
 float warmAz=smoothstep(.30,1.,faced)*(1.-smoothstep(.015,.33,reflH))*sunup*(1.-uCloud*.89);
 sky=mix(sky,uTint*1.02,warmAz*.33);
 float storm=smoothstep(.45,.96,uCloud);
 vec3 body=mix(vec3(.011,.072,.084),vec3(.020,.058,.060),storm);
 float openDay=smoothstep(.19,.52,uSolar.y)*(1.-storm)*(1.-uRain);
 body=mix(body,vec3(.009,.104,.114),openDay*.70);
 body*=mix(.065,.75+.25*max(uSolar.y,0.),day);
 body*=.92+.12*a.a+.10*b.b;
 float crest=smoothstep(.60,.90,a.b)*smoothstep(.52,.82,b.b);
 body+=vec3(.007,.016,.014)*day*crest*(.22+.50*uRain);
 vec3 surf=mix(body,sky*(.76+.12*filteredH),fres);
 // Finite deliberately filtered slope-distribution surrogate. High cloud
 // cover removes the solar path; moonlight is cooler and much weaker.
 vec3 L=safeDir(uSun), H=safeDir(V+L);
 float ndh=clamp(dot(N,H),0.,1.);
 float rough2=mix(.035,.0075,(1.-storm)*(.39+.61*waveResolve));
 float lobe=rough2/(rough2+(1.-ndh*ndh));lobe*=lobe;float reflectance=.0204+.9796*p5(1.-clamp(dot(V,H),0.,1.));
 float transmission=1.-smoothstep(.35,.98,uCloud)*.97;
 surf+=uTint*lobe*reflectance*transmission*(1.45*sunup+.026*(1.-day));
 // Wind-driven breaking crests are sparse and never stark white at night.
 float white=smoothstep(.67,.92,a.b)*smoothstep(.72,.94,b.a)*waveResolve*nearRipples;
 surf=mix(surf,mix(body,uSky,.44),white*(.022+.18*uRain));
 // The shared scene fog controller analytically integrates the shallow
 // marine density from current eye altitude to the flat ocean once per
 // frame. The fallback negative value preserves the original clear path.
 float density=uMarineDensity>0.?uMarineDensity:(.00090+.0022*uMist);
 float haze=(1.-exp(-dist*density))*.96;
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
uniform float uTime,uDay,uCloud,uRain,uMist,uMarineDensity;
uniform vec3 uSun,uSolar,uSky,uZenith,uTint;
vec3 safeDir(vec3 v){return v*inversesqrt(max(dot(v,v),1.e-8));}
float p5(float x){float a=x*x;return x*a*a;}
void main(){
 vec2 p=wp.xz; vec3 V=safeDir(cameraPosition-wp);float dist=length(cameraPosition.xz-p);
 // World space, not the travelling plane's UVs: no swimming at tile refills.
 // Two low-amplitude gravity swells underneath the crossed texture field.
 // Metre-scale chop has its own travel and heading; both reads still use
 // the existing 128px periodic slope atlas and hardware mip filtering.
 float q=dot(p,vec2(.217,.084))-uTime*.79;
 float r=dot(p,vec2(.119,-.211))+uTime*.83;
 vec2 uv0=mat2(.94,.342,-.342,.94)*p*vec2(.029,.033)+vec2(-.020,-.008)*uTime;
 vec2 uv1=mat2(.45,.893,-.893,.45)*p*vec2(.091,.106)+vec2(.025,-.014)*uTime;
 vec4 a=texture2D(uWindAtlas,uv0);float nearRipples=1.-smoothstep(42.,115.,dist);
 vec4 b=vec4(.5);
 // The smaller spectrum cannot resolve in the far field. Explicit gradients
 // are computed BEFORE the non-uniform branch so mip selection stays defined.
 vec2 ux=dFdx(uv1),uy=dFdy(uv1);
 if(nearRipples>.001)b=textureGrad(uWindAtlas,uv1,ux,uy);
 float footprint=max(length(dFdx(p)),length(dFdy(p)));
 float waveResolve=1.-smoothstep(2.,10.,footprint);
 vec2 longSlope=(vec2(.023,.009)*cos(q+2.7*a.a-1.1*a.b)+vec2(.012,-.021)*cos(r+1.5*a.b+.8*a.a))*waveResolve;
 vec2 broadSlope=(mat2(.94,-.342,.342,.94)*(a.rg-.5))*.31;
 vec2 crossSlope=(mat2(.45,-.893,.893,.45)*(b.rg-.5))*(.30*nearRipples);
 vec2 slope=(longSlope+broadSlope+crossSlope)*(.80+.51*uRain+.16*uCloud);
 vec3 N=safeDir(vec3(-slope.x,1.,-slope.y)),R=reflect(-V,N);
 float day=smoothstep(-.12,.17,uSolar.y),sunup=smoothstep(-.023,.07,uSolar.y);
 float mu=clamp(dot(N,V),0.,1.);
 // Water-air dielectric at normal incidence: F0 roughly 0.020.
 // Unresolved microfacets are averaged toward the mean horizontal
 // surface. Near water keeps directional reflections; broad distant
 // grazing bands cannot jump abruptly between dark and white.
 float filteredMu=mix(mu,clamp(V.y,0.,1.),.18+.21*(1.-nearRipples)+.12*(1.-waveResolve));
 float fres=.0204+.9796*p5(1.-filteredMu);
 float reflH=clamp(R.y,0.,1.);
 float filteredH=mix(reflH,clamp(V.y,0.,1.),.12+.22*(1.-nearRipples));
 vec3 sky=mix(uSky,uZenith,smoothstep(0.,.73,filteredH));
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
 float openDay=smoothstep(.19,.52,uSolar.y)*(1.-storm)*(1.-uRain);
 body=mix(body,vec3(.009,.104,.114),openDay*.70);
 body*=mix(.065,.75+.25*max(uSolar.y,0.),day);
 body*=.92+.12*a.a+.10*b.b;
 float crest=smoothstep(.60,.90,a.b)*smoothstep(.52,.82,b.b);
 body+=vec3(.007,.016,.014)*day*crest*(.22+.50*uRain);
 vec3 surf=mix(body,sky*(.76+.12*filteredH),fres);
 // Finite deliberately filtered slope-distribution surrogate. High cloud
 // cover removes the solar path; moonlight is cooler and much weaker.
 vec3 L=safeDir(uSun), H=safeDir(V+L);
 float ndh=clamp(dot(N,H),0.,1.);
 float rough2=mix(.035,.0075,(1.-storm)*(.39+.61*waveResolve));
 float lobe=rough2/(rough2+(1.-ndh*ndh));lobe*=lobe;float reflectance=.0204+.9796*p5(1.-clamp(dot(V,H),0.,1.));
 float transmission=1.-smoothstep(.35,.98,uCloud)*.97;
 surf+=uTint*lobe*reflectance*transmission*(1.45*sunup+.026*(1.-day));
 // Wind-driven breaking crests are sparse and never stark white at night.
 float white=smoothstep(.67,.92,a.b)*smoothstep(.72,.94,b.a)*waveResolve*nearRipples;
 surf=mix(surf,mix(body,uSky,.44),white*(.022+.18*uRain));
 // The shared scene fog controller analytically integrates the shallow
 // marine density from current eye altitude to the flat ocean once per
 // frame. The fallback negative value preserves the original clear path.
 float density=uMarineDensity>0.?uMarineDensity:(.00090+.0022*uMist);
 float haze=(1.-exp(-dist*density))*.96;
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
uniform sampler2D uWindAtlas;uniform float uTime,uDay,uRain,uCloud,uMist,uMarineDensity;uniform vec3 uSky,uSolar,uTint;varying vec2 fUV;varying vec3 fW,fBed;
void main(){
 vec2 p=fW.xz;float x=clamp(fUV.x,0.,1.);
 vec4 t=texture2D(uWindAtlas,p*vec2(.092,.054)+vec2(.013,.003)*uTime);
 vec4 detail=texture2D(uWindAtlas,p*vec2(.43,.21)+vec2(.014,-.012)*uTime);
 // Advancing/receding wash, perforated by advected cells. No unbroken
 // outlined coastline. x=0 is dry-side, x=1 is offshore on the real strip.
 float pulse=.5+.5*sin(p.y*.051+uTime*.78+4.6*t.a);
 float front=.24+.35*pulse+.18*(t.b-.5)+.065*(detail.a-.5);
 float offset=x-front;
 float crest=exp(-offset*offset*171.);
 float tail=exp(-abs(offset+.15)*7.)*.34;
 float pores=smoothstep(.28,.71,.65*detail.b+.35*t.a);
 float broken=smoothstep(.22,.70,.58*t.b+.42*detail.a);
 float envelope=smoothstep(.00,.105,x)*(1.-smoothstep(.77,.99,x));
 float range=1.-smoothstep(105.,345.,length(cameraPosition-fW));
 float alpha=envelope*range*clamp((crest*.66+tail)*(.08+.92*pores)*(.38+.62*broken)*(.79+.17*uRain),0.,.82);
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
   float ca=clamp((beams*.090+junction*.039)*strength*(.58+.42*detail.b),0.,.129);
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
   (1.-smoothstep(48.,106.,eyeD))*.42*(.84+.16*t.a+.08*detail.b);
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
 // Let the already fogged ocean and overlaid wash converge on the
 // same marine horizon color. The shallow material/depth gates remain.
 if(uMarineDensity>0.)foam=mix(foam,uSky,(1.-exp(-eyeD*uMarineDensity))*.96);
 gl_FragColor=vec4(foam,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

export function createCoastalWater(road) {
  const source={value:null};
  const u={uWindAtlas:source,uPlanarMap:{value:null},uPlanarVP:{value:new T.Matrix4()},uPlanarMix:{value:0},uMarineDensity:{value:-1},uTime:{value:0},uDay:{value:1},uSun:{value:new T.Vector3(-.65,.67,-.36).normalize()},uSky:{value:new T.Color(0xa0b8be)},
    uCloud:road.uRoadCloud,uRain:road.uRoadRain,uMist:road.uRoadMist,uSolar:road.uRoadSunDir,uZenith:road.uRoadSkyZenith,uTint:road.uRoadSkySun};
  const water=new T.ShaderMaterial({uniforms:u,vertexShader:waterVertex,fragmentShader:waterFragment});
  water.name='Continental shelf / directional ocean';
  const surf=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,vertexColors:true,uniforms:{uWindAtlas:source,uTime:u.uTime,uDay:u.uDay,uRain:u.uRain,uSky:u.uSky,uSolar:u.uSolar,uCloud:u.uCloud,uMist:u.uMist,uTint:u.uTint,uMarineDensity:u.uMarineDensity},vertexShader:`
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
