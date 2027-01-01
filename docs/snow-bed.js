// Sparse road-space snow. Each 16 m tile stores one signed byte per cell.
// 64 = fresh, 0..63 = displaced rim, 65..255 = compressed tread.
// Only the nearby 256 m is mirrored into a linear-filtered repeating texture.
import {roadX} from './road.js';

export const WIDTH=192, ROWS=2048, PER_M=8, FRESH=64, DEPTH=.042;
const TILE=128, SIZE=TILE*WIDTH, LIMIT=192, DX=15/WIDTH;
const sat=x=>Math.max(0,Math.min(x,1));
const ramp=x=>{x=sat(x);return x*x*(3-2*x);};

export class SnowBed {
 constructor(){
  this.tiles=new Map();
  this.pixels=new Uint8Array(WIDTH*ROWS).fill(FRESH);
  this.start=NaN;
  this.revision=0;
  this.before=new Float64Array(8);
  this.after=new Float64Array(8);
  this.cuts=new Float64Array(4);
  this.amount=this.front=this.rear=this.spin=0;
  this.grip=1;
 }
 // Recycle the least recently written tile at the history limit. Arriving rows
 // are overwritten even when empty, so a warp cannot repeat old tracks.
 focus(z){
  const start=Math.floor(z/16)-8;
  if(start===this.start)return;
  for(let t=start;t<start+16;t++){
   if(t>=this.start&&t<this.start+16)continue;
   const tile=this.tiles.get(t),k=(t&15)*SIZE;
   if(tile)this.pixels.set(tile,k);else this.pixels.fill(FRESH,k,k+SIZE);
  }
  this.start=start;
  this.revision++;
 }
 tile(t){
  if(t===this.lastKey)return this.lastTile;
  let a=this.tiles.get(t);
  if(a)this.tiles.delete(t);
  else if(this.tiles.size>=LIMIT){
   const oldest=this.tiles.keys().next().value;
   a=this.tiles.get(oldest);this.tiles.delete(oldest);
   a.fill(FRESH);
  }else a=new Uint8Array(SIZE).fill(FRESH);
  this.tiles.set(t,a);this.lastKey=t;this.lastTile=a;
  return a;
 }
 sample(x,z){
  const u=(x+7.5)/DX-.5,v=z*PER_M-.5,i=Math.floor(u),j=Math.floor(v);
  if(i<0||i>=WIDTH-1)return 0;
  const a=this.tiles.get(j>>7),b=this.tiles.get((j+1)>>7);
  if(!a&&!b)return 0;
  const k=(j&127)*WIDTH+i,m=((j+1)&127)*WIDTH+i;
  const p=a?a[k]+(u-i)*(a[k+1]-a[k]):FRESH;
  const q=b?b[m]+(u-i)*(b[m+1]-b[m]):FRESH;
  return sat((p+(q-p)*(v-j)-FRESH)/191);
 }
 contacts(sim,profile,out){
  const s=Math.sin(sim.heading),c=Math.cos(sim.heading);
  for(let i=0;i<4;i++){
   const x=(i%2-.5)*profile.track,z=i<2?-profile.a:profile.b;
   const wz=sim.z+c*z-s*x;
   out[2*i]=sim.x+c*x+s*z-roadX(wz);
   out[2*i+1]=wz;
  }
 }
 begin(sim,profile,surface,input,dt){
  const cover=ramp(((surface.snow||0)-.12)/.60)*(1-ramp(((surface.rain||0)-.02)/.16));
  this.amount=0;this.grip=1;this.front=this.rear=0;
  if(!cover){
   if(this.tiles.size){this.tiles.clear();this.lastKey=this.lastTile=undefined;this.pixels.fill(FRESH);this.revision++;}
   this.spin=0;return;
  }
  this.focus(sim.z);
  if(Math.abs(sim.x-roadX(sim.z))>8.6){this.spin=0;return;}
  this.contacts(sim,profile,this.before);
  const angle=sim.heading-(sim.slipAngle||0),lead=sim.reversing?-.24:.24;
  const dz=-Math.cos(angle)*lead,dx=-Math.sin(angle)*lead;
  let count=0;
  for(let i=0;i<4;i++){
   const x=this.before[2*i],z=this.before[2*i+1];
   const inside=Math.abs(x)<7.42;
   if(inside)count++;
   // Read the leading edge of the footprint, ahead of our own last stamp.
   this.cuts[i]=inside?this.sample(x+dx+roadX(z)-roadX(z+dz),z+dz):0;
  }
  this.amount=cover*count*.25;
  this.front=(this.cuts[0]+this.cuts[1])*.5;
  this.rear=(this.cuts[2]+this.cuts[3])*.5;
  const f=sat(sim.frontLoad??profile.b/(profile.a+profile.b));
  const cut=this.front*f+this.rear*(1-f);
  // Slight plough resistance on untouched powder. Re-running the channel
  // brings rubber nearer to asphalt but never gives dry-road adhesion.
  this.grip=1+this.amount*(.163*cut-.062);
  // Relax driveline slip over time. A locked wheel stops rotating while
  // its contact still scrapes snow sideways across the road.
  const throttle=input.engineOff?0:(input.gas||0)*(1-(input.brake||0));
  const torque=throttle*profile.rearDrive*(1-.6*this.rear)/(1+sim.speed/24);
  const target=torque*(.24+.28*sat(Math.abs(sim.slipAngle||0)*3));
  this.spin+=(target-this.spin)*(1-Math.exp(-dt*12/profile.inertia));
 }
 stamp(x,z,bite){
  if(Math.abs(x)>7.47)return;
  const row=Math.floor(z*PER_M),t=row>>7;
  const tile=this.tile(t),offset=(row&127)*WIDTH;
  const center=(x+7.5)/DX-.5,base=Math.floor(center);
  for(let i=Math.max(0,base-3);i<=Math.min(WIDTH-1,base+4);i++){
   const d=Math.abs(i-center)*DX,k=offset+i,old=tile[k];
   const cut=1-ramp((d-.076)/.088);
   const lip=1-ramp(Math.abs(d-.194)/.077);
   const next=cut>0?Math.max(old,FRESH+Math.round(191*bite*cut)):
    old<=FRESH?Math.min(old,FRESH-Math.round(64*lip*bite)):old;
   if(next===old)continue;
   tile[k]=next;
   this.pixels[(t&15)*SIZE+k]=next;
   this.revision++;
  }
 }
 finish(sim,profile){
  sim.snowSpray=0;
  if(!this.amount)return;
  this.contacts(sim,profile,this.after);
  const lock=sat(sim.handbrake||0),side=sat(Math.abs(sim.slipAngle||0)*3.4);
  const speed=sim.speed,wheel=speed*(1-lock)*(1+this.spin);
  const slip=sat(Math.abs(wheel-speed)/12+side);
  const load=sat(sim.frontLoad??.5),roll=Math.max(-.30,Math.min(.30,sim.tyreLateralG*profile.cg/profile.track||0));
  let moved=false;
  for(let i=0;i<4;i++){
   const x=this.before[i*2],z=this.before[i*2+1];
   const dx=this.after[i*2]-x,dz=this.after[i*2+1]-z;
   const length=Math.hypot(dx,dz);
   if(length<.0001||length>6)continue;
   moved=true;
   const pressure=(i<2?load:1-load)+(i%2?roll:-roll);
   const bite=sat((i<2?.38:.57)+.28*pressure+.15*slip+.09*this.cuts[i]);
   const n=Math.ceil(length/.055);
   for(let j=1;j<=n;j++)this.stamp(x+dx*j/n,z+dz*j/n,bite);
  }
  if(moved)sim.snowSpray=this.amount*sat((speed*.45+wheel*.55)/24)*(.95-.65*this.rear)*(.63+.78*slip);
 }
}
