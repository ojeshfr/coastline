import {seedCell} from './verge-detail.js';
import {createGalleryRainRoof} from './gallery-rain.js';
// One visually authored rock shed between the first village and sea arch.
// Roof and foundations are scenery only; the streamed road is not modified.
const START=-664,END=-616,LEFT=-11.05,RIGHT=19.40,ABUT0=18.10,ABUT1=18.96;
const CROSS_SLOPE=.058,underside=o=>6.38+CROSS_SLOPE*(o-LEFT),THICK=.79;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,t)=>a+(b-a)*t;
const NOMINAL=[-663,-655.5,-648,-640.5,-633,-625.5,-618];
function planFine(roadX,surface,reservedScenery,cliffEdge){
 const out=[];
 for(let k=Math.floor((START-3)/4);k<=Math.floor((END+3)/4);k++)for(const p of seedCell(k,(z,o,w)=>{
  const half=w*.58;if(reservedScenery(o,z)||Math.abs(o)<7.9+half||o<-cliffEdge(z)+.5+half)return null;
  const x=roadX(z)+o,y=surface(x,z),s=surface(x+half,z),r=surface(x-half,z);return y>-11.0&&Math.abs(s-r)<half*.9?[x,y]:null;
 }))out.push({x:p[0],y:p[1],z:p[2],r:p[3]*.64,h:p[4],kind:'fine'});
 return out;
}
function overlap(x,z,rx,rz,p){return Math.abs(x-p.x)<rx+p.r&&Math.abs(z-p.z)<rz+p.r;}
export function galleryVergeClear(plan,x,z,w){return !plan||!plan.columns.some(c=>overlap(c.x,c.z,.60,.70,{x,z,r:w*.64}));}
export function planRockfallGallery(batch,{id,roadX,roadY,surface,rightCut,cliffEdge,reservedScenery,plants,cover,rocks,heroes}){
 if(id!==-4||!surface)return null;
 const relative=(o,z)=>surface(roadX(z)+o,z)-roadY(z),data=[...plants.map(p=>({x:p[1],y:p[2],z:p[3],r:p[4]*.64,h:p[5],kind:'plant'})),...cover.map(p=>({x:p[1],y:p[2],z:p[3],r:p[4]*.70,h:p[5],kind:'cover'})),...rocks.map(p=>({x:p[0],y:p[1]-p[4]*1.3,z:p[2],r:1.35*Math.max(p[3],p[5]),h:p[4]*2.6,kind:'rock'})),...planFine(roadX,surface,reservedScenery,cliffEdge)];
 const existing=[];for(let i=0;i<batch.p.length;i+=3){const [x,y,z]=batch.p.slice(i,i+3);if(z<START-3||z>END+3)continue;existing.push({x,y,z,o:x-roadX(z),h:y-roadY(z)});}
 let burial=Infinity,cut=Infinity,shoreDistance=Infinity;
 // Entire right roof end and concealed abutment must actually lie inside
 // the existing rock, rather than a guessed vertical retaining wall.
 for(let z=START;z<=END+.001;z+=.5){
  cut=Math.min(cut,rightCut(z).weight);shoreDistance=Math.min(shoreDistance,cliffEdge(z)+LEFT);
  for(const o of [ABUT0,ABUT0+.23,ABUT0+.46,ABUT1,RIGHT])burial=Math.min(burial,relative(o,z)-underside(o)-THICK);
 }
 if(burial<.55||cut<.65||shoreDistance<4.5)return null;
 if(heroes.some(h=>h.z+9>START&&h.z-9<END))return null;
 // The slab is high above the road. Existing shore/rock/foliage below the
 // slab remain as they are, and already-buried uphill portions are invisible.
 for(const p of data){
  if(p.z+p.r<START||p.z-p.r>END)continue;
  const o=p.x-roadX(p.z),r=p.r+.06;
  if(o+r<LEFT||o-r>RIGHT)continue;
  const za=clamp(p.z-r,START,END),zb=clamp(p.z+r,START,END),g0=Math.min(roadY(za),roadY(zb),roadY(clamp(p.z,START,END))),g1=Math.max(roadY(za),roadY(zb),roadY(clamp(p.z,START,END))),a=clamp(o-r,LEFT,RIGHT),d=clamp(o+r,LEFT,RIGHT);
  const y0=g0+underside(a)-.42,y1=g1+underside(d)+THICK+.08;
  if(p.y+p.h<y0-.03||p.y>y1+.05)continue;
  let buried=true;
  for(const z of [za,(za+zb)*.5,zb])for(const off of [a,(a+d)*.5,d])if(relative(off,z)<underside(off)+THICK+.17)buried=false;
  if(!buried)return null;
 }
 if(existing.some(p=>p.o>LEFT-.03&&p.o<RIGHT+.03&&p.h>=underside(p.o)-.45&&p.h<=underside(p.o)+THICK+.08))return null;
 const columns=[];for(const target of NOMINAL){let best=null;
  for(const dz of [0,-.35,.35,-.70,.70,-1.05,1.05,-1.40,1.40,-1.75,1.75])for(const o of [-10.40,-10.25,-10.55,-10.10,-10.70]){
   const z=target+dz,previous=columns.at(-1)?.z;if(z<START+.7||z>END-.7||(previous!==undefined&&(z-previous<5.65||z-previous>9.35)))continue;
   const x=roadX(z)+o,rr=.51,zr=.61;
   if(data.some(p=>p.kind!=='fine'&&overlap(x,z,rr+.09,zr+.09,p)))continue;
   const fineHits=data.filter(p=>p.kind==='fine'&&overlap(x,z,.60,.70,p)).length;
   if(existing.some(p=>Math.abs(p.x-x)<rr+.15&&Math.abs(p.z-z)<zr+.15&&p.h<underside(o)+.1))continue;
   const h=[];for(const f of [-1,0,1])for(const k of [-1,0,1])h.push(relative(o+rr*f,z+zr*k));
   if(Math.max(...h)-Math.min(...h)>.42)continue;
   const score=Math.abs(dz)+Math.abs(o+10.4)*2.0+.20*fineHits;
   if(!best||score<best.score)best={o,z,x,minH:Math.min(...h),maxH:Math.max(...h),score,fineHits};
  }if(!best)return null;columns.push(best);
 }
 if(columns.length!==7||END-columns.at(-1).z>3.5)return null;
 const site={id,start:START,end:END,left:LEFT,right:RIGHT,columns,burial,cut,shoreDistance,obstacles:data.length,abutment:[ABUT0,ABUT1]};
 return {...site,fineExcluded:data.filter(p=>p.kind==='fine'&&columns.some(c=>overlap(c.x,c.z,.60,.70,p))).length};
}

