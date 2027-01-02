import * as THREE from './vendor/three.module.js';
import {CockpitRearview} from './cockpit-rearview.js';
import {roadX,roadSlope,roadY,roadMetric} from './road.js';
import {World} from './world.js';
import {CAR_TYPES,GARAGE_CAR_TYPES,DEFAULT_PLAYER_CAR_ID,resolvePlayerCarId,createCar,createCockpit,updateCarVisual,setPlayerHeadlamps,setCompactSky} from './cars.js';
import {Traffic} from './traffic.js';
import {FlowRun} from './flow-run.js';
import {FlowFeedback} from './flow-feedback.js';
const flowRun=new FlowRun(),flowFeedback=new FlowFeedback();
flowFeedback.reset(flowRun);
import {applyTrafficImpact,decayImpactFeedback,resetImpactFeedback} from './collision-response.js';
import {SuspensionResponse} from './suspension.js';
import {Controls} from './controls.js';
import {CanvasWorld} from './fallback.js';
import {SnowBed} from './snow-bed.js';
import {stepSteering,syncRoadPose,resetDriftState,routeDirection,townNavRoute,stonegateGaragePoseAllowed,stonegateModeResetRequired,updateStonegateRoute} from './driving.js';
import {HudPresenter} from './hud-v8.js';
import {ChaseInstrument} from './chase-instrument.js';
import {Powertrain} from './powertrain.js';
import {createAtmosphereSky,sampleAtmosphere,applyAtmosphere,WeatherTransition,WEATHER_MODES,applyMarineFog} from './atmosphere.js';
import {createRainField,updateRainField} from './rain.js';
import {createSnowField,updateSnowField} from './snow.js';
import {createWindshieldFrost,updateWindshieldFrost,getWindshieldFrostStatus,disposeWindshieldFrost} from './windshield-frost.js';
import {requestDetailedCar,setDetailedCarVisible,updateDetailedCar,setDetailedHeadlamps,disposeDetailedCar,detailedCarStatus,getDetailedCarCockpitSeat,updateDetailedCarInstruments,getDetailedCarPaintedReadout} from './realcars.js';
import {isPorschePreviewRequested,computePorscheCockpitCamera} from './porsche-preview.js';
import {ReflectionEnvironment} from './lighting-real.js';
import {TyreGrounding} from './tyre-grounding.js';
const tyreGrounding=new TyreGrounding();
import {resetHandbrake} from './driving.js';
import {PassLights} from './pass-lights.js';
let passLights;
import {ExteriorReflections} from './exterior-ibl.js';
const exteriorReflections=new ExteriorReflections();
import {CameraRig,DrivePose} from './camera-rig.js';
import {presentGaragePreview} from './garage-preview.js';
import {renderPixelRatio,AdaptiveQuality} from './render-resolution.js';
import {RenderPerformanceInspector,formatRenderPerformance} from './render-perf.js';
import {DriftEffects} from './drift-effects.js';
import {StableShadowTarget} from './shadow-stabilization.js';
const stableShadowTarget=new StableShadowTarget(),shadowDesired=new THREE.Vector3();
import {CarAudio,LocalRadio} from './car-audio.js';
import {bindAudioControls} from './audio-ui.js';
import {createCockpitHost,setCockpitHostActive,cancelCockpitHost,updateCockpitHost,cockpitHostStatus,cockpitHostPaintedReadout} from './cockpit-loader.js';

