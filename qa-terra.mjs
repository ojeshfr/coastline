import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from './docs/vendor/three.module.js';
import {buildTileWinterBermGeometry,createWinterBermMaterial,bermWeatherEase,BERM_MAX_TRIANGLES_PER_TILE,BERM_MAX_VERTICES_PER_TILE} from './docs/winter-berm.js';

// Execute the streamed mesh sampler without exporting test code to the game.
const source=readFileSync('./docs/world.js','utf8').replace(/from\s*(['"])\.\/([^'"]+)\1/g,(_,q,p)=>"from '"+new URL('./docs/'+p,import.meta.url).href+"'");
const setup=source+`
export function testTerrain(id){
 const z0=id*L,tile={id,mobile:false,ground:new Batch(),road:new Batch(),prop:new Batch(true)};
 drawTerrain(tile,z0,false,false);
 tile.vergeTerrain=new Float32Array(tile.ground.p);
 delete tile.ground;
 return {tileId:id,z0,z1:z0+L,feature:scenicKind(id),roadX,roadY,water:WATER,bridgeWeight,lookoutWeight,scenicWeight,
   cliffEdge,isTownChunk,isRidgeMarketChunk,isReserved:reservedScenery,surface:(x,z)=>tileSurface(tile,z0,x,z)};
}`;
const {testTerrain}=await import('data:text/javascript;base64,'+Buffer.from(setup).toString('base64'));
const mat=createWinterBermMaterial(THREE,{value:1},{value:1});
const shader={...THREE.ShaderLib.lambert,uniforms:{}};
mat.onBeforeCompile(shader);
assert.match(shader.vertexShader,/vSnowCut=vec3/);
assert.match(shader.fragmentShader,/float granules=/);
assert.ok(THREE.ShaderChunk.lights_lambert_pars_fragment.includes('varying vec3 vViewPosition'));
assert.equal(bermWeatherEase(0),0);assert.equal(bermWeatherEase(1),1);
for(let n=1;n<=100;n++)assert.ok(bermWeatherEase((n-1)/100)<=bermWeatherEase(n/100));
const build=ctx=>buildTileWinterBermGeometry(THREE,ctx);
for(const id of [-1,-2,-6,0,-3,-4,-5]){
 const ctx=testTerrain(id),g=build(ctx);
 if([-3,-4,-5].includes(id)){assert.equal(g,null);continue}
 for(const key of ['bypass','hasRockfallGallery','hasHarbourReserve'])assert.equal(build({...ctx,[key]:true}),null);
 assert.equal(build({...ctx,isReserved:()=>true}),null);
 const {position:p,normal,coastBermLift:lift}=g.attributes;
 assert.deepEqual(build(ctx).attributes.position.array,p.array);
 assert.ok(g.index.count/3<=BERM_MAX_TRIANGLES_PER_TILE&&p.count<=BERM_MAX_VERTICES_PER_TILE);
 let min=Infinity,max=-Infinity,height=0,hero=0,right=0,invalid=0;
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i),o=x-ctx.roadX(z),ground=ctx.surface(x,z);
   assert.ok(Number.isFinite(x+y+z+o+ground));
   if(o<0){assert.ok(o< -8.71);continue}
   right++;
   assert.ok(o>7.73&&o<9.65);
   for(let k=ctx.z0+3;k<ctx.z1;k+=48)assert.ok(Math.abs(z-k)>1&&Math.abs(z-k-21)>1);
   for(let k=-14;k>=-542;k-=44)assert.ok(Math.abs(z-k)>1);
   assert.ok(Math.abs(z-ctx.z0-91)>1);
   const rolled=y-lift.getX(i);
   assert.ok(Math.abs(rolled-ground+.033)<.001);
   assert.ok(normal.getY(i)>0);
   min=Math.min(min,o);max=Math.max(max,o);height=Math.max(height,y-ground);
   if(z>-12.8&&z<-.2)hero=Math.max(hero,y-ground);
 }
 for(let i=0;i<g.index.count;i+=3){
   const a=g.index.getX(i),b=g.index.getX(i+1),c=g.index.getX(i+2);
   assert.ok(a<p.count&&b<p.count&&c<p.count);
   const dx=p.getX(b)-p.getX(a),dz=p.getZ(b)-p.getZ(a);
   assert.ok(dz*(p.getX(c)-p.getX(a))-dx*(p.getZ(c)-p.getZ(a))>0);
 }
 console.log({id,right,hero,height,min,max,...g.userData.bermStats});
 assert.ok(right>0&&height<.66);
 if(id===-1)assert.ok(hero>.36);
 g.dispose();
}
mat.dispose();
console.log('Winter terrain, shader hooks, safety, budget and weather checks passed');
