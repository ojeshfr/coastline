/* Coastal road environment. Original geometry and local CC0 photographic
   surface maps. No GIS tiles, runtime CDN hosts or external fetches.
   Metres, Y up, -Z ahead. See assets/environment/ATTRIBUTION.txt. */
import {swardTag,createSwardUniforms,SWARD_FILES,SWARD_GLSL} from './sward-material.js';
import {inTownSward,townHillsidePigment,townSlopeSward} from './town-hillside-pigment.js';
import { GroundCover, plantCover, plantTownHillside } from './groundcover.js';
import {FoliageViews} from './foliage-views.js';
import {OliveHero,planOliveAnchor} from './olive-hero.js';
import {HazelNear} from './hazel-near.js';
import {createLandmarkGroves,appendGrovePool} from './landmark-groves.js';
import {successionPockets} from './succession-pockets.js';
import {refineWoodlandSubstrate} from './woodland-ground-fields.js';
import {coastalCandidates,createStemIndex} from './coastal-planting.js';
import { VergeDetail } from './verge-detail.js';
import {setCanopyLight} from './canopy-light.js';
import { coastRegion, regionalTerraceHeight,regionalTerrainColor,regionalTree,terraceBreaks } from './coast-regions.js';
import { isTownChunk, townWeight, townShelfHeight, townHighHillsideHeight, isTownReserved, buildCoastalTown } from './coastal-town.js';
import { isRidgeMarketChunk, ridgeMarketWeight, ridgeMarketShelfHeight, isRidgeMarketReserved, buildRidgeMarket } from './ridge-market.js';
import { branchShelfHeight, buildTownBranchGeometry } from './town-branch-render.js';
import { ridgeSpurShelfHeight, buildRidgeSpurGeometry, ridgeSpurStations, ridgeSpurMeshHeight } from './ridge-spur-render.js';
// Stonegate stays private: nothing below runs unless the host sets stonegatePreview === true.
import { isStonegateChunk } from './stonegate-route.js';
import { buildStonegateGeometry } from './stonegate-render.js';
import {buildStonegateDetails} from './stonegate-road-detail.js';
import {decorateStonegateShoulderMaterial} from './stonegate-shoulder-material.js';
import { stonegateStations, stonegateMeshHeight, stonegateBenchWeight, stonegateReserved } from './stonegate-terrain.js';
import { buildStonegateGreening, appendStonegateGreening } from './stonegate-greening.js';
import {buildStonegateUnderstory} from './stonegate-understory.js';
import { woodlandPocket, woodlandCorridor, woodlandHeight, woodlandColor, woodlandStand, woodlandEnclosureCandidates } from './woodland-pocket.js';
// Shared bounded directional woodland-valley GLSL (zero texture fetches, exits
// immediately outside u in [8.90, 12.22]). High desktop materials only.
const WOOD_VALLEY_GLSL=`
float coastWoodCorridor(float z){
 float u=mod(-z/192.,18.);
 if(u<8.90||u>12.22)return 0.;
 return smoothstep(8.90,9.65,u)*(1.-smoothstep(11.68,12.22,u));
}
float coastWoodDapple(vec2 p,vec3 sunDir){
 vec2 sp=p-sunDir.xz*(8.0/max(sunDir.y,.28));
 float a=.5+.5*sin(sp.x*.19+sp.y*.13+.7*sin(sp.y*.063));
 float b=.5+.5*cos(sp.x*.31-sp.y*.23+.9*sin(sp.x*.091+.6));
 float c=.5+.5*sin(sp.x*.085+sp.y*.052+1.4);
 return smoothstep(.28,.82,.42*a+.36*b+.22*c);
}
vec3 coastWoodHaze(vec3 base,vec3 worldPos,vec3 horizon,vec3 sunCol,vec3 sunDir,float mist,float cloud){
 float w=coastWoodCorridor(worldPos.z);if(w<=.001)return base;
 vec3 ray=worldPos-cameraPosition;float d=length(ray);if(d<28.)return base;
 vec3 dir=ray/d;float day=smoothstep(-.08,.18,sunDir.y);
 float fade=smoothstep(28.,185.,d)*w;
 float density=clamp((.12+.22*mist)*fade,0.,.34);
 vec3 coolMist=mix(horizon,horizon*vec3(.82,.94,.91),.62);
 float fwd=pow(max(dot(dir,sunDir),0.),6.)*(1.-.72*cloud)*day;
 coolMist+=sunCol*fwd*.16;
 return mix(base,coolMist,density);
}
`;
import {createWayfindingAtlas,regionEntry,regionAtlasUV,planHarbourEntrySign} from './wayfinding.js';
import { CottageHero, planCottageSite, appendCottageFooting, arrangeCottageIndices } from './cottage-hero.js';
import { LighthouseHero, planBeacon, moveBeaconIndices } from './lighthouse-hero.js';
import { YachtHero, planYacht } from './yacht-hero.js';
import { TownPhotorealProps, reorderTownPropIndices } from './town-photoreal-props.js';
import { TownPeople } from './town-people.js';
import {TownScanLamps,registerScanLampFallback} from './town-scan-lamps.js';
import {ShoreBoulders} from './shore-boulder-model.js';
import {ViaGritBin} from './via-grit-bin.js';
import {PassFirs,planFirs} from './alpine-firs.js';
import {BERM_SNOW_THRESHOLD,bermWeatherEase,createWinterBermMaterial,buildTileWinterBermGeometry} from './winter-berm.js';
import {createInlandRockMaterial,inlandRockDesktop} from './inland-rock-material.js';
import { LowLandDetail } from './low-land-detail.js';
import * as THREE from './vendor/three.module.js';
import {createCoastalWater,readyWater} from './coastal-water.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { roadX, roadY, roadSlope, roadGrade } from './road.js';
import { L, WATER, SCENIC, scenicKind, scenicWeight, lookoutWeight, bridgeWeight, cliffEdge, beachWidth, ground, overlookSurface, overlookZoneAt, h2, noise, fb } from './offroad-surface.js';
const PI=Math.PI, TAU=2*PI, clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), mix=(a,b,t)=>a+(b-a)*t;
const sm=(a,b,v)=>{let t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)};
function rng(k,n=0){let i=0;return ()=>h2(k,++i,n);}
const tint=(hex)=>{const c=new THREE.Color(hex);return [c.r,c.g,c.b];};
const mult=(a,x)=>[a[0]*x,a[1]*x,a[2]*x]; const blend=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
const sc={sage:tint(0x88916a),olive:tint(0x657549),straw:tint(0xb2a46b),moss:tint(0x576846),sand:tint(0xc3aa89),shale:tint(0x766e63),stone:tint(0xa99a82),soil:tint(0xa39070),gravel:tint(0x938d80),hill:tint(0x636e55),steel:tint(0xa3a8a6),post:tint(0x8c8980),white:tint(0xe6dfc7),amber:tint(0xe28a34),dark:tint(0x455247),pine:tint(0x3d5146)};
function makeCanvas(w,h){if(typeof document!=='undefined'&&document.createElement){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;}if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h);return null;}
function tex(canvas,repeat=false){if(!canvas)return null;const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;if(repeat)t.wrapT=t.wrapS=THREE.RepeatWrapping;t.anisotropy=4;return t;}
function asphalt(source=null){const w=512,h=1024,c=makeCanvas(w,h);if(!c)return null;const g=c.getContext('2d');if(!g)return null;const im=g.createImageData(w,h),d=im.data,r=rng(37), bands=new Float32Array(w);
 // Tile the decoded, local asphalt map into the very same road atlas used
 // by both quality modes. Existing permanent/dashed lane paint stays precise.
 let detail=null;if(source){try{for(let i=0;i<4;i++)for(let j=0;j<12;j++)g.drawImage(source,i*w/4,j*h/12,w/4,h/12);detail=g.getImageData(0,0,w,h).data;}catch{/* procedural fallback */}}
for(let x=0;x<w;x++){let u=x/w,o=(u-.5)*15;let rut=0;for(const v of [-5.25,-1.75,1.75,5.25])for(const off of [-.78,.78])rut+=Math.exp(-((o-v-off)**2)/.17);bands[x]= -4.0*rut+1.4*Math.sin(x*.12)+1.1*Math.cos(x*.27);}
for(let y=0,i=0;y<h;y++){for(let x=0;x<w;x++,i+=4){let grit=r(),v=77+bands[x]+(grit-.5)*18+(r()-.5)*7+2*Math.sin(x/23+Math.sin(y/56))+(grit>.982?11:0);if(detail){const base=(detail[i]*.25+detail[i+1]*.55+detail[i+2]*.20),dv=(v-77)*.73;v=mix(77,base,.87)+dv;}d[i]=v*.97;d[i+1]=v;d[i+2]=v+.7;d[i+3]=255;}}g.putImageData(im,0,0);
g.lineCap='round'; // subtle repairs and tar snakes, not perfect drawn lines
for(let j=0;j<15;j++){let x=r()*w,y=r()*h;g.strokeStyle='rgba(42,43,43,'+(.15+r()*.15)+')';g.lineWidth=.35+r();g.beginPath();g.moveTo(x,y);for(let f=0;f<5+r()*7;f++){x+=(r()-.5)*8;y+=r()*9;g.lineTo(x,y);}g.stroke();}
function paint(offset,width,start,len,col){const x=(offset/15+.5)*w,dx=width/15*w;g.fillStyle=col;g.fillRect(x-dx/2,start,dx,len);for(let k=0;k<len*.6;k++){let px=x+(r()-.5)*dx,py=start+r()*len;g.fillStyle='rgba(71,71,65,'+(.15+.4*r())+')';g.fillRect(px,py,.4+r()*1.25,.4+r()*2.2);}}
paint(-7.02,.13,0,h,'#d4d3c5');paint(7.02,.13,0,h,'#d4d3c5');for(const off of [-.13,.13])paint(off,.12,0,h,'#d9b45e');for(const off of [-3.5,3.5])for(let n=0;n<4;n++)paint(off,.115,n*h/4,3*h/48,'#deded2');return tex(c,true);}
function floraAtlas(){const cell=384,cols=4,rows=2,c=makeCanvas(cols*cell,rows*cell);if(!c)return null;const ctx=c.getContext('2d');if(!ctx)return null;
for(let slot=0;slot<8;slot++){ctx.save();ctx.translate((slot%cols)*cell,Math.floor(slot/cols)*cell);ctx.beginPath();ctx.rect(1,1,cell-2,cell-2);ctx.clip();ctx.scale(cell/512,cell/512);const R=rng(397,slot);const ell=(x,y,rx,ry,angle,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,Math.max(.2,rx),Math.max(.2,ry),angle,0,TAU);ctx.fill();};
function twig(ax,ay,bx,by,w,color){ctx.strokeStyle=color;ctx.lineWidth=w;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(ax,ay);ctx.quadraticCurveTo((ax+bx)/2+Math.sin(ax)*w, (ay+by)/2+w/2,bx,by);ctx.stroke();}
function foliageCluster(x,y,w,h,dry,light=1){const cf=dry?[91,99,65]:[63,86,67];for(let i=0;i<46;i++){const u=R()*TAU,rad=Math.sqrt(R()), dx=Math.cos(u)*w*rad,dy=Math.sin(u)*h*rad;let b=light*(.78+(1-dy/h)*.15+(R()-.5)*.24),rr=(.11+R()*.12)*w;let color='rgb('+[(cf[0]*b)|0,(cf[1]*b)|0,(cf[2]*b)|0].join(',')+')';ell(x+dx,y+dy,rr,rr*(.47+R()*.32),-.2+R()*.4,color);}}
if(slot<3){ // Hand-branched windswept Monterey cypress.
let lean=slot===0?-25:slot===1?21:6,tx=251;twig(tx,505,tx+lean,295,16,'#514e3f');twig(tx+lean,310,tx+lean*.6,222,9,'#5b5747');
const crowns=[];for(let b=0;b<19;b++){let u=b/18,baseY=348-100*u,side=b%2?1:-1, extent=(50+R()*120)*(1-.5*u), bx=tx+side*extent+lean, by=clamp(160+55*Math.abs(side*extent)/170-85*u+R()*33,35,270);const knx=tx+lean+side*extent*.38,kny=baseY-20-R()*34;twig(tx+lean*.76,baseY,knx,kny,6+3*(1-u),'#5a5543');twig(knx,kny,bx,by,4,'#514d40');for(let k=0;k<3;k++){let xx=bx+(R()-.5)*51,yy=by-R()*34;twig(bx,by,xx,yy,1.8,'#585440');crowns.push([xx,yy,18+R()*28,14+R()*21,.75+.19*(1-yy/280)+R()*.18]);}}crowns.sort((a,b)=>b[1]-a[1]);for(const [x,y,w,h,m] of crowns)foliageCluster(x,y,w,h,slot===2,m);}
else if(slot===3||slot===4){let top=18+R()*15,cx=250,bot=444;twig(cx,506,cx+6,top+12,10,'#675541');for(let j=0;j<22;j++){const p=1-j/22,cy=top+(bot-top)*p,span=165*Math.pow(p,.78)*(slot===3?1:.82);for(let k=0;k<13;k++){let u=(k-6)/6,xx=cx+u*span+(R()-.5)*9,yy=cy-37+Math.abs(u)*30+R()*16;let size=(9+22*p)*(1-.34*Math.abs(u));if(k%3===0)twig(cx,cy-42,xx,yy,1.4,'#655640');foliageCluster(xx,yy,size*1.13,size*.77,false,.74+.2*(1-p)+.14*R());}}}
else if(slot===5){for(let i=0;i<59;i++){let x=35+R()*436,y=375-140*Math.sin((x-30)/455*PI)+R()*74;twig(250+(R()-.5)*60,506,x,y,2+R()*3,'#6c644b');foliageCluster(x,y,13+R()*24,20+R()*31,true,.83+R()*.35);}}
else{for(let i=0;i<(slot===6?240:130);i++){let x=255+(R()-.5)*360, y=504-(R()*.83+.10)*(150+140*Math.sin(x/512*PI)), xb=255+(x-255)*.58+(R()-.5)*19;const col=slot===6?['#979565','#b3a77a','#86855d','#bda978']:['#677d52','#829262','#778b5e','#8e966a'];ctx.strokeStyle=col[Math.floor(R()*col.length)];ctx.lineWidth=1.2+R()*3.0;ctx.beginPath();ctx.moveTo(xb,508);ctx.quadraticCurveTo(xb+(x-xb)*.3,y+64,x,y);ctx.stroke();if(slot===6&&R()<.29)ell(x,y,1.4,7,0.15,'#c6b587');if(slot===7&&R()<.72){let pc=['#c2a03d','#d7a831','#d8bb64','#b98d27'][Math.floor(R()*4)];for(let f=0;f<4;f++){let a=f*PI/2;ell(x+Math.cos(a)*2,y+Math.sin(a)*2,3.6,2.5,a,pc);}}}}
ctx.restore();}return tex(c);}
class Batch{
constructor(masonry=false){this.p=[];this.c=[];this.u=[];this.i=[];this.stone=masonry?[]:null;}
v(p,c,u=null,stone=null){let i=this.p.length/3;this.p.push(...p);this.c.push(...c);if(u)this.u.push(...u);if(this.stone)this.stone.push(...(stone||[0,0,0]));return i;}
q(a,b,c,d){this.i.push(a,b,d,b,c,d);}
surfaceUV(p,spec){if(!this.stone||!spec)return null;const {plane,scale,tag}=typeof spec==='string'?{plane:spec,scale:2,tag:1}:spec;return plane==='zy'?[p[2]/scale,p[1]/scale,tag]:plane==='xy'?[p[0]/scale,p[1]/scale,tag]:[p[0]/scale,p[2]/scale,tag];}
face(a,b,c,d,col,stonePlane=null){const uv=p=>this.surfaceUV(p,stonePlane);let i=this.v(a,col,null,uv(a));this.v(b,col,null,uv(b));this.v(c,col,null,uv(c));this.v(d,col,null,uv(d));this.q(i,i+1,i+2,i+3);}
tri(a,b,c,col,material=null){const i=this.v(a,col,null,this.surfaceUV(a,material));this.v(b,col,null,this.surfaceUV(b,material));this.v(c,col,null,this.surfaceUV(c,material));this.i.push(i,i+1,i+2);}
mappedFace(points,col,uvs,tag){const i=this.p.length/3;for(let j=0;j<points.length;j++)this.v(points[j],col,null,[...uvs[j],tag]);this.q(i,i+1,i+2,i+3);}
geo(){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));if(this.u.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(this.u,2));if(this.stone)g.setAttribute('coastStoneUv',new THREE.Float32BufferAttribute(this.stone,3));if(this.cliff)g.setAttribute('coastCliffTag',new THREE.Float32BufferAttribute(this.cliff,2));if(this.beds)g.setAttribute('coastBedTag',new THREE.Float32BufferAttribute(this.beds,2));if(this.floor)g.setAttribute('coastFloorTag',new THREE.Float32BufferAttribute(this.floor,2));if(this.sward){const sw=new Float32Array(this.sward.length*1.5),hab=this.habitat;for(let i=0,j=0;i<this.sward.length;i+=2,j+=3){sw[j]=this.sward[i];sw[j+1]=this.sward[i+1];if(hab)sw[j+2]=hab[i/2];}g.setAttribute('coastSwardTag',new THREE.BufferAttribute(sw,3));}g.setIndex(this.i);g.computeVertexNormals();if(this.railLapNormals){const n=g.attributes.normal.array;for(const [first,values]of this.railLapNormals)n.set(values,first*3);g.userData.railLapStarts=this.railLapNormals.map(r=>r[0]);}g.computeBoundingSphere();return g;}}
function box(batch,x,y,z,sx,sy,sz,c,turn=0,masonry=false){const a=Math.cos(turn),b=Math.sin(turn),p=(dx,dy,dz)=>[x+dx*a+dz*b,y+dy,z-dx*b+dz*a],w=sx/2,d=sz/2,h=sy/2;let A=p(-w,-h,-d),B=p(w,-h,-d),C=p(w,h,-d),D=p(-w,h,-d),E=p(-w,-h,d),F=p(w,-h,d),G=p(w,h,d),H=p(-w,h,d);
const faceUV=plane=>masonry===true?plane:masonry===3?{plane,scale:1,tag:3}:masonry===5?{plane,scale:1,tag:5}:null;
batch.face(D,C,G,H,c,masonry===3?faceUV('xz'):null);batch.face(E,F,G,H,mult(c,.94),faceUV('xy'));batch.face(B,A,D,C,mult(c,.93),faceUV('xy'));batch.face(A,E,H,D,mult(c,.88),faceUV('zy'));batch.face(F,B,C,G,mult(c,.91),faceUV('zy'));}
// A hand-paced coastal tour: one modest landmark every few hundred metres.
// Shared analytic terrain & landmark definitions live in ./offroad-surface.js.
// Exact elevation-dependent shoreline, recomputed from the analytical terrain.
// Never extrapolate shoreline geometry over the open water of a bridge inlet.
function shorelineOffset(z,surface=null){
 const y=k=>surface?surface(roadX(z)-k,z):ground(-k,z);
 let lo=7.65,hi=cliffEdge(z)+12+beachWidth(z);
 if(y(lo)<=WATER||y(hi)>WATER)return null;
 for(let i=0;i<13;i++){const m=(lo+hi)*.5;if(y(m)>WATER)lo=m;else hi=m;}
 return (lo+hi)*.5;
}
// High desktop road cuts: a credible sheer rock face with staggered beds
// and ledges, not a broad smooth hill. Exact low profile and roadY are retained.
// Longitudinal bed offsets are world-coordinate, continuous and deterministic.
function rightCut(z){
 const toe=Math.max(10.62,10.95+2.65*noise(z*.0061,14,901)+1.8*(noise(z*.041,18,1251)-.5)+.75*Math.sin(z*.084)+.32*Math.sin(z*.171+.7));
 const height=11.0+15.5*noise(z*.0046,21,903)+2.4*Math.sin(z*.009+1.2)+2.5*(noise(z*.037,3,1231)-.5);
 const scenic=1-.96*scenicWeight(z,'village',42,77)-.99*bridgeWeight(z);
 const activity=.42+.58*sm(.17,.74,.64*noise(z*.0034,19,904)+.36*noise(z*.0112,18,910));
 const biome=coastRegion(z),village=scenicWeight(z,'village',42,77);
 const geology=mix((.60+.40*biome.exposure)*(1-.62*sm(.52,.86,biome.woodland)),1,Math.max(sm(.05,.82,village),sm(.01,.12,bridgeWeight(z))));
 const weight=clamp(activity*scenic*geology*(1-.97*woodlandPocket(z,village,bridgeWeight(z)))*(1-.96*townWeight(z))*(1-.96*ridgeMarketWeight(z)),0,1);
 return {toe,height,weight};
}
import {seawardRelief,seawardTag,planSeawardBeds,layeredSeawardHeight,seawardBedMaterial,harbourReserve,overlapsReserve,planHarbourStack} from './seaward-geology.js';
let lastFaceZ=NaN,lastFace=null;
function seawardBedContext(z,row=null){
 if(row?.seaBeds)return row.seaBeds;
 if(!row&&z===lastFaceZ)return lastFace;
 const edge=row?row.edge:cliffEdge(z),bridge=row?row.bridge:bridgeWeight(z),g=row?row.roadY:roadY(z),id=Math.floor(z/L),kind=scenicKind(id),center=(id+.5)*L;
 const guard=kind==='harbour'?sm(6,15,Math.abs(z-center-4)):kind==='beacon'?sm(17,29,Math.abs(z-center)):1;
 const context={edge,bridge,roadY:g,water:WATER,guard},top=ground(-edge,z,true,row),toe=ground(-edge-5.6,z,true,row);
 // Harbour hardware and all ground beneath it live beyond the outer
 // toe (t>=5.6). A gentle bed blend here avoids a vertical crease in
 // the dry face behind the landing without moving the shore or pier.
 const bedGuard=kind==='harbour'?.82+.18*guard:guard;
 const profile=planSeawardBeds(z,top,toe,{...context,guard:bedGuard}),face={...context,profile};
 if(row)row.seaBeds=face;else{lastFaceZ=z;lastFace=face;}
 return face;
}
function terrainHeight(o,z,mobile,cut=null,row=null){
 const base=ground(o,z,!mobile,row),village=row?row.village:scenicWeight(z,'village',43,75),bridge=row?row.bridge:bridgeWeight(z),g=row?row.roadY:roadY(z),rawOld=mobile?base:woodlandHeight(o,z,regionalTerraceHeight(o,z,base,g,village,bridge),g,village,bridge),oldTown=!mobile&&o>46&&o<132?townHighHillsideHeight(o,z,rawOld,g):o>8.4&&o<62?townShelfHeight(o,z,rawOld,g):rawOld,old=o>8.4&&o<64?ridgeMarketShelfHeight(o,z,oldTown,g):oldTown;if(!mobile&&o<0){const edge=row?row.edge:cliffEdge(z),t=-o-edge;if(t<=0||t>=5.6||bridge>.16)return old;const face=seawardBedContext(z,row);return layeredSeawardHeight(seawardRelief(old,o,z,face),t,face.profile);}if(mobile||o<8.4||o>65)return o>8.4&&o<46?ridgeSpurShelfHeight(o,z,branchShelfHeight(o,z,old,g),g):old;
 const m=cut||rightCut(z),t=o-m.toe,w=m.weight*sm(8.4,10.1,o)*(1-sm(8.5,39,t));
 if(w<.001)return o>8.4&&o<46?ridgeSpurShelfHeight(o,z,branchShelfHeight(o,z,old,g),g):old;
 // Successive rock beds rise steeply, with short shelves supporting moss
 // and shrubs. Independent fracture offsets break the face without moving lanes.
 const warp=(.85*Math.sin(z*.060+t*.88)+.61*Math.sin(z*.137-t*.67)+(noise(z*.066,Math.max(0,t)*.42,911)-.5)*1.65)*sm(-.12,.67,t);
 const q=t+warp;
 // Different beds meet in fractured wedges, not four mechanically parallel
 // terraces. Relief is continuous along each cut's asymmetric rock blocks.
 const layers=.29*sm(-.17,.94,q)+.20*sm(1.09,1.87,q)+.31*sm(2.20,3.20,q)+.20*sm(3.63,5.83,q);
 const fracture=(noise(z*.105,Math.max(0,t)*.47,905)-.5)*3.85+
    (noise(z*.21,Math.max(0,t)*.64,906)-.5)*1.55;
 const bed=(row?row.roadY:roadY(z))-.12+.24*sm(8.4,m.toe,o)+m.height*layers+fracture*sm(.05,.65,t)*(1-sm(5.3,8.5,t));
 const top=mix(bed,Math.max(old,bed+Math.max(0,t-5.08)*.24),sm(4.8,6.5,t));
 const cutOut=mix(old,top,w);
 return o>8.4&&o<46?ridgeSpurShelfHeight(o,z,branchShelfHeight(o,z,cutOut,g),g):cutOut;
}
function cliffTag(o,z,cut,row=null){
 if(o<0)return seawardTag(o,z,{edge:row?row.edge:cliffEdge(z),bridge:row?row.bridge:bridgeWeight(z)});
 if(o<8.4||o>40)return [0,0];
 const t=o-cut.toe;
 const mask=cut.weight*sm(-.45,.48,t)*(1-sm(5.55,8.8,t));
 const ledge=.5+.5*Math.sin(Math.max(0,t)*2.4+z*.034);
 const moss=clamp(.20+.46*noise(z*.042,t*.58,908)+.22*ledge,0,1);
 return [mask,moss];
}
const highCutStone=tint(0x988c79),highCutMoss=tint(0x66764d),highShoulder=tint(0x657a44),chalkStone=tint(0xb9b2a0);
function terrainAppearance(o,z,y,mobile,cut,tag,row=null){
 const old=landColor(o,z,y,!mobile,row),village=row?row.village:scenicWeight(z,'village',43,75),bridge=row?row.bridge:bridgeWeight(z);let base=mobile?old:regionalTerrainColor(o,z,y,old,noise,village);const woodAmt=row?Math.max(row.wood,row.corridor||0):Math.max(woodlandPocket(z,village,bridge),woodlandCorridor(z,village,bridge));if(!mobile&&Math.abs(o)>8.25&&Math.abs(o)<105&&woodAmt>.00001){const slope=Math.abs(terrainHeight(o+.50,z,false,cut,row)-terrainHeight(o-.50,z,false,cut,row));base=woodlandColor(o,z,y,base,noise,slope,village,bridge);}if(!mobile&&o<0&&tag[0]>.001){
  const limestone=blend(highCutStone,chalkStone,.48+.20*Math.sin(z*.042+y*.48));
  const tidal=1-sm(WATER+.4,WATER+3.1,y),weathered=blend(limestone,highCutMoss,clamp(tag[1]*.55+.22*tidal,0,.65));
  return blend(base,mult(weathered,.91+.11*Math.sin(y*.68+z*.041)),tag[0]*.86);
 }
 if(mobile||o<7.5||o>43)return base;
 const t=o-cut.toe,wet=.25+.44*noise(z*.033,o*.11,909),bed=.5+.5*Math.sin((y-(row?row.roadY:roadY(z)))*.74+z*.017);
 const chalk=sm(.37,.73,noise(z*.047,bed*2.2,1241)*.81+bed*.19),rock=blend(blend(highCutStone,chalkStone,chalk*.85),highCutMoss,clamp(tag[1]*.37+.13*bed,0,.62));
 const shoulder=blend(base,highShoulder,cut.weight*.56*sm(8.15,9.5,o)*(1-sm(-.4,1.0,t)));
 return blend(shoulder,mult(rock,.85+.23*wet+.11*bed),tag[0]*.86);
}
function reservedScenery(o,z){
 const k=Math.abs(o),kind=scenicKind(Math.floor(z/L));
 if(isTownReserved(o,z)||isRidgeMarketReserved(o,z))return true;
 if(kind==='overlook'&&o<0&&k<21&&lookoutWeight(z)>.08)return true;
 if(kind==='village'&&o>0&&k<37&&scenicWeight(z,'village',46,67)>.15)return true;
 if(kind==='viaduct'&&k<20&&bridgeWeight(z)>.16)return true;
 if(kind==='beacon'&&o<0&&scenicWeight(z,'beacon',17,35)>.4)return true;
 return false;
}
function landColor(o,z,y,high=false,row=null){let n=fb(o*.147,z*.108,99), m=fb(o*.023,z*.017,106),k=Math.abs(o);if(k<8.25)return mult(sc.gravel,.76+.34*n);if(o<0&&y<WATER+1.65)return mult(blend(sc.sand,sc.stone,n*.22),.78+.35*n);
let slope=Math.abs(ground(o+.65,z,high,row)-ground(o-.65,z,high,row))/1.3;let grazing=blend(sc.olive,sc.straw,clamp(.26+m*.66+n*.11,0,1)), rock=blend(sc.shale,sc.stone,clamp(.23+.51*n+.19*Math.sin(y*2.2+z*.13+o*.07),0,1));let s=sm(.45,1.03,slope)+.22*sm(.54,.8,m)*sm(11,24,k);const damp=clamp((row?row.damp:.42+.22*Math.sin(z*.0015+1))+.26*(m-.5),.10,.80);if(o>0)grazing=blend(grazing,sc.sage,.34*damp);else grazing=blend(grazing,sc.moss,.12*damp);if(k>80)grazing=blend(grazing,sc.hill,sm(80,430,k)*.74);return mult(blend(grazing,rock,clamp(s,0,1)),.78+.39*n);}
const white=[1,1,1];
function planeAtlas(slot,planes=3){const b=new Batch(), col=slot%4,row=Math.floor(slot/4),u0=(col+.003)/4,u1=(col+.997)/4,v0=1-(row+.998)/2,v1=1-(row+.003)/2;for(let j=0;j<planes;j++){let a=j*PI/planes,c=Math.cos(a)/2,s=Math.sin(a)/2,i=b.v([-c,0,-s],white,[u0,v0]);b.v([c,0,s],white,[u1,v0]);b.v([c,1,s],white,[u1,v1]);b.v([-c,1,-s],white,[u0,v1]);b.q(i,i+1,i+2,i+3);}return b.geo();}
function stoneGeometry(detail=1){const g=new THREE.IcosahedronGeometry(1,detail),p=g.attributes.position,vals=[];const palette=blend(sc.shale,sc.stone,.52);for(let i=0;i<p.count;i++){let x=p.getX(i),y=p.getY(i),z=p.getZ(i),v=noise(x*4+z,y*3,145);p.setXYZ(i,x*(.86+.27*v),y*(.85+.25*v),z*(.86+.27*v));vals.push(...mult(palette,.70+.36*v+.10*y));}g.setAttribute('color',new THREE.Float32BufferAttribute(vals,3));g.computeVertexNormals();return g;}
// Approximate indirect sky bounce, horizontal low-beam spread and the
// directional return of retroreflective paint in the existing road draw.
// This is bounded perceptual road fill, not another scene light, altered
// geometry or physically measured photometry. Daytime is untouched.
const ROAD_RETRO_GLSL=`
uniform vec3 uRoadLampPosition,uRoadLampDirection;
uniform float uRoadRetroStrength;
float roadRetroLine(float x,float c,float w){
 return 1.-smoothstep(w*.5,w*.5+min(.12,max(fwidth(x),.012)),abs(x-c));
}
vec3 roadRetroRadiance(vec3 p,vec2 uv,vec3 paintColor){
 if(uRoadRetroStrength<=.001)return vec3(0.);
 // The horizon stays dark while a little cool reflected skylight retains
 // asphalt texture, particularly where wet pavement would otherwise go black.
 vec3 skyBounce=paintColor*vec3(.13,.16,.19)*uRoadRetroStrength;
 // UV lateral positions agree with the existing asphalt atlas. Luminance
 // gates dash gaps and prevents dirty asphalt from glowing between lines.
 float o=(uv.x-.5)*15.;
 float stripe=max(max(roadRetroLine(o,-7.02,.13),roadRetroLine(o,7.02,.13)),
                 max(max(roadRetroLine(o,-.13,.12),roadRetroLine(o,.13,.12)),
                     max(roadRetroLine(o,-3.5,.115),roadRetroLine(o,3.5,.115))));
 float paint=stripe*smoothstep(.16,.42,dot(paintColor,vec3(.2126,.7152,.0722)));
 vec3 fromLamp=p-uRoadLampPosition;
 float d=max(length(fromLamp),.001);
 if(d>105.)return skyBounce;
 vec3 lampRay=fromLamp/d;
 float cone=smoothstep(.91,.978,dot(lampRay,uRoadLampDirection));
 if(cone<.002)return skyBounce;
 vec3 viewer=cameraPosition-p;
 float viewMatch=smoothstep(.90,.996,dot(-lampRay,viewer/max(length(viewer),.001)));
 float distanceFade=smoothstep(2.,6.,d)*(1.-smoothstep(72.,105.,d))/(1.+pow(d/31.,2.));
 // Broad, softly fading reflected spill reaches beyond the near hotspot;
 // keeping it road-only avoids flooding the cliff and roadside foliage.
 float spread=smoothstep(4.,13.,d)*(1.-smoothstep(60.,100.,d))/(1.+pow(d/35.,2.));
 return skyBounce+paintColor*uRoadRetroStrength*cone*(.38*spread+.46*paint*distanceFade*viewMatch);
}
`;
function addRoadRetro(s,uniforms,world,uv){
 Object.assign(s.uniforms,uniforms);
 s.fragmentShader=ROAD_RETRO_GLSL+s.fragmentShader;
 s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',
  '#include <emissivemap_fragment>\n #ifdef USE_MAP\n totalEmissiveRadiance+=roadRetroRadiance('+world+','+uv+',diffuseColor.rgb);\n #endif');
}
// Local winter road layer in world metres. Feather the ends across the
// road using the same snow noise and wheel masks as the base materials.
const roadSnowSectionGLSL=noise=>`
uniform sampler2D uBedMap;
uniform float uBedCenter;
// Sample road metres, preserving the tread width on bends. Return powder,
// rut and displaced shoulder separately so sheen stays in the cut.
vec3 tyreBed(vec2 p,float field,float swept,float paint,float grain,float section){
 float cover=smoothstep(.12,.72,uRoadSnow)*(1.-smoothstep(.02,.18,uRoadRain));
 float nearBed=1.-smoothstep(96.,124.,abs(p.y-uBedCenter));
 float stamp=texture2D(uBedMap,vec2(p.x/15.+.5,p.y/256.)).r*255.-64.;
 float cut=clamp(stamp/166.,0.,1.)*nearBed;
 float lip=clamp(-stamp/50.,0.,1.)*nearBed;
 float powder=smoothstep(.06,.88,field*.63+grain*.37+.23-.56*swept);
 return vec3((.15+.62*powder)*(1.-section),cut,lip)*cover*(1.-paint*.88);
}
vec3 bedAlbedo(vec3 base,vec3 pack,vec3 bed,float fleck){
 vec3 snow=mix(base,pack*(.86+.24*fleck),bed.x);
 vec3 rut=mix(vec3(.046,.056,.069),vec3(.135,.161,.19),fleck);
 snow=mix(snow,min(snow*.49,rut),smoothstep(.08,.92,bed.y));
 return mix(snow,pack*1.24,bed.z*.88);
}
// Thin ribbons of windblown snow between swept wheel paths. Keep the
// packed stretch distinct and let rain wash this layer off first.
float sweptSnow(float macroNoise,float mesoNoise,float track,float edge,float snow,float rain){
 float depth=smoothstep(.20,.86,.65*macroNoise+.35*mesoNoise);
 return (.41+.35*depth)*(1.-.84*track)*(1.-edge)
       *smoothstep(.22,.83,snow)*(1.-smoothstep(.02,.18,rain));
}
float roadSnowSection(float z,float x,float macroNoise,float mesoNoise,float snow,float rain){
 if(z<=-570.||z>=-180.)return 0.;
 float distanceToEnd=min(z+570.,-180.-z);
 float irregularEdge=1.+11.*macroNoise+6.*mesoNoise+5.*smoothstep(1.8,6.9,abs(x));
 float taper=smoothstep(irregularEdge,irregularEdge+27.,distanceToEnd);
 return taper*smoothstep(.12,.72,snow)*(1.-smoothstep(.02,.18,rain));
}
vec3 roadSnowSectionAlbedo(vec2 p,vec2 footprint,float meso,float track,
                           out float grain,out float compaction){
 vec2 patchScale=vec2(1.9,.46),grainScale=vec2(10.,6.);
 vec2 patchPixels=footprint*patchScale,grainPixels=footprint*grainScale;
 float patchFade=1.-smoothstep(.20,.80,max(patchPixels.x,patchPixels.y));
 float grainFade=1.-smoothstep(.16,.68,max(grainPixels.x,grainPixels.y));
 float crustNoise=.5;
 grain=.5;
 if(patchFade>0.)crustNoise=mix(.5,${noise}(p*patchScale+vec2(19.7,8.2)),patchFade);
 if(grainFade>0.)grain=mix(.5,${noise}(p*grainScale+vec2(7.1,32.4)),grainFade);
 float crust=smoothstep(.24,.76,.82*crustNoise+.18*meso);
 compaction=track*(.28+.52*crust)+.18*crust;
 vec3 powder=mix(vec3(.37,.40,.43),vec3(.59,.62,.65),1.-crust);
 vec3 grit=mix(vec3(.155,.149,.140),vec3(.29,.285,.278),.60*grain+.40*meso);
 return mix(powder,grit,compaction)*(.86+.28*grain);
}
`;
function lowRoadMaterial(roadMap,uniforms){
 const mat=new THREE.MeshLambertMaterial({map:roadMap,color:roadMap?0xe4e4df:0x535657});
 mat.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 vRetroWorld; varying vec2 vRetroUv;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vRetroWorld=(modelMatrix*vec4(transformed,1.)).xyz;vRetroUv=uv;');
  s.fragmentShader=`varying vec3 vRetroWorld; varying vec2 vRetroUv; uniform float uRoadSnow,uRoadRain; uniform vec4 uCompactTail;
float lowRoadHash(vec2 p){p=fract(p*vec2(.1031,.11369));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
float lowRoadNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(lowRoadHash(i),lowRoadHash(i+vec2(1.,0.)),f.x),mix(lowRoadHash(i+vec2(0.,1.)),lowRoadHash(i+1.),f.x),f.y);
}
${roadSnowSectionGLSL('lowRoadNoise')}
`+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   if(uRoadSnow>.001){
    vec3 snPaintBase=diffuseColor.rgb;
    float snX=(vRetroUv.x-.5)*15.,snZ=vRetroWorld.z,snAbs=abs(snX);
    float snMacro=lowRoadNoise(vec2(snX*.22,snZ*.028)+vec2(11.3,47.2));
    float snMeso=lowRoadNoise(vec2(snX*.95,snZ*.16)+vec2(23.1,7.9));
    float snLane=mod(snX+7.,3.5)-1.75;
    float snWander=(snMacro-.5)*.22+(snMeso-.5)*.10;
    float snWheel=abs(abs(snLane-snWander*.65)-.78);
    float snClear=clamp(.62+.38*snMacro+.22*(snMeso-.5),0.,1.);
    float snTrack=(1.-smoothstep(.18,.58+.12*snMeso,snWheel))*(1.-smoothstep(6.45,7.02,snAbs))*snClear;
    float snPlowLine=6.32+.42*(snMacro-.5)+.24*(snMeso-.5);
    float snPlowEdge=smoothstep(snPlowLine,snPlowLine+.85,snAbs);
    float snMedPatch=smoothstep(.26,.78,.58*snMacro+.42*snMeso);
    float snMed=(1.-smoothstep(.14,.68+.26*snMeso,snAbs))*(.22+.52*snMedPatch);
    float snPatchGate=smoothstep(.28,.82,.62*snMacro+.38*snMeso);
    float snCenterSlush=(1.-smoothstep(.16,.82+.22*snMeso,abs(snLane)))*(.14+.36*snPatchGate)*(1.-snTrack*.85);
    float snDivSlush=(1.-smoothstep(.12,.56+.18*snMeso,abs(snAbs-3.5)))*(.12+.32*smoothstep(.34,.85,snMeso))*(1.-snTrack*.85);
    float snThinDust=snPatchGate*snMeso*.16*(1.-snTrack*.90);
    float snInterior=clamp(max(snMed,max(snCenterSlush,snDivSlush))+snThinDust,0.,.68)*(1.-snPlowEdge);
    snInterior=max(snInterior,sweptSnow(snMacro,snMeso,snTrack,snPlowEdge,uRoadSnow,uRoadRain));
    // A shared noise sample breaks up rut edges and powder on smaller displays.
    vec2 iceCell=vec2(snX*13.+snZ*.34,snZ*5.);
    vec2 icePixel=fwidth(iceCell);
    float clarity=1.-smoothstep(.23,1.14,max(icePixel.x,icePixel.y));
    float flecks=(lowRoadNoise(iceCell)-.5)*clarity;
    float shoulder=1.-smoothstep(.025,.165,abs(snWheel-.32+flecks*.095));
    snInterior=clamp(snInterior*(.56+.91*snMeso+flecks)+shoulder*(.12+.39*snMeso)+flecks*.16,0.,.85);
    float snAccum=clamp(max(snPlowEdge*(.76+.20*snMeso),snInterior)*uRoadSnow,0.,.90);
    float snMarkEdge=(1.-smoothstep(.065,.11,abs(snAbs-7.02)))*(1.-snPlowEdge*.55);
    float snMarkCtr=(1.-smoothstep(.06,.10,abs(snAbs-.13)))*.85;
    float snMarkDash=(1.-smoothstep(.057,.10,abs(snAbs-3.5)))*smoothstep(.735,.755,fract(vRetroUv.y*4.));
    float snMark=clamp(max(snMarkEdge,max(snMarkCtr,snMarkDash)),0.,1.);
    float snSnowMix=snAccum*mix(1.,.32,snMark);
    diffuseColor.rgb*=1.-snTrack*(.45+.35*snMeso)*uRoadSnow*mix(.16,.04,snMark);
    float snPack=smoothstep(.32,.78,snAccum);
    vec3 slushCol=mix(vec3(.20,.195,.19),vec3(.31,.30,.295),snMeso)*(.88+.22*snMacro);
    vec3 packCol=mix(vec3(.42,.45,.50),vec3(.55,.58,.63),.4*snMacro+.6*snMeso);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(slushCol,packCol,snPack),snSnowMix);
    float snSection=roadSnowSection(snZ,snX,snMacro,snMeso,uRoadSnow,uRoadRain);
    vec2 sectionPoint=vec2(snX,snZ),sectionFootprint=fwidth(sectionPoint);
    if(snSection>0.){
     float grain,compaction;
     vec3 sectionSnow=roadSnowSectionAlbedo(sectionPoint,sectionFootprint,snMeso,snTrack,grain,compaction);
     float paint=max(snMark,1.-smoothstep(.065,.11,abs(snAbs-7.02)));
     diffuseColor.rgb=mix(diffuseColor.rgb,sectionSnow,snSection*.96*(1.-.94*paint));
     diffuseColor.rgb=mix(diffuseColor.rgb,snPaintBase,snSection*.65*paint);
    }
    vec3 bed=tyreBed(sectionPoint,snMacro,snTrack,snMark,clamp(snMeso+flecks,0.,1.),snSection);
    diffuseColor.rgb=bedAlbedo(diffuseColor.rgb,packCol,bed,clamp(snMeso+flecks,0.,1.));
    diffuseColor.rgb*=1.+uRoadSnow*(.52*flecks-.18*snTrack)*(1.-snMark);
    diffuseColor.rgb+=vec3(.075,.12,.19)*snTrack*snClear*uRoadSnow*(.86+.41*flecks)*uRoadRetroStrength;
   }`);
  s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
    // Tail spill uses two analytic lobes in the existing road pass.
    vec2 local=vRetroWorld.xz-uCompactTail.xy;
    if(dot(local,local)<13. && uCompactTail.w>0.){
     vec2 axis=vec2(sin(uCompactTail.z),cos(uCompactTail.z));
     float x=abs(dot(local,vec2(axis.y,-axis.x))),z=dot(local,axis);
     vec2 q=vec2((x-.58)/(.34+.11*abs(z)),(z-.63)/1.37);
     float pool=exp(-dot(q,q))*smoothstep(-.24,.25,z);
     outgoingLight+=vec3(.32,.012,.004)*pool*uCompactTail.w*(.61+diffuseColor.b);
    }
    #include <opaque_fragment>
  `);
  addRoadRetro(s,uniforms,'vRetroWorld','vRetroUv');
 };
 mat.customProgramCacheKey=()=>'coast-lambert-retro-5-ice';return mat;
}
// Desktop-only original wet asphalt. Existing photo/paint and measured
// normal atlas remain unchanged; use GGX dielectric clear coat, no geometry
// offset, metallic asphalt or falsely claimed object reflection.
import {dryRoadWearGLSL} from './road-wear.js';
import {wetRoadMaskGLSL} from './road-wet.js';
import {roadDetailGLSL} from './road-detail.js';
import {STRADA_CHIP_SPEC,roadStradaGLSL,roadStradaNormalGLSL} from './road-strada.js';
import {createStreakUniforms,packVehicleLights,roadLightStreakGLSL,roadLightStreakApplyGLSL} from './road-light-streaks.js';
function wetRoadMaterial(roadMap,uniforms,retroUniforms,chipUniforms){
 const mat=new THREE.MeshPhysicalMaterial({map:roadMap,color:roadMap?0xe4e4df:0x535657,roughness:.91,metalness:0,ior:1.46,specularIntensity:.65,clearcoat:1,clearcoatRoughness:.38});
 mat.onBeforeCompile=s=>{
  Object.assign(s.uniforms,uniforms,chipUniforms);
  s.vertexShader='varying vec3 vWetWorld; varying vec2 vWetUv;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vWetWorld=(modelMatrix*vec4(transformed,1.)).xyz; vWetUv=uv;');
  s.fragmentShader=`varying vec3 vWetWorld; varying vec2 vWetUv;
uniform sampler2D uRoadChipMap;
uniform float uPassLamps,uRoadWetness,uRoadRain,uRoadMist,uRoadCloud,uRoadTime,uRoadChipMix,uRoadSnow;
uniform vec3 uRoadSkyHorizon,uRoadSkyZenith,uRoadSkySun,uRoadSunDir;
${WOOD_VALLEY_GLSL}
float roadWetHash(vec2 p){p=fract(p*vec2(.1031,.11369));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
float roadWetNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(roadWetHash(i),roadWetHash(i+vec2(1,0)),f.x),mix(roadWetHash(i+vec2(0,1)),roadWetHash(i+1.),f.x),f.y);
}
${roadSnowSectionGLSL('roadWetNoise')}
float roadWetLine(float x,float pos,float width){return 1.-smoothstep(width*.5,width*.5+max(fwidth(x),.012),abs(x-pos));}
${roadLightStreakGLSL}
`+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 vec3 snPaintBase=diffuseColor.rgb;
 ${wetRoadMaskGLSL}
 float roadWood=coastWoodCorridor(wetZ);
 if(roadWood>.001){
  float rSunOpen=smoothstep(.05,.28,uRoadSunDir.y)*(1.-.82*uRoadCloud);
  float rGap=coastWoodDapple(vWetWorld.xz,uRoadSunDir);
  vec3 rCanopyTint=mix(vec3(.66,.71,.69),vec3(1.07,1.03,.91),rGap);
  diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.82,.85,.84),rCanopyTint,rSunOpen),roadWood*.82);
 }
 ${dryRoadWearGLSL}
 ${roadDetailGLSL}
 ${roadStradaGLSL}
 // Dry aggregate is cooler and darker than the adjacent dusty shoulder.
 float drySun=smoothstep(.18,.54,uRoadSunDir.y)*(1.-smoothstep(.03,.35,uRoadWetness));
 diffuseColor.rgb*=mix(vec3(1.),vec3(.79,.84,.90),drySun*(1.-wetPaint));
 float snowTrackDark=0.,snowSlushWet=0.,snowPackMatte=0.;
 float snowReliefHeight=0.,snowReliefMask=0.,polishedTrack=0.,iceRipple=0.;
 if(uRoadSnow>.001){
  float snX=wetOffset,snZ=wetZ,snAbs=abs(snX);
  float snMacro=roadWetNoise(vec2(snX*.22,snZ*.028)+vec2(11.3,47.2));
  float snMeso=roadWetNoise(vec2(snX*.95,snZ*.16)+vec2(23.1,7.9));
  float snNear=1.-smoothstep(45.,115.,length(cameraPosition-vWetWorld));
  float snGrain=roadWetNoise(vec2(snX*3.4,snZ*1.45)+vec2(5.7,31.3));
  float snLane=mod(snX+7.,3.5)-1.75;
  float snWander=(snMacro-.5)*.43+(snMeso-.5)*.17+(snGrain-.5)*.052;
  float snWheel=abs(abs(snLane-snWander*.65)-.78);
  float snClear=clamp(.62+.38*snMacro+.22*(snMeso-.5),0.,1.);
  float snTrack=(1.-smoothstep(.18,.58+.12*snMeso,snWheel))*(1.-smoothstep(6.45,7.02,snAbs))*snClear;
  float snPlowLine=6.32+.42*(snMacro-.5)+.24*(snMeso-.5);
  float snPlowEdge=smoothstep(snPlowLine,snPlowLine+.85,snAbs);
  float snMedPatch=smoothstep(.26,.78,.58*snMacro+.42*snMeso);
  float snMed=(1.-smoothstep(.14,.68+.26*snMeso,snAbs))*(.22+.52*snMedPatch);
  float snPatchGate=smoothstep(.28,.82,.62*snMacro+.38*snMeso);
  float snCenterSlush=(1.-smoothstep(.16,.82+.22*snMeso,abs(snLane)))*(.14+.36*snPatchGate)*(1.-snTrack*.85);
  float snDivSlush=(1.-smoothstep(.12,.56+.18*snMeso,abs(snAbs-3.5)))*(.12+.32*smoothstep(.34,.85,snMeso))*(1.-snTrack*.85);
  float snThinDust=snPatchGate*snMeso*.16*(1.-snTrack*.90);
  float snInterior=clamp(max(snMed,max(snCenterSlush,snDivSlush))+snThinDust,0.,.68)*(1.-snPlowEdge);
  // Break up swept edges in world metres. Fade subpixel crystals before
  // they can shimmer. Reuse the broad grain for exposed asphalt islands.
  vec2 cell=vec2(snX*15.,snZ*8.);
  vec2 pixel=fwidth(cell);
  float clarity=1.-smoothstep(.19,.88,max(pixel.x,pixel.y));
  float ice=mix(.5,roadWetNoise(cell+vec2(4.1,8.7)),clarity);
  float clump=(snGrain-.5)*snNear+.52*(ice-.5);
  float windRow=sweptSnow(snMacro,snMeso,snTrack,snPlowEdge,uRoadSnow,uRoadRain);
  float patchy=windRow*(1.+clump*.91)*smoothstep(.03,.34,windRow+clump*.22);
  // Granular washboard ridges, crossing plow scars and exposed asphalt.
  vec2 granular=vec2(snX+snZ*.09,snZ);
  float grit=roadWetNoise(granular*vec2(58.,43.));
  float ridges=roadWetNoise(vec2(snX*19.+snWander*5.,snZ*1.8));
  float plates=smoothstep(.22,.69,snMacro*.5+snMeso*.27+snGrain*.23);
  float sand=(grit-.5)*(1.-smoothstep(.029,.095,max(fwidth(snX),fwidth(snZ))));
  // Raised ridges where tyre shoulders push wet snow outwards.
  float berm=1.-smoothstep(.025,.138,abs(snWheel-.33+.079*(ridges-.5)));
  float piles=snNear*((ridges-.5)*.16+(ice-.5)*.41+sand*.38);
  piles+=snNear*berm*plates*(.072+.11*ice);
  snInterior=clamp(max(snInterior,patchy)*(.19+.94*plates)+piles*(1.-snTrack*.72),0.,.93);
  snInterior=mix(snInterior,smoothstep(.115,.83,snInterior)*.91,.54);
  // Meltwater collects in parallel tyre ruts. Elongated, uneven ice
  // shelves build up at the edges of the rut. Reuse the filtered grain
  // and packed wheel paths so the surface stays fixed to the road.
  float rut=snWheel+.058*(ridges-.5)+.044*(snGrain-.5);
  float seam=1.-smoothstep(.026,.138,abs(rut-.304));
  float braid=1.-smoothstep(.012,.052,abs(rut-.146));
  float edgeGrain=smoothstep(.19,.73,.59*ridges+.41*snMeso);
  float shoulderIce=snNear*seam*edgeGrain*(.51+.49*snClear);
  float waterLine=snNear*(1.-smoothstep(.10,.31,rut))*(1.-.46*braid);
  polishedTrack=clamp(waterLine*snTrack*1.46,0.,1.)*uRoadSnow;
  iceRipple=clamp(.93*(ridges-.5)+.86*sand+.65*(ice-.5),-1.,1.)*snNear*uRoadSnow;
  snInterior=clamp(snInterior*(1.-.62*waterLine)+shoulderIce*(.25+.19*ice),0.,.94);
  snowReliefHeight=snInterior*.014+sand*.002+.009*shoulderIce;
  snowReliefMask=snNear*.66*uRoadSnow;
  float snAccum=clamp(max(snPlowEdge*(.76+.20*snGrain*snNear+.10*(1.-snNear)),snInterior)*uRoadSnow,0.,.90);
  float snMarkEdge=max(roadWetLine(snX,-7.02,.13),roadWetLine(snX,7.02,.13));
  float snMarkCtr=max(roadWetLine(snX,-.13,.12),roadWetLine(snX,.13,.12));
  float snMarkDash=smoothstep(.735,.755,fract(vWetUv.y*4.))*max(roadWetLine(snX,-3.5,.115),roadWetLine(snX,3.5,.115));
  float snPaint=clamp(max(max(snMarkEdge*(1.-snPlowEdge*.55),snMarkCtr*.85),snMarkDash),0.,1.);
  float snSnowMix=snAccum*mix(1.,.32,snPaint);
  snowTrackDark=snTrack*(.45+.35*snGrain*snNear)*uRoadSnow;
  snowSlushWet=clamp((snTrack*.65+smoothstep(.10,.42,snAccum)*(1.-smoothstep(.52,.82,snAccum))*.55)*uRoadSnow,0.,1.);
  snowPackMatte=smoothstep(.45,.85,snAccum)*uRoadSnow;
  float snAsphTex=clamp(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))/.075,.74,1.24);
  diffuseColor.rgb*=1.-snowTrackDark*mix(.16,.04,snPaint)-.19*polishedTrack*(1.-snPaint);
  float snPack=smoothstep(.32,.78,snAccum);
  float snTexDetail=.84+.28*snGrain*snNear+.14*(snMeso-.5)+.42*(ice-.5);
  vec3 slushCol=mix(vec3(.20,.195,.19),vec3(.31,.30,.295),snMeso)*snTexDetail*mix(1.,snAsphTex,.42);
  vec3 packCol=mix(vec3(.42,.45,.50),vec3(.55,.58,.63),.40*snMacro+.40*snMeso+.20*snGrain*snNear)*(.90+.14*snNear*snGrain);
  packCol*=1.+.47*(ice-.5)+.65*sand;
  packCol+=vec3(.028,.053,.085)*shoulderIce;
  diffuseColor.rgb*=1.+.36*sand;
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(slushCol,packCol,snPack),snSnowMix);
  float snSection=roadSnowSection(snZ,snX,snMacro,snMeso,uRoadSnow,uRoadRain);
  vec2 sectionPoint=vec2(snX,snZ),sectionFootprint=fwidth(sectionPoint);
  if(snSection>0.){
   float grain,compaction;
   vec3 sectionSnow=roadSnowSectionAlbedo(sectionPoint,sectionFootprint,snMeso,snTrack,grain,compaction);
   float paint=max(snPaint,snMarkEdge);
   float sectionMix=snSection*(1.-.94*paint);
   diffuseColor.rgb=mix(diffuseColor.rgb,sectionSnow,sectionMix*.96);
   diffuseColor.rgb=mix(diffuseColor.rgb,snPaintBase,snSection*.65*paint);
   snowTrackDark=mix(snowTrackDark,.34*compaction,sectionMix);
   snowSlushWet=mix(snowSlushWet,.40*compaction,sectionMix);
   snowPackMatte=mix(snowPackMatte,1.-.44*compaction,sectionMix);
   snowReliefHeight=mix(snowReliefHeight,(grain-.5)*mix(.022,.008,compaction),sectionMix);
   snowReliefMask=max(snowReliefMask,sectionMix)*(1.-paint);
   // Pairs of darker compressed grooves run through the white pass.
   // The raised lip stays matte while the middle catches grazing light.
   float compacted=sectionMix*polishedTrack*(1.-paint);
   diffuseColor.rgb*=1.-.32*compacted;
   diffuseColor.rgb+=vec3(.059,.086,.121)*shoulderIce*sectionMix;
   snowPackMatte*=1.-.67*compacted;
   snowSlushWet=max(snowSlushWet,compacted*.69);
   snowReliefHeight+=sectionMix*(.014*shoulderIce-.004*waterLine);
  }
  vec3 bed=tyreBed(sectionPoint,snMacro,snTrack,snPaint,snGrain,snSection);
  diffuseColor.rgb=bedAlbedo(diffuseColor.rgb,packCol,bed,.55*ice+.45*snGrain);
  float looseCover=clamp(bed.x+bed.z,0.,1.);
  snowPackMatte=max(snowPackMatte,looseCover)*(1.-bed.y*.88);
  snowSlushWet=max(snowSlushWet*(1.-looseCover),bed.y*.91);
  snowTrackDark=max(snowTrackDark,bed.y*.77);
  float freshDepth=${DEPTH}*(.78+.22*snMeso)*smoothstep(.12,.72,uRoadSnow)*(1.-smoothstep(.02,.18,uRoadRain));
  snowReliefHeight+=freshDepth*(1.-.21*snTrack)*(1.-.75*snPaint);
  snowReliefHeight+=.010*bed.z-freshDepth*.74*bed.y;
  snowReliefMask=max(snowReliefMask,snNear*max(looseCover,bed.y));
 }
