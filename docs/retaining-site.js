/* Original short dry-stone landscape retaining walls, informed by terraced
   Mediterranean coastal roads. Visual scenery only; no engineered function. */
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export function planRetainingSite(b,id,z0,kind,{terrainAt,rightCut,h2}){
  if((id%2+2)%2!==0||['village','viaduct','harbour','grove','beacon'].includes(kind))return null;
  const len=22+4*h2(id,859,6),half=len/2;
  let best=null;
  for(const c of [42,61,131,149]){
    const mid=z0+c;
    // Even a scan originating outside this site must not enter the wall.
    let cut=0;
    for(let z=mid-half-15;z<=mid+half+15;z+=3)cut=Math.max(cut,rightCut(z).weight);
    if(cut>.395)continue;
    for(const off of [11.1,11.9,13.1,14.5,15.7]){
      const rises=[];let ok=0;
      for(let k=0;k<=12;k++){
        const z=mid-half+k*len/12,a=terrainAt(b,off-.46,z),d=terrainAt(b,off+.61,z),rise=d-a;
        if(!Number.isFinite(a)||!Number.isFinite(d))break;
        rises.push(rise);if(rise>.22&&rise<1.80)ok++;
      }
      // No exposed gaps or free-standing slab where the adjoining ground
      // is flat/downhill. Four sample stations per ~7m keep selection bounded.
      if(rises.length!==13||ok<12||Math.min(...rises)<.08||Math.max(...rises)>2.2)continue;
      const median=rises.slice().sort((a,b)=>a-b)[6];
      const fit=1-Math.abs(.80-median)*.35,score=fit+(16-off)*.019-cut*.15+h2(id,c,Math.floor(off*10))*.035;
      if(median<.30||median>1.58)continue;
      if(!best||score>best.score)best={start:mid-half,end:mid+half,mid,off,score,median,cut};
    }
  }
  return best;
}
export function addRetainingSite(b,id,site,{roadX,terrainAt,h2,sc,mult}){
  const {start,end,off}=site;
  const stone=sc.stone,mortar=mult(stone,.72),capStone=mult(stone,1.05);
  const sections=new Map();
  function sec(z){
    if(sections.has(z))return sections.get(z);
    const rx=roadX(z),front=terrainAt(b,off-.38,z),rear=terrainAt(b,off+.38,z),
      lower=Math.min(front,terrainAt(b,off-.51,z))-.16;
    const taper=smooth((z-start)/3.7)*smooth((end-z)/3.7);
    const gain=clamp(rear-front,.15,1.5),top=front+.15+.91*gain*taper;
    const batter=.07+.13*taper;
    const section={rx,front,lower,top,batter};sections.set(z,section);return section;
  }
  const point=(z,f,shift=0,lift=0)=>{const s=sec(z);return [s.rx+off-.38+s.batter*f+shift,mix(s.lower,s.top,f)+lift,z];};
  const back=(z,top,lift=0)=>{const s=sec(z);return [s.rx+off+.38,(top?s.top-.045:s.lower)+lift,z];};
  // Founded core, with inward-battered front, sealed end returns and cap.
  for(let q=start;q<end-.001;q+=1.9){
    const r=Math.min(end,q+1.9),a=point(q,0),d=point(r,0),e=point(r,1),f=point(q,1);
    b.face(a,d,e,f,mortar,'zy');
    b.face(f,e,back(r,true),back(q,true),stone,'xz');
    b.face(back(q,false),back(r,false),back(r,true),back(q,true),mult(stone,.86),'zy');
  }
  for(const z of [start,end])b.face(point(z,0),point(z,1),back(z,true),back(z,false),stone,'xy');
  // Three or four staggered courses of actual individual face reliefs.
  // The contiguous core remains under every joint and every tiny drainage recess.
  const courses=site.median>.85?4:3;
  const row=(z,i)=>i===0?0:i===courses?1:i/courses+.025*Math.sin(z*.91+i*3.3+id*.28)+.011*Math.sin(z*2.91+i);
  for(let i=0;i<courses;i++){
    let cursor=start,serial=0;
    while(cursor<end-.035){
      const width=(serial===0&&i%2?.48:.71)+.44*h2(id,i*997+serial,863);
      const next=Math.min(end,cursor+width),a=cursor+(cursor===start?0:.016),d=next-(next===end?0:.016),mid=(a+d)*.5;
      if(d-a>.05){
        const shift=-.018-.025*h2(id,i*977+serial,868),light=.89+.20*h2(id,i*997+serial,869),color=mult(stone,light);
        const lo=z=>row(z,i)+.011,hi=z=>row(z,i+1)-.013;
        const part=(u,v,y0,y1,c,depth=shift)=>b.face(point(u,y0(u),depth),point(v,y0(v),depth),point(v,y1(v),depth),point(u,y1(u),depth),c,'zy');
        // Small stone-rimmed weep recesses at sparse lower-course joints.
        // Pure visual inset, deliberately no claim of drainage simulation.
        const weep=i===0&&serial%9===5&&sec(mid).top-sec(mid).front>.55&&d-a>.55;
        if(weep){
          const wl=mid-.085,wr=mid+.085,lower=z=>mix(lo(z),hi(z),.34),upper=z=>mix(lo(z),hi(z),.70);
          part(a,d,lo,lower,color);part(a,d,upper,hi,color);part(a,wl,lower,upper,color);part(wr,d,lower,upper,color);
          part(wl,wr,lower,upper,mult(sc.shale,.54),-.007);
          const p=point(wl,lower(wl),shift),q=point(wr,lower(wr),shift);
          b.face(p,q,point(wr,lower(wr),-.007),point(wl,lower(wl),-.007),mult(stone,.64),'xz');
        }else part(a,d,lo,hi,color);
        // Real narrow relief edges, not a flat brick decal.
        b.face(point(a,hi(a),shift),point(d,hi(d),shift),point(d,hi(d)),point(a,hi(a)),mult(color,.93),'xz');
        if(serial%2===0)b.face(point(a,lo(a)),point(a,lo(a),shift),point(a,hi(a),shift),point(a,hi(a)),mult(color,.80),'xy');
      }
      cursor=next;serial++;
    }
  }
  // Low irregular coping stones have explicit joints and cap thickness. Kept
  // behind the paved shoulder throughout even at the smallest allowed offset.
  for(let a=start,serial=0;a<end-.001;serial++){
    const width=.88+.38*h2(id,serial,870),r=Math.min(end,a+width),l=a+(a===start?0:.012),q=r-(r===end?0:.012);
    if(q-l>.025){
      const thick=.065+.025*h2(id,serial,871),col=mult(capStone,.94+.11*h2(id,serial,872));
      const front=z=>point(z,1,-.074,thick),rear=z=>{const s=sec(z);return [s.rx+off+.43,s.top+thick-.039,z];};
      b.face(front(l),front(q),rear(q),rear(l),col,'xz');
      b.face(point(l,1,-.074,-.015),point(q,1,-.074,-.015),front(q),front(l),mult(col,.91),'zy');
      b.face(front(l),rear(l),back(l,true),point(l,1,-.074,-.015),mult(col,.86),'xy');
    }
    a=r;
  }
}
