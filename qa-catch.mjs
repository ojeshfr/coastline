import {stepSteering} from './docs/driving.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {GARAGE_CAR_TYPES} from './docs/cars.js';
import assert from 'node:assert/strict';

const before=process.argv[2]?(await import(process.argv[2])).stepSteering:null;
const surfaces=[{snow:0,wetness:0},{snow:.92,wetness:0},{snow:0,wetness:.98,rain:.88}];
function run(step,car,env,direction,hz,analog=false){
 const z=-15,s={z,x:roadX(z),offset:0,y:roadY(z),heading:Math.atan(roadSlope(z)),distance:0,speed:analog?52:22};
 const tx=analog?.2:1;
 let cross=Infinity,entry=0,initial=0,steeringAtRelease=0,maxTravel=0,settle=Infinity,peak=0;
 for(let i=0;i<2*hz;i++){
  const t=i/hz;
  const steer=t<.4?direction*tx:t<.6?-direction*tx:0;
  step(s,car,{gas:.66,brake:0,steer,handbrake:!analog&&t<.1?1:0},1/hz,'freeroam',env);
  if(t<.4){entry=Math.max(entry,Math.abs(s.slipAngle)); initial=s.steer;}
  else if(direction*s.steer<=0)cross=Math.min(cross,t+1/hz-.4);
  if(t>=.4&&Math.abs(s.slipAngle)<.05)settle=Math.min(settle,t+1/hz-.4);
  if(t<.6)steeringAtRelease=s.steer;
  maxTravel=Math.max(maxTravel,Math.abs(s.offset));peak=Math.max(peak,Math.abs(s.slipAngle));
  assert.ok(Number.isFinite(s.distance+s.heading+s.x+s.steer)&&Math.abs(s.steer)<=1&&Math.abs(s.slipAngle)<=.541);
  assert.ok(s.tyreUtilization<=1.000001);
 }
 return {cross,entry,initial,steeringAtRelease,settle,maxTravel,peak,speed:s.speed};
}
const sums={trials:0,cross:0,settle:0,peak:0};
if(before)Object.assign(sums,{oldCross:0,oldSettle:0,oldPeak:0});
for(const car of GARAGE_CAR_TYPES)for(const surface of surfaces)for(const sign of [-1,1]){
 const trials=[30,60,120].map(hz=>run(stepSteering,car,surface,sign,hz));
 const [low,a,high]=trials;
 // A real yaw response can peak after countersteer starts. Check the
 // entire slide and ensure the driver can catch it on every surface.
 assert.ok(a.cross<=.05+1e-6&&a.entry>.06&&a.peak>.105&&a.settle<.55,JSON.stringify(a));
 assert.ok(Math.abs(high.maxTravel-low.maxTravel)<.005,JSON.stringify({low,high}));
 const stick=run(stepSteering,car,surface,sign,60,true);
 assert.ok(Math.abs(stick.initial)>.1&&Math.abs(stick.initial)<.16);
 if(before){
  const b=run(before,car,surface,sign,60);
  sums.oldCross+=b.cross;sums.oldSettle+=b.settle;sums.oldPeak+=b.peak;
 }
 sums.trials++;
 sums.cross+=a.cross;sums.settle+=a.settle;sums.peak+=a.peak;
}
for(const k of Object.keys(sums))if(k!=='trials')sums[k]/=sums.trials;
console.log('Countersteer and analog steering checks',sums);
