// Original High-only sea stack and sea arch shapes. Appends into the existing
// prop batch (cliff tag 2): no new draws, materials, textures or other resources.
const PI=Math.PI,TAU=2*PI;
// Atlas repeats per metre. The broad islets use longer repeats so the same
// beds do not stack into fine stripes at viewing distance.
const UV=.2,UV_LARGE=.13;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const sm=(a,b,n)=>{const t=clamp((n-a)/(b-a),0,1);return t*t*(3-2*t);};
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const gauss=(d,w)=>Math.exp(-((d/w)**2));
const TAPER=[1.16,1.03,.9,.81,.68,.52,.37],UP=[-.22,.02,.22,.41,.64,.86,1.0];
const SMALL_LEVELS=[.055,.095,.15,.26,.39,.53,.67,.81];
const LARGE_LEVELS=[.04,.06,.085,.11,.15,.21,.28,.35,.42,.49,.56,.63,.70,.77,.83,.89];
const taperAt=v=>{let i=1;while(i<UP.length-2&&v>UP[i+1])i++;return TAPER[i]+(TAPER[i+1]-TAPER[i])*clamp((v-UP[i])/(UP[i+1]-UP[i]),0,1);};
// Arc length round a closed reference section, snapped to whole texture repeats
// so the duplicated seam column samples the same texels on both sides.
function around(ring,density){const s=[0];for(let i=1;i<=ring.length;i++)s.push(s[i-1]+dist(ring[i-1],ring[i%ring.length]));
 const total=s[ring.length],repeats=Math.max(1,Math.round(total*density));return s.map(a=>a/total*repeats);}
// One V per ring, advanced by the mean distance to the previous ring. Summing
// each column separately made the beds drift apart and zigzag up the rock.
const step=(a,b)=>a.reduce((s,p,i)=>s+dist(p,b[i]),0)/a.length;

