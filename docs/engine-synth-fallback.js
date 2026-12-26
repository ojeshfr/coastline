/**
 * Coastline — Optional, separately gated approximate 6-cylinder engine SFX fallback.
 *
 * NOT a real recording. NEVER listed in AUDIO_BANK and NEVER marked recorded: true.
 * Used only when the caller explicitly passes {allowApproxSynth: true} to CarAudio,
 * and only for cars listed in SYNTH_FALLBACK_META.allowedCars ('porsche'), to fill
 * RPM ranges above the verified Porsche 911 boxer preview clips (~3019-7600 RPM)
 * without absurd pitch-shifting of low/mid RPM recordings.
 *
 * Acoustic 6S model adapted from https://github.com/Leonxlnx/Strada/blob/49c6e860c5370dbeac152e8b1a59f57cb88c219a/src/sonic-power.js under MIT:
 *
 * MIT License
 *
 * Copyright (c) 2026 Leonxlnx and Strada contributors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

const cap=(v,a,b)=>Math.min(b,Math.max(a,v));
const smooth=(lo,hi,n)=>{const t=cap((n-lo)/(hi-lo),0,1);return t*t*(3-2*t);};

export const SYNTH_FALLBACK_META=Object.freeze({
  id:'strada-6s-approx-fallback',
  approximate:true,
  recorded:false,
  name:'Approximate 6-cylinder engine SFX fallback (Strada 6S)',
  author:'Leonxlnx and Strada contributors',
  source:'https://github.com/Leonxlnx/Strada/blob/49c6e860c5370dbeac152e8b1a59f57cb88c219a/src/sonic-power.js',
  license:'MIT',
  licenseUrl:'https://opensource.org/licenses/MIT',
  allowedCars:Object.freeze(['porsche']),
  note:'Nonmusical procedural flat-six (3 firing pulses/rev) exhaust/intake/twin-turbo approximation tuned for 992 Carrera-style characteristics above verified recorded RPM anchors; source recording variant is not an exact 992 Carrera claim',
  sampleRate:24000,
  duration:0.96,
  crossfade:0.08,
});

// Anchors chosen so RPM from ~3019 to 8400 stays within modest [0.64, 1.48]
// playback rates (3200 covers 3019..4736, 5000 covers 3200..7400, 7200 covers 4608..10656).
export const SYNTH_ANCHORS=Object.freeze([
  Object.freeze({id:'6s-3200',rpm:3200,gear:3,speed:30,load:0.62,trimGain:1}),
  Object.freeze({id:'6s-5000',rpm:5000,gear:4,speed:50,load:0.72,trimGain:1}),
  Object.freeze({id:'6s-7200',rpm:7200,gear:5,speed:74,load:0.85,trimGain:1}),
]);

// Build only the Strada 6S (id=0) impulse-response bank needed for the
// approximate six-cylinder fallback.
export function sixCylBank(rate){
  const model={
    name:'6S',id:0,rpm:7600,scale:1.048,lag:8.8,turbo:.86,
    spacing:[1,1,1,1,1,1],gain:[1.085,.925,.996,1.076,1.074,.943],
    mountArm:[.825,.294,-.944,.916,.279,-1.094],height:.348,mix:.899,rock:.086,torque:.998,
    teeth:[13,17,21,24,27,30,33],outlet:316,mount:121,
    runner:[.098,-.127,.022,.118,-.094,-.057],
    ducts:[1.773,3.319,5.288],modes:[115,192,307,512,758,1316,2350],
    chamber:186,throat:712,flap:3380,
  };
  function tune(y,energy){
    let dc=0;const n=y.length;
    for(let i=0;i<n;i++){y[i]*=Math.min(1,(n-i-1)*8/n);dc+=y[i];}
    let power=0;
    for(let i=0;i<n;i++){y[i]-=dc*(1-Math.cos(2*Math.PI*i/(n-1)))/(n-1);power+=y[i]*y[i];}
    const gain=Math.sqrt(energy*rate/Math.max(1e-12,power));
    for(let i=0;i<n;i++)y[i]*=gain;
    return y;
  }
  function response(side){
    const skew=1+side*.016;
    const length=Math.ceil(.027*rate),mouth=Math.ceil(.0154*rate);
    const pipe=new Float32Array(length),edge=new Float32Array(length),intake=new Float32Array(mouth);
    const modes=model.modes;
    function mode(y,freq,loss,amp){
      const theta=2*Math.PI*freq/rate,decay=Math.exp(-loss/rate);
      const g=2*decay*Math.cos(theta),h=-decay*decay;
      let a=0,b=amp*Math.sin(theta);
      for(let j=1;j<y.length;j++){y[j]+=b;const c=g*b+h*a;a=b;b=c;}
    }
    const soft=[.844,-.716,.253,.251,-.158,.12,.066];
    const open=[.121,.236,-.314,.352,.317,-.411,.226];
    const plenum=[.122,.41,-.534,.606,-.29,.373,-.157];
    for(let k=0;k<modes.length;k++){
      const f=modes[k]/skew;
      mode(pipe,f,128+f*.572,soft[k]);
      mode(edge,f*(.989+.006*k),171+f*.37,open[k]);
      mode(intake,f*1.21,255+f*.56,plenum[k]);
    }
    const [a,b,c]=model.ducts.map(time=>Math.round(time*.001*rate*skew));
    const z=Math.round(.00079*rate*skew);
    const fast=Math.exp(-17422/rate),flow=Math.exp(-1471/rate),slow=Math.exp(-429/rate);
    let high=1,mid=1,bottom=1;
    const damp=1-Math.exp(-2*Math.PI*3182/rate);
    let echo=0,cone=0,returning=0;
    for(let i=0;i<length;i++){
      const jet=(mid-high)-.273*(bottom-mid);
      high*=fast;mid*=flow;bottom*=slow;
      pipe[i]+=.262*jet;edge[i]+=1.371*jet;
      const carry=i>=a?pipe[i-a]:0;echo+=damp*(carry-echo);pipe[i]-=.201*echo;
      if(i>=b)pipe[i]+=.204*pipe[i-b];
      if(i>=c)pipe[i]-=.152*pipe[i-c];
      const reflection=i>=a?edge[i-a]:0;cone+=damp*(reflection-cone);edge[i]-=.387*cone;
      if(i>=b)edge[i]+=.254*edge[i-b];
      if(i>=c)edge[i]-=.159*edge[i-c];
      if(i<mouth){
        intake[i]-=.733*jet;
        if(i>=z)intake[i]+=.217*intake[i-z];
        if(i>=b)intake[i]-=.207*intake[i-b];
      }
      returning+=damp*(edge[i]-returning);edge[i]=returning;
    }
    return {pipe:tune(pipe,.00101),edge:tune(edge,.000811),intake:tune(intake,.000638)};
  }
  model.port=[response(-1),response(1)];
  model.near=Math.round(rate*.000136);
  const sine=new Float32Array(4096);
  for(let i=0;i<4096;i++)sine[i]=Math.sin(2*Math.PI*i/4096);
  return {sine,cars:[model]};
}

class SixCylUnit{
  constructor(rate,bank){
    this.rate=rate;this.dt=1/rate;this.sine=bank.sine;this.car=bank.cars[0];this.seed=19873157;
    const n=1<<Math.ceil(Math.log2(rate*.054));
    this.left=new Float32Array(n);this.right=new Float32Array(n);this.inlet=new Float32Array(n);
    this.returnL=new Float32Array(n);this.returnR=new Float32Array(n);
    this.inside=Math.round(rate*.00211);this.pane=Math.round(rate*.00347);
    this.rear=Math.round(rate*.00617);this.fender=Math.round(rate*.00719);
    this.mask=n-1;this.cursor=0;
    this.low=0;this.rough=0;this.mechanical=0;this.manifold=0;this.airbox=0;this.jet=0;
    this.chamber=0;this.caseRing=0;this.exhaustL=0;this.exhaustR=0;
    this.charge=0;this.gate=0;this.turbo=0;this.turbine=0;
    this.flutter=0;this.flap=0;this.cycle=0;this.cyl=0;this.next=0;
    this.mesh=0;this.valve=0;this.crank=0;
    this.gearHz=0;this.gearBody=0;this.gearBand=0;
    this.blow=0;this.drive=0;this.flex=0;this.mass=0;
    this.cloud=0;this.gust=0;this.core=0;this.plume=0;this.mix=0;this.surge=0;this.column=0;
    this.crankcase=0;this.wallL=0;this.wallR=0;this.heat=0;this.releaseLoad=0;
    this.variation=0;this.limiter=0;this.load=0;this.force=0;this.rise=0;this.idle=0;this.knock=0;
    this.level=Math.sqrt(rate/48000);
    const pole=hz=>1-Math.exp(-2*Math.PI*hz/rate);
    this.pAir=pole(3627);this.pEdge=pole(5925);this.pFlutter=pole(11.9);this.pBody=pole(353);
    this.pCase=pole(2403);this.pServo=pole(41);this.pSpit=pole(935);this.pRumble=pole(142);
    this.pChop=pole(43);this.pPipe=pole(2593);this.pCrank=pole(372);this.pIn=pole(28);this.pOut=pole(17);
    this.release=Math.exp(-16.5/rate);this.blade=Math.exp(-1692/rate);
    this.knockLoss=Math.exp(-566/rate);this.gasLoss=Math.exp(-1043/rate);
    this.caseHz=2*Math.sin(Math.PI*this.car.chamber/rate);
    this.mountHz=2*Math.sin(Math.PI*this.car.mount/rate);
    this.paving=Math.round(this.car.height*1.52*rate/343);
  }
  random(){let x=this.seed|0;x^=x<<13;x^=x>>>17;x^=x<<5;this.seed=x;return x/2147483648;}
  fire(at,rpm,gain,load,edge,cut,over,phase){
    const engine=this.car,k=this.cyl,side=k&1,{pipe,edge:bark,intake}=engine.port[side];
    const uneven=this.random();
    this.variation=.811*this.variation+.189*uneven;
    const low=1-rpm/engine.rpm,closure=this.releaseLoad;
    const scatter=(.181*low+.127+.139*closure)*uneven;
    const delay=.678+engine.runner[k]+scatter+.256*this.variation;
    const drift=Math.max(0,Math.round(delay*.001*this.rate-phase));
    const l=at+drift+(side?engine.near:0),r=at+drift+(side?0:engine.near);
    const duct=at+Math.round(this.rate*(.00045+3.85/rpm)-phase);
    const weight=engine.gain[k]*(1+(.272+.133*low+closure*.428)*this.random()+.624*this.variation);
    const burn=gain*weight*engine.scale;
    const pumping=(1-.81*cut)*(1-.321*over);
    const soft=burn*(1-.26*edge)*pumping;
    const hot=burn*edge*(1-.931*cut)*(1-.55*over)*(.982+.233*uneven);
    const inlet=burn*(.191+.311*load+.063*edge)*(1-.411*cut);
    const a=side?engine.mix:1,b=side?1:engine.mix;
    const left=this.left,right=this.right,air=this.inlet,mask=this.mask;
    for(let i=0;i<pipe.length;i++){
      const pressure=soft*pipe[i]+hot*bark[i];
      left[(l+i)&mask]+=pressure*a;right[(r+i)&mask]+=pressure*b;
    }
    for(let i=0;i<intake.length;i++)air[(duct+i)&mask]+=inlet*intake[i];
    this.valve=.592+.397*this.random();
    this.blow+=burn*(1-.83*cut)*(1+.37*uneven);
    this.drive+=engine.rock*this.blow*(side?-.81:1);
    const torque=burn*(.41+.39*load+.254*closure)*(1-.91*cut);
    this.flex+=torque*(engine.torque*engine.mountArm[k]+.567*uneven);
    this.crank+=.017*(low+.43)*(uneven-this.crank);
    this.next+=engine.spacing[k];
    this.cyl=(k+1)%engine.spacing.length;
  }
  process(L,R,x){
    const n=L.length,dt=this.dt,w=this.sine,m=this.car,count=m.spacing.length;
    const rpm=x[0],gas=x[1],torque=x[2],speed=x[3],gear=Math.round(x[82]);
    let phase=this.cycle,j=this.cursor;
    const left=this.left,right=this.right,air=this.inlet,mask=this.mask;
    const wallL=this.returnL,wallR=this.returnR;
    const flowHz=2*Math.PI*m.throat*dt*(.74+.317*rpm/m.rpm+.229*torque);
    const runner=2*Math.PI*dt*1026*(.857+.178*torque+.061*rpm/m.rpm);
    const rotorHz=2*Math.PI*dt*(869+2151*this.charge+106*this.flutter);
    const casing=this.caseHz;
    const outlet=2*Math.PI*dt*m.outlet*(.896+.26*rpm/m.rpm+.093*torque);
    const rearPosition=.836;
    const moving=Math.min(1,speed*1.93);
    const meshGain=.339+.661*torque;
    const teeth=m.teeth[Math.max(0,gear-1)]||m.teeth[0];
    const shaft=Math.min(6490,rpm*teeth/60);
    this.gearHz+=(shaft-this.gearHz)*Math.min(1,dt*n*84);
    const meshHz=2*Math.sin(Math.PI*this.gearHz*dt);
    for(let i=0;i<n;i++){
      const a=this.random()*this.level,b=this.random()*this.level;
      this.low+=this.pFlutter*(a-this.low);this.rough+=this.pBody*(b-this.rough);
      this.mechanical+=this.pCase*(b-this.mechanical);this.cloud+=this.pSpit*(b-this.cloud);
      this.gust+=this.pRumble*(b-this.gust);this.mix+=this.pChop*(a-this.mix);
      const rev=rpm/m.rpm;
      const pedal=gas*.327+torque*.673;
      this.load+=(pedal-this.load)*(pedal>this.load?this.pIn:this.pServo);
      const demand=this.load;
      this.force+=this.pOut*(demand-this.force);
      this.rise=Math.max(this.rise*this.release,demand-this.force);
      this.heat+=dt*(demand-this.heat)*(demand>this.heat?8.7:4.87);
      this.releaseLoad=Math.max(0,this.heat-demand-.041);
      const over=Math.max(0,1-5*demand)*Math.min(1,Math.max(0,(rev-.25)*3.1))*.91;
      this.idle+=this.pIn*(over-this.idle);
      const open=Math.min(1,Math.max(0,(rpm-m.flap)*.00069+.74*demand));
      this.flap+=dt*17*(open-this.flap);
      const shake=(.616-.228*rev)*this.low+.094*this.mix;
      const stroke=w[(phase*count*4096)&4095];
      const variation=shake+(.033-.029*rev)*(stroke+this.crank);
      phase+=rpm*dt*(1+variation)/120;
      if(phase>=1){phase-=1;this.next-=count;}
      if(phase*count>=this.next){
        const power=.191+.059*rev+.148*demand+.122*this.rise+.094*this.releaseLoad;
        const rasp=(.217+.436*demand+.368*this.flap+.111*this.rise)*1.01;
        const past=(phase*count-this.next)*120*this.rate/(rpm*count);
        this.fire(j,rpm,power,demand,rasp,0,this.idle,past);
      }
      const l=left[j],r=right[j],breath=air[j];
      left[j]=0;right[j]=0;air[j]=0;j=(j+1)&mask;
      const flow=(l+r)*.5;
      this.valve*=this.blade;this.knock*=this.knockLoss;this.blow*=this.gasLoss;this.drive*=this.gasLoss;
      this.jet+=this.pAir*(a-this.jet);
      this.airbox+=flowHz*this.manifold;
      this.manifold+=flowHz*(this.jet-this.airbox-.61*this.manifold);
      const inletNoise=(.037+.414*demand+.139*this.rise+.156*rev)*
        (.746*this.manifold+.159*this.jet)*(.347+.93*Math.abs(breath)+.38*this.valve);
      const lash=(this.mechanical-this.rough)*((.069+.046*rev)*(.25+this.valve)+.221*this.knock);
      this.column+=runner*this.surge;
      this.surge+=runner*(breath*(1+.281*this.jet)-this.column-(.312+.15*Math.abs(this.surge))*this.surge);
      const intakePulse=breath*(.862+.111*demand)+this.surge*(.162+.415*demand+.137*rev);
      const inlet=intakePulse+inletNoise*.867+lash;
      this.chamber+=casing*this.caseRing;
      this.caseRing+=casing*(flow+.326*breath-this.chamber-.82*this.caseRing);
      this.mass+=this.mountHz*this.flex;
      this.flex+=this.mountHz*(this.drive-this.mass-.772*this.flex);
      this.crankcase+=this.pCrank*(this.flex-this.crankcase);
      const body=.121*this.caseRing+.594*this.crankcase;
      this.core+=outlet*this.plume;
      this.plume+=outlet*(b-this.core-.684*this.plume);
      const opening=(.078+.481*demand+.209*rev+.317*this.releaseLoad)*.936;
      const turbulence=(this.gust*.868+this.plume*.802+(this.cloud-this.gust)*.492+
        (this.mechanical-this.cloud)*.241)*opening*(.321+1.89*this.blow+.843*Math.abs(flow));
      const closed=(1-this.flap)*(1-.917*demand);
      const response=this.pEdge*(.434+.279*rev+.279*demand-.184*closed);
      this.exhaustL+=response*(l-this.exhaustL);this.exhaustR+=response*(r-this.exhaustR);
      const pump=rev*demand;
      this.charge+=(pump-this.charge)*dt*(pump>this.charge?m.lag:7.03);
      const excess=Math.max(0,this.charge-pump-.058);
      this.gate+=this.pOut*(excess-this.gate);
      this.turbo+=rotorHz*this.turbine;
      this.turbine+=rotorHz*(this.jet-this.turbo-.245*this.turbine);
      this.flutter+=dt*(8.71+11.64*this.gate+4.8*this.low);
      if(this.flutter>=1)this.flutter--;
      const release=this.gate*(1-.86*gas)*(.93+.176*w[(this.flutter*4096)&4095]);
      const turbine=m.turbo*((.038*this.charge+.147*release)*this.turbine+.257*release*(this.jet-this.manifold*.63));
      this.mesh+=dt*this.gearHz*(1+.009*stroke+.044*this.rough);
      if(this.mesh>=1)this.mesh--;
      this.gearBody+=meshHz*this.gearBand;
      this.gearBand+=meshHz*(a-this.gearBody-.226*this.gearBand);
      const transmission=.0119*Math.min(1,speed*4.8)*meshGain*(this.gearBand+.143*w[(this.mesh*4096)&4095]);
      const center=body+inlet*.607+turbine+transmission;
      const shellLoss=1-moving*(.257-.229*demand-.142*this.releaseLoad+.088*closed);
      const gain=.898*shellLoss;
      const gust=.937+.791*this.cloud+.153*this.jet;
      const outL=this.exhaustL*gust+turbulence,outR=this.exhaustR*gust+turbulence*.913;
      this.wallL+=this.pPipe*(outL+.29*inlet-this.wallL);this.wallR+=this.pPipe*(outR+.29*inlet-this.wallR);
      wallL[j]=this.wallL;wallR[j]=this.wallR;
      const floor=(j-this.paving)&mask;
      const reflectedL=wallL[floor]*.246+wallR[(j-this.rear)&mask]*.19;
      const reflectedR=wallR[floor]*.246+wallL[(j-this.fender)&mask]*.19;
      const lp=outL*rearPosition+center+reflectedL;
      const rp=outR*rearPosition+center+reflectedR;
      L[i]=gain*lp/(.936+.669*Math.abs(lp));
      R[i]=gain*rp/(.936+.669*Math.abs(rp));
    }
    this.cursor=j;this.cycle=phase;
  }
}

function blendPcmLoop(data,sampleRate,seconds){
  const f=Math.round(seconds*sampleRate),n=data.length;
  if(!(f>0&&n>2*f))throw Error('invalid synth crossfade');
  for(let i=0;i<f;i++){const t=(i+1)/f*Math.PI*.5;data[n-f+i]=data[n-f+i]*Math.cos(t)+data[i]*Math.sin(t);}
  return f/sampleRate;
}

/** Synthesize one short, seamless mono loop for a single approximate 6S anchor. */
export function renderSixCylLoop(anchor,{sampleRate=SYNTH_FALLBACK_META.sampleRate,duration=SYNTH_FALLBACK_META.duration,crossfade=SYNTH_FALLBACK_META.crossfade,bank=sixCylBank(sampleRate)}={}){
  const block=128;
  const total=Math.round(duration*sampleRate);
  if(!(total>2*Math.round(crossfade*sampleRate)&&total%block===0))throw Error('invalid synth buffer shape');
  const unit=new SixCylUnit(sampleRate,bank);
  const L=new Float32Array(block),R=new Float32Array(block),x=new Float32Array(103);
  x[0]=anchor.rpm;x[1]=anchor.load;x[2]=anchor.load;x[3]=anchor.speed;x[82]=anchor.gear;
  const warmup=Math.ceil(0.25*sampleRate/block);
  for(let w=0;w<warmup;w++)unit.process(L,R,x);
  const pcm=new Float32Array(total);
  let mean=0;
  for(let off=0;off<total;off+=block){
    unit.process(L,R,x);
    for(let i=0;i<block;i++){
      const s=0.5*(L[i]+R[i]);
      const v=Number.isFinite(s)?s:0;
      pcm[off+i]=v;mean+=v;
    }
  }
  mean/=total;
  let sq=0,peak=0;
  for(let i=0;i<total;i++){const v=pcm[i]-mean;pcm[i]=v;sq+=v*v;const a=Math.abs(v);if(a>peak)peak=a;}
  const rms=Math.sqrt(sq/total);
  const scale=rms>1e-6?Math.min(0.11/rms,0.46/Math.max(peak,1e-6)):0;
  for(let i=0;i<total;i++)pcm[i]=cap(pcm[i]*scale,-0.48,0.48);
  const start=blendPcmLoop(pcm,sampleRate,crossfade);
  return Object.freeze({
    id:anchor.id,rpm:anchor.rpm,pcm,sampleRate,duration:total/sampleRate,
    start,end:total/sampleRate,crossfade,trimGain:anchor.trimGain,
    approximate:true,recorded:false,
  });
}

