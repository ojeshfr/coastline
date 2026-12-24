/* Coastal road environment. Original geometry and local CC0 photographic
   surface maps. No GIS tiles, runtime CDN hosts or external fetches.
   Metres, Y up, -Z ahead. See assets/environment/ATTRIBUTION.txt. */
import { VergeDetail } from './verge-detail.js';
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { roadX, roadY, roadSlope, roadGrade } from './road.js';
const L=192, WATER=-11.6, PI=Math.PI, TAU=2*PI, clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), mix=(a,b,t)=>a+(b-a)*t;
const sm=(a,b,v)=>{let t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)};
function h2(i,j=0,k=0){let n=Math.imul(i,1597334677)^Math.imul(j,3812015801)^Math.imul(k+131,2798796415);n=Math.imul(n^(n>>>16),2246822507);n=Math.imul(n^(n>>>13),3266489909);return ((n^(n>>>16))>>>0)/4294967296;}
function rng(k,n=0){let i=0;return ()=>h2(k,++i,n);}
function noise(x,z,k=1){const i=Math.floor(x),j=Math.floor(z);let a=x-i,b=z-j;a=a*a*(3-2*a);b=b*b*(3-2*b);return mix(mix(h2(i,j,k),h2(i+1,j,k),a),mix(h2(i,j+1,k),h2(i+1,j+1,k),a),b);}
function fb(x,z,k){return .57*noise(x,z,k)+.27*noise(x*2.16+4,z*2.16-7,k+1)+.115*noise(x*4.37,z*4.37,k+2)+.045*noise(x*9.1,z*9.1,k+3);}
const tint=(hex)=>{const c=new THREE.Color(hex);return [c.r,c.g,c.b];};
const mult=(a,x)=>[a[0]*x,a[1]*x,a[2]*x]; const blend=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
const sc={sage:tint(0x88916a),olive:tint(0x657549),straw:tint(0xb2a46b),moss:tint(0x576846),sand:tint(0xc3aa89),shale:tint(0x766e63),stone:tint(0xa99a82),soil:tint(0xa39070),gravel:tint(0x938d80),hill:tint(0x636e55),steel:tint(0xa3a8a6),post:tint(0x8c8980),white:tint(0xe6dfc7),amber:tint(0xe28a34),dark:tint(0x455247),pine:tint(0x3d5146)};
function makeCanvas(w,h){if(typeof document!=='undefined'&&document.createElement){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;}if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h);return null;}
function tex(canvas,repeat=false){if(!canvas)return null;const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;if(repeat)t.wrapT=t.wrapS=THREE.RepeatWrapping;t.anisotropy=4;return t;}
function asphalt(source=null){const w=512,h=1024,c=makeCanvas(w,h);if(!c)return null;const g=c.getContext('2d');if(!g)return null;const im=g.createImageData(w,h),d=im.data,r=rng(37), bands=new Float32Array(w);
 // Tile the decoded, local asphalt map into the very same road atlas used
 // by both quality modes. Existing permanent/dashed lane paint stays precise.
 let detail=null;if(source){try{for(let i=0;i<4;i++)for(let j=0;j<12;j++)g.drawImage(source,i*w/4,j*h/12,w/4,h/12);detail=g.getImageData(0,0,w,h).data;}catch{/* procedural fallback */}}
for(let x=0;x<w;x++){let u=x/w,o=(u-.5)*15;let rut=0;for(const v of [-5.25,-1.75,1.75,5.25])for(const off of [-.78,.78])rut+=Math.exp(-((o-v-off)**2)/.17);bands[x]= -4.0*rut+1.4*Math.sin(x*.12)+1.1*Math.cos(x*.27);}
for(let y=0,i=0;y<h;y++){for(let x=0;x<w;x++,i+=4){let grit=r(),v=77+bands[x]+(grit-.5)*18+(r()-.5)*7+2*Math.sin(x/23+Math.sin(y/56))+(grit>.982?11:0);if(detail){const base=(detail[i]*.25+detail[i+1]*.55+detail[i+2]*.20),dv=(v-77)*.73;v=mix(77,base,.87)+dv;}d[i]=v*.97;d[i+1]=v;d[i+2]=v+.7;d[i+3]=255;}}g.putImageData(im,0,0);
g.lineCap='round'; // subtle repairs and tar snakes, not perfect drawn lines
for(let j=0;j<15;j++){let x=r()*w,y=r()*h;g.strokeStyle='rgba(42,43,43,'+(.15+r()*.15)+')';g.lineWidth=.35+r();g.beginPath();g.moveTo(x,y);for(let f=0;f<5+r()*7;f++){x+=(r()-.5)*8;y+=r()*9;g.lineTo(x,y);}g.stroke();}
function paint(offset,width,start,len,col){const x=(offset/15+.5)*w,dx=width/15*w;g.fillStyle=col;g.fillRect(x-dx/2,start,dx,len);for(let k=0;k<len*.6;k++){let px=x+(r()-.5)*dx,py=start+r()*len;g.fillStyle='rgba(71,71,65,'+(.15+.4*r())+')';g.fillRect(px,py,.4+r()*1.25,.4+r()*2.2);}}
paint(-7.02,.13,0,h,'#d4d3c5');paint(7.02,.13,0,h,'#d4d3c5');for(const off of [-.13,.13])paint(off,.12,0,h,'#d9b45e');for(const off of [-3.5,3.5])for(let n=0;n<4;n++)paint(off,.115,n*h/4,3*h/48,'#deded2');return tex(c,true);}
function floraAtlas(){const cell=384,cols=4,rows=2,c=makeCanvas(cols*cell,rows*cell);if(!c)return null;const ctx=c.getContext('2d');if(!ctx)return null;
for(let slot=0;slot<8;slot++){ctx.save();ctx.translate((slot%cols)*cell,Math.floor(slot/cols)*cell);ctx.beginPath();ctx.rect(1,1,cell-2,cell-2);ctx.clip();ctx.scale(cell/512,cell/512);const R=rng(397,slot);const ell=(x,y,rx,ry,angle,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,Math.max(.2,rx),Math.max(.2,ry),angle,0,TAU);ctx.fill();};
function twig(ax,ay,bx,by,w,color){ctx.strokeStyle=color;ctx.lineWidth=w;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(ax,ay);ctx.quadraticCurveTo((ax+bx)/2+Math.sin(ax)*w, (ay+by)/2+w/2,bx,by);ctx.stroke();}
function foliageCluster(x,y,w,h,dry,light=1){const cf=dry?[91,99,65]:[63,86,67];for(let i=0;i<46;i++){const u=R()*TAU,rad=Math.sqrt(R()), dx=Math.cos(u)*w*rad,dy=Math.sin(u)*h*rad;let b=light*(.78+(1-dy/h)*.15+(R()-.5)*.24),rr=(.11+R()*.12)*w;let color='rgb('+[(cf[0]*b)|0,(cf[1]*b)|0,(cf[2]*b)|0].join(',')+')';ell(x+dx,y+dy,rr,rr*(.47+R()*.32),-.2+R()*.4,color);}}
if(slot<3){ // Hand-branched windswept Monterey cypress.
let lean=slot===0?-25:slot===1?21:6,tx=251;twig(tx,505,tx+lean,295,16,'#514e3f');twig(tx+lean,310,tx+lean*.6,222,9,'#5b5747');
const crowns=[];for(let b=0;b<19;b++){let u=b/18,baseY=348-100*u,side=b%2?1:-1, extent=(50+R()*120)*(1-.5*u), bx=tx+side*extent+lean, by=clamp(160+55*Math.abs(side*extent)/170-85*u+R()*33,35,270);const knx=tx+lean+side*extent*.38,kny=baseY-20-R()*34;twig(tx+lean*.76,baseY,knx,kny,6+3*(1-u),'#5a5543');twig(knx,kny,bx,by,4,'#514d40');for(let k=0;k<3;k++){let xx=bx+(R()-.5)*51,yy=by-R()*34;twig(bx,by,xx,yy,1.8,'#585440');crowns.push([xx,yy,18+R()*28,14+R()*21,.75+.19*(1-yy/280)+R()*.18]);}}crowns.sort((a,b)=>b[1]-a[1]);for(const [x,y,w,h,m] of crowns)foliageCluster(x,y,w,h,slot===2,m);}
else if(slot===3||slot===4){let top=18+R()*15,cx=250,bot=444;twig(cx,506,cx+6,top+12,10,'#675541');for(let j=0;j<22;j++){const p=1-j/22,cy=top+(bot-top)*p,span=165*Math.pow(p,.78)*(slot===3?1:.82);for(let k=0;k<13;k++){let u=(k-6)/6,xx=cx+u*span+(R()-.5)*9,yy=cy-37+Math.abs(u)*30+R()*16;let size=(9+22*p)*(1-.34*Math.abs(u));if(k%3===0)twig(cx,cy-42,xx,yy,1.4,'#655640');foliageCluster(xx,yy,size*1.13,size*.77,false,.74+.2*(1-p)+.14*R());}}}
else if(slot===5){for(let i=0;i<59;i++){let x=35+R()*436,y=375-140*Math.sin((x-30)/455*PI)+R()*74;twig(250+(R()-.5)*60,506,x,y,2+R()*3,'#6c644b');foliageCluster(x,y,13+R()*24,20+R()*31,true,.83+R()*.35);}}
else{for(let i=0;i<(slot===6?240:130);i++){let x=255+(R()-.5)*360, y=504-(R()*.83+.10)*(150+140*Math.sin(x/512*PI)), xb=255+(x-255)*.58+(R()-.5)*19;const col=slot===6?['#979565','#b3a77a','#86855d','#bda978']:['#677d52','#829262','#778b5e','#8e966a'];ctx.strokeStyle=col[Math.floor(R()*col.length)];ctx.lineWidth=1.2+R()*3.0;ctx.beginPath();ctx.moveTo(xb,508);ctx.quadraticCurveTo(xb+(x-xb)*.3,y+64,x,y);ctx.stroke();if(slot===6&&R()<.29)ell(x,y,1.4,7,0.15,'#c6b587');if(slot===7&&R()<.72){let pc=['#c2a03d','#d7a831','#d8bb64','#b98d27'][Math.floor(R()*4)];for(let f=0;f<4;f++){let a=f*PI/2;ell(x+Math.cos(a)*2,y+Math.sin(a)*2,3.6,2.5,a,pc);}}}}
ctx.restore();}return tex(c);}
class Batch{
constructor(masonry=false){this.p=[];this.c=[];this.u=[];this.i=[];this.stone=masonry?[]:null;}
v(p,c,u=null,stone=null){let i=this.p.length/3;this.p.push(...p);this.c.push(...c);if(u)this.u.push(...u);if(this.stone)this.stone.push(...(stone||[0,0,0]));return i;}
q(a,b,c,d){this.i.push(a,b,d,b,c,d);}
surfaceUV(p,spec){if(!this.stone||!spec)return null;const {plane,scale,tag}=typeof spec==='string'?{plane:spec,scale:2,tag:1}:spec;return plane==='zy'?[p[2]/scale,p[1]/scale,tag]:plane==='xy'?[p[0]/scale,p[1]/scale,tag]:[p[0]/scale,p[2]/scale,tag];}
face(a,b,c,d,col,stonePlane=null){const uv=p=>this.surfaceUV(p,stonePlane);let i=this.v(a,col,null,uv(a));this.v(b,col,null,uv(b));this.v(c,col,null,uv(c));this.v(d,col,null,uv(d));this.q(i,i+1,i+2,i+3);}
tri(a,b,c,col,material=null){const i=this.v(a,col,null,this.surfaceUV(a,material));this.v(b,col,null,this.surfaceUV(b,material));this.v(c,col,null,this.surfaceUV(c,material));this.i.push(i,i+1,i+2);}
mappedFace(points,col,uvs,tag){const i=this.p.length/3;for(let j=0;j<points.length;j++)this.v(points[j],col,null,[...uvs[j],tag]);this.q(i,i+1,i+2,i+3);}
geo(){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));if(this.u.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(this.u,2));if(this.stone)g.setAttribute('coastStoneUv',new THREE.Float32BufferAttribute(this.stone,3));if(this.cliff)g.setAttribute('coastCliffTag',new THREE.Float32BufferAttribute(this.cliff,2));g.setIndex(this.i);g.computeVertexNormals();g.computeBoundingSphere();return g;}}
function box(batch,x,y,z,sx,sy,sz,c,turn=0,masonry=false){const a=Math.cos(turn),b=Math.sin(turn),p=(dx,dy,dz)=>[x+dx*a+dz*b,y+dy,z-dx*b+dz*a],w=sx/2,d=sz/2,h=sy/2;let A=p(-w,-h,-d),B=p(w,-h,-d),C=p(w,h,-d),D=p(-w,h,-d),E=p(-w,-h,d),F=p(w,-h,d),G=p(w,h,d),H=p(-w,h,d);
const faceUV=plane=>masonry===true?plane:masonry===3?{plane,scale:1,tag:3}:masonry===5?{plane,scale:1,tag:5}:null;
batch.face(D,C,G,H,c,masonry===3?faceUV('xz'):null);batch.face(E,F,G,H,mult(c,.94),faceUV('xy'));batch.face(B,A,D,C,mult(c,.93),faceUV('xy'));batch.face(A,E,H,D,mult(c,.88),faceUV('zy'));batch.face(F,B,C,G,mult(c,.91),faceUV('zy'));}
// A hand-paced coastal tour: one modest landmark every few hundred metres.
// The entire influence fades inside its 192m chunk, so terrain never jumps at
// a recycled seam; the driving centreline and lane limits remain untouched.
const SCENIC=['','overlook','','village','','arch','','viaduct','','beacon','','grove','','harbour','','overlook','',''];
const scenicKind=id=>SCENIC[((-id%SCENIC.length)+SCENIC.length)%SCENIC.length];
const scenicWeight=(z,kind,inner=29,outer=66)=>{const id=Math.floor(z/L);return scenicKind(id)===kind?1-sm(inner,outer,Math.abs(z-(id+.5)*L)):0;};
const lookoutWeight=z=>scenicWeight(z,'overlook',22,56);
const bridgeWeight=z=>scenicWeight(z,'viaduct',23,58);
const cliffEdge=z=>10.2+13*noise(z*.009,9,45)+17*Math.pow(noise(z*.0035+7,7,47),3)+14*lookoutWeight(z)+3.0*scenicWeight(z,'harbour',15,45);
const beachWidth=z=>3+13*Math.pow(noise(z*.007,3,92),2);
function ground(o,z){const k=Math.abs(o),rx=roadX(z),g=roadY(z);if(k<7.6)return g-.07;const n=fb((rx+o)*.105,z*.105,22),big=fb(o*.016,z*.014,14),bridge=bridgeWeight(z);
// A real sea-level inlet passes under the viaduct; its floor rises into
// the inland ravine. The sea and offshore rocks are NOT lifted by roadY.
const ravine=y=>mix(y,WATER-2.1+6.8*sm(8,92,Math.max(0,o))+1.8*(big-.5),bridge*(1-sm(19,96,k)));
if(o<0){const e=cliffEdge(z),b=beachWidth(z),look=lookoutWeight(z);let top=g-.21+.72*(n-.45)*sm(8,12,k)+1.1*(big-.48)*sm(8,18,k);
top=mix(top,g-.22,look*(1-sm(20,24,k)));let down=sm(e,e+4.8+3*big,k);let y=mix(top,WATER+1.25+.37*(n-.5),down);y-=sm(e+6,e+7+b,k)*(1.9+.6*n);if(k>e+8+b)y-=.22*(k-(e+8+b));return ravine(y);}
let toe=10.5+8*noise(z*.006,1,73),s=Math.max(0,k-toe);let ridge=Math.min(s*.53,44)*(.52+1.15*big),escarp=sm(0,17,s)*(3+15*Math.pow(noise(z*.011,3,79),2));
// Slowly changing hillside escarpments prevent repeating, uniformly smooth cuts.
const shelves=sm(14,30,k)*(1-sm(70,150,k))*(1.15*Math.sin(s*.185+z*.013)+.66*Math.sin(s*.39+z*.009));
// Near-road cut follows the grade; distant ridge landforms transition
// towards their own broad elevation rather than undulating with the pavement.
let y=g*(1-.74*sm(85,1100,k))-.15+sm(7.75,11,k)*(.20+n*.39)+ridge+escarp+shelves+sm(18,70,k)*(11*big-4)+sm(95,300,k)*(14+66*fb(k*.008,z*.003,31))+sm(360,1220,k)*(38+100*fb(k*.003,z*.002,71));
const village=scenicWeight(z,'village',43,75)*sm(8,12,k)*(1-sm(34,45,k));y=mix(y,g+.92,village);
return ravine(y);}
// Exact elevation-dependent shoreline, recomputed from the analytical terrain.
// Never extrapolate shoreline geometry over the open water of a bridge inlet.
function shorelineOffset(z,surface=null){
 const y=k=>surface?surface(roadX(z)-k,z):ground(-k,z);
 let lo=7.65,hi=cliffEdge(z)+12+beachWidth(z);
 if(y(lo)<=WATER||y(hi)>WATER)return null;
 for(let i=0;i<13;i++){const m=(lo+hi)*.5;if(y(m)>WATER)lo=m;else hi=m;}
 return (lo+hi)*.5;
}
// High desktop road cuts: a credible sheer rock face with staggered beds
// and ledges, not a broad smooth hill. Exact low profile and roadY are retained.
// Longitudinal bed offsets are world-coordinate, continuous and deterministic.
function rightCut(z){
 const toe=Math.max(10.62,10.95+2.65*noise(z*.0061,14,901)+1.8*(noise(z*.041,18,1251)-.5)+.75*Math.sin(z*.084)+.32*Math.sin(z*.171+.7));
 const height=11.0+15.5*noise(z*.0046,21,903)+2.4*Math.sin(z*.009+1.2)+2.5*(noise(z*.037,3,1231)-.5);
 const scenic=1-.96*scenicWeight(z,'village',42,77)-.99*bridgeWeight(z);
 const activity=.42+.58*sm(.17,.74,.64*noise(z*.0034,19,904)+.36*noise(z*.0112,18,910));
 const weight=clamp(activity*scenic,0,1);
 return {toe,height,weight};
}
function terrainHeight(o,z,mobile,cut=null){
 const old=ground(o,z);if(mobile||o<8.4||o>65)return old;
 const m=cut||rightCut(z),t=o-m.toe,w=m.weight*sm(8.4,10.1,o)*(1-sm(8.5,39,t));
 if(w<.001)return old;
 // Successive rock beds rise steeply, with short shelves supporting moss
 // and shrubs. Independent fracture offsets break the face without moving lanes.
 const warp=(.85*Math.sin(z*.060+t*.88)+.61*Math.sin(z*.137-t*.67)+(noise(z*.066,Math.max(0,t)*.42,911)-.5)*1.65)*sm(-.12,.67,t);
 const q=t+warp;
 // Different beds meet in fractured wedges, not four mechanically parallel
 // terraces. Relief is continuous along each cut's asymmetric rock blocks.
 const layers=.29*sm(-.17,.94,q)+.20*sm(1.09,1.87,q)+.31*sm(2.20,3.20,q)+.20*sm(3.63,5.83,q);
 const fracture=(noise(z*.105,Math.max(0,t)*.47,905)-.5)*3.85+
    (noise(z*.21,Math.max(0,t)*.64,906)-.5)*1.55;
 const bed=roadY(z)-.12+.24*sm(8.4,m.toe,o)+m.height*layers+fracture*sm(.05,.65,t)*(1-sm(5.3,8.5,t));
 const top=mix(bed,Math.max(old,bed+Math.max(0,t-5.08)*.24),sm(4.8,6.5,t));
 return mix(old,top,w);
}
function cliffTag(o,z,cut){
 if(o<8.4||o>40)return [0,0];
 const t=o-cut.toe;
 const mask=cut.weight*sm(-.45,.48,t)*(1-sm(5.55,8.8,t));
 const ledge=.5+.5*Math.sin(Math.max(0,t)*2.4+z*.034);
 const moss=clamp(.20+.46*noise(z*.042,t*.58,908)+.22*ledge,0,1);
 return [mask,moss];
}
const highCutStone=tint(0x988c79),highCutMoss=tint(0x66764d),highShoulder=tint(0x657a44),chalkStone=tint(0xb9b2a0);
function terrainAppearance(o,z,y,mobile,cut,tag){
 const base=landColor(o,z,y);if(mobile||o<7.5||o>43)return base;
 const t=o-cut.toe,wet=.25+.44*noise(z*.033,o*.11,909),bed=.5+.5*Math.sin((y-roadY(z))*.74+z*.017);
 const chalk=sm(.37,.73,noise(z*.047,bed*2.2,1241)*.81+bed*.19),rock=blend(blend(highCutStone,chalkStone,chalk*.85),highCutMoss,clamp(tag[1]*.37+.13*bed,0,.62));
 const shoulder=blend(base,highShoulder,cut.weight*.56*sm(8.15,9.5,o)*(1-sm(-.4,1.0,t)));
 return blend(shoulder,mult(rock,.85+.23*wet+.11*bed),tag[0]*.86);
}
function reservedScenery(o,z){
 const k=Math.abs(o),kind=scenicKind(Math.floor(z/L));
 if(kind==='overlook'&&o<0&&k<21&&lookoutWeight(z)>.08)return true;
 if(kind==='village'&&o>0&&k<37&&scenicWeight(z,'village',46,67)>.15)return true;
 if(kind==='viaduct'&&k<20&&bridgeWeight(z)>.16)return true;
 if(kind==='beacon'&&o<0&&scenicWeight(z,'beacon',17,35)>.4)return true;
 return false;
}
function landColor(o,z,y){let n=fb(o*.147,z*.108,99), m=fb(o*.023,z*.017,106),k=Math.abs(o);if(k<8.25)return mult(sc.gravel,.76+.34*n);if(o<0&&y<WATER+1.65)return mult(blend(sc.sand,sc.stone,n*.22),.78+.35*n);
let slope=Math.abs(ground(o+.65,z)-ground(o-.65,z))/1.3;let grazing=blend(sc.olive,sc.straw,clamp(.26+m*.66+n*.11,0,1)), rock=blend(sc.shale,sc.stone,clamp(.23+.51*n+.19*Math.sin(y*2.2+z*.13+o*.07),0,1));let s=sm(.45,1.03,slope)+.22*sm(.54,.8,m)*sm(11,24,k);const damp=clamp(.42+.22*Math.sin(z*.0015+1)+.26*(m-.5),.10,.80);if(o>0)grazing=blend(grazing,sc.sage,.34*damp);else grazing=blend(grazing,sc.moss,.12*damp);if(k>80)grazing=blend(grazing,sc.hill,sm(80,430,k)*.74);return mult(blend(grazing,rock,clamp(s,0,1)),.78+.39*n);}
const white=[1,1,1];
function planeAtlas(slot,planes=3){const b=new Batch(), col=slot%4,row=Math.floor(slot/4),u0=(col+.003)/4,u1=(col+.997)/4,v0=1-(row+.998)/2,v1=1-(row+.003)/2;for(let j=0;j<planes;j++){let a=j*PI/planes,c=Math.cos(a)/2,s=Math.sin(a)/2,i=b.v([-c,0,-s],white,[u0,v0]);b.v([c,0,s],white,[u1,v0]);b.v([c,1,s],white,[u1,v1]);b.v([-c,1,-s],white,[u0,v1]);b.q(i,i+1,i+2,i+3);}return b.geo();}
function stoneGeometry(detail=1){const g=new THREE.IcosahedronGeometry(1,detail),p=g.attributes.position,vals=[];const palette=blend(sc.shale,sc.stone,.52);for(let i=0;i<p.count;i++){let x=p.getX(i),y=p.getY(i),z=p.getZ(i),v=noise(x*4+z,y*3,145);p.setXYZ(i,x*(.86+.27*v),y*(.85+.25*v),z*(.86+.27*v));vals.push(...mult(palette,.70+.36*v+.10*y));}g.setAttribute('color',new THREE.Float32BufferAttribute(vals,3));g.computeVertexNormals();return g;}
function waterMaterial(){
return new THREE.ShaderMaterial({depthWrite:true,uniforms:{uTime:{value:0},uSun:{value:new THREE.Vector3(-.65,.67,-.36).normalize()},uSky:{value:new THREE.Color(0xa0b8be)},uDay:{value:1}},vertexShader:`
varying vec3 wp;
void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}
`,fragmentShader:`
varying vec3 wp; uniform float uTime;uniform vec3 uSun;uniform vec3 uSky;uniform float uDay;
float hash2(vec2 p){p=fract(p*vec2(.1031,.11369));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+1.),f.x),f.y);}
void main(){
 vec3 V=normalize(cameraPosition-wp);vec2 p=wp.xz;float t=uTime,distanceXZ=length(cameraPosition.xz-p),farFade=1.-smoothstep(70.,520.,distanceXZ);
 float swell=sin(p.x*.16+p.y*.035+t*.72+1.4*n2(p*.06));
 float crest=sin(p.x*.41-p.y*.14+t*1.16+1.7*n2(p*.11));
 float ripple=sin(p.x*1.92+p.y*.86+t*1.9+4.*n2(p*.36))*farFade;
 vec3 N=normalize(vec3(.055*swell+.055*crest+.035*ripple,1.,.028*swell-.038*crest+.023*ripple));
 float fr=pow(1.-max(dot(V,N),0.),3.);
 vec3 deep=mix(vec3(.028,.144,.143),vec3(.049,.226,.197),.4+.4*n2(p*.033));
 vec3 surf=mix(deep*(.31+.69*uDay),uSky*.72,fr*.81);
 float glint=pow(max(0.,dot(normalize(V+uSun),N)),108.); surf+=vec3(1.,.77,.47)*glint*.83*uDay;
 float fog=1.-exp(-distanceXZ*.00175); surf=mix(surf,uSky*.88,fog*.77);
 gl_FragColor=vec4(surf,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`});}
