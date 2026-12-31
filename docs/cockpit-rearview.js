import * as THREE from './vendor/three.module.js';

const WIDTH = 256, HEIGHT = 96, INTERVAL_MS = 100;
const ERROR_POLL_MS = 1000;
const SURFACE = 'body_inner_mirror_glass';
const FINISH = 'mat_cab_inner_mirror_glass';
const DETAIL = 'coastline-detailed-porsche-911';

function visibleWithin(node,owner){
 while(node&&node!==owner){
  if(!node.visible)return false;
  node=node.parent;
 }
 return node===owner&&owner.visible;
}

function mirrorSurface(owner) {
 const detail = owner.getObjectByName(DETAIL);
 if (!detail?.visible || detail.userData.detailVariant !== 'porsche-preview') return null;
 let match = null, ambiguous = false;
 detail.traverse(node => {
  if (node.name !== SURFACE) return;
  if (match) ambiguous = true;
  match = node;
 });
 if (ambiguous || !match?.isMesh || match.material?.name !== FINISH) return null;
 const geometry = match.geometry;
 // Pins identify the original flat, single-material glass, not the housing
 // or the two exterior mirrors. The GLB UVs are packed into a tiny atlas cell.
 if (geometry.attributes.position.count !== 42 || !geometry.boundingBox) return null;
 const {min,max} = geometry.boundingBox;
 if (min.x < -.108 || max.x > .108 || max.x-min.x < .20 ||
     min.y < 1.109 || max.y > 1.172 || max.y-min.y < .05 ||
     min.z < -.245 || max.z > -.233 || max.z-min.z > .005) return null;
 return visibleWithin(match,owner)?match:null;
}

/** The rear-view glass is adjustable. Aim its optical normal halfway between
 * the driver and vehicle rear, then reflect the eye through that plane. The
 * glass is the aperture, so the view is off-axis even with a centred rear
 * aim. Vehicle +Z stays rearward while reversing and after a U-turn. */
