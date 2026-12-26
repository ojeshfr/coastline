// Free-roam collision for the one town service street.
// Pure math. Only reached when the caller sets sim.townBranchEnabled === true.
// The drivable area is the UNION of C1 and the branch asphalt, never the
// envelope between them: the grass and buildings in the middle stay blocked.
import {roadX,roadSlope,roadGrade,roadMetric} from './road.js';
import {
 BRANCH_Z_START,BRANCH_Z_END,BRANCH_ASPHALT_HALF_WIDTH,C1_RIGHT_LANE_OFFSET,branchOffset,branchOffsetDeriv
} from './town-route-graph.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

// Ordinary C1 body bound (7.43 m) plus its established 0.03 m tolerance.
const C1_LIMIT=7.46;
// Longer than half of any car, so every body point beside the branch is gated in.
const WINDOW_PAD=6;
// Spacing of swept poses; bounds what a thin grass tip could slip between.
const SWEEP_STEP=.2;

/** Create a generic finite swept-footprint solver for one paved street branching
 * off C1. Pure math: the drivable area is the UNION of C1 and the branch asphalt,
 * never the grass or terrain envelope between them. */
export function createBranchSolver({
 zStart,zEnd,asphaltHalfWidth,offset,offsetDeriv,
 windowPad=WINDOW_PAD,c1Limit=C1_LIMIT,sweepStep=SWEEP_STEP,newtonIters=5,branchInset=.03,renderedPavement=null
}){
 const branchLimit=asphaltHalfWidth-branchInset;
 function inWindow(z){return Number.isFinite(z)&&z>=zEnd-windowPad&&z<=zStart+windowPad;}
 function lateral(px,pz){
  if(!inWindow(pz))return null;
  let z=pz,bx=0,slope=0;
  for(let i=0;i<newtonIters;i++){
   const zc=clamp(z,zEnd,zStart);
   bx=roadX(z)+offset(zc);slope=roadSlope(z)+offsetDeriv(zc);
   if(i<newtonIters-1)z=clamp(z+((px-bx)*slope+(pz-z))/(1+slope*slope),zEnd-20,zStart+20);
  }
  if(z<zEnd-1e-3||z>zStart+1e-3)return null;
  return (px-bx-(pz-z)*slope)/Math.hypot(1,slope);
 }
 function onBranch(px,pz){
  const d=lateral(px,pz);
  return d!==null&&Math.abs(d)<=asphaltHalfWidth;
 }
 function pointPaved(px,pz){
  if(Math.abs(px-roadX(pz))<=c1Limit)return true;
  const d=lateral(px,pz);
  return d!==null&&Math.abs(d)<=branchLimit&&(!renderedPavement||renderedPavement(px,pz));
 }
 function footprintPaved(x,z,heading,halfW,halfL){
  const c=Math.cos(heading),s=Math.sin(heading);
  const at=(w,l)=>pointPaved(x+w*c-l*s,z-w*s-l*c);
  if(!at(0,0))return false;
  for(let i=-4;i<=4;i++){const l=i/4*halfL;if(!at(-halfW,l)||!at(halfW,l))return false;}
  for(let i=-1;i<=1;i++){const w=i/2*halfW;if(!at(w,-halfL)||!at(w,halfL))return false;}
  return true;
 }
 function reachesPastC1(x,z,heading,halfW,halfL){
  const c=Math.cos(heading),s=Math.sin(heading);
  for(const w of [-halfW,halfW])for(const l of [-halfL,0,halfL]){
   if(x+w*c-l*s-roadX(z-w*s-l*c)>c1Limit-.42)return true;
  }
  return false;
 }
 function moveApplies({x,z,heading,dx,dz,turn,halfW,halfL}){
  return (reachesPastC1(x,z,heading,halfW,halfL)||reachesPastC1(x+dx,z+dz,heading+turn,halfW,halfL))
   &&footprintPaved(x,z,heading,halfW,halfL);
 }
 function sweep(from,dx,dz,turn){
  const {x,z,heading,halfW,halfL}=from;
  const clear=t=>footprintPaved(x+dx*t,z+dz*t,heading+turn*t,halfW,halfL);
  const n=Math.max(1,Math.ceil((Math.hypot(dx,dz)+Math.abs(turn)*Math.hypot(halfW,halfL))/sweepStep));
  for(let k=1;k<=n;k++){
   if(clear(k/n))continue;
   let lo=(k-1)/n,hi=k/n;
   for(let i=0;i<8;i++){const m=(lo+hi)*.5;if(clear(m))lo=m;else hi=m;}
   return lo;
  }
  return 1;
 }
 function resolveMove(move,budget,pivot){
  const {x,z,heading,dx,dz,turn}=move;
  const pose=(mx,mz,yaw,contact,outward)=>({x:x+mx,z:z+mz,heading:heading+yaw,contact,outward});
  const t=sweep(move,dx,dz,turn);
  if(t===1)return pose(dx,dz,turn,false,0);
  // Follow whichever centre line is nearer: the street or C1.
  const off=x-roadX(z),lat=lateral(x,z),street=lat!==null&&Math.abs(lat)<Math.abs(off);
  const slope=roadSlope(z)+(street?offsetDeriv(clamp(z,zEnd,zStart)):0);
  const m=Math.hypot(1,slope),tx=-slope/m,tz=-1/m,nx=1/m,nz=-slope/m;
  const run=Math.hypot(dx,dz),outward=run>1e-9?Math.abs(dx*tz-dz*tx)/run:0;
  const limit=budget/Math.hypot(1,roadGrade(z)),along=clamp(dx*tx+dz*tz,-limit,limit);
  const side=street?lat:off,inward=Math.abs(side)>.05?-Math.sign(side)*limit*.6:0;
  const rel=wrap(heading-Math.atan(slope));
  const ease=clamp(wrap((Math.cos(rel)>=0?0:Math.PI)-rel),-pivot,pivot);
  const options=[
   [dx,dz,0],                                               // refuse rotation only
   [along*tx,along*tz,ease],                                // slide along the edge
   [along*tx*.8+inward*nx,along*tz*.8+inward*nz,ease],      // and come off it
   [inward*nx,inward*nz,0]
  ];
  for(const [mx,mz,yaw] of options){
   if((Math.hypot(mx,mz)>1e-9||Math.abs(yaw)>1e-9)&&sweep(move,mx,mz,yaw)===1)return pose(mx,mz,yaw,true,outward);
  }
  return pose(dx*t,dz*t,turn*t,true,outward);
 }
 return {inWindow,lateral,onBranch,pointPaved,footprintPaved,moveApplies,resolveMove};
}

