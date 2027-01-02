import assert from 'node:assert/strict';
import {Scene,Group} from './docs/vendor/three.module.js';
import {DriftEffects} from './docs/drift-effects.js';
import {roadX,roadSlope} from './docs/road.js';

const weather=Object.freeze({snow:.92,rain:0,day:.1});
function drive(quality,hz,slip,amount){
 const scene=new Scene(),car=new Group(),fx=new DriftEffects(scene,{quality});
 const wheels=car.userData.wheels=[];
 for(const z of [-1.4,1.2])for(const x of [-.8,.8]){
  const w=new Group();car.add(w);w.position.set(x,0,z);wheels.push(w);
 }
 const pose=(z,speed)=>Object.freeze({speed,z,x:roadX(z),heading:Math.atan(roadSlope(z)),velocityHeading:Math.atan(roadSlope(z))-slip,slipAngle:slip,rearSlip:slip,snowSpray:amount});
 const present=options=>fx.present({quality,weather,...options});
 let max=0,clusters=0,peakDraws=0,mean=0,n=0;
 for(let j=0;j<hz*2;j++){
  fx.step(pose(-20*j/hz,21),car,1/hz,weather);present();
  const stat=fx.stats();
  max=Math.max(max,stat.snowActive);peakDraws=Math.max(peakDraws,stat.drawCalls);
  assert.equal(stat.marks+stat.dust+stat.smoke,0);
  const [birth,v,data]=fx._partAttrs;
  for(let i=0;i<fx._pNum;i++){
   if(data.getW(i)!==4||birth.getW(i)+v.getW(i)<=fx._clock)continue;
   assert.ok(v.getW(i)<=.521&&v.getW(i)>0);
   assert.ok(v.getY(i)>0);
   const a=Math.atan(roadSlope(birth.getZ(i)));
   mean+=Math.cos(a)*v.getX(i)-Math.sin(a)*v.getZ(i);n++;
   if(j===hz*2-1)clusters++;
  }
 }
 const total=fx.stats().snow;
 present({cockpit:true});assert.equal(fx.particles.visible,false);
 present({enabled:false});assert.equal(fx.particles.visible,false);
 fx.reset();present();assert.equal(fx.stats().snowActive,0);
 const rest=pose(-40,0);
 for(let i=0;i<24;i++)fx.step(rest,car,1/60,weather);
 assert.equal(fx.stats().snow,0);
 const moving=pose(-41,22);
 fx.step(moving,car,1/60,weather,true);assert.equal(fx.stats().snow,0);
 fx.step({...moving,reversing:true},car,1/60,weather);assert.equal(fx.stats().snow,0);
 for(let i=0;i<25;i++)fx.step(moving,car,1/60,{snow:0,rain:1});
 assert.equal(fx.stats().snow,0);
 for(let i=0;i<12;i++)fx.step(moving,car,1/60,weather);
 fx.setQuality(quality,true);
 fx.step(moving,car,1/60,weather);present({reducedMotion:true});
 assert.equal(fx.particles.visible,false);assert.equal(fx.stats().snowActive,0);
 fx.dispose();assert.equal(scene.children.length,0);
 return {max,clusters,total,peakDraws,mean:n?+(mean/n).toFixed(3):0};
}
for(const quality of ['low','high']){
 const samples=[30,60,120].map(hz=>drive(quality,hz,.37,.88));
 const a=samples[1],b=drive(quality,60,-.37,.88),c=drive(quality,60,0,.23);
 console.log(quality,{...a,opposite:b.mean,straight:c.total,rates:samples.map(s=>s.total)});
 assert.ok(samples.every(s=>s.clusters>0&&s.max<=(quality==='low'?18:68)));
 assert.ok(a.mean>1&&b.mean< -1&&a.total>c.total&&a.peakDraws===1);
 assert.ok(samples.every(s=>Math.abs(s.total-a.total)<=8));
 assert.deepEqual(a,drive(quality,60,.37,.88));
}
console.log('Spray direction, slip, rates, draw limits, rest, impact, reverse, rain, camera, reset and reduced motion passed');
