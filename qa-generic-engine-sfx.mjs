import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {
  GENERIC_ENGINE_PROFILES,GENERIC_ENGINE_SFX_META,hasGenericEngine,
  genericEngineWeights,renderGenericEngineLoop,buildGenericEngineBuffers,
} from './docs/generic-engine-sfx.js';
import {POWERTRAIN_PROFILES} from './docs/powertrain.js';

let assertions=0;
const check=(v,label)=>{assert.ok(v,label);assertions++;};
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);assertions++;};
function magnitude(samples,rate,f){
  const step=2*Math.PI*f/rate;
  let re=0,im=0;
  for(let i=0;i<samples.length;i++){
    re+=samples[i]*Math.cos(step*i);im+=samples[i]*Math.sin(step*i);
  }
  return Math.hypot(re,im)/samples.length;
}
function inspectLoop(loop){
  const x=loop.pcm,n=x.length;
  let mean=0,power=0,peak=0,deltaPower=0;
  for(let i=0;i<n;i++){
    const v=x[i],d=v-x[(i+1)%n];
    if(!Number.isFinite(v))throw Error('nonfinite signal');
    mean+=v;power+=v*v;peak=Math.max(peak,Math.abs(v));deltaPower+=d*d;
  }
  return {mean:mean/n,rms:Math.sqrt(power/n),peak,
    seam:Math.abs(x[0]-x[n-1]),seamRelative:Math.abs(x[0]-x[n-1])/Math.sqrt(deltaPower/n)};
}

eq(Object.keys(GENERIC_ENGINE_PROFILES),['apex','gt','sedan','suv']);
eq([GENERIC_ENGINE_PROFILES.apex.cylinders,GENERIC_ENGINE_PROFILES.gt.cylinders,GENERIC_ENGINE_PROFILES.sedan.cylinders,GENERIC_ENGINE_PROFILES.suv.cylinders],[10,8,6,4]);
check(GENERIC_ENGINE_SFX_META.recorded===false&&GENERIC_ENGINE_SFX_META.approximate===true);
for(const id of ['porsche','constructor','__proto__',null,{}]){
  check(!hasGenericEngine(id));eq(genericEngineWeights(id,2500),[]);
}
for(const rpm of [NaN,Infinity,-1,100,16000])eq(genericEngineWeights('gt',rpm),[]);
check(buildGenericEngineBuffers(null).size===0);
assert.throws(()=>renderGenericEngineLoop('missing',850));
assert.throws(()=>renderGenericEngineLoop('gt',1234));
assert.throws(()=>renderGenericEngineLoop('gt',850,{sampleRate:1000000}));

