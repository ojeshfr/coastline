import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {h2} from './docs/offroad-surface.js';
import {stackEnvelope} from './docs/seaward-geology.js';

const url=new URL('./docs/world.js',import.meta.url),source=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const {Batch,seaStack,seaArch,roadX,WATER}=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {Batch,seaStack,seaArch,roadX,WATER};').toString('base64'));

// Frozen copies of the previous generators (V126) as the reference geometry.
const TAU=Math.PI*2,mix=(a,b,t)=>a+(b-a)*t;
const rng=(k,n)=>{let i=0;return ()=>h2(k,++i,n);};
const tint=hex=>{const c=new T.Color(hex);return [c.r,c.g,c.b];};
const mult=(a,x)=>a.map(v=>v*x),blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const sc={moss:tint(0x576846),sand:tint(0xc3aa89),shale:tint(0x766e63),stone:tint(0xa99a82)};
function oldStack(b,x,z,sx,sz,h,seed){
 const R=rng(seed,840),n=16,taper=[1.16,1.03,.9,.81,.68,.52,.37],up=[-.22,.02,.22,.41,.64,.86,1.0],rs=Array.from({length:n},()=>.76+.44*R()),caps=Array.from({length:n},()=>.88+.17*R()),offset=(R()-.5)*1.05,skew=(R()-.5)*.34;let prev=[];
 for(let j=0;j<taper.length;j++){let ring=[];for(let k=0;k<n;k++){let a=k*TAU/n+offset,rx=sx*rs[k]*taper[j],rz=sz*rs[k]*taper[j],v=up[j],wx=x+Math.cos(a)*rx+skew*sx*v,wz=z+Math.sin(a)*rz+.1*sz*v,wy=WATER+h*v*(j>=3?caps[k]:1);
   let c=j===0?sc.shale:j===1?blend(sc.shale,sc.sand,.13):j===6?blend(sc.shale,sc.moss,.55):blend(sc.shale,sc.stone,.2+.39*R());ring.push(b.v([wx,wy,wz],mult(c,.77+.20*R()+.04*j)));}
  if(j)for(let k=0;k<n;k++){let l=(k+1)%n;b.q(prev[l],prev[k],ring[k],ring[l]);}
  prev=ring;}
 const center=b.v([x+sx*skew,WATER+h*1.01,z+.1*sz],sc.moss);for(let k=0;k<n;k++)b.i.push(center,prev[(k+1)%n],prev[k]);
}
function oldArch(b,zc,id){
 const R=rng(id,887),x=roadX(zc)-86,z=zc-9,n=18,m=9,H=20+R()*6,span=15+R()*4,depth=6.6+R()*2.6;let bases=[];
 for(let j=0;j<=n;j++){let a=Math.PI*j/n,cx=x+span*Math.cos(a),cy=WATER-1.15+H*Math.sin(a),rr=(4.15+1.4*Math.abs(Math.cos(a)))*(1+.13*Math.sin(j*1.9+id)),row=[];
  for(let k=0;k<m;k++){let v=k*TAU/m,t=rr*(.82+.26*R()),xx=cx+Math.cos(a)*Math.cos(v)*t,yy=cy+Math.sin(a)*Math.cos(v)*t,zz=z+Math.sin(v)*depth*(.78+.22*R());R();R();row.push(b.v([xx,yy,zz],[1,1,1]));}
  if(j)for(let k=0;k<m;k++){let l=(k+1)%m;b.q(bases[k],bases[l],row[l],row[k]);}bases=row;
 }
}

const point=(b,i)=>b.p.slice(i*3,i*3+3);
const triangles=b=>Array.from({length:b.i.length/3},(_,t)=>b.i.slice(t*3,t*3+3));
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const box=(b,from=0,to=b.p.length/3)=>{const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=from;i<to;i++)point(b,i).forEach((v,q)=>{lo[q]=Math.min(lo[q],v);hi[q]=Math.max(hi[q],v);});return {lo,hi};};
function contour(b){const out=[];for(const t of triangles(b)){const p=t.map(i=>point(b,i)),hit=[];
  for(let k=0;k<3;k++){const a=p[k],c=p[(k+1)%3],da=a[1]-WATER,dc=c[1]-WATER;if(Math.abs(da)<1e-9)hit.push(a);else if(da*dc<0&&Math.abs(dc)>=1e-9)hit.push(a.map((v,q)=>v+(c[q]-v)*da/(da-dc)));}
  const unique=hit.filter((h,i)=>hit.findIndex(o=>Math.hypot(...sub(h,o))<1e-7)===i);if(unique.length===2)out.push(unique);}
 return out;}
const toSegment=(p,[a,b])=>{const d=sub(b,a),t=Math.max(0,Math.min(1,dot(sub(p,a),d)/dot(d,d)));return Math.hypot(...sub(p,a.map((v,i)=>v+d[i]*t)));};
function sameWaterline(a,b){const one=contour(a),two=contour(b);assert.ok(one.length&&two.length);
 for(const [from,to] of [[one,two],[two,one]])for(const [p,q] of from)for(const s of [p,q,p.map((v,i)=>(v+q[i])/2)])assert.ok(Math.min(...to.map(g=>toSegment(s,g)))<1e-6,'waterline moved');}
