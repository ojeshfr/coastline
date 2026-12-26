// Deterministic free-roam checks: actual physics, traffic, camera, HUD route,
// 3D streaming and Canvas projection. No browser, GPU or network involved.
import assert from 'node:assert/strict';
import * as THREE from './docs/vendor/three.module.js';
import {stepSteering,routeDirection,resetDriftState} from './docs/driving.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {CAR_TYPES} from './docs/cars.js';
import {Traffic} from './docs/traffic.js';
import {CameraRig} from './docs/camera-rig.js';
import {buildRoutePreview,resolveHudPresentation} from './docs/hud-v8.js';
import {cockpitReadout} from './docs/cockpit-instruments.js';
import {applyTrafficImpact} from './docs/collision-response.js';
import {World} from './docs/world.js';
import {CanvasWorld} from './docs/fallback.js';
import {isInOverlookSpan,lookoutWeight,overlookRailInnerOffset} from './docs/offroad-surface.js';

let failed=0;
const test=(name,fn)=>{try{const note=fn();console.log('PASS '+name+(note?' — '+note:''));}catch(e){failed++;console.error('FAIL '+name+'\n',e.stack||e);}};
const tangent=z=>Math.atan(roadSlope(z)),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const start=(z=0,facing=1,speed=0)=>({x:roadX(z)+5.25*facing,y:roadY(z),z,heading:tangent(z)+(facing<0?Math.PI:0),offset:5.25*facing,speed,distance:0,steer:0,lateralSpeed:0,shake:0,nearMisses:0});
const HALF={gt:[.955,2.31],apex:[1,2.27],sedan:[.915,2.32],suv:[.97,2.29],porsche:[.95,2.27]};
// Independent footprint: rotated body half-extent across the road from centre.
const reach=(sim,car)=>{const [w,l]=HALF[car.id],s=roadSlope(sim.z),c=Math.cos(sim.heading),n=Math.sin(sim.heading);return Math.abs(sim.x-roadX(sim.z))+Math.abs(c+s*n)*w+Math.abs(-n+s*c)*l;};
const dry={wetness:0,gradeGravity:true},wet={wetness:1,gradeGravity:true};
// One checked tick: bounded heading change, no teleport, rail and trip accuracy.
const check={yaw:0,jump:0,reach:0};
function tick(sim,car,input,dt,surface=dry){
 const o={...sim};stepSteering(sim,car,{gas:0,brake:0,steer:0,...input},dt,'freeroam',surface);
 for(const k of ['x','y','z','speed','heading','offset','distance','roadPitch','roadRoll'])assert.ok(Number.isFinite(sim[k]),k+' not finite');
 const moved=Math.hypot(sim.x-o.x,sim.y-o.y,sim.z-o.z),top=Math.max(o.speed,sim.speed)+12*dt;
 assert.ok(moved<=top*dt*1.02+1e-6,'moved farther than speed allows: '+moved);
 assert.ok(sim.speed>=0,'negative speed');assert.ok(sim.distance>=o.distance,'trip went down');
 check.yaw=Math.max(check.yaw,Math.abs(wrap(sim.heading-o.heading))/dt);check.jump=Math.max(check.jump,moved-top*dt);
 if(isInOverlookSpan(sim.z)&&lookoutWeight(sim.z)>0)pullOffRails(sim,car);
 else{
  check.reach=Math.max(check.reach,reach(sim,car));assert.ok(reach(sim,car)<=7.43+.03,'body crossed the rail: '+reach(sim,car));
  assert.ok(Math.abs(sim.offset)<=6.6200001);
 }
 assert.ok(Math.abs(sim.x-roadX(sim.z)-sim.offset)<1e-8);
}
// First pull-off only: the seaward rail moves out, the landward one does not.
// Each body point is held, by side, to the real rail beside that point.
function pullOffRails(sim,car){
 const [w,l]=HALF[car.id],c=Math.cos(sim.heading),n=Math.sin(sim.heading);
 assert.ok(sim.offset<=6.6200001,'landward centre bound: '+sim.offset);
 for(const side of [-1,1])for(let i=-4;i<=4;i++){
  const a=side*w,b=i/4*l,z=sim.z-a*n-b*c,o=sim.x+a*c-b*n-roadX(z);
  assert.ok(o<=7.43+.03,'body crossed the landward rail: '+o);
  assert.ok(o>=overlookRailInnerOffset(z)-.03,'body crossed the pull-off rail: '+o+' at z='+z);
 }
}
// A plain driver: crawl at about 4 m/s with full left lock until facing back.
function uTurn(sim,car,dt,surface){
 let t=0;while(wrap(sim.heading-tangent(sim.z)-Math.PI)**2>.01&&t<30){tick(sim,car,{gas:sim.speed<3.6?.5:0,brake:sim.speed>4.6?.4:0,steer:-1},dt,surface);t+=dt;}
 assert.ok(t<30,'U-turn never completed');return t;
}
function cruise(sim,car,seconds,dt,target=14,surface){
 for(let t=0;t<seconds;t+=dt){const f=routeDirection(sim),want=tangent(sim.z)+(f<0?Math.PI:0),aim=5.25*f,err=wrap(sim.heading-want),side=(sim.offset-aim)*f;
  tick(sim,car,{gas:sim.speed<target?.6:0,steer:Math.max(-1,Math.min(1,2.2*err-.12*side))},dt,surface);}
}

