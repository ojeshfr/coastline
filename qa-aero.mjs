import assert from 'node:assert/strict';
import {ActiveAero} from './docs/vela-detail.js';
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
const results=[];
for(const rate of [30,60,120,144]){
 const a=new ActiveAero(),states=[];
 for(const [v,brake,time] of [[0,false,.5],[46,false,1],[42,true,.5],[34,false,1],[8,false,2]]){
  for(let i=0;i<rate*time;i++){
   a.step(v,brake,1/rate,true);
   assert.ok(Number.isFinite(a.angle+a.lift)&&a.angle>=0&&a.angle<=.42&&a.lift>=0&&a.lift<=.136);
  }
  states.push(a.lift,a.angle);
 }
 close(states[2],.135,.0001);close(states[5],.419,.001);
 close(states[7],.069,.001);close(states[8],0,.0001);
 a.step(40,true,.25,false);assert.equal(a.lift,0);assert.equal(a.angle,0);
 if(results.length)states.forEach((v,i)=>close(v,results[0][i]));
 results.push(states);
}
console.log('Wing and air brake matched at 30, 60, 120 and 144 Hz',results[0]);
