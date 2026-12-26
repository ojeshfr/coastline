/* Focused V26 actual source functions / Three texture versions / Canvas paint-call fixture.
 * No browser, GPU, real native render, traffic, live game or full suite. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Script,createContext} from 'node:vm';
import * as T from './docs/vendor/three.module.js';
import * as I from './docs/cockpit-instruments.js';
import * as C from './docs/cockpit-loader.js';
import {CAR_TYPES} from './docs/cars.js';
import {Powertrain} from './docs/powertrain.js';
import {stepSpeed,stepSteering,townNavRoute} from './docs/driving.js';
import {roadX,roadSlope,roadMetric} from './docs/road.js';
import {ChaseInstrument,tachometerState} from './docs/chase-instrument.js';
const source=fs.readFileSync(new URL('./docs/main.js',import.meta.url),'utf8');
let checks=0;
function check(v,msg){assert.ok(v,msg);checks++;}
function canvasFactory(w,h){
 const c={width:w,height:h,paintCount:0,texts:[],getContext(){return ctx;}};
 const ctx=new Proxy({
  measureText:v=>({width:String(v).length*18}),
  createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
  clearRect(){c.paintCount++;c.texts=[];},
  fillText(v,x,y){c.texts.push({value:String(v),x,y});}
 },{get:(o,k)=>k in o?o[k]:(...a)=>{check(a.filter(x=>typeof x==='number').every(Number.isFinite),'nonfinite canvas coordinate');}});
 return c;
}
const speedPos={gt:[512,197],apex:[358,357],porsche:[358,357],sedan:[512,197],suv:[327,296]},gearPos={gt:[512,327],apex:[780,357],porsche:[780,357],sedan:[512,327],suv:[778,305]};
function physicalText(pack,car){
 const st=pack.userData.instrumentState;
 const get=([x,y])=>st.canvas.texts.find(q=>q.x===x&&q.y===y)?.value;
 return {speed:get(speedPos[car]),gear:get(gearPos[car])};
}
function paintedMatches(pack,car){
 const q=I.getCockpitPaintedReadout(pack),st=pack.userData.instrumentState;check(q&&Object.isFrozen(q),'missing immutable actual paint');
 assert.deepEqual(physicalText(pack,car),{speed:String(q.kmh),gear:String(q.gear)});
 assert.equal(st.display.material.map.image,st.canvas);return q;
}
// Existing public physical LCD budget: High 14Hz, Low 9Hz, no repaint
// on identical displayed data. Pin expected paint cadence and actual text,
// not implementation's returned readout or a private archived source.
const steady=[];
const scale={gt:{speed:280,rpm:8000,analog:true},apex:{speed:340,rpm:10000,analog:false},porsche:{speed:320,rpm:8000,analog:false},sedan:{speed:240,rpm:8000,analog:true},suv:{speed:220,rpm:6000,analog:false}};
for(const car of CAR_TYPES)for(const quality of ['high','low']){
 const b=I.createCockpitInstruments(car.id,{quality,canvasFactory});
 const bs=b.userData.instrumentState,initial=bs.display.material.map.version,initialPaint=bs.canvas.paintCount;
 const spec=scale[car.id],period=1/(quality==='low'?9:14);
 let prior=paintedMatches(b,car.id),pt=new Powertrain(car,0),v=0,delayedFrames=0,expectedElapsed=0,expectedPaints=0;
 const stampFor=(kmh,gear,frac)=>[kmh,gear,spec.analog?'':Math.round(frac*40)].join('/');
 let expectedStamp=stampFor(prior.kmh,prior.gear,prior.rpmFraction);
 for(let frame=0;frame<360;frame++){
  const dt=1/60,gas=frame<270?1:0,brake=frame>=270?1:0;
  v=stepSpeed(car,v,pt.beginStep(car,v,gas,brake,dt,false),brake,dt);
  const tx=pt.telemetry(v);
  const input={speed:v,gear:tx.gear,rpm:tx.rpm,phase:.5+frame/2000,dt,atmosphereNight:.2,cloudCover:.2};
  const kmh=Math.round(v*3.6),rpm=Math.min(tx.rpm,spec.rpm),rpmFraction=rpm/spec.rpm;
  const stamp=stampFor(kmh,tx.gear,rpmFraction);
  expectedElapsed+=dt;
  const repaint=stamp!==expectedStamp&&expectedElapsed>=period;
  if(repaint){expectedElapsed=0;expectedStamp=stamp;expectedPaints++;}
  const oldVersion=bs.display.material.map.version,oldPaintCount=bs.canvas.paintCount;
  const next=I.updateCockpitInstruments(b,input);
  assert.equal(next.kmh,kmh);assert.equal(next.gear,tx.gear);assert.equal(next.rpm,Math.round(rpm));
  assert.equal(bs.display.material.map.version,initial+expectedPaints,'unexpected texture version/cadence');
  assert.equal(bs.canvas.paintCount,initialPaint+expectedPaints,'unexpected actual LCD drawing cadence');
  if(spec.analog){
   const start=140*Math.PI/180,sweep=260*Math.PI/180;
   assert.ok(Math.abs(bs.needles[0].rotation.z-(-(start+sweep*Math.min(1,kmh/spec.speed))))<1e-12);
   assert.ok(Math.abs(bs.needles[1].rotation.z-(-(start+sweep*rpmFraction)))<1e-12);
  }
  const p=paintedMatches(b,car.id);
  if(!repaint){assert.equal(p,prior,'unpainted current value exposed as LCD state');assert.equal(bs.display.material.map.version,oldVersion);assert.equal(bs.canvas.paintCount,oldPaintCount);}
  else{assert.equal(bs.display.material.map.version,oldVersion+1);assert.equal(bs.canvas.paintCount,oldPaintCount+1);assert.deepEqual(p,next);}
  if(p.kmh!==next.kmh||p.gear!==next.gear)delayedFrames++;
  prior=p;
 }
 assert.equal(expectedPaints,quality==='high'?72:51,'six-second physical LCD steady paint budget changed');
 check(delayedFrames>0,'fixture never created distinct actual-painted/current values');
 const before=bs.display.material.map.version,changed={speed:0,gear:1,rpm:pt.telemetry(0).idleRpm,phase:.5,dt:0,forceDisplay:true},oldP=prior;
 I.updateCockpitInstruments(b,changed);const p=paintedMatches(b,car.id),v2=bs.display.material.map.version;
 assert.equal(p.kmh,0);assert.equal(p.gear,1);check(v2===before+1||v2===before&&oldP.kmh===0&&oldP.gear===1,'boundary refresh should paint changed content only');
 I.updateCockpitInstruments(b,changed);assert.equal(bs.display.material.map.version,v2,'identical boundary refresh reuploaded');
 steady.push({car:car.id,quality,frames:360,steadyPaints:expectedPaints,delayedFrames,forcedResetTextureVersionDelta:v2-before});
}
function bodyFixture(){
 const root=new T.Group(),mount=new T.Group(),pivot=new T.Group();
 mount.name='coastlineInstrumentMount';mount.position.set(0,-.182,-.87);
 pivot.name='coastlineSteeringPivot';root.add(mount,pivot,new T.Mesh(new T.BoxGeometry(.03,.03,.03),new T.MeshBasicMaterial()));
 return root;
}
let resolveHigh;const highWait=new Promise(r=>resolveHigh=r);
const delayedPool=C.createCockpitAssetPool({loadAsset:lvl=>lvl==='high'?highWait:Promise.resolve(bodyFixture())});
const host=C.createCockpitHost('gt',{fallback:bodyFixture(),assetPool:delayedPool,canvasFactory});
assert.equal(C.cockpitHostPaintedReadout(host),null);
const requestHigh=C.setCockpitHostActive(host,{visible:true,quality:'high'});
C.updateCockpitHost(host,{speed:25,gear:3,rpm:3200,steer:.4,dt:0});
assert.equal(C.cockpitHostPaintedReadout(host).kmh,90);
assert.equal(C.cockpitHostPaintedReadout(host).gear,3);
paintedMatches(host.userData.cockpitHostState.packs.get('fallback'),'gt');
resolveHigh(bodyFixture());assert.equal(await requestHigh,true);assert.equal(C.cockpitHostStatus(host).active,'high');
assert.equal(C.cockpitHostPaintedReadout(host),null,'new high default zero exposed as real vehicle readout');
let pack=host.userData.cockpitHostState.packs.get('high'),ver=pack.userData.instrumentState.display.material.map.version;
C.updateCockpitHost(host,{speed:28,gear:4,rpm:3350,steer:-.35,dt:0});
assert.equal(C.cockpitHostPaintedReadout(host).kmh,101);assert.equal(C.cockpitHostPaintedReadout(host).gear,4);assert.equal(pack.userData.instrumentState.display.material.map.version,ver+1);
assert.equal(paintedMatches(pack,'gt').rpmSource,'supplied');
await C.setCockpitHostActive(host,{visible:true,quality:'low'});assert.equal(C.cockpitHostStatus(host).active,'low');assert.equal(C.cockpitHostPaintedReadout(host),null);
pack=host.userData.cockpitHostState.packs.get('low');ver=pack.userData.instrumentState.display.material.map.version;
C.updateCockpitHost(host,{speed:30,gear:4,rpm:3500,steer:0,dt:0});assert.equal(paintedMatches(pack,'gt').kmh,108);assert.equal(pack.userData.instrumentState.display.material.map.version,ver+1);
await C.cancelCockpitHost(host);assert.equal(C.cockpitHostPaintedReadout(host),null);
await C.setCockpitHostActive(host,{visible:true,quality:'low'});assert.equal(C.cockpitHostPaintedReadout(host),null);
C.updateCockpitHost(host,{speed:7,gear:1,rpm:2000,steer:0,dt:0});assert.equal(C.cockpitHostPaintedReadout(host).kmh,25);

// Execute actual isolated main source helpers with real candidate host/Powertrain and tiny DOM fixture.
// This tests presentation function values and wiring, not the entire entry code or native scene.
const helperBlock=source.slice(source.indexOf('function takeDriveInstrumentFrame(){'),source.indexOf('function buildVehicle(){'));
const slowBlock=source.slice(source.indexOf('function syncPresentation(instrumentFrame='),source.indexOf('function loop(now)'));
assert(helperBlock.length>300&&slowBlock.length>300);
const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:false,style:{setProperty(){}},dataset:{}});return nodes.get(id);};
let routeCalls=0,tachSamples=[],telemetryReads=0;
const pt=new Powertrain(CAR_TYPES[0],0);
const ctx=createContext({townNavRoute,
 $:node,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),sim:{speed:7,steer:0,distance:222,nearMisses:3,impacts:1,nearby:8},powertrain:{telemetry(v){telemetryReads++;return pt.telemetry(v);}},
 fallback:null,overlay:null,vehicle:null,cameraMode:'cockpit',cockpit:host,isPorscheCockpitActive:()=>false,phase:.5,weatherState:{night:0,cloudCover:0},controls:{sample:()=>({gas:0}),setHandbrakeEnabled(){}},updateCockpitHost:C.updateCockpitHost,cockpitHostPaintedReadout:C.cockpitHostPaintedReadout,cockpitHostStatus:C.cockpitHostStatus,
 chaseInstrument:{update(tx){tachSamples.push({tx,state:tachometerState(tx)});}},
 hudPresenter:{update(){routeCalls++;}},steeringMode:'assisted',roadX:()=>0,roadMetric:()=>1,cinematicMode:'on',motionPreference:{matches:false},frameSampleCount:3,fps:60,fpsCounterEnabled:true,softwareGL:false,resolutionMode:'1080',resolutionScale:1,canvas:{width:1920,height:1080}
});
new Script(helperBlock+'\n'+slowBlock).runInContext(ctx);
let frame=ctx.takeDriveInstrumentFrame();assert.equal(telemetryReads,1);
ctx.presentDriveInstruments(frame);assert.equal(node('speed').textContent,'25');assert.equal(node('gear').textContent,'1');assert.equal(tachSamples.at(-1).tx,frame.transmission);
const oldV=pack.userData.instrumentState.display.material.map.version;
ctx.sim.speed=30;pt.reset(CAR_TYPES[0],30);frame=ctx.takeDriveInstrumentFrame();
ctx.presentPhysicalCockpit(frame,1/60);ctx.presentDriveInstruments(frame,false);
assert.equal(pack.userData.instrumentState.display.material.map.version,oldV,'fast HUD forced low LCD upload');assert.equal(node('speed').textContent,'25');assert.equal(node('gear').textContent,'1');assert.equal(routeCalls,0);
assert.equal(node('distance').textContent,'','fast update touched slow stats');
const paused=ctx.refreshDriveInstruments();assert.equal(paused.kmh,108);assert.equal(node('speed').textContent,'108');assert.equal(node('gear').textContent,String(paused.transmission.gear));assert.equal(paintedMatches(pack,'gt').kmh,108);
const pauseVersion=pack.userData.instrumentState.display.material.map.version;
ctx.refreshDriveInstruments();assert.equal(pack.userData.instrumentState.display.material.map.version,pauseVersion,'unchanged pause reuploaded');
ctx.updateHud(paused);assert.equal(routeCalls,1);assert.equal(node('distance').textContent,'0.22');assert.equal(node('nearMisses').textContent,3);
// Chase and Canvas2D duplicate numeric values use current sample, not stale WebGL pack.
ctx.cameraMode='chase';ctx.sim.speed=41;pt.reset(CAR_TYPES[0],41);const chase=ctx.takeDriveInstrumentFrame(),readBefore=telemetryReads;
ctx.presentDriveInstruments(chase);assert.equal(node('speed').textContent,String(chase.kmh));assert.equal(node('gear').textContent,String(chase.transmission.gear));assert.equal(tachSamples.at(-1).tx,chase.transmission);assert.equal(telemetryReads,readBefore);
ctx.cameraMode='cockpit';ctx.fallback={};ctx.sim.speed=18.2;pt.reset(CAR_TYPES[1],18.2);const canvas=ctx.takeDriveInstrumentFrame();
ctx.presentDriveInstruments(canvas,false);assert.equal(node('speed').textContent,String(canvas.kmh));assert.equal(node('gear').textContent,String(canvas.transmission.gear));
// Independent new car host, actual reset. No old gear/readout from previous host.
ctx.fallback=null;const second=C.createCockpitHost('suv',{fallback:bodyFixture(),assetPool:delayedPool,canvasFactory});
await C.setCockpitHostActive(second,{visible:true,quality:'low'});ctx.cockpit=second;ctx.sim.speed=0;pt.reset(CAR_TYPES[3],0);
const reset=ctx.refreshDriveInstruments();assert.equal(reset.kmh,0);assert.equal(node('speed').textContent,'0');assert.equal(node('gear').textContent,'1');assert.equal(C.cockpitHostPaintedReadout(second).kmh,0);assert.equal(C.cockpitHostPaintedReadout(second).gear,1);assert.equal(C.cockpitHostPaintedReadout(second).rpmSource,'supplied');
assert.equal(C.cockpitHostPaintedReadout(host).kmh,108,'selected host paint leaked into previous car');
assert.equal(routeCalls,1,'fast presentation touched slow routing/stats');
C.disposeCockpitHost(second);C.disposeCockpitHost(host);
// Main integration source guards; root actual full entry/real GLTF/browser tests remain separate.
for(const mark of [
 'if(tachClock>=.05){tachClock=0;tachDue=true;}',
 'presentDriveInstruments(instrumentFrame,tachDue)',
 'if(statsClock>.16){instrumentFrame??=takeDriveInstrumentFrame();updateHud(instrumentFrame);statsClock=0;}',
 'transmission:instrumentFrame.transmission,weather:weatherState',
 'presentPhysicalCockpit(instrumentFrame,overlay?0:dt)',
 'updateHud(refreshDriveInstruments(false))',
 'syncPresentation(refreshDriveInstruments(false))',
 'acc=0;refreshDriveInstruments();',
 'cockpit=null;syncGaragePreview();refreshDriveInstruments();return;',
 'camera.add(cockpit);refreshDetailed();refreshCockpit();refreshDriveInstruments();'
])check(source.includes(mark),'missing integration wiring '+mark);
console.log('PASS instrument LCD painted snapshot, unchanged-value cadence, current needles, host lifecycle and same-frame helper presentation:',steady.length,'class-quality cases and',checks,'numeric canvas checks');

// Actual shipping loop excerpt, not a reimplementation of the polling timers.
const loopBlock=source.slice(source.indexOf('function loop(now)'),source.indexOf('function scenicPlanarReserved()'));
function run(car,hz,mode){
 const sim={x:roadX(0)+5.25,z:0,heading:Math.atan(roadSlope(0)),speed:0,offset:5.25,lateralSpeed:0,distance:0,steer:0,shake:0,simSeconds:0,wallSeconds:0,droppedSeconds:0,nearMisses:0,impacts:0,nearby:0};
 const powertrain=new Powertrain(car,0),els=new Map();
 function elem(){const attr=new Map();return {hidden:false,textContent:'',dataset:{},style:{setProperty(k,v){this[k]=v;}},setAttribute(k,v){attr.set(k,String(v));},getAttribute(k){return attr.get(k);},replaceChildren(...x){this.children=x;}};}
 const $=id=>{if(!els.has(id))els.set(id,elem());return els.get(id);};
 const root=$('driveView');root.dataset.camera=mode;root.dataset.showSpeed='yes';
 const doc={getElementById:$,createElementNS:()=>elem(),visibilityState:'visible',hidden:false};
 const chase=new ChaseInstrument(doc);let lastRendered=null,lastTx=null,frames=0,routeCalls=0,tachCalls=0,identityChecks=0,withinFrameChecks=0,ignoreRenderIdentity=true;
 const wrap={update(tx){tachCalls++;lastTx=tx;if(!ignoreRenderIdentity){assert.equal(tx,lastRendered.transmission,'different tx object sampled in actual loop');identityChecks++;}return chase.update(tx);}};
 const ctx=createContext({townNavRoute,
  $:id=>$(id),clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),mix:(a,b,k)=>a+(b-a)*k,
  roadX,roadMetric,sim,powertrain,fallback:{render(s,opts){lastRendered={speed:s.speed,transmission:opts.transmission};frames++;}},
  cockpit:null,cameraMode:mode,isPorscheCockpitActive:()=>false,phase:.5,weatherState:{night:0,cloudCover:0},controls:{sample:()=>({gas:0}),setHandbrakeEnabled(){}},
  chaseInstrument:wrap,hudPresenter:{update(i){routeCalls++;root.dataset.camera=i.cameraMode;}},
  document:doc,motionPreference:{matches:false},steeringMode:'assisted',cinematicMode:'on',selected:car.id,vehicle:null,chaseStyle:'close',driftCameraMode:'on',
  renderer:null,softwareGL:false,resolutionScale:1,resolutionMode:'1080',quality:'high',qualityMode:'high',mobile:false,canvas:{width:1920,height:1080},fpsCounterEnabled:true,
  requestAnimationFrame:()=>1, lastRaf:0,last:1000,pausedByHidden:false,overlay:null,first:true,lastRender:-Infinity, fixed:1/60,acc:0,statsClock:0,tachClock:0,qualityClock:0,lastQualityChange:-Infinity,
  perfInspector:{enabled:false},roadFxSignature:()=>null,lighting(){},world:{update(){}},routeFacing:1,traffic:{actors:[]},drivingAudio:{status:()=>({enabled:false})},syncGaragePreview(){},
  frameSampleCount:0,lastDriveRaf:null,dtAvg:1/60,fps:60,
  tick(dt){const rawGas=sim.simSeconds<13?1:0,brake=sim.simSeconds>=13?1:0,gas=powertrain.beginStep(car,sim.speed,rawGas,brake,dt,false);stepSteering(sim,car,{gas,brake,steer:0,handbrake:0},dt,'assisted',{wetness:0,gradeGravity:true});sim.simSeconds+=dt;}
 });
 new Script(helperBlock+'\n'+slowBlock+'\n'+loopBlock).runInContext(ctx);ctx.updateHud();const initialRoutes=routeCalls;ignoreRenderIdentity=false;
 let maxErr=0,mismatchFrames=0;
 for(let f=1;f<=hz*17;f++){
  ctx.loop(1000+1000*f/hz);
  const expected=Math.round(sim.speed*3.6),shown=Number($('speed').textContent);
  maxErr=Math.max(maxErr,Math.abs(expected-shown));
  if(mode==='chase'){assert.equal($('gear').textContent,String(lastTx.gear));assert.equal($('tachRPM').textContent,tachometerState(lastTx).label);if($('gear').textContent!==String(lastTx.gear))mismatchFrames++;}
  else{assert.equal(shown,expected,'Canvas2D numeric not current render');assert.equal($('gear').textContent,String(lastRendered.transmission.gear));withinFrameChecks++;}
 }
 // Pause/resume actual loop advances no physics and retains refreshed authoritative data.
 const prev=sim.simSeconds,previousDistance=sim.distance;ignoreRenderIdentity=true;ctx.overlay='pause';ctx.refreshDriveInstruments();const pausedSpeed=$('speed').textContent,pausedGear=$('gear').textContent;
 for(let n=1;n<=5;n++)ctx.loop(18000+n*110);
 assert.equal(sim.simSeconds,prev);assert.equal(sim.distance,previousDistance);assert.equal($('speed').textContent,pausedSpeed);assert.equal($('gear').textContent,pausedGear);
 ctx.overlay=null;ctx.acc=0;ctx.refreshDriveInstruments();ignoreRenderIdentity=false;ctx.loop(18550+1000/hz);
 assert(sim.simSeconds>=prev);assert.equal(els.get('distance')?.textContent,(sim.distance/1000).toFixed(2),'slow trip frozen/updated consistently');
 assert(maxErr<=(mode==='chase'?2:0),'candidate digital stale bound worsened');assert.equal(mismatchFrames,0);
 return {car:car.id,hz,mode,maxDisplayedSpeedErrorKmh:maxErr,gearVsTachSnapshotMismatchFrames:mismatchFrames,identityChecks,withinFrameChecks,tachCalls,routeCalls:routeCalls-initialRoutes,stubDraws:frames};
}
const results=[];
for(const hz of [30,60,120])for(const car of CAR_TYPES)results.push(run(car,hz,'chase'));
for(const hz of [30,60,120])results.push(run(CAR_TYPES[1],hz,'cockpit'));
console.log('PASS actual loop/replay',results.length,'scenarios; chase digital speed max',Math.max(...results.filter(x=>x.mode==='chase').map(x=>x.maxDisplayedSpeedErrorKmh)),'km/h; cockpit max',Math.max(...results.filter(x=>x.mode==='cockpit').map(x=>x.maxDisplayedSpeedErrorKmh)),'km/h; exact tx identity checks',results.reduce((s,x)=>s+x.identityChecks,0),'zero gear mismatch; frozen pause.');
