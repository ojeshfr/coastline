// One shared firing event per gearbox cut. The physics clock owns the
// envelope so changing the render rate never changes how often it fires.
const clamp=x=>Math.min(1,Math.max(0,x));
export class Exhaust {
 constructor(){this.reset()}
 reset(){
  this.shift=0;this.pedal=0;this.heat=0;this.armed=false;this.release=0;this.age=10;this.strength=0;this.count=0;this.echo=false;
 }
 step(tx,gas,speed,dt,running){
  this.age+=dt;
  const changed=tx.shiftCount>this.shift&&tx.shifting;
  // Follow a progressive trigger release as well as an abrupt key-up.
  // A sustained loaded run stores more heat than a quick pedal tap.
  const previous=this.pedal;
  this.pedal=gas;this.shift=tx.shiftCount;
  if(!running||speed<4){this.strength=0;this.age=10;this.heat=0;this.armed=false;return 0;}
  const rev=clamp(tx.rpm/tx.redline);
  this.heat+=(gas*rev-this.heat)*(1-Math.exp(-dt*(gas>.5?5.4:1.9)));
  if(gas>.58){this.armed=true;this.release=0;}
  else this.release+=dt;
  const lifted=this.armed&&gas<.21&&previous>=.21&&this.release<.46;
  if(lifted||this.release>=.46)this.armed=false;
  if(this.age<.19)return 0;
  let strength=0;
  if(changed){
    const up=tx.targetGear>tx.gear;
    strength=up?.19+.81*clamp((rev-.29)/.58)*(.32+.68*gas):.15+.45*rev;
  }else if(lifted&&rev>.59&&this.heat>.16){
    strength=.21+.28*rev+.48*this.heat;
    this.heat*=.42;
  }
  if(!strength)return 0;
  this.strength=strength;this.age=0;this.count++;this.echo=strength>.68;
  return strength;
 }
 flash(){
  if(this.strength<.49||this.age>.15)return 0;
  const t=this.age;
  const core=clamp(1-t/.083);
  const echo=this.echo?.63*clamp(1-Math.abs(t-.094)/.049):0;
  return this.strength*Math.max(core,echo);
 }
}

// Original short broadband combustion pulse. A fast pressure crack, low
// exhaust resonances and a second, smaller late burn share one audio buffer.
export function makePop(ctx,variant,tailScale=1){
 const hz=ctx.sampleRate,b=ctx.createBuffer(1,Math.ceil(.285*hz),hz),out=b.getChannelData(0);
 let seed=19289+variant*347;
 const noise=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2147483648-1);
 const pulse=(offset,amp,base)=>{
  let lp=0,body=0,tail=0,phase=0;
  const start=Math.round(hz*offset);
  for(let i=start;i<out.length;i++){
   const t=(i-start)/hz,n=noise();
   lp+=(n-lp)*(1-Math.exp(-27000/hz));
   body+=(lp-body)*(1-Math.exp(-5200/hz));
   tail+=(body-tail)*(1-Math.exp(-730/hz));
   phase+=6.283185*(base+110*Math.exp(-t*88))/hz;
   const crack=.65*(lp-body)*Math.exp(-t*134);
   const rasp=(body-tail)*1.56*Math.exp(-t*41/tailScale);
   const thump=(.48*Math.sin(phase)+.22*Math.sin(phase*1.87)+tail*.61)*Math.exp(-t*26/tailScale);
   out[i]+=amp*(crack+rasp+thump)*Math.min(1,t*3300)*Math.min(1,(out.length-i)/500);
  }
 };
 pulse(0,.92,82+variant*6);
 pulse(.024+.003*variant,.23,96);
 if(variant>1)pulse(.089+.002*variant,.51,112);
 for(let i=0;i<out.length;i++)out[i]=.88*Math.tanh(out[i]*1.42);
 return b;
}