/** Build WebAudio AudioBuffers once (called only from CarAudio.enable when gated on). */
export function buildApproxSixCylBuffers(context,{sampleRate=SYNTH_FALLBACK_META.sampleRate,anchors=SYNTH_ANCHORS}={}){
  if(!context||typeof context.createBuffer!=='function')return new Map();
  const bank=sixCylBank(sampleRate);
  const out=new Map();
  for(const anchor of anchors){
    const rendered=renderSixCylLoop(anchor,{sampleRate,bank});
    const buffer=context.createBuffer(1,rendered.pcm.length,sampleRate);
    buffer.getChannelData(0).set(rendered.pcm);
    out.set(anchor.id,{meta:rendered,buffer,start:rendered.start,end:rendered.end});
  }
  return out;
}

/**
 * Equal-power complement weights for the approximate 6S fallback.
 * When recordedCoverage is 1 (inside verified Porsche 911 recording range),
 * returns []. As recordedCoverage fades from 1->0 (~3019-4325 RPM), synth
 * smoothly fades in so total acoustic power stays constant (rec^2 + synth^2 = 1).
 */
export function approxSynthWeights(rpm,anchors=SYNTH_ANCHORS,recordedCoverage=0){
  if(!Array.isArray(anchors)||!anchors.length||!Number.isFinite(rpm)||rpm<300||rpm>15000)return [];
  const rec=cap(Number.isFinite(recordedCoverage)?recordedCoverage:0,0,1);
  const synthTotal=Math.sqrt(Math.max(0,1-rec*rec));
  if(synthTotal<=1e-4)return [];
  const last=anchors.length-1;
  let a=anchors[0],b=null,t=0;
  if(rpm>=anchors[last].rpm)a=anchors[last];
  else if(rpm>anchors[0].rpm){
    for(let i=1;i<anchors.length;i++){
      if(rpm<=anchors[i].rpm){a=anchors[i-1];b=anchors[i];t=smooth(a.rpm,b.rpm,rpm);break;}
    }
  }
  const out=[];
  const push=(c,w)=>{
    const ratio=rpm/c.rpm;
    const cov=smooth(.38,.64,ratio)*(1-smooth(1.48,2.12,ratio));
    const weight=synthTotal*w*cov*(Number.isFinite(c.trimGain)?c.trimGain:1);
    if(weight>1e-4)out.push({id:c.id,rate:cap(ratio,.64,1.48),weight});
  };
  if(b){push(a,Math.cos(t*Math.PI*.5));push(b,Math.sin(t*Math.PI*.5));}
  else push(a,1);
  return out;
}
