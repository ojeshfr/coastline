import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {Traffic} from './docs/traffic.js';
import {roadX,roadSlope} from './docs/road.js';
import {curveAccel,curveComfort,roadCurvature,CURVE_COMFORT,CURVE_MAX_DECEL} from './docs/traffic-curve-speed.js';

// The tightest point of the real road in a long window.
let peakZ=0,peak=0;
for(let z=-6000;z<=0;z++){const k=roadCurvature(z);if(k>peak){peak=k;peakZ=z;}}
assert.ok(peak>.0026&&peak<.0033,'unexpected road curvature '+peak);

// Straight road: exactly no effect, at any speed, direction, class or weather.
const flat=()=>.2,unit=()=>Math.hypot(1,.2);
for(const type of Object.keys(CURVE_COMFORT))for(const v of [0,20,60])for(const dir of [-1,1])for(const wet of [0,1])
  assert.equal(curveAccel(0,dir,v,type,2,wet,flat,unit),2);

assert.equal(curveComfort('van'),1.9);assert.equal(curveComfort('apex'),3);
assert.ok(curveComfort('van',1)<1.9&&curveComfort('apex',1)<3);
// Binding in the bend, bounded above the brake-lamp threshold, stricter when wet.
const dry=curveAccel(peakZ,-1,30,'van',2,0),rain=curveAccel(peakZ,-1,30,'van',2,1);
assert.ok(dry<0&&rain<=dry&&rain>=-CURVE_MAX_DECEL&&CURVE_MAX_DECEL<1);

// One isolated actor driving north (dir -1) into the tightest bend. The player
// trails it in the far lane so it never becomes a leader or follower.
function drive({hz=60,wetness=0,v=31,seconds=14}={}){
  const t=new Traffic(new T.Scene(),'high');t._count=1;
  const a=t.actors[0],z=peakZ+220,lane=2,lateral=1.75;
  Object.assign(a,{active:true,dir:-1,type:'sedan',lane,target:lane,z,x:roadX(z)+lateral,lateral,v,
    desired:31.3,headway:1.5,maxAccel:2,acc:0,drive:0,relax:1e9,brain:0,wander:0,route:null,commit:false,
    signalLead:0,signalOn:false,signalSide:0,brakeState:null,haveRelative:false,touch:false});
  const dt=1/hz,surface={wetness};
  let minV=v,maxLat=0,minAcc=0,braked=false;
  t._z=z+60;
  for(let n=0;n<seconds*hz;n++){
    const pz=a.z+60;
    t.update({x:roadX(pz)-5.25,z:pz,speed:0,heading:Math.atan(roadSlope(pz)),lateralSpeed:0},dt,surface);
    assert.ok(a.active);
    minV=Math.min(minV,a.v);minAcc=Math.min(minAcc,a.acc);braked||=!!a.brakeState;
    maxLat=Math.max(maxLat,a.v*a.v*roadCurvature(a.z));
  }
  return {t,a,minV,maxLat,minAcc,braked};
}

// Real tight curve: eases off early enough, without ever touching the brakes.
const bend=drive();
assert.ok(bend.a.z<peakZ,'never reached the bend');
assert.ok(bend.minV<30,'did not slow: '+bend.minV);
assert.ok(bend.maxLat<=2.45*1.12,'lateral '+bend.maxLat);
assert.ok(!bend.braked&&bend.minAcc>-1,'brake lamps from curve comfort: '+bend.minAcc);

// Wet: lower bend speed. Start below wet cruise so weather alone does not brake.
const sunny=drive({v:26.5}),wet=drive({v:26.5,wetness:1});
assert.ok(wet.minV<sunny.minV-.5,`wet ${wet.minV} dry ${sunny.minV}`);
assert.ok(!wet.braked);

// Fixed frame rates agree.
for(const hz of [30,120]){
  const other=drive({hz});
  assert.ok(Math.abs(other.a.v-bend.a.v)<.5,`speed at ${hz} Hz`);
  assert.ok(Math.abs(other.a.z-bend.a.z)<5,`position at ${hz} Hz`);
  assert.ok(!other.braked);
}

// Parity: well below bend speed _sense matches the exempt (routed) result even in
// the tightest curve; above it only the ordinary highway car is held back.
const {t,a}=drive({seconds:0});
const sense=(v,route)=>{Object.assign(a,{z:peakZ,v,route,desired:40});
  return t._sense(a,a.lane,{z:peakZ+60,predOffset:-5.25,laneMargin:1.96,roadSpeed:0,longHalf:2.24},-5.25);};
assert.equal(sense(15,null),sense(15,'on'));
assert.ok(sense(32,null)<sense(32,'on'));
console.log(`PASS V136 traffic curve speed: peak radius ${(1/peak).toFixed(0)} m, lateral ${bend.maxLat.toFixed(2)} m/s2, dry/wet minimum ${sunny.minV.toFixed(1)}/${wet.minV.toFixed(1)} m/s.`);
