// Coastline V275 • presentation-only compacted snow tire grooves (High quality only).
// One bounded instanced ribbon mesh, independently owned attributes and clock,
// zero per-tick allocations or PRNG, and no mutation of simulation or legacy FX state.
import * as THREE from './vendor/three.module.js';
import {roadX,roadY,roadPitch,roadRoll} from './road.js';
import {driftRoadSurface,DRIFT_EFFECT_LIMITS} from './drift-effects.js';

export const SNOW_TRACK_LIMITS=Object.freeze({
  segments:480,
  life:45,
  fadeStart:24,
  distance:160,
  fadeDistance:100,
  spacing:0.75,
  maxStep:10,
  lift:0.010,
  minSpeed:2.5,
  edgeMargin:0.04,
  cornerMargin:0.012
});

const SEGMENTS=SNOW_TRACK_LIMITS.segments;
const OPTS=Object.freeze({}),WEATHER=Object.freeze({});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),finite=(v,f=0)=>Number.isFinite(v)?v:f;
const sat=x=>clamp(finite(x),0,1),mix=(a,b,t)=>a+(b-a)*t;
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

function snowIntensity(weather){
  if(!weather)return 0;
  const raw=weather.snow??weather.snowfall;
  return raw===true?1:sat(raw);
}
function isSnowWeather(weather){
  const snow=snowIntensity(weather),rain=sat(weather?.rain);
  return snow>.02&&!(rain>.25&&snow<.15);
}
function deckCentre(z){
  const s=DRIFT_EFFECT_LIMITS.roadStation,a=Math.floor(z/s)*s;
  return mix(roadX(a),roadX(a+s),(z-a)/s);
}

function ribbonQuad(){
  const g=new THREE.InstancedBufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,-.5,.5,0,.5,.5,0],3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));
  g.setIndex([0,1,2,2,1,3]);
  g.instanceCount=0;
  return g;
}
function dynamicAttr(g,name,size,count){
  const a=new THREE.InstancedBufferAttribute(new Float32Array(size*count),size);
  a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute(name,a);
  return a;
}
function trailState(){
  return {valid:false,hasEdge:false,x:0,z:0,half:0,alpha:0,ax:0,az:0,bx:0,bz:0};
}

export const SNOW_TRACK_VERTEX=`
attribute vec3 prevA,prevB,nextA,nextB;
attribute vec4 trackData;
uniform float fxClock,carZ,daylight,snowOpacity;
varying vec2 vUV;
varying vec3 vWorld;
varying float vAlpha,vVar,vDay,vPitch;
#include <fog_pars_vertex>
void main(){
  vUV=uv;
  // Integer tread repeats meet at the segment edges during turns.
  float metres=.5*length((nextA+nextB-prevA-prevB).xz);
  vPitch=uv.y*max(1.,floor(metres*11.+.5));
  vDay=daylight;
  vVar=trackData.w;
  vec3 p=mix(mix(prevA,prevB,uv.x),mix(nextA,nextB,uv.x),uv.y);
  vWorld=p;
  float age=fxClock-trackData.x;
  if(age<0.0||age>=${SNOW_TRACK_LIMITS.life.toFixed(1)}||abs(p.z-carZ)>${SNOW_TRACK_LIMITS.distance.toFixed(1)}){
    vAlpha=0.0;
    gl_Position=vec4(2.0,2.0,2.0,1.0);
    return;
  }
  float timeFade=1.0-smoothstep(${SNOW_TRACK_LIMITS.fadeStart.toFixed(1)},${SNOW_TRACK_LIMITS.life.toFixed(1)},age);
  float distFade=1.0-smoothstep(${SNOW_TRACK_LIMITS.fadeDistance.toFixed(1)},${SNOW_TRACK_LIMITS.distance.toFixed(1)},abs(p.z-carZ));
  vAlpha=mix(trackData.y,trackData.z,uv.y)*timeFade*distFade*snowOpacity;
  vec4 mvPosition=modelViewMatrix*vec4(p,1.0);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}
`;

