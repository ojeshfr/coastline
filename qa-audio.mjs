import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {AUDIO_BANK} from './docs/audio-assets.js';
import {CarAudio,LocalRadio,engineWeights,recordedEngineCoverage,effectTargets,validateAudioBank} from './docs/car-audio.js';
import {SYNTH_FALLBACK_META,SYNTH_ANCHORS,approxSynthWeights,renderSixCylLoop} from './docs/engine-synth-fallback.js';
import {Powertrain} from './docs/powertrain.js';
import {CAR_TYPES} from './docs/cars.js';
import {bindAudioControls} from './docs/audio-ui.js';

let assertions=0;
function check(v,msg){assert.ok(v,msg);assertions++;}
function eq(a,b,msg){assert.deepEqual(a,b,msg);assertions++;}
class Param{constructor(){this.value=0;this.targets=[];}setTargetAtTime(v,t,c){this.value=v;this.targets.push([v,t,c]);}setValueAtTime(v){this.value=v;}cancelScheduledValues(){}}
class Node{constructor(){this.connected=[];this.gain=new Param();this.playbackRate=new Param();this.started=false;this.stopped=false;}connect(n){this.connected.push(n);return n;}disconnect(){this.disconnected=true;}start(t,offset){this.started=true;this.startAt=[t,offset];}stop(){this.stopped=true;}}
class MockContext{static created=0;constructor(){MockContext.created++;this.state='suspended';this.currentTime=0;this.destination={};this.sources=[];this.decodeCalls=0;}createGain(){return new Node();}createBufferSource(){const n=new Node();this.sources.push(n);return n;}resume(){this.state='running';return Promise.resolve();}suspend(){this.state='suspended';return Promise.resolve();}close(){this.state='closed';return Promise.resolve();}decodeAudioData(){this.decodeCalls++;return Promise.resolve({duration:2,numberOfChannels:1});}}
let calls=[];
const opaque=new Uint8Array(64).fill(17); // opaque checksum fixture; not audio, no decoder or playback.
const hash=createHash('sha256').update(opaque).digest('hex');
const clip=(id,rpm)=>({path:'./assets/audio/'+id+'.wav',rpm,sha256:hash,source:'https://example.invalid/mock-only',author:'mock',title:id,license:'CC0-1.0',recorded:true,loopStart:.1,loopEnd:1.9,trimGain:1});
const bank={engines:{gt:[clip('low',900),clip('medium',3000),clip('high',6000)]},tyre:clip('tyre'),wind:clip('wind'),rain:clip('rain')};
const fetcher=async(url,options)=>{calls.push([url,options]);return {ok:true,headers:{get:()=>String(opaque.length)},arrayBuffer:async()=>opaque.buffer.slice(0)};};
const opts={Context:MockContext,fetcher,subtle:webcrypto.subtle,baseURL:'https://local.example/game/car-audio.js'};
const emptyBank={engines:{},tyre:null,wind:null,rain:null};
const empty=new CarAudio({...opts,bank:emptyBank});
eq(empty.status().available,false);check(!(await empty.enable()));eq(MockContext.created,0);eq(calls.length,0);
empty.dispose();
const malformed=validateAudioBank({engines:{gt:[
 {...clip('x',900),path:'https://external.example/file.wav'},
 {...clip('x',900),path:'./assets/audio/../secret.wav'},
 {...clip('x',900),license:'CC-BY-NC-4.0'},
 {...clip('x',900),recorded:false},
 {...clip('x',900),sha256:'xxxx'},
 {...clip('x',900),crossfade:3,loopStart:1,loopEnd:null},
 {...clip('x',900),crossfade:3,loopStart:3,loopEnd:10},
 {...clip('x',900),crossfade:-1,loopStart:0,loopEnd:null},
 {...clip('x',900),crossfade:6,loopStart:6,loopEnd:null},
 {...clip('x',900),crossfade:NaN,loopStart:0,loopEnd:null}
]}});
eq(malformed.count,0);
eq(validateAudioBank({rain:{...clip('rain'),crossfade:3,loopStart:3,loopEnd:null}}).count,1);
eq(validateAudioBank({rain:{...clip('rain'),crossfade:3,loopStart:0,loopEnd:null}}).count,0);
eq(validateAudioBank({rain:{...clip('rain'),crossfade:3,loopStart:3,loopEnd:12}}).count,0);
eq(validateAudioBank({rain:{...clip('rain'),sourceStart:2,sourceEnd:1}}).count,0);
eq(validateAudioBank({rain:{...clip('rain'),licenseUrl:'http://insecure.example/license'}}).count,0);
eq(validateAudioBank(bank).count,6);
let a=engineWeights(bank.engines.gt,900);eq(a,[{path:clip('low').path,rate:1,weight:1}]);
let b=engineWeights(bank.engines.gt,4000);eq(b.length,2);check(Math.abs(b.reduce((sum,x)=>sum+x.weight*x.weight,0)-1)<1e-8,'equal power');
check(b.every(v=>v.rate>=.64&&v.rate<=1.48));eq(engineWeights([],3000),[]);eq(engineWeights(bank.engines.gt,0),[]);
const parked=effectTargets({sim:{speed:0,handbrake:1,driftActive:true,slipAngle:.5},transmission:{rpm:900,idleRpm:900,redline:7000},input:{gas:0},weather:{rain:0},driving:true});
eq(parked.tyre,0);eq(parked.wind,0);eq(parked.rain,0);check(parked.engine>0);
const steady={sim:{speed:35,handbrake:1,driftActive:true,slipAngle:0,rearSlip:0,frontSlip:0},transmission:{rpm:3000,idleRpm:900,redline:7000,shiftTorqueMultiplier:1,gear:3},input:{gas:.8,brake:0},weather:{rain:0},carId:'gt',driving:true};
const grip=effectTargets(steady);eq(grip.tyre,0);eq(grip.rpm,3000);check(grip.engine>parked.engine);
const slip={...steady,sim:{...steady.sim,drifting:true,slipAngle:.38,rearSlip:.42,rearGrip:.35},weather:{rain:.9}};
const moving=effectTargets(slip);check(moving.tyre>.09&&moving.wind>0&&moving.rain>0);
let quiet=effectTargets({...slip,input:{gas:0},transmission:{...slip.transmission,rpm:2000,gear:4,shiftTorqueMultiplier:.82}});check(quiet.engine<moving.engine);eq(quiet.rpm,2000);
eq(effectTargets({...slip,driving:false}).engine,0);eq(effectTargets({...slip,transmission:{}}).engine,0);
// Across 2,000 deterministic physical-state combinations, levels bounded
// and no tire squeal with zero actual slide.
for(let k=0;k<2000;k++){let state={...steady,sim:{speed:(k%125),driftActive:k%2===0,handbrake:1,slipAngle:Math.sin(k)*.65,rearSlip:.3*Math.sin(k*.29),rearGrip:.4},transmission:{rpm:800+k%7200,idleRpm:800,redline:8000},input:{gas:(k%100)/100,brake:(k%7)/7},weather:{rain:(k%90)/90},driving:true};
 const e=effectTargets(state);check(Object.values(e).every(Number.isFinite));check(e.engine<=.43&&e.tyre<=.15&&e.wind<=.09&&e.rain<=.11);if(!state.sim.driftActive)eq(e.tyre,0);}
