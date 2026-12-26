import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import * as T from './docs/vendor/three.module.js';
import {Traffic} from './docs/traffic.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {STONEGATE_Z_START as A,STONEGATE_Z_END as B,stonegateOffset,stonegateOffsetDeriv} from './docs/stonegate-route.js';
import {stonegateFootprintPaved} from './docs/stonegate-physics.js';
import {STONEGATE_HOLD_Z,stonegateMergeClear,stonegateMetric} from './docs/stonegate-traffic.js';
const dt=1/60,dry={wetness:0},wet={wetness:1},wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const driver=(z,o,extra={})=>({x:roadX(z)+o,z,speed:0,heading:Math.atan(roadSlope(z)),freeRoam:true,stonegateEnabled:true,...extra});
const onStreet=(z,dir,offset=0,speed=20)=>driver(z,(stonegateOffset(z)??5.25)+offset,{speed,heading:Math.atan(roadSlope(z)+(stonegateOffsetDeriv(z)??0))+(dir>0?Math.PI:0),lateralSpeed:0});
function rig(p,n=1,q='sparse'){const t=new Traffic(new T.Scene(),q);t.reset(p.z);t._count=n;return t;}
function put(t,i,z,v,route=null){const a=t.actors[i];Object.assign(a,{active:true,z,v,desired:Math.max(20,v),acc:0,drive:0,relax:1e9,brain:1e9,signalLead:0,signalSide:0,signalOn:false,laneTime:0,haveRelative:false,counted:false,touch:false,touched:false,wander:0,route,commit:false,roadV:v,latV:0});if(route)a.stonegate=true;else delete a.stonegate;a.lane=a.target=a.dir<0?3:0;a.lateral=route==='on'?stonegateOffset(z):a.dir<0?5.25:-5.25;t._render(a,0);return a;}
function move(t,a,p,surface,contact=true){const old={x:a.x,y:a.y,z:a.z,v:a.v,yaw:a.yaw},ret=t.update(p,dt,surface,contact);assert.ok(a.active,'actor recycled in active route');assert.ok(Math.hypot(a.x-old.x,a.y-old.y,a.z-old.z)<=Math.max(old.v,a.v)*dt*1.03+1e-4,'distance jump');assert.ok(Math.abs(wrap(a.yaw-old.yaw))<=.9*dt+1e-6,'yaw jump');assert.ok(a.v>=0);assert.ok(stonegateFootprintPaved(a.x,a.z,a.yaw,a.width/2,a.length/2),`footprint off rendered pavement z=${a.z} lateral=${a.lateral}`);assert.ok(Math.abs(a.model.position.y-roadY(a.z)-.01)<1e-8);return ret;}
function overlaps(a,b){const axes=o=>[[Math.cos(o.yaw),-Math.sin(o.yaw)],[Math.sin(o.yaw),Math.cos(o.yaw)]];const aa=axes(a),bb=axes(b),dx=b.x-a.x,dz=b.z-a.z;return [...aa,...bb].every(([x,z])=>{const r=o=>{const v=axes(o);return Math.abs(x*v[0][0]+z*v[0][1])*o.width/2+Math.abs(x*v[1][0]+z*v[1][1])*o.length/2;};return Math.abs(dx*x+dz*z)<r(a)+r(b)-.005;});}
// Exact V160 baseline parity with no Stonegate opt-in, including inside its window.
const baselineSource=execFileSync('git',['show','6e7ba24ccde4a45f84ff8609387e7bb435a5adfd:docs/traffic.js'],{encoding:'utf8'}).replace(/from '\.\/([^']+)'/g,(_,p)=>`from '${new URL('./docs/'+p,import.meta.url).href}'`);
const {Traffic:Baseline}=await import('data:text/javascript,'+encodeURIComponent(baselineSource));
const snapshot=t=>[t._seed,t._indicators.count,...t.actors.map(a=>[a.active,a.x,a.y,a.z,a.v,a.yaw,a.lateral,a.lane,a.target,a.route,a.brakeState,a.signalOn,a.signalSide])];
for(const disabled of [undefined,false,1]){const runs=[new Baseline(new T.Scene(),'sparse'),new Traffic(new T.Scene(),'sparse')];for(const t of runs)t.reset(-6700);for(let i=0;i<900;i++){const p=driver(-6700-i*.2,-5.25,{stonegateEnabled:disabled,speed:12});const r=runs.map(t=>({...t.update(p,dt,dry,true)}));assert.deepEqual(r[1],r[0]);assert.deepEqual(snapshot(runs[0]),snapshot(runs[1]));}}
console.log('PASS disabled flag exact V160 behavior within Stonegate');
for(const surface of [dry,wet]){
 const p0=driver(A+100,-5.25),t=rig(p0);const a=put(t,0,A+115,16),identity=a.model,pool=t.actors.length;let entered=false,peak=false,done=false,steps=0;
 for(let i=0;i<5000&&!done;i++){const p=driver(a.z+40,-5.25),r=move(t,a,p,surface);assert.equal(r.collision,false);assert.equal(r.nearMisses,0);assert.equal(a.model,identity);assert.equal(t.actors.length,pool);assert.equal(a.dir,-1);assert.equal(a.lane,3);assert.equal(a.target,3);steps++;
  if(a.route==='on'&&a.stonegate){entered=true;peak||=a.lateral>23.8;}
  done=entered&&!a.route&&a.z<B-10;
 }
 assert.ok(entered&&peak&&done,JSON.stringify({entered,peak,done,z:a.z,route:a.route,commit:a.commit,surface}));assert.ok(!a.stonegate&&Math.abs(a.lateral-5.25)<.05);console.log('PASS complete natural actor traverse (wetness '+surface.wetness+'), '+steps+' ticks');
}
for(const surface of [dry,wet]){
 const p=driver(B+170,-5.25),t=rig(p,3),a=put(t,0,B+100,8,'on'),b=put(t,2,B+220,22);put(t,1,B+25,20);
 let stopped=false,entered=false,done=false;for(let i=0;i<4200&&!done;i++){move(t,a,p,surface);if(b.active)assert.equal(overlaps(a,b),false,'NPC overlap');if(!a.commit&&a.route){assert.ok(a.z>=STONEGATE_HOLD_Z-1e-6);stopped||=a.v<.6;}if(a.commit)entered=true;done=!a.route&&a.z<=B;}
 assert.ok(stopped&&entered&&done,JSON.stringify({stopped,entered,done,z:a.z,commit:a.commit,bz:b.z,wet:surface.wetness}));console.log('PASS wetness '+surface.wetness+' waits and safely rejoins behind existing C1 actor');
}
const opposing={z:STONEGATE_HOLD_Z-50,v:-24,length:4.55};assert.equal(stonegateMergeClear({z:STONEGATE_HOLD_Z,v:0,length:4.6},[opposing],0),false);
console.log('PASS opposing player on C1 prevents merge commitment');
for(const surface of [dry,wet])for(const dir of [-1,1])for(const nearMiss of [false,true]){
 let pz=dir<0?-6695:-6745;const t=rig(onStreet(pz,dir)),a=put(t,0,-6720,9,'on');let impacts=0,near=0;let actualImpact=null;
 for(let i=0;i<210;i++){const p=onStreet(pz,dir,nearMiss?2.12:0,26),r=move(t,a,p,surface,true);const tile=Math.floor(a.z/192),pt=Math.floor(p.z/192);assert.ok(tile>=pt-(dir<0?3:1)&&tile<=pt+(dir<0?1:3),'both heading senses low stream window');if(r.collision){impacts++;actualImpact=r.impact;}near+=r.nearMisses;pz+=dir*26*dt/stonegateMetric(pz);}
 if(nearMiss){assert.equal(impacts,0,'phantom near-miss collision');assert.equal(near,1,`near miss count ${near} dir=${dir}`);}else{assert.equal(impacts,1,`contact count ${impacts} dir=${dir}`);assert.ok(actualImpact);assert.equal(actualImpact.actorDirection,-1);assert.equal(actualImpact.actorType,a.type);assert.equal(near,0);}
 console.log('PASS actual '+(nearMiss?'near miss':'collision')+' for player dir '+dir+' wetness '+surface.wetness);
}
{
 const p=driver(-6720,5.25,{speed:26}),t=rig(p),a=put(t,0,-6720,9,'on');for(let i=0;i<120;i++){const r=move(t,a,p,dry,true);assert.equal(r.collision,false);assert.equal(r.nearMisses,0);}
 console.log('PASS no false C1 contact or near miss while branch diverged');
}
{
 const p=driver(-6720,-5.25),t=rig(p,18,'high'),a=put(t,0,-6720,9,'on'),model=a.model,before=[a.x,a.z,a.yaw,a.v,a.route,a.stonegate];
 t.update(p,0,dry,true);assert.deepEqual([a.x,a.z,a.yaw,a.v,a.route,a.stonegate],before);t.setQuality('sparse');assert.equal(a.model,model);assert.deepEqual([a.x,a.z,a.yaw,a.v,a.route,a.stonegate],before);t.setQuality('high');assert.equal(a.model,model);assert.deepEqual([a.x,a.z,a.yaw,a.v,a.route,a.stonegate],before);
 t._count=1;for(let i=0;i<2400&&a.route;i++)move(t,a,driver(a.z+40,-5.25,{stonegateEnabled:false,freeRoam:false}),dry);assert.ok(!a.route&&!a.stonegate&&a.z<=B);
 t.reset(-6720);assert.equal(a.route,null);assert.equal(a.stonegate,undefined);assert.ok(Math.abs(a.z+6720)>=28);
 console.log('PASS pause, min/high density identity, route opt-out finishes, explicit reset safe spawn');
}
// Actual opposing C1 player travels through the merge region before commitment,
// then stops sufficiently behind the actor; no fabricated pure-helper pass.
for(const surface of [dry,wet]){
 let pz=B-80;const t=rig(driver(pz,5.25)),a=put(t,0,B+100,8,'on');let blocked=false,stopped=false,done=false;
 for(let i=0;i<3600&&!done;i++){
  const moving=pz<B+100,player=driver(pz,5.25,{heading:Math.atan(roadSlope(pz))+Math.PI,speed:moving?20:0});
  const ret=move(t,a,player,surface,true);assert.equal(ret.collision,false,'phantom C1 head-on collision on separate branch');assert.equal(ret.nearMisses,0);
  if(!a.commit&&a.route&&pz<B+75){blocked=true;assert.ok(a.z>=STONEGATE_HOLD_Z-1e-6);stopped||=a.v<.6;}
  if(a.commit&&a.route)assert.ok(pz>B+75,'committed with opposing player in merge corridor');
  done=!a.route&&a.z<=B;if(moving)pz=Math.min(B+100,pz+20*dt);
 }
 assert.ok(blocked&&stopped&&done,JSON.stringify({blocked,stopped,done,z:a.z,pz,wetness:surface.wetness}));console.log('PASS actual opposing C1 player clears before Stonegate merge wetness '+surface.wetness);
}
for(const surface of [dry,wet]){
 const t=new Traffic(new T.Scene(),'high'),start=A+350;t.reset(start);let ridden=0,steps=0,actor=null,done=false;
 for(let i=0;i<8400;i++){
  const p=driver(start-9*i*dt,1.75,{speed:9});
  const previous=t.actors.filter(a=>a.active&&a.stonegate&&a.route==='on').map(a=>({a,x:a.x,y:a.y,z:a.z,v:a.v,model:a.model}));
  t.update(p,dt,surface,true);
  for(const prev of previous){const a=prev.a,relative=prev.z-p.z;
    assert.equal(a.model,prev.model);
    if(relative<=146&&relative>=-530){assert.ok(Math.hypot(a.x-prev.x,a.y-prev.y,a.z-prev.z)<=Math.max(a.v,prev.v)*dt*1.03+1e-4,'natural actor position jump in active window');if(!a.route){assert.ok(a.z<=B&&prev.z>=B,'implicit route change before endpoint');done=true;}}
    else if(!a.route)assert.ok(Math.abs(a.z-p.z)>=28,'recycled actor spawned close');
  }
  const routed=t.actors.filter(a=>a.active&&a.stonegate===true);assert.ok(routed.length<=1);assert.equal(t.actors.length,18);
  for(const a of routed){assert.ok(a.i<6&&a.dir===-1&&a.lane===3);if(a.route==='on'){
    const tile=Math.floor(a.z/192),playerTile=Math.floor(p.z/192);assert.ok(tile===-36||tile===-35);assert.ok(tile>=playerTile-3&&tile<=playerTile+1,'route actor outside stable low-tier desired stream');
    assert.ok(stonegateFootprintPaved(a.x,a.z,a.yaw,a.width/2,a.length/2));
    for(const b of t.actors)if(b!==a&&b.active)assert.equal(overlaps(a,b),false,'normal 18-actor traffic overlap');
    if(!actor){actor=a; ridden++;}else if(actor!==a){ridden++; actor=a;}steps++;
  }}
 }
 assert.ok(ridden>0&&steps>120&&done,`normal traffic failed route lifetime ${ridden}/${steps}/${done}, wetness ${surface.wetness}`);
 console.log('PASS ordinary 18-actor flow, real route/body overlap, low desired stream window, wetness '+surface.wetness+' '+steps+' routed ticks');
}
{
 const runs=[new Baseline(new T.Scene(),'sparse'),new Traffic(new T.Scene(),'sparse')];for(const t of runs)t.reset(-600);for(let i=0;i<900;i++){const p=driver(-600-i*.2,5.25,{speed:12,stonegateEnabled:true});const ret=runs.map(t=>({...t.update(p,dt,dry,true)}));assert.deepEqual(ret[0],ret[1]);assert.deepEqual(snapshot(runs[0]),snapshot(runs[1]));}
 console.log('PASS Stonegate enabled but distant, exact V160 C1 behavior');
}

