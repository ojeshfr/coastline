const TAU=2*Math.PI;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=t=>t*t*(3-2*t);
const SAMPLE_RATE=24000;
const LOOP_TARGET_SECONDS=.72;
const RATE_LOW=.64,RATE_HIGH=1.48;

// Fictional engine profiles. Their RPM ranges follow the game's own powertrain;
// cylinder counts and exhaust responses are an acoustic design choice, not OEM specifications.
const profile=(id,label,cylinders,idle,redline,rpms,runner,gains,body,edge,loss,grit,pulseDecay)=>Object.freeze({
  id,label,cylinders,idle,redline,
  anchors:Object.freeze(rpms.map(rpm=>Object.freeze({id:`generic-${id}-${rpm}`,rpm,trimGain:1}))),
  runner:Object.freeze(runner),gains:Object.freeze(gains),
  body:Object.freeze(body.map(pair=>Object.freeze(pair))),
  edge,loss,grit,pulseDecay,
});
export const GENERIC_ENGINE_PROFILES=Object.freeze({
  apex:profile('apex','Vela R: fictional high-revving mid-engine V10',10,900,8400,[960,1850,3550,6800],
    [0,1,0,1,0,1,0,1,0,1],[1.06,.95,1.03,.97,1.05,.96,1.02,.98,1.04,.94],
    [[148,.62],[296,-.46],[492,.38],[845,-.28],[1440,.22],[2380,-.12]],.76,.92,.22,210),
  gt:profile('gt','Marée GT: fictional cross-plane V8',8,780,7000,[850,1600,3000,5700],
    [0,1,0,0,1,0,1,1],[1.14,.91,1.05,.88,1.13,.97,.92,1.05],
    [[82,.80],[142,-.61],[272,.44],[537,-.24],[910,.17],[1710,.11]],.66,.85,.25,145),
  sedan:profile('sedan','Linea S: fictional inline-six',6,740,6500,[820,1550,2900,5400],
    [0,1,0,1,0,1],[1.02,.98,1.01,.99,1.02,.98],
    [[116,.65],[224,-.50],[385,.36],[690,-.24],[1280,.18],[2080,-.08]],.52,1.10,.16,188),
  suv:profile('suv','Alta Trail: fictional turbo inline-four',4,760,5800,[840,1500,2700,5100],
    [0,1,0,1],[1.10,.91,1.00,.99],
    [[74,.89],[176,-.55],[315,.28],[580,.19],[760,-.13],[1350,.09]],.46,1.26,.24,165),
});
export const GENERIC_ENGINE_SFX_META=Object.freeze({
  id:'coastline-original-engine-sfx',recorded:false,approximate:true,
  description:'Original nonmusical procedural combustion and exhaust sound effects; fictional vehicle profiles, not real vehicle recordings.',
  sampleRate:SAMPLE_RATE,loopTargetSeconds:LOOP_TARGET_SECONDS,
});
export function hasGenericEngine(carId){return typeof carId==='string'&&Object.hasOwn(GENERIC_ENGINE_PROFILES,carId);}

// The two adjacent anchors are crossfaded only in their common rate interval.
// A selected voice always has the same physical firing order rate, regardless of anchor.
export function genericEngineWeights(carId,rpm){
  if(!hasGenericEngine(carId)||!Number.isFinite(rpm)||rpm<300||rpm>15000)return [];
  const anchors=GENERIC_ENGINE_PROFILES[carId].anchors;
  const w=(anchor,weight)=>({id:anchor.id,rate:clamp(rpm/anchor.rpm,RATE_LOW,RATE_HIGH),weight});
  if(rpm<=anchors[0].rpm)return [w(anchors[0],1)];
  for(let i=1;i<anchors.length;i++){
    const a=anchors[i-1],b=anchors[i];
    if(rpm>b.rpm)continue;
    const low=b.rpm*RATE_LOW,high=a.rpm*RATE_HIGH;
    if(rpm<=low)return [w(a,1)];
    if(rpm>=high)return [w(b,1)];
    const angle=smooth(clamp((rpm-low)/(high-low),0,1))*Math.PI/2;
    return [w(a,Math.cos(angle)),w(b,Math.sin(angle))];
  }
  return [w(anchors.at(-1),1)];
}

function rng(seed){
  let x=seed|0;
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/2147483648-1;};
}
function exhaustImpulse(p,runner,rate,load){
  const n=Math.ceil(.047*rate),out=new Float32Array(n);
  const skew=runner?1.029:.977;
  // A short pressure jet drives damped, unequal tube/body resonances. The sharp
  // component becomes stronger at higher RPM, not a scored or musical oscillator.
  for(let k=0;k<n;k++){
    const t=k/rate;
    const jet=(Math.exp(-p.pulseDecay*t)-Math.exp(-2460*t))*(.68+.20*load);
    const edge=(Math.exp(-1110*t)-Math.exp(-9370*t))*p.edge*(.24+.76*load);
    let response=0;
    for(const [hz,amp] of p.body){
      const harmonic=hz*skew;
      const decay=p.loss*(80+harmonic*.53);
      response+=amp*Math.sin(TAU*harmonic*t)*Math.exp(-decay*t);
    }
    const tail=Math.min(1,(n-1-k)/(rate*.005));
    out[k]=(jet+edge+response*(.80+.20*load))*tail;
  }
  return out;
}