test('physical U-turn, then positive-z travel for every car, wet and dry, at 30/60/120 Hz',()=>{
 const times=[];
 for(const car of CAR_TYPES)for(const surface of [dry,wet])for(const hz of [30,60,120])for(const z of [0,-300,-1450]){
  const sim=start(z);assert.equal(routeDirection(sim),1);const t=uTurn(sim,car,1/hz,surface);
  assert.equal(sim.railContact,false,car.id+' touched the rail at z='+z);assert.equal(routeDirection(sim),-1);times.push(t);
  const z1=sim.z,d1=sim.distance;cruise(sim,car,8,1/hz,14,surface);
  assert.ok(sim.z>z1+60,car.id+' did not travel back');assert.ok(sim.distance-d1>=sim.z-z1,'trip shorter than displacement');assert.ok(Math.abs(sim.offset+5.25)<1.2,'cannot hold return lane '+sim.offset);
 }
 return '72 turns, '+Math.min(...times).toFixed(1)+'–'+Math.max(...times).toFixed(1)+' s each, no rail contact';
});
test('stationary steering cannot rotate the car',()=>{const sim=start(0),h=sim.heading;for(let i=0;i<300;i++)tick(sim,CAR_TYPES[0],{steer:-1},1/60,{wetness:0});assert.ok(Math.abs(wrap(sim.heading-h))<1e-12&&sim.distance===0);});
test('two U-turns return to the original direction through continuous heading wrap',()=>{const sim=start(-300),car=CAR_TYPES[0];uTurn(sim,car,1/60);cruise(sim,car,3,1/60,8);
 let t=0;while(routeDirection(sim)<0||Math.cos(sim.heading-tangent(sim.z))<.99){tick(sim,car,{gas:sim.speed<3.6?.5:0,brake:sim.speed>4.6?.4:0,steer:-1},1/60);t+=1/60;assert.ok(t<30);}
 const z=sim.z;cruise(sim,car,5,1/60);assert.ok(sim.z<z-30);});
test('too fast to turn: rails contain high-speed full lock and lose energy',()=>{let worst=0;
 for(const car of CAR_TYPES)for(const v of [14,28,50])for(const steer of [-1,1])for(const facing of [1,-1]){const sim=start(-600,facing,v);for(let i=0;i<360;i++){tick(sim,car,{steer},1/60);assert.ok(!isInOverlookSpan(sim.z),'ordinary-rail run entered the pull-off');}assert.ok(sim.speed<v);worst=Math.max(worst,reach(sim,car));}
 return 'maximum body reach '+check.reach.toFixed(3)+' m of 7.43 m';});
test('pull-off: high-speed full lock stays inside both local rails and loses energy',()=>{
 for(const car of CAR_TYPES)for(const z of [-145,-120,-96,-55])for(const v of [14,28,50])for(const steer of [-1,1])for(const facing of [1,-1]){const sim=start(z,facing,v);for(let i=0;i<360;i++)tick(sim,car,{steer},1/60);assert.ok(sim.speed<v);}});
