import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';import {decodeCrags,erosionWeight} from './docs/coastal-crags.js';import {roadX} from './docs/road.js';import {OVERLOOK_OBSTACLES,overlookRailInnerOffset} from './docs/offroad-surface.js';
const buf=readFileSync(new URL('./docs/assets/environment/coastal-crags.bin',import.meta.url)),data=decodeCrags(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength));
for(const phase of [0,1.2,4.8,6.28]){
 assert.equal(erosionWeight(.5,.5,1,phase),1);
 for(let j=0;j<=100;j++)for(let i=0;i<=100;i++){
  const a=erosionWeight(i/100,j/100,.9,phase);assert.ok(a>=0&&a<=.9);
  if(!i||!j||i===100||j===100)assert.equal(erosionWeight(i/100,j/100,0,phase),0);
 }
}
const w=new World(new T.Scene(),'high'),c=w._crags;
const maps=[new T.Texture(),new T.Texture(),new T.Texture()];const oldLand=w.landMat.onBeforeCompile;
assert.ok(c.attach(data,...maps));assert.notEqual(w.landMat.onBeforeCompile,oldLand);
let sites=0,verts=0,triangles=0;const test=new Set(),ruinAnchorX=roadX(-105);
for(let z=0;z>=-3800;z-=384){
 w.update(z,0,.57);assert.ok(c.tiles.size<=3);
 for(const [id,m] of c.tiles){
  if(!m||test.has(id))continue;test.add(id);
  const {position,normal,coastEmbed}=m.geometry.attributes,index=m.geometry.index;
  assert.equal(normal.count,position.count);assert.equal(coastEmbed.count,position.count);assert.ok(index.count%3===0);
  let expectedIndices=0,expectedVerts=0;
  for(const s of m.userData.cragSites){
    sites++;expectedIndices+=data[s.sel].ix.length;expectedVerts+=data[s.sel].nv;
    assert.ok(s.minClear>=1.679&&s.maxVisible<=1.351);
  }
  const scanVerts=expectedVerts,ruin=m.userData.headlandRuin;
  if(ruin){assert.equal(id,-1,'ruin only on first headland');assert.equal(ruin.blocks,11);assert.equal(ruin.quads,55);assert.equal(ruin.triangles,110);assert.equal(ruin.vertexStart,scanVerts);assert.equal(ruin.vertexCount,220);assert.ok(ruin.railClearance>=2.8);expectedIndices+=330;expectedVerts+=220;}
  assert.equal(index.count,expectedIndices);assert.equal(position.count,expectedVerts);
  let ruinMinO=Infinity,ruinMaxO=-Infinity,ruinMinZ=Infinity,ruinMaxZ=-Infinity;
  for(let i=0;i<position.count;i++){
   const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
   assert.ok([x,y,z].every(Number.isFinite));   const localO=x-roadX(z);
   if(i<scanVerts)assert.ok(localO>=9.178,'original crag road clearance');
   else{
    assert.ok(ruin,'unexpected extra vertices');
    const fixedO=x-ruinAnchorX;
    assert.ok(fixedO>=-25.44-1e-4&&fixedO<=-22.8+1e-4,'ruin outside independent fixed-world X footprint including upper cap');
    assert.ok(z>=-107.5-1e-4&&z<=-102.5+1e-4,'ruin outside exact Z range -105 +/- 2.5');
    assert.ok(overlookRailInnerOffset(z)-localO>=1.0,'ruin vertex violates independent guardrail clearance');
    for(const obs of OVERLOOK_OBSTACLES)assert.ok(!(z>=obs.minZ&&z<=obs.maxZ&&localO>=obs.minO&&localO<=obs.maxO),`ruin vertex overlaps overlook obstacle ${obs.id}`);
    ruinMinO=Math.min(ruinMinO,fixedO);ruinMaxO=Math.max(ruinMaxO,fixedO);ruinMinZ=Math.min(ruinMinZ,z);ruinMaxZ=Math.max(ruinMaxZ,z);
   }
   assert.ok(coastEmbed.getX(i)>=0&&coastEmbed.getX(i)<=1);
   const len=Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i));
   assert.ok(len<1e-6||Math.abs(len-1)<1e-4);
  }
  if(ruin){
   assert.ok(Math.abs(ruinMinO-(-25.44))<1e-4&&Math.abs(ruinMaxO-(-22.8))<1e-4,'ruin actual fixed-world X bounds mismatch (expected [-25.44, -22.8])');
   assert.ok(Math.abs(ruinMinZ-(-107.5))<1e-4&&Math.abs(ruinMaxZ-(-102.5))<1e-4,'ruin actual Z bounds mismatch (expected [-107.5, -102.5])');
  }
  assert.equal(m.material,c.mat);assert.equal(m.castShadow,false);verts+=position.count;triangles+=index.count/3;
 }
}
// Actual injected source, including the same nonPerturbedNormal reference
// defined by Three r180's normal_fragment_begin. This is a source-level gate,
// not a claim of GPU compile or current-device performance.
const sh={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
c.mat.onBeforeCompile(sh);assert.ok(sh.vertexShader.includes('vEmbed=coastEmbed'));assert.ok(sh.fragmentShader.includes('normal=normalize(mix(nonPerturbedNormal,normal,smoothstep(.14,.84,vEmbed)))'));assert.ok(T.ShaderChunk.normal_fragment_begin.includes('vec3 nonPerturbedNormal = normal;'));assert.ok(sh.fragmentShader.includes('1.-.74*smoothstep'));
w.setQuality('low');assert.equal(c.tiles.size,0);w.dispose();assert.ok(c.done);assert.equal(w.landMat.onBeforeCompile,oldLand);
console.log(JSON.stringify({sites,verts,triangles,batchPolicy:'<=3 existing streamed meshes',verified:'source bounds, exact scan counts, finite normalized edge normals, High-only lifecycle, Three r180 injection anchors'}));
