// Optional wet-road planar reflection prototype (desktop High, private opt-in).
//
// Adapted from Strada (Passo Sera), MIT License,
// Copyright (c) 2026 Leonxlnx and Strada contributors.
// Upstream commit 49c6e860c5370dbeac152e8b1a59f57cb88c219a:
//   src/renderer.js  mirror(d)          - reflected camera and projective matrix
//   src/surface.js   reflection section - projected lookup, edge validity,
//                                         Fresnel and distance response
// Full notice: docs/licenses/Strada-MIT.txt.
// Changes for Coastline: zero-bank surveyed tangent plane, oblique clipping,
// bounded target and cadence, premultiplied compositing into the existing
// MeshPhysicalMaterial, state restore, and fail-closed lifecycle.
import * as T from './vendor/three.module.js';
import {roadX,roadY,roadGrade} from './road.js';

const TILE=192; // world.js streamed tile length
const MIN_WETNESS=.45,PARKED_SPEED=.5,MAX_SPEED=6;
const PARKED_REFRESH=1000,PARKED_MIN=200,PARKED_AGE=1600;
const MOVING_INTERVAL=200,MOVING_AGE=450,STABLE=2000,BUDGET_MS=4,BACKOFF=4000,MAX_BACKOFF=60000;
const SKY_SCALE=.1,CLIP_LIFT=.03;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

