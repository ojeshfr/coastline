import assert from 'node:assert/strict';import * as T from './docs/vendor/three.module.js';
import {PlanarCamera,ScenicPlanarReflections,oceanViewHint} from './docs/scenic-planar.js';
import {createCoastalWater,waterFragment,planarWaterFragment} from './docs/coastal-water.js';import {World} from './docs/world.js';import {roadX,roadY,roadSlope} from './docs/road.js';import {CameraRig} from './docs/camera-rig.js';
const c=new T.PerspectiveCamera(57,16/9,.07,3800);c.position.set(0,8,15);c.lookAt(0,-11.6,-20);c.updateMatrixWorld();
const plan=new PlanarCamera(),p=new T.Vector3(),u=new T.Vector4();
assert.ok(plan.setFrom(c));assert.ok(Math.abs(plan.camera.position.y-(-31.2))<1.e-9);
for(let i=0;i<50;i++){
 const z=-10-i;for(const [y,above] of [[-11.4,true],[-11.8,false]]){
  u.set(0,y,z,1).applyMatrix4(plan.vp);if(u.w<=0)continue;
  assert.equal(u.z>=-u.w,above,JSON.stringify({y,z,clip:u.toArray()}));
 }
}
assert.ok(oceanViewHint(c,()=>-20)>.35);assert.equal(oceanViewHint(c,()=>100),0);
const road={uRoadCloud:{value:0},uRoadRain:{value:0},uRoadMist:{value:0},uRoadSunDir:{value:new T.Vector3(0,1,0)},uRoadSkyZenith:{value:new T.Color()},uRoadSkySun:{value:new T.Color()}};
const surf=createCoastalWater(road),scene=new T.Scene(),foam=new T.Mesh(new T.PlaneGeometry(),surf.surf),water=new T.Mesh(new T.PlaneGeometry(),surf.water),sky=new T.Mesh(),root=new T.Group();root.add(water,foam);scene.add(root,sky);scene.background=new T.Color(0x998877);
const world={waterMat:surf.water,water,foamMat:surf.surf,root,planarSurfaceHeight(){return -20;}};
let ms=0,calls=0,clears=0,fail=false,expensive=false,loss=false;
const mock={
 current:null,clearColor:new T.Color(0x115533),clearAlpha:.72,viewport:new T.Vector4(2,3,1920,1080),scissor:new T.Vector4(3,4,1800,990),scissorTest:true,autoClear:true,
 xr:{enabled:true},shadowMap:{autoUpdate:false,needsUpdate:true},extensions:{has:()=>true},domElement:{addEventListener(){},removeEventListener(){}},
 getContext:()=>({isContextLost:()=>loss}),getDrawingBufferSize:v=>v.set(1920,1080),getRenderTarget(){return this.current;},setRenderTarget(x){this.current=x;},
 getClearAlpha(){return this.clearAlpha;},getClearColor(c){return c.copy(this.clearColor);},setClearColor(c,a){this.clearColor.set(c);this.clearAlpha=a;},
 getScissorTest(){return this.scissorTest;},setScissorTest(v){this.scissorTest=v;},getViewport(v){return v.copy(this.viewport);},setViewport(v){this.viewport.copy(v);},getScissor(v){return v.copy(this.scissor);},setScissor(v){this.scissor.copy(v);},
 clear(){clears++;assert.equal(this.clearAlpha,0);},render(sc,cam){
  assert.ok(this.current);assert.equal(this.current.width,480);assert.equal(this.current.height,270);assert.equal(this.current.samples,0);assert.ok(cam.isPerspectiveCamera);assert.equal(water.visible,false);assert.equal(foam.visible,false);assert.equal(sky.visible,false);assert.equal(sc.background,null);assert.equal(surf.water.uniforms.uPlanarMap.value,null);assert.equal(this.shadowMap.needsUpdate,false);assert.equal(this.xr.enabled,false);ms+=expensive?7.5:2.;calls++;if(fail)throw Error('capture failure');
 }
};
const opt=new ScenicPlanarReflections(mock,scene,world,{clock:()=>ms});
const opts={enabled:true,accelerated:true,chase:true,driving:true,fps:60,speed:0,excluded:[sky]};
assert.equal(surf.water.fragmentShader,waterFragment);
let t=0;for(;t<4000;t+=1000/60)opt.update(c,{now:t,...opts});
assert.equal(surf.water.fragmentShader,planarWaterFragment);assert.ok(calls>=7&&calls<=10);assert.ok(opt.getStatus().active);assert.equal(opt.target.texture.type,T.HalfFloatType);
assert.equal(mock.current,null);assert.equal(mock.clearAlpha,.72);assert.equal(mock.clearColor.getHex(),0x115533);assert.equal(mock.scissorTest,true);assert.deepEqual(mock.viewport.toArray(),[2,3,1920,1080]);assert.deepEqual(mock.scissor.toArray(),[3,4,1800,990]);assert.equal(mock.xr.enabled,true);assert.equal(mock.shadowMap.needsUpdate,true);assert.equal(water.visible,true);assert.equal(foam.visible,true);assert.equal(sky.visible,true);assert.ok(scene.background.isColor);
const firstCalls=calls;let disposed=0;opt.target.addEventListener('dispose',()=>disposed++);
opt.update(c,{now:t,...opts,otherPass:true});assert.equal(calls,firstCalls);assert.equal(opt.target,null);assert.equal(surf.water.uniforms.uPlanarMap.value,null);assert.equal(disposed,1);assert.equal(surf.water.fragmentShader,waterFragment);
for(;t<6800;t+=1000/60)opt.update(c,{now:t,...opts});
assert.ok(opt.target);opt.update(c,{now:t,...opts,chase:false});assert.equal(opt.target,null);
for(;t<9500;t+=1000/60)opt.update(c,{now:t,...opts});
assert.ok(opt.target);opt.update(c,{now:t,...opts,speed:22});assert.equal(opt.target,null);
for(;t<12100;t+=1000/60)opt.update(c,{now:t,...opts});
assert.ok(opt.target);expensive=true;for(;t<12600;t+=1000/60)opt.update(c,{now:t,...opts});
assert.equal(opt.target,null);assert.ok(['capture cost','cooldown'].includes(opt.reason));
expensive=false;for(;t<23200;t+=1000/60)opt.update(c,{now:t,...opts});
assert.ok(opt.target);fail=true;for(;t<23800;t+=1000/60)opt.update(c,{now:t,...opts});
assert.equal(opt.target,null);assert.equal(mock.current,null);assert.equal(mock.shadowMap.needsUpdate,true);assert.equal(water.visible,true);assert.equal(foam.visible,true);assert.equal(sky.visible,true);assert.equal(mock.xr.enabled,true);fail=false;
loss=true;opt.update(c,{now:t,...opts});assert.equal(opt.target,null);assert.equal(surf.water.uniforms.uPlanarMap.value,null);loss=false;opt.dispose();opt.dispose();
const score={cameraProjectionAboveBelow:100,mockCaptures:calls,clears,firstFourSeconds:firstCalls,successfulCaptureGate:'4Hz',checkedStateRestoration:true};
const cmap=new World(new T.Scene(),'high');
const rig=new CameraRig();const gameCases=[];
for(const z of [0,-96,-192,-288,-384,-440,-576,-864,-1056,-1248,-1536,-1728,-1920,-2112,-2304,-2496,-2688,-2880,-3072,-3264,-3455]){
 cmap.update(z,0);
 for(const chaseStyle of ['close','wide']){
  const x=roadX(z)+5.25,sim={x,z,heading:Math.atan(roadSlope(z)),speed:0,steer:0,lateralSpeed:0,shake:0,distance:Math.abs(z),acceleration:0,lateralAcceleration:0};
  rig.reset();rig.update(c,sim,{dt:1/60,mode:'chase',carHeight:1.25,aspect:16/9,first:true,chaseStyle});c.updateProjectionMatrix();c.updateMatrixWorld(true);
  const fraction=oceanViewHint(c,(x,z)=>cmap.planarSurfaceHeight(x,z));gameCases.push({z,chaseStyle,fraction});
 }
}
cmap.update(-440,0);const x=roadX(-440),y=roadY(-440);c.position.set(x-34,y+3,-440);c.lookAt(x-105,y-17,-504);c.updateMatrixWorld(true);const scenic=oceanViewHint(c,(x,z)=>cmap.planarSurfaceHeight(x,z));assert.ok(scenic>=.1);
score.scenicOverlookCoverage=scenic;score.gameCases=gameCases;score.maxActualChaseCoverage=Math.max(...gameCases.map(x=>x.fraction));score.eligibleChaseCases=gameCases.filter(v=>v.fraction>=.1).length;
console.log('PASS real oblique projection and bounded viewport/target lifecycle, eligible high chase coast samples:',score.eligibleChaseCases,'of',gameCases.length);cmap.dispose();water.geometry.dispose();foam.geometry.dispose();surf.water.dispose();surf.surf.dispose();
