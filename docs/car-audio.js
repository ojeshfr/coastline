/**
 * Coastline sound runtime. Approved nonmusical recordings strictly verified by
 * SHA-256 before decoding. No third-party streams or bundled music.
 * Optional, separately gated approximate 6-cylinder engine SFX fallback lives
 * in ./engine-synth-fallback.js (MIT, Strada 6S) and is OFF by default unless
 * the caller passes {allowApproxSynth: true}; it never enters AUDIO_BANK and
 * never bypasses manifest verification. Radio uses only native file-picker
 * File objects + object URLs. Safe by default: no audio contexts, asset
 * requests or playback until the user explicitly enables sound or presses Play.
 */
import {AUDIO_BANK} from './audio-assets.js';
import {SYNTH_FALLBACK_META,SYNTH_ANCHORS,buildApproxSixCylBuffers,approxSynthWeights} from './engine-synth-fallback.js';
import {GENERIC_ENGINE_SFX_META,hasGenericEngine,buildGenericEngineBuffers,genericEngineWeights} from './generic-engine-sfx.js';
import {SNOW_ROLLING_ID,snowRollingTargets,buildSnowRollingBuffer} from './winter-road-sfx.js';
export {snowRollingTargets};
const cap=(v,a,b)=>Math.min(b,Math.max(a,v));
const num=(v,f=0)=>Number.isFinite(v)?v:f;
const unit=v=>cap(num(v),0,1);
const smooth=(lo,hi,n)=>{const t=cap((n-lo)/(hi-lo),0,1);return t*t*(3-2*t);};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const MAX_CLIPS=36,MAX_BYTES=8*1024*1024,MAX_TRACKS=24,MAX_TRACK_SIZE=512*1024*1024;
const FIRST_GAIN=.43,TYRE_GAIN=.15,WIND_GAIN=.09,RAIN_GAIN=.11;
const SAFE_ASSET=/^\.\/assets\/audio\/[a-z0-9][a-z0-9_\-]{0,95}\.(wav|mp3|ogg|opus|m4a)$/i;
const SAFE_LICENSE=new Set(['CC0-1.0','CC-BY-3.0','CC-BY-4.0','CC-BY-SA-3.0','CC-BY-SA-4.0','PD-self']);
const AUDIO_EXT=/\.(mp3|m4a|aac|wav|wave|aif|aiff|ogg|oga|opus|flac|caf|webm)$/i;
const validRPM=v=>Number.isFinite(v)&&v>=300&&v<=15000;
const validOptStr=v=>typeof v==='string'&&v.trim().length>0;
function validClip(clip,engine=false){
  if(!clip||typeof clip!=='object'||!SAFE_ASSET.test(clip.path||'')||
      !/^[a-f0-9]{64}$/i.test(clip.sha256||'')||!SAFE_LICENSE.has(clip.license)||
      !validOptStr(clip.author)||!validOptStr(clip.title)||
      typeof clip.source!=='string'||!/^https:\/\//.test(clip.source)||
      clip.recorded!==true||(engine&&!validRPM(clip.rpm)))return null;
  // Copy only defined fields; malformed loop points or incompatible crossfade
  // bounds are rejected rather than guessed or silently overridden.
  const start=Number.isFinite(clip.loopStart)?clip.loopStart:0,end=Number.isFinite(clip.loopEnd)?clip.loopEnd:null;
  const crossfade=clip.crossfade==null?0:clip.crossfade;
  if(!Number.isFinite(crossfade)||crossfade<0||crossfade>5)return null;
  if(start<0||(end!==null&&end<=start))return null;
  if(crossfade>0&&(end!==null||Math.abs(start-crossfade)>1e-6))return null;
  if(clip.licenseUrl!=null&&!(typeof clip.licenseUrl==='string'&&/^https:\/\//.test(clip.licenseUrl)))return null;
  const sourceStart=clip.sourceStart==null?null:clip.sourceStart;
  const sourceEnd=clip.sourceEnd==null?null:clip.sourceEnd;
  if(sourceStart!==null&&!(Number.isFinite(sourceStart)&&sourceStart>=0))return null;
  if(sourceEnd!==null&&!(Number.isFinite(sourceEnd)&&sourceStart!==null&&sourceEnd>sourceStart))return null;
  const rpmNote=validOptStr(clip.rpmNote)?clip.rpmNote.trim():null;
  return Object.freeze({path:clip.path,sha256:clip.sha256.toLowerCase(),license:clip.license,licenseUrl:clip.licenseUrl??null,
    author:clip.author,title:clip.title,source:clip.source,recorded:true,rpm:engine?clip.rpm:null,rpmNote,
    sourceStart,sourceEnd,loopStart:start,loopEnd:end,crossfade,trimGain:cap(num(clip.trimGain,1),0,1)});
}
/** Equal-power blend of the recording's head into its tail, in place. The last
 * sample becomes head[f-1], so looping back to sample f has no splice. Returns
 * the loop start in seconds. */
function blendLoopSeam(buffer,seconds){
  const f=Math.round(seconds*buffer.sampleRate),n=buffer.length;
  if(!(f>0&&n>2*f))throw Error('invalid crossfade');
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const data=buffer.getChannelData(ch);
    for(let i=0;i<f;i++){const t=(i+1)/f*Math.PI*.5;data[n-f+i]=data[n-f+i]*Math.cos(t)+data[i]*Math.sin(t);}
  }
  return f/buffer.sampleRate;
}
/** Trusted build-time manifest validation; not a public URL loader. */
export function validateAudioBank(bank=AUDIO_BANK){
  let count=0;const engines=Object.create(null),paths=new Map();
  const accept=(raw,engine=false)=>{
    if(count>=MAX_CLIPS)return null;
    const clip=validClip(raw,engine);if(!clip)return null;
    if(paths.has(clip.path)&&paths.get(clip.path)!==clip.sha256)return null;
    if(!paths.has(clip.path)){paths.set(clip.path,clip.sha256);count++;}
    return clip;
  };
  for(const id of ['default','gt','apex','sedan','suv','porsche']){
    if(!Array.isArray(bank?.engines?.[id]))continue;
    let list=bank.engines[id].slice(0,12).map(c=>accept(c,true)).filter(Boolean).sort((a,b)=>a.rpm-b.rpm);
    list=list.filter((c,i)=>i===0||c.rpm!==list[i-1].rpm);
    if(list.length)engines[id]=Object.freeze(list);
  }
  const tyre=accept(bank?.tyre),wind=accept(bank?.wind),rain=accept(bank?.rain);
  return Object.freeze({engines:Object.freeze(engines),tyre,wind,rain,count});
}
/**
 * Crossfade neighboring measured RPM anchors (equal power). The playback
 * rate is current physical RPM / recorded RPM. Extreme extrapolation fades
 * the voice out rather than manufacturing a missing high/low engine sound.
 */
export function engineWeights(anchors,rpm){
  if(!Array.isArray(anchors)||!anchors.length||!validRPM(rpm))return [];
  const out=[];const last=anchors.length-1;
  let a=anchors[0],b=null,t=0;
  if(rpm>=anchors[last].rpm)a=anchors[last];
  else if(rpm>anchors[0].rpm){
    for(let i=1;i<anchors.length;i++){if(rpm<=anchors[i].rpm){a=anchors[i-1];b=anchors[i];t=smooth(a.rpm,b.rpm,rpm);break;}}
  }
  function voice(c,weight){
    const ratio=rpm/c.rpm,coverage=smooth(.38,.64,ratio)*(1-smooth(1.48,2.12,ratio));
    if(weight*coverage>0)out.push({path:c.path,rate:cap(ratio,.64,1.48),weight:weight*coverage*num(c.trimGain,1)});
  }
  if(b){voice(a,Math.cos(t*Math.PI*.5));voice(b,Math.sin(t*Math.PI*.5));}else voice(a,1);
  return out;
}
// Original tire scrub. A rough contact patch excites two broad rubber
// resonances, with a quieter granular layer for asphalt and loose grit.
// No oscillator or pitched squeal. Render once on audio unlock.
export function buildTyreScrub(context){
  const rate=24000,n=rate*3,overlap=1440;
  const buffer=context.createBuffer(1,n,rate),out=buffer.getChannelData(0);
  let seed=0x54fa95a;
  const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1;};
  let low=0,mid=0,high=0,body=0,bodyPrev=0,rub=0,rubPrev=0,load=0,grains=0;
  for(let i=0;i<n+overlap;i++){
    const x=noise();
    low+=.036*(x-low);mid+=.21*(x-mid);high+=.54*(x-high);
    load+=.003*(noise()-load);
    grains=grains*.958+Math.max(0,noise()-.95);
    const b=1.903*body-.919*bodyPrev+.018*(mid-low);
    const r=1.777*rub-.825*rubPrev+.034*(high-mid);
    bodyPrev=body;body=b;rubPrev=rub;rub=r;
    const sample=.78*Math.tanh((b+1.28*r+.26*(mid-low)+(.19+grains)*(high-mid))*
      (1.07+cap(load*3.6,-.30,.30)));
    if(i<n)out[i]=sample;
    else{
      const j=i-n,t=j/overlap;
      out[j]=out[j]*Math.sqrt(t)+sample*Math.sqrt(1-t);
    }
  }
  return {buffer,start:0,end:buffer.duration};
}

