/* Original, physically recessed coastal woodland. Existing V17 habitat field
   sets broad geographic rhythm; metre road and terrain coastline unchanged. */
import {coastRegion} from './coast-regions.js';
const mix=(a,b,t)=>a+(b-a)*t,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),sm=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
export function woodlandPocket(z,village=0,bridge=0){return sm(.58,.855,coastRegion(z).woodland)*(1-sm(.02,.40,village))*(1-sm(.01,.12,bridge));}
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
const humus=hue(0x655d47),wet=hue(0x505c40),meadow=hue(0x79794d),dirt=hue(0x8e8064),shale=hue(0x827e69),dust=hue(0xa09379);
export function woodlandColor(o,z,height,base,noiseFn,slope,village=0,bridge=0){
 if(o<=8.8||o>=105)return base;const w=woodlandPocket(z,village,bridge);if(w<=.00001)return base;
 // Forest floor darkens under broad canopy islands; dark soil and green
 // understory alternate in curved patches over irregular drainage swales.
 const n=noiseFn(o*.14,z*.048,9442),m=noiseFn(o*.038,z*.019,9443),f=noiseFn(o*.07,z*.063,9444);
 const shade=sm(.28,.76,m*.75+n*.25),patch=sm(.27,.72,n*.55+f*.45);
 let wood=blend(blend(meadow,wet,shade*.79),humus,patch*.73);
 const mineral=sm(.25,.78,slope)*(.48+.42*n);
 wood=blend(wood,blend(dirt,shale,.63+n*.24),mineral);
 const verge=sm(8.8,9.2,o)*(1-sm(10.1+1.7*m,12.8+2.2*m,o));
 wood=blend(wood,blend(dust,dirt,.40+.48*n),verge*.9);
 return blend(base,wood,w*sm(8.8,10.1,o)*(1-sm(75,105,o)));
}
// Separate near trunks and mid-forest clusters. Spacing and species mix
// are original, deterministic and keyed to actual geographic pocket depth.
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
