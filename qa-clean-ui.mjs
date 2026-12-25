// Focused verification for Coastline clean UI redesign and startup readiness gate.
// Run: node qa-clean-ui.mjs (Node 24, no install required).
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {Script,createContext} from 'node:vm';

const dist=path.join(path.dirname(fileURLToPath(import.meta.url)),'docs');
const source=file=>fs.readFileSync(path.resolve(dist,file),'utf8');
const mod=file=>import(pathToFileURL(path.resolve(dist,file)));
const ok=(cond,msg)=>assert.ok(cond,msg);
const flush=async(n=6)=>{for(let i=0;i<n;i++)await new Promise(r=>setImmediate(r));};

let passed=0,failed=0;
async function test(title,fn){
 try{await fn();passed++;console.log('PASS',title);}
 catch(e){failed++;console.error('FAIL',title,e.stack||e);}
}

class Surface {
 constructor(id=''){
  this.id=id;this.events=new Map();this.style={setProperty(k,v){this[k]=v;}};this.dataset={};
  this.attributes={};this.children=[];this.hidden=false;this.inert=false;this.textContent='';
  this.value='';this.disabled=false;
  this.classList={toggle(){},add(){},remove(){}};
 }
 addEventListener(t,fn){const a=this.events.get(t)||[];a.push(fn);this.events.set(t,a);}
 removeEventListener(t,fn){this.events.set(t,(this.events.get(t)||[]).filter(f=>f!==fn));}
 setAttribute(k,v){this.attributes[k]=String(v);}
 getAttribute(k){return this.attributes[k]??null;}
 removeAttribute(k){delete this.attributes[k];delete this[k];}
 append(...kids){this.children.push(...kids);}
 replaceChildren(...kids){this.children=kids;}
 contains(x){return this===x||this.children.some(n=>n?.contains?.(x));}
 setPointerCapture(){}hasPointerCapture(){return false;}releasePointerCapture(){}
 fire(type,values={}){
  const e={type,target:this,cancelable:true,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...values};
  for(const f of this.events.get(type)||[])f(e);
  return e;
 }
}

