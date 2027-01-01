import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {ExteriorReflections,adaptExteriorShader} from './docs/exterior-ibl.js';
const rig=new ExteriorReflections(), car=new T.Group(), detail=new T.Group();
car.add(detail);car.userData.wheels=[1,2,3,4];
detail.userData={detailAssetKey:'apex-vela-v10',detailVariant:'hero'};
for(const name of ['glass','paint']){
 const m=new T.MeshPhysicalMaterial({name,clearcoat:1});
 detail.add(new T.Mesh(new T.PlaneGeometry(),m));
 const sh={...T.ShaderLib.physical,uniforms:{}};
 assert.ok(adaptExteriorShader(sh,rig.uniforms,name));
 assert.equal(sh.uniforms.uVela,rig.uniforms.uVela);
 assert.ok(sh.fragmentShader.includes('uRearTravel'));
 assert.equal((sh.fragmentShader.match(/float live=/g)||[]).length,1);
 assert.equal((sh.fragmentShader.match(/float paneMask=/g)||[]).length,Number(name==='glass'));
}
rig.update(car,{night:1});assert.equal(rig.uniforms.uVela.value,1);assert.equal(rig.materials.length,2);
let draws=0,rt=null;
const gl={isContextLost:()=>false,getExtension:()=>true,checkFramebufferStatus:()=>1,FRAMEBUFFER_COMPLETE:1};
const renderer={getContext:()=>gl,getRenderTarget:()=>rt,setRenderTarget:r=>rt=r,xr:{},shadowMap:{autoUpdate:true,needsUpdate:true},render(){assert.equal(car.visible,false);draws++;}};
rig.capture(renderer,{},0,true,[]);assert.equal(draws,1);assert.equal(rt,null);assert.equal(car.visible,true);
const clip=rig.uniforms.uRearClip.value;
function point(x,y){
 const ray=new T.Vector4(1.44*x,2.24*(y-.858)+.23*x*x,1,0).applyMatrix4(clip);
 return [.5+.5*ray.x/ray.w,.5+.5*ray.y/ray.w];
}
for(const x of [-.7,0,.7])for(const y of [.79,.94,1.07])for(const v of point(x,y))assert.ok(v>.045&&v<.955);
const width=(point(-.7,.79)[0]-point(.7,.79)[0])*384,height=(point(0,1.07)[1]-point(0,.79)[1])*240;
assert.ok(width>220&&height>60);console.log({width,height});
car.position.z=-1;
rig.capture(renderer,{},25,true,[]);assert.equal(draws,1);assert.equal(rig.uniforms.uRearTravel.value.z,-1);
rig.capture(renderer,{},90,true,[]);assert.equal(draws,2);assert.equal(rig.uniforms.uRearTravel.value.z,0);
rig.capture(renderer,{},120,false,[]);assert.equal(rig.uniforms.uRearWeight.value,0);
rig.reset();detail.userData.detailAssetKey='other';rig.update(car,{night:0});
assert.equal(rig.uniforms.uVela.value,0);assert.equal(rig.rear.fov,122);rig.dispose();
console.log('PASS Vela glass and paint, rear projection, capture budget, motion reprojection, downgrade and swap.');