`);
  s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
 float dryRough=mix(.91,.76,wetPaint),filmRough=mix(.55,.44,wetPaint);
 // Under standing water the mirror is the water surface (coat below), not
 // the submerged stones; keep the base rough so highlights are not doubled.
 roughnessFactor=clamp(mix(mix(mix(dryRough,filmRough,wetFilm),.42,wetDamp),.46,wetPuddle)+chipRoughDelta,.078,1.);
 if(uRoadSnow>.001){
  roughnessFactor=mix(roughnessFactor,.46,snowSlushWet*.65);
  roughnessFactor=mix(roughnessFactor,.90,snowPackMatte*.55);
 }
`);
  const normals=THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;','mapN.xy *= normalScale * mix(1.0,.80,wetFilm) * mix(1.0,.15,wetPuddle) * rdRelief * mix(1.0,.46,chipNormalBlend);');
  s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',normals+roadStradaNormalGLSL+`
  if(uRoadSnow>.12&&uRoadRain<.18){
   vec2 dH=vec2(dFdx(snowReliefHeight),dFdy(snowReliefHeight));
   vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
   if(snowReliefMask>0.){
    vec3 rx=cross(dy,normal),ry=cross(normal,dx);
    float det=dot(dx,rx);
    vec3 tilt=(dH.x*rx+dH.y*ry)*sign(det)/max(abs(det),1.e-8);
    normal=normalize(normal-tilt*min(1.,.18/max(length(tilt),.001))*snowReliefMask);
   }
  }
`);
  s.fragmentShader=s.fragmentShader.replace('#include <clearcoat_normal_fragment_maps>',`#include <clearcoat_normal_fragment_maps>
 #ifdef USE_CLEARCOAT
 // A thin film follows the aggregate relief, so its sheen stays broken;
 // only pooled water levels out to the flat road tangent.
 if(uRoadWetness>.002)clearcoatNormal=normalize(mix(clearcoatNormal,normal,.65*(1.-wetPuddle)));
 // Tiny raindrop rings perturb only near pooled water, not the dry asphalt.
 if(uRoadRain>.025&&wetPuddle>.015){
  float close=1.-smoothstep(18.,68.,length(cameraPosition-vWetWorld));
  if(close>.001){
    vec2 q=vec2(wetOffset,wetZ)*3.15,cell=floor(q);
    vec2 c=vec2(roadWetHash(cell+1.7),roadWetHash(cell+13.4))*.58+.21;
    float age=fract(uRoadTime*(1.13+.52*roadWetHash(cell+7.8))+roadWetHash(cell+4.6));
    vec2 delta=fract(q)-c;float r=max(length(delta),.001),radius=.08+.48*age;
    float ring=exp(-pow((r-radius)*17.,2.))*sin((r-radius)*45.)*(1.-age);
    vec2 ripple=delta/r*ring*.019*uRoadRain*wetPuddle*close;
    clearcoatNormal=normalize(clearcoatNormal+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y));
  }
 }
 #endif
