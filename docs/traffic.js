/**
 * Coast Drive — deterministic, pooled highway traffic.
 * Positions are metres on the full 3-D route. z decreases in the player's
 * direction; speeds are true ground m/s, not horizontal-only speed.
 * Car-following uses the IDM free-road and closing-distance terms. Target lanes
 * reserve both lanes while a car signals and moves across, with a MOBIL-inspired
 * rear guard. Desired cruises differ by class; values are fictional highway
 * driver preferences, not vehicle manufacturer limits.
 * Background: https://traffic-simulation.de/info/info_MOBIL
 */
import * as THREE from './vendor/three.module.js';
import { roadX, roadSlope, roadY, roadGrade, roadMetric, roadPitch, roadRoll } from './road.js';
import { createCar, CAR_TYPES, updateCarVisual, setTrafficVisualDistance, setTrafficHeadlamps } from './cars.js';
import {applyTrafficDetail,trafficDetailIndicatorPose} from './traffic-detail.js';
import {routeDirection} from './driving.js';
import {describeSweptImpact} from './collision-response.js';
import {BRANCH_Z_START,BRANCH_Z_END} from './town-route-graph.js';
import {branchLateral} from './town-branch-physics.js';
import {TOWN_LANE,TOWN_HOLD_Z,townCruise,townTrafficEnabled,townSlope,townLateral,townHidden,
  townMetric,townAdvance,townEligible,townSlowTo,townMergeClear} from './town-traffic.js';
import {startHit,advanceHit,shovedLateral,HIT_BRAKE,HIT_BRAKE_TIME} from './traffic-dynamics.js';
import {STONEGATE_Z_START,STONEGATE_Z_END} from './stonegate-route.js';
import {stonegateLateral as stonegatePlayerLateral} from './stonegate-physics.js';
import {STONEGATE_LANE,STONEGATE_HOLD_Z,stonegateCruise,stonegateTrafficEnabled,stonegateSlope,stonegateLateral,
 stonegateMetric,stonegateAdvance,stonegateEligible,stonegateHidden,stonegateSlowTo,stonegateMergeClear} from './stonegate-traffic.js';
const routeHidden=a=>a.stonegate===true?stonegateHidden(a):townHidden(a);
import {curveAccel} from './traffic-curve-speed.js';

const LANES = [-5.25, -1.75, 1.75, 5.25];
const PAINTS = [0xe5e0d3,0x7b8a93,0x31475b,0xb5b4ab,0x914b41,0xe4e4dc,0x63775f,0x46505d,0xceaa78,0x818691];
const FAR = 530, REAR = 146, TWO_PI = Math.PI * 2, MAX_TRAFFIC=18;const NEAR_DETAIL_ENTRY=34,NEAR_DETAIL_EXIT=42,NEAR_DETAIL_BIAS=5;function resolveDetailMode(q,options){const raw=typeof options==='string'?options:(options&&(options.detail!==undefined?options.detail:options.detailMode));if(raw==='all'||raw===true)return 'all';if(raw==='bounded')return 'bounded';if(raw==='off'||raw===false)return 'off';return q==='high'?'all':'off';}
const PASS = [false,true,true,false];
// m/s, ordinary highway cruising, slower utility vehicles and more assertive
// sport drivers. Rightmost (travel-relative) lane stays the default for vans.
// [cruise min/max, passing-lane bonus, slow-lane probability, headway min/max,
//  acceleration min/max, front/rear fascia lamp height].
const CLASS = Object.freeze({
  van:   Object.freeze([19.5,24.8,1.1,.88,1.55,2.10,1.25,1.75,.82,1.04]),
  suv:   Object.freeze([21.0,27.9,1.6,.78,1.40,1.95,1.55,2.12,.83,1.04]),
  sedan: Object.freeze([22.0,29.5,1.8,.73,1.30,1.87,1.70,2.35,.65,.81]),
  gt:    Object.freeze([24.6,32.0,1.9,.62,1.18,1.70,1.95,2.70,.52,.70]),
  apex:  Object.freeze([27.0,33.5,2.0,.53,1.13,1.58,2.15,2.90,.36,.67])
});
// Match nearTrafficGeometry front bumper wrap in docs/cars.js so near-LOD
// front indicators sit flush along the curved headlamp corner instead of floating.
const FRONT_WRAP = Object.freeze({van:.085,suv:.135,sedan:.135,gt:.175,apex:.175});
const WANDER_RATE=.54, BUMPER_GAP=2.5;
const abs = Math.abs, min = Math.min, max = Math.max;
const cap = (v,lo,hi) => max(lo,min(hi,v));
const occupied = (a,lane) => a.lane===lane || (a.target!==a.lane && a.target===lane);
const clock = t => t*t*t*(10+t*(-15+6*t)); // Zero velocity and acceleration at lane endpoints.
const angle = t => ((t+Math.PI)%TWO_PI+TWO_PI)%TWO_PI-Math.PI;
// The shared roadway is defined in SI coordinates. Solve forward progression
// from the full 3-D displacement budget, including both grade and lateral
// lane movement, rather than adding either to the intended ground speed.
function forwardZ(a,lateral,travel) {
  if(travel<1e-9)return a.z;
  const z=a.z,s=roadSlope(z),g=roadGrade(z),y=roadY(z),den=1+s*s+g*g,q=lateral-a.lateral;
  const rad=Math.sqrt(max(0,den*travel*travel-q*q));
  const lo=z+min(0,a.dir*travel),hi=z+max(0,a.dir*travel);
  let next=cap(z+(-s*q+a.dir*rad)/den,lo,hi);
  for(let i=0;i<2;i++){
    const dx=roadX(next)+lateral-a.x,dz=next-z,dy=roadY(next)-y;
    const deriv=2*(dx*roadSlope(next)+dz+dy*roadGrade(next));
    if(abs(deriv)>1e-9)next=cap(next-(dx*dx+dy*dy+dz*dz-travel*travel)/deriv,lo,hi);
  }
  return next;
}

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
function accel(v, desired, gap, leaderV, headway, maxAccel, wetness=0) {
  // Distance from bumper to bumper, with a small extra comfort distance.
  const delta=v-leaderV;
  const comfort=2.4*(1-.18*wetness);
  const safe=2.6+max(0,v*headway+(v*delta)/(2*Math.sqrt(maxAccel*comfort)));
  const r=v/desired, rr=r*r, sg=safe/max(0.4,gap);
  return cap(maxAccel*(1-rr*rr-sg*sg),-8.0*(1-.22*wetness),maxAccel);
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

// One optional instanced draw for turn lamps, rather than adding a unique
// material or pair of light objects to every vehicle. Lamps are close to the
// original models' fascia heights and show on the correct local turning side.
function indicators(scene) {
  if(!scene?.isObject3D)return null;
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(.15,.056,.036),
    new THREE.MeshBasicMaterial({color:0xffa82a,toneMapped:false}),MAX_TRAFFIC*2);
  mesh.name='Traffic • indicators';mesh.count=0;mesh.visible=false;
  mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(mesh);
  return mesh;
}

