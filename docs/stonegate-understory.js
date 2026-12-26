// Low meadow plants for the already built Stonegate hillside. Uses only the
// existing CC0 six-species GroundCover atlas and current sampled terrain.
// This data is generated once at tile creation, never per frame or on Low.
import {roadX} from './road.js';
import {STONEGATE_CHUNK_IDS,STONEGATE_Z_START,STONEGATE_Z_END,stonegateOffset} from './stonegate-route.js';
import {stonegateReserved} from './stonegate-terrain.js';
import {stonegateMeadowFields,stonegateHillsideWeight} from './stonegate-greening.js';
export const STONEGATE_COVER_LIMITS=Object.freeze({tile:160,visible:320,near:104,mid:56,trianglesPerCard:6});
const L=192,STEP=4.8,TAU=Math.PI*2,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const sm=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
function hash(x,z,s){
 let h=Math.imul(x|0,0x1f123bb5)^Math.imul(z|0,0x5f356495)^Math.imul(s|0,0x6c8e9cf5);
 h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967296;
}
function canopyIndex(tile){
 const cells=new Map(),S=6,ix=x=>Math.floor(x/S),key=(x,z)=>x+','+z;
 function insert(x,z,r){const k=key(ix(x),ix(z));if(!cells.has(k))cells.set(k,[]);cells.get(k).push([x,z,r]);}
 function clear(x,z,r){for(let a=ix(x-r-5.2);a<=ix(x+r+5.2);a++)for(let b=ix(z-r-5.2);b<=ix(z+r+5.2);b++)for(const [px,pz,pr] of cells.get(key(a,b))||[]){if((x-px)**2+(z-pz)**2<(r+pr)**2)return false;}return true;}
 const mature=[...tile.plants,...(tile.landmarkGroves?.members||[]),...(tile.woodlandCanopy||[]),...(tile.woodlandUnderstory||[]),...tile.stonegateGreening.trees,...tile.stonegateGreening.shrubs];
 for(const [s,x,,z,w] of mature)insert(x,z,clamp(w*(s<5?.08:.32),.14,1.30));
 for(const [s,x,,z,w] of [...(tile.groundcover||[]),...(tile.groundcover?.drifts||[]),...(tile.successionCover?.members||[])])insert(x,z,clamp(w*.34,.14,1.10));
 for(const [x,,z,w,,d] of [...tile.rocks,...(tile.woodlandRocks||[])])insert(x,z,clamp(Math.max(w,d)*.95,.15,5.2));
 return {clear,insert};
}
const ASPECT=[2.758,1.477,.783,1.373,1.985,1.059];
export function buildStonegateUnderstory(tile,{z0,surface,water,allowed}){
 if(tile.mobile||!tile.stonegateGreening||!STONEGATE_CHUNK_IDS.includes(tile.id)||typeof surface!=='function'||typeof allowed!=='function')return null;
 const occupied=canopyIndex(tile),anchors={near:[],mid:[]},out=[];
 let minX=Infinity,maxX=-Infinity;
 for(let z=z0;z<=z0+L;z+=6){minX=Math.min(minX,roadX(z));maxX=Math.max(maxX,roadX(z));}
 // Globally jittered cells are shared across the seam; no local PRNG reset.
 for(let iz=Math.floor((z0-5)/STEP);iz<=Math.ceil((z0+L+5)/STEP);iz++)for(let ix=Math.floor((minX+12)/STEP);ix<=Math.ceil((maxX+76)/STEP);ix++){
  const H=s=>hash(ix,iz,17600+s),x=(ix+.5+(H(0)-.5)*.93)*STEP,z=(iz+.5+(H(1)-.5)*.93)*STEP;
  if(z<STONEGATE_Z_END-2||z>STONEGATE_Z_START+2)continue;
  const o=x-roadX(z),centre=stonegateOffset(clamp(z,STONEGATE_Z_END,STONEGATE_Z_START)),lat=o-centre;
  if(lat<6||lat>49)continue;
  const {grove,macro,middle}=stonegateMeadowFields(x,z);
  // Patches favour grove edges and open grass islands, retaining quiet gaps.
  const edge=1-Math.abs(2*grove-1),density=.24+.44*edge+.14*middle;
  if(H(2)>density)continue;
  const band=lat<24?'near':'mid',rank=H(3)+.28*(1-edge)+.12*(1-macro);
  anchors[band].push({ix,iz,x,z,rank,grove,middle});
 }
 for(const band of ['near','mid']){
  const cap=STONEGATE_COVER_LIMITS[band];let used=0;
  anchors[band].sort((a,b)=>a.rank-b.rank||a.iz-b.iz||a.ix-b.ix);
  for(const a of anchors[band]){
   if(used>=cap)break;
   const H=s=>hash(a.ix,a.iz,17700+s),count=3+Math.floor(H(0)*3),axis=H(1)*TAU;
   // An elongated broken patch, never one large evenly spaced row.
   for(let k=0;k<count&&used<cap;k++){
    const h=s=>H(7+k*19+s),theta=axis+k*2.399963+h(0)*.72,r=k===0?0:.55+1.68*h(1);
    const x=a.x+r*Math.cos(theta),z=a.z+r*Math.sin(theta)*1.12;
    if(z<=z0+1.25||z>=z0+L-1.25||z<=STONEGATE_Z_END+5||z>=STONEGATE_Z_START-5)continue;
    const o=x-roadX(z),lat=o-stonegateOffset(z);
    if(lat<6.9||lat>47||o<10.0)continue;
    const wet=a.grove>.48,choice=h(2);
    // Green meadow grass and bracken dominate, with occasional heather/oat.
    const slot=choice<(wet?.31:.13)?0:choice<.75?1:choice<.92?4:5;
    const height=slot===0?mix(.40,.75,h(3)):slot===4?mix(.26,.47,h(3)):mix(.36,.78,h(3));
    const width=height*ASPECT[slot]*mix(.87,1.07,h(4)),pad=width*.60+.13;
    if(stonegateHillsideWeight(o,z,pad)<.095||stonegateReserved(o,z,pad+.70)||o-pad<9.2||!allowed(o,z,pad))continue;
    const rootRadius=clamp(width*.36,.20,.72);
    if(!occupied.clear(x,z,rootRadius))continue;
    const y=surface(x,z),probe=Math.min(.58,width*.39);
    const ys=[surface(x+probe,z),surface(x-probe,z),surface(x,z+probe),surface(x,z-probe)];
    if(!Number.isFinite(y)||y<=water+.72||!ys.every(Number.isFinite))continue;
    const slope=Math.max(...ys.map(v=>Math.abs(v-y)))/probe;
    if(slope>.88||Math.max(...ys)-Math.min(...ys)>height*.86)continue;
    occupied.insert(x,z,rootRadius);
    out.push([slot,x,y-.034,z,width,height,h(5)*TAU,mix(.84,.99,h(6)),band==='near'?6:7]);
    used++;
   }
  }
 }
 return out.length?out:null;
}
