/* Saltline motor works • Original procedural vehicle sculpture. No remote assets. */
import * as THREE from './vendor/three.module.js';

export const CAR_TYPES = [
  {id:'gt',name:'Marée GT',category:'Sport coupé',color:'#b74e31',maxSpeed:244,accel:7.4,handling:1.03,description:'A long-bonnet grand tourer with quick turn-in and a planted rear.'},
  {id:'apex',name:'Vela R',category:'Supercar',color:'#e6a72d',maxSpeed:302,accel:9.1,handling:1.12,description:'A low, mid-engine wedge. The sharpest car on the coast.'},
  {id:'sedan',name:'Linea S',category:'Sport sedan',color:'#537d8d',maxSpeed:216,accel:5.8,handling:0.98,description:'A balanced four-door built for smooth, unhurried miles.'},
  {id:'suv',name:'Alta Trail',category:'Touring SUV',color:'#718059',maxSpeed:183,accel:4.4,handling:0.88,description:'Upright glass, a taller stance and easy, predictable steering.'},
];
// z profiles run from the front bumper (-1) to tail (+1).
const DATA={
  gt:{w:1.91,l:4.62,h:1.27,r:.345,wb:2.69,front:-1.39,rear:1.30,base:.18,belt:.79,roof:1.27,glassF:-.63,roofF:-.04,roofR:.51,glassR:1.21,tip:.52,tail:.70,track:.025},
  apex:{w:2.00,l:4.54,h:1.15,r:.345,wb:2.68,front:-1.30,rear:1.38,base:.14,belt:.69,roof:1.15,glassF:-1.05,roofF:-.41,roofR:.20,glassR:.80,tip:.36,tail:.67,track:.024},
  sedan:{w:1.83,l:4.64,h:1.46,r:.325,wb:2.77,front:-1.37,rear:1.40,base:.20,belt:.86,roof:1.46,glassF:-.91,roofF:-.40,roofR:.64,glassR:1.37,tip:.65,tail:.81,track:.031},
  suv:{w:1.94,l:4.58,h:1.77,r:.385,wb:2.76,front:-1.33,rear:1.43,base:.28,belt:1.02,roof:1.74,glassF:-.99,roofF:-.58,roofR:1.48,glassR:1.79,tip:.83,tail:1.04,track:.038},
  van:{w:1.96,l:4.87,h:2.17,r:.353,wb:2.92,front:-1.48,rear:1.44,base:.24,belt:1.07,roof:2.10,glassF:-1.62,roofF:-1.13,roofR:1.90,glassR:2.06,tip:.82,tail:1.04,track:.04}
};
const C = new Map(), M=new Map(), G=new Map();
const color = (v)=>{if(Array.isArray(v))return v;if(!C.has(v)){let c=new THREE.Color(v);C.set(v,[c.r,c.g,c.b]);}return C.get(v);};
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,x)=>a.map(v=>v*x);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], unit=(a)=>mul(a,1/(Math.hypot(...a)||1));
const mix=(a,b,t)=>a+(b-a)*t, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
class Batch{
 constructor(){this.p=[];this.c=[];this.i=[];}
 v(p,c){let n=this.p.length/3;this.p.push(...p);this.c.push(...color(c));return n;}
 tri(a,b,c,col,n){let v=this.v(a,col);this.v(b,col);this.v(c,col);if(n&&dot(cross(sub(b,a),sub(c,a)),n)<0)this.i.push(v,v+2,v+1);else this.i.push(v,v+1,v+2);}
 q(a,b,c,d,col,n){let v=this.v(a,col);this.v(b,col);this.v(c,col);this.v(d,col);this.face(v,v+1,v+2,v+3,a,b,c,d,n);}
 face(i,j,k,l,a,b,c,d,n){let normal=cross(sub(b,a),sub(c,a));if(Math.hypot(...normal)<1e-12)normal=cross(sub(c,a),sub(d,a));if(n&&dot(normal,n)<0)this.i.push(i,l,k,i,k,j);else this.i.push(i,j,k,i,k,l);}
 patch(nx,ny,point,n,col){let base=this.p.length/3, P=[];for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){let u=i/nx,v=j/ny,p=point(u,v);P.push(p);this.v(p,typeof col==='function'?col(u,v):col);}for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){let a=j*(nx+1)+i,b=a+1,c=b+nx+1,d=a+nx+1;this.face(base+a,base+b,base+c,base+d,P[a],P[b],P[c],P[d],typeof n==='function'?n((i+.5)/nx,(j+.5)/ny):n);}}
 box(x,y,z,w,h,l,c){let a=[x-w/2,y-h/2,z-l/2],b=[x+w/2,y+h/2,z+l/2];for(let k=0;k<3;k++)for(let s=0;s<2;s++){let q=[],n=[0,0,0];n[k]=s*2-1;for(let [u,v] of [[0,0],[1,0],[1,1],[0,1]]){let p=[];p[k]=s?b[k]:a[k];p[(k+1)%3]=u?b[(k+1)%3]:a[(k+1)%3];p[(k+2)%3]=v?b[(k+2)%3]:a[(k+2)%3];q.push(p);}this.q(...q,c,n);}}
 tube(a,b,r,c,segments=7,r2=r){let t=unit(sub(b,a)),u=unit(cross(t,Math.abs(t[1])>.8?[1,0,0]:[0,1,0])),v=cross(t,u);let ring=(i)=>add(mul(u,Math.cos(i*2*Math.PI/segments)),mul(v,Math.sin(i*2*Math.PI/segments)));for(let i=0;i<segments;i++){let m=ring(i),n=ring(i+1),p=add(a,mul(m,r)),q=add(a,mul(n,r)),r3=add(b,mul(n,r2)),s=add(b,mul(m,r2));this.q(p,q,r3,s,c,m);}}
 append(other,offset=[0,0,0],mirror=1){let b=this.p.length/3;for(let i=0;i<other.p.length;i+=3)this.p.push(other.p[i]*mirror+offset[0],other.p[i+1]+offset[1],other.p[i+2]+offset[2]);this.c.push(...other.c);for(let i=0;i<other.i.length;i+=3){let [a,c,d]=other.i.slice(i,i+3);this.i.push(b+a,b+(mirror>0?c:d),b+(mirror>0?d:c));}}
 geo(){let g=new THREE.BufferGeometry();g.setIndex(this.i);g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));g.computeVertexNormals();g.computeBoundingSphere();g.computeBoundingBox();return g;}
}
function material(k,tint='#ffffff'){
 let key=k+':'+tint;if(M.has(key))return M.get(key);
 let m=k==='light'||k==='brake'||k==='tail'?new THREE.MeshBasicMaterial({vertexColors:true,color:k==='brake'?'#ffffff':k==='tail'?'#b99482':'#ffffff',toneMapped:false}):
 new THREE.MeshStandardMaterial({color:tint,vertexColors:true,metalness:k==='paint'?.37:k==='glass'?.18:.13,roughness:k==='paint'?.32:k==='glass'?.16:.59});
 M.set(key,m);return m;
}
function mesh(g,m,n){let o=new THREE.Mesh(g,m);o.name=n;return o;}
const INK='#17222a',RUBBER='#22292a',SEAM='#3a4140',CHROME='#a0aeb1',ALLOY='#7d898e',DARKGLASS='#193140';
function profile(d,z){
 let f=Math.abs(z/(d.l*.5)),t=Math.pow(f,3.5), front=z<0;
 let shoulder=d.belt+(front?d.tip-d.belt:d.tail-d.belt)*Math.pow(f,3.4);
 let swell=.019*Math.exp(-Math.pow((z-d.front)/.50,2))+.021*Math.exp(-Math.pow((z-d.rear)/.50,2));
 let width=d.w*.5*(1-(front?.17:.13)*t)+swell;
 let z1=Math.min(Math.abs(z-d.front),Math.abs(z-d.rear)),rr=d.r+.068;
 let arch=z1<rr?d.r+Math.sqrt(rr*rr-z1*z1):d.base;
 return {w:width,s:Math.max(shoulder,arch+.033),b:Math.max(arch,d.base)};
}
function wheelBatch(rad,lod,klass){
 let out=new Batch(), n=lod?12:24,th=rad*.67,ri=rad*.70,ox=th/2+.003;
 // Rounded tread and two rubber sidewalls; axle runs in x.
 const rings=[[-th/2+.015,ri],[-th/2,rad*.87],[-th*.30,rad],[th*.30,rad],[th/2,rad*.87],[th/2-.004,ri]];
 function section(x,r,t){return [x,Math.sin(t)*r,Math.cos(t)*r];}
 for(let k=0;k<rings.length-1;k++){let [x1,r1]=rings[k],[x2,r2]=rings[k+1];out.patch(n,1,(u,v)=>section(mix(x1,x2,v),mix(r1,r2,v),u*2*Math.PI),(u)=>[k<2?-0.5:k>2?.5:0,Math.sin(u*2*Math.PI),Math.cos(u*2*Math.PI)],k===2?'#222726':'#2d3232');}
 const disk=(r,x,c)=>{for(let k=0;k<n;k++){let a=k*2*Math.PI/n,b=(k+1)*2*Math.PI/n;out.tri([x,0,0],section(x,r,a),section(x,r,b),c,[1,0,0]);}};
 const band=(r1,r2,x,c)=>{for(let i=0;i<n;i++){let a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n;out.q(section(x,r1,a),section(x,r2,a),section(x,r2,b),section(x,r1,b),c,[1,0,0]);}};
 disk(ri*.99,ox-.017, '#313c41'); if(!lod){disk(ri*.77,ox-.013,'#677176');band(ri*.65,ri*.69,ox-.012,'#828a89');out.box(ox-.01,.005,ri*.54,.012,ri*.60,ri*.29,klass==='apex'||klass==='gt'?'#a33e2a':'#434b50');}
 band(ri*.89,ri,ox,'#9aa9ad');let spokes=klass==='apex'?5:klass==='suv'?6:klass==='van'?6:7;
 for(let k=0;k<spokes;k++){let a=2*Math.PI*k/spokes;let angle=klass==='apex'?.20:.09;
 out.q(section(ox+.004,ri*.18,a-.22),section(ox+.004,ri*.18,a+.20),section(ox,ri*.90,a+.12+angle),section(ox,ri*.90,a-.055+angle),klass==='apex'?'#717e85':'#a3acb0',[1,0,0]);if(!lod&&klass!=='van')out.q(section(ox+.002,ri*.37,a+.04),section(ox+.002,ri*.48,a+.03),section(ox,ri*.90,a-.12),section(ox,ri*.90,a-.18),'#89959b',[1,0,0]);}
 disk(ri*.217,ox+.006,'#5f6e74');disk(ri*.101,ox+.008,'#adb7b8');
 return out;
}
function make(id,lod){
 const d=DATA[id], P=new Batch(), D=new Batch(), B=new Batch(), L=new Batch(), T=new Batch(), bodyCol='#ffffff',w=d.w*.5,half=d.l*.5;
 // Profile samples explicitly include arch springline transitions: creates real open wheel wells.
 let samples=[];for(let i=0;i<=(lod?22:40);i++)samples.push(-half+d.l*i/(lod?22:40));
 for(let wz of [d.front,d.rear]){let rr=d.r+.068;samples.push(wz-rr-.010,wz+rr+.010);for(let i=0;i<=(lod?8:16);i++)samples.push(wz-rr*Math.cos(i*Math.PI/(lod?8:16)));}
 samples=[...new Set(samples.map(z=>Math.round(clamp(z,-half,half)*1e5)/1e5))].sort((a,b)=>a-b);
 function fixedRing(z){
  let {w:a,s,b}=profile(d,z);let gap=s-b, bottom=b+.025;
  return [[0,d.base+.013,z],[a*.69,d.base+.013,z],[a*.84,b,z],[a*.958,bottom,z],[a*.993,b+gap*.43,z],[a,s-.017,z],[a*.964,s+.021,z],[a*.79,s+.047,z],[a*.55,s+.071,z],[0,s+.084,z]];
 }
 for(let side of [-1,1]){
  // Vertex sharing along length, but separate crease boundaries across the body for coach-built highlights.
  for(let seg=0;seg<9;seg++){let rows=samples.map(z=>fixedRing(z));const k=seg;
   P.patch(rows.length-1,1,(u,v)=>{let p=rows[Math.round(u*(rows.length-1))][k+Math.round(v)];return [side*p[0],p[1],p[2]];},seg<2?[0,-1,0]:(seg>=6?[side*.22,1,0]:[side,0,0]),seg<2?'#b1ab9f':seg===2?'#c0c5c3':bodyCol);
  }
 }
 // End caps remain bevelled at nose and tail.
 for(let face of [-1,1]){let z=face*half,ring=fixedRing(z),c=[0,(d.base+profile(d,z).s)/2,z];for(let s of [-1,1])for(let i=0;i<ring.length-1;i++){let p=ring[i],q=ring[i+1];P.tri(c,[s*p[0],p[1],z],[s*q[0],q[1],z],bodyCol,[0,0,face]);}}
 // Glasshouse: continuous roofs and flush, curved windscreens.
 const isTall=id==='suv'||id==='van', bw=w*(isTall?.91:.87),rw=bw*(id==='apex'?.71:isTall?.90:.80),yb=d.belt+.08;
 const rr=d.roof+.02, F=d.glassF,A=d.roofF,R=d.roofR,E=d.glassR;
 const glassColor=(u,v)=>{let bottom=color('#142835'),top=color(isTall?'#486476':'#4b687a'),t=.25+.64*v+.07*Math.cos(u*3.6);return [0,1,2].map(i=>mix(bottom[i],top[i],t));};
 function wind(x,t,front){let z=mix(front?F:E,front?A:R,t),a=mix(bw*.965,rw,t),y=mix(yb+.01,rr-.028,t);return [x*a,y+.024*(1-x*x),z+(front?-1:1)*(.047*(1-x*x))];}
 for(let front of [true,false]){
  B.patch(lod?4:8,2,(u,v)=>wind(u*2-1,v,front),[0,.6,front?-1:1],glassColor);
  for(let s of [-1,1]){let a=wind(s,0,front),b=wind(s,1,front);P.tube(a,b,isTall?.055:.044,bodyCol,6);}
 }
 // Roof centre & side cant rails.
 P.patch(8,3,(u,v)=>{let x=u*2-1;return [x*rw,mix(rr-.024,rr+.025,1-x*x)+.013*Math.sin(v*Math.PI),mix(A,R,v)];},[0,1,0],bodyCol);
 for(let s of [-1,1]){
  let sidePoint=(u,v)=>{let a=mix(F,A,v),b=mix(E,R,v);return [s*(mix(bw,rw,v)+.009*Math.sin(u*Math.PI)),mix(yb,rr-.029,v),mix(a,b,u)];};
  B.patch(4,2,sidePoint,[s,0,0],(u,v)=>glassColor(1-u,.66*v));
  let sideRail=(u,v)=>sidePoint(u,v);
  P.tube(sideRail(0,1),sideRail(1,1),.028,bodyCol,6);
  D.tube(sideRail(0,.03),sideRail(1,.03),.018,CHROME,5);
  if(id!=='apex'){let b=id==='gt'?.74:.48;D.tube(sideRail(b,0),sideRail(b,1),id==='suv'?.045:.032,INK,5);}
  if(isTall)D.tube(sideRail(.78,0),sideRail(.80,1),.041,INK,5);
  if(id==='van'){let a=sidePoint(.49,.10),b=sidePoint(.99,.10),c=sidePoint(.99,.91),e=sidePoint(.49,.91);for(let p of [a,b,c,e])p[0]+=.016*s;P.q(a,b,c,e,bodyCol,[s,0,0]);}
  let mz=F+.14, my=yb+.025, mx=bw-.025;
  D.tube([s*mx,my,mz],[s*(w+.058),my+.075,mz-.05],.024,INK,5);
  P.box(s*(w+.091),my+.075,mz-.076,.15,.096,.16,bodyCol);
  B.box(s*(w+.091),my+.074,mz+.002,.115,.067,.016,'#8299a4');
  // Flush handles, door shut lines & sculpted rocker panel.
  let rz1=d.front+d.r+.08,rz2=d.rear-d.r-.08;
  D.tube([s*w*.956,d.base+.068,rz1],[s*w*.956,d.base+.068,rz2],isTall?.045:.032,INK,5);
  if(!lod)for(let z of (id==='gt'||id==='apex'?[R+.02]:[.00,1.02])){
   let p=profile(d,z);D.box(s*(p.w+.003),p.s-.075,z,.014,.029,.139, id==='apex'?INK:CHROME);if(id!=='apex')D.tube([s*(p.w+.001),p.s-.086,z+.116],[s*(p.w*.977),mix(p.b,p.s,.34),z+.14],.0065,SEAM,4);
  }
  if(id==='apex'){let aa=profile(d,.80).w;D.q([s*(aa+.003),.41,.42],[s*(aa+.006),.57,.99],[s*(aa+.025),.75,1.07],[s*(aa+.026),.67,.76],INK,[s,0,0]);}
  if(isTall && id!=='van'){D.tube([s*rw*.78,rr+.046,A+.02],[s*rw*.78,rr+.046,R-.07],.022,ALLOY,6);for(let z of [A+.12,R-.18])D.box(s*rw*.78,rr+.026,z,.039,.077,.062,INK);}
 }
 // Front fascia, intakes, headlamps, diffuser, lit signature and plate.
 const zF=-half-.006,zR=half+.006,f=profile(d,-half),r=profile(d,half);
 D.box(0,d.base+.045,zF+.045,f.w*1.77,.09,.16,INK);
 D.box(0,mix(d.base,f.s,.44),zF,f.w*(isTall?1.16:.98),(f.s-d.base)*(isTall?.51:.33),.025,INK);
 for(let i=-1;i<=1;i++)D.box(0,mix(d.base,f.s,.44)+i*(isTall?.046:.025),zF-.021,f.w*(isTall?1.10:.85),.007,.012,ALLOY);
 for(let s of [-1,1]){
  let a=f.w*(isTall?.63:.54), b=f.w*.91, y=f.s-.018;
  D.box(s*mix(a,b,.5),y-.018,zF,.035+(b-a),isTall?.098:.067,.037,INK);
  L.q([s*a,y-.014,zF-.028],[s*b,y-.002,zF-.028],[s*b,y+(isTall?.048:.033),zF-.026],[s*a,y+.015,zF-.026],'#d7eeef',[0,0,-1]);
  if(!lod){L.box(s*b,y-.008,zF-.026,.024,.057,.009,'#fff0ca');D.box(s*f.w*.74,mix(d.base,f.s,.36),zF,.17,.05,.034,INK);}
 }
 D.box(0,d.base+.045,zR-.036,r.w*1.72,.100,.14,INK);
 let tailY=r.s-.009,full=id==='gt'||id==='apex';
 if(full){D.box(0,tailY,zR+.003,r.w*1.65,.072,.020,INK);T.box(0,tailY+.008,zR+.016,r.w*1.48,.020,.013,'#f1543a');}
 for(let s of [-1,1]){let cx=r.w*(full?.81:.68);
  for(let line=0;line<(id==='apex'?1:2);line++){let yy=tailY+.010-line*.034;T.box(s*cx,yy,zR+.019,full?.136:r.w*.37,id==='apex'?.035:.024,.018,'#ff4b37');}
  if(id!=='van'){D.box(s*r.w*.64,d.base+.093,zR-.015,id==='gt'?.164:.13,.081,.09,ALLOY);D.box(s*r.w*.64,d.base+.093,zR+.031,id==='gt'?.129:.094,.045,.012,INK);}
 }
 // Neutral coastal plates with tiny abstract registration stripes.
 D.box(0,mix(d.base,r.s,.49),zR+.011,.37,.109,.022,'#d6d4b8');
 if(!lod)for(let j=0;j<5;j++)D.box((j-2)*.035,mix(d.base,r.s,.49),zR+.026,.012+(j%2)*.005,.031,.008,'#455663');
 // Vela's open deck vents & integrated ducktail; grand-tourer spoiler lip.
 if(id==='apex'||id==='gt'){
  let z=half-.13,y=profile(d,z).s+.083;P.box(0,y+.01,z,w*1.50,.047,.14,bodyCol);
  if(id==='apex')for(let j=0;j<(lod?3:6);j++){let zz=E+.16+j*.14;D.box(0,profile(d,zz).s+.089,zz,w*.76,.012,.057,INK);}
 }
 const tyre=wheelBatch(d.r,lod,id),track=w-d.r*.335-d.track;
 const locs=[[-track,d.r,d.front],[track,d.r,d.front],[-track,d.r,d.rear],[track,d.r,d.rear]];
 if(lod)for(let [x,y,z] of locs)D.append(tyre,[x,y,z],Math.sign(x));
 // Distant traffic shares one wheel/trim/glass/detail draw; keep the tail lamps separate
 // so the traffic manager can independently signal braking, without cloning materials.
 if(lod){D.append(B);D.append(L);}
 let result={paint:P.geo(),glass:lod?null:B.geo(),trim:D.geo(),bulbs:lod?null:L.geo(),tails:T.geo(),locs};
 if(!lod){result.wheel=tyre.geo();let left=new Batch();left.append(tyre,[0,0,0],-1);result.wheelL=left.geo();}
 return result;
}
// At 125 m a ~2 m car is about 15 display pixels wide at landscape 1080p.
// Preserve the existing five silhouettes, paints and original brake lamps,
// but don't draw individual grille bars or wheel spokes at sub-pixel scale.
// All geometry is generated locally once per type; no model/texture requests.
const trafficLods=new WeakMap();
function distantTrafficGeometry(id){
 const d=DATA[id],P=new Batch(),D=new Batch(),w=d.w/2,h=d.l/2,tall=id==='suv'||id==='van';
 const slices=[-h,-.82*h,d.front-d.r*.9,d.front,d.front+d.r*.9,d.glassF,
   0,d.glassR,d.rear-d.r*.9,d.rear,d.rear+d.r*.9,.87*h,h].sort((a,b)=>a-b);
 // A bevelled six-edge side profile follows the same fender and shoulder curves as the main model.
 const ring=(z,s)=>{
  const q=profile(d,z),a=q.w,over=Math.min(Math.abs(z-d.front),Math.abs(z-d.rear));
  // A modest wheel arch gives a dark arch seam while avoiding a hollow side at distance.
  const base=Math.max(d.base,over<d.r?d.r+Math.sqrt(Math.max(0,d.r*d.r-over*over))*.77:d.base);
  return [[0,d.base,z],[s*a*.82,d.base,z],[s*a*.963,base,z],[s*a,q.s,z],[s*a*.89,q.s+.05,z],[0,q.s+.084,z]];
 };
 for(const side of [-1,1]){
  const rows=slices.map(z=>ring(z,side));
  for(let j=1;j<rows.length;j++)for(let k=0;k<5;k++){
   const a=rows[j-1],b=rows[j];P.q(a[k],b[k],b[k+1],a[k+1],k<2?'#bebbb0':'#ffffff',k===0?[0,-1,0]:k>=3?[side*.25,1,0]:[side,0,0]);
  }
  for(const [z,i] of [[-h,0],[h,rows.length-1]]){const a=rows[i];for(let k=0;k<5;k++)P.tri([0,(d.base+a[3][1])*.5,z],a[k],a[k+1],'#ffffff',[0,0,Math.sign(z)]);}
 }
 const bottom=d.belt+.09,top=d.roof+.02,bw=w*(tall?.91:.87),rw=bw*(id==='apex'?.71:tall?.90:.80);
 const xf=d.glassF,xr=d.glassR,uf=d.roofF,ur=d.roofR;
 const lowF=[[-bw,bottom,xf],[bw,bottom,xf]],lowR=[[-bw,bottom,xr],[bw,bottom,xr]];
 const upF=[[-rw,top,uf],[rw,top,uf]],upR=[[-rw,top,ur],[rw,top,ur]];
 D.q(lowF[0],lowF[1],upF[1],upF[0],'#425965',[0,.6,-1]);D.q(lowR[0],lowR[1],upR[1],upR[0],'#465f6d',[0,.6,1]);
 P.q(upF[0],upF[1],upR[1],upR[0],'#ffffff',[0,1,0]);
 for(let i=0;i<2;i++){
  const side=i*2-1,n=[side,0,0],inter=(front,rear,t)=>[mix(front[0],rear[0],t),mix(front[1],rear[1],t),mix(front[2],rear[2],t)];
  for(const [a,b,col] of [[0,.065,'paint'],[.065,.48,'glass'],[.48,.515,'trim'],[.515,.92,id==='van'?'paint':'glass'],[.92,1,'paint']]){
   const batch=col==='paint'?P:D;batch.q(inter(lowF[i],lowR[i],a),inter(lowF[i],lowR[i],b),inter(upF[i],upR[i],b),inter(upF[i],upR[i],a),col==='paint'?'#ffffff':col==='trim'?INK:'#324b58',n);
  }
  // Preserve the real mirror span. Interior mirror-face detail would be <1 pixel even when returning to near LOD.
  const mz=xf+.064,my=bottom+.09;
  P.box(side*(w+.091),my,mz,.15,.085,.147,'#ffffff');
  for(const z of [d.front,d.rear]){
   const x=w-d.r*.335-d.track,axial=d.r*.335,outer=side*(x+axial),inner=side*(x-axial),r=d.r,cy=r,steps=8;
   const pt=(x,r,k)=>[x,cy+r*Math.sin(2*Math.PI*k/steps),z+r*Math.cos(2*Math.PI*k/steps)];
   for(let j=0;j<steps;j++){
    D.q(pt(inner,r,j),pt(outer,r,j),pt(outer,r,j+1),pt(inner,r,j+1),'#252b2c',[0,Math.sin(2*Math.PI*(j+.5)/steps),Math.cos(2*Math.PI*(j+.5)/steps)]);
    D.q(pt(outer,r,j),pt(outer,r,j+1),pt(outer,r*.60,j+1),pt(outer,r*.60,j),'#292e30',n);
    D.tri([outer,cy,z],pt(outer,r*.60,j),pt(outer,r*.60,j+1),'#788389',n);
   }
  }
  const q=profile(d,-h),y=q.s-.005,a=q.w*(tall?.63:.54),b=q.w*.91;
  D.q([side*a,y-.018,-h-.025],[side*b,y-.004,-h-.025],[side*b,y+.035,-h-.025],[side*a,y+.017,-h-.025],'#d7eeef',[0,0,-1]);
 }
 const fascia=profile(d,-h),yy=mix(d.base,fascia.s,.45);
 D.q([-w*.50,yy-.07,-h-.012],[w*.50,yy-.07,-h-.012],[w*.50,yy+.07,-h-.012],[-w*.50,yy+.07,-h-.012],INK,[0,0,-1]);
 // Preserve the rear bright registration and dark lower bumper: both remain visible at subcompact screen sizes.
 const aft=profile(d,h),backY=mix(d.base,aft.s,.49),backZ=h+.029;
 D.q([-.185,backY-.0545,backZ],[.185,backY-.0545,backZ],[.185,backY+.0545,backZ],[-.185,backY+.0545,backZ],'#d6d4b8',[0,0,1]);
 D.q([-aft.w*.86,d.base-.005,h+.009],[aft.w*.86,d.base-.005,h+.009],[aft.w*.86,d.base+.095,h+.009],[-aft.w*.86,d.base+.095,h+.009],INK,[0,0,1]);
 return {paint:P.geo(),trim:D.geo()};
}
// Hysteresis prevents geometry churn around the boundary. The exact same mesh,
// material and tail-lamp objects survive every transition, including active braking.
export function setTrafficVisualDistance(car,metres){
 const state=trafficLods.get(car);if(!state||!Number.isFinite(metres))return false;
 const far=state.far?metres>95:metres>=125;
 if(far===state.far)return false;
 const key=state.id+'F';if(far&&!G.has(key))G.set(key,distantTrafficGeometry(state.id));
 const geom=far?G.get(key):state.near;
 state.paint.geometry=geom.paint;state.trim.geometry=geom.trim;state.far=far;
 return true;
}

