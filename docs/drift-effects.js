// Coastline • desktop drift and scalable snow feedback, strictly presentation-only.
// Two pooled instanced quads. Physics never reads this module; no per-tick
// geometry/material allocation, no network assets, no score or grip changes.
import * as THREE from './vendor/three.module.js';
import {roadX,roadY,roadPitch,roadRoll} from './road.js';
import {SnowTracks} from './snow-tracks.js';

export const DRIFT_EFFECT_LIMITS=Object.freeze({
  particles:112,marks:640,smokeLife:1.95,markLife:26,markDistance:175,
  roadStation:6,asphaltHalfWidth:7.5,markLift:.013
});
const P=DRIFT_EFFECT_LIMITS.particles,M=DRIFT_EFFECT_LIMITS.marks;
const SNOW_MAX_ACTIVE=68,SNOW_LOW_ACTIVE=18,SNOW_LIFE_MIN=.24,SNOW_LIFE_MAX=.40;
const OPTS=Object.freeze({}), WEATHER=Object.freeze({});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),finite=(v,f=0)=>Number.isFinite(v)?v:f;
const sat=x=>clamp(finite(x),0,1),mix=(a,b,t)=>a+(b-a)*t;
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
function snowIntensity(weather){
  if(!weather)return 0;
  const raw=weather.snow??weather.snowfall;
  return raw===true?1:sat(raw);
}

// The streamed deck has six-metre stations. A mark glued to this exact
// piecewise-linear plane neither sinks into a crest nor floats over a dip.
export function driftRoadSurface(z){
  const s=DRIFT_EFFECT_LIMITS.roadStation,a=Math.floor(z/s)*s;
  return mix(roadY(a),roadY(a+s),(z-a)/s);
}
function deckCentre(z){const s=DRIFT_EFFECT_LIMITS.roadStation,a=Math.floor(z/s)*s;return mix(roadX(a),roadX(a+s),(z-a)/s);}

function quad(){
  const g=new THREE.InstancedBufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,-.5,.5,0,.5,.5,0],3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));
  g.setIndex([0,1,2,2,1,3]);g.instanceCount=0;return g;
}
function attr(g,k,n,count){
  const a=new THREE.InstancedBufferAttribute(new Float32Array(n*count),n);
  a.setUsage(THREE.DynamicDrawUsage);g.setAttribute(k,a);return a;
}
function uniforms(extra){return {...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...extra};}
function effectMesh(g,m,name,order){
  const o=new THREE.Mesh(g,m);o.name=name;o.frustumCulled=false;o.visible=false;
  o.renderOrder=order;o.matrixAutoUpdate=false;o.updateMatrix();o.castShadow=false;return o;
}

// Shared smoke and crushed snow mask. Soft warped fBm silhouette,
// zero at every edge, no external sprites and no costly per-fragment fBm.
function smokeTexture(){
  const n=64,buf=new Uint8Array(n*n*2),hash=(x,y)=>{let v=Math.imul(x+13,374761393)^Math.imul(y+19,668265263);v=Math.imul(v^(v>>>13),1274126177);return ((v^(v>>>16))>>>0)/4294967295;};
  const noise=(x,y)=>{let X=Math.floor(x),Y=Math.floor(y),u=x-X,v=y-Y;u=u*u*(3-2*u);v=v*v*(3-2*v);return mix(mix(hash(X,Y),hash(X+1,Y),u),mix(hash(X,Y+1),hash(X+1,Y+1),u),v);};
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i+.5)/n*2-1,y=(j+.5)/n*2-1,r=Math.hypot(x,y);
    if(r>=.99)continue;
    const f=noise(x*2.8+8,y*2.8+3)*.58+noise(x*6.2+24,y*6.2+18)*.29+noise(x*13-9,y*13+21)*.13;
    const edge=1-sm(.35,.97,r+(f-.5)*.19);
    const density=edge*(.48+.45*f)*(1-sm(.82,.99,r));
    buf[2*(j*n+i)]=Math.round(255*density);
  }
  // The green channel carries a seeded, irregular scattering of ice.
  // Build once. Mipmaps blend subpixel flecks into the powder at distance.
  for(let k=0;k<54;k++){
    const angle=hash(k,123)*Math.PI*2,radius=26*Math.sqrt(hash(k,124));
    const x=32+Math.cos(angle)*radius,y=32+Math.sin(angle)*radius;
    const size=.62+1.36*Math.pow(hash(k,125),2);
    for(let j=Math.floor(y)-2;j<=Math.ceil(y)+2;j++)for(let i=Math.floor(x)-3;i<=Math.ceil(x)+3;i++){
      const u=(i-x)/size,v=(j-y)/size;
      const edge=Math.hypot(u*.86,v*1.25)+.50*(hash(i,j)-.5);
      const alpha=(1-sm(.28,1.18,edge))*(.5+.5*hash(k,126));
      const index=2*(j*n+i)+1;
      buf[index]=Math.max(buf[index],Math.round(255*alpha));
    }
  }
  const tex=new THREE.DataTexture(buf,n,n,THREE.RGFormat,THREE.UnsignedByteType);
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.unpackAlignment=1;tex.needsUpdate=true;return tex;
}

