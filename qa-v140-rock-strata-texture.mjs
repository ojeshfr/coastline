// V140: sea landmark rock UVs only. Geometry, colour, indices and surface tags
// must equal V135 exactly; beds must no longer zigzag from column to column.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {h2} from './docs/offroad-surface.js';
import {addSeaStack,addSeaArch} from './docs/sea-landmark-shapes.js';

const url=new URL('./docs/world.js',import.meta.url),source=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const {Batch,roadX,WATER}=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {Batch,roadX,WATER};').toString('base64'));

const mix=(a,b,t)=>a+(b-a)*t;
const rng=(k,n)=>{let i=0;return ()=>h2(k,++i,n);};
const tint=hex=>{const c=new T.Color(hex);return [c.r,c.g,c.b];};
const mult=(a,x)=>a.map(v=>v*x),blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const sc={moss:tint(0x576846),sand:tint(0xc3aa89),shale:tint(0x766e63),stone:tint(0xa99a82)};
const deps={rng,WATER,sc,mult,blend};

// Frozen V135 generators (the reference for parity and the "before" metric).
const PI=Math.PI,TAU=2*PI,UV=.31;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const sm=(a,b,n)=>{const t=clamp((n-a)/(b-a),0,1);return t*t*(3-2*t);};
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const gauss=(d,w)=>Math.exp(-((d/w)**2));
const TAPER=[1.16,1.03,.9,.81,.68,.52,.37],UP=[-.22,.02,.22,.41,.64,.86,1.0];
const SMALL_LEVELS=[.055,.095,.15,.26,.39,.53,.67,.81];
const LARGE_LEVELS=[.04,.06,.085,.11,.15,.21,.28,.35,.42,.49,.56,.63,.70,.77,.83,.89];
const taperAt=v=>{let i=1;while(i<UP.length-2&&v>UP[i+1])i++;return TAPER[i]+(TAPER[i+1]-TAPER[i])*clamp((v-UP[i])/(UP[i+1]-UP[i]),0,1);};
function around(ring){const s=[0];for(let i=1;i<=ring.length;i++)s.push(s[i-1]+dist(ring[i-1],ring[i%ring.length]));
 const total=s[ring.length],repeats=Math.max(1,Math.round(total*UV));return s.map(a=>a/total*repeats);}

