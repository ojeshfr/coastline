// Private, explicitly opt-in free-roam physics and navigation for the
// Ridge Market chunk -24 second spur (z in [-4572, -4452]).
// Pure math. Only reached when sim.ridgeSpurEnabled === true AND sim.freeRoam === true.
// The drivable area is the UNION of C1 and the 6.5 m wide spur asphalt, never the
// grass or terrain envelope between them.
import {roadX,roadSlope,roadGrade} from './road.js';
import {createBranchSolver} from './town-branch-physics.js';
import {renderedSpurPavementContains} from './ridge-spur-render.js';
import {
 SPUR_ID,SPUR_Z_START,SPUR_Z_END,SPUR_ASPHALT_HALF_WIDTH,C1_RIGHT_LANE_OFFSET,
 spurOffset,spurOffsetDeriv
} from './ridge-spur-route.js';

const ridgeSpurSolver=createBranchSolver({
 zStart:SPUR_Z_START,
 zEnd:SPUR_Z_END,
 asphaltHalfWidth:SPUR_ASPHALT_HALF_WIDTH,
 offset:spurOffset,
 offsetDeriv:spurOffsetDeriv,
 newtonIters:8,branchInset:.12,renderedPavement:renderedSpurPavementContains
});

export function inRidgeSpurWindow(z){return ridgeSpurSolver.inWindow(z);}

/** Signed lateral distance (metres, inland positive) from the spur centre
 * line, or null beyond either end of the finite street. */
export function ridgeSpurLateral(px,pz){return ridgeSpurSolver.lateral(px,pz);}

export function onRidgeSpur(px,pz){return ridgeSpurSolver.onBranch(px,pz);}

/** Whole rotated body: centre, corners and dense points along all four edges. */
export function ridgeSpurFootprintPaved(x,z,heading,halfW,halfL){return ridgeSpurSolver.footprintPaved(x,z,heading,halfW,halfL);}

/** True only when this substep involves the inland side beyond C1. Otherwise
 * the existing C1 rail solver keeps handling it. */
export function ridgeSpurMoveApplies(move){return ridgeSpurSolver.moveApplies(move);}

/** Resolve one fixed substep along the C1 U spur asphalt union. */
export function resolveRidgeSpurMove(move,budget,pivot){return ridgeSpurSolver.resolveMove(move,budget,pivot);}

// Display providers describe the actual connected lane using exact route derivatives.
export function connectedRidgeSpurRoadX(z){return roadX(z)+(spurOffset(z)??C1_RIGHT_LANE_OFFSET);}
export function connectedRidgeSpurRoadMetric(z){return Math.hypot(1,roadSlope(z)+(spurOffsetDeriv(z)??0),roadGrade(z));}

export const RIDGE_SPUR_DISPLAY=Object.freeze({
 routeName:'Ridge Market street',
 id:SPUR_ID,
 roadX:connectedRidgeSpurRoadX,
 roadMetric:connectedRidgeSpurRoadMetric
});

export function updateRidgeSpurRoute(sim){
 const usable=sim.ridgeSpurEnabled===true&&sim.freeRoam===true&&inRidgeSpurWindow(sim.z);
 if(usable&&sim.offset>(sim.ridgeSpurRoute?6.9:7.5)&&onRidgeSpur(sim.x,sim.z))sim.ridgeSpurRoute=true;
 else if(sim.ridgeSpurRoute)delete sim.ridgeSpurRoute;
}

export function ridgeSpurNavActive(sim){
 return sim?.ridgeSpurEnabled===true&&sim?.freeRoam===true&&sim?.ridgeSpurRoute===true&&inRidgeSpurWindow(sim?.z);
}

export function ridgeSpurRouteTangent(sim){
 return Math.atan(roadSlope(sim.z)+(spurOffsetDeriv(sim.z)??0));
}