// Approximate indirect sky bounce, horizontal low-beam spread and the
// directional return of retroreflective paint in the existing road draw.
// This is bounded perceptual road fill, not another scene light, altered
// geometry or physically measured photometry. Daytime is untouched.
const ROAD_RETRO_GLSL=`
uniform vec3 uRoadLampPosition,uRoadLampDirection;
uniform float uRoadRetroStrength;
float roadRetroLine(float x,float c,float w){
 return 1.-smoothstep(w*.5,w*.5+min(.12,max(fwidth(x),.012)),abs(x-c));
}
vec3 roadRetroRadiance(vec3 p,vec2 uv,vec3 paintColor){
 if(uRoadRetroStrength<=.001)return vec3(0.);
 // The horizon stays dark while a little cool reflected skylight retains
 // asphalt texture, particularly where wet pavement would otherwise go black.
 vec3 skyBounce=paintColor*vec3(.13,.16,.19)*uRoadRetroStrength;
 // UV lateral positions agree with the existing asphalt atlas. Luminance
 // gates dash gaps and prevents dirty asphalt from glowing between lines.
 float o=(uv.x-.5)*15.;
 float stripe=max(max(roadRetroLine(o,-7.02,.13),roadRetroLine(o,7.02,.13)),
                 max(max(roadRetroLine(o,-.13,.12),roadRetroLine(o,.13,.12)),
                     max(roadRetroLine(o,-3.5,.115),roadRetroLine(o,3.5,.115))));
 float paint=stripe*smoothstep(.16,.42,dot(paintColor,vec3(.2126,.7152,.0722)));
 vec3 fromLamp=p-uRoadLampPosition;
 float d=max(length(fromLamp),.001);
 if(d>105.)return skyBounce;
 vec3 lampRay=fromLamp/d;
 float cone=smoothstep(.91,.978,dot(lampRay,uRoadLampDirection));
 if(cone<.002)return skyBounce;
 vec3 viewer=cameraPosition-p;
 float viewMatch=smoothstep(.90,.996,dot(-lampRay,viewer/max(length(viewer),.001)));
 float distanceFade=smoothstep(2.,6.,d)*(1.-smoothstep(72.,105.,d))/(1.+pow(d/31.,2.));
 // Broad, softly fading reflected spill reaches beyond the near hotspot;
 // keeping it road-only avoids flooding the cliff and roadside foliage.
 float spread=smoothstep(4.,13.,d)*(1.-smoothstep(60.,100.,d))/(1.+pow(d/35.,2.));
 return skyBounce+paintColor*uRoadRetroStrength*cone*(.38*spread+.46*paint*distanceFade*viewMatch);
}
`;
function addRoadRetro(s,uniforms,world,uv){
 Object.assign(s.uniforms,uniforms);
 s.fragmentShader=ROAD_RETRO_GLSL+s.fragmentShader;
 s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',
  '#include <emissivemap_fragment>\n #ifdef USE_MAP\n totalEmissiveRadiance+=roadRetroRadiance('+world+','+uv+',diffuseColor.rgb);\n #endif');
}
function lowRoadMaterial(roadMap,uniforms){
 const mat=new THREE.MeshLambertMaterial({map:roadMap,color:roadMap?0xe4e4df:0x535657});
 mat.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 vRetroWorld; varying vec2 vRetroUv;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vRetroWorld=(modelMatrix*vec4(transformed,1.)).xyz;vRetroUv=uv;');
  s.fragmentShader='varying vec3 vRetroWorld; varying vec2 vRetroUv;\n'+s.fragmentShader;
  addRoadRetro(s,uniforms,'vRetroWorld','vRetroUv');
 };
 mat.customProgramCacheKey=()=>'coast-lambert-retro-1';return mat;
}
// Desktop-only original wet asphalt. Existing photo/paint and measured
// normal atlas remain unchanged; use GGX dielectric clear coat, no geometry
// offset, metallic asphalt or falsely claimed object reflection.
function wetRoadMaterial(roadMap,uniforms,retroUniforms){
 const mat=new THREE.MeshPhysicalMaterial({map:roadMap,color:roadMap?0xe4e4df:0x535657,roughness:.91,metalness:0,ior:1.46,specularIntensity:.65,clearcoat:1,clearcoatRoughness:.38});
 mat.onBeforeCompile=s=>{
  Object.assign(s.uniforms,uniforms);
  s.vertexShader='varying vec3 vWetWorld; varying vec2 vWetUv;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vWetWorld=(modelMatrix*vec4(transformed,1.)).xyz; vWetUv=uv;');
  s.fragmentShader=`varying vec3 vWetWorld; varying vec2 vWetUv;
uniform float uRoadWetness,uRoadRain,uRoadMist,uRoadCloud,uRoadTime;
uniform vec3 uRoadSkyHorizon,uRoadSkyZenith,uRoadSkySun,uRoadSunDir;
float roadWetHash(vec2 p){p=fract(p*vec2(.1031,.11369));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
float roadWetNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(roadWetHash(i),roadWetHash(i+vec2(1,0)),f.x),mix(roadWetHash(i+vec2(0,1)),roadWetHash(i+1.),f.x),f.y);
}
float roadWetLine(float x,float pos,float width){return 1.-smoothstep(width*.5,width*.5+max(fwidth(x),.012),abs(x-pos));}
`+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 // WET-MASK-BEGIN
 float wetFilm=0.,wetPuddle=0.,wetPaint=0.;
 float wetOffset=(vWetUv.x-.5)*15.;
 float wetZ=vWetWorld.z;
 if(uRoadWetness>.002){
   float broad=roadWetNoise(vec2(wetOffset*.19,wetZ*.041)+vec2(17.1,21.4));
   float patchNoise=roadWetNoise(vec2(wetOffset*.51,wetZ*.125)+vec2(3.2,6.1));
   float edgeNoise=roadWetNoise(vec2(wetOffset*1.03+wetZ*.016,wetZ*.31)+vec2(44.,7.));
   float basin=.52*patchNoise+.19*broad+.29*edgeNoise;
   // Steeper grades drain most water; local depressions can still pool.
   float absGrade=abs(.03125*sin(wetZ/240.)+.0125*sin(wetZ/160.));
   float flatness=1.-smoothstep(.007,.04375,absGrade);
   float threshold=mix(.84,.515,pow(uRoadWetness,1.55))+.075*(1.-flatness);
   wetFilm=smoothstep(.035,.82,uRoadWetness)*(.73+.27*broad);
   wetPuddle=smoothstep(threshold,threshold+.072,basin)*smoothstep(.28,.88,uRoadWetness)*mix(.68,1.,flatness);
   // Protect visible paint and the exact original line dimensions/atlas phase.
   float edgePaint=max(roadWetLine(wetOffset,-7.02,.13),roadWetLine(wetOffset,7.02,.13));
   float centerPaint=max(roadWetLine(wetOffset,-.13,.12),roadWetLine(wetOffset,.13,.12));
   float dash=smoothstep(.735,.755,fract(vWetUv.y*4.));
   float lanePaint=dash*max(roadWetLine(wetOffset,-3.5,.115),roadWetLine(wetOffset,3.5,.115));
   float paintLuma=smoothstep(.24,.54,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)));
   wetPaint=clamp(max(max(edgePaint,centerPaint),max(lanePaint,paintLuma)),0.,1.);
 }
 float wetDark=1.-wetFilm*mix(.34,.105,wetPaint)-wetPuddle*mix(.17,.045,wetPaint);
 diffuseColor.rgb*=wetDark;
 // WET-MASK-END
