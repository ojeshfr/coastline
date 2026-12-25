import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {AUDIO_BANK} from './docs/audio-assets.js';
import {CarAudio,LocalRadio,engineWeights,effectTargets,validateAudioBank} from './docs/car-audio.js';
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
const ids=['driveAudioToggle','driveAudioStatus','driveAudioVolume','localRadioFiles','localRadioName','localRadioStatus','localRadioPlay','localRadioPrev','localRadioNext','localRadioClear','localRadioVolume'];
const els=Object.fromEntries(ids.map(x=>[x,new El()]));const doc={getElementById:id=>els[id]};
const uiEffects=new CarAudio({...opts,bank:emptyBank}),uiMedia=new FakeMedia(),uiRadio=new LocalRadio({audioFactory:()=>uiMedia,urlAPI,FileType:File});
const ui=bindAudioControls(doc,uiEffects,uiRadio);
check(els.driveAudioToggle.disabled);check(els.driveAudioStatus.textContent.includes('No verified'));check(els.localRadioPlay.disabled);
els.localRadioFiles.files=files;els.localRadioFiles.dispatch('change');check(!els.localRadioPlay.disabled);check(els.localRadioName.textContent.includes('track-a.mp3'));eq(uiMedia.playCalls,0);
els.localRadioPlay.dispatch('click');await Promise.resolve();await Promise.resolve();eq(els.localRadioPlay.textContent,'Pause');
els.localRadioClear.dispatch('click');check(els.localRadioPlay.disabled);eq(els.localRadioName.textContent,'No files selected');
ui.dispose();check(Object.values(els).every(el=>el.map.size===0));uiEffects.dispose();uiRadio.dispose();

// The packaged bank: real file bytes against the manifest. Reads MP3
// (MPEG-1 Layer III) headers only; nothing is decoded or played.
const packaged=validateAudioBank(AUDIO_BANK);
eq(packaged.count,1);check(packaged.rain&&!packaged.tyre&&!packaged.wind&&!Object.keys(packaged.engines).length,'rain only');
const raw=AUDIO_BANK.rain,bytes=readFileSync(new URL('./docs/'+raw.path.slice(2),import.meta.url));
eq(createHash('sha256').update(bytes).digest('hex'),raw.sha256);eq(bytes.length,raw.bytes);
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
console.log('measured',{bytes:bytes.length,channels,sampleRate,bitrateKbps:mp3.bitrateKbps,duration});
eq(channels,raw.channels);eq(sampleRate,raw.sampleRate);check(Math.abs(duration-raw.duration)<.25,'measured CBR duration');
check(duration<=90&&raw.crossfade===raw.loopStart&&raw.loopEnd===null);

// Seam blend on a mock PCM buffer, loaded through the runtime with the real bytes.
const sr=100,pcm=Float32Array.from({length:1000},(_,i)=>Math.sin(i*.07)+i/1000),before=pcm.slice();
class SeamContext extends MockContext{decodeAudioData(){return Promise.resolve({duration:10,length:1000,sampleRate:sr,numberOfChannels:1,getChannelData:()=>pcm});}}
const rainOnly=new CarAudio({...opts,bank:AUDIO_BANK,Context:SeamContext,fetcher:async()=>({ok:true,headers:{get:()=>String(bytes.length)},arrayBuffer:async()=>Uint8Array.from(bytes).buffer})});
check(rainOnly.status().reason.startsWith('Rain recording only'));eq(rainOnly.context,null,'no audio context before consent');
check(await rainOnly.enable());eq(rainOnly.status().loaded,1);
const loop=rainOnly.buffers.get(raw.path),f=raw.crossfade*sr;eq([loop.start,loop.end],[raw.crossfade,10]);
eq(pcm[pcm.length-1],before[f-1],'last sample leads straight into the loop start');
check(Math.abs(pcm[1000-f]-before[1000-f])<.02,'blend begins at the original tail');
eq(pcm.slice(0,1000-f),before.slice(0,1000-f),'audio before the blend untouched');
rainOnly.setDriving(true);rainOnly.update({...steady,weather:{rain:0}},.04);eq(rainOnly.voices.size,0,'dry weather is silent');
rainOnly.update({...steady,weather:{rain:1}},.04);eq(rainOnly.voices.size,1);
rainOnly.setHidden(true);eq(rainOnly.voices.size,0);eq(rainOnly.context.state,'suspended');rainOnly.dispose();
console.log('PASS',assertions,'assertions; mock audio API plus packaged file header/hash checks; no audio decoded or played.');