`);
  s.fragmentShader=s.fragmentShader.replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
 #ifdef USE_CLEARCOAT
 material.clearcoat=clamp(wetFilm*.26+wetDamp*.12+wetPuddle,0.,1.);
 material.clearcoatRoughness=clamp(mix(mix(.30,.20,wetDamp),.075,wetPuddle)+geometryRoughness,.0525,1.);
 if(uRoadSnow>.001&&uRoadWetness<=.002){
  material.clearcoat=max(material.clearcoat,snowTrackDark*.31+snowSlushWet*.16+polishedTrack*.39);
  material.clearcoatRoughness=mix(material.clearcoatRoughness,.31-.135*polishedTrack,clamp(snowTrackDark+snowSlushWet,0.,1.));
 }
 // F0=((1.333-1)/(1.333+1))^2 for a dielectric air-water interface.
 material.clearcoatF0=vec3(.0204);
 #endif
 // Water-immersed stone has far less index contrast than stone in air.
 material.specularColor*=mix(1.,.3,wetPuddle);
 material.specularF90*=mix(1.,.3,wetPuddle);
`);
  // Weather-dependent sky/environment specular; not reflections of nearby
  // objects. Preserve PMREM roughness and blend its colour toward live sky.
  const env=THREE.ShaderChunk.envmap_physical_pars_fragment.replace('return envMapColor.rgb * envMapIntensity;',`
    float h=pow(clamp(mix(max(reflectVec.y,0.),.31,roughness*.64),0.,1.),.45);
    vec3 weatherSky=mix(uRoadSkyHorizon,uRoadSkyZenith,h);
    weatherSky+=uRoadSkySun*.115*(1.-uRoadCloud)*pow(max(dot(reflectVec,uRoadSunDir),0.),mix(56.,8.,roughness));
    // Bound the sky-only mirror contribution to approximate sky occlusion.
    // Rough wet asphalt keeps the scene's environment level.
    float water=(1.-smoothstep(.08,.30,roughness))*clamp(uRoadWetness*4.,0.,1.);
    float skyMix=max(clamp(uRoadWetness*(.63+.25*uRoadCloud),0.,.88),water);
    return mix(envMapColor.rgb,weatherSky,skyMix)*mix(envMapIntensity,max(envMapIntensity,.68),water);
  `);
  s.fragmentShader=s.fragmentShader.replace('#include <envmap_physical_pars_fragment>',env);
  s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
  #ifndef USE_ENVMAP
    vec3 viewDirW=normalize(cameraPosition-vWetWorld);
    vec3 normalW=normalize(vec3(0.,1.,-(.03125*sin(wetZ/240.)+.0125*sin(wetZ/160.))));
    float fres=.0204+.9796*pow(1.-max(dot(viewDirW,normalW),0.),5.);
    vec3 R=reflect(-viewDirW,normalW);
    vec3 sky=mix(uRoadSkyHorizon,uRoadSkyZenith,pow(max(R.y,0.),.45));
    outgoingLight+=sky*fres*(wetFilm*.18+wetPuddle*.50);
  #endif
  ${roadLightStreakApplyGLSL}
  ${roadPoolsGLSL}
  #include <opaque_fragment>
  gl_FragColor.rgb=coastWoodHaze(gl_FragColor.rgb,vWetWorld,uRoadSkyHorizon,uRoadSkySun,uRoadSunDir,uRoadMist,uRoadCloud);
  `);
  addRoadRetro(s,retroUniforms,'vWetWorld','vWetUv');
 };
 mat.customProgramCacheKey=()=>'coast-desktop-wet-asphalt-9-polished-ice';return mat;
}
function landMaterial(uniforms){
const m=new THREE.MeshLambertMaterial({vertexColors:true});
m.onBeforeCompile=s=>{Object.assign(s.uniforms,{uWoodMist:{value:0},uWoodCloud:{value:0},uWoodSunDir:{value:new THREE.Vector3(-.65,.67,-.36).normalize()},uWoodHorizon:{value:new THREE.Color(0xc5d8de)},uWoodSun:{value:new THREE.Color(0xfff4dc)}},uniforms);s.vertexShader='attribute vec2 coastCliffTag; attribute vec2 coastBedTag; attribute vec2 coastFloorTag; attribute vec3 coastSwardTag; varying vec2 vCoastCliff,vCoastFloor,vCoastBed; varying vec3 vCoastSward; varying vec3 vCoastP; varying float vSeaward;\n'+s.vertexShader;s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCoastP = (modelMatrix * vec4(transformed,1.)).xyz; vCoastCliff=coastCliffTag; vCoastBed=coastBedTag; vCoastFloor=coastFloorTag; vCoastSward=coastSwardTag; float seaZ=vCoastP.z; vSeaward=step(vCoastP.x,25.*sin(seaZ/158.)+10.*sin(seaZ/73.)+65.*sin(seaZ/530.));');s.fragmentShader='varying vec3 vCoastP; varying vec2 vCoastCliff,vCoastFloor,vCoastBed; varying vec3 vCoastSward; varying float vSeaward; uniform sampler2D uCoastRock,uCoastGround,uCoastCliffAlbedo,uCoastCliffNormal,uCoastForest,uCoastMineral,uCoastForestNormal,uCoastMineralNormal,uCoastSwardColor,uCoastSwardNormal; uniform float uCoastPhotoMix,uCoastCliffMix,uCoastFloorMix,uCoastSwardMix,uCoastSnow,uWoodMist,uWoodCloud; uniform vec3 uWoodSunDir,uWoodHorizon,uWoodSun;\n'+WOOD_VALLEY_GLSL+SWARD_GLSL+s.fragmentShader;s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec3 au=abs(normalize(cross(dFdx(vCoastP),dFdy(vCoastP))));
 float seaFace=vSeaward*step(.001,vCoastCliff.x);
float distCoast=length(cameraPosition-vCoastP);
float closeFade=1.-smoothstep(34.,172.,distCoast);
vec2 floorF=vCoastP.xz*.5,floorM=vCoastP.xz*.3125;
vec2 floorDx=dFdx(vCoastP.xz),floorDy=dFdy(vCoastP.xz);
float floorW=clamp(vCoastFloor.x,0.,1.),floorG=clamp(vCoastFloor.y,0.,1.);
float floorBlend=clamp((floorG/(floorW+floorG+.0001)-.04)/.92,0.,1.);
float legacyFloorStrength=max(floorW,floorG)*(1.-smoothstep(35.,105.,distCoast))*smoothstep(.40,.83,au.y)*uCoastFloorMix;
float swardClimate=clamp(vCoastSward.y,0.,1.);
float legacyPurity=max(1.-smoothstep(.06,.32,floorBlend),smoothstep(.68,.94,floorBlend));
// Preserve the old continuous two-surface blend at a substantial
// mineral/litter boundary instead of adding a discontinuous third lookup.
float overlapGate=mix(1.,legacyPurity,smoothstep(.004,.035,legacyFloorStrength));
float swardSide=mix(1.,(1.-smoothstep(.002,.045,vCoastCliff.x))*(1.-smoothstep(.01,.035,floorG)),step(.5,vSeaward));
float swardLand=clamp(vCoastSward.x,0.,1.)*smoothstep(.48,.84,au.y)*uCoastSwardMix*overlapGate*swardSide;
 // Leafy, irregular herbaceous cover on the open slopes beyond the town.
 // Reuse the existing leaf/soil photo and two-sampler blend; do not add a
 // third texture lookup or alter ground/road meshes.
 float townHill=townHillMeadowGate(vCoastP,au.y,vCoastSward.x,vCoastCliff.x,floorG)*uCoastSwardMix;
 vec3 hillField=vec3(.5);
 if(townHill>.001){
  float footprint=max(length(floorDx),length(floorDy));
  hillField=townHillMeadowField(vCoastP.xz,footprint);
  swardLand=max(swardLand,townHill*mix(.48,.86,hillField.x)*overlapGate);
  swardClimate=mix(swardClimate,.60,townHill*.45);
 }
// The existing signed habitat channel carries the inland meadow only
// on untagged ground. Steep ledges keep the photographed limestone.
float roadsideMeadow=max(0.,-vCoastSward.z)*smoothstep(.24,.54,uWoodSunDir.y)*
 smoothstep(.48,.81,au.y)*(1.-smoothstep(.04,.45,vCoastCliff.x))*uCoastSwardMix;
if(roadsideMeadow>.001){
 swardLand=max(swardLand,roadsideMeadow);
 swardClimate=max(swardClimate,.72*roadsideMeadow);
}
 float hillScanGain=1.;
// Coarse, biome-level variation remains legible beyond microtexture range.
// Bridge-deck tags, road, overlook apron, shoulder, shore and cliff faces have zero swardLand.
if(swardLand>.001){
 vec3 inlandPalette=mix(vec3(.96,.96,.81),vec3(.78,1.09,.78),swardClimate);
 diffuseColor.rgb*=mix(vec3(1.0),inlandPalette,swardLand*(.24+.51*smoothstep(45.,165.,distCoast))*(1.-smoothstep(230.,420.,distCoast)));
}
float swardStrength=swardLand*mix(1.-smoothstep(45.,185.,distCoast),1.-smoothstep(105.,270.,distCoast),townHill);
float swardBlend=swardStrength>.005?clamp(swardStrength/(swardStrength+legacyFloorStrength+.00001),0.,1.):0.;
if(swardBlend>.001&&legacyFloorStrength<.005)swardBlend=1.;
float floorStrength=max(legacyFloorStrength,swardStrength);
// Always use the same UV and derivatives for the two grass maps.
// Only the tagged sward branch pays for the analytic, static projection.
mat2 swardJac=mat2(.5);
vec2 swardUV=floorF,swardDx=floorDx*.5,swardDy=floorDy*.5;
if(swardBlend>0.){
 swardUV=swardTextureUV(vCoastP.xz,swardJac);
 swardDx=swardJac*floorDx;swardDy=swardJac*floorDy;
}
if(uCoastPhotoMix>.001){
  // The cliff is projected along its vertical face, grass across the ground.
  // Vertex colors preserve hue variations, and a luminance-normalized
  // photo overlay preserves the real geological features without darkening.
  float face=smoothstep(.27,.77,1.-au.y);
  vec2 rockUV=vec2(vCoastP.z,vCoastP.y+vCoastP.x*.045)*.235;
  if(seaFace>.5){vec3 p=vCoastP;rockUV=vec2(p.z*.126+p.y*.034+.19*sin(p.z*.053+p.y*.19),p.y*.173+.34*sin(p.z*.025+p.y*.11)+.13*sin(p.z*.088));}
  vec3 rockPhoto=texture2D(uCoastRock,rockUV).rgb;
  vec3 groundPhoto=texture2D(uCoastGround,vCoastP.xz*.068).rgb;
  float groundDetail=(1.-smoothstep(24.,105.,distCoast))*(1.-face)*(1.-smoothstep(.30,.72,floorStrength));
  vec2 detailUV=vec2(vCoastP.x*.394+vCoastP.z*.113,vCoastP.z*.394-vCoastP.x*.113),detailDx=dFdx(detailUV),detailDy=dFdy(detailUV);
  if(groundDetail>.005)groundPhoto=mix(groundPhoto,texture2DGradEXT(uCoastGround,detailUV,detailDx,detailDy).rgb,groundDetail*.86);
  vec3 photo=mix(groundPhoto,rockPhoto,face);
  float lum=dot(photo,vec3(.2126,.7152,.0722));
  float gain=clamp(1.+(lum-mix(.135,.16,face))*4.0,.48,1.68);
  vec3 tintPhoto=clamp(photo/(lum+.025),vec3(.72),vec3(1.34));
  float photoFade=(1.-smoothstep(65.,335.,distCoast))*uCoastPhotoMix;
  diffuseColor.rgb*=mix(vec3(1.),gain*mix(vec3(1.),tintPhoto,.22),photoFade*.91);
}else{
  float g=fract(sin(dot(floor(vCoastP.xz*vec2(9.,11.))+floor(vCoastP.y*13.),vec2(17.13,65.78)))*3671.77)-.5;
  float rockband=sin(vCoastP.y*2.4+vCoastP.z*.09+sin(vCoastP.x*.63+vCoastP.z*.13)*1.7);
  diffuseColor.rgb*=1.+closeFade*(g*.12+rockband*.12*(1.-au.y));
}
// Real CC0 physically scaled ground pair. Provider sizes: 2m litter,
// 3.2m mineral soil. Continuous, world-coordinate map projections; no
// geometry/displacement, only high near surface luminance and GL normals.
if(floorStrength>.005){
 vec3 realFloor;
 // Grass competes with the dominant existing soil/litter surface. Its
 // landward mask begins beyond the gravel strip, so the only three-way
 // transition is the tiny feather between habitat bands. Keep at most
 // two diffuse samples per pixel in this floor branch, including the mask.
 if(swardBlend>0.){
  vec4 leafTexel=texture2DGradEXT(uCoastSwardColor,swardUV,swardDx,swardDy);
  vec3 grass=swardGrade(leafTexel,swardClimate);
  if(townHill>.001){
   float photoLum=dot(leafTexel.rgb,vec3(.2126,.7152,.0722));
   float footprint=max(length(floorDx),length(floorDy));
   hillScanGain=mix(1.,clamp(photoLum/.205,.62,1.48),1.-smoothstep(.12,.65,footprint));
  }
  if(swardBlend>=1.)realFloor=grass;
  else {vec3 baseSoil=floorBlend<.5?texture2DGradEXT(uCoastForest,floorF,floorDx*.5,floorDy*.5).rgb:texture2DGradEXT(uCoastMineral,floorM,floorDx*.3125,floorDy*.3125).rgb;
   realFloor=mix(baseSoil,grass,swardBlend);}
 }
 else if(floorBlend<=0.)realFloor=texture2DGradEXT(uCoastForest,floorF,floorDx*.5,floorDy*.5).rgb;
 else if(floorBlend>=1.)realFloor=texture2DGradEXT(uCoastMineral,floorM,floorDx*.3125,floorDy*.3125).rgb;
 else realFloor=mix(texture2DGradEXT(uCoastForest,floorF,floorDx*.5,floorDy*.5).rgb,texture2DGradEXT(uCoastMineral,floorM,floorDx*.3125,floorDy*.3125).rgb,floorBlend);
 float localLum=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
 float lit=clamp(.85+.48*localLum,.86,1.07);
 // Preserve regional macro color through the already authored vertex
 // pigment, but keep each tiny real twig, stone and leaf shape readable.
 vec3 palette=mix(vec3(1.0),clamp(diffuseColor.rgb/(localLum+.035),vec3(.65),vec3(1.35)),.20);
 diffuseColor.rgb=mix(diffuseColor.rgb,realFloor*palette*lit,floorStrength*mix(.89,.96,swardBlend));
}

 // Keep exposed soil warm at the fringes while broad living cover is green.
 // It is a diffuse pigment field, not artificial tree shadows or emissive
 // grass; existing sun, terrain normals, fog and weather still apply.
 if(townHill>.001){
  // Muted Mediterranean meadow tones in linear light. Larger organic
  // islands use a coarser palette; the real scanned 2m microtexture retains
  // its local scale without blowing up grass blades on a distant slope.
  vec3 soilTone=vec3(.162,.140,.088),dryTone=vec3(.130,.171,.073),turfTone=vec3(.060,.122,.047);
  vec3 hillPigment=mix(soilTone,dryTone,smoothstep(.12,.48,hillField.x));
  hillPigment=mix(hillPigment,turfTone,smoothstep(.39,.98,hillField.x));
  float broken=clamp(.84+.29*hillField.y+.23*(hillField.z-.5),.74,1.17);
  float fade=1.-smoothstep(230.,390.,distCoast);
  diffuseColor.rgb=mix(diffuseColor.rgb,hillPigment*broken*hillScanGain,townHill*fade*(.72+.19*hillField.x));
 }
// The final ground albedo retains broad organic/meadow pigment after
// the photographed floor mix. Only actual post-placed habitat vertices
// carry a nonzero third sward channel. No directional fake tree shadow,
// extra map lookup or lighting term; true terrain Lambert/shadows follow.
float habitatMacro=clamp(vCoastSward.z,0.,1.)*(1.-step(.5,vSeaward))*
 (1.-smoothstep(.002,.045,vCoastCliff.x))*(1.-smoothstep(.01,.035,floorG))*
 smoothstep(.48,.84,au.y)*min(uCoastFloorMix,uCoastSwardMix);
if(habitatMacro>.001){
 float grassWeight=clamp(vCoastSward.x,0.,1.);
 float meadowShare=grassWeight/(floorW+grassWeight+.0001);
 float meadowDominance=smoothstep(.30,.77,meadowShare);
 float litterDominance=1.-smoothstep(.20,.54,meadowShare);
 vec3 mellowLitter=vec3(.94,.89,.84);
 vec3 meadowTint=mix(vec3(.94,1.015,.86),vec3(.57,1.10,.60),swardClimate);
 vec3 substrateGrade=mix(vec3(1.),mellowLitter,litterDominance*.62*floorW);
 substrateGrade=mix(substrateGrade,meadowTint,meadowDominance*.95*smoothstep(.12,.60,grassWeight));
 float macroDistance=(.80+.20*smoothstep(24.,87.,distCoast))*(1.-smoothstep(230.,410.,distCoast));
 diffuseColor.rgb*=mix(vec3(1.),substrateGrade,habitatMacro*macroDistance);
}
// Real CC0 sedimentary cliff and lichen pair; matched diffuse+GL normal
// projection follows geological beds. Gate detail to the visible near cut.
// Preserve the fine variations sampled by the existing sward/gravel mix.
// This changes its broad albedo, not the exposure or the actual illumination.
if(roadsideMeadow>.001){
 float luma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
 // Straw remains at meadow fringes. Shaded growth takes a deeper green,
 // retaining the existing grass scan's local light and dark structure.
 vec3 meadowColor=mix(vec3(.174,.197,.084),vec3(.053,.147,.046),
   smoothstep(.20,.80,roadsideMeadow));
 float detail=clamp(luma/.20,.54,1.51);
 diffuseColor.rgb=mix(diffuseColor.rgb,meadowColor*detail,roadsideMeadow*.97);
}
float cliffFace=smoothstep(.20,.65,1.-au.y)*vCoastCliff.x;
// Erosion benches retain exposed limestone even when the face approaches
// horizontal. The separately feathered bed mask ends at the dry toe, not
// the coarser interpolated beach/cliff tag boundary.
float bedFace=seaFace*smoothstep(0.,.73,vCoastBed.x)*(.68+.12*(1.-clamp(vCoastCliff.y,0.,1.)));
cliffFace=max(cliffFace,bedFace);
float cliffStrength=cliffFace*(1.-smoothstep(92.,215.,distCoast))*uCoastCliffMix;
vec2 cliffUV=vec2(vCoastP.z+vCoastP.y*.075,vCoastP.y+vCoastP.x*.039)*.39;
if(seaFace>.5){vec3 p=vCoastP;cliffUV=vec2(p.z*.218+p.y*.019+.22*sin(p.z*.036-p.y*.19),p.y*.30+p.x*.014+.26*sin(p.z*.033+p.y*.15)+.09*sin(p.z*.127)+vCoastBed.y);}
if(cliffStrength>.007){
 vec3 layer=texture2D(uCoastCliffAlbedo,cliffUV).rgb;
 vec3 macro=texture2D(uCoastCliffAlbedo,cliffUV*.348+vec2(.31,.63)).rgb;
 vec3 photoStone=mix(layer,macro,.27);float lGain=clamp(dot(photoStone,vec3(.2126,.7152,.0722))/.1133,.33,2.60);vec3 slate=mix(vec3(lGain),clamp(photoStone/vec3(.134,.10945,.0907),vec3(.30),vec3(2.65)),.32);
 float fissure=sin(vCoastP.y*1.25+vCoastP.z*.063+macro.r*9.0);
 float chalk=smoothstep(.35,.75,.52+.29*fissure+.49*(macro.r-.14)-.20*vCoastCliff.y);
 vec3 bedrock=mix(diffuseColor.rgb,vec3(.40,.375,.315),chalk*.63);
 float damp=clamp(vCoastCliff.y*.21+macro.g*.32,0.,.28);
 bedrock=mix(bedrock,bedrock*vec3(.75,1.02,.64),damp);
 diffuseColor.rgb=mix(diffuseColor.rgb,bedrock*slate,cliffStrength*.90);
 if(seaFace>.5)diffuseColor.rgb=mix(diffuseColor.rgb,bedrock*slate,.39*cliffStrength);
 else if(distCoast<118.){
  // Scoured horizontal bedding crosses the steep cut. Catch snow on the
  // upwind lip only, exposing the darker wet fracture immediately below.
  float pocket=swardNoise(cliffUV*vec2(.73,1.25));
  float seam=vCoastP.y*.65+vCoastP.z*.043+.49*pocket+.90*macro.g+.36*layer.r;
  float openJoint=abs(fract(seam)-.5);
  float shelf=1.-smoothstep(.026,.112,openJoint);
  float exposure=cliffStrength*(1.-smoothstep(45.,118.,distCoast));
  float breakUp=smoothstep(.46,.85,pocket+.72*layer.g);
  diffuseColor.rgb*=1.-exposure*(.39*shelf+.14*(1.-pocket));
  float crust=(1.-smoothstep(.026,.174,abs(fract(seam)-.592)))*breakUp;
  vec3 frost=vec3(.54,.59,.65)*clamp(.64+layer.g*2.,.58,1.23);
  diffuseColor.rgb=mix(diffuseColor.rgb,frost,uCoastSnow*exposure*crust*.84);
 }
}
// Shaded woodland humus/moss deepening and sun-oriented canopy dapple.
// Strictly gated to the woodland corridor; leaves every other region untouched.
float woodFloorMask=coastWoodCorridor(vCoastP.z)*(1.-smoothstep(.002,.08,vCoastCliff.x))*smoothstep(.35,.82,au.y);
if(woodFloorMask>.001){
 float wSunOpen=smoothstep(.05,.28,uWoodSunDir.y)*(1.-.82*uWoodCloud);
 float wGap=coastWoodDapple(vCoastP.xz,uWoodSunDir);
 vec3 wShade=mix(vec3(.56,.63,.55),vec3(1.12,1.06,.78),wGap);
 diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.70,.75,.68),wShade,wSunOpen),woodFloorMask*.90);
}
if(uCoastSnow>.001){
 float snElev=smoothstep(-11.3,-9.8,vCoastP.y);
 float snMacro=swardNoise(vCoastP.xz*.045+vec2(13.7,5.2));
 float snPatch=swardNoise(vCoastP.xz*.21+vec2(41.3,17.9)+snMacro*1.3);
 float snNear=1.-smoothstep(40.,130.,distCoast);
 float snGrain=swardNoise(vCoastP.xz*1.35+vec2(7.4,29.1));
 float snLedge=.5+.5*sin(vCoastP.y*1.45+vCoastP.z*.07+snMacro*3.1);
 float snUp=au.y;
 float cliffZ=vCoastP.z;
 if(cliffZ>-577.&&cliffZ<-509.){
  float roadCenter=25.*sin(cliffZ/158.)+10.*sin(cliffZ/73.)+65.*sin(cliffZ/530.);
  float inlandOffset=vCoastP.x-roadCenter;
  float villageSlope=smoothstep(-577.,-554.,cliffZ)*(1.-smoothstep(-524.,-509.,cliffZ))*
    smoothstep(34.,40.,inlandOffset)*(1.-smoothstep(55.,62.,inlandOffset));
  snUp=mix(snUp,abs(dot(normalize(vNormal),viewMatrix[1].xyz)),villageSlope);
 }
 float snFlat=smoothstep(.46,.84,snUp+(snMacro-.5)*.22+(snPatch-.5)*.12);
 float snCliffDust=smoothstep(.22,.56,snUp)*smoothstep(.44,.86,snLedge)*.52;
 float snCliffMask=smoothstep(.15,.65,vCoastCliff.x);
 float snCover=mix(snFlat,max(snFlat*.80,snCliffDust),snCliffMask);
 float snShldr=smoothstep(.05,.65,floorG);
 float snScour=smoothstep(.24,.78,.55*snMacro+.45*snPatch);
 float snPatchiness=mix(.55+.45*snScour,.22+.64*snScour,snShldr);
 float snAmount=clamp(snCover*snElev*snPatchiness*(.78+.22*snGrain*snNear+.11*(1.-snNear))*uCoastSnow,0.,.88);
 float snLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(snLuma)*vec3(.90,.93,.97),uCoastSnow*.54);
 float snWetBorder=smoothstep(.10,.40,snAmount)*(1.-smoothstep(.45,.75,snAmount));
 diffuseColor.rgb*=1.-.16*snWetBorder;
 float snRelief=clamp(snLuma/.15,.76,1.18);
 vec3 snDirty=vec3(.36,.37,.39)*mix(1.,snRelief,.55);
 vec3 snClean=mix(vec3(.52,.54,.58),vec3(.67,.69,.73),clamp(.35*snMacro+.45*snPatch+.20*snGrain*snNear,0.,1.))*mix(1.,snRelief,.28);
 vec3 snTone=mix(snDirty,snClean,smoothstep(.28,.72,snAmount));
 diffuseColor.rgb=mix(diffuseColor.rgb,snTone,snAmount);
 if(snShldr>.01&&snNear>.01){
  // Granular snow gathers against the high edge of the ploughed verge.
  float grit=swardNoise(vCoastP.xz*6.6+vec2(13.,9.));
  float bank=smoothstep(.33,.69,snGrain*.56+snPatch*.44+grit*.17);
  vec3 granular=mix(snDirty*.56,snClean*(.68+grit*.4),bank);
  diffuseColor.rgb=mix(diffuseColor.rgb,granular,snShldr*snNear*uCoastSnow*.57);
 }
}
`);
s.fragmentShader=s.fragmentShader.replace('#include <tonemapping_fragment>',`
 gl_FragColor.rgb=coastWoodHaze(gl_FragColor.rgb,vCoastP,uWoodHorizon,uWoodSun,uWoodSunDir,uWoodMist,uWoodCloud);
 #include <tonemapping_fragment>
`);
s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
 // Derivative tangent frame in view space (same GL convention as source).
 // Compute differentials uniformly, then gate the normal-map lookup.
 vec3 cdp1=dFdx(-vViewPosition),cdp2=dFdy(-vViewPosition);
 vec2 cdu1=dFdx(cliffUV),cdu2=dFdy(cliffUV);
 if(cliffStrength>.015){
   vec3 cperp2=cross(cdp2,normal),cperp1=cross(normal,cdp1);
   vec3 ct=cperp2*cdu1.x+cperp1*cdu2.x,cb=cperp2*cdu1.y+cperp1*cdu2.y;
   float cinv=inversesqrt(max(max(dot(ct,ct),dot(cb,cb)),1.e-8));
   vec3 cn=texture2D(uCoastCliffNormal,cliffUV).xyz*2.-1.;
   cn.xy*=cliffStrength*.72;cn.z=max(cn.z,.18);
   normal=normalize(mat3(ct*cinv,cb*cinv,normal)*cn);
 }
 // Triangle-independent ground frame. Both source GL normal maps share
 // aligned horizontal tangent axes; blend only where terrain is gentle.
 vec2 fdu1=floorDx,fdu2=floorDy;
 float swardNormalStrength=mix(legacyFloorStrength*.77,floorStrength*.99*(1.-smoothstep(30.,92.,distCoast)),swardBlend);
 if(floorStrength>.015&&cliffStrength<.18&&(swardBlend<=0.||swardNormalStrength>.015)){
   vec3 fp2=cross(cdp2,normal),fp1=cross(normal,cdp1);
   vec3 ft=fp2*fdu1.x+fp1*fdu2.x,fb=fp2*fdu1.y+fp1*fdu2.y;
   float fi=inversesqrt(max(max(dot(ft,ft),dot(fb,fb)),1.e-8));
   vec3 fn;
   if(swardBlend>0.){
    vec3 grassN=texture2DGradEXT(uCoastSwardNormal,swardUV,swardDx,swardDy).xyz;
    // Project the encoded tangent normal into the legacy world XZ frame
    // before blending with unwarped litter/mineral normals (base scale .5).
    grassN.xy=vec2(.5)+transpose(swardJac)*(grassN.xy*2.-1.);
    if(swardBlend>=1.)fn=grassN;
    else {vec3 baseN=floorBlend<.5?texture2DGradEXT(uCoastForestNormal,floorF,floorDx*.5,floorDy*.5).xyz:texture2DGradEXT(uCoastMineralNormal,floorM,floorDx*.3125,floorDy*.3125).xyz;
      fn=mix(baseN,grassN,swardBlend);}
   }
   else if(floorBlend<=0.)fn=texture2DGradEXT(uCoastForestNormal,floorF,floorDx*.5,floorDy*.5).xyz;
   else if(floorBlend>=1.)fn=texture2DGradEXT(uCoastMineralNormal,floorM,floorDx*.3125,floorDy*.3125).xyz;
   else fn=mix(texture2DGradEXT(uCoastForestNormal,floorF,floorDx*.5,floorDy*.5).xyz,texture2DGradEXT(uCoastMineralNormal,floorM,floorDx*.3125,floorDy*.3125).xyz,floorBlend);
   fn=fn*2.-1.;
   fn.xy*=swardBlend>0.?swardNormalStrength:floorStrength*.77;fn.z=max(fn.z,.18);
   normal=normalize(mat3(ft*fi,fb*fi,normal)*fn);
 }
`);
};m.customProgramCacheKey=()=>'coast-terrain-strata-17-glacial-shelves';return m;}
/* Three-dimensional eroded coastal ranges. Three staggered nonuniform
   ridgelines, incised tributaries and wet marine terraces. World-coordinate
   functions with no source imagery or copied terrain; original geometry. */
import {remoteCape,remoteIsletGuard,foldedCrest,remoteRangeOrigin} from './massif-shapes.js';
import {RIDGE_BACK_COLUMN,RIDGE_COVERAGE_GLSL,ridgeIndex,WinterRidge} from './distant-impostor.js';
import {massifRowKnots,massifSurfaceGradient,massifBedTone,massifDepthPigment} from './massif-lattice.js';
const MASSIF_STEP=24,MASSIF_AHEAD=14,MASSIF_BACK=14;
const foothill=tint(0x435b49),chaparral=tint(0x7b8764),drySlope=tint(0x938872),upland=tint(0x65796f),lithic=tint(0x92968c),slateRidge=tint(0x68767c),limestone=tint(0xaba99c),wetRidge=tint(0x525952);
const folded=(x,z,k)=> Math.pow(1-Math.abs(2*noise(x,z,k)-1),2.0);
const shelfShape=d=> d>=1?0:Math.pow(Math.max(0,1-Math.pow(d,1.18)),1.24);
function massifProfile(z){
 // A broken first coastline, a dissected inner range and a farther spine.
 // Cross-shore sweep changes independently per range rather than tracking
 // the road's small-radius bends. Macro noise modulates each crest.
 const a0=535+155*(noise(z*.0011,2.3,783)-.5)+57*Math.sin(z*.0021+.8);
 const b0=1170+244*(noise(z*.00072,7.4,784)-.5)+85*Math.sin(z*.00136-1.2);
 const c0=1935+295*(noise(z*.00048,3.7,1181)-.5)+91*Math.sin(z*.00095+1.65);
 const near0=sm(-.76,.51,Math.sin(z/510-1.65)+.41*Math.sin(z/970+1.32));
 const middle0=.17+.83*sm(-.82,.61,Math.sin(z/1100+1.95)+.39*Math.sin(z/560-2.1));
 const far0=.24+.76*sm(-.83,.85,Math.sin(z/1580+.82)+.38*Math.sin(z/670+.7));
 const guard=remoteIsletGuard(z),cape=remoteCape(z),backCape=remoteCape(z+240),farCape=remoteCape(z+470);
 const ridgeA=foldedCrest(z+91,735,111),ridgeB=foldedCrest(z-254,1125,211),ridgeC=foldedCrest(z+330,1480,311);
 const a=mix(a0,Math.max(411,a0-32*cape+34*(ridgeA-.5)),guard);
 const b=mix(b0,b0+62*(ridgeB-.5)-24*backCape,guard);
 const c=mix(c0,c0+79*(ridgeC-.5),guard);
 const near=mix(near0,Math.max(near0,cape),guard),middle=mix(middle0,Math.max(middle0,.81*backCape),guard),far=mix(far0,Math.max(far0,.64*farCape),guard);
 const peak=(p,seed)=>.55*noise(z*p,12,seed)+.27*noise(z*p*2.81,2.6,seed+1)+.18*folded(z*p*4.2,6.7,seed+2);
 const ap=99+143*peak(.0021,795)+32*folded(z*.0071,4,885)+12*folded(z*.014,4.3,892);
 const bp=161+201*peak(.00167,799)+56*folded(z*.0056,8,887)+15*folded(z*.011,8.3,894);
 const cp=231+262*peak(.00134,819)+66*folded(z*.0040,12.7,889)+21*folded(z*.009,12.3,896);
 const A=mix(ap*near0,(ap*(.91+.17*ridgeA)+18*ridgeA+(36*ridgeA+35)*cape)*near,guard);
 const B=mix(bp*middle0,(bp*(.92+.14*ridgeB)+22*ridgeB+(35*ridgeB+28)*backCape)*middle,guard);
 const C=mix(cp*far0,(cp*(.93+.12*ridgeC)+23*ridgeC+32*ridgeC*farCape)*far,guard);
 const v1=mix(a,b,.52),v2=mix(b,c,.51),front=mix(240,a,.22);
 const xs=[175,215,240,front,...[.19,.36,.54,.72,.87,1].map(t=>mix(front,a,t)),
  ...[.17,.36,.59,.80,1].map(t=>mix(a,v1,t)),
  ...[.20,.41,.64,.83,1].map(t=>mix(v1,b,t)),
  ...[.24,.48,.72,1].map(t=>mix(b,v2,t)),
  ...[.25,.48,.72,.88,1].map(t=>mix(v2,c,t)),
  ...[.14,.31,.51,.73,1].map(t=>mix(c,2880,t))];
 return {a,b,c,A,B,C,xs,near,middle,far,guard};
}
function erodedRidge(o,z,axis,amp,front,back,seed,guard=0){
 const d=(o-axis)/(o<axis?front:back),r=Math.abs(d),base=shelfShape(r);
 if(base<=0||amp<.03)return 0;
 // Valleys run down the flanks and merge at the foot. The displacement
 // increases away from the watershed and branches at finer scales.
 const side=o<axis?-1:1,warp=z+side*(o-axis)*.43+42*(noise(o*.0034,z*.0016,seed)-.5);
 const g=folded(warp*.0065,r*.45,seed+1);
 const branch=folded(warp*.013+r*.93,r*.84,seed+2);
 const head=sm(.08,.30,r),foot=1-sm(.70,1.0,r);
 const incise=(.32*g+.16*branch*(1-g*.61))*head*foot;
 const shoulders=fb(warp*.0034,o*.008,seed+3)-.48;
 const spine=folded(z*.0073+o*.0028,5.7,seed+7);
 // Broad rocky shoulder courses and branching tributaries now shape
 // the flank itself; all new relief dies before the submerged foot.
 const shelf=guard*.105*(side<0?1:.38)*sm(.28,.43,r)*(1-sm(.61,.86,r))*(.55+.45*spine);
 const erosion=incise*(1+guard*.22);
 return amp*Math.max(0,base*(1+(.13*shoulders+.065*spine))+shelf-erosion*sm(.07,.24,base));
}
function massifHeight(o,z,m){
 const shell=sm(175,270,o)*(1-sm(2220,2880,o));
 const p1=erodedRidge(o,z,m.a,m.A,345,460,1401,m.guard);
 const p2=erodedRidge(o,z,m.b,m.B,495,520,1421,m.guard);
 const p3=erodedRidge(o,z,m.c,m.C,630,710,1441,m.guard);
 // Keep the landforms physically joined to their submerged base. A low
 // narrow apron supports coastal benches, but never fills the entire bay.
 const v=Math.max(p1,p2,p3),minor=p1+p2+p3-v;
 const bench=15*m.near*Math.exp(-Math.pow((o-(m.a-184))/110,2));
 const stone=(fb(o*.010,z*.006,1460)-.48)*14*sm(4,38,v);
 return WATER-16+shell*Math.max(0,v+minor*.23+bench+stone);
}
function massifGeometry(zone,cache){
 const start=(zone-MASSIF_AHEAD)*L,end=(zone+MASSIF_BACK)*L,rows=[];
 // The 5.4km window shifts by eight nominal rows per road tile. Cache the
 // globally selected knots and shaded rows within that same bounded window.
 const raw=cache.raw,shaded=cache.shaded,knots=cache.knots||(cache.knots=new Map());
 const firstTile=Math.floor((start-MASSIF_STEP)/L),lastTile=Math.floor((end+MASSIF_STEP)/L);
 for(const id of knots.keys())if(id<firstTile||id>lastTile)knots.delete(id);
 for(const z of raw.keys())if(z<start-MASSIF_STEP||z>end+MASSIF_STEP)raw.delete(z);
 for(const z of shaded.keys())if(z<start||z>end)shaded.delete(z);
 // Extra offscreen neighbour rows give true cross-window normals and
 // curvature. Nominal row keys retain exact overlap; the chosen world Z
 // values are curvature-distributed inside each 192m tile.
 for(let key=start-MASSIF_STEP;key<=end+MASSIF_STEP;key+=MASSIF_STEP){
  let v=raw.get(key);
  if(!v){
   const id=Math.floor(key/L),slot=(key-id*L)/MASSIF_STEP;
   let z=key;
   if(slot){let k=knots.get(id);if(!k){k=massifRowKnots(id,massifProfile,massifHeight,(zz,p)=>remoteRangeOrigin(zz,roadX(zz),p.guard));knots.set(id,k);}z=k[slot];}
   const m=massifProfile(z),rx=remoteRangeOrigin(z,roadX(z),m.guard);v={key,z,m,rx,ys:m.xs.map(o=>massifHeight(o,z,m))};raw.set(key,v);
  }
  rows.push(v);
 }
 const rowCount=rows.length-2,N=rows[0].m.xs.length;
 const pos=new Float32Array(rowCount*N*3),colors=new Float32Array(pos.length),normals=new Float32Array(pos.length);
 const indices=new Uint16Array((rowCount-1)*(N-1)*6);let ip=0;
 const columns=new Uint8Array(rowCount*N);
 for(let i=0;i<columns.length;i++)columns[i]=i%N;
 for(let row=1;row<rows.length-1;row++){
  const current=rows[row],{key,z,m,rx,ys}=current,prev=rows[row-1],next=rows[row+1];
  let ready=shaded.get(key);
  if(!ready){
   ready={p:new Float32Array(N*3),c:new Float32Array(N*3),n:new Float32Array(N*3)};
   for(let j=0;j<N;j++){
   const o=m.xs[j],y=ys[j],j0=Math.max(0,j-1),j1=Math.min(N-1,j+1);
   // Morphology and surface colour reflect full 2D slope, not merely the
   // cross section. Concave gullies retain darker damp vegetated soils.
   const {gx,gz,nx,ny,nz,dx,dz}=massifSurfaceGradient(current,prev,next,j);
   const slope=Math.hypot(gx,gz),along=mix(prev.ys[j],next.ys[j],(z-prev.z)/dz);
   const curvature=(along-y)*2/(dz*.15)+(ys[j0]+ys[j1]-2*y)/(dx*.15+1);
   const n=fb(o*.016,z*.009,1470),mottle=fb(o*.0038,z*.0031,1472);
   const moisture=clamp(.45+.26*mottle+.15*sm(.3,1.7,curvature)-.11*sm(60,390,y),0,1);
   const farMix=sm(710,1750,o);
   const grass=blend(blend(foothill,chaparral,.20+n*.64),upland,farMix*.62);
   const exposed=clamp(.10+.70*sm(.30,1.22,slope)+.37*sm(128,340,y)-.13*sm(.35,1.6,curvature)+.10*m.guard*sm(.46,1.1,slope),0,.95);
   const bed=massifBedTone(o,z,y,n,mottle,m.guard,WATER);
   const stone=blend(blend(blend(drySlope,lithic,.32+farMix*.50),slateRidge,.28*n),limestone,sm(.49,.83,bed)*sm(125,320,y)*.46);
   const shade=(.79+.26*n)*(1-.23*sm(.05,2.2,curvature))*(.93+.12*moisture)*(1-.095*m.guard*sm(.18,1.9,curvature));
   const wet=1-sm(WATER+.6,WATER+11.5,y);
   const col=massifDepthPigment(mult(blend(blend(grass,stone,exposed),wetRidge,wet*.73),shade),o,y,m.guard,WATER);
    ready.p.set([rx-o,y,z],j*3);ready.c.set(col,j*3);ready.n.set([nx,ny,nz],j*3);
   }
   shaded.set(key,ready);
  }
  pos.set(ready.p,(row-1)*N*3);colors.set(ready.c,(row-1)*N*3);normals.set(ready.n,(row-1)*N*3);
  if(row>1)for(let j=1;j<N;j++){
   const i=(row-1)*N+j;
   // Alternate diagonals in a fixed world parity, independent of the
   // streaming window. Triangle order matches the visual candidate.
   const q=((row+Math.round(start/MASSIF_STEP)+j)&1)?
     [i-N-1,i-N,i,i-N-1,i,i-1]:[i-N-1,i-N,i-1,i-N,i,i-1];
   indices.set(q,ip);ip+=6;
  }
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('color',new THREE.BufferAttribute(colors,3));g.setAttribute('normal',new THREE.BufferAttribute(normals,3));g.setAttribute('massifColumn',new THREE.BufferAttribute(columns,1));
 g.setIndex(new THREE.BufferAttribute(indices,1).setUsage(THREE.DynamicDrawUsage));g.computeBoundingSphere();
 g.userData.setRidgeTrimmed=ridgeIndex(g,N);
 return g;
}
function massifMaterial(uniforms){
 const mat=new THREE.MeshLambertMaterial({vertexColors:true,fog:false});
 mat.onBeforeCompile=s=>{
  Object.assign(s.uniforms,uniforms);
  s.vertexShader='uniform float uRidgeWeight; attribute float massifColumn; varying float vMassifColumn; varying vec3 vMassifWorld;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.y-=uRidgeWeight*smoothstep(12.,16.,massifColumn)*smoothstep(-1750.,-1360.,position.z)*(1.-smoothstep(-1330.,-990.,position.z))*max(0.,position.y+12.)*.78; vMassifWorld=(modelMatrix*vec4(transformed,1.0)).xyz; vMassifColumn=massifColumn;');
  s.fragmentShader='varying vec3 vMassifWorld; uniform vec3 uMassifHorizon,uMassifZenith,uMassifSolar,uMassifSolarColor; uniform float uMassifNear,uMassifFar,uMassifMist,uMassifCloud,uMassifRain,uMassifSnow;\n'+s.fragmentShader;
  s.fragmentShader=`varying float vMassifColumn;
