/** Coastline V10 desktop tachometer. Presentation only. Current V9 physical
 * powertrain telemetry is the source of truth; no new speed/RPM simulation.
 * Missing/invalid telemetry falls back to the existing digital speed rail. */
const finite=Number.isFinite;
const clip=(v,a,b)=>Math.max(a,Math.min(b,v));
const NS='http://www.w3.org/2000/svg';
export const TACH_X0=6,TACH_X1=250;
export function tachometerState(tx){
  if(!tx||!finite(tx.rpm)||!finite(tx.idleRpm)||!finite(tx.redline)||
    tx.rpm<0||tx.rpm>20000||tx.idleRpm<200||tx.idleRpm>2500||
    tx.redline<3000||tx.redline>12000||tx.redline<=tx.idleRpm)return null;
  const maximum=Math.ceil(tx.redline/1000)*1000;
  const rpm=Math.round(tx.rpm),displayValue=clip(rpm,0,maximum),fraction=clip(tx.rpm/maximum,0,1);
  const redFraction=clip(tx.redline*.92/maximum,0,1),limitFraction=clip(tx.redline/maximum,0,1);
  const tone=tx.shifting===true?'shift':tx.rpm>=tx.redline*.92?'limit':'normal';
  return {rpm,displayValue,maximum,fraction,redFraction,limitFraction,tone,
    label:(rpm/1000).toFixed(1),shiftLabel:tx.shifting===true?'SHIFTING':'',
    ariaValue:rpm.toLocaleString('en-US')+' rpm; redline '+Math.round(tx.redline).toLocaleString('en-US')+' rpm'+(tx.shifting===true?'; automatic shift in progress':'')};
}
export function tachTicks(maximum){
  if(!finite(maximum)||maximum<3000||maximum>12000||maximum%1000!==0)return [];
  const ticks=[];
  for(let rpm=0;rpm<=maximum;rpm+=500){const major=rpm%1000===0;
    ticks.push({rpm,x:TACH_X0+(TACH_X1-TACH_X0)*rpm/maximum,major,
      label:major?String(rpm/1000):'',anchor:rpm===0?'start':rpm===maximum?'end':'middle'});
  }
  return ticks;
}
function attr(el,key,value){const s=String(value);if(el?.getAttribute?.(key)!==s)el?.setAttribute?.(key,s);}
function text(el,value){if(el&&el.textContent!==value)el.textContent=value;}
function data(el,key,value){if(el?.dataset&&el.dataset[key]!==value)el.dataset[key]=value;}
function visibility(el,visible){if(el&&el.hidden===visible)el.hidden=!visible;}
export class ChaseInstrument {
  constructor(doc=globalThis.document){
    this.doc=doc;const id=x=>doc?.getElementById?.(x)||null;
    this.e={root:id('driveView'),gauge:id('tachGauge'),sweep:id('tachSweep'),red:id('tachRedZone'),limit:id('tachRedlineMark'),
      ticks:id('tachTicks'),value:id('tachRPM'),shift:id('tachShift')};
    this.scale=0;this.last=null;
    data(this.e.root,'tach','no');
  }
  _ticks(maximum){
    const group=this.e.ticks;if(!group||!this.doc?.createElementNS)return;
    const parts=[];
    for(const t of tachTicks(maximum)){
      const line=this.doc.createElementNS(NS,'line');attr(line,'x1',t.x.toFixed(2));attr(line,'x2',t.x.toFixed(2));attr(line,'y1',t.major?'15':'16.5');attr(line,'y2',t.major?'21':'19.5');attr(line,'class',t.major?'tach-tick major':'tach-tick minor');parts.push(line);
      if(t.major){const number=this.doc.createElementNS(NS,'text');attr(number,'x',t.x.toFixed(2));attr(number,'y','31');attr(number,'text-anchor',t.anchor);attr(number,'class','tach-number');number.textContent=t.label;parts.push(number);}
    }
    group.replaceChildren?.(...parts);this.scale=maximum;
  }
  update(transmission){
    const e=this.e;
    const canShow=e.root?.dataset?.camera!=='cockpit'&&e.root?.dataset?.showSpeed!=='no';
    const m=canShow?tachometerState(transmission):null;
    if(!m||!e.gauge||!e.sweep||!e.red||!e.ticks||!e.value){
      data(e.root,'tach','no');visibility(e.gauge,false);this.last=null;return null;
    }
    if(m.maximum!==this.scale)this._ticks(m.maximum);
    data(e.root,'tach','yes');data(e.gauge,'tone',m.tone);visibility(e.gauge,true);
    attr(e.gauge,'aria-valuemin','0');attr(e.gauge,'aria-valuemax',m.maximum);attr(e.gauge,'aria-valuenow',m.displayValue);attr(e.gauge,'aria-valuetext',m.ariaValue);
    // Unitless normalized SVG pathLength, no percentage viewport ambiguity.
    const f=m.fraction.toFixed(4),red=m.redFraction.toFixed(4);
    attr(e.sweep,'stroke-dasharray',f+' 1');attr(e.red,'x1',(TACH_X0+(TACH_X1-TACH_X0)*Number(red)).toFixed(2));attr(e.red,'x2',TACH_X1);
    const mark=(TACH_X0+(TACH_X1-TACH_X0)*m.limitFraction).toFixed(2);attr(e.limit,'x1',mark);attr(e.limit,'x2',mark);
    text(e.value,m.label);text(e.shift,m.shiftLabel);visibility(e.shift,!!m.shiftLabel);
    this.last=m;return m;
  }
  dispose(){data(this.e.root,'tach','no');visibility(this.e.gauge,false);this.last=null;}
}