`);
  s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
 float dryRough=mix(.91,.76,wetPaint),filmRough=mix(.49,.40,wetPaint);
 roughnessFactor=clamp(mix(mix(dryRough,filmRough,wetFilm),.105,wetPuddle),.078,1.);
`);
  const normals=THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;','mapN.xy *= normalScale * mix(1.0,.80,wetFilm) * mix(1.0,.15,wetPuddle);');
  s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',normals);
  s.fragmentShader=s.fragmentShader.replace('#include <clearcoat_normal_fragment_maps>',`#include <clearcoat_normal_fragment_maps>
 #ifdef USE_CLEARCOAT
 // Tiny raindrop rings perturb only near pooled water, not the dry asphalt.
 if(uRoadRain>.025&&wetPuddle>.015){
  float close=1.-smoothstep(18.,68.,length(cameraPosition-vWetWorld));
  if(close>.001){
    vec2 q=vec2(wetOffset,wetZ)*3.15,cell=floor(q);
    vec2 c=vec2(roadWetHash(cell+1.7),roadWetHash(cell+13.4))*.58+.21;
    float age=fract(uRoadTime*(1.13+.52*roadWetHash(cell+7.8))+roadWetHash(cell+4.6));
    vec2 delta=fract(q)-c;float r=max(length(delta),.001),radius=.08+.48*age;
    float ring=exp(-pow((r-radius)*17.,2.))*sin((r-radius)*45.)*(1.-age);
    vec2 ripple=delta/r*ring*.019*uRoadRain*wetPuddle*close;
    clearcoatNormal=normalize(clearcoatNormal+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y));
  }
 }
 #endif
`);
  s.fragmentShader=s.fragmentShader.replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
 #ifdef USE_CLEARCOAT
 material.clearcoat=clamp(wetFilm*.31+wetPuddle*.69,0.,1.);
 material.clearcoatRoughness=clamp(mix(.36,.073,wetPuddle)+geometryRoughness,.0525,1.);
 // F0=((1.333-1)/(1.333+1))^2 for a dielectric air-water interface.
 material.clearcoatF0=vec3(.0204);
 #endif
`);
  // Weather-dependent sky/environment specular; not reflections of nearby
  // objects. Preserve PMREM roughness and blend its colour toward live sky.
  const env=THREE.ShaderChunk.envmap_physical_pars_fragment.replace('return envMapColor.rgb * envMapIntensity;',`
    float h=pow(clamp(mix(max(reflectVec.y,0.),.31,roughness*.64),0.,1.),.45);
    vec3 weatherSky=mix(uRoadSkyHorizon,uRoadSkyZenith,h);
    weatherSky+=uRoadSkySun*.115*(1.-uRoadCloud)*pow(max(dot(reflectVec,uRoadSunDir),0.),mix(56.,8.,roughness));
    return mix(envMapColor.rgb,weatherSky,clamp(uRoadWetness*(.63+.25*uRoadCloud),0.,.88))*envMapIntensity;
  `);
  s.fragmentShader=s.fragmentShader.replace('#include <envmap_physical_pars_fragment>',env);
  s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
  #ifndef USE_ENVMAP
    vec3 viewDirW=normalize(cameraPosition-vWetWorld);
    vec3 normalW=normalize(vec3(0.,1.,-(.03125*sin(wetZ/240.)+.0125*sin(wetZ/160.))));
    float fres=.0204+.9796*pow(1.-max(dot(viewDirW,normalW),0.),5.);
    vec3 R=reflect(-viewDirW,normalW);
    vec3 sky=mix(uRoadSkyHorizon,uRoadSkyZenith,pow(max(R.y,0.),.45));
    outgoingLight+=sky*fres*(wetFilm*.18+wetPuddle*.50);
  #endif
  #include <opaque_fragment>
  `);
  addRoadRetro(s,retroUniforms,'vWetWorld','vWetUv');
 };
 mat.customProgramCacheKey=()=>'coast-desktop-wet-asphalt-2-retro';return mat;
}
function landMaterial(uniforms){
const m=new THREE.MeshLambertMaterial({vertexColors:true});
m.onBeforeCompile=s=>{Object.assign(s.uniforms,uniforms);s.vertexShader='attribute vec2 coastCliffTag; varying vec2 vCoastCliff; varying vec3 vCoastP;\n'+s.vertexShader;s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCoastP = (modelMatrix * vec4(transformed,1.)).xyz; vCoastCliff=coastCliffTag;');s.fragmentShader='varying vec3 vCoastP; varying vec2 vCoastCliff; uniform sampler2D uCoastRock,uCoastGround,uCoastCliffAlbedo,uCoastCliffNormal; uniform float uCoastPhotoMix,uCoastCliffMix;\n'+s.fragmentShader;s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec3 au=abs(normalize(cross(dFdx(vCoastP),dFdy(vCoastP))));
float distCoast=length(cameraPosition-vCoastP);
float closeFade=1.-smoothstep(34.,172.,distCoast);
if(uCoastPhotoMix>.001){
  // The cliff is projected along its vertical face, grass across the ground.
  // Vertex colors preserve hue variations, and a luminance-normalized
  // photo overlay preserves the real geological features without darkening.
  float face=smoothstep(.27,.77,1.-au.y);
  vec3 rockPhoto=texture2D(uCoastRock,vec2(vCoastP.z,vCoastP.y+vCoastP.x*.045)*.235).rgb;
  vec3 groundPhoto=texture2D(uCoastGround,vCoastP.xz*.068).rgb;
  vec3 photo=mix(groundPhoto,rockPhoto,face);
  float lum=dot(photo,vec3(.2126,.7152,.0722));
  float gain=clamp(1.+(lum-mix(.135,.16,face))*4.0,.48,1.68);
  vec3 tintPhoto=clamp(photo/(lum+.025),vec3(.72),vec3(1.34));
  float photoFade=(1.-smoothstep(65.,335.,distCoast))*uCoastPhotoMix;
  diffuseColor.rgb*=mix(vec3(1.),gain*mix(vec3(1.),tintPhoto,.22),photoFade*.91);
}else{
  float g=fract(sin(dot(floor(vCoastP.xz*vec2(9.,11.))+floor(vCoastP.y*13.),vec2(17.13,65.78)))*3671.77)-.5;
  float rockband=sin(vCoastP.y*2.4+vCoastP.z*.09+sin(vCoastP.x*.63+vCoastP.z*.13)*1.7);
  diffuseColor.rgb*=1.+closeFade*(g*.12+rockband*.12*(1.-au.y));
}
// Real CC0 sedimentary cliff and lichen pair; matched diffuse+GL normal
// projection follows geological beds. Gate detail to the visible near cut.
float cliffFace=smoothstep(.20,.65,1.-au.y)*vCoastCliff.x;
float cliffStrength=cliffFace*(1.-smoothstep(92.,215.,distCoast))*uCoastCliffMix;
vec2 cliffUV=vec2(vCoastP.z+vCoastP.y*.075,vCoastP.y+vCoastP.x*.039)*.39;
if(cliffStrength>.007){
 vec3 layer=texture2D(uCoastCliffAlbedo,cliffUV).rgb;
 vec3 macro=texture2D(uCoastCliffAlbedo,cliffUV*.348+vec2(.31,.63)).rgb;
 vec3 photoStone=mix(layer,macro,.27);float lGain=clamp(dot(photoStone,vec3(.2126,.7152,.0722))/.1133,.33,2.60);vec3 slate=mix(vec3(lGain),clamp(photoStone/vec3(.134,.10945,.0907),vec3(.30),vec3(2.65)),.32);
 float fissure=sin(vCoastP.y*1.25+vCoastP.z*.063+macro.r*9.0);
 float chalk=smoothstep(.35,.75,.52+.29*fissure+.49*(macro.r-.14)-.20*vCoastCliff.y);
 vec3 bedrock=mix(diffuseColor.rgb,vec3(.40,.375,.315),chalk*.63);
 float damp=clamp(vCoastCliff.y*.21+macro.g*.32,0.,.28);
 bedrock=mix(bedrock,bedrock*vec3(.75,1.02,.64),damp);
 diffuseColor.rgb=mix(diffuseColor.rgb,bedrock*slate,cliffStrength*.90);
}
`);
s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
 // Derivative tangent frame in view space (same GL convention as source).
 // Compute differentials uniformly, then gate the normal-map lookup.
 vec3 cdp1=dFdx(-vViewPosition),cdp2=dFdy(-vViewPosition);
 vec2 cdu1=dFdx(cliffUV),cdu2=dFdy(cliffUV);
 if(cliffStrength>.015){
   vec3 cperp2=cross(cdp2,normal),cperp1=cross(normal,cdp1);
   vec3 ct=cperp2*cdu1.x+cperp1*cdu2.x,cb=cperp2*cdu1.y+cperp1*cdu2.y;
   float cinv=inversesqrt(max(max(dot(ct,ct),dot(cb,cb)),1.e-8));
   vec3 cn=texture2D(uCoastCliffNormal,cliffUV).xyz*2.-1.;
   cn.xy*=cliffStrength*.72;cn.z=max(cn.z,.18);
   normal=normalize(mat3(ct*cinv,cb*cinv,normal)*cn);
 }
`);
};m.customProgramCacheKey=()=>'coast-terrain-strata-5';return m;}
/* Original atmospheric coastal archipelago. These are actual three-dimensional ridges,
   not screen-facing cards or a baked background. The near road/shore meshes
   remain exactly V7. Air-light/transmittance approximation inspired by
   Sean O'Neil, GPU Gems 2 ch.16 (no borrowed code); no texture or ray march. */
