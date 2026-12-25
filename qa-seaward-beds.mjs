import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {planSeawardBeds,layeredSeawardHeight} from './docs/seaward-geology.js';
const base=[0,1.55,3,4.4,5.6];let states=0;
for(let z=-15000;z<=15000;z+=17.3)for(const span of [4.0,9,15,27])for(const [bridge,guard] of [[0,1],[.2,1],[0,0]]){
 const p=planSeawardBeds(z,span-10,-10,{bridge,guard});
 assert.equal(p.stations.length,5);assert.equal(p.fractions.length,5);
 assert.equal(p.stations[0],0);assert.equal(p.stations[4],5.6);
 assert.ok(p.stations.every((a,i)=>Number.isFinite(a)&&(!i||a-p.stations[i-1]>.30)));
 assert.ok(p.fractions.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=1&&(!i||v>p.fractions[i-1])));
 for(const t of [-1,0,5.6,6])assert.equal(layeredSeawardHeight(3,t,p),3);
 if(guard===0||bridge>=.008||span<=4.5){assert.equal(p.strength,0);assert.deepEqual(p.stations,base);for(const t of [1,2,3,4,5])assert.equal(layeredSeawardHeight(3,t,p),3);}
 states++;
}
// Same actual streamed batch, untouched original topology, row vertices and
// collision-independent shoulder hole. Source import is read-only.
const url=new URL('./docs/world.js',import.meta.url),source=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {Batch,drawTerrain,terrainOffsets,terrainHeight,ground,roadX,roadY,cliffEdge,tileSurface,shorelineOffset};').toString('base64'));
let rows=0,lower=0,upper=0,allChecks=0;
for(const id of [-13,-5,-1,-7,-9])for(const mobile of [true,false]){
 const t={mobile,ground:new m.Batch(),road:new m.Batch()},z0=id*192;m.drawTerrain(t,z0,mobile);
 const p=t.ground.p,s=t.terrainStride,count=t.terrainCount;
 assert.equal(s,mobile?23:55);assert.equal(t.ground.i.length/3,2*count*(s-2));assert.equal(t.road.i.length/3,64);
 for(let j=0;j<=count;j++){
  const z=z0+j*t.terrainStep,r=m.roadX(z),os=m.terrainOffsets(z,mobile);
  const crossing=mobile?7:10;assert.equal(os[crossing],mobile?-7.25:-7.42);assert.equal(os[crossing+1],mobile?7.25:7.42);
  if(mobile)continue;
  assert.ok(t.surfaceOrdered);
  for(const k of [0,1,2,3,7,8,9,10]){
   const i=(j*s+k)*3;assert.equal(p[i],r+os[k]);assert.equal(p[i+1],m.ground(os[k],z,true),'protected land outside cliff face');
  }
  const bands=[];for(let k=3;k<7;k++){const i=(j*s+k)*3;bands.push((p[i+4]-p[i+1])/(p[i+3]-p[i]));}
  const span=p[(j*s+7)*3+1]-p[(j*s+3)*3+1],guarded=span>11.5&&Math.abs(z-z0-100)>17&&id!==-7&&id!==-9;
  if(guarded){rows++;assert.ok(bands.every(x=>x>=-1e-8));assert.ok(bands[0]<.90&&bands[1]>2&&bands[2]<.70&&bands[3]>2,'real shallow ledge and lower erosion bench, separated by steep beds');lower++;upper++;}
  allChecks++;
 }
 const g=t.ground.geo(),rd=t.road.geo();assert(g.attributes.position.array.every(Number.isFinite));assert.equal(g.attributes.position.count,(count+1)*s);g.dispose();rd.dispose();
}
assert.ok(rows>150&&upper===rows&&lower===rows);
console.log(JSON.stringify({states,actualHighRows:allChecks,actualTallRows:rows,upperShelfRows:upper,lowerBenchRows:lower,noAdditionalTerrainTriangles:true,lowTopology:true}));
