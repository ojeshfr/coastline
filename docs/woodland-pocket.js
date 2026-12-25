/* Original, physically recessed coastal woodland. Existing V17 habitat field
   sets broad geographic rhythm; metre road and terrain coastline unchanged. */
import {coastRegion} from './coast-regions.js';
const L=192,mix=(a,b,t)=>a+(b-a)*t,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),sm=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
export function woodlandPhase(z){return (((-z/L)%18)+18)%18;}
export function woodlandPocket(z,village=0,bridge=0){return sm(.58,.855,coastRegion(z).woodland)*(1-sm(.02,.40,village))*(1-sm(.01,.12,bridge));}
// Dedicated continuous envelope strictly inside the existing woodland corridor
// (u in [8.90, 12.22], ~637m between the beacon headland and harbour pier).
// Zero outside this window so coastal cliffs, overlooks, village, viaduct,
// beacon and harbour waterfront identity remain intact.
export function woodlandCorridor(z,village=0,bridge=0){
 const u=woodlandPhase(z);
 if(u<=8.90||u>=12.22)return 0;
 return sm(8.90,9.65,u)*(1-sm(11.68,12.22,u))*(1-sm(.02,.40,village))*(1-sm(.01,.12,bridge));
}
// Deterministic brief sea-view breaks on the seaward side so enclosing both
// road edges still preserves occasional glimpses of ocean and distant coast.
export function woodlandSeaWindow(z){
 const a=.5+.5*Math.sin(z*.043+.7),b=.5+.5*Math.cos(z*.019-1.1);
 return .62*a+.38*b;
}
export function woodlandHeight(o,z,base,g,village=0,bridge=0){
 if(o<=8.8||o>=145)return base;
 const w=woodlandPocket(z,village,bridge);if(w<=.00001)return base;
 const a=.58*Math.sin(z*.021+1.3)+.27*Math.sin(z*.061-1.6)+.15*Math.sin(z*.123);
 const b=.64*Math.sin(z*.012-.39)+.36*Math.cos(z*.036+o*.047);
 // The roadside ditch is shallow, drained; broad fan-shaped woodland
 // terraces turn into irregular inland ridges. No extension under pavement.
 const ditch=.32*Math.exp(-Math.pow((o-(10.6+.38*a))/1.14,2));
 const shoulder=.34+Math.max(0,o-9)*.063-ditch;
 const bank=(1.6+1.25*a)*sm(14.8,25.8,o);
 const swell=(5.8+3.6*b)*sm(25,52+5*a,o)+(10.5+5.4*a)*sm(43,88+8*b,o);
 const ravine=Math.pow(.5+.5*Math.sin(z*.038+o*.037),4)*(2.4+1.1*b)*sm(24,45,o)*(1-sm(70,112,o));
 const target=g+shoulder+bank+swell-ravine;
 const fade=w*sm(8.8,12.6,o)*(1-sm(77,145,o));
 return mix(base,target,fade);
}
const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const hue=h=>[linear(((h>>16)&255)/255),linear(((h>>8)&255)/255),linear((h&255)/255)],blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const humus=hue(0x3a3223),wet=hue(0x283a22),meadow=hue(0x6d6738),dirt=hue(0x4f4635),shale=hue(0x464e3e),dust=hue(0x635b49);
function refinedWoodlandColor(o,z,height,base,noiseFn,slope,village=0,bridge=0){
 const k=Math.abs(o);if(k<=8.25||k>=105)return base;
 const corridor=woodlandCorridor(z,village,bridge);
 const w=o>0?Math.max(woodlandPocket(z,village,bridge),corridor):corridor;if(w<=.00001)return base;
 // Forest floor darkens into rich damp humus and cool moss under canopy,
 // alternating with warmer mottled olive-ochre highlights in canopy gaps.
 const n=noiseFn(o*.14,z*.048,9442),m=noiseFn(o*.038,z*.019,9443),f=noiseFn(o*.07,z*.063,9444);
 const shade=sm(.24,.74,m*.72+n*.28),patch=sm(.25,.70,n*.52+f*.48);
 const sunMottle=sm(.58,.86,f*.62+(1-m)*.38);
 let wood=blend(blend(wet,humus,patch*.72),meadow,sunMottle*(.55-.30*shade));
 const mineral=sm(.25,.78,slope)*(.48+.42*n);
 wood=blend(wood,blend(dirt,shale,.62+n*.26),mineral);
 const verge=sm(8.25,8.7,k)*(1-sm(9.9+1.6*m,12.6+2.0*m,k));
 wood=blend(wood,blend(dust,dirt,.42+.46*n),verge*.92);
 return blend(base,wood,w*sm(8.25,9.6,k)*(1-sm(75,105,k)));
}
const old_humus=hue(0x655d47),old_wet=hue(0x505c40),old_meadow=hue(0x79794d),old_dirt=hue(0x8e8064),old_shale=hue(0x827e69),old_dust=hue(0xa09379);
function baselineWoodlandColor(o,z,height,base,noiseFn,slope,village=0,bridge=0){
 if(o<=8.8||o>=105)return base;const w=woodlandPocket(z,village,bridge);if(w<=.00001)return base;
 // Forest floor darkens under broad canopy islands; dark soil and green
 // understory alternate in curved patches over irregular drainage swales.
 const n=noiseFn(o*.14,z*.048,9442),m=noiseFn(o*.038,z*.019,9443),f=noiseFn(o*.07,z*.063,9444);
 const shade=sm(.28,.76,m*.75+n*.25),patch=sm(.27,.72,n*.55+f*.45);
 let wood=blend(blend(old_meadow,old_wet,shade*.79),old_humus,patch*.73);
 const mineral=sm(.25,.78,slope)*(.48+.42*n);
 wood=blend(wood,blend(old_dirt,old_shale,.63+n*.24),mineral);
 const verge=sm(8.8,9.2,o)*(1-sm(10.1+1.7*m,12.8+2.2*m,o));
 wood=blend(wood,blend(old_dust,old_dirt,.40+.48*n),verge*.9);
 return blend(base,wood,w*sm(8.8,10.1,o)*(1-sm(75,105,o)));
}
export function woodlandColor(o,z,height,base,noiseFn,slope,village=0,bridge=0){
 const old=baselineWoodlandColor(o,z,height,base,noiseFn,slope,village,bridge);
 const corridor=woodlandCorridor(z,village,bridge);
 if(corridor<=0)return old;
 return blend(old,refinedWoodlandColor(o,z,height,base,noiseFn,slope,village,bridge),corridor);
}
// Separate near trunks and mid-forest clusters. Spacing and species mix
// are original, deterministic and keyed to actual geographic pocket depth.
// Retained verbatim for existing olive hero & landmark-grove anchor indices.
export function woodlandStand(id,z0,h2,regionAt){
 const out=[];for(let tier=0;tier<2;tier++){
  const count=tier===0?10:15;
  for(let i=0;i<count;i++){
   const n=i+tier*30,z=z0+192*(i+.5)/count+(h2(id,n,9451)-.5)*(tier?6:9),w=regionAt(z);
   if(w<.59||h2(id,n,9452)>.53+.47*w)continue;
   const laneW=Math.sin(z*.038+1.2);
   const off=tier===0?16+3.8*h2(id,n,9453)+1.2*laneW:24+18*h2(id,n,9453)+5*laneW;
   const r=h2(id,n,9454),slot=tier===0?Math.min(2,Math.floor(r*3)):(r<.32?Math.floor(r*9)%3:3+Math.floor(r*4)%2);
   const h=(tier===0?7.9:10.2)+(tier===0?3.6:5.2)*h2(id,n,9455);
   const width=h*(slot<3?.82:.60);
   out.push({tier,off,z,slot,h,width,yaw:h2(id,n,9456)*Math.PI*2});
  }
 }
 return out;
}
// Layered bilateral woodland enclosure candidates strictly inside the
// existing woodland corridor. Uses only existing tree/shrub/grass/rock pools.
// Callers validate exact tileSurface height, slope, cliff/sea/guardrail/road
// clearance and retaining/harbour reserves before committing any instance.
export function woodlandEnclosureCandidates(id,z0,h2,corridorAt,edgeAt){
 const canopy=[],understory=[],rocks=[];
 const maxW=corridorAt(z0+L*.5);
 // Quick reject for tiles completely outside the woodland corridor.
 if(maxW<=.01&&corridorAt(z0+12)<=.01&&corridorAt(z0+L-12)<=.01)return {canopy,understory,rocks};
 const heroZone=z=>z>-2055&&z<-1978;
 const oliveGap=(o,z)=>Math.abs(z+2025.022)<9&&o>14&&o<23;
 // Canopy tiers: [count, side, minOff, maxOff, minH, maxH, coniferBias, tierTag, seedBase]
 const canopyTiers=[
  [20,-1,10.6,14.8,13.5,19.5,.74,'L0',9610],
  [14,-1,15.0,26.0,15.0,21.5,.66,'L1',9620],
  [24, 1,11.8,16.8,15.0,22.0,.62,'R0',9630],
  [26, 1,17.2,29.0,16.0,23.5,.58,'R1',9640],
  [22, 1,29.5,47.0,17.0,25.0,.64,'R2',9650]
 ];
 for(const [count,side,minO,maxO,minH,maxH,coniferBias,tier,seed] of canopyTiers){
  for(let i=0;i<count;i++){
   const z=z0+L*(i+.15+.70*h2(id,i,seed))/count;
   const w=corridorAt(z);if(w<.08||h2(id,i,seed+1)>.16+.84*w)continue;
   if(side<0&&tier==='L0'&&woodlandSeaWindow(z)<.24)continue;
   const edge=edgeAt(z);
   let o;
   if(side<0){
    const maxLand=edge-(tier==='L0'?1.15:1.6);
    if(maxLand<=minO+.4)continue;
    o=-(minO+Math.min(maxO-minO,maxLand-minO)*h2(id,i,seed+2));
   }else{
    o=minO+(maxO-minO)*h2(id,i,seed+2)+1.4*Math.sin(z*.034+seed);
    if(oliveGap(o,z))continue;
   }
   const r=h2(id,i,seed+3),conifer=r<coniferBias;
   const slot=conifer?(3+Math.floor(h2(id,i,seed+4)*2)):Math.floor(h2(id,i,seed+4)*3);
   const scale=.82+.18*w;
   const h=(minH+(maxH-minH)*h2(id,i,seed+5))*scale;
   const aspect=conifer?(.48+.08*h2(id,i,seed+6)):(side<0?.62+.10*h2(id,i,seed+6):.70+.12*h2(id,i,seed+6));
   const width=h*aspect;
   const clear=Math.abs(o)-width*.52;
   if(clear<8.65)continue;
   const baseTint=tier==='L1'||tier==='R1'||tier==='R2'?.56:.64;
   const k=clamp(baseTint+.24*h2(id,i,seed+7),.52,.92);
   canopy.push({slot,o,z,w:width,h,yaw:h2(id,i,seed+8)*Math.PI*2,k,tier});
  }
 }
 // Dense low-to-mid understory shrubs (slot 5) and deep floor herbs/grass (slots 6,7).
 // Keep shrubs in the hero-hazel window under 1.0m so hero hazel selection is preserved.
 const shrubTiers=[
  [24,-1,9.2,17.5,9670],
  [38, 1,9.6,25.5,9680]
 ];
 for(const [count,side,minO,maxO,seed] of shrubTiers){
  for(let i=0;i<count;i++){
   const z=z0+L*(i+.12+.76*h2(id,i,seed))/count;
   const w=corridorAt(z);if(w<.12||h2(id,i,seed+1)>.18+.82*w)continue;
   const edge=edgeAt(z);
   let o;
   if(side<0){
    const maxLand=edge-.95;if(maxLand<=minO+.25)continue;
    o=-(minO+Math.min(maxO-minO,maxLand-minO)*Math.pow(h2(id,i,seed+2),1.25));
   }else{
    o=minO+(maxO-minO)*Math.pow(h2(id,i,seed+2),1.35);
   }
   const tall=side>0&&o>14.5&&!heroZone(z)&&h2(id,i,seed+3)<.34;
   const h=tall?(1.20+1.45*h2(id,i,seed+4)):(.60+.36*h2(id,i,seed+4));
   const width=h*(1.18+.30*h2(id,i,seed+5));
   if(Math.abs(o)-width*.52<8.60)continue;
   const k=clamp(.46+.30*h2(id,i,seed+6),.44,.80);
   understory.push({slot:5,o,z,w:width,h,yaw:h2(id,i,seed+7)*Math.PI*2,k,side});
  }
 }
 const herbTiers=[
  [32,-1,8.95,16.5,9710],
  [48, 1,9.15,22.0,9720]
 ];
 for(const [count,side,minO,maxO,seed] of herbTiers){
  for(let i=0;i<count;i++){
   const z=z0+L*(i+.08+.84*h2(id,i,seed))/count;
   const w=corridorAt(z);if(w<.10||h2(id,i,seed+1)>.20+.80*w)continue;
   const edge=edgeAt(z);
   let o;
   if(side<0){
    const maxLand=edge-.75;if(maxLand<=minO+.2)continue;
    o=-(minO+Math.min(maxO-minO,maxLand-minO)*Math.pow(h2(id,i,seed+2),1.3));
   }else{
    o=minO+(maxO-minO)*Math.pow(h2(id,i,seed+2),1.3);
   }
   const isWarm=h2(id,i,seed+3)<.26;
   const slot=isWarm?6:7;
   const h=(isWarm?.42:.34)+(.52*h2(id,i,seed+4));
   const width=h*(isWarm?1.18:1.30);
   if(Math.abs(o)-width*.52<8.55)continue;
   const k=isWarm?clamp(.55+.26*h2(id,i,seed+5),.50,.84):clamp(.42+.24*h2(id,i,seed+5),.38,.70);
   understory.push({slot,o,z,w:width,h,yaw:h2(id,i,seed+6)*Math.PI*2,k,side});
  }
 }
 // Mossy broken boulders nestled safely behind the guardrail (left) and
 // along the wooded bank toe/ditch (right). Embedded deeply to read as outcrop.
 const rockTiers=[
  [14,-1,9.75,12.8,.55,1.85,.28,.72,9760],
  [16, 1,10.0,17.5,.65,2.40,.34,.92,9770]
 ];
 for(const [count,side,minO,maxO,minR,maxR,minH,maxH,seed] of rockTiers){
  for(let i=0;i<count;i++){
   const z=z0+L*(i+.16+.68*h2(id,i,seed))/count;
   const w=corridorAt(z);if(w<.16||h2(id,i,seed+1)>.16+.84*w)continue;
   const edge=edgeAt(z);
   const rx=minR+(maxR-minR)*h2(id,i,seed+2);
   const rz=rx*(.85+.55*h2(id,i,seed+3));
   const ry=minH+(maxH-minH)*h2(id,i,seed+4);
   const pad=1.25*Math.max(rx,rz);
   let o;
   if(side<0){
    const maxLand=edge-1.05;if(maxLand<=minO+.25)continue;
    o=-(Math.max(minO,8.62+pad)+Math.max(0,Math.min(maxO,maxLand)-Math.max(minO,8.62+pad))*h2(id,i,seed+5));
    if(o < -maxLand||Math.abs(o)-pad<8.55)continue;
   }else{
    o=Math.max(minO,8.65+pad)+(maxO-minO)*Math.pow(h2(id,i,seed+5),1.15);
    if(Math.abs(o)-pad<8.55)continue;
   }
   const moss=h2(id,i,seed+6);
   rocks.push({
    o,z,rx,ry,rz,
    yaw:h2(id,i,seed+7)*Math.PI*2,
    tilt:(h2(id,i,seed+8)-.5)*.65,
    rgb:[mix(.36,.50,moss),mix(.46,.61,moss),mix(.32,.43,moss)]
   });
  }
 }
 return {canopy,understory,rocks};
}