export const SNOW_TRACK_FRAGMENT=`
varying vec2 vUV;
varying vec3 vWorld;
varying float vAlpha,vVar,vDay,vPitch;
#include <fog_pars_fragment>
void main(){
  float outer=smoothstep(0.0,0.24,vUV.x)*(1.0-smoothstep(0.76,1.0,vUV.x));
  float cx=(vUV.x-0.5)*2.0;
  float centerCompaction=1.0-cx*cx;
  float groove=0.72+0.28*centerCompaction;
  float variation=0.93+0.04*sin(vWorld.z*1.85+vWorld.x*2.3)+0.03*cos(vUV.x*9.42+vWorld.z*4.1);
  // Stagger the two sides and fade the tread before it becomes subpixel.
  float tread=vPitch-.66*abs(cx)-.16*smoothstep(-.12,.12,cx);
  float detail=1.-smoothstep(.19,.51,max(fwidth(tread),fwidth(cx)*3.));
  float ribs=1.-smoothstep(.035,.106,abs(abs(cx)-.39));
  float blocks=smoothstep(.20,.49,abs(fract(tread)-.5));
  float bite=detail*max(ribs,blocks*.86);
  float alpha=vAlpha*outer*groove*variation*(1.21-.68*bite);
  if(alpha<0.006)discard;
  vec3 grooveRim=vec3(0.125,0.150,0.192);
  vec3 grooveDeep=vec3(0.075,0.098,0.135);
  vec3 rgb=mix(grooveRim,grooveDeep,centerCompaction)*mix(0.92,1.08,vVar)*mix(0.22,1.0,vDay);
  rgb*=.80+.80*bite;
  gl_FragColor=vec4(rgb,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export class SnowTracks{
  constructor(scene,{quality='high',reducedMotion=false}={}){
    this._scene=scene;
    this._disposed=false;
    this._quality=quality;
    this._reducedMotion=!!reducedMotion;
    this._enabled=quality==='high'&&!reducedMotion;
    const g=ribbonQuad();
    this._attrs=[
      dynamicAttr(g,'prevA',3,SEGMENTS),
      dynamicAttr(g,'prevB',3,SEGMENTS),
      dynamicAttr(g,'nextA',3,SEGMENTS),
      dynamicAttr(g,'nextB',3,SEGMENTS),
      dynamicAttr(g,'trackData',4,SEGMENTS)
    ];
    this._uniforms={
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      fxClock:{value:0},
      carZ:{value:0},
      daylight:{value:1},
      snowOpacity:{value:1}
    };
    const mat=new THREE.ShaderMaterial({
      uniforms:this._uniforms,
      vertexShader:SNOW_TRACK_VERTEX,
      fragmentShader:SNOW_TRACK_FRAGMENT,
      transparent:true,
      depthWrite:false,
      depthTest:true,
      side:THREE.DoubleSide,
      forceSinglePass:true,
      polygonOffset:true,
      polygonOffsetFactor:-1,
      polygonOffsetUnits:-1,
      fog:true
    });
    this.mesh=new THREE.Mesh(g,mat);
    this.mesh.name='Coastline compacted snow tracks';
    this.mesh.frustumCulled=false;
    this.mesh.visible=false;
    this.mesh.renderOrder=-3;
    this.mesh.matrixAutoUpdate=false;
    this.mesh.updateMatrix();
    this.mesh.castShadow=false;
    scene.add(this.mesh);

    this._trails=[trailState(),trailState()];
    this._vec=new THREE.Vector3();
    this._q=new THREE.Quaternion();
    this._euler=new THREE.Euler(0,0,0,'YXZ');
    this._lastWheels=new Float64Array(6);
    this._born=new Float64Array(SEGMENTS);
    this._z=new Float64Array(SEGMENTS);
    this.reset();
  }

  _breakTrails(){
    for(let i=0;i<2;i++){
      const t=this._trails[i];
      t.valid=false;t.hasEdge=false;
    }
  }

  _clearPool(){
    this._num=0;
    this._head=0;
    this._lastBorn=-Infinity;
    this._lastZ=Infinity;
    this._dirty=false;
    this.mesh.visible=false;
    this.mesh.geometry.instanceCount=0;
    this._breakTrails();
  }

  reset(){
    if(this._disposed)return;
    this._clearPool();
    this._clock=0;
    this._havePose=false;
    this._prevX=0;
    this._prevZ=0;
    this._prevHeading=0;
    this._prevSpeed=0;
    this._vehicle=null;
    this._hadWheels=false;
    this._snowActive=false;
    this._snowOpacity=0;
    this._total=0;
  }

  setQuality(quality,reducedMotion=this._reducedMotion){
    this._quality=quality;
    this._reducedMotion=!!reducedMotion;
    const on=quality==='high'&&!this._reducedMotion;
    if(on===this._enabled)return;
    this._enabled=on;
    this.reset();
  }

  _corner(attr,index,x,z){
    const centre=deckCentre(z);
    const lim=DRIFT_EFFECT_LIMITS.asphaltHalfWidth-SNOW_TRACK_LIMITS.cornerMargin;
    const y=driftRoadSurface(z)+SNOW_TRACK_LIMITS.lift;
    attr.setXYZ(index,clamp(x,centre-lim,centre+lim),y,z);
  }

  _emit(ax,az,bx,bz,cx,cz,dx,dz,alphaA,alphaB,wheelIdx){
    const i=this._head;
    this._head=(i+1)%SEGMENTS;
    this._num=Math.min(SEGMENTS,this._num+1);
    const p=this._attrs;
    this._corner(p[0],i,ax,az);
    this._corner(p[1],i,bx,bz);
    this._corner(p[2],i,cx,cz);
    this._corner(p[3],i,dx,dz);
    const toneVar=.5+.5*Math.sin(cz*.37+wheelIdx*1.7);
    p[4].setXYZW(i,this._clock,alphaA,alphaB,toneVar);
    this._born[i]=this._clock;
    this._z[i]=(cz+dz)*.5;
    this._dirty=true;
    this._lastBorn=this._clock;
    this._lastZ=this._z[i];
    this._total++;
  }

  _trace(t,cx,cz,half,alpha,wheelIdx){
    const deckLim=DRIFT_EFFECT_LIMITS.asphaltHalfWidth-SNOW_TRACK_LIMITS.edgeMargin;
    const centre=deckCentre(cz);
    if(!Number.isFinite(centre)||alpha<.04||Math.abs(cx-centre)>deckLim){
      t.valid=false;t.hasEdge=false;return;
    }
    if(!t.valid){
      t.valid=true;t.hasEdge=false;
      t.x=cx;t.z=cz;t.half=half;t.alpha=alpha;
      return;
    }
    const ux=cx-t.x,uz=cz-t.z,d=Math.hypot(ux,uz);
    if(d<SNOW_TRACK_LIMITS.spacing)return;
    if(d>SNOW_TRACK_LIMITS.maxStep){
      t.valid=true;t.hasEdge=false;
      t.x=cx;t.z=cz;t.half=half;t.alpha=alpha;
      return;
    }
    const tx=ux/d,tz=uz/d,nx=-tz,nz=tx;
    if(!t.hasEdge){
      t.ax=t.x+nx*t.half;t.az=t.z+nz*t.half;
      t.bx=t.x-nx*t.half;t.bz=t.z-nz*t.half;
      t.hasEdge=true;
    }else{
      const ex=t.ax-t.bx,ez=t.az-t.bz,elen=Math.hypot(ex,ez);
      if(elen<1e-4||(ex*nx+ez*nz)/elen<.35){
        t.hasEdge=false;
        t.x=cx;t.z=cz;t.half=half;t.alpha=alpha;
        return;
      }
    }
    const steps=Math.max(1,Math.round(d/SNOW_TRACK_LIMITS.spacing));
    const ox=t.x,oz=t.z,oh=t.half,oa=t.alpha;
    const cornerLim=DRIFT_EFFECT_LIMITS.asphaltHalfWidth-SNOW_TRACK_LIMITS.cornerMargin;
    for(let k=1;k<=steps;k++){
      const f=k/steps,xx=mix(ox,cx,f),zz=mix(oz,cz,f),hh=mix(oh,half,f),op=mix(oa,alpha,f);
      const c1x=xx+nx*hh,c1z=zz+nz*hh,c2x=xx-nx*hh,c2z=zz-nz*hh;
      const fwdA=(c1x-t.ax)*tx+(c1z-t.az)*tz;
      const fwdB=(c2x-t.bx)*tx+(c2z-t.bz)*tz;
      const centre1=deckCentre(c1z),centre2=deckCentre(c2z);
      const span=Math.abs(clamp(c1x,centre1-cornerLim,centre1+cornerLim)-clamp(c2x,centre2-cornerLim,centre2+cornerLim));
      if(fwdA<=.01||fwdB<=.01||span<.02){
        t.ax=c1x;t.az=c1z;t.bx=c2x;t.bz=c2z;t.alpha=op;
        continue;
      }
      this._emit(t.ax,t.az,t.bx,t.bz,c1x,c1z,c2x,c2z,t.alpha,op,wheelIdx);
      t.ax=c1x;t.az=c1z;t.bx=c2x;t.bz=c2z;t.alpha=op;
    }
    t.x=cx;t.z=cz;t.half=half;
  }

  _syncWheelsChanged(wheels){
    if(!wheels){
      if(this._hadWheels){this._hadWheels=false;this._breakTrails();}
      return false;
    }
    let changed=!this._hadWheels;
    for(let i=0;i<6;i++){
      if(Math.abs(wheels[i]-this._lastWheels[i])>1e-6){changed=true;break;}
    }
    if(changed){
      for(let i=0;i<6;i++)this._lastWheels[i]=wheels[i];
      this._hadWheels=true;
      this._breakTrails();
    }
    return true;
  }

  step(sim,vehicle,dt,weather=WEATHER,impact=false,wheels=null){
    if(this._disposed||!this._enabled)return;
    const h=clamp(finite(dt),0,.1);
    if(h<=0||!Number.isFinite(sim?.x)||!Number.isFinite(sim?.z)||!Number.isFinite(sim?.heading)){
      this._breakTrails();
      return;
    }
    const x=sim.x,z=sim.z,heading=sim.heading,rawSpeed=finite(sim.speed),v=Math.max(0,rawSpeed);
    if(this._havePose&&(Math.hypot(x-this._prevX,z-this._prevZ)>Math.max(2.5,Math.max(v,this._prevSpeed)*h+1.15)||Math.abs(wrap(heading-this._prevHeading))>.8||vehicle!==this._vehicle&&this._vehicle!==null)){
      this.reset();
    }
    const movedFwd=!this._havePose||(x-this._prevX)*-Math.sin(heading)+(z-this._prevZ)*-Math.cos(heading)>=-.02;
    this._clock+=h;
    this._havePose=true;
    this._prevX=x;this._prevZ=z;this._prevHeading=heading;this._prevSpeed=v;
    this._vehicle=vehicle;

    if(this._num&&(this._clock-this._lastBorn>=SNOW_TRACK_LIMITS.life||Math.abs(z-this._lastZ)>SNOW_TRACK_LIMITS.distance)){
      this._num=0;this._head=0;this._lastBorn=-Infinity;this._lastZ=Infinity;
    }
    if(!this._num&&this._clock>1024)this._clock=0;

    const snow=snowIntensity(weather),rain=sat(weather?.rain),snowWeather=isSnowWeather(weather);
    this._snowActive=snowWeather;
    if(!snowWeather){
      this._snowOpacity=0;
      if(this._num||this._trails[0].valid||this._trails[1].valid)this._clearPool();
      return;
    }
    this._snowOpacity=sm(.02,.22,snow)*(1-sm(.10,.35,rain));

    const validWheels=!impact&&this._syncWheelsChanged(wheels);
    if(!validWheels){
      this._breakTrails();
      return;
    }

    const travel=finite(sim.velocityHeading,heading);
    const forwardTravel=!Number.isFinite(sim.velocityHeading)||Math.cos(wrap(travel-heading))>.2;
    const reversing=rawSpeed<=0||!!sim.reverse||!!sim.reversing||finite(sim.gear,1)<0||!forwardTravel||!movedFwd;
    const offroad=!!sim.offroad||!!sim.townBranchRoute||!!sim.ridgeSpurRoute||!!sim.stonegateRoute||(Number.isFinite(sim.y)&&Math.abs(sim.y-roadY(z))>.35);
    if(reversing||offroad||v<=SNOW_TRACK_LIMITS.minSpeed){
      this._breakTrails();
      return;
    }

    const pitch=roadPitch(z,heading),roll=roadRoll(z,heading);
    if(!Number.isFinite(pitch)||!Number.isFinite(roll)){
      this._breakTrails();
      return;
    }
    this._q.setFromEuler(this._euler.set(pitch,heading,roll,'YXZ'));
    const rearSlip=clamp(Math.abs(finite(sim.rearSlip)),0,1.2);
    const deckLim=DRIFT_EFFECT_LIMITS.asphaltHalfWidth-SNOW_TRACK_LIMITS.edgeMargin;

    for(let i=0;i<2;i++){
      const k=i*3,localX=wheels[k],localZ=wheels[k+1],width=wheels[k+2];
      const contact=this._vec.set(localX,0,localZ).applyQuaternion(this._q);
      const cx=x+contact.x,cz=z+contact.z;
      const centre=Number.isFinite(cx)&&Number.isFinite(cz)?deckCentre(cz):NaN;
      const off=Number.isFinite(centre)?Math.abs(cx-centre):Infinity;
      if(off>deckLim){
        this._trails[i].valid=false;
        this._trails[i].hasEdge=false;
        continue;
      }
      const shoulder=sm(6.86,7.35,off);
      const half=clamp((width*Math.cos(rearSlip)+.14*Math.sin(rearSlip))*.5,.0725,.22);
      const alpha=mix(.38,.54,sm(.15,.92,snow))*(1-shoulder*.35)*sm(2.5,5.0,v);
      this._trace(this._trails[i],cx,cz,half,alpha,i);
    }
  }

  present(options=OPTS){
    if(this._disposed)return;
    const quality=options.quality??this._quality;
    const reduced=options.reducedMotion??this._reducedMotion;
    this.setQuality(quality,reduced);

    let show=this._enabled&&options.enabled!==false&&!options.garage;
    if(options.weather!==undefined){
      const w=options.weather||WEATHER;
      const snow=snowIntensity(w),rain=sat(w.rain),snowWeather=isSnowWeather(w);
      this._snowActive=snowWeather;
      if(!snowWeather){
        this._snowOpacity=0;
        if(this._num||this._trails[0].valid||this._trails[1].valid)this._clearPool();
        show=false;
      }else{
        this._snowOpacity=sm(.02,.22,snow)*(1-sm(.10,.35,rain));
      }
      this._uniforms.daylight.value=sat(finite(w.day,1));
    }else if(!this._snowActive){
      show=false;
    }

    this._uniforms.fxClock.value=this._clock;
    this._uniforms.carZ.value=this._prevZ;
    this._uniforms.snowOpacity.value=this._snowOpacity;

    this.mesh.visible=show&&this._num>0;
    this.mesh.geometry.instanceCount=this.mesh.visible?this._num:0;
    if(this.mesh.visible&&this._dirty){
      for(const a of this._attrs)a.needsUpdate=true;
      this._dirty=false;
    }
  }

  stats(){
    let segments=0;
    for(let i=0;i<this._num;i++){
      if(this._clock-this._born[i]<SNOW_TRACK_LIMITS.life&&Math.abs(this._prevZ-this._z[i])<SNOW_TRACK_LIMITS.distance){
        segments++;
      }
    }
    return {
      clock:this._clock,
      segments,
      slots:this._num,
      total:this._total,
      drawCalls:Number(this.mesh.visible),
      enabled:this._enabled,
      snowActive:this._snowActive
    };
  }

  dispose(){
    if(this._disposed)return;
    this.reset();
    this._disposed=true;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this._vehicle=null;
  }
}
