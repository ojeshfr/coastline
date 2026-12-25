const PI=Math.PI,TAU=2*PI,lerp=(a,b,t)=>a+(b-a)*t;
// Second village: one original oil-press farmstead on the existing civic pad.
// Envelope includes all eaves, entrance treads and plinth skirts.
const FOOT={x0:-5.4,x1:6.1,z0:-6.3,z1:6.5};
export function planOlivePress(b,o,z,{roadX,roadSlope,terrainAt}){
 const x=roadX(z)+o,turn=-Math.atan(roadSlope(z)),co=Math.cos(turn),si=Math.sin(turn);
 const world=(a,k)=>[x+a*co+k*si,z-a*si+k*co];
 const ground=(a,k)=>{const [xx,zz]=world(a,k);return terrainAt(b,xx-roadX(zz),zz);};
 let min=Infinity,max=-Infinity,minOff=Infinity,maxOff=-Infinity;
 for(let i=0;i<=32;i++)for(let j=0;j<=36;j++){
  const a=lerp(FOOT.x0,FOOT.x1,i/32),k=lerp(FOOT.z0,FOOT.z1,j/36),[xx,zz]=world(a,k),y=ground(a,k),off=xx-roadX(zz);
  if(!Number.isFinite(y))return null;
  min=Math.min(min,y);max=Math.max(max,y);minOff=Math.min(minOff,off);maxOff=Math.max(maxOff,off);
 }
 if(max-min>.68||minOff<15.7||maxOff>30.0)return null;
 return {x,z,o,turn,co,si,y:max+.075,min,max,minOff,maxOff,world,ground};
}