async function createBootHarness({
 qualityMode='high',
 cameraMode='chase',
 mobile=false,
 forceFallback=false,
 detailImpl=null,
 cockpitImpl=null,
 reflectionPending=null,
 worldTextureWait=null,
}={}){
 const T=await mod('vendor/three.module.js');
 const carApi=await mod('cars.js'),roadApi=await mod('road.js'),worldApi=await mod('world.js'),
  trafficApi=await mod('traffic.js'),controlApi=await mod('controls.js'),driveApi=await mod('driving.js'),
  realApi=await mod('realcars.js'),cameraApi=await mod('camera-rig.js'),resApi=await mod('render-resolution.js'),
  cockpitApi=await mod('cockpit-loader.js'),powerApi=await mod('powertrain.js'),weatherApi=await mod('atmosphere.js'),
  rainApi=await mod('rain.js'),hudApi=await mod('hud-v8.js'),fxApi=await mod('drift-effects.js'),
  perfApi=await mod('render-perf.js'),soundApi=await mod('car-audio.js'),soundUi=await mod('audio-ui.js'),
  tachApi=await mod('chase-instrument.js'),garageApi=await mod('garage-preview.js'),
  impactApi=await mod('collision-response.js'),bodyApi=await mod('suspension.js'),
  exteriorApi=await mod('exterior-ibl.js'),contactApi=await mod('tyre-grounding.js'),
  shadowApi=await mod('shadow-stabilization.js'),planarApi=await mod('scenic-planar.js'),
  porscheApi=await mod('porsche-preview.js');

 const width=mobile?430:1280,height=mobile?932:720;
 const html=source('index.html'),ids=Array.from(html.matchAll(/\sid="([^"]+)"/g),m=>m[1]);
 const win=new Surface('window'),doc=new Surface('document'),orientation=new Surface('orientation');
 win.screen={orientation};orientation.angle=0;let now=1000;win.performance={now:()=>now};
 win.isSecureContext=true;doc.defaultView=win;doc.nodeType=9;doc.hidden=false;doc.visibilityState='visible';

 const buttons=Object.fromEntries(['left','right','gas','brake','handbrake'].map(n=>{const b=new Surface(n);b.dataset.control=n;return [n,b];}));
 const closers=['garage','pause','pause','settings','settings'].map((v,idx)=>{const c=Object.assign(new Surface('close-'+v+'-'+idx),{dataset:{close:v}});c.focus=()=>{doc.activeElement=c;};return c;});
 const els=new Map();
 for(const id of ids){
  const e=new Surface(id);e.width=width;e.height=height;
  e.focus=()=>{doc.activeElement=e;};
  e.getBoundingClientRect=()=>({width,height});
  e.querySelector=()=>closers[0];
  e.querySelectorAll=()=>[];
  e.getContext=t=>t==='2d'?new Proxy({canvas:e,createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),measureText:s=>({width:String(s).length*6}),getLineDash:()=>[]},{get:(o,k)=>k in o?o[k]:()=>{}}):null;
  e.cloneNode=()=>e;e.replaceWith=next=>els.set(id,next);
  els.set(id,e);
 }
 // Wire loading -> loadingStatus containment so structured status updates execute.
 els.get('loading').children.push(els.get('loadingStatus'));
 for(const k of ['garage','pause','settings','snapshotBox','perfInspector'])els.get(k).hidden=true;
 els.get('loading').hidden=false;
 els.get('garage').querySelectorAll=()=>[closers[0],...els.get('carList').children,els.get('driveBtn')];
 els.get('pause').querySelectorAll=()=>[closers[1],els.get('settingsBtn'),els.get('captureBtn'),els.get('resetBtn'),els.get('resumeBtn')];
 els.get('settings').querySelectorAll=()=>[closers[3],els.get('qualitySelect'),els.get('hudSelect'),closers[4]];
 doc.getElementById=id=>els.get(id)||null;
 doc.createElement=()=>new Surface();
 doc.documentElement=els.get('driveView');
 doc.activeElement=new Surface('body');
 doc.querySelector=()=>new Surface('identitySpan');
 doc.querySelectorAll=s=>s==='[data-control]'?Object.values(buttons):s==='[data-close]'?closers:[];

 const timers=new Map();let timerSeq=0,clearedTimers=0;
 win.setTimeout=(fn,ms)=>{const id=++timerSeq;timers.set(id,{fn,ms});return id;};
 win.clearTimeout=id=>{if(timers.delete(id))clearedTimers++;};

 let rendered=0,launches=0,detailCalls=0,cockpitCalls=0,worldWaitCalls=0,worldSnapCalls=0,nextRaf=null;
 let firstFrameHd=null,hdVisible=false;
 const warnings=[];

 class FakeRenderer{
  constructor({canvas}={}){
   this.canvas=canvas;launches++;
   if(forceFallback)throw new Error('WebGL disabled');
   this.info={render:{calls:1,triangles:0}};
   this.shadowMap={enabled:false,type:null};
  }
  setClearColor(){}setPixelRatio(v){this.ratio=v;}
  setSize(w,h){if(this.canvas){this.canvas.width=Math.floor(w*(this.ratio||1));this.canvas.height=Math.floor(h*(this.ratio||1));}}
  render(){rendered++;if(firstFrameHd===null)firstFrameHd=hdVisible;}
 }
 class FakePM{fromEquirectangular(){return {texture:new T.Texture()};}dispose(){}}
 class FakeReflections{
  constructor(){this.pending=null;}
  setHigh(on){if(on&&reflectionPending)this.pending=reflectionPending();}
  dispose(){}
 }
 class FakeWorld{
  constructor(){this.tiles=new Map();}
  update(){}setQuality(){}setWeather(){}setHeadlight(){}
  waitForInitialTextures(){worldWaitCalls++;return worldTextureWait?worldTextureWait():null;}
  snapReadyTextures(){worldSnapCalls++;}
  dispose(){}
 }

 const wrappedReal={
  ...realApi,
  requestDetailedCar(group,id,opts){
   detailCalls++;
   if(detailImpl)return detailImpl({group,id,opts,markHd:v=>{hdVisible=v;}});
   return Promise.resolve(false);
  },
  setDetailedCarVisible(group,visible){if(!visible)hdVisible=false;return false;},
  detailedCarStatus(){return {active:hdVisible?'hero':'procedural',pending:false,assetKey:hdVisible?'gt-concept':null};},
  updateDetailedCar(){},disposeDetailedCar(){hdVisible=false;},
 };
 const wrappedCockpit={
  ...cockpitApi,
  setCockpitHostActive(host,opts){
   if(!opts?.visible)return Promise.resolve(false);
   cockpitCalls++;
   if(cockpitImpl)return cockpitImpl({host,opts});
   return Promise.resolve(false);
  },
 };

 const store=new Map([['coastline-v1',JSON.stringify({quality:qualityMode,camera:cameraMode})]]);
 const prefs={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 const ctx=createContext({
  THREE:{...T,WebGLRenderer:FakeRenderer,PMREMGenerator:FakePM},
  ...carApi,...roadApi,...worldApi,World:FakeWorld,...trafficApi,...controlApi,...driveApi,...wrappedReal,
  ...cameraApi,ReflectionEnvironment:FakeReflections,...resApi,...wrappedCockpit,...powerApi,...weatherApi,
  ...rainApi,...hudApi,...fxApi,...perfApi,...soundApi,...soundUi,...tachApi,...garageApi,...impactApi,
  ...bodyApi,...exteriorApi,...contactApi,...shadowApi,...planarApi,...porscheApi,
  document:doc,window:win,performance:win.performance,location:{search:'',reload(){}},
  innerWidth:width,innerHeight:height,devicePixelRatio:mobile?3:1,localStorage:prefs,
  matchMedia:q=>({matches:mobile&&String(q).includes('pointer'),addEventListener(){},removeEventListener(){}}),
  requestAnimationFrame:fn=>{nextRaf=fn;return 1;},cancelAnimationFrame:()=>{nextRaf=null;},
  setTimeout:win.setTimeout,clearTimeout:win.clearTimeout,
  console:{...console,warn:(...a)=>warnings.push(a.join(' ')),error:(...a)=>warnings.push(a.join(' '))},
 });
 const bare=s=>s.replace(/^import [^;]+;\s*$/gm,'');
 if(forceFallback||qualityMode==='compat'){
  const cf=bare(source('fallback.js')).replace(/\bexport\s+(?=(?:default\s+)?(?:class|function|const|let|var)\s)/g,'');
  ctx.CanvasWorld=new Script('(function(){'+cf+';return CanvasWorld})()',{filename:'fallback-test.js'}).runInContext(ctx);
  const origRender=ctx.CanvasWorld.prototype.render;
  ctx.CanvasWorld.prototype.render=function(sim,opts){rendered++;if(firstFrameHd===null)firstFrameHd=false;return origRender.call(this,sim,opts);};
 }
 const src=bare(source('main.js'));
 new Script(src,{filename:'main-clean-ui-test.js'}).runInContext(ctx);

 return {
  win,doc,els,closers,buttons,warnings,
  dbg:()=>win.coastlineDebug(),
  stats:()=>({rendered,launches,detailCalls,cockpitCalls,worldWaitCalls,worldSnapCalls,firstFrameHd,clearedTimers,activeTimers:timers.size}),
  fireTimers:()=>{for(const [id,t] of [...timers]){timers.delete(id);t.fn();}},
  frames:(n,ms=1000/60)=>{for(let i=0;i<n;i++){now+=ms;if(typeof nextRaf==='function')nextRaf(now);}},
  key:(code,down)=>win.fire(down?'keydown':'keyup',{code}),
  docKey:(code,opts={})=>doc.fire('keydown',{code,...opts}),
 };
}