export class Traffic {
  constructor(scene,quality='high',options) {
    this.scene=scene; this.actors=[]; this.pool=this.actors;this._presentationVisible=true;
    this._seed=0x3458aba1; this._count=0; this._ready=false; this._z=0; this._facing=1; this._wetness=0;
    this._prevX=0; this._prevZ=0; this._playerValid=false; this._lastImpact=-10; this._time=0;
    this._prevPlayerSide=.915;this._prevPlayerLong=2.24;
    this._result={collision:false,nearby:0,nearMisses:0};
    this._ghost={x:0,y:0,z:0,speed:0,heading:0,roadSpeed:0,predOffset:0,
      drift:false,sideHalf:.915,longHalf:2.24,laneMargin:1.96,scoreAllowed:true};
    this._shadows=contactShadows(scene);
    this._shadowMatrix=this._shadows?new THREE.Matrix4():null;
    this._shadowScale=this._shadows?new THREE.Vector3():null;
    this._shadowPos=this._shadows?new THREE.Vector3():null;
    this._indicators=indicators(scene);
    this._indicatorMatrix=this._indicators?new THREE.Matrix4():null;
    this._indicatorTurn=this._indicators?new THREE.Matrix4():null;
    this._indicatorPoint=this._indicators?new THREE.Vector3():null;
    this._detailMode='off';this._detail=false;this.setQuality(quality,options);
    this.reset(0);
  }
  // Presentation only: headlamp glow follows the sky's night/rain state.
  setAtmosphere(state){setTrafficHeadlamps(state);}
  // Garage preview must never be occluded by frozen road traffic. Visibility
  // is presentation-only: preserve every actor, transform, speed and score.
  setPresentationVisible(visible){
    this._presentationVisible=!!visible;
    for(const a of this.actors)a.model.visible=this._presentationVisible&&a.active;
    if(this._shadows)this._shadows.visible=this._presentationVisible&&this._shadows.count>0;
    if(this._indicators)this._indicators.visible=this._presentationVisible&&this._indicators.count>0;
  }
  _syncShadows() {
    const mesh=this._shadows;if(!mesh)return;
    const matrix=this._shadowMatrix,scale=this._shadowScale,pos=this._shadowPos;
    let n=0;
    for(let i=0;i<this._count;i++){
      const a=this.actors[i];if(!a.active)continue;
      scale.set(a.width*1.8,1,a.length*1.38);
      // Inherit the car's exact yaw/pitch/roll. A flat ground patch would
      // vanish into the incline at one end and hover over the other.
      pos.set(a.x,a.model.position.y+.020,a.z);
      matrix.compose(pos,a.model.quaternion,scale);
      mesh.setMatrixAt(n++,matrix);
    }
    mesh.count=n;mesh.visible=this._presentationVisible&&n>0;mesh.instanceMatrix.needsUpdate=true;
  }
  _syncIndicators() {
    const mesh=this._indicators;if(!mesh)return;
    const m=this._indicatorMatrix,turn=this._indicatorTurn,point=this._indicatorPoint;let n=0;
    // Hazards light a second side only from capacity that no lit car needs, so
    // the existing MAX_TRAFFIC*2 instances are never exceeded.
    let spare=MAX_TRAFFIC;
    for(let i=0;i<this._count;i++){const a=this.actors[i];if(a.active&&a.signalOn&&a.signalSide&&abs(a.z-this._z)<=145)spare--;}
    for(let i=0;i<this._count;i++){
      const a=this.actors[i];if(!a.active||!a.signalOn||!a.signalSide||abs(a.z-this._z)>145)continue;
      const sides=a.hazard&&spare>0?(spare--,2):1;
      const quat=a.model.quaternion,half=a.length*.5;
      const wrap=FRONT_WRAP[a.type]||0;
      for(let k=0;k<sides;k++)for(let end=-1;end<=1;end+=2){
        const side=k?-a.signalSide:a.signalSide;let lx=side*a.width*.335;
        let lz=end*(half+.046),yaw=0;
        let ly=end<0?a.profile[8]-.049:a.profile[9]-.062;
        const detail=a.nearDetail?trafficDetailIndicatorPose(a.type,Math.sign(side),end):null;
        if(end<0&&!a.farLod&&wrap>0){
          const ffw=a.width*.415,u=cap(abs(lx)/ffw,0,1);
          lz=-half+wrap*u*u-.042;
          yaw=-side*Math.atan(2*wrap*abs(lx)/(ffw*ffw));
        }
        if(detail){lx=detail.x;ly=detail.y;lz=detail.z;yaw=detail.yaw;}
        // Fully local to the fascia, not a yaw-only billboard: lamps stay on
        // the model when it pitches uphill or rolls across the slope.
        point.set(lx,ly,lz).applyQuaternion(quat).add(a.model.position);
        m.makeRotationFromQuaternion(quat);
        if(yaw)m.multiply(turn.makeRotationY(yaw));
        m.setPosition(point);
        mesh.setMatrixAt(n++,m);
      }
    }
    mesh.count=n;mesh.visible=this._presentationVisible&&n>0;mesh.instanceMatrix.needsUpdate=true;
  }
  // Presentation-only near bodywork selection: bounded mode limits detailed
  // meshes to at most two closest active non-far actors with hysteresis.
  _syncNearDetail() {
    const mode=this._detailMode;
    if(mode==='off'){
      for(let i=0;i<this.actors.length;i++){
        const a=this.actors[i];
        if(a.nearDetail){a.nearDetail=false;applyTrafficDetail(a.model,false,a.farLod);}
      }
      return;
    }
    if(mode==='all'){
      for(let i=0;i<this.actors.length;i++){
        const a=this.actors[i];
        const want=i<this._count&&a.active&&!a.farLod;
        if(a.nearDetail!==want){a.nearDetail=want;applyTrafficDetail(a.model,want,a.farLod);}
      }
      return;
    }
    let best0=-1,score0=Infinity,best1=-1,score1=Infinity;
    for(let i=0;i<this._count;i++){
      const a=this.actors[i];
      if(!a.active||a.farLod)continue;
      const dist=abs(a.z-this._z);
      const limit=a.nearDetail?NEAR_DETAIL_EXIT:NEAR_DETAIL_ENTRY;
      if(!(dist<=limit))continue;
      const score=a.nearDetail?dist-NEAR_DETAIL_BIAS:dist;
      if(score<score0||(score===score0&&i<best0)){
        best1=best0;score1=score0;
        best0=i;score0=score;
      }else if(score<score1||(score===score1&&i<best1)){
        best1=i;score1=score;
      }
    }
    for(let i=0;i<this.actors.length;i++){
      const a=this.actors[i];
      const want=i<this._count&&(i===best0||i===best1);
      if(a.nearDetail!==want){
        a.nearDetail=want;
        applyTrafficDetail(a.model,want,a.farLod);
      }
    }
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
    const mix=['sedan','suv','sedan','gt','van','sedan','suv','apex','sedan'];
    const chosen=mix[(Math.floor(i/2)+(i%2?3:0))%mix.length], def=ids.find(item=>item.id===chosen) || ids[0];
    const type=chosen==='van'?'van':def.id;
    const color=PAINTS[(i*7+Math.floor(i/3))%PAINTS.length];
    let model=createCar(type,color,{traffic:true});
    const kind=String(def.category||'')+' '+type;
    let a={i,model,mesh:model,type,profile:CLASS[type]||CLASS.sedan,active:false,dir:i%2===0?-1:1,lane:0,target:0,
      z:0,x:0,y:0,v:0,desired:24,headway:1.3,maxAccel:2,acc:0,relax:3,
      laneTime:0,laneDuration:3.4,lateral:0,latV:0,roadV:0,yaw:0,pitch:0,roll:0,brain:0,drive:0,
      signalLead:0,signalClock:0,signalSide:0,signalOn:false,farLod:false,nearDetail:false,
      length:model.userData.length||(/truck|lorry|van|bus/i.test(kind)?5.6:4.55),
      width:model.userData.width||1.85,vis:{speed:0,steer:0,dt:0,brake:false},brakeState:null,touch:false,touched:false,
      counted:false,lastSide:0,lastLong:0,haveRelative:false,wheel:0,
      phase:(i*2.399963)%TWO_PI,wander:.018+.030*((i*7)%17)/16,route:null,commit:false,
      hit:null,hazard:false,overSpeed:false};
    model.visible=false;this.scene.add(model);
    return a;
  }
  setQuality(q='high',options) {
    // Traffic density and renderer are independent. Lower graphics budgets can
    // still offer three visibly distinct traffic densities.
    const n=q==='sparse'?6:q==='low-normal'?8:q==='low-busy'?12:
      (q==='low'||q==='economy'||q==='mobile')?10:(q==='medium'||q==='balanced')?14:18;
    const detailMode=resolveDetailMode(q,options);const detail=detailMode==='all';const modeChanged=this._detailMode!==detailMode;this._detailMode=detailMode;
    this._detail=detail;if(modeChanged){
      // Mode transition handled below.
      if(detailMode==='off')for(const a of this.actors){a.nearDetail=false;applyTrafficDetail(a.model,false,a.farLod);}
    }
    if(this._count===n&&!modeChanged) return;
    const old=this._count;this._count=n;
    while(this.actors.length<n)this.actors.push(this._new(this.actors.length));
    for(let i=0;i<this.actors.length;i++){
      let a=this.actors[i];if(i>=n){a.active=false;a.model.visible=false;a.route=null;delete a.stonegate;a.commit=false;this._clearHit(a);if(a.nearDetail){a.nearDetail=false;applyTrafficDetail(a.model,false,a.farLod);}}
      else if(i>=old && this._ready)this._place(a,this._z,0,0);
    }
    if(this._ready)this._syncNearDetail();this._syncShadows();this._syncIndicators();
  }
  reset(playerZ=0) {
    this._rearLead=null;
    this._ready=true;this._playerValid=false;this._z=Number.isFinite(playerZ)?playerZ:0;
    this._time=0;this._lastImpact=-10;this._seed=0x237a9037;
    this._prevPlayerSide=.915;this._prevPlayerLong=2.24;
    for(let i=0;i<this.actors.length;i++){const a=this.actors[i];a.active=false;a.model.visible=false;a.route=null;delete a.stonegate;a.commit=false;this._clearHit(a);if(a.nearDetail){a.nearDetail=false;applyTrafficDetail(a.model,false,a.farLod);}}
    for(let i=0;i<this._count;i++) {
      // Near traffic is visible straight away, but never drops on the driver's nose.
      let offset=i===0?-66:i===1?-99:i===2?-126:i===3?-159:
        (i===4?85:i===5?65:-195-(i-6)*23);
      this._place(this.actors[i],this._z,offset,0);
    }
    if(this._ready)this._syncNearDetail();this._syncShadows();this._syncIndicators();
    const r=this._result;r.collision=false;r.nearby=0;r.nearMisses=0;if(r.impact)delete r.impact;
  }
  _clear(lane,z,self) {
    for(let i=0;i<this._count;i++){let a=this.actors[i];if(a===self||!a.active||routeHidden(a)||!occupied(a,lane))continue;if(abs(a.z-z)<(a.commit?90:23))return false;}return true;
  }
  // offset==0: re-enter behind if actually driving away from the player; ahead
  // otherwise. Failed placements wait off-screen rather than stacking vehicles.
  _place(a,pz,offset,behind) {
    if(this._rearLead===a)this._rearLead=null;
    a.active=false;a.model.visible=false;a.route=null;delete a.stonegate;a.commit=false;this._clearHit(a);if(a.nearDetail){a.nearDetail=false;applyTrafficDetail(a.model,false,a.farLod);}
    const laneBase=a.dir<0?2:0,profile=a.profile;
    let lane=-1,z=0;
    for(let k=0;k<36;k++) {
      const preferred=a.dir<0?3:0;
      const l=this._rand()<profile[3]?preferred:(laneBase+1-(preferred-laneBase));
      const d=offset ? offset+(k===0?0:this._range(-34,34)) :
        this._facing*(behind?this._range(REAR*0.68,REAR*0.97):-this._range(FAR*0.69,FAR*0.98));
      const pos=pz+d;
      if(abs(d)<28||!this._clear(l,pos,a))continue;
      lane=l;z=pos;break;
    }
    if(lane<0)return;
    const fast=PASS[lane];
    a.lane=a.target=lane;a.laneTime=0;a.latV=0;
    a.signalLead=0;a.signalClock=0;a.signalSide=0;a.signalOn=false;
    a.desired=this._range(profile[0],profile[1])+(fast?profile[2]:0);
    a.v=a.desired*(1-.14*this._wetness)*this._range(.84,1);a.headway=this._range(profile[4],profile[5]);
    a.maxAccel=this._range(profile[6],profile[7]);a.acc=0;a.relax=this._range(3.8,8);
    a.lateral=LANES[lane]+a.wander*Math.sin(WANDER_RATE*this._time+a.phase);
    a.z=z;a.x=roadX(z)+a.lateral;a.roadV=a.v/roadMetric(z);
    a.brain=this._range(0,0.25);a.drive=0;a.touch=false;a.touched=false;
    a.counted=false;a.haveRelative=false;a.active=true;a.model.visible=this._presentationVisible;
    this._render(a,0);
  }
  // Evaluate the next leader and follower including the player's actual lane,
  // not just the player's nominal traffic direction.
  _sense(a,lane,p,poff) {
    const wet=this._wetness,desired=a.desired*(1-.14*wet),headway=a.headway*(1+.42*wet);
    let front=9999,frontV=desired,rear=9999,rearV=0;
    const metric=roadMetric(a.z);
    for(let j=0;j<this._count;j++){
      const b=this.actors[j];
      if(b===a||!b.active||b.dir!==a.dir||routeHidden(b)||!occupied(b,lane))continue;
      const delta=(b.z-a.z)*a.dir*metric, bodies=(b.length+a.length)*0.5;
      if(delta>=0){const g=delta-bodies;if(g<front){front=g;frontV=b.v;}}
      else {const g=-delta-bodies;if(g<rear){rear=g;rearV=b.v;}}
    }
    // A player straddling the lane marking occupies both lanes, including a
    // short projected lateral path. No gap magically opens at the stripe.
    if(LANES[lane]>min(poff,p.predOffset)-p.laneMargin&&LANES[lane]<max(poff,p.predOffset)+p.laneMargin) {
      const d=(p.z-a.z)*a.dir*metric,b=p.drift?a.length*.5+max(2.275,p.longHalf):(a.length+4.55)*.5,pv=-a.dir*p.roadSpeed;
      if(d>=0&&d-b<front){front=d-b;frontV=pv;}
      if(d<0&&-d-b<rear){rear=-d-b;rearV=pv;}
    }
    this._front=front;this._frontV=frontV;this._rear=rear;this._rearV=rearV;
    const follow=accel(a.v,desired,front,frontV,headway,a.maxAccel,wet);
    // Bend comfort is for ordinary highway cars; the town-routed car is exempt.
    return a.route?follow:min(follow,curveAccel(a.z,a.dir,a.v,a.type,a.maxAccel,wet));
  }
  _safeLane(a) {
    const lead=this._front,leadV=this._frontV,lag=this._rear,lagV=this._rearV;
    // Reserve both lanes; check rear comfort and forward gap at a projected
    // horizon, not only the instantaneous space next to us. This check is
    // repeated during the visible signal lead time, before any lateral move.
    const wet=this._wetness,spacing=1+.18*wet;
    const horizon=2.8+min(.75,max(0,a.signalLead))+.30*wet;
    const frontOK=min(lead,lead+horizon*(leadV-a.v))>max(12,.81*a.v)*spacing;
    const rearOK=min(lag,lag+horizon*(a.v-lagV))>max(10,lagV*.72)*spacing &&
      accel(lagV,max(a.desired*(1-.14*wet),lagV+1),lag,a.v,1.1*(1+.42*wet),2,wet)>-2.8*(1-.15*wet);
    return frontOK&&rearOK;
  }
  _cancelSignal(a) {
    a.target=a.lane;a.laneTime=0;a.signalLead=0;a.signalClock=0;a.signalSide=0;a.signalOn=false;
    a.relax=this._range(1.2,2.6);
  }
  _think(a,p,poff) {
    const base=this._sense(a,a.lane,p,poff),baseFront=this._front,baseFrontV=this._frontV;
    a.drive=base;
    if(a.target!==a.lane){
      const alt=this._sense(a,a.target,p,poff);
      if(a.signalLead>0&&!this._safeLane(a)){this._cancelSignal(a);return;}
      // Once the car is physically clear of the old lane's width, it can
      // start building speed in the open lane even while both reservations
      // remain held until the blend has finished.
      const clearOld=abs(a.lateral-LANES[a.lane])>a.width*.5+1.05;
      a.drive=clearOld?alt:min(base,alt);return;
    }
    if(a.relax>0||a.v<2)return;
    const alt=a.lane^1, gain=this._sense(a,alt,p,poff)-base;
    const yielding=PASS[a.lane]&&!PASS[alt]&&gain>-.12;
    const wet=this._wetness;
    const passing=baseFront<max(75,a.v*3.8)&&a.desired*(1-.14*wet)>baseFrontV+1.4&&gain>.45+.18*wet;
    if(this._safeLane(a)&&(passing||yielding)) {
      a.target=alt;a.laneTime=0;a.laneDuration=this._range(2.95,3.68)*(1+.12*wet);
      a.signalLead=this._range(.65,.96);a.signalClock=0;
      a.signalSide=Math.sign((LANES[alt]-LANES[a.lane])*(-a.dir));a.signalOn=true;
      a.relax=this._range(8.5,13.5);
    } else a.relax=this._range(.8,2.6);
  }
  // At most one actor holds a street route at any time.
  _assignTown(wet) {
    for(let i=0;i<this._count;i++)if(this.actors[i].active&&this.actors[i].route)return;
    for(let i=0;i<this._count;i++){
      const a=this.actors[i];
      if(!a.hit&&townEligible(a,wet)){a.route='approach';a.signalClock=0;return;}
    }
  }
  _townMergeSafe(a,p,poff) {
    const others=[];
    for(let i=0;i<this._count;i++){
      const b=this.actors[i];
      if(b!==a&&b.active&&b.dir===a.dir&&occupied(b,TOWN_LANE))others.push({z:b.z,v:b.v,length:b.length});
    }
    const lane=LANES[TOWN_LANE];
    if(lane>min(poff,p.predOffset)-p.laneMargin&&lane<max(poff,p.predOffset)+p.laneMargin)
      others.push({z:p.z,v:p.roadSpeed,length:4.55});
    return townMergeClear(a,others,this._wetness);
  }
  // Longitudinal control and indicators for the single routed actor.
  _driveTown(a,p,poff,enabled,dt) {
    const wet=this._wetness,cruise=townCruise(wet);
    if(a.route==='approach'){
      // Not yet physically diverging: opting out, or arriving too fast,
      // simply leaves it an ordinary C1 car.
      if(!enabled||a.z<=BRANCH_Z_START&&a.v>cruise+3){
        a.route=null;a.signalSide=0;a.signalOn=false;a.signalClock=0;a.relax=2;return;
      }
      if(a.z<=BRANCH_Z_START)a.route='on';
    }
    let drive,brake=false;
    if(a.route==='approach'){
      const slow=townSlowTo(a.v,cruise,(a.z-BRANCH_Z_START)*roadMetric(a.z)-4,wet);
      drive=min(this._sense(a,TOWN_LANE,p,poff),slow.accel);brake=slow.brake;
    } else {
      drive=cap((cruise-a.v)*1.2,-3.5,min(a.maxAccel,1.8));
      if(!a.commit){
        const room=(a.z-TOWN_HOLD_Z)*townMetric(a.z);
        if(room<8&&this._townMergeSafe(a,p,poff))a.commit=true;
        else{
          const stop=townSlowTo(a.v,0,max(0,room-.45),wet);
          drive=min(drive,stop.accel);brake=stop.brake;
        }
      }
      if(!townHidden(a))drive=min(drive,this._sense(a,TOWN_LANE,p,poff));
      // The player standing or driving on the street ahead.
      const side=branchLateral(p.x,p.z),gap=(a.z-p.z)*townMetric(a.z);
      if(side!==null&&abs(side)<a.width*.5+p.sideHalf+.4&&gap>0)
        drive=min(drive,accel(a.v,cruise,gap-a.length*.5-p.longHalf,max(0,p.roadSpeed),
          a.headway*(1+.42*wet),a.maxAccel,wet));
    }
    a.drive=drive;if(brake)a.acc=min(a.acc,drive);
    const turn=a.route==='approach'||a.z>BRANCH_Z_START-25?1:a.z<TOWN_HOLD_Z+15?-1:0;
    a.signalClock+=dt;a.signalSide=turn;a.signalOn=turn!==0&&(a.signalClock%.72)<.36;
  }
  _assignStonegate(wet) {
    if(this.actors.some(a=>a.active&&a.route))return;
    for(let i=0;i<this._count;i++){
      const a=this.actors[i];
      if(stonegateEligible(a,wet)){a.stonegate=true;a.route='approach';a.signalClock=0;return;}
    }
  }
  _stonegateMergeSafe(a,p,poff) {
    const others=[];
    for(let i=0;i<this._count;i++){
      const b=this.actors[i];
      if(b!==a&&b.active&&b.dir===a.dir&&occupied(b,STONEGATE_LANE))others.push({z:b.z,v:b.v,vMax:Math.max(b.v,b.desired*1.07),length:b.length});
    }
    const lane=LANES[STONEGATE_LANE];
    if(lane>min(poff,p.predOffset)-p.laneMargin&&lane<max(poff,p.predOffset)+p.laneMargin)
      others.push({z:p.z,v:p.roadSpeed,vMax:max(0,p.roadSpeed),length:4.55});
    return stonegateMergeClear(a,others,this._wetness);
  }
  _driveStonegate(a,p,poff,enabled,dt) {
    const wet=this._wetness,cruise=stonegateCruise(wet);
    if(a.route==='approach'){
      if(!enabled||a.z<=STONEGATE_Z_START&&a.v>cruise+3){this._finishStonegate(a);return;}
      if(a.z<=STONEGATE_Z_START)a.route='on';
    }
    let drive,brake=false;
    if(a.route==='approach'){
      const slow=stonegateSlowTo(a.v,cruise,(a.z-STONEGATE_Z_START)*roadMetric(a.z)-4,wet);
      drive=min(this._sense(a,STONEGATE_LANE,p,poff),slow.accel);brake=slow.brake;
    }else{
      drive=cap((cruise-a.v)*1.2,-3.5,min(a.maxAccel,1.8));
      if(!a.commit){
        const room=(a.z-STONEGATE_HOLD_Z)*stonegateMetric(a.z);
        if(room<8&&this._stonegateMergeSafe(a,p,poff))a.commit=true;
        else{const stop=stonegateSlowTo(a.v,0,max(0,room-.45),wet);drive=min(drive,stop.accel);brake=stop.brake;}
      }
      if(!routeHidden(a))drive=min(drive,this._sense(a,STONEGATE_LANE,p,poff));
      const side=stonegatePlayerLateral(p.x,p.z),gap=(a.z-p.z)*stonegateMetric(a.z);
      if(side!==null&&abs(side)<a.width*.5+p.sideHalf+.4&&gap>0)
        drive=min(drive,accel(a.v,cruise,gap-a.length*.5-p.longHalf,p.roadSpeed,a.headway*(1+.42*wet),a.maxAccel,wet));
    }
    a.drive=drive;if(brake)a.acc=min(a.acc,drive);
    const turn=a.route==='approach'||a.z>STONEGATE_Z_START-40?1:a.commit?-1:0;
    a.signalClock+=dt;a.signalSide=turn;a.signalOn=turn!==0&&(a.signalClock%.72)<.36;
  }
  _finishStonegate(a) {
    delete a.stonegate;this._finishTown(a);
  }
  _finishTown(a) {
    a.route=null;a.commit=false;a.signalSide=0;a.signalOn=false;a.signalClock=0;a.relax=5;
  }
  _clearHit(a) {a.hit=null;a.hazard=false;a.overSpeed=false;}
  // Contact only: no RNG draws, so untouched runs keep their exact sequence.
  _strike(a,event) {
    const hit=startHit(a,event,!a.route);
    if(!hit)return;
    a.hit=hit;a.acc=min(a.acc,0);a.overSpeed=a.v>a.desired*1.07;
    a.relax=max(a.relax,5.5);
    // A change that is only signalled is abandoned; one under way completes.
    if(a.target!==a.lane&&a.signalLead>0){a.target=a.lane;a.laneTime=0;a.signalLead=0;a.signalClock=0;}
  }
  _endHit(a) {
    a.hit=null;
    if(!a.hazard)return;
    a.hazard=false;a.signalOn=false;
    a.signalSide=a.target===a.lane?0:Math.sign((LANES[a.target]-LANES[a.lane])*(-a.dir));
  }
  _render(a,dt) {
    const slope=roadSlope(a.z), y=roadY(a.z);
    a.x=roadX(a.z)+a.lateral;a.y=y;
    // On the street the tangent is analytic, so a stopped car keeps its heading.
    const incline=slope+(a.route==='on'?(a.stonegate===true?stonegateSlope(a.z):townSlope(a.z)):a.roadV>.10?cap(a.latV/(a.dir*a.roadV),-.45,.45):0);
    const desiredYaw=Math.atan(incline)+(a.dir>0?Math.PI:0)+(a.hit?a.hit.yaw:0);
    a.model.position.set(a.x,y+.01,a.z);
    // Match the real road/offset tangent, with bounded angular rate. In
    // particular, low-speed lane shifts can no longer cause a one-frame snap.
    a.yaw=dt>0?a.yaw+cap(angle(desiredYaw-a.yaw)*(1-Math.exp(-12*dt)),-.90*dt,.90*dt):desiredYaw;
    a.pitch=roadPitch(a.z,a.yaw);a.roll=roadRoll(a.z,a.yaw);
    a.model.rotation.set(a.pitch,a.yaw,a.roll,'YXZ');
    const dist=abs(a.z-this._z);
    setTrafficVisualDistance(a.model,dist);
    a.farLod=a.farLod?dist>95:dist>=125;
    if(this._detail){a.nearDetail=!a.farLod;applyTrafficDetail(a.model,true,a.farLod);}else if(a.nearDetail&&a.farLod){a.nearDetail=false;applyTrafficDetail(a.model,false,true);}
    const wheels=a.model.userData.wheels;
    if(wheels && dt>0 && abs(a.z-this._z)<88) {
      a.wheel=(a.wheel+a.v*dt/0.34)%TWO_PI;
      for(let i=0;i<wheels.length;i++)if(wheels[i]?.rotation)wheels[i].rotation.x=-a.wheel;
    }
    // Optional visual interface: supported car models may provide brake lights.
    const braking=a.acc < -1.0 || a.drive < -2.4;
    if(a.brakeState!==braking){a.brakeState=braking;a.vis.brake=braking;updateCarVisual(a.model,a.vis);}
  }
  resolveRearContact(player,body,oldX,oldZ) {
    const a=this._rearLead;
    if(!body||!a?.active||!a.touch||a.route||a.lastLong>=0||
      abs(a.lastSide)>=(a.width+body.width)*.5){
      this._rearLead=null;
      return false;
    }
    const halfZ=(yaw,width,length)=>(abs(Math.sin(yaw))*width+abs(Math.cos(yaw))*length)*.5;
    const z=a.z+halfZ(a.yaw,a.width,a.length)+halfZ(player.heading,body.width,body.length)+.05;
    if(player.z>=z)return false;
    const x=roadX(z)+player.offset,oldY=roadY(oldZ);
    const travelZ=min(z,oldZ),travelX=roadX(travelZ)+player.offset;
    player.distance=max(0,player.distance+
      Math.hypot(travelX-oldX,roadY(travelZ)-oldY,travelZ-oldZ)-
      Math.hypot(player.x-oldX,roadY(player.z)-oldY,player.z-oldZ));
    player.x=x;player.z=z;player.speed=min(player.speed,a.v);
    this._prevX=x;this._prevZ=this._z=z;
    const slope=roadSlope(z),grade=roadGrade(z),y=roadY(z),upNorm=1/Math.hypot(1,grade);
    for(const b of this.actors){
      if(!b.active||!b.haveRelative)continue;
      const fs=b.route==='on'?(b.stonegate===true?roadSlope(b.z)+stonegateSlope(b.z):slope+townSlope(b.z)):slope;
      const fn=1/Math.hypot(1,fs,grade),dx=b.x-x,dz=b.z-z,dy=b.y-y;
      b.lastSide=((1+grade*grade)*dx-grade*fs*dy-fs*dz)*fn*upNorm;
      b.lastLong=(dz+fs*dx+grade*dy)*fn;
    }
    return true;
  }

