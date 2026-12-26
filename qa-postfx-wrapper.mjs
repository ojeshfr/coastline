import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Script,createContext} from 'node:vm';
import {chooseRoadPostFX,speedMotionBlurStrength} from './docs/road-postfx.js';
import {RenderPerformanceInspector,formatRenderPerformance} from './docs/render-perf.js';
const src=fs.readFileSync(new URL('./docs/main.js',import.meta.url),'utf8');
const vars=src.slice(src.indexOf('const PRIVATE_POSTFX_QA_BUILD='),src.indexOf("let weatherMode='changing'"));
const wrapper=src.slice(src.indexOf('function scenicPlanarReserved(){'),src.indexOf('function boot(){'));
function create({enabled=false,query='',planar=false,overrides={}}={}){
 const events=[];
 class Fx{
  constructor(renderer,o){this.stats={mode:'off'};this.samples=o.samples;this.failed=false;events.push(['fx-construct',o.samples]);}
  render(scene,cam,o){
   const mode=chooseRoadPostFX(o);events.push(['fx-render',mode,o.snapshot,o.strength]);this.stats={mode};if(this.failNext){this.failed=true;this.stats.mode='off';}return this.stats;
  }
  idle(now){events.push(['fx-idle',now]);this.stats={mode:'off'};}
  dispose(){events.push(['fx-dispose']);}
  contextLost(){events.push(['fx-loss']);}
 }
 const ctx=createContext({speedMotionBlurStrength,cinematicMode:'on',URLSearchParams,location:{search:query},RoadPostFX:Fx,renderer:{render(){events.push(['direct']);}},scene:{},camera:{},scenicPlanar:{
 update(cam,o){events.push(['planar-capture',o.otherPass]);},disable(reason){events.push(['planar-disable',reason]);}
 },scenicPlanarEnabled:planar,scenicPlanarAuto:false,scenicAutoWasReserved:false,scenicPriorityWasReserved:false,quality:'high',mobile:false,softwareGL:false,cameraMode:'chase',overlay:null,document:{hidden:false},motionPreference:{matches:false},weatherState:{night:.85},frameSampleCount:12,fps:60,sim:{speed:18},sky:{},rainField:{},driftFX:null,shadow:{},...overrides});
 new Script(vars.replace('PRIVATE_POSTFX_QA_BUILD=false','PRIVATE_POSTFX_QA_BUILD='+enabled)+'\n'+wrapper).runInContext(ctx);
 const run=(s='renderWithScenicPlanar(10)')=>new Script(s).runInContext(ctx);
 return {events,ctx,run};
}
test('1 false public gate ignores all query parameters, no post instance or settings',()=>{
 const e=create({query:'?postfx=ao&fxSamples=2&fxStrength=0'});e.run();assert.deepEqual(e.events,[['direct']]);assert.equal(e.run('roadPostFX'),null);assert.equal(e.run('postFxRequest'),'off');
 assert(!src.match(/savePrefs\(\)[\s\S]{0,800}postfx/));assert(!fs.readFileSync(new URL('./docs/index.html',import.meta.url),'utf8').includes('postfxSelect'));
});
test('2 private opts exact one mode, AA and zero strength with no persisted prefs',()=>{
 const e=create({enabled:true,query:'?postfx=ao&fxSamples=2&fxStrength=0'});e.run();e.run();assert.deepEqual(e.events,[['fx-construct',2],['fx-render','ao',false,0],['fx-render','ao',false,0]]);
 assert.equal(e.run('roadFxSignature()'),'ao:ao:2');assert.equal(e.run('postFxRequest'),'ao');
 const b=create({enabled:true,query:'?postfx=foobar&fxSamples=100'});b.run();assert.deepEqual(b.events,[['direct']]);
});
test('3 selected planar precedence before first capture, after post selection, and pause/capture',()=>{
 let e=create({enabled:true,query:'?postfx=glow',planar:true});e.run();assert.deepEqual(e.events,[['planar-capture',false],['direct']]);assert.equal(e.run('roadPostFX'),null);
 e=create({enabled:true,query:'?postfx=ao'});e.run();e.ctx.scenicPlanarEnabled=true;e.run();assert.deepEqual(e.events,[['fx-construct',0],['fx-render','ao',false,undefined],['fx-dispose'],['planar-capture',false],['direct']]);
 e.ctx.overlay='pause';e.events.length=0;e.run('renderWithScenicPlanar(10,{allowPlanarCapture:false,snapshot:true})');assert.deepEqual(e.events,[['direct']]);assert.equal(e.run('roadPostFX'),null);
 e.ctx.overlay=null;e.ctx.scenicPlanarEnabled=false;e.events.length=0;e.run();assert.deepEqual(e.events,[['planar-disable','scenic speed handoff'],['fx-construct',0],['fx-render','ao',false,undefined]]);
});
test('4 selected post no planar capture at boot/snapshot, all policy denials pass through actual class policy',()=>{
 const e=create({enabled:true,query:'?postfx=glow'});e.run('renderWithScenicPlanar(10,{allowPlanarCapture:false})');assert.equal(e.events[1][1],'glow');e.events.length=0;e.ctx.overlay='pause';e.run('renderWithScenicPlanar(10,{allowPlanarCapture:false,snapshot:true})');assert.deepEqual(e.events,[['fx-render','glow',true,undefined]]);
 for(const patch of [{quality:'low'},{mobile:true},{softwareGL:true},{cameraMode:'cockpit'},{overlay:'garage'},{overlay:'settings'},{document:{hidden:true}},{motionPreference:{matches:true}},{weatherState:{night:.1}}]){
  const q=create({enabled:true,query:'?postfx=glow',overrides:patch});q.run();assert.equal(q.events[1][1],'off');assert(!q.events.some(a=>a[0]==='planar-capture'));
 }
});
test('5 failure latched across release, no resubmission; lifecycle hooks explicitly present',()=>{
 const e=create({enabled:true,query:'?postfx=ao'});e.run();e.run('roadPostFX.failNext=true');e.run();assert.equal(e.run('roadPostFXFailed'),true);e.run('releaseRoadFX()');e.events.length=0;e.run();assert.deepEqual(e.events,[['direct']]);
 assert.match(src,/if\(pausedByHidden\)releaseRoadFX\(\)/);assert.match(src,/pagehide',event=>\{releaseRoadFX\(\)/);assert.match(src,/roadPostFX\?\.contextLost\(\)/);
 assert.match(src,/if\(quality!=='high'\)\{scenicPlanar\?\.disable\('low quality'\);releaseRoadFX\(\)/);
 assert.match(src,/if\(cameraMode!=='chase'\)\{scenicPlanar\?\.disable\('cockpit'\);releaseRoadFX\(\)/);
 assert.match(src,/if\(name!=='pause'\)releaseRoadFX\(\)/);
 assert.match(src,/renderWithScenicPlanar\(performance\.now\(\),\{allowPlanarCapture:false,snapshot:true\}\)/);
 assert.match(src,/renderWithScenicPlanar\(performance\.now\(\),\{allowPlanarCapture:false\}\)/);
 assert.match(src,/if\(measure\)\{if\(roadFxSignature\(\)!==fxSegmentBefore\)perfInspector.suspend\('postfx-transition'\)/);
});
test('6 actual inspector segment split on mode/select and includes all submitted draws',()=>{
 let now=0;
 const info={autoReset:true,render:{calls:0,triangles:0},memory:{geometries:8,textures:4},reset(){this.render.calls=0;this.render.triangles=0;}};
 const renderer={info,getContext(){return {isContextLost(){return false},getExtension(){return null}}},shadowMap:{enabled:true,autoUpdate:false,needsUpdate:false}};
 const p=new RenderPerformanceInspector({now:()=>now});p.setEnabled(true);
 const frame=(i,postFx,planarSelected,draws)=>{now=i*17;assert(p.beginFrame(now,{renderer,quality:'high',width:1920,height:1080,postFx,planarSelected}));p.measureRender(renderer,()=>{assert.equal(info.autoReset,false);info.render.calls+=draws;info.render.triangles+=1200+draws*2;now+=3;});assert.equal(info.autoReset,true);p.finishFrame();};
 for(let i=0;i<36;i++)frame(i,'off:off:0',false,40);
 assert(p.getSnapshot().frame.n>=20);assert.equal(p.getSnapshot().lastRender.calls,40);
 frame(36,'ao:ao:2',false,42);assert.equal(p.getSnapshot().frame.n,0);assert.equal(p.getSnapshot().cpu.n,1);assert.equal(p.getSnapshot().lastRender.calls,42);assert.match(formatRenderPerformance(p.getSnapshot()),/Post FX requested:actual:samples ao:ao:2/);
 for(let i=37;i<73;i++)frame(i,'ao:ao:2',false,42);
 frame(73,'ao:off:2',true,80);assert.equal(p.getSnapshot().frame.n,0);assert.equal(p.getSnapshot().cpu.n,1);assert.equal(p.getSnapshot().lastRender.calls,80);assert.match(formatRenderPerformance(p.getSnapshot()),/Scenic planar selected \(exclusive\)/);
 p.suspend('postfx-transition');assert.equal(p.getSnapshot().state,'postfx-transition');
});


test('7 public speed effect activates only beyond threshold, idles on slow, releases on Low/cinematic off, no private query needed',()=>{
 const e=create({overrides:{sim:{speed:50}}});e.run();assert.equal(e.events[1][1],'speed');assert.ok(e.run('roadPostFX')!==null);
 e.ctx.sim.speed=10;e.events.length=0;e.run();assert.deepEqual(e.events,[['fx-idle',10],['direct']]);assert.ok(e.run('roadPostFX')!==null);
 e.ctx.sim.speed=50;e.ctx.cinematicMode='off';e.events.length=0;e.run();assert.deepEqual(e.events,[['fx-dispose'],['direct']]);assert.equal(e.run('roadPostFX'),null);
 e.ctx.cinematicMode='on';e.ctx.quality='low';e.events.length=0;e.run();assert.deepEqual(e.events,[['direct']]);
 e.ctx.quality='high';e.ctx.cameraMode='cockpit';e.events.length=0;e.run();assert.deepEqual(e.events,[['direct']]);
});


test('11 speed 90/82 and FPS 48 dips reuse one instance; thresholds unchanged',()=>{
 const e=create({overrides:{sim:{speed:89.9/3.6}}});
 const step=(kmh,fps=60)=>{e.ctx.sim.speed=kmh/3.6;e.ctx.fps=fps;e.events.length=0;e.run();return e.events.map(a=>a[0]==='fx-render'?a[1]:a[0]);};
 assert.deepEqual(step(89.9),['direct']);
 assert.deepEqual(step(90.1),['fx-construct','speed']);
 assert.deepEqual(step(82.1),['speed']);
 assert.deepEqual(step(81.9),['fx-idle','direct']);
 assert.deepEqual(step(89.9),['fx-idle','direct']);
 assert.deepEqual(step(90.1),['speed']);
 assert.deepEqual(step(120,47.9),['fx-idle','direct']);
 assert.deepEqual(step(120,48),['speed']);
});
test('12 hard gates release a transiently idle instance immediately',()=>{
 for(const patch of [{quality:'low'},{mobile:true},{softwareGL:true},{cameraMode:'cockpit'},{overlay:'pause'},{overlay:'garage'},{document:{hidden:true}},{motionPreference:{matches:true}},{cinematicMode:'off'}]){
  const e=create({overrides:{sim:{speed:50}}});e.run();e.ctx.sim.speed=10;e.run();Object.assign(e.ctx,patch);e.events.length=0;e.run();
  assert.deepEqual(e.events,[['fx-dispose'],['direct']],JSON.stringify(patch));assert.equal(e.run('roadPostFX'),null);
 }
 const s=create({overrides:{sim:{speed:50}}});s.run();s.events.length=0;s.run('renderWithScenicPlanar(10,{allowPlanarCapture:false,snapshot:true})');assert.deepEqual(s.events,[['fx-dispose'],['direct']]);
});

test('8 default automatic scenic reflects at low speed, releases before motion blur, never stacks',()=>{
 const e=create({overrides:{scenicPlanarAuto:true,sim:{speed:18}}});e.run();assert.deepEqual(e.events,[['planar-capture',false],['direct']]);
 e.ctx.sim.speed=42;e.events.length=0;e.run();assert.deepEqual(e.events,[['planar-disable','automatic mode transition'],['fx-construct',0],['fx-render','speed',false,undefined]]);
 e.ctx.sim.speed=18;e.events.length=0;e.run();assert.deepEqual(e.events,[['fx-dispose'],['planar-capture',false],['direct']]);
 e.ctx.quality='low';e.events.length=0;e.run();assert.deepEqual(e.events,[['planar-disable','automatic mode transition'],['direct']]);
});
test('9 automatic respects off, private mode, snapshot, mobile, reduced motion and explicit cinematic off',()=>{
 for(const patch of [{scenicPlanarAuto:false},{mobile:true},{softwareGL:true},{cameraMode:'cockpit'},{overlay:'garage'},{document:{hidden:true}},{motionPreference:{matches:true}},{cinematicMode:'off'}]){
  const e=create({overrides:{scenicPlanarAuto:true,...patch}});e.run();assert.deepEqual(e.events,[['direct']]);
 }
 const a=create({enabled:true,query:'?postfx=ao',overrides:{scenicPlanarAuto:true}});a.run();assert.equal(a.events[1][1],'ao');
 const b=create({overrides:{scenicPlanarAuto:true}});b.run('renderWithScenicPlanar(10,{allowPlanarCapture:false,snapshot:true})');assert.deepEqual(b.events,[['direct']]);
 assert.match(src,/scenicPlanarAuto=true/);assert.match(src,/scenicPlanarAuto=p.scenicPlanar!=='on'&&\(p.scenicPlanarVersion!==2\|\|p.scenicPlanar!=='off'\)/);assert.match(src,/scenicPlanarVersion:2/);
 assert.match(fs.readFileSync(new URL('./docs/index.html',import.meta.url),'utf8'),/id="scenicPlanarSelect"><option value="auto" selected>/);
});

test('10 explicit scenic priority still hands off to speed effect when actual reflection speed cap is exceeded',()=>{
 const e=create({planar:true,overrides:{sim:{speed:18}}});e.run();assert.deepEqual(e.events,[['planar-capture',false],['direct']]);
 e.ctx.sim.speed=45;e.events.length=0;e.run();assert.deepEqual(e.events,[['planar-disable','scenic speed handoff'],['fx-construct',0],['fx-render','speed',false,undefined]]);
});
