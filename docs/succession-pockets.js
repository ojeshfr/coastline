
/* Woodland edge succession: a few contour-following bracken/grass lobes
   around already placed canopy groups. Never blanket the slope. The source
   groundcover atlas/pool and all previous placements remain unchanged. */
import {groveSightlines} from './landmark-groves.js';
const TAU=2*Math.PI,GOLDEN=2.399963229728653,MAX_TILE=80;
export const MAX_VISIBLE_SUCCESSION=96;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const ASPECT=[2.758,1.477,.783,1.373,1.985,1.059];
const SITES={
 'Grove gate':[[ -8,-3.0,4.6,2.4,22,'edge'],[5,2.2,5.1,2.6,25,'fern']],
 'Grove window':[[ -10,-4.9,4.8,3.0,24,'edge'],[10,-4.5,4.3,2.9,22,'edge'],[0,4.9,5.0,2.6,27,'fern']],
 'Grove taper':[[ -8,-1.8,4.2,2.0,18,'dry'],[7,2.7,4.1,2.2,21,'edge']]
};
const OFFSETS=[[0,0],[-1.3,-1.4],[.9,1.7],[-.55,1.9],[1.3,-1.8]];
function groundSample(x,z,surface,d){
 const y=surface(x,z),east=surface(x+d,z),west=surface(x-d,z),north=surface(x,z+d),south=surface(x,z-d);
 const gx=(east-west)/(2*d),gz=(north-south)/(2*d);
 const steep=Math.hypot(Math.max(Math.abs(east-y),Math.abs(west-y))/d,Math.max(Math.abs(north-y),Math.abs(south-y))/d);
 return {y,gx,gz,slope:Math.hypot(gx,gz),steep,hollow:(east+west+north+south)/4-y};
}
function occupancy(rocks,plants,cover,grove){
 const cells=new Map(),S=8,key=(x,z)=>Math.floor(x/S)+','+Math.floor(z/S);
 const insert=(x,z,r)=>{const k=key(x,z);if(!cells.has(k))cells.set(k,[]);cells.get(k).push([x,z,r]);};
 for(const p of [...plants,...(grove?.members||[])]){const [slot,x,,z,w,h]=p;if(slot<5||slot===5&&h>.85)insert(x,z,clamp(w*(slot<5?.07:.27),.16,1.25));}
 for(const [x,,z,w,,d] of rocks)insert(x,z,Math.min(5.3,Math.max(w,d)*.77));
 for(const [,x,,z,w] of cover)insert(x,z,clamp(w*.17,.115,.75));
 return (x,z,r)=>{
  const a=Math.floor(x/S),b=Math.floor(z/S);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const [xx,zz,s] of cells.get((a+i)+','+(b+j))||[])if((x-xx)**2+(z-zz)**2<(r+s)**2)return false;
  insert(x,z,r);return true;
 };
}
function underCanopy(x,z,anchors){
 let cover=0;for(const p of anchors){const d=Math.hypot(x-p[1],z-p[3])/Math.max(1,p[4]*.63);cover=Math.max(cover,clamp(1.25-d,0,1));}
 return cover;
}
function protectedSite({o,z,w,water,y,retainingSite,allowed,z0}){
 const r=w*.62;
 if(!Number.isFinite(y)||y<=water+.55||o<10.6+r||o>35||z-r<z0+2||z+r>z0+190||!allowed(o,z,w))return false;
 if(retainingSite&&z+r>=retainingSite.start&&z-r<=retainingSite.end&&Math.abs(o-retainingSite.off)<r+.88)return false;
 return true;
}
export function successionPockets({id,z0,h2,grove,plants,cover,rocks,retainingSite,surface,roadX,zoneAt,allowed,water}){
 const members=[],patches=[],phase=(((-id%18)+18)%18);
 if((phase!==11&&phase!==12)||!grove?.groups?.length)return {members,patches};
 const empty=occupancy(rocks,plants,cover,grove);
 for(let gi=0;gi<grove.groups.length;gi++){
  const group=grove.groups[gi],lobes=SITES[group.name];if(!lobes)continue;
  const anchors=group.anchors.map(i=>plants[i]).filter(p=>p&&p[0]<5&&p[5]>6);if(anchors.length<2)continue;
  for(let li=0;li<lobes.length;li++){
   const [along,across,rx,rz,count,kind]=lobes[li],seed=gi*120+li*31;let center=null,best=-Infinity;
   // Fit the lobe above actual soil instead of forcing it on a bare scarp.
   // Favor a shallow hollow or modest contour; dry taper favors convex ground.
   for(const [dx,dz] of OFFSETS){
    const z=group.centerZ+along+dz,o=group.centerO+across+dx,x=roadX(z)+o,zone=zoneAt(z);
    if(zone.wood<.47||zone.bridge>.06||zone.village>.11||zone.cut>.35)continue;
    const a=groundSample(x,z,surface,2.1);
    if(!protectedSite({o,z,w:rz,water,y:a.y,retainingSite,allowed,z0})||a.slope>.83)continue;
    const score=(kind==='dry'?-1:1)*clamp(a.hollow*4,-.45,.45)-.70*Math.abs(a.slope-.27)+.20*underCanopy(x,z,anchors);
    if(score>best){best=score;center={x,z,o,...a};}
   }
   if(!center)continue;
   // Contour tangent perpendicular to actual local height gradient, with
   // a well-defined along-road fallback on genuinely level terrain.
   const g=center.slope,tx=g>.045?-center.gz/g:0,tz=g>.045?center.gx/g:1;
   const sign=tz<0?-1:1,ux=tx*sign,uz=tz*sign,nx=uz,nz=-ux;
   const theta0=h2(id,seed,9944)*TAU,shape=h2(id,seed,9945)*TAU,begin=members.length;
   let wetCount=0,dryCount=0,maxSlope=0,minEdge=Infinity,minSight=Infinity;
   for(let j=0;j<count&&members.length<MAX_TILE&&members.length-begin<(kind==='fern'?17:kind==='dry'?15:16);j++){
    // Golden-angle stratification fills a small cohesive pocket, not a
    // uniform roadside strip. Lobed boundary retains bare-soil gaps.
    const t=j*GOLDEN+theta0,r=Math.sqrt((j+.48)/count),ragged=.83+.17*Math.sin(3*t+shape)+.09*Math.cos(5*t-shape);
    const u=rx*r*ragged*Math.cos(t),v=rz*r*ragged*Math.sin(t),x=center.x+ux*u+nx*v,z=center.z+uz*u+nz*v,o=x-roadX(z),zone=zoneAt(z);
    if(zone.wood<.46||zone.bridge>.06||zone.village>.11||zone.cut>.35)continue;
    if(group.name==='Grove window'&&Math.abs(z-group.centerZ)<6.2&&o<group.centerO-1.1)continue;
    const h0=groundSample(x,z,surface,1.3),canopy=underCanopy(x,z,anchors),s=h2(id,seed+j,9946),q=h2(id,seed+j,9947);
    if(!Number.isFinite(h0.slope)||h0.slope>.85)continue;
    // Moisture and canopy are local suitability proxies; depression
    // is a topographic cue, NOT a hydrological flow simulation.
    const moisture=clamp((zone.r?.moisture??.5)*.78+canopy*.19+clamp(h0.hollow*2.3,-.17,.17),0,1);
    const lowerEdge=kind==='edge'&&o<center.o-.65;
    const core=r<.71,wet=kind!=='dry'&&!lowerEdge&&moisture>.53&&h0.slope<.73&&(core||canopy>.43);
    // Dry convex/exposed edges use short meadow/heather/red-oat tufts;
    // bracken forms coherent wider leafy beds toward the shaded center.
    let slot=wet?(s<.77?0:1):s<.48?1:s<.70?4:s<.92?5:3;
    if(kind==='fern'&&canopy>.45&&moisture>.58&&h0.slope<.68&&r<.82)slot=s<.86?0:1;
    const h=slot===0?(core?.62:.46)+q*(core?.36:.27):slot===1?.22+.28*q:slot===4?.23+.19*q:slot===5?.29+.30*q:.31+.20*q;
    const w=h*ASPECT[slot]*(.90+.20*h2(id,seed+j,9948)),yaw=TAU*h2(id,seed+j,9949);
    if(!protectedSite({o,z,w,water,y:h0.y,retainingSite,allowed,z0}))continue;
    const d=Math.min(.65,w*.40),a=groundSample(x,z,surface,d);
    if(!Number.isFinite(a.steep)||a.steep>(slot===0?.83:.95))continue;
    const {edge,sight}=groveSightlines(x,z,w,yaw,roadX);if(edge<2.0||sight<2.5)continue;
    if(!empty(x,z,clamp(w*.18,.12,.75)))continue;
    const pigment=(slot===0?.83:.86)+.11*h2(id,seed+j,9950);
    members.push([slot,x,h0.y-.034,z,w,h,yaw,pigment,5]);
    if(slot===0)wetCount++;else dryCount++;
    minEdge=Math.min(minEdge,edge);minSight=Math.min(minSight,sight);maxSlope=Math.max(maxSlope,a.steep);
   }
   if(members.length>begin)patches.push({group:group.name,kind,centerX:center.x,centerZ:center.z,centerO:center.o,contour:[ux,uz],radii:[rx,rz],hollow:center.hollow,slope:center.slope,start:begin,count:members.length-begin,wetCount,dryCount,maxSlope,minEdge,minSight});
  }
 }
 return {members,patches};
}
