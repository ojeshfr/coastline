import assert from 'node:assert/strict';
import {CarAudio,engineTone} from './docs/car-audio.js';
import {Exhaust,makePop} from './docs/afterfire.js';
import {GENERIC_ENGINE_PROFILES} from './docs/generic-engine-sfx.js';
const bank={...GENERIC_ENGINE_PROFILES,porsche:{cylinders:6,redline:7400}};
const profiles=[];
for(const [id,p] of Object.entries(bank)){
 const tx={rpm:3000,redline:p.redline};
 const closed=engineTone(id,tx,{gas:0}),open=engineTone(id,tx,{gas:1});
 const cut=engineTone(id,{...tx,shifting:true,shiftTorqueMultiplier:.62},{gas:1});
 const cabin=engineTone(id,tx,{gas:1},true);
 assert.equal(open.fire,p.cylinders*25);
 assert.ok(open.cutoff>cut.cutoff&&cut.cutoff>closed.cutoff);
 assert.ok(cabin.cutoff<open.cutoff&&open.boost>closed.boost);
 assert.equal(engineTone(id,{...tx,rpm:6000},{gas:1}).fire,open.fire*2);
 profiles.push([id,open.fire,Math.round(open.cutoff),Math.round(cabin.cutoff)]);
}
console.log('profile, firing Hz at 3000 rpm, chase and cockpit cutoff Hz',profiles);
function release(hz,duration,rev,running=true){
 const ex=new Exhaust(),tx={shiftCount:0,shifting:false,rpm:rev*8000,redline:8000};
 for(let i=0;i<hz*2;i++)ex.step(tx,1,23,1/hz,true);
 for(let i=0;i<hz;i++)ex.step(tx,Math.max(0,1-(i+1)/(hz*duration)),23,1/hz,running);
 assert.equal(ex.flash(),0);return [ex.count,ex.strength];
}
for(const hz of [30,60,120]){
 const [count,power]=release(hz,.24,.9);
 assert.ok(count===1&&power>.62&&power<1);
 for(const [time,rev,on] of [[.24,.36,true],[2,.95,true],[.19,.89,false]])assert.equal(release(hz,time,rev,on)[0],0);
}
let peak=0;
for(const sampleRate of [22050,44100,48000,96000])for(const tail of [.86,.92,1.04,1.07,1.21])for(let v=0;v<4;v++){
 const b=makePop({sampleRate,createBuffer:(n,k)=>{const data=new Float32Array(k);return {getChannelData:()=>data}}},v,tail).getChannelData(0);
 for(const x of b){assert.ok(Number.isFinite(x));peak=Math.max(peak,Math.abs(x));}
 assert.ok(Math.abs(b.at(-1))<.0001);
}
assert.ok(peak>.7&&peak<.88);
const audio=new CarAudio({allowApproxSynth:true});
let calls=0;
Object.assign(audio,{enabled:true,driving:true,master:{},context:{state:'running',createBufferSource(){calls++;throw Error('producer reached')}}});
audio.setPopVolume(0);audio.pop(1);assert.equal(calls,0);
audio.setPopVolume(1);audio.pop(1);assert.equal(calls,1);
console.log('80 pulse buffers, lift, load, revs, cabin, gear cut, muted transients passed. Peak',peak);
