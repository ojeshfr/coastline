// One solid roof, sampled from the actual geometry builder's 25 stations.
// This is precipitation interception, not ray-traced lighting or dry-road physics.
export const RAIN_ROOF_SECTION_COUNT=25;
const MAX_RISE=20,MIN_RISE=.001,STREAK=1.45;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function createGalleryRainRoof(plan,sections,roofPoint,crossSlope,thickness){
 if(!plan||sections?.length!==RAIN_ROOF_SECTION_COUNT||typeof roofPoint!=='function'||!Number.isFinite(crossSlope+thickness)||thickness<=0)return null;
 const step=sections[1]-sections[0],width=plan.right-plan.left;
 if(!(step>0&&width>0)||sections[0]!==plan.start||sections[24]!==plan.end)return null;
 const samples=new Float32Array(RAIN_ROOF_SECTION_COUNT*2);let minX=Infinity,maxX=-Infinity;
 for(let i=0;i<sections.length;i++){
  const z=sections[i];if(Math.abs(z-plan.start-i*step)>1.e-6)return null;
  // This is the SAME underside-left vertex supplied to the rendered slab.
  const p=roofPoint(plan.left,z,0);
  if(!p||!Number.isFinite(p[0]+p[1]+p[2])||p[2]!==z)return null;
  samples[i*2]=p[0];samples[i*2+1]=p[1];minX=Math.min(minX,samples[i*2]);maxX=Math.max(maxX,samples[i*2]+width);
 }
 return {start:plan.start,end:plan.end,left:plan.left,right:plan.right,width,crossSlope,thickness,step,samples,minX,maxX};
}
export function galleryRainRoofNear(roof,camera,wind){
 if(!roof||roof.samples?.length!==RAIN_ROOF_SECTION_COUNT*2||!camera||!Number.isFinite(camera.x+camera.y+camera.z+roof.start+roof.end+roof.minX+roof.maxX+roof.width+roof.crossSlope+roof.thickness+roof.step))return false;
 if(!(roof.end>roof.start&&roof.width>0&&roof.thickness>0&&roof.step>0))return false;
 const wx=Number.isFinite(wind?.[0])?Math.abs(wind[0]):0,wz=Number.isFinite(wind?.[1])?Math.abs(wind[1]):0;
 // Rain volume half-width 18m, depth 22m; include capped apparent exposure
 // and the maximum physically upwind reach of a 20m reverse trajectory.
 const dx=18+STREAK+.1+MAX_RISE*wx*200/5.5,dz=22+STREAK+.1+MAX_RISE*wz*200/5.5;
 return camera.x>=roof.minX-dx&&camera.x<=roof.maxX+dx&&camera.z>=roof.start-dz&&camera.z<=roof.end+dz;
}
function range(interval,q,d,lo,hi){
 if(Math.abs(d)<1.e-7)return q>=lo&&q<=hi;
 const a=(lo-q)/d,b=(hi-q)/d;
 interval[0]=Math.max(interval[0],Math.min(a,b));interval[1]=Math.min(interval[1],Math.max(a,b));return interval[0]<=interval[1];
}
// CPU reference for the shader, in metres. Parameter is vertical rise,
// physical wind/fall velocity (not the camera-relative display streak).
export function galleryRainIntercept(roof,p,velocity){
 if(!roof||!p||!velocity||!Number.isFinite(p[0]+p[1]+p[2]+velocity[0]+velocity[1]+velocity[2])||velocity[1]>=-.001)return false;
 const sx=-velocity[0]/-velocity[1],sz=-velocity[2]/-velocity[1],zEnd=p[2]+sz*MAX_RISE;
 const zlo=Math.min(p[2],zEnd),zhi=Math.max(p[2],zEnd);
 if(zhi<roof.start||zlo>roof.end)return false;
 const first=clamp(Math.floor((zlo-roof.start)/roof.step),0,23),last=clamp(Math.floor((zhi-roof.start)/roof.step),0,23);
 for(let i=first;i<=last;i++){
  const z0=roof.start+i*roof.step,x0=roof.samples[i*2],y0=roof.samples[i*2+1],gx=(roof.samples[i*2+2]-x0)/roof.step,gy=(roof.samples[i*2+3]-y0)/roof.step;
  const q=p[2]-z0,ox=p[0]-x0-gx*q,od=sx-gx*sz;
  const vertical=p[1]-y0-gy*q-roof.crossSlope*ox,vd=1-gy*sz-roof.crossSlope*od;
  const interval=[MIN_RISE,MAX_RISE];
  if(range(interval,p[2],sz,z0,z0+roof.step)&&range(interval,ox,od,0,roof.width)&&range(interval,vertical,vd,0,roof.thickness))return true;
 }
 return false;
}
export function galleryRainClip(roof,head,trail,velocity){
 if(galleryRainIntercept(roof,head,velocity))return 0;
 const point=t=>head.map((x,i)=>x-t*trail[i]);
 let lo=0,hi=galleryRainIntercept(roof,point(.5),velocity) ? .5 : galleryRainIntercept(roof,point(1),velocity)?1:0;
 if(!hi)return 1;
 for(let i=0;i<4;i++){const mid=(lo+hi)*.5;if(galleryRainIntercept(roof,point(mid),velocity))hi=mid;else lo=mid;}
 return lo;
}
export const GALLERY_RAIN_GLSL=`
uniform vec4 rainRoofBounds; // z start/end, width, thickness
uniform vec2 rainRoofProfile; // cross slope, station step
uniform vec2 rainRoofSections[25]; // actual left underside x,y
bool rainRoofClipRange(inout vec2 interval,float q,float d,float lo,float hi){
 if(abs(d)<1.e-7)return q>=lo&&q<=hi;
 vec2 t=(vec2(lo,hi)-q)/d;
 interval=vec2(max(interval.x,min(t.x,t.y)),min(interval.y,max(t.x,t.y)));
 return interval.x<=interval.y;
}
bool rainRoofIntercept(vec3 p,vec3 velocity){
 float fall=max(.001,-velocity.y);
 vec2 wind=-velocity.xz/fall;
 float zEnd=p.z+20.*wind.y,zlo=min(p.z,zEnd),zhi=max(p.z,zEnd);
 if(zhi<rainRoofBounds.x||zlo>rainRoofBounds.y)return false;
 float stepZ=rainRoofProfile.y;
 int first=int(clamp(floor((zlo-rainRoofBounds.x)/stepZ),0.,23.));
 int last=int(clamp(floor((zhi-rainRoofBounds.x)/stepZ),0.,23.));
 // Usually only one to three exact adjacent sections with the game wind.
 // Each is a convex solid slab: intersection of three affine intervals.
 for(int k=0;k<24;k++){
  int i=first+k;if(i>last)break;
  float z0=rainRoofBounds.x+float(i)*stepZ;
  vec2 a=rainRoofSections[i],g=(rainRoofSections[i+1]-a)/stepZ;
  float q=p.z-z0,ox=p.x-a.x-g.x*q,od=wind.x-g.x*wind.y;
  float vy=p.y-a.y-g.y*q-rainRoofProfile.x*ox,vd=1.-g.y*wind.y-rainRoofProfile.x*od;
  vec2 interval=vec2(.001,20.);
  if(rainRoofClipRange(interval,p.z,wind.y,z0,z0+stepZ)&&
     rainRoofClipRange(interval,ox,od,0.,rainRoofBounds.z)&&
     rainRoofClipRange(interval,vy,vd,0.,rainRoofBounds.w))return true;
 }
 return false;
}
float rainRoofVisibleTrail(vec3 head,vec3 trail,vec3 velocity){
 float hi=0.;
 if(rainRoofIntercept(head-.5*trail,velocity))hi=.5;
 else if(rainRoofIntercept(head-trail,velocity))hi=1.;
 if(hi==0.)return 1.;
 float lo=0.;
 for(int j=0;j<4;j++){
  float t=(lo+hi)*.5;
  if(rainRoofIntercept(head-t*trail,velocity))hi=t;else lo=t;
 }
 return lo;
}
`;