function oldStack(b,x,z,sx,sz,h,seed){
 const R=rng(seed,840),N=16,rs=Array.from({length:N},()=>.76+.44*R()),caps=Array.from({length:N},()=>.88+.17*R()),offset=(R()-.5)*1.05,skew=(R()-.5)*.34;
 const old=UP.map((v,j)=>rs.map((r,k)=>{const a=k*TAU/N+offset;return [x+Math.cos(a)*sx*r*TAPER[j]+skew*sx*v,WATER+h*v*(j>=3?caps[k]:1),z+Math.sin(a)*sz*r*TAPER[j]+.1*sz*v];}));
 const bound=old.flat();bound.push([x+sx*skew,WATER+h*1.01,z+.1*sz]);
 const minX=Math.min(...bound.map(p=>p[0])),maxX=Math.max(...bound.map(p=>p[0])),minZ=Math.min(...bound.map(p=>p[2])),maxZ=Math.max(...bound.map(p=>p[2]));
 const large=Math.max(sx,sz)>=20,m=large?4:2,n=N*m,levels=large?LARGE_LEVELS:SMALL_LEVELS;
 const start=((Math.round((PI-offset)/(TAU/N))%N+N)%N)*m;
 const column=fn=>Array.from({length:n},(_,i)=>{const s=(i+start)%n;return fn(Math.floor(s/m),(s%m)/m,s%m);});
 const base=j=>column((k,f)=>lerp(old[j][k],old[j][(k+1)%N],f));
 const low=base(0),shelf=base(1),t=-UP[0]/(UP[1]-UP[0]);
 const water=column((k,f,q)=>{const l=(k+1)%N,A=lerp(old[0][k],old[1][k],t),D=lerp(old[0][k],old[1][l],t),B=lerp(old[0][l],old[1][l],t);
  const p=m===2?[A,D][q]:[A,lerp(A,D,.5),D,lerp(D,B,.5)][q];return [p[0],WATER,p[2]];});
 const S=rng(seed,841),phase=Array.from({length:8},()=>S()*TAU);
 const plan=column((k,f)=>{const l=(k+1)%N,a=k*TAU/N+offset,c=l*TAU/N+offset,
  px=Math.cos(a)*rs[k]*(1-f)+Math.cos(c)*rs[l]*f,pz=Math.sin(a)*rs[k]*(1-f)+Math.sin(c)*rs[l]*f;return {px,pz,a:(k+f)*TAU/N+offset};});
 const shape=({a},v)=>{const w=sm(.02,.2,v);
  let r=1+w*(.11*Math.sin(3*a+phase[0]+v*1.1)+.055*Math.sin(5*a+phase[1]-v*2)+.045*Math.sin(v*31+.8*Math.sin(a+phase[2])));
  for(let q=0;q<3;q++){const at=phase[3]+q*TAU/3+.45*Math.sin(phase[4]+q*2.1)+.25*v;r-=w*.16*gauss(Math.atan2(Math.sin(a-at),Math.cos(a-at)),.16);}
  return r*(1-.17*gauss(v-.072,.032)*(.75+.25*Math.sin(2*a+phase[5])));};
 const crest=a=>.955+.07*Math.sin(a+phase[6])+.02*Math.sin(3*a+phase[7]);
 const at=(e,v,inset=1)=>{const r=shape(e,v)*taperAt(v)*inset;return [x+skew*sx*v+e.px*sx*r,WATER+h*v*(1+(crest(e.a)-1)*sm(.2,.9,v)),z+.1*sz*v+e.pz*sz*r];};
 const rim=plan.map(e=>at(e,.94)),inner=plan.map((e,i)=>{const p=at(e,.94,.55);p[1]=rim[i][1]-.065*h;return p;});
 const upper=[...levels.map(v=>plan.map(e=>at(e,v))),rim,inner];
 const center=[x+skew*sx*.94,Math.min(...inner.map(p=>p[1]))-.02*h,z+.094*sz];
 const fit=(axis,mid,lo,hi)=>{const all=[...upper.flat(),center],most=Math.max(0,...all.map(p=>p[axis]-mid)),least=Math.min(0,...all.map(p=>p[axis]-mid));
  const up=most>hi-mid?(hi-mid)/most:1,down=least<lo-mid?(lo-mid)/least:1;for(const p of all){const d=p[axis]-mid;p[axis]=mid+d*(d>0?up:down);}};
 fit(0,x,minX,maxX);fit(2,z,minZ,maxZ);
 const rings=[low,water,shelf,...upper],U=around(shelf);
 const V=[low.map((p,i)=>WATER*UV-dist(p,water[i])*UV),water.map(()=>WATER*UV)];
 for(let j=2;j<rings.length;j++)V.push(rings[j].map((p,i)=>V[j-1][i]+dist(p,rings[j-1][i])*UV));
 let prev=null;
 for(let j=0;j<rings.length;j++){
  const colors=rings[j].map(p=>{const v=(p[1]-WATER)/h;let c=j===0?sc.shale:j<3?blend(sc.shale,sc.sand,.13):j>=rings.length-2?blend(sc.shale,sc.moss,.55):blend(sc.shale,sc.stone,.26+.18*Math.sin(v*23+phase[2])+.16*S());
   return mult(c,(v>.035&&v<.11?.78:.86)+.17*S()+.2*clamp(v,0,1));});
  const row=Array.from({length:n+1},(_,i)=>b.v(rings[j][i%n],colors[i%n],null,[U[i],V[j][i%n],2]));
  if(prev)for(let i=0;i<n;i++)b.q(prev[i+1],prev[i],row[i],row[i+1]);
  prev=row;
 }
 const flat=(p,c)=>b.v(p,c,null,[p[0]*UV,p[2]*UV,2]);
 const cap=inner.map(p=>flat(p,mult(blend(sc.shale,sc.moss,.55),.9+.18*S()))),mid=flat(center,sc.moss);
 for(let i=0;i<n;i++)b.i.push(mid,cap[(i+1)%n],cap[i]);
}

