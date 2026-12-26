// First village's stone pedestrian forecourt, clipped to the actual streamed
// terrain triangles. The existing terrain remains the collision surface.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const lo=11.2,LIFT=.032;
// Paving layout, entirely inside the unchanged outline: a dark drainage border
// and irregular 0.8-1.0m courses running with the road, measured from its side.
// Tag 7 is the host's 2m stone photo plus local relief; no new texture or draw.
const BORDER=.3,END=40,BUDGET=2500,RELIEF={plane:'xz',scale:2,tag:7};
const frac=x=>x-Math.floor(x);
const JOINTS=[BORDER];
while(JOINTS[JOINTS.length-1]<12)JOINTS.push(JOINTS[JOINTS.length-1]+.8+.2*frac(JOINTS.length*.618034));
// Four connected entry pockets, not a single oversized rectangle of paving.
// The larger chapel apron occupies the same pre-existing public space.
export function hamletPathUpper(z,zc){
 let upper=14.45;
 for(const [offset,width,inner,outer]of [[-29,18.9,4.1,9.5],[-9,17.3,3.9,8.3],[12,21.45,5.2,10],[31,21.6,5.0,9.1]])
  upper=Math.max(upper,14.45+(width-14.45)*(1-sm(inner,outer,Math.abs(z-zc-offset))));
 const ends=sm(0,4,z-(zc-40))*sm(0,4,zc+40-z);
 return lo+.42+(upper-lo-.42)*ends;
}
function clip(poly,k,bound=0,sign=1){
 const out=[];for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],da=(a[k]-bound)*sign,db=(b[k]-bound)*sign;
  if(da>=-1e-10)out.push(a);
  if((da>=-1e-10)!==(db>=-1e-10)){
   const t=da/(da-db);out.push(a.map((x,j)=>x+(b[j]-x)*t));
  }
 }return out;
}
// Keep BOTH sides of a cut. Every piece crossing a line is split by it, so the
// pieces still partition the source polygon and share their crossing points.
function split(pieces,k,bound){
 const out=[];for(const q of pieces){
  if(q.some(v=>v[k]<bound-1e-9)&&q.some(v=>v[k]>bound+1e-9))out.push(clip(q,k,bound,-1),clip(q,k,bound,1));
  else out.push(q);
 }return out;
}
function fan(q,min,emit){
 for(let j=1;j<q.length-1;j++){
  const a=q[0],c=q[j],d=q[j+1],a2=Math.abs((c[0]-a[0])*(d[2]-a[2])-(c[2]-a[2])*(d[0]-a[0]));
  if(a2>=min)emit(a,c,d,a2);
 }
}
// Vertex layout: x,y,z, inside road edge, inside hill edge, then the same two
// distances less the border width. Returns [a,c,d,twiceArea,shade] triangles.
function pave(polys,zc,courses,limit){
 const cuts=[[2,zc-END+BORDER],[2,zc+END-BORDER],[5,0],[6,0]];
 if(courses)for(let n=1;n<JOINTS.length;n++)cuts.push([3,JOINTS[n]]);
 const out=[];
 for(const q of polys){
  let pieces=[q];for(const [k,bound]of cuts)pieces=split(pieces,k,bound);
  for(const piece of pieces){
   const mean=k=>piece.reduce((s,v)=>s+v[k],0)/piece.length;
   let shade=.54;
   if(mean(5)>0&&mean(6)>0&&Math.abs(mean(2)-zc)<END-BORDER){
    let n=0;const across=mean(3);while(across>=JOINTS[n+1])n++;
    shade=.96*(1+.06*(2*frac(n*.381966+.17)-1));
   }
   // Much smaller sliver cutoff than a single fan needs: many thin pieces
   // must not add up to a measurable loss of the original area.
   fan(piece,1e-10,(a,c,d,a2)=>out.push([a,c,d,a2,shade]));
   if(out.length>limit)return null;
  }
 }
 return out;
}
// Preserve the host triangle plane during clipping (including z seams and
// winding). A small positive lift is the only vertical geometric change.
export function addHamletForecourt(b,terrain,zc,{roadX,tint,mult}){
 if(!terrain?.p?.length||!terrain?.i?.length)return null;
 const p=terrain.p,i=terrain.i,first=b.p.length/3,start=b.i.length,stone=tint(0xb0a28d),rows=new Map(),polys=[];let area=0,triangles=0,base=0;
 // Border width is measured square to each edge: widen the x-wise inset where
 // the road bends or an entry pocket flares. Cached per terrain row.
 const row=z=>{let r=rows.get(z);if(!r){
  const near=roadX(z-1),far=roadX(z+1);
  r=[roadX(z),hamletPathUpper(z,zc),BORDER*Math.hypot(1,(far-near)/2),BORDER*Math.hypot(1,(far+hamletPathUpper(z+1,zc)-near-hamletPathUpper(z-1,zc))/2)];
  rows.set(z,r);}return r;};
 for(let k=0;k<i.length;k+=3){
  const ids=[i[k],i[k+1],i[k+2]];
  if(ids.every(j=>p[j*3+2]<zc-40)||ids.every(j=>p[j*3+2]>zc+40))continue;
  const v=ids.map(j=>{const x=p[j*3],y=p[j*3+1],z=p[j*3+2],[rx,hi,inner,outer]=row(z),o=x-rx;return [x,y,z,o-lo,hi-o,o-lo-inner,hi-o-outer];});
  if(v.every(a=>a[3]<0)||v.every(a=>a[4]<0))continue;
  let q=clip(v,2,zc-40,1);q=clip(q,2,zc+40,-1);q=clip(q,3);q=clip(q,4);
  if(q.length<3)continue;
  polys.push(q);fan(q,1e-8,()=>base++);
 }
 // Hard added-triangle cap, relative to the original V180 fan. Abort the
 // optional partition once it exceeds the limit rather than retaining a
 // much larger intermediate. First drop courses, then fall back to the
 // exact original fan geometry if even the border alone is over budget.
 const limit=base+BUDGET;
 let courses=true,border=true,paving=pave(polys,zc,courses,limit);
 if(!paving){courses=false;paving=pave(polys,zc,courses,limit);}
 if(!paving){
  border=false;paving=[];
  for(const q of polys)fan(q,1e-8,(a,c,d,a2)=>{
   const zm=(a[2]+c[2]+d[2])/3;
   paving.push([a,c,d,a2,.96+.045*Math.sin(zm*.21+.4)]);
  });
 }
 const elevate=v=>[v[0],v[1]+LIFT,v[2]];
 for(const [a,c,d,a2,shade]of paving){
  b.tri(elevate(a),elevate(c),elevate(d),mult(stone,shade),RELIEF);area+=a2*.5;triangles++;
 }
 if(!triangles)return null;
 return {first,count:b.i.length-start,vertexCount:b.p.length/3-first,triangles,area,lift:LIFT,added:triangles-base,courses,border};
}
