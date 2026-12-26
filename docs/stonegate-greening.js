import { roadX } from './road.js';
import { STONEGATE_CHUNK_IDS, STONEGATE_Z_START, STONEGATE_Z_END, isStonegateChunk, stonegateOffset } from './stonegate-route.js';
import { stonegateReserved } from './stonegate-terrain.js';
import { createStemIndex } from './coastal-planting.js';

const L=192, Z0=Math.min(...STONEGATE_CHUNK_IDS)*L, Z1=(Math.max(...STONEGATE_CHUNK_IDS)+1)*L;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
const hash=(x,z,salt)=>{
 let h=Math.imul(x|0,0x1f123bb5)^Math.imul(z|0,0x5f356495)^Math.imul(salt|0,0x6c8e9cf5);
 h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967296;
};
function field(x,z,cell,seed){
 const a=x/cell,b=z/cell,i=Math.floor(a),j=Math.floor(b),u=smooth(0,1,a-i),v=smooth(0,1,b-j);
 return mix(mix(hash(i,j,seed),hash(i+1,j,seed),u),mix(hash(i,j+1,seed),hash(i+1,j+1,seed),u),v);
}
export function stonegateMeadowFields(x,z){
 const warp=(field(x,z,39,15801)-.5)*19;
 const macro=field(.89*x+.46*z+warp,.89*z-.46*x-warp,31,15802);
 const middle=field(.72*x-.69*z+warp*.35,.72*z+.69*x,9.5,15803);
 return {macro,middle,grove:smooth(.18,.79,.74*macro+.26*middle)};
}
function lateral(z,o){return o-stonegateOffset(clamp(z,STONEGATE_Z_END,STONEGATE_Z_START));}
export function stonegateHillsideWeight(o,z,pad=0){
 if(!(z>Z0&&z<Z1&&o>8.6+1.2*pad&&o<245))return 0;
 if(stonegateReserved(o,z,pad+.65))return 0;
 // Fade only at the outer ends of the two-chunk area. The shared seam is not a fade boundary.
 const longitudinal=smooth(0,31,z-Z0)*smooth(0,31,Z1-z);
 return longitudinal*smooth(7.2+pad,11.8+pad,lateral(z,o))*(1-smooth(135,245,o));
}
export const STONEGATE_GREEN_LIMITS=Object.freeze({treesPerTile:150,shrubsPerTile:145,trianglesPerCard:6});

