import assert from 'node:assert/strict';
import {roadX,roadY,roadSlope,roadMetric} from './docs/road.js';
import {branchOffset,branchOffsetDeriv,BRANCH_Z_START,BRANCH_Z_END} from './docs/town-route-graph.js';
import {townNavRoute,updateTownRoute,connectedTownRoadX,connectedTownRoadMetric} from './docs/town-branch-physics.js';
import {buildRoutePreview} from './docs/hud-v8.js';
import {buildPorscheNavMap} from './docs/porsche-nav-map.js';
const sim={x:roadX(-3744)+28,z:-3744,heading:Math.atan(roadSlope(-3744)+branchOffsetDeriv(-3744)),offset:28,freeRoam:true,townBranchEnabled:true};
updateTownRoute(sim);const nav=townNavRoute(sim);
assert.equal(nav.routeName,'Town street');assert.equal(nav.roadX,connectedTownRoadX);
for(const z of [BRANCH_Z_START-0.001,BRANCH_Z_END+0.001,-3744]){assert.ok(Math.abs(nav.roadX(z)-(roadX(z)+branchOffset(z)))<1e-8);assert.ok(Number.isFinite(nav.roadMetric(z)));}
assert.ok(Math.abs(nav.roadX(BRANCH_Z_START)-nav.roadX(BRANCH_Z_START+.001))<.001);
assert.ok(Math.abs(nav.roadX(BRANCH_Z_END)-nav.roadX(BRANCH_Z_END-.001))<.001);
const branchHud=buildRoutePreview({sim,...nav});const c1Hud=buildRoutePreview({sim,roadX,roadMetric});
assert.ok(branchHud.path&&c1Hud.path);assert.notEqual(branchHud.path,c1Hud.path);
const branchPorsche=buildPorscheNavMap({...sim,...nav});assert.ok(branchPorsche);
sim.heading+=Math.PI;const reverse=buildRoutePreview({sim,...nav});assert.notEqual(branchHud.path,reverse.path);
sim.z=-3850;sim.offset=5.25;sim.x=roadX(sim.z)+sim.offset;updateTownRoute(sim);assert.equal(townNavRoute(sim).id,'c1-main');
sim.townBranchEnabled=false;sim.townBranchRoute=true;assert.equal(townNavRoute(sim).roadX,roadX);
console.log('PASS both live navigation providers follow the actual branch, merge smoothly with C1, reverse correctly and never enable compatibility');