{
 const t=new Traffic(new T.Scene(),'high'),start=A+350;t.reset(start);let recycled=false;
 for(let i=0;i<5000&&!recycled;i++){
  const p=driver(start-14*i*dt,1.75,{speed:14});
  const previous=t.actors.filter(a=>a.active&&a.stonegate&&a.route==='on').map(a=>({a,z:a.z,model:a.model}));
  t.update(p,dt,wet,true);
  for(const prev of previous){const a=prev.a,relative=prev.z-p.z;if(!a.route&&relative>146){assert.equal(a.model,prev.model);assert.equal(a.stonegate,undefined);assert.ok(Math.abs(a.z-p.z)>=28);recycled=true;}}
 }
 assert.ok(recycled,'fixture must actually exercise out-of-view cleanup');
 console.log('PASS fast wet player outruns waiting branch actor; normal distant recycle, no close spawn, not counted as exit');
}
{
 const t=new Traffic(new T.Scene(),'high'),sizes=[...new Map(t.actors.map(a=>[a.type,{type:a.type,width:a.width,length:a.length}])).values()];assert.equal(sizes.length,5);
 for(const size of sizes){let rejectedOuter=0;for(let z=B;z<=A;z+=.25){const h=Math.atan(roadSlope(z)+stonegateOffsetDeriv(z)),x=roadX(z)+stonegateOffset(z),normalX=Math.cos(h),normalZ=-Math.sin(h);assert.ok(stonegateFootprintPaved(x,z,h,size.width/2,size.length/2),`${size.type} centreline outside actual clipped ribbon`);if(!stonegateFootprintPaved(x+1.5*normalX,z+1.5*normalZ,h,size.width/2,size.length/2))rejectedOuter++;}assert.ok(rejectedOuter>50,'old constant outer NPC lane would not fit tapered mouth');}
 assert.ok(stonegateOffset(STONEGATE_HOLD_Z)-5.25>5.9);assert.ok(stonegateOffset(B+24)-5.25<1);
 console.log('PASS 6,725 exact rendered-pavement centreline poses, all five pool classes; constant outer lane rejected, Stonegate-specific hold separation');
}
{
 const runs=[new Baseline(new T.Scene(),'sparse'),new Traffic(new T.Scene(),'sparse')];for(const t of runs)t.reset(-6700);for(let i=0;i<900;i++){const p=driver(-6700-i*.2,5.25,{speed:12,stonegateEnabled:true,freeRoam:false});assert.deepEqual({...runs[0].update(p,dt,dry,true)},{...runs[1].update(p,dt,dry,true)});assert.deepEqual(snapshot(runs[0]),snapshot(runs[1]));}console.log('PASS Stonegate flag in non-free-roam never activates NPC route; C1 baseline exact');
}
