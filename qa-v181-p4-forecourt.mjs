// V181 P4: hamlet forecourt paving. Self-contained: synthetic streamed terrain,
// no three.js, assets or network. Run: node qa-v181-p4-forecourt.mjs
import assert from 'node:assert/strict';
import {addHamletForecourt,hamletPathUpper} from './docs/hamlet-forecourt.js';

const ZC=-480,Z0=ZC-96,LO=11.2,LIFT=.032;
const tint=h=>[(h>>16&255)/255,(h>>8&255)/255,(h&255)/255];
const mult=(a,x)=>[a[0]*x,a[1]*x,a[2]*x];
const STONE=tint(0xb0a28d);

// Mirrors the parts of world.js Batch that the forecourt uses.
function batch(){
 return {p:[],c:[],i:[],stone:[],
  tri(a,b,c,col,material){
   const at=this.p.length/3;
   const spec=typeof material==='string'?{plane:material,scale:2,tag:1}:material;
   for(const v of [a,b,c]){
    assert.equal(spec.plane,'xz');
    this.p.push(...v);this.c.push(...col);this.stone.push(v[0]/spec.scale,v[2]/spec.scale,spec.tag);
   }
   this.i.push(at,at+1,at+2);
  }};
}
// High terrain layout: rows across the tile, toe-relative stations (world.js
// terrainOffsets) and the A-B-D / B-C-D winding of Batch.q().
function hostTerrain(roadX,toe,step=2){
 const p=[],i=[],count=Math.round(192/step);let n=0;
 for(let j=0;j<=count;j++){
  const z=Z0+192*j/count,t=toe(z),rx=roadX(z);
  const os=[8.3,(8.3+t)/2,t-.30,t+.20,t+.62,t+1.05,t+1.55,t+2.05,t+2.58,t+3.16,t+3.76,t+4.46,t+5.25,t+6.6,t+8.8,t+11.8,41];
  n=os.length;
  for(let k=0;k<n;k++){
   const o=os[k];p.push(rx+o,4+.09*o+.22*Math.sin(o*.9+z*.13)+.14*Math.cos(z*.31),z);
   if(j&&k){const v=j*n+k,a=v-n-1,b=v-1,c=v,d=v-n;i.push(a,b,d,b,c,d);}
  }
 }
 return {p,i};
}
// Independent copy of the V180 footprint clipping, used as the reference.
function reference(terrain,roadX){
 const {p,i}=terrain,out=[];
 const cut=(q,f)=>{const r=[];for(let k=0;k<q.length;k++){const a=q[k],b=q[(k+1)%q.length],da=f(a),db=f(b);
  if(da>=-1e-10)r.push(a);
  if((da>=-1e-10)!==(db>=-1e-10)){const t=da/(da-db);r.push(a.map((x,j)=>x+(b[j]-x)*t));}}return r;};
 for(let k=0;k<i.length;k+=3){
  let q=[i[k],i[k+1],i[k+2]].map(j=>{const x=p[j*3],z=p[j*3+2],o=x-roadX(z);return [x,p[j*3+1],z,o-LO,hamletPathUpper(z,ZC)-o];});
  for(const f of [v=>v[2]-(ZC-40),v=>ZC+40-v[2],v=>v[3],v=>v[4]])q=cut(q,f);
  for(let j=1;j<q.length-1;j++){const t=[q[0],q[j],q[j+1]];if(Math.abs(signed(t))>1e-12)out.push(t);}
 }
 return out;
}
// Twice the plan area. Upward-facing host triangles are negative here.
function signed([a,c,d]){return (c[0]-a[0])*(d[2]-a[2])-(c[2]-a[2])*(d[0]-a[0]);}
const planArea=tris=>tris.reduce((s,t)=>s+Math.abs(signed(t))*.5,0);
const centroid=t=>[0,1,2].map(k=>(t[0][k]+t[1][k]+t[2][k])/3);
function output(b){
 const out=[];
 for(let k=0;k<b.i.length;k+=3){
  const ids=[b.i[k],b.i[k+1],b.i[k+2]];
  const t=ids.map(j=>[b.p[j*3],b.p[j*3+1],b.p[j*3+2]]);
  t.shade=b.c[ids[0]*3]/STONE[0];out.push(t);
 }
 return out;
}
// Net boundary of an oriented triangle soup: weld, split each edge at every
// vertex lying on it, then cancel opposite directions. With one winding, an
// identical boundary means identical coverage: no holes and no double layers.
function boundary(tris){
 const pts=[],grid=new Map();
 const weld=v=>{
  const i=Math.floor(v[0]*100),j=Math.floor(v[2]*100);
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const n of grid.get((i+a)+','+(j+b))||[])
   if(Math.hypot(pts[n][0]-v[0],pts[n][1]-v[2])<1e-6)return n;
  const n=pts.push([v[0],v[2]])-1,key=i+','+j;
  if(!grid.has(key))grid.set(key,[]);grid.get(key).push(n);return n;
 };
 const faces=tris.map(t=>t.map(weld));
 const order=pts.map((_,n)=>n).sort((a,b)=>pts[a][1]-pts[b][1]);
 const from=z=>{let l=0,h=order.length;while(l<h){const m=(l+h)>>1;if(pts[order[m]][1]<z)l=m+1;else h=m;}return l;};
 const net=new Map();
 for(const f of faces)for(let e=0;e<3;e++){
  const u=f[e],v=f[(e+1)%3];if(u===v)continue;
  const [ax,az]=pts[u],[bx,bz]=pts[v],dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz),on=[[0,u],[1,v]];
  for(let k=from(Math.min(az,bz)-1e-6);k<order.length&&pts[order[k]][1]<=Math.max(az,bz)+1e-6;k++){
   const n=order[k];if(n===u||n===v)continue;
   const px=pts[n][0]-ax,pz=pts[n][1]-az,t=(px*dx+pz*dz)/(len*len);
   if(t>0&&t<1&&Math.abs(px*dz-pz*dx)/len<1e-6)on.push([t,n]);
  }
  on.sort((a,b)=>a[0]-b[0]);
  for(let k=1;k<on.length;k++){
   const a=on[k-1][1],b=on[k][1],key=a<b?a+','+b:b+','+a;
   net.set(key,(net.get(key)||0)+(a<b?1:-1));
  }
 }
 const segments=[];
 for(const [key,count]of net){
  if(!count)continue;
  assert.equal(Math.abs(count),1,'overlapping boundary layers');
  const [a,b]=key.split(',').map(Number);
  segments.push(count>0?[pts[a],pts[b]]:[pts[b],pts[a]]);
 }
 return segments;
}
const length=segments=>segments.reduce((s,[a,b])=>s+Math.hypot(b[0]-a[0],b[1]-a[1]),0);
function distance(x,z,[a,b]){
 const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
 return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);
}
const nearest=(x,z,segments)=>segments.reduce((m,s)=>Math.min(m,distance(x,z,s)),Infinity);
function barycentric(t,x,z){
 const [a,b,c]=t,det=signed(t);
 const v=((x-a[0])*(c[2]-a[2])-(z-a[2])*(c[0]-a[0]))/det;
 const w=((b[0]-a[0])*(z-a[2])-(b[2]-a[2])*(x-a[0]))/det;
 return [1-v-w,v,w];
}
// Tile host triangles by 2m z band so height lookups stay fast.
function heightLookup(terrain){
 const bands=new Map();
 for(let k=0;k<terrain.i.length;k+=3){
  const t=[0,1,2].map(e=>{const j=terrain.i[k+e];return [terrain.p[j*3],terrain.p[j*3+1],terrain.p[j*3+2]];});
  const low=Math.min(...t.map(v=>v[2])),high=Math.max(...t.map(v=>v[2]));
  for(let n=Math.floor((low-1e-6)/2);n<=Math.floor((high+1e-6)/2);n++){if(!bands.has(n))bands.set(n,[]);bands.get(n).push(t);}
 }
 return (x,z)=>{
  for(const t of bands.get(Math.floor(z/2))||[]){
   const w=barycentric(t,x,z);
   if(w.every(q=>q>=-1e-6))return w[0]*t[0][1]+w[1]*t[1][1]+w[2]*t[2][1];
  }
  return NaN;
 };
}
function build(terrain,roadX){
 const b=batch();
 // A pre-existing prop triangle proves first/count are relative.
 b.tri([0,0,0],[0,0,1],[1,0,0],[1,1,1],'xz');
 const result=addHamletForecourt(b,terrain,ZC,{roadX,tint,mult});
 assert.ok(result,'forecourt built');
 assert.equal(result.first,3);
 b.p.splice(0,9);b.c.splice(0,9);b.stone.splice(0,9);b.i.splice(0,3);
 for(let k=0;k<b.i.length;k++)b.i[k]-=3;
 return {b,result};
}
function check(name,terrain,roadX,expectCourses){
 const {b,result}=build(terrain,roadX),tris=output(b),ref=reference(terrain,roadX);
 // Metadata and budget.
 assert.equal(result.triangles,tris.length);
 assert.equal(result.count,tris.length*3);
 assert.equal(result.vertexCount,tris.length*3);
 assert.equal(result.lift,LIFT);
 assert.equal(result.courses,expectCourses,name+': course cuts');
 assert.ok(result.added<=2500,name+': added '+result.added);
 // `added` is relative to V180, whose sliver cutoff was slightly coarser.
 const oldCount=ref.filter(t=>Math.abs(signed(t))>=1e-8).length;
 assert.equal(result.added,tris.length-oldCount,name+': added count');
 // Exact area.
 assert.ok(Math.abs(planArea(tris)-planArea(ref))<1e-6,name+': area '+(planArea(tris)-planArea(ref)));
 assert.ok(Math.abs(result.area-planArea(ref))<1e-6,name+': reported area');
 // Finite, upward, on the host plane plus lift, inside the z clip.
 const height=heightLookup(terrain);
 for(const t of tris){
  assert.ok(t.flat().every(Number.isFinite)&&Number.isFinite(t.shade),name+': finite');
  assert.ok(signed(t)<1e-9&&Math.abs(signed(t))>=1e-10,name+': winding/degenerate');
  for(const [x,y,z]of t){
   assert.ok(z>=ZC-40-1e-8&&z<=ZC+40+1e-8,name+': z clip');
   assert.ok(Math.abs(y-height(x,z)-LIFT)<1e-5,name+': lift/plane');
  }
 }
 for(let k=2;k<b.stone.length;k+=3)assert.equal(b.stone[k],7);
 for(let k=0;k<b.p.length/3;k++){
  assert.equal(b.stone[k*3],b.p[k*3]/2);assert.equal(b.stone[k*3+1],b.p[k*3+2]/2);
 }
 // Seams and outline: same oriented boundary as V180.
 const was=boundary(ref),now=boundary(tris);
 assert.ok(Math.abs(length(now)-length(was))<1e-4,name+': boundary length '+(length(now)-length(was)));
 for(const [a,c]of now){
  const x=(a[0]+c[0])/2,z=(a[1]+c[1])/2;
  assert.ok(was.some(s=>distance(x,z,s)<2e-6&&(c[0]-a[0])*(s[1][0]-s[0][0])+(c[1]-a[1])*(s[1][1]-s[0][1])>0),name+': outline moved or gap at '+x+','+z);
 }
 // Tone: only the dark border or paving within +/-6% of the V180 mean.
 let dark=0,light=0;
 for(const t of tris){
  const [x,,z]=centroid(t);
  if(t.shade<.7){
   dark++;assert.ok(Math.abs(t.shade-.54)<1e-9);
   assert.ok(nearest(x,z,was)<.9,name+': dark away from edge at '+x+','+z);
  }else{
   light++;assert.ok(t.shade>=.96*.94-1e-9&&t.shade<=.96*1.06+1e-9,name+': tone '+t.shade);
   assert.ok(nearest(x,z,was)>.08,name+': paving on the border at '+x+','+z);
  }
 }
 assert.ok(dark&&light);
 console.log('ok',name,{triangles:result.triangles,added:result.added,courses:result.courses});
 return tris;
}

