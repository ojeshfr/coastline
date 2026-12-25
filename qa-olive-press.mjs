import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {planOlivePress,addOlivePress} from './docs/olive-press.js';
const url=new URL('./docs/world.js',import.meta.url),src=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {Batch,drawTerrain,tileSurface,makeTile,roadX,roadSlope,terrainAt,box,tint,mult};').toString('base64'));
const id=-21,z0=id*192,z=-3904,o=22.3,terrain={mobile:false,ground:new m.Batch(),road:new m.Batch()};m.drawTerrain(terrain,z0,false);
const batch=new m.Batch(true);batch.surface=(x,z)=>m.tileSurface(terrain,z0,x,z);
const ctx={roadX:m.roadX,roadSlope:m.roadSlope,terrainAt:m.terrainAt},s=planOlivePress(batch,o,z,ctx);assert(s);assert(s.max-s.min<.54&&s.minOff>16.0&&s.maxOff<29.4);
assert.equal(planOlivePress({},o,z,{...ctx,terrainAt:(_b,o)=>o*2.2}),null);assert.equal(planOlivePress({},8,z,{...ctx,terrainAt:()=>0}),null);
const p=addOlivePress(batch,s,{box:m.box,tint:m.tint,mult:m.mult});assert.equal(p.first,0);assert.equal(p.vertexCount,batch.p.length/3);assert.equal(p.triangles,batch.i.length/3);assert.ok(p.triangles>1500&&p.triangles<=3458);assert.ok(p.minBurial>.035&&p.minTopClearance>.031&&p.footSamples>300);
const tags=new Map();let lo=Infinity,hi=-Infinity,maxH=-Infinity,roofHeight=0;
for(let j=0;j<batch.p.length;j+=3){const [x,y,z]=batch.p.slice(j,j+3),[u,v,tag]=batch.stone.slice(j,j+3),dx=x-s.x,dz=z-s.z,a=dx*s.co-dz*s.si,k=dx*s.si+dz*s.co,off=x-m.roadX(z);assert([x,y,z,u,v,tag].every(Number.isFinite));assert(a>=-5.40001&&a<=6.10001&&k>=-6.30001&&k<=6.50001,'geometry outside audited no-obstacle envelope');lo=Math.min(lo,off);hi=Math.max(hi,off);maxH=Math.max(maxH,y-s.y);tags.set(tag,(tags.get(tag)??0)+1);
 if(tag===1)assert((Math.abs(u*2-x)<1e-8&&Math.abs(v*2-y)<1e-8)||(Math.abs(u*2-z)<1e-8&&Math.abs(v*2-y)<1e-8)||(Math.abs(u*2-x)<1e-8&&Math.abs(v*2-z)<1e-8),'stone world scale');
 if(tag===4)roofHeight=Math.max(roofHeight,y-s.y);
}
assert.deepEqual([...tags.keys()].sort(),[0,1,3,4,5]);assert.ok(tags.get(1)>300&&tags.get(3)>100&&tags.get(4)>28&&tags.get(5)>0);assert.ok(maxH>7.3&&maxH<7.6&&roofHeight>7.0&&roofHeight<7.3&&lo>16&&hi<29.3);
const mesh=new T.Mesh(batch.geo(),new T.MeshLambertMaterial({side:T.DoubleSide}));mesh.updateMatrixWorld();
function ray(axis,a,h,k,limit=5){const [x,z]=s.world(a,k),dir=axis==='x'?new T.Vector3(s.co,0,-s.si):new T.Vector3(-s.si,0,-s.co);const hit=new T.Raycaster(new T.Vector3(x,s.y+h,z),dir,0,limit).intersectObject(mesh,false);return hit[0]?.distance??Infinity;}
const bayDepth=[];for(const O of p.bays){const open=ray('x',p.hallFace-.80,1.94,O.c),arch=ray('x',p.hallFace-.80,2.63,O.c),pier=ray('x',p.hallFace-.80,1.94,O.c+O.R+.26);assert(open>2.9&&open<3.7&&arch>2.9&&arch<3.7&&pier<.91,'real open gallery depth vs solid piers');bayDepth.push({open,arch,pier});}
const load=ray('z',-1.53,1.45,p.hallFront+.8),wall=ray('z',-.20,1.45,p.hallFront+.8);assert(load>1.10&&load<1.20&&wall<.92,'inset loading door and actual adjacent masonry');
const window=ray('z',2.19,4.15,3.68+.8),windowWall=ray('z',1.50,4.15,3.68+.8);assert(window>.96&&window<1.10&&windowWall<.90,'actual deeply inset glazed sash vs shutter/wall');
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'],host=q=>({quality:q,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshLambertMaterial()]))});
const w=host('high'),t=m.makeTile(w,id),prop=t.group.children.find(o=>o.material===w.propMatHigh).geometry;assert(t.olivePress&&t.cottage&&t.feature==='village'&&t.group.children.length===5);assert.equal(t.olivePress.triangles,p.triangles);const f=t.olivePress.first,n=t.olivePress.vertexCount;assert.equal(Array.from(prop.index.array).filter(i=>i>=f&&i<f+n).length,p.triangles*3);
assert.ok(t.plants.every(a=>{const [x,z]=[a[1]-s.x,a[3]-s.z],X=x*s.co-z*s.si,K=x*s.si+z*s.co,r=a[4]*.58;return X< -5.4-r||X>6.1+r||K< -6.3-r||K>6.5+r;}));
assert.ok(t.rocks.every(a=>{const [x,z]=[a[0]-s.x,a[2]-s.z],X=x*s.co-z*s.si,K=x*s.si+z*s.co,r=1.35*Math.max(a[3],a[5]);return X< -5.4-r||X>6.1+r||K< -6.3-r||K>6.5+r;}));
const lw=host('low'),low=m.makeTile(lw,id);assert(!low.olivePress&&low.group.children.every(o=>!o.geometry.attributes.coastStoneUv));
mesh.geometry.dispose();mesh.material.dispose();for(const tile of [t,low])tile.group.traverse(o=>o.geometry?.dispose());for(const k of mats){w[k].dispose();lw[k].dispose();}
console.log(JSON.stringify({triangles:p.triangles,vertices:p.vertexCount,footSamples:p.footSamples,minBurial:p.minBurial,minTopClearance:p.minTopClearance,grade:p.grade,roadOffsets:[lo,hi],maxH,roofHeight,tags:Object.fromEntries(tags),actualGalleryRays:bayDepth,actualDoorRecess:load,actualWindowRecess:window,oldOtherPropsAndCottagePresent:!!t.cottage,draws:t.group.children.length,lowUnchanged:true}));