// V131: struck traffic reacts to contact.
// Run from repository root: node qa-v131-traffic-impact-reaction.mjs
// The parity test reads the V126 traffic.js with `git show`.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import * as T from './docs/vendor/three.module.js';
import {Traffic} from './docs/traffic.js';
import {roadX,roadSlope} from './docs/road.js';
import {branchOffset,branchOffsetDeriv} from './docs/town-route-graph.js';
import {startHit,advanceHit,MAX_SHOVE,MAX_KICK,HIT_TIME} from './docs/traffic-dynamics.js';

const BASE='2911839a8f123b69e4fdc97fe55bae3eb81b2ae8';
let failed=0;
const test=async(name,fn)=>{try{await fn();console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+'\n',e.stack||e);}};
const dry={wetness:0};
const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));
const laneX=[-5.25,-1.75,1.75,5.25];
const player=(z,offset,dir,speed)=>({x:roadX(z)+offset,z,speed,freeRoam:true,
  heading:Math.atan(roadSlope(z))+(dir>0?Math.PI:0)});

function put(t,i,dir,lane,z,v){
  const a=t.actors[i];
  Object.assign(a,{active:true,dir,lane,target:lane,z,v,desired:Math.max(14,v),acc:0,drive:0,relax:1e9,brain:1e9,
    signalLead:0,signalSide:0,signalOn:false,laneTime:0,haveRelative:false,counted:false,touch:false,touched:false,
    wander:0,route:null,commit:false,roadV:v,latV:0,hit:null,hazard:false,overSpeed:false});
  a.lateral=laneX[lane];t._z=z;t._render(a,0);return a;
}
function rig(z,count=1){
  const t=new Traffic(new T.Scene(),'sparse');t.reset(z);t._count=count;return t;
}
/** Body stays inside its lane, pose stays bounded. */
function contained(a){
  const yaw=wrap(a.yaw-Math.atan(roadSlope(a.z))-(a.dir>0?Math.PI:0));
  assert.ok(Math.abs(yaw)<=MAX_KICK+.02,'yaw kick '+yaw);
  const shift=a.lateral-laneX[a.lane];
  assert.ok(Math.abs(shift)<=MAX_SHOVE+1e-6,'shove '+shift);
  const extent=a.width*.5*Math.cos(yaw)+a.length*.5*Math.abs(Math.sin(yaw));
  assert.ok(Math.abs(shift)+extent<=1.75+.02,'left lane '+(Math.abs(shift)+extent));
}
/** Drive the player into the actor; returns the collision result data. */
function ram(t,a,dt,start,offset,playerDir,speed){
  let z=start;
  for(let i=0;i<120;i++){
    const before=a.v,r=t.update(player(z,offset,playerDir,speed),dt,dry,true);
    if(r.collision){assert.ok(r.impact);return {z,before,impact:r.impact};}
    z+=playerDir*speed*dt;
  }
  assert.fail('no contact');
}

for(const dir of [-1,1])for(const dt of [1/60,.1]){
  const lane=dir<0?3:0,label=(dir<0?'southward':'northward')+' dt '+dt.toFixed(3);

  await test(label+': rear hit speeds the struck car up, no overlap, then recovers',()=>{
    const t=rig(-300,2),a=put(t,0,dir,lane,-300,10),lead=put(t,1,dir,lane,-300+dir*15,6);
    const hit=ram(t,a,dt,a.z-dir*9,laneX[lane],dir,32);
    assert.ok(a.v>hit.before+2,'not pushed '+hit.before+' -> '+a.v);
    assert.equal(hit.impact.actorDirection,dir);
    let braked=false,flashed=false;
    const parked=player(a.z-dir*60,14,dir,0);
    for(let i=0;i<Math.ceil((HIT_TIME+1)/dt);i++){
      t.update(parked,dt,dry,true);
      assert.ok((lead.z-a.z)*dir>(lead.length+a.length)*.5,'overlap '+(lead.z-a.z)*dir);
      assert.ok(a.v>=0);contained(a);
      braked||=a.brakeState;flashed||=a.hazard&&a.signalOn;
    }
    assert.ok(braked&&flashed);
    assert.equal(a.hit,null);assert.equal(a.hazard,false);assert.equal(a.signalSide,0);assert.equal(a.signalOn,false);
    assert.ok(Math.abs(a.lateral-laneX[lane])<.05);
  });

  await test(label+': head-on slows and never reverses',()=>{
    const t=rig(-300),a=put(t,0,dir,lane,-300,6);
    const hit=ram(t,a,dt,a.z+dir*14,laneX[lane],-dir,30);
    assert.ok(a.v<hit.before&&a.v>=0);
    let z=a.z;
    const parked=player(a.z+dir*60,14,dir,0);
    for(let i=0;i<Math.ceil(2/dt);i++){
      t.update(parked,dt,dry,true);
      assert.ok(a.v>=0&&(a.z-z)*dir>=-1e-9,'reversed');z=a.z;contained(a);
    }
  });

  for(const from of [-1,1])await test(label+': side hit from '+from+' shoves away, stays in lane, returns',()=>{
    const t=rig(-300),a=put(t,0,dir,lane,-300,15);
    let offset=laneX[lane]+from*3,contact=false;
    for(let i=0;i<400&&!contact;i++){
      contact=t.update(player(a.z,offset,dir,15),dt,dry,true).collision;
      if(!contact)offset-=from*3*dt;
    }
    assert.ok(contact);
    let peak=0;
    const parked=player(a.z-dir*60,14,dir,0);
    for(let i=0;i<Math.ceil((HIT_TIME+1)/dt);i++){
      t.update(parked,dt,dry,true);contained(a);
      peak=Math.max(peak,(laneX[lane]-a.lateral)*from);
    }
    assert.ok(peak>.1,'no shove '+peak);
    assert.equal(a.hit,null);assert.ok(Math.abs(a.lateral-laneX[lane])<.05);
  });
}

