import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from './docs/vendor/three.module.js';
import {RoadPostFX,chooseRoadPostFX,speedMotionBlurStrength,POSTFX_IDLE_RETAIN_MS} from './docs/road-postfx.js';
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(57,16/9,.07,3800);
const admitted={mode:'ao',quality:'high',softwareGL:false,mobile:false,cameraMode:'chase',night:.8};
function mock(w=1920,h=1080){
 let target=null,viewport=new THREE.Vector4(0,0,w,h),scissor=viewport.clone(),scissorTest=false;
 const log=[],r={log,capabilities:{isWebGL2:true,maxSamples:4},toneMapping:THREE.ACESFilmicToneMapping,outputColorSpace:THREE.SRGBColorSpace,
  autoClear:false,info:{autoReset:true,resets:0,reset(){this.resets++;}},size:new THREE.Vector2(w,h),
  gl:{supported:true,lost:false,complete:true,samples:[4,2],checks:0,RENDERBUFFER:0x8d41,RGBA16F:0x881a,SAMPLES:0x80a9,FRAMEBUFFER:0x8d40,FRAMEBUFFER_COMPLETE:0x8cd5, getExtension(k){return k==='EXT_color_buffer_float'&&this.supported?{}:null;},isContextLost(){return this.lost;},getInternalformatParameter(){return this.samples;},checkFramebufferStatus(){this.checks++;return this.complete?this.FRAMEBUFFER_COMPLETE:0;}},
  getContext(){return this.gl;},getDrawingBufferSize(v){return v.copy(this.size);},getSize(v){return v.copy(this.size);},
  getRenderTarget(){return target;},setRenderTarget(t){target=t;},
  getViewport(v){return v.copy(viewport);},setViewport(v){viewport.copy(v);},getScissor(v){return v.copy(scissor);},setScissor(v){scissor.copy(v);},getScissorTest(){return scissorTest;},setScissorTest(v){scissorTest=v;},
  clear(c,d,s){log.push(['clear',c,d,s]);},
  render(s,c){if(this.throwOnce&&s!==scene){this.throwOnce=false;throw Error('fixture post failure');}log.push(['render',s===scene?'scene':s.children[0]?.material?.name,target,c===camera]);},
  resize(w,h){this.size.set(w,h);viewport.set(0,0,w,h);scissor.copy(viewport);}
 };
 return r;
}
function draws(r){return r.log.filter(x=>x[0]==='render');}
function disposed(t){const d={count:0};t.addEventListener('dispose',()=>d.count++);return d;}
test('1 policy denies defaults, low/mobile/software/cockpit/hidden/motion/reflection/menu/night and permits pause',()=>{
 assert.equal(chooseRoadPostFX(),'off');
 for(const patch of [{mode:'invalid'},{mode:'off'},{quality:'low'},{softwareGL:true},{mobile:true},{cameraMode:'cockpit'},{overlay:'garage'},{overlay:'settings',snapshot:true},{hidden:true},{reducedMotion:true},{planarReflection:true},{mode:'glow',night:.15}])assert.equal(chooseRoadPostFX({...admitted,...patch}),'off',JSON.stringify(patch));
 for(const patch of [{},{overlay:'pause'},{snapshot:true,overlay:'pause'}])assert.equal(chooseRoadPostFX({...admitted,...patch}),'ao');
 assert.equal(chooseRoadPostFX({...admitted,mode:'glow',night:.34}),'glow');
});
test('2 off path directly draws once, zero targets/materials',()=>{
 const r=mock(),fx=new RoadPostFX(r);assert.equal(fx.render(scene,camera).mode,'off');assert.equal(draws(r).length,1);assert.equal(draws(r)[0][1],'scene');assert.equal(fx.targets,null);assert.equal(fx.materials,null);
});
test('3 AO one scene and two post passes, target and state restored, full + half exact bytes',()=>{
 const r=mock(),fx=new RoadPostFX(r),result=fx.render(scene,camera,admitted);
 assert.equal(result.allocatedBytes,26956800);assert.equal(result.postDraws,2);assert.deepEqual(draws(r).map(x=>x[1]),['scene','Coastline AO depth','Coastline final ACES output']);
 assert.equal(fx.targets.scene.depthTexture.isDepthTexture,true);assert.equal(fx.targets.scene.texture.type,THREE.HalfFloatType);assert.equal(fx.targets.aux.texture.type,THREE.UnsignedByteType);
 assert.equal(fx.targets.aux.texture.colorSpace,THREE.NoColorSpace);assert.equal(fx.targets.aux.texture.minFilter,THREE.NearestFilter);assert.equal(fx.targets.blur,null);
 assert.equal(r.autoClear,false);assert.equal(r.info.autoReset,true);assert.equal(r.info.resets,1);assert.equal(r.getRenderTarget(),null);assert.equal(fx.materials.output.toneMapped,true);assert.equal(fx.materials.ao.toneMapped,false);
 const t=fx.targets;fx.render(scene,camera,admitted);assert.equal(fx.targets,t);assert.equal(r.gl.checks,1,'no synchronous framebuffer query each frame');
});
test('4 glow mode exclusive reallocation, exact quarter buffers, disposes AO, no depth feedback',()=>{
 const r=mock(),fx=new RoadPostFX(r);fx.render(scene,camera,admitted);const t=fx.targets,old=[disposed(t.scene),disposed(t.aux)];r.log.length=0;
 const result=fx.render(scene,camera,{...admitted,mode:'glow'});assert.equal(result.allocatedBytes,26956800);assert.equal(result.postDraws,4);
 assert.deepEqual(draws(r).map(x=>x[1]),['scene','Coastline HDR bright','Coastline separable glow blur','Coastline separable glow blur','Coastline final ACES output']);assert.deepEqual(old.map(x=>x.count),[1,1]);
 assert.equal(fx.targets.aux.width,480);assert.equal(fx.targets.aux.height,270);assert.equal(fx.targets.blur.texture.type,THREE.HalfFloatType);
 assert.notEqual(draws(r)[2][2],draws(r)[3][2]);assert.equal(r.getRenderTarget(),null);
});
test('5 disabling, quality change, context loss release targets and remove retained uniforms',()=>{
 const r=mock(),fx=new RoadPostFX(r);fx.render(scene,camera,admitted);const t=fx.targets,old=[disposed(t.scene),disposed(t.aux)];r.log.length=0;
 assert.equal(fx.render(scene,camera,{...admitted,quality:'low'}).mode,'off');assert.deepEqual(old.map(x=>x.count),[1,1]);assert.equal(fx.targets,null);assert.equal(fx.materials.ao.uniforms.tDepth.value,null);assert.equal(fx.materials.output.uniforms.tScene.value,null);assert.equal(draws(r).length,1);
 fx.render(scene,camera,admitted);let c=disposed(fx.targets.scene);fx.contextLost();assert.equal(c.count,1);r.log.length=0;assert.equal(fx.render(scene,camera,admitted).sceneDraws,0);assert.equal(draws(r).length,0);
 const geo=disposed(fx.quad.geometry),mat=disposed(fx.materials.output);fx.dispose();assert.equal(geo.count,1);assert.equal(mat.count,1);
});
test('6 resize/capture uses exact dimensions, snapshot in pause, external inspector counter untouched',()=>{
 const r=mock(),fx=new RoadPostFX(r);r.info.autoReset=false;fx.render(scene,camera,admitted);const old=disposed(fx.targets.scene);r.resize(1280,720);
 const s=fx.render(scene,camera,{...admitted,overlay:'pause',snapshot:true});assert.deepEqual([s.width,s.height,s.auxWidth,s.auxHeight],[1280,720,640,360]);assert.equal(old.count,1);assert.equal(r.info.autoReset,false);assert.equal(r.info.resets,0);assert.equal(r.getRenderTarget(),null);
});
test('7 partial viewport/scissor/oversize/orthographic/custom output/non-WebGL2/external FBO baseline',()=>{
 for(const change of [
  r=>r.setViewport(new THREE.Vector4(3,0,1200,800)),r=>r.setScissorTest(true),r=>r.resize(2560,1440),r=>r.resize(2048,512),r=>{r.toneMapping=THREE.NoToneMapping;},r=>{r.gl.supported=false;},r=>{r.capabilities.isWebGL2=false;},r=>{r.capabilities.logarithmicDepthBuffer=true;},r=>{r.capabilities.reversedDepthBuffer=true;},r=>{r.xr={isPresenting:true};}
 ]) {const r=mock(),fx=new RoadPostFX(r);change(r);assert.equal(fx.render(scene,camera,admitted).mode,'off');assert.equal(draws(r).length,1);assert.equal(fx.targets,null);}
 let r=mock(),fx=new RoadPostFX(r);assert.equal(fx.render(scene,new THREE.OrthographicCamera(),admitted).mode,'off');
 r=mock();fx=new RoadPostFX(r);const external={name:'existingFBO'};r.setRenderTarget(external);fx.render(scene,camera,admitted);assert.equal(r.getRenderTarget(),external);assert.equal(draws(r).length,1);assert.equal(fx.targets,null);
});
test('8 supported 2x MSAA and no unsupported request',()=>{
 let r=mock(),fx=new RoadPostFX(r,{samples:2}),st=fx.render(scene,camera,admitted);assert.equal(st.samples,2);assert.equal(st.allocatedBytes,76723200);assert.equal(fx.targets.scene.samples,2);assert.equal(fx.targets.scene.resolveDepthBuffer,true);
 r=mock();r.gl.samples=[4];fx=new RoadPostFX(r,{samples:2});st=fx.render(scene,camera,admitted);assert.equal(st.samples,0);
});
test('9 fail safely once, restore scene and no persistent resubmission',()=>{
 let r=mock(),fx=new RoadPostFX(r);r.gl.complete=false;let st=fx.render(scene,camera,admitted);assert.equal(st.mode,'off');assert.equal(st.sceneDraws,1);assert.equal(draws(r).length,1);assert.equal(r.getRenderTarget(),null);assert.equal(r.autoClear,false);assert.equal(fx.targets,null);
 r=mock();fx=new RoadPostFX(r);r.throwOnce=true;st=fx.render(scene,camera,admitted);assert.equal(st.sceneDraws,2);assert.equal(draws(r).length,2);assert.equal(r.getRenderTarget(),null);assert.equal(fx.targets,null);r.log.length=0;assert.equal(fx.render(scene,camera,admitted).sceneDraws,1);assert.equal(draws(r).length,1);
});
test('10 strength clamping and no hidden target while direct',()=>{
 let r=mock(),fx=new RoadPostFX(r);fx.render(scene,camera,{...admitted,strength:7});assert.equal(fx.materials.output.uniforms.intensity.value,.28);fx.render(scene,camera,{...admitted,strength:-1});assert.equal(fx.materials.output.uniforms.intensity.value,0);fx.render(scene,camera,{...admitted,mode:'glow',strength:8});assert.equal(fx.materials.output.uniforms.intensity.value,.2);
 const t=fx.targets;const a=disposed(t.scene),b=disposed(t.aux),c=disposed(t.blur);fx.render(scene,camera,{...admitted,mode:'glow',night:0});assert.deepEqual([a.count,b.count,c.count],[1,1,1]);
});