export function addSeaStack(b,x,z,sx,sz,h,seed,{rng,WATER,sc,mult,blend}){
 // Same first draws as the previous 16x7 form: it remains the footprint,
 // submerged footing and exact waterline of the new shape.
 const R=rng(seed,840),N=16,rs=Array.from({length:N},()=>.76+.44*R()),caps=Array.from({length:N},()=>.88+.17*R()),offset=(R()-.5)*1.05,skew=(R()-.5)*.34;
 const old=UP.map((v,j)=>rs.map((r,k)=>{const a=k*TAU/N+offset;return [x+Math.cos(a)*sx*r*TAPER[j]+skew*sx*v,WATER+h*v*(j>=3?caps[k]:1),z+Math.sin(a)*sz*r*TAPER[j]+.1*sz*v];}));
 const bound=old.flat();bound.push([x+sx*skew,WATER+h*1.01,z+.1*sz]);
 const minX=Math.min(...bound.map(p=>p[0])),maxX=Math.max(...bound.map(p=>p[0])),minZ=Math.min(...bound.map(p=>p[2])),maxZ=Math.max(...bound.map(p=>p[2]));
 const large=Math.max(sx,sz)>=20,m=large?4:2,n=N*m,levels=large?LARGE_LEVELS:SMALL_LEVELS;
 // Put the UV seam on the seaward (-x) side, away from the road.
 const start=((Math.round((PI-offset)/(TAU/N))%N+N)%N)*m;
 const column=fn=>Array.from({length:n},(_,i)=>{const s=(i+start)%n;return fn(Math.floor(s/m),(s%m)/m,s%m);});
 const base=j=>column((k,f)=>lerp(old[j][k],old[j][(k+1)%N],f));
 const low=base(0),shelf=base(1),t=-UP[0]/(UP[1]-UP[0]);
 // Exact cross section of the previous triangulation at sea level.
 const water=column((k,f,q)=>{const l=(k+1)%N,A=lerp(old[0][k],old[1][k],t),D=lerp(old[0][k],old[1][l],t),B=lerp(old[0][l],old[1][l],t);
  const p=m===2?[A,D][q]:[A,lerp(A,D,.5),D,lerp(D,B,.5)][q];return [p[0],WATER,p[2]];});
 const S=rng(seed,841),phase=Array.from({length:8},()=>S()*TAU);
 const plan=column((k,f)=>{const l=(k+1)%N,a=k*TAU/N+offset,c=l*TAU/N+offset,
  px=Math.cos(a)*rs[k]*(1-f)+Math.cos(c)*rs[l]*f,pz=Math.sin(a)*rs[k]*(1-f)+Math.sin(c)*rs[l]*f;return {px,pz,a:(k+f)*TAU/N+offset};});
 const shape=({a},v)=>{const w=sm(.02,.2,v);
  let r=1+w*(.11*Math.sin(3*a+phase[0]+v*1.1)+.055*Math.sin(5*a+phase[1]-v*2)+.045*Math.sin(v*31+.8*Math.sin(a+phase[2])));
  // Three leaning vertical joints and an undercut just above the waves.
  for(let q=0;q<3;q++){const at=phase[3]+q*TAU/3+.45*Math.sin(phase[4]+q*2.1)+.25*v;r-=w*.16*gauss(Math.atan2(Math.sin(a-at),Math.cos(a-at)),.16);}
  return r*(1-.17*gauss(v-.072,.032)*(.75+.25*Math.sin(2*a+phase[5])));};
 const crest=a=>.955+.07*Math.sin(a+phase[6])+.02*Math.sin(3*a+phase[7]);
 const at=(e,v,inset=1)=>{const r=shape(e,v)*taperAt(v)*inset;return [x+skew*sx*v+e.px*sx*r,WATER+h*v*(1+(crest(e.a)-1)*sm(.2,.9,v)),z+.1*sz*v+e.pz*sz*r];};
 const rim=plan.map(e=>at(e,.94)),inner=plan.map((e,i)=>{const p=at(e,.94,.55);p[1]=rim[i][1]-.065*h;return p;});
 const upper=[...levels.map(v=>plan.map(e=>at(e,v))),rim,inner];
 const center=[x+skew*sx*.94,Math.min(...inner.map(p=>p[1]))-.02*h,z+.094*sz];
 // Fit only the new upper work back inside the previous X/Z box.
 const fit=(axis,mid,lo,hi)=>{const all=[...upper.flat(),center],most=Math.max(0,...all.map(p=>p[axis]-mid)),least=Math.min(0,...all.map(p=>p[axis]-mid));
  const up=most>hi-mid?(hi-mid)/most:1,down=least<lo-mid?(lo-mid)/least:1;for(const p of all){const d=p[axis]-mid;p[axis]=mid+d*(d>0?up:down);}};
 fit(0,x,minX,maxX);fit(2,z,minZ,maxZ);
 // U follows a mid-height section, sharing the taper's stretch between the
 // broad foot and the narrow head instead of crowding it all into the head.
 const density=large?UV_LARGE:UV,rings=[low,water,shelf,...upper],U=around(upper[levels.length>>1],density);
 const V=[WATER*density-step(low,water)*density,WATER*density];
 for(let j=2;j<rings.length;j++)V.push(V[j-1]+step(rings[j],rings[j-1])*density);
 let prev=null;
 for(let j=0;j<rings.length;j++){
  const colors=rings[j].map(p=>{const v=(p[1]-WATER)/h;let c=j===0?sc.shale:j<3?blend(sc.shale,sc.sand,.13):j>=rings.length-2?blend(sc.shale,sc.moss,.55):blend(sc.shale,sc.stone,.26+.18*Math.sin(v*23+phase[2])+.16*S());
   return mult(c,(v>.035&&v<.11?.78:.86)+.17*S()+.2*clamp(v,0,1));});
  const row=Array.from({length:n+1},(_,i)=>b.v(rings[j][i%n],colors[i%n],null,[U[i],V[j],2]));
  if(prev)for(let i=0;i<n;i++)b.q(prev[i+1],prev[i],row[i],row[i+1]);
  prev=row;
 }
 // The dipped crown gets its own planar mapping, avoiding a pinched fan.
 const flat=(p,c)=>b.v(p,c,null,[p[0]*density,p[2]*density,2]);
 const cap=inner.map(p=>flat(p,mult(blend(sc.shale,sc.moss,.55),.9+.18*S()))),mid=flat(center,sc.moss);
 for(let i=0;i<n;i++)b.i.push(mid,cap[(i+1)%n],cap[i]);
}

