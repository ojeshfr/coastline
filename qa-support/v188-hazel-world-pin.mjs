// Reverse only the byte-pinned V188 bilateral hazel eligibility method for historical source oracles.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export const V185_WORLD_SHA='1d3ab17aecff05b3d4c182562443eba79b7bc1aa13aeb7244171eba4272bbcc2';
export const V188_WORLD_SHA='9e52ff9f6a2a4bc8a3efe69ccb3020e3ba4c8d80a8fa364eeaca9560eb920d5b';
const sha=s=>createHash('sha256').update(s).digest('hex');
const OWNED=" // Conservative eligibility for existing seaward slot-5 cards only. The\n // actual model's ground stool has a 0.404m source radius / 7.005m crown;\n // support is checked on the exact streamed triangle surface, not a slope guess.\n coastalHazelFit(s){\n  if(this.quality!=='high'||!s||s.off>=0)return false;\n  const {x,y,z,w,h}=s,root=this.tiles.get(Math.floor(z/L)),radius=w*.5+.15,foot=w*.404/7.004179683429874+.02;\n  if(!root?.vergeTerrain||root.mobile||root.feature&&root.feature!=='grove'||!Number.isFinite(x+y+z+w+h))return false;\n  if(root.stonegate||root.harbourRockReserve||root.rockfallGallery)return false;\n  const check=(xx,zz)=>{const t=this.tiles.get(Math.floor(zz/L)),o=xx-roadX(zz);\n   if(!t?.vergeTerrain||t.mobile||t.feature&&t.feature!=='grove'||t.stonegate||t.harbourRockReserve||t.rockfallGallery||o>=-8.5||o < -cliffEdge(zz)+.60||reservedScenery(o,zz)||isTownReserved(o,zz,.15)||isRidgeMarketReserved(o,zz,.15))return null;\n   const ground=tileSurface(t,t.id*L,xx,zz);return Number.isFinite(ground)&&ground>WATER+.60?ground:null;\n  };\n  const center=check(x,z);if(center===null||Math.abs(center-y-.05)>.025)return false;\n  const lower=y-.040003256574370885*h/4.494152260639501-.015,upper=y+Math.min(.28,h*.12);\n  for(let i=0;i<16;i++){\n   const a=i*TAU/16,dx=Math.cos(a),dz=Math.sin(a);\n   if(check(x+radius*dx,z+radius*dz)===null)return false;\n   const f=check(x+foot*dx,z+foot*dz);if(f===null||f<lower||f>upper)return false;\n  }\n  // Do not substitute a real rooted stool through a nearby existing boulder.\n  for(const tid of [root.id-1,root.id,root.id+1]){const t=this.tiles.get(tid);if(!t)continue;\n   for(const bank of [t.rocks||[],t.woodlandRocks||[]])for(const r of bank){\n    const [rx,ry,rz,sx,sy,sz]=r;if(!Number.isFinite(rx+ry+rz+sx+sy+sz))return false;\n    if(Math.hypot(rx-x,rz-z)<Math.max(sx,sz)+foot+.15&&ry+sy>lower&&ry-sy<upper)return false;\n   }\n  }\n  return true;\n }\n";
export function reverseV188HazelWorld(src){
 const s=src.replaceAll('\r\n','\n'),h=sha(s);
 if(h===V185_WORLD_SHA)return s;
 assert.equal(h,V188_WORLD_SHA,'exact standalone V188 world before reversing hazel');
 assert.equal(s.split(OWNED).length,2,'exact single V188 coastalHazelFit method');
 const restored=s.replace(OWNED,'');
 assert.equal(sha(restored),V185_WORLD_SHA,'exact V185 world restored without V188 hazel method');
 return restored;
}
