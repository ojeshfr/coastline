// Contact darkening on the player's existing road-aligned quad only.
// No scene capture, ray tracing, shadow-map changes, or extra scene object.
import * as T from './vendor/three.module.js';
import {roadX,roadY} from './road.js';

const finite=(n,f=0)=>Number.isFinite(n)?n:f;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const validWheel=/^wheel-(front|rear)-(left|right)$/;
const tyreRole=/^(rubber|tread|tyre|tire)$/i;
const scratchM=new T.Matrix4(),vec=new T.Vector3();
// Work only up the wheel ancestor chain. Avoid an extra full-car scene
// matrix traversal per frame; renderer does its normal update afterwards.
function relative(node,ancestor,out){
 out.identity();let probe=node;
 while(probe&&probe!==ancestor){if(probe.matrixAutoUpdate)probe.updateMatrix();out.premultiply(probe.matrix);probe=probe.parent;}
 return probe===ancestor;
}
function tyrePoints(wheel,detailed){
 const points=[];
 wheel.traverse(n=>{
  if(!n.isMesh||!n.geometry?.attributes?.position)return;
  if(detailed&&(!tyreRole.test(n.material?.name||'')))return;
  const p=n.geometry.attributes.position;if(!relative(n,wheel,scratchM))return;
  if(p.count>45000)return; // bounded, approved fixtures are far smaller
  for(let i=0;i<p.count;i++){vec.fromBufferAttribute(p,i).applyMatrix4(scratchM);if(Number.isFinite(vec.x+vec.y+vec.z))points.push(vec.x,vec.y,vec.z);}
 });
 return points;
}
export function wheelEnvelope(wheel,detailed){
 const p=tyrePoints(wheel,detailed);if(p.length<24)return null;
 let xlo=Infinity,ylo=Infinity,zlo=Infinity,xhi=-Infinity,yhi=-Infinity,zhi=-Infinity;
 for(let i=0;i<p.length;i+=3){xlo=Math.min(xlo,p[i]);xhi=Math.max(xhi,p[i]);ylo=Math.min(ylo,p[i+1]);yhi=Math.max(yhi,p[i+1]);zlo=Math.min(zlo,p[i+2]);zhi=Math.max(zhi,p[i+2]);}
 const y=(ylo+yhi)*.5,z=(zlo+zhi)*.5,ry=(yhi-ylo)*.5,rz=(zhi-zlo)*.5;
 const r=Math.max(ry,rz);if(!(r>.07&&r<3))return null;
 let bandLo=Infinity,bandHi=-Infinity;
 for(let i=0;i<p.length;i+=3){if(Math.hypot(p[i+1]-y,p[i+2]-z)>=r*.86){bandLo=Math.min(bandLo,p[i]);bandHi=Math.max(bandHi,p[i]);}}
 if(!Number.isFinite(bandLo+bandHi)||bandHi-bandLo<.04){bandLo=xlo;bandHi=xhi;}
 const x=(bandLo+bandHi)*.5,halfW=(bandHi-bandLo)*.5;
 if(!Number.isFinite(x+y+z+ry+rz+halfW)||halfW<.02||halfW>1.8)return null;
 // Sample the exact mesh support envelope once for radial directions and
 // small axle tilt. Deduplicate chosen vertices. Near-feet gap is measured
 // from this reduced real geometry, not assumed ideal wheel radius.
 const inds=new Set();
 for(const tilt of [-.10,0,.10]){
  for(let k=0;k<64;k++){
   const a=k*Math.PI*2/64,dy=Math.cos(a),dz=Math.sin(a);let best=Infinity,index=0;
   for(let i=0;i<p.length;i+=3){const val=tilt*(p[i]-x)+dy*(p[i+1]-y)+dz*(p[i+2]-z);if(val<best){best=val;index=i;}}
   inds.add(index);
  }
 }
 const sample=new Float32Array(inds.size*3);let q=0;for(const i of inds){sample[q++]=p[i];sample[q++]=p[i+1];sample[q++]=p[i+2];}
 return {wheel,x,y,z,ry,rz,halfW,sample};
}
export function gatherWheels(car,detail){
 const arr=[];
 if(detail){detail.traverse(n=>{if(!n.isMesh&&validWheel.test(n.name)&&n.children.length)arr.push(wheelEnvelope(n,true));});}
 else if(Array.isArray(car.userData.wheels)){for(const wheel of car.userData.wheels)arr.push(wheelEnvelope(wheel,false));}
 return arr.length===4&&arr.every(Boolean)?arr:null;
}