export function addOlivePress(b,s,{box,tint,mult}){
 const first=b.p.length/3,start=b.i.length,p=(a,h,k)=>[s.x+a*s.co+k*s.si,s.y+h,s.z-a*s.si+k*s.co];
 const stone=tint(0xa99f8a),trim=tint(0xbfb49a),lime=tint(0xd1c3a7),hall=tint(0xb7aa91),ochre=tint(0xc8ae80),roof=tint(0x986848),roof2=tint(0x87634f),timber=tint(0x6c5542),shutter=tint(0x526859),glass=tint(0x576e72),iron=tint(0x454840),inner=tint(0x756c5e),clay=tint(0x9b6849);
 const bx=(a,h,k,w,H,d,c,tag=false)=>box(b,...p(a,h,k),w,H,d,c,s.turn,tag);
 const quad=(a,c,d,e,col,tag)=>b.face(a,c,d,e,col,tag),pl=plane=>({plane,scale:1,tag:3});
 const floor=.16,lx=-4.68,rx=1.05,lz=-5.45,rz=5.18,houseX=5.58,houseZ=3.68;
 let minBurial=Infinity,minTopClearance=Infinity,footSamples=0;
 // One level loading plinth; segment skirts follow actual triangulated grade.
 function footing(a0,a1,k0,k1,top,col){
  const corners=[[a0,k0],[a1,k0],[a1,k1],[a0,k1]];
  for(let i=0;i<=8;i++)for(let j=0;j<=8;j++)minTopClearance=Math.min(minTopClearance,s.y+top-s.ground(lerp(a0,a1,i/8),lerp(k0,k1,j/8)));
  quad(p(a0,top,k1),p(a1,top,k1),p(a1,top,k0),p(a0,top,k0),col,'xz');
  for(let j=0;j<4;j++){
   const [a,k]=corners[j],[c,d]=corners[(j+1)%4],n=Math.ceil(Math.hypot(c-a,d-k)/.36),plane=j%2?'zy':'xy';
   const pt=i=>{const u=i/n,x=lerp(a,c,u),z=lerp(k,d,u);return {x,z,h:s.ground(x,z)-s.y-.105};};
   let q=pt(0);
   for(let i=1;i<=n;i++){
    const v=pt(i);quad(p(q.x,q.h,q.z),p(v.x,v.h,v.z),p(v.x,top,v.z),p(q.x,top,q.z),mult(col,.90+.07*Math.sin(j*2.6+i*.47)**2),plane);
    for(const t of [.1,.25,.5,.75,.9]){const x=lerp(q.x,v.x,t),z=lerp(q.z,v.z,t),h=lerp(q.h,v.h,t);minBurial=Math.min(minBurial,s.ground(x,z)-s.y-h);footSamples++;}q=v;
   }
  }
 }
 footing(lx-.10,houseX+.13,lz-.13,rz+.10,floor,stone);
 function stepFlight(axis,tangent,outer,startFace,width,length){
  const sign=axis==='x'?-1:1,coord=(d,t)=>axis==='x'?[startFace+sign*d,t]:[t,startFace+sign*d];
  const [a,k]=coord(length,tangent),bottom=s.ground(a,k)-s.y+.045;
  const rise=Math.max(.035,floor-bottom),n=Math.max(1,Math.min(3,Math.ceil(rise/.19))),depth=length/n;
  for(let i=0;i<n;i++){
   const d0=outer+i*depth,d1=outer+(i+1)*depth;let top=floor-rise*i/n;
   const A=coord(d0,tangent-width/2),B=coord(d1,tangent+width/2);
   const aa=Math.min(A[0],B[0]),cc=Math.max(A[0],B[0]),kk=Math.min(A[1],B[1]),dd=Math.max(A[1],B[1]);
   for(let a=0;a<=8;a++)for(let k=0;k<=8;k++)top=Math.max(top,s.ground(lerp(aa,cc,a/8),lerp(kk,dd,k/8))-s.y+.036);
   footing(aa,cc,kk,dd,top,mult(trim,.96));
  }
 }
 stepFlight('x',-2.42,.10,lx,2.85,.61);stepFlight('x',2.03,.10,lx,2.85,.61);stepFlight('z',-1.60,.10,rz,2.78,1.12);
 // Face coordinates are tangential; positive depth is into the wall.
 function wall(axis,sign,at){
  return {at,axis,sign,plane:axis==='x'?'zy':'xy',reverse:axis==='x'?sign>0:sign<0,
   point:(t,h,d=0)=>axis==='x'?p(at-sign*d,h,t):p(t,h,at-sign*d)};
 }
 function panel(F,a,c,d,e,col,tag){const v=[a,c,d,e].map(v=>F.point(...v));if(F.reverse)v.reverse();quad(...v,col,tag);}
 function rect(F,l,r,lo,hi,col,tag,depth=0){if(r-l<1e-6||hi-lo<1e-6)return;panel(F,[l,lo,depth],[r,lo,depth],[r,hi,depth],[l,hi,depth],col,tag);}
 function archWall(F,l,r,lo,hi,openings,color,tag){
  let prev=l;
  for(const O of openings){const {c,R,bottom,spring,depth=.31,closed=false}=O,L=c-R,U=c+R;
   rect(F,prev,L,lo,hi,color,tag);rect(F,L,U,lo,bottom,color,tag);
   for(const side of [-1,1]){
    const a=c+side*R,d=c+side*(R+.17);
    panel(F,[a,bottom,0],[a,bottom,depth],[a,spring,depth],[a,spring,0],mult(trim,.72),F.plane);
    panel(F,[a,bottom,-.055],[d,bottom,-.055],[d,spring,-.055],[a,spring,-.055],trim,F.plane);
    panel(F,[a,bottom,-.055],[a,spring,-.055],[a,spring,0],[a,bottom,0],mult(trim,.83),F.plane);
   }
   const arc=(rad,t)=>[c-rad*Math.cos(t),spring+rad*Math.sin(t)],n=14;
   for(let j=0;j<n;j++){
    const A=PI*j/n,B=PI*(j+1)/n,a=arc(R,A),d=arc(R,B),u=arc(R,A+.009),v=arc(R,B-.009),u1=arc(R+.17,A+.009),v1=arc(R+.17,B-.009);
    panel(F,[...a,0],[...d,0],[d[0],hi,0],[a[0],hi,0],color,tag);
    panel(F,[...a,0],[...a,depth],[...d,depth],[...d,0],mult(trim,.76),F.plane);
    panel(F,[...u,-.054],[...v,-.054],[...v1,-.054],[...u1,-.054],mult(trim,.88+.14*Math.sin(j*1.7+.25)**2),F.plane);
    panel(F,[...a,-.054],[...d,-.054],[...d,0],[...a,0],mult(trim,.85),F.plane);
   }
   if(closed){
    // Arched plank doors sit behind the actual cut aperture, inside jambs.
    for(let j=0;j<13;j++){
     const a=L+(U-L)*j/13,d=L+(U-L)*(j+1)/13,aa=spring+Math.sqrt(Math.max(0,R*R-(a-c)*(a-c))),hh=spring+Math.sqrt(Math.max(0,R*R-(d-c)*(d-c)));
     panel(F,[a,bottom,depth],[d,bottom,depth],[d,hh,depth],[a,aa,depth],mult(timber,.72+.20*Math.sin(j*1.92+.17)**2));
     rect(F,a+.008,a+.018,bottom,Math.min(aa,hh)-.02,mult(timber,.48),null,depth-.006);
    }
    for(const h of [.73,1.67])rect(F,L+.07,U-.07,h,h+.08,iron,null,depth-.025);
    rect(F,c-.014,c+.014,bottom,spring+.82,mult(timber,.44),null,depth-.016);
    for(const a of [c-.09,c+.09])rect(F,a-.025,a+.025,1.15,1.32,tint(0x9c8161),null,depth-.035);
   }
   prev=U;
  }
  rect(F,prev,r,lo,hi,color,tag);
 }
 const soffit=3.89,peak=5.40;
 const hallRoad=wall('x',-1,lx),hallFront=wall('z',1,rz),hallBack=wall('z',-1,lz),hallInner=wall('x',1,rx);
 const roadBays=[{c:-2.42,R:1.16,bottom:floor,spring:2.05,depth:.34},{c:2.03,R:1.16,bottom:floor,spring:2.05,depth:.34}];
 archWall(hallRoad,lz,rz,floor,soffit,roadBays,hall,'zy');
 archWall(hallFront,lx,rx,floor,soffit,[{c:-1.60,R:1.07,bottom:floor,spring:2.17,depth:.35,closed:true}],hall,'xy');
 rect(hallBack,lx,rx,floor,soffit,mult(hall,.90),'xy');rect(hallInner,lz,rz,floor,soffit,mult(hall,.93),'zy');
 function ventilatedGable(F,a,d,h,H,col){
  const mid=(a+d)/2,L=mid-.32,R=mid+.32,B=4.13,E=4.52,eY=soffit+.065,A=lx-.26,C=rx+.20,top=t=>eY+(H-eY)*(t<mid?(t-A)/(mid-A):(C-t)/(C-mid)),tag=pl(F.plane);
  panel(F,[a,h],[L,h],[L,top(L)],[a,top(a)],col,tag);panel(F,[R,h],[d,h],[d,top(d)],[R,top(R)],col,tag);
  rect(F,L,R,h,B,col,tag);panel(F,[L,E],[mid,E],[mid,H],[L,top(L)],col,tag);panel(F,[mid,E],[R,E],[R,top(R)],[mid,H],col,tag);
  for(const t of [L,R])panel(F,[t,B,0],[t,B,.23],[t,E,.23],[t,E,0],mult(trim,.72),F.plane);
  panel(F,[L,B,0],[R,B,0],[R,B,.23],[L,B,.23],mult(trim,.78),'xz');panel(F,[L,E,0],[R,E,0],[R,E,.23],[L,E,.23],mult(trim,.65),'xz');
  rect(F,L,R,B,E,mult(inner,.72),null,.23);
  for(let j=0;j<4;j++){const y=B+.055+j*.087;panel(F,[L,y,.08],[R,y,.08],[R,y+.046,.12],[L,y+.046,.12],mult(timber,.91));}
 }
 ventilatedGable(hallFront,lx,rx,soffit,peak-.022,lime);ventilatedGable(hallBack,lx,rx,soffit,peak-.022,mult(lime,.90));
 // Deep work gallery; no blocked painted arches. Interior wall and ceiling
 // are kept dark in the shared Lambert geometry rather than a new light pass.
 const rear=wall('x',-1,-2.17);rect(rear,lz+.20,rz-.20,floor,soffit-.20,inner,pl('zy'));
 quad(p(lx+.25,soffit-.20,lz+.23),p(lx+.25,soffit-.20,rz-.22),p(-2.17,soffit-.20,rz-.22),p(-2.17,soffit-.20,lz+.23),mult(timber,.62));
 for(const k of [-4.56,-1.34,1.00,3.64])bx(-3.45,soffit-.31,k,2.48,.18,.14,mult(timber,.85));

 // Historic edge-runner stone under the first bay: actual circular bed, rim
 // and vertical millstone, not a painted sign or a rotating gameplay prop.
 const mx=-3.24,mz=-2.42,N=18,rad=.77,pt=(r,h,a)=>p(mx+r*Math.cos(a),h,mz+r*Math.sin(a));
 for(let j=0;j<N;j++){
  const a=TAU*j/N,c=TAU*(j+1)/N,st=mult(stone,.82+.10*Math.sin(j*2.1)**2);
  quad(pt(rad,.18,a),pt(rad,.18,c),pt(rad,.40,c),pt(rad,.40,a),st,j%2?'xy':'zy');
  quad(pt(rad,.40,a),pt(rad,.40,c),pt(rad-.12,.40,c),pt(rad-.12,.40,a),trim,'xz');
  quad(pt(rad-.12,.40,a),pt(rad-.12,.40,c),pt(rad-.12,.29,c),pt(rad-.12,.29,a),mult(stone,.75),j%2?'xy':'zy');
  b.tri(p(mx,.29,mz),pt(rad-.12,.29,c),pt(rad-.12,.29,a),mult(stone,.84),'xz');
  const W=(x,t,r=.57)=>p(x,.87+r*Math.sin(t),mz+.14+r*Math.cos(t));
  quad(W(mx-.12,a),W(mx-.12,c),W(mx+.12,c),W(mx+.12,a),mult(stone,.91+.07*Math.sin(j*.96)**2),'zy');
  b.tri(p(mx-.12,.87,mz+.14),W(mx-.12,c),W(mx-.12,a),mult(stone,.92),'zy');
  b.tri(p(mx+.12,.87,mz+.14),W(mx+.12,a),W(mx+.12,c),mult(stone,.76),'zy');
 }
 bx(mx,.90,mz+.14,.55,.12,.12,mult(timber,.85));bx(mx+.18,1.35,mz+.14,.13,.92,.13,timber);
 // Only two formed oil jars in the work gallery, at its rear, not a cluttered yard.
 for(const [x,z,r] of [[-2.49,1.63,.26],[-2.48,2.31,.29]]){
  const rings=[[floor,.54],[floor+.13,.89],[floor+.39,1],[floor+.63,.67],[floor+.77,.38],[floor+.82,.49]],n=12;
  const q=(i,a)=>p(x+r*rings[i][1]*Math.cos(a),rings[i][0],z+r*rings[i][1]*Math.sin(a));
  for(let i=1;i<rings.length;i++)for(let k=0;k<n;k++){const a=TAU*k/n,c=TAU*(k+1)/n;quad(q(i-1,a),q(i-1,c),q(i,c),q(i,a),mult(clay,.76+.19*Math.sin(k*.99+i*.40)**2));}
  for(let k=0;k<n;k++){const a=TAU*k/n,c=TAU*(k+1)/n,H=rings.at(-1)[0];quad(q(5,a),q(5,c),p(x+r*.34*Math.cos(c),H,z+r*.34*Math.sin(c)),p(x+r*.34*Math.cos(a),H,z+r*.34*Math.sin(a)),mult(clay,.91));b.tri(p(x,H-.04,z),p(x+r*.34*Math.cos(c),H,z+r*.34*Math.sin(c)),p(x+r*.34*Math.cos(a),H,z+r*.34*Math.sin(a)),mult(inner,.56));}
 }
 // Residence walls cut at windows. Frame and shutter geometry are in front
 // of deep jambs; glass is the actual back of the recess, never surface paint.
 function sash(F,o){
  const {c,w,h,y,lit=false,shutters=true,door=false}=o,L=c-w/2,U=c+w/2,B=y-h/2,E=y+h/2,D=.24;
  for(const a of [L,U])panel(F,[a,B,0],[a,B,D],[a,E,D],[a,E,0],mult(trim,.72),F.plane);
  panel(F,[L,B,0],[U,B,0],[U,B,D],[L,B,D],mult(trim,.85),'xz');
  panel(F,[L,E,0],[U,E,0],[U,E,D],[L,E,D],mult(trim,.70),'xz');
  rect(F,L,U,B,E,door?mult(timber,.88):glass,door?null:(lit?{plane:F.plane,scale:1,tag:5}:null),D);
  for(const t of [L,U])rect(F,t-.065,t+.065,B-.06,E+.06,trim,F.plane,-.044);
  for(const h of [B,E])rect(F,L-.065,U+.065,h-.065,h+.065,trim,F.plane,-.044);
  if(door){for(let j=1;j<7;j++)rect(F,L+w*j/7-.012,L+w*j/7+.012,B+.03,E-.03,mult(timber,.50),null,D-.012);rect(F,U-.18,U-.13,y-.04,y+.12,iron,null,D-.033);return;}
  rect(F,c-.034,c+.034,B,E,mult(timber,.82),null,D-.035);rect(F,L,U,y-.026,y+.026,mult(timber,.82),null,D-.035);
  if(shutters)for(const side of [-1,1]){
   const a=c+side*(w*.5+.24),sw=.31;rect(F,a-sw*.5,a+sw*.5,B-.035,E+.035,shutter,null,-.10);
   // Side jamb perspective thickness and true louvers, no texture or opacity.
   for(const t of [a-sw*.5,a+sw*.5])panel(F,[t,B-.035,-.10],[t,B-.035,-.035],[t,E+.035,-.035],[t,E+.035,-.10],mult(shutter,.75));
   for(let j=0;j<5;j++){const h0=B+.11+(h-.22)*j/4;panel(F,[a-sw*.43,h0,-.135],[a+sw*.43,h0,-.135],[a+sw*.43,h0+.043,-.105],[a-sw*.43,h0+.043,-.105],mult(shutter,.73));}
  }
  // Projecting sill with a real stone return, taking exact world mapping.
  panel(F,[L-.10,B-.085,-.16],[U+.10,B-.085,-.16],[U+.10,B-.085,0],[L-.10,B-.085,0],trim,'xz');rect(F,L-.10,U+.10,B-.135,B-.067,mult(trim,.89),F.plane,-.16);
 }
 function band(F,l,r,lo,hi,ops,color,tag){
  let prev=l;for(const o of ops){const L=o.c-o.w/2,U=o.c+o.w/2,B=o.y-o.h/2,E=o.y+o.h/2;rect(F,prev,L,lo,hi,color,tag);rect(F,L,U,lo,B,color,tag);rect(F,L,U,E,hi,color,tag);sash(F,o);prev=U;}rect(F,prev,r,lo,hi,color,tag);
 }
 const hEave=5.55,hRidge=7.12,houseFront=wall('z',1,houseZ),houseBack=wall('z',-1,lz),houseRoad=wall('x',-1,rx),houseRear=wall('x',1,houseX),W=(c,y,lit=false)=>({c,w:.91,h:1.15,y,lit});
 band(houseFront,rx,houseX,floor,2.96,[{c:3.32,w:1.10,h:2.16,y:floor+1.08,door:true}],ochre,pl('xy'));
 band(houseFront,rx,houseX,2.96,hEave,[W(2.19,4.15,true),W(4.43,4.15,false)],ochre,pl('xy'));
 band(houseBack,rx,houseX,floor,2.96,[W(2.29,1.61)],mult(ochre,.94),pl('xy'));
 band(houseBack,rx,houseX,2.96,hEave,[W(2.29,4.11),W(4.37,4.11)],mult(ochre,.94),pl('xy'));
 rect(houseRoad,lz,houseZ,floor,4.09,ochre,pl('zy'));
 band(houseRoad,lz,houseZ,4.09,hEave,[W(-3.76,4.86),W(-.90,4.86,true),W(2.01,4.86)],ochre,pl('zy'));
 band(houseRear,lz,houseZ,floor,2.96,[W(-3.50,1.65),W(.36,1.65)],mult(ochre,.91),pl('zy'));
 band(houseRear,lz,houseZ,2.96,hEave,[W(-3.50,4.13),W(.36,4.13)],mult(ochre,.91),pl('zy'));
 // A restrained stone water table and slightly projecting corner quoins.
 bx(houseX+.015,.38,(houseZ+lz)/2,.18,.43,houseZ-lz,stone,true);
 for(const a of [rx,houseX])for(const k of [lz,houseZ])for(let j=0;j<9;j++)bx(a,.45+j*.56,k,j%2?.26:.38,.24,j%2?.38:.26,mult(trim,.91+.07*Math.sin(j*1.6+k)**2),true);
 for(const face of [hallRoad,hallFront,hallBack]){const [a,c]=face.axis==='x'?[lz,rz]:[lx,rx];rect(face,a,c,soffit-.16,soffit,trim,face.plane,-.035);}
 // The lower working hall has its own tiled gable; the taller keeper house
 // sits behind it with a hipped ridge, not a duplicate roof or a tower.
 function roofQuad(points,c,u,v){b.mappedFace(points,c,[[0,0],[0,u],[v,u],[v,0]],4);}
 function caps(a,k0,k1,Y,col){
  const n=Math.ceil((k1-k0)/.49),r=.105,h=.09;
  for(let j=0;j<n;j++){
   const l=lerp(k0,k1,j/n),d=lerp(k0,k1,(j+1)/n)-.008;
   for(let k=0;k<4;k++){
    const A=PI*k/4,B=PI*(k+1)/4,q=(v,z)=>p(a-r*Math.cos(v),Y+h*Math.sin(v),z);
    b.mappedFace([q(A,l),q(B,l),q(B,d),q(A,d)],mult(col,.88+.08*Math.sin(k*1.3+j*.18)**2),[[(l-k0)*.5,r*A*.5],[(l-k0)*.5,r*B*.5],[(d-k0)*.5,r*B*.5],[(d-k0)*.5,r*A*.5]],4);
   }
  }
 }
 const hallA=lx-.26,hallB=rx+.20,mid=(lx+rx)/2,k0=lz-.28,k1=rz+.32,eY=soffit+.065;
 for(const [a,shade] of [[hallA,1],[hallB,.86]]){
  roofQuad([p(a,eY,k0),p(mid,peak,k0),p(mid,peak,k1),p(a,eY,k1)],mult(roof,shade),Math.hypot(a-mid,peak-eY)*.5,(k1-k0)*.5);
  bx(a,eY-.064,(k0+k1)/2,.11,.125,k1-k0,mult(roof,.64));
  for(const k of [k0,k1])quad(p(a,eY-.11,k),p(mid,peak-.10,k),p(mid,peak,k),p(a,eY,k),mult(timber,.84));
 }
 caps(mid,k0,k1,peak,roof);
 quad(p(hallA,soffit,k0),p(hallB,soffit,k0),p(hallB,soffit,k1),p(hallA,soffit,k1),mult(timber,.72));
 const A=rx-.15,B=houseX+.25,C=lz-.23,D=houseZ+.25,center=(A+B)/2,Y=hEave+.065,q0=C+1.42,q1=D-1.42;
 for(const [a,shade]of [[A,1],[B,.85]])roofQuad([p(a,Y,C),p(center,hRidge,q0),p(center,hRidge,q1),p(a,Y,D)],mult(roof2,shade),Math.hypot(a-center,hRidge-Y)*.5,(D-C)*.5);
 const tile={plane:'xz',scale:2,tag:4};
 b.tri(p(A,Y,C),p(B,Y,C),p(center,hRidge,q0),mult(roof2,.87),tile);b.tri(p(B,Y,D),p(A,Y,D),p(center,hRidge,q1),roof2,tile);
 caps(center,q0,q1,hRidge,roof2);
 quad(p(A,hEave,C),p(B,hEave,C),p(B,hEave,D),p(A,hEave,D),mult(timber,.74));
 for(const a of [A,B])bx(a,Y-.065,(C+D)/2,.115,.13,D-C,mult(roof2,.67));for(const k of [C,D])bx(center,Y-.065,k,B-A,.13,.11,mult(roof2,.67));
 bx(houseX-.97,6.74,q0+.35,.57,1.28,.57,ochre,3);bx(houseX-.97,7.43,q0+.35,.72,.14,.73,stone);
 // The keeper's front porch is modest, structurally supported and set back
 // from the great loading door. All its posts fit within the same plinth.
 const pa=rx+.14,pb=houseX-.03,pk0=houseZ-.045,pk1=rz-.015;
 roofQuad([p(pa,2.91,pk0),p(pa,2.54,pk1),p(pb,2.54,pk1),p(pb,2.91,pk0)],mult(roof,.91),Math.hypot(pk1-pk0,.37)*.5,(pb-pa)*.5);
 bx((pa+pb)/2,2.46,pk1-.05,pb-pa,.16,.14,mult(timber,.79));
 for(const a of [pa+.27,pb-.27]){bx(a,.40,pk1-.10,.33,.48,.33,stone,true);bx(a,1.52,pk1-.10,.18,1.79,.19,timber);}
 for(let j=0;j<4;j++)bx(pa+.20+(pb-pa-.40)*j/3,2.57,(pk0+pk1)/2,.10,.12,pk1-pk0,mult(timber,.86));
 return {first,vertexCount:b.p.length/3-first,triangles:(b.i.length-start)/3,x:s.x,y:s.y,z:s.z,o:s.o,turn:s.turn,minOff:s.minOff,maxOff:s.maxOff,grade:s.max-s.min,minBurial,minTopClearance,footSamples,bays:roadBays.map(o=>({c:o.c,R:o.R,spring:o.spring})),hallFace:lx,hallFront:rz,interiorFace:-2.17,roofHeight:hRidge+.09,chimneyHeight:7.50};
}