const MASSIF_STEP=24,MASSIF_AHEAD=14,MASSIF_BACK=14;
const ridgeGreens=[tint(0x42574c),tint(0x728365),tint(0x8b8c81),tint(0x626e75)],alpineSnow=tint(0xd0d9da),wetRidge=tint(0x545850);
function massifProfile(z){
 // Across-bay coastal headlands and a farther mountain shore. The pulses
 // leave meaningful windows of open sea, while coherent irregular spines
 // and saddles create visible, layered parallax from the driver's seat.
 const a=455+100*(noise(z*.00105,2,783)-.5)+72*Math.sin(z*.0018+.65);
 const b=1285+265*(noise(z*.00065,7,784)-.5)+100*Math.sin(z*.0011-1.7);
 const n0=.58*noise(z*.0013,5,785)+.27*noise(z*.0038,8,786)+.15*noise(z*.0071,19,787);
 const n1=.55*noise(z*.00091,13,788)+.30*noise(z*.0027,5,789)+.15*noise(z*.0065,2,790);
 const near=sm(-.50,.56,Math.sin(z/510-1.75)+.40*Math.sin(z/970+1.32));
 const far=.26+.74*sm(-.66,.49,Math.sin(z/1160+1.95)+.36*Math.sin(z/630-2.1));
 const spur=.65+.35*noise(z*.0041+7,6,791);
 // Ridged fractal crests add distinct alpine summits and eroded saddles,
 // without the stereotypical single smooth noise mound.
 const jag1=Math.pow(1-Math.abs(2*noise(z*.0061,11,798)-1),2.7);
 const jag2=Math.pow(1-Math.abs(2*noise(z*.0037+.6,4,799)-1),2.9);
 const cut=Math.pow(1-Math.abs(2*noise(z*.0094,8,800)-1),2.0);
 const A=(91+105*n0+48*jag1)*near,B=(213+178*n1+165*jag2+34*cut)*far;
 const xs=[175,245,mix(245,a,.34),mix(245,a,.67),a,mix(a,b,.18),mix(a,b,.40),mix(a,b,.62),mix(a,b,.83),mix(a,b,.94),b,mix(b,2880,.045),mix(b,2880,.12),mix(b,2880,.29),mix(b,2880,.50),mix(b,2880,.77),2880];
 return {a,b,A,B,near,far,spur,xs};
}
function massifHeight(o,z,m){
 // Sea cliffs are narrow on their front side, broad on their inland side.
 // All saddles and the outer skirts connect to submerged geology.
 const shell=sm(175,330,o)*(1-sm(2120,2880,o));
 const d1=(o-m.a)/(o<m.a?145:255),d2=(o-m.b)/(o<m.b?330:620);
 const cone1=Math.exp(-1.75*Math.pow(Math.abs(d1),1.32)),cone2=Math.exp(-1.78*Math.pow(Math.abs(d2),1.36));
 const spur=28*m.spur*m.near*Math.exp(-Math.pow((o-mix(m.a,m.b,.29))/108,2));
 const rock=13*(fb(o*.007,z*.0051,792)-.48);
 return WATER-12+shell*(m.A*cone1+m.B*cone2+spur+rock*(m.near+.5*m.far)+12*m.far);
}
function massifGeometry(zone){
 const b=new Batch(),start=(zone-MASSIF_AHEAD)*L,end=(zone+MASSIF_BACK)*L;
 for(let z=start;z<=end;z+=MASSIF_STEP){
  const m=massifProfile(z),rx=roadX(z),ys=m.xs.map(o=>massifHeight(o,z,m));
  for(let j=0;j<m.xs.length;j++){
   const o=m.xs[j],y=ys[j],i0=Math.max(0,j-1),i1=Math.min(m.xs.length-1,j+1);
   const slope=Math.abs((ys[i1]-ys[i0])/(m.xs[i1]-m.xs[i0]));
   const moisture=.38+.42*noise(o*.0039,z*.0028,793),n=fb(o*.007,z*.0047,794);
   const grass=blend(ridgeGreens[0],ridgeGreens[1],clamp(moisture+n*.26,0,1));
   const stone=blend(ridgeGreens[2],ridgeGreens[3],.20+.56*n);
   const exposed=clamp(sm(.45,1.25,slope)*.78+sm(125,285,y)*.33,0,.95);
   const wet=1-sm(WATER+1.1,WATER+14.5,y),snow=sm(225+25*n,320+35*n,y)*(1-sm(.74,1.95,slope))*.96;
   const col=mult(blend(blend(blend(grass,stone,exposed),wetRidge,wet*.78),alpineSnow,snow),.85+.24*n);
   const i=b.v([rx-o,y,z],col);
   // X runs westwards for this mesh, so reverse the cross-section winding.
   if(z>start&&j>0)b.q(i-m.xs.length-1,i-m.xs.length,i,i-1);
  }
 }
 return b.geo();
}
function massifMaterial(uniforms){
 const mat=new THREE.MeshLambertMaterial({vertexColors:true,fog:false});
 mat.onBeforeCompile=s=>{
  Object.assign(s.uniforms,uniforms);
  s.vertexShader='varying vec3 vMassifWorld;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vMassifWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
  s.fragmentShader='varying vec3 vMassifWorld; uniform vec3 uMassifHorizon,uMassifZenith; uniform float uMassifNear,uMassifFar,uMassifMist;\n'+s.fragmentShader;
  // Mix in LINEAR light before Three applies tone mapping/output conversion.
  // Coastal lowlands share the existing fog range. Taller mountain surfaces
  // emerge through the marine haze, then extinguish smoothly in distance.
  s.fragmentShader=s.fragmentShader.replace('#include <tonemapping_fragment>',`
   vec3 ray=vMassifWorld-cameraPosition;
   float d=max(length(ray),1.);
   float altitude=smoothstep(34.,175.,vMassifWorld.y+11.6);
   float marine=1.-smoothstep(uMassifNear,uMassifFar,d);
   float airDensity=.00089+.00130*uMassifMist;
   float airEnd=mix(2420.,1730.,uMassifMist);
   float clearAir=exp(-airDensity*max(0.,d-150.))*(1.-smoothstep(airEnd-680.,airEnd,d));
   float visible=mix(marine,clearAir,altitude);
   // Never leave a solid fog-coloured mountain silhouette in front of sky
   // clouds when extinction is complete; fully hidden pixels need no depth.
   if(visible<.0018)discard;
   float skyHeight=pow(max(0.,ray.y/d),.45);
   vec3 air=mix(uMassifHorizon,uMassifZenith,skyHeight);
   gl_FragColor.rgb=mix(air,gl_FragColor.rgb,visible);
   #include <tonemapping_fragment>
  `);
 };
 mat.customProgramCacheKey=()=>'coast-massif-airlight-1';return mat;
}
function masonryMaterial(uniforms,cliffUniforms,houseUniforms){
 const m=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
 m.onBeforeCompile=s=>{Object.assign(s.uniforms,uniforms,cliffUniforms,houseUniforms);
  s.vertexShader='attribute vec3 coastStoneUv; varying vec3 vCoastStoneUv;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCoastStoneUv=coastStoneUv;');
  s.fragmentShader='varying vec3 vCoastStoneUv; uniform sampler2D uMasonryMap,uCoastCliffAlbedo,uCoastCliffNormal,uHousePlaster,uHouseRoof; uniform float uMasonryMix,uCoastCliffMix,uHouseMix,uHouseNight;\n'+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   if(vCoastStoneUv.z>.5&&vCoastStoneUv.z<1.5&&uMasonryMix>.001){
    vec3 ph=texture2D(uMasonryMap,vCoastStoneUv.xy).rgb;
    // Linear mean of the licensed photograph; retain the locally lit stone
    // color while photographic mortar/light-rock relief adds surface contrast.
    vec3 detail=clamp(ph/vec3(.3723,.2968,.2033),vec3(.34),vec3(1.86));
    diffuseColor.rgb*=mix(vec3(1.),detail,uMasonryMix*.91);
   } else if(vCoastStoneUv.z>1.5&&vCoastStoneUv.z<2.5&&uCoastCliffMix>.001){
    vec3 ph=texture2D(uCoastCliffAlbedo,vCoastStoneUv.xy).rgb;
    diffuseColor.rgb*=mix(vec3(1.),clamp(ph/vec3(.134,.10945,.0907),vec3(.32),vec3(2.35)),uCoastCliffMix*.9);
   } else if(vCoastStoneUv.z>2.5&&vCoastStoneUv.z<3.5&&uHouseMix>.001){
    vec3 ph=texture2D(uHousePlaster,vCoastStoneUv.xy).rgb;
    diffuseColor.rgb*=mix(vec3(1.),clamp(ph/vec3(.20528,.16843,.09855),vec3(.48),vec3(1.52)),uHouseMix*.65);
   } else if(vCoastStoneUv.z>3.5&&vCoastStoneUv.z<4.5&&uHouseMix>.001){
    vec3 ph=texture2D(uHouseRoof,vCoastStoneUv.xy).rgb;
    diffuseColor.rgb*=mix(vec3(1.),clamp(ph/vec3(.43633,.28180,.16194),vec3(.18),vec3(1.9)),uHouseMix*.94);
   } else if(vCoastStoneUv.z>4.5){
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.25,.065),uHouseNight*.85);
   }`);
   s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    vec3 rdp1=dFdx(-vViewPosition),rdp2=dFdy(-vViewPosition);vec2 rdu1=dFdx(vCoastStoneUv.xy),rdu2=dFdy(vCoastStoneUv.xy);
    if(vCoastStoneUv.z>1.5&&vCoastStoneUv.z<2.5&&uCoastCliffMix>.01){
     vec3 rp2=cross(rdp2,normal),rp1=cross(normal,rdp1),rt=rp2*rdu1.x+rp1*rdu2.x,rb=rp2*rdu1.y+rp1*rdu2.y;
     float ri=inversesqrt(max(max(dot(rt,rt),dot(rb,rb)),1.e-8));vec3 rn=texture2D(uCoastCliffNormal,vCoastStoneUv.xy).xyz*2.-1.;
     rn.xy*=uCoastCliffMix*.80;rn.z=max(rn.z,.18);normal=normalize(mat3(rt*ri,rb*ri,normal)*rn);
    }`);
   s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    if(vCoastStoneUv.z>4.5)totalEmissiveRadiance+=vec3(.94,.34,.075)*uHouseNight*.68;`);
 };
 m.customProgramCacheKey=()=>'coast-prop-surfaces-2';return m;
}
const terrainAt=(b,o,z)=>b.surface?b.surface(roadX(z)+o,z):ground(o,z);
function rail(batch,begin,end,off,mobile=false){const step=mobile?12:6,at=z=>off<0?off-10.9*lookoutWeight(z):off;for(let z=begin;z<end-.01;z+=step){const z1=Math.min(z+step,end),x=roadX(z)+at(z),x1=roadX(z1)+at(z1),y=roadY(z),y1=roadY(z1);const a=[x,y+.64,z], b=[x1,y1+.64,z1], c=[x1,y1+.95,z1],d=[x,y+.95,z], sign=Math.sign(off),upper0=[x-.05*sign,y+.96,z],upper1=[x1-.05*sign,y1+.96,z1];const mid0=[x-.10*sign,y+.80,z],mid1=[x1-.10*sign,y1+.80,z1];batch.face(a,b,mid1,mid0,mult(sc.steel,.78));batch.face(mid0,mid1,c,d,sc.steel);batch.face(d,c,upper1,upper0,mult(sc.white,.88));const zp=z+1.2,railOff=at(zp),py=roadY(zp),onDeck=scenicKind(Math.floor(zp/L))==='viaduct'&&Math.abs(zp-(Math.floor(zp/L)+.5)*L)<=60&&Math.abs(railOff)<8.42,po=railOff+(onDeck?-.08:.11)*sign;
 const base=onDeck?py-.08:Math.min(py-.08,terrainAt(batch,po,zp)-.12),capY=py+.84;
 box(batch,roadX(zp)+po,(base+capY)*.5,zp,.105,capY-base,.15,sc.post);if(Math.abs(Math.floor(z/step))%3===0)box(batch,x-.081*sign,y+.84,z,.13,.065,.17,sc.white);}}
function signTexture(){const c=makeCanvas(768,256);if(!c)return null;const g=c.getContext('2d');if(!g)return null;g.fillStyle='#215348';g.fillRect(0,0,768,256);g.strokeStyle='#d1d6bf';g.lineWidth=7;g.strokeRect(8,8,752,240);g.fillStyle='#e7ecdd';g.font='bold 72px Arial,sans-serif';g.fillText('COAST ROAD',39,113);g.font='38px Arial,sans-serif';g.fillText('NORTHBOUND',42,188);g.lineWidth=14;g.strokeStyle='#ecedda';g.beginPath();g.moveTo(671,192);g.lineTo(671,65);g.moveTo(642,96);g.lineTo(671,66);g.lineTo(700,96);g.stroke();return tex(c);}
function photoPlane(batch,coords){let i=batch.v(coords[0],white,[0,0]);batch.v(coords[1],white,[1,0]);batch.v(coords[2],white,[1,1]);batch.v(coords[3],white,[0,1]);batch.q(i,i+1,i+2,i+3);}
function cabin(b,o,z,s=1){let x=roadX(z)+o,y=terrainAt(b,o,z);const wall=tint(0xddd5b7),roof=tint(0x865c40),glass=tint(0x3d5960);
 // Level masonry foundations extend down into every footprint corner. Keep
 // the roof/wall tops level even if the hillside or approach is graded.
 let foot=y-.20*s;for(const dx of [-2.5*s,2.5*s])for(const dz of [-3.5*s,3.5*s])foot=Math.min(foot,terrainAt(b,x+dx-roadX(z+dz),z+dz)-.12);
 const top=y+2.85*s;box(b,x,(foot+top)*.5,z,5.0*s,top-foot,7*s,wall);box(b,x,y+2.95*s,z,6*s,.24*s,7.7*s,roof);for(let i=0;i<3;i++){box(b,x-2.51*s,y+1.7*s,z+(i-1)*1.95*s,.05*s,1.05*s,1.04*s,glass);}box(b,x+1.25*s,y+3.6*s,z+1.6*s,.52*s,1.2*s,.58*s,sc.shale);}
function lighthouse(b,o,z){const x=roadX(z)+o,y=terrainAt(b,o,z),base=Math.min(-.65,...Array.from({length:12},(_,i)=>{const a=i*TAU/12,zz=z+1.25*Math.sin(a);return terrainAt(b,x+1.25*Math.cos(a)-roadX(zz),zz)-y-.10;})),rings=[[base,1.25,sc.white],[.4,1.17,sc.white],[6.5,.81,sc.white],[7,.84,sc.amber],[8.2,.81,sc.amber],[9,.78,sc.white],[9.25,1.05,sc.white],[9.47,1.05,sc.steel],[9.5,.77,sc.dark],[10.43,.76,sc.dark],[10.47,1.0,sc.amber],[11.28,.09,sc.amber]];for(let i=1;i<rings.length;i++)for(let k=0;k<12;k++){let a=k*TAU/12,e=(k+1)*TAU/12,p=(j,t)=>[x+Math.cos(t)*rings[j][1],y+rings[j][0],z+Math.sin(t)*rings[j][1]];b.face(p(i-1,e),p(i-1,a),p(i,a),p(i,e),rings[i][2]);}box(b,x,y+1.2,z+3.2,3.2,2.4,2.5,sc.white);box(b,x,y+2.37,z+3.2,3.6,.3,2.9,sc.amber);}
// An irregular sea stack, built as a weathered ring mesh rather than a sphere.
// The same angular displacement runs through the rings so the strata line up.
function seaStack(b,x,z,sx,sz,h,seed){
 const R=rng(seed,840),n=16,taper=[1.16,1.03,.9,.81,.68,.52,.37],up=[-.22,.02,.22,.41,.64,.86,1.0],rs=Array.from({length:n},()=>.76+.44*R()),caps=Array.from({length:n},()=>.88+.17*R()),offset=(R()-.5)*1.05,skew=(R()-.5)*.34;let prev=[];
 for(let j=0;j<taper.length;j++){let ring=[];for(let k=0;k<n;k++){let a=k*TAU/n+offset,rx=sx*rs[k]*taper[j],rz=sz*rs[k]*taper[j],v=up[j],wx=x+Math.cos(a)*rx+skew*sx*v,wz=z+Math.sin(a)*rz+.1*sz*v,wy=WATER+h*v*(j>=3?caps[k]:1);
 let c=j===0?sc.shale:j===1?blend(sc.shale,sc.sand,.13):j===6?blend(sc.shale,sc.moss,.55):blend(sc.shale,sc.stone,.2+.39*R());ring.push(b.v([wx,wy,wz],mult(c,.77+.20*R()+.04*j)));}
 if(j)for(let k=0;k<n;k++){let l=(k+1)%n;b.q(prev[l],prev[k],ring[k],ring[l]);}
 prev=ring;}let center=b.v([x+sx*skew,WATER+h*1.01,z+.1*sz],sc.moss);for(let k=0;k<n;k++)b.i.push(center,prev[(k+1)%n],prev[k]);
}
// Small architectural and civil-engineering landmarks, batched into the
// already allocated prop mesh. No individual scene nodes or new textures.
function tri(b,a,c,d,col){const i=b.v(a,col);b.v(c,col);b.v(d,col);b.i.push(i,i+1,i+2);}
function roadStrip(b,z0,z1,step,lo,hi,y,col){for(let z=z0;z<z1-.001;z+=step){const q=Math.min(z1,z+step),a=lo(z),c=hi(z),d=lo(q),e=hi(q);b.face([roadX(z)+a,y(a,z),z],[roadX(z)+c,y(c,z),z],[roadX(q)+e,y(e,q),q],[roadX(q)+d,y(d,q),q],col);}}
function woodBench(b,o,z){
 const x=roadX(z)+o,y=terrainAt(b,o,z)+.045,wood=tint(0x8d7451),metal=tint(0x555a55);
 // Faces seaward, seat and three narrow back slats.
 for(const q of [-.85,.85]){const zz=z+q,top=y+.505,foot=Math.min(y-.045,terrainAt(b,x-roadX(zz),zz)-.04);box(b,x,(foot+top)*.5,zz,.16,top-foot,.19,metal);}
 box(b,x,y+.49,z,.46,.11,2.02,wood);
 for(const a of [.72,.94,1.16])box(b,x+.205,y+a,z,.09,.15,2.06,wood);
}
function coastalHouse(b,o,z,w,d,h,wall,roof,seed,shop=false){
 const X=roadX(z)+o,Y=terrainAt(b,o,z),angle=-Math.atan(roadSlope(z)),ca=Math.cos(angle),sa=Math.sin(angle),p=(x,y,k)=>[X+x*ca+k*sa,Y+y,z-x*sa+k*ca];
 const bx=(x,y,k,a,c,e,col,tag=false)=>{const q=p(x,y,k);box(b,q[0],q[1],q[2],a,c,e,col,angle,tag);};
 const stone=tint(0xb0a796),trim=tint(0xe2d8c2),shadow=tint(0x394d50),glass=tint(0x6d8a91),roofDark=mult(roof,.75),wood=tint(0x6f7b72);
 // Raised, stepped foundation conceals the natural hillside grade.
 let base=-1.12;for(const dx of [-w*.5-.26,w*.5+.26])for(const dz of [-d*.5-.275,d*.5+.275]){const q=p(dx,0,dz);base=Math.min(base,terrainAt(b,q[0]-roadX(q[2]),q[2])-Y-.10);}bx(0,(base+.265)*.5,0,w+.52,.265-base,d+.55,stone,true);bx(0,h*.5,0,w,h,d,wall,3);
 bx(0,h-.03,0,w+.19,.21,d+.16,trim);
 const a=w*.5+.38,l=d*.5+.39,y=h+.15,peak=h+1.48+Math.min(w*.16,.55);
 const rise=Math.hypot(a,peak-y)/2,run=l;
 b.mappedFace([p(-a,y,-l),p(0,peak,-l),p(0,peak,l),p(-a,y,l)],roof,[[0,0],[0,rise],[run,rise],[run,0]],4);
 b.mappedFace([p(0,peak,-l),p(a,y,-l),p(a,y,l),p(0,peak,l)],roofDark,[[0,rise],[0,0],[run,0],[run,rise]],4);
 b.tri(p(-w/2,h,-d/2),p(0,peak-.07,-d/2),p(w/2,h,-d/2),wall,{plane:'xy',scale:1,tag:3});
 b.tri(p(w/2,h,d/2),p(0,peak-.07,d/2),p(-w/2,h,d/2),wall,{plane:'xy',scale:1,tag:3});
 bx(0,peak-.015,0,.115,.12,2*l,roofDark);
 // Rain gutters, flue and original roof seam bands.
 for(const side of [-1,1])bx(side*a,y-.04,0,.13,.11,2*l,roofDark);
 for(let k=-l+.48;k<l-.3;k+=Math.max(1.2,d/6)){const c=mult(roof,1.08);b.face(p(-a,y+.024,k),p(0,peak+.024,k),p(0,peak+.024,k+.075),p(-a,y+.024,k+.075),c);}
 bx(w*.22,h+1.28,-d*.19,.55,1.55,.67,wall,3);bx(w*.22,h+2.03,-d*.19,.74,.16,.83,stone);
 function window(s,k,wy,ww=.98,wh=.90){
  const e=s*(w*.5+.052);bx(e,wy,k,.13,wh+.19,ww+.18,trim);bx(e+s*.078,wy,k,.047,wh,ww,shadow);
  const occupied=h2(seed,Math.round(k*20+wy*13),744)>.48,shade=h2(seed,Math.round(k*37),749);
  bx(e+s*.104,wy+.11,k,.022,wh*.64,ww*.80,glass,occupied?5:false);
  if(!shop||wy>2.8){const shutter=tint(shade>.5?0x43655e:0x675d49);for(const q of [-1,1]){
   bx(e+s*.105,wy,k+q*(ww*.5+.19),.085,wh+.10,.34,shutter);
   for(let a=0;a<5;a++)bx(e+s*.164,wy-wh*.39+a*wh*.175,k+q*(ww*.5+.19),.027,.036,.29,mult(shutter,1.27));
  }}

  bx(e+s*.12,wy,k,.035,wh,.08,trim);bx(e+s*.12,wy,k,.035,.058,ww,trim);
  bx(e+s*.15,wy-wh*.55,k,.24,.087,ww+.28,trim);
 }
 // The roadside façade and opposite return are detailed; no interior load.
 const rows=h>4.6?[1.45,h-1.32]:[1.48], count=d>8?4:3;
 for(let r=0;r<rows.length;r++)for(let i=0;i<count;i++){const k=(i-(count-1)/2)*d/(count+.42);if(shop&&r===0&&i===1)continue;window(-1,k,rows[r],shop&&r===0?1.44:.95,shop&&r===0?1.55:.91);if((i+r)%2===0)window(1,k,rows[r]);}
 // Front door, stoop, canopy and three timber posts make the shops recognisable.
 bx(-w*.5-.09,.99,d*.16,.09,2.0,.96,wood);bx(-w*.5-.29,.14,d*.16,.63,.25,1.36,stone,true);
 bx(-w*.5-.153,1.03,d*.16+.33,.045,.095,.048,tint(0xbb9467));bx(-w*.5-.16,1.47,d*.16,.027,.61,.48,shadow,5);
 for(const k of [-d*.30,d*.39]){bx(-w*.5-.41,.18,k,.52,.41,.52,tint(0x98765a));bx(-w*.5-.41,.46,k,.45,.20,.45,sc.moss);}

 if(shop){bx(-w*.5-.72,2.47,0,1.63,.22,d*.82,roof);
  for(const k of [-d*.35,0,d*.35])bx(-w*.5-1.38,1.25,k,.13,2.42,.13,wood);
  for(const k of [-d*.28,d*.28])bx(-w*.5-1.46,2.68,k,.16,.34,d*.43,tint(seed%2?0xa85f45:0x52716a));
 }else if(h>4.6){bx(-w*.5-.43,h*.51,d*.12,.93,.19,2.72,stone);for(const k of [-1.24,-.62,0,.62,1.24])bx(-w*.5-.89,h*.51+.52,d*.12+k,.08,.91,.08,trim);bx(-w*.5-.89,h*.51+.98,d*.12,.095,.105,2.68,trim);}
}
const overlookSurface=(o,z)=>Math.max(roadY(z)-.018,ground(o,z)+.061);
function overlook(b,zc,mobile){
 const a=zc-54,end=zc+54,pave=tint(0x92918b);
 // Align the shoulder's six-metre longitudinal sections to the actual road
 // mesh. All stripes and furniture use the same grade-aware surface.
 roadStrip(b,a,end,6,z=>-8.05,z=>-8.06-10.1*lookoutWeight(z),overlookSurface,pave);
 // Seal both little embankment faces into the actual hillside.
 for(let z=a;z<end;z+=6){const q=Math.min(end,z+6);
  for(const off of [k=>-8.05,k=>-8.06-10.1*lookoutWeight(k)]){
   const o=off(z),r=off(q),x=roadX(z)+o,xx=roadX(q)+r,h=overlookSurface(o,z),hh=overlookSurface(r,q);
   b.face([x,Math.min(h-.06,terrainAt(b,o,z))-.05,z],[xx,Math.min(hh-.06,terrainAt(b,r,q))-.05,q],[xx,hh,q],[x,h,z],sc.gravel);
  }
 }
 if(mobile)return;
 const stripe=tint(0xe0d5b9);
 // Angled visitor bays: visual roadside infrastructure only; player lane boundaries unchanged.
 for(let i=0;i<7;i++){const z=zc-17+i*5;
  const p=(o,k)=>[roadX(k)+o,overlookSurface(o,k)+.027,k];
  b.face(p(-12.2,z),p(-12.2,z+.115),p(-17.7,z+2.52),p(-17.7,z+2.4),stripe);}
 for(const z of [zc-17,zc+1,zc+17])woodBench(b,-18.35,z);
 const x=roadX(zc)-17.1,y=overlookSurface(-17.1,zc),stone=tint(0xb4a58f),timber=tint(0x675642),cover=tint(0x777565);
 // A compact, low ocean shelter with stone plinth, timber beams, open sides.
 let plinth=y-.08;for(const dx of [-1.4,1.4])for(const dz of [-2.45,2.45])plinth=Math.min(plinth,terrainAt(b,x+dx-roadX(zc+dz),zc+dz)-.07);
 box(b,x,(plinth+y+.21)*.5,zc,2.8,y+.21-plinth,4.9,stone);for(const a of [-1.13,1.13])for(const q of [-2.12,2.12]){box(b,x+a,y+.36,zc+q,.34,.72,.34,stone);box(b,x+a,y+1.69,zc+q,.15,2.17,.15,timber);}
 box(b,x,y+2.81,zc,3.26,.21,5.3,cover);box(b,x,y+2.58,zc,2.68,.16,4.7,timber);
 for(let i=0;i<8;i++)box(b,x,y+2.94,zc-2.34+i*.67,3.31,.065,.13,mult(cover,1.09));
 // Stone information monument, refuse bin, and a visitor viewpoint telescope.
 let zx=zc+24,xx=roadX(zx)-16.4,yy=overlookSurface(-16.4,zx);
 box(b,xx,yy+.37,zx,1.56,.82,.78,stone);box(b,xx,yy+.87,zx,1.63,.19,.87,sc.shale);
 box(b,xx+.85,yy+.47,zx+1.12,.42,.94,.43,sc.dark);box(b,xx-.73,yy+.55,zx-2.2,.22,1.11,.22,sc.steel);
 box(b,xx-.90,yy+1.12,zx-2.2,.58,.25,.28,sc.steel,-.2);
}
function village(b,zc,mobile,id){
 const colors=[tint(0xe0d3b1),tint(0xd4b98d),tint(0xcecebd),tint(0xb6bfb2)],roofs=[tint(0x8b6550),tint(0x746e60),tint(0x9b6746)];
 if(mobile){cabin(b,22,zc,1.1);return;}
 // Stone forecourt and retaining edge taper into the hillside.
 roadStrip(b,zc-40,zc+40,4,z=>11.2,z=>31.4,(o,z)=>ground(o,z)+.042,tint(0xb7ab91));
 for(let n=0;n<12;n++){let z=zc-38+n*6.6,x=roadX(z)+34.2,y=terrainAt(b,34.2,z);box(b,x,y+.46,z,.62,1.24,6.55,mult(sc.stone,.92+hashSeed(id+n)*.12),-Math.atan(roadSlope(z)),true);}
 const houses=[[-29,21.7,7.0,9.2,5.5,true],[-9,19.1,6.7,8.8,3.3,true],[12,24.3,8.2,10.7,5.1,false],[31,21.8,7.5,9.6,3.6,false]];
 for(let i=0;i<houses.length;i++){const [z,o,w,d,h,shop]=houses[i];coastalHouse(b,o,zc+z,w,d,h,colors[i%4],roofs[(i+Math.abs(id))%3],id+i,shop);}
 // Narrow stone wall between the roadside footpath and the hill village.
 for(let i=0;i<13;i++){let z=zc-36+i*5.7,x=roadX(z)+10.9,y=terrainAt(b,10.9,z);if(i===4||i===8)continue;box(b,x,y+.23,z,.40,.52,5.55,sc.stone,-Math.atan(roadSlope(z)),true);box(b,x,y+.53,z,.49,.12,5.55,sc.white,-Math.atan(roadSlope(z)));}
 for(let i=0;i<4;i++){const z=zc-29+i*19,x=roadX(z)+12.35,y=terrainAt(b,12.35,z);box(b,x,y+1.53,z,.09,3.15,.09,sc.dark);box(b,x+.16,y+3.16,z,.39,.16,.24,sc.steel);box(b,x+.16,y+3.06,z,.23,.105,.19,sc.white);}
}
function roadsideMasonry(b,id,z0,kind){
 if(kind==='village'||kind==='viaduct'||kind==='harbour')return;
 if(kind!=='overlook'&&h2(id,182,4)>.43)return;
 const mid=z0+(kind==='overlook'?136:77+36*h2(id,185,4)),width=29+22*h2(id,187,4),start=mid-width*.5,end=mid+width*.5;
 // Retaining walls belong in gentle approach cuts, never suspended on
 // the newly sculpted sheer natural cliff face.
 if(rightCut(mid).weight>.48)return;
 let off=12.4,best=-Infinity;
 for(const o of [11.9,13.1,14.5,15.7]){const diff=terrainAt(b,o+.75,mid)-terrainAt(b,o-.65,mid);if(diff>best){best=diff;off=o;}}
 if(kind!=='overlook'&&best<.29)return;
 function section(z){
  const taper=sm(0,8,z-start)*sm(0,8,end-z),x=roadX(z)+off-.38,bottom=terrainAt(b,off-.46,z)-.13;
  const h=clamp(terrainAt(b,off+.61,z)-bottom+.39,.47,1.72),top=bottom+.28+h*.72*taper,back=roadX(z)+off+.12;
  return [[x,bottom,z],[x,top,z],[back,top-.065,z],[back,bottom-.03,z]];
 }
 for(let z=start;z<end-.01;z+=3.8){const q=Math.min(end,z+3.8),a=section(z),d=section(q),c=mult(sc.stone,.91+.07*h2(Math.floor(z),id,41));
  b.face(a[0],d[0],d[1],a[1],c,'zy');b.face(a[1],d[1],d[2],a[2],mult(sc.white,.94));b.face(a[2],d[2],d[3],a[3],mult(c,.83),'zy');
  if(Math.floor((z-start)/3.8)%5===2){const m=(z+q)*.5,el=section(m),px=el[0][0]-.024,yy=el[0][1]+.18;box(b,px,yy,m,.052,.14,.28,sc.shale,-Math.atan(roadSlope(m)));}
 }
 const a=section(start),d=section(end);b.face(a[0],a[1],a[2],a[3],sc.stone,'xy');b.face(d[3],d[2],d[1],d[0],sc.stone,'xy');
}
const hashSeed=n=>h2(n,43,97);
function seaArch(b,zc,id){
 const R=rng(id,887),x=roadX(zc)-86,z=zc-9,n=18,m=9,H=20+R()*6,span=15+R()*4,depth=6.6+R()*2.6;let bases=[];
 // Bridge-like sea arch silhouette with a true open hole, weathered facets,
 // narrower crown, and submerged footings; its opening faces the road.
 for(let j=0;j<=n;j++){let a=PI*j/n,cx=x+span*Math.cos(a),cy=WATER-1.15+H*Math.sin(a),rr=(4.15+1.4*Math.abs(Math.cos(a)))*(1+.13*Math.sin(j*1.9+id)),row=[];
  let nx=Math.cos(a),ny=Math.sin(a);
  for(let k=0;k<m;k++){let v=k*TAU/m,t=rr*(.82+.26*R()),xx=cx+nx*Math.cos(v)*t,yy=cy+ny*Math.cos(v)*t,zz=z+Math.sin(v)*depth*(.78+.22*R());
   let col=blend(sc.shale,sc.stone,.31+.26*Math.sin(yy*.58+zz*.29)+.27*R());if(yy>WATER+H*.80&&k<3)col=blend(col,sc.moss,.15);row.push(b.v([xx,yy,zz],mult(col,.85+.23*R())));}
  if(j)for(let k=0;k<m;k++){let l=(k+1)%m;b.q(bases[k],bases[l],row[l],row[k]);}bases=row;
 }
 seaStack(b,x-span-3,z+3,6,9,4.6,id*7+11);seaStack(b,x+span+4,z-4,6.1,7.2,5.8,id*7+12);
}
function viaduct(b,zc,mobile){
 const concrete=tint(0xa3a39a),side=tint(0x777e79),dark=tint(0x676f6a),dz=6,begin=zc-60,end=zc+60;
 // Same 6m station grid as BOTH road quality meshes; exactly the same
 // curvature and grade interpolation, no coplanar fighting/edge gaps.
 roadStrip(b,begin,end,dz,()=>-8.42,()=>8.42,(_o,z)=>roadY(z)-.032,concrete);
 roadStrip(b,begin,end,dz,()=>-8.42,()=>8.42,(_o,z)=>roadY(z)-1.15,dark);
 for(let z=begin;z<end-.001;z+=dz){const q=Math.min(end,z+dz),y=roadY(z),yq=roadY(q);
  for(const off of [-8.42,8.42]){b.face([roadX(z)+off,y-1.15,z],[roadX(q)+off,yq-1.15,q],[roadX(q)+off,yq-.032,q],[roadX(z)+off,y-.032,z],side);
   if(!mobile)b.face([roadX(z)+off,y-.25,z],[roadX(q)+off,yq-.25,q],[roadX(q)+off,yq-.12,q],[roadX(z)+off,y-.12,z],concrete);}
 }
 // Real sea-floor footings, vertically level columns (not tilted), crossheads
 // following each local deck height, and buried approach abutments.
 for(const d of (mobile?[-26,0,26]:[-40,-20,0,20,40])){
  const z=zc+d,x=roadX(z),y=roadY(z),turn=-Math.atan(roadSlope(z)),base=WATER-3.6,height=y-1.04-base;
  box(b,x,base+height*.5,z,mobile?3.3:4.2,height,2.38,dark,turn);
  box(b,x,y-1.54,z,12.4,1.05,2.65,concrete,turn);
  if(!mobile){for(const o of [-5.1,5.1])box(b,x+o,y-1.22,z,1.15,.55,2.9,side,turn);}
 }
 for(const d of [-55,55]){
   const z=zc+d,y=roadY(z),base=Math.min(y-1.65,ground(-8.35,z),ground(8.35,z))-.5;
   box(b,roadX(z),(base+y-.35)*.5,z,16.85,y-.35-base,2.65,dark,-Math.atan(roadSlope(z)));
 }
 rail(b,begin,end,8.38,mobile);
}
function harbour(b,zc,id){
 // A small working coastal pier, shoreline boathouses, and original hull
 // silhouettes. Geometry stays well outside the road and traffic lanes.
 const x=roadX(zc)-cliffEdge(zc)-13.5,z=zc+4,y=WATER+.77,timber=tint(0x92795c),wood=tint(0x554f42),pale=tint(0xd5cdb6);
 box(b,x-13,y,z,27,.47,4.7,timber);
 // Touch the actual coast, not a guessed point. A modest timber landing
 // connects the pier to the nearest dry shoreline with founded posts.
 const shore=shorelineOffset(z,b.surface);
 if(shore!==null){
  const xa=x+.30,xb=roadX(z)-shore+1.55,y0=y+.235,y1=terrainAt(b,xb-roadX(z),z)+.055;
  const len=xb-xa;
  if(len>0.20){
   const a=[xa,y0,z-1.36],c=[xb,y1,z-1.36],d=[xb,y1,z+1.36],e=[xa,y0,z+1.36];
   b.face(a,c,d,e,timber);for(const side of [-1,1]){const k=z+side*1.36;b.face([xa,y0-.20,k],[xb,y1-.20,k],[xb,y1,k],[xa,y0,k],wood);}
   for(let f=.28;f<.91;f+=.48){const xx=mix(xa,xb,f),yy=mix(y0,y1,f),base=Math.min(terrainAt(b,xx-roadX(z),z),WATER-1.7);for(const side of [-1,1])box(b,xx,(base+yy)*.5,z+side*1.04,.24,yy-base,.26,wood);}
  }
 }
 const pile=(xx,zz,w,d)=>{const base=Math.min(WATER-2.25,terrainAt(b,xx-roadX(zz),zz)-.12),top=y+.1;box(b,xx,(base+top)*.5,zz,w,top-base,d,wood);};
 for(let i=0;i<9;i++){let xx=x-i*3.18;for(const q of [-1.84,1.84])pile(xx,z+q,.29,.32);box(b,xx,y+.30,z,.075,.045,4.67,mult(timber,.78));}
 box(b,x-28.4,y,z,5.8,.48,18.1,timber);for(let i=0;i<6;i++)for(const a of [-2.24,2.24])pile(x-28.4+a,z-7.7+i*3.0,.28,.32);
 function boat(xx,zz,paint){
  const r=3.38,w=1.33,base=WATER+.19,a=[xx,base+.38,zz-r],l=[xx-w,base+.21,zz-r*.21],rr=[xx+w,base+.21,zz-r*.21],tl=[xx-w*.82,base+.16,zz+r],tr=[xx+w*.82,base+.16,zz+r],keel=[xx,base-.42,zz+.8];
  tri(b,a,l,keel,paint);tri(b,a,keel,rr,mult(paint,.85));tri(b,l,tl,keel,mult(paint,.80));tri(b,rr,keel,tr,mult(paint,.75));b.face(tl,tr,rr,l,pale);tri(b,a,l,rr,pale);
  box(b,xx,base+.64,zz+.82,.94,.38,1.29,sc.shale);box(b,xx,base+1.34,zz+.91,.09,1.44,.09,wood);
 }
 boat(x-21.3,z-5.7,tint(0x708b86));boat(x-32.6,z+7.3,tint(0xa8684d));boat(x-32.6,z-3.4,tint(0xd8d0b5));
}
function foamMaterial(){return new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,uniforms:{uTime:{value:0},uDay:{value:1}},vertexShader:`
varying vec2 fUV; varying vec3 fW;
void main(){fUV=uv;fW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(fW,1.);}
`,fragmentShader:`
uniform float uTime;uniform float uDay;varying vec2 fUV;varying vec3 fW;
void main(){float t=uTime, x=fUV.x, z=fW.z;
float turn=.32+.16*sin(z*.13+t*.29)+.08*sin(z*.6+t*.45);
float stripe=exp(-abs(x-turn)*14.)+.37*exp(-abs(x-turn-.31)*17.);
float grit=.57+.42*sin(z*.63+t*.58+sin(z*1.6+2.2*x));
float alpha=stripe*grit*(1.-smoothstep(90.,330.,length(cameraPosition-fW)))*.72;
gl_FragColor=vec4(vec3(.69,.79,.69)*(.5+.5*uDay),alpha);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});}
const seaSign=tint(0x467e78);
function terrainOffsets(z,mobile,cut=null){
 const edge=cliffEdge(z),be=beachWidth(z);
 if(mobile)return [-edge-36,-edge-9-be,-edge-5.6,-edge-4.4,-edge-3,-edge,-8.3,-7.25,7.25,8.3,10.3,13,16,22,32,52,83,130,220,380,650,1000,1620];
 const t=(cut||rightCut(z)).toe;
 // Extra cross-sections sit where the natural rock beds actually turn.
 // Inner 8cm overlap keeps a watertight shoulder against the 6m road grid.
 return [-edge-47,-edge-19-be,-edge-9-be,-edge-5.6,-edge-4.4,-edge-3.0,-edge-1.55,-edge,-(edge+8.3)/2,-8.3,-7.42,
  7.42,8.3,mix(8.3,t,.5),t-.30,t+.20,t+.62,t+1.05,t+1.55,t+2.05,t+2.58,t+3.16,t+3.76,t+4.46,t+5.25,t+6.6,t+8.8,t+11.8,t+15.8,t+21.8,
  41,54,70,94,125,166,216,288,380,505,680,910,1250,1870];
}
function drawTerrain(tile,z0,mobile=false){
 const land=tile.ground,road=tile.road,count=mobile?16:96;
 if(!mobile)land.cliff=[];
 tile.terrainCount=count;tile.terrainStep=L/count;tile.terrainStride=terrainOffsets(z0,mobile).length;
 for(let j=0;j<=count;j++){
  const z=z0+L*j/count,rx=roadX(z),cut=mobile?null:rightCut(z),os=terrainOffsets(z,mobile,cut);
  for(let n=0;n<os.length;n++){
   const o=os[n],vy=terrainHeight(o,z,mobile,cut),tag=mobile?[0,0]:cliffTag(o,z,cut);
   const i=land.v([rx+o,vy,z],terrainAppearance(o,z,vy,mobile,cut,tag));
   if(!mobile)land.cliff.push(...tag);
   if(j&&n&&!(os[n-1]<0&&o>0))land.q(i-os.length-1,i-1,i,i-os.length);
  }
 }
 // Road physics, six-metre stations, 15m width and atlas are identical.
 for(let j=0;j<=32;j++){const z=z0+L*j/32,rx=roadX(z),y=roadY(z),a=road.v([rx-7.5,y,z],white,[0,z/48]),b=road.v([rx+7.5,y,z],white,[1,z/48]);if(j)road.q(a-2,a,b,b-2);}
}
function exactRoadNormals(geo){
 const p=geo.attributes.position,n=geo.attributes.normal;
 for(let i=0;i<p.count;i++){const g=roadGrade(p.getZ(i)),len=Math.hypot(1,g);n.setXYZ(i,0,1/len,-g/len);}
}
// Central differences through BOTH neighbours of a seam give coincident
// terrain lighting normals without increasing the streamed mesh resolution.
function joinTerrainNormals(geo,z0,mobile){
 const step=mobile?12:2,n=geo.attributes.normal;
 for(const [z,row] of [[z0,0],[z0+L,L/step]]){
  const ca=mobile?null:rightCut(z-step),cb=mobile?null:rightCut(z),cc=mobile?null:rightCut(z+step);const a=terrainOffsets(z-step,mobile,ca),b=terrainOffsets(z,mobile,cb),c=terrainOffsets(z+step,mobile,cc);
  for(let i=0;i<b.length;i++){
   const lo=i>0&&Math.sign(b[i-1])===Math.sign(b[i])?i-1:i,hi=i+1<b.length&&Math.sign(b[i+1])===Math.sign(b[i])?i+1:i;
   const dx=b[hi]-b[lo],dy=terrainHeight(b[hi],z,mobile,cb)-terrainHeight(b[lo],z,mobile,cb);
   const tzx=roadX(z+step)+c[i]-roadX(z-step)-a[i],tzy=terrainHeight(c[i],z+step,mobile,cc)-terrainHeight(a[i],z-step,mobile,ca),tzz=2*step;
   const nx=-tzz*dy,ny=tzz*dx,nz=tzx*dy-tzy*dx,len=Math.hypot(nx,ny,nz)||1;
   n.setXYZ(row*b.length+i,nx/len,ny/len,nz/len);
  }
 }
}
// Sample the exact piecewise-linear streamed terrain (A-B-D/B-C-D), not its
// higher-frequency analytic approximation. Plants and rock bottoms remain
// seated on the actual geometry in either tessellation quality.
function tileSurface(tile,z0,x,z){
 const mobile=tile.mobile,count=tile.terrainCount,stride=tile.terrainStride,step=tile.terrainStep;
 if(z<z0||z>z0+L)return terrainHeight(x-roadX(z),z,mobile);
 const p=tile.ground?.p||tile.vergeTerrain,row=Math.min(count-1,Math.floor((z-z0)/step)),f=(z-z0-row*step)/step,r0=row*stride*3,r1=r0+stride*3;
 for(let i=0;i<stride-1;i++){
  const a=r0+i*3,b=r1+i*3,d=a+3,c=b+3;
  const left=mix(p[a],p[b],f),right=mix(p[d],p[c],f);
  if(x<left-1e-6||x>right+1e-6)continue;
  if(i===(mobile?7:10))return roadY(z);
  const diag=mix(p[d],p[b],f),yl=mix(p[a+1],p[b+1],f),yr=mix(p[d+1],p[c+1],f),yd=mix(p[d+1],p[b+1],f);
  if(x<=diag)return mix(yl,yd,clamp((x-left)/Math.max(1e-7,diag-left),0,1));
  return mix(yd,yr,clamp((x-diag)/Math.max(1e-7,right-diag),0,1));
 }
 return terrainHeight(x-roadX(z),z,mobile);
}
function heroSites(tile,z0){
 if(tile.mobile||tile.feature==='viaduct'||tile.feature==='village')return [];
 const out=[];for(let i=0;i<2;i++){
  const z=z0+68+i*105+(h2(tile.id,i,8851)-.5)*12,cut=rightCut(z);
  if(cut.weight<.44||cut.height*cut.weight<7)continue;
  const scaleX=1.00+.58*h2(tile.id,i,8852),scaleY=clamp((cut.height*cut.weight*.86)/10.5,.78,1.30),scaleZ=1.05+.16*h2(tile.id,i,8853);
  const yaw=-PI/2+Math.atan(roadSlope(z))+(h2(tile.id,i,8854)-.5)*.16,co=Math.cos(yaw),si=Math.sin(yaw),o=Math.max(11.22,cut.toe-.22),xx=roadX(z)+o;
  // Measured mesh local bounds: width 10.21, height 10.52, depth 5.28m.
  // Ensure its lowest open-scan boundary is buried along the full footprint.
  let y=Infinity,clear=Infinity;
  for(const a of [-5.024,-2.512,0,2.594,5.188])for(const b of [-3.687,-1.8435,0,.7955,1.591]){
    const x=xx+a*scaleX*co+b*scaleZ*si,zz=z-a*scaleX*si+b*scaleZ*co;
    y=Math.min(y,terrainAt(tile.prop,x-roadX(zz),zz));clear=Math.min(clear,x-roadX(zz)-7.5);}
  if(clear<1.30||!Number.isFinite(y))continue;
  y-=.93;
  out.push({x:xx,y,z,yaw,sx:scaleX,sy:scaleY,sz:scaleZ});
 }
 return out;
}
function makeTile(w,id){
const mobile=w.quality==='low',z0=id*L,z1=z0+L, tile={id,mobile,feature:scenicKind(id),group:new THREE.Group(),foam:new Batch(),ground:new Batch(),road:new Batch(),prop:new Batch(!mobile),sign:new Batch(),plants:[],rocks:[]};
drawTerrain(tile,z0,mobile);const foam=tile.foam;tile.prop.surface=(x,z)=>tileSurface(tile,z0,x,z);
if(!mobile){let prev=-1;
 for(let j=0;j<=48;j++){
  const z=z0+L*j/48,shore=shorelineOffset(z,tile.prop.surface),fade=1-sm(.37,.88,bridgeWeight(z));
  if(shore===null||fade<=.001){prev=-1;continue;}
  const x=roadX(z)-shore,i=foam.v([x+.46*fade,WATER+.08,z],white,[0,z*.25]);
  foam.v([x-4.6*fade,WATER+.08,z],white,[1,z*.25]);if(prev>=0)foam.q(prev,prev+1,i+1,i);prev=i;
 }
}
const props=tile.prop,pr=rng(id,33);rail(props,z0,z1,-8.38,mobile);
for(let i=0;i<4;i++){let z=z0+(i+.5)*48,x=roadX(z)+8.45,y=terrainAt(props,8.45,z),sl=roadSlope(z);
 if(tile.feature==='viaduct'&&Math.abs(z-(z0+L*.5))<60)continue;box(props,x,y+.48,z,.13,.96,.15,sc.white,-Math.atan(sl));box(props,x,y+.82,z+.08,.09,.12,.045,sc.amber,-Math.atan(sl));}
if(((id%5)+5)%5===0){let z=z0+(tile.feature==='viaduct'?22:91),rx=roadX(z),o=10.20,y=terrainAt(props,o,z);for(const add of [-1.65,1.65])box(props,rx+o+add,y+1.86,z,.105,3.74,.12,sc.steel);
let x=rx+o,cy=y+3.30,xl=x-2.24,xr=x+2.24;let yp=cy-.745,yt=cy+.745;photoPlane(tile.sign,[[xl,yp,z+.03],[xr,yp,z+.03],[xr,yt,z+.03],[xl,yt,z+.03]]);box(props,x,cy,z-.022,4.52,1.54,.055,seaSign);}
if(((id%16)+16)%16===14&&tile.feature!=='overlook'&&tile.feature!=='viaduct'){let z=z0+104,off=-cliffEdge(z)+2.6;lighthouse(props,off,z);}
if(((id%13)+13)%13===9&&tile.feature!=='village'&&tile.feature!=='viaduct'){let z=z0+42;for(let k=0;k<3;k++){cabin(props,33+k*3.7,z+k*16,.88+pr()*.23);}}
if(((id%8)+8)%8===6){const zz=z0+99,xx=roadX(zz)-72-pr()*55;
  seaStack(props,xx,zz,8+pr()*6,13+pr()*14,13+pr()*12,id*31-1);
  seaStack(props,xx-11,zz+29,4.8,7.3,8.2,id*31-2);
  seaStack(props,xx-14,zz-37,3.95,8.7,6.6,id*31-3);
 }
 if(((id%17)+17)%17===14){const zz=z0+71,xx=roadX(zz)-365;seaStack(props,xx,zz,54,105,31,id+87);seaStack(props,xx+36,zz-50,27,54,24,id+88);}
const zc=z0+L*.5;
if(tile.feature==='overlook')overlook(props,zc,mobile);
if(tile.feature==='village')village(props,zc,mobile,id);
if(tile.feature==='viaduct')viaduct(props,zc,mobile);
if(!mobile&&tile.feature==='arch')seaArch(props,zc,id);
if(!mobile&&tile.feature==='beacon'){lighthouse(props,-cliffEdge(zc)+2.0,zc);cabin(props,-cliffEdge(zc)+4.7,zc+9,.72);}
if(!mobile&&tile.feature==='harbour')harbour(props,zc,id);
if(!mobile)roadsideMasonry(props,id,z0,tile.feature);
// Smaller sea-worn headlands scattered between the larger landmark islands.
// The first coastal overlook has a visible offshore shoulder/headland beyond
// its rail, while later outcrops vary in shape without cluttering the sea.
if(!mobile&&tile.feature!=='arch'&&tile.feature!=='viaduct'&&(id===-1||(((-id%9)+9)%9===4))){
 const zz=zc-9,off=cliffEdge(zz)+14+9*h2(id,627,4),xx=roadX(zz)-off;
 seaStack(props,xx,zz,8+4*h2(id,628,4),11+6*h2(id,629,4),12.8+5.8*h2(id,630,4),id*19+8);
 seaStack(props,xx-10.8,zz+14,4.6,6.8,6.4+2*h2(id,631,4),id*19+9);
}

function plant(slot,o,z,width,height,rot){const pigment=.85+.15*pr();if((mobile&&slot>=5)||reservedScenery(o,z))return;
 // A billboard's offset changes with both its X and Z extent on bends.
 // Bound the entire crossed card in BOTH tiers: no vehicle-lane foliage.
 const clear=(Math.abs(o)-7.82)*2/1.10;if(clear<width){if(clear<width*.54)return;const scale=clear/width;width*=scale;height*=scale;}
 const x=roadX(z)+o,y=tileSurface(tile,z0,x,z);if(y<=WATER+.28)return;
 if(!mobile&&o>8.5&&o<40){
  const slope=Math.abs(tileSurface(tile,z0,x+.43,z)-tileSurface(tile,z0,x-.43,z))/.86;
  if(slope>(slot<5?1.03:slot===5?1.58:1.78))return;
 }
 tile.plants.push([slot,x,y-.05,z,width,height,rot,pigment]);}
for(let i=0;i<80;i++){let z=z0+pr()*L;const coastal=mobile?.17:.13+.055*noise(z*.002,7,31);let left=pr()<coastal,e=cliffEdge(z),off=left?-mix(10.8,Math.max(11,e-1.1),pr()):12+Math.pow(pr(),1.43)*120;
 if(!mobile&&!left&&i%3===0){
  const group=Math.floor(i/3)%3,center=z0+L*(group+.5)/3+(h2(id,group,83)-.5)*15;
  z=clamp(center+(h2(id,i,219)-.5)*47,z0+1,z1-1);
  off=clamp(23+69*h2(id,group,97)+(h2(id,i,220)-.5)*36,14,119);
 }
 if(!left&&noise(off*.015,z*.005,27)<.24)continue;
 let v=pr(),split=mobile?.51:clamp(.36+.43*noise(z*.0014,off*.008,68)+(left?.12:0)-(tile.feature==='grove'?.22:0),.17,.89),slot=v<split?Math.floor(pr()*3):3+Math.floor(pr()*2),height=(slot<3?5.0:7.6)+pr()*8.8;
 if(left&&pr()<(mobile?.48:.64)){slot=5;height=1.1+3.0*pr();}
 if(!mobile&&left&&slot<5)height*=.76+.16*h2(id,i,33);
 if(!left&&off<19&&ground(off,z)-roadY(z)>4&&pr()<.6)continue;
 plant(slot,off,z,height*(slot<3?1.09:slot===5?1.55:.64),height,pr()*TAU);
}
for(let i=0;i<172;i++){let z=z0+pr()*L;const left=pr()<.49,e=cliffEdge(z);let o=left?-mix(8.78,Math.max(9,e-.4),pr()):8.8+Math.pow(pr(),1.5)*27;const slot=pr()<.27?5:pr()<.65?6:7,sz=slot===5?.42+pr()*1.4:.3+pr()*.66;
 if(!mobile&&i%3===0){const group=Math.floor(i/3)%5,center=z0+L*(group+.5)/5;z=clamp(center+(h2(id,i,662)-.5)*18,z0+.8,z1-.8);if(!left)o=clamp(9.7+20*h2(id,group,663)+(h2(id,i,665)-.5)*3.4,9.65,34);else o=-mix(9.6,Math.max(10,cliffEdge(z)-.65),h2(id,group,664));}
 plant(slot,o,z,sz*(slot===5?1.4:1.2),sz,pr()*TAU);}
// Deliberate vegetation bands: gravel beside asphalt, thriving shrubs and
// wildflowers at the foot, then smaller hanging patches on upper ledges.
if(!mobile)for(let i=0;i<285;i++){
 const z=z0+L*(i+.5)/285+(h2(id,i,916)-.5)*.62,profile=rightCut(z);
 if(profile.weight<.18)continue;
 const cluster=.66+.34*noise(z*.052,17,917);
 if(h2(id,i,918)>cluster)continue;
 const ledge=i%9===0,o=ledge?profile.toe+5.5+2.1*h2(id,i,919):Math.max(8.9,profile.toe-.42-2.05*h2(id,i,920));
 const r=h2(id,i,921),slot=r<.35?5:r<.67?6:7;
 const size=(slot===5?.44:.28)+h2(id,i,922)*(slot===5?1.05:.62);
 plant(slot,o,z,size*(slot===5?1.48:1.19),size,h2(id,i,923)*TAU);
}
for(let i=0;i<32;i++){const z=z0+pr()*L,e=cliffEdge(z),left=i%3!==0;let off=left?-(e+4+Math.pow(pr(),.72)*31):11+pr()*38;let sz=left?1.25+Math.pow(pr(),2)*3.8:.6+pr()*2.1;
 // A handful of small irregular stones visually anchor the near shoulder.
 // Keep each outside the asphalt with physical clearance for its size.
 if(!mobile&&!left&&i%6===0){off=10.25+3.9*h2(id,i,284);sz=.35+.77*h2(id,i,285);}
 const x=roadX(z)+off,y=tileSurface(tile,z0,x,z),deep=y<WATER;let rx=sz*(.9+pr()*.61),ry=sz*(.44+pr()*.7),rz=sz*(1+pr()*.9);const a=pr()*TAU,q=pr()-.5;
 {const f=Math.min(1,(Math.abs(off)-8.2)/(1.60*Math.max(rx,rz)));if(f<.25)continue;rx*=f;ry*=f;rz*=f;sz*=f;}
 // Do not suspend boulders above underwater ground to make them visible.
 // Tall nearshore outcrops may instead break the water naturally.
 if(deep&&y+ry<WATER+.12&&y>WATER-6.3){
  const desired=WATER-y+.55+.33*sz,cap=2.25*Math.max(rx,rz);
  ry=Math.max(ry,Math.min(desired,cap));
 }
 const sheer=!mobile&&off>8.5&&off<40&&Math.abs(tileSurface(tile,z0,x+.52,z)-tileSurface(tile,z0,x-.52,z))>1.30;
 if(!sheer&&!reservedScenery(off,z)&&(!deep||y-.12*sz+ry>WATER-.2))tile.rocks.push([x,y-.12*sz,z,rx,ry,rz,a,q]);}
// Dark contact patches under mature trees keep them grounded without shadow maps.
const shadow=tint(0x5c684e);
if(!mobile)for(let n=0;n<tile.plants.length;n++){const [slot,x,y,z,width,height]=tile.plants[n];if(slot>=5)continue;const o=x-roadX(z),s=width*.16;if(z-s<z0||z+s>z1||Math.abs(tileSurface(tile,z0,x+s,z)-tileSurface(tile,z0,x-s,z))>1.5)continue;
 let i=props.v([x,y+.071,z],mult(shadow,.78));for(let k=0;k<=6;k++){const a=-k*TAU/6,xx=x+s*Math.cos(a),zz=z+s*Math.sin(a)*.8,off=xx-roadX(zz),sy=tileSurface(tile,z0,xx,zz);props.v([xx,sy+.027,zz],blend(shadow,landColor(off,zz,sy),.79));if(k)props.i.push(i,i+k,i+k+1);}}
function mesh(b,mat){if(!b.i.length)return;const geo=b.geo();if(b===tile.road)exactRoadNormals(geo);else if(b===tile.ground){joinTerrainNormals(geo,z0,mobile);if(!mobile)tile.vergeTerrain=geo.attributes.position.array;}const o=new THREE.Mesh(geo,mat);o.receiveShadow=!mobile&&(mat===w.landMat||mat===w.roadMat);o.castShadow=false;o.matrixAutoUpdate=false;o.updateMatrix();tile.group.add(o);}
tile.heroes=heroSites(tile,z0);mesh(tile.foam,w.foamMat);delete tile.foam;mesh(tile.ground,mobile?w.landMatLow:w.landMat);mesh(tile.road,w.roadMat);mesh(tile.prop,mobile?w.propMat:w.propMatHigh);mesh(tile.sign,w.signMat);delete tile.ground;delete tile.road;delete tile.prop;delete tile.sign;return tile;}
import { CoastalCrags } from './coastal-crags.js';
export class World{
 constructor(scene,quality='high'){
 this.scene=scene;this.quality=quality;this.tiles=new Map();
 this._disposed=false;this._weather={wetness:0,rain:0,mist:0,cloudCover:0};this._massif=null;this._massifUniforms=null;this._massifSky=null;this._roadRequested=false;this._terrainRequested=false;this._cliffRequested=false;this._cliffAttached=false;this._photoAttached=false;this._foliageRequested=false;this._foliagePhotoAttached=false;this._roadNormalRequested=false;this._roadNormalAttached=false;this._masonryRequested=false;this._masonryAttached=false;this._masonryUniforms={uMasonryMap:{value:null},uMasonryMix:{value:0}};
 this._heroRequested=false;this._heroAsset=null;this.heroes=null;this._houseRequested=false;this._houseAttached=false;this._houseUniforms={uHousePlaster:{value:null},uHouseRoof:{value:null},uHouseMix:{value:0},uHouseNight:{value:0}};
 this._assetTextures=new Set();this._photoUniforms={uCoastRock:{value:null},uCoastGround:{value:null},uCoastPhotoMix:{value:0},uCoastCliffAlbedo:{value:null},uCoastCliffNormal:{value:null},uCoastCliffMix:{value:0}};this.root=new THREE.Group();this.root.name='Coastal road and Highlands';scene.add(this.root);
 this.roadMap=asphalt();this.foliageMap=floraAtlas();this.signMap=signTexture();
 this._roadWetUniforms={uRoadWetness:{value:0},uRoadRain:{value:0},uRoadMist:{value:0},uRoadCloud:{value:0},uRoadTime:{value:0},
   uRoadSkyHorizon:{value:new THREE.Color(0xd0e6ee)},uRoadSkyZenith:{value:new THREE.Color(0x4d90c3)},uRoadSkySun:{value:new THREE.Color(0xfff3dc)},uRoadSunDir:{value:new THREE.Vector3(-.65,.67,-.36).normalize()}};
 this._roadRetroUniforms={uRoadLampPosition:{value:new THREE.Vector3()},uRoadLampDirection:{value:new THREE.Vector3(0,0,-1)},uRoadRetroStrength:{value:0}};
 this.foamMat=foamMaterial();this.roadMatLow=lowRoadMaterial(this.roadMap,this._roadRetroUniforms);this.roadMatHigh=wetRoadMaterial(this.roadMap,this._roadWetUniforms,this._roadRetroUniforms);this.roadMat=quality==='low'?this.roadMatLow:this.roadMatHigh;this.landMat=landMaterial(this._photoUniforms);this.landMatLow=new THREE.MeshLambertMaterial({vertexColors:true});this.propMat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});this.propMatHigh=masonryMaterial(this._masonryUniforms,this._photoUniforms,this._houseUniforms);this.signMat=new THREE.MeshLambertMaterial({map:this.signMap,color:this.signMap?0xffffff:0x315846,side:THREE.DoubleSide});
 this.foliageMat=new THREE.MeshBasicMaterial({map:this.foliageMap,side:THREE.DoubleSide,alphaTest:.43,color:this.foliageMap?0xffffff:0x55684a});this.foliageMat.forceSinglePass=true;
 this.foliage=[];this.foliageHigh=[];this.foliageLow=[];for(let s=0;s<8;s++){const hi=planeAtlas(s),lo=s<5?planeAtlas(s,2):null;this.foliageHigh.push(hi);this.foliageLow.push(lo);const im=new THREE.InstancedMesh(quality==='low'&&lo?lo:hi,this.foliageMat,s<5?400:1250);im.count=0;im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);im.frustumCulled=false;this.root.add(im);this.foliage.push(im);}
 this.rockHigh=stoneGeometry();this.rockLow=stoneGeometry(0);this.rocks=new THREE.InstancedMesh(quality==='low'?this.rockLow:this.rockHigh,this.propMat,450);this.rocks.count=0;this.rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.rocks.frustumCulled=false;this.root.add(this.rocks);
 const wg=new THREE.PlaneGeometry(5400,5400);wg.rotateX(-PI/2);
 this.waterGeo=wg;
 // Economy sea: no per-fragment procedural waves, derivative or specular work.
 // A tapered, vertex-colored mesh covers just the visible ocean; standard fog
 // merges it with the same horizon as the terrain. The high shader is unchanged.
 this.waterGeoLow=new THREE.PlaneGeometry(2740,3200,10,8);this.waterGeoLow.rotateX(-PI/2);this.waterGeoLow.translate(-1140,0,0);
 const wp=this.waterGeoLow.attributes.position,cols=[],deep=tint(0x216f7c),shore=tint(0x529da2);for(let i=0;i<wp.count;i++){const x=wp.getX(i),a=Math.exp(-(((x+12)/410)**2));cols.push(...blend(deep,shore,a));}
 this.waterGeoLow.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
 this.waterMat=waterMaterial();this.waterMatLow=new THREE.MeshBasicMaterial({vertexColors:true,color:0xffffff});
 this.water=new THREE.Mesh(quality==='low'?this.waterGeoLow:wg,quality==='low'?this.waterMatLow:this.waterMat);this.water.position.y=WATER;this.water.name='Pacific swell';this.root.add(this.water);
 this._crags=new CoastalCrags(this,{roadX,rightCut,h2});this.obj=new THREE.Object3D();this.col=new THREE.Color();this.elapsed=0;this.zone=Infinity;this.sun=null;this._configureQuality();this.update(0,0,.57);this._loadRoadPhoto();this._loadFoliagePhoto();if(this.quality==='high'){this._loadTerrainPhotos();this._loadRoadNormal();this._loadMasonryPhoto();this._loadCliffPhotos();this._loadHousePhotos();this._loadHero();}
 }
 _loadRoadPhoto(){
  if(this._roadRequested||this._disposed||!this.roadMap||typeof document==='undefined')return;
  this._roadRequested=true;const loader=new THREE.ImageLoader();
  // Local asset. Rendering is never blocked and any failed network/decode
  // simply keeps the procedural road texture with all lane markings intact.
  loader.load(new URL('./assets/environment/clean_asphalt.webp',import.meta.url).href,img=>{
    if(this._disposed)return;
    try{const real=asphalt(img);if(!real||this._disposed){real?.dispose();return;}this.roadMap.image=real.image;this.roadMap.needsUpdate=true;real.dispose();this._photoAttached=true;}catch{/* original atlas remains */}
  },undefined,()=>{});
 }
 _loadRoadNormal(){
  if(this._roadNormalRequested||this._disposed||!this.roadMap||this.quality!=='high'||typeof document==='undefined')return;
  this._roadNormalRequested=true;
  // Three r180 Lambert supports tangent normals without the extra PBR lighting
  // work. Keep the Economy material entirely free of normal-map sampling.
  const loader=new THREE.TextureLoader();let pending=null;
  pending=loader.load(new URL('./assets/environment/asphalt-normal-atlas.webp',import.meta.url).href,map=>{
   if(this._disposed)return;
   const image=map.image;if((image.naturalWidth||image.width)!==512||(image.naturalHeight||image.height)!==1024){if(this._assetTextures.delete(map))map.dispose();return;}
   map.colorSpace=THREE.NoColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;
   this.roadMatHigh.normalMap=map;this.roadMatHigh.normalMapType=THREE.TangentSpaceNormalMap;this.roadMatHigh.normalScale.set(.72,.72);
   this.roadMatHigh.needsUpdate=true;this._roadNormalAttached=true;
  },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();});
  this._assetTextures.add(pending);
 }
 _loadFoliagePhoto(){
  if(this._foliageRequested||this._disposed||!this.foliageMap||typeof document==='undefined')return;
  this._foliageRequested=true;
  // Identical atlas layout and existing texture object: no additional samplers
  // or tree instances. The hand-painted atlas remains the instant fallback.
  const loader=new THREE.ImageLoader();
  loader.load(new URL('./assets/environment/foliage-atlas.webp',import.meta.url).href,img=>{
   if(this._disposed||(img.naturalWidth||img.width)!==1536||(img.naturalHeight||img.height)!==768)return;
   this.foliageMap.image=img;this.foliageMap.needsUpdate=true;this._foliagePhotoAttached=true;
  },undefined,()=>{});
 }
 _loadMasonryPhoto(){
  if(this._masonryRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._masonryRequested=true;const loader=new THREE.TextureLoader();let pending=null;
  pending=loader.load(new URL('./assets/environment/stone_wall_512.webp',import.meta.url).href,map=>{
   if(this._disposed)return;const im=map.image;if((im.naturalWidth||im.width)!==512||(im.naturalHeight||im.height)!==512){if(this._assetTextures.delete(map))map.dispose();return;}
   map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;
   this._masonryUniforms.uMasonryMap.value=map;this._masonryAttached=true;
  },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();});
  this._assetTextures.add(pending);
 }
 _loadTerrainPhotos(){
  if(this._terrainRequested||this._disposed||typeof document==='undefined')return;
  this._terrainRequested=true;const loader=new THREE.TextureLoader(),uniforms=this._photoUniforms;
  for(const [key,file] of [['uCoastRock','rock_06.webp'],['uCoastGround','coast_ground.webp']]){
   let pending=null;
   pending=loader.load(new URL('./assets/environment/'+file,import.meta.url).href,map=>{
     if(this._disposed)return;
     map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;
     uniforms[key].value=map;
     // Partial load is deliberately treated as an absent texture pack.
   },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();});
   this._assetTextures.add(pending);
  }
 }
 _loadCliffPhotos(){
  if(this._cliffRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._cliffRequested=true;const loader=new THREE.TextureLoader(),u=this._photoUniforms;
  for(const [key,file,dim,color] of [['uCoastCliffAlbedo','cliff-strata-albedo.webp',1024,true],['uCoastCliffNormal','cliff-strata-normal.webp',768,false]]){
   let pending=null;
   pending=loader.load(new URL('./assets/environment/'+file,import.meta.url).href,map=>{
    if(this._disposed)return;const im=map.image||{};
    if((im.naturalWidth||im.width)!==dim||(im.naturalHeight||im.height)!==dim){if(this._assetTextures.delete(map))map.dispose();return;}
    map.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;
    u[key].value=map;this._cliffAttached=!!(u.uCoastCliffAlbedo.value&&u.uCoastCliffNormal.value);
   },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();});
   this._assetTextures.add(pending);
  }
 }
 _loadHousePhotos(){
  if(this._houseRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._houseRequested=true;const loader=new THREE.TextureLoader(),u=this._houseUniforms;
  for(const [key,file,dim] of [['uHousePlaster','coastal-plaster.webp',512],['uHouseRoof','coastal-roof.webp',768]]){
   let pending=null;
   pending=loader.load(new URL('./assets/environment/'+file,import.meta.url).href,map=>{
    if(this._disposed)return;const im=map.image||{};
    if((im.naturalWidth||im.width)!==dim||(im.naturalHeight||im.height)!==dim){if(this._assetTextures.delete(map))map.dispose();return;}
    map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;map.needsUpdate=true;u[key].value=map;
    this._houseAttached=!!(u.uHousePlaster.value&&u.uHouseRoof.value);
   },undefined,()=>{if(pending&&this._assetTextures.delete(pending))pending.dispose();});
   this._assetTextures.add(pending);
  }
 }
 _releaseHero(scene){
  const geometries=new Set(),materials=new Set(),textures=new Set();scene?.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});
  for(const g of geometries)g.dispose();for(const m of materials)m.dispose();const images=new Set();for(const t of textures){if(t.image?.close)images.add(t.image);t.dispose();}for(const im of images)im.close();
 }
 _attachHeroModel(scene){
  if(this._disposed||this._heroAsset){this._releaseHero(scene);return false;}
  const parts=[];scene?.traverse(o=>{if(o.isMesh)parts.push(o);});
  const part=parts[0],a=part?.geometry?.attributes;
  if(parts.length!==1||!a?.position||!a.normal||!a.uv||part.geometry.index?.count!==27600||!part.material?.map){
    this._releaseHero(scene);return false;
  }
  part.geometry.computeBoundingBox();const bounds=part.geometry.boundingBox;
  if(bounds.min.x< -5.03||bounds.max.x>5.20||bounds.min.y<-.21||bounds.max.y>10.34||bounds.min.z< -3.70||bounds.max.z>1.60){this._releaseHero(scene);return false;}
  this._heroAsset=scene;const mat=part.material;
  mat.color.setRGB(1,1,1);mat.metalness=0;mat.roughness=1;mat.envMapIntensity=.16;mat.normalScale.set(.83,.83);mat.side=THREE.DoubleSide;
  // The measured rock scan is genuine 3D geometry. A common host-rock
  // material projection gently matches exposure at the embedded edge;
  // its photographed cracks and source tangent normals remain visible.
  mat.onBeforeCompile=sh=>{
   Object.assign(sh.uniforms,this._photoUniforms);
   sh.vertexShader='varying vec3 vHeroWorld,vHeroLocal;\n'+sh.vertexShader;
   sh.vertexShader=sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vHeroLocal=position; vHeroWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
   sh.fragmentShader='varying vec3 vHeroWorld,vHeroLocal; uniform sampler2D uCoastCliffAlbedo; uniform float uCoastCliffMix;\n'+sh.fragmentShader;
   sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    float l=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));vec3 scan=mix(diffuseColor.rgb,l*vec3(1.12,1.08,.94),.58)*2.0;
    if(uCoastCliffMix>.001){
     vec2 hu=vec2(vHeroWorld.z+vHeroWorld.y*.075,vHeroWorld.y+vHeroWorld.x*.039)*.39;
     vec3 hp=mix(texture2D(uCoastCliffAlbedo,hu).rgb,texture2D(uCoastCliffAlbedo,hu*.348+vec2(.31,.63)).rgb,.27);
     float hg=clamp(dot(hp,vec3(.2126,.7152,.0722))/.1133,.33,2.60);
     vec3 host=vec3(.345,.323,.273)*mix(vec3(hg),clamp(hp/vec3(.134,.10945,.0907),vec3(.30),vec3(2.65)),.32);
     float core=(1.-smoothstep(3.5,5.0,abs(vHeroLocal.x)))*smoothstep(.05,.95,vHeroLocal.y)*(1.-smoothstep(9.1,10.3,vHeroLocal.y));
     scan=mix(scan,host,(.28+.47*(1.-core))*uCoastCliffMix);
    }
    diffuseColor.rgb=scan;
   `);
  };mat.customProgramCacheKey=()=>'coast-embedded-rock-1';
  for(const t of [mat.map,mat.normalMap,mat.roughnessMap,mat.aoMap])if(t){t.anisotropy=4;t.needsUpdate=true;}
  this.heroes=new THREE.InstancedMesh(part.geometry,mat,8);this.heroes.count=0;this.heroes.frustumCulled=false;this.heroes.castShadow=false;this.heroes.receiveShadow=true;this.heroes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.heroes.name='CC0 photogrammetry cliff relief / near LOD';this.root.add(this.heroes);this._refreshHeroes();return true;
 }
 _loadHero(){
  if(this._heroRequested||this._disposed||this.quality!=='high'||typeof document==='undefined')return;
  this._heroRequested=true;new GLTFLoader().load(new URL('./assets/environment/mountainside-hero.glb',import.meta.url).href,value=>{try{this._attachHeroModel(value.scene);}catch{this._releaseHero(value.scene);}},undefined,()=>{});
 }
 _refreshHeroes(){
  const m=this.heroes;if(!m)return;
  m.count=0;m.visible=this.quality==='high';if(!m.visible)return;
  for(const [id,tile] of this.tiles){
   if(id<this.zone-2||id>this.zone+1)continue;
   for(const p of tile.heroes){if(m.count>=m.instanceMatrix.count)break;this.obj.position.set(p.x,p.y,p.z);this.obj.rotation.set(0,p.yaw,0);this.obj.scale.set(p.sx,p.sy,p.sz);this.obj.updateMatrix();m.setMatrixAt(m.count++,this.obj.matrix);}
  }
  m.instanceMatrix.needsUpdate=true;
 }
 _configureQuality(){
 if(this.quality==='low')this._crags.sync(this.zone);
 const mobile=this.quality==='low';if(this.heroes){this.heroes.visible=!mobile;if(mobile)this.heroes.count=0;}if(mobile)this._clearMassif();if(mobile)for(const tile of this.tiles.values())for(const mesh of tile.group.children){mesh.castShadow=false;if(mesh.material===this.propMatHigh)mesh.material=this.propMat;if(mesh.material===this.landMat){mesh.material=this.landMatLow;mesh.receiveShadow=false;}}
 const nextRoad=mobile?this.roadMatLow:this.roadMatHigh;if(nextRoad!==this.roadMat){const oldRoad=this.roadMat;for(const tile of this.tiles.values())for(const mesh of tile.group.children)if(mesh.material===oldRoad){mesh.material=nextRoad;mesh.receiveShadow=!mobile;}this.roadMat=nextRoad;}
 for(let s=0;s<this.foliage.length;s++){const m=this.foliage[s];m.geometry=mobile&&this.foliageLow[s]?this.foliageLow[s]:this.foliageHigh[s];m.visible=!mobile||s<5;m.castShadow=!mobile&&s<5;}
 this.rocks.geometry=mobile?this.rockLow:this.rockHigh;this.water.geometry=mobile?this.waterGeoLow:this.waterGeo;this.water.material=mobile?this.waterMatLow:this.waterMat;
 for(const t of [this.roadMap,this.foliageMap,this.signMap])if(t&&t.anisotropy!==(mobile?1:4)){t.anisotropy=mobile?1:4;t.needsUpdate=true;}
 }
 _clearMassif(){
  if(!this._massif)return;
  this.root.remove(this._massif);this._massif.geometry.dispose();this._massif.material.dispose();
  this._massif=null;this._massifUniforms=null;this._massifSky=null;
 }
 _rebuildMassif(id){
  const g=massifGeometry(id);
  if(this._massif){const old=this._massif.geometry;this._massif.geometry=g;old.dispose();return;}
  this._massifUniforms={uMassifHorizon:{value:new THREE.Color(0xd0e6ee)},uMassifZenith:{value:new THREE.Color(0x4d90c3)},uMassifNear:{value:150},uMassifFar:{value:1050},uMassifMist:{value:this._weather.mist}};
  this._massif=new THREE.Mesh(g,massifMaterial(this._massifUniforms));
  this._massif.name='Across-bay massif / marine haze';this._massif.castShadow=false;this._massif.receiveShadow=false;this._massif.matrixAutoUpdate=false;this._massif.updateMatrix();this.root.add(this._massif);
 }
 _updateMassifAir(){
  if(!this._massif)return;
  const u=this._massifUniforms,fog=this.scene.fog;
  if(!this._massifSky||!this._massifSky.parent)this._massifSky=this.scene.children.find(o=>o.material?.uniforms?.zenith?.value?.isColor&&o.material?.uniforms?.horizon?.value?.isColor)||null;
  const sky=this._massifSky?.material.uniforms;
  if(sky){u.uMassifHorizon.value.copy(sky.horizon.value);u.uMassifZenith.value.copy(sky.zenith.value);}
  else if(fog?.color){u.uMassifHorizon.value.copy(fog.color);u.uMassifZenith.value.copy(fog.color);}
  if(fog?.isFog){u.uMassifNear.value=fog.near;u.uMassifFar.value=fog.far;}
 }
 // Same actual world-space lamp and target as the renderer. No per-frame
 // allocation, no new light, and no change to road geometry/physics.
 setHeadlight(position,target){
  const u=this._roadRetroUniforms;
  if(!position?.isVector3||!target?.isVector3||
     !Number.isFinite(position.x+position.y+position.z+target.x+target.y+target.z)||
     position.distanceToSquared(target)<.001)return false;
  u.uRoadLampPosition.value.copy(position);
  u.uRoadLampDirection.value.copy(target).sub(position).normalize();
  return true;
 }
 // Optional weather contract; deterministic owner-supplied state, no fetch.
 setWeather(state={}){
  if(Number.isFinite(state.roadRetroStrength))this._roadRetroUniforms.uRoadRetroStrength.value=clamp(state.roadRetroStrength,0,1);
  for(const key of ['wetness','rain','mist','cloudCover'])if(Number.isFinite(state[key]))this._weather[key]=clamp(state[key],0,1);
  if(this._massifUniforms)this._massifUniforms.uMassifMist.value=this._weather.mist;
  const road=this._roadWetUniforms;
  if(road){
   road.uRoadWetness.value=this._weather.wetness;road.uRoadRain.value=this._weather.rain;
   road.uRoadMist.value=this._weather.mist;road.uRoadCloud.value=this._weather.cloudCover;
   for(const [k,u] of [['horizon','uRoadSkyHorizon'],['zenith','uRoadSkyZenith'],['sun','uRoadSkySun']]){
    const a=state.colors?.[k];if(Array.isArray(a)&&a.length>=3&&a.slice(0,3).every(Number.isFinite))road[u].value.setRGB(clamp(a[0],0,8),clamp(a[1],0,8),clamp(a[2],0,8));
   }
   if(Array.isArray(state.sunDir)&&state.sunDir.length>=3&&state.sunDir.slice(0,3).every(Number.isFinite)&&Math.hypot(...state.sunDir.slice(0,3))>.001)road.uRoadSunDir.value.fromArray(state.sunDir).normalize();
  }
 }
 setQuality(v){v=v==='low'?'low':'high';if(v===this.quality)return;this.quality=v;this._configureQuality();this.zone=Infinity;if(v==='high'){this._loadTerrainPhotos();this._loadRoadNormal();this._loadMasonryPhoto();this._loadCliffPhotos();this._loadHousePhotos();this._loadHero();}}
 refill(z){
 let id=Math.floor(z/L),mobile=this.quality==='low',far=mobile?3:6,back=mobile?1:2;
 for(const [i,t] of this.tiles){if(t.mobile!==mobile||i<id-far||i>id+back){this.root.remove(t.group);for(const m of t.group.children)m.geometry.dispose();this.tiles.delete(i);}}
 for(let i=id-far;i<=id+back;i++)if(!this.tiles.has(i)){const t=makeTile(this,i);this.tiles.set(i,t);this.root.add(t.group);}
 if(!mobile)this._rebuildMassif(id);
 for(const m of this.foliage)m.count=0;this.rocks.count=0;
 for(const [zone,t] of this.tiles){let d=Math.abs(zone-id);
  // Only nearby solid architectural batches and mature tree silhouettes
  // contribute to the desktop shadow pass. No grass/rock/terrain casters.
  for(const m of t.group.children)m.castShadow=!mobile&&d<=1&&m.material===this.propMatHigh;
   for(let j=0;j<t.plants.length;j++){const [s,x,y,z0,w,h,a,k]=t.plants[j],m=this.foliage[s];if(m.count>=m.instanceMatrix.count)continue;
   if(mobile&&(s>=5||d>1||j%3!==0))continue;
   if(!mobile&&s>=5&&d>2)continue;if(!mobile&&s<5&&d>=3&&j%2!==0)continue;
   this.obj.position.set(x,y,z0);this.obj.rotation.set(0,a,0);this.obj.scale.set(w,h,w);this.obj.updateMatrix();m.setMatrixAt(m.count,this.obj.matrix);this.col.setRGB(k,k*.994,k*.981);m.setColorAt(m.count++,this.col);}
   for(let ri=0;ri<t.rocks.length;ri++){if(mobile&&(d>1||ri%4!==0))continue;const [x,y,zz,w,h,len,a,q]=t.rocks[ri],m=this.rocks;this.obj.position.set(x,y,zz);this.obj.rotation.set(q*.36,a,q*.27);this.obj.scale.set(w,h,len);this.obj.updateMatrix();m.setMatrixAt(m.count++,this.obj.matrix);}
 }
 for(const m of this.foliage){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}this.rocks.instanceMatrix.needsUpdate=true;this.zone=id;this._refreshHeroes();this._crags.sync(id);
 }
 update(z,dt=0,phase=.57){if(!Number.isFinite(z))z=0;if(!Number.isFinite(dt))dt=0;if(!Number.isFinite(phase))phase=.57;
 if(Math.floor(z/L)!==this.zone)this.refill(z);
 if(this.quality==='high'&&!this.vergeDetail){
  this.vergeDetail=new VergeDetail(THREE,this.root,[this.foliageHigh[7],this.foliageHigh[6]],this.foliageMat,(zz,o,w)=>{
   const id=Math.floor(zz/L),t=this.tiles.get(id),x=roadX(zz)+o,half=w*.58;
   if(!t?.vergeTerrain||reservedScenery(o,zz)||Math.abs(o)<7.9+half||o < -cliffEdge(zz)+.5+half)return null;
   const y=tileSurface(t,id*L,x,zz),s=tileSurface(t,id*L,x+half,zz),r=tileSurface(t,id*L,x-half,zz);
   return y>WATER+.6&&Math.abs(s-r)<half*.9?[x,y]:null;
  });
 }
 this.vergeDetail?.update(z,this.quality==='high');
 if(this._massif)this._updateMassifAir();
 const photoTarget=this.quality==='high'&&this._photoUniforms.uCoastRock.value&&this._photoUniforms.uCoastGround.value?1:0;
 const elapsedDelta=Math.min(.12,Math.max(0,dt));
 this._photoUniforms.uCoastPhotoMix.value=mix(this._photoUniforms.uCoastPhotoMix.value,photoTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));
 const cliffTarget=this.quality==='high'&&this._cliffAttached?1:0;
 this._photoUniforms.uCoastCliffMix.value=mix(this._photoUniforms.uCoastCliffMix.value,cliffTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));
 const houseTarget=this.quality==='high'&&this._houseAttached?1:0;this._houseUniforms.uHouseMix.value=mix(this._houseUniforms.uHouseMix.value,houseTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));this._houseUniforms.uHouseNight.value=1-sm(-.09,.13,Math.sin((phase-.25)*TAU));
 const masonryTarget=this.quality==='high'&&this._masonryAttached?1:0;this._masonryUniforms.uMasonryMix.value=mix(this._masonryUniforms.uMasonryMix.value,masonryTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));
 this.elapsed+=elapsedDelta;if(this._roadWetUniforms)this._roadWetUniforms.uRoadTime.value=this.elapsed;this.water.position.x=roadX(z);this.water.position.z=z;const u=this.waterMat.uniforms;u.uTime.value=this.elapsed;
 if(this.scene.fog?.color)u.uSky.value.copy(this.scene.fog.color);else if(this.scene.background?.isColor)u.uSky.value.copy(this.scene.background);
 if(!this.sun)this.sun=this.scene.children.find(o=>o.isDirectionalLight)||null;
 const sun=this.sun;let light=1;if(sun){u.uSun.value.copy(sun.position).sub(sun.target.position).normalize();light=clamp(.25+.36*Math.max(sun.intensity,0),.28,1.12);}u.uDay.value=light;this.foamMat.uniforms.uTime.value=this.elapsed;this.foamMat.uniforms.uDay.value=light;
 this.foliageMat.color.setScalar(light);
 if(this.quality==='low')this.waterMatLow.color.setScalar(clamp(light*.84,.22,.93));
 }
 dispose(){if(this._disposed)return;this._disposed=true;this._crags.dispose();this.vergeDetail?.dispose();this._clearMassif();if(this.heroes){this.root.remove(this.heroes);this.heroes.dispose();this.heroes=null;}if(this._heroAsset){this._releaseHero(this._heroAsset);this._heroAsset=null;}this.scene.remove(this.root);
 for(const t of this._assetTextures)t.dispose();this._assetTextures.clear();this._photoUniforms.uCoastRock.value=null;this._photoUniforms.uCoastGround.value=null;this._photoUniforms.uCoastCliffAlbedo.value=null;this._photoUniforms.uCoastCliffNormal.value=null;this._photoUniforms.uCoastCliffMix.value=0;this._masonryUniforms.uMasonryMap.value=null;this._masonryUniforms.uMasonryMix.value=0;this._houseUniforms.uHousePlaster.value=null;this._houseUniforms.uHouseRoof.value=null;this._houseUniforms.uHouseMix.value=0;
 const geometries=new Set([...this.foliageHigh,...this.foliageLow,this.rockHigh,this.rockLow,this.waterGeo,this.waterGeoLow]);
 this.root.traverse(m=>{if(m.geometry)geometries.add(m.geometry);if(m.isInstancedMesh)m.dispose();});for(const g of geometries)g?.dispose();
 for(const a of [this.landMat,this.landMatLow,this.foamMat,this.roadMatLow,this.roadMatHigh,this.propMat,this.propMatHigh,this.signMat,this.foliageMat,this.waterMat,this.waterMatLow,this.roadMap,this.foliageMap,this.signMap])a?.dispose();this.tiles.clear();}
}
