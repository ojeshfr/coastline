// Local sky lighting and a small rear-facing reflection capture for the
// visible player's paint and opaque glass. No shared materials are edited.
import * as T from './vendor/three.module.js';

const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{let t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const scalar=(v,f=0)=>Number.isFinite(v)?clamp(v):f;
function validColor(a){return Array.isArray(a)&&a.length>=3&&Number.isFinite(a[0])&&Number.isFinite(a[1])&&Number.isFinite(a[2]);}
const setColor=(target,v)=>{if(validColor(v))target.setRGB(clamp(v[0],0,2),clamp(v[1],0,2),clamp(v[2],0,2));};
export function exteriorWeatherUniforms(){
 return {uCoastRain:{value:0},uCoastPrecip:{value:0},uCoastSkyBlend:{value:0},uCoastHorizon:{value:new T.Color('#c5d8de')},uCoastZenith:{value:new T.Color('#2865a6')},uCoastGround:{value:new T.Color('#a7ac96')},uCoastSolar:{value:new T.Vector3(-.65,.67,-.36).normalize()},uCoastSunTint:{value:new T.Color('#fff4dc')},uCoastAmbient:{value:new T.Color('#8da2cf')},uCoastWarm:{value:0},uCoastStorm:{value:0},uCoastNight:{value:0}};
}
export function updateExteriorWeather(u,state={},out={film:0,rain:0}){
 state=state||{};
 const warm=scalar(state.warm),night=scalar(state.night),rain=scalar(state.rain),wet=scalar(state.wetness),cloud=scalar(state.cloudCover);
 const storm=Math.max(smooth(.45,.94,cloud)*.95,rain*.98);
 // Clear and partly cloudy daytime remain the existing HDR exactly.
 u.uCoastSkyBlend.value=Math.max(warm*.83,smooth(.03,.75,night),storm*.83);
 u.uCoastRain.value=rain;
 u.uCoastPrecip.value=Math.max(rain,scalar(state.snow)*.72);
 u.uCoastWarm.value=warm;u.uCoastStorm.value=storm;u.uCoastNight.value=night;
 const c=state.colors; if(c){setColor(u.uCoastHorizon.value,c.horizon);setColor(u.uCoastZenith.value,c.zenith);setColor(u.uCoastGround.value,c.ground);setColor(u.uCoastSunTint.value,c.sun);setColor(u.uCoastAmbient.value,c.ambient);}
 const d=state.sunDir;if(validColor(d)&&Math.hypot(d[0],d[1],d[2])>.001)u.uCoastSolar.value.set(d[0],d[1],d[2]).normalize();
 out.film=Math.max(rain*.90,wet*.72);out.rain=rain;return out;
}

export const IBL_ADAPT_GLSL=`
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
uniform float uCoastRain,uCoastPrecip,uCoastSkyBlend,uCoastWarm,uCoastStorm,uCoastNight;
uniform vec3 uCoastHorizon,uCoastZenith,uCoastGround,uCoastSolar,uCoastSunTint,uCoastAmbient;
uniform sampler2D uRearScene;
uniform mat4 uRearClip;
uniform float uRearWeight,uVela;
uniform vec3 uRearTravel;
// Stable sub-cell locations for droplets and suspended metallic flakes.
vec3 surfaceSeed(vec2 cell){
 vec3 h=fract(cell.xyx*vec3(.1031,.1030,.0973));
 h+=dot(h,h.yzx+33.33);
 return fract((h.xxy+h.yzz)*h.zyx);
}
vec3 coastSpecular(vec3 sky,vec3 dir,float rough){
 if(uRearWeight<.001||rough>.48)return sky;
 // Map a world reflection direction into the capture's actual frustum.
 // Ignore translation. A soft perimeter blends back to the sky probe.
 // Between captures, reproject nearby road detail across the last
 // metre of travel. Distant mountains and sky retain their angular bearing.
 float invDepth=clamp(-dir.y*.77+.012,0.,.17)*uVela;
 vec4 clip=uRearClip*vec4(dir+uRearTravel*invDepth,0.);
 vec2 uv=.5+.5*clip.xy/max(.001,clip.w);
 vec2 edge=abs(uv-.5);
 float w=(1.-smoothstep(.34,.49,max(edge.x,edge.y)))*smoothstep(.12,.4,clip.w);
 if(w<.001)return sky;
 vec3 reflected=textureLod(uRearScene,uv,clamp(rough*12.-.6,.15,5.)).rgb;
 // The live scene is already lit. Compensate for the dusk attenuation
 // of the static environment without amplifying dark capture noise.
 float strength=mix(2.4,14.,uCoastNight);
 vec3 local=min(reflected*strength,vec3(8.));
 return mix(sky,local,w*uRearWeight*(1.-smoothstep(.12,.46,rough)));
}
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
 // Split the night sky into an open seaward horizon and a darker inland
 // bank. The reflection moves across the clearcoat as the car turns.
 // Convolve the horizon band more broadly for rough paint than for glass.
 if(uCoastNight>0.){
  float sea=smoothstep(-.55,.85,-dir.x);
  float bank=mix(.29,.035,sea)+.055*dir.z;
  float width=.055+.36*rough;
  float openSky=smoothstep(bank-width,bank+width,y);
  float rim=(y-bank-.10)/width;
  float band=1./(1.+rim*rim);
  float gloss=1.-rough;
  float bounce=mix(.36,1.36,openSky)+gloss*(.36+1.05*sea)*openSky;
  bounce+=band*gloss*gloss*(3.4+3.6*sea);
  wanted+=uCoastAmbient*uCoastNight*bounce;
 }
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
  .replace(gloss,'return coastSpecular(coastSkyRadiance(envMapColor.rgb,reflectVec,roughness),reflectVec,roughness)*envMapIntensity;');
}
const CHUNK=weatherChunk(T.ShaderChunk.envmap_physical_pars_fragment);
export const exteriorIBLAvailable=!!CHUNK;
export function adaptExteriorShader(shader,uniforms,role){
 if(!CHUNK||!shader.fragmentShader.includes('#include <envmap_physical_pars_fragment>'))return false;
 Object.assign(shader.uniforms,uniforms);
 shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',CHUNK);
 if(role==='glass'){
  // Rear glass uses a broad curved reflection of the live horizon. The
  // production mesh has a nearly planar rear pane with a single normal.
  shader.vertexShader='varying vec3 vPane;uniform mat4 uBodyFromWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`
   vPane=(uBodyFromWorld*modelMatrix*vec4(transformed,1.)).xyz;
   #include <project_vertex>
  `);
  shader.fragmentShader='varying vec3 vPane;uniform mat4 uBodyFromWorld;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   #ifdef ENVMAP_TYPE_CUBE_UV
   vec3 nWorld=inverseTransformDirection(normal,viewMatrix);
   vec3 back=normalize(vec3(viewMatrix[0][2],0.,viewMatrix[2][2]));
   float rear=smoothstep(.12,.46,dot(back,nWorld))*smoothstep(.34,.72,vPane.y);
   vec3 reflected=reflect(-normalize(vViewPosition),normal);
   vec3 ray=inverseTransformDirection(reflected,viewMatrix);
   vec3 side=vec3(back.z,0.,-back.x);
   vec3 broad=normalize(back+side*vPane.x*1.25+vec3(0.,.04+.85*(vPane.y-.81),0.));
   // A slight crown on the rear pane keeps reflected shapes coherent
   // across the broad, nearly planar glazing in the small source mesh.
   broad.y+=.16*vPane.x*vPane.x;
   vec3 curved=normalize(mix(ray,broad,.975*rear*smoothstep(.02,.42,vPane.z)));
   float paneMask=rear*smoothstep(.10,.48,vPane.z);
   float live=uVela*smoothstep(.0,.8,uRearWeight);
   if(live>.0){
    // Vela V10 rear glazing spans y=.79..1.07 and z=.75..1.35.
    // Fit a crowned virtual pane in body space. Its reflected ray moves
    // against the observer on an orbit, keeping the road behind the car.
    vec3 eye=mat3(uBodyFromWorld)*inverseTransformDirection(normalize(vViewPosition),viewMatrix);
    vec3 bodyN=mat3(uBodyFromWorld)*nWorld;
    float pane=smoothstep(.62,.72,vPane.z)*smoothstep(.72,.78,vPane.y)
              *smoothstep(.65,.84,bodyN.y)*smoothstep(.22,.36,bodyN.z);
    float horizontal=1.44*vPane.x-.59*eye.x;
    float vertical=2.24*(vPane.y-.858)+.23*vPane.x*vPane.x-.55*(eye.y-.19);
    vec3 crown=normalize(vec3(horizontal,vertical,1.)*mat3(uBodyFromWorld));
    curved=normalize(mix(curved,crown,pane));
    paneMask=pane;
   }
   vec3 glassSky=mix(uCoastHorizon,uCoastZenith,smoothstep(.05,.8,curved.y));
   vec3 skyImage=coastSpecular(glassSky,curved,.069);
   float fresnel=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
   vec3 horizonGlow=vec3(.067,.108,.174)*exp(-abs(curved.y-.21)*5.)*(.38+.62*uCoastNight);
   // Dark smoked laminate under a clear reflective layer. Keep the
   // highlight rolloff in linear light before the scene tone mapper.
   vec3 laminate=outgoingLight*.21+vec3(.002,.005,.009);
   vec3 tintGlass=vec3(.79,.94,1.);
   float coatF=.123+.166*fresnel+.039*smoothstep(.38,.7,abs(vPane.x));
   vec3 sheen=skyImage*tintGlass*coatF;
   outgoingLight+=skyImage*(.052+.155*fresnel)*(.46+.54*rear)+horizonGlow*paneMask*.62;
   outgoingLight=mix(outgoingLight,laminate+sheen/(1.+.38*sheen),live*paneMask);
   // Drops stay registered to the glass when the camera orbits.
   vec2 drops=vec2(vPane.x,vPane.y*2.1)*93.;
   vec2 id=floor(drops);
   vec3 h=surfaceSeed(id);
   vec2 off=fract(drops)-.18-h.xy*.64;
   float beads=(1.-smoothstep(.08,.24,length(off)))*step(.68,h.z)*uCoastPrecip;
   outgoingLight+=vec3(.117,.179,.206)*beads*paneMask*(1.-smoothstep(.52,1.3,fwidth(drops.x))); 
   // Larger drops refract a small patch of the scene in rainfall.
   // Tilt their height gradient into the reflection, then illuminate
   // only the upturned meniscus. No screen-space copy of the main view.
   if(uCoastRain>.001){
    vec2 cell=vec2(vPane.x+.13*vPane.y,vPane.y*1.65)*38.;
    vec3 seed=surfaceSeed(floor(cell));
    vec2 p=(fract(cell)-(.225+seed.xy*.55))*vec2(1.18,.84);
    float r=length(p);
    float lens=(1.-smoothstep(.095,.21,r))*smoothstep(.34,.79,seed.z)*uCoastRain;
    vec3 bent=normalize(curved+side*p.x+vec3(0.,p.y,0.));
    vec3 refracted=coastSpecular(glassSky,bent,.09);
    outgoingLight+=lens*((refracted-skyImage)*.035+vec3(.15,.18,.21)*smoothstep(-.03,.13,p.y));
   }
   outgoingLight*=mix(1.,.82+.18*smoothstep(.73,.99,vPane.y),paneMask);
   // Heated glass filaments fade below pixel resolution.
   float line=vPane.y*29.;
   float pixel=max(.001,fwidth(line));
   float wire=(1.-smoothstep(.0,pixel*.64,abs(fract(line)-.5)))*(1.-smoothstep(.23,.55,pixel));
   outgoingLight=mix(outgoingLight,vec3(.16,.092,.045),wire*paneMask*.32);
   #endif
   #include <opaque_fragment>
  `);
 }else if(role==='paint'){
  // The grain field is attached to the panel in model space. Use
  // continuous UVs over the rear shoulder and the top of the fender.
  shader.vertexShader='varying vec3 vPaintLocal;\n'+shader.vertexShader.replace('#include <project_vertex>',`
    vPaintLocal=transformed;
    #include <project_vertex>
  `);
  shader.fragmentShader='varying vec3 vPaintLocal;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    #ifdef ENVMAP_TYPE_CUBE_UV
    vec2 metalUV=vec2(vPaintLocal.x-.42*vPaintLocal.z,vPaintLocal.y+.78*vPaintLocal.z);
    vec2 grainUV=metalUV*167.;
    float resolveFlakes=1.-smoothstep(.44,1.7,max(length(dFdx(grainUV)),length(dFdy(grainUV))));
    float flake=(surfaceSeed(floor(grainUV)).z-.5)*resolveFlakes;
    roughnessFactor=clamp(roughnessFactor+.048*flake,.065,1.);
    diffuseColor.rgb*=1.+.123*flake;
    vec2 dropCell=metalUV*48.;
    vec3 dropSeed=surfaceSeed(floor(dropCell));
    vec2 dropPos=fract(dropCell)-.22-.56*dropSeed.xy;
    float dropMask=(1.-smoothstep(.08,.23,length(dropPos)))*smoothstep(.53,.88,dropSeed.z);
    dropMask*=uCoastPrecip*(.22+.78*uCoastRain);
    #endif
  `).replace('#include <clearcoat_normal_fragment_maps>',`
    #include <clearcoat_normal_fragment_maps>
    #if defined(USE_CLEARCOAT) && defined(ENVMAP_TYPE_CUBE_UV)
    vec2 dropletSlope=dropMask*vec2(dot(dFdx(dropCell),dropPos),dot(dFdy(dropCell),dropPos));
    clearcoatNormal=normalize(clearcoatNormal-vec3(dropletSlope*2.4,0.));
    #endif
  `).replace('#include <opaque_fragment>',`
   #ifdef ENVMAP_TYPE_CUBE_UV
   float edge=1.-max(0.,dot(normal,normalize(vViewPosition)));
   float facing=clamp(inverseTransformDirection(normal,viewMatrix).y*.65+.35,0.,1.);
   vec3 tint=diffuseColor.rgb*vec3(.86,.89,.98);
   outgoingLight+=tint*(.046+.22*edge*edge)*facing*(.65+.35*uCoastNight);
   vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
   float live=uVela*smoothstep(.0,.8,uRearWeight);
   #ifdef USE_CLEARCOAT
   vec3 coatRay=inverseTransformDirection(reflect(-normalize(vViewPosition),clearcoatNormal),viewMatrix);
   ray=normalize(mix(ray,coatRay,live));
   #endif
   vec3 rim=coastSpecular(vec3(.065,.094,.135),ray,mix(.106,.072,live));
   float stripe=exp(-abs(ray.y-.13)*10.);
   outgoingLight+=(rim*(.034+.12*edge)+vec3(.14,.21,.32)*stripe*(.12+.83*edge))*facing;
   // Fold the sea horizon and the overcast rim around the curved deck.
   // A two-tone flake layer warms lit facets and deepens the shadow rolloff.
   vec3 wn=inverseTransformDirection(normal,viewMatrix);
   float shoulder=exp(-abs(ray.y-.29)*21.);
   float sideKey=smoothstep(-.42,.64,-wn.x);
   float glossLine=(.08+.42*sideKey)*shoulder*(.56+.44*uCoastNight);
   // Let real reflected edges displace the painted-in sky stripe.
   // Conserve the flake hue underneath the moving dielectric highlight.
   outgoingLight+=uCoastAmbient*glossLine*(.55+edge)*(1.-.78*live);
   float bodyEdge=smoothstep(.12,.83,edge);
   float upper=smoothstep(.29,.71,vPaintLocal.y);
   float sheenWeight=(.063+.158*bodyEdge)*upper*(.72+.28*facing);
   vec3 enamel=rim*sheenWeight;
   outgoingLight=outgoingLight*(1.-live*upper*(.042+.12*bodyEdge))
                 +live*enamel/(1.+.58*enamel);
   outgoingLight+=tint*(.014+.104*max(wn.y,0.)*(.63+.37*sideKey))*uCoastNight;
   outgoingLight+=vec3(.18,.22,.26)*dropMask*(.4+facing)*smoothstep(-.04,.18,dropPos.y);
   outgoingLight*=vec3(1.03,1.,.955)+.043*flake;
   outgoingLight=max(outgoingLight,vec3(0.));
   #endif
   #include <opaque_fragment>
  `);
 }
 return true;
}

export function weatherRoughness(mat,role,base,film,rain){
 // Never edit colour, metalness, IOR, geometry, textures, head/tail emission.
 // Base-layer metallic flakes remain almost unchanged under a thin wet coat.
 const coated=base.coat!==null;
 mat.roughness=role==='paint'?mix(base.rough,Math.max(.065,base.rough*(coated?.95:.83)),film):
  mix(base.rough,Math.min(.45,base.rough+.047),rain);
 if(coated)mat.clearcoatRoughness=role==='paint'?mix(base.coat,Math.max(.065,base.coat*.78),film):mix(base.coat,Math.min(.45,base.coat+.025),rain);
}

// A small, depth-tested halo follows the actual lit rear lenses. Sample
// their outlines once per car, in body coordinates, so even a continuous
// light strip costs just one batch and no full-screen blur.
function lensScatter(car,detail){
 const bins=new Map(),point=new T.Vector3(),local=new T.Matrix4();
 const toBody=new T.Matrix4();
 car.updateWorldMatrix(true,true);
 toBody.copy(car.matrixWorld).invert();
 detail.traverseVisible(node=>{
  const m=node.material,p=node.geometry?.attributes?.position;
  if(!p||!m?.emissive||!(m.userData?.exteriorRole==='brakeLamp'||(m.name==='accent'&&m.emissive.r>.3)))return;
  local.multiplyMatrices(toBody,node.matrixWorld);
  for(let i=0;i<p.count;i++){
   point.fromBufferAttribute(p,i).applyMatrix4(local);
   if(point.z<1.25||point.y<.3||point.y>1.45||Math.abs(point.x)>1.2)continue;
   const key=Math.floor(point.x/.075);
   const prev=bins.get(key);
   if(!prev)bins.set(key,point.clone());
   else if(point.z>prev.z)prev.copy(point);
  }
 });
 if(!bins.size)return null;
 const g=new T.InstancedBufferGeometry(),plane=new T.PlaneGeometry(.46,.46);
 g.index=plane.index;g.setAttribute('position',plane.attributes.position);
 const centres=new Float32Array(bins.size*3);let cursor=0;
 for(const v of bins.values()){v.toArray(centres,cursor);cursor+=3;}
 g.setAttribute('centre',new T.InstancedBufferAttribute(centres,3));
 g.instanceCount=bins.size;
 const mat=new T.ShaderMaterial({
  transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,
  uniforms:{strength:{value:0}},
  vertexShader:`attribute vec3 centre;varying vec2 vLens;
  void main(){
    vLens=position.xy/.23;
    vec4 eye=modelViewMatrix*vec4(centre,1.);
    eye.xy+=position.xy;eye.z+=.145;
    gl_Position=projectionMatrix*eye;
  }`,
  fragmentShader:`varying vec2 vLens;uniform float strength;
  void main(){
    float r=dot(vLens,vLens);
    float halo=(exp(-r*6.)+.62*exp(-r*29.))*(1.-smoothstep(.62,1.,r));
    gl_FragColor=vec4(1.,.066,.028,halo*strength);
  }`
 });
 const glow=new T.Mesh(g,mat);
 glow.name='Rear lens scatter';glow.frustumCulled=false;glow.renderOrder=3;
 car.add(glow);return glow;
}

// No shared source/traffic/cabin materials are changed. Every installed
// clone is owned here. Scene swaps detach their old materials normally;
// an abandoned clone is still disposed on the following update/reset.
export class ExteriorReflections {
 constructor(){
  this.uniforms=exteriorWeatherUniforms();this.car=null;this.detail=null;this.bindings=[];this.materials=[];this.weather={film:0,rain:0};
  Object.assign(this.uniforms,{uRearScene:{value:null},uRearClip:{value:new T.Matrix4()},uRearWeight:{value:0},uVela:{value:0},uRearTravel:{value:new T.Vector3()},uBodyFromWorld:{value:new T.Matrix4()}});
  this.rear=new T.PerspectiveCamera(122,1.6,.25,3800);
  this.last=-Infinity;this.captureCount=0;this.failed=false;
 }
 capture(renderer,scene,now,enabled,excluded){
  const u=this.uniforms,car=this.car;
  u.uRearWeight.value=0;
  if(car){car.updateWorldMatrix(true,false);u.uBodyFromWorld.value.copy(car.matrixWorld).invert();}
  if(!enabled||!car?.visible||!this.materials.length||this.failed||renderer.getRenderTarget()||renderer.xr.isPresenting)return;
  // Let slow traffic update in the reflection while parked. Refresh faster
  // as the rear swings through a slide, and immediately after a reset.
  const moved=Math.hypot(car.position.x-this.rear.position.x,car.position.z-this.rear.position.z);
  const turn=1-Math.cos(car.rotation.y+Math.PI-this.rear.rotation.y);
  const interval=turn>.00038?33:moved>.18?66:125;
  if(now>=this.last&&now-this.last<interval&&moved<8&&turn<.06){
   u.uRearTravel.value.set(car.position.x-this.rear.position.x,0,car.position.z-this.rear.position.z).clampLength(0,1.8);
   u.uRearWeight.value=.87;return;
  }
  const gl=renderer.getContext();
  if(gl.isContextLost())return;
  const first=!this.target;
  if(first){
   if(!gl.getExtension('EXT_color_buffer_float')){this.failed=true;return;}
   this.target=new T.WebGLRenderTarget(384,240,{type:T.HalfFloatType,colorSpace:T.LinearSRGBColorSpace,
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter});
   u.uRearScene.value=this.target.texture;
  }
  const cam=this.rear;
  cam.position.copy(car.position);cam.position.y+=1.2;
  // Reallocate the same 384 x 240 samples to the angular range actually
  // covered by the Vela pane, with enough headroom for shoulder highlights.
  cam.rotation.set(u.uVela.value?.245:.57,car.rotation.y+Math.PI,0,'YXZ');
  cam.updateMatrixWorld(true);
  const shadow=renderer.shadowMap,pending=shadow.needsUpdate,auto=shadow.autoUpdate;
  const hidden=excluded.filter(o=>o?.visible);
  try{
   for(const obj of hidden)obj.visible=false;
   car.visible=false;shadow.autoUpdate=false;shadow.needsUpdate=false;
   renderer.setRenderTarget(this.target);
   if(first&&gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Reflection buffer unavailable');
   renderer.render(scene,cam);
   u.uRearClip.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
   u.uRearTravel.value.set(0,0,0);u.uRearWeight.value=.87;this.last=now;this.captureCount++;
  }catch(e){
   this.failed=true;console.warn('Retaining sky reflections',e);
  }finally{
   renderer.setRenderTarget(null);
   car.visible=true;shadow.autoUpdate=auto;shadow.needsUpdate=pending;
   for(const obj of hidden)obj.visible=true;
  }
 }
 reset(){
  this.target?.dispose();this.target=null;this.last=-Infinity;
  this.uniforms.uRearScene.value=null;this.uniforms.uRearWeight.value=0;
  if(this.glow){
   this.glow.removeFromParent();this.glow.geometry.dispose();this.glow.material.dispose();this.glow=null;
  }
  for(const b of this.bindings)if(b.node.material===b.material)b.node.material=b.source;
  for(const b of this.materials)b.material.dispose();
  this.bindings.length=this.materials.length=0;this.car=this.detail=null;
 }
 update(car,state,enabled=true,chase=true){
  if(!enabled||!CHUNK||!car?.isGroup||car.userData?.wheels?.length!==4||!car.visible){if(this.car)this.reset();return;}
  const detail=car.children.find(n=>n.visible&&n.userData?.detailVariant)||null;
  if(this.car!==car||this.detail!==detail){
   this.reset();this.car=car;this.detail=detail;
   this.uniforms.uVela.value=detail?.userData?.detailAssetKey==='apex-vela-v10'?1:0;
   this.rear.fov=this.uniforms.uVela.value?92:122;this.rear.updateProjectionMatrix();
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
     const material=source.clone();material.onBeforeCompile=s=>adaptExteriorShader(s,this.uniforms,role);
     material.customProgramCacheKey=()=> 'coastline-player-exterior-ibl-r180-v7-'+role;
     own={material,role,base:{rough:source.roughness,coat:source.isMeshPhysicalMaterial&&source.clearcoat>0?source.clearcoatRoughness:null}};
     variants.set(key,own);this.materials.push(own);
    }
    node.material=own.material;this.bindings.push({node,source,material:own.material});
   };
   if(detail)detail.traverseVisible(visit);else for(const node of car.children)visit(node);
   if(detail)this.glow=lensScatter(car,detail);
  }
  if(this.glow){
   const night=smooth(.26,.95,scalar(state.night));
   const braking=car.userData.tailLights?.material?.color.g>.9;
   this.glow.visible=chase&&night>.001;
   this.glow.material.uniforms.strength.value=night*(braking?.132:.054)*(1+.25*scalar(state.mist));
  }
  const {film,rain}=updateExteriorWeather(this.uniforms,state,this.weather);
  for(const b of this.materials)weatherRoughness(b.material,b.role,b.base,film,rain);
 }
 dispose(){this.reset();}
}