// Output remains the existing shadow quad in car-aligned metres.
// The local wheel axis follows actual steering and roll transforms; the
// radial support center derives from the real wheel geometry's envelope.
function contactOnRoad(car,w,q,zeroShift,worldPos,vp,axis,tmp,measurement,info){
 if(!relative(w.wheel,car,tmp))return false;
 const e=tmp.elements;const center=vp.set(w.x,w.y,w.z).applyMatrix4(tmp);
 const ny=e[5]*w.ry,nz=e[9]*w.rz,den=Math.hypot(ny,nz);
 if(!(den>.04&&den<1.3))return false;
 const yFactor=w.ry*ny/den,zFactor=w.rz*nz/den;
 const x=center.x-e[4]*yFactor-e[8]*zFactor,z=center.z-e[6]*yFactor-e[10]*zFactor;
 let min=Infinity,minX=x,minZ=z;const pp=w.sample;
 for(let i=0;i<pp.length;i+=3){const xx=pp[i],yy=pp[i+1],zz=pp[i+2];const h=e[1]*xx+e[5]*yy+e[9]*zz+e[13];if(h<min){min=h;minX=e[0]*xx+e[4]*yy+e[8]*zz+e[12];minZ=e[2]*xx+e[6]*yy+e[10]*zz+e[14];}}
 worldPos.set(minX,min,minZ).applyQuaternion(q).add(car.position);const gap=worldPos.y-roadY(worldPos.z);
 // Road mesh is continuous and independent of lateral x. Fade uncertain
 // projection at the edge or when the tyre leaves/penetrates the road.
 const lateral=Math.abs(worldPos.x-roadX(worldPos.z));
 const strength=(1-smooth(.025,.095,gap))*smooth(-.12,-.035,gap)*(1-smooth(7.12,7.56,lateral));
 const ax=axis.set(e[0],0,e[2]);const axisLen=ax.length();if(!(axisLen>.1&&axisLen<2.5))return false;
 ax.multiplyScalar(1/axisLen);
 // Tread width measured from outer rubber, contact length softly bounded as
 // a plausible compressed radial footprint, not a claim of tyre deflection.
 const halfWidth=clamp(w.halfW*axisLen*1.18+.055,.12,.30);
 const halfLength=clamp(den*.50+.055,.16,.29);
 const px=x-zeroShift.x,pz=z-zeroShift.z;
 if(!Number.isFinite(px+pz+gap+strength+halfLength)||Math.abs(px)>1.5||Math.abs(pz)>2.7)return false;
 measurement.set(px,pz,halfWidth,halfLength);info.set(ax.x,ax.z,strength,gap);return true;
}

