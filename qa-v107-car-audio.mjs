import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {AUDIO_BANK} from './docs/audio-assets.js';
import {CarAudio,engineWeights,recordedEngineCoverage,effectTargets,validateAudioBank} from './docs/car-audio.js';
import {SYNTH_FALLBACK_META,SYNTH_ANCHORS,approxSynthWeights,renderSixCylLoop} from './docs/engine-synth-fallback.js';
import {GENERIC_ENGINE_PROFILES,hasGenericEngine,genericEngineWeights,renderGenericEngineLoop} from './docs/generic-engine-sfx.js';

let assertions=0;
function check(v,msg){assert.ok(v,msg);assertions++;}
function eq(a,b,msg){assert.deepEqual(a,b,msg);assertions++;}

class Param{
  constructor(){this.value=0;}
  setTargetAtTime(v){this.value=v;}
  setValueAtTime(v){this.value=v;}
  cancelScheduledValues(){}
}
class Node{
  constructor(){this.gain=new Param();this.playbackRate=new Param();this.started=false;this.stopped=false;this.disconnected=false;}
  connect(n){return n;}
  disconnect(){this.disconnected=true;}
  start(){this.started=true;}
  stop(){this.stopped=true;}
}
class MockContext{
  static created=0;
  constructor(){MockContext.created++;this.state='suspended';this.currentTime=0;this.destination={};this.sources=[];this.decodeCalls=0;}
  createGain(){return new Node();}
  createBufferSource(){const n=new Node();this.sources.push(n);return n;}
  createBuffer(ch,length,sampleRate){
    const data=new Float32Array(length);
    return {numberOfChannels:ch,length,sampleRate,duration:length/sampleRate,getChannelData:()=>data};
  }
  resume(){this.state='running';return Promise.resolve();}
  suspend(){this.state='suspended';return Promise.resolve();}
  close(){this.state='closed';return Promise.resolve();}
  decodeAudioData(buf){
    this.decodeCalls++;
    const entry=bySize.get(buf.byteLength);
    check(entry,'known packaged byte length');
    const sr=1000,len=Math.round(entry.duration*sr);
    const pcm=Float32Array.from({length:len},(_,i)=>Math.sin(i*.07));
    return Promise.resolve({duration:entry.duration,length:len,sampleRate:sr,numberOfChannels:1,getChannelData:()=>pcm});
  }
}

function inspectWavHeader(bytes){
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(bytes.length<44)return null;
  const tag=o=>String.fromCharCode(bytes[o],bytes[o+1],bytes[o+2],bytes[o+3]);
  if(tag(0)!=='RIFF'||tag(8)!=='WAVE')return null;
  let off=12,fmt=null,data=null;
  while(off+8<=bytes.length){
    const id=tag(off),size=dv.getUint32(off+4,true),start=off+8;
    if(start+size>bytes.length)return null;
    if(id==='fmt '&&size>=16){
      fmt={audioFormat:dv.getUint16(start,true),channels:dv.getUint16(start+2,true),
        sampleRate:dv.getUint32(start+4,true),bitsPerSample:dv.getUint16(start+14,true)};
    }else if(id==='data'){
      data={offset:start,bytes:size};
    }
    off=start+size+(size&1);
  }
  if(!fmt||!data||fmt.audioFormat!==1||fmt.bitsPerSample!==16)return null;
  return {...fmt,samples:data.bytes/(fmt.channels*2),duration:data.bytes/(fmt.channels*2)/fmt.sampleRate};
}

// 1. Manifest isolation: Porsche 911 recordings belong ONLY to `porsche` slot.
const packaged=validateAudioBank(AUDIO_BANK);
eq(packaged.count,4,'porsche idle + porsche mid + tyre + rain');
eq(Object.keys(packaged.engines),['porsche'],'only porsche slot uses verified CC BY 4.0 recordings');
eq(packaged.engines.apex,undefined,'apex/Vela R must not share Porsche recording slot');
eq(packaged.engines.porsche.length,2,'two verified Porsche 911 boxer loops');

