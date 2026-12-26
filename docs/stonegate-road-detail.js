// Stonegate rural road finish. One existing prop batch: paint, gravel verge,
// guideposts and tiny drain grilles. No new physics, texture, draw or road.
import {roadX} from './road.js';
import {stonegateShoulderVisual} from './stonegate-shoulder-material.js';
import {STONEGATE_CHUNK_IDS,STONEGATE_ASPHALT_HALF_WIDTH,sampleStonegateAtZ} from './stonegate-route.js';
import {stonegateChunkMesh,stonegateRibbonContains} from './stonegate-render.js';
const H=STONEGATE_ASPHALT_HALF_WIDTH,finite=Number.isFinite,mix=(a,b,t)=>a+(b-a)*t,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const sm=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
export const STONEGATE_PAINT_LIFT=.016,STONEGATE_MARK_HALF=.052,STONEGATE_EDGE_CENTER=H-.20;
export const STONEGATE_DASH_PERIOD=12,STONEGATE_DASH_LENGTH=3.4,STONEGATE_C1_CLEAR=.95;
const C1_H=7.5,SEAM=-6720;
const c1x=z=>{const q=Math.floor(z/6)*6;return mix(roadX(q),roadX(q+6),(z-q)/6);};
const dist2=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const meshPoint=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
// Cached exact asphalt triangles for independent height probes. Includes both
// chunks, so a seam point never relies on an extrapolated analytic surface.
const bins=new Map();for(const id of STONEGATE_CHUNK_IDS){const m=stonegateChunkMesh(id);for(let i=0;i<m.indices.length;i+=3){const p=m.indices.slice(i,i+3).map(k=>m.positions[k]),lo=Math.floor((Math.min(...p.map(v=>v[2]))-.002)/4),hi=Math.floor((Math.max(...p.map(v=>v[2]))+.002)/4);for(let k=lo;k<=hi;k++){if(!bins.has(k))bins.set(k,[]);bins.get(k).push(p);}}}
export function stonegateDetailHeight(x,z){for(const [a,b,c] of bins.get(Math.floor(z/4))||[]){const bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2],det=bx*cz-bz*cx;if(Math.abs(det)<1e-12)continue;const s=((x-a[0])*cz-(z-a[2])*cx)/det,t=(bx*(z-a[2])-bz*(x-a[0]))/det;if(s>=-1e-6&&t>=-1e-6&&s+t<=1+1e-6)return a[1]+s*(b[1]-a[1])+t*(c[1]-a[1]);}return null;}
function row(mesh,i){const L=mesh.positions[2*i],R=mesh.positions[2*i+1],gap=L[0]-c1x(L[2])-C1_H;return {L,R,gap,full:Math.abs(dist2(L,R)-2*H)<.015&&gap>=STONEGATE_C1_CLEAR};}
function rowAt(mesh,z){let i=0;while(i+1<mesh.stations.length-1&&mesh.stations[i+1]<z)i++;const a=row(mesh,i),b=row(mesh,i+1),t=clamp((z-mesh.stations[i])/(mesh.stations[i+1]-mesh.stations[i]),0,1);return {L:meshPoint(a.L,b.L,t),R:meshPoint(a.R,b.R,t),gap:mix(a.gap,b.gap,t),full:a.full&&b.full};}
function ribbonPoint(r,d){const p=meshPoint(r.L,r.R,(d+H)/(2*H)),y=stonegateDetailHeight(p[0],p[2]);return y===null?null:[p[0],y+STONEGATE_PAINT_LIFT,p[2]];}
function quadSafe(q){if(q.some(v=>v===null||!v.every(finite)))return false;for(const [a,b,c] of [[q[0],q[1],q[3]],[q[1],q[2],q[3]]])for(const [u,v] of [[0,0],[1,0],[0,1],[.5,0],[0,.5],[.5,.5],[1/3,1/3]]){const p=a.map((x,k)=>x+(b[k]-x)*u+(c[k]-x)*v),h=stonegateDetailHeight(p[0],p[2]);if(h===null||p[1]-h<.007||p[1]-h>.027||p[0]-c1x(p[2])<C1_H+.5)return false;}return true;}
// All paint is located inside the exact rendered asphalt triangles and uses
// the same orientation/diagonal as the canonical ribbon. Widths are metres.
function paintQuad(b,a,c,lo,hi,color){const q=[ribbonPoint(a,lo),ribbonPoint(c,lo),ribbonPoint(c,hi),ribbonPoint(a,hi)];if(!quadSafe(q))return false;b.face(...q,color);return true;}
function range(b,start){return {vertexStart:start[0],vertexCount:b.p.length/3-start[0],indexStart:start[1],indexCount:b.i.length-start[1]};}
const mark=b=>[b.p.length/3,b.i.length];
// Road shoulders already have canonical mesh rows from Stage A1. Reuse them
// exactly, without modifying pavement or terrain, seating gravel 25â€“40mm
// below the asphalt and above the 60mm lowered bench. Fade at open junctions.
function shoulderQuad(b,mesh,i,side,a,c,col,highBase){const n=mesh.stations.length,base=side===0?0:2*n,p=mesh.shoulders.positions,aa=base+2*i,cc=aa+2;const strip=(j,r)=>{const f=sm(STONEGATE_C1_CLEAR,STONEGATE_C1_CLEAR+2.,r.gap),inner=side===0?p[j+1]:p[j],outer=side===0?p[j]:p[j+1],o=meshPoint(inner,outer,f);return [[inner[0],inner[1]-.025,inner[2]],[o[0],o[1]-.025-.015*f,o[2]]];};const [ai,ao]=strip(aa,a),[ci,co]=strip(cc,c);if(dist2(ai,ao)<.006&&dist2(ci,co)<.006)return false;const q=side===0?[ao,co,ci,ai]:[ai,ci,co,ao];const first=b.p.length/3;let emitted;
 if(dist2(ai,ao)<.006){emitted=[q[0],q[1],q[2]];b.tri(...emitted,col);}
 else if(dist2(ci,co)<.006){emitted=[q[0],q[1],q[3]];b.tri(...emitted,col);}
 else{emitted=q;b.face(...q,col);}
 // Same actual vertices/triangles, only High's existing material tag/tint.
 if(highBase&&b.stone)for(let k=0;k<emitted.length;k++){
  const p=emitted[k],v=(first+k)*3,d=stonegateShoulderVisual(p,p===ao||p===co);
  b.stone[v]=d.uv[0];b.stone[v+1]=d.uv[1];b.stone[v+2]=d.tag;
  for(let j=0;j<3;j++)b.c[v+j]=highBase[j]*d.tone;
 }
 return true;}
