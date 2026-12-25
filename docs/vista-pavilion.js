// Original coastal visitor pavilion, entirely in the existing High prop mesh.
const variation=n=>.87+.24*((Math.imul(n+241,1103515245)>>>7)%1024)/1023;


// Solid squared timber from point A to point B. A beam is six flat faces with
// actual depth for the frame's diagonal knee braces and exposed rafters.
function beam(b,a,d,size,c,mult){
  const delta=d.map((v,i)=>v-a[i]),mag=Math.hypot(...delta);if(mag<.001)return;
  const n=delta.map(v=>v/mag),h=Math.hypot(n[0],n[2]);
  const u=h>1e-5?[-n[2]/h,0,n[0]/h]:[1,0,0];
  const v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]];
  const p=(q,i,j)=>q.map((k,n)=>k+(u[n]*i+v[n]*j)*size*.5);
  for(const [i,j,k,l,t] of [[-1,-1,1,-1,.86],[1,-1,1,1,1], [1,1,-1,1,.93],[-1,1,-1,-1,.80]])b.face(p(a,i,j),p(d,i,j),p(d,k,l),p(a,k,l),mult(c,t));
  for(const q of [a,d])b.face(p(q,-1,-1),p(q,1,-1),p(q,1,1),p(q,-1,1),mult(c,.86));
}
export function addViewPavilion(b,zc,{roadX,terrainAt,overlookSurface,box,tint,mult}){
  const x=roadX(zc)-17.1,y=overlookSurface(-17.1,zc),stone=tint(0xc3b69e),wood=tint(0x65533f),roof=tint(0x96684e),edge=tint(0x725f4c);
  const p=(a,h,c)=>[x+a,y+h,zc+c];
  const ground=(a,c)=>terrainAt(b,x+a-roadX(zc+c),zc+c)-y;
  const bx=(a,h,c,w,H,d,color,tag=false)=>box(b,...p(a,h,c),w,H,d,color,0,tag);
  let base=-.15;for(let i=0;i<=6;i++)for(let j=0;j<=8;j++)base=Math.min(base,ground(-1.4+2.8*i/6,-2.45+4.9*j/8)-.09);
  bx(0,(base+.205)*.5,0,2.8,.205-base,4.9,stone,true);
  const step= Math.min(-.09,ground(1.48,-1.0)-.08,ground(1.48,1.0)-.08,ground(1.64,0)-.08);
  bx(1.48,(step+.095)/2,0,.32,.095-step,2,stone,true);
  // Two alternating ochre/limestone rows of flagstones. Their grouted joints
  // are visible in a cockpit at the centre of the lookout, under soft shade.
  for(let i=0;i<4;i++)for(let j=0;j<7;j++){
    const aa=-1.36+i*.68,bb=-2.37+j*.68,cc=aa+.66,dd=bb+.66;
    b.mappedFace([p(aa,.214,bb),p(cc,.214,bb),p(cc,.214,dd),p(aa,.214,dd)],mult(stone,.85+.12*variation(i+j*13)),[[(x+aa)/2,(zc+bb)/2],[(x+cc)/2,(zc+bb)/2],[(x+cc)/2,(zc+dd)/2],[(x+aa)/2,(zc+dd)/2]],1);
  }
  for(const a of [-1.11,1.11])for(const c of [-2.10,2.10]){
    bx(a,.25,c,.39,.09,.39,mult(stone,.91),true);
    bx(a,.51,c,.32,.47,.32,stone,true);
    bx(a,.78,c,.39,.10,.39,stone,true);
    bx(a,1.69,c,.162,1.73,.162,wood);
    bx(a,2.48,c,.224,.13,.224,mult(wood,.88));
    beam(b,p(a,2.02,c),p(a,2.56,c-Math.sign(c)*.54),.116,wood,mult);
    beam(b,p(a,2.02,c),p(a-Math.sign(a)*.48,2.56,c),.11,wood,mult);
  }
  for(const a of [-1.15,1.15])bx(a,2.6,0,.17,.19,4.92,wood);
  for(const c of [-2.10,2.10])bx(0,2.6,c,2.72,.19,.19,wood);
  for(let i=0;i<9;i++){
    const c=-2.38+i*.595;for(const a of [-1,1])beam(b,p(a*1.60,2.75,c),p(0,3.22,c),.103,wood,mult);
  }
  const e=2.79,r=3.35,w=1.64,l=2.65,s=Math.hypot(w,r-e)/2;
  b.mappedFace([p(-w,e,-l),p(0,r,-l),p(0,r,l),p(-w,e,l)],roof,[[0,0],[0,s],[l,s],[l,0]],4);
  b.mappedFace([p(0,r,-l),p(w,e,-l),p(w,e,l),p(0,r,l)],mult(roof,.87),[[0,s],[0,0],[l,0],[l,s]],4);
  for(const sgn of [-1,1]){
    bx(sgn*w,2.75,0,.085,.11,5.3,edge);
    for(const c of [-l+.05,l-.05])beam(b,p(sgn*w,2.76,c),p(0,3.31,c),.078,edge,mult);
  }
  bx(0,3.35,0,.165,.115,5.3,mult(roof,.91));
  // Low stone retaining bench backs the pavilion's open ocean-side edge,
  // between the old corner piers; roadward access stays clear.
  bx(-1.12,.41,-.62,.36,.34,1.15,stone,true);bx(-1.12,.61,-.62,.42,.085,1.24,mult(wood,1.26));
}
export function addVistaFurniture(b,z,{roadX,terrainAt,overlookSurface,box,tint,mult}){
 const x=roadX(z)-16.4,y=overlookSurface(-16.4,z),stone=tint(0xc3b39b),slate=tint(0x686f69),brass=tint(0xb49b6c),iron=tint(0x59635d);
 const p=(a,h,c)=>[x+a,y+h,z+c],bx=(a,h,c,w,H,d,col,tag=false)=>box(b,...p(a,h,c),w,H,d,col,0,tag);
 let base=-.12;for(const a of [-.82,.82])for(const c of [-.47,.47])base=Math.min(base,terrainAt(b,x+a-roadX(z+c),z+c)-y-.08);
 bx(0,(base+.18)/2,0,1.64,.18-base,.92,stone,true);
 bx(0,.48,0,1.43,.62,.77,stone,true);
 bx(0,.82,0,1.63,.13,.90,slate);
 // The information plaque is a tilted slate surface, with a hand-drawn
 // coastline trail diagram expressed in shallow raised inlay, no tiny text.
 const panel=(a,c,h=.0)=>p(a,.89+.26*(a+.62)+h,c);
 b.face(panel(-.62,-.35),panel(.62,-.35),panel(.62,.35),panel(-.62,.35),slate);
 for(const c of [-.35,.35])beam(b,p(-.65,.88,c),p(.65,1.225,c),.04,brass,mult);
 const trail=[[-.53,-.24],[-.37,-.04],[-.12,-.11],[.05,.15],[.23,.03],[.53,.19]];
 for(let i=1;i<trail.length;i++){const a=trail[i-1],d=trail[i];beam(b,panel(...a,.014),panel(...d,.014),.023,brass,mult);}
 // Steel bin and coast viewing telescope, with a short substantial barrel
 // and lens rings instead of a block on a stick.
 const item=(a,c)=>Math.min(y-.08,terrainAt(b,x+a-roadX(z+c),z+c)-.06)-y;
 const foot=item(.85,1.12);
 bx(.85,(foot+.83)*.5,1.12,.38,.83-foot,.40,iron);
 bx(.85,.84,1.12,.45,.09,.46,slate);
 bx(.85,.91,1.12,.30,.05,.12,mult(iron,.62));
 const a=-.73,c=-2.2,lower=item(a,c);
 bx(a,(lower+.12)*.5,c,.36,.12-lower,.36,stone,true);
 bx(a,.63,c,.16,1.02,.16,iron);
 bx(a,1.14,c,.22,.10,.23,brass);
 const start=p(a+.26,1.17,c),end=p(a-.39,1.30,c);
 beam(b,start,end,.19,iron,mult);
 beam(b,p(a+.15,1.192,c),start,.23,brass,mult);
 beam(b,end,p(a-.43,1.309,c),.25,brass,mult);
 beam(b,p(a-.43,1.309,c),p(a-.453,1.313,c),.199,tint(0x435a63),mult);
}