// Camera mirrored about the tangent plane of the surveyed road at z. Cross
// grade is zero (y depends on z only), so the normal is (0,1,-dy/dz); the
// horizontal roadSlope turns the tangent but never tilts the plane.
export class RoadMirrorCamera{
 constructor(){
  this.camera=new T.PerspectiveCamera();this.vp=new T.Matrix4();
  this.plane=new T.Plane();this.anchor=new T.Vector3();
  this.position=new T.Vector3();this.direction=new T.Vector3();this.up=new T.Vector3();this.target=new T.Vector3();
  this.rotation=new T.Quaternion();this.viewPlane=new T.Plane();this.clip=new T.Vector4();this.q=new T.Vector4();
 }
 setFrom(camera,z){
  if(!camera?.isPerspectiveCamera||!Number.isFinite(z))return false;
  camera.updateMatrixWorld(true);
  const n=this.plane.normal.set(0,1,-roadGrade(z)).normalize();
  this.anchor.set(roadX(z),roadY(z),z);this.plane.constant=-n.dot(this.anchor);
  camera.getWorldPosition(this.position);
  const height=this.plane.distanceToPoint(this.position);
  if(!(height>.3))return false;
  camera.getWorldDirection(this.direction).reflect(n);
  camera.getWorldQuaternion(this.rotation);this.up.set(0,1,0).applyQuaternion(this.rotation).reflect(n);
  const c=this.camera;
  c.position.copy(this.position).addScaledVector(n,-2*height);c.up.copy(this.up);
  c.lookAt(this.target.copy(c.position).add(this.direction));
  c.near=camera.near;c.far=camera.far;c.layers.mask=camera.layers.mask;c.updateMatrixWorld(true);
  c.projectionMatrix.copy(camera.projectionMatrix);
  const p=c.projectionMatrix.elements;
  // Small field-of-view margin for ripple lookups (Strada widens its mirror too).
  p[0]*=.95;p[5]*=.95;
  // Oblique near plane: nothing below the road plane can enter the capture.
  this.viewPlane.copy(this.plane);this.viewPlane.constant-=CLIP_LIFT;this.viewPlane.applyMatrix4(c.matrixWorldInverse);
  this.clip.set(this.viewPlane.normal.x,this.viewPlane.normal.y,this.viewPlane.normal.z,this.viewPlane.constant);
  this.q.set((Math.sign(this.clip.x)+p[8])/p[0],(Math.sign(this.clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
  const denom=this.clip.dot(this.q);if(!Number.isFinite(denom)||Math.abs(denom)<1e-5)return false;
  this.clip.multiplyScalar(2/denom);p[2]=this.clip.x;p[6]=this.clip.y;p[10]=this.clip.z+1;p[14]=this.clip.w;
  c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  this.vp.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
  return this.vp.elements.every(Number.isFinite);
 }
}

export const roadMirrorUniformGLSL=`uniform sampler2D uRoadMirrorMap;
uniform mat4 uRoadMirrorVP;
uniform vec4 uRoadMirrorPlane;
uniform float uRoadMirrorMix;
`;
// Uses wetPuddle / wetPaint / vWetWorld from the existing wet-road material.
export const roadMirrorFragmentGLSL=`
 // ROAD-MIRROR-BEGIN (adapted from Strada, MIT; docs/licenses/Strada-MIT.txt)
 {
  float mPool=smoothstep(.55,.95,wetPuddle)*(1.-wetPaint)*uRoadMirrorMix;
  if(mPool>.001){
   vec4 mClip=uRoadMirrorVP*vec4(vWetWorld,1.);
   if(mClip.w>.05){
    vec2 mUv=mClip.xy/mClip.w*.5+.5;
    #ifdef USE_CLEARCOAT
    vec2 mRipple=(clearcoatNormal-normalize(mat3(viewMatrix)*uRoadMirrorPlane.xyz)).xy;
    mUv+=clamp(mRipple*.035,-.006,.006);
    #endif
    float mValid=smoothstep(0.,.04,min(min(mUv.x,mUv.y),min(1.-mUv.x,1.-mUv.y)));
    vec3 mView=cameraPosition-vWetWorld;
    float mDist=length(mView);
    float mFacing=dot(mView/max(mDist,.001),uRoadMirrorPlane.xyz);
    float mFres=pow(1.-clamp(mFacing,0.,1.),3.16);
    float mFlat=1.-smoothstep(.05,.2,abs(dot(uRoadMirrorPlane.xyz,vWetWorld)+uRoadMirrorPlane.w));
    float mAmount=min(.55,.22+.36*mFres)*mPool*mValid*mFlat
      *(1.-smoothstep(28.,55.,mDist))*smoothstep(.012,.05,mFacing);
    // Premultiplied over the existing response: empty texels change nothing.
    vec4 mEnv=texture2D(uRoadMirrorMap,clamp(mUv,.002,.998));
    outgoingLight=outgoingLight*(1.-mAmount*clamp(mEnv.a,0.,1.))+min(max(mEnv.rgb,0.),vec3(8.))*mAmount;
   }
  }
 }
 // ROAD-MIRROR-END
`;

export class RoadMirror{
 constructor(renderer,scene,world,{clock=()=>performance.now()}={}){
  this.renderer=renderer;this.scene=scene;this.world=world;this.clock=clock;
  this.mirror=new RoadMirrorCamera();
  this.uniforms={uRoadMirrorMap:{value:null},uRoadMirrorVP:{value:new T.Matrix4()},uRoadMirrorPlane:{value:new T.Vector4(0,1,0,0)},uRoadMirrorMix:{value:0}};
  this.target=null;this.patched=null;
  this.size=new T.Vector2();this.viewport=new T.Vector4();this.scissor=new T.Vector4();this.color=new T.Color();
  this.skyPosition=new T.Vector3();this.skyScale=new T.Vector3();
  this.eye=new T.Vector3();this.look=new T.Vector3();this.capturedEye=new T.Vector3();this.capturedLook=new T.Vector3();
  this.hidden=[];this.captures=0;this.lastMs=0;this.failures=0;this.cooldownUntil=0;this.stableSince=null;this.lastFrame=null;
  this.lastCapture=-Infinity;this.reason='off';this.lost=false;this.disposed=false;
  this._lose=()=>{this.lost=true;this.disable('context lost');};
  this._restore=()=>{this.lost=false;this.cooldownUntil=0;};
  this._worldDispose=()=>this.dispose();
  renderer?.domElement?.addEventListener?.('webglcontextlost',this._lose);
  renderer?.domElement?.addEventListener?.('webglcontextrestored',this._restore);
  world?.roadMatHigh?.addEventListener?.('dispose',this._worldDispose);
 }
 _patch(){
  const mat=this.world.roadMatHigh;if(this.patched||!mat)return;
  const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey,uniforms=this.uniforms;
  mat.onBeforeCompile=function(shader,renderer){
   compile.call(this,shader,renderer);
   const anchor='#include <opaque_fragment>';
   if(!shader.fragmentShader.includes(anchor)||!shader.fragmentShader.includes('wetPuddle'))return;
   Object.assign(shader.uniforms,uniforms);
   shader.fragmentShader=roadMirrorUniformGLSL+shader.fragmentShader.replace(anchor,roadMirrorFragmentGLSL+'\n'+anchor);
  };
  mat.customProgramCacheKey=function(){return key.call(this)+'-strada-mirror-1';};
  mat.needsUpdate=true;this.patched={mat,compile,key};
 }
 _unpatch(){
  if(!this.patched)return;
  const {mat,compile,key}=this.patched;mat.onBeforeCompile=compile;mat.customProgramCacheKey=key;mat.needsUpdate=true;this.patched=null;
 }
 _mute(){this.uniforms.uRoadMirrorMix.value=0;this.uniforms.uRoadMirrorMap.value=null;}
 _release(){this._mute();this.target?.dispose();this.target=null;this.lastCapture=-Infinity;}
 // Back to the exact previous material and no GPU allocation.
 disable(reason='off'){this._release();this._unpatch();this.stableSince=null;this.lastFrame=null;this.reason=reason;}
 _backoff(now,reason){
  this._release();this.stableSince=null;
  this.cooldownUntil=now+Math.min(MAX_BACKOFF,BACKOFF*2**this.failures++);this.reason=reason;
 }
 _createTarget(){
  const r=this.renderer;r.getDrawingBufferSize(this.size);
  const aspect=this.size.x/Math.max(1,this.size.y);
  if(!(aspect>=1&&aspect<=3.5)||this.size.x<320)return false;
  const w=Math.round(clamp(this.size.x*.33,320,640)),h=Math.round(w/aspect);
  if(this.target&&(this.target.width!==w||this.target.height!==h))this._release();
  if(!this.target){
   this.target=new T.WebGLRenderTarget(w,h,{type:r.extensions?.has?.('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
    format:T.RGBAFormat,depthBuffer:true,stencilBuffer:false,samples:0,minFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:false});
   this.target.texture.name='Road mirror / Strada adaptation';this.target.texture.colorSpace=T.LinearSRGBColorSpace;
  }
  return true;
 }
 _hide(o){if(o?.visible){this.hidden.push(o);o.visible=false;}}
 _capture(camera,z,sky,excluded,now){
  const r=this.renderer,world=this.world,scene=this.scene;
  if(r.getRenderTarget()!==null||!this.mirror.setFrom(camera,z)||!this._createTarget())return false;
  const autoClear=r.autoClear,alpha=r.getClearAlpha(),xr=r.xr?.enabled,shadow=r.shadowMap,background=scene.background;
  const shadowAuto=shadow?.autoUpdate,shadowNeeds=shadow?.needsUpdate,scissorTest=r.getScissorTest();
  r.getClearColor(this.color);r.getViewport(this.viewport);r.getScissor(this.scissor);
  let skyOrder=0,skyDepth=true;
  if(sky){this.skyPosition.copy(sky.position);this.skyScale.copy(sky.scale);skyOrder=sky.renderOrder;skyDepth=sky.material.depthTest;}
  this.hidden.length=0;this._mute();
  const start=this.clock();let ok=false;
  try{
   // No road (self-recursion), water, foam, particles or player vehicle.
   this._hide(world.water);
   world.root.traverse(o=>{if(o.material&&(o.material===world.foamMat||o.material===world.roadMatHigh||o.material===world.roadMatLow))this._hide(o);});
   // Only streamed tiles near the surveyed point.
   for(const [id,tile] of world.tiles||[])if((id+1)*TILE<z-TILE||id*TILE>z+TILE)this._hide(tile.group);
   for(const o of excluded||[])this._hide(o);
   // The real sky dome, shrunk inside the oblique frustum and drawn first.
   // Its shader uses object-space direction, so scale does not move clouds.
   if(sky){sky.position.copy(this.mirror.camera.position);sky.scale.setScalar(SKY_SCALE);sky.renderOrder=-10000;sky.material.depthTest=false;}
   if(r.xr)r.xr.enabled=false;
   if(shadow){shadow.autoUpdate=false;shadow.needsUpdate=false;}
   scene.background=null;r.autoClear=false;r.setRenderTarget(this.target);r.setClearColor(0x000000,0);r.setScissorTest(false);r.clear(true,true,false);
   r.render(scene,this.mirror.camera);ok=true;
  }catch{ok=false;}
  finally{
   for(const o of this.hidden)o.visible=true;this.hidden.length=0;
   if(sky){sky.position.copy(this.skyPosition);sky.scale.copy(this.skyScale);sky.renderOrder=skyOrder;sky.material.depthTest=skyDepth;sky.updateMatrixWorld(true);}
   scene.background=background;r.autoClear=autoClear;
   if(r.xr)r.xr.enabled=xr;
   if(shadow){shadow.autoUpdate=shadowAuto;shadow.needsUpdate=shadowNeeds;}
   try{r.setRenderTarget(null);r.setViewport(this.viewport);r.setScissor(this.scissor);r.setScissorTest(scissorTest);r.setClearColor(this.color,alpha);}catch{ok=false;}
  }
  this.lastMs=this.clock()-start;
  if(!ok)return false;
  const n=this.mirror.plane.normal;
  this.uniforms.uRoadMirrorVP.value.copy(this.mirror.vp);
  this.uniforms.uRoadMirrorPlane.value.set(n.x,n.y,n.z,this.mirror.plane.constant);
  this.lastCapture=now;camera.getWorldPosition(this.capturedEye);camera.getWorldDirection(this.capturedLook);this.captures++;
  return true;
 }
 update(camera,{now,z,speed=0,wetness=0,fps=0,sky=null,excluded=[]}={}){
  if(this.disposed)return false;
  if(this.lost||this.renderer?.getContext?.().isContextLost?.()){this.disable('context unavailable');return false;}
  if(!Number.isFinite(now+z+speed+wetness)){this.disable('invalid input');return false;}
  if(wetness<MIN_WETNESS){this.disable('dry');return false;}
  const interval=this.lastFrame===null?16.7:now-this.lastFrame;this.lastFrame=now;
  if(now<this.cooldownUntil){this.reason='cooldown';return false;}
  const parked=speed<PARKED_SPEED;
  if(!parked){
   if(speed>MAX_SPEED){this._release();this.stableSince=null;this.reason='speed limit';return false;}
   if(fps<=0){this._release();this.reason='waiting for frame samples';return false;}
   if(fps<52||interval>30||interval<0){this._backoff(now,'frame budget');return false;}
   if(fps<55||interval>22){this.stableSince=null;}else if(this.stableSince===null)this.stableSince=now;
   if(!this.target&&(this.stableSince===null||now-this.stableSince<STABLE)){this.reason='stabilizing';return false;}
  }else this.stableSince=null;
  camera.getWorldPosition(this.eye);camera.getWorldDirection(this.look);
  const age=now-this.lastCapture;
  const changed=this.eye.distanceTo(this.capturedEye)>.25||this.look.dot(this.capturedLook)<.999;
  const due=!this.target||(parked?age>=PARKED_REFRESH||changed&&age>=PARKED_MIN:age>=MOVING_INTERVAL);
  if(due){
   const warmup=this.captures===0;
   if(!this._capture(camera,z,sky,excluded,now)){this._backoff(now,'capture unavailable');return false;}
   // First submission compiles target programs. Parked captures carry no
   // frame-rate claim, so only moving captures are held to the cost budget.
   if(!parked&&!warmup){if(this.lastMs>BUDGET_MS){this._backoff(now,'capture cost');return false;}this.failures=0;}
  }
  const maxAge=parked?PARKED_AGE:MOVING_AGE;
  if(!this.target||now-this.lastCapture>maxAge){this._mute();this.reason='stale';return false;}
  const motion=this.eye.distanceTo(this.capturedEye),turn=this.look.dot(this.capturedLook);
  const fade=clamp(1-(motion-1.5)/2.5,0,1)*clamp((turn-.97)/.025,0,1);
  this._patch();
  this.uniforms.uRoadMirrorMap.value=this.target.texture;this.uniforms.uRoadMirrorMix.value=fade;
  this.reason=fade>0?(parked?'parked':'moving'):'camera changed';
  return fade>0;
 }
 getStatus(){return {captures:this.captures,active:this.uniforms.uRoadMirrorMix.value>0,mix:this.uniforms.uRoadMirrorMix.value,width:this.target?.width||0,height:this.target?.height||0,lastSubmitMs:this.lastMs,patched:!!this.patched,reason:this.reason};}
 dispose(){
  if(this.disposed)return;this.disable('disposed');this.disposed=true;
  this.renderer?.domElement?.removeEventListener?.('webglcontextlost',this._lose);
  this.renderer?.domElement?.removeEventListener?.('webglcontextrestored',this._restore);
  this.world?.roadMatHigh?.removeEventListener?.('dispose',this._worldDispose);
 }
}
