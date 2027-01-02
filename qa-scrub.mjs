import assert from 'node:assert/strict';
import fs from 'node:fs';
import {effectTargets,buildTyreScrub} from './docs/car-audio.js';
const ctx={createBuffer(_,n,rate){const p=new Float32Array(n);return {duration:n/rate,getChannelData:()=>p}}};
const clip=buildTyreScrub(ctx),p=clip.buffer.getChannelData(0);
const state={sim:{speed:25,slipAngle:.27,rearSlip:.32,rearGrip:.48,freeRoam:true,drifting:true},driving:true};
const dry=effectTargets(state),snow=effectTargets({...state,weather:{snow:1}}),wet=effectTargets({...state,weather:{rain:1}});
assert.ok(snow.tyre<wet.tyre&&wet.tyre<dry.tyre&&snow.tyreRate<wet.tyreRate&&wet.tyreRate<dry.tyreRate);
assert.ok(effectTargets({...state,cameraMode:'cockpit'}).tyre<dry.tyre);
assert.equal(effectTargets({...state,driving:false}).tyre,0);
assert.equal(effectTargets({...state,sim:{freeRoam:true,speed:25,handbrake:1}}).tyre,0);
assert.equal(effectTargets({...state,sim:{...state.sim,speed:0}}).tyre,0);
const rms=x=>Math.sqrt(x.reduce((t,a)=>t+a*a,0)/x.length);
function stats(p,hz){
 let peak=0,power=0,big=0,best=0,high=0;
 const n=1024;
 for(let i=0;i<p.length;i++)peak=Math.max(peak,Math.abs(p[i]));
 for(let k=1;k<n/2;k++){
  const f=k*hz/n,c=2*Math.cos(2*Math.PI*k/n);
  let value=0;
  for(let start=0;start+n<=p.length;start+=n){
   let a=0,b=0;
   for(let j=0;j<n;j++){const r=p[start+j]+c*a-b;b=a;a=r}
   value+=a*a+b*b-c*a*b;
  }
  if(f>1500)high+=value;
  if(value>big){best=f;big=value;}
  power+=value;
 }
 return {peak,rms:rms(p),dominantHz:best,high:high/power,seam:Math.abs(p[0]-p.at(-1))};
}
const a=fs.readFileSync(new URL('./docs/assets/audio/tire-squeal-loop.wav',import.meta.url));
const reference=stats(Float32Array.from(new Int16Array(a.buffer,a.byteOffset+44,(a.length-44)/2),x=>x/32768),48000);
const candidate=stats(p,24000);
console.log({reference,candidate,dry:dry.tyre,snow:snow.tyre});
if(process.argv.includes('--listen')){
 const buf=Buffer.alloc(44+48000);a.copy(buf,0,0,44);
 for(const [i,v] of [[4,buf.length-8],[24,24000],[28,48000],[40,48000]])buf.writeUInt32LE(v,i);
 for(let i=0;i<24000;i++)buf.writeInt16LE(Math.round(p[i]*32767),44+2*i);
 fs.writeFileSync('scrub.wav',buf);
}
assert.ok(candidate.peak<.8&&candidate.rms>.07&&candidate.rms<.26);
assert.ok(candidate.dominantHz<850&&candidate.seam<.2&&candidate.high<reference.high*.55);