export const MARK_VERTEX=`
attribute vec3 prevA,prevB,nextA,nextB;
attribute vec4 markData;
uniform float fxClock,carZ,wetness;
varying vec2 vUV;
varying vec3 vWorld;
varying float vAlpha;
#include <fog_pars_vertex>
void main(){
 vUV=uv;
 vec3 p=mix(mix(prevA,prevB,uv.x),mix(nextA,nextB,uv.x),uv.y);
 vWorld=p;
 float age=fxClock-markData.x;
 float fade=(1.-smoothstep(14.,26.,age))*(1.-smoothstep(105.,175.,abs(p.z-carZ)));
 vAlpha=mix(markData.y,markData.z,uv.y)*fade*(1.-wetness*.68)*markData.w;
 vec4 mvPosition=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
}
`;
export const MARK_FRAGMENT=`
varying vec2 vUV;
varying vec3 vWorld;
varying float vAlpha;
#include <fog_pars_fragment>
void main(){
 float edge=smoothstep(.015,.19,vUV.x)*(1.-smoothstep(.81,.985,vUV.x));
 // Rubber scrub deposits unevenly across the tread; no repeating decal tiles.
 float grain=.82+.12*sin(vUV.x*27.+vWorld.z*8.5)+.06*sin(vWorld.x*91.+vWorld.z*39.);
 float alpha=vAlpha*edge*grain;
 if(alpha<.008)discard;
 gl_FragColor=vec4(.012,.013,.012,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 #include <fog_fragment>
}
`;
export const PARTICLE_VERTEX=`
attribute vec4 originBirth,velocityLife,particleData;
uniform float fxClock,carZ,daylight,snowFade;
varying float vRoadHeight;
varying vec2 vUV;
varying float vAlpha,vKind,vDay;
#include <fog_pars_vertex>
void main(){
 vUV=uv;vKind=particleData.w;vDay=daylight;
 float age=fxClock-originBirth.w,life=max(.01,velocityLife.w);
 float t=clamp(age/life,0.,1.);
 if(age<0.||age>=life||abs(originBirth.z-carZ)>95.||(vKind>2.5&&snowFade<=.004)){
   vAlpha=0.;gl_Position=vec4(2.,2.,2.,1.);return;
 }
 vec3 p=originBirth.xyz;
 // Inherited tyre/vehicle momentum dissipates, then the coastal breeze and
 // buoyancy spread the plume. Spray and snow powder arc down close to road.
 bool crystal=vKind>3.5;
 float drag=crystal?1.55:vKind>2.5?2.65:1.65;
 float travel=(1.-exp(-drag*age))/drag;
 p.xz+=velocityLife.xz*travel;
 if(crystal)p.y+=velocityLife.y*age-4.905*age*age;
 else if(vKind>2.5)p.y+=max(0.,velocityLife.y*age-2.5*age*age);
 else if(vKind>1.5)p.y+=max(0.,velocityLife.y*age-1.9*age*age);
 else p.y+=velocityLife.y*age+age*age*.08;
 float size=particleData.x*mix(1.,crystal?1.32:vKind>2.5?1.70:vKind>1.5?2.25:3.40,pow(t,vKind>2.5?.65:.70));
 float angle=particleData.y+(crystal?5.2:vKind>2.5?.30:vKind>1.5?.22:.58)*age*(particleData.y>3.?-1.:1.);
 vec2 q=position.xy*size;
 q=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*q;
 vec4 mvPosition=modelViewMatrix*vec4(p,1.);
 float cameraFade=smoothstep(1.2,3.0,-mvPosition.z);
 vAlpha=particleData.z*smoothstep(0.,.040,t)*(1.-smoothstep(vKind>2.5?.10:.15,1.,t))*cameraFade*(vKind>2.5?snowFade:1.);
 vec2 corner=q*(vKind>2.5?vec2(1.10,.86):vec2(1.14,1.));
 vRoadHeight=p.y-originBirth.y+.05+dot(corner,viewMatrix[1].xy);
 mvPosition.xy+=corner;
 gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
}
`;
export const PARTICLE_FRAGMENT=`
uniform sampler2D densityMap;
varying float vRoadHeight;
varying vec2 vUV;
varying float vAlpha,vKind,vDay;
#include <fog_pars_fragment>
void main(){
 vec2 density=texture2D(densityMap,vUV).rg;
 float mist=vKind>2.5?density.r*mix(.50,1.10,density.r):density.r;
 float a=min(1.,(vKind>3.5?density.g:mist)*vAlpha*smoothstep(.01,.115,vRoadHeight));
 if(a<.004)discard;
 // Neutral tyre vapor, pale water mist, warm road-shoulder dust, cool packed snow.
 // These are low-opacity light-scattering billboards, not illuminated solid spheres.
 vec3 rgb=vKind>2.5?vec3(.86,.90,.95):vKind>1.5?vec3(.57,.64,.66):vKind>.5?vec3(.49,.37,.23):vec3(.63,.65,.65);
 rgb*=mix(vKind>3.5?.66:vKind>2.5?.36:.20,1.,vDay);
 gl_FragColor=vec4(rgb,a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 #include <fog_fragment>
}
`;

