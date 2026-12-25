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
// Two different, irregular crest shoulders separated by a saddle. Node
// endpoints match across global cells; there is no per-tile repetition.
export function foldedCrest(z,span,seed){
 const g=z/span,i=Math.floor(g),u=g-i;
 const left=.27+.25*hash(i,seed),right=.27+.25*hash(i+1,seed);
 const a=.19+.13*hash(i,seed+1),b=.46+.13*hash(i,seed+2),c=.75+.11*hash(i,seed+3);
 const lo=.68+.31*hash(i,seed+4),hi=.62+.38*hash(i,seed+5);
 const saddle=.32+.29*hash(i,seed+6);
 const X=[0,a,b,c,1],Y=[left,lo,saddle,hi,right];
 let k=0;while(k<3&&u>X[k+1])k++;
 const t=(u-X[k])/(X[k+1]-X[k]),v=t*.46+.54*t*t*(3-2*t);
 return mix(Y[k],Y[k+1],v);
}
// Far mountain rows follow a broad geographical coast alignment, not
// each tight highway bend. Blend is zero around old islet envelopes.
export function remoteRangeOrigin(z,roadX,guard){
 return mix(roadX,65*Math.sin(z/530),guard*.78);
}
