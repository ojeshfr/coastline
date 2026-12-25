// Stage 3a: one northbound AI car may use the town service street.
// Pure math, no randomness, fixed work per call. Only reached through the
// internal opt-in below; traffic.js behaves as before without it.
import {roadSlope,roadGrade} from './road.js';
import {BRANCH_Z_START,BRANCH_Z_END,C1_RIGHT_LANE_OFFSET,branchOffset,branchOffsetDeriv} from './town-route-graph.js';

export const TOWN_LANE=3;                 // traffic.js LANES[3], +5.25 m
export const TOWN_HOLD_Z=BRANCH_Z_END+24; // yield line, still about 4 m clear of the lane centre
export const TOWN_SEPARATION=3;           // lateral metres beyond which C1 and street cannot touch
const APPROACH_RANGE=220,CRUISE=11,APPROACH_BRAKE=1.8,MERGE_ACCEL=1.1;

export const townCruise=wet=>CRUISE*(1-.18*wet);
export const townTrafficEnabled=p=>p?.townBranchTrafficEnabled===true&&p.freeRoam===true&&p.townBranchEnabled===true;
export const townSlope=z=>branchOffsetDeriv(z)??0;
export const townLateral=z=>branchOffset(z)??C1_RIGHT_LANE_OFFSET;
/** Uncommitted street car far enough from C1 that C1 must not react to it. */
export const townHidden=a=>a.route==='on'&&!a.commit&&townLateral(a.z)-C1_RIGHT_LANE_OFFSET>TOWN_SEPARATION;
export const townMetric=z=>Math.hypot(1,roadSlope(z)+townSlope(z),roadGrade(z));
/** North-going z displacement for a true 3-D distance along the street (midpoint rule). */
export const townAdvance=(z,travel)=>travel/townMetric(z-travel/townMetric(z)*.5);

/** Enough room to brake from the present speed to street speed before the mouth. */
export function townEligible(a,wet){
 if(!a.active||a.dir!==-1||a.lane!==TOWN_LANE||a.target!==TOWN_LANE||a.signalLead>0)return false;
 if(Math.abs(a.lateral-C1_RIGHT_LANE_OFFSET)>.2)return false;
 const room=a.z-BRANCH_Z_START,v=townCruise(wet);
 const need=Math.max(0,a.v*a.v-v*v)/(2*APPROACH_BRAKE*(1-.22*wet))+14;
 return room>need&&room<=Math.max(APPROACH_RANGE,need+40);
}

/** Acceleration limit that reaches `end` speed after `room` metres. */
export function townSlowTo(v,end,room,wet){
 const comfort=APPROACH_BRAKE*(1-.22*wet),r=Math.max(0,room);
 const allowed=Math.sqrt(end*end+2*comfort*r);
 if(v<=allowed)return {accel:(allowed-v)*1.5,brake:false};
 return {accel:-Math.min(4.5,(v*v-end*end)/(2*Math.max(.05,r))),brake:true};
}

/** Can `a` leave the yield line and rejoin lane 3 ahead of or behind every car
 * in `others` ({z,v,length}; v positive northbound)? Deliberately conservative. */
export function townMergeClear(a,others,wet){
 const s=Math.max(0,a.z-BRANCH_Z_END)*townMetric(a.z),top=townCruise(wet),v0=Math.min(a.v,top);
 const ramp=(top*top-v0*v0)/(2*MERGE_ACCEL);
 const t=s<=ramp?(Math.sqrt(v0*v0+2*MERGE_ACCEL*s)-v0)/MERGE_ACCEL:(top-v0)/MERGE_ACCEL+(s-ramp)/top;
 const exit=Math.min(top,Math.sqrt(v0*v0+2*MERGE_ACCEL*s));
 for(const b of others){
  const len=(a.length+b.length)*.5;
  // Already ahead and certain to be well past the exit (half speed assumed).
  const leads=b.z<a.z-len&&BRANCH_Z_END-b.z-len+Math.min(.5*b.v*t,b.v*t)>6+exit;
  // Behind, with room to brake comfortably after we arrive.
  const closing=Math.max(0,b.v-exit);
  const follows=b.z>a.z&&b.z-b.v*t-BRANCH_Z_END-len>8+.9*Math.max(0,b.v)+closing*closing/(2*2.2*(1-.22*wet));
  if(!leads&&!follows)return false;
 }
 return true;
}