export class RearviewProjection {
 constructor(){
  this.camera=new THREE.PerspectiveCamera();
  this.eye=new THREE.Vector3();this.center=new THREE.Vector3();
  this.rear=new THREE.Vector3();this.up=new THREE.Vector3();
  this.normal=new THREE.Vector3();this.right=new THREE.Vector3();
  this.ray=new THREE.Vector3();this.look=new THREE.Vector3();
 }
 set(owner,glass,view){
  const {camera,eye,center,rear,up,normal,right,ray,look}=this;
  const {min,max}=glass.geometry.boundingBox;
  const g=glass.matrixWorld.elements, v=owner.matrixWorld.elements;
  center.addVectors(min,max).multiplyScalar(.5).applyMatrix4(glass.matrixWorld);
  eye.setFromMatrixPosition(view.matrixWorld);
  rear.set(v[8],v[9],v[10]).normalize();up.set(v[4],v[5],v[6]).normalize();
  ray.subVectors(eye,center);
  if (ray.dot(rear)<.12 || ray.lengthSq()>1.44) return false;
  normal.copy(ray).normalize().add(rear).normalize();
  const depth=ray.dot(normal);
  if (!(depth>.12 && depth<1.2) || !Number.isFinite(view.far) || view.far<=depth) return false;
  right.crossVectors(normal,up).normalize();
  up.crossVectors(right,normal).normalize();
  camera.position.copy(eye).addScaledVector(normal,-2*depth);
  camera.up.copy(up);camera.lookAt(look.copy(camera.position).add(normal));
  ray.subVectors(center,camera.position);
  const x=ray.dot(right),y=ray.dot(up);
  const w=(max.x-min.x)*.5*Math.hypot(g[0],g[1],g[2]);
  const h=(max.y-min.y)*.5*Math.hypot(g[4],g[5],g[6]);
  if (!(w>.05&&w<.2&&h>.01&&h<.08)) return false;
  camera.near=depth;camera.far=view.far;camera.layers.mask=view.layers.mask;
  camera.projectionMatrix.makePerspective(x-w,x+w,y+h,y-h,depth,camera.far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld(true);
  return true;
 }
}

function mirrorMaterial(glass,texture){
 const {min,max}=glass.geometry.boundingBox;
 return new THREE.ShaderMaterial({
  name:'Coastline live interior mirror',
  side:glass.material.side,
  uniforms:{
   rearImage:{value:texture},
   aperture:{value:new THREE.Vector4(min.x,min.y,1/(max.x-min.x),1/(max.y-min.y))}
  },
  vertexShader:`
   uniform vec4 aperture;
   varying vec2 mirrorSample;
   void main(){
    vec2 panel=(position.xy-aperture.xy)*aperture.zw;
    // The rear camera's right vector points towards vehicle left.
    mirrorSample=vec2(1.0-panel.x,panel.y);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
   }`,
  fragmentShader:`
   uniform sampler2D rearImage;
   varying vec2 mirrorSample;
   void main(){
    gl_FragColor=vec4(texture2D(rearImage,mirrorSample).rgb*0.86,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
}

export class CockpitRearview {
 constructor(renderer,scene){
  this.renderer=renderer;this.scene=scene;
  this.projection=new RearviewProjection();
  this.viewport=new THREE.Vector4();this.scissor=new THREE.Vector4();
  this.clearColor=new THREE.Color();
  this.owner=null;this.glass=null;this.original=null;
  this.target=null;this.material=null;this.last=-Infinity;
  this.lastErrorPoll=-Infinity;
  this.failed=null;this.captures=0;this.calls=0;this.triangles=0;
 }
 update(now,enabled,owner,view,contactShadow){
  if(!enabled||!owner?.visible||!view||this.failed){
   if(this.owner)this.disable();
   return false;
  }
  if(owner!==this.owner || (this.glass&&!visibleWithin(this.glass,owner))){
   this.disable();
   this.owner=owner;
   this.glass=mirrorSurface(owner);
   this.original=this.glass?.material??null;
  }
  if(!this.glass)return false;
  if(!this.glass.visible || (this.glass.material!==this.original&&this.glass.material!==this.material)){
   this.disable();return false;
  }
  try{
   // Context loss is checked even while a previous capture is throttled.
   const gl=this.renderer.getContext();
   if(gl.isContextLost())throw new Error('Rearview context lost');
   if(!Number.isFinite(now)||(now>=this.last&&now-this.last<INTERVAL_MS))
    return this.glass.material===this.material;
   if(!this.capture(now,gl,owner,view,contactShadow)){
    this.disable();return false;
   }
   this.glass.material=this.material;this.last=now;this.captures++;
   return true;
  }catch(error){
   this.failed=error?.message||'Rearview capture failed';
   this.disable();
   return false;
  }
 }
 capture(now,gl,owner,view,contactShadow){
  const r=this.renderer;
  if(r.getRenderTarget()!==null||r.xr?.isPresenting)return false;
  const first=!this.target;
  if(first){
   const initialError=gl.getError();
   if(initialError!==gl.NO_ERROR)throw new Error('WebGL error before rearview '+initialError);
  }
  // A warm getError can flush the command stream. Poll after the first
  // eligible capture at or beyond the deadline instead of flushing twice
  // per capture. Clock reversal starts a fresh polling interval.
  const pollError=first||now<this.last||now-this.lastErrorPoll>=ERROR_POLL_MS;
  // The caller has just updated both poses. Refresh matrix transforms before
  // the main scene draw, including the GLB's sprung body and mirror parent.
  this.glass.updateWorldMatrix(true,false);view.updateWorldMatrix(true,false);
  if(!this.projection.set(owner,this.glass,view))return false;
  if(first){
   if(!gl.getExtension('EXT_color_buffer_float'))throw new Error('Rearview HDR target unsupported');
   this.target=new THREE.WebGLRenderTarget(WIDTH,HEIGHT,{
    type:THREE.HalfFloatType,colorSpace:THREE.LinearSRGBColorSpace,
    minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false
   });
   this.target.texture.name='Coastline rearview linear HDR';
   this.material=mirrorMaterial(this.glass,this.target.texture);
  }

  const autoClear=r.autoClear,scissorTest=r.getScissorTest(),alpha=r.getClearAlpha();
  const xr=r.xr,xrEnabled=xr?.enabled,shadow=r.shadowMap;
  const shadowAuto=shadow?.autoUpdate,shadowNeeds=shadow?.needsUpdate;
  const ownerVisible=owner.visible,viewVisible=view.visible,contactVisible=contactShadow?.visible;
  const cubeFace=r.getActiveCubeFace(),mipmap=r.getActiveMipmapLevel();
  const callsBefore=r.info.autoReset===false?r.info.render.calls:0;
  const trianglesBefore=r.info.autoReset===false?r.info.render.triangles:0;
  r.getViewport(this.viewport);r.getScissor(this.scissor);r.getClearColor(this.clearColor);
  try{
   // The cockpit camera owns fallback cabin layers/frost. Hiding that
   // subtree and the player also prevents sampling our own render target.
   owner.visible=false;view.visible=false;
   if(contactShadow)contactShadow.visible=false;
   if(xr)xr.enabled=false;
   if(shadow){shadow.autoUpdate=false;shadow.needsUpdate=false;}
   r.autoClear=false;
   r.setRenderTarget(this.target);
   if(first&&gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
    throw new Error('Rearview framebuffer incomplete');
   r.setScissorTest(false);
   r.clear(true,true,true);
   r.render(this.scene,this.projection.camera);
   if(gl.isContextLost())throw new Error('Rearview context lost');
   if(pollError){
    const error=gl.getError();
    if(error!==gl.NO_ERROR)throw new Error('WebGL error in rearview '+error);
    this.lastErrorPoll=now;
   }
   this.calls=r.info.render.calls-callsBefore;
   this.triangles=r.info.render.triangles-trianglesBefore;
  }finally{
   owner.visible=ownerVisible;view.visible=viewVisible;
   if(contactShadow)contactShadow.visible=contactVisible;
   if(xr)xr.enabled=xrEnabled;
   if(shadow){shadow.autoUpdate=shadowAuto;shadow.needsUpdate=shadowNeeds;}
   r.autoClear=autoClear;
   // Restore these independently; an exception during a context loss must
   // not skip later state restoration or keep the replacement glass bound.
   let restoreError;
   try{r.setRenderTarget(null,cubeFace,mipmap);}catch(e){restoreError=e;}
   try{r.setViewport(this.viewport);}catch(e){restoreError??=e;}
   try{r.setScissor(this.scissor);}catch(e){restoreError??=e;}
   try{r.setScissorTest(scissorTest);}catch(e){restoreError??=e;}
   try{r.setClearColor(this.clearColor,alpha);}catch(e){restoreError??=e;}
   if(restoreError)throw restoreError;
  }
  return true;
 }
 disable(){
  if(this.glass&&this.material&&this.glass.material===this.material)this.glass.material=this.original;
  this.material?.dispose();this.target?.dispose();
  this.owner=null;this.glass=null;this.original=null;
  this.material=null;this.target=null;this.last=-Infinity;this.lastErrorPoll=-Infinity;
 }
 getStatus(){
  return {active:!!this.material,captures:this.captures,width:WIDTH,height:HEIGHT,
   lastCaptureCalls:this.calls,lastCaptureTriangles:this.triangles,failed:this.failed};
 }
}