function deferred(){let resolve,reject;const promise=new Promise((res,rej)=>{resolve=res;reject=rej;});return {promise,resolve,reject};}

await test('Startup gate holds opaque loading state until delayed vehicle, textures and sky reflections are ready',async()=>{
 const car=deferred(),tex=deferred(),sky=deferred();
 const h=await createBootHarness({
  qualityMode:'high',
  detailImpl:({markHd})=>car.promise.then(v=>{markHd(v);return v;}),
  worldTextureWait:()=>tex.promise,
  reflectionPending:()=>sky.promise,
 });
 assert.equal(h.els.get('loading').hidden,false,'loading must stay visible while assets pending');
 assert.equal(h.els.get('loading').getAttribute('aria-busy'),'true');
 assert.equal(h.els.get('hud').inert,true,'HUD must be inert during load');
 assert.equal(h.els.get('game').inert,true,'canvas must be inert during load');
 assert.equal(h.dbg().booting,true);
 assert.equal(h.stats().rendered,0,'no fallback frame should render before assets settle');
 assert.match(h.els.get('loadingStatus').textContent,/vehicle model/i);
 assert.match(h.els.get('loadingStatus').textContent,/surface textures/i);
 assert.match(h.els.get('loadingStatus').textContent,/sky reflections/i);

 // Input during loading must not open pause or drive.
 h.docKey('Escape');
 assert.equal(h.dbg().overlay,null,'Escape must not open pause during boot');
 h.key('KeyW',true);

 car.resolve(true);await flush();
 assert.equal(h.els.get('loading').hidden,false,'still waiting on textures/sky');
 assert.doesNotMatch(h.els.get('loadingStatus').textContent,/vehicle model/i);
 assert.match(h.els.get('loadingStatus').textContent,/sky reflections/i);

 sky.resolve();await flush();
 assert.equal(h.els.get('loading').hidden,false,'still waiting on surface textures');
 assert.match(h.els.get('loadingStatus').textContent,/surface textures/i);

 tex.resolve();await flush();
 assert.equal(h.els.get('loading').hidden,true,'loading should hide once all initial assets settle');
 assert.equal(h.els.get('loading').getAttribute('aria-busy'),'false');
 assert.equal(h.els.get('hud').inert,false);
 assert.equal(h.els.get('game').inert,false);
 assert.equal(h.dbg().booting,false);
 assert.equal(h.stats().firstFrameHd,true,'first revealed frame must already show the detailed vehicle');
 ok(h.stats().worldSnapCalls>=1,'ready textures must snap before first reveal');
 assert.equal(h.stats().activeTimers,0,'timeout timer must be cleared after settle');

 // Input works cleanly right after ready.
 const z0=h.dbg().z;
 h.key('KeyW',true);h.frames(90);h.key('KeyW',false);
 ok(h.dbg().z<z0-1,'vehicle must respond to throttle immediately after boot');
});

