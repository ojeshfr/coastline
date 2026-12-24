import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ChaseInstrument,tachometerState,tachTicks,TACH_X0,TACH_X1} from './docs/chase-instrument.js';
import {Powertrain,POWERTRAIN_PROFILES} from './docs/powertrain.js';
import {stepSpeed} from './docs/driving.js';
import {CAR_TYPES} from './docs/cars.js';
let checks=0;
const check=(value,msg)=>{assert(value,msg);checks++;};
const eq=(a,b,msg)=>{assert.deepEqual(a,b,msg);checks++;};
const tx={rpm:3500,idleRpm:800,redline:7000,gear:3,shifting:false};
eq(tachometerState(null),null);
for(const x of [NaN,Infinity,-20,20001])eq(tachometerState({...tx,rpm:x}),null);
for(const x of [0,NaN,2000,13000])eq(tachometerState({...tx,redline:x}),null);
eq(tachometerState({...tx,idleRpm:NaN}),null);
const model=tachometerState(tx);
eq(model.maximum,7000);eq(model.fraction,.5);eq(model.label,'3.5');eq(model.tone,'normal');
eq(tachometerState({...tx,rpm:6600}).tone,'limit');
eq(tachometerState({...tx,shifting:true}).tone,'shift');eq(tachometerState({...tx,shifting:true}).shiftLabel,'SHIFTING');
const peak=tachometerState({...tx,rpm:9100,redline:8400});eq(peak.maximum,9000);eq(peak.displayValue,9000);eq(peak.fraction,1);eq(peak.rpm,9100);eq(peak.label,'9.1');
const t=tachTicks(7000);eq(t.length,15);eq(t[0].x,TACH_X0);eq(t[14].x,TACH_X1);eq(t.filter(x=>x.major).length,8);eq(t[0].anchor,'start');eq(t[14].anchor,'end');eq(tachTicks(6500),[]);
for(const p of Object.values(POWERTRAIN_PROFILES)){
 const m=tachometerState({rpm:p.idle,idleRpm:p.idle,redline:p.redline});check(m.fraction>0&&m.fraction<.2);eq(m.maximum,Math.ceil(p.redline/1000)*1000);eq(m.limitFraction,p.redline/m.maximum);check(m.redFraction<m.limitFraction);check(tachTicks(m.maximum).every(t=>t.x>=TACH_X0&&t.x<=TACH_X1));
}
class El{
 constructor(tag='div'){this.tag=tag;this.dataset={};this.hidden=true;this.textContent='';this.attrs={};this.children=[];this.replaces=0;this.writes=0;}
 getAttribute(k){return this.attrs[k]??null;}setAttribute(k,v){this.attrs[k]=v;this.writes++;}
 replaceChildren(...children){this.children=children;this.replaces++;}
}
const ids=['driveView','tachGauge','tachSweep','tachRedZone','tachRedlineMark','tachTicks','tachRPM','tachShift'];
const elements=Object.fromEntries(ids.map(x=>[x,new El()]));
elements.driveView.dataset.camera='chase';elements.driveView.dataset.showSpeed='yes';
const doc={getElementById:id=>elements[id],createElementNS:(ns,t)=>{eq(ns,'http://www.w3.org/2000/svg');return new El(t);}};
const p=new ChaseInstrument(doc);
eq(elements.driveView.dataset.tach,'no');p.update(tx);eq(elements.tachGauge.hidden,false);eq(elements.tachRPM.textContent,'3.5');
eq(elements.tachSweep.attrs['stroke-dasharray'],'0.5000 1');eq(elements.tachGauge.attrs['aria-valuenow'],'3500');eq(elements.tachTicks.children.length,23);eq(elements.tachTicks.replaces,1);
const writes=elements.tachSweep.writes;p.update(tx);eq(elements.tachSweep.writes,writes);eq(elements.tachTicks.replaces,1);
p.update({...tx,rpm:6600});eq(elements.tachGauge.dataset.tone,'limit');eq(elements.tachShift.hidden,true);
p.update({...tx,shifting:true});eq(elements.tachShift.textContent,'SHIFTING');eq(elements.tachShift.hidden,false);
p.update({...tx,redline:8400});eq(elements.tachGauge.attrs['aria-valuemax'],'9000');eq(elements.tachTicks.replaces,2);
elements.driveView.dataset.camera='cockpit';eq(p.update(tx),null);eq(elements.tachGauge.hidden,true);eq(elements.driveView.dataset.tach,'no');
elements.driveView.dataset.camera='chase';elements.driveView.dataset.showSpeed='no';eq(p.update(tx),null);
elements.driveView.dataset.showSpeed='yes';p.update(tx);check(!elements.tachGauge.hidden);p.update({rpm:NaN});eq(elements.tachGauge.hidden,true);
p.dispose();eq(elements.driveView.dataset.tach,'no');eq(elements.tachGauge.hidden,true);
const partial=new ChaseInstrument({getElementById:()=>null});eq(partial.update(tx),null);
let frameCount=0,shiftCount=0;const result=[];
for(const car of CAR_TYPES){
 const pt=new Powertrain(car,0);
 let v=0,lastGear=1,shifts=0,pastShifts=0,peakRPM=0,minFraction=1,maxFraction=0;
 for(let frame=0;frame<60*55;frame++){
  const gas=frame<60*38?1:frame<60*44?.22:0,brake=frame>=60*44?1:0,throttle=pt.beginStep(car,v,gas,brake,1/60);
  v=stepSpeed(car,v,throttle,brake,1/60);const a=pt.telemetry(v),m=tachometerState(a);
  check(m&&Math.abs(m.fraction-Math.min(1,a.rpm/m.maximum))<1e-10);eq(m.rpm,Math.round(a.rpm));
  eq(m.shiftLabel,a.shifting?'SHIFTING':'');check(m.displayValue>=0&&m.displayValue<=m.maximum);
  frameCount++;if(a.shifting)shiftCount++;if(a.gear!==lastGear){shifts++;lastGear=a.gear;}pastShifts=a.completedShifts;
  peakRPM=Math.max(peakRPM,a.rpm);minFraction=Math.min(minFraction,m.fraction);maxFraction=Math.max(maxFraction,m.fraction);
 }
 check(shifts>0);result.push({car:car.id,shifts,pastShifts,peakRPM:Math.round(peakRPM),minFraction,maxFraction});
}
const html=fs.readFileSync(new URL('./docs/index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('./docs/style.css',import.meta.url),'utf8');
for(const id of ids.slice(1))eq([...html.matchAll(new RegExp('id="'+id+'"','g'))].length,1);
for(const id of ['speed','gear','distance','nearMisses','routePreview','garageBtn','cameraBtn','pauseBtn','handbrakeBtn','game']){
  eq([...html.matchAll(new RegExp('id="'+id+'"','g'))].length,1);
}
for(const id of ['garageBtn','cameraBtn','pauseBtn']){
  const tag=html.match(new RegExp('<button\\b[^>]*\\bid="'+id+'"[^>]*>','i'))?.[0]||'';
  check(tag.includes('type="button"'),'native button '+id);
  check(/aria-label="[^"]+"|title="[^"]+"/.test(tag),'explicit accessible name for icon-only '+id);
}
check(html.includes('aria-label="Engine revolutions per minute"'));check(html.includes('tabindex="0"'));
check(css.includes('@media (min-width:1280px) and (min-height:650px) and (min-aspect-ratio:3/2) and (hover:hover) and (pointer:fine)'));
check(css.includes('[data-show-speed="yes"][data-tach="yes"] .speed-rail{display:none}'));
check(css.includes('prefers-reduced-motion:reduce'));
check(css.includes('.tools button span{display:none}'));
console.log('PASS',checks,'checks; actual',frameCount,'integrated powertrain telemetry frames with',shiftCount,'active shift frames',JSON.stringify(result));
