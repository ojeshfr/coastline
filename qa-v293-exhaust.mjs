import {Exhaust,makePop} from './docs/afterfire.js';
import {CarAudio} from './docs/car-audio.js';
import assert from 'node:assert/strict';
let max=0;
for(const sampleRate of [22050,44100,48000,96000]){
 const ctx={sampleRate,createBuffer(channels,length,rate){
   assert.equal(channels,1);assert.equal(rate,sampleRate);const samples=new Float32Array(length);
   return {getChannelData:()=>samples};
 }};
 for(let i=0;i<4;i++){
   const data=makePop(ctx,i).getChannelData(0);
   let energy=0;
   for(const v of data){assert.ok(Number.isFinite(v));energy+=v*v;max=Math.max(max,Math.abs(v));}
   assert.ok(Math.sqrt(energy/data.length)>.015);assert.ok(max<=.88);
   assert.ok(Math.abs(data.at(-1))<.0001);
 }
}
const e=new Exhaust(),tx={gear:2,targetGear:3,rpm:7300,redline:8000,shiftCount:0,shifting:false};
const step=(pedal=1,speed=19,on=true)=>e.step(tx,pedal,speed,1/60,on);
assert.equal(step(),0);
tx.shiftCount++;tx.shifting=true;
assert.ok(step()>.9);assert.ok(e.flash()>.9);
for(let i=0;i<18;i++)assert.equal(step(),0);
assert.equal(e.flash(),0);tx.shifting=false;
assert.ok(step(0)>.5);assert.equal(e.count,2);
assert.equal(step(0,20,false),0);assert.equal(e.flash(),0);
e.reset();assert.equal(step(1,0),0);assert.equal(e.count,0);
for(const patch of [{volume:0},{hidden:true},{enabled:false},{disposed:true},{driving:false},{context:{state:'suspended'}}]){
 let attempted=false;
 const car={context:{state:'running',createBufferSource(){attempted=true}},enabled:true,driving:true,master:{},volume:.4,pops:new Set(),...patch};
 CarAudio.prototype.pop.call(car,1);assert.equal(attempted,false);
}
console.log('16 pulse buffers, shift, duplicate suppression, lift, engine stop, six audio gates passed. Peak',max);
