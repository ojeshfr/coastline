// Original across-bay profiles: a low marine headland, not a solid wall of
// repeating cones. No camera, fog, local terrain or world tile dependency.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
function hash(i,j=0){let x=Math.imul(i,1597334677)^Math.imul(j+391,3812015801);x=Math.imul(x^(x>>>16),2246822507);x=Math.imul(x^(x>>>13),3266489909);return ((x^(x>>>16))>>>0)/4294967296;}
// Asymmetric, hand-paced cape clusters fill the large empty stretches
// ahead of the first 15km, while the older broad bay openings stay visible.
const CAPES=[[-3070,610,470,.88],[-9500,355,280,.71]];
export function remoteCape(z){
 let value=0;
 for(const [center,south,north,height] of CAPES){
  const d=z-center,span=d<0?north:south;
  if(Math.abs(d)>=span)continue;
  value=Math.max(value,height*(1-sm(.08,1,Math.abs(d)/span)));
 }
 return value;
}
// Preserve existing large offshore sea-stack placements. Their centre
// repeats every seventeen 192m road tiles, largest original radius 105m
// in z (full envelope <170m). Geometry gains fade outside that reserve.
export function remoteIsletGuard(z){
 const interval=17*192,center=-3*192+71,near=center+Math.round((z-center)/interval)*interval;
 return sm(184,278,Math.abs(z-near));
}
// Two asymmetric, C1-continuous crest shoulders separated by a gentle saddle.
// Node heights and boundary slopes match across global cells so neither cell
// seams nor summit/saddle knots introduce angular creases or per-tile repeats.
export function foldedCrest(z,span,seed){
 const g=z/span,i=Math.floor(g),u=g-i;
 const left=.295+.225*hash(i,seed),right=.295+.225*hash(i+1,seed);
 const a=.18+.13*hash(i,seed+1),b=.45+.14*hash(i,seed+2),c=.74+.12*hash(i,seed+3);
 const lo=.68+.29*hash(i,seed+4),hi=.62+.35*hash(i,seed+5);
 const saddle=.33+.27*hash(i,seed+6);
 const m0=.32*(hash(i,seed+7)-.5),m1=.32*(hash(i+1,seed+7)-.5);
 const mA=.30*(hash(i,seed+8)-.5),mC=.30*(hash(i,seed+10)-.5);
 const mB=clamp(.34*(hi-lo)+.22*(hash(i,seed+9)-.5),-.26,.26);
 const X=[0,a,b,c,1],Y=[left,lo,saddle,hi,right],M=[m0,mA,mB,mC,m1];
 let k=0;while(k<3&&u>X[k+1])k++;
 const dx=X[k+1]-X[k],t=(u-X[k])/dx,t2=t*t,t3=t2*t;
 const h00=2*t3-3*t2+1,h10=t3-2*t2+t,h01=-2*t3+3*t2,h11=t3-t2;
 const y0=Y[k],y1=Y[k+1];
 const base=h00*y0+h10*M[k]*dx+h01*y1+h11*M[k+1]*dx;
 const shoulder=mix(.016,.042,clamp(Math.abs(y1-y0)/.42))*(hash(i,seed+11+k)-.5)*2;
 const flank=shoulder*16*t2*(1-t)*(1-t)*(k&1?1.2-.7*t:.5+.7*t);
 return base+flank;
}
// Far mountain rows follow a broad geographical coast alignment, not
// each tight highway bend. Blend is zero around old islet envelopes.
export function remoteRangeOrigin(z,roadX,guard){
 return mix(roadX,65*Math.sin(z/530),guard*.78);
}
