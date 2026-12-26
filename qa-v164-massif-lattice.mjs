import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import * as T from './docs/vendor/three.module.js';
import { remoteRangeOrigin, remoteIsletGuard } from './docs/massif-shapes.js';
import { massifRowKnots, massifBedTone, massifDepthPigment } from './docs/massif-lattice.js';
import { roadX } from './docs/road.js';
const url=new URL('./docs/world.js',import.meta.url),source=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {massifProfile,massifHeight,massifGeometry,WATER};').toString('base64'));
const ROWS=225,N=34,L=192,STEP=24,TRIS=14784;
const origin=(z,p)=>remoteRangeOrigin(z,roadX(z),p.guard);
const cache={raw:new Map(),shaded:new Map()};
let planned=0,adaptive=0,locked=0;
for(let id=-100;id<=28;id++){
 const knots=massifRowKnots(id,m.massifProfile,m.massifHeight,origin);assert.deepEqual(knots,massifRowKnots(id,m.massifProfile,m.massifHeight,origin));
 assert.equal(knots.length,9);assert.equal(knots[0],id*L);assert.equal(knots[8],(id+1)*L);
 for(let j=1;j<9;j++){const d=knots[j]-knots[j-1];assert.ok(d>=16&&d<=40&&d%8===0);}
 const uniform=knots.every((z,j)=>z===id*L+j*STEP);
 if(Array.from({length:25},(_,j)=>remoteIsletGuard(id*L+j*8)).some(x=>x<1)){assert.ok(uniform,'islet reservation keeps exact nominal rows');locked++;}
 if(!uniform)adaptive++;planned++;
}
assert.ok(adaptive>planned*.40);
// Rebuild the exact V156 uniform baseline positions and triangle winding from
// the unchanged analytic height field; the candidate uses actual world geometry.
function baseline(zone){
 const start=(zone-14)*L,p=new Float32Array(ROWS*N*3),ix=new Uint16Array(TRIS*3);let ip=0;
 for(let r=0;r<ROWS;r++){
  const z=start+r*STEP,pr=m.massifProfile(z),rx=origin(z,pr);
  for(let j=0;j<N;j++){const k=r*N+j;p.set([rx-pr.xs[j],m.massifHeight(pr.xs[j],z,pr),z],3*k);
   if(r&&j){const tri=((r+1+Math.round(start/STEP)+j)&1)?[k-N-1,k-N,k,k-N-1,k,k-1]:[k-N-1,k-N,k-1,k-N,k,k-1];ix.set(tri,ip);ip+=6;}}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));g.setIndex(new T.BufferAttribute(ix,1));g.computeVertexNormals();return g;
}
function surface(g,x,z){
 const p=g.attributes.position.array,ix=g.index.array;let lo=0,hi=ROWS-2;
 while(lo<hi){const mid=(lo+hi)>>>1;if(z>p[((mid+1)*N)*3+2])lo=mid+1;else hi=mid;}
 const r=lo,startZ=p[r*N*3+2],endZ=p[(r+1)*N*3+2],f=(z-startZ)/(endZ-startZ);
 if(f< -1e-5||f>1.00001)return NaN;
 for(let j=1;j<N;j++){
  const a=p[(r*N+j-1)*3]*(1-f)+p[((r+1)*N+j-1)*3]*f,b=p[(r*N+j)*3]*(1-f)+p[((r+1)*N+j)*3]*f;
  if(x>a+1e-5||x<b-1e-5)continue;
  const q=(r*(N-1)+j-1)*6;
  for(let t=0;t<6;t+=3){
   const i0=ix[q+t]*3,i1=ix[q+t+1]*3,i2=ix[q+t+2]*3;
   const ax=p[i0],az=p[i0+2],bx=p[i1],bz=p[i1+2],cx=p[i2],cz=p[i2+2];
   const det=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
   const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/det,v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/det,w=1-u-v;
   if(u>=-1e-5&&v>=-1e-5&&w>=-1e-5)return u*p[i0+1]+v*p[i1+1]+w*p[i2+1];
  }
 }
 return NaN;
}
const sums=[0,1].map(()=>Object.fromEntries(['crest','upperFlank','lowerFlank'].map(k=>[k,{n:0,sq:0,max:0}])));
let samples=0,protectedRows=0,minEmerged=Infinity,maxColor=0,maxNormError=0,buildMs=0;
for(let from=-16000;from<0;from+=5000){
 const to=Math.min(0,from+5000),zone=Math.round((from+to)/(2*L));
 const old=baseline(zone),start=performance.now(),now=m.massifGeometry(zone,cache);buildMs+=performance.now()-start;
 assert.equal(now.index.count/3,TRIS);assert.equal(now.attributes.position.count,ROWS*N);assert.deepEqual(now.index.array,old.index.array,'unchanged topology');
 const oldP=old.attributes.position.array,newP=now.attributes.position.array,col=now.attributes.color.array,n=now.attributes.normal.array;
 for(let row=0;row<ROWS;row++)if(remoteIsletGuard(oldP[row*N*3+2])<1){
  assert.deepEqual(oldP.slice(row*N*3,(row+1)*N*3),newP.slice(row*N*3,(row+1)*N*3),'islet envelope exact geometry');protectedRows++;
 }
 for(let i=0;i<newP.length;i+=3){const [x,y,z]=newP.subarray(i,i+3);assert.ok(Number.isFinite(x+y+z));if(y>m.WATER)minEmerged=Math.min(minEmerged,roadX(z)-x);
  for(let k=0;k<3;k++){assert.ok(Number.isFinite(col[i+k])&&col[i+k]>=0&&col[i+k]<=1);maxColor=Math.max(maxColor,col[i+k]);}
  const length=Math.hypot(n[i],n[i+1],n[i+2]);assert.ok(n[i+1]>0&&Math.abs(length-1)<1e-6);maxNormError=Math.max(maxNormError,Math.abs(length-1));
 }
 for(let z=from;z<to;z+=7){const p=m.massifProfile(z),rx=origin(z,p);for(const [key,os] of [['crest',[p.a,p.b,p.c]],['upperFlank',[p.a-100,p.a+100,p.b-140,p.b+140,p.c-170,p.c+170]],['lowerFlank',[p.a-180,p.a+180,p.b-220,p.b+220,p.c-240,p.c+240]]])for(const o of os){
  const ref=m.massifHeight(o,z,p);if(ref<-10)continue;
  for(const [i,g] of [[0,old],[1,now]]){const h=surface(g,rx-o,z);assert.ok(Number.isFinite(h),'point must land on actual mesh');const e=Math.abs(h-ref),s=sums[i][key];s.n++;s.sq+=e*e;s.max=Math.max(s.max,e);}samples++;
 }}
 old.dispose();now.dispose();
 assert.ok(cache.raw.size<=227&&cache.shaded.size<=225&&cache.knots.size<=30,'bounded row and knot cache');
}
const rmse=sums.map(t=>Object.fromEntries(Object.entries(t).map(([k,v])=>[k,{n:v.n,rmse:Math.sqrt(v.sq/v.n),max:v.max}])));
assert.ok(minEmerged>=180);assert.ok(rmse[1].crest.rmse<rmse[0].crest.rmse*.91,'crest sampling must improve');
for(const k of ['upperFlank','lowerFlank'])assert.ok(rmse[1][k].rmse<=rmse[0][k].rmse*1.03,'cross-shore error must remain negligible');
// Every byte of shared row position/color/normal is stable as the window slides.
const ca={raw:new Map(),shaded:new Map()},a=m.massifGeometry(-11,ca),b=m.massifGeometry(-12,ca),fresh=m.massifGeometry(-11,{raw:new Map(),shaded:new Map()});
for(const k of ['position','color','normal']){const u=a.attributes[k].array,v=b.attributes[k].array;assert.deepEqual(u.slice(0,-8*N*3),v.slice(8*N*3),k+' overlap');assert.deepEqual(u,fresh.attributes[k].array,k+' fresh rebuild deterministic');}
const bytes=g=>g.index.array.byteLength+Object.values(g.attributes).reduce((n,q)=>n+q.array.byteLength,0);
const old=baseline(-11);assert.equal(bytes(a),bytes(old)+a.attributes.color.array.byteLength,'GPU position/index/normal budget exact; old also has color in production');
const metrics={oldUploadBytes:bytes(old)+a.attributes.color.array.byteLength,newUploadBytes:bytes(a),cachedNormalBytes:225*N*3*4};
a.dispose();b.dispose();fresh.dispose();old.dispose();
// Subdued material shifts and exact protected-pigment behavior.
let maxPigmentShift=0,bedVariation=0;
for(let i=0;i<220;i++){const o=175+i*11,z=-16000+i*79,y=-11.6+(i%17)*24,n=(i%7)/6,mottle=(i%13)/12,guard=remoteIsletGuard(z),base=[.12,.19,.15];
 const old=.5+.5*Math.sin(y*.049+o*.0037+z*.0032+n*1.7),now=massifBedTone(o,z,y,n,mottle,guard,-11.6),pig=massifDepthPigment(base,o,y,guard,-11.6);
 assert.ok(now>=0&&now<=1);if(guard===0||y<=3.4){assert.equal(now,old);assert.deepEqual(pig,base);}
 maxPigmentShift=Math.max(maxPigmentShift,...pig.map((q,k)=>Math.abs(q-base[k])));bedVariation=Math.max(bedVariation,Math.abs(now-old));
}
assert.ok(maxPigmentShift<.02&&bedVariation>.1&&bedVariation<.47);
console.log(JSON.stringify({ok:true,planned,adaptive,locked,samples,rmse,protectedRows,minEmerged,maxColor,maxNormError,buildMs,triangles:TRIS,rows:ROWS,columns:N,draws:1,metrics,maxPigmentShift,bedVariation,cache:{raw:cache.raw.size,shaded:cache.shaded.size,knots:cache.knots.size}},null,2));