await test('Startup gate handles asset failures gracefully without hanging and preserves input',async()=>{
 const h=await createBootHarness({
  qualityMode:'high',
  detailImpl:()=>Promise.reject(new Error('synthetic 404')),
  worldTextureWait:()=>Promise.reject(new Error('synthetic texture error')),
  reflectionPending:()=>Promise.reject(new Error('synthetic HDR failure')),
 });
 await flush();
 assert.equal(h.els.get('loading').hidden,true,'failed startup assets must not block reveal');
 assert.equal(h.dbg().booting,false);
 assert.equal(h.stats().rendered,1,'fallback frame must render after failure');
 assert.equal(h.stats().activeTimers,0,'timeout timer cleared on failure');
 const z0=h.dbg().z;h.key('KeyW',true);h.frames(60);h.key('KeyW',false);
 ok(h.dbg().z<z0-0.5,'controls remain responsive after failed detail load');
});

await test('Startup gate releases after bounded timeout when an asset hangs',async()=>{
 const never=()=>new Promise(()=>{});
 const h=await createBootHarness({
  qualityMode:'high',
  detailImpl:never,
  worldTextureWait:never,
 });
 assert.equal(h.els.get('loading').hidden,false);
 assert.equal(h.stats().activeTimers,1,'bounded timeout must be scheduled');
 h.fireTimers();await flush();
 assert.equal(h.els.get('loading').hidden,true,'timeout must release loading screen');
 assert.equal(h.dbg().booting,false);
 assert.equal(h.stats().rendered,1,'fallback frame rendered on timeout');
 ok(h.warnings.some(w=>/exceeded/i.test(w)),'timeout warning logged');
 const z0=h.dbg().z;h.key('KeyW',true);h.frames(60);h.key('KeyW',false);
 ok(h.dbg().z<z0-0.5,'input responsive after timeout fallback');
});