${RIDGE_COVERAGE_GLSL}
uniform sampler2D uMassifRock; uniform float uMassifRockMix;
float coastMassHash(vec2 p){
 p=fract(p*vec2(.1031,.11369));p+=dot(p,p.yx+21.19);return fract((p.x+p.y)*p.x);
}
float coastMassNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(coastMassHash(i),coastMassHash(i+vec2(1.,0.)),f.x),
            mix(coastMassHash(i+vec2(0.,1.)),coastMassHash(i+1.),f.x),f.y);
}
vec3 coastMassSurface(vec3 p,vec3 wn,out float bedHeight,out float bedReliefGate){
 // Nonperiodic mineral grains and vegetation bands are anchored to real
 // mountain surfaces and attenuated when their footprint is subpixel.
 vec2 q=vec2(p.z+.39*p.x,p.x-.34*p.y);
 float broad=coastMassNoise(q*.0105);
 float tributary=coastMassNoise(vec2(q.x*.034+6.*broad,q.y*.0079));
 float finer=coastMassNoise(vec2(q.x*.077+1.9*tributary,p.y*.062+q.y*.022));
 float footprint=max(length(dFdx(q)),length(dFdy(q)));
 float detail=1.-smoothstep(4.,15.,footprint);
 float rib=pow(1.-abs(2.*tributary-1.),2.);
 float layer=.5+.5*sin(p.y*.117+p.x*.017+p.z*.011+3.5*broad);
 float damp=clamp(.66+.44*broad-.16*rib+.16*(finer-.5)*detail,0.,1.);
 float bed=clamp(.79+.21*layer+.23*broad+.28*(finer-.5)*detail,0.,1.35);
 vec3 oldSurface=mix(vec3(.71,.80,.74),vec3(1.12,1.08,.99),damp)*bed;
 // Fixed aspect and exposed slopes determine the ecological zones. The
 // same world noise breaks the boundaries of the karst and maquis, rather
 // than painting uniform altitude stripes or changing them as the sun moves.
 float slope=1.-clamp(wn.y,0.,1.);
 float high=smoothstep(80.,250.,p.y);
 float shelter=.52*broad+.22*(1.-rib)+.12*(.5+.5*wn.z)+.14*(1.-high);
 float rock=clamp(.74*smoothstep(.08,.40,slope)+.26*high+.18*rib,0.,1.);
 float forest=smoothstep(.32,.64,shelter)*(1.-smoothstep(.13,.43,slope))*(1.-.35*high)*(1.-.62*rock);
 float ecotone=forest-rock+.42*(finer-.5)*detail;
 float wood=smoothstep(-.10,.45,ecotone),lithic=smoothstep(-.10,.40,-ecotone);
 float split=.5+.5*sin(p.y*.31+p.x*.022+p.z*.018+2.4*tributary+2.*finer);
 float fractured=smoothstep(.23,.69,.58*finer+.42*rib);
 vec3 zoned=mix(vec3(1.18,1.17,1.08),vec3(.64,.82,.65),wood);
 zoned=mix(zoned,vec3(1.53,1.46,1.29),lithic);
 float canopy=smoothstep(.25,.72,finer);
 float gain=1.+lithic*((.10*(layer-.5)+.12*(split-.5))*(.25+.75*fractured)+.08*(rib-.5)+.19*(fractured-.5))
            +(.14*(finer-.5)+.30*wood*(canopy-.5))*detail;
 // Match the existing islet exclusion from massif-shapes.js, including
 // world-cell seams. Material effects end before the protected envelope.
 float isletDistance=abs(mod(p.z+505.+1632.,3264.)-1632.);
 float reserve=smoothstep(184.,278.,isletDistance);
 float shore=smoothstep(2.,20.,p.y+11.6);
 float dist=length(cameraPosition-p);
 float surfaceGate=reserve*shore*(1.-smoothstep(1000.,1850.,dist));
 // Distinguish contiguous lowland woods and scree. The tiny, rotated
 // canopy pigment and scanned rock luminance break the broad smooth mesh
 // colour without adding trees, polygons, texture loads or render passes.
 float actualSlope=1.-clamp(wn.y,0.,1.);
 float grove=smoothstep(.29,.68,.63*broad+.23*(1.-rib)+.14*finer)*
  (1.-smoothstep(.15,.57,actualSlope))*(1.-smoothstep(150.,365.,p.y));
 vec2 forestQ=vec2(.819*p.x+.574*p.z,-.574*p.x+.819*p.z);
 float canopyGrain=mix(.5,coastMassNoise(forestQ*.16+vec2(7.,31.)),1.-smoothstep(1.1,5.2,footprint));
 vec3 woodlandTone=mix(vec3(.40,.62,.43),vec3(.72,.89,.61),canopyGrain);
 vec3 landscape=mix(zoned*gain,woodlandTone,grove*.86);
 // Reuse one licensed sedimentary map as a macro fracture pigment.
 // Horizontal projection covers rounded slopes, vertical projection covers
 // sheer faces. Normal-based overlap prevents a stretched smear or hard
 // change at the crest. At most two samples and no new texture allocation.
 vec2 strataTop=mat2(.923880,.382683,-.382683,.923880)*p.xz*.040;
 strataTop+=vec2(.35*sin(p.x*.021+p.z*.027),.28*cos(p.z*.023-p.x*.016));
 vec2 strataFace=vec2(p.z*.037+.25*sin(p.x*.022+p.y*.027),
                       p.y*.037+.21*cos(p.z*.016-p.x*.014));
 vec2 topDx=dFdx(strataTop),topDy=dFdy(strataTop);
 vec2 faceDx=dFdx(strataFace),faceDy=dFdy(strataFace);
 float rockPhoto=smoothstep(.35,.85,rock)*surfaceGate*uMassifRockMix;
 if(rockPhoto>.005){
  float faceWeight=smoothstep(.28,.76,1.-abs(wn.y));
  vec3 photo;
  if(faceWeight<=.001)photo=texture2DGradEXT(uMassifRock,strataTop,topDx,topDy).rgb;
  else if(faceWeight>=.999)photo=texture2DGradEXT(uMassifRock,strataFace,faceDx,faceDy).rgb;
  else photo=mix(texture2DGradEXT(uMassifRock,strataTop,topDx,topDy).rgb,
                 texture2DGradEXT(uMassifRock,strataFace,faceDx,faceDy).rgb,faceWeight);
  float fracture=clamp(dot(photo,vec3(.2126,.7152,.0722))/.1133,.57,1.52);
  landscape*=mix(1.,fracture,rockPhoto*.62);
 }
 vec3 target=clamp(clamp(landscape,vec3(.38),vec3(1.73)),oldSurface*.42,oldSurface*1.59);
 // Height uses the unfiltered ecotone, not screen derivatives from detail.
 float bedRock=smoothstep(-.10,.40,rock-forest);
 bedHeight=bedRock*(1.48*(layer-.5)+.70*(split-.5)+1.22*(rib-.5)+.85*(finer-.5));
 float worldFootprint=max(length(dFdx(p)),length(dFdy(p)));
 bedReliefGate=reserve*shore*(1.-smoothstep(3.,12.,worldFootprint))*(1.-smoothstep(850.,1550.,dist));
 return mix(oldSurface,target,surfaceGate*.92);
}
`+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   float massifBedHeight,massifReliefGate;
   vec3 massifWorldNormal=inverseTransformDirection(normal,viewMatrix);
   diffuseColor.rgb*=coastMassSurface(vMassifWorld,massifWorldNormal,massifBedHeight,massifReliefGate);
   if(uMassifSnow>.001){
    float mElev=smoothstep(8.,115.,vMassifWorld.y);
    float mSlope=smoothstep(.62,.88,massifWorldNormal.y);
    float mRidge=smoothstep(.42,.76,massifWorldNormal.y)*mElev;
    float mDriftA=coastMassNoise(vMassifWorld.xz*.016+vec2(3.1,9.7));
    float mDriftB=coastMassNoise(vMassifWorld.xz*.062+vec2(17.4,5.2));
    float mShelf=smoothstep(-.6,.8,massifBedHeight);
    float mCover=clamp((mSlope*.64+mRidge*.42)*(.45+.55*smoothstep(.24,.76,.65*mDriftA+.35*mDriftB))*(.78+.22*mShelf),0.,1.);
    float mFoot=smoothstep(-8.,18.,vMassifWorld.y);
    float mSnow=clamp(mCover*mFoot*uMassifSnow,0.,.84);
    float mL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(mL)*vec3(.78,.85,.91),uMassifSnow*.58);
    diffuseColor.rgb*=mix(1.,.76+.24*smoothstep(.42,.82,massifWorldNormal.y),uMassifSnow);
    vec3 mSnowCol=mix(vec3(.44,.47,.53),vec3(.67,.70,.75),clamp(.45*mDriftA+.35*mDriftB+.20*mElev,0.,1.));
    diffuseColor.rgb=mix(diffuseColor.rgb,mSnowCol*clamp(.86+.28*mL,.78,1.12),mSnow);
   }
   // A procedural scalar height and its surface gradient feed the real
   // Lambert light. Compute differentials before the optional relief gate;
   // no derivative of the screen-footprint LOD, texture read or extra light.
   vec3 msx=dFdx(-vViewPosition),msy=dFdy(-vViewPosition);
   float mhx=dFdx(massifBedHeight),mhy=dFdy(massifBedHeight);
   vec3 mr1=cross(msy,normal),mr2=cross(normal,msx);
   float mdet=dot(msx,mr1)*faceDirection;
   if(massifReliefGate>.0001&&abs(mdet)>1.e-6){
    vec3 mg=sign(mdet)*(mhx*mr1+mhy*mr2)/abs(mdet);
    mg*=min(1.,.16*inversesqrt(max(dot(mg,mg),1.e-12)));
    normal=normalize(normal-mg*massifReliefGate);
   }
  `);
  // Mix in LINEAR light before Three applies tone mapping/output conversion.
  // Coastal lowlands share the existing fog range. Taller mountain surfaces
  // emerge through the marine haze, then extinguish smoothly in distance.
  s.fragmentShader=s.fragmentShader.replace('#include <tonemapping_fragment>',`
   if(uRidgeWeight>0. && vMassifColumn>=${RIDGE_BACK_COLUMN.toFixed(1)} &&
      uRidgeWeight<1. && vMassifWorld.z>=-1344. && vMassifWorld.z<=576. && ridgeDither()<uRidgeWeight)discard;
   vec3 ray=vMassifWorld-cameraPosition;
   float d=max(length(ray),1.);
   vec3 dir=ray/d;
   float mist=uMassifMist;
   float sunH=uMassifSolar.y;
   float day=smoothstep(-.16,.18,sunH);
   float warm=(1.-smoothstep(.08,.43,sunH))*smoothstep(-.20,.08,sunH);
   float storm=smoothstep(.62,.98,uMassifCloud);
   // The visual trial found no meaningful gain in clear noon/clear night.
   // Preserve the original V13 air there, with one uniform branch: extra
   // scattering work only near the low sun or substantial daytime fog/rain.
   float gate=max(smoothstep(.012,.14,warm),smoothstep(.16,.68,storm)*smoothstep(.15,.6,day));
   float altitude=1.-exp(-max(0.,vMassifWorld.y+11.6)/105.);
   float layerDensity=1.-altitude;
   if(gate>.0001){
    // Integrated optical depth through an exponential marine layer along
    // the actual view ray, not only the mountain's endpoint altitude.
    float h0=max(0.,cameraPosition.y+11.6)/105.;
    float h1=max(0.,vMassifWorld.y+11.6)/105.;
    float startDensity=exp(-h0),endDensity=exp(-h1),dh=h1-h0;
    float meanDensity=abs(dh)<.035?exp(-.5*(h0+h1)):(startDensity-endDensity)/dh;
    meanDensity=clamp(meanDensity,0.,1.);
    layerDensity=mix(layerDensity,meanDensity,gate*(.16+.25*warm+.10*storm));
   }
   float mMistScale=uMassifSnow>.001?mix(1.,.62,uMassifSnow):1.;
   float airDensity=(.00037+.00135*mist)*mMistScale;
   float marineDepth=max(0.,d-uMassifNear);
   float marineDensity=(.00059+.00130*mist)*layerDensity*mMistScale;
   float airEnd=mix(2510.,1730.,mist);
   float visible=exp(-airDensity*max(0.,d-.64*uMassifNear)-marineDensity*marineDepth)
        *(1.-smoothstep(airEnd-620.,airEnd,d));
   if(visible<.0018)discard;
   vec3 air=mix(uMassifHorizon,uMassifZenith,pow(max(0.,ray.y/d),.45));
   if(gate>.0001){
    // The same broad directional scattering palette as the V16 High sky,
    // in linear radiance. No mountains textured with clouds or sun disks.
    float y=max(0.,dir.y),mu=clamp(dot(dir,uMassifSolar),-1.,1.);
    vec3 atmosphereAir=mix(uMassifHorizon,uMassifZenith,1.-exp(-y*(3.65-1.40*mist)));
    float rayleigh=.75*(1.+mu*mu);
    atmosphereAir*=mix(1.,mix(.92,1.05,rayleigh/1.5),smoothstep(.015,.22,y));
    float boundary=smoothstep(0.,.036,y);
    if(warm>.012&&day>.035){
     float az=dot(dir.xz,uMassifSolar.xz)*inversesqrt(max(dot(uMassifSolar.xz,uMassifSolar.xz),.003));
     float toward=smoothstep(-.10,.94,az);
     float amber=.75*warm*boundary*exp(-y*4.8)*(1.-.87*storm);
     atmosphereAir+=uMassifSolarColor*mix(.11,.23,toward)*amber;
     vec3 warmBand=atmosphereAir*vec3(1.12,.83,.61)+uMassifSolarColor*.055;
     atmosphereAir=mix(atmosphereAir,warmBand,amber*(.32+.56*toward));
     atmosphereAir=mix(atmosphereAir,atmosphereAir*vec3(.89,.94,1.06),warm*boundary*smoothstep(.17,.68,y)*.46*(1.-storm));
     // A finite aerosol forward lobe, never a second solar light.
     float forward=max(mu,0.);
     float g=mix(.81,.72,mist);
     float inv=inversesqrt(max(1.+g*g-2.*g*mu,.0001));
     float mie=(1.-g*g)*inv*inv*inv;
     float halo=min(mie*(.0026+.0037*warm),.23)+pow(forward,11.)*.052;
     halo+=pow(forward,25.)*.19*warm+pow(forward,4.)*.077*warm;
     atmosphereAir+=uMassifSolarColor*halo*day*warm*.64*(1.-.74*storm)*(1.-.72*uMassifRain)*boundary;
    }
    air=mix(air,atmosphereAir,gate*(.30+.36*warm+.10*storm));
   }
   // Wind-scoured gullies keep detail in the mid-distance snow.
   vec3 mp=vMassifWorld;
   vec2 fault=vec2(mp.z*.071-mp.x*.062,mp.y*.107-mp.x*.019);
   float folded=coastMassNoise(fault*.43);
   float cleft=coastMassNoise(fault+folded*3.);
   float talus=coastMassNoise(fault*vec2(3.84,2.)+cleft*2.5);
   // Alpine scree breaks up the snow line. Keep small fracture contrast
   // inside the footprint resolved by the current view.
   vec2 rockUV=vec2(mp.z*.009-mp.x*.007,mp.y*.011+.0017*mp.x);
   vec2 stoneUV=rockUV+vec2(folded*.12+cleft*.049,folded*.094);
   vec2 rockDx=dFdx(stoneUV),rockDy=dFdy(stoneUV);
   float grit=.5;
   if(uMassifRockMix>.001){
     vec3 stone=texture2DGradEXT(uMassifRock,stoneUV,rockDx,rockDy).rgb;
     grit=mix(.5,clamp(dot(stone,vec3(.2126,.7152,.0722))*4.4,.08,.98),uMassifRockMix);
   }
   float chute=1.-abs(2.*cleft-1.);
   float drift=smoothstep(.35,.65,folded*.18+chute*.20+talus*.25+grit*.37);
   float iceLine=smoothstep(12.,128.,mp.y+31.*talus);
   float cover=iceLine*drift*uMassifSnow*(1.-smoothstep(900.,1850.,d));
   gl_FragColor.rgb*=1.-.24*drift*uMassifSnow;
   float cut=clamp(.70+.23*folded+.43*(grit-.33)+.14*(talus-.55),.42,1.27);
   gl_FragColor.rgb*=cut;
   cover*=clamp(.61+.46*grit+.28*talus,.35,1.24);
   gl_FragColor.rgb+=mix(vec3(.040,.067,.114),vec3(.195,.215,.24),day)*cover;
   float marine=exp(-max(mp.y+11.,0.)*.036);
   float cliffDetail=smoothstep(15.,115.,mp.y)*(1.-smoothstep(840.,1750.,d));
   gl_FragColor.rgb=mix(air,gl_FragColor.rgb,visible+(1.-visible)*cliffDetail*(.18+.24*day));
   gl_FragColor.rgb+=vec3(.016,.033,.059)*marine*(1.-day);
   // Distant warm windows follow the actual shoreline surface, so ridges
   // hide them and parallax comes from the terrain itself.
   // Invert the screen-to-lot Jacobian so even a grazing slope has
   // round points of light. Suppress minified and edge-on cells.
   vec2 lot=vec2((mp.z-.92*mp.x)/6.9,mp.y/5.72-.033*mp.x+1.35*folded);
   vec2 lx=dFdx(lot),ly=dFdy(lot);
   float determinant=lx.x*ly.y-ly.x*lx.y;
   float span=max(length(lx),length(ly));
   if(day<.99&&mp.y<40.&&abs(determinant)>.0001){
     vec2 seed=vec2(coastMassHash(floor(lot)+76.2),coastMassHash(floor(lot)+34.7));
     vec2 delta=fract(lot)-(.29+.42*seed);
     vec2 pixelDelta=vec2(ly.y*delta.x-ly.x*delta.y,lx.x*delta.y-lx.y*delta.x)/determinant;
     float district=coastMassNoise(mp.xz*.007);
     float inhabited=smoothstep(.38,.69,district)*(1.-smoothstep(.0,38.,mp.y));
     float chance=coastMassHash(floor(lot));
     float lit=smoothstep(.48,.86,chance)*inhabited*(1.-smoothstep(.38,.89,span));
     float r2=dot(pixelDelta,pixelDelta);
     float l=exp(-r2*1.85)+.064*exp(-r2*.32);
     l*=1.-smoothstep(.23,.29,max(abs(delta.x),abs(delta.y)));
     vec3 windows=mix(vec3(1.,.36,.069),vec3(1.,.81,.46),coastMassHash(floor(lot)+.17));
     gl_FragColor.rgb+=windows*(1.-day)*(1.-smoothstep(1080.,1720.,d))*(lit*l*1.10+inhabited*.009);
   }
   #include <tonemapping_fragment>
  `);
 };
 mat.customProgramCacheKey=()=>'coast-massif-airlight-8-winter-ridge';return mat;
}
const LIGHTHOUSE_GLASS_TAG=9;
function masonryMaterial(uniforms,cliffUniforms,houseUniforms){
 const m=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
 m.onBeforeCompile=s=>{Object.assign(s.uniforms,uniforms,cliffUniforms,houseUniforms);
  s.vertexShader='attribute vec3 coastStoneUv; varying vec3 vCoastStoneUv; varying float vPropUp;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCoastStoneUv=coastStoneUv; vPropUp=normalize(mat3(modelMatrix)*objectNormal).y;');
  s.fragmentShader='varying vec3 vCoastStoneUv; varying float vPropUp; uniform sampler2D uMasonryMap,uCoastCliffAlbedo,uCoastCliffNormal,uHousePlaster,uHouseRoof,uApronMap,uHamletStoneNormal; uniform float uMasonryMix,uCoastCliffMix,uHouseMix,uHouseNight,uApronMix,uApronWetness,uHamletNormalMix,uCoastSnow;\n'+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   if(((vCoastStoneUv.z>.5&&vCoastStoneUv.z<1.5)||(vCoastStoneUv.z>6.5&&vCoastStoneUv.z<7.5))&&uMasonryMix>.001){
    vec3 ph=texture2D(uMasonryMap,vCoastStoneUv.xy).rgb;
    // Linear mean of the licensed photograph; retain the locally lit stone
    // color while photographic mortar/light-rock relief adds surface contrast.
    vec3 detail=clamp(ph/vec3(.3723,.2968,.2033),vec3(.34),vec3(1.86));
    diffuseColor.rgb*=mix(vec3(1.),detail,uMasonryMix*.91);
   } else if(vCoastStoneUv.z>1.5&&vCoastStoneUv.z<2.5&&uCoastCliffMix>.001){
    vec3 ph=texture2D(uCoastCliffAlbedo,vCoastStoneUv.xy).rgb;
    diffuseColor.rgb*=mix(vec3(1.),clamp(ph/vec3(.134,.10945,.0907),vec3(.32),vec3(2.35)),uCoastCliffMix*.9);
   } else if(vCoastStoneUv.z>2.5&&vCoastStoneUv.z<3.5&&uHouseMix>.001){
    vec3 ph=texture2D(uHousePlaster,vCoastStoneUv.xy).rgb;
    diffuseColor.rgb*=mix(vec3(1.),clamp(ph/vec3(.20528,.16843,.09855),vec3(.48),vec3(1.52)),uHouseMix*.65);
   } else if(vCoastStoneUv.z>3.5&&vCoastStoneUv.z<4.5&&uHouseMix>.001){
    vec3 ph=texture2D(uHouseRoof,vCoastStoneUv.xy).rgb;
    diffuseColor.rgb*=mix(vec3(1.),clamp(ph/vec3(.43633,.28180,.16194),vec3(.18),vec3(1.9)),uHouseMix*.94);
   } else if(vCoastStoneUv.z>5.5&&vCoastStoneUv.z<6.5&&uApronMix>.001){
    // The same locally loaded asphalt atlas, within a stripe-free region.
    vec2 auv=vec2(mix(.08,.22,fract(vCoastStoneUv.x*.42)),vCoastStoneUv.y/48.);
    vec3 stone=texture2D(uApronMap,auv).rgb;
    vec3 aggregate=clamp(stone/vec3(.072),vec3(.38),vec3(1.9));
    diffuseColor.rgb*=mix(vec3(1.),aggregate,.85)*mix(.51,.34,uApronWetness);
   } else if(vCoastStoneUv.z>4.5&&vCoastStoneUv.z<5.5){
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.25,.065),uHouseNight*.85);
   }
   if(uCoastSnow>.001&&!(vCoastStoneUv.z>4.5&&vCoastStoneUv.z<5.5)){
    bool isRoof=vCoastStoneUv.z>3.5&&vCoastStoneUv.z<4.5;
    bool isApron=vCoastStoneUv.z>5.5&&vCoastStoneUv.z<6.5;
    float pL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(pL)*vec3(.90,.93,.97),uCoastSnow*.44);
    float pPatch=.5+.5*sin(vCoastStoneUv.x*1.7+vCoastStoneUv.y*1.3);
    float pSnow=isRoof?smoothstep(.25,.68,vPropUp)*(.78+.18*pPatch):isApron?(.12+.24*pPatch):smoothstep(.50,.84,vPropUp)*(.72+.20*pPatch);
    if(vCoastStoneUv.z>2.12&&vCoastStoneUv.z<2.34){
     float chip=clamp(pL*2.9+.52*pPatch,.08,.99);
     pSnow=smoothstep(.21,.66,vPropUp+.16*chip)*(.76+.21*chip);
    }
    vec3 pCol=isApron?mix(vec3(.30,.31,.33),vec3(.48,.50,.54),pPatch):mix(vec3(.50,.52,.56),vec3(.62,.64,.68),pPatch);
    diffuseColor.rgb=mix(diffuseColor.rgb,pCol,clamp(pSnow*uCoastSnow,0.,.86));
   }`);
   s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    vec3 rdp1=dFdx(-vViewPosition),rdp2=dFdy(-vViewPosition);vec2 rdu1=dFdx(vCoastStoneUv.xy),rdu2=dFdy(vCoastStoneUv.xy);
    if(vCoastStoneUv.z>1.5&&vCoastStoneUv.z<2.5&&uCoastCliffMix>.01){
     vec3 rp2=cross(rdp2,normal),rp1=cross(normal,rdp1),rt=rp2*rdu1.x+rp1*rdu2.x,rb=rp2*rdu1.y+rp1*rdu2.y;
     float ri=inversesqrt(max(max(dot(rt,rt),dot(rb,rb)),1.e-8));vec3 rn=texture2D(uCoastCliffNormal,vCoastStoneUv.xy).xyz*2.-1.;
     rn.xy*=uCoastCliffMix*.80;rn.z=max(rn.z,.18);normal=normalize(mat3(rt*ri,rb*ri,normal)*rn);
    } else if(vCoastStoneUv.z>6.5&&vCoastStoneUv.z<7.5&&uHamletNormalMix>.01&&uMasonryMix>.01){
     // Same stone photo and UV scale as the existing diffuse. Only restrained,
     // local tangent-space relief; distance fade avoids distant mip shimmer.
     vec3 rp2=cross(rdp2,normal),rp1=cross(normal,rdp1),rt=rp2*rdu1.x+rp1*rdu2.x,rb=rp2*rdu1.y+rp1*rdu2.y;
     float ri=inversesqrt(max(max(dot(rt,rt),dot(rb,rb)),1.e-8));
     vec3 hn=texture2D(uHamletStoneNormal,vCoastStoneUv.xy).xyz*2.-1.;
     float amount=uHamletNormalMix*uMasonryMix*.78*(1.-smoothstep(52.,112.,length(vViewPosition)));
     hn.xy*=amount;hn.z=max(hn.z,.80);normal=normalize(mat3(rt*ri,rb*ri,normal)*hn);
    }`);
   s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    if(vCoastStoneUv.z>4.5&&vCoastStoneUv.z<5.5)totalEmissiveRadiance+=vec3(.94,.34,.075)*uHouseNight*.68;
    else if(uHouseNight>0.&&abs(vCoastStoneUv.z-${LIGHTHOUSE_GLASS_TAG}.0)<.5){
     vec2 pane=vCoastStoneUv.xy;
     float rim=smoothstep(.04,.23,min(pane.x,1.-pane.x));
     float lens=1.-smoothstep(.10,.49,length((pane-vec2(.5,.57))*vec2(1.,1.3)));
     totalEmissiveRadiance+=mix(vec3(.17,.081,.031),vec3(.62,.34,.138),lens)*mix(.60,1.,rim)*uHouseNight;
    }`);
 };
 m.customProgramCacheKey=()=>'coast-prop-surfaces-7-alpine';return decorateStonegateShoulderMaterial(m);
}
const terrainAt=(b,o,z)=>b.surface?b.surface(roadX(z)+o,z):ground(o,z);
import {roadPoolsGLSL} from './pass-lights.js';
import {addHighRail,railGuides,markLens,attachLenses,guideResponse,passWand} from './rail-profile.js';
function rail(batch,begin,end,off,mobile=false){const step=mobile?12:6,at=z=>off<0?off-10.9*lookoutWeight(z):off;if(off<0)railGuides(batch,{begin,end,at,roadX,roadY,roadSlope,box,sc,mobile});if(!mobile){addHighRail(batch,{begin,end,off,at,roadX,roadY,terrainAt,sc,scenicKind,box,mult});return;}for(let z=begin;z<end-.01;z+=step){const z1=Math.min(z+step,end),x=roadX(z)+at(z),x1=roadX(z1)+at(z1),y=roadY(z),y1=roadY(z1);const a=[x,y+.64,z], b=[x1,y1+.64,z1], c=[x1,y1+.95,z1],d=[x,y+.95,z], sign=Math.sign(off),upper0=[x-.05*sign,y+.96,z],upper1=[x1-.05*sign,y1+.96,z1];const mid0=[x-.10*sign,y+.80,z],mid1=[x1-.10*sign,y1+.80,z1];batch.face(a,b,mid1,mid0,mult(sc.steel,.78));batch.face(mid0,mid1,c,d,sc.steel);batch.face(d,c,upper1,upper0,mult(sc.white,.88));const zp=z+1.2,railOff=at(zp),py=roadY(zp),onDeck=scenicKind(Math.floor(zp/L))==='viaduct'&&Math.abs(zp-(Math.floor(zp/L)+.5)*L)<=60&&Math.abs(railOff)<8.42,po=railOff+(onDeck?-.08:.11)*sign;
 const base=onDeck?py-.08:Math.min(py-.08,terrainAt(batch,po,zp)-.12),capY=py+.84;
 box(batch,roadX(zp)+po,(base+capY)*.5,zp,.105,capY-base,.15,sc.post);if(Math.abs(Math.floor(z/step))%3===0)box(batch,x-.081*sign,y+.84,z,.13,.065,.17,sc.white);}}
function signTexture(){const c=makeCanvas(768,256);if(!c)return null;const g=c.getContext('2d');if(!g)return null;g.fillStyle='#215348';g.fillRect(0,0,768,256);g.strokeStyle='#d1d6bf';g.lineWidth=7;g.strokeRect(8,8,752,240);g.fillStyle='#e7ecdd';g.font='bold 72px Arial,sans-serif';g.fillText('COAST ROAD',39,113);g.font='38px Arial,sans-serif';g.fillText('NORTHBOUND',42,188);g.lineWidth=14;g.strokeStyle='#ecedda';g.beginPath();g.moveTo(671,192);g.lineTo(671,65);g.moveTo(642,96);g.lineTo(671,66);g.lineTo(700,96);g.stroke();return tex(c);}
function photoPlane(batch,coords,uv=[0,0,1,1]){const [u0,v0,u1,v1]=uv;let i=batch.v(coords[0],white,[u0,v0]);batch.v(coords[1],white,[u1,v0]);batch.v(coords[2],white,[u1,v1]);batch.v(coords[3],white,[u0,v1]);batch.q(i,i+1,i+2,i+3);}
import {addRuralCabin} from './rural-cabin.js';
function cabin(b,o,z,s=1){if(b.stone){addRuralCabin(b,o,z,s,{roadX,roadSlope,terrainAt,box,h2,tint,mult});return;}let x=roadX(z)+o,y=terrainAt(b,o,z);const wall=tint(0xddd5b7),roof=tint(0x865c40),glass=tint(0x3d5960);
 // Level masonry foundations extend down into every footprint corner. Keep
 // the roof/wall tops level even if the hillside or approach is graded.
 let foot=y-.20*s;for(const dx of [-2.5*s,2.5*s])for(const dz of [-3.5*s,3.5*s])foot=Math.min(foot,terrainAt(b,x+dx-roadX(z+dz),z+dz)-.12);
 const top=y+2.85*s;box(b,x,(foot+top)*.5,z,5.0*s,top-foot,7*s,wall);box(b,x,y+2.95*s,z,6*s,.24*s,7.7*s,roof);for(let i=0;i<3;i++){box(b,x-2.51*s,y+1.7*s,z+(i-1)*1.95*s,.05*s,1.05*s,1.04*s,glass);}box(b,x+1.25*s,y+3.6*s,z+1.6*s,.52*s,1.2*s,.58*s,sc.shale);}
function lighthouse(b,o,z){const x=roadX(z)+o,y=terrainAt(b,o,z),base=Math.min(-.65,...Array.from({length:12},(_,i)=>{const a=i*TAU/12,zz=z+1.25*Math.sin(a);return terrainAt(b,x+1.25*Math.cos(a)-roadX(zz),zz)-y-.10;})),rings=[[base,1.25,sc.white],[.4,1.17,sc.white],[6.5,.81,sc.white],[7,.84,sc.amber],[8.2,.81,sc.amber],[9,.78,sc.white],[9.25,1.05,sc.white],[9.47,1.05,sc.steel],[9.5,.77,sc.dark],[10.43,.76,sc.dark],[10.47,1.0,sc.amber],[11.28,.09,sc.amber]];for(let i=1;i<rings.length;i++)for(let k=0;k<12;k++){let a=k*TAU/12,e=(k+1)*TAU/12,p=(j,t)=>[x+Math.cos(t)*rings[j][1],y+rings[j][0],z+Math.sin(t)*rings[j][1]];b.face(p(i-1,e),p(i-1,a),p(i,a),p(i,e),rings[i][2]);}box(b,x,y+1.2,z+3.2,3.2,2.4,2.5,sc.white);box(b,x,y+2.37,z+3.2,3.6,.3,2.9,sc.amber);}
// Detailed version of the recurring coastal beacon, in the existing prop
// batch. All rings follow the original silhouette and buried foundation.
function coastalLighthouse(b,o,z){
 const x=roadX(z)+o,y=terrainAt(b,o,z);
 const base=Math.min(-.65,...Array.from({length:12},(_,i)=>{
  const a=i*TAU/12,zz=z+1.25*Math.sin(a);
  return terrainAt(b,x+1.25*Math.cos(a)-roadX(zz),zz)-y-.10;
 }));
 const lime=tint(0xe0d8c2),stone=tint(0x8b8a79),red=tint(0xa75634);
 const metal=tint(0x29383a),glass=tint(0x54777c),dark=tint(0x243638);
 const roof=tint(0x8b512f),brass=tint(0xb48f55);
 const rings=[[base,1.25],[.4,1.17],[6.5,.81],[7,.84],[8.2,.81],[9,.78],[9.25,1.05],[9.47,1.05],[9.5,.77],[10.43,.76],[10.47,1],[11.28,.09]];
 const radius=h=>{
  for(let i=1;i<rings.length;i++)if(h<=rings[i][0]){
   const [h0,r0]=rings[i-1],[h1,r1]=rings[i];
   return mix(r0,r1,(h-h0)/(h1-h0));
  }
  return rings.at(-1)[1];
 };
 for(let panel=0;panel<12;panel++){
  const a=panel*TAU/12,e=(panel+1)*TAU/12;
  const point=(u,h,depth=0,r=radius(h))=>[
   x+mix(Math.cos(a),Math.cos(e),u)*(r-depth),y+h,
   z+mix(Math.sin(a),Math.sin(e),u)*(r-depth)
  ];
  const strip=(lo,hi,c,l=0,r=1,d=0,uv=null)=>b.face(point(r,lo,d),point(l,lo,d),point(l,hi,d),point(r,hi,d),c,uv);
  const pane=(lo,hi,col)=>{
   const v0=(lo-9.61)/.70,v1=(hi-9.61)/.70;
   b.mappedFace([point(.91,lo),point(.09,lo),point(.09,hi),point(.91,hi)],
    col,[[1,v0],[0,v0],[0,v1],[1,v1]],LIGHTHOUSE_GLASS_TAG);
  };
  const weather=.90+.13*h2(Math.floor(z),panel,2381);
  const wall=mult(lime,weather);
  strip(base,.4,mult(stone,weather),0,1,0,panel%6<2?'zy':'xy');
  const door=panel===0,smallWindow=panel===1||panel===11;
  const opening=(lo,hi,l,r,finish)=>{
   strip(lo,hi,wall,0,l);strip(lo,hi,wall,r,1);
   strip(lo,hi,finish,l,r,.075);
   const reveal=mult(stone,.81);
   b.face(point(l,lo),point(l,lo,.075),point(l,hi,.075),point(l,hi),reveal);
   b.face(point(r,lo,.075),point(r,lo),point(r,hi),point(r,hi,.075),reveal);
   b.face(point(l,hi),point(l,hi,.075),point(r,hi,.075),point(r,hi),stone);
   b.face(point(l,lo,.075),point(l,lo),point(r,lo),point(r,lo,.075),stone);
  };
  if(door){opening(.4,1.99,.08,.92,metal);strip(1.99,2.08,stone);strip(2.08,3.3,wall);}
  else strip(.4,3.3,wall);
  if(smallWindow){strip(3.3,3.39,stone);opening(3.39,4.02,.28,.72,glass);strip(4.02,4.12,stone);strip(4.12,6.5,wall);}
  else{strip(3.3,4.12,wall);strip(4.12,6.5,mult(wall,1.025));}
  strip(6.5,7,mult(red,weather));strip(7,8.2,mult(red,1.13*weather));
  strip(8.2,9,wall);strip(9,9.25,mult(stone,1.11));strip(9.25,9.47,metal);
  strip(9.47,9.5,metal);strip(9.5,9.61,metal);
  strip(9.61,10.31,metal,0,.09);
  pane(9.61,9.94,mult(glass,.67+.28*weather));
  strip(9.94,9.98,metal,.09,.91);
  pane(9.98,10.31,mult(glass,1.12*weather));
  strip(9.61,10.31,metal,.91,1);
  strip(10.31,10.43,metal);strip(10.43,10.47,brass);
  strip(10.47,11.28,mult(roof,.82+.30*h2(Math.floor(z),panel,2382)));
  const rail=(low,high,u0=0,u1=1)=>b.face(point(u1,low,0,1.01),point(u0,low,0,1.01),point(u0,high,0,1.01),point(u1,high,0,1.01),metal);
  rail(9.72,9.754);rail(9.98,10.028);rail(9.47,10.028,0,.085);
 }
 box(b,x,y+1.2,z+3.2,3.2,2.4,2.5,lime,0,true);
 box(b,x,y+2.37,z+3.2,3.6,.3,2.9,roof);
}
// An irregular sea stack, built as a weathered ring mesh rather than a sphere.
// The same angular displacement runs through the rings so the strata line up.
import {addSeaStack,addSeaArch} from './sea-landmark-shapes.js';
import {addArchLandmark,isArchLandmarkReserved} from './arch-landmark.js';
function seaStack(b,x,z,sx,sz,h,seed){
 if(b.stone){addSeaStack(b,x,z,sx,sz,h,seed,{rng,WATER,sc,mult,blend});return;}
 const R=rng(seed,840),n=16,taper=[1.16,1.03,.9,.81,.68,.52,.37],up=[-.22,.02,.22,.41,.64,.86,1.0],rs=Array.from({length:n},()=>.76+.44*R()),caps=Array.from({length:n},()=>.88+.17*R()),offset=(R()-.5)*1.05,skew=(R()-.5)*.34;let prev=[];
 for(let j=0;j<taper.length;j++){let ring=[];for(let k=0;k<n;k++){let a=k*TAU/n+offset,rx=sx*rs[k]*taper[j],rz=sz*rs[k]*taper[j],v=up[j],wx=x+Math.cos(a)*rx+skew*sx*v,wz=z+Math.sin(a)*rz+.1*sz*v,wy=WATER+h*v*(j>=3?caps[k]:1);
 let c=j===0?sc.shale:j===1?blend(sc.shale,sc.sand,.13):j===6?blend(sc.shale,sc.moss,.55):blend(sc.shale,sc.stone,.2+.39*R());ring.push(b.v([wx,wy,wz],mult(c,.77+.20*R()+.04*j),null,b.stone?[wz*.31+wx*.075,wy*.31,2]:null));}
 if(j)for(let k=0;k<n;k++){let l=(k+1)%n;b.q(prev[l],prev[k],ring[k],ring[l]);}
 prev=ring;}let center=b.v([x+sx*skew,WATER+h*1.01,z+.1*sz],sc.moss,null,b.stone?[(z+.1*sz)*.31+(x+sx*skew)*.075,(WATER+h*1.01)*.31,2]:null);for(let k=0;k<n;k++)b.i.push(center,prev[(k+1)%n],prev[k]);
}
// Small architectural and civil-engineering landmarks, batched into the
// already allocated prop mesh. No individual scene nodes or new textures.
function tri(b,a,c,d,col){const i=b.v(a,col);b.v(c,col);b.v(d,col);b.i.push(i,i+1,i+2);}
function roadStrip(b,z0,z1,step,lo,hi,y,col,tag=null){for(let z=z0;z<z1-.001;z+=step){const q=Math.min(z1,z+step),a=lo(z),c=hi(z),d=lo(q),e=hi(q);b.face([roadX(z)+a,y(a,z),z],[roadX(z)+c,y(c,z),z],[roadX(q)+e,y(e,q),q],[roadX(q)+d,y(d,q),q],col,tag);}}
function woodBench(b,o,z){
 const x=roadX(z)+o,y=terrainAt(b,o,z)+.045,wood=tint(0x8d7451),metal=tint(0x555a55);
 // Faces seaward, seat and three narrow back slats.
 for(const q of [-.85,.85]){const zz=z+q,top=y+.505,foot=Math.min(y-.045,terrainAt(b,x-roadX(zz),zz)-.04);box(b,x,(foot+top)*.5,zz,.16,top-foot,.19,metal);}
 box(b,x,y+.49,z,.46,.11,2.02,wood);
 for(const a of [.72,.94,1.16])box(b,x+.205,y+a,z,.09,.15,2.06,wood);
}
function coastalHouse(b,o,z,w,d,h,wall,roof,seed,shop=false){
 const X=roadX(z)+o,Y=terrainAt(b,o,z),angle=-Math.atan(roadSlope(z)),ca=Math.cos(angle),sa=Math.sin(angle),p=(x,y,k)=>[X+x*ca+k*sa,Y+y,z-x*sa+k*ca];
 const bx=(x,y,k,a,c,e,col,tag=false)=>{const q=p(x,y,k);box(b,q[0],q[1],q[2],a,c,e,col,angle,tag);};
 const stone=tint(0xa59d88),trim=tint(0xece0c7),shadow=tint(0x263739),glass=tint(0x54767b),wood=tint(0x535e54);
 const coastalPalette=[0xe6cfaa,0xe6d4b7,0xc6d0be,0xd9b690];
 wall=blend(wall,tint(coastalPalette[((seed%4)+4)%4]),.69);
 roof=blend(roof,tint(0xb05634),.42);
 const roofDark=mult(roof,.72);
 // Raised, stepped foundation conceals the natural hillside grade.
 let base=-1.12;for(const dx of [-w*.5-.26,w*.5+.26])for(const dz of [-d*.5-.275,d*.5+.275]){const q=p(dx,0,dz);base=Math.min(base,terrainAt(b,q[0]-roadX(q[2]),q[2])-Y-.10);}bx(0,(base+.265)*.5,0,w+.52,.265-base,d+.55,stone,true);bx(0,h*.5,0,w,h,d,wall,3);
 bx(0,h-.03,0,w+.19,.21,d+.16,trim);
 const a=w*.5+.38,l=d*.5+.39,y=h+.15,peak=h+1.48+Math.min(w*.16,.55);
 const rise=Math.hypot(a,peak-y)/2,run=l;
 b.mappedFace([p(-a,y,-l),p(0,peak,-l),p(0,peak,l),p(-a,y,l)],roof,[[0,0],[0,rise],[run,rise],[run,0]],4);
 b.mappedFace([p(0,peak,-l),p(a,y,-l),p(a,y,l),p(0,peak,l)],roofDark,[[0,rise],[0,0],[run,0],[run,rise]],4);
 b.tri(p(-w/2,h,-d/2),p(0,peak-.07,-d/2),p(w/2,h,-d/2),wall,{plane:'xy',scale:1,tag:3});
 b.tri(p(w/2,h,d/2),p(0,peak-.07,d/2),p(-w/2,h,d/2),wall,{plane:'xy',scale:1,tag:3});
 bx(0,peak-.015,0,.115,.12,2*l,roofDark);
 // Rain gutters, flue and original roof seam bands.
 for(const side of [-1,1]){
  bx(side*a,y-.04,0,.13,.11,2*l,roofDark);
  // Painted fascia sits entirely below the existing eave footprint.
  bx(side*(a-.075),y-.145,0,.13,.108,2*l-.06,mult(trim,.79));
 }
 for(let k=-l+.48;k<l-.3;k+=Math.max(1.2,d/6)){const c=mult(roof,1.08);b.face(p(-a,y+.024,k),p(0,peak+.024,k),p(0,peak+.024,k+.075),p(-a,y+.024,k+.075),c);}
 bx(w*.22,h+1.28,-d*.19,.55,1.55,.67,wall,3);bx(w*.22,h+2.03,-d*.19,.74,.16,.83,stone);
 function window(s,k,wy,ww=.98,wh=.90){
  const e=s*(w*.5+.052);bx(e,wy,k,.13,wh+.19,ww+.18,trim);bx(e+s*.078,wy,k,.047,wh,ww,shadow);
  const occupied=h2(seed,Math.round(k*20+wy*13),744)>.48,shade=h2(seed,Math.round(k*37),749);
  bx(e+s*.104,wy+.11,k,.022,wh*.64,ww*.80,glass,occupied?5:false);
  if(!shop||wy>2.8){const shutter=tint(shade>.5?0x43655e:0x675d49);for(const q of [-1,1]){
   bx(e+s*.105,wy,k+q*(ww*.5+.19),.085,wh+.10,.34,shutter);
   for(let a=0;a<5;a++)bx(e+s*.164,wy-wh*.39+a*wh*.175,k+q*(ww*.5+.19),.027,.036,.29,mult(shutter,1.27));
  }}

  bx(e+s*.12,wy,k,.035,wh,.08,trim);bx(e+s*.12,wy,k,.035,.058,ww,trim);
  bx(e+s*.15,wy-wh*.55,k,.24,.087,ww+.28,trim);
 }
 // The roadside faÃ§ade and opposite return are detailed; no interior load.
 const rows=h>4.6?[1.45,h-1.32]:[1.48], count=d>8?4:3;
 for(let r=0;r<rows.length;r++)for(let i=0;i<count;i++){const k=(i-(count-1)/2)*d/(count+.42);if(shop&&r===0&&i===1)continue;window(-1,k,rows[r],shop&&r===0?1.44:.95,shop&&r===0?1.55:.91);if((i+r)%2===0)window(1,k,rows[r]);}
 // Front door, stoop, canopy and three timber posts make the shops recognisable.
 bx(-w*.5-.09,.99,d*.16,.09,2.0,.96,wood);bx(-w*.5-.29,.14,d*.16,.63,.25,1.36,stone,true);
 bx(-w*.5-.153,1.03,d*.16+.33,.045,.095,.048,tint(0xbb9467));bx(-w*.5-.16,1.47,d*.16,.027,.61,.48,shadow,5);
 for(const k of [-d*.30,d*.39]){bx(-w*.5-.41,.18,k,.52,.41,.52,tint(0x98765a));bx(-w*.5-.41,.46,k,.45,.20,.45,sc.moss);}

 if(shop){
  // The shop keeps its existing footprint and posts. A sloping fabric
  // awning behind the front beam gives the roadside facade a deeper edge.
  const left=-w*.5-1.47,right=-w*.5-.13,span=d*.78;
  const cloth=tint(seed%2?0x984935:0x426b59),stripe=tint(0xe3cfaa);
  for(let i=0;i<12;i++){
   const z0=span*(i/12-.5),z1=span*((i+1)/12-.5),color=i%3===0?stripe:cloth;
   b.face(p(left,2.43,z0),p(right,2.82,z0),p(right,2.82,z1),p(left,2.43,z1),color);
   b.face(p(left,2.28,z0),p(left,2.43,z0),p(left,2.43,z1),p(left,2.28,z1),mult(color,.80));
  }
  for(const k of [-d*.35,0,d*.35])bx(-w*.5-1.38,1.25,k,.13,2.42,.13,wood);
 }else if(h>4.6){bx(-w*.5-.43,h*.51,d*.12,.93,.19,2.72,stone);for(const k of [-1.24,-.62,0,.62,1.24])bx(-w*.5-.89,h*.51+.52,d*.12+k,.08,.91,.08,trim);bx(-w*.5-.89,h*.51+.98,d*.12,.095,.105,2.68,trim);}
}
// overlookSurface is imported from ./offroad-surface.js.
import {addViewPavilion,addVistaFurniture} from './vista-pavilion.js';
// Low quality: the drivable pull-offs' structures are solid in every mode, so draw
// plain stand-ins at the High positions and sizes (vista-pavilion.js, woodBench()).
function overlookLow(b,zc){
 const stone=tint(0xc3b69e),wood=tint(0x65533f),roof=tint(0x96684e),seat=tint(0x8d7451),metal=tint(0x555a55),iron=tint(0x59635d),brass=tint(0xb49b6c);
 // Anchored like High: one world x per structure, axis aligned.
 const at=(o,z)=>{const x=roadX(z)+o,y=overlookSurface(o,z),p=(a,h,c)=>[x+a,y+h,z+c];return {p,under:(a,c)=>terrainAt(b,x+a-roadX(z+c),z+c)-y,bx:(a,h,c,w,H,d,col)=>box(b,x+a,y+h,z+c,w,H,d,col)};};
 const {p,under,bx}=at(-17.1,zc);
 let base=-.15;for(let i=0;i<=6;i++)for(let j=0;j<=8;j++)base=Math.min(base,under(-1.4+2.8*i/6,-2.45+4.9*j/8)-.09);
 bx(0,(base+.205)*.5,0,2.8,.205-base,4.9,stone);
 const step=Math.min(-.09,under(1.48,-1)-.08,under(1.48,1)-.08,under(1.64,0)-.08);
 bx(1.48,(step+.095)/2,0,.32,.095-step,2,stone);
 for(const a of [-1.11,1.11])for(const c of [-2.1,2.1])bx(a,1.5675,c,.2,2.735,.2,wood);
 b.face(p(-1.64,2.79,-2.65),p(0,3.35,-2.65),p(0,3.35,2.65),p(-1.64,2.79,2.65),roof);
 b.face(p(0,3.35,-2.65),p(1.64,2.79,-2.65),p(1.64,2.79,2.65),p(0,3.35,2.65),mult(roof,.87));
 for(const z of [zc-17,zc+17]){
  const x=roadX(z)-18.35,y=terrainAt(b,-18.35,z)+.045;let foot=y-.045;
  for(const a of [-.08,.08])for(const q of [-.945,0,.945])foot=Math.min(foot,terrainAt(b,x+a-roadX(z+q),z+q)-.04);
  box(b,x,(foot+y+.435)*.5,z,.16,y+.435-foot,1.89,metal);box(b,x,y+.49,z,.46,.11,2.02,seat);
  b.face([x+.205,y+.545,z-1.03],[x+.205,y+1.235,z-1.03],[x+.205,y+1.235,z+1.03],[x+.205,y+.545,z+1.03],seat);
 }
 // Plaque plinth and tilted slate, bin, then telescope post and barrel.
 const f=at(-16.4,zc+24),item=(a,c)=>Math.min(-.08,f.under(a,c)-.06);
 let plinth=-.12;for(const a of [-.815,.815])for(const c of [-.45,.45])plinth=Math.min(plinth,f.under(a,c)-.08);
 f.bx(0,(plinth+.89)/2,0,1.63,.89-plinth,.9,tint(0xc3b39b));
 b.face(f.p(-.62,.89,-.35),f.p(.62,1.212,-.35),f.p(.62,1.212,.35),f.p(-.62,.89,.35),tint(0x686f69));
 const bin=item(.85,1.12),scope=item(-.73,-2.2);
 f.bx(.85,(bin+.91)/2,1.12,.42,.91-bin,.43,iron);
 f.bx(-.73,(scope+1.14)/2,-2.2,.2,1.14-scope,.2,iron);
 f.bx(-.8265,1.24,-2.2,.72,.22,.22,brass);
}
function overlook(b,zc,mobile){
 const a=zc-54,end=zc+54,pave=tint(0x92918b);
 // Align the shoulder's six-metre longitudinal sections to the actual road
 // mesh. All stripes and furniture use the same grade-aware surface.
 roadStrip(b,a,end,6,z=>-8.05,z=>-8.06-10.1*lookoutWeight(z),overlookSurface,pave,!mobile&&overlookZoneAt(zc)?{plane:'xz',scale:1,tag:6}:null);
 // Seal both little embankment faces into the actual hillside.
 for(let z=a;z<end;z+=6){const q=Math.min(end,z+6);
  for(const off of [k=>-8.05,k=>-8.06-10.1*lookoutWeight(k)]){
   const o=off(z),r=off(q),x=roadX(z)+o,xx=roadX(q)+r,h=overlookSurface(o,z),hh=overlookSurface(r,q);
   b.face([x,Math.min(h-.06,terrainAt(b,o,z))-.05,z],[xx,Math.min(hh-.06,terrainAt(b,r,q))-.05,q],[xx,hh,q],[x,h,z],sc.gravel);
  }
 }
 if(mobile){if(overlookZoneAt(zc))overlookLow(b,zc);return;}
 const stripe=tint(0xe0d5b9);
 // Angled visitor bays: visual roadside infrastructure only; player lane boundaries unchanged.
 for(let i=0;i<7;i++){const z=zc-17+i*5;
  const p=(o,k)=>[roadX(k)+o,overlookSurface(o,k)+.027,k];
  b.face(p(-12.2,z),p(-12.2,z+.115),p(-17.7,z+2.52),p(-17.7,z+2.4),stripe);}
 for(const z of [zc-17,zc+1,zc+17])woodBench(b,-18.35,z);
 // Detailed High-only architecture on the original grade-aware paved viewpoint.
 const viewCtx={roadX,terrainAt,overlookSurface,box,tint,mult};
 addViewPavilion(b,zc,viewCtx);
 addVistaFurniture(b,zc+24,viewCtx);
}
import {planVillageChapel,addVillageChapel} from './village-chapel.js';
import {addHamletForecourt} from './hamlet-forecourt.js';
import {addHamletTerraces} from './hamlet-terraces.js';
import {planRockfallGallery,addRockfallGallery,galleryVergeClear} from './rockfall-gallery.js';
import {planOlivePress,addOlivePress} from './olive-press.js';
function village(b,zc,mobile,id,terrain=null){
 const town=isTownChunk(id);
 const colors=[tint(0xe0d3b1),tint(0xd4b98d),tint(0xcecebd),tint(0xb6bfb2)],roofs=[tint(0x8b6550),tint(0x746e60),tint(0x9b6746)];
 if(mobile){if(!town)cabin(b,22,zc,1.1);return;}
 // Stone forecourt and retaining edge taper into the hillside.
 if(id===-3&&terrain)b.hamletForecourt=addHamletForecourt(b,terrain,zc,{roadX,tint,mult});
 if(!town&&!b.hamletForecourt)roadStrip(b,zc-40,zc+40,4,z=>11.2,z=>31.4,(o,z)=>ground(o,z)+.042,tint(0xb7ab91));
 if(!town)for(let n=0;n<12;n++){let z=zc-38+n*6.6,x=roadX(z)+34.2,y=terrainAt(b,34.2,z);box(b,x,y+.46,z,.62,1.24,6.55,mult(sc.stone,.92+hashSeed(id+n)*.12),-Math.atan(roadSlope(z)),true);}
 const houses=[[-29,21.7,7.0,9.2,5.5,true],[-9,19.1,6.7,8.8,3.3,true],[12,24.3,8.2,10.7,5.1,false],[31,21.8,7.5,9.6,3.6,false]];
 let cottage=null;for(let i=0;i<houses.length;i++){if(town&&i<2)continue;const [z,o,w,d,h,shop]=houses[i],start=b.i.length;const chapel=id===-3&&i===3?planVillageChapel(b,o,zc+z,{roadX,roadSlope,terrainAt}):null;const press=id===-21&&i===3?planOlivePress(b,o+.5,zc+z+1,{roadX,roadSlope,terrainAt}):null;if(chapel)addVillageChapel(b,chapel,{box,tint,mult});else if(press)b.olivePress=addOlivePress(b,press,{box,tint,mult});else coastalHouse(b,o,zc+z,w,d,h,colors[i%4],roofs[(i+Math.abs(id))%3],id+i,shop);if(i===2)cottage={id,z:zc+z,o,start,count:b.i.length-start};}
 // Narrow stone wall between the roadside footpath and the hill village.
 if(!town)for(let i=0;i<13;i++){let z=zc-36+i*5.7,x=roadX(z)+10.9,y=terrainAt(b,10.9,z);if(i===4||i===8)continue;box(b,x,y+.23,z,.40,.52,5.55,sc.stone,-Math.atan(roadSlope(z)),true);box(b,x,y+.53,z,.49,.12,5.55,sc.white,-Math.atan(roadSlope(z)));}
 if(!town)for(let i=0;i<4;i++){const z=zc-29+i*19,x=roadX(z)+12.35,y=terrainAt(b,12.35,z);box(b,x,y+1.53,z,.09,3.15,.09,sc.dark);box(b,x+.16,y+3.16,z,.39,.16,.24,sc.steel);box(b,x+.16,y+3.06,z,.23,.105,.19,sc.white);}
 return cottage;
}
import {planRetainingSite,addRetainingSite} from './retaining-site.js';
function roadsideMasonry(b,id,z0,kind){
 if(isTownChunk(id)||isRidgeMarketChunk(id))return;
 const ctx={roadX,terrainAt,rightCut,h2,sc,mult,box};
 const site=planRetainingSite(b,id,z0,kind,ctx);
 if(site){addRetainingSite(b,id,site,ctx);return site;}
 if(kind==='village'||kind==='viaduct'||kind==='harbour')return;
 if(kind!=='overlook'&&h2(id,182,4)>.43)return;
 const mid=z0+(kind==='overlook'?136:77+36*h2(id,185,4)),width=29+22*h2(id,187,4),start=mid-width*.5,end=mid+width*.5;
 // Retaining walls belong in gentle approach cuts, never suspended on
 // the newly sculpted sheer natural cliff face.
 if(rightCut(mid).weight>.48)return;
 let off=12.4,best=-Infinity;
 for(const o of [11.9,13.1,14.5,15.7]){const diff=terrainAt(b,o+.75,mid)-terrainAt(b,o-.65,mid);if(diff>best){best=diff;off=o;}}
 if(kind!=='overlook'&&best<.29)return;
 function section(z){
  const taper=sm(0,8,z-start)*sm(0,8,end-z),x=roadX(z)+off-.38,bottom=terrainAt(b,off-.46,z)-.13;
  const h=clamp(terrainAt(b,off+.61,z)-bottom+.39,.47,1.72),top=bottom+.28+h*.72*taper,back=roadX(z)+off+.12;
  return [[x,bottom,z],[x,top,z],[back,top-.065,z],[back,bottom-.03,z]];
 }
 for(let z=start;z<end-.01;z+=3.8){const q=Math.min(end,z+3.8),a=section(z),d=section(q),c=mult(sc.stone,.91+.07*h2(Math.floor(z),id,41));
  b.face(a[0],d[0],d[1],a[1],c,'zy');b.face(a[1],d[1],d[2],a[2],mult(sc.white,.94));b.face(a[2],d[2],d[3],a[3],mult(c,.83),'zy');
  if(Math.floor((z-start)/3.8)%5===2){const m=(z+q)*.5,el=section(m),px=el[0][0]-.024,yy=el[0][1]+.18;box(b,px,yy,m,.052,.14,.28,sc.shale,-Math.atan(roadSlope(m)));}
 }
 const a=section(start),d=section(end);b.face(a[0],a[1],a[2],a[3],sc.stone,'xy');b.face(d[3],d[2],d[1],d[0],sc.stone,'xy');
 return {start,end,mid,off};
}
const hashSeed=n=>h2(n,43,97);
function seaArch(b,zc,id){
 const R=rng(id,887),x=roadX(zc)-86,z=zc-9,H=20+R()*6,span=15+R()*4,depth=6.6+R()*2.6;
 // Bridge-like sea arch silhouette with a true open hole, weathered facets,
 // narrower crown, and submerged footings; its opening faces the road.
 addSeaArch(b,{x,z,H,span,depth,R,id,WATER,sc,mult,blend});
 seaStack(b,x-span-3,z+3,6,9,4.6,id*7+11);seaStack(b,x+span+4,z-4,6.1,7.2,5.8,id*7+12);
}
function viaduct(b,zc,mobile){
 const concrete=tint(0xa3a39a),side=tint(0x777e79),dark=tint(0x676f6a),dz=6,begin=zc-60,end=zc+60;
 // Same 6m station grid as BOTH road quality meshes; exactly the same
 // curvature and grade interpolation, no coplanar fighting/edge gaps.
 roadStrip(b,begin,end,dz,()=>-8.42,()=>8.42,(_o,z)=>roadY(z)-.032,concrete);
 roadStrip(b,begin,end,dz,()=>-8.42,()=>8.42,(_o,z)=>roadY(z)-1.15,dark);
 for(let z=begin;z<end-.001;z+=dz){const q=Math.min(end,z+dz),y=roadY(z),yq=roadY(q);
  for(const off of [-8.42,8.42]){b.face([roadX(z)+off,y-1.15,z],[roadX(q)+off,yq-1.15,q],[roadX(q)+off,yq-.032,q],[roadX(z)+off,y-.032,z],side);
   if(!mobile)b.face([roadX(z)+off,y-.25,z],[roadX(q)+off,yq-.25,q],[roadX(q)+off,yq-.12,q],[roadX(z)+off,y-.12,z],concrete);}
 }
 // Real sea-floor footings, vertically level columns (not tilted), crossheads
 // following each local deck height, and buried approach abutments.
 for(const d of (mobile?[-26,0,26]:[-40,-20,0,20,40])){
  const z=zc+d,x=roadX(z),y=roadY(z),turn=-Math.atan(roadSlope(z)),base=WATER-3.6,height=y-1.04-base;
  box(b,x,base+height*.5,z,mobile?3.3:4.2,height,2.38,dark,turn);
  box(b,x,y-1.54,z,12.4,1.05,2.65,concrete,turn);
  if(!mobile){for(const o of [-5.1,5.1])box(b,x+o,y-1.22,z,1.15,.55,2.9,side,turn);}
 }
 for(const d of [-55,55]){
   const z=zc+d,y=roadY(z),base=Math.min(y-1.65,ground(-8.35,z),ground(8.35,z))-.5;
   box(b,roadX(z),(base+y-.35)*.5,z,16.85,y-.35-base,2.65,dark,-Math.atan(roadSlope(z)));
 }
 rail(b,begin,end,8.38,mobile);
}
import {addPierDeck,addLandingBoards} from './harbour-pier.js';
import {addMooredLaunch,addLandingSafety,addQuayDressing} from './harbour-dressing.js';
function harbour(b,zc,id){
 // A small working coastal pier, shoreline boathouses, and original hull
 // silhouettes. Geometry stays well outside the road and traffic lanes.
 const x=roadX(zc)-cliffEdge(zc)-13.5,z=zc+4,y=WATER+.77,timber=tint(0x92795c),wood=tint(0x554f42);
 const pierCtx={box,timber,mult,tint};
 const dressingCtx={box,tint,mult,surface:(xx,zz)=>terrainAt(b,xx-roadX(zz),zz)};
 addPierDeck(b,x-13,y,z,27,4.7,'x',.47,pierCtx,1);
 // Touch the actual coast, not a guessed point. A modest timber landing
 // connects the pier to the nearest dry shoreline with founded posts.
 const shore=shorelineOffset(z,b.surface);
 if(shore!==null){
  const xa=x+.30,xb=roadX(z)-shore+1.55,y0=y+.235,y1=terrainAt(b,xb-roadX(z),z)+.055;
  const len=xb-xa;
  if(len>0.20){
   addLandingBoards(b,{xa,xb,y0,y1,z,timber,mult});for(const side of [-1,1]){const k=z+side*1.36;b.face([xa,y0-.20,k],[xb,y1-.20,k],[xb,y1,k],[xa,y0,k],wood);}
   for(let f=.28;f<.91;f+=.48){const xx=mix(xa,xb,f),yy=mix(y0,y1,f),base=Math.min(terrainAt(b,xx-roadX(z),z),WATER-1.7);for(const side of [-1,1])box(b,xx,(base+yy)*.5,z+side*1.04,.24,yy-base,.26,wood);}
   addLandingSafety(b,{xa,xb,y0,y1,z,water:WATER},dressingCtx);
  }
 }
 const pile=(xx,zz,w,d)=>{const base=Math.min(WATER-2.25,terrainAt(b,xx-roadX(zz),zz)-.12),top=y+.1;box(b,xx,(base+top)*.5,zz,w,top-base,d,wood);};
 for(let i=0;i<9;i++){let xx=x-i*3.18;for(const q of [-1.84,1.84])pile(xx,z+q,.29,.32);}
 addPierDeck(b,x-28.4,y,z,18.1,5.8,'z',.48,pierCtx);for(let i=0;i<6;i++)for(const a of [-2.24,2.24])pile(x-28.4+a,z-7.7+i*3.0,.28,.32);
 // Exact existing bollard sites from addPierDeck(). Mooring ropes
 // terminate on existing pier hardware, not a guessed floating point.
 const mainTop=y+.235,crossTop=y+.24;
 addQuayDressing(b,{x,z,mainTop,crossTop},dressingCtx);
 const boat=(xx,zz,col,variant,dock)=>addMooredLaunch(b,{x:xx,z:zz,water:WATER,paint:tint(col),variant,dock},dressingCtx);
 boat(x-21.3,z-5.7,0x708b86,0,[x-21.83,mainTop+.37,z-1.67]);
 boat(x-32.6,z+7.3,0xa8684d,1,[x-30.62,crossTop+.37,z+4.37]);
 const start=b.i.length;boat(x-32.6,z-3.4,0xd8d0b5,2,[x-30.62,crossTop+.37,z-6.08]);
 const site=planYacht(id,x-32.6,z-3.4,b.surface);return site?{site,start,count:b.i.length-start}:null;
}
const seaSign=tint(0x467e78);
function districtSign(props,sign,id,z,mobile,site=null){
 const first=props.p.length/3,rx=roadX(z),o=site?.o??10.20,y=site?.y??terrainAt(props,o,z),x=site?.x??rx+o,cy=y+3.30,xl=x-2.24,xr=x+2.24,yp=cy-.745,yt=cy+.745;
 if(site){for(const p of site.posts)box(props,p.x,(p.top+p.base)*.5,p.z,.105,p.top-p.base,.12,sc.steel);}
 else if(id===-23)for(const add of [-1.65,1.65]){
  const postZ=z-.12,groundY=props.surface?.(x+add,postZ),base=(Number.isFinite(groundY)?groundY:y)-.25,top=cy+.35;
  box(props,x+add,(base+top)*.5,postZ,.105,top-base,.12,sc.steel);
 }
 else for(const add of [-1.65,1.65])box(props,rx+o+add,y+1.86,z,.105,3.74,.12,sc.steel);
 photoPlane(sign,[[xl,yp,z+.03],[xr,yp,z+.03],[xr,yt,z+.03],[xl,yt,z+.03]],mobile?[0,0,1,1]:regionAtlasUV(id));box(props,x,cy,z-.022,4.52,1.54,.055,seaSign);
 return {first,count:props.p.length/3-first};
}
function terrainOffsets(z,mobile,cut=null,row=null,sg=false){
 const edge=row?row.edge:cliffEdge(z),be=row?row.beach:beachWidth(z),bench=os=>sg?stonegateStations(os,z,mobile):os;
 if(mobile)return bench(ridgeSpurStations([-edge-36,-edge-9-be,-edge-5.6,-edge-4.4,-edge-3,-edge,-8.3,-7.25,7.25,8.3,10.3,13,16,22,32,52,83,130,220,380,650,1000,1620],z,true));
 const t=(cut||rightCut(z)).toe;
 // Extra cross-sections sit where the natural rock beds actually turn.
 // Inner 8cm overlap keeps a watertight shoulder against the 6m road grid.
 const stations=seawardBedContext(z,row).profile.stations;
 return bench(ridgeSpurStations([-edge-47,-edge-19-be,-edge-9-be,...stations.slice().reverse().map(t=>-edge-t),-(edge+8.3)/2,-8.3,-7.42,
  7.42,8.3,mix(8.3,t,.5),t-.30,t+.20,t+.62,t+1.05,t+1.55,t+2.05,t+2.58,t+3.16,t+3.76,t+4.46,t+5.25,t+6.6,t+8.8,t+11.8,t+15.8,t+21.8,
  41,42.5,45.0,49,52.6,55.0,59.8,63.6,66.3,70,75.7,78.5,83,88,94,125,166,216,288,380,505,680,910,1250,1870],z,false));
}
// Rendered terrain vertex height: analytic terrain plus the branch road beds.
function meshHeight(o,z,mobile,cut=null,row=null,sg=false){
 const y=row?row.roadY:roadY(z),h=ridgeSpurMeshHeight(o,z,mobile,terrainHeight(o,z,mobile,cut,row),y);
 return sg?stonegateMeshHeight(o,z,mobile,h,y):h;
}
// During High mesh construction only, reuse exact z-dependent fields
// across the row's 55 vertices and their lateral derivative probes. No
// interpolation, quantization, noise approximation, or caching between rows.
function terrainRow(z,rx){
 const bridge=bridgeWeight(z),village=scenicWeight(z,'village',43,75);
 return {rx,roadY:roadY(z),bridge,village,look:lookoutWeight(z),edge:cliffEdge(z),beach:beachWidth(z),
  baseToe:10.5+8*noise(z*.006,1,73),escarp:3+15*Math.pow(noise(z*.011,3,79),2),
  damp:.42+.22*Math.sin(z*.0015+1),region:coastRegion(z),wood:woodlandPocket(z,village,bridge),corridor:woodlandCorridor(z,village,bridge)};
}
function drawTerrain(tile,z0,mobile=false,sg=false){
 const land=tile.ground,road=tile.road,count=mobile?16:96;
 if(!mobile){land.cliff=[];land.beds=[];land.floor=[];land.sward=[];tile.surfaceOrdered=true;}
 tile.terrainCount=count;tile.terrainStep=L/count;tile.terrainStride=terrainOffsets(z0,mobile,null,null,sg).length;
 for(let j=0;j<=count;j++){
  const z=z0+L*j/count,rx=roadX(z),cut=mobile?null:rightCut(z),row=mobile?null:terrainRow(z,rx),os=terrainOffsets(z,mobile,cut,row,sg);
  for(let n=0;n<os.length;n++){
   const o=os[n],vy=meshHeight(o,z,mobile,cut,row,sg),tag=mobile?[0,0]:cliffTag(o,z,cut,row);
   if(sg&&!mobile&&o>0)tag[0]*=1-stonegateBenchWeight(o,z);
   let color=terrainAppearance(o,z,vy,mobile,cut,tag,row);
   if(!mobile&&inTownSward(o,z)&&!reservedScenery(o,z)&&row.bridge<=.14&&tag[0]<=.045){
    const rise=vy-row.roadY;
    if(rise>4){
     const grade=Math.abs(meshHeight(o+.65,z,false,cut,row,sg)-meshHeight(o-.65,z,false,cut,row,sg))/1.3;
     color=townSlopeSward(townHillsidePigment(color,o,z,rise,grade,noise),o,z,rise,grade,noise);
    }
   }
   const i=land.v([rx+o,vy,z],color);
   if(!mobile){land.cliff.push(...tag);
    // At the existing plateau/toe stations, UV feather and bed coverage
    // meet across the same shared streamed rows. No extra surface cells.
    const beds=o<0?seawardBedContext(z,row).profile:null;
    land.beds.push(...(beds?seawardBedMaterial(-o-row.edge,beds.strength,tag[0]):[0,0]));
    // Both construction doubles and the resident Float32 mesh must be ordered.
    if(n&&!(Math.fround(rx+o)>Math.fround(rx+os[n-1])))tile.surfaceOrdered=false;
    const k=Math.abs(o),bridge=row.bridge,c=row.region,coarse=noise(k*.147,z*.039,9551),patch=noise(o*.078,z*.051,9552);
    // Exact along-road gravel shoulder, taper naturally and never paint
    // over asphalt/water or under a viaduct. Forest litter remains in the
    // physically recessed habitat rather than painting every hillside.
    const safe=sm(7.55,8.3,k)*sm(WATER+.2,WATER+1.3,vy)*(1-sm(.01,.16,bridge));
    const gravel=safe*(1-sm(9.25+1.05*coarse,11.35+1.65*coarse,k))*(.58+.42*patch)*(.72+.28*c.exposure);
    const forest=o>0?Math.max(row.wood,row.corridor)*sm(9.65,14.4,o)*(1-sm(58,105,o))*(.72+.28*patch):0;
    land.floor.push(clamp(forest,0,1),clamp(gravel,0,1));
    let seaward=null;
    if(o<0&&k>10.2&&k<=row.edge+.5&&vy>WATER+1.65&&bridge<=.14&&tag[0]<=.045){
     seaward={base:landColor(o,z,vy,true,row),edge:row.edge,look:row.look,apronOuter:-8.06-10.1*row.look};
    }
    land.sward.push(...swardTag(o,vy,WATER,c,bridge,row.village,tag[0],coarse,patch,seaward));
   }
   if(j&&n&&!(os[n-1]<0&&o>0))land.q(i-os.length-1,i-1,i,i-os.length);
  }
 }
 // Road physics, six-metre stations, 15m width and atlas are identical.
 for(let j=0;j<=32;j++){const z=z0+L*j/32,rx=roadX(z),y=roadY(z),a=road.v([rx-7.5,y,z],white,[0,z/48]),b=road.v([rx+7.5,y,z],white,[1,z/48]);if(j)road.q(a-2,a,b,b-2);}
}
function exactRoadNormals(geo){
 const p=geo.attributes.position,n=geo.attributes.normal;
 for(let i=0;i<p.count;i++){const g=roadGrade(p.getZ(i)),len=Math.hypot(1,g);n.setXYZ(i,0,1/len,-g/len);}
}
// Central differences through BOTH neighbours of a seam give coincident
// terrain lighting normals without increasing the streamed mesh resolution.
function joinTerrainNormals(geo,z0,mobile,sg=false){
 const step=mobile?12:2,n=geo.attributes.normal;
 for(const [z,row] of [[z0,0],[z0+L,L/step]]){
  const ca=mobile?null:rightCut(z-step),cb=mobile?null:rightCut(z),cc=mobile?null:rightCut(z+step);const a=terrainOffsets(z-step,mobile,ca,null,sg),b=terrainOffsets(z,mobile,cb,null,sg),c=terrainOffsets(z+step,mobile,cc,null,sg);
  for(let i=0;i<b.length;i++){
   const lo=i>0&&Math.sign(b[i-1])===Math.sign(b[i])?i-1:i,hi=i+1<b.length&&Math.sign(b[i+1])===Math.sign(b[i])?i+1:i;
   const dx=b[hi]-b[lo],dy=meshHeight(b[hi],z,mobile,cb,null,sg)-meshHeight(b[lo],z,mobile,cb,null,sg);
   const tzx=roadX(z+step)+c[i]-roadX(z-step)-a[i],tzy=meshHeight(c[i],z+step,mobile,cc,null,sg)-meshHeight(a[i],z-step,mobile,ca,null,sg),tzz=2*step;
   const nx=-tzz*dy,ny=tzz*dx,nz=tzx*dy-tzy*dx,len=Math.hypot(nx,ny,nz)||1;
   n.setXYZ(row*b.length+i,nx/len,ny/len,nz/len);
  }
 }
}
// Sample the exact piecewise-linear streamed terrain (A-B-D/B-C-D), not its
// higher-frequency analytic approximation. Plants and rock bottoms remain
// seated on the actual geometry in either tessellation quality.
function tileSurface(tile,z0,x,z){
 const mobile=tile.mobile,count=tile.terrainCount,stride=tile.terrainStride,step=tile.terrainStep;
 if(z<z0||z>z0+L)return terrainHeight(x-roadX(z),z,mobile);
 const p=tile.ground?.p||tile.vergeTerrain,row=Math.min(count-1,Math.floor((z-z0)/step)),f=(z-z0-row*step)/step,r0=row*stride*3,r1=r0+stride*3;
 let start=0,end=stride-1;
 if(tile.surfaceOrdered){
  // First eligible right edge, so coincident seam probes keep the left cell.
  let hi=stride-2;
  while(start<hi){const mid=(start+hi)>>>1,k=(mid+1)*3;
   if(x>mix(p[r0+k],p[r1+k],f)+1e-6)start=mid+1;else hi=mid;
  }
  end=start+1;
 }
 for(let i=start;i<end;i++){
  const a=r0+i*3,b=r1+i*3,d=a+3,c=b+3;
  const left=mix(p[a],p[b],f),right=mix(p[d],p[c],f);
  if(x<left-1e-6||x>right+1e-6)continue;
  if(i===(mobile?7:10))return roadY(z);
  const diag=mix(p[d],p[b],f),yl=mix(p[a+1],p[b+1],f),yr=mix(p[d+1],p[c+1],f),yd=mix(p[d+1],p[b+1],f);
  if(x<=diag)return mix(yl,yd,clamp((x-left)/Math.max(1e-7,diag-left),0,1));
  return mix(yd,yr,clamp((x-diag)/Math.max(1e-7,right-diag),0,1));
 }
 return terrainHeight(x-roadX(z),z,mobile);
}
function heroSites(tile,z0){
 if(tile.mobile||tile.stonegate||tile.feature==='viaduct'||tile.feature==='village'||isTownChunk(tile.id)||isRidgeMarketChunk(tile.id))return [];
 const out=[];for(let i=0;i<2;i++){
  const z=z0+68+i*105+(h2(tile.id,i,8851)-.5)*12,cut=rightCut(z);
  if(cut.weight<.44||cut.height*cut.weight<7)continue;
  const scaleX=1.00+.58*h2(tile.id,i,8852),scaleY=clamp((cut.height*cut.weight*.86)/10.5,.78,1.30),scaleZ=1.05+.16*h2(tile.id,i,8853);
  const yaw=-PI/2+Math.atan(roadSlope(z))+(h2(tile.id,i,8854)-.5)*.16,co=Math.cos(yaw),si=Math.sin(yaw),o=Math.max(11.22,cut.toe-.22),xx=roadX(z)+o;
  // Measured mesh local bounds: width 10.21, height 10.52, depth 5.28m.
  // Ensure its lowest open-scan boundary is buried along the full footprint.
  let y=Infinity,clear=Infinity;
  for(const a of [-5.024,-2.512,0,2.594,5.188])for(const b of [-3.687,-1.8435,0,.7955,1.591]){
    const x=xx+a*scaleX*co+b*scaleZ*si,zz=z-a*scaleX*si+b*scaleZ*co;
    y=Math.min(y,terrainAt(tile.prop,x-roadX(zz),zz));clear=Math.min(clear,x-roadX(zz)-7.5);}
  if(clear<1.30||!Number.isFinite(y))continue;
  y-=.93;
  out.push({x:xx,y,z,yaw,sx:scaleX,sy:scaleY,sz:scaleZ});
 }
 return out;
}
// Reuse spare values in the existing terrain attribute. Positive values
// belong to woodland, while the negative band describes open inland grass.
function tagDaylightMeadow(tile,z0,blocked){
 if(z0>=-64||z0+L<=-970)return;
 const land=tile.ground;
 for(let i=0;i<land.p.length;i+=3){
  const y=land.p[i+1],z=land.p[i+2],o=land.p[i]-roadX(z);
  if(o<8.6||o>89||z<=-970||z>=-64||y<=WATER+1.2)continue;
  const index=i/3;
  if(land.cliff[index*2]>.31||blocked(o,z,1.5)||bridgeWeight(z)>.12)continue;
  const field=noise(o*.062,z*.041,2341);
  const edge=8.6+1.2*noise(o*.021,z*.092,2342);
  const weight=sm(edge,edge+2.2,o)*(1-sm(54,89,o))*sm(-970,-860,z)*(1-sm(-158,-64,z));
  const cover=weight*mix(.33,.99,sm(.21,.77,field));
  if(cover<=0||land.habitat?.[index]>0)continue;
  if(!land.habitat)land.habitat=new Float32Array(land.p.length/3);
  land.habitat[index]=-cover;
 }
}
// Re-compose existing foliage instances for one inland coastal stretch.
function planCoastalGroves(tile,blocked,surface){
 const {id,plants,rocks}=tile;
 if(id < -3||id > -1)return null;
 const shifted=new Map();
 const z0=id*L,original=plants.map(([s,x,y,z])=>({s,x,z,o:x-roadX(z)}));
 const stems=original.filter(p=>p.s<5);
 const eligible=original.map((p,i)=>({p,i})).filter(({p})=>
  p.s>=5&&p.o>=16&&p.o<34&&!blocked(p.o,p.z,1.8));
 let next=0;
 const sites=[];
 for(let group=0;group<6&&next<eligible.length;group++){
  const center=z0+L*(group+.48)/6+(h2(id,group,2371)-.5)*14;
  if(bridgeWeight(center)>.12)continue;
  for(let j=0;j<21&&next<eligible.length;j++){
   const v=eligible[next],src=plants[v.i];
   const z=center+(h2(id,j+group*31,2372)-.5)*22;
   if(z<z0+2||z>z0+L-2||bridgeWeight(z)>.12)continue;
   const toe=rightCut(z).toe, o=clamp(toe-1.45+(h2(id,j+group*31,2373)-.5)*6.0,10.2,22);
   const x=roadX(z)+o,y=surface(x,z);
   const h=Math.min(2.15,src[5]*(1.12+.94*h2(id,j+group*31,2374)));
   const width=Math.min(2.85,h*(src[0]===5?1.47:1.25));
   if(o-width*.72<=8.35||blocked(o,z,width*.68)||y<WATER+.65)continue;
   const slope=Math.hypot(surface(x+.42,z)-surface(x-.42,z),surface(x,z+.42)-surface(x,z-.42))/.84;
   if(slope>.85)continue;
   if(stems.some(p=>Math.hypot(p.x-x,p.z-z)<.65)||
     rocks.some(r=>Math.hypot(r[0]-x,r[2]-z)<Math.max(r[4],r[5])*.65)||
     sites.some(p=>Math.hypot(p[0]-x,p[1]-z)<.56))continue;
   sites.push([x,z]);
   const vigor=h2(id,j+group*31,2375);
   shifted.set(v.i,[[src[0],x,y-.05,z,width,h,src[6],src[7]],[.76+.20*vigor,.90+.13*vigor,.69+.27*vigor]]);
   next++;
  }
 }
 // Layer irregular small crowns above the existing rock cut, keeping the
 // original trunk/hero anchors untouched in the base planting inventory.
 const borrowed=original.map((p,i)=>({p,i})).filter(({p})=>p.s<5&&p.s!==0&&p.o>60);
 const canopy=[];
 for(let group=0;group<6&&canopy.length<borrowed.length;group++){
  const center=z0+L*(group+.6)/6+(h2(id,group,2376)-.5)*12;
  for(let j=0;j<32&&canopy.length<borrowed.length&&canopy.length<12;j++){
   const z=center+(h2(id,group*37+j,2377)-.5)*27;
   if(z<=z0+5||z>=z0+L-5||bridgeWeight(z)>.12)continue;
   const o=Math.max(26,rightCut(z).toe+11)+13*h2(id,group*37+j,2378);
   const x=roadX(z)+o,y=surface(x,z);
   if(y-roadY(z)<7.5||blocked(o,z,3.5))continue;
   const slope=Math.hypot(surface(x+.55,z)-surface(x-.55,z),surface(x,z+.55)-surface(x,z-.55))/1.1;
   if(slope>.87||stems.some(p=>Math.hypot(p.x-x,p.z-z)<4)||
      canopy.some(p=>Math.hypot(p[0]-x,p[1]-z)<4)||
      rocks.some(r=>Math.hypot(r[0]-x,r[2]-z)<Math.max(r[4],r[5])*.75))continue;
   const {i}=borrowed[canopy.length],src=plants[i],r=h2(id,j+group*47,2379);
   const h=3.4+3.7*r,w=h*(src[0]<3?1.08:.74);
   canopy.push([x,z]);
   shifted.set(i,[[src[0],x,y-.05,z,w,h,src[6],src[7]],[.78+.20*r,.88+.10*r,.75+.16*r]]);
  }
 }
 return shifted.size?shifted:null;
}
// Broken slate fans at the foot of the alpine cut. Coordinates are in
// road offsets, so even a long tilted shard stays behind the delineators.
// Bake into the same High prop mesh as the rail, sharing its cliff scans,
// normal map, slope-based snow cover and weather transition.
function alpineTalus(batch,id,z0,blocked){
 const r=rng(id,58931),rock=tint(0x77787a),oxide=tint(0x8b7965);
 const stalk=tint(0x947b49),straw=tint(0xdbc590),olive=tint(0x6c7846);
 const clear=(o,z,pad)=>{
  if(z<z0+pad+.1||z>z0+L-pad-.1||blocked(o,z,pad))return false;
  if(z<-9&&z>-551&&Math.abs(z+14-44*Math.round((z+14)/44))<pad+.60)return false;
  if(Math.abs(z-z0-91)<pad+3||Math.abs(z-z0-104)<pad+2)return false;
  return Math.abs((z-z0)%48-24)>pad+.36;
 };
 const stone=(o,z,w,d,h,n)=>{
  if(!clear(o,z,d))return;
  const base=batch.surface(roadX(z)+o,z);
  if(!Number.isFinite(base)||Math.abs(base-roadY(z))>.58)return;
  const tone=mult(blend(rock,oxide,.08+.68*r()),.70+.57*r());
  const phi=r()*TAU,lean=(r()-.40)*.65,batter=.51+.22*r();
  const skirt=[],rim=[],cap=[];
  for(let j=0;j<n;j++){
   const a=phi-TAU*(j+.32*r())/n,rad=.69+.31*r();
   const dx=w*Math.cos(a)*rad,dz=d*Math.sin(a)*rad;
   const point=(k,dy)=>{
    const pz=z+k*dz;
    return [roadX(pz)+o+dx*k,base+dy,pz];
   };
   const foot=point(1,0),groundY=batch.surface(foot[0],foot[2]);
   foot[1]=Math.min(base,groundY)-.05;
   const relief=h*(.63+.27*r()+lean*Math.cos(a)+.15*Math.sin(a));
   skirt.push(foot);
   rim.push(point(batter+.22*r(),relief*(.40+.28*r())));
   cap.push(point(batter*(.42+.43*r()),relief));
  }
  const crown=[roadX(z)+o+.09*w,base+h*(.88+.18*r()),z];
  for(let j=0;j<n;j++){
   const k=(j+1)%n,a=skirt[j],b=skirt[k];
   const plane=Math.abs(a[0]-b[0])>Math.abs(a[2]-b[2])?'xy':'zy';
   const uv={plane,scale:1.75,tag:2.22};
   if(w<.39){
    batch.tri(a,b,crown,tone,uv);
    continue;
   }
   const faceTone=mult(tone,.75+.23*r());
   const p=batch.v(a,mult(faceTone,.27),null,batch.surfaceUV(a,uv));
   batch.v(b,mult(faceTone,.27),null,batch.surfaceUV(b,uv));
   batch.v(rim[k],faceTone,null,batch.surfaceUV(rim[k],uv));
   batch.v(rim[j],faceTone,null,batch.surfaceUV(rim[j],uv));
   batch.q(p,p+1,p+2,p+3);
   batch.face(rim[j],rim[k],cap[k],cap[j],mult(tone,1.02+.18*r()),uv);
   batch.tri(cap[j],cap[k],crown,tone,{plane:'xz',scale:1.75,tag:2.22});
  }
 };
 function tussock(o,z,size){
  if(!clear(o,z,size))return;
  const x=roadX(z)+o,y=batch.surface(x,z);
  if(Math.abs(y-roadY(z))>.48)return;
  const pigment=blend(olive,stalk,.15+.8*r());
  for(let j=0;j<12;j++){
   const a=r()*TAU,dx=Math.cos(a),dz=Math.sin(a);
   const spread=size*(.1+.83*r()),height=size*(.42+.74*r())*(1-.47*spread/size);
   const px=x+dx*spread*.22,pz=z+dz*spread*.22,y0=y-.034;
   const tx=x+dx*spread+.025,tz=z+dz*spread;
   const w=.006+.013*r(),shade=mult(pigment,.26);
   const p=batch.v([px+dz*w,y0,pz-dx*w],shade);
   batch.v([px-dz*w,y0,pz+dx*w],shade);
   batch.v([tx,y+height,tz],blend(pigment,straw,r()*.84));
   batch.i.push(p,p+1,p+2);
  }
 }
 for(let j=0;j<13;j++){
  const z=z0+(j+.22+.56*r())*L/13;
  // A few larger outcrops define the opening bends and the lamp pools.
  const focus=id===-1&&j===12?-5.6:id===-1&&j===7?-80.2:z;
  const cut=rightCut(focus),size=.43+.59*r(),o=Math.min(cut.toe-.83,9.58+r()*.91);
  if(cut.weight<.22||!clear(o,focus,1.35))continue;
  stone(o,focus,size*.94,size*1.42,size*(.66+.51*r()),9);
  for(let k=0;k<5;k++){
   const f=(k===0?.42:.07)+r()*(k===0?.17:.26);
   const oz=focus+(k%2?-1:1)*(size*.82+r()*2.05);
   const ox=Math.max(8.71+f,o-.27-r()*.99);
   stone(ox,oz,f,f*(1.18+.72*r()),f*(.42+.51*r()),6);
  }
  for(let k=0;k<3;k++)tussock(8.53+1.5*r(),focus+(r()-.5)*7,.21+.30*r());
 }
}
function makeTile(w,id){
const mobile=w.quality==='low',z0=id*L,z1=z0+L, tile={id,mobile,feature:scenicKind(id),group:new THREE.Group(),foam:new Batch(),ground:new Batch(),road:new Batch(),prop:new Batch(!mobile),sign:new Batch(),plants:[],rocks:[]};
const sg=w.stonegatePreview===true,bypass=sg&&isStonegateChunk(id);
// Scenery reserve: the shared one, plus the bypass corridor on its two preview tiles.
const blocked=(o,z,r=0)=>reservedScenery(o,z)||(!mobile&&id===-5&&isArchLandmarkReserved(o,z,r))||bypass&&stonegateReserved(o,z,r);
drawTerrain(tile,z0,mobile,sg);const foam=tile.foam;tile.prop.surface=(x,z)=>tileSurface(tile,z0,x,z);
if(bypass)tile.stonegate=buildStonegateGeometry(tile,id,mobile);
if(!mobile){let prev=-1;
 for(let j=0;j<=48;j++){
  const z=z0+L*j/48,shore=shorelineOffset(z,tile.prop.surface),fade=1-sm(.37,.88,bridgeWeight(z));
  if(shore===null||fade<=.001){prev=-1;continue;}
  const x=roadX(z)-shore,near=x+.46*fade,off=x-4.6*fade;
  // Shore strip remains geometrically unchanged; unused second UV carries
  // the actual sampled seabed depth for the shallow-light surrogate.
  const nearY=tile.prop.surface(near,z),offY=tile.prop.surface(off,z);
  // Reuse the strip's color attribute for the same local seabed material as
  // the coastal terrain. The strip positions, triangulation and depth stay fixed.
  const i=foam.v([near,WATER+.08,z],landColor(near-roadX(z),z,nearY),[0,Math.max(0,WATER-nearY)]);
  foam.v([off,WATER+.08,z],landColor(off-roadX(z),z,offY),[1,Math.max(0,WATER-offY)]);if(prev>=0)foam.q(prev,prev+1,i+1,i);prev=i;
 }
}
const props=tile.prop,pr=rng(id,33);rail(props,z0,z1,-8.38,mobile);
 let harbourZone=null;
 if(!mobile&&tile.feature==='harbour'){
  const hc=z0+L*.5,hz=hc+4,hx=roadX(hc)-cliffEdge(hc)-13.5,s=shorelineOffset(hz,props.surface);harbourZone=harbourReserve(hx,hz,s===null?null:roadX(hz)-s+1.55);tile.harbourRockReserve=harbourZone;tile.harbourStackBounds=[];
 }
 const stack=(xx,zz,sx,sz,h,seed)=>{
  if(!harbourZone){seaStack(props,xx,zz,sx,sz,h,seed);return;}
  const site=planHarbourStack(harbourZone,xx,zz,sx,sz,z0,roadX,cliffEdge);if(!site)return;
  const begin=props.p.length;seaStack(props,site.x,site.z,sx,sz,h,seed);
  if(harbourZone){let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;for(let k=begin;k<props.p.length;k+=3){minX=Math.min(minX,props.p[k]);maxX=Math.max(maxX,props.p[k]);minZ=Math.min(minZ,props.p[k+2]);maxZ=Math.max(maxZ,props.p[k+2]);}tile.harbourStackBounds.push({minX,maxX,minZ,maxZ,relocated:site.x!==xx||site.z!==zz});}
 };

const openPass=!bypass&&['','overlook','beacon','grove'].includes(tile.feature)&&id!==-4;
if(openPass){
 // Lower markers between the tall plough poles break up the 48 m spacing.
 for(let z=z0+3;z<z1;z+=48){
  if(blocked(8.45,z,.22)||z<0&&z>-554&&Math.abs(z+14+44*Math.round((-z-14)/44))<2.25)continue;
  const x=roadX(z)+8.45,y=terrainAt(props,8.45,z),turn=Math.atan(roadSlope(z));
  box(props,x,y+.39,z,.123,.83,.135,sc.white,turn);
  if(!mobile)box(props,x,y+.69,z,.131,.195,.149,sc.dark,turn);
  const start=props.p.length/3;
  box(props,x,y+.69,z,.096,.132,.158,sc.amber,turn);
  markLens(props,start,1);
 }
}
for(let i=0;i<4;i++){let z=z0+(i+.5)*48,x=roadX(z)+8.45,y=terrainAt(props,8.45,z),sl=roadSlope(z);
 if(tile.feature==='viaduct'&&Math.abs(z-(z0+L*.5))<60||bypass&&stonegateReserved(8.45,z,.2))continue;
 const turn=Math.atan(sl);
 box(props,x,y+.48,z,.13,.96,.15,sc.white,turn);
 if(openPass&&!blocked(8.45,z,.22)){
  passWand(props,x,y,z,turn,box,mobile);
 }
 if(mobile){
  const start=props.p.length/3;
  box(props,x,y+.82,z,.103,.13,.163,sc.amber,turn);
  markLens(props,start,1);
  continue;
 }
 // Black delineator band and paired retroreflector faces for either direction.
 box(props,x,y+.818,z,.137,.199,.158,tint(0x242a2e),turn);
 box(props,x,y+.054,z,.16,.15,.17,sc.dark,turn);
 for(const k of [-1,1]){
  const d=k*.085,start=props.p.length/3;
  box(props,x+d*Math.sin(turn),y+.82,z+d*Math.cos(turn),.092,.139,.015,sc.amber,turn);
  markLens(props,start,1);
 }
}
const harbourEntry=!mobile&&id===-13&&tile.feature==='harbour';
if((mobile?((id%5)+5)%5===0:regionEntry(id))&&!harbourEntry&&!(bypass&&stonegateReserved(10.2,z0+91,2.3)))districtSign(props,tile.sign,id,z0+(tile.feature==='viaduct'?22:91),mobile);
if(((id%16)+16)%16===14&&tile.feature!=='overlook'&&tile.feature!=='viaduct'){let z=z0+104,off=-cliffEdge(z)+2.6;if(mobile)lighthouse(props,off,z);else coastalLighthouse(props,off,z);}
if(((id%13)+13)%13===9&&tile.feature!=='village'&&tile.feature!=='viaduct'){let z=z0+42;for(let k=0;k<3;k++){cabin(props,33+k*3.7,z+k*16,.88+pr()*.23);}}
if(((id%8)+8)%8===6){const zz=z0+99,xx=roadX(zz)-72-pr()*55;
  stack(xx,zz,8+pr()*6,13+pr()*14,13+pr()*12,id*31-1);
  stack(xx-11,zz+29,4.8,7.3,8.2,id*31-2);
  stack(xx-14,zz-37,3.95,8.7,6.6,id*31-3);
 }
 if(((id%17)+17)%17===14){const zz=z0+71,xx=roadX(zz)-365;stack(xx,zz,54,105,31,id+87);stack(xx+36,zz-50,27,54,24,id+88);}
const zc=z0+L*.5;
if(tile.feature==='overlook')overlook(props,zc,mobile);
if(tile.feature==='village'){tile.cottageCandidate=village(props,zc,mobile,id,tile.ground);if(props.hamletForecourt)tile.hamletForecourt=props.hamletForecourt;if(props.olivePress)tile.olivePress=props.olivePress;}
if(tile.feature==='viaduct')viaduct(props,zc,mobile);
if(!mobile&&tile.feature==='arch'){seaArch(props,zc,id);if(id===-5)tile.archLandmark=addArchLandmark(props,{id,roadX,roadY,roadSlope,surface:props.surface,box,tint,mult});}
if(!mobile&&tile.feature==='beacon'){const start=props.i.length;lighthouse(props,-cliffEdge(zc)+2.0,zc);cabin(props,-cliffEdge(zc)+4.7,zc+9,.72);const site=planBeacon(id,props.surface);if(site)tile.beaconCandidate={site,start,count:props.i.length-start};}
if(!mobile&&tile.feature==='harbour')tile.yachtCandidate=harbour(props,zc,id);
if(!mobile&&!bypass)tile.retainingSite=roadsideMasonry(props,id,z0,tile.feature);
if(!mobile&&!bypass&&!tile.retainingSite&&(id===0||id===-1||id===-2||id===-6)){
 alpineTalus(props,id,z0,blocked);
}
// Smaller sea-worn headlands scattered between the larger landmark islands.
// The first coastal overlook has a visible offshore shoulder/headland beyond
// its rail, while later outcrops vary in shape without cluttering the sea.
if(!mobile&&tile.feature!=='arch'&&tile.feature!=='viaduct'&&(id===-1||(((-id%9)+9)%9===4))){
 const zz=zc-9,off=cliffEdge(zz)+14+9*h2(id,627,4),xx=roadX(zz)-off;
 stack(xx,zz,8+4*h2(id,628,4),11+6*h2(id,629,4),12.8+5.8*h2(id,630,4),id*19+8);
 stack(xx-10.8,zz+14,4.6,6.8,6.4+2*h2(id,631,4),id*19+9);
}

function plant(slot,o,z,width,height,rot,cultivated=false){const pigment=.85+.15*pr();if((mobile&&slot>=5)||blocked(o,z,width*.5))return;
 if(!mobile&&!cultivated&&o>38&&o<85&&scenicWeight(z,'village',43,75)>.28)return;
 if(!mobile&&!cultivated&&slot<5&&o>9&&o<34&&woodlandPocket(z,scenicWeight(z,'village',43,75),bridgeWeight(z))>.59)return;
 // A billboard's offset changes with both its X and Z extent on bends.
 // Bound the entire crossed card in BOTH tiers: no vehicle-lane foliage.
 const clear=(Math.abs(o)-7.82)*2/1.10;if(clear<width){if(clear<width*.54)return;const scale=clear/width;width*=scale;height*=scale;}
 const x=roadX(z)+o,y=tileSurface(tile,z0,x,z);if(y<=WATER+.28)return;
 if(!mobile&&o>8.5&&o<40){
  const slope=Math.abs(tileSurface(tile,z0,x+.43,z)-tileSurface(tile,z0,x-.43,z))/.86;
  if(slope>(slot<5?1.03:slot===5?1.58:1.78))return;
 }
 tile.plants.push([slot,x,y-.05,z,width,height,rot,pigment]);}
for(let i=0;i<80;i++){let z=z0+pr()*L;const coastal=mobile?.17:.13+.055*noise(z*.002,7,31);let left=pr()<coastal,e=cliffEdge(z),off=left?-mix(10.8,Math.max(11,e-1.1),pr()):12+Math.pow(pr(),1.43)*120;
 if(!mobile&&!left&&i%3===0){
  const group=Math.floor(i/3)%3,center=z0+L*(group+.5)/3+(h2(id,group,83)-.5)*15;
  z=clamp(center+(h2(id,i,219)-.5)*47,z0+1,z1-1);
  off=clamp(23+69*h2(id,group,97)+(h2(id,i,220)-.5)*36,14,119);
 }
 if(!left&&noise(off*.015,z*.005,27)<.24)continue;
 let v=pr(),split=mobile?.51:clamp(.36+.43*noise(z*.0014,off*.008,68)+(left?.12:0)-(tile.feature==='grove'?.22:0),.17,.89),slot=v<split?Math.floor(pr()*3):3+Math.floor(pr()*2),height=(slot<3?5.0:7.6)+pr()*8.8;
 if(left&&pr()<(mobile?.48:.64)){slot=5;height=1.1+3.0*pr();}
 if(!mobile&&left&&slot<5)height*=.76+.16*h2(id,i,33);
 if(!left&&off<19&&ground(off,z)-roadY(z)>4&&pr()<.6)continue;
 if(!mobile){const a=regionalTree(slot,left,off,z,height,h2(id,i,4362));if(!a)continue;slot=a.slot;off=a.off;height=a.height;}
 plant(slot,off,z,height*(slot<3?1.09:slot===5?1.55:.64),height,pr()*TAU);
}
// Geographical forest corridor, roots on exact current terrain; implicit
// near placements are reserved above rather than double-populating crowns.
if(!mobile){
 const stands=woodlandStand(id,z0,h2,z=>woodlandPocket(z,scenicWeight(z,'village',43,75),bridgeWeight(z)));
 tile.woodlandTrees=[];
 for(const a of stands){const n=tile.plants.length;plant(a.slot,a.off,a.z,a.width,a.h,a.yaw,true);if(tile.plants.length>n)tile.woodlandTrees.push({index:n,tier:a.tier});}
}
// Deliberately cultivated rounded tree crowns on the actual three
// elevated benches, with walkable gaps and non-identical row spacing.
if(!mobile&&tile.feature==='village'&&!isTownChunk(id)){
 for(let row=0;row<3;row++)for(let j=0;j<8;j++){
  const z=zc-29+j*8.2+row*1.3+(h2(id,j+row*11,4430)-.5)*1.1;
  const o=terraceBreaks(z)[row]+3.6+(h2(id,j+row*13,4431)-.5)*1.30;
  const h=3.15+1.25*h2(id,j+row*13,4432);
  plant(Math.floor(h2(id,j+row*13,4433)*3),o,z,h*1.27,h,h2(id,j+row*13,4434)*TAU,true);
 }
}
for(let i=0;i<172;i++){let z=z0+pr()*L;const left=pr()<.49,e=cliffEdge(z);let o=left?-mix(8.78,Math.max(9,e-.4),pr()):8.8+Math.pow(pr(),1.5)*27;const slot=pr()<.27?5:pr()<.65?6:7,sz=slot===5?.42+pr()*1.4:.3+pr()*.66;
 if(!mobile&&i%3===0){const group=Math.floor(i/3)%5,center=z0+L*(group+.5)/5;z=clamp(center+(h2(id,i,662)-.5)*18,z0+.8,z1-.8);if(!left)o=clamp(9.7+20*h2(id,group,663)+(h2(id,i,665)-.5)*3.4,9.65,34);else o=-mix(9.6,Math.max(10,cliffEdge(z)-.65),h2(id,group,664));}
 plant(slot,o,z,sz*(slot===5?1.4:1.2),sz,pr()*TAU);}
// Deliberate vegetation bands: gravel beside asphalt, thriving shrubs and
// wildflowers at the foot, then smaller hanging patches on upper ledges.
if(!mobile)for(let i=0;i<285;i++){
 const z=z0+L*(i+.5)/285+(h2(id,i,916)-.5)*.62,profile=rightCut(z);
 if(profile.weight<.18)continue;
 const cluster=.66+.34*noise(z*.052,17,917);
 if(h2(id,i,918)>cluster)continue;
 const ledge=i%9===0,o=ledge?profile.toe+5.5+2.1*h2(id,i,919):Math.max(8.9,profile.toe-.42-2.05*h2(id,i,920));
 const r=h2(id,i,921),slot=r<.35?5:r<.67?6:7;
 const size=(slot===5?.44:.28)+h2(id,i,922)*(slot===5?1.05:.62);
 plant(slot,o,z,size*(slot===5?1.48:1.19),size,h2(id,i,923)*TAU);
}
for(let i=0;i<32;i++){const z=z0+pr()*L,e=cliffEdge(z),left=i%3!==0;let off=left?-(e+4+Math.pow(pr(),.72)*31):11+pr()*38;let sz=left?1.25+Math.pow(pr(),2)*3.8:.6+pr()*2.1;
 // A handful of small irregular stones visually anchor the near shoulder.
 // Keep each outside the asphalt with physical clearance for its size.
 if(!mobile&&!left&&i%6===0){off=10.25+3.9*h2(id,i,284);sz=.35+.77*h2(id,i,285);}
 const x=roadX(z)+off,y=tileSurface(tile,z0,x,z),deep=y<WATER;let rx=sz*(.9+pr()*.61),ry=sz*(.44+pr()*.7),rz=sz*(1+pr()*.9);const a=pr()*TAU,q=pr()-.5;
 {const f=Math.min(1,(Math.abs(off)-8.2)/(1.60*Math.max(rx,rz)));if(f<.25)continue;rx*=f;ry*=f;rz*=f;sz*=f;}
 // Do not suspend boulders above underwater ground to make them visible.
 // Tall nearshore outcrops may instead break the water naturally.
 if(deep&&y+ry<WATER+.12&&y>WATER-6.3){
  const desired=WATER-y+.55+.33*sz,cap=2.25*Math.max(rx,rz);
  ry=Math.max(ry,Math.min(desired,cap));
 }
 const sheer=!mobile&&off>8.5&&off<40&&Math.abs(tileSurface(tile,z0,x+.52,z)-tileSurface(tile,z0,x-.52,z))>1.30;
 const clearHarbour=!harbourZone||!overlapsReserve(harbourZone,x-1.35*Math.max(rx,rz),x+1.35*Math.max(rx,rz),z-1.35*Math.max(rx,rz),z+1.35*Math.max(rx,rz));
 if(clearHarbour&&!sheer&&!blocked(off,z,1.35*Math.max(rx,rz))&&!isTownReserved(off,z,1.35*Math.max(rx,rz))&&!isRidgeMarketReserved(off,z,1.35*Math.max(rx,rz))&&(!deep||y-.12*sz+ry>WATER-.2))tile.rocks.push([x,y-.12*sz,z,rx,ry,rz,a,q]);}
// Plant roots already sit below the sampled terrain. Avoid a second raised
// prop fan: it interrupts the photographed soil and receives no tree shadow.
if(!mobile){
 const additions=coastalCandidates(id,z0,h2,z=>{const village=scenicWeight(z,'village',43,75),bridge=bridgeWeight(z);return {wood:woodlandPocket(z,village,bridge),region:coastRegion(z),village:Math.max(village,townWeight(z),ridgeMarketWeight(z)),bridge,edge:cliffEdge(z)};});
 if(additions.length){const occ=createStemIndex(tile.plants);
  for(const p of additions){const o=p.off,z=p.z,w=p.w,h=p.h,x=roadX(z)+o;
   // Full mature crown clears the road along its bend; no stems on bridges,
   // sea stacks, lookout pads, towns, or the face of a steep cut.
   if(Math.abs(o)<8.3+w*.57||blocked(o,z,w*.5))continue;
   const y=tileSurface(tile,z0,x,z);
   if(y<WATER+.40)continue;
   const dx=(tileSurface(tile,z0,x+.55,z)-tileSurface(tile,z0,x-.55,z))/1.1;
   const dz=(tileSurface(tile,z0,x,z+.55)-tileSurface(tile,z0,x,z-.55))/1.1;
   if(dx*dx+dz*dz>(p.slot<5?.92:1.27)**2)continue;
   const r=Math.min(3.75,w*(p.slot<5?.18:.23));
   if(!occ.accept(x,z,r))continue;
   if(!tile.coastalPlanting)tile.coastalPlanting={start:tile.plants.length,counts:{}};
   const counts=tile.coastalPlanting.counts;counts[p.kind]=(counts[p.kind]||0)+1;
   tile.plants.push([p.slot,x,y-.05,z,w,h,p.angle,p.tint]);
  }
 }
}
if(!mobile&&id===-3&&tile.feature==='village')tile.hamletTerraces=addHamletTerraces(props,{zc,roadX,terraceBreaks,surface:props.surface,plants:tile.plants,rocks:tile.rocks,h2,tint,mult});
// Build unique coastal town BEFORE arrangeCottageIndices so chunk -21's town
// triangles stay inside the always-drawn common range (not clipped by drawRange).
if(isTownChunk(id))tile.coastalTown=buildCoastalTown(tile,id,mobile,{roadX,roadSlope,surface:props.surface,h2,box,tint,mult});
if(isRidgeMarketChunk(id))tile.ridgeMarket=buildRidgeMarket(tile,id,mobile,{roadX,roadSlope,surface:props.surface,h2,box,tint,mult});
if(id===-20)tile.townBranch=buildTownBranchGeometry(tile,id,mobile,{roadX,roadY,tint,mult});
if(id===-24)tile.ridgeSpur=buildRidgeSpurGeometry(tile,id,mobile,{roadX,roadY,tint,mult});
if(!mobile&&tile.cottageCandidate){
 const c=tile.cottageCandidate,site=planCottageSite(c,(x,z)=>tileSurface(tile,z0,x,z),w._cottage.variant);
 if(site){
  const padStart=props.i.length,oldP=props.p.length,oldC=props.c.length,oldStone=props.stone.length;
  try{
   const footing=appendCottageFooting(props,site,(x,z)=>tileSurface(tile,z0,x,z),sc.stone);
   const ordered=arrangeCottageIndices(props.i,c.start,c.count,padStart);props.i=ordered.indices;
   // Town ranges were recorded before cottage reorders its original fallback to the front.
   // Remap only disjoint ranges; preserve the complete procedural town on unexpected overlap.
   if(tile.townPropCandidate){const ranges=tile.townPropCandidate.ranges;if(ranges.some(r=>r.start<c.start+c.count&&r.start+r.count>c.start)){delete tile.townPropCandidate;}else for(const r of ranges)if(r.start+r.count<=c.start)r.start+=c.count;}
   const {fallbackCount,commonCount,padCount}=ordered;tile.cottage={...site,fallbackCount,commonCount,padCount,footing};
  }catch{props.p.length=oldP;props.c.length=oldC;props.stone.length=oldStone;props.i.length=padStart;}
 }
 delete tile.cottageCandidate;
}
if(tile.beaconCandidate){const {site,start,count}=tile.beaconCandidate;const ordered=moveBeaconIndices(props.i,start,count);props.i=ordered.indices;tile.beacon={...site,fallbackCount:ordered.fallbackCount,commonCount:ordered.commonCount};delete tile.beaconCandidate;}
if(harbourEntry){const site=planHarbourEntrySign({z:z0+91,roadX,surface:props.surface,cliffEdge,plants:tile.plants,rocks:tile.rocks});const mount=districtSign(props,tile.sign,id,site?.z??z0+91,false,site);if(site)tile.harbourEntrySign={...site,...mount};}
if(tile.yachtCandidate){const {site,start,count}=tile.yachtCandidate;const ordered=moveBeaconIndices(props.i,start,count);props.i=ordered.indices;tile.yacht={...site,fallbackCount:ordered.fallbackCount,commonCount:ordered.commonCount};delete tile.yachtCandidate;}
if(!mobile&&tile.townPropCandidate){const tp=tile.townPropCandidate,padCount=tile.cottage?tile.cottage.padCount:0,ordered=reorderTownPropIndices(props.i,tp.ranges,padCount);if(ordered){props.i=ordered.indices;tile.townProps={id:tp.id,placements:tp.placements,commonCount:ordered.commonCount,fallbackCount:ordered.fallbackCount,fullCount:ordered.fullCount,totalCount:ordered.totalCount,padCount,cottageRef:tile.cottage||null};}delete tile.townPropCandidate;}
if(bypass)tile.stonegateDetails=buildStonegateDetails(tile,id,mobile,{surface:props.surface,box,tint,mult});
function mesh(b,mat){if(!b.i.length)return;const geo=b.geo();if(b===tile.prop)attachLenses(b,geo,THREE);if(b===tile.prop&&tile.townScanLampSites)registerScanLampFallback(tile,geo);if(b===tile.prop&&tile.townProps){tile.townProps.geometry=geo;if(!tile.cottage)geo.setDrawRange(0,tile.townProps.fullCount);}if(b===tile.prop&&tile.yacht){tile.yacht.geometry=geo;geo.setDrawRange(0,tile.yacht.fallbackCount+tile.yacht.commonCount);}if(b===tile.prop&&tile.beacon){tile.beacon.geometry=geo;geo.setDrawRange(0,tile.beacon.fallbackCount+tile.beacon.commonCount);}if(b===tile.prop&&tile.cottage){tile.cottage.geometry=geo;geo.setDrawRange(0,tile.cottage.fallbackCount+tile.cottage.commonCount);}if(b===tile.road)exactRoadNormals(geo);else if(b===tile.ground){joinTerrainNormals(geo,z0,mobile,sg);if(!mobile)tile.vergeTerrain=geo.attributes.position.array;}const o=new THREE.Mesh(geo,mat);o.receiveShadow=!mobile&&(mat===w.landMat||mat===w.roadMat);o.castShadow=false;o.matrixAutoUpdate=false;o.updateMatrix();tile.group.add(o);}
if(!mobile)tile.groundcover=plantCover({id,h2,surface:(x,z)=>tileSurface(tile,z0,x,z),roadX,water:WATER,plants:tile.plants,rocks:tile.rocks,
 at:z=>({r:coastRegion(z),cut:rightCut(z),bridge:bridgeWeight(z),village:scenicWeight(z,'village',43,75),edge:cliffEdge(z)}),
 allowed:(o,z,width,height,band)=>{const half=width*.56;if(blocked(o,z,half)||o<0&&o < -cliffEdge(z)+half+.48)return false;
  const village=scenicWeight(z,'village',43,75);if(village>.25&&(o<38||terraceBreaks(z).some(b=>Math.abs(o-b)<1.15+half)))return false;
  if(bridgeWeight(z)>.13)return false;const c=tile.cottage;if(c&&Number.isFinite(c.x)&&Number.isFinite(c.z)&&Math.abs(roadX(z)+o-c.x)<10&&Math.abs(z-c.z)<12)return false;
  return true;
 }
});
if(!mobile&&id===-20)tile.groundcover.townHillside=plantTownHillside({id,h2,roadX,roadY,plants:tile.plants,rocks:tile.rocks,cover:tile.groundcover,
 surface:(x,z)=>tileSurface(tile,z0,x,z),allowed:(o,z,width)=>!blocked(o,z,width*.58)&&bridgeWeight(z)<.13
});
if(!mobile)tile.landmarkGroves=createLandmarkGroves({id,z0,plants:tile.plants,groundcover:tile.groundcover,rocks:tile.rocks,retainingSite:tile.retainingSite,roadX,water:WATER,
 surface:(x,z)=>tileSurface(tile,z0,x,z),
 zoneAt:z=>{const village=scenicWeight(z,'village',43,75),bridge=bridgeWeight(z);return {wood:woodlandPocket(z,village,bridge),village,bridge,cut:rightCut(z).weight};},
 allowed:(o,z,w,h)=>!blocked(o,z,(w||0)*.5)
});
if(!mobile&&tile.landmarkGroves?.groups?.length)tile.successionCover=successionPockets({id,z0,h2,grove:tile.landmarkGroves,plants:tile.plants,cover:tile.groundcover,rocks:tile.rocks,retainingSite:tile.retainingSite,roadX,water:WATER,
 surface:(x,z)=>tileSurface(tile,z0,x,z),
 zoneAt:z=>{const village=scenicWeight(z,'village',43,75),bridge=bridgeWeight(z);return {wood:woodlandPocket(z,village,bridge),r:coastRegion(z),village,bridge,cut:rightCut(z).weight};},
 allowed:(o,z)=>!blocked(o,z,1.5)
});
if(!mobile){const habitat=refineWoodlandSubstrate(tile,z0,roadX,WATER,(o,z)=>!blocked(o,z,1.5));if(habitat)tile.woodlandSubstrate=habitat;if(!sg)tagDaylightMeadow(tile,z0,blocked);}
// Bilateral tall woodland enclosure, dark undergrowth and mossy boulders near
// the guardrail/bank toe. Stored separately and appended after appendGrovePool
// so existing hero olive & hero hazel pool indices remain byte-for-byte intact.
if(!mobile){
 const enc=woodlandEnclosureCandidates(id,z0,h2,z=>woodlandCorridor(z,scenicWeight(z,'village',43,75),bridgeWeight(z)),cliffEdge);
 if(enc.canopy.length||enc.understory.length||enc.rocks.length){
  const validBase=(o,z,pad)=>{
   if(blocked(o,z,pad)||bridgeWeight(z)>=.08||scenicWeight(z,'village',43,75)>=.12)return false;
   if(Math.abs(o)-pad<8.55)return false;
   const r=tile.retainingSite;if(r&&z+pad>=r.start&&z-pad<=r.end&&Math.abs(o-r.off)<pad+.88)return false;
   return true;
  };
  const canopy=[],understory=[],wRocks=[];
  for(const c of enc.canopy){
   if(!validBase(c.o,c.z,c.w*.52))continue;
   if(c.o<0&&c.o<-cliffEdge(c.z)+1.05)continue;
   const x=roadX(c.z)+c.o,y=tileSurface(tile,z0,x,c.z);
   if(!Number.isFinite(y)||y<=WATER+.55)continue;
   const dx=(tileSurface(tile,z0,x+.55,c.z)-tileSurface(tile,z0,x-.55,c.z))/1.1;
   const dz=(tileSurface(tile,z0,x,c.z+.55)-tileSurface(tile,z0,x,c.z-.55))/1.1;
   if(dx*dx+dz*dz>.96*.96)continue;
   if(harbourZone&&overlapsReserve(harbourZone,x-c.w*.5,x+c.w*.5,c.z-c.w*.5,c.z+c.w*.5))continue;
   canopy.push([c.slot,x,y-.05,c.z,c.w,c.h,c.yaw,c.k]);
  }
  for(const u of enc.understory){
   if(!validBase(u.o,u.z,u.w*.52))continue;
   if(u.o<0&&u.o<-cliffEdge(u.z)+.70)continue;
   const x=roadX(u.z)+u.o,y=tileSurface(tile,z0,x,u.z);
   if(!Number.isFinite(y)||y<=WATER+.55)continue;
   const dx=(tileSurface(tile,z0,x+.45,u.z)-tileSurface(tile,z0,x-.45,u.z))/.9;
   const dz=(tileSurface(tile,z0,x,u.z+.45)-tileSurface(tile,z0,x,u.z-.45))/.9;
   if(dx*dx+dz*dz>1.22*1.22)continue;
   understory.push([u.slot,x,y-.045,u.z,u.w,u.h,u.yaw,u.k]);
  }
  for(const r of enc.rocks){
   const pad=1.25*Math.max(r.rx,r.rz);
   if(!validBase(r.o,r.z,pad))continue;
   if(r.o<0&&r.o<-cliffEdge(r.z)+1.0)continue;
   const x=roadX(r.z)+r.o,y=tileSurface(tile,z0,x,r.z);
   if(!Number.isFinite(y)||y<=WATER+.55)continue;
   const dx=(tileSurface(tile,z0,x+.55,r.z)-tileSurface(tile,z0,x-.55,r.z))/1.1;
   if(Math.abs(dx)>1.15)continue;
   if(harbourZone&&overlapsReserve(harbourZone,x-pad,x+pad,r.z-pad,r.z+pad))continue;
   wRocks.push([x,y-.26*r.ry,r.z,r.rx,r.ry,r.rz,r.yaw,r.tilt,r.rgb]);
  }
  if(canopy.length)tile.woodlandCanopy=canopy;
  if(understory.length)tile.woodlandUnderstory=understory;
  if(wRocks.length)tile.woodlandRocks=wRocks;
 }
}
if(bypass&&!mobile)tile.stonegateGreening=buildStonegateGreening(tile,{z0,surface:props.surface,water:WATER,allowed:(o,z,pad)=>!blocked(o,z,pad)});
if(bypass&&!mobile)tile.stonegateUnderstory=buildStonegateUnderstory(tile,{z0,surface:props.surface,water:WATER,allowed:(o,z,pad)=>!blocked(o,z,pad)});
tile.heroes=heroSites(tile,z0);
if(!mobile&&id===-4&&tile.feature===''){const ctx={id,roadX,roadY,surface:props.surface,rightCut,cliffEdge,reservedScenery,plants:tile.plants,cover:tile.groundcover,rocks:tile.rocks,heroes:tile.heroes};const gallery=planRockfallGallery(props,ctx);if(gallery)tile.rockfallGallery=addRockfallGallery(props,gallery,{...ctx,tint,mult});}
if(!mobile&&!sg)tile.coastalGroves=planCoastalGroves(tile,blocked,props.surface);
tile.firs=planFirs(tile,props.surface,blocked,rightCut);
mesh(tile.foam,w.foamMat);delete tile.foam;mesh(tile.ground,mobile?w.landMatLow:w.landMat);mesh(tile.road,w.roadMat);mesh(tile.prop,mobile?w.propMat:w.propMatHigh);mesh(tile.sign,mobile?w.signMat:w.signMatHigh);delete tile.ground;delete tile.road;delete tile.prop;delete tile.sign;
if(!mobile&&w.bermMat){
 const bermGeo=buildTileWinterBermGeometry(THREE,{
  tileId:id,z0,z1,feature:tile.feature,bypass,
  hasRockfallGallery:!!tile.rockfallGallery,hasHarbourReserve:!!tile.harbourRockReserve,
  roadX,roadY,cliffEdge,water:WATER,lookoutWeight,bridgeWeight,scenicWeight,
  isTownChunk,isRidgeMarketChunk,
  isReserved:(o,z,pad=0)=>blocked(o,z,pad),
  surface:(x,z)=>tileSurface(tile,z0,x,z)
 });
 if(bermGeo){
  const bermMesh=new THREE.Mesh(bermGeo,w.bermMat);
  bermMesh.name='Winter snow plow berm';
  bermMesh.castShadow=false;
  bermMesh.receiveShadow=true;
  bermMesh.visible=w._weather.snow>BERM_SNOW_THRESHOLD;
  bermMesh.matrixAutoUpdate=false;
  bermMesh.updateMatrix();
  tile.group.add(bermMesh);
  tile.winterBerm=bermMesh;
 }
}
return tile;}
import {WIDTH,ROWS,FRESH,DEPTH} from './snow-bed.js';
import { CoastalCrags } from './coastal-crags.js';
export class World{
 syncSnowBed(bed){
  if(this._snowRevision===bed.revision)return;
  this._snowRevision=bed.revision;
  this._snowMap.image.data=bed.pixels;
  this._snowMap.needsUpdate=true;
  this._roadRetroUniforms.uBedCenter.value=Number.isFinite(bed.start)?(bed.start+8)*16:0;
 }
 constructor(scene,quality='high'){
 this.scene=scene;this.quality=quality;this.tiles=new Map();
 this._disposed=false;this._snowUniform={value:0};this._weather={wetness:0,rain:0,mist:0,cloudCover:0,snow:0,wind:[.012,.0038]};this._massif=null;this._massifUniforms=null;this._massifSky=null;this._roadRequested=false;this._terrainRequested=false;this._cliffRequested=false;this._cliffAttached=false;this._photoAttached=false;this._foliageRequested=false;this._foliagePhotoAttached=false;this._roadNormalRequested=false;this._roadNormalAttached=false;this._roadChipRequested=false;this._roadChipAttached=false;this._roadChipUniforms={uRoadChipMap:{value:null},uRoadChipMix:{value:0}};this._masonryRequested=false;this._masonryAttached=false;this._hamletNormalRequested=false;this._hamletNormalAttached=false;this._masonryUniforms={uMasonryMap:{value:null},uMasonryMix:{value:0},uHamletStoneNormal:{value:null},uHamletNormalMix:{value:0}};
 this._heroRequested=false;this._heroAsset=null;this.heroes=null;this._houseRequested=false;this._houseAttached=false;this._houseUniforms={uHousePlaster:{value:null},uHouseRoof:{value:null},uHouseMix:{value:0},uHouseNight:{value:0}};
 this._assetTextures=new Set();this._photoUniforms={...createSwardUniforms(),uCoastRock:{value:null},uCoastGround:{value:null},uCoastPhotoMix:{value:0},uCoastCliffAlbedo:{value:null},uCoastCliffNormal:{value:null},uCoastCliffMix:{value:0},uCoastForest:{value:null},uCoastMineral:{value:null},uCoastForestNormal:{value:null},uCoastMineralNormal:{value:null},uCoastFloorMix:{value:0},uCoastSnow:this._snowUniform};this.root=new THREE.Group();this.root.name='Coastal road and Highlands';scene.add(this.root);
 this.roadMap=asphalt();this.foliageMap=floraAtlas();this.signMap=signTexture();this.signMapHigh=quality==='high'?createWayfindingAtlas(makeCanvas):null;
 this._roadWetUniforms={uPassLamps:{value:0},uRoadWetness:{value:0},uRoadRain:{value:0},uRoadMist:{value:0},uRoadCloud:{value:0},uRoadTime:{value:0},uRoadSnow:this._snowUniform,
   uRoadSkyHorizon:{value:new THREE.Color(0xd0e6ee)},uRoadSkyZenith:{value:new THREE.Color(0x4d90c3)},uRoadSkySun:{value:new THREE.Color(0xfff3dc)},uRoadSunDir:{value:new THREE.Vector3(-.65,.67,-.36).normalize()}};
 Object.assign(this._masonryUniforms,{uApronMap:{value:this.roadMap},uApronMix:{value:this.roadMap?1:0},uApronWetness:this._roadWetUniforms.uRoadWetness});
 Object.assign(this._photoUniforms,{uWoodMist:this._roadWetUniforms.uRoadMist,uWoodCloud:this._roadWetUniforms.uRoadCloud,uWoodSunDir:this._roadWetUniforms.uRoadSunDir,uWoodHorizon:this._roadWetUniforms.uRoadSkyHorizon,uWoodSun:this._roadWetUniforms.uRoadSkySun});
 this._snowMap=new THREE.DataTexture(new Uint8Array(WIDTH*ROWS).fill(FRESH),WIDTH,ROWS,THREE.RedFormat);
 this._snowMap.minFilter=this._snowMap.magFilter=THREE.LinearFilter;
 this._snowMap.wrapT=THREE.RepeatWrapping;
 this._snowMap.needsUpdate=true;
 this._roadRetroUniforms={uBedMap:{value:this._snowMap},uBedCenter:{value:0},uCompactTail:{value:new THREE.Vector4()},uRoadLampPosition:{value:new THREE.Vector3()},uRoadLampDirection:{value:new THREE.Vector3(0,0,-1)},uRoadRetroStrength:{value:0},uRoadSnow:this._snowUniform,uRoadRain:this._roadWetUniforms.uRoadRain};
 // Read only by the High road shader; filled by setVehicleLights.
 Object.assign(this._roadWetUniforms,createStreakUniforms(THREE.Vector4));
 const coastWater=createCoastalWater(this._roadWetUniforms);this.foamMat=coastWater.surf;this.roadMatLow=lowRoadMaterial(this.roadMap,this._roadRetroUniforms);this.roadMatHigh=wetRoadMaterial(this.roadMap,this._roadWetUniforms,this._roadRetroUniforms,this._roadChipUniforms);this.roadMat=quality==='low'?this.roadMatLow:this.roadMatHigh;this.landMat=landMaterial(this._photoUniforms);this._lowLandDetail=new LowLandDetail();this._lowLandDetail.uniforms.uLowLandSnow=this._snowUniform;this.landMatLow=this._lowLandDetail.material;this.propMat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
 this.propMat.onBeforeCompile=s=>{s.uniforms.uPropSnow=this._snowUniform;s.vertexShader='varying float vLowPropUp;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
  #ifdef USE_INSTANCING
   vLowPropUp=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*objectNormal).y;
  #else
   vLowPropUp=normalize(mat3(modelMatrix)*objectNormal).y;
  #endif`);
  s.fragmentShader='varying float vLowPropUp; uniform float uPropSnow;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   if(uPropSnow>.001){float pl=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(pl)*vec3(.90,.93,.97),uPropSnow*.40);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56,.58,.62),clamp(smoothstep(.45,.82,vLowPropUp)*.82*uPropSnow,0.,.85));}`);};
 this.propMat.customProgramCacheKey=()=>'coast-low-prop-snow-1';
 this.propMatHigh=masonryMaterial(this._masonryUniforms,this._photoUniforms,this._houseUniforms);this.signMat=new THREE.MeshLambertMaterial({map:this.signMap,color:this.signMap?0xffffff:0x315846,side:THREE.DoubleSide});this.signMatHigh=new THREE.MeshLambertMaterial({map:this.signMapHigh,color:this.signMapHigh?0xffffff:0x315846,side:THREE.DoubleSide});
 guideResponse(this.propMatHigh,this._roadRetroUniforms);guideResponse(this.propMat,this._roadRetroUniforms);
 this._bermEaseUniform={value:0};this.bermMat=createWinterBermMaterial(THREE,this._snowUniform,this._bermEaseUniform);
 this.foliageMat=new THREE.MeshBasicMaterial({map:this.foliageMap,side:THREE.DoubleSide,alphaTest:.43,color:this.foliageMap?0xffffff:0x55684a});this.foliageMat.forceSinglePass=true;
 this.foliageMat.onBeforeCompile=s=>{s.uniforms.uFoliageSnow=this._snowUniform;s.vertexShader='varying float vFoliageY; varying vec3 vFoliageWorld;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
  vFoliageY=clamp(position.y,0.,1.);
  vec4 fWorld=vec4(transformed,1.);
  #ifdef USE_INSTANCING
   fWorld=instanceMatrix*fWorld;
  #endif
  vFoliageWorld=(modelMatrix*fWorld).xyz;`);
  s.fragmentShader='varying float vFoliageY; varying vec3 vFoliageWorld; uniform float uFoliageSnow;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
   if(uFoliageSnow>.001){
    float fl=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(fl)*vec3(.86,.89,.92),uFoliageSnow*.76);
    float fNeedle=smoothstep(.014,.065,fl);
    float fBough=.5+.5*sin(vFoliageWorld.x*1.35+vFoliageWorld.y*2.1+vFoliageWorld.z*1.05);
    float fClump=.5+.5*cos(vFoliageWorld.x*.47-vFoliageWorld.z*.63+vFoliageWorld.y*.9);
    float fCanopy=smoothstep(.16,.72,vFoliageY)*(.55+.45*fClump);
    float fCap=clamp((fCanopy*.82+smoothstep(.52,.92,vFoliageY)*.35)*fNeedle*(.58+.42*fBough)*uFoliageSnow,0.,.86);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.56,.59,.64),vec3(.68,.71,.75),fBough),fCap);
   }`);};
 this.foliageMat.customProgramCacheKey=()=>'coast-foliage-snow-1';
 this._foliageViews=new FoliageViews();this._oliveHero=new OliveHero(this);this._hazelNear=new HazelNear(this);this._groundCover=new GroundCover();this.foliage=[];this.foliageHigh=[];this.foliageLow=[];for(let s=0;s<8;s++){const hi=planeAtlas(s),lo=s<5?planeAtlas(s,2):null;this.foliageHigh.push(hi);this.foliageLow.push(lo);const im=new THREE.InstancedMesh(quality==='low'&&lo?lo:hi,this.foliageMat,s<5?400:1250);im.count=0;im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);im.frustumCulled=false;this.root.add(im);this.foliage.push(im);}
 this.rockHigh=stoneGeometry();this.rockLow=stoneGeometry(0);this.rockMatHigh=createInlandRockMaterial(this.propMat,this._photoUniforms);this._inlandRockDesktop=inlandRockDesktop();this.rocks=new THREE.InstancedMesh(quality==='low'?this.rockLow:this.rockHigh,this.propMat,450);this.rocks.count=0;this.rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.rocks.frustumCulled=false;this.root.add(this.rocks);
 const wg=new THREE.PlaneGeometry(5400,5400);wg.rotateX(-PI/2);
 this.waterGeo=wg;
 // Economy sea: no per-fragment procedural waves, derivative or specular work.
 // A tapered, vertex-colored mesh covers just the visible ocean; standard fog
 // merges it with the same horizon as the terrain. The high shader is unchanged.
 this.waterGeoLow=new THREE.PlaneGeometry(2740,3200,10,8);this.waterGeoLow.rotateX(-PI/2);this.waterGeoLow.translate(-1140,0,0);
 const wp=this.waterGeoLow.attributes.position,cols=[],deep=tint(0x216f7c),shore=tint(0x529da2);for(let i=0;i<wp.count;i++){const x=wp.getX(i),a=Math.exp(-(((x+12)/410)**2));cols.push(...blend(deep,shore,a));}
 this.waterGeoLow.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
 this.waterMat=coastWater.water;this.waterMatLow=new THREE.MeshBasicMaterial({vertexColors:true,color:0xffffff});
 this.water=new THREE.Mesh(quality==='low'?this.waterGeoLow:wg,quality==='low'?this.waterMatLow:this.waterMat);this.water.position.y=WATER;this.water.name='Pacific swell';this.root.add(this.water);
 this._crags=new CoastalCrags(this,{roadX,h2,rightCut:z=>this.stonegatePreview===true&&isStonegateChunk(Math.floor(z/L))?{...rightCut(z),weight:0}:rightCut(z)});this._cottage=new CottageHero(this);this._beacon=new LighthouseHero(this);this._yacht=new YachtHero(this);this._townProps=new TownPhotorealProps(this);this._townPeople=new TownPeople(this);this._townScanLamps=new TownScanLamps(this);this._shoreBoulders=new ShoreBoulders(this);this._viaGritBin=new ViaGritBin(this);this.obj=new THREE.Object3D();this.col=new THREE.Color();this.elapsed=0;this.zone=Infinity;this.sun=null;this._pendingTextures=0;this._textureWaiters=[];this._firs=new PassFirs(this);this._configureQuality();this.update(0,0,.57);this._loadRoadPhoto();this._loadFoliagePhoto();if(this.quality==='high'){this._loadTerrainPhotos();this._loadRoadNormal();this._loadRoadChip();this._loadMasonryPhoto();this._loadCliffPhotos();this._loadHousePhotos();this._loadHero();}
 }
 _beginTextureLoad(){
  this._pendingTextures++;let done=false;
  return ()=>{if(done)return;done=true;if(this._pendingTextures>0)this._pendingTextures--;if(this._pendingTextures===0&&this._textureWaiters.length){const waiters=this._textureWaiters.splice(0);for(const resolve of waiters)resolve();}};
 }
 waitForInitialTextures(){
  if(this._disposed||this._pendingTextures===0)return null;
  return new Promise(resolve=>{this._textureWaiters.push(resolve);});
 }
 snapReadyTextures(){
  const high=this.quality==='high';
  this._photoUniforms.uCoastPhotoMix.value=high&&this._photoUniforms.uCoastRock.value&&this._photoUniforms.uCoastGround.value?1:0;
  this._photoUniforms.uCoastFloorMix.value=high&&this._floorAttached?1:0;
  this._photoUniforms.uCoastSwardMix.value=high&&this._swardAttached?1:0;
  this._photoUniforms.uCoastCliffMix.value=high&&this._cliffAttached?1:0;
  this._houseUniforms.uHouseMix.value=high&&this._houseAttached?1:0;
  this._masonryUniforms.uMasonryMix.value=high&&this._masonryAttached?1:0;
  this._masonryUniforms.uHamletNormalMix.value=high&&this._hamletNormalAttached?1:0;
 }
 // Coarse visibility tests only, no mesh raycast or per-frame draw. Uses
 // the currently streamed triangulated ground, not a guessed ocean rectangle.
 // Conservative eligibility for existing seaward slot-5 cards only. The
 // actual model's ground stool has a 0.404m source radius / 7.005m crown;
 // support is checked on the exact streamed triangle surface, not a slope guess.
 coastalHazelFit(s){
  if(this.quality!=='high'||!s||s.off>=0)return false;
  const {x,y,z,w,h}=s,root=this.tiles.get(Math.floor(z/L)),radius=w*.5+.15,foot=w*.404/7.004179683429874+.02;
  if(!root?.vergeTerrain||root.mobile||root.feature&&root.feature!=='grove'||!Number.isFinite(x+y+z+w+h))return false;
  if(root.stonegate||root.harbourRockReserve||root.rockfallGallery)return false;
  const check=(xx,zz)=>{const t=this.tiles.get(Math.floor(zz/L)),o=xx-roadX(zz);
   if(!t?.vergeTerrain||t.mobile||t.feature&&t.feature!=='grove'||t.stonegate||t.harbourRockReserve||t.rockfallGallery||o>=-8.5||o < -cliffEdge(zz)+.60||reservedScenery(o,zz)||isTownReserved(o,zz,.15)||isRidgeMarketReserved(o,zz,.15))return null;
   const ground=tileSurface(t,t.id*L,xx,zz);return Number.isFinite(ground)&&ground>WATER+.60?ground:null;
  };
  const center=check(x,z);if(center===null||Math.abs(center-y-.05)>.025)return false;
  const lower=y-.040003256574370885*h/4.494152260639501-.015,upper=y+Math.min(.28,h*.12);
  for(let i=0;i<16;i++){
   const a=i*TAU/16,dx=Math.cos(a),dz=Math.sin(a);
   if(check(x+radius*dx,z+radius*dz)===null)return false;
   const f=check(x+foot*dx,z+foot*dz);if(f===null||f<lower||f>upper)return false;
  }
  // Do not substitute a real rooted stool through a nearby existing boulder.
  for(const tid of [root.id-1,root.id,root.id+1]){const t=this.tiles.get(tid);if(!t)continue;
   for(const bank of [t.rocks||[],t.woodlandRocks||[]])for(const r of bank){
    const [rx,ry,rz,sx,sy,sz]=r;if(!Number.isFinite(rx+ry+rz+sx+sy+sz))return false;
    if(Math.hypot(rx-x,rz-z)<Math.max(sx,sz)+foot+.15&&ry+sy>lower&&ry-sy<upper)return false;
   }
  }
  return true;
 }
 planarSurfaceHeight(x,z){
  const t=this.tiles.get(Math.floor(z/L));
  return t?.vergeTerrain?tileSurface(t,t.id*L,x,z):terrainHeight(x-roadX(z),z,false);
 }
 _loadRoadPhoto(){
  if(this._roadRequested||this._disposed||!this.roadMap||typeof document==='undefined')return;
  this._roadRequested=true;const loader=new THREE.ImageLoader(),done=this._beginTextureLoad();
  // Local asset. Rendering is never blocked and any failed network/decode
  // simply keeps the procedural road texture with all lane markings intact.
  loader.load(new URL('./assets/environment/clean_asphalt.webp',import.meta.url).href,img=>{
    try{if(this._disposed)return;const real=asphalt(img);if(!real||this._disposed){real?.dispose();return;}this.roadMap.image=real.image;this.roadMap.needsUpdate=true;real.dispose();this._photoAttached=true;}catch{/* original atlas remains */}finally{done();}
  },undefined,()=>done());
 }
 _loadRoadNormal(){
  if(this._roadNormalRequested||this._disposed||!this.roadMap||this.quality!=='high'||typeof document==='undefined')return;
  this._roadNormalRequested=true;
  // Three r180 Lambert supports tangent normals without the extra PBR lighting
  // work. Keep the Economy material entirely free of normal-map sampling.
  const loader=new THREE.TextureLoader(),done=this._beginTextureLoad();let pending=null;
  pending=loader.load(new URL('./assets/environment/asphalt-normal-atlas.webp',import.meta.url).href,map=>{
   try{
    if(this._disposed)return;
    const image=map.image;if((image.naturalWidth||image.width)!==512||(image.naturalHeight||image.height)!==1024){if(this._assetTextures.delete(map))map.dispose();return;}
    map.colorSpace=THREE.NoColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;
    this.roadMatHigh.normalMap=map;this.roadMatHigh.normalMapType=THREE.TangentSpaceNormalMap;this.roadMatHigh.normalScale.set(.72,.72);
    this.roadMatHigh.needsUpdate=true;this._roadNormalAttached=true;
   }finally{done();}
  },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();done();});
  this._assetTextures.add(pending);
 }
 _loadRoadChip(){
  if(this._roadChipRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._roadChipRequested=true;
  const loader=new THREE.TextureLoader(),done=this._beginTextureLoad();let pending=null;
  pending=loader.load(new URL(STRADA_CHIP_SPEC.file,import.meta.url).href,map=>{
   try{if(this._disposed)return;
   const image=map.image||{};
   if((image.naturalWidth||image.width)!==STRADA_CHIP_SPEC.width||(image.naturalHeight||image.height)!==STRADA_CHIP_SPEC.height){if(this._assetTextures.delete(map))map.dispose();return;}
   map.colorSpace=THREE.NoColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.flipY=STRADA_CHIP_SPEC.flipY;map.anisotropy=STRADA_CHIP_SPEC.anisotropy;map.needsUpdate=true;
   this._roadChipUniforms.uRoadChipMap.value=map;
   this._roadChipUniforms.uRoadChipMix.value=this.quality==='high'?1:0;
   this._roadChipAttached=true;}finally{done();}
  },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();done();});
  this._assetTextures.add(pending);
 }
 _loadFoliagePhoto(){
  if(this._foliageRequested||this._disposed||!this.foliageMap||typeof document==='undefined')return;
  this._foliageRequested=true;
  // Identical atlas layout and existing texture object: no additional samplers
  // or tree instances. The hand-painted atlas remains the instant fallback.
  const loader=new THREE.ImageLoader(),done=this._beginTextureLoad();
  loader.load(new URL('./assets/environment/foliage-atlas.webp',import.meta.url).href,img=>{
   try{if(this._disposed||(img.naturalWidth||img.width)!==1536||(img.naturalHeight||img.height)!==768)return;
   this.foliageMap.image=img;this.foliageMap.needsUpdate=true;this._foliagePhotoAttached=true;}finally{done();}
  },undefined,()=>done());
 }
 _loadHamletStoneNormal(){
  if(this._hamletNormalRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._hamletNormalRequested=true;const loader=new THREE.TextureLoader(),done=this._beginTextureLoad();let pending=null;
  pending=loader.load(new URL('./assets/environment/hamlet-stone-normal-512.png',import.meta.url).href,map=>{
   try{if(this._disposed)return;const im=map.image;
    if((im.naturalWidth||im.width)!==512||(im.naturalHeight||im.height)!==512){if(this._assetTextures.delete(map))map.dispose();return;}
    map.colorSpace=THREE.NoColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;
    this._masonryUniforms.uHamletStoneNormal.value=map;this._hamletNormalAttached=true;
   }finally{done();}
  },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();done();});
  this._assetTextures.add(pending);
 }
 _loadMasonryPhoto(){
  if(this._masonryRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._masonryRequested=true;const loader=new THREE.TextureLoader(),done=this._beginTextureLoad();let pending=null;
  pending=loader.load(new URL('./assets/environment/stone_wall_512.webp',import.meta.url).href,map=>{
   try{if(this._disposed)return;const im=map.image;if((im.naturalWidth||im.width)!==512||(im.naturalHeight||im.height)!==512){if(this._assetTextures.delete(map))map.dispose();return;}
   map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;
   this._masonryUniforms.uMasonryMap.value=map;this._masonryAttached=true;}finally{done();}
  },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();done();});
  this._assetTextures.add(pending);
 }
 _loadTerrainPhotos(){
  if(this.quality==='high')this._loadFloorPhotos();
  if(this._terrainRequested||this._disposed||typeof document==='undefined')return;
  this._terrainRequested=true;const loader=new THREE.TextureLoader(),uniforms=this._photoUniforms;
  for(const [key,file] of [['uCoastRock','rock_06.webp'],['uCoastGround','coast_ground.webp']]){
   let pending=null;const done=this._beginTextureLoad();
   pending=loader.load(new URL('./assets/environment/'+file,import.meta.url).href,map=>{
     try{if(this._disposed)return;
     map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;
     uniforms[key].value=map;}finally{done();}
     // Partial load is deliberately treated as an absent texture pack.
   },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();done();});
   this._assetTextures.add(pending);
  }
 }
 _loadFloorPhotos(){
  this._loadSwardPhotos();
  if(this._floorRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._floorRequested=true;const loader=new THREE.TextureLoader(),u=this._photoUniforms;
  const descriptors=[['uCoastForest','forest-litter-color.webp',true],['uCoastMineral','coast-mineral-color.webp',true],['uCoastForestNormal','forest-litter-normal.webp',false],['uCoastMineralNormal','coast-mineral-normal.webp',false]];
  for(const [key,file,color] of descriptors){let pending=null;const done=this._beginTextureLoad();
   pending=loader.load(new URL('./assets/environment/'+file,import.meta.url).href,map=>{
    try{if(this._disposed)return;const im=map.image||{};
    if((im.naturalWidth||im.width)!==768||(im.naturalHeight||im.height)!==768){if(this._assetTextures.delete(map))map.dispose();return;}
    map.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;u[key].value=map;
    this._floorAttached=descriptors.every(([k])=>u[k].value);}finally{done();}
   },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();done();});
   this._assetTextures.add(pending);
  }
 }
 _loadSwardPhotos(){
  if(this._swardRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._swardRequested=true;const loader=new THREE.TextureLoader(),u=this._photoUniforms;
  for(const [key,file,size,color] of SWARD_FILES){let pending=null;const done=this._beginTextureLoad();
   pending=loader.load(new URL('./assets/environment/'+file,import.meta.url).href,map=>{
    try{if(this._disposed)return;const im=map.image||{};
    if((im.naturalWidth||im.width)!==size||(im.naturalHeight||im.height)!==size){if(this._assetTextures.delete(map))map.dispose();return;}
    map.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;u[key].value=map;this._swardAttached=SWARD_FILES.every(([k])=>!!u[k].value);}finally{done();}
   },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();done();});
   this._assetTextures.add(pending);
  }
 }
 _loadCliffPhotos(){
  if(this._cliffRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._cliffRequested=true;const loader=new THREE.TextureLoader(),u=this._photoUniforms;
  for(const [key,file,dim,color] of [['uCoastCliffAlbedo','cliff-strata-albedo.webp',1024,true],['uCoastCliffNormal','cliff-strata-normal.webp',768,false]]){
   let pending=null;const done=this._beginTextureLoad();
   pending=loader.load(new URL('./assets/environment/'+file,import.meta.url).href,map=>{
    try{if(this._disposed)return;const im=map.image||{};
    if((im.naturalWidth||im.width)!==dim||(im.naturalHeight||im.height)!==dim){if(this._assetTextures.delete(map))map.dispose();return;}
    map.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;
    u[key].value=map;this._cliffAttached=!!(u.uCoastCliffAlbedo.value&&u.uCoastCliffNormal.value);}finally{done();}
   },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();done();});
   this._assetTextures.add(pending);
  }
 }
 _loadHousePhotos(){
  if(this._houseRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._houseRequested=true;const loader=new THREE.TextureLoader(),u=this._houseUniforms;
  for(const [key,file,dim] of [['uHousePlaster','coastal-plaster.webp',512],['uHouseRoof','coastal-roof.webp',768]]){
   let pending=null;const done=this._beginTextureLoad();
   pending=loader.load(new URL('./assets/environment/'+file,import.meta.url).href,map=>{
    try{if(this._disposed)return;const im=map.image||{};
    if((im.naturalWidth||im.width)!==dim||(im.naturalHeight||im.height)!==dim){if(this._assetTextures.delete(map))map.dispose();return;}
    map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;u[key].value=map;
    this._houseAttached=!!(u.uHousePlaster.value&&u.uHouseRoof.value);}finally{done();}
   },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();done();});
   this._assetTextures.add(pending);
  }
 }
 _releaseHero(scene){
  const geometries=new Set(),materials=new Set(),textures=new Set();scene?.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});
  for(const g of geometries)g.dispose();for(const m of materials)m.dispose();const images=new Set();for(const t of textures){if(t.image?.close)images.add(t.image);t.dispose();}for(const im of images)im.close();
 }
 _attachHeroModel(scene){
  if(this._disposed||this._heroAsset){this._releaseHero(scene);return false;}
  const parts=[];scene?.traverse(o=>{if(o.isMesh)parts.push(o);});
  const part=parts[0],a=part?.geometry?.attributes;
  if(parts.length!==1||!a?.position||!a.normal||!a.uv||part.geometry.index?.count!==27600||!part.material?.map){
    this._releaseHero(scene);return false;
  }
  part.geometry.computeBoundingBox();const bounds=part.geometry.boundingBox;
  if(bounds.min.x< -5.03||bounds.max.x>5.20||bounds.min.y<-.21||bounds.max.y>10.34||bounds.min.z< -3.70||bounds.max.z>1.60){this._releaseHero(scene);return false;}
  this._heroAsset=scene;const mat=part.material;
  mat.color.setRGB(1,1,1);mat.metalness=0;mat.roughness=1;mat.envMapIntensity=.16;mat.normalScale.set(.83,.83);mat.side=THREE.DoubleSide;
  // The measured rock scan is genuine 3D geometry. A common host-rock
  // material projection gently matches exposure at the embedded edge;
  // its photographed cracks and source tangent normals remain visible.
  mat.onBeforeCompile=sh=>{
   Object.assign(sh.uniforms,this._photoUniforms);
   sh.vertexShader='varying vec3 vHeroWorld,vHeroLocal;\n'+sh.vertexShader;
   sh.vertexShader=sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vHeroLocal=position; vHeroWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
   sh.fragmentShader='varying vec3 vHeroWorld,vHeroLocal; uniform sampler2D uCoastCliffAlbedo; uniform float uCoastCliffMix;\n'+sh.fragmentShader;
   sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    float l=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));vec3 scan=mix(diffuseColor.rgb,l*vec3(1.12,1.08,.94),.58)*2.0;
    if(uCoastCliffMix>.001){
     vec2 hu=vec2(vHeroWorld.z+vHeroWorld.y*.075,vHeroWorld.y+vHeroWorld.x*.039)*.39;
     vec3 hp=mix(texture2D(uCoastCliffAlbedo,hu).rgb,texture2D(uCoastCliffAlbedo,hu*.348+vec2(.31,.63)).rgb,.27);
     float hg=clamp(dot(hp,vec3(.2126,.7152,.0722))/.1133,.33,2.60);
     vec3 host=vec3(.345,.323,.273)*mix(vec3(hg),clamp(hp/vec3(.134,.10945,.0907),vec3(.30),vec3(2.65)),.32);
     float core=(1.-smoothstep(3.5,5.0,abs(vHeroLocal.x)))*smoothstep(.05,.95,vHeroLocal.y)*(1.-smoothstep(9.1,10.3,vHeroLocal.y));
     scan=mix(scan,host,(.28+.47*(1.-core))*uCoastCliffMix);
    }
    diffuseColor.rgb=scan;
   `);
  };mat.customProgramCacheKey=()=>'coast-embedded-rock-1';
  for(const t of [mat.map,mat.normalMap,mat.roughnessMap,mat.aoMap])if(t){t.anisotropy=4;t.needsUpdate=true;}
  this.heroes=new THREE.InstancedMesh(part.geometry,mat,8);this.heroes.count=0;this.heroes.frustumCulled=false;this.heroes.castShadow=false;this.heroes.receiveShadow=true;this.heroes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.heroes.name='CC0 photogrammetry cliff relief / near LOD';this.root.add(this.heroes);this._refreshHeroes();return true;
 }
 _loadHero(){
  if(this._heroRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._heroRequested=true;new GLTFLoader().load(new URL('./assets/environment/mountainside-hero.glb',import.meta.url).href,value=>{try{this._attachHeroModel(value.scene);}catch{this._releaseHero(value.scene);}},undefined,()=>{});
 }
 _refreshHeroes(){
  const m=this.heroes;if(!m)return;
  m.count=0;m.visible=this.quality==='high';if(!m.visible)return;
  const lo=this.facing<0?this.zone-1:this.zone-2;
  for(const [id,tile] of this.tiles){
   if(id<lo||id>lo+3)continue;
   for(const p of tile.heroes){if(m.count>=m.instanceMatrix.count)break;this.obj.position.set(p.x,p.y,p.z);this.obj.rotation.set(0,p.yaw,0);this.obj.scale.set(p.sx,p.sy,p.sz);this.obj.updateMatrix();m.setMatrixAt(m.count++,this.obj.matrix);}
  }
  m.instanceMatrix.needsUpdate=true;
 }
 _configureQuality(){
 this._lowLandDetail?.setQuality(this.quality);
 if(this.quality==='low'){this._oliveHero.suspend();this._hazelNear.suspend();this._crags.sync(this.zone);}
 const mobile=this.quality==='low';if(!mobile&&!this.signMapHigh){this.signMapHigh=createWayfindingAtlas(makeCanvas);this.signMatHigh.map=this.signMapHigh;this.signMatHigh.color.setHex(this.signMapHigh?0xffffff:0x315846);this.signMatHigh.needsUpdate=true;}if(mobile){this._photoUniforms.uCoastFloorMix.value=0;this._photoUniforms.uCoastSwardMix.value=0;}if(mobile){this._cottage?.suspend();this._beacon?.suspend();this._yacht?.suspend();this._townProps?.suspend();this._townPeople?.suspend();this._townScanLamps?.suspend();this._shoreBoulders?.suspend();this._viaGritBin?.suspend();}if(this.heroes){this.heroes.visible=!mobile;if(mobile)this.heroes.count=0;}if(mobile)this._clearMassif();if(mobile)for(const tile of this.tiles.values())for(const mesh of tile.group.children){mesh.castShadow=false;if(mesh.material===this.propMatHigh)mesh.material=this.propMat;if(mesh.material===this.landMat){mesh.material=this.landMatLow;mesh.receiveShadow=false;}}
 for(const tile of this.tiles.values())if(tile.winterBerm)tile.winterBerm.visible=!mobile&&this._weather.snow>BERM_SNOW_THRESHOLD;
 const nextRoad=mobile?this.roadMatLow:this.roadMatHigh;if(nextRoad!==this.roadMat){const oldRoad=this.roadMat;for(const tile of this.tiles.values())for(const mesh of tile.group.children)if(mesh.material===oldRoad){mesh.material=nextRoad;mesh.receiveShadow=!mobile;}this.roadMat=nextRoad;}
 this._roadChipUniforms.uRoadChipMix.value=!mobile&&this._roadChipAttached?1:0;
 for(let s=0;s<this.foliage.length;s++){const m=this.foliage[s];m.geometry=mobile&&this.foliageLow[s]?this.foliageLow[s]:this.foliageHigh[s];m.visible=!mobile||s<5;m.castShadow=!mobile&&s<5;}
 this._foliageViews.sync(this);if(!mobile)this._foliageViews.request(this);this._groundCover.sync(this);
 this.rocks.geometry=mobile?this.rockLow:this.rockHigh;this.rocks.material=!mobile&&this._inlandRockDesktop?this.rockMatHigh:this.propMat;readyWater(this.waterMat,!mobile);this.water.renderOrder=mobile?0:40;this.water.geometry=mobile?this.waterGeoLow:this.waterGeo;this.water.material=mobile?this.waterMatLow:this.waterMat;
 for(const t of [this.roadMap,this.foliageMap,this.signMap])if(t&&t.anisotropy!==(mobile?1:4)){t.anisotropy=mobile?1:4;t.needsUpdate=true;}
 }
 _clearMassif(){
  this._winterRidge?.dispose();this._winterRidge=null;
  this._massifCache=null;
  if(!this._massif)return;
  this.root.remove(this._massif);this._massif.geometry.dispose();this._massif.material.dispose();
  this._massif=null;this._massifUniforms=null;this._massifSky=null;
 }
 _rebuildMassif(id){
  const g=massifGeometry(id,this._massifCache||(this._massifCache={raw:new Map(),shaded:new Map()}));
  if(this._massif){const old=this._massif.geometry;this._massif.geometry=g;old.dispose();return;}
  this._massifUniforms={uMassifHorizon:{value:new THREE.Color(0xd0e6ee)},uMassifZenith:{value:new THREE.Color(0x4d90c3)},uMassifNear:{value:150},uMassifFar:{value:1050},uMassifMist:{value:this._weather.mist},uMassifSolar:this._roadWetUniforms.uRoadSunDir,uMassifSolarColor:this._roadWetUniforms.uRoadSkySun,uMassifCloud:this._roadWetUniforms.uRoadCloud,uMassifRain:this._roadWetUniforms.uRoadRain,uMassifSnow:this._snowUniform,uMassifRock:this._photoUniforms.uCoastCliffAlbedo,uMassifRockMix:this._photoUniforms.uCoastCliffMix};
  const ridgeWeight={value:0};
  this._massifUniforms.uRidgeWeight=ridgeWeight;
  this._winterRidge=new WinterRidge(THREE,this.root,this._massifUniforms,ridgeWeight);
  this._massif=new THREE.Mesh(g,massifMaterial(this._massifUniforms));
  this._massif.name='Across-bay massif / marine haze';this._massif.castShadow=false;this._massif.receiveShadow=false;this._massif.matrixAutoUpdate=false;this._massif.updateMatrix();this.root.add(this._massif);
 }
 _updateMassifAir(){
  if(!this._massif)return;
  const u=this._massifUniforms,fog=this.scene.fog;
  if(!this._massifSky||!this._massifSky.parent)this._massifSky=this.scene.children.find(o=>o.material?.uniforms?.zenith?.value?.isColor&&o.material?.uniforms?.horizon?.value?.isColor)||null;
  const sky=this._massifSky?.material.uniforms;
  if(sky){u.uMassifHorizon.value.copy(sky.horizon.value);u.uMassifZenith.value.copy(sky.zenith.value);}
  else if(fog?.color){u.uMassifHorizon.value.copy(fog.color);u.uMassifZenith.value.copy(fog.color);}
  if(fog?.isFog){
   const daylight=sm(.31,.57,u.uMassifSolar.value.y);
   const clear=(1-sm(.12,.32,this._weather.mist))*(1-sm(.47,.86,this._weather.cloudCover))*
    (1-sm(.016,.15,this._weather.rain))*(1-sm(.04,.25,this._weather.wetness));
   // Keep far extinction in the existing shader. Shift only the High
   // near fog start, enough to separate ridges under clear daytime light.
   const separation=Math.min(365,Math.max(0,(fog.far-fog.near)*.48));
   u.uMassifNear.value=fog.near+separation*daylight*clear;
   u.uMassifFar.value=fog.far;
  }
 }
 // Same actual world-space lamp and target as the renderer. No per-frame
 // allocation, no new light, and no change to road geometry/physics.
 setHeadlight(position,target,enabled=true){
  const u=this._roadRetroUniforms;
  if(!position?.isVector3||!target?.isVector3||
     !Number.isFinite(position.x+position.y+position.z+target.x+target.y+target.z)||
     position.distanceToSquared(target)<.001)return false;
  u.uRoadLampPosition.value.copy(position);
  if(enabled)u.uRoadLampDirection.value.copy(target).sub(position).normalize();else u.uRoadLampDirection.value.set(0,0,0);
  return true;
 }
 // Night lamp spill and wet reflections. A null player clears the garage.
 setPassLighting(enabled){this._roadWetUniforms.uPassLamps.value=enabled?1:0;}
 setVehicleLights(player,actors){
  const tail=this._roadRetroUniforms.uCompactTail.value;
  if(player&&this.quality==='low'){
   const yaw=player.rotation.y,len=(player.userData.length||4.55)*.5;
   const power=player.userData.tailLights?.material?.color.g>.9?1.5:.46;
   tail.set(player.position.x+Math.sin(yaw)*len,player.position.z+Math.cos(yaw)*len,yaw,power*this._roadRetroUniforms.uRoadRetroStrength.value);
  }else tail.w=0;
  return packVehicleLights(this._roadWetUniforms,player,actors,this.quality==='high'&&
   this._roadRetroUniforms.uRoadRetroStrength.value>0);
 }
 // Optional weather contract; deterministic owner-supplied state, no fetch.
 setWeather(state={}){
  if(Number.isFinite(state.roadRetroStrength))this._roadRetroUniforms.uRoadRetroStrength.value=clamp(state.roadRetroStrength,0,1);
  for(const key of ['wetness','rain','mist','cloudCover','snow'])if(Number.isFinite(state[key]))this._weather[key]=clamp(state[key],0,1);
  if(!Number.isFinite(state.snow))this._weather.snow=0;
  this._snowUniform.value=this._weather.snow;
  this._bermEaseUniform.value=bermWeatherEase(this._weather.snow);
  const showBerms=this.quality!=='low'&&this._weather.snow>BERM_SNOW_THRESHOLD;
  for(const tile of this.tiles.values())if(tile.winterBerm)tile.winterBerm.visible=showBerms;
  this._viaGritBin?.syncSnow?.(this._weather.snow);
  if(this._foliageViews?.light?.uCoastLeafSnow)this._foliageViews.light.uCoastLeafSnow.value=this._weather.snow;
  if(Array.isArray(state.wind)&&state.wind.length>=2&&Number.isFinite(state.wind[0])&&Number.isFinite(state.wind[1])){this._weather.wind[0]=clamp(state.wind[0],-.10,.10);this._weather.wind[1]=clamp(state.wind[1],-.10,.10);}
  if(this._massifUniforms)this._massifUniforms.uMassifMist.value=this._weather.mist;
  const road=this._roadWetUniforms;
  if(road){
   road.uRoadWetness.value=this._weather.wetness;road.uRoadRain.value=this._weather.rain;
   road.uRoadMist.value=this._weather.mist;road.uRoadCloud.value=this._weather.cloudCover;
   for(const [k,u] of [['horizon','uRoadSkyHorizon'],['zenith','uRoadSkyZenith'],['sun','uRoadSkySun']]){
    const a=state.colors?.[k];if(Array.isArray(a)&&a.length>=3&&a.slice(0,3).every(Number.isFinite))road[u].value.setRGB(clamp(a[0],0,8),clamp(a[1],0,8),clamp(a[2],0,8));
   }
   if(Array.isArray(state.sunDir)&&state.sunDir.length>=3&&state.sunDir.slice(0,3).every(Number.isFinite)&&Math.hypot(...state.sunDir.slice(0,3))>.001)road.uRoadSunDir.value.fromArray(state.sunDir).normalize();
  }
 }
 setQuality(v){v=v==='low'?'low':'high';if(v===this.quality)return;this.quality=v;this._configureQuality();this.zone=Infinity;if(v==='high'){this._loadTerrainPhotos();this._loadRoadNormal();this._loadRoadChip();this._loadMasonryPhoto();this._loadCliffPhotos();this._loadHousePhotos();this._loadHero();}}
 // The long view window follows the direction of travel along the route.
 refill(z,facing=1,budget=Infinity){
 let id=Math.floor(z/L),mobile=this.quality==='low',far=mobile?3:6,back=mobile?1:2,pending=0;
 const lo=id-(facing<0?back:far),hi=id+(facing<0?far:back);
 this._oliveHero.beginRefill();this._hazelNear.beginRefill();this._shoreBoulders?.beginRefill();
 for(const [i,t] of this.tiles){if(t.mobile!==mobile||i<lo||i>hi){this._cottage?.beforeEvict(t);this._beacon?.beforeEvict(t);this._yacht?.beforeEvict(t);this._townProps?.beforeEvict(t);this._townScanLamps?.beforeEvict(t);this._viaGritBin?.beforeEvict(t);this.root.remove(t.group);for(const m of t.group.children)m.geometry.dispose();this.tiles.delete(i);}}
 for(let k=0;k<=hi-lo;k++){const i=facing>0&&budget!==Infinity?hi-k:lo+k;if(this.tiles.has(i))continue;if(budget--<=0){pending++;continue;}const t=makeTile(this,i);this.tiles.set(i,t);this.root.add(t.group);}
 if(!mobile)this._rebuildMassif(id);
 for(const m of this.foliage)m.count=0;this.rocks.count=0;
 for(const [zone,t] of this.tiles){let d=Math.abs(zone-id),olive=mobile||d>2?null:planOliveAnchor(t,roadX);
  // Only nearby solid architectural batches and mature tree silhouettes
  // contribute to the desktop shadow pass. No grass/rock/terrain casters.
  for(const m of t.group.children)m.castShadow=!mobile&&d<=1&&m.material===this.propMatHigh;
   for(let j=0;j<t.plants.length;j++){
    // Use the same seeded arrangement whenever this distance tier is active.
    const alternate=!mobile&&d<=2?t.coastalGroves?.get(j):null;
    const [s,x,y,z0,w,h,a,k]=alternate?.[0]??t.plants[j],m=this.foliage[s];if(m.count>=m.instanceMatrix.count)continue;
   if(mobile&&(s>=5||d>1||j%3!==0))continue;
   if(!mobile&&s>=5&&d>2)continue;if(!mobile&&s<5&&(d===4&&j%4===3||d>=5&&j%2!==0))continue;
   this.obj.position.set(x,y,z0);this.obj.rotation.set(0,a,0);this.obj.scale.set(w,h,w);this.obj.updateMatrix();m.setMatrixAt(m.count,this.obj.matrix);const shade=alternate?.[1];
   this.col.setRGB(shade?k*shade[0]:k,shade?k*shade[1]:k*.994,shade?k*shade[2]:k*.981);
   m.setColorAt(m.count++,this.col);if(olive?.plantIndex===j)this._oliveHero.register(olive,m.count-1);}
   for(let ri=0;ri<t.rocks.length;ri++){if(mobile&&(d>1||ri%4!==0))continue;const [x,y,zz,w,h,len,a,q]=t.rocks[ri],m=this.rocks;this.obj.position.set(x,y,zz);this.obj.rotation.set(q*.36,a,q*.27);this.obj.scale.set(w,h,len);this.obj.updateMatrix();m.setMatrixAt(m.count++,this.obj.matrix);if(this._shoreBoulders?.eligible())this._shoreBoulders.register(t.rocks[ri],m.count-1,roadX(zz),WATER);}
 }
 this._firs.refill(this,id,mobile);
 appendGrovePool(this,id);
 // Keep baseline rock instances untinted if instanceColor has been allocated.
 if(this.rocks.instanceColor){this.col.setRGB(1,1,1);for(let i=0;i<this.rocks.count;i++)this.rocks.setColorAt(i,this.col);}
 if(!mobile){
  for(let d=0;d<=3;d++)for(const tileId of d===0?[id]:[id-d,id+d]){
   const t=this.tiles.get(tileId);if(!t||t.mobile)continue;
   if(t.woodlandCanopy)for(const [s,x,y,z0,w,h,a,k] of t.woodlandCanopy){const m=this.foliage[s];if(!m||m.count>=m.instanceMatrix.count)continue;this.obj.position.set(x,y,z0);this.obj.rotation.set(0,a,0);this.obj.scale.set(w,h,w);this.obj.updateMatrix();m.setMatrixAt(m.count,this.obj.matrix);this.col.setRGB(k,k*.994,k*.981);m.setColorAt(m.count++,this.col);}
   if(d<=2&&t.woodlandUnderstory)for(const [s,x,y,z0,w,h,a,k] of t.woodlandUnderstory){const m=this.foliage[s];if(!m||m.count>=m.instanceMatrix.count)continue;this.obj.position.set(x,y,z0);this.obj.rotation.set(0,a,0);this.obj.scale.set(w,h,w);this.obj.updateMatrix();m.setMatrixAt(m.count,this.obj.matrix);this.col.setRGB(k,k*.994,k*.981);m.setColorAt(m.count++,this.col);}
   if(d<=2&&t.woodlandRocks){
    if(!this.rocks.instanceColor){this.col.setRGB(1,1,1);for(let i=0;i<this.rocks.count;i++)this.rocks.setColorAt(i,this.col);}
    for(const [x,y,zz,rx,ry,rz,a,q,rgb] of t.woodlandRocks){if(this.rocks.count>=this.rocks.instanceMatrix.count)break;this.obj.position.set(x,y,zz);this.obj.rotation.set(q*.32,a,q*.24);this.obj.scale.set(rx,ry,rz);this.obj.updateMatrix();this.rocks.setMatrixAt(this.rocks.count,this.obj.matrix);this.col.setRGB(rgb[0],rgb[1],rgb[2]);this.rocks.setColorAt(this.rocks.count++,this.col);}
   }
  }
 }
 if(!mobile)appendStonegateGreening(this);
 this._shoreBoulders?.endRefill();
 if(this.rocks.instanceColor)this.rocks.instanceColor.needsUpdate=true;
 this._hazelNear.collect();
 for(const m of this.foliage){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}this.rocks.instanceMatrix.needsUpdate=true;this.zone=id;this.facing=facing;this._tilesPending=pending;this._groundCover.refill(this,id);this._refreshHeroes();this._crags.sync(id);
 }
 update(z,dt=0,phase=.57,facing=1){if(!Number.isFinite(z))z=0;if(!Number.isFinite(dt))dt=0;if(!Number.isFinite(phase))phase=.57;facing=facing<0?-1:1;
 // Turning round needs a new far window: build one tile per frame, nearest
 // first, instead of one long hitch. Ordinary travel is unchanged.
 if(Math.floor(z/L)!==this.zone)this.refill(z,facing);
 else if(facing!==(this.facing??1)||this._tilesPending>0)this.refill(z,facing,1);
 if(this.quality==='high'&&!this.vergeDetail){
  this.vergeDetail=new VergeDetail(THREE,this.root,[this.foliageHigh[7],this.foliageHigh[6]],this.foliageMat,(zz,o,w)=>{
   const id=Math.floor(zz/L),t=this.tiles.get(id),x=roadX(zz)+o,half=w*.58;
   if(!t?.vergeTerrain||reservedScenery(o,zz)||t.stonegate&&stonegateReserved(o,zz,half)||isTownReserved(o,zz,half)||isRidgeMarketReserved(o,zz,half)||Math.abs(o)<7.9+half||o < -cliffEdge(zz)+.5+half||!galleryVergeClear(t.rockfallGallery,x,zz,w))return null;
   const y=tileSurface(t,id*L,x,zz),s=tileSurface(t,id*L,x+half,zz),r=tileSurface(t,id*L,x-half,zz);
   const f=tileSurface(t,id*L,x,zz+half),b=tileSurface(t,id*L,x,zz-half);
   if(y<=WATER+.6||Math.abs(s-r)>=half*.9||Math.abs(f-b)>=half*.9)return null;
   const floorY=Math.min(y,s,r,f,b),seatedY=Math.min(y,floorY+half*.22);
   const tiltZ=clamp((s-r)/(2*half)*.55,-.24,.24),tiltX=clamp(-(f-b)/(2*half)*.55,-.24,.24);
   return [x,seatedY,tiltX,tiltZ];
  });
 }
 this.vergeDetail?.update(z,this.quality==='high');this._oliveHero.sync(z);this._hazelNear.sync(z);this._cottage.sync(z);this._beacon.sync(z);this._yacht.sync(z,this.elapsed);this._townProps.sync(z);this._townPeople?.sync(z);this._townScanLamps?.sync(z,phase);this._shoreBoulders?.sync(z);this._viaGritBin?.sync(z,this._weather.snow);
 if(this._massif){
  this._updateMassifAir();
  this._winterRidge.update(z,this._weather,dt,this._massif.geometry.userData.setRidgeTrimmed);
 }
 const photoTarget=this.quality==='high'&&this._photoUniforms.uCoastRock.value&&this._photoUniforms.uCoastGround.value?1:0;
 const elapsedDelta=Math.min(.12,Math.max(0,dt));this._lowLandDetail?.update(elapsedDelta);
 this._photoUniforms.uCoastPhotoMix.value=mix(this._photoUniforms.uCoastPhotoMix.value,photoTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));
 const floorTarget=this.quality==='high'&&this._floorAttached?1:0;
 this._photoUniforms.uCoastFloorMix.value=mix(this._photoUniforms.uCoastFloorMix.value,floorTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));
 const swardTarget=this.quality==='high'&&this._swardAttached?1:0;this._photoUniforms.uCoastSwardMix.value=mix(this._photoUniforms.uCoastSwardMix.value,swardTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));
 const cliffTarget=this.quality==='high'&&this._cliffAttached?1:0;
 this._photoUniforms.uCoastCliffMix.value=mix(this._photoUniforms.uCoastCliffMix.value,cliffTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));
 const houseTarget=this.quality==='high'&&this._houseAttached?1:0;this._houseUniforms.uHouseMix.value=mix(this._houseUniforms.uHouseMix.value,houseTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));this._houseUniforms.uHouseNight.value=1-sm(-.09,.13,Math.sin((phase-.25)*TAU));
 const masonryTarget=this.quality==='high'&&this._masonryAttached?1:0;this._masonryUniforms.uMasonryMix.value=mix(this._masonryUniforms.uMasonryMix.value,masonryTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));
 if(this.quality==='high'&&Math.abs(z+480)<=220)this._loadHamletStoneNormal();
 const hamletTarget=this.quality==='high'&&this._hamletNormalAttached?1:0;this._masonryUniforms.uHamletNormalMix.value=mix(this._masonryUniforms.uHamletNormalMix.value,hamletTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));
 this.elapsed+=elapsedDelta;if(this._roadWetUniforms)this._roadWetUniforms.uRoadTime.value=this.elapsed;this.water.position.x=roadX(z);this.water.position.z=z;const u=this.waterMat.uniforms;u.uTime.value=this.elapsed;
 if(this.scene.fog?.color)u.uSky.value.copy(this.scene.fog.color);else if(this.scene.background?.isColor)u.uSky.value.copy(this.scene.background);
 if(!this.sun)this.sun=this.scene.children.find(o=>o.isDirectionalLight)||null;
 const sun=this.sun;let light=1;if(sun){u.uSun.value.copy(sun.position).sub(sun.target.position).normalize();light=clamp(.25+.36*Math.max(sun.intensity,0),.28,1.12);}u.uDay.value=light;this.foamMat.uniforms.uTime.value=this.elapsed;this.foamMat.uniforms.uDay.value=light;
 if(this.quality==='high'&&(!this._canopyHemi||!this._canopyHemi.parent))this._canopyHemi=this.scene.children.find(o=>o.isHemisphereLight)||null;
 setCanopyLight(this.foliageMat.color,sun,this._canopyHemi,light,this.quality==='high');
 if(this.quality==='high')this._foliageViews.updateWind(this.elapsed,elapsedDelta,this._weather);
 if(this.quality==='high')this._foliageViews.updateLight(sun,this._canopyHemi,phase,u.uSun.value,{mist:this._weather.mist,cloud:this._weather.cloudCover,horizon:this.scene.fog?.color,sun:this._roadWetUniforms?.uRoadSkySun?.value});
 if(this.quality==='low')this.waterMatLow.color.setScalar(clamp(light*.84,.22,.93));
 }
 dispose(){if(this._disposed)return;this._disposed=true;this._snowMap.dispose();this._pendingTextures=0;if(this._textureWaiters?.length){const waiters=this._textureWaiters.splice(0);for(const resolve of waiters)resolve();}this._oliveHero.dispose();this._hazelNear.dispose();this._foliageViews.sync({...this,quality:'low'});this._foliageViews.dispose();this._groundCover.dispose(this);this._cottage.dispose();this._beacon.dispose();this._yacht.dispose();this._townProps.dispose();this._townPeople?.dispose();this._townScanLamps?.dispose();this._shoreBoulders?.dispose();this._viaGritBin?.dispose();this._lowLandDetail?.dispose();this._firs.dispose();this._crags.dispose();this.vergeDetail?.dispose();this._clearMassif();if(this.heroes){this.root.remove(this.heroes);this.heroes.dispose();this.heroes=null;}if(this._heroAsset){this._releaseHero(this._heroAsset);this._heroAsset=null;}this.scene.remove(this.root);
 for(const t of this._assetTextures)t.dispose();this._assetTextures.clear();this._photoUniforms.uCoastRock.value=null;this._photoUniforms.uCoastGround.value=null;this._photoUniforms.uCoastCliffAlbedo.value=null;this._photoUniforms.uCoastCliffNormal.value=null;this._photoUniforms.uCoastCliffMix.value=0;this._photoUniforms.uCoastFloorMix.value=0;this._photoUniforms.uCoastSwardMix.value=0;this._photoUniforms.uCoastSwardColor.value=this._photoUniforms.uCoastSwardNormal.value=null;for(const k of ['uCoastForest','uCoastMineral','uCoastForestNormal','uCoastMineralNormal'])this._photoUniforms[k].value=null;this._masonryUniforms.uMasonryMap.value=null;this._masonryUniforms.uMasonryMix.value=0;this._masonryUniforms.uHamletStoneNormal.value=null;this._masonryUniforms.uHamletNormalMix.value=0;this._masonryUniforms.uApronMap.value=null;this._masonryUniforms.uApronMix.value=0;this._houseUniforms.uHousePlaster.value=null;this._houseUniforms.uHouseRoof.value=null;this._houseUniforms.uHouseMix.value=0;this._roadChipUniforms.uRoadChipMap.value=null;this._roadChipUniforms.uRoadChipMix.value=0;this._roadChipAttached=false;
 const geometries=new Set([...this.foliageHigh,...this.foliageLow,this.rockHigh,this.rockLow,this.waterGeo,this.waterGeoLow]);
 this.root.traverse(m=>{if(m.geometry)geometries.add(m.geometry);if(m.isInstancedMesh)m.dispose();});for(const g of geometries)g?.dispose();
 for(const a of [this.landMat,this.landMatLow,this.foamMat,this.roadMatLow,this.roadMatHigh,this.propMat,this.propMatHigh,this.rockMatHigh,this.signMat,this.signMatHigh,this.foliageMat,this.waterMat,this.waterMatLow,this.bermMat,this.roadMap,this.foliageMap,this.signMap,this.signMapHigh])a?.dispose();this.tiles.clear();}
}
