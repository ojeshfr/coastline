// Optional actual, clipped planar capture of coastal geometry. No raytracing,
// post process, persistent extra draw, or capture of an analytic sky.
import * as T from './vendor/three.module.js';
import {setPlanarWater} from './coastal-water.js';
const SEA=-11.6,MIN_INTERVAL=250,CHECK_INTERVAL=400,MAX_AGE=550,COOLDOWN=8500;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const rayPoint=new T.Vector3(),rayDir=new T.Vector3(),rayOrigin=new T.Vector3();
// Coarse world-space shore visibility estimate only. Terrain occlusion is
// sampled against the actual piecewise-linear streamed surface where present;
// buildings/guardrails can further occlude it. No GPU query or readback.
export function oceanViewHint(camera,sampleHeight){
 if(!camera?.isPerspectiveCamera||typeof sampleHeight!=='function')return 0;
 camera.getWorldPosition(rayOrigin);if(rayOrigin.y<=SEA+.1)return 0;
 let visible=0,total=0;
 for(const x of [-.83,-.415,0,.415,.83])for(const y of [-.84,-.51,-.18,.15]){
  total++;rayPoint.set(x,y,.5).unproject(camera);rayDir.copy(rayPoint).sub(rayOrigin).normalize();
  if(rayDir.y>=-.008)continue;
  const d=(SEA-rayOrigin.y)/rayDir.y;if(d<2||d>1800)continue;
  const ex=rayOrigin.x+rayDir.x*d,ez=rayOrigin.z+rayDir.z*d;
  // Require actual terrain below the sea at the projected endpoint.
  if(!(sampleHeight(ex,ez)<SEA-.10))continue;
  let blocked=false;
  for(const f of [.027,.060,.12,.23,.40,.61,.80,.94]){
   const t=d*f;if(t<.9)continue;
   const h=sampleHeight(rayOrigin.x+rayDir.x*t,rayOrigin.z+rayDir.z*t);
   if(!Number.isFinite(h)||rayOrigin.y+rayDir.y*t<=h+.08){blocked=true;break;}
  }
  if(!blocked)visible++;
 }
 return visible/total;
}