// Actual emitted geometry: finite, area in 3D and UV, one orientation per edge.
function sound(b,baseY){
 assert.ok(b.p.every(Number.isFinite)&&b.c.every(Number.isFinite)&&b.stone.every(Number.isFinite));
 assert.equal(b.stone.length,b.p.length);assert.equal(b.c.length,b.p.length);
 for(let i=2;i<b.stone.length;i+=3)assert.equal(b.stone[i],2);
 const key=i=>point(b,i).map(v=>v.toFixed(7)).join(),edges=new Set();let volume=0;const origin=[b.p[0],baseY,b.p[2]];
 for(const t of triangles(b)){const p=t.map(i=>point(b,i));assert.ok(Math.hypot(...cross(sub(p[1],p[0]),sub(p[2],p[0])))>1e-6,'degenerate triangle');
  const uv=t.map(i=>b.stone.slice(i*3,i*3+2));assert.ok(Math.abs((uv[1][0]-uv[0][0])*(uv[2][1]-uv[0][1])-(uv[1][1]-uv[0][1])*(uv[2][0]-uv[0][0]))>1e-8,'degenerate UV');
  for(let k=0;k<3;k++){const e=key(t[k])+'>'+key(t[(k+1)%3]);assert.ok(!edges.has(e),'inconsistent winding');edges.add(e);}
  volume+=dot(sub(p[0],origin),cross(sub(p[1],origin),sub(p[2],origin)))/6;}
 // Only the submerged footing is open.
 for(const e of edges){const [a,c]=e.split('>');if(!edges.has(c+'>'+a))for(const s of [a,c])assert.ok(Math.abs(+s.split(',')[1]-baseY)<1e-6,'hole above footing');}
 assert.ok(volume>0,'inward winding');
}
function seams(b,minimum){const seen=new Map();let count=0;
 for(let i=0;i<b.p.length/3;i++){const k=point(b,i).join(),uv=b.stone.slice(i*3,i*3+2),o=seen.get(k);
  if(!o){seen.set(k,uv);continue;}const du=Math.abs(uv[0]-o[0]);if(Math.abs(uv[1]-o[1])<1e-9&&du>=1&&Math.abs(du-Math.round(du))<1e-9)count++;}
 assert.ok(count>=minimum,'seam not coherent');}

const report={};
const cases=[[-80,300,8,13,13,-32],[-90,330,4.8,7.3,8.2,-33],[-60,500,14,27,25,61],[-70,520,3.95,8.7,6.6,7],[-360,900,54,105,31,101],[-330,850,27,54,24,102]];
for(let seed=1;seed<=60;seed++)cases.push([-100,seed*40,4+seed%11,6+seed%13,6+seed%19,seed*37]);
for(const args of cases){
 const [x,z,sx,sz,h]=args,ref=new Batch();oldStack(ref,...args);
 const low=new Batch();seaStack(low,...args);
 assert.deepEqual([low.p,low.c,low.i,low.u,low.stone],[ref.p,ref.c,ref.i,ref.u,ref.stone],'Low parity');
 const high=new Batch(true),again=new Batch(true);seaStack(high,...args);seaStack(again,...args);
 assert.deepEqual(high,again);
 const large=Math.max(sx,sz)>=20,count=high.i.length/3;assert.ok(count<=(large?3000:800),'triangle budget '+count);
 report[large?'large':'small']=count;
 const was=box(ref),now=box(high),guard=stackEnvelope(x,z,sx,sz);
 for(const q of [0,2])assert.ok(now.lo[q]>=was.lo[q]-1e-8&&now.hi[q]<=was.hi[q]+1e-8,'envelope');
 assert.ok(now.lo[0]>=guard.minX&&now.hi[0]<=guard.maxX&&now.lo[2]>=guard.minZ&&now.hi[2]<=guard.maxZ);
 assert.ok(now.hi[1]<=WATER+h*1.05&&now.lo[1]>=was.lo[1]-1e-8);
 sameWaterline(ref,high);sound(high,WATER-.22*h);seams(high,large?21:13);
}
for(const [zc,id] of [[96,0],[1248,6],[-2400,-13],[5000,26],[9000,47]]){
 const high=new Batch(true),again=new Batch(true);seaArch(high,zc,id);seaArch(again,zc,id);assert.deepEqual(high,again);
 // The arch is appended first; its two companion stacks follow.
 const vertices=37*19,indices=36*18*6,arch=new Batch(true);
 arch.p=high.p.slice(0,vertices*3);arch.c=high.c.slice(0,vertices*3);arch.stone=high.stone.slice(0,vertices*3);arch.i=high.i.slice(0,indices);
 assert.ok(arch.i.every(i=>i<vertices));assert.ok(high.i.slice(indices).every(i=>i>=vertices));
 assert.ok(indices/3<=3000);assert.ok((high.i.length-indices)/3<=1600);
 const ref=new Batch();oldArch(ref,zc,id);const was=box(ref),now=box(arch);
 for(const q of [0,1,2])assert.ok(now.lo[q]>=was.lo[q]-1e-8&&now.hi[q]<=was.hi[q]+1e-8,'arch envelope');
 sameWaterline(ref,arch);sound(arch,was.lo[1]);seams(arch,37);
 report.arch=indices/3;
}
console.log(JSON.stringify({...report,passed:'sea stack and arch High shapes; Low stacks identical'}));
