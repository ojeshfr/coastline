/* Original small working coastal launches and pile-supported landing rails.
   Existing material batch, no borrowed vessel assets, no simulated boating. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
const Z=[-2.90,-2.45,-1.74,-.82,.17,1.13,2.02,2.82];
const BEAM=[.046,.47,.83,1.015,1.08,1.04,.85,.68];
const FREE=[.69,.61,.54,.49,.48,.49,.53,.57];
const MID=[.26,.58,.85,1,1,.94,.72,.52];
const section=(zz,series)=>{
 for(let j=0;j<Z.length-1;j++)if(zz<=Z[j+1])return mix(series[j],series[j+1],clamp((zz-Z[j])/(Z[j+1]-Z[j]),0,1));
 return series.at(-1);
};
function rope(b,a,d,r,sag,color,mult){
 const segments=10,sides=5,dx=d[0]-a[0],dz=d[2]-a[2],length=Math.hypot(dx,dz);
 if(length<.04)return;
 const across=[-dz/length,0,dx/length];let prev=null;
 for(let i=0;i<=segments;i++){
  const f=i/segments,center=[mix(a[0],d[0],f),mix(a[1],d[1],f)-4*sag*f*(1-f),mix(a[2],d[2],f)];
  const ty=(d[1]-a[1]-4*sag*(1-2*f))/length,norm=Math.hypot(1,ty),other=[-dx/length*ty/norm,1/norm,-dz/length*ty/norm];
  const ring=[];
  for(let j=0;j<sides;j++){const t=j/sides*Math.PI*2,c=Math.cos(t)*r,s=Math.sin(t)*r;ring.push(center.map((v,k)=>v+across[k]*c+other[k]*s));}
  if(prev)for(let j=0;j<sides;j++){const k=(j+1)%sides;b.face(prev[j],prev[k],ring[k],ring[j],mult(color,.87+.15*j/(sides-1)));}
  prev=ring;
 }
}
// Working gear for the two launches that stay visible. All coordinates are
// hull-local, above the waterline, and inside the hull's widest plan.
// Variant 2 is the yacht hero's fallback and is deliberately left plain.
const SOLE=.149;
// Upright six-sided turned shape from [height,radius] stations.
function turned(b,p,a,c,profile,color,mult){
 const at=([h,r],j)=>{const t=j/6*Math.PI*2;return p(a+Math.cos(t)*r,h,c+Math.sin(t)*r);};
 for(let i=0;i<profile.length-1;i++)for(let j=0;j<6;j++)b.face(at(profile[i],j),at(profile[i],j+1),at(profile[i+1],j+1),at(profile[i+1],j),mult(color,.86+.035*j));
}
// Side fenders hang on lanyards from the gunwale, clear of the water.
function fenders(b,p,color,cord,mult){
 for(const zz of [-1.74,2.02])for(const sign of [-1,1]){
  const half=section(zz,BEAM),rim=section(zz,FREE),a=sign*(half+.055);
  turned(b,p,a,zz,[[.16,.025],[.20,.065],[.38,.065],[.42,.025]],color,mult);
  b.face(p(sign*(half-.008),rim,zz-.009),p(a,.42,zz-.009),p(a,.42,zz+.009),p(sign*(half-.008),rim,zz+.009),cord);
 }
}
// Open-lath D creel: slatted base, three bent hoops and five lengthwise laths.
function creel(b,p,bx,a,h,c,wood,hoop,mult){
 bx(a,h+.015,c,.46,.03,.38,wood);
 const arch=(k,off=0)=>{const t=k/6*Math.PI;return [a-Math.cos(t)*.22+off,h+.03+Math.sin(t)*.26];};
 const at=([xx,yy],zz)=>p(xx,yy,zz);
 for(const dz of [-.17,0,.17])for(let k=0;k<6;k++)b.face(at(arch(k),c+dz-.016),at(arch(k+1),c+dz-.016),at(arch(k+1),c+dz+.016),at(arch(k),c+dz+.016),mult(hoop,.90+.04*(k%3)));
 for(let k=1;k<6;k++)b.face(at(arch(k,-.013),c-.17),at(arch(k,.013),c-.17),at(arch(k,.013),c+.17),at(arch(k,-.013),c+.17),mult(wood,.92+.03*k));
}
// Lifebuoy lying flat on the stern deck, in alternating quarters.
function lifebuoy(b,p,red,white,mult){
 const at=(i,j)=>{
  const t=i/12*Math.PI*2,u=-Math.PI*.3+j/5*Math.PI*2,r=.22+Math.cos(u)*.05,zz=2.36+Math.sin(t)*r;
  return p(Math.cos(t)*r,.504+(zz-2.02)*.05+.0405+Math.sin(u)*.05,zz);
 };
 for(let i=0;i<12;i++)for(let j=0;j<5;j++)b.face(at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1),mult(Math.floor(i/3)%2?white:red,.86+.04*j));
}
function launchGear(b,p,bx,variant,{tint,mult}){
 const cord=tint(0xc7b38b),wood=tint(0xa88a5e),red=tint(0xb9533a),white=tint(0xe4ddc8);
 if(variant===0){
  fenders(b,p,red,cord,mult);
  // Two creels on the sole and a third stacked across them.
  const hoop=tint(0x34453f);
  for(const [a,h] of [[-.25,SOLE],[.25,SOLE],[0,SOLE+.29]])creel(b,p,bx,a,h,-.41,wood,hoop,mult);
  // Creel marker floats with flagged staffs, standing on the sole.
  for(const [a,flag] of [[-.30,red],[.30,tint(0xd3a23c)]]){
   turned(b,p,a,.885,[[SOLE,.04],[.21,.11],[.32,.11],[.40,.03]],flag,mult);
   bx(a,.76,.885,.028,.72,.028,wood);
   b.tri(p(a,1.12,.885),p(a,.96,.885),p(a,1.04,1.125),flag);
  }
 }else if(variant===1){
  fenders(b,p,tint(0x354f5c),cord,mult);
  // A pair of oars stowed along the bench tops.
  for(const a of [-.20,.20]){
   bx(a,.405,.07,.05,.045,2.20,wood);
   bx(a,.405,1.37,.15,.045,.40,mult(wood,1.08));
   bx(a,.405,1.60,.15,.045,.06,white);
  }
  lifebuoy(b,p,red,white,mult);
 }
}
export function addMooredLaunch(b,{x,z,water,paint,variant=0,dock,gear=true},ctx){
 const {box,tint,mult,surface}=ctx;
 // The outer envelope is deliberately smaller than the slab replaced.
 // Actual keel draft is bounded by depth sampled over the entire hull plan.
 let depth=Infinity;
 for(let i=0;i<=6;i++)for(let j=0;j<=14;j++){
  const zz=Z[0]+(Z.at(-1)-Z[0])*j/14,half=section(zz,BEAM),xx=x+(2*i/6-1)*half;
  depth=Math.min(depth,water-surface(xx,z+zz));
 }
 const draft=clamp(Number.isFinite(depth)?depth-.085:.32,.06,.38);
 const p=(a,h,c)=>[x+a,water+h,z+c];
 const bx=(a,h,c,w,H,d,col)=>box(b,...p(a,h,c),w,H,d,col);
 const trim=tint(variant===0?0xe4d7bd:0xd9c7aa),boot=tint(0x435956),dark=tint(0x454b46),wood=tint(variant===1?0x947454:0x9a805f),board=tint(0xaca28b),lining=tint(variant===1?0xd6c4a4:0xd7cfb7);
 const rings=[];
 for(let i=0;i<Z.length;i++){
  const half=BEAM[i],rim=FREE[i],keel=-draft*MID[i],zz=Z[i];
  const radii=[0,half*.54,half*.83,half*.92,half];
  const levels=[keel,mix(keel,-.035,.61),.038,.105,rim];
  const sides=[-1,1].map(k=>radii.map((w,j)=>p(k*w,levels[j],zz)));
  // Cabin remains open; floor/liner is a distinct inward surface.
  const innerWidth=Math.max(.013,half-.085),floorWidth=Math.max(.009,half*.52),
    topSides=[-1,1].map(k=>p(k*innerWidth,rim-.026,zz)),
    lowerSides=[-1,1].map(k=>p(k*floorWidth,.14+.025*(1-MID[i]),zz));
  rings.push({sides,topSides,lowerSides,half,zz,rim});
 }
 for(let i=0;i<rings.length-1;i++){
  const a=rings[i],d=rings[i+1];
  for(let sign=0;sign<2;sign++){
   for(let band=0;band<4;band++){
    const col=band<2?mult(boot,.84+band*.10):band===2?mult(trim,.82):mult(paint,(sign===0?.90:1)*(.97+.05*(i%2)));
    b.face(a.sides[sign][band],d.sides[sign][band],d.sides[sign][band+1],a.sides[sign][band+1],col);
   }
   b.face(a.sides[sign][4],d.sides[sign][4],d.topSides[sign],a.topSides[sign],trim);
   b.face(a.topSides[sign],d.topSides[sign],d.lowerSides[sign],a.lowerSides[sign],mult(lining,.91+sign*.05));
  }
  // A real floor follows the hull's taper, with four narrow board seams.
  for(let k=0;k<5;k++){
   const lo=k/5+.009,hi=(k+1)/5-.009;
   const at=(g,f)=>g.lowerSides[0].map((v,j)=>mix(v,g.lowerSides[1][j],f)+(j===1?.008:0));
   b.face(at(a,lo),at(d,lo),at(d,hi),at(a,hi),mult(board,.85+.035*((i+k*3)%5)));
  }
 }
 // Curved bow stem and a broad stern transom close the submerged body.
 for(const [i,col] of [[0,mult(paint,.87)],[rings.length-1,paint]]){
  const r=rings[i];for(let band=0;band<4;band++){
   const left=r.sides[0],right=r.sides[1];
   if(band===0)b.tri(left[0],right[1],left[1],boot);else b.face(left[band],right[band],right[band+1],left[band+1],band<2?boot:col);
  }
  b.face(r.topSides[0],r.topSides[1],r.lowerSides[1],r.lowerSides[0],lining);
 }
 // Raised foredeck and a shaped wood-topped stern compartment. Unlike the
 // former full white hull slab, the center is open and has visible seats.
 for(const i of [0,1,rings.length-2]){
  const a=rings[i],d=rings[i+1];
  b.face(a.topSides[0],d.topSides[0],d.topSides[1],a.topSides[1],i===0?trim:wood);
 }
 const seats=variant===1?[-.98,.57,1.62]:[-1.12,.30,1.47];
 for(const zz of seats){
  const width=section(zz,BEAM)*1.54,seatY=.35;
  // Narrow side cleats and true two-slat transverse benches.
  for(const sign of [-1,1])bx(sign*(width*.5-.07),seatY-.065,zz,.14,.13,.34,mult(wood,.76));
  for(const off of [-.088,.088])bx(0,seatY,zz+off,width,.065,.158,wood);
 }
 // Transom tiller board, a short wooden bow tie point, and discreet cleats.
 bx(0,.52,2.72,.50,.075,.12,wood);
 const stern=variant===0,a=stern?-.49:0,zz=stern?2.64:-2.57,h=section(zz,FREE);
 bx(a,h+.023,zz,.068,.048,.19,dark);
 bx(a,h+.065,zz,.14,.042,.20,mult(dark,1.11));
 // Gear precedes the mooring line, so the line remains the final faces.
 if(gear)launchGear(b,p,bx,variant,ctx);
 if(dock)rope(b,p(a,h+.077,zz),dock,.018,.09,tint(0xc7b38b),mult);
 return {draft,depth};
}
// Safety rails are mounted directly over the original landing pile pairs.
// Keep all planks, grades, shoreline anchors and the central opening intact.
export function addLandingSafety(b,{xa,xb,y0,y1,z,water},ctx){
 const {box,tint,mult,surface}=ctx,len=xb-xa;
 if(len<4.2||Math.abs(y1-y0)/len>.45)return false;
 const timber=tint(0x705f48),iron=tint(0x555d55),line=tint(0xc6b28b);
 let safe=0;
 for(const side of [-1,1]){
  const endpoints=[.28,.76].map(f=>[mix(xa,xb,f),mix(y0,y1,f),z+side*1.04]);
  let valid=true;for(const [x,y,z] of endpoints){if(y<water+.18||surface(x,z)>y+.035)valid=false;}
  if(!valid)continue;
  for(const [x,y,z] of endpoints){
   box(b,x,y+.033,z,.24,.066,.24,iron);
   box(b,x,y+.40,z,.135,.74,.135,timber);
   box(b,x,y+.793,z,.16,.07,.16,iron);
  }
  rope(b,endpoints[0].map((v,i)=>v+(i===1?.73:0)),endpoints[1].map((v,i)=>v+(i===1?.73:0)),.024,.09,line,mult);safe++;
 }
 return safe>0;
}
// Quay-side micro-dressing: weathered perimeter coping, heavy corner mooring
// bollards, 3D stacked hawser coils, and compact timber gear chests.
// Strictly bounded to the existing pier decks; zero road or collision overlap.
function quayCopingRun(b,{x0,x1,z0,z1,top,segments,alongX,coping,iron,box,mult}){
 const span=(alongX?x1-x0:z1-z0)/segments,gap=.06;
 for(let i=0;i<segments;i++){
  const a=(alongX?x0:z0)+i*span+(i===0?0:gap*.5),d=(alongX?x0:z0)+(i+1)*span-(i===segments-1?0:gap*.5);
  const mid=(a+d)*.5,len=d-a,col=mult(coping,.89+.13*((i*7)%5)/4);
  if(alongX){
   box(b,mid,top+.0475,(z0+z1)*.5,len,.095,z1-z0,col);
   if(i>0)box(b,a-gap*.5,top+.052,(z0+z1)*.5,.08,.105,z1-z0+.02,iron);
  }else{
   box(b,(x0+x1)*.5,top+.0475,mid,x1-x0,.095,len,col);
   if(i>0)box(b,(x0+x1)*.5,top+.052,a-gap*.5,x1-x0+.02,.105,.08,iron);
  }
 }
}
function quayBollard(b,x,y,z,{box,tint,mult}){
 const iron=tint(0x464e4a),plinth=tint(0x7c7465);
 box(b,x,y+.03,z,.36,.06,.36,plinth);
 box(b,x,y+.24,z,.18,.36,.18,iron);
 box(b,x,y+.41,z,.38,.095,.14,mult(iron,1.12));
 box(b,x,y+.475,z,.22,.045,.22,mult(iron,1.18));
}
function stackedRopeCoil(b,x,y,z,color,mult){
 const turns=3,steps=16,sides=4,tube=.024;
 for(let layer=0;layer<3;layer++){
  const baseR=.14-.018*layer,ly=y+tube*(1+layer*1.65);
  let prev=null;
  for(let i=0;i<=steps;i++){
   const f=i/steps,ang=f*Math.PI*2*(turns/3)+layer*.4,r=baseR+.13*f*(1-layer*.15);
   const cx=x+Math.cos(ang)*r,cz=z+Math.sin(ang)*r,nx=Math.cos(ang),nz=Math.sin(ang);
   const ring=[];
   for(let j=0;j<sides;j++){const u=j/sides*Math.PI*2,cu=Math.cos(u)*tube,su=Math.sin(u)*tube;ring.push([cx+nx*cu,ly+su,cz+nz*cu]);}
   if(prev)for(let j=0;j<sides;j++){const k=(j+1)%sides;b.face(prev[j],prev[k],ring[k],ring[j],mult(color,.86+.14*(j/(sides-1))));}
   prev=ring;
  }
 }
}
function dockChest(b,x,y,z,alongZ,{box,tint,mult}){
 const wood=tint(0x886f50),strap=tint(0x474f4b),lid=mult(wood,1.07);
 const w=alongZ?.48:.86,d=alongZ?.86:.48;
 box(b,x,y+.18,z,w,.36,d,wood);
 box(b,x,y+.395,z,w+.04,.07,d+.04,lid);
 for(const off of [-.24,.24]){
  if(alongZ)box(b,x,y+.21,z+off,w+.05,.41,.05,strap);
  else box(b,x+off,y+.21,z,.05,.41,d+.05,strap);
 }
}
export function addQuayDressing(b,{x,z,mainTop,crossTop},ctx){
 const {box,tint,mult}=ctx;
 const coping=tint(0x7c7465),iron=tint(0x48514d),hemp=tint(0xc7b38b);
 // Main pier perimeter coping (east end leaves central 2.72m landing open).
 for(const side of [-1,1]){
  const zc=z+side*2.26;
  quayCopingRun(b,{x0:x-25.5,x1:x+.49,z0:zc-.08,z1:zc+.08,top:mainTop,segments:6,alongX:true,coping,iron,box,mult});
  quayCopingRun(b,{x0:x+.33,x1:x+.49,z0:z+side*1.42,z1:z+side*2.18,top:mainTop,segments:1,alongX:false,coping,iron,box,mult});
 }
 // Cross pier perimeter coping (outer seaward edge, north/south wings, head ends).
 quayCopingRun(b,{x0:x-31.29,x1:x-31.13,z0:z-9.04,z1:z+9.04,top:crossTop,segments:4,alongX:false,coping,iron,box,mult});
 for(const wing of [[-9.04,-2.37],[2.37,9.04]]){
  quayCopingRun(b,{x0:x-25.67,x1:x-25.51,z0:z+wing[0],z1:z+wing[1],top:crossTop,segments:2,alongX:false,coping,iron,box,mult});
 }
 for(const side of [-1,1]){
  const ze=z+side*8.96;
  quayCopingRun(b,{x0:x-31.13,x1:x-25.67,z0:ze-.08,z1:ze+.08,top:crossTop,segments:2,alongX:true,coping,iron,box,mult});
 }
 // Heavy mooring bollards at cross-pier corners and shoreline threshold.
 for(const bx of [x-30.78,x-26.02])for(const bz of [z-8.52,z+8.52])quayBollard(b,bx,crossTop,bz,ctx);
 for(const bz of [z-1.82,z+1.82])quayBollard(b,x-.35,mainTop,bz,ctx);
 // 3D stacked coiled hawser ropes and compact dock-side gear chests.
 stackedRopeCoil(b,x-30.25,crossTop,z-8.10,hemp,mult);
 stackedRopeCoil(b,x-26.55,crossTop,z+8.10,hemp,mult);
 stackedRopeCoil(b,x-1.05,mainTop,z-1.72,hemp,mult);
 dockChest(b,x-30.65,crossTop,z-1.15,true,ctx);
 dockChest(b,x-26.25,crossTop,z+5.20,true,ctx);
}