export const CONTACT_VERTEX=`
varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
export const CONTACT_FRAGMENT=`
varying vec2 vUv;
uniform vec4 uTyres[4],uAxles[4],uBody;
uniform float uNight,uWet;
void main(){
 // PlaneGeometry is rotated -90° around X: increasing V points toward -Z.
 vec2 p=vec2((vUv.x-.5)*3.6,(.5-vUv.y)*6.4),b=p/max(vec2(.1),uBody.xy);
 // Soft body-ground occlusion, not a cast shadow directed from the sun.
 vec2 a=abs(b);
 // Rounded footprint reaches the bumper overhangs and falls off gently
 // outside the sills. Preserve the separate dense tread contact patches.
 vec2 q=max(a-vec2(.51,.58),0.);
 float broad=exp(-1.24*dot(b,b))*uBody.z;
 float chassis=exp(-dot(q*q,vec2(6.8,8.2)))*.48;
 float under=clamp(broad+chassis,0.,.72);
 float feet=0.;
 for(int i=0;i<4;i++){
  vec4 w=uTyres[i],d=uAxles[i];
  vec2 delta=p-w.xy,edge=vec2(dot(delta,d.xy),dot(delta,vec2(-d.y,d.x)))/max(w.zw,vec2(.06));
  float r=dot(edge,edge);
  // Densest only immediately below tread; one soft fading shoulder around it.
  float core=exp(-r*2.7)*.40;
  float shoulder=exp(-r*.78)*.22;
  feet=max(feet,(core+shoulder)*d.z);
 }
 float edgeFade=1.-smoothstep(.79,1.,max(abs(vUv.x*2.-1.),abs(vUv.y*2.-1.)));
 float alpha=(1.-(1.-under)*(1.-feet))*edgeFade*mix(1.,.91,uNight)*mix(1.,.87,uWet)*uBody.w;
 gl_FragColor=vec4(.009,.013,.022,clamp(alpha,0.,.84));
}`;

export class TyreGrounding {
 constructor(){this.mesh=null;this.base=null;this.material=null;this.car=null;this.detail=null;this.wheels=null;
 this.tmp=new T.Matrix4();this.vp=new T.Vector3();this.world=new T.Vector3();this.axis=new T.Vector3();this.shift=new T.Vector3();this.invQ=new T.Quaternion();}
 _resetCache(){this.car=this.detail=this.wheels=null;}
 _restore(){if(this.mesh&&this.material&&this.mesh.material===this.material)this.mesh.material=this.base;}
 _make(){
  if(this.material)return;
  const vectors=()=>[new T.Vector4(),new T.Vector4(),new T.Vector4(),new T.Vector4()];
  this.material=new T.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,uniforms:{uTyres:{value:vectors()},uAxles:{value:vectors()},uBody:{value:new T.Vector4(1.12,2.94,.34,1)},uNight:{value:0},uWet:{value:0}},vertexShader:CONTACT_VERTEX,fragmentShader:CONTACT_FRAGMENT});
  this.material.name='Player tyre contacts / same projected quad';
 }
 present(mesh,car,state,enabled){
  if(this.mesh!==mesh){this._restore();this.mesh=mesh;this.base=mesh?.material||null;this._resetCache();}
  if(!enabled||!mesh||!car?.isGroup||!car.visible||car.userData?.wheels?.length!==4){this._restore();this._resetCache();return false;}
  const detail=car.children.find(n=>n.visible&&n.userData?.detailVariant)||null;
  if(this.car!==car||detail!==this.detail){this.car=car;this.detail=detail;this.wheels=gatherWheels(car,detail);}
  if(!this.wheels){this._restore();return false;}
  this._make();const u=this.material.uniforms,q=car.quaternion;
  this.invQ.copy(q).invert();this.shift.set(0,.026,0).applyQuaternion(this.invQ);
  let valid=0,grounded=0;
  for(let i=0;i<4;i++){
   const p=u.uTyres.value[i],a=u.uAxles.value[i];if(contactOnRoad(car,this.wheels[i],q,this.shift,this.world,this.vp,this.axis,this.tmp,p,a)){valid++;grounded=Math.max(grounded,a.z);}else {p.set(0,0,.1,.1);a.set(1,0,0,0);}
  }
  if(valid!==4){this._restore();return false;}
  const width=clamp(finite(car.userData.width,1.9),1.65,2.20),length=clamp(finite(car.userData.length,4.6),4,5.1);
  const lateral=Math.abs(car.position.x-roadX(car.position.z));
  u.uBody.value.set(width*.67,length*.60,.35,(1-smooth(7.05,7.7,lateral))*smooth(.02,.80,grounded));
  u.uNight.value=clamp(finite(state?.night),0,1);u.uWet.value=clamp(finite(state?.wetness),0,1);
  mesh.material=this.material;return true;
 }
 dispose(){this._restore();this.material?.dispose();this.material=this.mesh=this.base=null;this._resetCache();}
}
