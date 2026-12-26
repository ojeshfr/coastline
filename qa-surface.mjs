import assert from 'node:assert/strict';
import {stepSpeed,gradeAlongAcceleration,wetGripFactor,stepSteering} from './docs/driving.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {CAR_TYPES} from './docs/cars.js';
import {Traffic} from './docs/traffic.js';
import {Powertrain} from './docs/powertrain.js';
const modes=['assisted','manual','drift'],wet={wetness:1,grade:0,heading:0,gradeGravity:true},dry={...wet,wetness:0};
const stop=(car,hz,surface)=>{let v=100/3.6,d=0;for(let n=0;v>0&&n<20*hz;n++){const next=stepSpeed(car,v,0,1,1/hz,surface);d+=(v+next)/2/hz;v=next;}assert.equal(v,0);return d};
for(const c of CAR_TYPES)for(const hz of [30,60,120]){const a=stop(c,hz,dry),b=stop(c,hz,wet);assert.ok(b/a>1.15&&b/a<1.5);assert.equal(wetGripFactor(100/3.6,0),1);assert.ok(wetGripFactor(100/3.6,1)<1);let v=60/3.6;const up=stepSpeed(c,v,0,0,1/hz,{...dry,grade:-.04}),down=stepSpeed(c,v,0,0,1/hz,{...dry,grade:.04});assert.ok(up<down);}
assert.ok(gradeAlongAcceleration(.04)>0&&gradeAlongAcceleration(-.04)<0);assert.ok(Math.abs(gradeAlongAcceleration(.04,Math.PI/2))<1e-9);
let frames=0;
for(const car of CAR_TYPES)for(const mode of modes)for(const wetness of [0,1]){const z=-300,sim={x:roadX(z)+5.25,y:roadY(z),z,heading:Math.atan(roadSlope(z)),offset:5.25,speed:0,distance:0,steer:0,lateralSpeed:0,shake:0};const traffic=new Traffic({add(){}},'medium'),tx=new Powertrain(car,0);traffic.reset(z);for(let i=0;i<600;i++){const dt=1/60,brake=i>450?.65:0,gas=tx.beginStep(car,sim.speed,i<450?1:0,brake,dt),s={wetness,gradeGravity:true};stepSteering(sim,car,{gas,brake,steer:i>180&&i<240?.12:0,handbrake:mode==='drift'&&i>200&&i<220?.8:0},dt,mode,s);const r=traffic.update(sim,dt,s);assert.ok([sim.x,sim.y,sim.z,sim.speed,sim.distance].every(Number.isFinite));assert.ok(sim.speed>=0);if(r.collision)sim.speed*=.42;frames++;}}
console.log(`PASS wet brake calibration and grade gravity for ${CAR_TYPES.length} cars at 3 update rates; ${frames} active physics and wet traffic ticks.`);