const mixer=new CarAudio({...opts,bank});
eq(mixer.status().enabled,false);check(await mixer.enable());eq(calls.length,6);eq(mixer.status().loaded,6);
check(calls.every(([url,o])=>url.startsWith('https://local.example/game/assets/audio/')&&o.mode==='same-origin'&&o.redirect==='error'));
const ctx=mixer.context;eq(ctx.sources.length,0);mixer.update(steady);eq(ctx.sources.length,0);
mixer.setDriving(true);mixer.update(slip,.04);check(ctx.sources.length>=4);check([...mixer.voices.values()].every(v=>v.source.started&&v.source.loop&&v.source.loopStart===.1&&v.source.loopEnd===1.9));
const m=mixer.voices.get(clip('medium').path);check(m&&Math.abs(m.source.playbackRate.value-1)<1e-7);check(m.gain.gain.value>0);
eq(mixer.setVolume(0),0);eq(mixer.master.gain.value,0);eq(mixer.setVolume(.7),.7);check(mixer.master.gain.value>0);
mixer.update({...slip,transmission:{...slip.transmission,rpm:6000}},.06);for(let i=0;i<20;i++){ctx.currentTime+=.05;mixer.update({...slip,transmission:{...slip.transmission,rpm:6000}},.05);}
check(!mixer.voices.has(clip('medium').path),'silent loop released');check(m.source.stopped);
mixer.setDriving(false);eq(mixer.voices.size,0);check(ctx.sources.every(v=>v.stopped));eq(mixer.master.gain.value,0);
mixer.setDriving(true);mixer.update(steady,.04);check(mixer.voices.size>0);
mixer.setHidden(true);eq(ctx.state,'suspended');eq(mixer.voices.size,0);
mixer.setHidden(false);check(mixer.status().needsGesture);check(await mixer.resumeFromGesture());eq(ctx.state,'running');
mixer.disable();eq(mixer.status().enabled,false);eq(mixer.voices.size,0);mixer.dispose();eq(ctx.state,'closed');