/** Read actual state only; never mutate physics or fabricate RPM from speed. */
export function effectTargets({sim={},transmission={},input={},weather={},cameraMode='chase',carId='default',driving=false}={}){
  if(!driving)return Object.freeze({rpm:0,engine:0,tyre:0,wind:0,rain:0,tyreRate:1,windRate:1,rainRate:1});
  const speed=cap(num(sim.speed),0,125),rpm=validRPM(transmission.rpm)?transmission.rpm:0;
  const load=unit(input.gas)*(1-unit(input.brake));
  const isPorsche=carId==='porsche';
  const shift=cap(num(transmission.shiftTorqueMultiplier,1),isPorsche&&transmission.shifting===true?.58:.65,1);
  const rev=rpm?unit((rpm-num(transmission.idleRpm,800))/Math.max(1,num(transmission.redline,7000)-num(transmission.idleRpm,800))):0;
  const cabin=cameraMode==='cockpit'?1:0;
  // Shift cracks are separate transients. Keep engine RPM tied to telemetry.
  // Porsche uses a slightly wider idle-to-load dynamic curve and crisper PDK
  // torque-cut shift dip while staying bounded inside FIRST_GAIN.
  const engineCurve=isPorsche?(.22+.54*load+.24*Math.sqrt(rev)):(.28+.48*load+.24*Math.sqrt(rev));
  const engine=rpm?FIRST_GAIN*engineCurve*shift*(cabin?.84:1):0;
  const slip=Math.abs(num(sim.slipAngle)),rear=Math.abs(num(sim.rearSlip)),front=Math.abs(num(sim.frontSlip)),grip=unit(num(sim.rearGrip,1));
  const physicalSlip=(sim.driftActive||sim.freeRoam||sim._directSlip)&&(sim.drifting===true||slip>.12||rear>.18||front>.21);
  // Handbrake alone, pedal pressure or ordinary steering never makes tyres
  // squeal. Require moving contact and actual body/axle slide telemetry.
  const slide=physicalSlip?Math.max(smooth(.10,.39,slip),smooth(.18,.5,rear)*(.56+.44*(1-grip)),smooth(.21,.48,front)*.65):0;
  // The scrape follows lateral travel. Packed snow muffles the rough
  // upper band and leaves room for the existing rolling crunch.
  const snow=smooth(.04,.86,unit(weather.snow)),wet=unit(weather.rain);
  const scrub=smooth(.4,8,speed*Math.sin(Math.min(1,Math.max(slip,rear,front*.55))));
  const tyre=TYRE_GAIN*smooth(2.5,11,speed)*Math.sqrt(slide*scrub)*(cabin?.59:1)*(1-.38*snow-.12*wet);
  const tyreRate=(.81+.16*smooth(4,48,speed)+.16*scrub)*(1-.29*snow-.08*wet)*(cabin?.91:1);
  const wind=WIND_GAIN*smooth(6,72,speed)*(cabin?.52:1);
  const rain=RAIN_GAIN*smooth(.05,1,unit(weather.rain))*(cabin?.84:1);
  return Object.freeze({rpm,engine,tyre,wind,rain,tyreRate,windRate:.83+.26*smooth(6,62,speed),rainRate:1});
}
const digestHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const disconnect=n=>{try{n?.disconnect?.();}catch{}};
const stop=n=>{try{n?.stop?.();}catch{}};
const param=(p,v,now,tc=.045)=>{
  if(!p)return;
  if(typeof p.setTargetAtTime==='function')p.setTargetAtTime(v,now,tc);
  else p.value=v;
};
const gainInstant=(p,v,time)=>{try{p.cancelScheduledValues?.(time);p.setValueAtTime?p.setValueAtTime(v,time):p.value=v;}catch{p.value=v;}};