  /** Optional weather caution. AI chooses lower voluntary cruise and
   * larger following gaps in rain. No instantaneous speed cap: existing
   * jerk-limited control still decelerates naturally, and all collision/
   * swept scoring/bumper safeguards remain unchanged. */
  update(player,dt,surface,impactDetails=false,flow=null) {
    let flowContact=false;
    const out=this._result;out.collision=false;out.nearby=0;out.nearMisses=0;if(out.impact)delete out.impact;
    if(!player||!Number.isFinite(player.z)||!Number.isFinite(player.x))return out;
    this._wetness=surface&&surface.enabled!==false&&Number.isFinite(surface.wetness)?cap(surface.wetness,0,1):0;
    // Free roam may face either way along the route: mirror the spawn window.
    const free=player.freeRoam===true,facing=this._facing=free?routeDirection(player,this._facing):1;
    if(abs(player.z-this._z)>250)this.reset(player.z);
    dt=Number.isFinite(dt)?cap(dt,0,0.1):0;
    this._time+=dt;this._z=player.z;
    const p=this._ghost;
    p.x=player.x;p.z=player.z;p.y=roadY(p.z);p.speed=Number.isFinite(player.speed)?max(0,player.speed):0;
    const poff=p.x-roadX(p.z),slope=roadSlope(p.z),grade=roadGrade(p.z);
    const norm=1/roadMetric(p.z),upNorm=1/Math.hypot(1,grade);
    const tangent=Math.atan(slope);p.heading=Number.isFinite(player.heading)?player.heading:tangent;
    p.drift=player.driftActive===true||free;
    const travelHeading=p.drift&&Number.isFinite(player.velocityHeading)?player.velocityHeading:p.heading;
    // Use the physical velocity direction, not the nose of a sideways car.
    const sy=Math.sin(travelHeading),cy=Math.cos(travelHeading),headingNorm=1/Math.hypot(1,grade*cy);
    p.sideHalf=.915;p.longHalf=2.24;p.laneMargin=1.96;p.scoreAllowed=true;
    if(p.drift){
      const a=angle(p.heading-tangent),s=abs(Math.sin(a)),c=abs(Math.cos(a));
      // Conservative road-frame bounds of the rotated body, retained over
      // the swept step. Legacy modes keep the existing collision dimensions.
      p.sideHalf=max(.915,.915*c+2.24*s);p.longHalf=max(2.24,2.24*c+.915*s);
      p.laneMargin=1.96+max(0,p.sideHalf-.915);
      // Deliberate spins/handbrake slides do not widen a near-miss reward
      // window. Ordinary clean passes in Sport still use the normal scoring.
      p.scoreAllowed=abs(Number.isFinite(player.slipAngle)?player.slipAngle:0)<.15&&
        (Number.isFinite(player.handbrake)?player.handbrake:0)<.20&&
        (!free||player.reversing!==true&&c>.9);
    }
    // Dot product between player surface-aligned forward and the shared road
    // tangent. This correctly projects diagonal steering even on an incline.
    p.roadSpeed=p.speed*cap((slope*sy+(1+grade*grade)*cy)*norm*headingNorm,free?-1:0,1);
    const prevOffset=this._prevX-roadX(this._prevZ);
    const crossing=Number.isFinite(player.lateralSpeed)?player.lateralSpeed:
      (dt>0&&this._playerValid?(poff-prevOffset)/dt:0);
    const projected=poff+cap(crossing,-10,10)*.55;
    p.predOffset=abs(poff)<=6.62?cap(projected,-6.62,6.62):projected;
    const townOn=townTrafficEnabled(player);
    if(townOn)this._assignTown(this._wetness);
    const stonegateOn=stonegateTrafficEnabled(player);
    if(stonegateOn&&dt>0)this._assignStonegate(this._wetness);
    for(let i=0;i<this._count;i++){
      const a=this.actors[i];
      if(!a.active){this._place(a,p.z,0,0);if(!a.active)continue;}
      const dz=(a.z-p.z)*facing;
      if(dz>REAR || dz< -FAR){
        this._place(a,p.z,0,dz < -FAR && a.dir*facing<0);if(!a.active)continue;
      }
      a.brain-=dt;a.relax-=dt;
      if(a.route&&a.stonegate===true&&dt===0){if(abs(a.z-p.z)<65)out.nearby++;continue;}
      if(a.route){if(a.stonegate===true)this._driveStonegate(a,p,poff,stonegateOn,dt);else this._driveTown(a,p,poff,townOn,dt);}
      // Not an else: an aborted approach returns to ordinary AI at once.
      if(!a.route){
        if(a.brain<=0){this._think(a,p,poff);a.brain=this._range(.12,.20);}
        else if(a.target!==a.lane&&a.signalLead>0&&a.signalLead<=dt)this._think(a,p,poff);
      }
      if(a.hit&&!advanceHit(a.hit,dt)&&abs(a.hit.applied)<1e-9)this._endHit(a);
      if(a.hit&&a.hit.t<HIT_BRAKE_TIME)a.drive=min(a.drive,HIT_BRAKE);
      // Acceleration changes are eased under normal driving but hard braking is
      // immediate, otherwise a stopped tail creates a phantom accordion crash.
      const release=a.acc< -2.5?9.0:2.8;
      a.acc=a.drive< -4?a.drive:a.acc+cap(a.drive-a.acc,-dt*6.5,dt*release);
      if(this._wetness>0)a.acc=max(a.acc,-8*(1-.22*this._wetness));
      // A rear-ended car may exceed its cruise ceiling until it has slowed.
      if(a.overSpeed&&a.v<=a.desired*1.07)a.overSpeed=false;
      const oldV=a.v;a.v=cap(a.v+a.acc*dt,0,a.overSpeed?oldV:a.desired*1.07);
      const onTown=a.route==='on',onStonegate=onTown&&a.stonegate===true,metric=onTown?(onStonegate?stonegateMetric(a.z):townMetric(a.z)):roadMetric(a.z);
      let travel=(a.v+oldV)*.5*dt,zLimit=Infinity;
      // Last-resort bumper guard preserves longitudinal clearance even when a
      // leader's position has changed or braking suddenly becomes necessary.
      for(let j=0;j<this._count&&!routeHidden(a);j++){
        const b=this.actors[j];
        if(b===a||!b.active||b.dir!==a.dir||routeHidden(b)||!occupied(b,a.target)&&
          !(occupied(b,a.lane)&&abs(a.lateral-LANES[a.lane])<(a.width+b.width)*.5+.15))continue;
        const d=(b.z-a.z)*a.dir;if(d<=0||d>16)continue;
        const gap=d-(a.length+b.length)*.5;
        if(gap<travel/metric+BUMPER_GAP){
          zLimit=min(zLimit,max(0,gap-BUMPER_GAP));
          a.v=min(a.v,b.v+max(0,gap-BUMPER_GAP));a.drive=min(a.drive,0);
        }
      }
      travel=min(travel,(a.v+oldV)*.5*dt,zLimit*metric);
      // oldLat is the driven line; any impact shove is layered on top of it.
      const shoved=a.hit?a.hit.applied:0,oldLat=a.lateral-shoved,oldZ=a.z;
      const wander=a.wander*cap(a.v/5,0,1)*Math.sin(WANDER_RATE*this._time+a.phase);
      let lat=LANES[a.lane]+wander;
      if(a.target!==a.lane){
        a.signalClock+=dt;a.signalOn=(a.signalClock%.72)<.36;
        const lead=a.signalLead;
        a.signalLead=max(0,lead-dt);
        // A signalled vehicle only starts its lateral movement after the lead
        // time; progress scales to its actual forward motion. A stationary car
        // never drifts sideways just because a lane-change timer is running.
        const moving=max(0,dt-lead),rate=dt>0?cap(travel/(dt*7),0,1):0;
        a.laneTime=min(a.laneDuration,a.laneTime+moving*rate);
        const mix=clock(a.laneTime/a.laneDuration);
        lat=LANES[a.lane]+(LANES[a.target]-LANES[a.lane])*mix+wander;
      }
      // Fade the lane wander out so the street mouth is met exactly on +5.25.
      if(a.route==='approach')lat=LANES[a.lane]+wander*cap((oldZ-(a.stonegate===true?STONEGATE_Z_START:BRANCH_Z_START))/60,0,1);
      let nextLat;
      if(onTown){
        let step=onStonegate?stonegateAdvance(oldZ,travel):townAdvance(oldZ,travel);
        const hold=a.commit?Infinity:max(0,oldZ-(onStonegate?STONEGATE_HOLD_Z:TOWN_HOLD_Z));
        if(step>hold){step=hold;a.v=0;}
        a.z=oldZ-min(step,zLimit);nextLat=onStonegate?stonegateLateral(a.z):townLateral(a.z);
      } else {
        nextLat=oldLat+cap(lat-oldLat,-travel*.65,travel*.65);
        // The shove does not spend the forward travel budget.
        const z=forwardZ(a,nextLat+shoved,travel);
        a.z=oldZ+a.dir*min(abs(z-oldZ),zLimit);
      }
      a.lateral=nextLat;
      a.latV=dt>0?(nextLat-oldLat)/dt:0;a.roadV=dt>0?abs(a.z-oldZ)/dt:0;
      if(a.target!==a.lane&&a.laneTime>=a.laneDuration&&abs(lat-nextLat)<.035){
        a.lane=a.target;a.signalLead=0;a.signalClock=0;a.signalSide=0;a.signalOn=false;
      }
      if(a.route==='on'){if(a.stonegate===true){if(a.z<=STONEGATE_Z_END)this._finishStonegate(a);}else if(a.z<=BRANCH_Z_END)this._finishTown(a);}
      if(a.hit){
        if(!a.route){
          a.lateral=shovedLateral(nextLat,a.hit,LANES[a.lane],LANES[a.target],a.width,a.length);
          a.hit.applied=a.lateral-nextLat;
          if(a.hit.lateral){a.hazard=true;a.signalSide=a.hit.side;a.signalOn=(a.hit.t%.72)<.36;}
        }
      }
      this._render(a,dt);
      const dx=a.x-p.x,zc=a.z-p.z,dy=a.y-p.y;
      // Surface-level cross-track and along-track distances in an orthonormal
      // 3-D road frame. Swept collision extents remain real vehicle metres.
      // A street car turns that frame by its own branch angle (zero at both
      // mouths), so its angled path does not inflate the swept box.
      const routed=a.route==='on',fs=routed?(a.stonegate===true?roadSlope(a.z)+stonegateSlope(a.z):slope+townSlope(a.z)):slope;
      const fn=routed?1/Math.hypot(1,fs,grade):norm;
      const side=((1+grade*grade)*dx-grade*fs*dy-fs*zc)*fn*upNorm;
      const along=(zc+fs*dx+grade*dy)*fn;
      if(abs(along)<65)out.nearby++;
      if(flow&&!a.haveRelative)flow.forget(a);
      if(a.haveRelative&&this._playerValid){
        const scoreWidth=(a.width+1.83)*.5-.14;let w=scoreWidth,h=(a.length+4.48)*.5-.25;
        if(p.drift||routed){
          const frame=routed?Math.atan(fs):tangent;
          const da=angle(a.yaw-frame),as=abs(Math.sin(da)),ac=abs(Math.cos(da));
          const actorSide=max(a.width*.5,a.width*.5*ac+a.length*.5*as);
          const actorLong=max(a.length*.5,a.length*.5*ac+a.width*.5*as);
          let pSide=max(p.sideHalf,this._prevPlayerSide),pLong=max(p.longHalf,this._prevPlayerLong);
          if(routed){
            const pa=angle(p.heading-frame),s=abs(Math.sin(pa)),c=abs(Math.cos(pa));
            pSide=max(.915,.915*c+2.24*s);pLong=max(2.24,2.24*c+.915*s);
          }
          w=actorSide+pSide-.14;
          h=actorLong+pLong-.25;
        }
        if(abs(along)<24 || abs(a.lastLong)<24 || along*a.lastLong<0) {
          const touching=sweptBox(a.lastSide,a.lastLong,side,along,w,h);
          if(flow){
            flowContact ||= touching;
            flow.sample(a,-a.lastLong,-along,a.lastSide,side,w+.14,h+.25,p.speed,p.scoreAllowed&&!touching&&!a.touched);
          }
          if(touching){
            if(!a.touch && this._time-this._lastImpact>0.85) {
              out.collision=true;this._lastImpact=this._time;
              // Describe the same latched contact only after the legacy swept
              // detector said yes. Do not rerun AI or widen scoring geometry.
              if(impactDetails===true){
                out.impact=describeSweptImpact(
                  a.lastSide,a.lastLong,side,along,w,h,dt,p.speed,a.v,
                  a.model.userData.typeId,a.dir);
                // The record above is already fixed; this moves only the actor.
                this._strike(a,out.impact);
                if(!p.drift&&!routed&&a.dir<0&&out.impact?.normalAlong<-.95)this._rearLead=a;
              }
            }
            a.touch=true;a.touched=true;
          }
          if(a.touch&&(abs(side)>w+0.4||abs(along)>h+1.1)&&!touching)a.touch=false;
          if(!a.counted&&(a.lastLong<0)!==(along<0)){
            const k=cap(-a.lastLong/(along-a.lastLong),0,1);
            const cross=abs(a.lastSide+(side-a.lastSide)*k);
            if(!a.touched&&p.scoreAllowed&&p.speed>8&&cross>w+.10&&cross<scoreWidth+1.3)out.nearMisses++;
            a.counted=true;
          }
        } else a.touch=false;
      }
      a.lastSide=side;a.lastLong=along;a.haveRelative=true;
    }
    this._prevX=p.x;this._prevZ=p.z;this._playerValid=true;
    this._prevPlayerSide=p.sideHalf;this._prevPlayerLong=p.longHalf;
    if(this._ready)this._syncNearDetail();this._syncShadows();this._syncIndicators();
    if(flow)flow.finish(p.z,flowContact||out.collision);
    return out;
  }
}
