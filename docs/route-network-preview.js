// Local navigation graph: only the finite, currently enabled paved branches.
// Uses the same route providers as steering; no new world or simulation state.
import {roadX,roadMetric} from './road.js';
import {BRANCH_ID,BRANCH_Z_START,BRANCH_Z_END} from './town-route-graph.js';
import {SPUR_ID,SPUR_Z_START,SPUR_Z_END} from './ridge-spur-route.js';
import {STONEGATE_ID,STONEGATE_Z_START,STONEGATE_Z_END} from './stonegate-route.js';
import {connectedTownRoadX,connectedTownRoadMetric} from './town-branch-physics.js';
import {connectedRidgeSpurRoadX,connectedRidgeSpurRoadMetric} from './ridge-spur-physics.js';
import {connectedStonegateRoadX,connectedStonegateRoadMetric} from './stonegate-physics.js';
const BRANCHES=Object.freeze([
 {id:BRANCH_ID,short:'Town street',flag:'townBranchEnabled',zStart:BRANCH_Z_START,zEnd:BRANCH_Z_END,roadX:connectedTownRoadX,metric:connectedTownRoadMetric},
 {id:SPUR_ID,short:'Ridge Market',flag:'ridgeSpurEnabled',zStart:SPUR_Z_START,zEnd:SPUR_Z_END,roadX:connectedRidgeSpurRoadX,metric:connectedRidgeSpurRoadMetric},
 {id:STONEGATE_ID,short:'Stonegate',flag:'stonegateEnabled',zStart:STONEGATE_Z_START,zEnd:STONEGATE_Z_END,roadX:connectedStonegateRoadX,metric:connectedStonegateRoadMetric}
].map(Object.freeze));
const enabled=sim=>sim?.freeRoam===true?BRANCHES.filter(b=>sim[b.flag]===true):[];
export function routeNetworkMask(sim){return enabled(sim).map(b=>b.id).join(',');}
function distanceAlong(a,b,metric){
 const span=Math.abs(a-b);if(!Number.isFinite(span)||span>500)return Infinity;
 const n=Math.max(1,Math.ceil(span/2)),dz=(b-a)/n;
 let total=0;for(let i=0;i<n;i++){const v=metric(a+(i+.5)*dz);if(!Number.isFinite(v)||v<=0)return Infinity;total+=Math.abs(dz)*v;}
 return total;
}
export function buildNetworkOverlay({sim,activeRouteId,zFrom,zTo,heading,sense,ahead,scale=.34,cx=66,cy=70}={}){
 if(![sim?.x,sim?.z,zFrom,zTo,heading,sense,ahead].every(Number.isFinite)||Math.abs(sense)!==1)return null;
 const branches=enabled(sim);if(!branches.length)return null;
 const active=branches.find(b=>b.id===activeRouteId);
 if(activeRouteId!=='c1-main'&&!active)return null;
 const lo=Math.min(zFrom,zTo),hi=Math.max(zFrom,zTo),cos=Math.cos(heading),sin=Math.sin(heading);
 const roads=branches.filter(b=>b!==active).map(b=>({...b,kind:'branch'}));
 // C1 counterpart only within the active finite branch: outside it the main
 // route provider already follows the rejoining inland lane.
 if(active)roads.push({id:'c1-main',kind:'main',zStart:active.zStart,zEnd:active.zEnd,roadX});
 const alternate=[];
 for(const r of roads){const a=Math.max(lo,r.zEnd),b=Math.min(hi,r.zStart);if(b-a<.01)continue;
  const n=Math.max(1,Math.ceil((b-a)/4)),points=[];
  for(let i=0;i<=n;i++){const z=i===n?b:a+(b-a)*i/n,x=r.roadX(z);if(!Number.isFinite(x))break;const dx=x-sim.x,dz=z-sim.z;points.push([cx+(dx*cos-dz*sin)*scale,cy-(-dx*sin-dz*cos)*scale]);}
  if(points.length===n+1)alternate.push({id:r.id,path:points.map(([x,y],i)=>(i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)).join(' '),zMin:a,zMax:b});
 }
 let cue=null;
 const offers=active?[active]:branches;
 for(const branch of offers){
  // On C1, only the entry mouth in the current forward sense is relevant.
  // On a branch, the opposite mouth is its actual rejoin in that sense.
  const junctionZ=active?(sense>0?branch.zEnd:branch.zStart):(sense>0?branch.zStart:branch.zEnd);
  if((sim.z-junctionZ)*sense<0||junctionZ<lo||junctionZ>hi)continue;
  const metres=distanceAlong(sim.z,junctionZ,active?branch.metric:roadMetric);if(metres>ahead||cue&&metres>=cue.metres)continue;
  const label=active?'C1 rejoin':branch.short;
  cue={id:branch.id,junctionZ,metres,label,text:label+' · '+Math.round(metres/5)*5+' m'};
 }
 return alternate.length||cue?{alternate,alternatePath:alternate.map(r=>r.path).join(' '),cue}:null;
}
