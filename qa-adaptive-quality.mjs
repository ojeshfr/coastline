// Deterministic decision tests: synthetic frame intervals, no renderer, no timing.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('./docs/render-resolution.js',import.meta.url),'utf8');
const {AdaptiveQuality}=await import('data:text/javascript,'+encodeURIComponent(source));

let count=0;
const test=(name,fn)=>{fn();count++;console.log('ok '+name);};
function device(quality='high',{scale=1,canScale=true,canUpgrade=true}={}){
 const d={q:new AdaptiveQuality(),quality,scale,changes:[]};
 // Run `seconds` of driving at a fixed frame rate, applying every decision.
 d.run=(fps,seconds)=>{for(let i=0,n=Math.round(fps*seconds);i<n;i++){
  const step=d.q.sample(1/fps,d.quality,d.scale,canScale,canUpgrade);
  if(step){d.quality=step.quality;d.scale=step.scale;d.changes.push(step.quality+'@'+step.scale.toFixed(2));}
 }return d;};
 return d;
}

// Drive at a fixed rate until the next decision.
function next(d,fps){const n=d.changes.length;for(let i=0;i<fps*600&&d.changes.length===n;i++)d.run(fps,1/fps);return d.changes[n];}
test('capped 30 Hz High: two distinct trials, both reverted, then nothing for an hour',()=>{
 assert.deepEqual(device('high').run(30,3600).changes,['low@1.00','high@1.00','high@0.78','high@1.00']);
});
test('fixed resolution at capped 30 Hz High: exactly one trial',()=>{
 assert.deepEqual(device('high',{canScale:false}).run(30,3600).changes,['low@1.00','high@1.00']);
});
test('failed quality remedy (25 to 24 fps) still allows resolution-only High .78, accepted at 40 fps',()=>{
 const d=device('high');
 assert.equal(next(d,25),'low@1.00');
 assert.equal(next(d,24),'high@1.00');
 const failedAt=d.q.time;
 assert.equal(next(d,25),'high@0.78');
 assert(d.q.time-failedAt>=60,'second remedy ignored the hold');
 d.run(40,9);
 assert.equal(d.q.trial,0);assert.equal(d.quality,'high');assert.equal(d.scale,.78);
 d.run(40,600);
 assert.equal(d.quality,'high');assert.equal(d.scale,.78);
 d.run(60,180);
 assert.equal(d.quality,'high');assert.equal(d.scale,1,'accepted High reduction never recovered');
});
test('context change during either trial restores it and clears all evidence',()=>{
 const d=device('high');
 for(const trial of ['low@1.00','high@0.78']){
  assert.equal(next(d,30),trial);
  assert.deepEqual(d.q.cancel(),{quality:'high',scale:1});
  d.quality='high';d.scale=1;
  assert.equal(d.q.trial,0);assert.equal(d.q.sum,0);assert.equal(d.q.bad,0);assert.equal(d.q.cooldown,0);
  assert(Object.values(d.q.remedies).every(r=>!r.failures&&!r.failedMean&&!r.hold));
  if(trial==='low@1.00'){assert.equal(next(d,30),'low@1.00');assert.equal(next(d,30),'high@1.00');}
 }
});
test('capped 30 Hz Low: resolution is tried once and restored',()=>{
 assert.deepEqual(device('low').run(30,3600).changes,['low@0.78','low@1.00']);
});
test('stalls and one bad window do not change quality',()=>{
 const d=device('high').run(60,10);
 for(const stall of [.4,3]){d.q.sample(stall,d.quality,d.scale,true,true);d.run(60,10);}
 d.run(20,4).run(60,20);
 assert.deepEqual(d.changes,[]);
});
test('a window needs at least 20 samples',()=>{
 const q=new AdaptiveQuality();
 for(let i=0;i<19;i++)assert.equal(q.sample(.9,'high',1,true,true),null);
 assert.equal(q.count,19);
});
test('sustained slow frames trial a reduction',()=>{
 assert.deepEqual(device('high').run(25,10).changes,['low@1.00']);
});
test('material improvement is kept and further steps need new evidence',()=>{
 const d=device('high').run(20,10);
 d.run(30,20);
 assert.deepEqual(d.changes,['low@1.00','low@0.78']);
 d.run(60,20);
 assert.equal(d.scale,.78);
});
test('a clearly worse slowdown may be retried after the hold',()=>{
 const d=device('high').run(30,120).run(15,90);
 assert.deepEqual(d.changes.slice(0,5),['low@1.00','high@1.00','high@0.78','high@1.00','low@1.00']);
});
test('failed upgrade is reverted and backed off; reset clears the backoff',()=>{
 const d=device('low').run(60,12);
 assert.deepEqual(d.changes,['high@1.00']);
 d.run(30,9);
 assert.equal(d.quality,'low');
 const before=d.changes.length;
 d.run(60,60);
 assert.equal(d.changes.length,before,'upgraded again inside the backoff');
 d.run(60,30);
 assert.equal(d.quality,'high','never retried after the backoff');
 d.q.reset();
 assert.equal(d.q.upgradeHold,0);assert.equal(d.q.upgradeFailures,0);
});
test('no upgrade when not allowed (low mode or software GL)',()=>{
 assert.deepEqual(device('low',{canUpgrade:false}).run(60,120).changes,[]);
});
test('fixed resolution never changes scale',()=>{
 assert.deepEqual(device('low',{canScale:false}).run(20,120).changes,[]);
});
test('interrupt (pause/background) never joins samples across the gap',()=>{
 const d=device('high');
 for(let i=0;i<10;i++){d.run(20,6);d.q.interrupt();}
 assert.deepEqual(d.changes,[]);
});
test('interrupted trial is still judged; cancel returns the unproven state',()=>{
 const d=device('high').run(30,10);
 d.q.interrupt();d.run(30,12);
 assert.deepEqual(d.changes,['low@1.00','high@1.00']);
 const e=device('high').run(30,10);
 assert.deepEqual(e.q.cancel(),{quality:'high',scale:1});
 assert.equal(e.q.cancel(),null);
});
test('production loop only samples in auto/low WebGL modes; manual High is untouched',()=>{
 const main=readFileSync(new URL('./docs/main.js',import.meta.url),'utf8');
 assert(main.includes("if(!fallback&&(qualityMode==='auto'||qualityMode==='low')){const step=adaptiveQuality.sample("));
 assert.equal(main.split('adaptiveQuality.sample(').length,2);
});
test('production wiring: context changes cancel, internal resize and pause do not',()=>{
 const main=readFileSync(new URL('./docs/main.js',import.meta.url),'utf8');
 assert(main.includes("window.addEventListener('resize',viewportChanged)"));
 assert(main.includes("window.visualViewport?.addEventListener('resize',viewportChanged)"));
 for(const name of ['resize','openOverlay','setQuality','resetFpsMeasurement']){
  const line=main.split('\n').find(l=>l.startsWith('function '+name+'('));
  assert(line&&!/adaptiveContextChanged|adaptiveQuality\.cancel/.test(line),name+' must not cancel');
 }
});
console.log(count+' adaptive quality tests passed.');
