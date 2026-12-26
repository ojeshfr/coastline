/* Original geography field for a walkable-looking coastal highway. Route
   distance metre datum unchanged. Smooth overlapping contiguous habitats
   follow the existing landmarks, with nonperiodic longer-range variation. */
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const L=192,TAU=Math.PI*2;
// u (distance/tile metres), exposure, moisture, woodland, cultivation,
// mineral warmth. Landmark centres: .5 overlook, 2.5 village, 4.5 arch,
// 6.5 viaduct, 8.5 beacon, 10.5 grove, 12.5 harbour, 14.5 overlook.
const REG=[
 [0,.90,.22,.13,.00,.67],[.65,.94,.23,.11,.04,.73],[1.6,.57,.43,.21,.42,.64],
 [2.5,.39,.57,.18,1.00,.72],[3.5,.51,.42,.25,.46,.75],
 [4.7,.85,.29,.10,.08,.82],[5.5,.60,.48,.40,.05,.62],
 [6.5,.28,.83,.72,.04,.45],[7.5,.47,.69,.59,.02,.51],
 [8.5,.94,.30,.16,.01,.58],[9.3,.61,.52,.44,.04,.48],
 [10.5,.22,.83,.94,.02,.40],[11.5,.33,.72,.79,.06,.51],
 [12.5,.48,.56,.26,.49,.86],[13.5,.59,.44,.17,.28,.77],
 [14.6,.94,.24,.10,.03,.70],[16.15,.64,.50,.35,.00,.60],[18,.90,.22,.13,.00,.67]
];
let lastZ=NaN,lastRegion=null;
export function coastRegion(z){
 if(z===lastZ)return lastRegion;
 const u=(((-z/L)%18)+18)%18;
 let i=0;while(i<REG.length-2&&u>REG[i+1][0])i++;
 const a=REG[i],b=REG[i+1],t=sm(a[0],b[0],u);
 // kilometre-scale weathered geology remains continuous across the motif
 // boundary, so the same category isn't always the exact same palette.
 const long=.53*Math.sin(z*.00041+1.7)+.29*Math.sin(z*.00103-.6)+.18*Math.sin(z*.00017+2.1);
 const secondary=.62*Math.sin(z*.00027+3.2)+.38*Math.sin(z*.00074-.9);
 const v={exposure:clamp(mix(a[1],b[1],t)+.075*long),moisture:clamp(mix(a[2],b[2],t)+.095*secondary),
  woodland:clamp(mix(a[3],b[3],t)+.075*long),cultivation:mix(a[4],b[4],t),
  warm:clamp(mix(a[5],b[5],t)+.11*secondary),macro:long};
 lastZ=z;lastRegion=v;return v;
}
// Four irregular, gently winding riser lines. Relative to existing road;
// actual wall sites use the same analytic lines and exact terrain samples.
export function terraceBreaks(z){
 const a=.35*Math.sin(z*.084+.7)+.25*Math.sin(z*.023-1.1);
 return [43.65+a,54.0+.49*Math.sin(z*.062+1.9)+.22*Math.sin(z*.137),
         65.0+.58*Math.sin(z*.051-.46)+.21*Math.sin(z*.109),
         77.25+.76*Math.sin(z*.037+3.0)+.27*Math.sin(z*.087)];
}
export function regionalTerraceHeight(o,z,original,roadHeight,villageWeight,bridge=0){
 if(o<=10.5||o>=115)return original;
 // Sheltered forested valleys have broad lower slopes and rooted
 // woodland, not the same near-vertical sea-cliff wall as headlands.
 const r=coastRegion(z),wood=sm(.55,.86,r.woodland)*(1-sm(.05,.5,villageWeight))*(1-sm(.01,.12,bridge));
 if(o>10.5&&o<115&&original>roadHeight+.60&&wood>0){
  const soft=.42*wood*sm(10.5,18,o)*(1-sm(72,115,o));
  original=mix(original,roadHeight+(original-roadHeight)*.49,soft);
 }
 if(o<=35.2||o>=114||villageWeight<=.00001)return original;
 const [a,b,c,d]=terraceBreaks(z);
 const w=villageWeight*sm(35.2,39.0,o)*(1-sm(83,114,o));
 // Existing village forecourt at road+.92 remains untouched. Broad
 // cultivated benches at successively higher contours are bounded by
 // weathered retaining faces, not a sheer uniform polygon mountain.
 const f=roadHeight+1.05+.035*(o-35.2)+
  3.2*sm(a-.85,a+.90,o)+4.25*sm(b-.95,b+1.05,o)+
  5.15*sm(c-1.05,c+1.14,o)+6.1*sm(d-1.15,d+1.25,o);
 return mix(original,f,w);
}
// Small sRGB-derived linear material hues; photo layers and normal maps
// in the existing land shader continue to provide actual local detail.
const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const color=hex=>[linear(((hex>>16)&255)/255),linear(((hex>>8)&255)/255),linear((hex&255)/255)];
const dry=color(0xa18b64),gravel=color(0x9a8b74),moss=color(0x526949),forest=color(0x586e4b),orchard=color(0x8b8655),chalk=color(0xb1a291);
const coastalSward=color(0x5f7a44),turfShade=color(0x4c683d),sunTurf=color(0x72844c);
const blend=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
// Ochre soil, olive growth, dry grass, deeper grass; darker damp margins.
const parcelTones=[color(0x90794f),color(0x747548),color(0x9a8d62),color(0x667247)],parcelMargin=color(0x4f5f3b),parcelShift=[0,9,17,4];
export function regionalTerrainColor(o,z,y,base,noiseFn,village){
 const k=Math.abs(o);if(k<8.25||o<0&&y<-9.95)return base;
 const r=coastRegion(z),m=noiseFn(o*.12,z*.043,3729),patch=noiseFn(o*.048,z*.014,3733);
 // Gravel dust/scattered dirt at the exact pavement edge, widening and
 // narrowing continuously; never a full-width sterile lawn stripe.
 const verge=(1-sm(8.55,10.20+1.8*patch,k))*sm(8.22,8.65,k);
 // Constrain the modest coastal sward blend to grass-like base pigments
 // (never neutral rock, gravel or warm sand), above the shoreline, beyond
 // the gravel verge, and outside village or high-cultivation land.
 const gDiff=(base[1]-base[2])/(base[1]+.001),rExcess=(base[0]-base[1])/(base[1]+.001);
 const grassLike=sm(.36,.50,gDiff)*(1-sm(.20,.30,rExcess));
 const aboveShore=o<0?sm(-9.95,-8.35,y):1;
 const beyondVerge=sm(9.05,11.6+1.2*patch,k);
 const eligible=grassLike*aboveShore*beyondVerge*(1-sm(.05,.45,village||0))*(1-sm(.50,.82,r.cultivation));
 const bare=clamp(r.exposure*.34+(m-.45)*.36+(patch-.45)*.40,0,.64)*(1-.48*eligible);
 let out=blend(base,blend(dry,chalk,r.warm*.36),bare);
 const green=sm(.33,.76,r.moisture)*(.22+.32*sm(.29,.69,patch));
 out=blend(out,blend(moss,forest,r.woodland*.67),green);
 if(eligible>.001){
  const macro=sm(.18,.84,.55*patch+.45*noiseFn(o*.019,z*.011,3741));
  const moistureMix=sm(.16,.78,r.moisture);
  const shadeMix=clamp(.28+.48*moistureMix-.26*r.exposure+.22*(m-.5),0,1);
  const turf=blend(blend(sunTurf,coastalSward,.45+.35*macro),turfShade,shadeMix*.65);
  const swardAmt=eligible*clamp((.38+.26*moistureMix+.14*(1-r.exposure*.5))*(.68+.42*macro),0,.74);
  out=blend(out,turf,swardAmt);
 }
 if(o>0&&village&&k>=39.2&&k<=84){
  // Brush and exposed orchard soil share one geographical palette, with
  // unpaved footprints around the planted benches.
  const cultivated=village*sm(39,44,k)*(1-sm(79,86,k));
  out=blend(out,blend(orchard,dry,.25+.44*m),cultivated*(.46+.18*m));
  // V146 patchwork begin
  // First hamlet only: broad bench-relative parcels. Every weight reaches
  // zero before the edges of this block and of the village envelope.
  const parcelW=village*sm(-555,-530,z)*(1-sm(-430,-405,z))*sm(39.2,43,k)*(1-sm(79,84,k));
  if(parcelW>0){
   const breaks=terraceBreaks(z);
   const bench=row=>{
    // Staggered rows and slightly skewed ends; jittered ends give 18-30m plots.
    const along=z+parcelShift[row]+.22*(k-breaks[row]-5.5);
    const end=i=>i*24+(noiseFn(i,row,3761)-.5)*6;
    let i=Math.floor(along/24);
    if(along<end(i))i--;else if(along>=end(i+1))i++;
    const lo=along-end(i),hi=end(i+1)-along,edge=Math.min(lo,hi);
    const tone=j=>{const c=parcelTones[(((j+row*2+(row>>1))%4)+4)%4],v=.94+.12*noiseFn(j,row,3763);return [c[0]*v,c[1]*v,c[2]*v];};
    const c=blend(tone(i),tone(lo<hi?i-1:i+1),.5*(1-sm(0,1.2,edge)));
    return blend(c,parcelMargin,.78*(1-sm(.5,2.2,edge)));
   };
   let parcel=bench(0);
   for(let row=1;row<4;row++){const t=sm(breaks[row]-.9,breaks[row]+.9,k);if(t>0)parcel=blend(parcel,bench(row),t);}
   const riser=Math.min(...breaks.map(b=>Math.abs(k-b)));
   parcel=blend(parcel,parcelMargin,.70*(1-sm(.7,2.4,riser)));
   const grain=.93+.14*noiseFn(o*.17,z*.12,3767);
   out=blend(out,[parcel[0]*grain,parcel[1]*grain,parcel[2]*grain],.80*parcelW);
  }
  // V146 patchwork end
 }
 const dampPath=blend(blend(gravel,dry,.28+.43*r.warm),moss,sm(.45,.79,r.moisture)*.43);
 return blend(out,dampPath,verge*(.62+.29*m));
}
export function regionalTree(slot,left,off,z,height,seed){
 const r=coastRegion(z),random=seed;
 if(left){
  if(r.exposure>.65&&slot<5&&random<r.exposure*.53)return {slot:5,off,height:1.2+height*.12};
  return {slot,off,height:height*(.88+.16*r.moisture)};
 }
 // Moist inland bands group taller evergreen crowns; exposed headlands
 // keep strong open scrub windows rather than uniform scattered silhouettes.
 const ridge=off+24*Math.sin(z*.031+off*.048);
 if(r.woodland>.57&&random<r.woodland*.78){
  const shoulder=random<r.woodland*.31;
  // Separate nearer trunks and taller middle stands follow a meandering
  // valley band, so roadside texture can actually be seen at speed.
  off=shoulder?clamp(16+off*.17+4.5*Math.sin(z*.037+r.macro),13.5,36):clamp(37+off*.83+13*Math.sin(z*.025+r.macro),38,148);
  slot=random<.27?0:(random<.55?3:4);height*=shoulder?.95:1.10+.14*r.woodland;
 }
 else if(r.exposure>.68&&off<38&&random<.42){slot=5;height=1.0+height*.14;}
 else if(r.cultivation>.60&&off>37&&off<83)return null; // dedicated contour orchard
 else if(r.moisture<.36&&ridge<34&&random<.40)return null;
 return {slot,off,height};
}
