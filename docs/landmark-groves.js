// Authored hazel understorey groups framed by EXISTING mature trees.
// No tree-caster pool changes, new mesh, material, texture or shadow pass.
import {createStemIndex} from './coastal-planting.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),PI=Math.PI;
const SPEC=[
 {phase:11,name:'Grove gate',station:153,minWood:.55,members:[
  [-12,-5.5,1.55,.30,.92],[-7,-4.1,2.25,1.38,.86],[-1,-5.2,1.88,2.17,.90],
  [6,-4.7,2.72,1.04,.83],[12,-4.2,1.45,.82,.91],[-4,3.55,3.32,2.48,.85],[9,4.3,2.62,1.88,.90]]},
 // A deliberate 12m foreground opening frames the existing beech/pine
 // backdrop, rather than turning the woods into a uniform shrub hedge.
 {phase:11,name:'Grove window',station:82,minWood:.59,members:[
  [-15,-4.8,2.48,.98,.85],[-9,-4.0,1.68,2.05,.92],[-10,4.2,3.06,2.76,.83],
  [9,-5.0,1.70,.41,.91],[15,-3.7,2.38,1.50,.88],[11,4.2,2.92,2.35,.85]]},
 {phase:12,name:'Grove taper',station:132,minWood:.48,members:[
  [-13,-4.3,1.35,.45,.92],[-7,-4.9,1.90,2.02,.91],[-1,-4.4,2.48,.77,.88],
  [6,-3.8,2.76,1.31,.85],[11,2.8,3.18,2.47,.84],[16,3.7,2.05,1.98,.91]]}
];
export function landmarkDefinitions(id){const phase=(((-id%18)+18)%18);return SPEC.filter(s=>s.phase===phase);}
function cardEnds(x,z,w,yaw){
 const p=[];
 for(let j=0;j<3;j++)for(const d of [-.5,.5]){
  const angle=j*PI/3-yaw;p.push([x+w*d*Math.cos(angle),z+w*d*Math.sin(angle)]);
 }
 return p;
}
// Conservative plan-view sight corridor using actual road curve and the
// rightmost (+5.25m) lane, 30/55/80/100m chords both travel directions.
// Endpoint minima bound each complete card against each linear chord.
export function groveSightlines(x,z,w,yaw,roadX){
 const ends=cardEnds(x,z,w,yaw);let edge=Infinity,sight=Infinity;
 for(const [xx,zz] of ends)edge=Math.min(edge,xx-roadX(zz)-7.82);
 for(const dir of [-1,1])for(const distance of [30,55,80,100])for(const f of [.25,.5,.75]){
  const start=z-dir*distance*f,end=z+dir*distance*(1-f),sx=roadX(start)+5.25,ex=roadX(end)+5.25;
  for(const [xx,zz] of ends){const l=sx+(ex-sx)*(zz-start)/(end-start);sight=Math.min(sight,xx-l);}
 }
  // |roadX''|<.004 m/m² globally. The chord-error bound makes the
 // endpoint edge result conservative over the entire curved-road card.
 return {edge:edge-.004*w*w/8,sight};
}
const FIT=[[0,0],[.65,.35],[-.72,.55],[.88,-.75],[1.25,.62]];
export function createLandmarkGroves({id,z0,plants,groundcover,rocks,retainingSite,roadX,surface,zoneAt,allowed,water}){
 const defs=landmarkDefinitions(id),members=[],groups=[];if(!defs.length)return {members,groups};
 const occupied=createStemIndex([...plants,...(groundcover||[]).filter(p=>p[0]===2&&p[5]>.85).map(p=>[5,...p.slice(1,8)])]);
 const rockFoot=rocks.map(([x,,z,w,,d])=>[x,z,Math.min(5.3,Math.max(w,d)*.80)]);
 for(const spec of defs){
  const origin=z0+spec.station,hab=zoneAt(origin);
  if(hab.wood<spec.minWood||hab.bridge>.08||hab.village>.12||hab.cut>.43)continue;
  const anchors=plants.map((p,i)=>({i,off:p[1]-roadX(p[3]),z:p[3],h:p[5],slot:p[0]})).filter(t=>t.slot<5&&t.h>=6.5&&t.off>=14&&t.off<=30&&Math.abs(t.z-origin)<=23)
   .sort((a,b)=>Math.abs(a.z-origin)+.8*Math.abs(a.off-19.6)-Math.abs(b.z-origin)-.8*Math.abs(b.off-19.6)||a.i-b.i).slice(0,3);
  // Don't invent a replacement if the actual woodland pocket has opened.
  if(anchors.length<2)continue;
  const centerZ=origin+clamp(anchors[0].z-origin,-2.8,2.8),centerO=clamp(anchors.map(a=>a.off).sort((a,b)=>a-b)[Math.floor(anchors.length/2)],17.3,22.4);
  const begin=members.length;let minEdge=Infinity,minSight=Infinity,minSoil=Infinity;
  for(const [dz,dOff,h,a,k] of spec.members){
   const w=h*(h>2.8?1.42:1.47);
   for(const [xo,zo] of FIT){
    const o=centerO+dOff+xo,z=centerZ+dz+zo,x=roadX(z)+o;
    if(z<z0+4||z>z0+188||o<12.4||o>29.5||!allowed(o,z,w,h))continue;
    const zone=zoneAt(z);if(zone.wood<spec.minWood*.87||zone.bridge>.08||zone.village>.12||zone.cut>.43)continue;
    const half=w*.60;if(retainingSite&&z+half>=retainingSite.start&&z-half<=retainingSite.end&&Math.abs(o-retainingSite.off)<half+.88)continue;
    const {edge,sight}=groveSightlines(x,z,w,a,roadX);if(edge<2.65||sight<2.10)continue;
    const y=surface(x,z);if(!Number.isFinite(y)||y<=water+.45)continue;
    const d=Math.min(.62,w*.27),dy=Math.max(Math.abs(surface(x+d,z)-y),Math.abs(surface(x-d,z)-y)),dzSlope=Math.max(Math.abs(surface(x,z+d)-y),Math.abs(surface(x,z-d)-y));
    if(dy*dy+dzSlope*dzSlope>d*d*.82*.82)continue;
    const radius=Math.min(1.75,w*.29),safeRock=rockFoot.every(([rx,rz,r])=>(x-rx)**2+(z-rz)**2>(r+radius)**2);
    if(!safeRock||!occupied.accept(x,z,radius))continue;
    members.push([5,x,y-.048,z,w,h,a,k]);minEdge=Math.min(minEdge,edge);minSight=Math.min(minSight,sight);minSoil=Math.min(minSoil,y-water);
    break;
   }
  }
  if(members.length>begin)groups.push({name:spec.name,origin,centerZ,centerO,anchors:anchors.map(t=>t.i),count:members.length-begin,start:begin,minEdge,minSight,minSoil});
 }
 return {members,groups};
}
// Original vegetation has priority. Append ONLY after all pre-existing
// instance matrices/colors; no extra draw or new shadow-casting geometry.
export function appendGrovePool(world,id){
 if(world.quality!=='high')return;
 const m=world.foliage[5];if(!m||m.castShadow)return;
 for(let d=0;d<=2;d++)for(const tileId of d===0?[id]:[id-d,id+d]){
  const group=world.tiles.get(tileId)?.landmarkGroves;
  for(const [,x,y,z,w,h,a,k] of group?.members||[]){
   if(m.count>=m.instanceMatrix.count)break;
   world.obj.position.set(x,y,z);world.obj.rotation.set(0,a,0);world.obj.scale.set(w,h,w);world.obj.updateMatrix();m.setMatrixAt(m.count,world.obj.matrix);
   world.col.setRGB(k,k*.994,k*.981);m.setColorAt(m.count++,world.col);
  }
 }
}