const straight=()=>0;
const curved=z=>6*Math.sin(z/90)+2*Math.sin(z/37);
const calmToe=z=>11.2+.6*Math.sin(z*.06);
// Toe drift with the amplitudes/frequencies of world.js rightCut (sine stand-in
// for its noise terms): stations wander across the course lines.
const roughToe=z=>11.9+.9*Math.sin(z*.041)+.75*Math.sin(z*.084)+.32*Math.sin(z*.171+.7);

// The outline function itself is unchanged.
assert.ok(Math.abs(hamletPathUpper(ZC+12,ZC)-21.45)<1e-12);
assert.ok(Math.abs(hamletPathUpper(ZC-40,ZC)-11.62)<1e-12);
assert.ok(Math.abs(hamletPathUpper(ZC-18,ZC)-14.45)<1e-12);

const flat=check('straight road',hostTerrain(straight,calmToe),straight,true);
check('curved road',hostTerrain(curved,calmToe),curved,true);
check('curved road, drifting toe',hostTerrain(curved,roughToe),curved,true);
check('over-fine host falls back',hostTerrain(curved,calmToe,.8),curved,false);

// Border width and course widths on a straight, full-width pocket section.
{
 const z=ZC+12.37,strip=flat.filter(t=>Math.min(t[0][2],t[1][2],t[2][2])<=z&&Math.max(t[0][2],t[1][2],t[2][2])>=z);
 const shade=(x,at=z,list=strip)=>{
  const t=list.find(t=>barycentric(t,x,at).every(w=>w>=-1e-9));
  assert.ok(t,'uncovered point '+x+','+at);return t.shade;
 };
 const hi=21.45;
 for(const x of [LO+.01,LO+.15,LO+.29,hi-.29,hi-.15,hi-.01])assert.ok(shade(x)<.7,'border dark at '+x);
 for(const x of [LO+.31,LO+.5,hi-.5,hi-.31])assert.ok(shade(x)>.7,'paving light at '+x);
 // Both end caps are only .42m wide, so they are drain all the way across.
 for(const at of [ZC-39.85,ZC+39.85])assert.ok(shade(LO+.2,at,flat)<.7,'end border at '+at);
 const joints=[];let last=shade(LO+.35);
 for(let x=LO+.35;x<hi-.35;x+=.002){const s=shade(x);if(Math.abs(s-last)>1e-9){joints.push(x);last=s;}}
 assert.ok(joints.length>=8,'courses across the pocket: '+joints.length);
 const widths=joints.slice(1).map((x,k)=>x-joints[k]);
 assert.ok(widths.every(w=>w>.797&&w<1.003),'course widths '+widths.map(w=>w.toFixed(3)));
 assert.ok(Math.max(...widths)-Math.min(...widths)>.04,'courses are irregular');
 console.log('ok border and courses',widths.map(w=>w.toFixed(2)).join(' '));
}

