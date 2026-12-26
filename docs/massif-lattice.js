import { remoteIsletGuard } from './massif-shapes.js';

const TILE=192, STEP=24, PROBE_STEP=8;
const STATIONS=[5,8,9,10,13,16,18,19,20,23,26,27,28,29,31];
const CRESTS=new Set([9,19,28]);
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};

// Choose eight intervals, never extra rows: retain all cross-shore stations,
// tile boundaries, and protected offshore islet geometry. Curved crests get
// shorter chords; quiet flanks give up rows. The world cache owns the result.
export function massifRowKnots(id,profileAt,heightAt,originAt){
 const start=id*TILE,uniform=()=>Array.from({length:9},(_,j)=>start+j*STEP);
 for(let j=0;j<=24;j++)if(remoteIsletGuard(start+j*PROBE_STEP)<1)return uniform();
 const rows=Array.from({length:25},(_,j)=>{
  const z=start+j*PROBE_STEP,p=profileAt(z),rx=originAt(z,p);
  return STATIONS.map(i=>[rx-p.xs[i],heightAt(p.xs[i],z,p)]);
 });
 const cost=Array.from({length:25},()=>new Float64Array(25).fill(Infinity));
 for(let i=0;i<24;i++)for(let j=i+2;j<=Math.min(i+5,24);j++){
  let e=.25*(j-i-3)**2;
  for(let k=i+1;k<j;k++){
   const f=(k-i)/(j-i);
   for(let c=0;c<STATIONS.length;c++){
    const dx=rows[k][c][0]-mix(rows[i][c][0],rows[j][c][0],f),dy=rows[k][c][1]-mix(rows[i][c][1],rows[j][c][1],f);
    e+=(CRESTS.has(STATIONS[c])?3.5:1)*(dy*dy+.08*dx*dx);
   }
  }
  cost[i][j]=e;
 }
 const d=Array.from({length:9},()=>new Float64Array(25).fill(Infinity));
 const prev=Array.from({length:9},()=>new Int8Array(25).fill(-1));d[0][0]=0;
 for(let k=1;k<=8;k++)for(let j=2;j<=24;j++)for(let i=Math.max(0,j-5);i<=j-2;i++){
  const v=d[k-1][i]+cost[i][j];if(v<d[k][j]){d[k][j]=v;prev[k][j]=i;}
 }
 if(!Number.isFinite(d[8][24]))return uniform();
 const out=new Array(9);let j=24;
 for(let k=8;k>=0;k--){out[k]=start+j*PROBE_STEP;if(k)j=prev[k][j];}
 return out;
}

// The true slope at constant world X accounts for the coast's curved origin
// and irregular longitudinal spacing. This yields the same upward normal for
// a cached row whether it is interior or at a visible streaming-window edge.
export function massifSurfaceGradient(row,prev,next,j){
 const lo=Math.max(0,j-1),hi=Math.min(row.m.xs.length-1,j+1);
 const dx=row.m.xs[hi]-row.m.xs[lo],sx=(row.ys[hi]-row.ys[lo])/Math.max(.001,dx);
 const dz=next.z-prev.z,worldDx=(next.rx-next.m.xs[j])-(prev.rx-prev.m.xs[j]);
 const gx=-sx,gz=(next.ys[j]-prev.ys[j]-gx*worldDx)/Math.max(.001,dz);
 const n=Math.hypot(gx,1,gz)||1;
 return {sx,gx,gz,nx:-gx/n,ny:1/n,nz:-gz/n,dx,dz};
}

// Break the old nearly-horizontal bed tint into subtly warped contour bands.
// The existing fog shader remains the atmospheric light source; only a small
// far-range pigment neutralization helps the layers read independently.
export function massifBedTone(o,z,y,n,mottle,guard,water){
 const original=.5+.5*Math.sin(y*.049+o*.0037+z*.0032+n*1.7);
 const tilted=.5+.5*Math.sin(y*.041+o*.0071+z*.0052+n*2.4+3.0*(mottle-.5));
 const gate=guard*smooth(water+15,water+55,y)*.46;
 return mix(original,tilted,gate);
}
export function massifDepthPigment(col,o,y,guard,water){
 const amount=.095*smooth(740,2180,o)*smooth(water+15,water+65,y)*guard;
 if(amount<=0)return col;
 const lum=col[0]*.2126+col[1]*.7152+col[2]*.0722;
 return [mix(col[0],lum*.94,amount),mix(col[1],lum,amount),mix(col[2],lum*1.06,amount)];
}