// Limit expensive geometry inspection to a model swap. Node-local transforms
// are applied only up to the vehicle root, not its potentially stale render
// pose; the fixed physics tick supplies the actual current world pose.
function toCarLocal(v,node,vehicle){
  let p=node;
  while(p&&p!==vehicle){
    if(p.matrixAutoUpdate===false)v.applyMatrix4(p.matrix);
    else v.multiply(p.scale).applyQuaternion(p.quaternion).add(p.position);
    p=p.parent;
  }
  return p===vehicle;
}
function tyreWidth(node,vehicle,temp){
  let lo=Infinity,hi=-Infinity;
  node.traverse(o=>{
    if(!o.isMesh||!o.geometry)return;
    if(o!==node&&o.material?.name&&!/rubber|tread/i.test(o.material.name)&&node.children.length>1)return;
    const g=o.geometry;if(!g.boundingBox)g.computeBoundingBox();
    const b=g.boundingBox;if(!b||b.isEmpty())return;
    // A rear wheel rolls around local X, so projected X width remains stable.
    for(let i=0;i<8;i++){
      temp.set(i&1?b.max.x:b.min.x,i&2?b.max.y:b.min.y,i&4?b.max.z:b.min.z);
      if(toCarLocal(temp,o,vehicle)){lo=Math.min(lo,temp.x);hi=Math.max(hi,temp.x);}
    }
  });
  return clamp(finite(hi-lo,.23),.145,.38);
}
function wheelAnchor(){return {valid:false,edge:false,x:0,z:0,half:0,alpha:0,ax:0,az:0,bx:0,bz:0};}
function tireState(){return {valid:false,x:0,z:0,credit:0,snowValid:false,snowX:0,snowZ:0,snowCredit:0,anchor:wheelAnchor()};}