// Deterministic, and unchanged null behaviour.
{
 const terrain=hostTerrain(curved,calmToe);
 const snapshot=()=>{const {b,result}=build(terrain,curved);return {p:b.p,c:b.c,i:b.i,stone:b.stone,result};};
 assert.deepEqual(snapshot(),snapshot());
 const context={roadX:curved,tint,mult};
 assert.equal(addHamletForecourt(batch(),null,ZC,context),null);
 assert.equal(addHamletForecourt(batch(),{p:[],i:[]},ZC,context),null);
 const empty=batch();
 assert.equal(addHamletForecourt(empty,terrain,ZC+2000,context),null);
 assert.equal(empty.i.length,0);
 console.log('ok determinism and empty hosts');
}
// Dense disjoint host strips each cross the border. Even without courses,
// adding one extra triangle per strip would exceed 2500; final fallback
// must restore the original fan and exactly preserve its full area.
{
 const p=[],i=[],rows=2600,lo=ZC-35,step=70/rows;
 for(let k=0;k<rows;k++){const z=lo+k*step,j=p.length/3;p.push(LO+.01,4,z, LO+.01,4,z+step*.8, LO+.62,4,z);i.push(j,j+1,j+2);}
 const host={p,i},{result}=build(host,straight),base=reference(host,straight);
 assert.equal(result.courses,false);assert.equal(result.border,false);
 assert.equal(result.added,0);assert.equal(result.triangles,rows);
 assert.ok(Math.abs(result.area-planArea(base))<1e-8);
 console.log('ok hard final budget fallback',result.triangles,result.added);
}
console.log('PASS qa-v181-p4-forecourt');
