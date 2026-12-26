// Street-facing balconies: slim grounded iron balusters, a few private
// fabric/terracotta details, all appended to the existing opaque town batch.
// Shared original balcony dimensions: don't introduce new footprint or solids.
export const BALCONY_LIFE_LIMITS = Object.freeze({maxTrianglesTotal:2000,maxTrianglesPerChunk:960});
const RAIL_DEPTH=.88, RAIL_WIDTH=2.05;
const midPosts=[-.68675,-.2255,.2255,.68675];
const clothColours=[0xb89d83,0x647c83,0x9b8279];
const potColours=[0xa96c4e,0x9c7254,0xa77b60];
const tau=2*Math.PI;

function plannedSites(buildings) {
  const sites=[];
  for(const s of buildings){
    // Exactly the existing road-facing balcony block in addHighBuilding.
    if(s.row!==0||!s.balcony||s.floors<2)continue;
    const cols=s.d>13?4:3,span=s.d-2.2;
    for(const i of cols===4?[1,2]:[1]){
      const wz=-span*.5+span*i/(cols-1),by=s.yFloor+s.floorH+1.42-1.24;
      sites.push({s,i,wz,by,faceX:-s.w*.5,kind:'rail'});
    }
  }
  // Only two lived-in accents per district, on different buildings where possible.
  // Stable seed-salted ranking, rather than repeating the closest balcony.
  const priority=(r,salt)=>((Math.imul(r.s.seed+37*salt,1664525)+Math.imul(r.i+salt,1013904223))>>>0);
  const cloth=[...sites].sort((a,b)=>priority(a,29)-priority(b,29))[0];
  if(cloth)cloth.kind='cloth';
  const pot=sites.filter(r=>r.s!==cloth?.s).sort((a,b)=>priority(a,71)-priority(b,71))[0];
  if(pot)pot.kind='pot';
  return sites;
}

function buildAssembly(b,r,{tint,mult}){
  const {s,faceX,wz,by}=r;
  const p=(x,y,z)=>[s.x+x*s.co+z*s.si,y,s.z-x*s.si+z*s.co];
  const iron=tint(0x3a403e);
  function quad(a,c,d,e,col){b.face(p(...a),p(...c),p(...d),p(...e),col);}
  // Open ends buried into the existing slab and top rail: only four exposed
  // sides are emitted, same dark iron tint and no coplanar original bar.
  const upright=(cx,cz)=>{
    const w=.016,lo=by+.05,hi=by+.905,x0=cx-w,x1=cx+w,z0=cz-w,z1=cz+w;
    quad([x0,lo,z0],[x0,lo,z1],[x0,hi,z1],[x0,hi,z0],iron);
    quad([x1,lo,z1],[x1,lo,z0],[x1,hi,z0],[x1,hi,z1],mult(iron,.94));
    quad([x1,lo,z0],[x0,lo,z0],[x0,hi,z0],[x1,hi,z0],mult(iron,.91));
    quad([x0,lo,z1],[x1,lo,z1],[x1,hi,z1],[x0,hi,z1],mult(iron,.96));
  };
  for(const z of midPosts)upright(faceX-RAIL_DEPTH+.05,wz+z);
  for(const x of [-.62,-.31])for(const sign of [-1,1])upright(faceX+x,wz+sign*(RAIL_WIDTH*.5-.04));
  if(r.kind==='cloth'){
    // A restrained folded towel hanging over a portion of the existing rail.
    // Each panel follows a short curved fold; outer face clears all ironwork.
    // Main drape sits on the opposite side of the existing positive-z flower box.
    const col=tint(clothColours[(s.seed+r.i)%clothColours.length]);
    const widths=[-.89,-.72,-.56,-.37];
    const foldX=[0,.006,-.003,.002],foldY=[0,.015,-.007,.008];
    const verts=widths.map((z,i)=>[
      [faceX-.792,by+.67+foldY[i],wz+z],
      [faceX-.792,by+.958+foldY[i]*.3,wz+z],
      [faceX-.867,by+.958+foldY[i]*.3,wz+z],
      [faceX-.869-foldX[i],by+.69,wz+z],
      [faceX-.869-foldX[i],by+.35+foldY[i],wz+z]
    ]);
    for(let i=0;i<3;i++)for(let k=0;k<4;k++){
      const a=verts[i][k],c=verts[i+1][k],d=verts[i+1][k+1],e=verts[i][k+1],shade=mult(col,[.93,1,.96][i]);
      quad(a,c,d,e,shade); // existing town material is DoubleSide
    }
  }else if(r.kind==='pot'){
    // Tapered ceramic vessel resting on the existing balcony floor, not a
    // floating box. The flowerbox is on +z; this pot sits at the negative end.
    const col=tint(potColours[(s.seed+r.i)%potColours.length]),soil=tint(0x42352a);
    const cx=faceX-.46,cz=wz-.73,base=by+.09;
    const ring=(radius,h,k)=>[cx+radius*Math.cos(k*tau/8),base+h,cz+radius*Math.sin(k*tau/8)];
    for(let i=0;i<8;i++){
      const j=i+1;
      quad(ring(.092,0,j),ring(.092,0,i),ring(.13,.23,i),ring(.13,.23,j),mult(col,.91+.035*(i%3)));
      quad(ring(.13,.23,j),ring(.13,.23,i),ring(.135,.26,i),ring(.135,.26,j),col);
      b.tri(p(cx,base+.26,cz),p(...ring(.135,.26,j)),p(...ring(.135,.26,i)),soil);
    }
    const greens=[tint(0x4c6e46),tint(0x708451),tint(0x395d40)];
    for(let k=0;k<6;k++){
      const a=k*tau/6+s.seed,dx=Math.cos(a)*.145,dz=Math.sin(a)*.145;
      const origin=[cx,base+.26,cz],tip=[cx+dx,base+.46+.035*(k%2),cz+dz];
      const left=[cx+dx*.45-dz*.28,base+.38,cz+dz*.45+dx*.28],right=[cx+dx*.45+dz*.28,base+.39,cz+dz*.45-dx*.28];
      // Two folded leaf triangles; existing opaque town material is DoubleSide.
      for(const [a,b0,c] of [[origin,left,tip],[origin,tip,right]]){
        b.tri(p(...a),p(...b0),p(...c),greens[k%3]);
      }
    }
  }
}

export function appendTownBalconyLife(batch,buildings,helpers){
  const sites=plannedSites(buildings),out=[];
  // If future layouts exceed the bounded batch, leave the original balconies intact.
  if(sites.reduce((sum,r)=>sum+64+(r.kind==='cloth'?24:r.kind==='pot'?52:0),0)>BALCONY_LIFE_LIMITS.maxTrianglesPerChunk)return out;
  for(const r of sites){
    const {s,faceX,wz,by,kind}=r,vertexStart=batch.p.length/3,indexStart=batch.i.length;
    buildAssembly(batch,r,helpers);
    out.push({seed:s.seed,x:s.x,z:s.z,co:s.co,si:s.si,faceX,wz,by,kind,
      vertexStart,vertexCount:batch.p.length/3-vertexStart,triangles:(batch.i.length-indexStart)/3});
  }
  return out;
}