const expectedHashes=new Map([
  ['./assets/audio/porsche-911-idle-1050.wav','a4a28f28128c8186553efabcfc9f71b6b185cd35cccefe1021ee9d90a6351134'],
  ['./assets/audio/porsche-911-mid-2040.wav','f697e25c33711dd465f474981c0ef8d14478a7bfb1bcb1fff7710a34e2510f17'],
  ['./assets/audio/tire-squeal-loop.wav','6744302cf4486b5c665de8e91f4ad2fc216b01deb278fa5b739f2bc9310c7fad'],
  ['./assets/audio/rain-on-windshield.mp3','3f0a8edf87e058cc6fce22eaaf41175fd2bd27a79437608d8d5ece2b608d709a'],
]);
const packagedBytes=new Map(),bySize=new Map();
const allEntries=[...packaged.engines.porsche,packaged.tyre,packaged.rain];
for(const entry of allEntries){
  const bytes=readFileSync(new URL('./docs/'+entry.path.slice(2),import.meta.url));
  const sha=createHash('sha256').update(bytes).digest('hex');
  eq(sha,expectedHashes.get(entry.path),'preserved exact SHA-256 for '+entry.path);
  eq(sha,entry.sha256,'manifest SHA-256 matches file for '+entry.path);
  check(entry.recorded===true&&entry.licenseUrl?.startsWith('https://creativecommons.org/'),'valid license metadata');
  packagedBytes.set('https://local.example/game/'+entry.path.slice(2),bytes);
  const raw=[...AUDIO_BANK.engines.porsche,AUDIO_BANK.tyre,AUDIO_BANK.rain].find(c=>c.path===entry.path); check(raw&&Number.isFinite(raw.duration),'raw manifest duration for decoded fixture'); bySize.set(bytes.length,{...entry,duration:raw.duration});
  if(entry.path.endsWith('.wav')){
    const wav=inspectWavHeader(bytes);
    check(wav&&wav.channels===1&&wav.sampleRate===48000,'valid 48kHz mono PCM WAV for '+entry.path);
  }
}

// Attribution text honesty checks.
const attr=readFileSync(new URL('./docs/assets/audio/AUDIO-ATTRIBUTION.txt',import.meta.url),'utf8');
check(attr.includes('PORSCHE 911 / porsche SLOT ONLY'),'attribution assigns recordings to porsche slot');
check(!attr.includes('VELA R / APEX SLOT ONLY'),'attribution removes old apex-only claim');
check(attr.includes('a4a28f28128c8186553efabcfc9f71b6b185cd35cccefe1021ee9d90a6351134'),'idle SHA preserved in attribution');
check(attr.includes('f697e25c33711dd465f474981c0ef8d14478a7bfb1bcb1fff7710a34e2510f17'),'mid SHA preserved in attribution');
check(attr.includes('CC BY 4.0')&&attr.includes('jerry.berumen')&&attr.includes('772802'),'CC BY 4.0 credit preserved');
check(attr.includes('992')&&attr.includes('not claimed to be an exact'),'honest variant disclaimer present');
check(attr.includes('apex (Vela R): fictional high-revving mid-engine V10'),'apex procedural profile documented');

// 2. Porsche high-RPM synthetic flat-six fallback (exclusive to `porsche`).
eq(SYNTH_FALLBACK_META.recorded,false);
eq(SYNTH_FALLBACK_META.approximate,true);
eq(SYNTH_FALLBACK_META.license,'MIT');
eq(SYNTH_FALLBACK_META.allowedCars,['porsche'],'Strada 6S fallback restricted to porsche only');
const pAnchors=packaged.engines.porsche;
eq(approxSynthWeights(1050,SYNTH_ANCHORS,recordedEngineCoverage(pAnchors,1050)),[],'zero synth at idle');
eq(approxSynthWeights(2040,SYNTH_ANCHORS,recordedEngineCoverage(pAnchors,2040)),[],'zero synth at mid anchor');
eq(approxSynthWeights(3019,SYNTH_ANCHORS,recordedEngineCoverage(pAnchors,3019)),[],'zero synth through 3019 rpm');
const crossRpm=2040*1.8;
const crossRec=recordedEngineCoverage(pAnchors,crossRpm);
const crossSynth=approxSynthWeights(crossRpm,SYNTH_ANCHORS,crossRec);
const crossPower=crossRec*crossRec+crossSynth.reduce((s,w)=>s+w.weight*w.weight,0);
check(Math.abs(crossPower-1)<1e-3,'equal-power recorded/synth crossover for porsche');
const redlineSynth=approxSynthWeights(7600,SYNTH_ANCHORS,recordedEngineCoverage(pAnchors,7600));
check(redlineSynth.length>=1&&redlineSynth.every(w=>w.rate>=.64&&w.rate<=1.48),'7600 rpm redline covered with bounded rate');
const flatSixSample=renderSixCylLoop(SYNTH_ANCHORS[1]);
let fsPeak=0,fsSq=0,fsMean=0;
for(let i=0;i<flatSixSample.pcm.length;i++){
  const v=flatSixSample.pcm[i];
  check(Number.isFinite(v),'finite flat-six sample');
  fsPeak=Math.max(fsPeak,Math.abs(v));fsSq+=v*v;fsMean+=v;
}
const fsRms=Math.sqrt(fsSq/flatSixSample.pcm.length);
check(fsPeak>0.02&&fsPeak<=0.48,'flat-six synth peak bounded');
check(fsRms>0.02&&fsRms<0.25,'flat-six synth audible rms');
check(Math.abs(fsMean/flatSixSample.pcm.length)<0.02,'flat-six synth low dc');

