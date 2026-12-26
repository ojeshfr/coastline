// One northbound NPC pilot on the actual Stonegate centreline. Both mouths
// join C1 lane 3; southbound C1 crossing/merging is deliberately unsupported.
import {roadSlope,roadGrade} from './road.js';
import {STONEGATE_Z_START,STONEGATE_Z_END,stonegateOffset,stonegateOffsetDeriv} from './stonegate-route.js';
import {townSlowTo} from './town-traffic.js';
export const STONEGATE_LANE=3,STONEGATE_HOLD_Z=STONEGATE_Z_END+64;
const LANE_X=5.25,APPROACH_RANGE=220,MERGE_START=STONEGATE_Z_END+40;
export const stonegateCruise=wet=>11*(1-.18*wet);
export const stonegateTrafficEnabled=p=>p?.stonegateEnabled===true&&p.freeRoam===true;
export const stonegateSlope=z=>stonegateOffsetDeriv(z)??0;
export const stonegateLateral=z=>stonegateOffset(z)??LANE_X;
export const stonegateMetric=z=>Math.hypot(1,roadSlope(z)+stonegateSlope(z),roadGrade(z));
export const stonegateAdvance=(z,travel)=>travel/stonegateMetric(z-travel/stonegateMetric(z)*.5);
export const stonegateHidden=a=>a.route==='on'&&!a.commit&&stonegateLateral(a.z)-LANE_X>3.2;
export const stonegateSlowTo=townSlowTo;
export function stonegateEligible(a,wet){
 if(!a.active||a.i>=6||a.dir!==-1||a.lane!==STONEGATE_LANE||a.target!==STONEGATE_LANE||a.signalLead>0||a.route||a.hit)return false;
 if(Math.abs(a.lateral-LANE_X)>.2)return false;
 const room=a.z-STONEGATE_Z_START,v=stonegateCruise(wet),need=Math.max(0,a.v*a.v-v*v)/(2*1.8*(1-.22*wet))+14;
 return room>need&&room<=Math.max(APPROACH_RANGE,need+40);
}
// Forecast from the separated yield line through the entire shared lane
// approach. C1 follower uses its upper cruise ceiling, not instantaneous speed.
export function stonegateMergeClear(a,others,wet){
 const top=stonegateCruise(wet),v0=Math.min(a.v,top),acc=1*(1-.18*wet),ramp=(top*top-v0*v0)/(2*acc);
 const time=d=>d<=ramp?(Math.sqrt(v0*v0+2*acc*d)-v0)/acc:(top-v0)/acc+(d-ramp)/top;
 const metric=stonegateMetric(a.z),tEnter=time(Math.max(0,a.z-MERGE_START)*metric),tExit=time(Math.max(0,a.z-STONEGATE_Z_END)*metric);
 for(const b of others){const len=(a.length+b.length)*.5;
  if(b.v<0){const nextZ=b.z-b.v*tExit;if(b.z<=a.z+len+12&&nextZ>=STONEGATE_Z_END-len-12)return false;continue;}
  if(b.z<a.z-len){
   const safeEntry=MERGE_START-b.z-len+.35*b.v*tEnter>6+top;
   const safeExit=STONEGATE_Z_END-b.z-len+.35*b.v*tExit>6+top;
   if(!safeEntry||!safeExit)return false;
  }else if(b.z>a.z+len){
   const vmax=Math.max(b.v,b.vMax??b.v),closing=Math.max(0,vmax-top),gap=8+.9*vmax+closing*closing/(2*2.2*(1-.22*wet));
   if(b.z-vmax*tExit-STONEGATE_Z_END-len<=gap)return false;
  }else return false;
 }
 return true;
}