test('pull-off: running wide on the seaward side returns safely to the ordinary road at either end',()=>{
 for(const car of CAR_TYPES)for(const [z,facing] of [[-104,1],[-90,-1]]){
  const sim=start(z,facing,12);sim.offset=-13;sim.x=roadX(z)-13;
  for(let i=0;i<1200&&isInOverlookSpan(sim.z);i++){const want=tangent(sim.z)+(facing<0?Math.PI:0),err=wrap(sim.heading-want);
   tick(sim,car,{gas:sim.speed<12?.6:0,steer:Math.max(-1,Math.min(1,2.2*err))},1/60);}
  assert.ok(!isInOverlookSpan(sim.z),car.id+' did not leave the pull-off: z='+sim.z);assert.ok(sim.speed>0);assert.ok(Math.abs(sim.offset)<=6.6200001);
 }});
test('nose-first at either rail recovers with throttle and steering, or reverse',()=>{
 for(const car of CAR_TYPES)for(const side of [-1,1])for(const steer of [-1,1]){
  const pose=()=>{const sim=start(-300);sim.offset=side*4.7;sim.x=roadX(sim.z)+sim.offset;sim.heading=tangent(sim.z)-side*Math.PI/2;return sim;};
  let sim=pose();for(let i=0;i<900;i++)tick(sim,car,{gas:.5,steer},1/60);assert.ok(sim.distance>8,car.id+' stuck on rail: '+sim.distance);
  sim=pose();for(let i=0;i<150;i++)tick(sim,car,{brake:1},1/60);assert.ok(sim.reversing);assert.ok(side*sim.offset<4,'reverse did not back away');assert.ok(sim.speed<=6);
  for(let i=0;i<120;i++)tick(sim,car,{gas:1},1/60);assert.ok(!sim.reversing&&sim.speed>0,'throttle did not leave reverse');
 }});
test('normal braking stops before reverse is selected',()=>{const sim=start(0,1,20);let stopped=0;for(let i=0;i<240&&!sim.reversing;i++){tick(sim,CAR_TYPES[0],{brake:1},1/60);if(sim.speed===0)stopped+=1/60;}assert.ok(sim.reversing&&stopped>.3);});
test('leaving the mode or resetting clears free-roam state',()=>{const car=CAR_TYPES[0];
 for(const mode of ['assisted','manual','drift']){const sim=start(-300);uTurn(sim,car,1/60);resetDriftState(sim);assert.equal(sim.freeRoam,false);Object.assign(sim,start(sim.z));stepSteering(sim,car,{gas:1,brake:0,steer:0},1/60,mode,dry);assert.ok(!sim.freeRoam&&!sim.reversing);const z=sim.z;for(let i=0;i<120;i++)stepSteering(sim,car,{gas:1,brake:0,steer:0},1/60,mode,dry);assert.ok(sim.z<z);}});
test('traffic spawns ahead of a returning driver, with bounded passes and signed player speed',()=>{
 const run=()=>{const car=CAR_TYPES[0],traffic=new Traffic({add(){}},'medium'),sim=start(-600);traffic.reset(sim.z);let passes=0,hits=0,ahead=0;
  const step=(input)=>{tick(sim,car,input,1/60);const r=traffic.update(sim,1/60,dry,true);if(r.collision){hits++;applyTrafficImpact(sim,car,r.impact);}passes+=r.nearMisses;assert.ok(r.nearMisses>=0);};
  for(let t=0;t<30&&routeDirection(sim)>0;t+=1/60)step({gas:sim.speed<3.6?.5:0,steer:-1});
  for(let i=0;i<60*60;i++){const want=tangent(sim.z)+Math.PI,err=wrap(sim.heading-want);step({gas:sim.speed<15?.6:0,steer:Math.max(-1,Math.min(1,2.2*err+.12*(sim.offset+5.25)))});
   if(i>300){for(const a of traffic.actors)if(a.active)assert.ok(a.z-sim.z<=535&&a.z-sim.z>=-152,'actor outside mirrored window');ahead=Math.max(ahead,...traffic.actors.filter(a=>a.active).map(a=>a.z-sim.z));}}
  assert.ok(traffic._ghost.roadSpeed<-10,'player not seen travelling back');assert.ok(ahead>300,'nothing ahead of returning driver');return {passes,hits,z:sim.z,distance:sim.distance,ahead};};
 const a=run(),b=run();assert.deepEqual(a,b,'not deterministic');return 'returned to z='+a.z.toFixed(0)+' m, '+a.hits+' impacts, '+a.passes+' near misses, traffic up to '+a.ahead.toFixed(0)+' m ahead';});
