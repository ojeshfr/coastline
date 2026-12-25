import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {RoadMirror,RoadMirrorCamera} from './docs/road-mirror.js';
import {World} from './docs/world.js';
import {roadX,roadY,roadGrade,roadSlope} from './docs/road.js';

const near=(a,b,e,msg)=>assert.ok(Math.abs(a-b)<=e,msg+': '+a+' vs '+b);
function chaseCamera(z){
 const c=new T.PerspectiveCamera(57,16/9,.07,3800);
 c.position.set(roadX(z),roadY(z)+3,z+7);c.lookAt(roadX(z-12),roadY(z-12)+.8,z-12);c.updateMatrixWorld(true);
 return c;
}
const project=(m,p)=>{const v=new T.Vector4(p.x,p.y,p.z,1).applyMatrix4(m);return {x:v.x/v.w,y:v.y/v.w,z:v.z/v.w,w:v.w};};

// Geometry: plane matches both road tangents; reflected rays share one texel.
const mirror=new RoadMirrorCamera();
for(const z of [0,-200,-377,-900,431]){
 const camera=chaseCamera(z);assert.ok(mirror.setFrom(camera,z));
 const n=mirror.plane.normal;
 near(n.dot(new T.Vector3(roadSlope(z),roadGrade(z),1)),0,1e-9,'along-road tangent');
 near(n.x,0,1e-12,'zero bank');
 near(mirror.plane.distanceToPoint(camera.position),-mirror.plane.distanceToPoint(mirror.camera.position),1e-9,'mirrored height');
 for(const [ahead,side,height] of [[14,-3,2],[22,4,5],[30,0,1]]){
  const zz=z-ahead,object=new T.Vector3(roadX(zz)+side,roadY(zz)+height,zz);
  const image=object.clone().addScaledVector(n,-2*mirror.plane.distanceToPoint(object));
  const a=mirror.plane.distanceToPoint(camera.position),b=mirror.plane.distanceToPoint(image);
  const surface=camera.position.clone().lerp(image,a/(a-b));
  near(mirror.plane.distanceToPoint(surface),0,1e-8,'hit on plane');
  const s=project(mirror.vp,surface),o=project(mirror.vp,object);
  near(s.x,o.x,1e-6,'reflected u');near(s.y,o.y,1e-6,'reflected v');
  assert.ok(o.z>=-1&&o.z<=1,'object above the road is kept');
  const below=project(mirror.vp,image);assert.ok(below.w<=0||below.z<-1,'geometry below the road is clipped');
 }
}
assert.equal(mirror.setFrom(chaseCamera(0),NaN),false);

// Lifecycle with a recording renderer.
function fixture({fail=false,cost=1}={}){
 const scene=new T.Scene(),background=new T.Color(1,0,0);scene.background=background;
 const mat=()=>new T.MeshBasicMaterial();
 const world={root:new T.Group(),tiles:new Map(),roadMatHigh:mat(),roadMatLow:mat(),foamMat:mat()};
 const road=new T.Mesh(new T.BoxGeometry(),world.roadMatHigh),foam=new T.Mesh(new T.BoxGeometry(),world.foamMat),prop=new T.Mesh(new T.BoxGeometry(),mat());
 world.water=new T.Mesh(new T.BoxGeometry(),mat());world.root.add(road,foam,prop,world.water);scene.add(world.root);
 const sky=new T.Mesh(new T.SphereGeometry(3200,8,6),mat());sky.renderOrder=1000;scene.add(sky);
 const vehicle=new T.Group();scene.add(vehicle);
 let clock=0,targetNow=null;
 const state={viewport:new T.Vector4(0,0,1920,1080),scissor:new T.Vector4(1,2,3,4),scissorTest:true,color:new T.Color(.2,.3,.4),alpha:.8};
 const log={renders:0};
 const renderer={autoClear:true,xr:{enabled:true},shadowMap:{autoUpdate:false,needsUpdate:true},extensions:{has:()=>true},
  getDrawingBufferSize:v=>v.set(1920,1080),getRenderTarget:()=>targetNow,setRenderTarget:t=>{targetNow=t;},
  getViewport:v=>v.copy(state.viewport),setViewport:v=>state.viewport.copy(v),getScissor:v=>v.copy(state.scissor),setScissor:v=>state.scissor.copy(v),
  getScissorTest:()=>state.scissorTest,setScissorTest:v=>{state.scissorTest=v;},getClearColor:c=>c.copy(state.color),getClearAlpha:()=>state.alpha,
  setClearColor:(c,a)=>{state.color.set(c);state.alpha=a;},clear(){},
  render(){
   log.renders++;clock+=cost;
   assert.ok(!road.visible&&!foam.visible&&!world.water.visible&&!vehicle.visible,'excluded from capture');
   assert.ok(prop.visible&&sky.visible,'scene and sky captured');
   assert.equal(renderer.shadowMap.needsUpdate,false);assert.equal(mirrorUnderTest.uniforms.uRoadMirrorMap.value,null,'no feedback');
   if(fail)throw new Error('submission failed');
  }};
 const mirrorUnderTest=new RoadMirror(renderer,scene,world,{clock:()=>clock});
 const camera=chaseCamera(0),compile=world.roadMatHigh.onBeforeCompile;
 const run=(patch={})=>mirrorUnderTest.update(camera,{now:1000,z:0,speed:0,wetness:.9,fps:0,sky,excluded:[vehicle],...patch});
 const restored=()=>{
  assert.equal(targetNow,null);assert.equal(renderer.autoClear,true);assert.equal(renderer.xr.enabled,true);
  assert.equal(renderer.shadowMap.needsUpdate,true);assert.equal(renderer.shadowMap.autoUpdate,false);
  assert.ok(state.viewport.equals(new T.Vector4(0,0,1920,1080))&&state.scissor.equals(new T.Vector4(1,2,3,4))&&state.scissorTest);
  assert.ok(state.color.equals(new T.Color(.2,.3,.4))&&state.alpha===.8);assert.equal(scene.background,background);
  assert.ok(road.visible&&foam.visible&&world.water.visible&&vehicle.visible);
  assert.ok(sky.position.lengthSq()===0&&sky.scale.x===1&&sky.renderOrder===1000&&sky.material.depthTest);
 };
 return {m:mirrorUnderTest,world,log,run,restored,compile};
}