/**
 * Playing existing local sound-effect assets via AudioBufferSourceNode.
 * Dependencies can be injected in Node QA; production defaults native APIs.
 */
/** Combined recorded-anchor coverage in [0, 1] ignoring clip trimGain. */
export function recordedEngineCoverage(anchors,rpm){
  if(!Array.isArray(anchors)||!anchors.length||!validRPM(rpm))return 0;
  const last=anchors.length-1;
  let a=anchors[0],b=null,t=0;
  if(rpm>=anchors[last].rpm)a=anchors[last];
  else if(rpm>anchors[0].rpm){
    for(let i=1;i<anchors.length;i++){if(rpm<=anchors[i].rpm){a=anchors[i-1];b=anchors[i];t=smooth(a.rpm,b.rpm,rpm);break;}}
  }
  const cov=c=>{const ratio=rpm/c.rpm;return smooth(.38,.64,ratio)*(1-smooth(1.48,2.12,ratio));};
  // A fully covered recording is sufficient: tiny overlap dips must not add a synthetic voice.
  if(b)return cap(Math.max(cov(a),cov(b),Math.hypot(Math.cos(t*Math.PI*.5)*cov(a),Math.sin(t*Math.PI*.5)*cov(b))),0,1);
  return cap(cov(a),0,1);
}
import {makePop} from './afterfire.js';