const wrong=new CarAudio({...opts,bank:{engines:{gt:[{...clip('wrong',900),sha256:'0'.repeat(64)}]}}});
check(!(await wrong.enable()));eq(wrong.status().loaded,0);eq(wrong.status().failed,1);eq(wrong.context.decodeCalls,0);wrong.dispose();
let unblock;
const slow=new CarAudio({...opts,bank:{engines:{gt:[clip('slow',900)]}},fetcher:()=>new Promise(resolve=>{unblock=()=>resolve({ok:true,headers:{get:()=>null},arrayBuffer:async()=>opaque.buffer.slice(0)});})});
const pending=slow.enable();await Promise.resolve();await Promise.resolve();check(typeof unblock==='function');slow.disable();unblock();check(!(await pending));eq(slow.status().loaded,0);eq(slow.status().enabled,false);slow.dispose();

class FakeMedia{constructor(){this.paused=true;this.ended=false;this.listeners=new Map();this.playCalls=0;this.src='';this.volume=1;}addEventListener(e,fn){this.listeners.set(e,fn);}removeEventListener(e){this.listeners.delete(e);}removeAttribute(n){if(n==='src')this.src='';}load(){}pause(){this.paused=true;}play(){this.playCalls++;this.paused=false;this.ended=false;return Promise.resolve();}dispatch(e){this.listeners.get(e)?.();}}
const media=new FakeMedia();const created=[],revoked=[];
const urlAPI={createObjectURL:f=>{check(f instanceof File);const url='blob:local-fixture/'+(created.length+1);created.push(url);return url;},revokeObjectURL:url=>revoked.push(url)};
const radio=new LocalRadio({audioFactory:()=>media,urlAPI,FileType:File});
const files=[new File(['opaque-fixture-a'],'track-a.mp3',{type:'audio/mpeg'}),new File(['opaque-fixture-b'],'track-b.wav',{type:'audio/wav'})]; // mock objects only, never audio bytes.
eq(radio.setFiles(['https://remote.example/file.mp3']),0);
eq(radio.setFiles([new File(['opaque-fixture'],'radio.m3u',{type:'audio/mpeg'})]),0);
eq(radio.setFiles(files),2);eq(created.length,1);eq(media.playCalls,0);check(media.src.startsWith('blob:'));
radio.setBlocked(true);check(!await radio.play());eq(media.playCalls,0);
check(await radio.preview());eq(media.playCalls,1);check(radio.status().playing);eq(radio.status().name,'track-a.mp3');
radio.setVolume(0);check(media.muted);radio.setVolume(.35);check(!media.muted);eq(media.volume,.35);
media.ended=true;media.dispatch('ended');await Promise.resolve();eq(radio.status().name,'track-b.wav');eq(revoked.length,1);check(radio.status().playing);
radio.setBlocked(true);check(media.paused);check(media.muted);radio.setBlocked(false,{resume:true});await Promise.resolve();check(!media.paused);
radio.setVisible(false);check(media.paused);check(media.muted);radio.setVisible(true);check(media.paused);check(!radio.status().wanted);
check(await radio.play());radio.clear();eq(radio.status().total,0);eq(created.length,revoked.length);eq(media.src,'');check(media.paused);
radio.dispose();eq(media.listeners.size,0);

class El{constructor(){this.textContent='';this.disabled=false;this.value='';this.map=new Map();this.attrs={};}addEventListener(k,v){this.map.set(k,v);}removeEventListener(k){this.map.delete(k);}setAttribute(k,v){this.attrs[k]=v;}dispatch(k){this.map.get(k)?.();}}
const ids=['driveAudioToggle','driveAudioStatus','driveAudioVolume','driveAudioRetry','localRadioFiles','localRadioName','localRadioStatus','localRadioPlay','localRadioPrev','localRadioNext','localRadioClear','localRadioVolume'];
const els=Object.fromEntries(ids.map(x=>[x,new El()]));const doc={getElementById:id=>els[id]};
const uiEffects=new CarAudio({...opts,bank:emptyBank}),uiMedia=new FakeMedia(),uiRadio=new LocalRadio({audioFactory:()=>uiMedia,urlAPI,FileType:File});
const ui=bindAudioControls(doc,uiEffects,uiRadio);
check(els.driveAudioToggle.disabled);check(els.driveAudioStatus.textContent.includes('No verified'));check(els.localRadioPlay.disabled);
els.localRadioFiles.files=files;els.localRadioFiles.dispatch('change');check(!els.localRadioPlay.disabled);check(els.localRadioName.textContent.includes('track-a.mp3'));eq(uiMedia.playCalls,0);
els.localRadioPlay.dispatch('click');await Promise.resolve();await Promise.resolve();eq(els.localRadioPlay.textContent,'Pause');
els.localRadioClear.dispatch('click');check(els.localRadioPlay.disabled);eq(els.localRadioName.textContent,'No files selected');
ui.dispose();check(Object.values(els).every(el=>el.map.size===0));uiEffects.dispose();uiRadio.dispose();

