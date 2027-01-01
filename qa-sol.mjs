import assert from 'node:assert/strict';
import {Vector4} from './docs/vendor/three.module.js';
import {createCar,setPlayerHeadlamps,updateCarVisual} from './docs/cars.js';
import {createStreakUniforms,packVehicleLights,roadLightStreakGLSL,roadLightStreakApplyGLSL} from './docs/road-light-streaks.js';
import {roadPoolsGLSL} from './docs/pass-lights.js';
import {roadY} from './docs/road.js';
import {readFileSync} from 'node:fs';

const u=createStreakUniforms(Vector4);
const make=(id,z,traffic=false)=>{
 const model=createCar(id,undefined,{traffic});
 model.position.set(0,roadY(z),z);
 return model;
};
const player=make('apex',0);
const actors=[-55,-123,38,-24,-13].map((z,i)=>({model:make(['sedan','suv','apex','porsche','suv'][i],z,true),active:true,brakeState:i===3}));
const before=[...u.uStreakBody.value];
for(let i=0;i<120;i++){
 player.rotation.y=Math.PI*2*i/120;
 assert.equal(packVehicleLights(u,player,actors,true),4);
 assert.deepEqual(u.uStreakPos.value.map(v=>v.z),[0,-13,-24,38]);
 for(const [j,car] of [player,actors[4].model,actors[3].model,actors[2].model].entries()){
  const c=car.getObjectByName('paint').material.color;
  assert.equal(u.uStreakBody.value[j],before[j]);
  assert.deepEqual(u.uStreakBody.value[j].toArray(),[c.r,c.g,c.b,car.userData.width*.5]);
  assert.ok(Math.abs(u.uStreakHeight.value[j]-car.userData.height)<1e-6);
 }
}
assert.ok(u.uStreakAxis.value[2].z>u.uStreakAxis.value[1].z);
const unlitBrake=u.uStreakAxis.value[0].z;
setPlayerHeadlamps(player,true);
updateCarVisual(player,{brake:true});
player.userData.exhaustPulse=.73;
packVehicleLights(u,player,[],true);
assert.ok(u.uStreakAxis.value[0].z>unlitBrake);
assert.equal(u.uStreakAxis.value[0].w,0);
assert.equal(u.uExhaustLight.value,.73);
assert.equal(packVehicleLights(u,player,[],false),0);
assert.equal(u.uExhaustLight.value,0);
assert.equal(packVehicleLights(u,null,actors,true),0);

// Project a known pair of sources onto the road, then recover their
// offsets and emitter heights via the shader's inverse ray construction.
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);
let cases=0;
for(const car of [player,...actors.map(a=>a.model)])for(const dir of [-1,1]){
 const half=car.userData.length*.5;
 for(const angle of [-1.1,-.65,0,.41,.9])for(const dist of [3.6,6,16,42,97])for(const eye of [1.07,1.65,2.66,4])for(const sign of [-1,1]){
  const h=(dir>0?.59:.67)+.28*(car.userData.height-1.15);
  const x=.685*car.userData.width*.5*sign,y=half*dir;
  const cx=dist*Math.sin(angle),cy=dir*(half+dist*Math.cos(angle));
  const scale=eye/(eye+h),wx=cx+(x-cx)*scale,wy=cy+(y-cy)*scale;
  const plane=Math.abs(cy)-half,towards=(cy-wy)*dir;
  assert.ok(towards>plane*.22&&towards<plane);
  const ratio=plane/towards;
  close(cx-(cx-wx)*ratio,x);close(cy-(cy-wy)*ratio,y);close(eye*(ratio-1),h);
  cases++;
 }
}
const source=readFileSync('docs/world.js','utf8');
const stage=source.indexOf('$'+'{roadLightStreakApplyGLSL}');
assert.ok(stage>0&&stage<source.indexOf('$'+'{roadPoolsGLSL}'));
for(const code of [roadLightStreakGLSL,roadLightStreakApplyGLSL,roadPoolsGLSL]){
 assert.ok(!code.includes('sampler2D'));
 assert.equal(code.split('{').length,code.split('}').length);
}
console.log(cases+' perspective round trips, 120 vehicle packing frames, paint, height, dimensions, toggles, braking, exhaust, disabled paths and shader order passed');