function tintHillside(tile,water,allowed){
 const g=tile.ground,p=g.p,c=g.c,s=g.sward,f=g.floor,cl=g.cliff,stride=tile.terrainStride;
 if(!s||!f||!cl||p.length!==3*stride*(tile.terrainCount+1))return 0;
 const marker=g.habitat||new Float32Array(p.length/3);
 let touched=0;
 for(let i=0;i<p.length/3;i++){
  const j=i*3,k=i*2,slot=i%stride;
  if(slot===0||slot===stride-1||cl[k]>=.045||f[k+1]>.025||p[j+1]<=water+.65)continue;
  const x=p[j],z=p[j+2],o=x-roadX(z),w=stonegateHillsideWeight(o,z);
  if(w<.012||!allowed(o,z,0))continue;
  // Adjacent columns belong to the same terrain row, including the common chunk seam.
  const left=(p[j+1]-p[j-2])/Math.max(.01,p[j]-p[j-3]);
  const right=(p[j+4]-p[j+1])/Math.max(.01,p[j+3]-p[j]);
  const slope=Math.max(Math.abs(left),Math.abs(right));
  const gentle=1-smooth(.65,1.36,slope),rockFade=1-smooth(.002,.045,cl[k]);
  const gate=w*gentle*rockFade;
  if(gate<.015)continue;
  const {macro,middle,grove}=stonegateMeadowFields(x,z);
  const islands=smooth(.16,.79,.68*macro+.32*middle),shade=.48+.52*islands;
  // Linear color, deliberately subdued in the wooded pockets and varied on meadow edges.
  const grass=[mix(.100,.155,middle),mix(.205,.310,shade),mix(.049,.095,macro)];
  const colorBlend=gate*(.46+.39*islands);
  for(let channel=0;channel<3;channel++)c[j+channel]=mix(c[j+channel],grass[channel],colorBlend);
  s[k]=mix(s[k],Math.max(s[k],.41+.51*islands),gate*.92);
  s[k+1]=mix(s[k+1],.77+.19*grove,gate*.90);
  marker[i]=Math.max(marker[i],gate*(.42+.39*shade));
  touched++;
 }
 if(touched)g.habitat=marker;
 return touched;
}
function slopeAt(surface,x,z,r){
 const gx=(surface(x+r,z)-surface(x-r,z))/(2*r),gz=(surface(x,z+r)-surface(x,z-r))/(2*r);
 return Math.hypot(gx,gz);
}
function rockClear(rocks,x,z,r){
 return !rocks.some(([rx,,rz,w,,len])=>Math.hypot(x-rx,z-rz)<r+Math.max(w,len)*1.4);
}
function plantsOnTile(tile,z0,surface,water,allowed){
 const existing=[...tile.plants,...(tile.landmarkGroves?.members||[]),...(tile.woodlandCanopy||[]),...(tile.woodlandUnderstory||[])];
 const stems=createStemIndex(existing),rocks=[...tile.rocks,...(tile.woodlandRocks||[])];
 let minX=Infinity,maxX=-Infinity;
 for(let z=z0;z<=z0+L;z+=8){const x=roadX(z);minX=Math.min(minX,x);maxX=Math.max(maxX,x);}
 minX+=8;maxX+=180;
 const results={trees:[],shrubs:[]};
 for(const kind of ['trees','shrubs']){
  const tree=kind==='trees',step=tree?6.4:3.05,seed=tree?15840:15860,margin=tree?2.25:1.25,candidates=[];
  for(let iz=Math.floor(z0/step)-1;iz<=Math.ceil((z0+L)/step)+1;iz++){
   for(let ix=Math.floor(minX/step)-1;ix<=Math.ceil(maxX/step)+1;ix++){
    const x=(ix+.5+(hash(ix,iz,seed)-.5)*.76)*step,z=(iz+.5+(hash(ix,iz,seed+1)-.5)*.76)*step;
    if(z<=z0+margin||z>=z0+L-margin)continue;
    const o=x-roadX(z),band=lateral(z,o);
    if(band<9||o>175)continue;
    const {macro,middle,grove}=stonegateMeadowFields(x,z),u=hash(ix,iz,seed+2),size=hash(ix,iz,seed+3);
    // Mature groups occupy broad moist hillside islands. Lower shrubs fill
    // broken edges, not a uniform carpet or rows of equally-sized trees.
    const h=tree?mix(4.0,9.2,size)*mix(.86,1.09,grove):mix(.68,2.3,size)*mix(.86,1.10,middle);
    const species=hash(ix,iz,seed+4);
    const slot=tree?(species<.36?0:species<.63?1:species<.84?3:4):5;
    const width=h*(tree?(slot<3?1.15:.78):1.48),pad=width*.56;
    const weight=stonegateHillsideWeight(o,z,pad);
    if(weight<.12||!allowed(o,z,pad))continue;
    const density=tree?(.09+.58*grove+.12*middle):(.10+.22*grove+.26*(1-Math.abs(2*macro-1)));
    if(u>density*weight)continue;
    const y=surface(x,z),slope=slopeAt(surface,x,z,tree?.55:.38);
    if(!Number.isFinite(y)||y<=water+.65||slope>(tree?.88:1.16))continue;
    const rootRadius=Math.min(tree?2.15:1.05,width*(tree?.18:.24));
    if(!rockClear(rocks,x,z,rootRadius))continue;
    const rotation=hash(ix,iz,seed+5)*2*Math.PI,pigment=.78+.22*hash(ix,iz,seed+6);
    candidates.push({x,y,z,width,h,slot,rotation,pigment,rootRadius,rank:hash(ix,iz,seed+7)+.52*smooth(60,165,o)});
   }
  }
  candidates.sort((a,b)=>a.rank-b.rank);
  for(const p of candidates){
   if(results[kind].length>=STONEGATE_GREEN_LIMITS[tree?'treesPerTile':'shrubsPerTile'])break;
   if(!stems.accept(p.x,p.z,p.rootRadius))continue;
   results[kind].push([p.slot,p.x,p.y-.05,p.z,p.width,p.h,p.rotation,p.pigment]);
  }
 }
 return results;
}
export function buildStonegateGreening(tile,{z0,surface,water,allowed}){
 if(tile.mobile||!tile.stonegate||!isStonegateChunk(tile.id)||typeof surface!=='function'||typeof allowed!=='function')return null;
 const vertices=tintHillside(tile,water,allowed),plants=plantsOnTile(tile,z0,surface,water,allowed);
 return {vertices,trees:plants.trees,shrubs:plants.shrubs};
}

// Append after every baseline/grove/woodland instance. Existing scenery never
// loses a slot; no new mesh, asset, shader, or draw is created by this pass.
export function appendStonegateGreening(world){
 if(world.quality!=='high'||world.stonegatePreview!==true)return {trees:0,shrubs:0};
 const count={trees:0,shrubs:0};
 for(const id of STONEGATE_CHUNK_IDS){
  const t=world.tiles.get(id);if(!t||t.mobile||!t.stonegateGreening)continue;
  for(const kind of ['trees','shrubs']){
   for(const [s,x,y,z,width,h,yaw,k] of t.stonegateGreening[kind]){
    const m=world.foliage[s];if(!m||m.count>=m.instanceMatrix.count)continue;
    world.obj.position.set(x,y,z);world.obj.rotation.set(0,yaw,0);world.obj.scale.set(width,h,width);world.obj.updateMatrix();
    m.setMatrixAt(m.count,world.obj.matrix);world.col.setRGB(k*.94,k,k*.94);m.setColorAt(m.count++,world.col);count[kind]++;
   }
  }
 }
 return count;
}