// Production binding: sound starts on the first trusted gesture, not at load.
const gestureDoc=new El();gestureDoc.hidden=false;gestureDoc.getElementById=id=>els[id];
const prefs=new Map(),storage={getItem:k=>prefs.get(k)??null,setItem:(k,v)=>prefs.set(k,v)};
const autoEffects=new CarAudio({...opts,bank}),autoMedia=new FakeMedia(),autoRadio=new LocalRadio({audioFactory:()=>autoMedia,urlAPI,FileType:File});
const autoUi=bindAudioControls(gestureDoc,autoEffects,autoRadio,{storage});
const gesture=(type,extra={})=>gestureDoc.map.get(type)?.({type,isTrusted:true,target:{closest:()=>null},...extra});
eq(autoEffects.context,null);eq(els.driveAudioToggle.textContent,'Mute effects');eq(els.driveAudioToggle.attrs['aria-pressed'],'true');check(els.driveAudioStatus.textContent.includes('first tap'));
gesture('pointerup',{isTrusted:false});eq(autoEffects.context,null);gesture('keydown',{repeat:true});eq(autoEffects.context,null);
gesture('pointerup',{target:els.driveAudioToggle});eq(autoEffects.context,null);
gesture('pointerup');const pendingAuto=autoEffects.pending;check(!!pendingAuto);check(await pendingAuto);eq(autoEffects.status().enabled,true);eq(autoMedia.playCalls,0);
autoEffects.setDriving(true);autoEffects.update(steady,.04);check(autoEffects.voices.size>0);
autoEffects.setHidden(true);eq(autoEffects.voices.size,0);autoEffects.setHidden(false);check(autoEffects.status().needsGesture);gesture('keydown');await Promise.resolve();await Promise.resolve();eq(autoEffects.context.state,'running');
els.driveAudioToggle.dispatch('click');eq(autoEffects.status().enabled,false);eq(prefs.get('coastline-drive-sound-v1'),'off');gesture('pointerup');eq(autoEffects.status().enabled,false);eq(autoMedia.playCalls,0);
autoUi.dispose();check(gestureDoc.map.size===0);autoEffects.dispose();autoRadio.dispose();
const restoredEffects=new CarAudio({...opts,bank}),restoredMedia=new FakeMedia(),restoredRadio=new LocalRadio({audioFactory:()=>restoredMedia,urlAPI,FileType:File});
const restoredUi=bindAudioControls(gestureDoc,restoredEffects,restoredRadio,{storage});
eq(els.driveAudioToggle.textContent,'Enable sound');gesture('pointerup');eq(restoredEffects.context,null);
els.driveAudioToggle.dispatch('click');check(await restoredEffects.pending);eq(restoredEffects.status().enabled,true);eq(prefs.get('coastline-drive-sound-v1'),'on');eq(restoredMedia.playCalls,0);
restoredUi.dispose();restoredEffects.dispose();restoredRadio.dispose();
// Failed autostart can be retried without turning the desired preference off.
const failedEffects=new CarAudio({...opts,bank,Context:class extends MockContext{resume(){return Promise.reject(new Error('gesture denied'));}}}),failedRadio=new LocalRadio({audioFactory:()=>new FakeMedia(),urlAPI,FileType:File});
const failedUi=bindAudioControls(gestureDoc,failedEffects,failedRadio,{storage});gesture('pointerup');check(!(await failedEffects.pending));eq(els.driveAudioRetry.hidden,false);eq(els.driveAudioToggle.textContent,'Mute effects');check(els.driveAudioStatus.textContent.includes('Retry sound'));els.driveAudioToggle.dispatch('click');eq(els.driveAudioRetry.hidden,true);eq(prefs.get('coastline-drive-sound-v1'),'off');failedUi.dispose();failedEffects.dispose();failedRadio.dispose();



// The packaged bank: real file bytes against the manifest and receipts.
// Reads WAV PCM and MP3 (MPEG-1 Layer III) headers only; nothing is played.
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
  const samples=data.bytes/(fmt.channels*2);
  let peak=0;
  for(let i=0;i<data.bytes;i+=2){const s=Math.abs(dv.getInt16(data.offset+i,true))/32768;if(s>peak)peak=s;}
  return {...fmt,dataBytes:data.bytes,samples,duration:samples/fmt.sampleRate,peak};
}

