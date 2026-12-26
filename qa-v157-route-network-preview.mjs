import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {roadX,roadMetric,roadSlope} from './docs/road.js';
import {buildRoutePreview,HudPresenter} from './docs/hud-v8.js';
import {townNavRoute} from './docs/driving.js';
import {BRANCH_ID,BRANCH_Z_START,BRANCH_Z_END} from './docs/town-route-graph.js';
import {SPUR_ID,SPUR_Z_START,SPUR_Z_END} from './docs/ridge-spur-route.js';
import {STONEGATE_ID,STONEGATE_Z_START,STONEGATE_Z_END} from './docs/stonegate-route.js';
import {connectedTownRoadX,connectedTownRoadMetric} from './docs/town-branch-physics.js';
import {connectedRidgeSpurRoadX,connectedRidgeSpurRoadMetric} from './docs/ridge-spur-physics.js';
import {connectedStonegateRoadX,connectedStonegateRoadMetric,connectedStonegateRoadTangent} from './docs/stonegate-physics.js';
import {routeNetworkMask} from './docs/route-network-preview.js';
const roads=[{id:BRANCH_ID,flag:'townBranchEnabled',a:BRANCH_Z_START,b:BRANCH_Z_END,roadX:connectedTownRoadX,metric:connectedTownRoadMetric},{id:SPUR_ID,flag:'ridgeSpurEnabled',a:SPUR_Z_START,b:SPUR_Z_END,roadX:connectedRidgeSpurRoadX,metric:connectedRidgeSpurRoadMetric},{id:STONEGATE_ID,flag:'stonegateEnabled',a:STONEGATE_Z_START,b:STONEGATE_Z_END,roadX:connectedStonegateRoadX,metric:connectedStonegateRoadMetric}];
const pose=(z,dir=1,over={})=>({x:roadX(z)+5.25,z,offset:5.25,heading:Math.atan(roadSlope(z))+(dir<0?Math.PI:0),freeRoam:true,...over});
const preview=(sim,provider={roadX,roadMetric,id:'c1-main'})=>buildRoutePreview({sim,roadX:provider.roadX,roadMetric:provider.roadMetric,activeRouteId:provider.id});
const plain=(sim,p={roadX,roadMetric})=>buildRoutePreview({sim,roadX:p.roadX,roadMetric:p.roadMetric});
const base=r=>{const {network,...primary}=r;return primary;};
const independentDistance=(a,b,m)=>{const n=Math.ceil(Math.abs(b-a)/.1),dz=(b-a)/n;let total=0;for(let i=0;i<n;i++)total+=Math.abs(dz)*(m(a+i*dz)+m(a+(i+1)*dz))*.5;return total;};
for(const r of roads)for(const dir of [1,-1]){
 const entry=dir>0?r.a:r.b,z=entry+85*dir,sim=pose(z,dir,{[r.flag]:true}),map=preview(sim),alt=map.network?.alternate[0];
 assert.deepEqual(base(map),plain(sim),`${r.id} arrow or active path changed`);
 assert.equal(map.network.alternate.length,1);assert.equal(alt.id,r.id);assert.ok(alt.zMin>=r.b&&alt.zMax<=r.a&&alt.zMax>alt.zMin);
 assert.equal(map.network.cue.id,r.id);assert.equal(map.network.cue.junctionZ,entry);assert.ok(Math.abs(map.network.cue.metres-independentDistance(z,entry,roadMetric))<.002,'cue must reflect physical route metres, not z distance');
 // Alternate sampled from true branch coordinates; every screen coordinate
 // below is independently projected from the finite z interval.
 const coords=[...alt.path.matchAll(/[ML](-?\d+\.\d+) (-?\d+\.\d+)/g)].map(m=>[+m[1],+m[2]]),n=Math.ceil((alt.zMax-alt.zMin)/4),h=Math.atan((roadX(z+.25)-roadX(z-.25))/.5)+(dir<0?Math.PI:0);
 assert.equal(coords.length,n+1);for(let i=0;i<=n;i++){const q=i===n?alt.zMax:alt.zMin+(alt.zMax-alt.zMin)*i/n,dx=r.roadX(q)-sim.x,dz=q-sim.z;assert.ok(Math.abs(coords[i][0]-(66+.34*(dx*Math.cos(h)-dz*Math.sin(h))))<=.051);assert.ok(Math.abs(coords[i][1]-(70+.34*(dx*Math.sin(h)+dz*Math.cos(h))))<=.051);}
 assert.equal(preview({...sim,[r.flag]:false}).network,undefined);
 assert.deepEqual(preview({...sim,[r.flag]:false}),plain({...sim,[r.flag]:false}));
 assert.equal(preview({...sim,freeRoam:false}).network,undefined);
 assert.equal(preview(pose(entry+400*dir,dir,{[r.flag]:true})).network,undefined);
 const middle=pose((r.a+r.b)/2,dir,{[r.flag]:true});assert.ok(preview(middle).network?.alternate.length);assert.equal(preview(middle).network.cue,null,'already passed entry, not a false fork cue');
}
console.log('PASS all 3 live branches both heading directions, finite exact geometry, truthful cues, disabled/far/legacy primary exact');
for(const dir of [1,-1]){
 const z=dir>0?STONEGATE_Z_END+100:STONEGATE_Z_START-100,sim=pose(z,dir,{x:connectedStonegateRoadX(z),offset:connectedStonegateRoadX(z)-roadX(z),heading:connectedStonegateRoadTangent(z)+(dir<0?Math.PI:0),stonegateEnabled:true,stonegateRoute:true}),nav=townNavRoute(sim),map=preview(sim,nav);
 assert.equal(nav.id,STONEGATE_ID);assert.deepEqual(base(map),plain(sim,nav));assert.equal(map.network.alternate[0].id,'c1-main');assert.equal(map.network.cue.label,'C1 rejoin');assert.equal(map.network.cue.junctionZ,dir>0?STONEGATE_Z_END:STONEGATE_Z_START);assert.ok(Math.abs(map.network.cue.metres-independentDistance(z,map.network.cue.junctionZ,connectedStonegateRoadMetric))<.002);
 assert.equal(preview({...sim,stonegateEnabled:false},nav).network,undefined);
}
console.log('PASS Stonegate active nav both directions: actual C1 rejoin, unchanged primary arrow/path');
const els=new Map(),node=()=>({hidden:true,dataset:{},attrs:{},textContent:'',setAttribute(k,v){this.attrs[k]=v;}}),doc={getElementById(id){if(!els.has(id))els.set(id,node());return els.get(id);}};
const hud=new HudPresenter(doc,{initialMode:'full',storage:null});
const sim=pose(STONEGATE_Z_START+80,1,{stonegateEnabled:true});hud.update({sim,roadX,roadMetric,routeName:'Road ahead',activeRouteId:'c1-main'});
assert.ok(els.get('routePathAlternate').attrs.d);assert.equal(els.get('routeCue').hidden,false);assert.match(els.get('routeCue').textContent,/^Stonegate · [0-9]+ m$/);
const primary=els.get('routePathLine').attrs.d,arrow=els.get('routePlayer').attrs.transform;
sim.stonegateEnabled=false;hud.update({sim});assert.equal(els.get('routePathAlternate').attrs.d,'');assert.equal(els.get('routeCue').hidden,true);assert.equal(els.get('routePathLine').attrs.d,primary);assert.equal(els.get('routePlayer').attrs.transform,arrow);
assert.equal(routeNetworkMask(sim),'');
console.log('PASS HUD cache invalidates on flag change, no stale alternate or cue, primary arrow unchanged');
const main=readFileSync(new URL('./docs/main.js',import.meta.url),'utf8'),css=readFileSync(new URL('./docs/style.css',import.meta.url),'utf8');assert.match(main,/routeName:nav.routeName,activeRouteId:nav.id/);assert.match(css,/\.key-hints,\.route-preview\{display:none\}/);assert.match(css,/\.route-cue\[hidden\]\{display:none\}/);
console.log('PASS main supplies real route ID, mobile existing hide preserved');
let outsideActive=0;
for(const dir of [1,-1]){
 const z=(STONEGATE_Z_START+STONEGATE_Z_END)/2,exit=dir>0?STONEGATE_Z_END:STONEGATE_Z_START;
 if(independentDistance(z,exit,connectedStonegateRoadMetric)<=180)continue;
 const sim=pose(z,dir,{x:connectedStonegateRoadX(z),offset:24,heading:connectedStonegateRoadTangent(z)+(dir<0?Math.PI:0),stonegateEnabled:true,stonegateRoute:true});
 assert.equal(preview(sim,townNavRoute(sim)).network.cue,null);outsideActive++;
}
assert.ok(outsideActive>0,'fixture must cover a physically out-of-range exit');
console.log('PASS active branch exit outside physical 180m range does not invent a cue');
