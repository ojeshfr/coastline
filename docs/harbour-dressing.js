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