await test('town route reaction is longitudinal only',()=>{
  const z=-3740,dt=1/60,t=rig(z),a=put(t,0,-1,3,z,6);
  a.route='on';a.lateral=branchOffset(z);t._render(a,0);
  let pz=z+9,contact=false;
  for(let i=0;i<300&&!contact;i++){
    const before=a.v;
    contact=t.update({x:roadX(pz)+branchOffset(pz),z:pz,speed:24,freeRoam:true,townBranchEnabled:true,
      heading:Math.atan(roadSlope(pz)+branchOffsetDeriv(pz))},dt,dry,true).collision;
    if(contact)assert.ok(a.v>before);
    pz-=24*dt;
  }
  assert.ok(contact&&a.hit&&!a.hit.lateral);
  for(let i=0;i<120&&a.route==='on';i++){
    t.update(player(a.z+60,14,-1,0),dt,dry,true);
    assert.ok(Math.abs(a.lateral-branchOffset(a.z))<1e-6);assert.equal(a.hazard,false);
  }
});

await test('pulse bounds, repeat hit continuity and barely-closing contact',()=>{
  const event={normalSide:1,normalAlong:0,closing:150,offsetSide:1,offsetAlong:1,actorType:'apex'};
  const a={v:3,dir:1,hit:null};
  a.hit=startHit(a,event,true);
  for(let i=0;i<5;i++){advanceHit(a.hit,.1);assert.ok(Math.abs(a.hit.offset)<=MAX_SHOVE&&Math.abs(a.hit.yaw)<=MAX_KICK);}
  const held=a.hit.offset,again=startHit(a,event,true);
  assert.equal(again.offset,held);
  assert.equal(startHit(a,{...event,closing:.1},true),null);
  const b={v:3,dir:1,hit:null};
  startHit(b,{...event,normalSide:0,normalAlong:-1},true);assert.equal(b.v,0);
});

await test('hazards respect the indicator instance capacity',()=>{
  const t=new Traffic(new T.Scene(),'high');t.reset(0);
  for(const a of t.actors)Object.assign(a,{active:true,z:0,signalOn:true,signalSide:1,hazard:true});
  t._z=0;t._syncIndicators();assert.equal(t._indicators.count,36);
  for(const a of t.actors.slice(1))a.signalOn=false;
  t._syncIndicators();assert.equal(t._indicators.count,4);
});

await test('no contact: reaction system preserves trajectory and RNG with the same curve comfort',async()=>{
  const docs=new URL('./docs/',import.meta.url);
  // V136 changes ordinary curve trajectories by design. Apply only its exact
  // _sense change to the frozen V126 source, leaving collision response absent.
  const raw=execFileSync('git',['show',BASE+':docs/traffic.js'],{encoding:'utf8',cwd:new URL('.',import.meta.url)});
  const old='    return accel(a.v,desired,front,frontV,headway,a.maxAccel,wet);';
  assert.equal(raw.split(old).length,2);
  const patched="import {curveAccel} from './traffic-curve-speed.js';\n"+raw.replace(old,
    '    const follow=accel(a.v,desired,front,frontV,headway,a.maxAccel,wet);\n    return a.route?follow:min(follow,curveAccel(a.z,a.dir,a.v,a.type,a.maxAccel,wet));');
  const source=patched.replace(/from '\.\/([^']+)'/g,(_,path)=>"from '"+new URL(path,docs).href+"'");
  const {Traffic:Base}=await import('data:text/javascript,'+encodeURIComponent(source));
  const snap=t=>[t._seed,t._indicators.count,...t.actors.map(a=>[a.active,a.x,a.y,a.z,a.v,a.yaw,a.lateral,a.lane,a.target,
    a.route,a.brakeState,a.signalOn,a.signalSide])];
  const runs=[new Base(new T.Scene(),'high'),new Traffic(new T.Scene(),'high')];
  for(const t of runs)t.reset(-3550);
  for(let i=0;i<3600;i++){
    const dt=i%600<540?1/60:.1,p=player(-3550,14,-1,0);
    const results=runs.map(t=>{const r=t.update(p,dt,dry,true);assert.equal(r.collision,false);return {...r};});
    assert.deepEqual(results[1],results[0]);assert.deepEqual(snap(runs[1]),snap(runs[0]));
  }
});

if(failed){console.error(failed+' failed');process.exitCode=1;}