function oldArch(b,{x,z,H,span,depth,R,id}){
 const n=18,m=9,cage=[],centers=[];
 for(let j=0;j<=n;j++){const a=PI*j/n,cx=x+span*Math.cos(a),cy=WATER-1.15+H*Math.sin(a),rr=(4.15+1.4*Math.abs(Math.cos(a)))*(1+.13*Math.sin(j*1.9+id)),row=[];
  centers.push([cx,cy,z]);
  for(let k=0;k<m;k++){const v=k*TAU/m,t=rr*(.82+.26*R()),p=[cx+Math.cos(a)*Math.cos(v)*t,cy+Math.sin(a)*Math.cos(v)*t,z+Math.sin(v)*depth*(.78+.22*R())];
   let c=blend(sc.shale,sc.stone,.31+.26*Math.sin(p[1]*.58+p[2]*.29)+.27*R());if(p[1]>WATER+H*.80&&k<3)c=blend(c,sc.moss,.15);row.push({p,c:mult(c,.85+.23*R())});}
  cage.push(row);
 }
 const cols=m*2,rows=n*2,start=10,rings=[],colors=[];
 for(let jj=0;jj<=rows;jj++){
  const j=Math.min(n-1,jj>>1),t=(jj-j*2)/2,foot=Math.min(jj,rows-jj),w=sm(2,4,foot),path=PI*jj/rows,ring=[],tone=[];
  const centre=lerp(centers[j],centers[j+1],t);
  for(let i=0;i<cols;i++){
   const s=(i+start)%cols,k=s>>1,f=(s%2)/2,l=(k+1)%m,v=s*TAU/cols;
   const tri=key=>{const A=cage[j][k][key],B=cage[j][l][key],C=cage[j+1][l][key],D=cage[j+1][k][key];
    return f+t<=1?[0,1,2].map(q=>A[q]+(B[q]-A[q])*f+(D[q]-A[q])*t):[0,1,2].map(q=>C[q]+(D[q]-C[q])*(1-f)+(B[q]-C[q])*(1-t));};
   const lobe=.055*(1+Math.sin(3*v+path*4+id))+.025*(1+Math.sin(5*v-path*11));
   const joint=.14*(gauss(path-.72-.1*Math.sin(v+id),.11)+gauss(path-2.12-.12*Math.sin(v*2),.12));
   const notch=.15*gauss(foot-4,1.3),ledge=.025*(1+Math.sin(path*27+Math.sin(v)));
   const factor=1-w*(lobe+joint+notch+ledge),p=lerp(centre,tri('p'),factor);
   if(p[1]>centre[1])p[1]=centre[1]+(p[1]-centre[1])*(1-.28*w*gauss(path-PI*.53,.22));
   ring.push(p);tone.push(mult(tri('c'),1-w*(joint+notch)*.7));
  }
  rings.push(ring);colors.push(tone);
 }
 const U=around(rings[n]),V=[rings[0].map(p=>p[1]*UV)];
 for(let j=1;j<=rows;j++)V.push(rings[j].map((p,i)=>V[j-1][i]+dist(p,rings[j-1][i])*UV));
 let prev=null;
 for(let j=0;j<=rows;j++){
  const row=Array.from({length:cols+1},(_,i)=>b.v(rings[j][i%cols],colors[j][i%cols],null,[U[i],V[j][i%cols],2]));
  if(prev)for(let i=0;i<cols;i++)b.q(prev[i],row[i],row[i+1],prev[i+1]);
  prev=row;
 }
}