const receipts=JSON.parse(readFileSync(new URL('./docs/assets/audio/derived-sfx-receipts.json',import.meta.url),'utf8'));
const receiptByName=new Map(receipts.map(r=>[r.name,r]));
const packaged=validateAudioBank(AUDIO_BANK);
eq(packaged.count,4,'porsche idle + porsche mid + tyre + rain');
eq(Object.keys(packaged.engines),['porsche'],'only porsche slot references the licensed flat-six clips');
eq(packaged.engines.apex,undefined,'apex has no recorded clips');
check(packaged.engines.porsche.length===2&&packaged.tyre&&!packaged.wind&&packaged.rain,'expected packaged manifest shape');
for(const c of [...packaged.engines.porsche,packaged.tyre,packaged.rain]){
  check(c.recorded===true&&c.licenseUrl?.startsWith('https://creativecommons.org/'),'valid provenance & license link');
}

const allPackaged=[...AUDIO_BANK.engines.porsche,AUDIO_BANK.tyre,AUDIO_BANK.rain];
const packagedBytes=new Map();
const bySize=new Map();
for(const entry of allPackaged){
  const fileBytes=readFileSync(new URL('./docs/'+entry.path.slice(2),import.meta.url));
  const sha=createHash('sha256').update(fileBytes).digest('hex');
  eq(sha,entry.sha256,'exact sha256 '+entry.path);
  eq(fileBytes.length,entry.bytes,'exact bytes '+entry.path);
  check(entry.crossfade===entry.loopStart&&entry.loopEnd===null&&entry.duration>2*entry.crossfade&&entry.duration-entry.loopStart>=.16,'valid crossfade bounds '+entry.path);
  packagedBytes.set('https://local.example/game/'+entry.path.slice(2),fileBytes);
  bySize.set(fileBytes.length,entry);
  if(entry.path.endsWith('.wav')){
    const name=entry.path.split('/').pop(),rec=receiptByName.get(name);
    check(rec,'receipt exists for '+name);
    eq(entry.sha256,rec.sha256);eq(entry.bytes,rec.bytes);eq(entry.rpm??null,rec.rpm??null);
    eq(entry.crossfade,rec.crossfade);eq(entry.loopStart,rec.loopStart);
    check(Math.abs(entry.sourceStart-rec.sourceStart)<1e-6&&Math.abs(entry.sourceEnd-rec.sourceEnd)<1e-6,'source timestamps '+name);
    const wav=inspectWavHeader(fileBytes);
    check(wav,'valid 16-bit PCM WAV '+name);
    eq(wav.channels,entry.channels);eq(wav.sampleRate,entry.sampleRate);
    check(Math.abs(wav.duration-entry.duration)<.001,'wav duration '+name);
    check(Math.abs(wav.peak-entry.peak)<.002,'wav peak '+name);
  }
}

const raw=AUDIO_BANK.rain,bytes=packagedBytes.get('https://local.example/game/'+raw.path.slice(2));
let offset=0;
if(bytes.length>10&&bytes.subarray(0,3).toString('latin1')==='ID3'){
  offset=10+(((bytes[6]&0x7f)<<21)|((bytes[7]&0x7f)<<14)|((bytes[8]&0x7f)<<7)|(bytes[9]&0x7f));
}
const bitratesV1L3=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320,0],ratesV1=[44100,48000,32000,0];
let mp3=null;
for(let i=offset;i<Math.min(bytes.length-4,offset+65536);i++){
  if(bytes[i]===0xff&&(bytes[i+1]&0xe0)===0xe0){
    const ver=(bytes[i+1]>>3)&0x03,layer=(bytes[i+1]>>1)&0x03,brIdx=(bytes[i+2]>>4)&0x0f,srIdx=(bytes[i+2]>>2)&0x03,chMode=(bytes[i+3]>>6)&0x03;
    if(ver===3&&layer===1&&brIdx>0&&brIdx<15&&srIdx<3){
      const bitrateKbps=bitratesV1L3[brIdx],sampleRate=ratesV1[srIdx],channels=chMode===3?1:2;
      const duration=((bytes.length-i)*8)/(bitrateKbps*1000);
      mp3={frameOffset:i,bitrateKbps,sampleRate,channels,duration};break;
    }
  }
}
check(mp3&&mp3.bitrateKbps===320,'valid MPEG-1 Layer III 320kbps stream');
const {channels,sampleRate,duration}=mp3;
console.log('measured',{rainBytes:bytes.length,channels,sampleRate,bitrateKbps:mp3.bitrateKbps,duration,clips:allPackaged.length});
eq(channels,raw.channels);eq(sampleRate,raw.sampleRate);check(Math.abs(duration-raw.duration)<.25,'measured CBR duration');