test('both cameras stay behind/with the car through the whole turn',()=>{for(const mode of ['chase','cockpit']){const sim=start(-300),car=CAR_TYPES[0],camera=new THREE.PerspectiveCamera(57,1.78,.1,2000),rig=new CameraRig(),dir=new THREE.Vector3();rig.update(camera,sim,{dt:1/60,first:true,mode});
 for(let i=0;i<900;i++){const back=routeDirection(sim)<0;tick(sim,car,{gas:sim.speed<4?.5:0,steer:back?0:-1},1/60);rig.update(camera,sim,{dt:1/60,mode,aspect:1.78});camera.getWorldDirection(dir);
  assert.ok(-dir.x*Math.sin(sim.heading)-dir.z*Math.cos(sim.heading)>.85,mode+' camera lost the heading');assert.ok(camera.position.y>roadY(camera.position.z)+.8);}}});
test('HUD route, handling label and reverse gear',()=>{const sim=start(-300,-1);sim.freeRoam=true;const ends=s=>{const r=buildRoutePreview({sim:s,roadX}),p=r.path.match(/[ML]\S+ \S+/g);return {r,y:+p.at(-1).split(' ')[1]};};
 const back=ends(sim),fwd=ends(start(-300));assert.ok(back.y<30&&fwd.y<30,'preview does not run ahead');assert.ok(Math.abs(back.r.rotation)<.01);
 assert.equal(resolveHudPresentation({handlingMode:'freeroam'}).handling,'freeroam');assert.equal(cockpitReadout('gt',{speed:2,gear:'R',rpm:900}).gear,'R');assert.equal(cockpitReadout('gt',{speed:0,gear:'N'}).gear,'N');});
for(const [quality,far,back] of [['low',3,1],['high',6,2]])test('streaming window turns with the car, '+quality+' quality',()=>{const world=new World(new THREE.Scene(),quality),keys=()=>[...world.tiles.keys()].sort((a,b)=>a-b),span=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
 world.update(-1000);const id=Math.floor(-1000/192);assert.deepEqual(keys(),span(id-far,id+back));
 let before=world.tiles.size,most=0,frames=0;do{const had=new Set(world.tiles.keys());world.update(-1000,1/60,.57,-1);most=Math.max(most,[...world.tiles.keys()].filter(k=>!had.has(k)).length);frames++;assert.ok(frames<12);}while(world._tilesPending>0);
 assert.deepEqual(keys(),span(id-back,id+far));assert.equal(world.tiles.size,before);assert.equal(most,1,'more than one new tile in a frame');
 for(let z=-1000;z<-400;z+=60)world.update(z,1/60,.57,-1);assert.equal(world.tiles.size,before);do world.update(-400);while(world._tilesPending>0);assert.ok(world.tiles.has(Math.floor(-400/192)-far));return frames+' frames, one tile each';});
test('compatibility renderer draws finite road and traffic looking either way',()=>{let calls=0;const nums=a=>{for(const v of a)if(typeof v==='number'){assert.ok(Number.isFinite(v),'nonfinite canvas value');}};
 const grad={addColorStop(){}},base={createLinearGradient:(...a)=>(nums(a),grad),createRadialGradient:(...a)=>(nums(a),grad),measureText:()=>({width:5})};
 const ctx=new Proxy(base,{get:(o,k)=>k in o?o[k]:(...a)=>{nums(a);calls++;},set:()=>true});
 const canvas={width:960,height:540,getContext:()=>ctx,getBoundingClientRect:()=>({width:960,height:540}),style:{}};globalThis.innerWidth??=960;globalThis.innerHeight??=540;globalThis.devicePixelRatio??=1;
 const view=new CanvasWorld(canvas);view.resize?.(1);const traffic=new Traffic({add(){}},'medium');const counts=[];
 for(let k=0;k<16;k++){const sim=start(-300);sim.freeRoam=true;sim.heading=wrap(sim.heading+k*Math.PI/8);traffic.reset(sim.z);const c=calls;view.render(sim,{trafficActors:traffic.actors,first:true,dt:1/60,cameraMode:k%2?'cockpit':'chase'});counts.push(calls-c);}
 assert.ok(counts[8]>.5*counts[0],'reverse view is nearly empty');return counts[0]+' forward / '+counts[8]+' return canvas calls';});
console.log('Peak yaw '+check.yaw.toFixed(2)+' rad/s; maximum body reach '+check.reach.toFixed(3)+' m (rail 7.43 m).');
if(failed){console.error(failed+' failed');process.exitCode=1;}else console.log('All free-roam checks passed.');