export class DriftEffects{
  constructor(scene,{quality='high',reducedMotion=false}={}){
    this._scene=scene;this._disposed=false;this._quality=quality;this._reducedMotion=!!reducedMotion;
    this._enabled=quality==='high'&&!reducedMotion;
    const mg=quad(),pg=quad(),tex=smokeTexture();
    this._markAttrs=[attr(mg,'prevA',3,M),attr(mg,'prevB',3,M),attr(mg,'nextA',3,M),attr(mg,'nextB',3,M),attr(mg,'markData',4,M)];
    this._partAttrs=[attr(pg,'originBirth',4,P),attr(pg,'velocityLife',4,P),attr(pg,'particleData',4,P)];
    this._markUniforms=uniforms({fxClock:{value:0},carZ:{value:0},wetness:{value:0}});
    this._partUniforms=uniforms({fxClock:{value:0},carZ:{value:0},daylight:{value:1},snowFade:{value:0},densityMap:{value:tex}});
    const markMat=new THREE.ShaderMaterial({uniforms:this._markUniforms,vertexShader:MARK_VERTEX,fragmentShader:MARK_FRAGMENT,transparent:true,depthWrite:false,depthTest:true,side:THREE.DoubleSide,forceSinglePass:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,fog:true});
    const partMat=new THREE.ShaderMaterial({uniforms:this._partUniforms,vertexShader:PARTICLE_VERTEX,fragmentShader:PARTICLE_FRAGMENT,transparent:true,depthWrite:false,depthTest:true,fog:true});
    this.marks=effectMesh(mg,markMat,'Coastline tyre scrub / ground ribbons',-2);
    this.particles=effectMesh(pg,partMat,'Coastline tyre vapor / dust',4);
    scene.add(this.marks,this.particles);
    this.snowTracks=new SnowTracks(scene,{quality,reducedMotion});
    this._texture=tex;this._wheels=new Float64Array(6);this._tires=[tireState(),tireState()];
    this._vec=new THREE.Vector3();this._q=new THREE.Quaternion();this._euler=new THREE.Euler(0,0,0,'YXZ');
    this._rearNodes=[null,null];this._rearCount=0;
    this._details=null;this._vehicle=null;this._haveWheels=false;
    this._countByKind=new Uint32Array(4);this._mBorn=new Float64Array(M);this._mZ=new Float64Array(M);
    this._pEnd=new Float64Array(P);this._pZ=new Float64Array(P);this._pKind=new Uint8Array(P);
    this.reset();
  }
  _rng(){let x=this._seed|0;x^=x<<13;x^=x>>>17;x^=x<<5;this._seed=x>>>0;return this._seed/4294967296;}
  _snowRng(){let x=this._snowSeed|0;x^=x<<13;x^=x>>>17;x^=x<<5;this._snowSeed=x>>>0;return this._snowSeed/4294967296;}
  _breakTrails(){
    for(let i=0;i<2;i++){const t=this._tires[i];t.valid=false;t.credit=0;t.anchor.valid=false;t.anchor.edge=false;}
  }
  _breakSnowTrails(){
    for(let i=0;i<2;i++){const t=this._tires[i];t.snowValid=false;t.snowCredit=0;}
  }
  _clearPools(){
    this._mNum=0;this._mHead=0;this._pNum=0;this._pHead=0;
    this._lastMark=-Infinity;this._lastParticleEnd=-Infinity;this._lastMarkZ=Infinity;
    this._mDirty=false;this._pDirty=false;this._snowFade=0;
    this.marks.visible=false;this.particles.visible=false;
    this.marks.geometry.instanceCount=0;this.particles.geometry.instanceCount=0;
    this._breakTrails();this._breakSnowTrails();
  }
  reset(){
    if(this._disposed)return;
    this._clearPools();this._clock=0;this._seed=0x9e3779b9;this._snowSeed=0x85ebca6b;
    this._havePose=false;this._prevX=0;this._prevZ=0;this._prevHeading=0;this._prevSpeed=0;
    this._vehicle=null;this._details=null;this._haveWheels=false;
    this._markTotal=0;this._particleTotal=0;this._countByKind.fill(0);this._pKind.fill(0);
    this.snowTracks?.reset();
  }
  _setEnabled(value){
    const on=!!value;if(on===this._enabled)return;
    this._enabled=on;this.reset();
  }
  setQuality(quality,reducedMotion=this._reducedMotion){
    if(quality==='low'&&this._quality==='low'&&reducedMotion&&!this._reducedMotion)this.reset();
    this._quality=quality;this._reducedMotion=!!reducedMotion;this._setEnabled(quality==='high'&&!reducedMotion);
    this.snowTracks?.setQuality(quality,this._reducedMotion);
  }
  _captureWheel(node,i,vehicle){
    const v=this._vec.set(0,0,0);if(!toCarLocal(v,node,vehicle))return false;
    const x=v.x,z=v.z;
    if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)<.31||z<.25||z>2.7)return false;
    const w=tyreWidth(node,vehicle,v),j=i*3;
    this._wheels[j]=x;this._wheels[j+1]=z;this._wheels[j+2]=w;return true;
  }
  _resolveWheels(vehicle){
    if(!vehicle?.children)return false;
    let detail=null;
    for(let i=0;i<vehicle.children.length;i++){const c=vehicle.children[i];if(c.visible&&c.name.startsWith('coastline-detailed-')){detail=c;break;}}
    if(this._vehicle===vehicle&&this._details===detail)return this._haveWheels;
    this._vehicle=vehicle;this._details=detail;this._breakTrails();this._breakSnowTrails();
    this._rearCount=0;this._rearNodes[0]=this._rearNodes[1]=null;
    if(detail){
      detail.traverse(n=>{if(/^wheel-rear-(left|right)$/.test(n.name)&&this._rearCount<2)this._rearNodes[this._rearCount++]=n;});
    }
    let good=this._rearCount===2&&this._captureWheel(this._rearNodes[0],0,vehicle)&&this._captureWheel(this._rearNodes[1],1,vehicle);
    if(!good){
      const w=vehicle.userData?.wheels;
      good=!!(w?.length===4&&this._captureWheel(w[2],0,vehicle)&&this._captureWheel(w[3],1,vehicle));
    }
    if(good){
      // Stable left/right state, independent of source GLTF nose direction.
      if(this._wheels[0]>this._wheels[3])for(let i=0;i<3;i++){const v=this._wheels[i];this._wheels[i]=this._wheels[3+i];this._wheels[3+i]=v;}
      good=this._wheels[0]<-.25&&this._wheels[3]>.25;
    }
    this._haveWheels=good;return good;
  }
  _corner(a,i,x,z){
    const centre=deckCentre(z),lim=DRIFT_EFFECT_LIMITS.asphaltHalfWidth-.012;
    a.setXYZ(i,clamp(x,centre-lim,centre+lim),driftRoadSurface(z)+DRIFT_EFFECT_LIMITS.markLift,z);
  }
  _mark(ax,az,bx,bz,cx,cz,dx,dz,a,b){
    const i=this._mHead;this._mHead=(i+1)%M;this._mNum=Math.min(M,this._mNum+1);
    const p=this._markAttrs;
    this._corner(p[0],i,ax,az);this._corner(p[1],i,bx,bz);
    this._corner(p[2],i,cx,cz);this._corner(p[3],i,dx,dz);
    p[4].setXYZW(i,this._clock,a,b,.88+.12*this._rng());
    this._mBorn[i]=this._clock;this._mZ[i]=(cz+dz)*.5;
    this._mDirty=true;this._lastMark=this._clock;this._lastMarkZ=this._mZ[i];this._markTotal++;
  }
  _trace(t,x,z,half,alpha){
    const a=t.anchor;
    if(alpha<.065||Math.abs(x-deckCentre(z))>7.46){a.valid=false;a.edge=false;return;}
    if(!a.valid){a.valid=true;a.x=x;a.z=z;a.half=half;a.alpha=alpha;a.edge=false;return;}
    const ux=x-a.x,uz=z-a.z,d=Math.hypot(ux,uz);
    if(d<.46)return;
    if(d>11){a.valid=false;a.edge=false;return;} // never bridge a cut/teleport
    const nx=-uz/d,nz=ux/d,steps=Math.ceil(d/1.35),ox=a.x,oz=a.z,oh=a.half,oa=a.alpha;
    if(!a.edge){a.ax=ox+nx*oh;a.az=oz+nz*oh;a.bx=ox-nx*oh;a.bz=oz-nz*oh;a.edge=true;}
    for(let k=1;k<=steps;k++){
      const f=k/steps,xx=mix(ox,x,f),zz=mix(oz,z,f),hh=mix(oh,half,f),opacity=mix(oa,alpha,f);
      const cx=xx+nx*hh,cz=zz+nz*hh,dx=xx-nx*hh,dz=zz-nz*hh;
      this._mark(a.ax,a.az,a.bx,a.bz,cx,cz,dx,dz,a.alpha,opacity);
      a.ax=cx;a.az=cz;a.bx=dx;a.bz=dz;a.alpha=opacity;
    }
    a.x=x;a.z=z;a.half=half;
  }
  _particle(x,z,strength,shoulder,wet,vx,vz,windX,windZ,side){
    const i=this._pHead;this._pHead=(i+1)%P;this._pNum=Math.min(P,this._pNum+1);
    const spray=this._rng()<sm(.26,.73,wet),dust=!spray&&this._rng()<shoulder*(1-wet);
    const kind=spray?2:dust?1:0,r=this._rng(),r2=this._rng(),life=spray?mix(.42,.78,r):dust?mix(.85,1.48,r):mix(1.15,DRIFT_EFFECT_LIMITS.smokeLife,r);
    const speedFactor=spray?.23:.13;
    const wx=vx*speedFactor+windX*.85+(r2-.5)*.72+side*.27;
    const wz=vz*speedFactor+windZ*.85+(this._rng()-.5)*.74;
    const vy=spray?mix(.55,1.2,r2):dust?mix(.21,.55,r2):mix(.50,.90,r2);
    const size=spray?mix(.25,.45,r):dust?mix(.38,.62,r):mix(.43,.73,r);
    // The soft mask peaks below one. Overlap yields a readable plume
    // without opaque white billboard blobs or arbitrary burnout spam.
    const opacity=(spray?.19:dust?.24:.30)*(.32+.68*Math.sqrt(strength))*(spray?1:1-wet*.52);
    const off=Math.abs(x-deckCentre(z)),y=driftRoadSurface(z)+(off>7.5?-.045:.04);
    this._partAttrs[0].setXYZW(i,x,y+.08,z,this._clock);
    this._partAttrs[1].setXYZW(i,wx,vy,wz,life);
    this._partAttrs[2].setXYZW(i,size,this._rng()*Math.PI*2,opacity,kind);
    this._pKind[i]=kind;this._pEnd[i]=this._clock+life;this._pZ[i]=z;this._lastParticleEnd=Math.max(this._lastParticleEnd,this._pEnd[i]);
    this._pDirty=true;this._particleTotal++;this._countByKind[kind]++;
  }
  _activeSnowCount(){
    let n=0;
    for(let i=0;i<this._pNum;i++)if(this._pKind[i]===3&&this._pEnd[i]>this._clock)n++;
    return n;
  }
  _allocSnowSlot(){
    const slots=this._quality==='low'?SNOW_LOW_ACTIVE:P;
    if(this._pNum<slots){const i=this._pHead;this._pHead=(i+1)%slots;this._pNum++;return i;}
    for(let k=0;k<slots;k++){
      const i=(this._pHead+k)%slots;
      if(this._pEnd[i]<=this._clock){this._pHead=(i+1)%slots;return i;}
    }
    return -1;
  }
  _expireSnow(){
    if(!this._pNum)return;
    let maxEnd=-Infinity;
    for(let i=0;i<this._pNum;i++){
      if(this._pKind[i]===3){this._pEnd[i]=this._clock;this._partAttrs[0].setW(i,this._clock-2);this._pDirty=true;}
      else if(this._pEnd[i]>maxEnd)maxEnd=this._pEnd[i];
    }
    this._lastParticleEnd=maxEnd;
    if(this._clock>=this._lastParticleEnd){this._pNum=this._pHead=0;this._lastParticleEnd=-Infinity;}
  }
  _snowParticle(x,z,strength,vx,vz,windX,windZ,heading,side,crystal=false){
    const surface=driftRoadSurface(z);
    if(!Number.isFinite(surface))return false;
    const i=this._allocSnowSlot();
    if(i<0)return false;
    const r=this._snowRng(),r2=this._snowRng(),r3=this._snowRng();
    const rightX=Math.cos(heading),rightZ=-Math.sin(heading);
    // Snow is pushed in the direction of lateral tire travel. Both
    // wheels carry this component, even when crossing the car's centre.
    const shear=clamp(vx*rightX+vz*rightZ,-11,11);
    const compact=this._quality==='low';
    const speedFactor=crystal?(compact?.28:.16):.10;
    const split=side*(.45+.8*r2+strength*(crystal?1.2+2.6*r:2.05));
    const out=split+shear*(crystal?.34:.17);
    const wx=vx*speedFactor+windX*.42+rightX*out+(r2-.5)*.46;
    const wz=vz*speedFactor+windZ*.42+rightZ*out+(r3-.5)*.46;
    const vy=crystal?.78+r3*.72+strength*(.65+1.4*r2):mix(.50,.98,r2)+2.05*strength;
    const life=crystal?Math.min(.52,vy/4.905):mix(SNOW_LIFE_MIN,SNOW_LIFE_MAX,r);
    // Fewer contacts and a smaller render buffer at Low. Spread each
    // emission over a wider fan to keep the grains visible after filtering.
    const size=crystal?(.18+.16*r+.15*strength)*(compact?1.65:1):
      (mix(.17,.34,r)+.43*strength)*(compact?1.46:1);
    const opacity=crystal?(.66+.32*r2)*(compact?1.85:1):(compact?.81:.56)*(.30+.70*Math.sqrt(strength));
    const off=Math.abs(x-deckCentre(z)),y=surface+(off>7.5?-.025:.025);
    this._partAttrs[0].setXYZW(i,x,y+.03,z,this._clock);
    this._partAttrs[1].setXYZW(i,wx,vy,wz,life);
    this._partAttrs[2].setXYZW(i,size,this._snowRng()*Math.PI*2,opacity,crystal?4:3);
    this._pKind[i]=3;this._pEnd[i]=this._clock+life;this._pZ[i]=z;
    this._lastParticleEnd=Math.max(this._lastParticleEnd,this._pEnd[i]);
    this._pDirty=true;this._particleTotal++;this._countByKind[3]++;
    return true;
  }
  /** Call on each fixed physics step after collisions. No mutation of sim,
   * vehicle transform, or any car/score/traffic state. impact breaks emission
   * only; use reset() for explicit game reset/vehicle/steering mode cuts. */
  step(sim,vehicle,dt,weather=WEATHER,impact=false){
    const light=this._quality==='low'&&!this._reducedMotion;
    if(this._disposed||(!this._enabled&&!light))return;
    if(light&&!this._pNum&&snowIntensity(weather)<=.02)return;
    const h=clamp(finite(dt),0,.1);
    if(h<=0||!Number.isFinite(sim?.x)||!Number.isFinite(sim?.z)||!Number.isFinite(sim?.heading)){
      this._breakTrails();this._breakSnowTrails();
      this.snowTracks?.step(sim,vehicle,dt,weather,impact,null);
      return;
    }
    const x=sim.x,z=sim.z,heading=sim.heading,rawSpeed=finite(sim.speed),v=Math.max(0,rawSpeed);
    if(this._havePose&&(Math.hypot(x-this._prevX,z-this._prevZ)>Math.max(2.5,Math.max(v,this._prevSpeed)*h+1.15)||Math.abs(wrap(heading-this._prevHeading))>.8||vehicle!==this._vehicle&&this._vehicle!==null))this.reset();
    const movedFwd=!this._havePose||(x-this._prevX)*-Math.sin(heading)+(z-this._prevZ)*-Math.cos(heading)>=-.02;
    this._clock+=h;this._havePose=true;this._prevX=x;this._prevZ=z;this._prevHeading=heading;this._prevSpeed=v;
    if(this._pNum&&this._clock>=this._lastParticleEnd){this._pNum=this._pHead=0;this._lastParticleEnd=-Infinity;}
    if(this._mNum&&(this._clock-this._lastMark>=DRIFT_EFFECT_LIMITS.markLife||Math.abs(z-this._lastMarkZ)>DRIFT_EFFECT_LIMITS.markDistance)){this._mNum=this._mHead=0;this._lastMark=-Infinity;this._lastMarkZ=Infinity;}
    if(!this._pNum&&!this._mNum&&this._clock>1024)this._clock=0;
    const snow=snowIntensity(weather),rain=sat(weather?.rain),snowWeather=snow>.02&&!(rain>.25&&snow<.15);
    if(snowWeather)this._snowFade=1;
    else if(this._snowFade>0){
      this._snowFade=Math.max(0,this._snowFade-h*6.5);
      if(this._snowFade<=0)this._expireSnow();
    }
    const validWheels=!impact&&this._resolveWheels(vehicle);
    this.snowTracks?.step(sim,vehicle,dt,weather,impact,validWheels?this._wheels:null);
    if(!validWheels){this._breakTrails();this._breakSnowTrails();return;}
    const beta=Math.abs(finite(sim.slipAngle)),rearSlip=Math.abs(finite(sim.rearSlip));
    let driftStrength=0;
    if((sim.driftActive||sim.freeRoam||sim._directSlip)&&sim.drifting&&v>6&&beta>.105&&rearSlip>.10){
      // Slip AND real rear saturation drive drift effects. No gas/steer
      // threshold alone can create drifting visuals in a straight line.
      const slip=Math.max(sm(.105,.37,beta)*.88,sm(.10,.40,rearSlip)),
            rear=1-sat(sim.rearGrip),power=sat(sim.powerSlip);
      driftStrength=clamp(slip*(.34+.51*rear+.15*power)*sm(6,13,v),0,1);
    }
    const doDrift=!light&&driftStrength>=.055&&snow<.25;
    if(!doDrift)this._breakTrails();
    const travel=finite(sim.velocityHeading,heading);
    const forwardTravel=!Number.isFinite(sim.velocityHeading)||Math.cos(wrap(travel-heading))>.2;
    const reversing=rawSpeed<=0||!!sim.reverse||!!sim.reversing||finite(sim.gear,1)<0||!forwardTravel||!movedFwd;
    const doSnow=snowWeather&&!reversing&&v>2.5;
    if(!doSnow)this._breakSnowTrails();
    if(!doDrift&&!doSnow)return;
    const pitch=roadPitch(z,heading),roll=roadRoll(z,heading);
    if(!Number.isFinite(pitch)||!Number.isFinite(roll)){this._breakTrails();this._breakSnowTrails();return;}
    const wet=Math.max(sat(weather.wetness),rain*.84);
    const vx=-Math.sin(travel)*v,vz=-Math.cos(travel)*v,windX=clamp(finite(weather.wind?.[0])*52,-2,2),windZ=clamp(finite(weather.wind?.[1])*52,-2,2);
    this._q.setFromEuler(this._euler.set(pitch,heading,roll,'YXZ'));
    const snowScale=doSnow?mix(.28,1,Math.sqrt(snow))*sm(.02,.14,snow)*sm(2.5,22,v):0;
    const tireSlip=clamp(Math.max(beta/.25,rearSlip/.25),0,1);
    let activeSnow=doSnow?this._activeSnowCount():0;
    for(let i=0;i<2;i++){
      const k=i*3,t=this._tires[i],localX=this._wheels[k],localZ=this._wheels[k+1],width=this._wheels[k+2];
      const contact=this._vec.set(localX,0,localZ).applyQuaternion(this._q);
      const cx=x+contact.x,cz=z+contact.z;
      const centre=Number.isFinite(cx)&&Number.isFinite(cz)?deckCentre(cz):NaN;
      const off=Number.isFinite(centre)?Math.abs(cx-centre):Infinity;
      if(off>8.32){
        t.valid=false;t.anchor.valid=false;t.credit=0;
        t.snowValid=false;t.snowCredit=0;
        continue;
      }
      const shoulder=sm(6.86,7.35,off);
      if(doDrift){
        const markAlpha=.48*driftStrength*Math.pow(1-wet,1.42)*(1-shoulder*.72);
        // Project actual tread width and a short contact patch into the
        // lateral cross-section of the sliding tyre's true wheel path.
        const angle=clamp(rearSlip,0,1.2),half=clamp((width*Math.cos(angle)+.18*Math.sin(angle))*.5,.075,.20);
        this._trace(t,cx,cz,half,markAlpha);
        const rate=(7+18*driftStrength)*(.65+.35*sm(6,16,v))*(1-wet*.26)*(1+.18*shoulder*(1-wet));
        if(!t.valid){t.x=cx;t.z=cz;t.credit=.56;t.valid=true;}
        const added=rate*h;t.credit+=added;
        while(t.credit>=1){
          t.credit-=1;const f=clamp(1-t.credit/Math.max(added,.0001),0,1);
          this._particle(mix(t.x,cx,f),mix(t.z,cz,f),driftStrength,shoulder,wet,vx,vz,windX,windZ,Math.sign(localX));
        }
        t.x=cx;t.z=cz;
      }
      if(doSnow){
        const snowStrength=Number.isFinite(sim.snowSpray)?
          clamp(sim.snowSpray+.24*snowScale*shoulder,0,1):
          clamp(snowScale*(.42+.32*shoulder+.68*tireSlip),0,1);
        if(snowStrength<.025){t.snowValid=false;t.snowCredit=0;continue;}
        const snowRate=light?mix(6,14,snowStrength):mix(9,31,snowStrength);
        if(!t.snowValid){t.snowX=cx;t.snowZ=cz;t.snowCredit=.5;t.snowValid=true;}
        const added=snowRate*h;t.snowCredit+=added;
        while(t.snowCredit>=1){
          const budget=light?SNOW_LOW_ACTIVE:SNOW_MAX_ACTIVE;
          if(activeSnow>=budget){t.snowCredit=Math.min(t.snowCredit,.99);break;}
          t.snowCredit-=1;const f=clamp(1-t.snowCredit/Math.max(added,.0001),0,1);
          const px=mix(t.snowX,cx,f),pz=mix(t.snowZ,cz,f);
          // Reuse the powder pool. Keep all fragments at the swept
          // contact point and let momentum separate them in flight.
          const grains=light?1:snowStrength>.58?3:2;
          for(let j=0;j<=grains&&activeSnow<budget;j++){
            if(!this._snowParticle(px,pz,snowStrength,vx,vz,windX,windZ,heading,Math.sign(localX),j>0))break;
            activeSnow++;
          }
        }
        t.snowX=cx;t.snowZ=cz;
      }
    }
  }
  /** Render once per frame (after all fixed steps). Low draws only snow.
   * Reduced motion disables both pools. Pause/garage may hide without advancing time.
   * Cockpit never receives rear-tire billboards in the forward windshield. */
  present(options=OPTS){
    if(this._disposed)return;
    const quality=options.quality??this._quality,reduced=options.reducedMotion??this._reducedMotion;
    this.setQuality(quality,reduced);
    const weather=options.weather??WEATHER,show=(this._enabled||quality==='low'&&!reduced)&&options.enabled!==false&&!options.garage;
    const wet=sat(weather.wetness),day=sat(finite(weather.day,1));
    this._markUniforms.fxClock.value=this._partUniforms.fxClock.value=this._clock;
    this._markUniforms.carZ.value=this._partUniforms.carZ.value=this._prevZ;
    this._markUniforms.wetness.value=wet;this._partUniforms.daylight.value=day;
    this._partUniforms.snowFade.value=this._snowFade;
    this.marks.visible=show&&this._mNum>0;
    this.particles.visible=show&&!options.cockpit&&this._pNum>0;
    this.marks.geometry.instanceCount=this.marks.visible?this._mNum:0;
    this.particles.geometry.instanceCount=this.particles.visible?this._pNum:0;
    if(this.marks.visible&&this._mDirty){for(const a of this._markAttrs)a.needsUpdate=true;this._mDirty=false;}
    if(this.particles.visible&&this._pDirty){for(const a of this._partAttrs)a.needsUpdate=true;this._pDirty=false;}
    this.snowTracks?.present(options);
  }
  /** Optional QA/debug only. Allocates one small report, never called per tick. */
  stats(){
    let marks=0,particles=0,snowActive=0;
    for(let i=0;i<this._mNum;i++)if(this._clock-this._mBorn[i]<DRIFT_EFFECT_LIMITS.markLife&&Math.abs(this._prevZ-this._mZ[i])<DRIFT_EFFECT_LIMITS.markDistance)marks++;
    for(let i=0;i<this._pNum;i++)if(this._pEnd[i]>this._clock&&Math.abs(this._prevZ-this._pZ[i])<95){
      particles++;
      if(this._pKind[i]===3)snowActive++;
    }
    return {clock:this._clock,marks,particles,markSlots:this._mNum,particleSlots:this._pNum,markTotal:this._markTotal,particleTotal:this._particleTotal,smoke:this._countByKind[0],dust:this._countByKind[1],spray:this._countByKind[2],snow:this._countByKind[3],snowActive,wheelContacts:this._haveWheels?Array.from(this._wheels):null,drawCalls:Number(this.marks.visible)+Number(this.particles.visible),enabled:this._enabled};
  }
  snowTrackStats(){
    return this.snowTracks?this.snowTracks.stats():null;
  }
  dispose(){
    if(this._disposed)return;this.reset();this._disposed=true;
    this.marks.removeFromParent();this.particles.removeFromParent();
    this.marks.geometry.dispose();this.particles.geometry.dispose();
    this.marks.material.dispose();this.particles.material.dispose();this._texture.dispose();
    this.snowTracks?.dispose();
    this._vehicle=this._details=null;
  }
}