export function createCar(typeId='gt',tint,opts={}){
 const id=DATA[typeId]?typeId:'gt',traffic=!!opts?.traffic,key=id+(traffic?'L':'H');if(!G.has(key))G.set(key,make(id,traffic));let spec=G.get(key),o=new THREE.Group();
 const preset=CAR_TYPES.find(x=>x.id===id),paint=tint??preset?.color??'#c8c8ba';
 o.name=preset?.name??'Coastal delivery van';o.userData.typeId=id;o.userData.wheels=[];
 o.userData.width=DATA[id].w;o.userData.length=DATA[id].l;o.userData.height=DATA[id].h;
 for(let [k,m] of [['paint',material('paint',paint)],['glass',material('glass')],['trim',material('trim')],['bulbs',material('light')],['tails',material('tail')]]){if(!spec[k])continue;let item=mesh(spec[k],m,k);item.castShadow=k==='paint'||(!traffic&&k==='trim');item.receiveShadow=k==='paint';o.add(item);if(k==='tails')o.userData.tailLights=item;}
 if(traffic)trafficLods.set(o,{id,near:spec,paint:o.getObjectByName('paint'),trim:o.getObjectByName('trim'),far:false});
 if(!traffic)for(let [x,y,z] of spec.locs){let w=mesh(x<0?spec.wheelL:spec.wheel,material('trim'),'alloy wheel');let pivot=new THREE.Group();pivot.position.set(x,y,z);pivot.add(w);o.add(pivot);o.userData.wheels.push(w);}
 return o;
}
export function updateCarVisual(o,{speed=0,steer=0,wheelSteer,dt=0,brake=false}={}){
 let wheels=o.userData.wheels||[],d=DATA[o.userData.typeId]||DATA.gt;for(let i=0;i<wheels.length;i++){let w=wheels[i];w.rotation.x=(w.rotation.x-speed*dt/d.r)%(2*Math.PI);if(i<2)w.parent.rotation.y=Number.isFinite(wheelSteer)?-Math.max(-.55,Math.min(.55,wheelSteer)):-steer*.36;}
 if(o.userData.tailLights)o.userData.tailLights.material=material(brake?'brake':'tail');
}
// Camera-local: anchor to camera at (0,0,0) with its normal Three.js −Z forward.
// Full windshield remains transparent; dashboard & instrument panel occupy bottom ~25%.
export function createCockpit(typeId='gt'){
 const isTall=typeId==='suv'||typeId==='van',g=new THREE.Group(),b=new Batch(),a=new Batch(),gl=new Batch(),wheel=new Batch(),wr=isTall?.128:.116;
 g.name='Cabin / '+typeId;
 b.q([-.77,-.29,-.63],[.79,-.29,-.63],[.75,-.24,-.93],[-.70,-.24,-.93],isTall?'#454846':'#323d40',[0,1,0]);
 b.q([-.77,-.29,-.63],[.79,-.29,-.63],[.70,-.55,-.55],[-.69,-.55,-.55],'#202d32',[0,.3,1]);
 for(let sign of [-1,1]){let x=sign*.70;b.tube([x,-.31,-.67],[x*1.50,.47,-.65],.025,'#414b4d',7);}
 a.box(.43,-.266,-.635,.32,.015,.010,'#859898');
 b.box(.33,-.266,-.657,.22,.076,.012,'#19292f');gl.box(.33,-.265,-.647,.20,.056,.005,'#425e69');
 for(let i=0;i<7;i++)a.box(.252+i*.022,-.263+.005*Math.cos(i),-.642,.013,.003,.004,'#acb7b2');
 // Mirror fixed to a slim windshield header, not a floating screen object.
 b.tube([-.85,.39,-.74],[.85,.39,-.74],.021,'#252d30',6);b.tube([.09,.39,-.74],[.1,.32,-.70],.011,'#283236',6);
 b.box(.10,.30,-.70,.15,.044,.019,'#1e292d');gl.box(.10,.30,-.686,.134,.031,.006,'#70888e');
 // Fallback dashboard uses the same calibrated instrument aperture and live wheel pivot.
 b.box(0,-.182,-.891,.326,.158,.025,'#192326');
 const mount=new THREE.Group();mount.name='coastlineInstrumentMount';mount.position.set(0,-.182,-.87);g.add(mount);
 const pivot=new THREE.Group();pivot.name='coastlineSteeringPivot';pivot.position.set(0,-.355,-.54);g.add(pivot);
 for(let i=0;i<32;i++){let p=i*2*Math.PI/32,q=(i+1)*2*Math.PI/32;wheel.tube([wr*Math.cos(p),wr*Math.sin(p),0],[wr*Math.cos(q),wr*Math.sin(q),0],.009,'#283236',5);}
 for(let ang of [0,Math.PI,1.5*Math.PI])wheel.tube([0,0,0],[(wr-.008)*Math.cos(ang),(wr-.008)*Math.sin(ang),0],.009,'#606d70',5);
 wheel.box(0,0,0,.092,.046,.018,'#263438');wheel.box(0,0,.01,.024,.005,.003,'#a0b5b7');
 const rim=mesh(wheel.geo(),material('trim'),'cockpit steering');rim.frustumCulled=false;pivot.add(rim);
 for(let [q,k] of [[b,'trim'],[a,'trim'],[gl,'glass']]){let m=mesh(q.geo(),material(k),'cockpit');m.frustumCulled=false;g.add(m);}
 return g;
}
