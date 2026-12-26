import { isInTownBranchReservedEnvelope } from './town-route-graph.js';

export const PEOPLE_RADIUS = 0.55;
export const PEOPLE_MAX_PER_TILE = 6;
export const PEOPLE_SUPPORT_TOLERANCE = 0.065;
export const PEOPLE_ANCHORS = Object.freeze([26, 54, 82, 110, 138, 166]);

// Exact projected triangle interpolation of the existing six-strip sidewalk geometry.
export function sampleWalkwayTop(batch, range, x, z) {
  let top = -Infinity;
  const {p,i}=batch;
  for(let k=range.start;k<range.end;k+=3) {
    const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3;
    if(x<Math.min(p[a],p[b],p[c])-1e-7||x>Math.max(p[a],p[b],p[c])+1e-7||
       z<Math.min(p[a+2],p[b+2],p[c+2])-1e-7||z>Math.max(p[a+2],p[b+2],p[c+2])+1e-7)continue;
    const ux=p[b]-p[a],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vz=p[c+2]-p[a+2],det=ux*vz-uz*vx;
    if(Math.abs(det)<1e-9)continue; // vertical curb, not pavement
    const dx=x-p[a],dz=z-p[a+2],u=(dx*vz-dz*vx)/det,v=(ux*dz-uz*dx)/det;
    if(u < -1e-7||v < -1e-7||u+v > 1+1e-7)continue;
    top=Math.max(top,p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]));
  }
  return Number.isFinite(top)?top:null;
}
export function overlapsPeopleObstacle(batch, range, x,y,z,r=PEOPLE_RADIUS) {
  const {p,i}=batch;
  for(let k=0;k<i.length;k+=3) {
    if(k>=range.start&&k<range.end)continue;
    const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3;
    // Conservative triangle AABB: false positives are fine. Never admit a
    // candidate into a geometry volume just because a spot sample missed it.
    if(Math.max(p[a],p[b],p[c])<x-r||Math.min(p[a],p[b],p[c])>x+r||
       Math.max(p[a+2],p[b+2],p[c+2])<z-r||Math.min(p[a+2],p[b+2],p[c+2])>z+r||
       Math.max(p[a+1],p[b+1],p[c+1])<=y+.025||Math.min(p[a+1],p[b+1],p[c+1])>=y+1.95)continue;
    return true;
  }
  return false;
}
function segmentDistance(x,z,a,b){
  const dx=b[0]-a[0],dz=b[1]-a[1],den=dx*dx+dz*dz||1;
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/den));
  return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
}
export function planTownPeople(id,plan,streetLife,branchFurniture,doorstepAccess,tile,range,{roadX,roadSlope,overlapsLegacyReserve,townWeight}){
  if(![-20,-21,-22].includes(id)||!Array.isArray(tile.plants)||!Array.isArray(tile.rocks))return [];
  const r=PEOPLE_RADIUS,batch=tile.prop,selected=[],z0=id*192;
  const nearby=[...streetLife,...branchFurniture];
  const blocked=(x,z,o)=>{
    if(o-r<9.1||overlapsLegacyReserve(id,o-r-.5,o+r+.5,z-r-.5,z+r+.5))return true;
    if(isInTownBranchReservedEnvelope(o,z,r+.4))return true;
    if(plan.buildings.some(b=>o+r+.55>b.minOff&&o-r-.55<b.maxOff&&z+r+.55>b.minZ&&z-r-.55<b.maxZ))return true;
    if(plan.lamps.some(l=>Math.hypot(x-l.x,z-l.z)<r+.8))return true;
    if(plan.streetTrees.some(t=>Math.hypot(x-t.x,z-t.z)<r+1.15))return true;
    if(nearby.some(it=>Math.hypot(x-it.x,z-it.z)<r+it.radius+.6))return true;
    if(doorstepAccess.some(d=>Math.min(segmentDistance(x,z,d.doorPoint,d.targetPoint),segmentDistance(x,z,d.stepPoint,d.targetPoint))<r+d.width*.5+.75||
      (d.planterPos&&Math.hypot(x-d.planterPos[0],z-d.planterPos[2])<r+1)))return true;
    if(tile.plants.some(([,px,,pz,w,h])=>Math.hypot(x-px,z-pz)<r+Math.max(.45,Math.min(w*.55,1.8))))return true;
    if(tile.rocks.some(([px,,pz,w,,len])=>Math.hypot(x-px,z-pz)<r+Math.max(w,len)*.65))return true;
    return selected.some(q=>Math.hypot(x-q.x,z-q.z)<9);
  };
  const anchors=PEOPLE_ANCHORS;
  for(let n=0;n<anchors.length;n++){
    let found=null;
    for(const dz of [0,-3,3,-6,6,-9,9,-12,12]){
      const z=z0+anchors[n]+dz;
      if(townWeight(z)<.5)continue;
      for(const o of [10.7,11.25,12.05,10.15,12.65]){
        const x=roadX(z)+o;
        if(blocked(x,z,o))continue;
        let fits=true;
        for(let k=0;k<12;k++){
          const a=k*Math.PI/6,xx=x+r*Math.cos(a),zz=z+r*Math.sin(a),oo=xx-roadX(zz);
          if(oo<9.1||isInTownBranchReservedEnvelope(oo,zz,.35)||sampleWalkwayTop(batch,range,xx,zz)===null){fits=false;break;}
        }
        if(!fits)continue;
        const heights=[sampleWalkwayTop(batch,range,x,z)];
        for(let k=0;k<8;k++){
          const a=k*Math.PI/4;
          heights.push(sampleWalkwayTop(batch,range,x+.35*Math.cos(a),z+.35*Math.sin(a)));
        }
        if(heights.some(v=>v===null)||Math.max(...heights)-Math.min(...heights)>PEOPLE_SUPPORT_TOLERANCE)continue;
        const y=heights[0];
        if(overlapsPeopleObstacle(batch,range,x,y,z))continue;
        // The original scans are static poses facing glTF -Z. Vary rotation
        // toward shop fronts / along promenade without inventing locomotion.
        const angle=-Math.atan(roadSlope(z))+(n%2===0?Math.PI*.38:-Math.PI*.32);
        found={x,y,z,o,angle,kind:(n+id)%2===0?'blue':'green',radius:r,supportMin:Math.min(...heights),supportMax:Math.max(...heights)};
        break;
      }
      if(found)break;
    }
    if(found)selected.push(found);
  }
  return selected;
}