const townSolver=createBranchSolver({
 zStart:BRANCH_Z_START,zEnd:BRANCH_Z_END,
 asphaltHalfWidth:BRANCH_ASPHALT_HALF_WIDTH,
 offset:branchOffset,offsetDeriv:branchOffsetDeriv
});

export function inTownWindow(z){return townSolver.inWindow(z);}

/** Signed lateral distance (metres, inland positive) from the branch centre
 * line, or null beyond either end of the finite street. */
export function branchLateral(px,pz){return townSolver.lateral(px,pz);}

export function onTownBranch(px,pz){return townSolver.onBranch(px,pz);}

/** Whole rotated body: centre, corners and dense points along all four edges. */
export function footprintPaved(x,z,heading,halfW,halfL){return townSolver.footprintPaved(x,z,heading,halfW,halfL);}

/** True only when this substep involves the inland side beyond C1. Otherwise
 * the existing C1 rail solver keeps handling it. */
export function townMoveApplies(move){return townSolver.moveApplies(move);}

/** Resolve one fixed substep. `budget` caps any redirected horizontal motion;
 * `pivot` caps the yaw used to ease the body along the edge it touched.
 * `outward` is the fraction of the motion that was directed across the road. */
export function resolveTownMove(move,budget,pivot){return townSolver.resolveMove(move,budget,pivot);}

// Display providers describe the actual connected lane, not a destination
// estimate. The street meets the C1 right lane at both endpoints.
export function connectedTownRoadX(z){return roadX(z)+(branchOffset(z)??C1_RIGHT_LANE_OFFSET);}
export function connectedTownRoadMetric(z){return Math.hypot(1,roadSlope(z)+(branchOffsetDeriv(z)??0),roadGrade(z));}
export function updateTownRoute(sim){
 const usable=sim.townBranchEnabled===true&&sim.freeRoam===true&&inTownWindow(sim.z);
 if(usable&&sim.offset>(sim.townBranchRoute?6.9:7.5)&&onTownBranch(sim.x,sim.z))sim.townBranchRoute=true;
 else if(sim.townBranchRoute)delete sim.townBranchRoute;
}
const c1Display=Object.freeze({routeName:'Road ahead',id:'c1-main',roadX,roadMetric});
const townDisplay=Object.freeze({routeName:'Town street',id:'town-20-service-street',roadX:connectedTownRoadX,roadMetric:connectedTownRoadMetric});
export function townNavRoute(sim){return sim?.townBranchEnabled===true&&sim?.freeRoam===true&&sim?.townBranchRoute===true?townDisplay:c1Display;}
export function townRouteTangent(sim){return Math.atan(roadSlope(sim.z)+(townNavRoute(sim)===townDisplay?(branchOffsetDeriv(sim.z)??0):0));}