let f=fixture();
assert.equal(f.run({wetness:0}),false);assert.equal(f.m.target,null);assert.equal(f.log.renders,0);assert.equal(f.world.roadMatHigh.onBeforeCompile,f.compile,'dry leaves material alone');
assert.equal(f.run(),true);f.restored();
assert.equal(f.m.target.width,634);assert.ok(f.m.target.height<=640);assert.notEqual(f.world.roadMatHigh.onBeforeCompile,f.compile);
assert.equal(f.run({now:1500}),true);assert.equal(f.log.renders,1,'parked reuse');
assert.equal(f.run({now:2100}),true);assert.equal(f.log.renders,2,'parked refresh');
assert.equal(f.run({now:2116,speed:12}),false);assert.equal(f.m.target,null);assert.equal(f.m.uniforms.uRoadMirrorMix.value,0);
assert.equal(f.run({now:2132,wetness:.1}),false);assert.equal(f.world.roadMatHigh.onBeforeCompile,f.compile);
f.m.dispose();assert.equal(f.run({now:9000}),false);assert.equal(f.m.target,null);

f=fixture({fail:true});
assert.equal(f.run(),false);f.restored();assert.equal(f.m.target,null);assert.equal(f.m.getStatus().patched,false);
assert.equal(f.run({now:1100}),false);assert.equal(f.log.renders,1,'backoff');

// Moving: needs a stable budget; a slow capture backs off.
f=fixture({cost:9});
let now=1000;for(;now<2900;now+=16)f.run({now,speed:3,fps:60});
assert.equal(f.log.renders,0,'stabilizing');
for(;now<3600;now+=16)f.run({now,speed:3,fps:60});
assert.equal(f.log.renders,2,'warm-up then one over budget');assert.equal(f.m.target,null);assert.equal(f.m.uniforms.uRoadMirrorMix.value,0);

// Shader patch against the real High road material.
const world=new World(new T.Scene(),'high');
const compileShader=()=>{const s={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};world.roadMatHigh.onBeforeCompile(s);return s;};
const before=compileShader(),key=world.roadMatHigh.customProgramCacheKey();
const real=new RoadMirror(null,new T.Scene(),world);real._patch();
const patched=compileShader();
assert.ok(patched.fragmentShader.includes('ROAD-MIRROR-BEGIN')&&patched.uniforms.uRoadMirrorMap);
assert.ok(patched.fragmentShader.indexOf('ROAD-MIRROR-END')<patched.fragmentShader.indexOf('#include <opaque_fragment>'));
assert.notEqual(world.roadMatHigh.customProgramCacheKey(),key);
real.disable();
assert.equal(compileShader().fragmentShader,before.fragmentShader,'byte-identical prior shader');
assert.equal(world.roadMatHigh.customProgramCacheKey(),key);
real.dispose();world.dispose();
console.log('qa-road-mirror: ok');
