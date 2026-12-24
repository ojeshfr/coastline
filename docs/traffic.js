/**
 * Coast Drive — deterministic, pooled highway traffic.
 * Positions are metres. z decreases in the player's direction; speeds are m/s.
 * Car-following uses the IDM free-road and closing-distance terms. Target lanes
 * reserve both lanes while a car moves across, with a MOBIL-inspired rear guard.
 * Background: https://traffic-simulation.de/info/info_MOBIL
 */
import * as THREE from './vendor/three.module.js';
import { roadX, roadSlope, roadY } from './road.js';
import { createCar, CAR_TYPES, updateCarVisual } from './cars.js';

const LANES = [-5.25, -1.75, 1.75, 5.25];
const PAINTS = [0xe5e0d3,0x7b8a93,0x31475b,0xb5b4ab,0x914b41,0xe4e4dc,0x63775f,0x46505d,0xceaa78,0x818691];
const FAR = 530, REAR = 146, TWO_PI = Math.PI * 2, MAX_TRAFFIC=18;
const PASS = [false,true,true,false];
const abs = Math.abs, min = Math.min, max = Math.max;
const cap = (v,lo,hi) => max(lo,min(hi,v));
const occupied = (a,lane) => a.lane===lane || (a.target!==a.lane && a.target===lane);
const clock = t => t*t*t*(10+t*(-15+6*t)); // Zero velocity and acceleration at lane endpoints.

// Conservative centreline collision; a swept line against the expanded vehicle
// rectangle catches oncoming passes even if a frame drops on a mobile display.
function sweptBox(x0,y0,x1,y1,w,h) {
  let lo=0, hi=1, d=x1-x0;
  if (abs(d)<1e-7) {if (abs(x0)>w) return false;}
  else {let a=(-w-x0)/d,b=(w-x0)/d; lo=max(lo,min(a,b)); hi=min(hi,max(a,b)); if(lo>hi)return false;}
  d=y1-y0;
  if(abs(d)<1e-7)return abs(y0)<=h;
  const a=(-h-y0)/d,b=(h-y0)/d;
  return max(lo,min(a,b))<=min(hi,max(a,b));
}
function accel(v, desired, gap, leaderV, headway, maxAccel) {
  // Distance from bumper to bumper, with a small extra comfort distance.
  const delta=v-leaderV;
  const safe=2.6+max(0,v*headway+(v*delta)/(2*Math.sqrt(maxAccel*2.4)));
  const r=v/desired, rr=r*r, sg=safe/max(0.4,gap);
  return cap(maxAccel*(1-rr*rr-sg*sg),-8.0,maxAccel);
}

// A single, procedural soft alpha map and horizontal instanced quad ground
// every actor without directional shadow maps, canvases or extra draw calls per
// car. The standard Basic material keeps the scene fog and tone mapping.
function contactShadows(scene) {
  if(!scene?.isObject3D)return null; // Lightweight simulation mocks need no renderer resources.
  const size=64,pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=2*x/(size-1)-1,v=2*y/(size-1)-1;
    const r=Math.hypot(u,v),fade=cap((r-.20)/.80,0,1);
    const a=Math.round(255*(1-fade*fade*(3-2*fade)));
    const i=(y*size+x)*4;pixels[i]=pixels[i+1]=pixels[i+2]=a;pixels[i+3]=255;
  }
  const map=new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat);
  map.minFilter=map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
  const plane=new THREE.PlaneGeometry(1,1);plane.rotateX(-Math.PI/2);
  const material=new THREE.MeshBasicMaterial({color:0x090c10,alphaMap:map,
    transparent:true,opacity:.67,depthWrite:false,alphaTest:.012});
  const mesh=new THREE.InstancedMesh(plane,material,MAX_TRAFFIC);
  mesh.name='Traffic • contact shadows';mesh.count=0;mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(mesh);
  return mesh;
}

