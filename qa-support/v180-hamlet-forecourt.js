// First village's stone pedestrian forecourt, clipped to the actual streamed
// terrain triangles. The existing terrain remains the collision surface.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const lo=11.2,LIFT=.032;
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
// Preserve the host triangle plane during clipping (including z seams and
// winding). A small positive lift is the only vertical geometric change.
export function addHamletForecourt(b,terrain,zc,{roadX,tint,mult}){
 if(!terrain?.p?.length||!terrain?.i?.length)return null;
 const p=terrain.p,i=terrain.i,first=b.p.length/3,start=b.i.length,stone=tint(0xb0a28d),rows=new Map();let area=0,triangles=0;
 const row=z=>{let r=rows.get(z);if(!r){r=[roadX(z),hamletPathUpper(z,zc)];rows.set(z,r);}return r;};
 for(let k=0;k<i.length;k+=3){
  const ids=[i[k],i[k+1],i[k+2]];
  if(ids.every(j=>p[j*3+2]<zc-40)||ids.every(j=>p[j*3+2]>zc+40))continue;
  const v=ids.map(j=>{const x=p[j*3],y=p[j*3+1],z=p[j*3+2],[rx,hi]=row(z),o=x-rx;return [x,y,z,o-lo,hi-o];});
  if(v.every(a=>a[3]<0)||v.every(a=>a[4]<0))continue;
  let q=clip(v,2,zc-40,1);q=clip(q,2,zc+40,-1);q=clip(q,3);q=clip(q,4);
  if(q.length<3)continue;
  for(let j=1;j<q.length-1;j++){
   const a=q[0],c=q[j],d=q[j+1],a2=Math.abs((c[0]-a[0])*(d[2]-a[2])-(c[2]-a[2])*(d[0]-a[0]));if(a2<1e-8)continue;
   const elevate=v=>[v[0],v[1]+LIFT,v[2]],zm=(a[2]+c[2]+d[2])/3,shade=.96+.045*Math.sin(zm*.21+.4);
   b.tri(elevate(a),elevate(c),elevate(d),mult(stone,shade),'xz');area+=a2*.5;triangles++;
  }
 }
 if(!triangles)return null;
 return {first,count:b.i.length-start,vertexCount:b.p.length/3-first,triangles,area,lift:LIFT};
}