export function addRockfallGallery(b,plan,{roadX,roadY,surface,tint,mult}){
 if(!plan)return null;
 const first=b.p.length/3,idx=b.i.length,p=(o,z,h)=>[roadX(z)+o,roadY(z)+h,z],q=(a,c,d,e,col,uv=null)=>b.face(a,c,d,e,col,uv),PL=plane=>({plane,scale:1,tag:3});
 const concrete=tint(0xb7b6aa),edge=tint(0xa7a89f),soffit=tint(0x8e9088),joint=tint(0x555a54),stone=tint(0xa49d8c),trim=tint(0xc5c5b9),fixture=tint(0x64675f),glass=tint(0xb8aa81),iron=tint(0x545b58);
 const ps=(o,z,lift=0)=>p(o,z,underside(o)+lift);
 const left=plan.left,right=plan.right,sections=[];for(let z=plan.start;z<=plan.end+.001;z+=2)sections.push(z);
 // Full shallow-pitched slab, square fascia and continuous underside. The
 // seaward end remains open; the inland termination is buried into the cliff.
 for(let i=0;i<sections.length-1;i++){
  const z=sections[i],d=sections[i+1],faceTint=mult(concrete,.96+.045*Math.sin(i*1.14+.3)**2);
  q(ps(left,z,THICK),ps(right,z,THICK),ps(right,d,THICK),ps(left,d,THICK),faceTint,PL('xz'));
  q(ps(left,d),ps(right,d),ps(right,z),ps(left,z),mult(soffit,.98+.025*Math.sin(i*.86)),PL('xz'));
  q(ps(left,z,.06),ps(left,d,.06),ps(left,d,THICK-.06),ps(left,z,THICK-.06),edge,PL('zy'));
  q(ps(left,z,0),ps(left,d,0),ps(left,d,.06),ps(left,z,.06),mult(edge,.82));q(ps(left,z,THICK-.06),ps(left,d,THICK-.06),ps(left,d,THICK),ps(left,z,THICK),trim);
  q(ps(right,z),ps(right,d),ps(right,d,THICK),ps(right,z,THICK),edge,PL('zy'));
 }
 for(const z of [plan.start,plan.end])q(ps(left,z),ps(right,z),ps(right,z,THICK),ps(left,z,THICK),trim,PL('xy'));
 // Longitudinal seaward header sits on every pier; the horizontal span
 // remains well above both cameras and the existing four traffic lanes.
 const la=left+.08,lb=-9.82;
 for(let i=0;i<sections.length-1;i++){
  const z=sections[i],d=sections[i+1];q(ps(la,z,-.29),ps(lb,z,-.29),ps(lb,d,-.29),ps(la,d,-.29),mult(soffit,.88),PL('xz'));
  for(const o of [la,lb])q(ps(o,z,-.29),ps(o,d,-.29),ps(o,d,.014),ps(o,z,.014),mult(edge,.96),PL('zy'));
 }
 for(const z of [plan.start,plan.end])q(ps(la,z,-.29),ps(lb,z,-.29),ps(lb,z,.014),ps(la,z,.014),edge,PL('xy'));
 let minFootBurial=Infinity,foundationSamples=0,minRightBurial=Infinity,rightSamples=0;
 for(const C of plan.columns){
  const {o,z}=C,hw=.48,hd=.55,footTop=roadY(z)+C.maxH+.14;
  const corners=(a,d)=>[[o-a,z-d],[o+a,z-d],[o+a,z+d],[o-a,z+d]];
  const ring=(a,d,h)=>corners(a,d).map(([o,z])=>p(o,z,h-roadY(z)));
  const f=corners(hw,hd),top=ring(hw,hd,footTop),bottom=f.map(([o,z])=>[roadX(z)+o,surface(roadX(z)+o,z)-.15,z]);
  q(top[3],top[2],top[1],top[0],stone,'xz');
  for(let j=0;j<4;j++){
   const k=(j+1)%4;q(bottom[j],bottom[k],top[k],top[j],stone,j%2?'zy':'xy');
   for(let n=0;n<=12;n++){const a=n/12,x=lerp(bottom[j][0],bottom[k][0],a),z=lerp(bottom[j][2],bottom[k][2],a),y=lerp(bottom[j][1],bottom[k][1],a);minFootBurial=Math.min(minFootBurial,surface(x,z)-y);foundationSamples++;}
  }
  const lower=ring(.37,.43,footTop-.018),upper=ring(.31,.35,roadY(z)+underside(o)-.53);
  for(let j=0;j<4;j++){const k=(j+1)%4;q(lower[j],lower[k],upper[k],upper[j],mult(concrete,.91+.065*(j%2)),PL(j%2?'zy':'xy'));}
  const cap0=ring(.37,.41,roadY(z)+underside(o)-.61),cap1=ring(.46,.47,roadY(z)+underside(o)-.23);
  for(let j=0;j<4;j++){const k=(j+1)%4;q(cap0[j],cap0[k],cap1[k],cap1[j],trim,PL(j%2?'zy':'xy'));}
  // Transverse beams follow the actual roof slope; deep at the edge, never
  // lower than the clearance-tested soffit across the travel lanes.
  const za=z-.22,zb=z+.22;
  q(ps(left+.10,za,-.39),ps(ABUT1,za,-.39),ps(ABUT1,zb,-.39),ps(left+.10,zb,-.39),mult(soffit,.82),PL('xz'));
  for(const zz of [za,zb])q(ps(left+.10,zz,-.39),ps(ABUT1,zz,-.39),ps(ABUT1,zz,.025),ps(left+.10,zz,.025),edge,PL('xy'));
  q(ps(left+.10,za,-.39),ps(left+.10,zb,-.39),ps(left+.10,zb,.025),ps(left+.10,za,.025),edge,PL('zy'));
  // Narrow low-contrast formwork seam at the bending edge, actual quadrangle.
  for(const zz of [za,zb])q(ps(left-.005,zz-.018,.10),ps(left-.005,zz+.018,.10),ps(left-.005,zz+.018,THICK-.10),ps(left-.005,zz-.018,THICK-.10),mult(joint,.94));
 }
 // Integral rear abutment and supporting toe are entirely enveloped by the
 // actual inland rock; nothing obstructs the existing shoulder cut or plants.
 for(let i=0;i<sections.length-1;i++){
  const z=sections[i],d=sections[i+1];for(const o of [ABUT0,ABUT1]){
   q(ps(o,z,-1.08),ps(o,d,-1.08),ps(o,d,.08),ps(o,z,.08),stone,'zy');
   for(let j=0;j<=8;j++){const t=j/8,x=lerp(roadX(z)+o,roadX(d)+o,t),zz=lerp(z,d,t),yy=lerp(roadY(z)+underside(o)+.08,roadY(d)+underside(o)+.08,t);minRightBurial=Math.min(minRightBurial,surface(x,zz)-yy);rightSamples++;}
  }
  q(ps(ABUT0,z,.08),ps(ABUT1,z,.08),ps(ABUT1,d,.08),ps(ABUT0,d,.08),stone,'xz');
 }
 for(const z of [plan.start,plan.end])q(ps(ABUT0,z,-1.08),ps(ABUT1,z,-1.08),ps(ABUT1,z,.08),ps(ABUT0,z,.08),stone,'xy');
 // Restrained warm fixtures at the underside, using existing night-emission
 // material only; no new light, reflection, shadow pass or road uniform.
 for(let i=1;i<plan.columns.length;i+=2){const z=plan.columns[i].z-1.35;
  for(const o of [-3.8,3.8]){
   const a=o-.25,d=o+.25,za=z-.12,zb=z+.12,H=-.115;
   q(ps(a,za,H),ps(d,za,H),ps(d,zb,H),ps(a,zb,H),fixture);
   const a0=a+.055,d0=d-.055,z0=za+.022,z1=zb-.022,light={plane:'xz',scale:1,tag:5};q(ps(a0,z0,H-.011),ps(d0,z0,H-.011),ps(d0,z1,H-.011),ps(a0,z1,H-.011),glass,light);
   for(const x of [a,d])q(ps(x,za,H),ps(x,zb,H),ps(x,zb,.012),ps(x,za,.012),iron);
  }
 }
 const rainRoof=createGalleryRainRoof(plan,sections,ps,CROSS_SLOPE,THICK);
 return {...plan,first,count:b.p.length/3-first,triangles:(b.i.length-idx)/3,minFootBurial,foundationSamples,minRightBurial,rightSamples,rainRoof};
}