test('11 default speed effect is bounded, disabled at ordinary road speed and all incompatible modes',()=>{
 assert.equal(speedMotionBlurStrength(0),0);assert.equal(speedMotionBlurStrength(80/3.6),0);
 assert.ok(speedMotionBlurStrength(130/3.6)>0&&speedMotionBlurStrength(130/3.6)<1);
 assert.equal(speedMotionBlurStrength(300/3.6),1);
 const q={...admitted,mode:'speed',motionBlur:.7};assert.equal(chooseRoadPostFX(q),'speed');
 for(const changes of [{motionBlur:0},{quality:'low'},{softwareGL:true},{mobile:true},{cameraMode:'cockpit'},{hidden:true},{overlay:'pause'},{snapshot:true},{reducedMotion:true},{planarReflection:true}])assert.equal(chooseRoadPostFX({...q,...changes}),'off');
});
test('12 speed blur one scene, one composite, bounded texture allocation, real reprojection reset',()=>{
 const r=mock(),fx=new RoadPostFX(r),cam=new THREE.PerspectiveCamera(57,16/9,.07,3800);cam.updateMatrixWorld(true);
 const q={...admitted,mode:'speed',motionBlur:.8};const first=fx.render(scene,cam,{...q,frameTime:1000});
 assert.equal(first.mode,'speed');assert.equal(first.sceneDraws,1);assert.equal(first.postDraws,1);assert.equal(first.allocatedBytes,1920*1080*12);assert.equal(fx.targets.aux,null);assert.equal(fx.targets.blur,null);assert.equal(fx.materials.output.uniforms.motionShutter.value,0);
 const targets=fx.targets;cam.position.z=-0.7;cam.updateMatrixWorld(true);fx.render(scene,cam,{...q,frameTime:1016});
 assert.equal(fx.targets,targets);assert.ok(fx.materials.output.uniforms.motionShutter.value>0);assert.notDeepEqual(fx.materials.output.uniforms.motionPreviousFromCurrent.value.elements,new THREE.Matrix4().elements);
 cam.position.z=-500;cam.updateMatrixWorld(true);fx.render(scene,cam,{...q,frameTime:1032});assert.equal(fx.materials.output.uniforms.motionShutter.value,0);
 fx.render(scene,cam,{...q,quality:'low',frameTime:1048});assert.equal(fx.targets,null);assert.equal(fx.speedPreviousTime,null);fx.dispose();
});
test('13 active-idle-active keeps targets and materials, no draws or stale motion',()=>{
 const r=mock(),fx=new RoadPostFX(r),q={...admitted,mode:'speed',motionBlur:.8};fx.render(scene,camera,{...q,frameTime:1000});fx.render(scene,camera,{...q,frameTime:1016});
 const t=fx.targets,m=fx.materials,d=disposed(t.scene);r.log.length=0;fx.idle(1032);
 assert.equal(r.log.length,0);assert.equal(fx.stats.mode,'off');assert.equal(fx.stats.allocatedBytes,t.bytes);assert.equal(fx.speedPreviousTime,null);
 fx.render(scene,camera,{...q,frameTime:1048});assert.equal(fx.targets,t);assert.equal(fx.materials,m);assert.equal(d.count,0);assert.equal(r.gl.checks,1);
 assert.equal(m.output.uniforms.motionShutter.value,0);assert.deepEqual(draws(r).map(x=>x[1]),['scene','Coastline final ACES output']);fx.dispose();assert.equal(d.count,1);
});
test('14 continuous long idle releases targets once, keeps materials; activity restarts the delay',()=>{
 const r=mock(),fx=new RoadPostFX(r),q={...admitted,mode:'speed',motionBlur:.8};fx.render(scene,camera,q);
 const t=fx.targets,m=fx.materials,d=disposed(t.scene),mat=disposed(m.output);
 fx.idle(1000);fx.idle(999+POSTFX_IDLE_RETAIN_MS);assert.equal(fx.targets,t);
 fx.render(scene,camera,q);fx.idle(1000+POSTFX_IDLE_RETAIN_MS);assert.equal(fx.targets,t);
 r.log.length=0;fx.idle(1000+2*POSTFX_IDLE_RETAIN_MS);fx.idle(2000+2*POSTFX_IDLE_RETAIN_MS);
 assert.equal(d.count,1);assert.equal(mat.count,0);assert.equal(fx.targets,null);assert.equal(fx.materials,m);assert.equal(fx.stats.allocatedBytes,0);assert.equal(m.output.uniforms.tScene.value,null);assert.equal(r.log.length,0);
 fx.render(scene,camera,q);assert.notEqual(fx.targets,t);assert.equal(fx.materials,m);fx.dispose();assert.equal(mat.count,1);
});
test('15 failure after idle reuse releases targets and materials on dispose',()=>{
 const r=mock(),fx=new RoadPostFX(r),q={...admitted,mode:'speed',motionBlur:.8};fx.render(scene,camera,q);fx.idle(1000);
 const d=disposed(fx.targets.scene),mat=disposed(fx.materials.output);r.throwOnce=true;fx.render(scene,camera,q);
 assert.equal(fx.failed,true);assert.equal(d.count,1);assert.equal(fx.targets,null);fx.dispose();assert.equal(mat.count,1);
});
