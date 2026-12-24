// Isolated V9 acceptance extension; run against a frozen docs with the V8 suites.
// Node CPU/DOM/scene checks, not a browser/GPU/device benchmark.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const here=path.dirname(fileURLToPath(import.meta.url)),docs=process.argv[2]&&!process.argv[2].startsWith('--')?path.resolve(process.argv[2]):path.join(here,'docs');
const modulesOnly=process.argv.includes('--modules-only');
const mod=f=>import(pathToFileURL(path.join(docs,f)));
const T=await mod('vendor/three.module.js'),road=await mod('road.js'),{CAR_TYPES,createCar}=await mod('cars.js');
const D=await mod('driving.js'),A=await mod('atmosphere.js'),R=await mod('rain.js'),{CameraRig}=await mod('camera-rig.js'),H=await mod('hud-v8.js');
const {roadX,roadY,roadSlope,roadPitch,roadRoll,roadMetric}=road;
let pass=0,fail=0,skip=0;
async function check(name,fn){try{await fn();pass++;console.log('PASS',name)}catch(e){fail++;console.error('FAIL',name,e.stack)}}
const close=(a,b,t=1e-8)=>assert(Math.abs(a-b)<=t,a+' vs '+b);
const unit=v=>close(Math.hypot(...v),1,1e-10);
const finite=o=>Object.values(o).filter(x=>typeof x==='number').every(Number.isFinite);
const mk=(z=-300,kmh=60,off=0)=>({x:roadX(z)+off,y:roadY(z),z,heading:Math.atan(roadSlope(z)),offset:off,speed:kmh/3.6,distance:0,steer:0,lateralSpeed:0,shake:0});
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
await check('V9 weather: deterministic 5 modes, solar/moon geometry, continuous changing cycle and paused retarget',()=>{
 let n=0;for(const mode of A.WEATHER_MODES)for(let i=0;i<601;i++){
  const s=A.sampleAtmosphere(i/600,i*.9,mode);
  assert(finite(s));unit(s.sunDir);unit(s.keyDir);unit(s.moonDir);
  for(const k of ['rain','wetness','mist','cloudCover','day','night','fogNearFactor','fogFarFactor'])assert(s[k]>=0&&s[k]<=1,k);
  for(const c of Object.values(s.colors))assert(c.length===3&&c.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  assert.deepEqual(s,A.sampleAtmosphere(i/600,i*.9,mode));n++;
 }
 assert.deepEqual(A.sampleWeather(0),A.sampleWeather(450));
 const rain=A.sampleWeather(150),after=A.sampleWeather(225);assert(rain.rain>.8&&rain.wetness>.95&&after.rain===0&&after.wetness>.7);
 const p=.58,simulationTime=42,drive=Object.freeze(mk(-600,82,5.25)),w=new A.WeatherTransition('clear',simulationTime);
 const original=w.sample(simulationTime,0);assert(w.setMode('rain'));assert.equal(w.sample(simulationTime,0).rain,0);
 let previous=A.sampleAtmosphere(p,simulationTime,w.mode,original),max=0;
 for(let i=0;i<66;i++){const s=A.sampleAtmosphere(p,simulationTime,w.mode,w.sample(simulationTime,1/60));max=Math.max(max,Math.abs(s.sunIntensity-previous.sunIntensity));assert(s.rain>=previous.rain-1e-10);previous=s;}
 assert(w.active&&previous.rain>.4&&previous.rain<.48&&max<.06);assert.equal(drive.distance,0);
 const mid=w.current;assert(w.setMode('overcast'));for(const k of ['rain','wetness','mist','cloudCover'])close(w.sample(simulationTime,0)[k],mid[k]);
 for(let i=0;i<134;i++)w.sample(simulationTime,1/60);assert(!w.active&&w.current.rain===0&&w.current.cloudCover===.86);
 const day=A.sampleAtmosphere(.50,0,'clear'),night=A.sampleAtmosphere(.93,0,'clear'),storm=A.sampleAtmosphere(.50,0,'rain');
 assert(day.sunIntensity>storm.sunIntensity*3&&day.fogFarFactor>storm.fogFarFactor*2&&night.headlightIntensity>700&&night.sunDir[1]<0&&day.sunDir[1]>.8);
 console.log('  '+n+' weather cases; paused transition max intensity delta '+max.toFixed(5));
});
await check('V9 atmosphere/rain: immutable resource pool, shared world haze, no low/disabled particle draw',async()=>{
 const {World}=await mod('world.js'),scene=new T.Scene();scene.fog=new T.Fog(0,150,1050);
 const sky=A.createAtmosphereSky();scene.add(sky);const field=R.createRainField();scene.add(field);
 const geometry=sky.geometry,material=sky.material,noise=material.uniforms.cloudNoise.value,rg=field.geometry,rm=field.material;
 const hash=createHash('sha256').update(noise.image.data).digest('hex');assert.equal(hash,'ff7666e831134d11dc6f5c7aaec50e42be9cb69520307852199da2a119ccbebc');
 assert.equal(geometry.index.count/3,624);assert(noise.generateMipmaps&&noise.wrapS===T.RepeatWrapping);
 const world=new World(scene,'high');world.update(0,.016,.58);
 const pos=new T.Vector3(100,17,-100000);
 for(let i=0;i<60;i++){const quality=i%3?'high':'low',mode=A.WEATHER_MODES[i%5],s=A.sampleAtmosphere(.58+i*.001,i*2.3,mode);
  A.applyAtmosphere(sky,s,{quality,timeSeconds:i*2.3});scene.fog.color.setRGB(...s.colors.horizon);scene.fog.near=(quality==='high'?150:125)*s.fogNearFactor;scene.fog.far=(quality==='high'?1050:560)*s.fogFarFactor;
  world.setWeather(s);world.update(-i*3,.016,s.phase);
  assert.deepEqual(sky.material.uniforms.horizon.value.toArray(),scene.fog.color.toArray());assert(scene.fog.near>0&&scene.fog.far>scene.fog.near);
  assert.equal(world._weather.mist,s.mist);if(world._massifUniforms)assert.equal(world._massifUniforms.uMassifMist.value,s.mist);
  assert.strictEqual(sky.geometry,geometry);assert.strictEqual(sky.material,material);assert.strictEqual(material.uniforms.cloudNoise.value,noise);
  const n=R.updateRainField(field,pos,s,{quality,timeSeconds:i*2.3,reducedMotion:i%11===0});
  assert(n>=0&&n<=R.MAX_RAIN_DROPS);assert.equal(field.geometry.drawRange.count,n*2);assert.equal(field.visible,n>0);
  if(quality==='low'||i%11===0||s.rain<=.025)assert.equal(n,0);
  assert.strictEqual(field.geometry,rg);assert.strictEqual(field.material,rm);
 }
 assert(field.material.depthTest&&!field.material.depthWrite);
 let disposals=0;for(const o of [geometry,material,noise,rg,rm])o.addEventListener('dispose',()=>disposals++);
 world.dispose();R.disposeRainField(field);A.disposeAtmosphere(sky);assert.equal(disposals,5);assert.equal(scene.children.length,0);
 console.log('  60 switches, same geometry/material references; 5 owned resources disposed');
});
await check('V9 Sport physics: real handbrake slip, deterministic alias, SI budget, countersteer and clean reset',()=>{
 assert.equal(typeof D.resetDriftState,'function');let results=[];
 for(const car of CAR_TYPES){
  const inputHistory=[],seed=mk(),hold=.6;
  for(let i=0;i<120;i++){
   const t=i/30;let steer=.75,gas=.3,handbrake=t<hold?1:0;
   if(t>=hold){const target=Math.atan(roadSlope(seed.z))+Math.atan2(seed.offset*.8,Math.max(6,seed.speed));steer=clamp(seed.slipAngle*3.8-seed.driftYawRate*.55+wrap(seed.velocityHeading-target)*1.8,-1,1);gas=.12;}
   const input={steer,gas,brake:0,handbrake};inputHistory.push(input);D.stepSteering(seed,car,input,1/30,'drift');
  }
  const resultsAt=[];
  for(const hz of [30,60,120]){const p=mk(),alias=mk();let peak=0,driftFrames=0,minRear=1,handSpeed=60;
   for(let i=0;i<4*hz;i++){const input=inputHistory[Math.floor(i*30/hz)],before={...p};D.stepSteering(p,car,input,1/hz,'drift');D.stepSteering(alias,car,input,1/hz,'sport');assert.deepEqual(p,alias);
    const travel=p.distance-before.distance;assert(travel>=0&&travel<=p.driftTravelBudget+1e-5&&Math.hypot(p.x-before.x,p.y-before.y,p.z-before.z)<=travel+1e-6);
    assert(finite(p)&&p.z<=before.z+1e-8&&Math.abs(p.offset)<=6.621);close(p.y,roadY(p.z));peak=Math.max(peak,Math.abs(p.slipAngle));driftFrames+=+p.drifting;
    if(p.handbrake>.8){minRear=Math.min(minRear,p.rearGrip);handSpeed=Math.min(handSpeed,p.speed*3.6);}
   }
   assert(driftFrames>0&&peak>.12&&Math.abs(p.slipAngle)<.08&&minRear<.4&&handSpeed<58);resultsAt.push([p.x,p.z,p.distance,peak]);
   D.resetDriftState(p);assert(!p.driftActive&&!p.drifting&&p.handbrake===0&&p.slipAngle===0&&p.powerSlip===0);
  }
  for(let i=0;i<3;i++)close(resultsAt[0][i],resultsAt[2][i],.00002);
  results.push(car.id+' '+(resultsAt[1][3]*180/Math.PI).toFixed(1)+'°');
 }
 console.log('  controlled real slip '+results.join(', '));
});
await check('V9 camera: close/wide actual vehicle geometry, drift-aware option, slope and cockpit invariance',()=>{
 const projVertices=(obj,cam)=>{
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;const v=new T.Vector3();
  obj.updateMatrixWorld(true);cam.updateMatrixWorld(true);
  obj.traverse(n=>{const p=n.geometry?.attributes?.position;if(!p)return;for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(n.matrixWorld).project(cam);minX=Math.min(minX,v.x);maxX=Math.max(maxX,v.x);minY=Math.min(minY,v.y);maxY=Math.max(maxY,v.y);}});
  return {minX,maxX,minY,maxY,width:(maxX-minX)/2};
 };
 let samples=0,maxCrop=0,closeWidths=[],wideWidths=[];
 for(const car of CAR_TYPES){const vehicle=createCar(car.id,car.color);const dims=new T.Box3().setFromObject(vehicle).getSize(new T.Vector3());
  for(const z of [-100000,-380,0,380])for(const aspect of [16/9,21/9,932/430,430/932])for(const kmh of [50,150])for(const slip of [0,.35]){
   const p=mk(z,kmh,3.5);p.heading+=slip;p.velocityHeading=p.heading-slip;p.driftActive=slip!==0;p.steer=.4;p.lateralSpeed=.5;
   vehicle.position.set(p.x,roadY(z),z);vehicle.rotation.set(roadPitch(z,p.heading),p.heading,roadRoll(z,p.heading),'YXZ');
   const views=[];
   for(const chaseStyle of ['close','wide']){const rig=new CameraRig(),cam=new T.PerspectiveCamera(57,aspect,.07,3800);
    for(let k=0;k<12;k++)assert(rig.update(cam,p,{mode:'chase',chaseStyle,driftAware:true,first:k===0,dt:1/60,aspect,carHeight:dims.y,carWidth:dims.x,carLength:dims.z}));
    const b=projVertices(vehicle,cam),clear=cam.position.y-roadY(cam.position.z);maxCrop=Math.max(maxCrop,Math.abs(b.minX),Math.abs(b.maxX),Math.abs(b.minY),Math.abs(b.maxY));assert(Math.max(Math.abs(b.minX),Math.abs(b.maxX),Math.abs(b.minY),Math.abs(b.maxY))<1.01,'vehicle cropped '+[car.id,z,aspect,kmh,slip,chaseStyle,JSON.stringify(b)].join(' '));assert(clear>1.35&&clear<5&&finite(b));views.push(b);samples++;
   }
   if(aspect>1.45&&kmh===50&&slip===0){assert(views[0].width>views[1].width*1.35);closeWidths.push(views[0].width);wideWidths.push(views[1].width);}
   const a=new T.PerspectiveCamera(57,aspect,.07,3800),b=new T.PerspectiveCamera(57,aspect,.07,3800),ra=new CameraRig(),rb=new CameraRig();
   for(let i=0;i<12;i++){ra.update(a,p,{mode:'cockpit',chaseStyle:'close',driftAware:true,aspect,first:i===0});rb.update(b,p,{mode:'cockpit',chaseStyle:'wide',driftAware:false,aspect,first:i===0});}
   assert(a.position.distanceTo(b.position)<1e-9&&a.quaternion.angleTo(b.quaternion)<1e-6);close(a.fov,b.fov);
  }
 }
 const car=CAR_TYPES[0],p=mk(-300,90,3.5),rig=new CameraRig(),cam=new T.PerspectiveCamera(57,16/9,.07,3800);
 p.driftActive=true;p.heading+=.38;p.velocityHeading=p.heading-.38;
 const options={mode:'chase',dt:1/60,carHeight:1.27,aspect:16/9};
 rig.update(cam,p,{...options,chaseStyle:'close',first:true});const firstPos=cam.position.clone();let maxStep=0;
 for(let i=0;i<120;i++){const old=cam.position.clone();rig.update(cam,p,{...options,chaseStyle:'wide'});maxStep=Math.max(maxStep,old.distanceTo(cam.position));}
 assert(cam.position.distanceTo(firstPos)>1.3&&maxStep<.25);
 const off=new CameraRig(),disabled=new T.PerspectiveCamera(57,16/9,.07,3800),on=new CameraRig(),enabled=new T.PerspectiveCamera(57,16/9,.07,3800);
 for(let i=0;i<120;i++){off.update(disabled,p,{...options,driftAware:false,first:i===0});on.update(enabled,p,{...options,driftAware:true,first:i===0});}
 assert(enabled.position.distanceTo(disabled.position)>.03);
 for(let i=0;i<120;i++){off.update(disabled,p,{...options,driftAware:false,reducedMotion:true});on.update(enabled,p,{...options,driftAware:true,reducedMotion:true});}
 assert(enabled.position.distanceTo(disabled.position)<1e-6&&enabled.quaternion.angleTo(disabled.quaternion)<1e-6);
 console.log('  '+samples+' actual procedural mesh projection frames; max normalized crop '+maxCrop.toFixed(3)+'; close/ wide width '+Math.min(...closeWidths).toFixed(3)+'–'+Math.max(...closeWidths).toFixed(3)+' / '+Math.min(...wideWidths).toFixed(3)+'–'+Math.max(...wideWidths).toFixed(3));
});
class Element {
 constructor(id=''){this.id=id;this.events=new Map;this.dataset={};this.style={};this.hidden=false;this.textContent='';this.value='';this.attributes={};this.classList={toggle(){},add(){},remove(){}};}
 addEventListener(k,f){let a=this.events.get(k)||[];a.push(f);this.events.set(k,a);}
 removeEventListener(k,f){this.events.set(k,(this.events.get(k)||[]).filter(x=>x!==f));}
 fire(k,v={}){const e={type:k,target:this,cancelable:true,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...v};for(const f of this.events.get(k)||[])f(e);return e;}
 setAttribute(k,v){this.attributes[k]=String(v);}setPointerCapture(){}hasPointerCapture(){return false}releasePointerCapture(){}
}
await check('V9 HUD: actual control IDs, four modes, gauge failure fallback, sport gating, pause mirroring and route',()=>{
 const html=fs.readFileSync(path.join(docs,'index.html'),'utf8'),ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
 for(const id of ['hudSelect','handbrakeBtn','driftKeyHint','driftIndicator','routePreview','routePathBase','routePathLine','routePlayer','pauseDistance','pauseNearMisses','chaseStyleSelect','driftCameraSelect','weatherSelect','cameraBtn','speed','gear'])assert(ids.includes(id),'missing '+id);
 const elems=new Map(ids.map(id=>[id,new Element(id)])),doc={getElementById:id=>elems.get(id)||null},store=new Map,storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 const presenter=new H.HudPresenter(doc,{storage});const sim=Object.freeze({...mk(-600,70,5.25),heading:.4});elems.get('distance').textContent='0.44';elems.get('nearMisses').textContent='3';
 let cases=0;for(const mode of H.HUD_MODES)for(const cameraMode of ['chase','cockpit'])for(const physicalInstruments of [false,true])for(const handlingMode of ['assisted','manual','drift','sport'])for(const handbrakeAvailable of [false,true])for(const driftActive of [false,true]){
  presenter.setMode(mode);const s=presenter.update({cameraMode,physicalInstruments,handlingMode,handbrakeAvailable,driftActive,sim,roadX,roadMetric});
  assert.equal(elems.get('driveView').dataset.showSpeed,s.showSpeed?'yes':'no');
  assert.equal(elems.get('handbrakeBtn').hidden,!s.showHandbrake);assert.equal(elems.get('driftIndicator').hidden,!s.showDrift);
  assert.equal(s.showHandbrake,(handlingMode==='drift'||handlingMode==='sport')&&handbrakeAvailable);assert.equal(s.showSpeed,mode!=='immersive'&&(mode==='full'||cameraMode!=='cockpit'||!physicalInstruments));cases++;
 }
 assert.equal(elems.get('pauseDistance').textContent,'0.44');assert.equal(elems.get('pauseNearMisses').textContent,'3');
 presenter.setMode('adaptive');presenter.update({cameraMode:'chase',sim,roadX,roadMetric});assert(!elems.get('routePreview').hidden);assert.match(elems.get('routePathLine').attributes.d,/^M/);
 for(let z=-100000;z<=100000;z+=1280){const r=H.buildRoutePreview({sim:mk(z,65,4),roadX,roadMetric});assert(r&&r.points>=50&&!/NaN|Infinity/.test(r.path));}
 presenter.update({roadX:null});assert(elems.get('routePreview').hidden);elems.get('hudSelect').value='minimal';elems.get('hudSelect').fire('change');assert.equal(store.get(H.HUD_STORAGE_KEY),'minimal');presenter.dispose();
 console.log('  '+cases+' presentation cases; 157 actual road preview locations');
});
if(modulesOnly){skip++;console.log('DEFERRED controls/production integration: staged V8 main and controls not yet replaced; never count this as a full V9 release pass.');}
else await check('V9 handbrake input: actual control mode, simultaneous key/pointer, blur/modal cancellation',async()=>{
 const {Controls}=await mod('controls.js'),win=new Element(),doc=new Element(),orientation=new Element();
 win.screen={orientation};orientation.angle=0;win.performance={now:()=>100};win.setTimeout=setTimeout;win.clearTimeout=clearTimeout;win.isSecureContext=true;doc.defaultView=win;doc.nodeType=9;
 const buttons=Object.fromEntries(['left','right','gas','brake','handbrake'].map(n=>{const b=new Element();b.dataset.control=n;return [n,b]}));doc.querySelectorAll=()=>Object.values(buttons);
 const c=new Controls(doc);
 // Adapt to the exact integrated controller's agreed public method. Fail closed
 // if it is not present, rather than claiming that Space is wired.
 const setMode=(mode)=>{if(typeof c.setHandlingMode==='function')c.setHandlingMode(mode);else if(typeof c.setHandbrakeEnabled==='function')c.setHandbrakeEnabled(mode==='drift');else if(typeof c.setDriftMode==='function')c.setDriftMode(mode==='drift');else throw Error('confirm integrated control-mode API');};
 setMode('drift');win.fire('keydown',{code:'KeyW'});win.fire('keydown',{code:'KeyD'});win.fire('keydown',{code:'Space'});assert.equal(c.sample().gas,1);assert.equal(c.sample().steer,1);assert.equal(c.sample().handbrake,1);assert.equal(c.sample().brake,0);
 win.fire('keyup',{code:'Space'});assert.equal(c.sample().handbrake,0);buttons.handbrake.hidden=false;buttons.handbrake.fire('pointerdown',{pointerType:'touch',pointerId:9});assert.equal(c.sample().handbrake,1);
 win.fire('pointercancel',{pointerId:9});assert.equal(c.sample().handbrake,0);win.fire('keydown',{code:'Space'});c.setActive(false);assert.equal(c.sample().handbrake,0);win.fire('keydown',{code:'KeyW'});c.setActive(true);assert.equal(c.sample().gas,0);assert.equal(c.sample().handbrake,0);
 win.fire('keydown',{code:'Space'});win.fire('blur');assert.equal(c.sample().handbrake,0);setMode('assisted');win.fire('keydown',{code:'Space'});assert.equal(c.sample().handbrake,0);assert.equal(c.sample().brake,1);c.dispose();
});
console.log(pass+' passed, '+fail+' failed, '+skip+' explicitly deferred.');
if(fail)process.exitCode=1;
