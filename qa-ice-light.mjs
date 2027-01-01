import {Vector4,Scene} from './docs/vendor/three.module.js';
import {SnowTracks} from './docs/snow-tracks.js';
import {createStreakUniforms,packVehicleLights} from './docs/road-light-streaks.js';
import {Exhaust} from './docs/afterfire.js';
import assert from 'node:assert/strict';
const u=createStreakUniforms(Vector4);
const p={position:{x:12,y:1,z:-32},rotation:{y:.33},userData:{length:4.54,tailLights:{material:{color:{g:1}}}},children:[{name:'bulbs'}]};
const pulse=new Exhaust();
pulse.step({gear:1,targetGear:2,shiftCount:1,shifting:true,rpm:7850,redline:8000},1,21,1/60,true);
p.userData.exhaustPulse=pulse.flash();
assert.equal(packVehicleLights(u,p,[],true),1);assert.equal(u.uExhaustLight.value,1);
for(const [v,expected] of [[.5,.5],[2,1],[-1,0],[NaN,0],[undefined,0]]){
 p.userData.exhaustPulse=v;
 packVehicleLights(u,p,[],true);assert.equal(u.uExhaustLight.value,expected);
}
p.userData.exhaustPulse=1;
for(const [player,enabled] of [[p,false],[null,true]]){
 packVehicleLights(u,p,[],true);
 assert.equal(packVehicleLights(u,player,[],enabled),0);
 assert.equal(u.uExhaustLight.value,0);
}
const scene=new Scene(),traces=new SnowTracks(scene);
const capacity=traces.mesh.geometry.getAttribute('trackData').count;
for(let i=0;i<capacity*3;i++)traces._emit(0,-3,.2,-3,0,-4,.2,-4,.55,.36,0);
assert.ok(traces.mesh.geometry.getAttribute('trackData').array.every(Number.isFinite));
assert.equal(scene.children.length,1);
traces.setQuality('low');assert.equal(traces.mesh.visible,false);
traces.dispose();assert.equal(scene.children.length,0);
console.log('Exhaust spill bounds, disabled lighting, '+capacity+' snow ribbon slots and disposal passed');
