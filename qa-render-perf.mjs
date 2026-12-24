import assert from 'node:assert/strict';
import {RenderPerformanceInspector,formatRenderPerformance} from './docs/render-perf.js';

const env=({extension=true,delay=120,never=false,bits=64}={})=>{
 let time=0,next=0,lost=false,disjoint=false,current=null;
 const log={extension:0,created:0,begin:0,end:0,deleted:0,availability:0,result:0,maxOutstanding:0,now:0,disjointChecks:0,foreignEnded:0};
 const queries=new Set(),ext={TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2,QUERY_COUNTER_BITS_EXT:3};
 const gl={CURRENT_QUERY:4,QUERY_RESULT_AVAILABLE:5,QUERY_RESULT:6,
  isContextLost(){return lost;},
  getExtension(n){assert.equal(n,'EXT_disjoint_timer_query_webgl2');log.extension++;return extension?ext:null;},
  getQuery(target,pname){assert.equal(target,1);return pname===3?bits:current;},
  getParameter(pname){assert.equal(pname,2);log.disjointChecks++;const d=disjoint;disjoint=false;return d;},
  createQuery(){assert.ok(!lost);const q={id:++next,finished:false,at:Infinity};queries.add(q);log.created++;log.maxOutstanding=Math.max(log.maxOutstanding,queries.size);return q;},
  beginQuery(target,q){assert.equal(target,1);assert.equal(current,null);assert.ok(queries.has(q)&&!lost);current=q;log.begin++;},
  endQuery(target){assert.equal(target,1);assert.ok(!lost&&current);if(!queries.has(current)){log.foreignEnded++;throw Error('ended a foreign query');}
   current.finished=true;current.at=time+delay;current=null;log.end++;
  },
  getQueryParameter(q,pname){assert.ok(queries.has(q)&&q.finished&&!lost);
   if(pname===5){log.availability++;return !never&&time>=q.at;}
   assert.equal(pname,6);assert.ok(!never&&time>=q.at,'premature blocking result query');log.result++;
   return 7250000;
  },
  deleteQuery(q){assert.ok(!lost);assert.ok(queries.delete(q),'query double delete');log.deleted++;},
  finish(){throw Error('blocking finish called');},readPixels(){throw Error('blocking readPixels called');},
  clientWaitSync(){throw Error('blocking clientWaitSync called');},
 };
 const info={autoReset:true,render:{calls:99,triangles:999},memory:{geometries:9,textures:6},
  reset(){this.render.calls=0;this.render.triangles=0;}
 };
 const renderer={getContext:()=>gl,info,shadowMap:{enabled:true,autoUpdate:false,needsUpdate:false}};
 const reports=[];const inspector=new RenderPerformanceInspector({now:()=>{log.now++;return time;},onUpdate:s=>reports.push(s)});
 const meta={renderer,quality:'high',qualityMode:'high',resolutionMode:'1080',resolutionScale:1,width:1920,height:1080,camera:'chase',traffic:'normal',timeMode:'day',shadowEnabled:true};
 const begin=(stamp,overrides={})=>{
  time=stamp;return inspector.beginFrame(stamp,{...meta,...overrides});
 };
 const frame=(stamp,{overrides={},cpuBefore=2,cpuRender=3,cpuAfter=1,render=renderer,shadow=false}={})=>{
  assert.equal(begin(stamp,overrides),true);
  time+=cpuBefore;
  if(render){
   renderer.shadowMap.needsUpdate=shadow;
   inspector.measureRender(render,()=>{
    assert.equal(info.autoReset,false);
    if(shadow){info.render.calls+=4;info.render.triangles+=150;renderer.shadowMap.needsUpdate=false;}
    info.render.calls+=10;info.render.triangles+=500;time+=cpuRender;
   });
   assert.equal(info.autoReset,true);
  }else inspector.measureRender(null,()=>{time+=cpuRender;});
  time+=cpuAfter;
  assert.equal(inspector.finishFrame(),true);
 };
 return {inspector,renderer,gl,meta,frame,begin,reports,log,queries,
  setTime:n=>time=n,setLost:value=>lost=value,setDisjoint:()=>disjoint=true,
  setForeign:()=>current={foreign:true},clearForeign:()=>current=null};
};
let passed=0;
function test(name,fn){fn();passed++;console.log('PASS',name);}
test('off by default: no clock, extension, queries, info mutation or UI noise',()=>{
 const e=env();
 assert.deepEqual(e.inspector.getSnapshot(),{enabled:false,state:'disabled'});
 assert.equal(e.begin(0),false);assert.equal(e.log.now,0);
 assert.equal(e.inspector.measureRender(e.renderer,()=>42),42);
 assert.equal(e.inspector.finishFrame(),false);assert.equal(e.log.extension,0);assert.equal(e.renderer.info.render.calls,99);
 assert.equal(formatRenderPerformance(e.inspector.getSnapshot()),'');
});
test('actual rAF cadence, CPU callback/submission medians, full shadow pass counters, UI at <=2Hz',()=>{
 const e=env();e.inspector.setEnabled(true);
 for(let i=0;i<=40;i++)e.frame(i*16.6666667,{shadow:i%3===0});
 const s=e.inspector.getSnapshot();assert.equal(s.state,'active');assert.ok(s.ready);
 assert.ok(Math.abs(s.fps-60)<.01);
 assert.ok(Math.abs(s.frame.median-16.6666667)<.01);
 assert.equal(s.cpu.median,6);assert.equal(s.submit.median,3);
 assert.equal(s.lastRender.calls,14);assert.equal(s.lastRender.triangles,650);
 assert.equal(s.lastRender.shadowUpdated,true);
 assert.ok(s.draws.p95===14&&s.triangles.p95===650);
 assert.equal(e.log.extension,1);assert.equal(e.renderer.info.autoReset,true);
 assert.ok(e.reports.length<=4);assert.match(formatRenderPerformance(s),/hardware not verified.*1920×1080/);
 assert.match(formatRenderPerformance(s),/60\.0 FPS/);
});
test('active long frame is counted, not clamped to simulation dt; mean FPS correctly uses all intervals',()=>{
 const e=env({extension:false});e.inspector.setEnabled(true);
 const stamps=[0,10,20,30,40,50,60,70,80,90,100,600];
 for(const stamp of stamps)e.frame(stamp);
 const s=e.inspector.getSnapshot();assert.equal(s.frame.n,11);
 assert.equal(s.frame.median,10);assert.equal(s.frame.p95,500);
 assert.ok(Math.abs(s.fps-(11*1000/600))<1e-8);
 assert.equal(s.gpu.n,0);assert.match(formatRenderPerformance(s),/GPU render: not available/);
});
test('pause/hidden/garage reset temporal baseline and cancel own pending GPU query without extra timers',()=>{
 const e=env({never:true});e.inspector.setEnabled(true);
 for(let t=0;t<=500;t+=25)e.frame(t);
 assert.ok(e.queries.size>0);
 e.inspector.suspend('hidden');assert.equal(e.queries.size,0);assert.equal(e.inspector.getSnapshot().state,'hidden');
 const before=e.log.created;assert.equal(e.begin(10000,{active:false,reason:'hidden'}),false);assert.equal(e.log.created,before);
 e.frame(20000);let s=e.inspector.getSnapshot();assert.equal(s.frame.n,0);assert.equal(s.cpu.n,1);
 e.inspector.suspend('garage');e.frame(26000);s=e.inspector.getSnapshot();assert.equal(s.frame.n,0);
});
test('actual quality/resolution switch creates new independent measurement segment',()=>{
 const e=env();e.inspector.setEnabled(true);
 for(let t=0;t<=1000;t+=20)e.frame(t);
 assert.ok(e.inspector.getSnapshot().frame.n>=10);
 e.frame(1020,{overrides:{quality:'low',qualityMode:'auto',width:1280,height:720,resolutionMode:'720'}});
 const s=e.inspector.getSnapshot();assert.equal(s.frame.n,0);assert.equal(s.cpu.n,1);
 assert.equal(s.meta.quality,'low');assert.equal(s.meta.width,1280);assert.equal(s.gpu.n,0);
 assert.match(formatRenderPerformance(s),/Auto → low.*1280×720/);
});
test('real asynchronous elapsed query never reads unavailable results; sample rate and pending allocation bounded',()=>{
 const e=env({delay:550});e.inspector.setEnabled(true);
 for(let t=0;t<=3500;t+=10)e.frame(t);
 const s=e.inspector.getSnapshot();assert.ok(s.gpu.n>=5);
 assert.equal(s.gpu.median,7.25);assert.equal(s.gpu.p95,7.25);
 assert.ok(e.log.created<=15);assert.ok(e.log.maxOutstanding<=3);assert.ok(e.log.result<e.log.availability);
 assert.equal(s.gpuQuery.status,'sampled');assert.ok(s.gpuQuery.pending<=3);
 assert.match(formatRenderPerformance(s),/GPU render sampled.*7\.3 ms/);
 e.inspector.setEnabled(false);assert.equal(e.queries.size,0);assert.equal(e.log.created,e.log.deleted);
});
test('never-ready result never blocks; 3 pending cap and stale timeout keep memory bounded',()=>{
 const e=env({never:true});e.inspector.setEnabled(true);
 for(let t=0;t<=8500;t+=10)e.frame(t);
 assert.equal(e.log.result,0);assert.ok(e.log.maxOutstanding<=3);assert.ok(e.log.deleted>0);
 const s=e.inspector.getSnapshot();assert.equal(s.gpu.n,0);
 e.inspector.dispose();assert.equal(e.queries.size,0);
});
test('GPU timing disjoint discards stale results, keeps real CPU/frame cadence, resumes measurements',()=>{
 const e=env({delay:60});e.inspector.setEnabled(true);
 for(let t=0;t<=1000;t+=20)e.frame(t);
 assert.ok(e.inspector.getSnapshot().gpu.n>0);
 e.setDisjoint();
 for(let t=1020;t<=1500;t+=20)e.frame(t);
 // Disjoint was consumed by first poll or start; any old pending was deleted.
 const s=e.inspector.getSnapshot();assert.ok(s.frame.n>=60);assert.ok(s.gpu.n<5);
 assert.ok(e.log.deleted>0);assert.ok(e.log.maxOutstanding<=3);
});
test('foreign active GPU query is never nested or ended',()=>{
 const e=env();e.inspector.setEnabled(true);e.setForeign();
 for(let t=0;t<=600;t+=50)e.frame(t);
 assert.equal(e.log.created,0);assert.equal(e.log.foreignEnded,0);
 e.clearForeign();for(let t=650;t<=1200;t+=50)e.frame(t);
 assert.ok(e.log.created>0);
});
test('unsupported extension/counter bits and Compatibility 2D remain honest, no GPU guess',()=>{
 const noext=env({extension:false});noext.inspector.setEnabled(true);
 for(let t=0;t<=500;t+=20)noext.frame(t);assert.equal(noext.log.created,0);assert.equal(noext.inspector.getSnapshot().gpuQuery.status,'unsupported');
 const zero=env({bits:0});zero.inspector.setEnabled(true);zero.frame(0);assert.equal(zero.log.created,0);
 const e=env();e.inspector.setEnabled(true);
 for(let t=0;t<=500;t+=20)e.frame(t,{overrides:{renderer:undefined,width:720,height:1280,quality:'low'},render:null});
 const s=e.inspector.getSnapshot();assert.ok(s.frame.n>=20);assert.equal(s.meta.renderer,'Compatibility 2D');
 assert.equal(s.lastRender,null);assert.equal(s.gpu.n,0);assert.equal(e.log.extension,0);assert.match(formatRenderPerformance(s),/WebGL draws \/ triangles: —/);
});
test('render failure restores Three info, abandons GPU query and never counts failed frame',()=>{
 const e=env();e.inspector.setEnabled(true);assert.equal(e.begin(0),true);
 assert.throws(()=>e.inspector.measureRender(e.renderer,()=>{throw Error('draw failed');}),/draw failed/);
 assert.equal(e.renderer.info.autoReset,true);assert.equal(e.inspector.finishFrame(),false);
 assert.equal(e.queries.size,0);assert.equal(e.log.begin,e.log.end);
 e.frame(100);assert.equal(e.inspector.getSnapshot().frame.n,0);
});
test('context loss performs no GL deletion on invalid context and inspector can be disabled after loss',()=>{
 const e=env({never:true});e.inspector.setEnabled(true);e.frame(0);
 const deleted=e.log.deleted;e.setLost(true);e.inspector.contextLost();assert.equal(e.log.deleted,deleted);
 assert.equal(e.inspector.getSnapshot().state,'context-lost');
 e.inspector.setEnabled(false);assert.equal(e.inspector.getSnapshot().state,'disabled');
});
test('bounded rolling window and diagnostics UI error cannot stop driving',()=>{
 let time=0;const p=new RenderPerformanceInspector({now:()=>time,onUpdate:()=>{throw Error('UI destroyed');}});
 p.setEnabled(true);
 for(let i=0;i<4500;i++){time=i*4;assert.equal(p.beginFrame(time,{renderer:null,width:1280,height:720,quality:'low'}),true);p.measureRender(null,()=>{time+=2});p.finishFrame();}
 const s=p.getSnapshot();assert.ok(s.frame.n<=1800&&s.frame.spanMs<=8000);
 assert.ok(Math.abs(s.fps-250)<.01);p.dispose();
});
test('published snapshot is deeply read-only and does not copy device fingerprints or arbitrary metadata',()=>{
 const e=env();e.inspector.setEnabled(true);e.frame(0,{overrides:{rawRenderer:'SECRET',privateId:'SECRET'}});
 const s=e.inspector.getSnapshot();assert.ok(Object.isFrozen(s)&&Object.isFrozen(s.meta)&&Object.isFrozen(s.gpu));
 assert.throws(()=>{s.meta.width=1;},TypeError);
 assert.ok(!JSON.stringify(s).includes('SECRET'));
});
test('V9 weather/car/chase/handling/HUD modes reset benchmark segments only on discrete configuration changes',()=>{
 const e=env({extension:false});e.inspector.setEnabled(true);
 const settings={weather:'clear',car:'gt',chaseStyle:'close',steering:'drift',cinematic:'on',hudMode:'adaptive'};
 for(let t=0;t<=500;t+=20)e.frame(t,{overrides:settings});
 let s=e.inspector.getSnapshot();assert.ok(s.frame.n>=20);assert.match(formatRenderPerformance(s),/gt · chase\/close · clear · day · normal traffic/);
 e.frame(520,{overrides:{...settings,weather:'rain'}});s=e.inspector.getSnapshot();assert.equal(s.frame.n,0);assert.equal(s.meta.weather,'rain');
 for(let t=540;t<=1040;t+=20)e.frame(t,{overrides:{...settings,weather:'rain',wetness:Math.sin(t)}});assert.ok(e.inspector.getSnapshot().frame.n>=20,'continuous weather value reset discrete segment');
 e.frame(1060,{overrides:{...settings,weather:'rain',chaseStyle:'wide'}});assert.equal(e.inspector.getSnapshot().frame.n,0);
});
console.log(passed+' focused deterministic inspector cases passed (GPU API mock, no hardware timing claim).');