// 3. Unique original synthetic profiles for apex, gt, sedan, suv.
const genericIds=['apex','gt','sedan','suv'];
eq(Object.keys(GENERIC_ENGINE_PROFILES),genericIds,'four distinct non-Porsche synthetic profiles');
check(!hasGenericEngine('porsche'),'porsche must not use generic engine profile');
const cylSet=new Set();
const renderedSamples=new Map();
for(const id of genericIds){
  const p=GENERIC_ENGINE_PROFILES[id];
  check(hasGenericEngine(id),`hasGenericEngine(${id})`);
  cylSet.add(p.cylinders);
  for(const rpm of [p.idle,Math.round((p.idle+p.redline)/2),p.redline]){
    const ws=genericEngineWeights(id,rpm);
    check(ws.length>=1&&ws.length<=2,`bounded generic weights for ${id}@${rpm}`);
    const power=ws.reduce((s,w)=>s+w.weight*w.weight,0);
    check(Math.abs(power-1)<1e-6,`equal-power generic weights for ${id}@${rpm}`);
    check(ws.every(w=>w.rate>=.64&&w.rate<=1.48),`rate bounded for ${id}@${rpm}`);
  }
  const loop=renderGenericEngineLoop(id,p.anchors[0]);
  eq(loop.recorded,false);eq(loop.approximate,true);
  let pk=0,sq=0;
  for(let i=0;i<loop.pcm.length;i++){const v=loop.pcm[i];check(Number.isFinite(v),'finite generic sample');pk=Math.max(pk,Math.abs(v));sq+=v*v;}
  check(pk>0.02&&pk<=0.43,`generic ${id} peak bounded`);
  check(Math.sqrt(sq/loop.pcm.length)>0.02,`generic ${id} audible rms`);
  renderedSamples.set(id,loop.pcm);
}
eq(cylSet.size,4,'all four generic cars have distinct cylinder counts (V10/V8/I6/I4)');
for(let i=0;i<genericIds.length;i++){
  for(let j=i+1;j<genericIds.length;j++){
    const a=renderedSamples.get(genericIds[i]),b=renderedSamples.get(genericIds[j]);
    let diff=0;const len=Math.min(a.length,b.length);
    for(let k=0;k<len;k++)diff+=Math.abs(a[k]-b[k]);
    check(diff/len>0.01,`${genericIds[i]} and ${genericIds[j]} produce distinct PCM waveforms`);
  }
}

// 4. Porsche load / RPM / PDK shift dynamics bounded in [0, 0.43].
const pIdle=effectTargets({carId:'porsche',sim:{speed:0},transmission:{rpm:850,idleRpm:850,redline:7600,shifting:false,shiftTorqueMultiplier:1},input:{gas:0,brake:0},driving:true});
const pWot=effectTargets({carId:'porsche',sim:{speed:55},transmission:{rpm:6200,idleRpm:850,redline:7600,shifting:false,shiftTorqueMultiplier:1},input:{gas:1,brake:0},driving:true});
const pShift=effectTargets({carId:'porsche',sim:{speed:55},transmission:{rpm:6200,idleRpm:850,redline:7600,shifting:true,shiftTorqueMultiplier:.58},input:{gas:1,brake:0},driving:true});
const gIdle=effectTargets({carId:'gt',sim:{speed:0},transmission:{rpm:850,idleRpm:850,redline:7600,shifting:false,shiftTorqueMultiplier:1},input:{gas:0,brake:0},driving:true});
const gWot=effectTargets({carId:'gt',sim:{speed:55},transmission:{rpm:6200,idleRpm:850,redline:7600,shifting:false,shiftTorqueMultiplier:1},input:{gas:1,brake:0},driving:true});
check(pIdle.engine>0&&pWot.engine<=0.43,'porsche gain bounded');
check(pWot.engine/pIdle.engine>gWot.engine/gIdle.engine,'porsche has stronger idle-to-load dynamic contrast');
check(pShift.engine<pWot.engine*.65,'porsche PDK shift produces crisp torque-cut dip');

// 5. CarAudio runtime routing, isolation, unlock/teardown/gain.
const opts={
  bank:AUDIO_BANK,
  Context:MockContext,
  subtle:webcrypto.subtle,
  baseURL:'https://local.example/game/car-audio.js',
  fetcher:async url=>{
    const b=packagedBytes.get(url);
    if(!b)return {ok:false};
    return {ok:true,headers:{get:()=>String(b.length)},arrayBuffer:async()=>Uint8Array.from(b).buffer};
  },
};
const steady={sim:{speed:35,slipAngle:0,rearSlip:0,frontSlip:0},input:{gas:.7,brake:0},weather:{rain:0}};