// Create a true mirrored camera and clip all geometry below a horizontal
// sea plane. Projection row only is changed using oblique near-plane method;
// XY/W remain the main camera's correct projective coordinates.
export class PlanarCamera{
 constructor(){
  this.camera=new T.PerspectiveCamera();this.position=new T.Vector3();this.direction=new T.Vector3();this.up=new T.Vector3();
  this.target=new T.Vector3();this.rotation=new T.Quaternion();this.worldPlane=new T.Plane(new T.Vector3(0,1,0),-SEA-.025);
  this.viewPlane=new T.Plane();this.clip=new T.Vector4();this.q=new T.Vector4();this.vp=new T.Matrix4();
 }
 setFrom(camera){
  if(!camera?.isPerspectiveCamera)return false;camera.updateMatrixWorld(true);
  camera.getWorldPosition(this.position);if(this.position.y<=SEA+.1)return false;
  camera.getWorldDirection(this.direction);camera.getWorldQuaternion(this.rotation);
  this.up.set(0,1,0).applyQuaternion(this.rotation);this.direction.y*=-1;this.up.y*=-1;
  const c=this.camera;c.position.copy(this.position);c.position.y=2*SEA-c.position.y;
  c.up.copy(this.up);this.target.copy(c.position).add(this.direction);c.lookAt(this.target);
  c.near=camera.near;c.far=camera.far;c.layers.mask=camera.layers.mask;c.updateMatrixWorld(true);
  c.projectionMatrix.copy(camera.projectionMatrix);const p=c.projectionMatrix.elements;
  this.viewPlane.copy(this.worldPlane).applyMatrix4(c.matrixWorldInverse);
  this.clip.set(this.viewPlane.normal.x,this.viewPlane.normal.y,this.viewPlane.normal.z,this.viewPlane.constant);
  this.q.set((Math.sign(this.clip.x)+p[8])/p[0],(Math.sign(this.clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
  const denom=this.clip.dot(this.q);if(!Number.isFinite(denom)||Math.abs(denom)<1.e-5)return false;
  this.clip.multiplyScalar(2/denom);p[2]=this.clip.x;p[6]=this.clip.y;p[10]=this.clip.z+1-.0003;p[14]=this.clip.w;
  c.projectionMatrixInverse.copy(c.projectionMatrix).invert();this.vp.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
  return this.vp.elements.every(Number.isFinite);
 }
}

export class ScenicPlanarReflections{
 constructor(renderer,scene,world,{clock=()=>performance.now(),maxWidth=480,maxHeight=270}={}){
  this.renderer=renderer;this.scene=scene;this.world=world;this.uniforms=world?.waterMat?.uniforms;
  this.clock=clock;this.maxW=maxWidth;this.maxH=maxHeight;
  this.planar=new PlanarCamera();this.color=new T.Color();this.viewport=new T.Vector4();this.scissor=new T.Vector4();
  this.target=null;this.bufferSize=new T.Vector2();this.capturedPosition=new T.Vector3();this.capturedDirection=new T.Vector3();this.scratchDir=new T.Vector3();
  this.coverage=0;this.lastCheck=-Infinity;this.lastCapture=-Infinity;this.stableSince=null;this.lastFrame=null;this.cooldownUntil=0;this.disposed=false;this.lost=false;this.rendering=false;
  this.lastMs=0;this.captures=0;this.reason='off';this.hidden=[];
  this._lose=()=>{this.lost=true;this.disable('context lost');};
  this._restore=()=>{this.lost=false;this.lastFrame=null;this.cooldownUntil=0;};
  this._visibility=()=>{if(globalThis.document?.hidden)this.disable('hidden');};
  this._worldDispose=()=>this.dispose();world?.waterMat?.addEventListener('dispose',this._worldDispose);
  renderer?.domElement?.addEventListener?.('webglcontextlost',this._lose);renderer?.domElement?.addEventListener?.('webglcontextrestored',this._restore);
  globalThis.document?.addEventListener?.('visibilitychange',this._visibility);
 }
 _mute(){if(this.uniforms){this.uniforms.uPlanarMix.value=0;this.uniforms.uPlanarMap.value=null;}}
 _release(){this._mute();if(this.target){this.target.dispose();this.target=null;}this.lastCapture=-Infinity;}
 disable(reason='off'){this._release();setPlanarWater(this.world?.waterMat,false);this.coverage=0;this.lastCheck=-Infinity;this.stableSince=null;this.lastFrame=null;this.reason=reason;}
 getStatus(){return {captures:this.captures,coverage:this.coverage,active:!!this.uniforms?.uPlanarMix?.value,width:this.target?.width||0,height:this.target?.height||0,lastSubmitMs:this.lastMs,reason:this.reason};}
 _createTarget(){
  const r=this.renderer;r.getDrawingBufferSize(this.bufferSize);
  const a=this.bufferSize.x/Math.max(1,this.bufferSize.y);if(!Number.isFinite(a)||a<.65||a>3.5)return false;
  const w=Math.max(64,Math.round(Math.min(this.maxW,this.maxH*a,this.bufferSize.x*.25))),h=Math.max(32,Math.round(w/a));
  if(this.target&&(this.target.width!==w||this.target.height!==h))this._release();
  if(!this.target){
   const half=!!r.extensions?.has?.('EXT_color_buffer_float');
   this.target=new T.WebGLRenderTarget(w,h,{type:half?T.HalfFloatType:T.UnsignedByteType,format:T.RGBAFormat,depthBuffer:true,stencilBuffer:false,samples:0,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:false});
   this.target.texture.name='Scenic planar ocean / bounded geometry';this.target.texture.colorSpace=T.LinearSRGBColorSpace;this.target.texture.generateMipmaps=false;
  }
  return true;
 }
 _capture(camera,excluded,now){
  const r=this.renderer;if(this.rendering||r.getRenderTarget()!==null||!this.planar.setFrom(camera)||!this._createTarget())return false;
  // Renderer context/target state restored even on failed submission. Main
  // shadow pass remains pending and is never regenerated for reflection.
  const sc=this.scene,background=sc.background,autoClear=r.autoClear,alpha=r.getClearAlpha(),xr=r.xr?.enabled,shadow=r.shadowMap;
  const shadowAuto=shadow?.autoUpdate,shadowNeeds=shadow?.needsUpdate;
  const scissorTest=r.getScissorTest();r.getClearColor(this.color);r.getViewport(this.viewport);r.getScissor(this.scissor);
  this.hidden.length=0;const hide=o=>{if(o?.visible){this.hidden.push(o);o.visible=false;}};
  this.rendering=true;this._mute();
  const start=this.clock();let ok=false;
  try{
   hide(this.world.water);this.world.root.traverse(o=>{if(o.material===this.world.foamMat)hide(o);});
   // Analytic sky is retained in the actual surface shader when no geometry
   // covers the target, so render transparent where the sky would be.
   for(const o of excluded||[])hide(o);
   if(r.xr)r.xr.enabled=false;if(shadow){shadow.autoUpdate=false;shadow.needsUpdate=false;}
   sc.background=null;r.autoClear=false;r.setRenderTarget(this.target);r.setClearColor(0x000000,0);r.setScissorTest(false);r.clear(true,true,false);
   r.render(sc,this.planar.camera);ok=true;
  }catch{ok=false;}
  finally{
   try{r.setRenderTarget(null);r.setViewport(this.viewport);r.setScissor(this.scissor);r.setScissorTest(scissorTest);r.setClearColor(this.color,alpha);}catch{ok=false;}
   finally{r.autoClear=autoClear;sc.background=background;
    if(r.xr)r.xr.enabled=xr;if(shadow){shadow.autoUpdate=shadowAuto;shadow.needsUpdate=shadowNeeds;}
    for(const o of this.hidden)o.visible=true;this.hidden.length=0;this.rendering=false;}
  }
  this.lastMs=this.clock()-start;
  if(!ok||!Number.isFinite(this.lastMs)||this.lastMs>6){this._release();this.cooldownUntil=now+COOLDOWN;this.stableSince=null;this.reason=ok?'capture cost':'capture error';return false;}
  this.uniforms.uPlanarVP.value.copy(this.planar.vp);this.uniforms.uPlanarMap.value=this.target.texture;
  this.lastCapture=now;this.capturedPosition.copy(this.planar.position);camera.getWorldDirection(this.capturedDirection);this.captures++;return true;
 }
 update(camera,{now,enabled=false,accelerated=false,chase=false,driving=false,otherPass=false,fps=0,speed=0,excluded=[]}={}){
  if(this.disposed||!this.uniforms||this.lost||this.renderer?.getContext?.().isContextLost?.()){this.disable('context unavailable');return false;}
  if(!enabled||!accelerated||!chase||!driving||otherPass||!Number.isFinite(now+fps+speed)||speed>20){this.disable(!enabled?'off':otherPass?'other effect busy':speed>20?'speed limit':'unavailable');return false;}
  setPlanarWater(this.world.waterMat,true);
  const interval=this.lastFrame===null?16.7:now-this.lastFrame;this.lastFrame=now;
  if(fps<=0){this.reason='waiting for frame samples';return false;}
  if(now<this.cooldownUntil){this.reason='cooldown';return false;}
  if(fps<51||interval>30||interval<0){this._release();this.stableSince=null;this.cooldownUntil=now+COOLDOWN;this.reason='frame budget';return false;}
  if(fps>=55){if(this.stableSince===null)this.stableSince=now;}else if(!this.target){this.stableSince=null;}
  if(this.stableSince===null||now-this.stableSince<1700){this.reason='stabilizing';return false;}
  if(now-this.lastCheck>=CHECK_INTERVAL){
   this.lastCheck=now;this.coverage=oceanViewHint(camera,(x,z)=>this.world.planarSurfaceHeight(x,z));
  }
  if(this.coverage<(this.target ? .05 : .10)){this._release();this.reason='no visible ocean';return false;}
  if(now-this.lastCapture>=MIN_INTERVAL){if(!this._capture(camera,excluded,now))return false;}
  if(!this.target||now-this.lastCapture>MAX_AGE){this._mute();this.reason='stale';return false;}
  camera.getWorldPosition(rayOrigin);camera.getWorldDirection(this.scratchDir);
  const motion=rayOrigin.distanceTo(this.capturedPosition),turn=this.scratchDir.dot(this.capturedDirection);
  // Reproject sampled STATIC geometry at its captured matrix, but fade
  // camera cuts, large displacement and aged captures (moving cars can lag).
  const fade=clamp(1-(motion-3.5)/4,0,1)*clamp((turn-.94)/.045,0,1)*clamp(1-(now-this.lastCapture-300)/250,0,1);
  this.uniforms.uPlanarMap.value=this.target.texture;this.uniforms.uPlanarMix.value=fade*.85;this.reason=fade>.001?'capturing':'camera changed';return fade>.001;
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.disable('disposed');this.world?.waterMat?.removeEventListener('dispose',this._worldDispose);this.renderer?.domElement?.removeEventListener?.('webglcontextlost',this._lose);this.renderer?.domElement?.removeEventListener?.('webglcontextrestored',this._restore);globalThis.document?.removeEventListener?.('visibilitychange',this._visibility);}
}