// Engine weights and equal-power blend on real porsche anchors (1050, 2040).
const porscheAnchors=packaged.engines.porsche;
eq(recordedEngineCoverage(porscheAnchors,900),1);
eq(recordedEngineCoverage(porscheAnchors,1050),1);
eq(recordedEngineCoverage(porscheAnchors,2040),1);
eq(recordedEngineCoverage(porscheAnchors,3019),1);
const midFadeRpm=2040*1.8;
const midCov=recordedEngineCoverage(porscheAnchors,midFadeRpm);
check(Math.abs(midCov-.5)<1e-6,'mid fade coverage 0.5');
const midRec=engineWeights(porscheAnchors,midFadeRpm);
eq(midRec.length,1);eq(midRec[0].rate,1.48,'rate capped; no absurd pitch shift');
eq(engineWeights(porscheAnchors,4325),[],'recorded clip faded out above 2.12x');
eq(engineWeights(porscheAnchors,7600),[],'no extreme extrapolation at porsche redline');
eq(engineWeights(porscheAnchors,8400),[],'no extreme extrapolation at high rpm');

// Optional MIT Strada 6S approximate fallback metadata and equal-power blend.
eq(SYNTH_FALLBACK_META.recorded,false);eq(SYNTH_FALLBACK_META.approximate,true);
eq(SYNTH_FALLBACK_META.license,'MIT');eq(SYNTH_FALLBACK_META.allowedCars,['porsche']);
eq(approxSynthWeights(1050,SYNTH_ANCHORS,recordedEngineCoverage(porscheAnchors,1050)),[],'zero synth inside recorded range');
eq(approxSynthWeights(3019,SYNTH_ANCHORS,recordedEngineCoverage(porscheAnchors,3019)),[],'zero synth through 3019 rpm');
const midSynth=approxSynthWeights(midFadeRpm,SYNTH_ANCHORS,midCov);
const midSynthPower=midSynth.reduce((s,w)=>s+w.weight*w.weight,0);
check(Math.abs(midCov*midCov+midSynthPower-1)<1e-3,'equal-power recorded/synth crossover');
const highSynth=approxSynthWeights(7600,SYNTH_ANCHORS,0);
check(highSynth.length===1&&highSynth[0].rate>=.64&&highSynth[0].rate<=1.48,'porsche redline covered with mild rate');

// Render real approximate 6S PCM loop (no AudioContext) and check bounds/finite/seam.
const synthSample=renderSixCylLoop(SYNTH_ANCHORS[1]);
eq(synthSample.recorded,false);eq(synthSample.approximate,true);
let synthPeak=0,synthSq=0,synthMean=0;
for(let i=0;i<synthSample.pcm.length;i++){const v=synthSample.pcm[i];check(Number.isFinite(v),'finite synth sample');synthPeak=Math.max(synthPeak,Math.abs(v));synthSq+=v*v;synthMean+=v;}
const synthRms=Math.sqrt(synthSq/synthSample.pcm.length);
check(synthPeak>0.02&&synthPeak<=0.48,'synth peak bounded');
check(synthRms>0.02&&synthRms<0.25,'synth audible rms');
check(Math.abs(synthMean/synthSample.pcm.length)<0.02,'synth dc low');

// Actual Powertrain telemetry drives realistic engine & shift response.
const apexCar=CAR_TYPES.find(c=>c.id==='apex');
const pt=new Powertrain(apexCar,0);
const gasIdle=pt.beginStep(apexCar,0,0,0,1/60);
const eIdle=effectTargets({sim:{speed:0},transmission:pt.telemetry(0),input:{gas:gasIdle,brake:0},driving:true});
const gasLaunch=pt.beginStep(apexCar,25,1,0,1/60);
const eLoad=effectTargets({sim:{speed:25},transmission:pt.telemetry(25),input:{gas:gasLaunch,brake:0},driving:true});
check(eLoad.rpm>eIdle.rpm&&eLoad.engine>eIdle.engine,'powertrain telemetry drives engine level');

// Real packaged bank loaded through CarAudio (recorded-only default vs opt-in approx synth).
const sr=1000,pcmByPath=new Map();
class FullMockContext extends MockContext{
  decodeAudioData(buf){
    const entry=bySize.get(buf.byteLength);check(entry,'known packaged size');
    const len=Math.round(entry.duration*sr);
    const pcm=Float32Array.from({length:len},(_,i)=>Math.sin(i*.07)+i/len);
    pcmByPath.set(entry.path,{pcm,before:pcm.slice(),entry});
    return Promise.resolve({duration:entry.duration,length:len,sampleRate:sr,numberOfChannels:1,getChannelData:()=>pcm});
  }
  createBuffer(ch,length,sampleRate){
    const data=new Float32Array(length);
    return {numberOfChannels:ch,length,sampleRate,duration:length/sampleRate,getChannelData:()=>data};
  }
}
const fullFetcher=async url=>{const b=packagedBytes.get(url);if(!b)return {ok:false};return {ok:true,headers:{get:()=>String(b.length)},arrayBuffer:async()=>Uint8Array.from(b).buffer};};

