// An original hill chapel on the first cultivated village forecourt only.
// The occupied envelope is fitted to the real triangulated tile before emitting
// any geometry. Everything remains in the existing opaque prop batch.
const PI=Math.PI,TAU=PI*2,lerp=(a,b,t)=>a+(b-a)*t;
const FOOT={x0:-4.72,x1:3.62,z0:-4.41,z1:4.70};
export function planVillageChapel(b,o,z,{roadX,roadSlope,terrainAt}){
 const x=roadX(z)+o,turn=-Math.atan(roadSlope(z)),co=Math.cos(turn),si=Math.sin(turn);
 const xy=(a,k)=>[x+a*co+k*si,z-a*si+k*co],height=(a,k)=>{const [xx,zz]=xy(a,k);return terrainAt(b,xx-roadX(zz),zz);};
 let min=Infinity,max=-Infinity,minOff=Infinity,maxOff=-Infinity;
 for(let i=0;i<=30;i++)for(let j=0;j<=36;j++){
  const a=lerp(FOOT.x0,FOOT.x1,i/30),k=lerp(FOOT.z0,FOOT.z1,j/36),[xx,zz]=xy(a,k),v=height(a,k);
  if(!Number.isFinite(v))return null;
  min=Math.min(min,v);max=Math.max(max,v);minOff=Math.min(minOff,xx-roadX(zz));maxOff=Math.max(maxOff,xx-roadX(zz));
 }
 if(max-min>.70||minOff<14||maxOff>30.2)return null;
 return {x,z,o,turn,co,si,y:max+.095,min,max,minOff,maxOff,xy,height};
}
export function addVillageChapel(b,site,{box,tint,mult}){
 const {x,y,z,co,si,turn,height}=site,p=(a,h,k)=>[x+a*co+k*si,y+h,z-a*si+k*co],stone=tint(0xb9b6a1),plaster=tint(0xd2c9b2),trim=tint(0xd4d0bb),warm=tint(0xbfb194),roof=tint(0x956347),slate=tint(0x625f53),wood=tint(0x68574a),ink=tint(0x3b443f),blue=tint(0x667774),bronze=tint(0x887652);
 const bx=(a,h,k,w,H,d,c,tag=false)=>box(b,...p(a,h,k),w,H,d,c,turn,tag);
 const surface=(a,b0,c,d,col,tag)=>b.face(a,b0,c,d,col,tag);
 const ST=(plane)=>plane, PL=plane=>({plane,scale:1,tag:3});
 const xL=-2.78,xR=3.08,zL=-3.9,zR=1.58,zc=(zL+zR)*.5,h0=.14,eave=4.56,peak=6.04;
 // One continuous stone footing and level raised entry, fully embedded.
 const base=Math.min(-.16,site.min-y-.18);
 bx(.34,(base+.14)/2,.13,6.48,.14-base,8.92,stone,true);
 bx(.16,.17,-1.16,6.10,.10,5.62,trim);
 // Individual level treads have deep skirts sampled against actual ground.
 for(let j=0;j<3;j++){
  const w=1.89+j*.26,xc=-3.03-j*.46,top=.30-j*.17;
  let foot=top-.18;for(const a of [xc-.25,xc+.25])for(const k of [zc-w/2,zc+w/2])foot=Math.min(foot,height(a,k)-y-.09);
  bx(xc,(foot+top)/2,zc,.49,top-foot,w,stone,true);bx(xc,top+.013,zc,.51,.026,w+.045,trim);
 }
 // Wall plane helper. Each opening is geometry, with real depth, not a black
 // rectangle laid over a solid surface. Local t runs in the wall's direction.
 function front(recess=0){return (t,h)=>p(xL+recess,h,t);}
 function rear(recess=0){return (t,h)=>p(xR-recess,h,t);}
 function side(k,dir,recess=0){return (t,h)=>p(t,h,k-dir*recess);}
 function rect(f,l,r,b0,t,col,tag){if(r<=l||t<=b0)return;surface(f(l,b0),f(r,b0),f(r,t),f(l,t),col,tag);}
 function archTop(f,center,r,spring,top,col,tag,n=12){
  for(let j=0;j<n;j++){const A=PI*j/n,B=PI*(j+1)/n,a=center-r*Math.cos(A),c=center-r*Math.cos(B),h=spring+r*Math.sin(A),k=spring+r*Math.sin(B);surface(f(a,h),f(c,k),f(c,top),f(a,top),col,tag);}
 }
 function archInfill(f,inner,outer,center,r,base,spring,width,plane,window=false,n=12,open=false){
  const rock=trim,sideColor=mult(stone,.77);
  // Side returns and curved intrados (solid stone opening through the facade).
  for(const q of [-1,1]){
   const a=center+q*r,c=center+q*(r+width);
   surface(f(a,base),f(a,spring),inner(a,spring),inner(a,base),sideColor,ST(plane));
   surface(outer(a,base),outer(c,base),outer(c,spring),outer(a,spring),rock,ST(plane));
   surface(outer(a,base),outer(a,spring),f(a,spring),f(a,base),sideColor,ST(plane));
  }
  for(let j=0;j<n;j++){
   // Narrow gaps between voussoirs, not a smooth plastic arch stripe.
   const A=PI*j/n+.011,B=PI*(j+1)/n-.011,ap=(r,a)=>[center-r*Math.cos(a),spring+r*Math.sin(a)],a=ap(r,A),c=ap(r,B),u=ap(r+width,A),v=ap(r+width,B);
   surface(outer(...a),outer(...c),outer(...v),outer(...u),mult(rock,.91+.08*Math.sin(j*1.77+.6)),ST(plane));
   const aa=ap(r,PI*j/n),cc=ap(r,PI*(j+1)/n);
   surface(f(...aa),inner(...aa),inner(...cc),f(...cc),sideColor,ST(plane));
   surface(outer(...aa),outer(...cc),f(...cc),f(...aa),sideColor,ST(plane));
  }
  if(open)return;
  const fill=window?blue:wood;
  if(window)rect(inner,center-r,center+r,base,spring,fill,null);
  else for(let j=0;j<8;j++){const a=center-r+2*r*j/8,c=center-r+2*r*(j+1)/8;rect(inner,a,c-.011,base,spring,mult(wood,.87+.13*Math.sin(j*1.9+.5)**2),null);rect(inner,c-.011,c,base,spring,mult(wood,.52),null);}
  for(let j=0;j<n;j++){const A=PI*j/n,B=PI*(j+1)/n;b.tri(inner(center,spring),inner(center-r*Math.cos(A),spring+r*Math.sin(A)),inner(center-r*Math.cos(B),spring+r*Math.sin(B)),mult(fill,.97+.02*Math.sin(j)));}

 }
 // Main facade's true arched entrance and recess; square-band side fillers
 // around the rose opening. No solid face behind either cut.
 const f=front(0),inside=front(.26),doorOutside=front(-.073),doorR=.64,doorSpring=1.93,doorTop=3.04,roseY=3.74,roseR=.42,roseHalf=.62;
 rect(f,zL,zc-doorR,h0,doorTop,plaster,PL('zy'));rect(f,zc+doorR,zR,h0,doorTop,plaster,PL('zy'));
 archTop(f,zc,doorR,doorSpring,doorTop,plaster,PL('zy'));
 archInfill(f,inside,doorOutside,zc,doorR,h0,doorSpring,.18,'zy',false);
 // Visible iron door hinges and handles on the recessed timber.
 for(const q of [-1,1]){bx(xL+.247,1.15,zc+q*.10,.036,.16,.043,bronze);for(const h of [.55,1.66])bx(xL+.244,h,zc+q*.49,.027,.07,.20,ink);}
 // Door opening to the higher ring and gable.
 rect(f,zL,zc-roseHalf,doorTop,eave,plaster,PL('zy'));rect(f,zc+roseHalf,zR,doorTop,eave,plaster,PL('zy'));
 rect(f,zc-roseHalf,zc+roseHalf,doorTop,roseY-roseHalf,plaster,PL('zy'));
 rect(f,zc-roseHalf,zc+roseHalf,roseY+roseHalf,eave,plaster,PL('zy'));
 const roseP=(rad,a)=>[zc+rad*Math.cos(a),roseY+rad*Math.sin(a)];
 for(let j=0;j<24;j++){
  const a=TAU*j/24,c=TAU*(j+1)/24,rA=roseHalf/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a))),rC=roseHalf/Math.max(Math.abs(Math.cos(c)),Math.abs(Math.sin(c))),A=roseP(roseR,a),C=roseP(roseR,c);
  surface(f(...A),f(...C),f(...roseP(rC,c)),f(...roseP(rA,a)),plaster,PL('zy'));
  surface(f(...A),inside(...A),inside(...C),f(...C),mult(trim,.66),'zy');
  surface(doorOutside(...A),doorOutside(...C),doorOutside(...roseP(roseR+.11,c)),doorOutside(...roseP(roseR+.11,a)),trim,'zy');
  b.tri(inside(zc,roseY),inside(...A),inside(...C),mult(blue,.68+.20*Math.sin(j*.68)**2));
 }
 for(let j=0;j<8;j++){const a=j*TAU/8,k=TAU*(j+.065)/8,tip=(r,t)=>[zc+r*Math.cos(t),roseY+r*Math.sin(t)];surface(front(.045)(...tip(.07,a)),front(.045)(...tip(roseR,a)),front(.045)(...tip(roseR,k)),front(.045)(...tip(.07,k)),trim);}
 // Continuous sill, door casing, gable shaped from the actual roof pitch.
 bx(xL-.049,.177,zc,.16,.20,1.68,stone,true);bx(xL-.072,eave-.04,zc,.18,.20,5.61,trim);
 b.tri(f(zL,eave),f(zR,eave),f(zc,peak-.12),plaster,PL('zy'));
 for(const q of [zL,zR]){
  const dir=q===zL?-1:1,outer=side(q,dir,-.065),flat=side(q,dir),deep=side(q,dir,.25),radius=.28,spring=2.73,bottom=1.72,cs=[-1.03,1.16];
  let cursor=xL;
  for(const c of cs){
   rect(flat,cursor,c-radius,h0,eave,plaster,PL('xy'));rect(flat,c-radius,c+radius,h0,bottom,plaster,PL('xy'));archTop(flat,c,radius,spring,eave,plaster,PL('xy'),10);
   archInfill(flat,deep,outer,c,radius,bottom,spring,.115,'xy',true,10);
   bx(c,bottom-.036,q+dir*.075,.81,.09,.23,trim);cursor=c+radius;
  }
  rect(flat,cursor,xR,h0,eave,plaster,PL('xy'));
  bx(.15,eave-.035,q,6.07,.18,.22,trim);
 }
 const back=rear();rect(back,zL,zR,h0,eave,plaster,PL('zy'));b.tri(back(zL,eave),back(zR,eave),back(zc,peak-.12),plaster,PL('zy'));
 // Roof ridge along the nave, with photo-mapped terracotta tiles and actual
 // eaves, fascia and verge bands. No flat plate or floating chimney.
 const rx0=xL-.34,rx1=xR+.33,rz0=zL-.30,rz1=zR+.30,ry=eave+.05,rise=Math.hypot(zc-rz0,peak-ry)*.5,run=(rx1-rx0)*.5;
 b.mappedFace([p(rx0,ry,rz0),p(rx0,peak,zc),p(rx1,peak,zc),p(rx1,ry,rz0)],roof,[[0,0],[0,rise],[run,rise],[run,0]],4);
 b.mappedFace([p(rx0,peak,zc),p(rx0,ry,rz1),p(rx1,ry,rz1),p(rx1,peak,zc)],mult(roof,.83),[[0,rise],[0,0],[run,0],[run,rise]],4);
 bx(.15,peak,zc,rx1-rx0,.13,.14,mult(roof,.90));
 for(const q of [rz0,rz1])bx(.15,ry-.049,q,rx1-rx0,.13,.11,mult(roof,.69));
 for(const xq of [rx0,rx1])for(const q of [rz0,rz1]){
  b.face(p(xq-.045,ry-.09,q),p(xq+.045,ry-.09,q),p(xq+.045,peak-.035,zc),p(xq-.045,peak-.035,zc),mult(roof,.68));
 }
 // Vertical ashlar quoins anchor the plaster volumes.
 for(const xq of [xL,xR])for(const zq of [zL,zR])for(let j=0;j<10;j++){
  const h=.32+j*.422,a=j%2?.34:.23,d=j%2?.23:.34;bx(xq,h,zq,a,.36,d,mult(warm,.88+.13*Math.sin(j*2.1+zq)**2),true);
 }
 // Square dressed-stone lookout/bell tower, connected to the nave.
 const tx=1.38,tz=2.91,S=1.37,lower=6.53,bellBase=6.79,bellSpring=7.88,bellR=.56,belfryTop=8.73;
 bx(tx,(.14+lower)*.5,tz,2*S,lower-.14,2*S,stone,true);
 for(const h of [.26,.51,3.16,6.22,6.46,belfryTop,belfryTop+.20])bx(tx,h,tz,2*S+.20,.13,2*S+.20,mult(trim,h===3.16?.91:1),true);
 for(const a of [-1,1])for(const q of [-1,1])for(let j=0;j<17;j++){
  const h=.34+j*.345;bx(tx+a*(S-.07),h,tz+q*(S-.07),j%2?.33:.23,.30,j%2?.23:.33,mult(warm,.92+.10*Math.sin(j*1.33+q)**2),true);
 }
 // Real, hollow four-sided belfry with cut each arch and actual inner returns.
 for(let axis=0;axis<2;axis++)for(const sign of [-1,1]){
  const f=(t,h,depth=0)=>axis===0?p(tx+sign*(S-depth),h,tz+t):p(tx+t,h,tz+sign*(S-depth));
  const flat=(t,h)=>f(t,h),deep=(t,h)=>f(t,h,.26),outer=(t,h)=>f(t,h,-.080),plane=axis===0?'zy':'xy';
  rect(flat,-S,-bellR,lower,belfryTop,stone,plane);rect(flat,bellR,S,lower,belfryTop,stone,plane);
  rect(flat,-bellR,bellR,lower,bellBase,stone,plane);archTop(flat,0,bellR,bellSpring,belfryTop,stone,plane);
  rect(deep,-S+.26,-bellR,lower,belfryTop,mult(stone,.67),plane);rect(deep,bellR,S-.26,lower,belfryTop,mult(stone,.67),plane);
  rect(deep,-bellR,bellR,lower,bellBase,mult(stone,.67),plane);archTop(deep,0,bellR,bellSpring,belfryTop,mult(stone,.67),plane);
  archInfill(flat,deep,outer,0,bellR,bellBase,bellSpring,.145,plane,true,12,true);
 }
 // Bronze flared bell and yoke are inside the open belfry. Its dark aperture
 // remains genuine even when seen from an oblique moving camera.
 const rings=[[6.90,.57],[6.99,.59],[7.10,.52],[7.38,.37],[7.70,.28],[7.88,.23],[7.98,.20]];
 for(let j=0;j<rings.length-1;j++)for(let k=0;k<16;k++){
  const a=TAU*k/16,c=TAU*(k+1)/16,point=([h,r],v)=>p(tx+r*Math.cos(v),h,tz+r*Math.sin(v));
  surface(point(rings[j],a),point(rings[j],c),point(rings[j+1],c),point(rings[j+1],a),mult(bronze,.75+.23*Math.sin(k*.64)**2));
 }
 bx(tx,8.09,tz,2.32,.17,.19,mult(wood,.73));bx(tx,7.96,tz,.10,.30,.10,ink);bx(tx,6.89,tz,.10,.21,.10,ink);
 // A small analog clock on the seaward wall, inset ring and unlettered ticks.
 const clock=(r,a,depth=0)=>p(tx-S-.041-depth,5.18+r*Math.sin(a),tz+r*Math.cos(a));
 for(let j=0;j<32;j++){const a=j*TAU/32,d=(j+1)*TAU/32;b.tri(clock(0,0),clock(.46,a),clock(.46,d),mult(trim,.96));surface(clock(.46,a,.012),clock(.46,d,.012),clock(.54,d,.012),clock(.54,a,.012),mult(slate,.91));}
 for(let j=0;j<12;j++){const a=j*TAU/12,d=a+.065;surface(clock(.35,a,.025),clock(.40,a,.025),clock(.40,d,.025),clock(.35,d,.025),ink);}
 for(const [a,l,w] of [[PI*.24,.29,.09],[-PI*.61,.21,.13]])surface(clock(.014,a-w,.036),clock(l,a-w,.036),clock(l,a+w,.036),clock(.014,a+w,.036),ink);
 // Slender stone cornice and hipped roof. Textured roof faces have a
 // projected 2m UV, so texture grain follows the existing terra-cotta asset.
 const B=S+.20,H=belfryTop+.33,P=10.78;
 bx(tx,H-.075,tz,2*B,.16,2*B,trim,true);
 const roofSpec={plane:'xz',scale:2,tag:4};
 for(let q=0;q<4;q++){
  const a=q*PI/2+PI/4,c=(q+1)*PI/2+PI/4,rr=Math.SQRT2*B;
  b.tri(p(tx+rr*Math.cos(a),H,tz+rr*Math.sin(a)),p(tx+rr*Math.cos(c),H,tz+rr*Math.sin(c)),p(tx,P,tz),mult(roof,.88+.07*q),roofSpec);
 }
 bx(tx,P+.09,tz,.24,.22,.24,trim);bx(tx,P+.43,tz,.065,.66,.065,ink);bx(tx,P+.55,tz,.40,.075,.070,ink);
}