// Bank firing frequencies follow the fictional garage profiles. Intake
// resonances are sound design values, not measured production engines.
const timbres=Object.freeze({
  apex:   {cyl:10,body:540,open:6800,edge:1.15,tail:.86},
  gt:     {cyl:8, body:180,open:4200,edge:.86,tail:1.21},
  porsche:{cyl:6, body:305,open:5600,edge:1.02,tail:1.04},
  sedan:  {cyl:6, body:235,open:4300,edge:.96,tail:.92},
  suv:    {cyl:4, body:146,open:3250,edge:.81,tail:1.07}
});
export function engineTone(id,tx={},input={},cabin=false){
  const p=own(timbres,id)?timbres[id]:timbres.sedan;
  const rpm=cap(num(tx.rpm),0,12000),rev=unit(rpm/Math.max(1,num(tx.redline,7000)));
  const cut=tx.shifting?unit(num(tx.shiftTorqueMultiplier,.6)):1;
  const load=unit(input.gas)*(1-unit(input.brake))*cut*cut;
  const fire=rpm*p.cyl/120;
  // Open throttle exposes the upper harmonics. Keep the firing order
  // audible on overrun and take the sharpest edge off inside the cabin.
  return {fire,body:p.body*.76+fire*.91,boost:.45+2.8*load+.65*rev,
    cutoff:Math.max(2.25*fire,(780+p.open*(.14*rev+(.44+.41*rev)*load))*(cabin?.58:1))};
}
export class CarAudio {
  constructor({bank=AUDIO_BANK,fetcher=globalThis.fetch?.bind(globalThis),Context=globalThis.AudioContext||globalThis.webkitAudioContext,
      subtle=globalThis.crypto?.subtle,baseURL=import.meta.url,allowApproxSynth=false,onChange=()=>{}}={}){
    this.bank=validateAudioBank(bank);this.fetcher=fetcher;this.Context=Context;this.subtle=subtle;this.baseURL=baseURL;this.onChange=onChange;
    this.allowApproxSynth=allowApproxSynth===true;
    this.tone=null;this.popVolume=1;this.popBuffers=Object.create(null);this.pops=new Set();this.popCount=0;
    this.context=null;this.master=null;this.buffers=new Map();this.voices=new Map();this.synthBuffers=new Map();this.synthVoices=new Map();this.scrubBuffer=null;this.snowBuffer=null;this.snowVoices=new Map();
    this.failed=new Set();this.pendingClips=new Set();this.volume=.56;this.approxSynthActive=false;this.genericEngineActive=false;this.genericEngineVoiceCount=0;
    this.enabled=false;this.driving=false;this.hidden=false;this.loading=false;this.disposed=false;this.epoch=0;this.carId='default';this.frame=0;
    this.reason=this._idleReason();
  }
  _idleReason(){
    if(this.allowApproxSynth)return 'Original synthesized engines, approx 6-cyl SFX, and available licensed recordings';
    if(!this.bank.count)return 'No verified recordings packaged';
    if(this.bank.rain&&this.bank.count===1)return 'Rain recording only · heard while driving in rain';
    if(this.bank.engines?.porsche?.length){
      return this.allowApproxSynth
        ?'Porsche 911 flat-six clips + approx 6-cyl high-RPM SFX, tyre & rain'
        :'Porsche 911 flat-six clips (low/mid RPM), tyre & rain';
    }
    return 'Enable recorded effects';
  }
  status(){return Object.freeze({available:this.bank.count>0||this.allowApproxSynth,enabled:this.enabled,loading:this.loading,driving:this.driving,
    hidden:this.hidden,loaded:this.buffers.size,failed:this.failed.size,volume:this.volume,popVolume:this.popVolume,
    approxSynthEnabled:this.allowApproxSynth,approxSynthLoaded:SYNTH_ANCHORS.filter(a=>this.synthBuffers.has(a.id)).length,approxSynthActive:this.approxSynthActive,
    genericEngineLoaded:[...this.synthBuffers.keys()].filter(k=>k.startsWith('generic-')).length,genericEngineActive:this.genericEngineActive,genericEngineVoiceCount:this.genericEngineVoiceCount,genericEngineDescription:this.allowApproxSynth?GENERIC_ENGINE_SFX_META.description:null,
    approxSynthLicense:this.allowApproxSynth?SYNTH_FALLBACK_META.license:null,
    needsGesture:!!this.enabled&&this.context?.state!=='running',reason:this.reason});}
  _notify(){try{this.onChange(this.status());}catch{}}
  async enable(){
    if(this.disposed)return false;
    if(!this.bank.count&&!this.allowApproxSynth){this.reason='No verified recordings packaged';this._notify();return false;}
    if(this.loading)return this.pending;
    if(!this.Context||(!this.allowApproxSynth&&(!this.fetcher||!this.subtle?.digest))){this.reason='Sound effects unavailable in this browser';this._notify();return false;}
    try{
      if(!this.context){this.context=new this.Context({latencyHint:'interactive'});this.master=this.context.createGain();
        gainInstant(this.master.gain,0,this.context.currentTime);this.master.connect(this.context.destination);}
      // Resume invoked synchronously from the explicit enable/resume gesture.
      const resume=this.context.state==='running'?Promise.resolve():this.context.resume();
      this.loading=true;const token=++this.epoch;this.reason='Loading sound effects…';this._notify();
      this.abort=new AbortController();
      this.pending=(async()=>{
        try{
          await resume;
          if(this.disposed||token!==this.epoch)return false;
          const clips=new Map();
          for(const list of Object.values(this.bank.engines))for(const c of list)clips.set(c.path,c);
          if(this.allowApproxSynth&&this.bank.tyre&&!this.scrubBuffer&&typeof this.context.createBuffer==='function'){
            this.scrubBuffer=buildTyreScrub(this.context);
          }
          for(const c of [this.scrubBuffer?null:this.bank.tyre,this.bank.wind,this.bank.rain])if(c)clips.set(c.path,c);
          // Small serial groups avoid unbounded parallel decode/memory pressure.
          const pile=this.fetcher&&this.subtle?.digest?Array.from(clips.values()).filter(c=>!this.buffers.has(c.path)):[];
          this.pendingClips=new Set(pile.map(c=>c.path));
          if(this.allowApproxSynth&&this.context.state==='running'&&typeof this.context.createBuffer==='function'){
            if(![...this.synthBuffers.keys()].some(k=>k.startsWith('generic-'))){try{for(const [id,clip] of buildGenericEngineBuffers(this.context))this.synthBuffers.set(id,clip);}catch{}}
            if(!SYNTH_ANCHORS.some(a=>this.synthBuffers.has(a.id))){try{for(const [id,clip] of buildApproxSixCylBuffers(this.context))this.synthBuffers.set(id,clip);}catch{}}
            // Start original engine effects for cars without packaged engine
            // recordings after the browser unlocks audio, while cars with
            // packaged recordings wait until their clip attempts settle.
            if(this.synthBuffers.size){this.enabled=true;this.reason=pile.length?'Synthesized engine effects ready; loading recordings':'Original synthesized engines ready';this._syncMaster();this._notify();}
          }
          for(let i=0;i<pile.length;i+=3){
            if(this.disposed||token!==this.epoch)return false;
            await Promise.all(pile.slice(i,i+3).map(c=>this._load(c,token,this.abort.signal)));
          }
          if(this.disposed||token!==this.epoch)return false;
          this.enabled=(this.buffers.size>0||this.synthBuffers.size>0)&&this.context.state==='running';
          this.reason=this.enabled?(this.synthBuffers.size>0?'Original synthesized engines ready'+(this.buffers.size?'; licensed recordings available':'; recordings unavailable'):(this.failed.size?'Some recordings unavailable':'Recorded effects ready')):
            this.buffers.size||this.synthBuffers.size?'Tap Enable sound to unlock audio':'No sound effect could be prepared';
          this._syncMaster();
          return this.enabled;
        }catch{
          if(!this.disposed&&token===this.epoch){this.enabled=false;this._stopVoices();this._syncMaster();this.reason='Tap Enable sound to retry';}return false;
        }finally{
          if(token===this.epoch&&!this.disposed){this.pendingClips.clear();this.loading=false;this.pending=null;this.abort=null;this._notify();}
        }
      })();
      return await this.pending;
    }catch{
      this.loading=false;this.enabled=false;this.reason='Recorded effects unavailable';this._notify();return false;
    }
  }
  async _load(clip,token,signal){
    try{
      const url=new URL(clip.path,this.baseURL),base=new URL(this.baseURL);
      if(url.origin!==base.origin||!['http:','https:','file:'].includes(url.protocol))throw Error('nonlocal recording');
      // Path is validated and tied to the module's directory. Cross-origin
      // redirects forbidden; only bundled recording bytes leave this loader.
      const response=await this.fetcher(url.href,{mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'force-cache',signal});
      if(!response?.ok)throw Error('recording unavailable');
      const bytesDeclared=Number(response.headers?.get?.('content-length'));if(bytesDeclared>MAX_BYTES)throw Error('too large');
      const bytes=await response.arrayBuffer();if(bytes.byteLength<44||bytes.byteLength>MAX_BYTES)throw Error('invalid size');
      if(digestHex(await this.subtle.digest('SHA-256',bytes))!==clip.sha256)throw Error('checksum mismatch');
      if(this.disposed||token!==this.epoch)return;
      const b=await this.context.decodeAudioData(bytes.slice(0));
      const end=clip.loopEnd??b.duration;
      if(!Number.isFinite(b.duration)||b.duration<=0||b.duration>90||end>b.duration+.002||end-clip.loopStart<.16)throw Error('invalid loop');
      if(clip.crossfade>0&&(clip.loopEnd!==null||Math.abs(clip.loopStart-clip.crossfade)>1e-6||b.duration<=2*clip.crossfade))throw Error('invalid crossfade');
      if(this.disposed||token!==this.epoch)return;
      // Crossfaded loops require loopStart === crossfade and loopEnd === null.
      const start=clip.crossfade?blendLoopSeam(b,clip.crossfade):clip.loopStart;
      this.buffers.set(clip.path,{clip,buffer:b,start,end:Math.min(end,b.duration)});this.failed.delete(clip.path);
    }catch{
      if(!this.disposed&&token===this.epoch)this.failed.add(clip.path);
    }finally{
      if(!this.disposed&&token===this.epoch)this.pendingClips.delete(clip.path);
    }
  }
  setPopVolume(value){this.popVolume=unit(value);return this.popVolume;}
  setVolume(value){this.volume=unit(value);this._syncMaster();return this.volume;}
  _syncMaster(){
    if(!this.master||!this.context)return;
    const v=this.enabled&&this.driving&&!this.hidden?this.volume*.84:0;
    param(this.master.gain,v,this.context.currentTime,.04);
  }
  setDriving(active){
    const next=!!active;if(next===this.driving)return;
    this.driving=next;if(!next)this._stopVoices();this._syncMaster();
  }
  setHidden(hidden){
    const next=!!hidden;if(next===this.hidden)return;
    this.hidden=next;if(next){this._stopVoices();this._syncMaster();try{Promise.resolve(this.context?.suspend?.()).catch(()=>{});}catch{}}
    else if(this.enabled){this.reason=this.context?.state==='running'?(this.synthBuffers.size?'Engine sound ready':'Recorded effects ready'):'Tap Resume sound to unlock audio';this._notify();}
  }
  /** Call directly from a trusted resume / Drive button; no autoplay retry loop. */
  async resumeFromGesture(){
    if(!this.enabled||this.disposed||this.hidden)return false;
    try{if(this.context?.state!=='running')await this.context?.resume();this._syncMaster();this._notify();return this.context?.state==='running';}
    catch{this.reason='Tap Enable sound to unlock audio';this._notify();return false;}
  }
  disable(){
    this.epoch++;this.abort?.abort();this.abort=null;this.loading=false;this.pending=null;this.pendingClips.clear();this.enabled=false;
    this._stopVoices();this._syncMaster();this.reason=this.bank.count||this.allowApproxSynth?'Sound effects muted':'No verified recordings packaged';this._notify();
  }
  _tone(id,tx,input,cabin,now){
    const ctx=this.context;
    if(!ctx.createBiquadFilter)return;
    const t=engineTone(id,tx,input,cabin);
    if(!this.tone){
      const body=ctx.createBiquadFilter(),air=ctx.createBiquadFilter();
      body.type='peaking';body.Q.value=.89;air.type='lowpass';air.Q.value=-3;
      body.frequency.value=t.body;body.gain.value=t.boost;air.frequency.value=t.cutoff;
      body.connect(air);air.connect(this.master);this.tone={body,air};
    }
    const {body,air}=this.tone;
    param(body.frequency,t.body,now,.028);param(body.gain,t.boost,now,.032);
    param(air.frequency,t.cutoff,now,tx?.shifting?.014:.041);
  }
  pop(strength,cabin=false){
    const ctx=this.context;
    if(!this.enabled||this.disposed||!this.driving||this.hidden||!this.master||
       !this.volume||this.popVolume===0||ctx?.state!=='running'||!strength||this.pops.size>=3)return;
    const variant=(strength>.68?2:0)+(this.popCount%2);
    let source,gain;
    try{
      source=ctx.createBufferSource();gain=ctx.createGain();
      const id=own(timbres,this.carId)?this.carId:'sedan',p=timbres[id],key=id+variant;
      source.buffer=this.popBuffers[key]??=makePop(ctx,variant,p.tail);
      source.playbackRate.value=p.edge*(.97+.06*unit(strength));
      gainInstant(gain.gain,unit(strength)*(this.popVolume??1)*(cabin?.34:.59),ctx.currentTime);
      const voice={source,gain};
      source.connect(gain);gain.connect(this.master);
      source.onended=()=>{this.pops.delete(voice);disconnect(source);disconnect(gain);};
      source.start();this.pops.add(voice);this.popCount++;
    }catch{disconnect(source);disconnect(gain);}
  }
  _stopVoices(){
    for(const v of this.pops){stop(v.source);disconnect(v.source);disconnect(v.gain);}
    this.pops.clear();
    const now=this.context?.currentTime||0;
    for(const map of [this.voices,this.synthVoices,this.snowVoices]){
      for(const v of map.values()){gainInstant(v.gain.gain,0,now);stop(v.source);disconnect(v.source);disconnect(v.gain);}
      map.clear();
    }
    this.approxSynthActive=false;this.genericEngineActive=false;this.genericEngineVoiceCount=0;
  }
  _startLoopVoice(map,key,decoded,engine=false){
    if(!decoded)return null;
    if(map.has(key))return map.get(key);
    const ctx=this.context;let source=null,gain=null;
    try{
      source=ctx.createBufferSource();gain=ctx.createGain();source.buffer=decoded.buffer;source.loop=true;
      source.loopStart=decoded.start;source.loopEnd=decoded.end;gainInstant(gain.gain,0,ctx.currentTime);
      source.connect(gain);gain.connect(engine&&this.tone?this.tone.body:this.master);source.start(ctx.currentTime,decoded.start);
      const voice={source,gain,silentSince:null};map.set(key,voice);return voice;
    }catch{stop(source);disconnect(source);disconnect(gain);return null;}
  }
  _voice(c){
    if(this.scrubBuffer&&c===this.bank.tyre)return this._startLoopVoice(this.voices,c.path,this.scrubBuffer);
    return c?this._startLoopVoice(this.voices,c.path,this.buffers.get(c.path),validRPM(c.rpm)):null;}
  _synthVoice(id){return this._startLoopVoice(this.synthVoices,id,this.synthBuffers.get(id),true);}
  _releaseVoiceMap(map,key,v,level,rate,now,tc=.045){
    if(!v)return;
    param(v.gain.gain,level,now,tc);if(Number.isFinite(rate))param(v.source.playbackRate,rate,now,.025);
    // Keep the smooth crossfade/release tail (~6.5 time constants for tyre)
    // before stopping inactive sources so loop gates stay click-free.
    if(level>.0001)v.silentSince=null;else{v.silentSince??=now;if(now-v.silentSince>.36){stop(v.source);disconnect(v.source);disconnect(v.gain);map.delete(key);}}
  }
  _voiceLevel(path,v,level,rate,now,tc=.045){this._releaseVoiceMap(this.voices,path,v,level,rate,now,tc);}
  update(state={},dt=1/60){
    if(this.disposed||!this.context||!this.enabled||!this.driving||this.hidden||this.context.state!=='running')return;
    this.frame+=cap(num(dt,1/60),0,.12);const id=own(this.bank.engines,state.carId)||(this.allowApproxSynth&&hasGenericEngine(state.carId))?state.carId:'default';
    if(id!==this.carId){this.carId=id;this._stopVoices();this.frame=.05;}
    if(this.frame<.033&&(this.voices.size||this.synthVoices.size||this.snowVoices.size))return;this.frame=0;
    this._syncMaster();const now=this.context.currentTime;
    const requested=this.bank.engines[id]||[];
    const enginePending=requested.length>0&&requested.some(c=>!this.buffers.has(c.path)&&this.pendingClips.has(c.path));
    const anchors=enginePending?[]:requested.filter(c=>this.buffers.has(c.path));
    const effects=effectTargets({...state,driving:true});
    this._tone(id,state.transmission,state.input,state.cameraMode==='cockpit',now);
    const weights=engineWeights(anchors,effects.rpm),byPath=new Map(weights.map(v=>[v.path,v]));
    for(const c of requested){
      const w=byPath.get(c.path);let v=this.voices.get(c.path);
      const isNew=!v&&!!(w&&effects.engine>0&&this.buffers.has(c.path));
      if(isNew)v=this._voice(c);
      this._voiceLevel(c.path,v,w?effects.engine*w.weight:0,w?.rate,now,isNew?.085:.045);
    }
    // Original fictional engines use bounded baked loops. Recorded flat-six
    // remains authoritative inside its verified RPM anchors; wait for all
    // requested engine clip attempts to settle before falling back.
    const flatSix=!enginePending&&this.allowApproxSynth&&SYNTH_FALLBACK_META.allowedCars.includes(id);
    const generic=!enginePending&&this.allowApproxSynth&&hasGenericEngine(id)&&anchors.length===0;
    const sWeights=effects.engine>0?(generic?genericEngineWeights(id,effects.rpm):flatSix?approxSynthWeights(effects.rpm,SYNTH_ANCHORS,recordedEngineCoverage(anchors,effects.rpm)):[]):[];
    const byId=new Map(sWeights.filter(w=>this.synthBuffers.has(w.id)).map(w=>[w.id,w]));
    this.approxSynthActive=false;this.genericEngineActive=false;this.genericEngineVoiceCount=0;
    for(const [key,w] of byId){
      const level=effects.engine*w.weight;
      if(level<=.0001)continue;const v=this.synthVoices.get(key)||this._synthVoice(key);
      if(!v)continue;this._releaseVoiceMap(this.synthVoices,key,v,level,w.rate,now,.045);
      if(generic){this.genericEngineActive=true;this.genericEngineVoiceCount++;}else if(flatSix)this.approxSynthActive=true;
    }
    for(const [key,v] of this.synthVoices)if(!byId.has(key)||effects.engine*byId.get(key).weight<=.0001)this._releaseVoiceMap(this.synthVoices,key,v,0,undefined,now,.045);
    for(const [name,c] of [['tyre',this.bank.tyre],['wind',this.bank.wind],['rain',this.bank.rain]]){
      if(!c)continue;const level=effects[name]*c.trimGain;let v=this.voices.get(c.path);
      if(level>.0001)v=v||this._voice(c);
      this._voiceLevel(c.path,v,level,effects[name+'Rate'],now,.055);
    }
    const snowTarget=this.allowApproxSynth?snowRollingTargets({...state,driving:true}):null;
    const snowLevel=snowTarget?snowTarget.level:0;
    let snowVoice=this.snowVoices.get(SNOW_ROLLING_ID)||null;
    if(snowLevel>.0001){
      if(!this.snowBuffer&&typeof this.context.createBuffer==='function'){try{this.snowBuffer=buildSnowRollingBuffer(this.context);}catch{}}
      const isNew=!snowVoice&&!!this.snowBuffer;
      if(isNew)snowVoice=this._startLoopVoice(this.snowVoices,SNOW_ROLLING_ID,this.snowBuffer);
      this._releaseVoiceMap(this.snowVoices,SNOW_ROLLING_ID,snowVoice,snowLevel,snowTarget.rate,now,isNew?.085:.055);
    }else if(snowVoice){
      this._releaseVoiceMap(this.snowVoices,SNOW_ROLLING_ID,snowVoice,0,undefined,now,.055);
    }
  }
  dispose(){
    if(this.disposed)return;this.disable();this.disposed=true;this.epoch++;this.buffers.clear();this.synthBuffers.clear();this.snowBuffer=null;this.scrubBuffer=null;this.failed.clear();disconnect(this.tone?.body);disconnect(this.tone?.air);this.tone=null;disconnect(this.master);
    try{Promise.resolve(this.context?.close?.()).catch(()=>{});}catch{}this.master=null;this.context=null;
  }
}