// Default CarAudio() leaves approx synth OFF.
const recOnly=new CarAudio({...opts,bank:AUDIO_BANK,Context:FullMockContext,fetcher:fullFetcher});
eq(recOnly.context,null,'no audio context before consent');
eq(recOnly.status().approxSynthEnabled,false);
check(recOnly.status().reason.includes('Porsche 911 flat-six clips'));
check(await recOnly.enable());eq(recOnly.status().loaded,4);eq(recOnly.status().approxSynthLoaded,0);
for(const {pcm,before,entry} of pcmByPath.values()){
  const f=Math.round(entry.crossfade*sr);
  eq(pcm[pcm.length-1],before[f-1],'seamless loop seam '+entry.path);
  eq(pcm.slice(0,pcm.length-f),before.slice(0,pcm.length-f),'prefix untouched '+entry.path);
}
recOnly.setDriving(true);
recOnly.update({...steady,carId:'gt',weather:{rain:0}},.05);
eq(recOnly.voices.size,0,'unapproved gt car stays silent');
recOnly.update({...steady,carId:'apex',transmission:{rpm:1500,idleRpm:900,redline:8400},weather:{rain:0}},.05);
eq(recOnly.voices.size,0,'apex has no recorded clips and stays silent when synth disabled');
recOnly.update({...steady,carId:'porsche',transmission:{rpm:1500,idleRpm:850,redline:7600},weather:{rain:0}},.05);
eq(recOnly.voices.size,2,'porsche plays both recorded anchors at 1500 rpm');
recOnly.dispose();

