// Opt-in free-roam collision for the Stonegate bypass (z in [-6888, -6552]).
// Pure math. The drivable area is the UNION of C1 and the bypass asphalt, never
// the grass between them. Bypass points must also lie on the rendered pavement.
import {roadX,roadSlope,roadGrade} from './road.js';
import {createBranchSolver} from './town-branch-physics.js';
import {renderedStonegatePavementContains} from './stonegate-render.js';
import {
 STONEGATE_ID,STONEGATE_Z_START,STONEGATE_Z_END,STONEGATE_ASPHALT_HALF_WIDTH,STONEGATE_START_OFFSET,
 stonegateOffset,stonegateOffsetDeriv
} from './stonegate-route.js';

const stonegateSolver=createBranchSolver({
 zStart:STONEGATE_Z_START,
 zEnd:STONEGATE_Z_END,
 asphaltHalfWidth:STONEGATE_ASPHALT_HALF_WIDTH,
 offset:stonegateOffset,
 offsetDeriv:stonegateOffsetDeriv,
 newtonIters:8,branchInset:.12,renderedPavement:renderedStonegatePavementContains
});

// The generic solver assumes finite input: NaN would pass its sweep unchecked
// and an infinite displacement would never finish it.
const finiteMove=m=>!!m&&[m.x,m.z,m.heading,m.dx,m.dz,m.turn,m.halfW,m.halfL].every(Number.isFinite);

export function inStonegateWindow(z){return stonegateSolver.inWindow(z);}

/** Signed lateral distance (metres, inland positive) from the bypass centre
 * line, or null beyond either end of the finite road. */
export function stonegateLateral(px,pz){return stonegateSolver.lateral(px,pz);}

/** True on the rendered bypass asphalt, including where it overlaps C1. */
export function onStonegate(px,pz){
 return stonegateSolver.onBranch(px,pz)&&renderedStonegatePavementContains(px,pz);
}

/** Whole rotated body on C1 U bypass: centre, corners and points along all four
 * edges. Valid at any z; away from the bypass it tests C1 only. */
export function stonegateFootprintPaved(x,z,heading,halfW,halfL){
 return stonegateSolver.footprintPaved(x,z,heading,halfW,halfL);
}

/** True only for a finite substep starting inside the window that involves the
 * inland side of C1. The generic solver does not gate on z, so this does. */
export function stonegateMoveApplies(move){
 return finiteMove(move)&&inStonegateWindow(move.z)&&stonegateSolver.moveApplies(move);
}

/** Resolve one fixed substep, or null (caller keeps its own handling) for a
 * start outside the window or non-finite input. */
export function resolveStonegateMove(move,budget,pivot){
 if(!finiteMove(move)||!inStonegateWindow(move.z)||!Number.isFinite(budget)||!Number.isFinite(pivot))return null;
 if(!stonegateFootprintPaved(move.x,move.z,move.heading,move.halfW,move.halfL))return null;
 return stonegateSolver.resolveMove(move,budget,pivot);
}

// Local lane helpers and route descriptor.
// Outside the span they describe the C1 inland lane.
export function connectedStonegateRoadX(z){return roadX(z)+(stonegateOffset(z)??STONEGATE_START_OFFSET);}
export function connectedStonegateRoadTangent(z){return Math.atan(roadSlope(z)+(stonegateOffsetDeriv(z)??0));}
export function connectedStonegateRoadMetric(z){return Math.hypot(1,roadSlope(z)+(stonegateOffsetDeriv(z)??0),roadGrade(z));}
export const STONEGATE_DISPLAY=Object.freeze({routeName:'Stonegate bypass',id:STONEGATE_ID,roadX:connectedStonegateRoadX,roadMetric:connectedStonegateRoadMetric});
export function updateStonegateRoute(sim){
 const usable=sim.stonegateEnabled===true&&sim.freeRoam===true&&inStonegateWindow(sim.z);
 if(usable&&sim.offset>(sim.stonegateRoute?6.9:7.5)&&onStonegate(sim.x,sim.z))sim.stonegateRoute=true;
 else if(sim.stonegateRoute)delete sim.stonegateRoute;
}
export function stonegateNavActive(sim){return sim?.stonegateEnabled===true&&sim?.freeRoam===true&&sim?.stonegateRoute===true&&inStonegateWindow(sim.z);}