function at(s,d,u=0){return [s.x+s.normalX*d-s.tangentX*u,s.z+s.normalZ*d-s.tangentZ*u];}
function siteClear(s,ds,us){for(const d of ds)for(const u of us){const [x,z]=at(s,d,u);if(stonegateRibbonContains(x,z)||x-c1x(z)<C1_H+.8)return false;}return true;}
function support(s,d,hx,hz,surface,id){let lo=Infinity,hi=-Infinity;for(const u of [-hz,0,hz])for(const v of [-hx,0,hx]){const [x,z]=at(s,d+v,u);if(Math.floor(z/192)!==id)return null;const y=surface(x,z);if(!finite(y))return null;lo=Math.min(lo,y);hi=Math.max(hi,y);}return hi-lo<=.13?{lo,hi}:null;}
function addPost(b,s,d,site,box,tint){const [x,z]=at(s,d),angle=Math.atan(s.dxDz),y=site.lo-.025;box(b,x,y+.45,z,.13,.90,.13,tint(0xdfdac6),angle);box(b,x,y+.75,z,.136,.20,.136,tint(0x3b403b),angle);for(const u of [-.071,.071]){const [rx,rz]=at(s,d,u);box(b,rx,y+.755,rz,.080,.090,.024,tint(u<0?0xba5138:0xe3d0a1),angle);}return {x,y,z,angle,lateral:d,station:s.z,supportMin:site.lo,supportMax:site.hi};}
function terrainQuad(b,s,dl,dh,ul,uh,surface,lift,col){const pts=[[dl,ul],[dl,uh],[dh,uh],[dh,ul]].map(([d,u])=>{const [x,z]=at(s,d,u);return [x,surface(x,z)+lift,z];});if(pts.some(x=>!x.every(finite)))return false;b.face(...pts,col);return true;}
export function buildStonegateDetails(tile,id,mobile,{surface,box,tint,mult}){
 const mesh=stonegateChunkMesh(id);if(!mesh||!tile.stonegate||!tile.prop||!surface||tile.cottage||tile.beacon||tile.yacht||tile.townProps)return null;
 const b=tile.prop,start=mark(b),rows=mesh.stations.map((_,i)=>row(mesh,i)),safe=[];
 for(let i=0;i<rows.length-1;i++)if(rows[i].full&&rows[i+1].full)safe.push(i);
 const stats={id,mobile,segments:safe.length,centerQuads:0,edgeQuads:0,shoulderQuads:0,repairQuads:0,posts:[],drains:[],seamPoints:[],ranges:{}};
 let begins=mark(b);for(const i of safe){const a=rows[i],c=rows[i+1],z0=mesh.stations[i],z1=mesh.stations[i+1],tone=.94+.06*Math.sin((z0+z1)*.17+1.2);for(const side of [0,1])if(shoulderQuad(b,mesh,i,side,a,c,mult(tint(0x978e79),tone),mobile?null:tint(0x978e79)))stats.shoulderQuads++;}
 stats.ranges.shoulder=range(b,begins);
 begins=mark(b);for(const i of safe){const a=rows[i],c=rows[i+1],z0=mesh.stations[i],z1=mesh.stations[i+1],tone=.955+.045*Math.sin((z0+z1)*.24);for(const side of [-1,1]){const center=side*STONEGATE_EDGE_CENTER;if(paintQuad(b,a,c,center-.044,center+.044,mult(tint(0xc7c3ad),tone)))stats.edgeQuads++;}
  const k0=Math.floor(z0/STONEGATE_DASH_PERIOD),k1=Math.floor(z1/STONEGATE_DASH_PERIOD);for(let k=k0;k<=k1;k++){const lo=Math.max(z0,k*STONEGATE_DASH_PERIOD+1.4),hi=Math.min(z1,k*STONEGATE_DASH_PERIOD+1.4+STONEGATE_DASH_LENGTH);if(hi-lo<.02)continue;const r0=rowAt(mesh,lo),r1=rowAt(mesh,hi);if(paintQuad(b,r0,r1,-STONEGATE_MARK_HALF,STONEGATE_MARK_HALF,mult(tint(0xdedac5),tone)))stats.centerQuads++;}
 }
 stats.ranges.paint=range(b,begins);
 // Explicit seam probes use the shared canonical row, regardless of chunk
 // ownership. No paint at the exact seam unless the global dash is active.
 if(mesh.stations.includes(SEAM)){const r=row(mesh,mesh.stations.indexOf(SEAM));if(r.full)for(const d of [-STONEGATE_EDGE_CENTER-.044,-STONEGATE_EDGE_CENTER+.044,STONEGATE_EDGE_CENTER-.044,STONEGATE_EDGE_CENTER+.044])stats.seamPoints.push(ribbonPoint(r,d));}
 begins=mark(b);if(!mobile)for(let z=Math.ceil(mesh.zMinStation/24)*24+7;z<mesh.zMaxStation-2;z+=24){if(z<mesh.zMinStation+2)continue;const r0=rowAt(mesh,z-.72),r1=rowAt(mesh,z+.55);if(!r0.full||!r1.full)continue;const d=(Math.round(z/24)%2?1:-1)*1.74;if(paintQuad(b,r0,r1,d-.30,d+.27,tint(0x60615a)))stats.repairQuads++;}
 stats.ranges.repair=range(b,begins);
 begins=mark(b);const period=mobile?70:35;for(let z=Math.ceil(mesh.zMinStation/period)*period+12;z<mesh.zMaxStation-3;z+=period){if(z<mesh.zMinStation+3||!rowAt(mesh,z).full)continue;const s=sampleStonegateAtZ(z);if(!s)continue;for(const d of [-4.55,4.55]){if(!siteClear(s,[d-.12,d+.12],[-.12,.12]))continue;const site=support(s,d,.09,.10,surface,id);if(site)stats.posts.push(addPost(b,s,d,site,box,tint));}}
 stats.ranges.posts=range(b,begins);
 // Two small surface-level drainage inspection grilles total (High only).
 // They are purely visual, outside all playable/asphalt space, not holes.
 begins=mark(b);if(!mobile)for(let z=Math.ceil(mesh.zMinStation/80)*80+39;z<mesh.zMaxStation-3;z+=80){if(z<mesh.zMinStation+3||!rowAt(mesh,z).full||stats.posts.some(p=>Math.abs(p.station-z)<2))continue;const s=sampleStonegateAtZ(z),d=4.86;if(!s||!siteClear(s,[d-.25,d+.25],[-.38,.38])||!support(s,d,.25,.38,surface,id))continue;const first=mark(b);if(!terrainQuad(b,s,d-.25,d+.25,-.38,.38,surface,.012,tint(0x69675d)))continue;for(let u=-.27;u<=.271;u+=.108)terrainQuad(b,s,d-.194,d+.194,u-.018,u+.018,surface,.017,tint(0x353934));const [x,zz]=at(s,d);stats.drains.push({x,z:zz,station:z,lateral:d,...range(b,first)});break;}
 stats.ranges.drain=range(b,begins);
 return {...stats,...range(b,start)};
}