// Opt-in approx synth stays silent for unapproved cars, silent inside recorded RPM,
// blends smoothly above 3019 RPM, and cleans up on pause/hide with one AudioContext.
const ctxBefore=MockContext.created;
const full=new CarAudio({...opts,bank:AUDIO_BANK,allowApproxSynth:true,Context:FullMockContext,fetcher:fullFetcher});
check(full.status().reason.includes('approx 6-cyl'));
eq(full.context,null,'no autoplay context');
check(await full.enable());
eq(MockContext.created,ctxBefore+1,'single AudioContext created');
eq(full.status().approxSynthLoaded,3);eq(full.status().genericEngineLoaded,16);
full.setDriving(true);
// Distinct original engines are audible at idle and load; no recording is implied.
const genBuffers=full.synthBuffers.size;
for(const id of ['apex','gt','sedan','suv']){
 const redline=id==='apex'?8400:7000,idle=id==='apex'?900:780;
 full.update({...steady,carId:id,transmission:{rpm:idle,idleRpm:idle,redline},weather:{rain:0}},.05);
 eq(full.voices.size,0);check(full.status().genericEngineActive&&full.status().genericEngineVoiceCount>=1);
 check([...full.synthVoices.keys()].every(k=>k.startsWith('generic-'+id+'-')),'car switch leaked generic voice');
 full.update({...steady,carId:id,transmission:{rpm:id==='apex'?6000:5400,idleRpm:idle,redline},weather:{rain:0}},.05);
 check(full.status().genericEngineVoiceCount>=1&&full.status().genericEngineVoiceCount<=2,'bounded generic active voices');
 eq(full.status().approxSynthActive,false);eq(full.synthBuffers.size,genBuffers,'no per-frame PCM allocation');
}
full.update({...steady,carId:'unknown',transmission:{rpm:1500},weather:{rain:0}},.05);
eq(full.voices.size,0);eq(full.synthVoices.size,0);eq(full.status().genericEngineActive,false);
// Apex uses its unique original synth profile with no recorded clips and no Strada 6S fallback.
full.update({...steady,carId:'apex',transmission:{rpm:1500,idleRpm:900,redline:8400},weather:{rain:0}},.05);
eq(full.voices.size,0);check(full.status().genericEngineActive&&full.synthVoices.size>=1);eq(full.status().approxSynthActive,false);
check([...full.synthVoices.keys()].every(k=>k.startsWith('generic-apex-')),'apex uses unique original synth voices');
// Porsche 911 uses the verified flat-six recordings inside anchor range and labeled approximation above.
full.update({...steady,carId:'porsche',transmission:{rpm:1500,idleRpm:850,redline:7600},weather:{rain:0}},.05);
eq(full.voices.size,2);eq(full.synthVoices.size,0);eq(full.status().approxSynthActive,false);eq(full.status().genericEngineActive,false);
full.update({...steady,carId:'porsche',transmission:{rpm:6000,idleRpm:850,redline:7600},weather:{rain:0}},.05);
check(full.synthVoices.size>=1&&full.status().approxSynthActive,'synth active at 6000 rpm for porsche');eq(full.status().genericEngineActive,false);
// Tire loop gating & click-free release tail.
full.update({...slip,carId:'porsche',transmission:{rpm:6000,idleRpm:850,redline:7600},weather:{rain:0}},.05);
const tyreV=full.voices.get(AUDIO_BANK.tyre.path);check(tyreV&&tyreV.source.loop,'tyre loop active on physical slip');
full.update({...steady,carId:'porsche',transmission:{rpm:6000,idleRpm:850,redline:7600},weather:{rain:0}},.05);
check(full.voices.has(AUDIO_BANK.tyre.path),'tyre kept through decay tail (click-free)');
eq(tyreV.gain.gain.value,0,'tyre ramped toward zero');
for(let i=0;i<10;i++){full.context.currentTime+=.05;full.update({...steady,carId:'porsche',transmission:{rpm:6000,idleRpm:850,redline:7600},weather:{rain:0}},.05);}
check(!full.voices.has(AUDIO_BANK.tyre.path)&&tyreV.source.stopped,'tyre released after decay tail');
// Pause/hide clear both recorded and synth voices; no extra AudioContext created.
full.setDriving(false);eq(full.voices.size,0);eq(full.synthVoices.size,0);eq(full.status().approxSynthActive,false);
full.setDriving(true);full.update({...steady,carId:'porsche',transmission:{rpm:6000,idleRpm:850,redline:7600},weather:{rain:1}},.05);
check(full.synthVoices.size>=1&&full.voices.has(AUDIO_BANK.rain.path),'rain preserved alongside engine');
full.setHidden(true);eq(full.voices.size,0);eq(full.synthVoices.size,0);eq(full.context.state,'suspended');
full.setHidden(false);check(full.status().needsGesture);
eq(MockContext.created,ctxBefore+1,'no extra AudioContext on pause/hide');
full.dispose();
// Original nonmusical effects remain available when every recording is missing.
const synthOnly=new CarAudio({...opts,bank:{engines:{},tyre:null,rain:null},allowApproxSynth:true,Context:FullMockContext,fetcher:async()=>{throw Error('recording requests are not needed');}});
check(synthOnly.status().available);eq(synthOnly.context,null);check(await synthOnly.enable());eq(synthOnly.status().loaded,0);eq(synthOnly.status().genericEngineLoaded,16);
synthOnly.setDriving(true);synthOnly.update({...steady,carId:'gt',transmission:{rpm:1000,idleRpm:780,redline:7000},weather:{rain:0}},.05);
check(synthOnly.status().genericEngineVoiceCount>0);synthOnly.disable();eq(synthOnly.status().genericEngineVoiceCount,0);eq(synthOnly.status().genericEngineActive,false);synthOnly.dispose();
// The first gesture may start the engine before packaged recordings finish loading.
// If a tab hides during that load, a new trusted gesture must resume its context.
prefs.set('coastline-drive-sound-v1','on');let releaseRecording;
const loadingEffects=new CarAudio({...opts,bank:{engines:{},rain:AUDIO_BANK.rain},allowApproxSynth:true,Context:FullMockContext,fetcher:(...args)=>new Promise(resolve=>{releaseRecording=()=>resolve(fullFetcher(...args));})});
const loadingRadio=new LocalRadio({audioFactory:()=>new FakeMedia(),urlAPI,FileType:File}),loadingUi=bindAudioControls(gestureDoc,loadingEffects,loadingRadio,{storage});
gesture('pointerup');const pendingLoading=loadingEffects.pending;await Promise.resolve();await Promise.resolve();check(loadingEffects.status().loading&&loadingEffects.status().enabled,'early synth while recording fetch');
loadingEffects.setDriving(true);loadingEffects.update({...steady,carId:'gt',weather:{rain:0}},.04);check(loadingEffects.status().genericEngineVoiceCount>0);
loadingEffects.setHidden(true);loadingEffects.setHidden(false);check(loadingEffects.status().needsGesture&&loadingEffects.status().loading);gesture('keydown');await Promise.resolve();await Promise.resolve();eq(loadingEffects.context.state,'running');check(typeof releaseRecording==='function');releaseRecording();check(await pendingLoading);eq(loadingEffects.status().loaded,1);
loadingUi.dispose();loadingEffects.dispose();loadingRadio.dispose();
console.log('PASS',assertions,'assertions; mock audio API plus packaged WAV/MP3 header/hash/crossfade and gated Strada 6S PCM checks; no audio played.');
