// Original dry-stone walls follow the first village's existing agricultural
// risers. They are built against the terrain, with a founded batter, coping,
// backfilled maintenance ledge and closed returns, not freestanding boxes.
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const overlaps=(x,z,r,minX,maxX,minZ,maxZ)=>x+r>minX&&x-r<maxX&&z+r>minZ&&z-r<maxZ;
export function planHamletTerraces({zc,roadX,surface,terraceBreaks,plants,rocks}){
 const rows=[];
 for(let row=0;row<3;row++){
  const stations=[];for(let j=0;j<=30;j++){
   const z=zc-30+j*2,rx=roadX(z),o=terraceBreaks(z)[row],foot=o-1.75,face=o-1.12,crest=o+1.45;
   const low=surface(rx+foot,z),upper=surface(rx+crest,z),rise=upper-low,base=low-.105,top=upper+.065;
   let clear=Infinity;for(let k=1;k<10;k++){
    const t=k/10,x=rx+mix(foot,face,t),y=mix(base,top-.065,t);clear=Math.min(clear,y-surface(x,z));
   }
   stations.push({j,row,z,rx,o,foot,face,crest,low,upper,rise,base,top,clear,valid:Number.isFinite(rise)&&rise>.8&&rise<5.8&&clear>.035});
  }
  const usable=[],excluded=[];for(let j=0;j<stations.length-1;j++){
   const a=stations[j],b=stations[j+1],minX=Math.min(a.rx+a.foot,b.rx+b.foot)-.12,maxX=Math.max(a.rx+a.crest,b.rx+b.crest)+.12;
   let reason='';if(!a.valid||!b.valid)reason='terrain';
   // Preserve the original boulder, orchard, and mature stem placements.
   // The gap is an existing outcrop, not a deleted rock or clipped prop.
   if(!reason&&rocks.some(p=>overlaps(p[0],p[2],1.45*Math.max(p[3],p[5]),minX,maxX,a.z,b.z)))reason='rock';
   if(!reason&&plants.some(p=>p[0]<5&&overlaps(p[1],p[3],clamp(p[4]*.16,.30,.90),minX,maxX,a.z,b.z)))reason='stem';
   if(reason)excluded.push({j,reason});else usable.push(j);
  }
  // Each accepted contiguous wall gets actual closed stone end returns.
  const runs=[];for(const j of usable){const last=runs.at(-1);if(last&&j===last.end)last.end=j+1;else runs.push({start:j,end:j+1});}
  const filtered=runs.filter(r=>r.end-r.start>=2);rows.push({row,stations,runs:filtered,excluded});
 }
 return rows;
}
export function addHamletTerraces(batch,ctx){
 const {zc,h2,tint,mult}=ctx,rows=planHamletTerraces(ctx),stone=tint(0xa79880),cap=tint(0xb8aa91),ledge=tint(0x927e63),first=batch.p.length/3,start=batch.i.length,summary=[];
 for(const r of rows){const {row,stations,runs,excluded}=r;if(!runs.length)continue;
  const courses=5+row;let faces=0,length=0;

  const front=(s,k)=>{const u=k/courses,rough=(h2(-3,row*10000+s.j*79+k,7141)-.5)*Math.sin(Math.PI*u);return [s.rx+mix(s.foot,s.face,u)-.075*rough,mix(s.base,s.top-.065,u)+.062*rough,s.z];};
  const lip=(s,h)=>[s.rx+s.face-.055,s.top+h,s.z];
  const capBack=s=>[s.rx+s.face+.47,s.top-.028,s.z];
  const rear=s=>[s.rx+s.crest,s.upper+.032,s.z];
  const end=(s,flip)=>{
   const points=[front(s,0),front(s,courses),lip(s,.016),capBack(s),rear(s)];
   // Lower stone ends return into the existing upper shelf. The side is
   // closed against earth, including the small actual coping lip.
   for(let k=1;k<points.length-1;k++){
    const p=flip?[points[0],points[k+1],points[k]]:[points[0],points[k],points[k+1]];
    const a=p[0],b=p[1],c=p[2],area=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));
    if(area>1e-5){batch.tri(...p,mult(stone,.87),'xy');faces++;}
   }
  };
  for(const run of runs){
   end(stations[run.start],true);end(stations[run.end],false);
   for(let j=run.start;j<run.end;j++){
    const a=stations[j],b=stations[j+1];length+=b.z-a.z;
    for(let k=0;k<courses;k++){
     const col=mult(stone,.89+.16*h2(-3,row*3800+j*31+k,7193));
     // The complete accepted retaining face uses the same 2m photograph UV,
     // with tag 7 selecting derived normal detail. Coping/tread/returns stay tag 1.
     batch.face(front(a,k),front(b,k),front(b,k+1),front(a,k+1),col,{plane:'zy',scale:2,tag:7});faces+=2;
    }
    // Squared coping blocks sit over the battered irregular courses.
    const col=mult(cap,.92+.11*h2(-3,row*300+j,7199));
    batch.face(front(a,courses),front(b,courses),lip(b,.016),lip(a,.016),mult(col,.91),'zy');
    batch.face(lip(a,.016),lip(b,.016),capBack(b),capBack(a),col,'xz');
    // The inner weathered maintenance tread connects to the actual host
    // terrace at its sampled crest, supporting the wall rather than floating.
    batch.face(capBack(a),capBack(b),rear(b),rear(a),mult(ledge,.94+.09*h2(-3,row*300+j,7201)),'xz');faces+=6;
   }
  }
  summary.push({row,faces,length,runs,excluded,courseCount:courses});
 }
 if(batch.i.length===start)return null;
 return {first,vertexCount:batch.p.length/3-first,triangles:(batch.i.length-start)/3,rows:summary};
}
