import * as THREE from './vendor/three.module.js';
import {roadX,roadSlope,roadY} from './road.js';
import {World} from './world.js';
import {CAR_TYPES,createCar,createCockpit,updateCarVisual} from './cars.js';
import {Traffic} from './traffic.js';
import {Controls} from './controls.js';
import {CanvasWorld} from './fallback.js';
import {stepSteering,syncRoadPose} from './driving.js';
import {Powertrain} from './powertrain.js';
import {requestDetailedCar,setDetailedCarVisible,updateDetailedCar,disposeDetailedCar,detailedCarStatus} from './realcars.js';
import {ReflectionEnvironment} from './lighting-real.js';
import {CameraRig} from './camera-rig.js';
import {renderPixelRatio} from './render-resolution.js';
import {createCockpitHost,setCockpitHostActive,cancelCockpitHost,updateCockpitHost,cockpitHostStatus} from './cockpit-loader.js';

const $=id=>document.getElementById(id), clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), mix=(a,b,t)=>a+(b-a)*t, ease=(rate,dt)=>1-Math.exp(-rate*dt);
let canvas=$('game'); const loading=$('loading');
let fallback=null,softwareGL=false,resolutionScale=1;const cockpitCache=new Map();
const sim={x:roadX(0)+5.25,z:0,heading:Math.atan(roadSlope(0)),speed:0,offset:5.25,lateralSpeed:0,distance:0,nearMisses:0,impacts:0,steer:0,shake:0,nearby:0,acceleration:0,lateralAcceleration:0,simSeconds:0,wallSeconds:0,droppedSeconds:0};
const powertrain=new Powertrain(CAR_TYPES[0],0);
let renderer,scene,camera,world,traffic,controls,vehicle,cockpit,sky,shadow,sun,ambient,headlight,headTarget,reflections;let shadowFrame=0;
let selected='gt',cameraMode='chase',overlay=null,phase=.58,shadowMode='high',quality='high',qualityMode='auto',trafficMode='normal',timeMode='live',steeringMode='assisted',cinematicMode='on',resolutionMode='auto',acc=0,last=0,fps=60,dtAvg=1/60,statsClock=0,qualityClock=0,toastTimer=0,pausedByHidden=false,focusReturn=null;
let fixed=1/60,lastRaf=0,first=true,lastQualityChange=-Infinity,lastRender=-Infinity;
let mobile=matchMedia('(pointer:coarse)').matches;const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');const cameraRig=new CameraRig();
function readPrefs(){resolutionMode=mobile?'auto':'1080';try{const p=JSON.parse(localStorage.getItem('coastline-v1')||'{}');if(CAR_TYPES.some(c=>c.id===p.car))selected=p.car;if(p.camera==='cockpit')cameraMode=p.camera;if(['auto','high','low','compat'].includes(p.quality))qualityMode=p.quality;if(['light','normal','busy'].includes(p.traffic))trafficMode=p.traffic;if(['live','day','golden','dusk','night'].includes(p.time))timeMode=p.time;if(p.steering==='manual')steeringMode='manual';if(p.cinematic==='off')cinematicMode='off';if(['auto','1080','720'].includes(p.resolution))resolutionMode=p.resolution;}catch{}}
function savePrefs(){try{localStorage.setItem('coastline-v1',JSON.stringify({car:selected,camera:cameraMode,quality:qualityMode,traffic:trafficMode,time:timeMode,steering:steeringMode,cinematic:cinematicMode,resolution:resolutionMode}))}catch{}}
function toast(text){const el=$('toast');el.textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.textContent=''},2500)}
function skyMesh(){
 const mat=new THREE.ShaderMaterial({
  side:THREE.BackSide,depthWrite:false,uniforms:{sunDir:{value:new THREE.Vector3(-.7,.7,-.3)},zenith:{value:new THREE.Color('#4684ba')},horizon:{value:new THREE.Color('#c8e7f3')},sunColor:{value:new THREE.Color('#fff1d4')},cloudColor:{value:new THREE.Color('#fff7e9')},night:{value:0},detail:{value:1}},
  vertexShader:`varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 vDir; uniform vec3 sunDir,zenith,horizon,sunColor,cloudColor;uniform float night,detail;
  float hash(vec2 a){return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 a){vec2 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
  void main(){vec3 d=normalize(vDir);float h=max(d.y,0.);vec3 c=mix(horizon,zenith,pow(h,.45));float sun=clamp(dot(d,sunDir),0.,1.);c+=sunColor*(pow(sun,28.)*.13+smoothstep(.99965,.99992,sun)*2.8)*(1.-night);
  vec2 p=d.xz/(max(d.y,.02)+.20)*3.3;float clouds=detail>.5?n(p)*.58+n(p*2.14)*.26+n(p*4.61)*.12+n(p*9.1)*.04:n(p)*.68+n(p*2.14)*.32;float a=smoothstep(.53,.73,clouds)*smoothstep(.025,.16,d.y);c=mix(c,cloudColor,a*.44*(1.-night*.8));
  vec2 stars=vec2(atan(d.z,d.x),asin(clamp(d.y,-1.,1.)))*340.;float st=step(.997,hash(floor(stars)))*(1.-smoothstep(.02,.32,length(fract(stars)-.5)));c+=st*night*smoothstep(.03,.28,h)*.55;gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`
 });
 const mesh=new THREE.Mesh(new THREE.SphereGeometry(3200,24,14),mat);mesh.frustumCulled=false;mesh.renderOrder=1000;return mesh;
}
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
const COLORS={
 day:['#4d90c3','#d0e6ee','#fff3dc','#f6f5ea','#b8d8f6','#a4ac90'],
 golden:['#667e9e','#f6ce9e','#ffbb76','#ffe0b3','#a8bad7','#ae9c83'],
 night:['#061225','#1c3045','#b8d6f8','#33495f','#5f7cbd','#4b4a55']
};
const cTmp=Array.from({length:6},()=>new THREE.Color()),cA=new THREE.Color(),cB=new THREE.Color();
function lighting(){
 const ang=(phase-.25)*Math.PI*2,h=Math.sin(ang),day=clamp((h+.14)/.38,0,1),warm=clamp(1-Math.abs(h)/.48,0,1)*day;
 const sets=[COLORS.night,COLORS.day,COLORS.golden];
 for(let i=0;i<6;i++){cA.set(sets[0][i]);cB.set(sets[1][i]);cTmp[i].copy(cA).lerp(cB,day).lerp(cB.set(sets[2][i]),warm*.85);}
 if(fallback){if(timeMode==='live')$('timeOfDay').textContent=day<.25?'Night':warm>.7?(phase<.5?'Sunrise':'Sunset'):day<.75?'Twilight':'Daylight';return;}
 const dir=sky.material.uniforms.sunDir.value;dir.set(-Math.cos(ang)*.85,Math.max(.025,h),-.54).normalize();
 sky.material.uniforms.zenith.value.copy(cTmp[0]);sky.material.uniforms.horizon.value.copy(cTmp[1]);sky.material.uniforms.sunColor.value.copy(cTmp[2]);sky.material.uniforms.cloudColor.value.copy(cTmp[3]);sky.material.uniforms.night.value=1-day;
 scene.fog.color.copy(cTmp[1]);ambient.color.copy(cTmp[4]);ambient.groundColor.copy(cTmp[5]);ambient.intensity=mix(.60,1.65,day);
 sun.color.copy(cTmp[2]);sun.intensity=mix(.16,2.65,day);sun.target.position.set(Math.round(sim.x*5)/5,roadY(sim.z-8),Math.round((sim.z-8)*5)/5);sun.position.copy(sun.target.position).addScaledVector(dir,78);sun.target.updateMatrixWorld();
 scene.environmentIntensity=mix(.12,reflections?.target&&quality==='high'?.51:.66,day);headlight.intensity=(1-day)*760;
 if(timeMode==='live')$('timeOfDay').textContent=day<.25?'Night':warm>.7?(phase<.5?'Sunrise':'Sunset'):day<.75?'Twilight':'Daylight';
}
function shadowMesh(){
 const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{},vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec2 vUv;void main(){vec2 p=(vUv-.5)*2.;float a=exp(-dot(p,p)*3.5)*(1.-smoothstep(.65,1.,length(p)));gl_FragColor=vec4(.02,.022,.018,a*.48);}`});
 const geometry=new THREE.PlaneGeometry(3.6,6.4);geometry.rotateX(-Math.PI/2);return new THREE.Mesh(geometry,m);
}
function refreshDetailed(){
 const car=vehicle;if(!car||fallback)return;
 const allow=()=>overlay==='garage'||quality==='high'||(qualityMode==='auto'&&!softwareGL&&resolutionScale>=.86&&fps>=48);
 if(!allow()){setDetailedCarVisible(car,false);return;}
 requestDetailedCar(car,selected,{quality:'high',heroQuality:quality,garage:overlay==='garage'}).then(ok=>{if(vehicle!==car||!allow())setDetailedCarVisible(car,false);else if(ok&&overlay==='garage')first=true;}).catch(()=>setDetailedCarVisible(car,false));
}
function refreshCockpit(){
 if(!cockpit)return;
 const visible=!fallback&&cameraMode==='cockpit'&&overlay!=='garage';
 setCockpitHostActive(cockpit,{visible,quality}).catch(()=>{});
}
function buildVehicle(){
 if(vehicle){disposeDetailedCar(vehicle);scene.remove(vehicle);}if(cockpit){cancelCockpitHost(cockpit);camera.remove(cockpit);}
 const car=CAR_TYPES.find(c=>c.id===selected)||CAR_TYPES[0];powertrain.reset(car,sim.speed);vehicle=createCar(car.id,car.color);scene.add(vehicle);vehicle.visible=overlay==='garage'||cameraMode==='chase';vehicle.position.set(sim.x,roadY(sim.z),sim.z);if(fallback){cockpit=null;return;}if(!cockpitCache.has(car.id)){const host=createCockpitHost(car.id,{fallback:createCockpit(car.id),allowLowAsset:true});host.name='Cabin / '+car.id;cockpitCache.set(car.id,host);}cockpit=cockpitCache.get(car.id);camera.add(cockpit);refreshDetailed();refreshCockpit();
}
function trafficQuality(){return quality==='low'?(trafficMode==='light'?'sparse':trafficMode==='busy'?'low-busy':'low-normal'):(trafficMode==='light'?'low':trafficMode==='busy'?'high':'medium')}
function setQuality(q){
 quality=q==='low'?'low':'high';
 if(renderer){sky.material.uniforms.detail.value=quality==='high'?1:0;const high=quality==='high'&&!softwareGL;reflections?.setHigh(high);if(renderer.shadowMap){renderer.shadowMap.enabled=high;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=high;sun.castShadow=high;}}resize();
 world?.setQuality?.(quality);traffic?.setQuality(trafficQuality());
 scene.fog.near=quality==='low'?125:150;scene.fog.far=quality==='low'?560:1050;refreshDetailed();refreshCockpit();
}
function resize(){const rect=canvas.getBoundingClientRect(),w=Math.max(1,rect.width||innerWidth),h=Math.max(1,rect.height||innerHeight);const ratio=renderPixelRatio({width:w,height:h,mode:resolutionMode,quality,mobile,devicePixelRatio:devicePixelRatio||1,adaptiveScale:resolutionScale});if(fallback){fallback.resize(resolutionMode==='auto'?null:ratio);return;}if(!renderer)return;renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=overlay==='garage'?(w<h?64:53):cameraMode==='cockpit'?(w<h?72:62):(w<h?66:57);camera.clearViewOffset();if(overlay==='garage'){camera.setViewOffset(w,h,w>=h?w*.14:0,w<h?h*.19:0,w,h);}camera.updateProjectionMatrix();}
function resetCar(clearTrip=false){sim.offset=5.25;sim.lateralSpeed=0;sim.heading=Math.atan(roadSlope(sim.z));sim.x=roadX(sim.z)+sim.offset;syncRoadPose(sim);sim.speed=0;powertrain.reset(CAR_TYPES.find(c=>c.id===selected)||CAR_TYPES[0],sim.speed);sim.steer=0;sim.shake=0;sim.acceleration=0;sim.lateralAcceleration=0;if(clearTrip){sim.distance=0;sim.nearMisses=0;sim.impacts=0;}controls.clear();traffic.reset(sim.z);first=true;updateHud();toast('Car reset to road');}
function toggleCamera(){cameraMode=cameraMode==='chase'?'cockpit':'chase';vehicle.visible=cameraMode==='chase';refreshCockpit();$('cameraBtn').setAttribute('aria-pressed',String(cameraMode==='cockpit'));first=true;resize();savePrefs();toast(cameraMode==='cockpit'?'Cockpit view':'Chase view');}
function renderGarage(){const list=$('carList');const wasInside=list.contains(document.activeElement);list.replaceChildren();for(const car of CAR_TYPES){const b=document.createElement('button');b.className='car-card';b.type='button';b.setAttribute('aria-pressed',String(selected===car.id));b.style.setProperty('--paint',car.color);const sw=document.createElement('span');sw.className='car-swatch';const copy=document.createElement('span');copy.className='car-copy';const name=document.createElement('strong');name.textContent=car.name;const cat=document.createElement('small');cat.textContent=car.category;copy.append(name,cat);const spec=document.createElement('span');spec.className='car-spec';spec.textContent=car.maxSpeed+' km/h';b.append(sw,copy,spec);b.title=car.description;b.onclick=()=>{selected=car.id;sim.speed=0;sim.acceleration=0;sim.lateralAcceleration=0;buildVehicle();first=true;renderGarage();savePrefs();};list.append(b);if(wasInside&&selected===car.id)b.focus({preventScroll:true});}}
function openOverlay(name){
 if(!overlay)focusReturn=document.activeElement;for(const id of ['garage','pause','settings'])$(id).hidden=id!==name;overlay=name;
 controls.setActive(!name);$('hud').inert=!!name;canvas.inert=!!name;vehicle.visible=name==='garage'||cameraMode==='chase';refreshCockpit();first=true;if(name==='garage')renderGarage();if(name!=='pause'&&$('snapshotBox')){$('snapshotBox').hidden=true;$('snapshotImage').removeAttribute?.('src');$('snapshotDownload').removeAttribute?.('href');}resize();refreshDetailed();
 if(name){$(name).querySelector('button,select')?.focus({preventScroll:true});}
 else {focusReturn?.focus?.({preventScroll:true});focusReturn=null;controls.clear();}
 acc=0;
}
function captureRoad(){
 try{
  if(renderer){updateCamera(1/60);renderer.render(scene,camera);}else fallback.render(sim,{trafficActors:traffic.actors,phase,cameraMode,selected,reducedMotion:motionPreference.matches,cinematicMode,transmission:powertrain.telemetry(sim.speed)});
  const out=document.createElement('canvas');out.width=canvas.width;out.height=canvas.height;const g=out.getContext('2d');
  g.drawImage(canvas,0,0);const w=out.width,h=out.height,scale=Math.min(w,h)/600;
  const grad=g.createLinearGradient(0,h*.76,0,h);grad.addColorStop(0,'rgba(0,0,0,0)');grad.addColorStop(1,'rgba(0,0,0,.63)');g.fillStyle=grad;g.fillRect(0,h*.76,w,h*.24);
  g.fillStyle='#ffffff';g.font='600 '+Math.max(12,15*scale)+'px system-ui,sans-serif';g.fillText('COASTLINE  ·  '+(fallback?'Compatibility':'WebGL 3D'),22*scale,h-38*scale);g.font=Math.max(11,13*scale)+'px system-ui,sans-serif';g.fillText((sim.distance/1000).toFixed(2)+' km  /  '+Math.round(sim.speed*3.6)+' km/h  /  '+$('timeOfDay').textContent,22*scale,h-18*scale);
  const a=$('snapshotDownload'),img=$('snapshotImage'),url=out.toDataURL('image/png');a.download='coastline-'+Date.now()+'.png';a.href=url;img.src=url;$('snapshotBox').hidden=false;toast('Snapshot ready');
 }catch(e){console.warn('Snapshot failed',e);toast('Snapshot unavailable in this browser');}
}
function setupUi(){
 const res=$('resolutionSelect');if(res){res.value=resolutionMode;res.onchange=e=>{resolutionMode=e.target.value;resize();savePrefs();updateHud();toast(resolutionMode==='auto'?'Adaptive resolution':resolutionMode+'p render target');};}
 const cinematic=$('cinematicSelect');if(cinematic){cinematic.value=cinematicMode;cinematic.onchange=e=>{cinematicMode=e.target.value;cameraRig.reset();first=true;savePrefs();updateHud();};}
 $('qualitySelect').value=qualityMode;$('trafficSelect').value=trafficMode;$('timeSelect').value=timeMode;const steering=$('steeringSelect');if(steering){steering.value=steeringMode;steering.onchange=e=>{steeringMode=e.target.value;sim.heading=Math.atan(roadSlope(sim.z));sim.lateralSpeed=0;syncRoadPose(sim);controls.clear();savePrefs();toast(steeringMode==='manual'?'Manual steering':'Assisted steering');};}
 $('garageBtn').onclick=()=>openOverlay('garage');$('pauseBtn').onclick=()=>openOverlay('pause');$('cameraBtn').onclick=toggleCamera;$('settingsBtn').onclick=()=>openOverlay('settings');
 $('driveBtn').onclick=()=>openOverlay(null);$('resetBtn').onclick=()=>{resetCar();openOverlay(null)};if($('captureBtn'))$('captureBtn').onclick=captureRoad;
 document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>openOverlay(b.dataset.close==='settings'?'pause':null));
 $('qualitySelect').onchange=e=>{const forceChanged=(qualityMode==='compat')!==(e.target.value==='compat');qualityMode=e.target.value;if(forceChanged){savePrefs();location.reload();return;}resolutionScale=softwareGL?.55:1;setQuality(qualityMode==='low'?'low':qualityMode==='auto'&&(mobile||softwareGL)?'low':'high');savePrefs()};
 $('trafficSelect').onchange=e=>{trafficMode=e.target.value;traffic.setQuality(trafficQuality());savePrefs()};
 $('timeSelect').onchange=e=>{timeMode=e.target.value;applyTime();savePrefs()};
 $('tiltBtn').onclick=async()=>{if(controls.tiltEnabled){controls.disableTilt();toast('Tilt steering off')}else{const allowed=await controls.enableTilt();toast(allowed?'Tilt enabled. Hold phone comfortably.':'Tilt unavailable. Use touch steering.');}$('tiltBtn').setAttribute('aria-pressed',String(controls.tiltEnabled));};
 document.addEventListener('keydown',e=>{if(overlay&&e.code==='Tab'){const all=[...$(overlay).querySelectorAll('button:not([disabled]), select:not([disabled]), [tabindex="0"]')];if(all.length){const a=all[0],z=all[all.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}}}if(e.code==='Escape'){e.preventDefault();openOverlay(overlay==='settings'?'pause':overlay?null:'pause');}if(!overlay&&!e.repeat&&e.code==='KeyC')toggleCamera();if(!overlay&&!e.repeat&&e.code==='KeyR')resetCar();});
 document.addEventListener('visibilitychange',()=>{controls.clear();acc=0;last=0;pausedByHidden=document.hidden;});
 window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();controls.clear();cancelAnimationFrame(lastRaf);loading.hidden=false;loading.textContent='Graphics paused. Restoring the game…';});canvas.addEventListener('webglcontextrestored',()=>{location.reload()});
 applyTime();renderGarage();
}
function applyTime(){const p={day:.50,golden:.715,dusk:.758,night:.93};if(timeMode in p){phase=p[timeMode];$('timeOfDay').textContent={day:'Daylight',golden:'Golden hour',dusk:'Dusk',night:'Night'}[timeMode];}lighting();}
function tick(dt){
 const car=CAR_TYPES.find(c=>c.id===selected)||CAR_TYPES[0],oldSpeed=sim.speed,oldHeading=sim.heading;const input=controls.sample(),gas=powertrain.beginStep(car,sim.speed,input.gas,input.brake,dt);stepSteering(sim,car,{...input,gas},dt,steeringMode);const turn=Math.atan2(Math.sin(sim.heading-oldHeading),Math.cos(sim.heading-oldHeading));sim.acceleration=mix(sim.acceleration,clamp((sim.speed-oldSpeed)/dt,-14,12),ease(10,dt));sim.lateralAcceleration=mix(sim.lateralAcceleration,clamp(-turn/dt*sim.speed,-10,10),ease(9,dt));sim.simSeconds+=dt;
 const result=traffic.update(sim,dt);if(result.collision){sim.impacts++;sim.speed*=.42;sim.shake=.72;sim.lateralSpeed*=.3;toast('Impact • ease off the throttle');}
 if(result.nearMisses){sim.nearMisses+=result.nearMisses;toast('Close pass +'+result.nearMisses);}
 sim.nearby=result.nearby;
 sim.shake*=Math.exp(-5*dt);if(timeMode==='live')phase=(phase+dt/540)%1;
}
const camGoal=new THREE.Vector3(),lookGoal=new THREE.Vector3(),viewLook=new THREE.Vector3(),fwd=new THREE.Vector3(),right=new THREE.Vector3(),p=new THREE.Vector3();
function updateCamera(dt){
 syncRoadPose(sim);const y=sim.y;p.set(sim.x,y,sim.z);fwd.set(-Math.sin(sim.heading),0,-Math.cos(sim.heading));right.set(Math.cos(sim.heading),0,-Math.sin(sim.heading));
 vehicle.position.copy(p);vehicle.rotation.set(sim.roadPitch,sim.heading,sim.roadRoll,'YXZ');shadow.position.set(sim.x,y+.026,sim.z);shadow.quaternion.copy(vehicle.quaternion);
 if(overlay==='garage'){
  cameraRig.reset();const garageRange=Math.max(1,.54/Math.max(.32,camera.aspect));camGoal.copy(p).addScaledVector(fwd,5.7*garageRange).addScaledVector(right,-4.6*garageRange);camGoal.y=roadY(camGoal.z)+2.6;lookGoal.copy(p);lookGoal.y=y+.78;
  if(first){camera.position.copy(camGoal);viewLook.copy(lookGoal);}else{camera.position.lerp(camGoal,ease(8,dt));viewLook.lerp(lookGoal,ease(9,dt));}
  camera.up.set(0,1,0);camera.lookAt(viewLook);first=false;
 }else{
  cameraRig.update(camera,sim,{dt,mode:cameraMode,carHeight:vehicle.userData.height||1.25,first,reducedMotion:motionPreference.matches||cinematicMode==='off',aspect:camera.aspect,intensity:1});first=false;
 }
 sky.position.copy(camera.position);headlight.position.copy(p).addScaledVector(fwd,2);headlight.position.y=roadY(headlight.position.z)+.55;headTarget.position.copy(p).addScaledVector(fwd,24);headTarget.position.y=roadY(headTarget.position.z)+.04;headTarget.updateMatrixWorld();
}
function updateHud(){const kmh=Math.round(sim.speed*3.6),style=$('driveView')?.style;style?.setProperty?.('--speed-effect',String(clamp((kmh-60)/165,0,1)**1.1));style?.setProperty?.('--speed-meter',String(clamp(kmh/300,0,1)));style?.setProperty?.('--cinematic-enabled',cinematicMode==='on'&&!motionPreference.matches?'1':'0');$('speed').textContent=kmh;$('gear').textContent=powertrain.telemetry(sim.speed).gear;$('distance').textContent=(sim.distance/1000).toFixed(2);$('nearMisses').textContent=sim.nearMisses;$('impacts').textContent=sim.impacts;$('fps').textContent=Math.round(fps);$('trafficCount').textContent=sim.nearby;const info=$('renderInfo');if(info)info.textContent=(fallback?'Renderer: Compatibility 2D':('Renderer: WebGL 3D'+(softwareGL?' · Software':'')+' · '+(resolutionMode==='auto'?Math.round(resolutionScale*100)+'% scale':resolutionMode+'p target')))+' · '+canvas.width+'×'+canvas.height;}
function loop(now){
 lastRaf=requestAnimationFrame(loop);const realDt=last?Math.max(.001,(now-last)/1000):1/60,dt=clamp(realDt,0,.10);last=now;
 if(!pausedByHidden&&document.visibilityState!=='hidden'){
  if(overlay&&now-lastRender<100&&!first)return;lastRender=now;
  if(!overlay){const advance=Math.min(realDt,.30);sim.wallSeconds+=realDt;sim.droppedSeconds+=Math.max(0,realDt-advance);acc=Math.min(acc+advance,.30+fixed);let steps=0;while(acc+1e-10>=fixed&&steps++<19){tick(fixed);acc=Math.max(0,acc-fixed);}}else acc=0;
  world.update(sim.z,overlay?0:dt,phase);
  if(timeMode==='live'||statsClock===0)lighting();
  if(fallback){fallback.render(sim,{trafficActors:traffic.actors,phase,cameraMode,selected,reducedMotion:motionPreference.matches,cinematicMode,transmission:powertrain.telemetry(sim.speed)});first=false;}else{const visual={speed:overlay?0:sim.speed,steer:sim.steer,dt,brake:controls.sample().brake>.2,acceleration:sim.acceleration,lateralAcceleration:sim.lateralAcceleration,suspensionActive:!overlay&&cinematicMode==='on'&&!motionPreference.matches};updateCarVisual(vehicle,visual);updateDetailedCar(vehicle,visual);updateCamera(dt);if(cockpit.visible){const tx=powertrain.telemetry(sim.speed);updateCockpitHost(cockpit,{speed:sim.speed,gear:tx.gear,rpm:tx.rpm,steer:sim.steer,phase,dt:overlay?0:dt,throttle:controls.sample().gas});}if(renderer.shadowMap?.enabled&&(shadowFrame++%3===0||overlay==='garage'))renderer.shadowMap.needsUpdate=true;renderer.render(scene,camera);}
  if(!overlay){dtAvg=mix(dtAvg,realDt,.035);fps=1/dtAvg;}
  statsClock+=dt;qualityClock+=realDt;
  if(statsClock>.16){updateHud();statsClock=0;}
  if(qualityClock>4){qualityClock=0;if(!overlay&&(qualityMode==='auto'||qualityMode==='low')&&!fallback){if(fps<42&&quality==='high'){setQuality('low');lastQualityChange=now;}else if(fps<38&&quality==='low'&&resolutionMode==='auto'&&resolutionScale>.48){resolutionScale=Math.max(.48,resolutionScale*.78);setQuality('low');lastQualityChange=now;}else if(qualityMode==='auto'&&fps>57&&quality==='low'&&now-lastQualityChange>35000&&!softwareGL){if(resolutionMode==='auto'&&resolutionScale<.98){resolutionScale=Math.min(1,resolutionScale+.12);setQuality('low');}else setQuality('high');lastQualityChange=now;}}}
 }
}
function boot(){
 readPrefs();scene=new THREE.Scene();scene.fog=new THREE.Fog('#c8dfec',150,1000);
 try{if(qualityMode==='compat')throw new Error('Compatibility selected');renderer=new THREE.WebGLRenderer({canvas,antialias:!mobile,alpha:false,powerPreference:'high-performance'});}catch(e){console.warn('WebGL unavailable; using compatibility rendering',e);const next=canvas.cloneNode(true);canvas.replaceWith(next);canvas=next;fallback=new CanvasWorld(canvas);document.querySelector('.identity-copy span').textContent='Coastal highway · compatibility mode';}
 if(renderer){try{const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');softwareGL=!!ext&&/swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)));}catch{}if(softwareGL)resolutionScale=.55;renderer.setClearColor('#b9d9ed');renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;renderer.outputColorSpace=THREE.SRGBColorSpace;}
 camera=new THREE.PerspectiveCamera(57,1,.07,3800);scene.add(camera);if(!fallback){sky=skyMesh();scene.add(sky);
 ambient=new THREE.HemisphereLight('#c4ddf6','#acab8e',1.5);sun=new THREE.DirectionalLight('#fff1dc',2.6);scene.add(ambient,sun,sun.target);if(renderer.shadowMap){renderer.shadowMap.type=THREE.PCFSoftShadowMap;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-22,right:22,top:30,bottom:-23,near:.5,far:135});sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00035;sun.shadow.normalBias=.035;}
 headlight=new THREE.SpotLight('#ffefd4',0,90,.43,.62,1.4);headTarget=new THREE.Object3D();scene.add(headlight,headTarget);headlight.target=headTarget;
 try{environmentMap()}catch(e){console.warn('Reflection map unavailable',e);}reflections=new ReflectionEnvironment(renderer,scene);
 shadow=shadowMesh();scene.add(shadow);}
 quality=qualityMode==='high'?'high':qualityMode==='low'?'low':(mobile||softwareGL)?'low':'high';
 world=fallback?{update(){},setQuality(){}}:new World(scene,quality);traffic=new Traffic(scene,trafficQuality());controls=new Controls(document);syncRoadPose(sim);buildVehicle();setupUi();setQuality(quality);world.update(sim.z,0,phase);updateHud();if(fallback){fallback.render(sim,{trafficActors:traffic.actors,phase,cameraMode,selected,reducedMotion:motionPreference.matches,cinematicMode,transmission:powertrain.telemetry(sim.speed)});}else{updateCamera(1);renderer.render(scene,camera);}loading.hidden=true;
 // Expose read-only runtime telemetry for QA without permitting remote data collection.
 window.coastlineDebug=()=>({speed:sim.speed,distance:sim.distance,simSeconds:sim.simSeconds,wallSeconds:sim.wallSeconds,droppedSeconds:sim.droppedSeconds,z:sim.z,x:sim.x,y:sim.y,roadGrade:sim.roadGrade,roadPitch:sim.roadPitch,roadRoll:sim.roadRoll,transmission:powertrain.telemetry(sim.speed),heading:sim.heading,nearMisses:sim.nearMisses,impacts:sim.impacts,quality,camera:cameraMode,cockpit:fallback?null:cockpitHostStatus(cockpit),steering:steeringMode,cinematic:cinematicMode,resolution:resolutionMode,buffer:{width:canvas.width,height:canvas.height},overlay,fps,hero:fallback?null:detailedCarStatus(vehicle),hdCar:vehicle?.children.some(o=>o.name?.startsWith('coastline-detailed-')&&o.visible)||false,softwareGL,resolutionScale,graphics:fallback?'compatibility':'WebGL2',render:{calls:renderer?.info.render.calls||0,triangles:renderer?.info.render.triangles||0},traffic:traffic.actors.filter(a=>a.active).length});
 lastRaf=requestAnimationFrame(loop);
}
try{boot()}catch(e){console.error(e);loading.hidden=false;loading.textContent='Coastline could not start on this browser. Try a recent Safari or Chrome with WebGL enabled.';}