export function addSeaArch(b,{x,z,H,span,depth,R,id,WATER,sc,mult,blend}){
 const n=18,m=9,cage=[],centers=[];
 // Previous coarse arch, with identical random draws, used as a control cage.
 for(let j=0;j<=n;j++){const a=PI*j/n,cx=x+span*Math.cos(a),cy=WATER-1.15+H*Math.sin(a),rr=(4.15+1.4*Math.abs(Math.cos(a)))*(1+.13*Math.sin(j*1.9+id)),row=[];
  centers.push([cx,cy,z]);
  for(let k=0;k<m;k++){const v=k*TAU/m,t=rr*(.82+.26*R()),p=[cx+Math.cos(a)*Math.cos(v)*t,cy+Math.sin(a)*Math.cos(v)*t,z+Math.sin(v)*depth*(.78+.22*R())];
   let c=blend(sc.shale,sc.stone,.31+.26*Math.sin(p[1]*.58+p[2]*.29)+.27*R());if(p[1]>WATER+H*.80&&k<3)c=blend(c,sc.moss,.15);row.push({p,c:mult(c,.85+.23*R())});}
  cage.push(row);
 }
 // Each cage triangle is split in four. Undisplaced points stay on the old
 // surface, so both footings and their waterlines are unchanged.
 const cols=m*2,rows=n*2,start=10,rings=[],colors=[];
 for(let jj=0;jj<=rows;jj++){
  const j=Math.min(n-1,jj>>1),t=(jj-j*2)/2,foot=Math.min(jj,rows-jj),w=sm(2,4,foot),path=PI*jj/rows,ring=[],tone=[];
  const centre=lerp(centers[j],centers[j+1],t);
  for(let i=0;i<cols;i++){
   const s=(i+start)%cols,k=s>>1,f=(s%2)/2,l=(k+1)%m,v=s*TAU/cols;
   const tri=key=>{const A=cage[j][k][key],B=cage[j][l][key],C=cage[j+1][l][key],D=cage[j+1][k][key];
    return f+t<=1?[0,1,2].map(q=>A[q]+(B[q]-A[q])*f+(D[q]-A[q])*t):[0,1,2].map(q=>C[q]+(D[q]-C[q])*(1-f)+(B[q]-C[q])*(1-t));};
   // Only inward erosion: the old envelope and open passage are preserved.
   const lobe=.055*(1+Math.sin(3*v+path*4+id))+.025*(1+Math.sin(5*v-path*11));
   const joint=.14*(gauss(path-.72-.1*Math.sin(v+id),.11)+gauss(path-2.12-.12*Math.sin(v*2),.12));
   const notch=.15*gauss(foot-4,1.3),ledge=.025*(1+Math.sin(path*27+Math.sin(v)));
   const factor=1-w*(lobe+joint+notch+ledge),p=lerp(centre,tri('p'),factor);
   if(p[1]>centre[1])p[1]=centre[1]+(p[1]-centre[1])*(1-.28*w*gauss(path-PI*.53,.22));
   ring.push(p);tone.push(mult(tri('c'),1-w*(joint+notch)*.7));
  }
  rings.push(ring);colors.push(tone);
 }
 const U=around(rings[n],UV),V=[rings[0].reduce((s,p)=>s+p[1],0)/cols*UV];
 for(let j=1;j<=rows;j++)V.push(V[j-1]+step(rings[j],rings[j-1])*UV);
 let prev=null;
 for(let j=0;j<=rows;j++){
  const row=Array.from({length:cols+1},(_,i)=>b.v(rings[j][i%cols],colors[j][i%cols],null,[U[i],V[j],2]));
  // Outward winding (same cell diagonal as the cage).
  if(prev)for(let i=0;i<cols;i++)b.q(prev[i],row[i],row[i+1],prev[i+1]);
  prev=row;
 }
}