// Deposit a fractional-delay pulse on a circle so the final sample transitions
// directly back to the first. Every repeated buffer is an integral 720° cycle count.
function addImpulse(data,kernel,at,gain){
  const n=data.length,j=Math.floor(at),fraction=at-j;
  let index=((j%n)+n)%n;
  let prev=0;
  for(let k=0;k<kernel.length;k++){
    const sample=kernel[k];data[index]+=gain*((1-fraction)*sample+fraction*prev);
    prev=sample;if(++index===n)index=0;
  }
  data[index]+=gain*fraction*prev;
}

export function renderGenericEngineLoop(carId,anchor,{sampleRate=SAMPLE_RATE}={}){
  if(!hasGenericEngine(carId))throw Error('Unknown fictional engine profile');
  const p=GENERIC_ENGINE_PROFILES[carId];
  const rpm=typeof anchor==='number'?anchor:anchor?.rpm;
  const actualAnchor=p.anchors.find(a=>a.rpm===rpm);
  if(!actualAnchor)throw Error('Unknown engine RPM anchor');
  if(!Number.isInteger(sampleRate)||sampleRate<16000||sampleRate>48000)throw Error('Unsupported engine sample rate');
  const cycles=Math.max(4,Math.round(LOOP_TARGET_SECONDS*rpm/120));
  const cycleSeconds=120/rpm;
  const n=Math.round(cycles*cycleSeconds*sampleRate),cycleSamples=n/cycles;
  const normalizedLoad=clamp((rpm-p.idle)/(p.redline-p.idle),0,1);
  const raw=new Float32Array(n),env=new Float32Array(n);
  const kernels=[exhaustImpulse(p,0,sampleRate,normalizedLoad),exhaustImpulse(p,1,sampleRate,normalizedLoad)];
  const envKernel=Float32Array.from({length:Math.ceil(.011*sampleRate)},(_,k)=>Math.exp(-k/(sampleRate*.0019)));
  const random=rng(rpm*223+carId.charCodeAt(0)*19001+carId.length*1877);
  const pulseSamples=cycleSamples/p.cylinders;
  for(let c=0;c<cycles;c++){
    const drift=random()*.008*(1-normalizedLoad*.65);
    for(let fire=0;fire<p.cylinders;fire++){
      const runner=p.runner[fire];
      // Zero-mean timing and strength variations emulate small combustion differences.
      const at=(c+fire/p.cylinders)*cycleSamples+drift*cycleSamples+random()*pulseSamples*.016;
      const gain=p.gains[fire]*(1+random()*.045*(1-normalizedLoad*.40));
      addImpulse(raw,kernels[runner],at,gain);
      addImpulse(env,envKernel,at+sampleRate*.0008,gain);
    }
  }
  // Circularly filtered seeded air turbulence supplies a broad-band combustion texture.
  // Noise is generated only here; there are no samples, remote dependencies or music.
  const noise=Float32Array.from({length:n},()=>random());
  const pcm=new Float32Array(n);
  let mean=0;
  for(let i=0;i<n;i++){
    const previous=noise[(i+n-1)%n],next=noise[(i+1)%n],far=noise[(i+7)%n];
    const breath=(noise[i]*.70+previous*.15+next*.15)-far*.20;
    const turbulence=p.grit*(.16+.22*normalizedLoad)*breath*(.12+Math.min(1.8,env[i]));
    // Soft saturation bounds the hottest combined exhaust pulses before final calibration.
    const pressure=raw[i]+turbulence;
    const compressed=pressure/(1+.26*Math.abs(pressure));
    pcm[i]=compressed;mean+=compressed;
  }
  mean/=n;
  let power=0,peak=0;
  for(let i=0;i<n;i++){const centered=pcm[i]-mean;pcm[i]=centered;power+=centered*centered;peak=Math.max(peak,Math.abs(centered));}
  const rms=Math.sqrt(power/n),scale=Math.min(.105/Math.max(rms,1e-9),.43/Math.max(peak,1e-9));
  for(let i=0;i<n;i++)pcm[i]*=scale;
  // Start at a smooth point in the first firing cycle rather than at an impulse.
  // Rotating the circular PCM preserves its full, integral-cycle loop length.
  let cut=0,best=Infinity;
  for(let i=1;i<Math.floor(cycleSamples);i++){
    const slope=Math.abs(pcm[i]-pcm[i-1])+Math.abs(pcm[i+1]-pcm[i]);
    const score=slope+.08*Math.abs(pcm[i]);
    if(score<best){best=score;cut=i;}
  }
  if(cut){const prefix=pcm.slice(0,cut);pcm.copyWithin(0,cut);pcm.set(prefix,n-cut);}
  return Object.freeze({
    id:actualAnchor.id,carId,rpm,actualRpm:120*cycles*sampleRate/n,
    cycles,cylinders:p.cylinders,pcm,sampleRate,duration:n/sampleRate,
    start:0,end:n/sampleRate,trimGain:1,approximate:true,recorded:false,
  });
}

/** Build bounded mono AudioBuffers once per audio enable lifecycle; no allocation in updates. */
export function buildGenericEngineBuffers(context,{sampleRate=SAMPLE_RATE}={}){
  if(!context||typeof context.createBuffer!=='function')return new Map();
  const out=new Map();
  for(const p of Object.values(GENERIC_ENGINE_PROFILES)){
    for(const anchor of p.anchors){
      const rendered=renderGenericEngineLoop(p.id,anchor,{sampleRate});
      const buffer=context.createBuffer(1,rendered.pcm.length,sampleRate);
      buffer.getChannelData(0).set(rendered.pcm);
      // Do not retain a second copy of PCM once WebAudio owns it.
      const {pcm,...meta}=rendered;
      out.set(anchor.id,{meta:Object.freeze(meta),buffer,start:rendered.start,end:rendered.end});
    }
  }
  return out;
}