// Recorded-only mode: porsche plays verified clips, others silent on engine.
const recOnly=new CarAudio({...opts,allowApproxSynth:false});
eq(recOnly.context,null,'no AudioContext before explicit enable');
check(recOnly.status().reason.includes('Porsche 911 flat-six clips'));
check(await recOnly.enable());
eq(recOnly.status().loaded,4);
recOnly.setDriving(true);
recOnly.update({...steady,carId:'apex',transmission:{rpm:1500,idleRpm:900,redline:8400}},.05);
eq(recOnly.voices.size,0,'apex silent on recorded-only engine audio');
recOnly.update({...steady,carId:'porsche',transmission:{rpm:1500,idleRpm:850,redline:7600}},.05);
eq(recOnly.voices.size,2,'porsche plays both verified CC BY 4.0 loops');
recOnly.dispose();

// Full mode with original synth profiles + Porsche high-RPM flat-six fallback.
const createdBefore=MockContext.created;
const full=new CarAudio({...opts,allowApproxSynth:true});
eq(full.context,null,'no autoplay AudioContext');
check(await full.enable());
eq(MockContext.created,createdBefore+1,'single AudioContext created');
eq(full.status().genericEngineLoaded,16,'4 generic profiles x 4 anchors loaded');
eq(full.status().approxSynthLoaded,3,'3 Porsche high-RPM flat-six anchors loaded');
full.setDriving(true);

// Porsche low/mid RPM: pure verified recordings.
full.update({...steady,carId:'porsche',transmission:{rpm:1500,idleRpm:850,redline:7600}},.05);
eq(full.voices.size,2,'porsche plays recorded loops at 1500 rpm');
eq(full.synthVoices.size,0,'zero synth overlay inside verified recorded band');
eq(full.status().approxSynthActive,false);
eq(full.status().genericEngineActive,false);

// Porsche high RPM: Strada 6S approximate flat-six blend.
full.update({...steady,carId:'porsche',transmission:{rpm:6000,idleRpm:850,redline:7600}},.05);
check(full.status().approxSynthActive&&full.synthVoices.size>=1,'porsche synth active at 6000 rpm');
eq(full.status().genericEngineActive,false);

// Switch to apex (Vela R): must drop Porsche voices and use unique V10 profile.
full.update({...steady,carId:'apex',transmission:{rpm:1500,idleRpm:900,redline:8400}},.05);
eq(full.voices.size,0,'no Porsche recordings active on Vela R');
eq(full.status().approxSynthActive,false,'no Strada 6S fallback active on Vela R');
check(full.status().genericEngineActive&&full.status().genericEngineVoiceCount>=1,'Vela R uses own synthetic V10');
check([...full.synthVoices.keys()].every(k=>k.startsWith('generic-apex-')),'only apex generic voices active');

// Verify gt, sedan, suv remain isolated and unique.
for(const id of ['gt','sedan','suv']){
  full.update({...steady,carId:id,transmission:{rpm:2400,idleRpm:760,redline:6500}},.05);
  eq(full.voices.size,0,`no recorded Porsche voices on ${id}`);
  eq(full.status().approxSynthActive,false,`no Porsche fallback on ${id}`);
  check(full.status().genericEngineActive,`generic active on ${id}`);
  check([...full.synthVoices.keys()].every(k=>k.startsWith(`generic-${id}-`)),`no leaked voices on ${id}`);
}

// Gain / pause / hide / resume / dispose lifecycle.
eq(full.setVolume(0),0);eq(full.master.gain.value,0,'mute zeros master gain');
eq(full.setVolume(.75),.75);check(full.master.gain.value>0,'unmute restores master gain');
full.setDriving(false);eq(full.voices.size,0);eq(full.synthVoices.size,0);eq(full.master.gain.value,0);
full.setDriving(true);full.update({...steady,carId:'porsche',transmission:{rpm:1500,idleRpm:850,redline:7600}},.05);
check(full.voices.size===2);
full.setHidden(true);eq(full.voices.size,0);eq(full.context.state,'suspended');
full.setHidden(false);check(full.status().needsGesture);
check(await full.resumeFromGesture());eq(full.context.state,'running');
eq(MockContext.created,createdBefore+1,'no extra AudioContext across pause/hide/resume');
full.dispose();
eq(full.context,null,'context cleared on dispose');
eq(full.disposed,true);

console.log('PASS',assertions,'assertions; v107 Porsche 911 recording slot isolation, unique per-car synth profiles, and audio lifecycle verified.');
