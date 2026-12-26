/**
 * Coast Drive — bend comfort for ambient highway traffic.
 * Reads the real road up to three seconds ahead and returns an acceleration
 * ceiling for car-following to be min()'d with. Deterministic: no state, RNG or
 * allocation. The ceiling never asks for braking hard enough to light brake
 * lamps; hazard braking stays entirely with the car-following model.
 */
import {roadSlope,roadMetric} from './road.js';

// Comfortable lateral acceleration on a dry road, m/s².
export const CURVE_COMFORT = Object.freeze({van:1.9,suv:2.2,sedan:2.45,gt:2.75,apex:3.0});
// Brake lamps light below -1.0 m/s², so stay just inside that.
export const CURVE_MAX_DECEL = .95;
const LOOK_STEPS=6, STEP_SECONDS=.5, APPROACH_DECEL=.5, RESPONSE=1.2;

export function curveComfort(type,wetness=0) {
  return (CURVE_COMFORT[type]||CURVE_COMFORT.sedan)*(1-.22*wetness);
}

/** Horizontal path curvature (1/m of true ground distance) from roadSlope=dx/dz. */
export function roadCurvature(z,slope=roadSlope,metric=roadMetric) {
  const s=slope(z);
  return Math.abs(slope(z+1)-slope(z-1))*.5/((1+s*s)*metric(z));
}

/**
 * Equals maxAccel (no effect) on straights and whenever v is comfortably below
 * every bend speed in the preview. dir is the sign of travel along z.
 */
export function curveAccel(z,dir,v,type,maxAccel,wetness=0,slope=roadSlope,metric=roadMetric) {
  const comfort=curveComfort(type,wetness),approach=APPROACH_DECEL*(1-.2*wetness);
  const perMetre=dir/metric(z);
  let limitSq=Infinity;
  for(let i=0;i<=LOOK_STEPS;i++){
    const ahead=v*i*STEP_SECONDS;
    const k=roadCurvature(z+ahead*perMetre,slope,metric);
    // Speed allowed now that still eases down to the bend speed by that point.
    if(k>0)limitSq=Math.min(limitSq,comfort/k+2*approach*ahead);
  }
  return Math.min(maxAccel,Math.max(-CURVE_MAX_DECEL,(Math.sqrt(limitSq)-v)*RESPONSE));
}
