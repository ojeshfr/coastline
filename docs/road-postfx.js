// Coastline r180 forward-rendered post effects. The drive composite shares
// a single HDR scene and depth texture. No G-buffer normal pass,
// framebuffer readback or new animation callback. HDR and depth from the
// actual scene draw; screen-space occlusion is an approximation, not GI.
import * as THREE from './vendor/three.module.js';
export const POSTFX_MODES=Object.freeze(['off','ao','glow','speed','drive']);
const AO_MAX=65,MAX_PIXELS=1920*1080,MAX_SIDE=1920;
// Speed/FPS gates can flap for a few seconds (traffic, braking, frame spikes).
// Keep targets that long to avoid GPU reallocation, then give the memory back.
export const POSTFX_IDLE_RETAIN_MS=5000;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const validDimension=x=>Number.isInteger(x)&&x>0;
const quadVertex=`
varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
const depthGLSL=`
uniform highp sampler2D tDepth;
uniform vec2 nearFar;
uniform mat4 invProjection;
float eyeDepth(float d){return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));}
vec3 viewPos(vec2 uv,float d){
 vec4 p=invProjection*vec4(uv*2.-1.,d*2.-1.,1.);
 return p.xyz/p.w;
}
bool inside(vec2 uv){return all(greaterThan(uv,vec2(.0001)))&&all(lessThan(uv,vec2(.9999)));}
`;
const aoFragment=`
varying vec2 vUv;
uniform vec2 invScreen,projectionScale;
uniform float radiusMetres;
${depthGLSL}
const float MAX_DEPTH=65.;
// Nearest depth is the stored texel-center sample, not the subpixel UV
// of the post shader. Reconstructing from mismatched UV makes a flat
// perspective floor self-occlude, especially at a shallow view angle.
vec2 centredDepthUV(vec2 uv){
 return (clamp(floor(uv/invScreen),vec2(0.),1./invScreen-1.)+.5)*invScreen;
}
vec3 samplePos(vec2 uv){
 vec2 v=centredDepthUV(uv);return viewPos(v,texture2D(tDepth,v).r);
}
vec2 encodeDepth(float d){
 float n=floor(clamp(d/MAX_DEPTH,0.,1.)*65535.+.5);
 return vec2(floor(n/256.),mod(n,256.))/255.;
}
void main(){
 vec2 center=centredDepthUV(vUv);
 float dc=texture2D(tDepth,center).r,z=eyeDepth(dc);
 if(dc>=.999999||z<.15||z>=MAX_DEPTH){gl_FragColor=vec4(0.,1.,1.,1.);return;}
 vec3 p=viewPos(center,dc);
 vec2 sx=vec2(invScreen.x*2.,0.),sy=vec2(0.,invScreen.y*2.);
 vec3 l=samplePos(center-sx),r=samplePos(center+sx),
      b=samplePos(center-sy),t=samplePos(center+sy);
 // Choose the closer axial gradient; do not manufacture a surface normal
 // across a foreground/background discontinuity. Works with real depth.
 vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l;
 vec3 dy=abs(t.z-p.z)<abs(p.z-b.z)?t-p:p-b;
 vec3 nc=cross(dx,dy);
 float edgeLimit=max(.055,z*.020);
 if(abs(dx.z)>edgeLimit||abs(dy.z)>edgeLimit||dot(nc,nc)<1.e-14){
  gl_FragColor=vec4(0.,encodeDepth(z),1.);return;
 }
 vec3 n=normalize(nc); if(dot(n,-p)<0.)n=-n;
 // Radius in scene metres, projected into this pixel's camera-space depth.
 // Bound screen radius to 2–22 physical pixels to avoid broad halos/cost.
 vec2 projected=.5*radiusMetres*projectionScale/max(.15,z);
 projected=clamp(projected,invScreen*2.,invScreen*22.);
 // Stable screen-coordinate rotation; no frame/time noise or history.
 float phi=6.2831853*fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453);
 float occ=0.;
 for(int i=0;i<8;i++){
  float j=float(i),angle=phi+j*2.39996323;
  float ring=mix(.38,.96,mod(j,2.));
  vec2 suv=center+vec2(cos(angle),sin(angle))*projected*ring;
  if(!inside(suv))continue;
  suv=centredDepthUV(suv);
  float d=texture2D(tDepth,suv).r;if(d>=.999999)continue;
  vec3 delta=viewPos(suv,d)-p;float len=length(delta);
  if(len<.015||len>radiusMetres)continue;
  float horizon=dot(n,delta)/max(len,.001);
  float angular=smoothstep(.065,.70,horizon);
  float range=1.-smoothstep(radiusMetres*.18,radiusMetres,len);
  occ+=angular*range;
 }
 float ao=clamp(occ*.26,0.,1.)*(1.-smoothstep(28.,MAX_DEPTH,z));
 gl_FragColor=vec4(ao,encodeDepth(z),1.);
}
`;
const brightFragment=`
varying vec2 vUv;
uniform highp sampler2D tScene;
uniform vec2 invScreen;
uniform float threshold;
${depthGLSL}
vec3 bright(vec2 uv){
 float depth=texture2D(tDepth,uv).r;
 // Exclude far background and sun disc rather than glow over the whole view.
 if(depth>=.999999||eyeDepth(depth)>105.)return vec3(0.);
 vec3 hsv=max(texture2D(tScene,uv).rgb,vec3(0.));
 // HDR MAX-channel soft knee also detects small warm/red emission. This is
 // a bright-pass, not a material-selective emissive buffer.
 float m=max(hsv.r,max(hsv.g,hsv.b)),energy=max(m-threshold,0.);
 float knee=smoothstep(threshold-.35,threshold+.35,m);
 return min(hsv,vec3(4.))*max(knee*.12,energy/max(m,.001));
}
void main(){
 vec2 dx=invScreen*1.05;
 vec3 c=(bright(vUv+vec2(dx.x,dx.y))+bright(vUv+vec2(-dx.x,dx.y))+
         bright(vUv+vec2(dx.x,-dx.y))+bright(vUv-vec2(dx.x,dx.y)))*.25;
 gl_FragColor=vec4(max(c,vec3(0.)),1.);
}
`;
const blurFragment=`
varying vec2 vUv;
uniform highp sampler2D tInput;
uniform vec2 direction;
void main(){
 vec3 c=texture2D(tInput,vUv).rgb*.227027;
 c+=(texture2D(tInput,vUv+direction*1.384615).rgb+texture2D(tInput,vUv-direction*1.384615).rgb)*.316216;
 c+=(texture2D(tInput,vUv+direction*3.230769).rgb+texture2D(tInput,vUv-direction*3.230769).rgb)*.070270;
 gl_FragColor=vec4(c,1.);
}
`;
const outputFragment=`
varying vec2 vUv;
uniform highp sampler2D tScene,tAux,tDepth,tBloom;
uniform vec2 nearFar,auxSize;
uniform float intensity;
uniform float motionBlur,motionShutter;
uniform vec3 sceneGrade;
uniform mat4 motionPreviousFromCurrent;
uniform int mode;
float eyeDepth(float d){return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));}
float decodeDepth(vec2 c){vec2 v=floor(c*255.+.5);return (v.x*256.+v.y)*65./65535.;}
float tap(vec2 texel,float weight,float z,inout float sum){
 vec4 a=texture2D(tAux,(clamp(texel,vec2(0.),auxSize-1.)+.5)/auxSize);
 float d=decodeDepth(a.gb),threshold=max(.055,z*.023);
 float w=weight*(1.-smoothstep(threshold*.2,threshold,abs(d-z)));
 sum+=w;return a.r*w;
}
// Filter across stair steps along their local tangent. Use compressed
// luminance to avoid smearing bright specular highlights into neighbours.
float edgeLuma(vec3 c){
 float l=dot(c,vec3(.2126,.7152,.0722));return l/(.16+l);
}
vec3 smoothEdges(vec3 rgb){
 vec2 px=1./vec2(textureSize(tScene,0));
 vec2 x=vec2(px.x,0.),y=vec2(0.,px.y);
 float n=edgeLuma(texture2D(tScene,vUv+y).rgb),s=edgeLuma(texture2D(tScene,vUv-y).rgb);
 float e=edgeLuma(texture2D(tScene,vUv+x).rgb),w=edgeLuma(texture2D(tScene,vUv-x).rgb);
 float contrast=max(abs(n-s),abs(e-w));
 if(contrast<.065)return rgb;
 vec2 along=normalize(vec2(n-s,w-e))*px;
 vec3 filtered=.5*(texture2D(tScene,vUv+.68*along).rgb+texture2D(tScene,vUv-.68*along).rgb);
 return mix(rgb,min(filtered,rgb*1.6+.08),smoothstep(.065,.35,contrast)*.66);
}
void main(){
 vec3 rgb=max(texture2D(tScene,vUv).rgb,vec3(0.));
 if(mode==4)rgb=smoothEdges(rgb);
 if(mode>=3&&motionBlur>0.){
   // Lightweight motion reprojection inspired by Strada optics (MIT, notice in docs/licenses).
   // Actual previous camera transform, current scene depth, no history texture or second scene draw.
   // A small speed-dependent peripheral streak supplements forward flow. Protect vehicle/sky.
   vec2 radial=vUv-vec2(.5,.47);
   float peripheral=smoothstep(.22,.63,length(radial*vec2(1.18,1.)));
   float d=texture2D(tDepth,vUv).r,z=eyeDepth(d);
   float mask=peripheral*smoothstep(5.,10.,z)*(1.-smoothstep(.9997,.999999,d));
   vec4 prior=motionPreviousFromCurrent*vec4(vUv*2.-1.,d*2.-1.,1.);
   vec2 flow=prior.w>.001?(prior.xy/prior.w*.5+.5-vUv)*motionShutter:vec2(0.);
   vec2 streak=(flow-radial*.041)*motionBlur*mask;
   streak*=min(1.,.038/max(length(streak),.00001));
   if(length(streak)>.0005){
     vec3 sum=rgb*.43;
     float weight=.43;
     for(int i=1;i<=3;i++){
       float t=float(i)/3.;vec2 uv=clamp(vUv+streak*t,vec2(.001),vec2(.999));
       float tapD=texture2D(tDepth,uv).r,tapZ=eyeDepth(tapD);
       float w=(i==1?.27:i==2?.19:.11)*smoothstep(6.5,12.,tapZ);
       sum+=max(texture2D(tScene,uv).rgb,vec3(0.))*w;weight+=w;
     }
     rgb=sum/max(weight,.001);
   }
 }
 if(mode==1||mode==4){
   float depth=texture2D(tDepth,vUv).r,z=eyeDepth(depth);
   if(depth<.999999&&z<65.){
    // Four spatially weighted, depth-bilateral half-res samples. At a
    // silhouette edge, no valid ground sample => no AO rather than halo.
    vec2 k=vUv*auxSize-.5,p=floor(k),f=fract(k);float sum=0.,a=0.;
    a+=tap(p,(1.-f.x)*(1.-f.y),z,sum);
    a+=tap(p+vec2(1.,0.),f.x*(1.-f.y),z,sum);
    a+=tap(p+vec2(0.,1.),(1.-f.x)*f.y,z,sum);
    a+=tap(p+vec2(1.,1.),f.x*f.y,z,sum);
    float ao=sum>1.e-5?a/sum:0.;
    // No diffuse-only G-buffer; limit composite shading and de-emphasize
    // intense emitters/highlights. Never multiply a bright pixel by >18%.
    float highlight=1.-.70*smoothstep(1.2,3.5,max(rgb.r,max(rgb.g,rgb.b)));
    rgb*=1.-min(.18,ao*intensity)*highlight;
   }
 }
 if(mode==4){
   vec3 scatter=texture2D(tBloom,vUv).rgb;
   rgb+=min(scatter*mix(.105,.22,sceneGrade.y),vec3(.38));
   // Distance haze separates the unlit coast from nearby headlamp detail.
   float dist=eyeDepth(texture2D(tDepth,vUv).r);
   float veil=smoothstep(16.,135.,dist)*(1.-smoothstep(200.,520.,dist));
   rgb=mix(rgb,vec3(.043,.077,.135),veil*.21*sceneGrade.y);
 }else if(mode==2){
   vec3 add=texture2D(tAux,vUv).rgb*intensity;
   rgb+=min(add,vec3(.18));
 }
 gl_FragColor=vec4(rgb,1.);
 #include <tonemapping_fragment>
 // Work in the existing display-linear stage. Retain the same ACES and
 // output conversion, with the neutral preset as a strict identity.
 if(mode>=3&&sceneGrade.x>0.){
   vec3 color=gl_FragColor.rgb;
   float luminance=dot(color,vec3(.2126,.7152,.0722));
   float shadows=smoothstep(.025,.14,luminance)*(1.-smoothstep(.16,.48,luminance));
   float highlights=smoothstep(.43,.72,luminance)*(1.-smoothstep(.78,.985,luminance));
   vec3 chroma=color-vec3(luminance);
   float rich=(1.-sceneGrade.y)*.085-sceneGrade.z*.045;
   vec3 cool=vec3(-.006,.002,.013)*shadows*(.68+sceneGrade.y*.32);
   vec3 warm=vec3(.035,.006,-.034)*highlights*(1.-sceneGrade.y*.68)*(1.-sceneGrade.z*.48);
   vec3 graded=color+chroma*rich+cool+warm;
   if(mode==4){
    // Gentle toe and shoulder. Preserve detail in the dark rear body.
    graded+=.13*graded*(1.-graded)*(2.*graded-1.);
    vec2 r=(vUv-.5)*vec2(1.1,.95);
    graded*=1.-.145*smoothstep(.09,.52,dot(r,r));
   }
   gl_FragColor.rgb=mix(color,clamp(graded,0.,1.),sceneGrade.x);
 }
 #include <colorspace_fragment>
}
`;
const uni=(v)=>({value:v});
function shader(name,fragment,uniforms,toneMapped=false){
 return new THREE.ShaderMaterial({name,vertexShader:quadVertex,fragmentShader:fragment,uniforms,depthTest:false,depthWrite:false,transparent:false,blending:THREE.NoBlending,toneMapped});
}
function target(w,h,{hdr=false,depth=false,nearest=false,samples=0}={}){
 const r=new THREE.WebGLRenderTarget(w,h,{type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,format:THREE.RGBAFormat,
  depthBuffer:depth,stencilBuffer:false,minFilter:nearest?THREE.NearestFilter:THREE.LinearFilter,magFilter:nearest?THREE.NearestFilter:THREE.LinearFilter,
  colorSpace:THREE.LinearSRGBColorSpace,generateMipmaps:false,samples,resolveDepthBuffer:true});
 // AO uses numerical UNORM packing, no automatic color conversion in
 // intermediate shaders; nearest lookup prevents depth byte interpolation.
 r.texture.colorSpace=hdr?THREE.LinearSRGBColorSpace:THREE.NoColorSpace;
 r.texture.generateMipmaps=false;
 if(depth){r.depthTexture=new THREE.DepthTexture(w,h,THREE.UnsignedIntType);r.depthTexture.format=THREE.DepthFormat;r.depthTexture.minFilter=THREE.NearestFilter;r.depthTexture.magFilter=THREE.NearestFilter;r.depthTexture.generateMipmaps=false;}
 return r;
}
export function speedMotionBlurStrength(speedMetresPerSecond){
 const kmh=Math.abs(Number.isFinite(speedMetresPerSecond)?speedMetresPerSecond:0)*3.6;
 const t=clamp((kmh-52)/130,0,1);return t*t*(3-2*t);
}
export function chooseRoadPostFX({mode='off',quality='low',softwareGL=true,mobile=true,cameraMode='cockpit',overlay=null,hidden=false,reducedMotion=false,planarReflection=false,night=0,snapshot=false,motionBlur=0}={}){
 if(!POSTFX_MODES.includes(mode)||mode==='off'||quality!=='high'||softwareGL||mobile||hidden||reducedMotion||planarReflection||cameraMode!=='chase')return 'off';
 // Pause and snapshot may show the same chosen effect to keep a captured
 // road frame consistent; garage/settings and other overlays are baseline.
 if(overlay&&overlay!=='pause')return 'off';
 if(mode==='speed'&&(overlay||snapshot||!Number.isFinite(motionBlur)||motionBlur<=0))return 'off';
 if(mode==='glow'&&night<.34)return 'off';return mode;
}
function supported(renderer){
 try{
  const gl=renderer.getContext();
  return THREE.REVISION==='180'&&!!renderer.capabilities?.isWebGL2&&!renderer.capabilities?.logarithmicDepthBuffer&&!renderer.capabilities?.reversedDepthBuffer&&
   renderer.toneMapping===THREE.ACESFilmicToneMapping&&renderer.outputColorSpace===THREE.SRGBColorSpace&&!!gl.getExtension('EXT_color_buffer_float')&&!gl.isContextLost();
 }catch{return false;}
}
export class RoadPostFX{
 constructor(renderer,{samples=0}={}){
  this.renderer=renderer;this.requestSamples=samples===2?2:0;this.targets=null;this.failed=false;this.lost=false;this.stats={mode:'off',sceneDraws:0,postDraws:0,allocatedBytes:0,samples:0};
  this.size=new THREE.Vector2();this.viewport=new THREE.Vector4();this.scissor=new THREE.Vector4();
  this.quadScene=null;this.materials=null;
  this.speedVP=new THREE.Matrix4();this.speedInverse=new THREE.Matrix4();this.speedPriorVP=new THREE.Matrix4();this.speedPreviousPosition=new THREE.Vector3();this.speedPreviousRotation=new THREE.Quaternion();this.speedPreviousTime=null;
 }
 _setup(){
  if(this.quadScene)return;
  this.quadScene=new THREE.Scene();this.quadCamera=new THREE.Camera();
  const u=()=>({tDepth:uni(null),nearFar:uni(new THREE.Vector2()),invProjection:uni(new THREE.Matrix4())});
  const mats=this.materials={
   ao:shader('Coastline AO depth',aoFragment,{...u(),invScreen:uni(new THREE.Vector2()),projectionScale:uni(new THREE.Vector2()),radiusMetres:uni(.62)}),
   bright:shader('Coastline HDR bright',brightFragment,{...u(),tScene:uni(null),invScreen:uni(new THREE.Vector2()),threshold:uni(1.35)}),
   blur:shader('Coastline separable glow blur',blurFragment,{tInput:uni(null),direction:uni(new THREE.Vector2())}),
   output:shader('Coastline final ACES output',outputFragment,{tScene:uni(null),tAux:uni(null),tBloom:uni(null),tDepth:uni(null),nearFar:uni(new THREE.Vector2()),auxSize:uni(new THREE.Vector2()),intensity:uni(0),motionBlur:uni(0),motionShutter:uni(0),sceneGrade:uni(new THREE.Vector3()),motionPreviousFromCurrent:uni(new THREE.Matrix4()),mode:uni(0)},true)
  };
  this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mats.output);this.quad.frustumCulled=false;this.quadScene.add(this.quad);
 }
 _disposeTargets(){
  this.speedPreviousTime=null;this.idleSince=null;
  if(this.targets){
   for(const t of [this.targets.scene,this.targets.aux,this.targets.blur,this.targets.bloom])t?.dispose();
   this.targets=null;
   for(const m of Object.values(this.materials||{}))for(const key of ['tDepth','tScene','tInput','tAux','tBloom'])if(m.uniforms[key])m.uniforms[key].value=null;
  }
 }
 _samples(drive){
  if(!drive&&!this.requestSamples)return 0;
  try{const gl=this.renderer.getContext(),available=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES);
   const choices=Array.from(available||[]);
   if(choices.includes(2)&&this.renderer.capabilities.maxSamples>=2)return 2;
   return drive&&choices.includes(4)&&this.renderer.capabilities.maxSamples>=4?4:0;
  }catch{return 0;}
 }
 _ensure(mode,w,h){
  const existing=this.targets;if(existing?.mode===mode&&existing.w===w&&existing.h===h)return existing;
  this._disposeTargets();
  this._setup();
  const drive=mode==='drive',ao=mode==='ao'||drive;
  const samples=mode==='speed'?0:this._samples(drive),scale=ao?.5:.25,aw=Math.ceil(w*scale),ah=Math.ceil(h*scale);
  const bw=Math.ceil(w/4),bh=Math.ceil(h/4);
  let t={mode,w,h,aw,ah,samples,validated:false,
   scene:target(w,h,{hdr:true,depth:true,samples}),
   aux:mode==='speed'?null:target(aw,ah,{hdr:mode==='glow',nearest:ao}),
   bloom:drive?target(bw,bh,{hdr:true}):null,
   blur:mode==='glow'||drive?target(bw,bh,{hdr:true}):null};
  this.targets=t;
  // Full-res RGBA16F + 32bit depth; plus conservative MSAA color/depth
  // renderbuffer allocation and half/quarter auxiliary surfaces. Estimate
  // excludes existing game resources/driver padding.
  t.bytes=w*h*12*(1+samples)+(ao?aw*ah*4:0)+(t.blur?bw*bh*16:0);
  return t;
 }
 _pass(mat,output,clear=true){
  const r=this.renderer;this.quad.material=mat;r.setRenderTarget(output);if(clear)r.clear(true,false,false);r.render(this.quadScene,this.quadCamera);
 }
 _normal(scene,camera,reason){
  this._disposeTargets();this.stats={mode:'off',reason,sceneDraws:1,postDraws:0,allocatedBytes:0,samples:0};this.renderer.render(scene,camera);return this.stats;
 }
 // Transient inactivity only: the caller draws the scene directly. Hard gates
 // must use dispose(). Motion history is dropped so reactivation has no stale flow.
 idle(now){
  if(this.lost)return;
  this.speedPreviousTime=null;
  if(this.targets){this.idleSince??=now;if(now-this.idleSince>=POSTFX_IDLE_RETAIN_MS)this._disposeTargets();}
  this.stats={mode:'off',reason:'idle',sceneDraws:1,postDraws:0,allocatedBytes:this.targets?.bytes??0,samples:this.targets?.samples??0};
 }
 render(scene,camera,options={}){
  this.idleSince=null;
  const r=this.renderer,mode=chooseRoadPostFX(options??{});
  if(this.lost||r.getContext()?.isContextLost?.())return {mode:'off',reason:'context-lost',sceneDraws:0,postDraws:0,allocatedBytes:0,samples:0};
  if(mode==='off'||this.failed||!supported(r)||r.getRenderTarget()!==null||!camera?.isPerspectiveCamera||r.xr?.isPresenting)return this._normal(scene,camera,mode==='off'?'disabled/policy':'unsupported');
  r.getDrawingBufferSize(this.size);const w=this.size.x,h=this.size.y;
  if(!validDimension(w)||!validDimension(h)||w*h>MAX_PIXELS||w>MAX_SIDE||h>MAX_SIDE)return this._normal(scene,camera,'buffer budget');
  const oldTarget=r.getRenderTarget(),oldAutoReset=r.info.autoReset,oldAutoClear=r.autoClear,oldScissorTest=r.getScissorTest();
  r.getViewport(this.viewport);r.getScissor(this.scissor);
  let sceneSubmitted=false,ok=false,reason='';
  try{
   // The regular game uses a full canvas viewport. Avoid post on a partial
   // viewport/scissor (e.g. an independent mirror, capture FBO) completely.
   const logical=r.getSize(new THREE.Vector2());
   if(oldScissorTest||this.viewport.x!==0||this.viewport.y!==0||Math.abs(this.viewport.z-logical.x)>.01||Math.abs(this.viewport.w-logical.y)>.01){
    reason='partial viewport';return this._normal(scene,camera,reason);
   }
   const t=this._ensure(mode,w,h),m=this.materials;
   if(oldAutoReset){r.info.autoReset=false;r.info.reset();}
   r.autoClear=true;
   r.setRenderTarget(t.scene);
   const gl=r.getContext();
   if(!t.validated){if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('HDR framebuffer incomplete');t.validated=true;}
   r.render(scene,camera);sceneSubmitted=true;
   // Three renders linear untonemapped to offscreen targets. No second
   // scene normal/depth pass; all post draws are the fullscreen quad.
   const setupDepth=mat=>{mat.uniforms.tDepth.value=t.scene.depthTexture;mat.uniforms.nearFar.value.set(camera.near,camera.far);mat.uniforms.invProjection.value.copy(camera.projectionMatrixInverse);};
   const aux=t.aux,drive=mode==='drive',moving=drive||mode==='speed';
   let postDraws=1;
   if(mode==='ao'||drive){
    setupDepth(m.ao);m.ao.uniforms.invScreen.value.set(1/w,1/h);m.ao.uniforms.projectionScale.value.set(Math.abs(camera.projectionMatrix.elements[0]),Math.abs(camera.projectionMatrix.elements[5]));this._pass(m.ao,t.aux);postDraws=2;
   }
   if(mode==='glow'||drive){
    const bloom=t.bloom||t.aux;
    setupDepth(m.bright);m.bright.uniforms.tScene.value=t.scene.texture;m.bright.uniforms.invScreen.value.set(1/w,1/h);
    m.bright.uniforms.threshold.value=drive?1.3-.91*(options.night||0):1.35;
    this._pass(m.bright,bloom);
    m.blur.uniforms.tInput.value=bloom.texture;m.blur.uniforms.direction.value.set(1.35/bloom.width,0);this._pass(m.blur,t.blur);
    m.blur.uniforms.tInput.value=t.blur.texture;m.blur.uniforms.direction.value.set(0,1/bloom.height);this._pass(m.blur,bloom);postDraws+=3;
   }
   const u=m.output.uniforms;u.tScene.value=t.scene.texture;u.tAux.value=aux?.texture??t.scene.texture;u.tBloom.value=t.bloom?.texture??t.scene.texture;
   u.tDepth.value=t.scene.depthTexture;u.nearFar.value.set(camera.near,camera.far);u.auxSize.value.set(t.aw,t.ah);
   u.mode.value=drive?4:mode==='ao'?1:mode==='glow'?2:3;u.motionBlur.value=moving?clamp(options.motionBlur||0,0,1):0;
   const grade=moving&&options.colorGrade===true?(drive?1:clamp(u.motionBlur.value*3,0,1)):0;
   u.sceneGrade.value.set(grade,clamp(options.night||0,0,1),clamp(options.wetness||0,0,1));
   // Compose in double precision so global streamed route coordinates do not lose clip-space precision.
   // Reset at first frame, pauses, large camera teleports/turns, resize, or stale intervals.
   u.motionPreviousFromCurrent.value.identity();u.motionShutter.value=0;
   if(moving){
     const time=Number.isFinite(options.frameTime)?options.frameTime:performance.now();
     this.speedVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
     const dt=this.speedPreviousTime===null?0:(time-this.speedPreviousTime)/1000;
     if(dt>=.004&&dt<=.10&&camera.position.distanceTo(this.speedPreviousPosition)<9&&Math.abs(camera.quaternion.dot(this.speedPreviousRotation))>.985){
       this.speedInverse.copy(this.speedVP).invert();
       u.motionPreviousFromCurrent.value.multiplyMatrices(this.speedPriorVP,this.speedInverse);
       u.motionShutter.value=clamp(.009/dt,.08,1.0);
     }
     this.speedPriorVP.copy(this.speedVP);this.speedPreviousPosition.copy(camera.position);this.speedPreviousRotation.copy(camera.quaternion);this.speedPreviousTime=time;
   }else this.speedPreviousTime=null;
   const useAO=drive||mode==='ao';
   u.intensity.value=clamp(Number.isFinite(options.strength)?options.strength:(useAO?.25:.13),0,useAO?.28:.20);
   // Exactly one ACES and sRGB transform, using r180's final screen shader
   // chunks and unchanged renderer exposure/outputColorSpace.
   this._pass(m.output,null,false);
   this.stats={mode,sceneDraws:1,postDraws,allocatedBytes:t.bytes,samples:t.samples,width:w,height:h,auxWidth:t.aw,auxHeight:t.ah};
   ok=true;return this.stats;
  }catch(e){reason=String(e?.message||e);this.failed=true;}
  finally{
   // Do not leave scene/inspector/next capture bound to an offscreen buffer.
   r.setRenderTarget(oldTarget);r.setViewport(this.viewport);r.setScissor(this.scissor);r.setScissorTest(oldScissorTest);
   r.info.autoReset=oldAutoReset;r.autoClear=oldAutoClear;
  }
  if(!ok){const result=this._normal(scene,camera,'post failed: '+reason);result.sceneDraws=sceneSubmitted?2:1;return result;}
 }
 contextLost(){this.lost=true;this._disposeTargets();this.stats={mode:'off',reason:'context-lost',sceneDraws:0,postDraws:0,allocatedBytes:0,samples:0};}
 dispose(){this._disposeTargets();this.quad?.geometry.dispose();for(const m of Object.values(this.materials||{}))m.dispose();this.quadScene=null;this.materials=null;this.quad=null;}
}
// Read-only shader text for reproducible compile and image diagnostics.
export const ROAD_POSTFX_SHADER_SOURCE=Object.freeze({vertex:quadVertex,ao:aoFragment,bright:brightFragment,blur:blurFragment,output:outputFragment});