let rpmCases=0,maxAnchorStep=0,maxSeamRatio=0,maxPeak=0,minRms=1,minFiringRatio=Infinity;
for(const [id,p] of Object.entries(GENERIC_ENGINE_PROFILES)){
  check(hasGenericEngine(id));eq([p.idle,p.redline],[POWERTRAIN_PROFILES[id].idle,POWERTRAIN_PROFILES[id].redline]);
  eq(p.anchors.length,4);
  const byId=new Map(p.anchors.map(a=>[a.id,a]));
  let previous=new Map();
  for(let rpm=p.idle;rpm<=p.redline;rpm++){
    const w=genericEngineWeights(id,rpm);rpmCases++;
    check(w.length>=1&&w.length<=2,'bounded active voice count');
    check(Math.abs(w.reduce((sum,e)=>sum+e.weight*e.weight,0)-1)<1e-10,'equal power');
    const current=new Map(w.map(e=>[e.id,e.weight]));
    for(const e of w){
      check(byId.has(e.id)&&e.rate>=.64&&e.rate<=1.48&&e.weight>0&&e.weight<=1);
      check(Math.abs(e.rate*byId.get(e.id).rpm-rpm)<1e-8,'correct firing pitch, no clamped anchor within idle/redline');
    }
    if(previous.size){
      for(const anchor of p.anchors){
        const step=Math.abs((current.get(anchor.id)||0)-(previous.get(anchor.id)||0));
        check(step<.016,'continuous anchor blend');maxAnchorStep=Math.max(step,maxAnchorStep);
      }
    }
    previous=current;
  }
  for(const a of p.anchors){
    const loop=renderGenericEngineLoop(id,a),x=loop.pcm;
    eq([loop.carId,loop.rpm,loop.sampleRate,loop.cylinders],[id,a.rpm,24000,p.cylinders]);
    check(loop.recorded===false&&loop.approximate===true);
    check(loop.start===0&&loop.end===x.length/loop.sampleRate);
    check(Math.abs(loop.actualRpm-a.rpm)/a.rpm<.00005,'integer-cycle tuning');
    const info=inspectLoop(loop);
    check(Math.abs(info.mean)<1e-7,'DC removed');
    check(info.rms>.07&&info.rms<=.106,'audible calibrated RMS');
    check(info.peak<.431,'no clipping');
    check(info.seamRelative<.35,'circular loop starts away from abrupt impulse');
    const firingHz=loop.actualRpm*p.cylinders/120;
    const order=magnitude(x,loop.sampleRate,firingHz);
    const adjacent=magnitude(x,loop.sampleRate,firingHz+19);
    const ratio=order/Math.max(adjacent,1e-9);
    check(order>.020&&ratio>8,'distinct cylinder firing order signal exceeds off-order energy');
    maxSeamRatio=Math.max(maxSeamRatio,info.seamRelative);
    maxPeak=Math.max(maxPeak,info.peak);minRms=Math.min(minRms,info.rms);minFiringRatio=Math.min(minFiringRatio,ratio);
  }
  const a=p.anchors[1];
  eq(renderGenericEngineLoop(id,a).pcm,renderGenericEngineLoop(id,a).pcm,'deterministic stable loop');
}
// Different engine architectures have different actual pressure pulse rates at the same RPM.
const loops=['apex','gt','sedan','suv'].map(id=>renderGenericEngineLoop(id,GENERIC_ENGINE_PROFILES[id].anchors[1]));
const pressures=loops.map(l=>l.actualRpm*l.cylinders/120);
check(pressures[0]>pressures[1]&&pressures[1]>pressures[2]&&pressures[2]>pressures[3]);
for(const sampleRate of [16000,22050,48000]){
  const l=renderGenericEngineLoop('gt',850,{sampleRate});
  eq(l.sampleRate,sampleRate);check(inspectLoop(l).rms>.07&&l.end===l.pcm.length/sampleRate);
}

const created=[];
const ctx={createBuffer(channels,length,sampleRate){
  eq(channels,1);eq(sampleRate,24000);
  const pcm=new Float32Array(length),buffer={numberOfChannels:channels,length,sampleRate,getChannelData(i){eq(i,0);return pcm;}};
  created.push(buffer);return buffer;
}};
const start=performance.now(),built=buildGenericEngineBuffers(ctx),buildMs=performance.now()-start;
eq(built.size,16);eq(created.length,16);
let bytes=0;const bytesByCar=new Map();
for(const [id,{meta,buffer,start,end}] of built){
  eq(meta.id,id);check(meta.pcm===undefined,'no retained duplicate PCM');
  check(meta.approximate&&!meta.recorded&&start===0&&end===buffer.length/buffer.sampleRate);
  check(buffer.getChannelData(0).some(v=>Math.abs(v)>.02),'actual waveform');bytes+=buffer.length*4;bytesByCar.set(meta.carId,(bytesByCar.get(meta.carId)||0)+buffer.length*4);
}
check(bytesByCar.size===4&&[...bytesByCar.values()].every(v=>v<300000),'bounded per-car PCM budget');check(bytes<1200000,'bounded all-car PCM budget for four cars');
console.log(`PASS ${assertions} checks, ${rpmCases} engine RPM cases, 16 periodic buffers, ${bytes.toLocaleString()} B mono; build ${buildMs.toFixed(1)} ms; peak ${maxPeak.toFixed(4)}, min RMS ${minRms.toFixed(4)}, largest seam/normal step ${maxSeamRatio.toFixed(3)}, min firing-order/off-order ratio ${minFiringRatio.toFixed(1)}, max blend delta/RPM ${maxAnchorStep.toFixed(5)}. No playback or external assets.`);