export class Traffic {
  constructor(scene,quality='high') {
    this.scene=scene; this.actors=[]; this.pool=this.actors;
    this._seed=0x3458aba1; this._count=0; this._ready=false; this._z=0;
    this._prevX=0; this._prevZ=0; this._playerValid=false; this._lastImpact=-10; this._time=0;
    this._result={collision:false,nearby:0,nearMisses:0};
    this._ghost={x:0,z:0,speed:0,heading:0};
    this._shadows=contactShadows(scene);
    this._shadowMatrix=this._shadows?new THREE.Matrix4():null;
    this._shadowScale=this._shadows?new THREE.Vector3():null;
    this.setQuality(quality);
    this.reset(0);
  }
  _syncShadows() {
    const mesh=this._shadows;if(!mesh)return;
    const matrix=this._shadowMatrix,scale=this._shadowScale;
    let n=0;
    for(let i=0;i<this._count;i++){
      const a=this.actors[i];if(!a.active)continue;
      scale.set(a.width*1.8,1,a.length*1.38);
      matrix.makeRotationY(a.model.rotation.y).scale(scale);
      matrix.setPosition(a.x,a.model.position.y+.020,a.z);
      mesh.setMatrixAt(n++,matrix);
    }
    mesh.count=n;mesh.instanceMatrix.needsUpdate=true;
  }
  _rand() {
    let r=this._seed|0;r^=r<<13;r^=r>>>17;r^=r<<5;this._seed=r>>>0;
    return this._seed/4294967296;
  }
  _range(a,b) {return a+(b-a)*this._rand();}
  _new(i) {
    const ids=CAR_TYPES;
    // Use a repeatable spread of the actual garage models; no cloned materials
    // or geometries are created again when an actor leaves the driving window.
    const mix=['sedan','suv','gt','van','sedan','suv','sedan','apex','van','gt','sedan','suv'];
    const chosen=mix[i%mix.length], def=ids.find(item=>item.id===chosen) || ids[0];
    const type=chosen==='van'?'van':def.id;
    const color=PAINTS[(i*7+Math.floor(i/3))%PAINTS.length];
    let model=createCar(type,color,{traffic:true});
    const kind=String(def.category||'')+' '+type;
    let a={i,model,mesh:model,active:false,dir:i%2===0?-1:1,lane:0,target:0,
      z:0,x:0,v:0,desired:24,headway:1.3,maxAccel:2,acc:0,relax:3,
      laneTime:0,laneDuration:3.4,lateral:0,latV:0,brain:0,drive:0,
      length:model.userData.length||(/truck|lorry|van|bus/i.test(kind)?5.6:4.55),
      width:model.userData.width||1.85,vis:{speed:0,steer:0,dt:0,brake:false},brakeState:null,touch:false,touched:false,
      counted:false,lastSide:0,lastLong:0,haveRelative:false,wheel:0,
      phase:this._range(0,TWO_PI),wander:this._range(0.018,0.048),blinkClock:0};
    model.visible=false;this.scene.add(model);
    return a;
  }
  setQuality(q='high') {
    // Traffic density and renderer are independent. Lower graphics budgets can
    // still offer three visibly distinct traffic densities.
    const n=q==='sparse'?6:q==='low-normal'?8:q==='low-busy'?12:
      (q==='low'||q==='economy'||q==='mobile')?10:(q==='medium'||q==='balanced')?14:18;
    if(this._count===n) return;
    const old=this._count;this._count=n;
    while(this.actors.length<n)this.actors.push(this._new(this.actors.length));
    for(let i=0;i<this.actors.length;i++){
      let a=this.actors[i];if(i>=n){a.active=false;a.model.visible=false;}
      else if(i>=old && this._ready)this._place(a,this._z,0,0);
    }
    this._syncShadows();
  }
  reset(playerZ=0) {
    this._ready=true;this._playerValid=false;this._z=Number.isFinite(playerZ)?playerZ:0;
    this._time=0;this._lastImpact=-10;this._seed=0x237a9037;
    for(let i=0;i<this.actors.length;i++){this.actors[i].active=false;this.actors[i].model.visible=false;}
    for(let i=0;i<this._count;i++) {
      // Near traffic is visible straight away, but never drops on the driver's nose.
      let offset=i===0?-66:i===1?-99:i===2?-126:i===3?-159:
        (i===4?85:i===5?65:-195-(i-6)*23);
      this._place(this.actors[i],this._z,offset,0);
    }
    this._syncShadows();
    const r=this._result;r.collision=false;r.nearby=0;r.nearMisses=0;
  }
  _clear(lane,z,self) {
    for(let i=0;i<this._count;i++){let a=this.actors[i];if(a===self||!a.active||!occupied(a,lane))continue;if(abs(a.z-z)<23)return false;}return true;
  }
  // offset==0: re-enter behind if actually driving away from the player; ahead
  // otherwise. Failed placements wait off-screen rather than stacking vehicles.
  _place(a,pz,offset,behind) {
    a.active=false;a.model.visible=false;
    const laneBase=a.dir<0?2:0;
    let lane=-1,z=0;
    for(let k=0;k<36;k++) {
      const preferred=a.dir<0?3:0;
      const l=this._rand()<0.71?preferred:(laneBase+1-(preferred-laneBase));
      const d=offset ? offset+(k===0?0:this._range(-34,34)) :
        (behind?this._range(REAR*0.68,REAR*0.97):-this._range(FAR*0.69,FAR*0.98));
      const pos=pz+d;
      if(abs(d)<28||!this._clear(l,pos,a))continue;
      lane=l;z=pos;break;
    }
    if(lane<0)return;
    const fast=PASS[lane];
    a.lane=a.target=lane;a.laneTime=0;a.lateral=LANES[lane];a.latV=0;
    a.z=z;a.x=roadX(z)+a.lateral;
    a.desired=this._range(20,32.5)+(fast?3:0)-(a.length>5.25?2.8:0);
    a.v=a.desired*this._range(0.82,1.0);a.headway=this._range(1.13,1.82);
    a.maxAccel=this._range(1.7,2.55);a.acc=0;a.relax=this._range(3.8,8);
    a.brain=this._range(0,0.25);a.drive=0;a.touch=false;a.touched=false;
    a.counted=false;a.haveRelative=false;a.active=true;a.model.visible=true;
    this._render(a,0);
  }
  // Evaluate the next leader and follower including the player's actual lane,
  // not just the player's nominal traffic direction.
  _sense(a,lane,p,poff) {
    let front=9999,frontV=a.desired,rear=9999,rearV=0;
    for(let j=0;j<this._count;j++){
      const b=this.actors[j];
      if(b===a||!b.active||b.dir!==a.dir||!occupied(b,lane))continue;
      const delta=(b.z-a.z)*a.dir, bodies=(b.length+a.length)*0.5;
      if(delta>=0){const g=delta-bodies;if(g<front){front=g;frontV=b.v;}}
      else {const g=-delta-bodies;if(g<rear){rear=g;rearV=b.v;}}
    }
    if(abs(poff-LANES[lane]) < 1.64) {
      const d=(p.z-a.z)*a.dir,b=(a.length+4.55)*0.5, pv=-a.dir*p.speed;
      if(d>=0&&d-b<front){front=d-b;frontV=pv;}
      if(d<0&&-d-b<rear){rear=-d-b;rearV=pv;}
    }
    this._front=front;this._frontV=frontV;this._rear=rear;this._rearV=rearV;
    return accel(a.v,a.desired,front,frontV,a.headway,a.maxAccel);
  }
  _think(a,p,poff) {
    const base=this._sense(a,a.lane,p,poff), baseFront=this._front,baseFrontV=this._frontV;
    a.drive=base;
    if(a.target!==a.lane){a.drive=min(base,this._sense(a,a.target,p,poff));return;}
    if(a.relax>0)return;
    const alt=a.lane^1;
    const gain=this._sense(a,alt,p,poff)-base;
    const lead=this._front,leadV=this._frontV,lag=this._rear,lagV=this._rearV;
    // A lane change is never accepted only on the basis of an instantaneous
    // gap: reserve the lane and estimate the front/rear gaps 2.8 seconds ahead.
    const frontOK=min(lead,lead+2.8*(leadV-a.v))>max(12,0.81*a.v);
    const rearOK=min(lag,lag+2.8*(a.v-lagV))>max(10,lagV*0.72) &&
      accel(lagV,max(a.desired,lagV+1),lag,a.v,1.1,2)>-2.8;
    const yielding=PASS[a.lane]&&!PASS[alt]&&gain>-0.12;
    const passing=baseFront<max(75,a.v*3.8)&&a.desired>baseFrontV+1.4&&gain>0.45;
    if(frontOK&&rearOK&&(passing||yielding)) {
      a.target=alt;a.laneTime=0;a.laneDuration=this._range(3.1,4.2);
      a.relax=this._range(8.5,13.5);
    } else a.relax=this._range(0.8,2.6);
  }
  _render(a,dt) {
    const slope=roadSlope(a.z), y=roadY(a.z);
    a.x=roadX(a.z)+a.lateral;
    const incline=slope+(a.v>2?a.latV/(a.dir*a.v):0);
    a.model.position.set(a.x,y+0.01,a.z);
    a.model.rotation.y=Math.atan(incline)+(a.dir>0?Math.PI:0);
    const wheels=a.model.userData.wheels;
    if(wheels && dt>0 && abs(a.z-this._z)<88) {
      a.wheel=(a.wheel+a.v*dt/0.34)%TWO_PI;
      for(let i=0;i<wheels.length;i++)if(wheels[i]?.rotation)wheels[i].rotation.x=-a.wheel;
    }
    // Optional visual interface: supported car models may provide brake lights.
    const braking=a.drive < -1.0;
    if(a.brakeState!==braking){a.brakeState=braking;a.vis.brake=braking;updateCarVisual(a.model,a.vis);}
  }
  update(player,dt) {
    const out=this._result;out.collision=false;out.nearby=0;out.nearMisses=0;
    if(!player||!Number.isFinite(player.z)||!Number.isFinite(player.x))return out;
    if(abs(player.z-this._z)>250)this.reset(player.z);
    dt=Number.isFinite(dt)?cap(dt,0,0.1):0;
    this._time+=dt;this._z=player.z;
    const p=this._ghost;
    p.x=player.x;p.z=player.z;p.speed=Number.isFinite(player.speed)?max(0,player.speed):0;
    const poff=p.x-roadX(p.z), grade=roadSlope(p.z), norm=1/Math.sqrt(1+grade*grade);
    for(let i=0;i<this._count;i++){
      const a=this.actors[i];
      if(!a.active){this._place(a,p.z,0,0);if(!a.active)continue;}
      const dz=a.z-p.z;
      if(dz>REAR || dz< -FAR){
        this._place(a,p.z,0,dz < -FAR && a.dir<0);if(!a.active)continue;
      }
      a.brain-=dt;a.relax-=dt;
      if(a.brain<=0) {this._think(a,p,poff);a.brain=this._range(0.12,0.20);}
      // Acceleration changes are eased under normal driving but hard braking is
      // immediate, otherwise a stopped tail creates a phantom accordion crash.
      a.acc=a.drive< -4?a.drive:a.acc+cap(a.drive-a.acc,-dt*6.5,dt*2.8);
      const oldV=a.v;a.v=cap(a.v+a.acc*dt,0,a.desired*1.07);
      const slope=roadSlope(a.z);
      let advance=(a.v+oldV)*0.5*dt/Math.sqrt(1+slope*slope);
      // Bumper barrier is the last resort when a recycled slower leader appears
      // or several vehicles brake at once. It only limits forward travel; it
      // never teleports a follower back, or constrains the human player's car.
      for(let j=0;j<this._count;j++){
        const b=this.actors[j];
        if(b===a||!b.active||b.dir!==a.dir||
          !(occupied(b,a.lane)||occupied(b,a.target)))continue;
        const d=(b.z-a.z)*a.dir;if(d<=0||d>16)continue;
        const gap=d-(a.length+b.length)*0.5;
        if(gap<advance+1.2){
          advance=min(advance,max(0,gap-1.2));
          a.v=min(a.v,b.v+max(0,gap-1.2));a.drive=min(a.drive,0);
        }
      }
      a.z+=a.dir*advance;
      const prevLat=a.lateral;
      if(a.target!==a.lane){
        a.laneTime=min(a.laneDuration,a.laneTime+dt);
        const mix=clock(a.laneTime/a.laneDuration);
        a.lateral=LANES[a.lane]+(LANES[a.target]-LANES[a.lane])*mix;
        if(a.laneTime>=a.laneDuration){a.lane=a.target;a.lateral=LANES[a.lane];}
      } else a.lateral=LANES[a.lane]+a.wander*Math.sin(0.54*this._time+a.phase);
      a.latV=dt>0?(a.lateral-prevLat)/dt:0;
      this._render(a,dt);
      const dx=a.x-p.x,zc=a.z-p.z;
      const side=(dx-grade*zc)*norm, along=(zc+grade*dx)*norm;
      if(abs(along)<65)out.nearby++;
      if(a.haveRelative&&this._playerValid){
        const w=(a.width+1.83)*0.5-0.14,h=(a.length+4.48)*0.5-0.25;
        if(abs(along)<24 || abs(a.lastLong)<24 || along*a.lastLong<0) {
          const touching=sweptBox(a.lastSide,a.lastLong,side,along,w,h);
          if(touching){
            if(!a.touch && this._time-this._lastImpact>0.85) {
              out.collision=true;this._lastImpact=this._time;
            }
            a.touch=true;a.touched=true;
          }
          if(a.touch&&(abs(side)>w+0.4||abs(along)>h+1.1)&&!touching)a.touch=false;
          if(!a.counted&&(a.lastLong<0)!==(along<0)){
            const k=cap(-a.lastLong/(along-a.lastLong),0,1);
            const cross=abs(a.lastSide+(side-a.lastSide)*k);
            if(!a.touched&&p.speed>8&&cross>w+0.10&&cross<w+1.3)out.nearMisses++;
            a.counted=true;
          }
        } else a.touch=false;
      }
      a.lastSide=side;a.lastLong=along;a.haveRelative=true;
    }
    this._prevX=p.x;this._prevZ=p.z;this._playerValid=true;
    this._syncShadows();
    return out;
  }
}
