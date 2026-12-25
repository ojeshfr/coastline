import assert from 'node:assert/strict';import * as T from './docs/vendor/three.module.js';
import {landmarkDefinitions,groveSightlines,createLandmarkGroves,appendGrovePool} from './docs/landmark-groves.js';import {roadX} from './docs/road.js';
for(let id=-100;id<=20;id++){const phase=(((-id%18)+18)%18);assert.equal(landmarkDefinitions(id).length,phase===11?2:phase===12?1:0);}
const id=-11,z0=id*192,plant=(slot,o,local,h,w)=>[slot,roadX(z0+local)+o,1,z0+local,w,h,.4,.9];
const plants=[plant(0,19,144,9,6),plant(1,21,160,11,8),plant(3,26,157,14,6),plant(0,18,71,9,7),plant(1,19,89,10,7),plant(4,25,84,13,6)];
const opt={id,z0,plants,groundcover:[],rocks:[],retainingSite:null,roadX,surface:()=>1,zoneAt:()=>({wood:1,bridge:0,village:0,cut:0}),allowed:()=>true,water:-11.6};
const immutable=structuredClone(plants),g=createLandmarkGroves(opt);assert.deepEqual(plants,immutable);assert(g.members.length>=9);assert.equal(g.groups.length,2);assert.deepEqual(createLandmarkGroves(opt),g);
for(const r of g.groups){assert(r.anchors.every(i=>plants[i][0]<5));assert(r.minEdge>=2.65&&r.minSight>=2.10);for(const [,x,y,z,w,h,a] of g.members.slice(r.start,r.start+r.count)){const o=x-roadX(z);assert(y===1-.048&&w>0&&h>0);const d=groveSightlines(x,z,w,a,roadX);assert(d.edge>=2.65&&d.sight>=2.1);if(r.name==='Grove window'&&o<r.centerO+1)assert(Math.abs(z-r.centerZ)>6);}}
for(const overrides of [{allowed:()=>false},{surface:()=>-20},{surface:(x,z)=>1000+x*20},{zoneAt:()=>({wood:.2,bridge:0,village:0,cut:0})},{zoneAt:()=>({wood:1,bridge:.8,village:0,cut:0})},{zoneAt:()=>({wood:1,bridge:0,village:.75,cut:0})},{zoneAt:()=>({wood:1,bridge:0,village:0,cut:.8})},{plants:[]}])assert.equal(createLandmarkGroves({...opt,...overrides}).members.length,0);
const wall={start:z0+132,end:z0+180,off:15};
for(const [,x,y,z,w] of createLandmarkGroves({...opt,retainingSite:wall}).members){const half=w*.6;assert(!(z+half>=wall.start&&z-half<=wall.end&&Math.abs(x-roadX(z)-wall.off)<half+.88));}
const geo=new T.PlaneGeometry(1,1),mat=new T.MeshBasicMaterial(),m=new T.InstancedMesh(geo,mat,5),obj=new T.Object3D(),col=new T.Color();m.count=2;
obj.position.set(4,1,2);obj.updateMatrix();m.setMatrixAt(0,obj.matrix);obj.position.set(5,0,-1);obj.updateMatrix();m.setMatrixAt(1,obj.matrix);m.setColorAt(0,col.setRGB(.8,.9,.7));m.setColorAt(1,col.setRGB(.6,.8,.9));
const origM=m.instanceMatrix.array.slice(0,32),origC=m.instanceColor.array.slice(0,6);
const w={foliage:[null,null,null,null,null,m],quality:'high',obj,col,tiles:new Map([[id,{landmarkGroves:g}]])};
m.castShadow=true;appendGrovePool(w,id);assert.equal(m.count,2);
m.castShadow=false;w.quality='low';appendGrovePool(w,id);assert.equal(m.count,2);
w.quality='high';appendGrovePool(w,id);assert.equal(m.count,5);assert.deepEqual(m.instanceMatrix.array.slice(0,32),origM);assert.deepEqual(m.instanceColor.array.slice(0,6),origC);assert(!m.castShadow);geo.dispose();mat.dispose();m.dispose();
console.log('PASS authored landmark templates, deterministic real-tree anchors, reserved habitat and retaining-site reject, full-card road/chord bounds, window gap, exact original instance-prefix priority and Low/shadow/cap guards (no new draw).');