const uv=(b,i)=>b.stone.slice(i*3,i*3+2);
// Largest difference in V between columns of one ring, in atlas repeats.
const drift=(b,rows,width)=>Math.max(...Array.from({length:rows},(_,j)=>{const v=Array.from({length:width},(_,i)=>uv(b,j*width+i)[1]);return Math.max(...v)-Math.min(...v);}));
function check(now,was,rows,width){
 assert.deepEqual(now.p,was.p,'position parity');assert.deepEqual(now.i,was.i,'index parity');
 assert.deepEqual(now.c,was.c,'colour parity');assert.deepEqual(now.u,was.u);
 assert.equal(now.stone.length,was.stone.length);assert.ok(now.stone.every(Number.isFinite));
 for(let i=2;i<now.stone.length;i+=3)assert.equal(now.stone[i],was.stone[i],'surface tag');
 for(let t=0;t<now.i.length;t+=3){const [a,b,c]=now.i.slice(t,t+3).map(i=>uv(now,i));
  assert.ok(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))>1e-8,'degenerate UV');}
 let repeats=null;
 for(let j=0;j<rows;j++){
  const first=uv(now,j*width),last=uv(now,j*width+width-1),du=last[0]-first[0];
  assert.ok(du>=1&&Math.abs(du-Math.round(du))<1e-9&&last[1]===first[1],'seam period');
  repeats??=du;assert.equal(du,repeats,'seam period differs between rings');
  for(let i=0;i<width;i++){
   if(i)assert.ok(uv(now,j*width+i)[0]>uv(now,j*width+i-1)[0],'U not increasing');
   if(j)assert.ok(uv(now,j*width+i)[1]>uv(now,(j-1)*width+i)[1],'V not increasing');
  }
 }
 assert.ok(drift(now,rows,width)<1e-9,'beds drift between columns');
}

const report={stackDriftBefore:0,archDriftBefore:0};
const cases=[[-80,300,8,13,13,-32],[-90,330,4.8,7.3,8.2,-33],[-60,500,14,27,25,61],[-70,520,3.95,8.7,6.6,7],[-360,900,54,105,31,101],[-330,850,27,54,24,102]];
for(let seed=1;seed<=60;seed++)cases.push([-100,seed*40,4+seed%11,6+seed%13,6+seed%19,seed*37]);
for(const args of cases){
 const [,,sx,sz]=args,large=Math.max(sx,sz)>=20,width=(large?64:32)+1,rows=(large?16:8)+5;
 const was=new Batch(true),now=new Batch(true),again=new Batch(true);
 oldStack(was,...args);addSeaStack(now,...args,deps);addSeaStack(again,...args,deps);
 assert.deepEqual(now,again,'deterministic');check(now,was,rows,width);
 assert.ok(uv(now,width-1)[0]<=uv(was,width-1)[0],'more repeats round the stack than V135');
 report.stackDriftBefore=Math.max(report.stackDriftBefore,drift(was,rows,width));
}
for(const [zc,id] of [[96,0],[1248,6],[-2400,-13],[5000,26],[9000,47]]){
 const args=()=>{const R=rng(id,887),x=roadX(zc)-86,z=zc-9,H=20+R()*6,span=15+R()*4,depth=6.6+R()*2.6;return {x,z,H,span,depth,R,id};};
 const was=new Batch(true),now=new Batch(true);
 oldArch(was,args());addSeaArch(now,{...args(),WATER,sc,mult,blend});check(now,was,37,19);
 report.archDriftBefore=Math.max(report.archDriftBefore,drift(was,37,19));
}
// The metric has to see the V135 fault, or passing it means nothing.
assert.ok(report.stackDriftBefore>.25&&report.archDriftBefore>.25,'metric does not detect V135 drift');
console.log(JSON.stringify({...report,passed:'V140 rock UVs; V135 geometry, colour, index and tag parity'}));