await test('Low and compatibility modes add zero fetches and finish synchronously without wait timers',async()=>{
 const low=await createBootHarness({qualityMode:'low',cameraMode:'chase',mobile:true});
 assert.equal(low.els.get('loading').hidden,true);
 assert.equal(low.stats().detailCalls,0,'low must not request detailed car');
 assert.equal(low.stats().cockpitCalls,0,'chase must not request cockpit');
 assert.equal(low.stats().worldWaitCalls,0,'low must not wait on high textures');
 assert.equal(low.stats().activeTimers,0,'no startup timer on low');

 const compat=await createBootHarness({qualityMode:'compat',forceFallback:true,mobile:true});
 assert.equal(compat.els.get('loading').hidden,true);
 assert.equal(compat.stats().launches,0,'compat must not initialize WebGL');
 assert.equal(compat.stats().detailCalls,0);
 assert.equal(compat.stats().cockpitCalls,0);
 assert.equal(compat.stats().worldWaitCalls,0);
 assert.equal(compat.stats().activeTimers,0);
});

await test('World texture readiness tracker settles on load/error/wrong-size/dispose with no extra low requests',async()=>{
 const T=await mod('vendor/three.module.js'),{World}=await mod('world.js');
 const oldDoc=globalThis.document,oldImg=T.ImageLoader.prototype.load,oldTex=T.TextureLoader.prototype.load;
 const jobs=[];
 try{
  T.ImageLoader.prototype.load=function(url,okCb,progCb,errCb){jobs.push({url,okCb,errCb,kind:'img'});return {};};
  T.TextureLoader.prototype.load=function(url,okCb,progCb,errCb){const map=new T.Texture();jobs.push({url,okCb,errCb,map,kind:'tex'});return map;};
  globalThis.document={};

  const wLow=new World(new T.Scene(),'low');
  const lowUrls=jobs.map(j=>j.url);
  ok(lowUrls.every(u=>/clean_asphalt|foliage-atlas/.test(u)),'low must not fetch high-only maps');
  const pLow=wLow.waitForInitialTextures();
  if(pLow){
   let lowResolved=false;pLow.then(()=>{lowResolved=true;});
   for(const j of jobs)j.errCb(new Error('fail'));
   await pLow;assert.equal(lowResolved,true);
  }else{
   assert.equal(jobs.length,0,'no pending textures expected when no canvas maps exist');
  }
  wLow.dispose();

  jobs.length=0;
  const wHigh=new World(new T.Scene(),'high');
  const pHigh=wHigh.waitForInitialTextures();ok(pHigh,'high should track pending textures');
  let highResolved=false;pHigh.then(()=>{highResolved=true;});
  // Fail half, send wrong size to one, succeed on rest.
  jobs.forEach((j,idx)=>{
   if(idx===0)j.errCb(new Error('404'));
   else if(idx===1&&j.kind==='img')j.okCb({naturalWidth:1,naturalHeight:1});
   else if(j.kind==='img')j.okCb({naturalWidth:1536,naturalHeight:768});
   else{j.map.image={naturalWidth:512,naturalHeight:512};j.okCb(j.map);}
  });
  await pHigh;assert.equal(highResolved,true);
  wHigh.snapReadyTextures();
  assert.equal(wHigh._photoUniforms.uCoastPhotoMix.value,1,'paired terrain photos should snap to 1');
  wHigh.dispose();

  jobs.length=0;
  const wDispose=new World(new T.Scene(),'high');
  const pDispose=wDispose.waitForInitialTextures();ok(pDispose);
  wDispose.dispose();
  await pDispose;
 }finally{
  T.ImageLoader.prototype.load=oldImg;T.TextureLoader.prototype.load=oldTex;
  if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;
 }
});

