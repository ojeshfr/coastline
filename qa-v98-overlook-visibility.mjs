// Low quality draws every solid structure at both drivable pull-offs.
// Run from repository root: node qa-v98-overlook-visibility.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {roadX} from './docs/road.js';
import {overlookSurface,SECOND_OVERLOOK_OBSTACLES} from './docs/offroad-surface.js';

const url=new URL('./docs/world.js',import.meta.url);
const source=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const load=text=>import('data:text/javascript;base64,'+Buffer.from(text+'\nexport {makeTile,tileSurface};').toString('base64'));
// Baseline is the same source with only the Low structures switched off.
const call='if(overlookZoneAt(zc))overlookLow(b,zc);';
assert.equal(source.split(call).length,2,'Low structure call site changed');
const current=await load(source),baseline=await load(source.replace(call,''));
const keys=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const host=()=>({quality:'low',_cottage:{variant:'sculta'},root:new T.Group(),...Object.fromEntries(keys.map(k=>[k,new T.MeshLambertMaterial({side:T.DoubleSide})]))});

// High dimensions: [name, anchor z from centre, road offset at anchor,
// a0, a1, c0, c1 (metres from anchor), top above reference]
const parts=[
 ['pavilion',0,-17.1,-1.64,1.64,-2.65,2.65,3.35],
 ['step',0,-17.1,1.32,1.64,-1,1,.095],
 ['bench-north',-17,-18.35,-.23,.25,-1.03,1.03,1.235],
 ['bench-south',17,-18.35,-.23,.25,-1.03,1.03,1.235],
 ['plaque',24,-16.4,-.82,.82,-.47,.47,1.212],
 ['bin',24,-16.4,.62,1.07,.89,1.35,.91],
 ['telescope',24,-16.4,-1.2,-.45,-2.33,-2.07,1.35],
];

for(const [id,zc] of [[-1,-96],[-15,-2784]]){
 const w=host(),bw=host(),tile=current.makeTile(w,id),base=baseline.makeTile(bw,id);
 const mesh=tile.group.children.find(m=>m.material===w.propMat),other=base.group.children.find(m=>m.material===bw.propMat);
 assert.equal(tile.group.children.length,base.group.children.length,'new mesh or draw call');
 const now=mesh.geometry.attributes.position.array,old=other.geometry.attributes.position.array;
 assert.ok(now.length>old.length,'no Low structures at '+zc);
 assert.deepEqual(Array.from(now.slice(0,old.length)),Array.from(old),'existing Low props changed');
 const added=(mesh.geometry.index.count-other.geometry.index.count)/3;
 assert.ok(added>0&&added<=160,'added triangles '+added);

 const points=[];for(let i=old.length;i<now.length;i+=3)points.push([now[i],now[i+1],now[i+2]]);
 tile.vergeTerrain=tile.group.children.find(m=>m.material===w.landMatLow).geometry.attributes.position.array;
 const surface=(x,z)=>current.tileSurface(tile,id*192,x,z);

 for(const [name,anchor,o,a0,a1,c0,c1,height] of parts){
  const az=zc+anchor,ax=roadX(az)+o,label=name+' at '+zc;
  const inside=points.filter(([x,,z])=>x-ax>=a0-.002&&x-ax<=a1+.002&&z-az>=c0-.002&&z-az<=c1+.002);
  assert.ok(inside.length>=4,label+' not drawn');
  const ys=inside.map(q=>q[1]),low=Math.min(...ys),high=Math.max(...ys);
  // Benches are seated on the terrain; the rest follow the paving surface.
  const ref=name.startsWith('bench')?surface(ax,az)+.045:overlookSurface(o,az);
  assert.ok(Math.abs(high-ref-height)<.02,label+' height '+(high-ref));
  for(const [x,y,z] of inside)if(y<low+.001)assert.ok(y<=surface(x,z)+.002,label+' floats by '+(y-surface(x,z)));
 }
 // Nothing new on the drivable bay between the road edge and the structures.
 for(const [x,,z] of points){
  assert.ok(x-roadX(z)<-14.5,'Low structure on the bay: o='+(x-roadX(z))+' z='+z);
  assert.ok(parts.some(([,anchor,o,a0,a1,c0,c1])=>{const az=zc+anchor,a=x-roadX(az)-o,c=z-az;return a>=a0-.002&&a<=a1+.002&&c>=c0-.002&&c<=c1+.002;}),'stray Low vertex');
 }
 // The second zone's collision boxes follow the bend, so solids below the roof match them.
 if(id===-15)for(const [x,y,z] of points){
  if(y-overlookSurface(-17.1,zc)>2.5)continue;
  const o=x-roadX(z);
  assert.ok(SECOND_OVERLOOK_OBSTACLES.some(b=>o>=b.minO-.02&&o<=b.maxO+.02&&z>=b.minZ-.02&&z<=b.maxZ+.02),'solid outside collision boxes: o='+o+' z='+z);
 }
 console.log('PASS overlook tile '+id+': '+added+' added Low triangles');
}

// Visible Low window, counted as qa-test.mjs counts it.
const scene=new T.Scene(),world=new World(scene,'low');
for(const zc of [-96,-2784])for(const z of [zc-96,zc-54,zc,zc+54,zc+95]){
 world.update(z,1/60,.57);
 let triangles=0,meshes=0;
 scene.traverse(o=>{if(!o.isMesh)return;meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);});
 assert.ok(Math.round(triangles)<=9500,'Low triangles '+triangles+' at z='+z);
 assert.ok(meshes<=29,'Low meshes '+meshes+' at z='+z);
}
world.dispose();
console.log('PASS Low structures grounded, sized, clear of the bay and inside the Low window budget');