/** Browser-native, local-only media player. Never accepts remote URLs,
 * playlist documents, search results, embedded artist recordings, or upload. */
export class LocalRadio {
  constructor({audioFactory=()=>new Audio(),urlAPI=globalThis.URL,FileType=globalThis.File,onChange=()=>{}}={}){
    this.urlAPI=urlAPI;this.FileType=FileType;this.onChange=onChange;this.files=[];this.index=-1;this.objectURL=null;
    this.volume=.28;this.wantPlay=false;this.visible=true;this.blocked=false;this.disposed=false;this.token=0;this.reason='Choose local audio files';
    try{this.media=audioFactory();this.media.preload='metadata';this.media.autoplay=false;this.media.loop=false;this.media.muted=true;try{this.media.volume=this.volume;}catch{}
      this._ended=()=>{if(this.wantPlay&&this.visible&&!this.blocked){if(this.index<this.files.length-1)this.next({play:true});else{this.wantPlay=false;this.reason='Playlist ended';this._notify();}}};
      this._error=()=>{if(this.objectURL&&this.media?.error&&(this.media.currentSrc===this.objectURL||this.media.src===this.objectURL)){this.wantPlay=false;this.reason='This file cannot be played by this browser';this._notify();}};
      this.media.addEventListener?.('ended',this._ended);this.media.addEventListener?.('error',this._error);
    }catch{this.media=null;this.reason='Local radio unavailable';}
  }
  status(){return Object.freeze({available:!!this.media,total:this.files.length,index:this.index,
    name:this.files[this.index]?.name||'',playing:!!this.media&&!this.media.paused&&!this.media.ended,
    wanted:this.wantPlay,volume:this.volume,blocked:this.blocked||!this.visible,reason:this.reason});}
  _notify(){try{this.onChange(this.status());}catch{}}
  _valid(file){return !!this.FileType&&file instanceof this.FileType&&file.size>0&&file.size<=MAX_TRACK_SIZE&&AUDIO_EXT.test(file.name||'')&&
    (!file.type||file.type.startsWith('audio/')||file.type==='video/webm'||file.type==='application/octet-stream');}
  _release(){
    this.token++;try{this.media?.pause();}catch{}
    if(this.media){try{this.media.removeAttribute('src');this.media.load?.();this.media.muted=true;}catch{}}
    if(this.objectURL){try{this.urlAPI.revokeObjectURL(this.objectURL);}catch{}this.objectURL=null;}
  }
  setFiles(fileList){
    if(this.disposed||!this.media)return 0;
    const accepted=Array.from(fileList||[]).filter(f=>this._valid(f)).slice(0,MAX_TRACKS);
    if(!accepted.length){this.reason='Choose a supported local audio file';this._notify();return 0;}
    this._release();this.files=accepted;this.index=-1;this.wantPlay=false;this._open(0);return accepted.length;
  }
  _open(index){
    if(this.disposed||!this.files.length||!this.media)return false;
    this._release();const file=this.files[index];if(!this._valid(file))return false;
    try{
      const url=this.urlAPI.createObjectURL(file);if(typeof url!=='string'||!url.startsWith('blob:'))throw Error('Not an object URL');
      this.objectURL=url;this.index=index;this.media.src=url;this.media.preload='metadata';this.media.muted=true;
      this.reason='Ready · press Play';this._notify();return true;
    }catch{this.reason='This browser cannot open the local file';this._notify();return false;}
  }
  setVolume(v){this.volume=unit(v);if(this.media){try{this.media.volume=this.volume;this.media.muted=this.volume===0||!this.wantPlay||!this.visible||this.blocked;}catch{}}this._notify();return this.volume;}
  async play(){
    if(this.disposed||!this.media||!this.objectURL||!this.visible||this.blocked){this._notify();return false;}
    if(this.wantPlay&&!this.media.paused&&!this.media.ended)return true;
    this.wantPlay=true;const token=++this.token;
    try{
      if(this.media.ended)this.media.currentTime=0;
      this.media.muted=this.volume===0;try{this.media.volume=this.volume;}catch{}
      // Invoke play before awaiting, so Safari's user gesture is retained.
      await this.media.play();
      if(this.disposed||token!==this.token||!this.wantPlay||!this.visible||this.blocked){
        if(!this.wantPlay||!this.visible||this.blocked)this.media.pause();return false;}
      this.reason='Playing from your device';this._notify();return true;
    }catch{
      if(token===this.token&&!this.disposed){this.wantPlay=false;this.media.muted=true;this.reason='Tap Play to start audio';this._notify();}
      return false;
    }
  }
  pause({remember=false}={}){
    this.token++;if(!remember)this.wantPlay=false;
    if(this.media){try{this.media.pause();this.media.muted=true;}catch{}}
    this.reason=this.objectURL?'Paused':'Choose local audio files';this._notify();
  }
  /** Called by explicit Play action in Settings; can preview while stopped. */
  async preview(){this.blocked=false;return this.play();}
  /** Pause on menu opening; resume only previously user-requested playback. */
  setBlocked(value,{resume=false}={}){
    const next=!!value;if(next===this.blocked&&!resume)return;
    this.blocked=next;if(next)this.pause({remember:true});else if(resume&&this.wantPlay&&this.visible)this.play();
    else this._notify();
  }
  setVisible(visible){
    const next=!!visible;if(next===this.visible)return;
    this.visible=next;
    // Never surprise the user by automatically restarting after tab hiding.
    if(!next)this.pause();else this._notify();
  }
  next({play=this.wantPlay}={}){
    if(!this.files.length)return false;const index=(this.index+1)%this.files.length;this.wantPlay=false;
    if(!this._open(index))return false;if(play&&!this.blocked&&this.visible)this.play();return true;
  }
  previous({play=this.wantPlay}={}){
    if(!this.files.length)return false;const index=(this.index+this.files.length-1)%this.files.length;this.wantPlay=false;
    if(!this._open(index))return false;if(play&&!this.blocked&&this.visible)this.play();return true;
  }
  clear(){this.wantPlay=false;this._release();this.files=[];this.index=-1;this.reason='Choose local audio files';this._notify();}
  dispose(){if(this.disposed)return;this.clear();this.disposed=true;this.media?.removeEventListener?.('ended',this._ended);this.media?.removeEventListener?.('error',this._error);this.media=null;}
}