await test('Minimal Apple-like Coastline UI, single focal glass, accessibility, touch targets and no regressions',()=>{
 const html=source('index.html'),css=source('style.css');
 const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length,'no duplicate DOM IDs');
 for(const id of ['loading','loadingStatus','fpsBadge','hudFps','hudSelect','qualitySelect','routePreview','garageBtn','cameraBtn','pauseBtn','settingsBtn','resetBtn','driveBtn','resumeBtn','tiltBtn','speed','gear','handbrakeBtn']){
  ok(ids.includes(id),'missing required ID '+id);
 }
 // Single focal frosted glass rule on .panel only (exclude @supports query).
 const cssRulesOnly=css.replace(/@supports\s+not\s*\([^)]*\)\s*\([^)]*\)\s*/g,'').replace(/@supports[^{]+/g,'');
 const blurMatches=[...cssRulesOnly.matchAll(/backdrop-filter\s*:/g)];
 assert.equal(blurMatches.length,2,'expected only -webkit-backdrop-filter and backdrop-filter on .panel');
 ok(/\.panel\{[^}]*backdrop-filter:blur\(20px\)/.test(css),'backdrop-filter must live on .panel');
 ok(/@supports not \(\(backdrop-filter:blur/.test(css),'missing non-blur fallback');
 // Full-viewport loading overlay.
 ok(/\.loading\{[^}]*position:fixed;inset:0;/.test(css),'.loading must cover full viewport');
 // No purple gradients or emoji in UI sources.
 assert.doesNotMatch(html+css,/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u,'no emojis in UI');
 assert.doesNotMatch(css,/#(?:6|7|8|9|a|b)[0-9a-f]{2}(?:0|1|2|3|4)[0-9a-f]{2}(?:a|b|c|d|e|f)/i,'no purple gradient hex');
 // Focus, reduced motion, touch targets, and chase-instrument CSS contracts.
 ok(css.includes('button:focus-visible,select:focus-visible,a:focus-visible,input:focus-visible'));
 ok(css.includes('prefers-reduced-motion:reduce'));
 ok(css.includes('@media (min-width:1280px) and (min-height:650px) and (min-aspect-ratio:3/2) and (hover:hover) and (pointer:fine)'));
 ok(css.includes('[data-show-speed="yes"][data-tach="yes"] .speed-rail{display:none}'));
 ok(css.includes('.tools button span{display:none}'));
 ok(/\.tools button\{[^}]*min-width:2\.75rem;min-height:2\.75rem/.test(css),'44px toolbar target');
 ok(/\.icon-button\{width:2\.75rem;height:2\.75rem/.test(css),'44px close button target');
 ok(/\.audio-action\{[^}]*min-height:44px/.test(css),'44px audio action target');
});

await test('Keyboard, modal nesting, focus trapping and mobile HUD fallback integrity',async()=>{
 const h=await createBootHarness({qualityMode:'low',mobile:true});
 assert.equal(h.els.get('loading').hidden,true);
 // Escape opens pause and sets inert on HUD/canvas.
 h.docKey('Escape');
 assert.equal(h.dbg().overlay,'pause');
 assert.equal(h.els.get('hud').inert,true);
 assert.equal(h.els.get('game').inert,true);
 // Open settings from pause, verify Escape steps back to pause, then road.
 h.els.get('settingsBtn').onclick();
 assert.equal(h.dbg().overlay,'settings');
 h.docKey('Escape');
 assert.equal(h.dbg().overlay,'pause');
 h.docKey('Escape');
 assert.equal(h.dbg().overlay,null);
 assert.equal(h.els.get('hud').inert,false);
 assert.equal(h.els.get('game').inert,false);
 // Garage Tab/Shift+Tab focus wrap.
 h.els.get('garageBtn').onclick();
 assert.equal(h.dbg().overlay,'garage');
 const first=h.closers[0],last=h.els.get('driveBtn');
 last.focus();h.doc.fire('keydown',{code:'Tab'});assert.equal(h.doc.activeElement,first);
 h.doc.fire('keydown',{code:'Tab',shiftKey:true});assert.equal(h.doc.activeElement,last);
 // Duplicate HUD speed stays visible when physical instruments aren't functional.
 const {resolveHudPresentation}=await mod('hud-v8.js');
 assert.equal(resolveHudPresentation({mode:'adaptive',cameraMode:'cockpit',physicalInstruments:false}).showSpeed,true);
 assert.equal(resolveHudPresentation({mode:'adaptive',cameraMode:'cockpit',physicalInstruments:true}).showSpeed,false);
 assert.equal(resolveHudPresentation({mode:'full',cameraMode:'cockpit',physicalInstruments:true}).showSpeed,true);
});

console.log('\n'+passed+' passed, '+failed+' failed.');
if(failed)process.exitCode=1;