const $=id=>document.getElementById(id), clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), mix=(a,b,t)=>a+(b-a)*t, ease=(rate,dt)=>1-Math.exp(-rate*dt);
let canvas=$('game'); const loading=$('loading'),loadingStatus=$('loadingStatus');
const STARTUP_ASSET_TIMEOUT_MS=4500;
let booting=false,lastDetailPromise=null,lastCockpitPromise=null;
function setLoadingState(message,{busy=true}={}){
 if(!loading)return;
 loading.setAttribute?.('aria-busy',String(!!busy));
 if(loadingStatus&&loading.contains?.(loadingStatus)){if(loadingStatus.textContent!==message)loadingStatus.textContent=message;}
 else loading.textContent=message;
}
function formatPendingLabels(tasks){
 const pending=tasks.filter(t=>!t.done).map(t=>t.label);
 if(!pending.length)return 'Finishing first frame…';
 if(pending.length===1)return 'Loading '+pending[0]+'…';
 return 'Loading '+pending.slice(0,-1).join(', ')+' and '+pending.at(-1)+'…';
}
function waitForStartupTasks(tasks,timeoutMs=STARTUP_ASSET_TIMEOUT_MS){
 if(!tasks.length)return Promise.resolve({timedOut:false});
 setLoadingState(formatPendingLabels(tasks),{busy:true});
 const tracked=tasks.map(task=>Promise.resolve(task.promise).then(()=>true,()=>false).finally(()=>{task.done=true;if(booting)setLoadingState(formatPendingLabels(tasks),{busy:true});}));
 let timer=null,timedOut=false;
 const timeout=new Promise(resolve=>{timer=setTimeout(()=>{timedOut=true;resolve('timeout');},timeoutMs);});
 return Promise.race([Promise.allSettled(tracked).then(()=>'done'),timeout]).finally(()=>{if(timer!=null)clearTimeout(timer);}).then(()=>({timedOut}));
}
let fpsCounterEnabled=true,frameSampleCount=0,lastDriveRaf=null;let performanceInspectorEnabled=false;const perfInspector=new RenderPerformanceInspector({onUpdate(snapshot){const panel=$('perfInspector');if(!panel)return;panel.hidden=!snapshot.enabled||snapshot.state!=='active';panel.textContent=formatRenderPerformance(snapshot);}});
let fallback=null,softwareGL=false,resolutionScale=1;const cockpitCache=new Map();const adaptiveQuality=new AdaptiveQuality();
const sim={x:roadX(0)+5.25,z:0,heading:Math.atan(roadSlope(0)),speed:0,offset:5.25,lateralSpeed:0,distance:0,nearMisses:0,impacts:0,steer:0,shake:0,nearby:0,acceleration:0,lateralAcceleration:0,simSeconds:0,wallSeconds:0,droppedSeconds:0};
const DEFAULT_PLAYER_CAR=CAR_TYPES.find(c=>c.id===DEFAULT_PLAYER_CAR_ID);
const powertrain=new Powertrain(DEFAULT_PLAYER_CAR,0);
let manualTransmission=false;
const bodyResponse=new SuspensionResponse();
function highBodyMotion(){return !fallback&&quality==='high'&&!overlay&&cinematicMode==='on'&&!motionPreference.matches;}
import {VehicleSwitches} from './vehicle-switches.js';
const vehicleSwitches=new VehicleSwitches();
import {Exhaust} from './afterfire.js';
const exhaust=new Exhaust();
const driftRun={points:0,best:0,quiet:0,elapsed:0};
function clearDriftRun(){
 driftRun.points=0;driftRun.quiet=0;driftRun.elapsed=0;
}
function scoreSlide(dt,impact){
 if(impact||sim.railContact||sim.obstacleContact||sim.reversing||sim.offroad){
  clearDriftRun();return;
 }
 if(sim.drifting&&sim.speed>7){
  const angle=Math.min(.70,Math.abs(sim.slipAngle));
  driftRun.elapsed+=dt;
  driftRun.points+=dt*sim.speed*(angle-.075)*38*(1+Math.min(1,driftRun.elapsed*.5));
  driftRun.quiet=0;
 }else if(driftRun.points>0){
  driftRun.quiet+=dt;
  if(driftRun.quiet>.65){
   const total=Math.floor(driftRun.points);
   if(total>=40){
    const best=total>driftRun.best;
    driftRun.best=Math.max(total,driftRun.best);
    if(!flowRun.enabled&&hudPresenter?.mode!=='immersive')toast((best?'Best drift':'Drift')+' · '+total+' pts');
   }
   clearDriftRun();
  }
 }
}
const drivingAudio=new CarAudio({allowApproxSynth:true}),radio=new LocalRadio();let audioUi=null;
import {ScenicPlanarReflections} from './scenic-planar.js';
import {RoadPostFX,speedMotionBlurStrength} from './road-postfx.js';
import {RoadMirror} from './road-mirror.js';
let renderer,scene,camera,world,traffic,controls,vehicle,cockpit,sky,shadow,sun,ambient,headlight,headTarget,reflections,rainField,snowField,windshieldFrost,driftFX;
let scenicPlanar=null,scenicPlanarEnabled=false,scenicPlanarAuto=true,scenicAutoWasReserved=false,scenicPriorityWasReserved=false;
// Root-approved private QA build only. Public source must leave this false.
// No setting, persistence or new user action; query parameters are ignored
// entirely when the compile-time gate is false.
const PRIVATE_POSTFX_QA_BUILD=false;
const privatePostFxParams=PRIVATE_POSTFX_QA_BUILD?new URLSearchParams(location.search):null;
const privatePostFxMode=privatePostFxParams?.get('postfx');
const postFxRequest=privatePostFxMode==='ao'||privatePostFxMode==='glow'?privatePostFxMode:'off';
const postFxSamples=privatePostFxParams?.get('fxSamples')==='2'?2:0;
const postFxStrength=privatePostFxParams?.get('fxStrength')==='0'?0:undefined;
let roadPostFX=null,roadPostFXFailed=false;
function roadFxSignature(){return postFxRequest+':'+(roadPostFX?.stats.mode||'off')+':'+postFxSamples;}
function releaseRoadFX(){if(roadPostFX?.failed)roadPostFXFailed=true;roadPostFX?.dispose();roadPostFX=null;}
// Wet-road mirror prototype (adapted from Strada, MIT). Private opt-in:
// ?roadmirror=1 together with Quality explicitly set to High.
const roadMirrorRequested=typeof URLSearchParams==='function'&&new URLSearchParams(globalThis.location?.search||'').get('roadmirror')==='1';
let roadMirror=null,cockpitRearview=null;
let weatherMode='snow',weatherTransition=new WeatherTransition('snow'),weatherState=sampleAtmosphere(.58,0,'snow'),keyLightDir=new THREE.Vector3();
const driveSurface={snowBed:new SnowBed(),wetness:0,snow:0,rain:0,gradeGravity:true};
let chaseStyle='close',driftCameraMode='on',hudPresenter=null,chaseInstrument=null,tachClock=0;let shadowFrame=0;
let colorGrade=true;
let selected=DEFAULT_PLAYER_CAR_ID,cameraMode='chase',overlay=null,phase=.58,shadowMode='high',quality='high',qualityMode='auto',trafficMode='normal',timeMode='night',steeringMode='freeroam',cinematicMode='on',resolutionMode='auto',acc=0,last=0,fps=60,dtAvg=1/60,statsClock=0,toastTimer=0,pausedByHidden=false,focusReturn=null;
let routeFacing=1; // +1 original route direction, -1 after a free-roam U-turn.
let fixed=1/60,lastRaf=0,first=true,lastRender=-Infinity;
let mobile=matchMedia('(pointer:coarse)').matches;const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');const cameraRig=new CameraRig(),drivePose=new DrivePose(sim);
// Legacy preview link now selects the independent garage entry at startup.
const porschePreviewRequested=isPorschePreviewRequested();
function isPorschePreviewActive(){return !fallback&&!mobile&&selected==='porsche'&&detailedCarStatus(vehicle).active==='porsche-preview';}
function isPorscheCockpitActive(){return cameraMode==='cockpit'&&overlay!=='garage'&&isPorschePreviewActive();}
function syncVehicleVisibility(){if(vehicle)vehicle.visible=overlay==='garage'||cameraMode==='chase'||isPorscheCockpitActive();}
function readPrefs(){resolutionMode=mobile?'auto':'1080';try{const p=JSON.parse(localStorage.getItem('coastline-v1')||'{}');if(CAR_TYPES.some(c=>c.id===p.car))selected=resolvePlayerCarId(p.car);if(p.camera==='cockpit')cameraMode=p.camera;if(['auto','high','low','compat'].includes(p.quality))qualityMode=p.quality;if(['light','normal','busy'].includes(p.traffic))trafficMode=p.traffic;if(['live','day','golden','dusk','night'].includes(p.time))timeMode=p.time;if(['assisted','manual','drift','freeroam'].includes(p.steering))steeringMode=p.steering;if(['close','wide'].includes(p.chaseStyle))chaseStyle=p.chaseStyle;if(p.driftCamera==='off')driftCameraMode='off';if(WEATHER_MODES.includes(p.weather))weatherMode=p.weather;if(p.cinematic==='off')cinematicMode='off';if(p.colorGrade==='neutral')colorGrade=false;if(['auto','1080','720'].includes(p.resolution))resolutionMode=p.resolution;scenicPlanarEnabled=p.scenicPlanar==='on';scenicPlanarAuto=p.scenicPlanar!=='on'&&(p.scenicPlanarVersion!==2||p.scenicPlanar!=='off');performanceInspectorEnabled=p.performanceInspector==='on';fpsCounterEnabled=p.fpsCounter!=='off';}catch{}}
function savePrefs(){try{localStorage.setItem('coastline-v1',JSON.stringify({car:selected,camera:cameraMode,quality:qualityMode,traffic:trafficMode,time:timeMode,weather:weatherMode,steering:steeringMode,chaseStyle,driftCamera:driftCameraMode,cinematic:cinematicMode,colorGrade:colorGrade?'coastal':'neutral',resolution:resolutionMode,scenicPlanar:scenicPlanarEnabled?'on':scenicPlanarAuto?'auto':'off',scenicPlanarVersion:2,performanceInspector:performanceInspectorEnabled?'on':'off',fpsCounter:fpsCounterEnabled?'on':'off'}))}catch{}}
function resetFpsMeasurement(){adaptiveQuality.interrupt();lastDriveRaf=null;frameSampleCount=0;const badge=$('hudFps');if(badge)badge.textContent='–';const out=$('fps');if(out)out.textContent='–';}
function toast(text){const el=$('toast');el.textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.textContent=''},2500)}
function environmentMap(){
 const w=128,h=64,a=new Float32Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const up=Math.cos(Math.PI*y/(h-1)),k=Math.abs(up),f=up>0?1:0,i=(y*w+x)*4;
  let rgb=f?[mix(.75,.19,k),mix(.89,.42,k),mix(1,.73,k)]:[mix(.61,.18,k),mix(.62,.20,k),mix(.53,.17,k)];
  const sun=Math.exp(-((x-w*.22)**2+(y-h*.22)**2)/25)*2;
  a[i]=rgb[0]+sun;a[i+1]=rgb[1]+sun*.86;a[i+2]=rgb[2]+sun*.6;a[i+3]=1;
 }
 const t=new THREE.DataTexture(a,w,h,THREE.RGBAFormat,THREE.FloatType);t.mapping=THREE.EquirectangularReflectionMapping;t.needsUpdate=true;
 const pm=new THREE.PMREMGenerator(renderer),rt=pm.fromEquirectangular(t);scene.environment=rt.texture;scene.environmentIntensity=.56;pm.dispose();t.dispose();
}
function lighting(visualDelta=0){
 const blend=overlay?weatherTransition.sample(sim.simSeconds,visualDelta):weatherTransition.current;
 const state=weatherState=sampleAtmosphere(phase,sim.simSeconds,weatherMode,blend);
 const timeLabel=timeMode==='live'?state.label:({day:'Daylight',golden:'Golden hour',dusk:'Dusk',night:'Night'}[timeMode]||state.label);
 const timeEl=$('timeOfDay');if(timeEl)timeEl.textContent=timeLabel+' · '+state.weatherLabel;
 setCompactSky(state);
 world?.setWeather?.(state);
 traffic?.setAtmosphere?.(state);
 if(fallback||!sky)return;
 const litPass=!!passLights&&quality==='high';
 world?.setPassLighting?.(litPass);
 passLights?.present(sim.z,state,litPass);
 applyAtmosphere(sky,state,{quality,timeSeconds:sim.simSeconds});
 scene.fog.color.setRGB(...state.colors.horizon);
 const marineDensity=applyMarineFog(scene.fog,state,quality,camera.position.y);if(world?.waterMat?.uniforms?.uMarineDensity)world.waterMat.uniforms.uMarineDensity.value=marineDensity;
 ambient.color.setRGB(...state.colors.ambient);ambient.groundColor.setRGB(...state.colors.ground);ambient.intensity=state.ambientIntensity;
 sun.color.setRGB(...state.colors.sun);sun.intensity=state.sunIntensity;keyLightDir.fromArray(state.keyDir);
 const shadowZ=sim.z-8*routeFacing;shadowDesired.set(sim.x,roadY(shadowZ),shadowZ);
 const stableShadow=quality==='high'&&!softwareGL&&!mobile&&renderer.shadowMap?.enabled&&overlay!=='garage'&&stableShadowTarget.snap(sun.target.position,shadowDesired,keyLightDir,sun.shadow);
 if(!stableShadow)sun.target.position.set(Math.round(sim.x*5)/5,roadY(shadowZ),Math.round(shadowZ*5)/5);
 sun.position.copy(sun.target.position).addScaledVector(keyLightDir,78);sun.target.updateMatrixWorld();
 scene.environmentIntensity=state.environmentIntensity;
 exteriorReflections.update(vehicle,state,quality==='high'&&!softwareGL&&!mobile&&vehicle?.visible,cameraMode==='chase'&&overlay!=='garage');headlight.intensity=vehicleSwitches.beam(state);headlight.distance=state.headlightRange;syncWindshieldFrost();
}
function syncWindshieldFrost(){
 if(!windshieldFrost)return;
 const porscheActive=isPorscheCockpitActive();
 updateWindshieldFrost(windshieldFrost,{
  enabled:!fallback,
  quality,
  cameraMode,
  overlay,
  fallback:!!fallback,
  weatherMode,
  weatherState,
  simSeconds:sim.simSeconds,
  engineOn:vehicleSwitches.engineOn,
  headlightActive:vehicleSwitches.beam(weatherState)>0,
  reducedMotion:motionPreference.matches,
  camera,
  cockpit,
  vehicle,
  porscheActive,
  porscheSeat:porscheActive?getDetailedCarCockpitSeat(vehicle):null,
 });
}
function presentDriftFX(){driftFX?.present({quality:!mobile&&!softwareGL?quality:'low',reducedMotion:motionPreference.matches,cockpit:cameraMode==='cockpit',enabled:overlay!=='garage',weather:weatherState});}
function weatherRain(){if(rainField&&camera)updateRainField(rainField,camera.position,weatherState,{quality,timeSeconds:sim.simSeconds,enabled:overlay!=='garage',reducedMotion:motionPreference.matches,viewerSpeed:overlay?0:sim.speed,viewerHeading:(sim.driftActive||sim.freeRoam)&&Number.isFinite(sim.velocityHeading)?sim.velocityHeading:sim.heading,cockpit:cameraMode==='cockpit'&&overlay!=='garage',headlight,galleryRoof:world?.tiles?.get(-4)?.rockfallGallery?.rainRoof||null});if(snowField&&camera)updateSnowField(snowField,camera.position,weatherState,{quality,timeSeconds:sim.simSeconds,enabled:overlay!=='garage',reducedMotion:motionPreference.matches,viewerSpeed:overlay?0:sim.speed,viewerHeading:(sim.driftActive||sim.freeRoam)&&Number.isFinite(sim.velocityHeading)?sim.velocityHeading:sim.heading,headlight,galleryRoof:world?.tiles?.get(-4)?.rockfallGallery?.rainRoof||null});syncWindshieldFrost();}
function shadowMesh(){
 const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{},vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec2 vUv;void main(){
  vec2 p=abs(vUv-.5)*2.;
  vec2 q=max(p-vec2(.36,.44),0.);
  float a=exp(-dot(q*q,vec2(8.,9.)))*(1.-smoothstep(.75,1.,max(p.x,p.y)));
  gl_FragColor=vec4(.009,.013,.022,a*.67);
 }`});
 const geometry=new THREE.PlaneGeometry(3.6,6.4);geometry.rotateX(-Math.PI/2);return new THREE.Mesh(geometry,m);
}
function syncGaragePreview(){if(overlay==='garage')presentGaragePreview($('garagePreviewStatus'),fallback?null:detailedCarStatus(vehicle),!!fallback);}
function refreshDetailed(){
 const car=vehicle;if(!car||fallback){lastDetailPromise=null;syncGaragePreview();return null;}
 const allow=()=>selected==='porsche'||overlay==='garage'||quality==='high'||(qualityMode==='auto'&&!softwareGL&&resolutionScale>=.86&&fps>=48);
 if(!allow()){lastDetailPromise=null;setDetailedCarVisible(car,false);syncVehicleVisibility();refreshCockpit();syncPresentation();return null;}
 const porscheAllowed=!mobile&&!fallback&&!softwareGL&&selected==='porsche'&&quality==='high';
 const detailRequest=requestDetailedCar(car,selected,{quality:selected==='porsche'&&!porscheAllowed?'low':'high',heroQuality:quality,garage:overlay==='garage',porschePreview:porscheAllowed,mobile});
 lastDetailPromise=detailRequest;
 syncGaragePreview();
 detailRequest.then(ok=>{if(vehicle!==car){setDetailedCarVisible(car,false);return;}if(!allow())setDetailedCarVisible(car,false);syncVehicleVisibility();refreshCockpit();syncPresentation();if(overlay==='garage'||isPorscheCockpitActive())first=true;}).catch(()=>{setDetailedCarVisible(car,false);if(vehicle===car){syncVehicleVisibility();refreshCockpit();syncPresentation();if(overlay==='garage')first=true;}}).finally(()=>{if(lastDetailPromise===detailRequest)lastDetailPromise=null;});
 return detailRequest;
}
function refreshCockpit(){
 if(!cockpit){lastCockpitPromise=null;return null;}
 const visible=!fallback&&cameraMode==='cockpit'&&overlay!=='garage'&&!isPorscheCockpitActive();
 const request=setCockpitHostActive(cockpit,{visible,quality});
 if(!visible){lastCockpitPromise=null;request.catch(()=>{});return null;}
 lastCockpitPromise=request;
 request.catch(()=>{}).finally(()=>{if(lastCockpitPromise===request)lastCockpitPromise=null;});
 return request;
}
function takeDriveInstrumentFrame(){
 const speed=sim.speed,transmission=vehicleSwitches.transmission(powertrain.telemetry(speed));
 return {speed,kmh:Math.round(speed*3.6),transmission:sim.reversing&&vehicleSwitches.engineOn?Object.freeze({...transmission,gear:'R'}):transmission};
}
function presentPhysicalCockpit(frame,dt=0,forceDisplay=false){
 if(!fallback&&cockpit?.visible){
  const tx=frame.transmission;
  updateCockpitHost(cockpit,{speed:frame.speed,slipAngle:sim.slipAngle,handbrake:sim.handbrake,brake:controls?.sample().brake??0,gear:tx.gear,rpm:tx.rpm,steer:sim.steer,phase,atmosphereNight:weatherState?.night,cloudCover:weatherState?.cloudCover,dt,throttle:vehicleSwitches.cutPropulsion?0:controls?.sample().gas??0,forceDisplay});
 }else if(!fallback&&vehicle&&detailedCarStatus(vehicle).active==='porsche-preview'){
  const tx=frame.transmission,porscheActive=isPorscheCockpitActive(),nav=townNavRoute(sim);
  updateDetailedCarInstruments(vehicle,{speed:frame.speed,gear:tx.gear,rpm:tx.rpm,redline:tx.redline,shifting:tx.shifting,throttle:vehicleSwitches.cutPropulsion?0:controls?.sample().gas??0,distance:sim.distance,driveMode:steeringMode,weatherLabel:weatherState?.weatherLabel,x:sim.x,z:sim.z,heading:sim.heading,freeRoam:sim.freeRoam===true,reversing:sim.reversing===true,roadX:nav.roadX,roadMetric:nav.roadMetric,phase,atmosphereNight:weatherState?.night,cloudCover:weatherState?.cloudCover,dt,forceDisplay,active:porscheActive,quality});
 }
}
function presentDriveInstruments(frame,updateTach=true){
 // For a duplicate cockpit HUD mirror the actual LCD contents, including its
 // existing quality-specific upload cap. Canvas2D and chase use current data.
 const painted=!fallback&&cameraMode==='cockpit'&&!overlay
  ?(cockpit?.visible?cockpitHostPaintedReadout(cockpit):(isPorscheCockpitActive()?getDetailedCarPaintedReadout(vehicle):null))
  :null;
 const speed=String(painted?.kmh??frame.kmh),gear=String(painted?.gear??frame.transmission.gear);
 const speedOut=$('speed'),gearOut=$('gear');
 if(speedOut&&speedOut.textContent!==speed)speedOut.textContent=speed;
 if(gearOut&&gearOut.textContent!==gear)gearOut.textContent=gear;
 if(updateTach)chaseInstrument?.update(frame.transmission);
}
function refreshDriveInstruments(present=true){
 const frame=takeDriveInstrumentFrame();presentPhysicalCockpit(frame,0,true);if(present)presentDriveInstruments(frame);return frame;
}
function buildVehicle(){
 clearDriftRun();exhaust.reset();
 cockpitRearview?.disable();
 bodyResponse.reset();resetImpactFeedback(sim);
 driftFX?.reset();
 if(vehicle){exteriorReflections.reset();disposeDetailedCar(vehicle);scene.remove(vehicle);}if(cockpit){cancelCockpitHost(cockpit);camera.remove(cockpit);}
 const car=CAR_TYPES.find(c=>c.id===selected)||DEFAULT_PLAYER_CAR;powertrain.reset(car,sim.speed);resetDriftState(sim);vehicle=createCar(car.id,car.color);scene.add(vehicle);syncVehicleVisibility();vehicle.position.set(sim.x,roadY(sim.z),sim.z);if(fallback){cockpit=null;syncGaragePreview();refreshDriveInstruments();return;}if(!cockpitCache.has(car.id)){const host=createCockpitHost(car.id,{fallback:createCockpit(car.id),allowLowAsset:true});host.name='Cabin / '+car.id;cockpitCache.set(car.id,host);}cockpit=cockpitCache.get(car.id);camera.add(cockpit);refreshDetailed();refreshCockpit();refreshDriveInstruments();
}
function trafficQuality(){return quality==='low'?(trafficMode==='light'?'sparse':trafficMode==='busy'?'low-busy':'low-normal'):(trafficMode==='light'?'low':trafficMode==='busy'?'high':'medium')}
function trafficDetailMode(){return fallback||quality!=='high'?'off':trafficMode==='busy'?'all':!mobile&&!softwareGL?'bounded':'off';}
function setQuality(q){
 quality=q==='low'?'low':'high';
 driftFX?.setQuality(!mobile&&!softwareGL?quality:'low',motionPreference.matches);
 if(renderer){sky.material.uniforms.detail.value=quality==='high'?1:0;const high=quality==='high'&&!softwareGL;reflections?.setHigh(high);if(renderer.shadowMap){renderer.shadowMap.enabled=high;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=high;sun.castShadow=high;}}resize();
 world?.setQuality?.(quality);if(quality!=='high'){cockpitRearview?.disable();scenicPlanar?.disable('low quality');releaseRoadFX();roadMirror?.disable('low quality');}traffic?.setQuality(trafficQuality(),{detail:trafficDetailMode()});
 lighting(0);refreshDetailed();refreshCockpit();syncWindshieldFrost();
}
function applyAdaptive(step){resolutionScale=step.scale;setQuality(step.quality);}
// The scene or view actually changed: the old baseline no longer applies. Undo
// an unproven trial and drop the evidence. Pause/hide only interrupt().
function adaptiveContextChanged(){const back=adaptiveQuality.cancel();if(back)applyAdaptive(back);}
// Browser resize events only. Internal adaptive resize() calls are not a context change.
let viewportKey='';
function readViewport(){const rect=canvas.getBoundingClientRect();return Math.round(rect.width||innerWidth)+'x'+Math.round(rect.height||innerHeight)+'@'+(window.devicePixelRatio||devicePixelRatio||1);}
function viewportChanged(){const key=readViewport(),changed=key!==viewportKey;viewportKey=key;const back=changed?adaptiveQuality.cancel():null;if(back)applyAdaptive(back);else resize();}
function resize(){const rect=canvas.getBoundingClientRect(),w=Math.max(1,rect.width||innerWidth),h=Math.max(1,rect.height||innerHeight);const ratio=renderPixelRatio({width:w,height:h,mode:resolutionMode,quality,mobile,devicePixelRatio:devicePixelRatio||1,adaptiveScale:resolutionScale});if(fallback){fallback.resize(resolutionMode==='auto'?null:ratio);return;}if(!renderer)return;renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=overlay==='garage'?(w<h?64:53):cameraMode==='cockpit'?(w<h?72:62):(w<h?66:57);camera.clearViewOffset();if(overlay==='garage'){camera.setViewOffset(w,h,w>=h?w*.14:0,w<h?h*.19:0,w,h);}camera.updateProjectionMatrix();}
// Reset keeps a free-roam driver's route direction, in that direction's own lane.
function resetCar(clearTrip=false){drivePose.reset();clearDriftRun();exhaust.reset();cockpitRearview?.disable();if(flowRun.enabled){flowRun.reset();flowFeedback.reset(flowRun,'Run reset');}delete sim.townBranchRoute;delete sim.ridgeSpurRoute;delete sim.stonegateRoute;bodyResponse.reset();resetImpactFeedback(sim);driftFX?.reset();routeFacing=steeringMode==='freeroam'?routeDirection(sim,routeFacing):1;sim.offset=5.25*routeFacing;sim.lateralSpeed=0;sim.heading=Math.atan(roadSlope(sim.z))+(routeFacing<0?Math.PI:0);sim.x=roadX(sim.z)+sim.offset;syncRoadPose(sim);sim.speed=0;powertrain.reset(CAR_TYPES.find(c=>c.id===selected)||DEFAULT_PLAYER_CAR,sim.speed);resetDriftState(sim);sim.steer=0;sim.shake=0;sim.acceleration=0;sim.lateralAcceleration=0;if(clearTrip){sim.distance=0;sim.nearMisses=0;sim.impacts=0;}controls.clear();traffic.reset(sim.z);first=true;updateHud(refreshDriveInstruments(false));toast('Car reset to road');}
function syncVehicleSwitches(){
 const engine=$('engineSwitch'),lights=$('headlightSwitch');
 if(engine){engine.setAttribute('aria-pressed',String(vehicleSwitches.engineOn));engine.querySelector('span').textContent=vehicleSwitches.engineOn?'Engine on':'Engine off';}
 if(lights){const m=vehicleSwitches.headlights,next=m==='auto'?'on':m==='on'?'off':'auto';lights.dataset.mode=m;lights.querySelector('span').textContent='Lights '+m;lights.setAttribute('aria-label','Headlights: '+m+'; switch to '+next);}
}
function toggleEngine(){
 if(booting||overlay)return;
 const active=vehicleSwitches.toggleEngine(controls.sample());
 exhaust.reset();
 if(active){powertrain.reset(CAR_TYPES.find(c=>c.id===selected)||DEFAULT_PLAYER_CAR,sim.speed);if(drivingAudio.status().enabled)drivingAudio.resumeFromGesture();}
 sim.reverseHold=0;syncVehicleSwitches();refreshDriveInstruments();syncWindshieldFrost();
}
function toggleHeadlights(){if(booting||overlay)return;vehicleSwitches.cycleHeadlights();syncVehicleSwitches();}
function toggleCamera(){
 const previous=cameraMode;
 if(cameraMode==='cockpit'){cameraMode='chase';chaseStyle='close';}
 else if(chaseStyle==='close'){chaseStyle='wide';}
 else{cameraMode='cockpit';}
 syncVehicleVisibility();refreshCockpit();$('cameraBtn').setAttribute('aria-pressed',String(cameraMode==='cockpit'));const sel=$('chaseStyleSelect');if(sel)sel.value=chaseStyle;
 if(previous!==cameraMode){if(cameraMode!=='cockpit')cockpitRearview?.disable();if(cameraMode!=='chase'){scenicPlanar?.disable('cockpit');releaseRoadFX();roadMirror?.disable('cockpit');}first=true;resize();}
 syncWindshieldFrost();adaptiveContextChanged();savePrefs();syncPresentation(refreshDriveInstruments(false));toast(cameraMode==='cockpit'?'Cockpit view':chaseStyle==='wide'?'Wide chase':'Close chase');
}
function renderGarage(){const list=$('carList');const wasInside=list.contains(document.activeElement);list.replaceChildren();for(const car of GARAGE_CAR_TYPES){const b=document.createElement('button');b.className='car-card';b.type='button';b.setAttribute('aria-pressed',String(selected===car.id));b.style.setProperty('--paint',car.color);const sw=document.createElement('span');sw.className='car-swatch';const copy=document.createElement('span');copy.className='car-copy';const name=document.createElement('strong');name.textContent=car.name;const cat=document.createElement('small');cat.textContent=car.category;copy.append(name,cat);const spec=document.createElement('span');spec.className='car-spec';spec.textContent=car.maxSpeed+' km/h';b.append(sw,copy,spec);b.title=car.description;b.onclick=()=>{const changed=selected!==car.id;if(changed&&steeringMode==='freeroam'&&!stonegateGaragePoseAllowed(sim,car)){toast('Move onto the paved centre before changing car');return;}const wasStonegate=sim.stonegateRoute===true;selected=car.id;sim.speed=0;sim.acceleration=0;sim.lateralAcceleration=0;buildVehicle();if(wasStonegate&&steeringMode==='freeroam'){sim.freeRoam=true;updateStonegateRoute(sim);}if(changed)adaptiveContextChanged();first=true;renderGarage();savePrefs();};list.append(b);if(wasInside&&selected===car.id)b.focus({preventScroll:true});}}
function openOverlay(name,returnToRoad=false){
 if(name&&flowRun.enabled)flowRun.suspend();
 resetFpsMeasurement();
 if(name&&perfInspector.enabled)perfInspector.suspend(name);
 if(!overlay)focusReturn=document.activeElement;for(const id of ['garage','pause','settings'])$(id).hidden=id!==name;overlay=name;traffic.setPresentationVisible(name!=='garage');
 const driving=!name&&!document.hidden;drivingAudio.setDriving(driving);radio.setBlocked(!driving,{resume:driving});if(driving&&drivingAudio.status().enabled)drivingAudio.resumeFromGesture();
 if(name){cockpitRearview?.disable();scenicPlanar?.disable('overlay');if(name!=='pause')releaseRoadFX();roadMirror?.disable('overlay');}drivePose.reset();controls.setActive(!name);$('hud').inert=!!name;canvas.inert=!!name;syncVehicleVisibility();refreshCockpit();syncWindshieldFrost();first=true;if(name==='garage')renderGarage();if(name!=='pause'&&$('snapshotBox')){$('snapshotBox').hidden=true;$('snapshotImage').removeAttribute?.('src');$('snapshotDownload').removeAttribute?.('href');}resize();refreshDetailed();
 if(name){$(name).querySelector('button,select')?.focus({preventScroll:true});}
 else {(returnToRoad?canvas:focusReturn)?.focus?.({preventScroll:true});focusReturn=null;controls.clear();}
 acc=0;refreshDriveInstruments();
}
function captureRoad(){
 try{
  const instrumentFrame=refreshDriveInstruments();
  if(renderer){updateCamera(1/60);weatherRain();presentDriftFX();renderWithScenicPlanar(performance.now(),{allowPlanarCapture:false,snapshot:true});}else fallback.render(sim,{trafficActors:traffic.actors,phase,cameraMode,selected,reducedMotion:motionPreference.matches,cinematicMode,transmission:instrumentFrame.transmission,weather:weatherState,headlightMode:vehicleSwitches.headlights,playerBrake:vehicleSwitches.cutPropulsion&&controls.sample().brake>.2,chaseStyle,driftAware:driftCameraMode==='on',dt:1/60,first});
  const out=document.createElement('canvas');out.width=canvas.width;out.height=canvas.height;const g=out.getContext('2d');
  g.drawImage(canvas,0,0);const w=out.width,h=out.height,scale=Math.min(w,h)/600;
  const grad=g.createLinearGradient(0,h*.76,0,h);grad.addColorStop(0,'rgba(0,0,0,0)');grad.addColorStop(1,'rgba(0,0,0,.63)');g.fillStyle=grad;g.fillRect(0,h*.76,w,h*.24);
  g.fillStyle='#ffffff';g.font='600 '+Math.max(12,15*scale)+'px system-ui,sans-serif';g.fillText('COASTLINE  ·  '+(fallback?'Compatibility':'WebGL 3D'),22*scale,h-38*scale);g.font=Math.max(11,13*scale)+'px system-ui,sans-serif';g.fillText((sim.distance/1000).toFixed(2)+' km  /  '+instrumentFrame.kmh+' km/h  /  '+$('timeOfDay').textContent,22*scale,h-18*scale);
  const a=$('snapshotDownload'),img=$('snapshotImage'),url=out.toDataURL('image/png');a.download='coastline-'+Date.now()+'.png';a.href=url;img.src=url;$('snapshotBox').hidden=false;toast('Snapshot ready');
 }catch(e){console.warn('Snapshot failed',e);toast('Snapshot unavailable in this browser');}
}
function setupUi(){
 const transmission=$('transmissionSelect');
 transmission.value='auto';
 transmission.onchange=()=>{
  manualTransmission=transmission.value==='manual';
  controls.clear();
  powertrain.reset(CAR_TYPES.find(c=>c.id===selected)||DEFAULT_PLAYER_CAR,sim.speed);
  $('gearDown').hidden=$('gearUp').hidden=!manualTransmission;
 };
 $('gearDown').onclick=()=>controls.queueShift(-1);
 $('gearUp').onclick=()=>controls.queueShift(1);
 canvas.addEventListener('contextmenu',event=>{
  if(event.button===2&&!overlay&&!booting&&controls.active&&!document.hidden)event.preventDefault();
 });
 hudPresenter=new HudPresenter(document,{storage:localStorage});const fpsSelect=$('fpsCounterSelect');if(fpsSelect){fpsSelect.value=fpsCounterEnabled?'on':'off';fpsSelect.onchange=e=>{fpsCounterEnabled=e.target.value!=='off';savePrefs();updateHud();};}chaseInstrument=new ChaseInstrument(document);audioUi=bindAudioControls(document,drivingAudio,radio,{storage:localStorage});drivingAudio.setDriving(!document.hidden);const perfSelect=$('performanceInspectorSelect');if(perfSelect){perfSelect.value=performanceInspectorEnabled?'on':'off';perfSelect.onchange=e=>{performanceInspectorEnabled=e.target.value==='on';perfInspector.setEnabled(performanceInspectorEnabled);if(overlay)perfInspector.suspend(overlay);savePrefs();};perfInspector.setEnabled(performanceInspectorEnabled);}controls.setHandbrakeEnabled(true);
 const chaseSelect=$('chaseStyleSelect');if(chaseSelect){chaseSelect.value=chaseStyle;chaseSelect.onchange=e=>{const previous=chaseStyle;chaseStyle=e.target.value==='wide'?'wide':'close';if(previous!==chaseStyle)adaptiveContextChanged();savePrefs();syncPresentation();};}
 const driftCameraSelect=$('driftCameraSelect');if(driftCameraSelect){driftCameraSelect.value=driftCameraMode;driftCameraSelect.onchange=e=>{const previous=driftCameraMode;driftCameraMode=e.target.value==='off'?'off':'on';if(previous!==driftCameraMode)adaptiveContextChanged();savePrefs();};}
 const planarSelect=$('scenicPlanarSelect');if(planarSelect){planarSelect.value=scenicPlanarEnabled?'on':scenicPlanarAuto?'auto':'off';planarSelect.disabled=!!(mobile||softwareGL||fallback);planarSelect.onchange=e=>{scenicPlanarEnabled=e.target.value==='on';scenicPlanarAuto=e.target.value==='auto';scenicAutoWasReserved=false;scenicPriorityWasReserved=false;scenicPlanar?.disable('setting changed');if(scenicPlanarEnabled)releaseRoadFX();adaptiveContextChanged();savePrefs();};}
 const res=$('resolutionSelect');if(res){res.value=resolutionMode;res.onchange=e=>{resolutionMode=e.target.value;const back=adaptiveQuality.cancel();if(back)applyAdaptive(back);else resize();savePrefs();updateHud();toast(resolutionMode==='auto'?'Adaptive resolution':resolutionMode+'p render target');};}
 const grade=$('colorGradeSelect');grade.value=colorGrade?'coastal':'neutral';grade.onchange=()=>{colorGrade=grade.value==='coastal';savePrefs();};
 const cinematic=$('cinematicSelect');if(cinematic){cinematic.value=cinematicMode;cinematic.onchange=e=>{const previous=cinematicMode;cinematicMode=e.target.value;cameraRig.reset();first=true;if(previous!==cinematicMode)adaptiveContextChanged();savePrefs();updateHud();};}
 $('qualitySelect').value=qualityMode;$('trafficSelect').value=trafficMode;$('timeSelect').value=timeMode;const steering=$('steeringSelect');if(steering){steering.value=steeringMode;steering.onchange=e=>{const wasFree=steeringMode==='freeroam';steeringMode=['assisted','manual','drift','freeroam'].includes(e.target.value)?e.target.value:'freeroam';
  // Other modes only drive the original way: stop and restart in lane rather
  // than flipping a moving car that is facing back or across the road.
  if(steeringMode!=='freeroam'){if(wasFree&&(stonegateModeResetRequired(sim)||Math.abs(sim.offset)>7.4||sim.reversing||Math.cos(sim.heading-Math.atan(roadSlope(sim.z)))<.8))resetCar();else sim.heading=Math.atan(roadSlope(sim.z));}
  sim.lateralSpeed=0;syncRoadPose(sim);clearDriftRun();resetDriftState(sim);driftFX?.reset();controls.clear();savePrefs();syncPresentation();toast(steeringMode==='drift'?'Sport drift · Space handbrake':steeringMode==='freeroam'?'Free roam · Space to drift':steeringMode==='manual'?'Manual steering':'Assisted steering');};}
 $('engineSwitch').onclick=e=>{toggleEngine();if(e.detail>0)canvas.focus({preventScroll:true});};
 $('headlightSwitch').onclick=e=>{toggleHeadlights();if(e.detail>0)canvas.focus({preventScroll:true});};syncVehicleSwitches();
 $('garageBtn').onclick=()=>openOverlay('garage');$('pauseBtn').onclick=()=>openOverlay('pause');$('cameraBtn').onclick=e=>{toggleCamera();if(e?.detail>0)canvas.focus({preventScroll:true});};$('settingsBtn').onclick=()=>openOverlay('settings');
 $('flowRunToggle').onclick=()=>{
  flowRun.enabled=!flowRun.enabled;
  flowRun.reset();
  flowFeedback.reset(flowRun);
  $('flowRunToggle').setAttribute('aria-pressed',String(flowRun.enabled));
  updateFlowHud();
 };
 $('driveBtn').onclick=()=>openOverlay(null,true);$('resetBtn').onclick=()=>{resetCar();openOverlay(null,true)};if($('captureBtn'))$('captureBtn').onclick=captureRoad;
 document.querySelectorAll('[data-close]').forEach(b=>b.onclick=e=>openOverlay(b.dataset.close==='settings'?'pause':null,b.id==='resumeBtn'||e?.detail>0));
 $('qualitySelect').onchange=e=>{const forceChanged=(qualityMode==='compat')!==(e.target.value==='compat');qualityMode=e.target.value;if(forceChanged){savePrefs();location.reload();return;}adaptiveQuality.reset();resolutionScale=softwareGL?.55:1;setQuality(qualityMode==='low'?'low':qualityMode==='auto'&&(mobile||softwareGL)?'low':'high');savePrefs()};
 $('trafficSelect').onchange=e=>{trafficMode=e.target.value;const back=adaptiveQuality.cancel();if(back)applyAdaptive(back);else traffic.setQuality(trafficQuality(),{detail:trafficDetailMode()});savePrefs()};
 $('timeSelect').onchange=e=>{const previous=timeMode;timeMode=e.target.value;applyTime();if(previous!==timeMode)adaptiveContextChanged();savePrefs()};
 const weatherSelect=$('weatherSelect');if(weatherSelect){weatherSelect.value=weatherMode;weatherSelect.onchange=e=>{if(!WEATHER_MODES.includes(e.target.value))return;const changed=weatherMode!==e.target.value;weatherMode=e.target.value;weatherTransition.setMode(weatherMode,sim.simSeconds);lighting(0);if(changed)adaptiveContextChanged();first=true;savePrefs();toast('Weather: '+(weatherSelect.options?.[weatherSelect.selectedIndex]?.textContent||weatherMode));};}
 $('tiltBtn').onclick=async()=>{if(controls.tiltEnabled){controls.disableTilt();toast('Tilt steering off')}else{const allowed=await controls.enableTilt();toast(allowed?'Tilt enabled. Hold phone comfortably.':'Tilt unavailable. Use touch steering.');}$('tiltBtn').setAttribute('aria-pressed',String(controls.tiltEnabled));};
 document.addEventListener('keydown',e=>{if(booting)return;if(overlay&&e.code==='Tab'){const all=[...$(overlay).querySelectorAll('button:not([disabled]), select:not([disabled]), [tabindex="0"]')];if(all.length){const a=all[0],z=all[all.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}}}if(e.code==='Escape'){e.preventDefault();openOverlay(overlay==='settings'?'pause':overlay?null:'pause');}if(!overlay&&!e.repeat&&e.code==='KeyR')resetCar();if(!overlay&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.isComposing&&!e.target?.closest?.('input,select,textarea,[contenteditable=true]')){if(e.code==='KeyV')toggleCamera();if(e.code==='KeyI')toggleEngine();if(e.code==='KeyH')toggleHeadlights();}});
 document.addEventListener('visibilitychange',()=>{controls.clear();drivePose.reset();cameraRig.reset();acc=0;last=0;resetFpsMeasurement();pausedByHidden=document.hidden;if(pausedByHidden&&flowRun.enabled)flowRun.suspend();if(pausedByHidden)releaseRoadFX();if(pausedByHidden){cockpitRearview?.disable();roadMirror?.disable('hidden');}if(pausedByHidden&&perfInspector.enabled)perfInspector.suspend('hidden');drivingAudio.setHidden(document.hidden);drivingAudio.setDriving(overlay===null&&!document.hidden);radio.setVisible(!document.hidden);});
 motionPreference.addEventListener?.('change',()=>{if(motionPreference.matches)cockpitRearview?.disable();});
 window.addEventListener('pagehide',event=>{cockpitRearview?.disable();releaseRoadFX();roadMirror?.disable('page hidden');if(event.persisted){scenicPlanar?.disable('page hidden');drivingAudio.setHidden(true);radio.setVisible(false);return;}disposeWindshieldFrost(windshieldFrost);tyreGrounding.dispose();scenicPlanar?.dispose();audioUi?.dispose();drivingAudio.dispose();radio.dispose();});
 viewportKey=readViewport();window.addEventListener('resize',viewportChanged);window.visualViewport?.addEventListener('resize',viewportChanged);canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();cockpitRearview?.disable();controls.clear();resetFpsMeasurement();if(perfInspector.enabled)perfInspector.contextLost();roadPostFX?.contextLost();cancelAnimationFrame(lastRaf);loading.hidden=false;loading.textContent='Graphics paused. Restoring the game…';});canvas.addEventListener('webglcontextrestored',()=>{location.reload()});
 applyTime();renderGarage();
}
function applyTime(){const p={day:.50,golden:.715,dusk:.758,night:.93};if(timeMode in p){phase=p[timeMode];$('timeOfDay').textContent={day:'Daylight',golden:'Golden hour',dusk:'Dusk',night:'Night'}[timeMode];}lighting();}
function tick(dt){
 const rearBody=steeringMode==='assisted'&&!flowRun.enabled?vehicle.userData:null;
 const oldX=sim.x,oldZ=sim.z;
 const tickWeather=weatherTransition.sample(sim.simSeconds+dt,dt);driveSurface.wetness=tickWeather.wetness;driveSurface.snow=tickWeather.snow;driveSurface.rain=tickWeather.rain;
 const car=CAR_TYPES.find(c=>c.id===selected)||DEFAULT_PLAYER_CAR,oldSpeed=sim.speed,oldHeading=sim.heading;const input=vehicleSwitches.driveInput(controls.sample(true)),shift=controls.takeShift(),gas=input.engineOff?0:(manualTransmission&&sim.reversing)?input.gas:powertrain.beginStep(car,sim.speed,input.gas,input.brake,dt,(steeringMode==='drift'||steeringMode==='freeroam'),manualTransmission,shift);
 driveSurface.driveline=input.engineOff||sim.reversing?null:powertrain.driveline;
 stepSteering(sim,car,{...input,gas},dt,steeringMode,driveSurface);
 const bang=exhaust.step(powertrain.telemetry(sim.speed),input.gas,sim.speed,dt,!input.engineOff&&!sim.reversing);
 if(bang)drivingAudio.pop(bang,cameraMode==='cockpit');
 const turn=Math.atan2(Math.sin(sim.heading-oldHeading),Math.cos(sim.heading-oldHeading));
 // In a slide the chassis rotates faster than the velocity vector. Roll
 // responds to lateral tyre force, not the rate of rotation of the nose.
 const cornering=sim.driftActive?sim.driftLateralG*9.81:
   sim.freeRoam&&sim.slipAngle?sim.tyreLateralG*9.81:-turn/dt*(sim.reversing?-sim.speed:sim.speed);
 sim.acceleration=mix(sim.acceleration,clamp((sim.speed-oldSpeed)/dt,-14,12),ease(10,dt));sim.lateralAcceleration=mix(sim.lateralAcceleration,clamp(cornering,-10,10),ease(9,dt));sim.simSeconds+=dt;bodyResponse.step(car,sim,dt,highBodyMotion());
 const facing=steeringMode==='freeroam'?routeDirection(sim,routeFacing):1;
 if(facing!==routeFacing){routeFacing=facing;toast(facing<0?'Turned around · heading back':'Original route direction');}
 let flowEligible=false;
 if(flowRun.enabled){
  const alignment=Math.cos(sim.heading-Math.atan(roadSlope(sim.z)));
  flowEligible=facing===1&&alignment>.96&&Math.abs(sim.offset)<6.7&&
    !sim.reversing&&!sim.offroad&&!sim.railContact&&!sim.obstacleContact&&
    !sim.townBranchRoute&&!sim.ridgeSpurRoute&&!sim.stonegateRoute;
  flowRun.begin(dt,sim.z,flowEligible);
 }
 const result=traffic.update(sim,dt,driveSurface,true,flowRun.enabled?flowRun:null);if(result.collision){sim.impacts++;applyTrafficImpact(sim,car,result.impact);resetHandbrake(sim);toast('Impact • ease off the throttle');}
 if(traffic.resolveRearContact(sim,rearBody,oldX,oldZ))syncRoadPose(sim);
 if(flowRun.enabled)flowFeedback.sample(flowRun,flowEligible,result.collision);
 if(result.nearMisses){sim.nearMisses+=result.nearMisses;if(!flowRun.enabled)toast('Close pass +'+result.nearMisses);}
 sim.nearby=result.nearby;
 scoreSlide(dt,result.collision);
 driftFX?.step(sim,vehicle,dt,tickWeather,result.collision);
 sim.shake*=Math.exp(-5*dt);decayImpactFeedback(sim,dt);if(timeMode==='live')phase=(phase+dt/540)%1;
}
const camGoal=new THREE.Vector3(),lookGoal=new THREE.Vector3(),viewLook=new THREE.Vector3(),fwd=new THREE.Vector3(),right=new THREE.Vector3(),p=new THREE.Vector3();
function updateCamera(dt,pose=syncRoadPose(sim)){
 const y=pose.y;p.set(pose.x,y,pose.z);fwd.set(-Math.sin(pose.heading),0,-Math.cos(pose.heading));right.set(Math.cos(pose.heading),0,-Math.sin(pose.heading));
 vehicle.position.copy(p);vehicle.rotation.set(pose.roadPitch,pose.heading,pose.roadRoll,'YXZ');shadow.position.set(pose.x,y+.026,pose.z);shadow.quaternion.copy(vehicle.quaternion);tyreGrounding.present(shadow,vehicle,weatherState,quality==='high'&&!mobile&&!softwareGL);
 if(overlay==='garage'){
  cameraRig.reset();const garageRange=Math.max(1,.54/Math.max(.32,camera.aspect));camGoal.copy(p).addScaledVector(fwd,5.7*garageRange).addScaledVector(right,-4.6*garageRange);camGoal.y=(pose.offroad?y:roadY(camGoal.z))+2.6;lookGoal.copy(p);lookGoal.y=y+.78;
  if(first){camera.position.copy(camGoal);viewLook.copy(lookGoal);}else{camera.position.lerp(camGoal,ease(8,dt));viewLook.lerp(lookGoal,ease(9,dt));}
  camera.up.set(0,1,0);camera.lookAt(viewLook);first=false;
 }else{
  const noMotion=motionPreference.matches||cinematicMode==='off';
  const seat=isPorscheCockpitActive()?computePorscheCockpitCamera(getDetailedCarCockpitSeat(vehicle),pose,{
   shake:noMotion?0:pose.shake,clock:pose.simSeconds,lateral:noMotion?0:pose.lateralSpeed,outPos:camGoal,outLook:lookGoal
  }):null;
  cameraRig.update(camera,pose,{dt,mode:cameraMode,carHeight:vehicle.userData.height||1.25,carWidth:vehicle.userData.width,
   carLength:vehicle.userData.length,chaseStyle,driftAware:driftCameraMode==='on',first,reducedMotion:noMotion,
   aspect:camera.aspect,intensity:1,seat,rear:controls?.rear(),glance:controls?.glance()||0});
  if(cockpit?.visible)cockpit.rotation.y=-cameraRig.headYaw;
  first=false;
 }
 sky.position.copy(camera.position);headlight.position.copy(p).addScaledVector(fwd,2);headlight.position.y=(pose.offroad?y:roadY(headlight.position.z))+.55;headTarget.position.copy(p).addScaledVector(fwd,24);headTarget.position.y=(pose.offroad?y+(roadY(headTarget.position.z)-roadY(pose.z)):roadY(headTarget.position.z))+.04;headTarget.updateMatrixWorld();world.setHeadlight?.(headlight.position,headTarget.position,vehicleSwitches.headlights!=='off');world.setVehicleLights?.(overlay==='garage'?null:vehicle,traffic.actors);
}
function syncPresentation(instrumentFrame=takeDriveInstrumentFrame()){
 const physical=!isPorscheCockpitActive()&&(!!fallback||!!cockpitHostStatus(cockpit)?.functional);
 const nav=townNavRoute(sim);hudPresenter?.update({cameraMode,physicalInstruments:physical,handlingMode:steeringMode,handbrakeAvailable:!!controls?.setHandbrakeEnabled,driftActive:sim.drifting===true,sim,roadX:nav.roadX,roadMetric:nav.roadMetric,routeName:nav.routeName,activeRouteId:nav.id});
 presentDriveInstruments(instrumentFrame);
}
function updateFlowHud(){
 const hud=$('flowRunHud');
 hud.hidden=!flowRun.enabled;
 if(!flowRun.enabled)return;
 const value=flowRun.score+' pts · '+flowRun.streak+'×';
 const output=$('flowRunScore');
 if(output.textContent!==value)output.textContent=value;
 const message=$('flowRunMessage');
 if(message.textContent!==flowFeedback.message)message.textContent=flowFeedback.message;
 if(hud.dataset.tone!==flowFeedback.tone)hud.dataset.tone=flowFeedback.tone;
 const progress=flowFeedback.remaining(flowRun)+'%';
 if(hud.style.getPropertyValue('--flow-time')!==progress)hud.style.setProperty('--flow-time',progress);
}
function updateHud(instrumentFrame=takeDriveInstrumentFrame()){
 if(sim.drifting)$('driftValue').textContent=Math.round(Math.abs(sim.slipAngle)*180/Math.PI)+'° · '+Math.floor(driftRun.points)+' pts';
 if(flowRun.enabled)updateFlowHud();const kmh=instrumentFrame.kmh,style=$('driveView')?.style;style?.setProperty?.('--speed-effect',String(clamp((kmh-60)/165,0,1)**1.1));style?.setProperty?.('--speed-meter',String(clamp(kmh/(CAR_TYPES.find(c=>c.id===selected)||DEFAULT_PLAYER_CAR).maxSpeed,0,1)));style?.setProperty?.('--cinematic-enabled',cinematicMode==='on'&&!motionPreference.matches?'1':'0');$('distance').textContent=(sim.distance/1000).toFixed(2);$('nearMisses').textContent=sim.nearMisses;$('impacts').textContent=sim.impacts;$('fps').textContent=frameSampleCount?Math.round(fps):'–';const fpsBadge=$('fpsBadge'),hudFps=$('hudFps');if(fpsBadge)fpsBadge.hidden=!fpsCounterEnabled;if(hudFps)hudFps.textContent=frameSampleCount?Math.round(fps):'–';$('trafficCount').textContent=sim.nearby;const info=$('renderInfo');if(info)info.textContent=(fallback?'Renderer: Compatibility 2D':('Renderer: WebGL 3D'+(softwareGL?' · Software':'')+' · '+(resolutionMode==='auto'?Math.round(resolutionScale*100)+'% scale':resolutionMode+'p target')))+' · '+canvas.width+'×'+canvas.height;syncPresentation(instrumentFrame);}
function loop(now){
 lastRaf=requestAnimationFrame(loop);const hasFrameInterval=last!==0,realDt=hasFrameInterval?Math.max(.001,(now-last)/1000):1/60,dt=clamp(realDt,0,.10);last=now;
 if(!pausedByHidden&&document.visibilityState!=='hidden'){
  if(overlay&&now-lastRender<100&&!first)return;const visualDelta=Number.isFinite(lastRender)?Math.min(.25,Math.max(0,(now-lastRender)/1000)):dt;lastRender=now;
  const fxSegmentBefore=perfInspector.enabled?roadFxSignature():null;
  const measure=perfInspector.enabled&&!overlay&&perfInspector.beginFrame(now,{renderer:renderer||null,quality,qualityMode,resolutionMode,resolutionScale,width:canvas.width,height:canvas.height,camera:cameraMode,chaseStyle,traffic:trafficMode,timeMode,weather:weatherMode,car:selected,steering:steeringMode,cinematic:cinematicMode,hudMode:hudPresenter?.mode,softwareGL,shadowEnabled:!!renderer?.shadowMap?.enabled,postFx:fxSegmentBefore,planarSelected:scenicPriorityWasReserved||scenicAutoWasReserved});
  if(!overlay){const advance=Math.min(realDt,.30);sim.wallSeconds+=realDt;sim.droppedSeconds+=Math.max(0,realDt-advance);acc=Math.min(acc+advance,.30+fixed);let steps=0;while(acc+1e-10>=fixed&&steps++<19){drivePose.remember();tick(fixed);acc=Math.max(0,acc-fixed);}}else acc=0;
  if(!overlay&&!booting&&controls.takeViewChange())toggleCamera();
  syncRoadPose(sim);
  const pose=overlay?sim:drivePose.sample(acc/fixed);
  lighting(visualDelta);world.syncSnowBed?.(driveSurface.snowBed);world.update(pose.z,overlay?0:dt,phase,routeFacing);
  let instrumentFrame=null;
  if(fallback){instrumentFrame=takeDriveInstrumentFrame();const opts={rear:controls.rear(),glance:controls.glance(),trafficActors:overlay==='garage'?[]:traffic.actors,phase,cameraMode,selected,reducedMotion:motionPreference.matches,cinematicMode,transmission:instrumentFrame.transmission,weather:weatherState,headlightMode:vehicleSwitches.headlights,playerBrake:vehicleSwitches.cutPropulsion&&controls.sample().brake>.2,chaseStyle,driftAware:driftCameraMode==='on',dt,first};if(measure)perfInspector.measureRender(null,()=>fallback.render(pose,opts));else fallback.render(pose,opts);first=false;}else{const advancedBody=highBodyMotion();if(!advancedBody)bodyResponse.reset();const visual={coldStart:!overlay&&vehicleSwitches.engineOn&&!motionPreference.matches&&cameraMode==='chase'?weatherState.snow:0,suspensionAttitude:advancedBody?bodyResponse.state:undefined,speed:overlay?0:sim.reversing?-sim.speed:sim.speed,steer:sim.steer,wheelSteer:sim.driftActive||sim.freeRoam?sim.wheelSteer:undefined,dt,brake:(sim.reversing&&!vehicleSwitches.cutPropulsion?controls.sample().gas:controls.sample().brake)>.2||sim.handbrake>.1,acceleration:sim.acceleration,lateralAcceleration:sim.lateralAcceleration,suspensionActive:!overlay&&cinematicMode==='on'&&!motionPreference.matches};visual.afterfire=overlay||motionPreference.matches?0:exhaust.flash();visual.handbrake=sim.handbrake;updateCarVisual(vehicle,visual);updateDetailedCar(vehicle,visual);setPlayerHeadlamps(vehicle,vehicleSwitches.headlights==='off');setDetailedHeadlamps(vehicle,vehicleSwitches.headlights==='off');updateCamera(dt,pose);weatherRain();if(cockpit.visible||isPorscheCockpitActive()){instrumentFrame??=takeDriveInstrumentFrame();presentPhysicalCockpit(instrumentFrame,overlay?0:dt);}if(renderer.shadowMap?.enabled&&(shadowFrame++%3===0||overlay==='garage'))renderer.shadowMap.needsUpdate=true;presentDriftFX();if(measure)perfInspector.measureRender(renderer,()=>renderWithScenicPlanar(now));else renderWithScenicPlanar(now);}
  if(overlay==='garage')syncGaragePreview();
  if(drivingAudio.status().enabled)drivingAudio.update({sim,transmission:vehicleSwitches.transmission(powertrain.telemetry(sim.speed)),input:vehicleSwitches.cutPropulsion?{...controls.sample(),gas:0}:controls.sample(),weather:weatherState,cameraMode,carId:selected},dt);
  let tachDue=false;if(!overlay){tachClock+=dt;if(tachClock>=.05){tachClock=0;tachDue=true;}}
  if(tachDue||cameraMode==='cockpit'&&overlay!=='garage'){instrumentFrame??=takeDriveInstrumentFrame();presentDriveInstruments(instrumentFrame,tachDue);}
  if(measure){if(roadFxSignature()!==fxSegmentBefore)perfInspector.suspend('postfx-transition');else perfInspector.finishFrame();}
  if(!overlay){if(lastDriveRaf!==null){const interval=Math.max(.001,(now-lastDriveRaf)/1000);dtAvg=frameSampleCount?mix(dtAvg,interval,.035):interval;frameSampleCount++;fps=1/dtAvg;if(!fallback&&(qualityMode==='auto'||qualityMode==='low')){const step=adaptiveQuality.sample(interval,quality,resolutionScale,resolutionMode==='auto',qualityMode==='auto'&&!softwareGL);if(step)applyAdaptive(step);}}lastDriveRaf=now;}
  statsClock+=dt;
  if(statsClock>.16){instrumentFrame??=takeDriveInstrumentFrame();updateHud(instrumentFrame);statsClock=0;}
 }
}
function scenicPlanarReserved(){
 return !!scenicPlanar&&quality==='high'&&!mobile&&!softwareGL&&cameraMode==='chase'&&!overlay;
}
function renderWithScenicPlanar(now,{allowPlanarCapture=true,snapshot=false}={}){
 const rearviewEligible=allowPlanarCapture&&!snapshot&&!booting&&!overlay&&!document.hidden&&
  !mobile&&!softwareGL&&quality==='high'&&!motionPreference.matches&&cameraMode==='cockpit'&&(isPorscheCockpitActive()||cockpit?.visible);
 if(rearviewEligible)cockpitRearview??=new CockpitRearview(renderer,scene);
 cockpitRearview?.update(now,rearviewEligible,isPorscheCockpitActive()?vehicle:cockpit,camera,shadow);
 // Automatic scenic captures use the established low-speed/frame-budget gate.
 // Scenic priority uses the same physical speed cap; beyond it, speed FX may run.
 const priorityPlanar=scenicPlanarEnabled&&(Math.abs(sim.speed)<=20||postFxRequest!=='off');
 if(scenicPriorityWasReserved&&!priorityPlanar)scenicPlanar?.disable('scenic speed handoff');
 scenicPriorityWasReserved=priorityPlanar;
 const autoPlanar=scenicPlanarAuto&&!scenicPlanarEnabled&&scenicPlanarReserved()&&allowPlanarCapture&&!snapshot&&!document.hidden&&!motionPreference.matches&&cinematicMode==='on'&&postFxRequest==='off'&&!roadMirrorRequested&&Math.abs(sim.speed)<=20;
 if(scenicAutoWasReserved&&!autoPlanar)scenicPlanar?.disable('automatic mode transition');
 scenicAutoWasReserved=autoPlanar;
 // A wide rear capture supplies local scenery to clearcoat and glass.
 // Keep mirror and manual planar passes exclusive. Lower tiers use sky IBL.
 const localGloss=allowPlanarCapture&&!snapshot&&!overlay&&!priorityPlanar&&!roadMirrorRequested&&
  quality==='high'&&!mobile&&!softwareGL&&cameraMode==='chase'&&cinematicMode==='on'&&!motionPreference.matches;
 exteriorReflections.capture(renderer,scene,now,localGloss,[camera,shadow,rainField,snowField,driftFX?.particles,driftFX?.marks]);
 presentRoadMirror(now,allowPlanarCapture);
 if(priorityPlanar||autoPlanar){
  if(allowPlanarCapture&&scenicPlanarReserved())scenicPlanar.update(camera,{now,enabled:true,accelerated:true,chase:true,driving:true,fps:frameSampleCount?fps:0,speed:sim.speed,otherPass:false,excluded:[sky,rainField,snowField,driftFX?.particles,driftFX?.marks,shadow]});
  if(priorityPlanar){releaseRoadFX();renderer.render(scene,camera);return;}
 }
 // Keep the same exposure and scene targets across the entire speed range.
 const cinematic=postFxRequest==='off'&&quality==='high'&&!mobile&&!softwareGL&&cameraMode==='chase'&&(!overlay||overlay==='pause')&&!document.hidden&&!motionPreference.matches&&cinematicMode==='on'&&!roadMirrorRequested;
 const blur=cinematic&&!snapshot&&!overlay?speedMotionBlurStrength(sim.speed):0;
 const fxMode=postFxRequest!=='off'?postFxRequest:cinematic?'drive':'off';
 if(fxMode==='off'||roadPostFXFailed){releaseRoadFX();renderer.render(scene,camera);return;}
 roadPostFX??=new RoadPostFX(renderer,{samples:postFxSamples});
 roadPostFX.render(scene,camera,{mode:fxMode,quality,softwareGL,mobile,cameraMode,overlay,hidden:document.hidden,reducedMotion:motionPreference.matches,planarReflection:false,night:weatherState?.night||0,snapshot,strength:postFxStrength,motionBlur:blur,colorGrade,wetness:weatherState?.wetness||0,frameTime:now});
 if(roadPostFX.failed)roadPostFXFailed=true;
}
// Never stacked with the sea capture or post FX; nothing is allocated unless
// every gate passes and the road is wet.
function presentRoadMirror(now,allowCapture){
 if(!roadMirrorRequested)return;
 if(qualityMode!=='high'||quality!=='high'||mobile||softwareGL||!renderer||cameraMode!=='chase'||overlay||scenicPlanarEnabled||postFxRequest!=='off'){roadMirror?.disable('unavailable');return;}
 if(!allowCapture)return;
 roadMirror??=new RoadMirror(renderer,scene,world);
 roadMirror.update(camera,{now,z:sim.z,speed:Math.abs(sim.speed),wetness:weatherState.wetness,fps:frameSampleCount?fps:0,sky,excluded:[rainField,snowField,driftFX?.particles,driftFX?.marks,shadow,vehicle]});
}
function boot(){
 booting=true;loading.hidden=false;setLoadingState('Preparing renderer…',{busy:true});
 readPrefs();if(porschePreviewRequested)selected='porsche';weatherTransition=new WeatherTransition(weatherMode,sim.simSeconds);scene=new THREE.Scene();scene.fog=new THREE.Fog('#c8dfec',150,1000);
 try{if(qualityMode==='compat')throw new Error('Compatibility selected');renderer=new THREE.WebGLRenderer({canvas,antialias:!mobile,alpha:false,powerPreference:'high-performance'});}catch(e){console.warn('WebGL unavailable; using compatibility rendering',e);const next=canvas.cloneNode(true);canvas.replaceWith(next);canvas=next;fallback=new CanvasWorld(canvas);document.querySelector('.identity-copy span').textContent='Coastal highway · compatibility mode';}
 if(renderer){try{const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');softwareGL=!!ext&&/swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)));}catch{}if(softwareGL)resolutionScale=.55;renderer.setClearColor('#b9d9ed');renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;renderer.outputColorSpace=THREE.SRGBColorSpace;}
 camera=new THREE.PerspectiveCamera(57,1,.07,3800);scene.add(camera);if(!fallback){sky=createAtmosphereSky();rainField=createRainField();snowField=createSnowField();windshieldFrost=createWindshieldFrost();camera.add(windshieldFrost);scene.add(sky,rainField,snowField);
 if(!mobile&&!softwareGL)passLights=new PassLights(scene);
 ambient=new THREE.HemisphereLight('#c4ddf6','#acab8e',1.5);sun=new THREE.DirectionalLight('#fff1dc',2.6);scene.add(ambient,sun,sun.target);if(renderer.shadowMap){renderer.shadowMap.type=THREE.PCFSoftShadowMap;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-22,right:22,top:30,bottom:-23,near:.5,far:135});sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00035;sun.shadow.normalBias=.035;}
 headlight=new THREE.SpotLight('#fff1db',0,90,.47,.78,1.4);headTarget=new THREE.Object3D();scene.add(headlight,headTarget);headlight.target=headTarget;
 try{environmentMap()}catch(e){console.warn('Reflection map unavailable',e);}reflections=new ReflectionEnvironment(renderer,scene);
 shadow=shadowMesh();scene.add(shadow);}
 sim.townBranchEnabled=!fallback; sim.ridgeSpurEnabled=!fallback; sim.stonegateEnabled=!fallback;
 sim.townBranchTrafficEnabled=!fallback;
 quality=qualityMode==='high'?'high':qualityMode==='low'?'low':(mobile||softwareGL)?'low':'high';
 world=fallback?{update(){},setQuality(){}}:new World(scene,quality);if(!fallback)world.stonegatePreview=sim.stonegateEnabled;if(!fallback&&!mobile&&!softwareGL)scenicPlanar=new ScenicPlanarReflections(renderer,scene,world);if(!fallback)driftFX=new DriftEffects(scene,{quality:!mobile&&!softwareGL?quality:'low',reducedMotion:motionPreference.matches});traffic=new Traffic(scene,trafficQuality(),{detail:trafficDetailMode()});controls=new Controls(document);controls.setActive(false);if($('hud'))$('hud').inert=true;canvas.inert=true;syncRoadPose(sim);buildVehicle();setupUi();setQuality(quality);
 // Expose read-only runtime telemetry for QA without permitting remote data collection.
 window.coastlineDebug=()=>({driftPoints:Math.floor(driftRun.points),bestDrift:driftRun.best,exhaustEvents:exhaust.count,exhaustPops:drivingAudio.popCount,afterfire:exhaust.flash(),speed:sim.speed,distance:sim.distance,simSeconds:sim.simSeconds,wallSeconds:sim.wallSeconds,droppedSeconds:sim.droppedSeconds,z:sim.z,x:sim.x,y:sim.y,roadGrade:sim.roadGrade,roadPitch:sim.roadPitch,roadRoll:sim.roadRoll,townStreet:{available:sim.townBranchEnabled===true,active:sim.townBranchRoute===true,route:townNavRoute(sim).id},ridgeStreet:{available:sim.ridgeSpurEnabled===true,active:sim.ridgeSpurEnabled===true&&sim.ridgeSpurRoute===true,route:townNavRoute(sim).id},stonegateStreet:{available:sim.stonegateEnabled===true,active:sim.stonegateEnabled===true&&sim.stonegateRoute===true,route:townNavRoute(sim).id},offroad:{active:!!sim.offroad,zone:sim.offroadZone||null,surface:sim.surfaceType||'asphalt',slope:sim.terrainSlope||0,grip:sim.surfaceGripFactor??1,drag:sim.surfaceDragFactor??1,railContact:!!sim.railContact,obstacleContact:sim.obstacleContact||null,rejection:sim.offroadRejection||null},transmission:vehicleSwitches.transmission(powertrain.telemetry(sim.speed)),vehicleSwitches:{engineOn:vehicleSwitches.engineOn,cutPropulsion:vehicleSwitches.cutPropulsion,headlights:vehicleSwitches.headlights,beam:headlight?.intensity??vehicleSwitches.beam(weatherState)},weatherMode,weather:{rain:weatherState.rain,snow:weatherState.snow,wetness:weatherState.wetness,mist:weatherState.mist,cloudCover:weatherState.cloudCover,transitioning:weatherTransition.active,label:weatherState.weatherLabel},windshieldFrost:windshieldFrost?getWindshieldFrostStatus(windshieldFrost):null,heading:sim.heading,routeFacing,reversing:!!sim.reversing,offset:sim.offset,nearMisses:sim.nearMisses,impacts:sim.impacts,quality,camera:cameraMode,cockpit:fallback?null:cockpitHostStatus(cockpit),steering:steeringMode,chaseStyle,driftCameraMode,snowBed:{tiles:driveSurface.snowBed.tiles.size,grip:driveSurface.snowBed.grip,front:driveSurface.snowBed.front,rear:driveSurface.snowBed.rear,spray:sim.snowSpray||0},drift:{active:!!sim.driftActive,drifting:!!sim.drifting,slipAngle:sim.slipAngle||0,velocityHeading:sim.velocityHeading??sim.heading,lateralG:sim.driftLateralG||0,handbrake:sim.handbrake||0},cinematic:cinematicMode,drivingAudio:drivingAudio.status(),resolution:resolutionMode,buffer:{width:canvas.width,height:canvas.height},overlay,fps,performanceInspector:perfInspector.getSnapshot(),hero:fallback?null:detailedCarStatus(vehicle),hdCar:vehicle?.children.some(o=>o.name?.startsWith('coastline-detailed-')&&o.visible)||false,porschePreview:{requested:porschePreviewRequested||selected==='porsche',active:isPorschePreviewActive(),cockpitActive:isPorscheCockpitActive(),compact:!fallback&&selected==='porsche'&&detailedCarStatus(vehicle).active==='porsche-compact',tuneNote:'independent Coastline 911-style simulation tune (not manufacturer specification)',status:selected==='porsche'&&!fallback?detailedCarStatus(vehicle):null},softwareGL,resolutionScale,graphics:fallback?'compatibility':'WebGL2',scenicPlanarPreference:scenicPlanarEnabled?'on':scenicPlanarAuto?'auto':'off',scenicPlanar:scenicPlanar?.getStatus()||null,roadMirror:roadMirror?.getStatus()||null,cockpitRearview:cockpitRearview?.getStatus()||null,postFx:{requested:postFxRequest,requestedSamples:postFxSamples,actual:roadPostFX?.stats.mode||'off',disabledByFailure:roadPostFXFailed,stats:roadPostFX?{...roadPostFX.stats}:null},render:{calls:renderer?.info.render.calls||0,triangles:renderer?.info.render.triangles||0},traffic:traffic.actors.filter(a=>a.active).length,townTraffic:{enabled:sim.townBranchTrafficEnabled===true,active:traffic.actors.filter(a=>a.active&&a.route==="on").length},booting,loadingHidden:!!loading?.hidden});
 const finishBoot=({timedOut=false}={})=>{
  world.update(sim.z,0,phase);world.snapReadyTextures?.();lighting(0);syncVehicleVisibility();
  const instrumentFrame=refreshDriveInstruments(false);updateHud(instrumentFrame);
  if(fallback){fallback.render(sim,{trafficActors:traffic.actors,phase,cameraMode,selected,reducedMotion:motionPreference.matches,cinematicMode,transmission:instrumentFrame.transmission,weather:weatherState,headlightMode:vehicleSwitches.headlights,playerBrake:vehicleSwitches.cutPropulsion&&controls.sample().brake>.2,chaseStyle,driftAware:driftCameraMode==='on',dt:1/60,first:true});}
  else{first=true;updateCamera(1);weatherRain();presentDriftFX();renderWithScenicPlanar(performance.now(),{allowPlanarCapture:false});}
  booting=false;controls.setActive(!overlay);if($('hud'))$('hud').inert=!!overlay;canvas.inert=!!overlay;
  setLoadingState('Ready',{busy:false});loading.hidden=true;
  if(timedOut)console.warn('Startup assets exceeded '+STARTUP_ASSET_TIMEOUT_MS+' ms; revealing fallback scene.');
  lastRaf=requestAnimationFrame(loop);
 };
 const tasks=[];
 if(!fallback){
  if(lastDetailPromise)tasks.push({label:'vehicle model',promise:lastDetailPromise,done:false});
  if(lastCockpitPromise)tasks.push({label:'cockpit',promise:lastCockpitPromise,done:false});
  if(quality==='high'){
   if(reflections?.pending)tasks.push({label:'sky reflections',promise:reflections.pending,done:false});
   const worldWait=world.waitForInitialTextures?.();
   if(worldWait)tasks.push({label:'surface textures',promise:worldWait,done:false});
  }
 }
 if(!tasks.length){finishBoot();return;}
 waitForStartupTasks(tasks).then(finishBoot,()=>finishBoot({timedOut:true}));
}
try{boot()}catch(e){console.error(e);loading.hidden=false;loading.textContent='Coastline could not start on this browser. Try a recent Safari or Chrome with WebGL enabled.';}
