/* Coastal road environment. Original geometry and local CC0 photographic
   surface maps. No GIS tiles, runtime CDN hosts or external fetches.
   Metres, Y up, -Z ahead. See assets/environment/ATTRIBUTION.txt. */
import * as THREE from './vendor/three.module.js';
import { roadX, roadY, roadSlope } from './road.js';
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
constructor(){this.p=[];this.c=[];this.u=[];this.i=[];}
v(p,c,u=null){let i=this.p.length/3;this.p.push(...p);this.c.push(...c);if(u)this.u.push(...u);return i;}
q(a,b,c,d){this.i.push(a,b,d,b,c,d);}
face(a,b,c,d,col){let i=this.v(a,col);this.v(b,col);this.v(c,col);this.v(d,col);this.q(i,i+1,i+2,i+3);}
geo(){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));if(this.u.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(this.u,2));g.setIndex(this.i);g.computeVertexNormals();g.computeBoundingSphere();return g;}}
function box(batch,x,y,z,sx,sy,sz,c,turn=0){const a=Math.cos(turn),b=Math.sin(turn),p=(dx,dy,dz)=>[x+dx*a+dz*b,y+dy,z-dx*b+dz*a],w=sx/2,d=sz/2,h=sy/2;let A=p(-w,-h,-d),B=p(w,-h,-d),C=p(w,h,-d),D=p(-w,h,-d),E=p(-w,-h,d),F=p(w,-h,d),G=p(w,h,d),H=p(-w,h,d);batch.face(D,C,G,H,c);batch.face(E,F,G,H,mult(c,.94));batch.face(B,A,D,C,mult(c,.93));batch.face(A,E,H,D,mult(c,.88));batch.face(F,B,C,G,mult(c,.91));}
const cliffEdge=z=>10.2+13*noise(z*.009,9,45)+17*Math.pow(noise(z*.0035+7,7,47),3);
const beachWidth=z=>3+13*Math.pow(noise(z*.007,3,92),2);
function ground(o,z){const k=Math.abs(o),rx=roadX(z),g=roadY(z);if(k<7.6)return g-.07;const n=fb((rx+o)*.105,z*.105,22),big=fb(o*.016,z*.014,14);
if(o<0){const e=cliffEdge(z),b=beachWidth(z),top=g-.21+.72*(n-.45)*sm(8,12,k)+1.1*(big-.48)*sm(8,18,k);let down=sm(e,e+4.8+3*big,k);let y=mix(top,WATER+1.25+.37*(n-.5),down);y-=sm(e+6,e+7+b,k)*(1.9+.6*n);if(k>e+8+b)y-=.22*(k-(e+8+b));return y;}
let toe=10.5+8*noise(z*.006,1,73),s=Math.max(0,k-toe);let ridge=Math.min(s*.53,44)*(.52+1.15*big);let escarp=sm(0,17,s)*(3+15*Math.pow(noise(z*.011,3,79),2));return g-.15+sm(7.75,11,k)*(.20+n*.39)+ridge+escarp+sm(18,70,k)*(11*big-4)+sm(95,300,k)*(14+66*fb(k*.008,z*.003,31))+sm(360,1220,k)*(38+100*fb(k*.003,z*.002,71));}
function landColor(o,z,y){let n=fb(o*.147,z*.108,99), m=fb(o*.023,z*.017,106),k=Math.abs(o);if(k<8.25)return mult(sc.gravel,.76+.34*n);if(o<0&&y<WATER+1.65)return mult(blend(sc.sand,sc.stone,n*.22),.78+.35*n);
let slope=Math.abs(ground(o+.65,z)-ground(o-.65,z))/1.3;let grazing=blend(sc.olive,sc.straw,clamp(.26+m*.66+n*.11,0,1)), rock=blend(sc.shale,sc.stone,clamp(.23+.51*n+.19*Math.sin(y*2.2+z*.13+o*.07),0,1));let s=sm(.45,1.03,slope)+.22*sm(.54,.8,m)*sm(11,24,k);if(k>80)grazing=blend(grazing,sc.hill,sm(80,430,k)*.74);return mult(blend(grazing,rock,clamp(s,0,1)),.78+.39*n);}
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
function landMaterial(uniforms){
const m=new THREE.MeshLambertMaterial({vertexColors:true});
m.onBeforeCompile=s=>{Object.assign(s.uniforms,uniforms);s.vertexShader='varying vec3 vCoastP;\n'+s.vertexShader;s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCoastP = (modelMatrix * vec4(transformed,1.)).xyz;');s.fragmentShader='varying vec3 vCoastP; uniform sampler2D uCoastRock,uCoastGround; uniform float uCoastPhotoMix;\n'+s.fragmentShader;s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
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
`);};m.customProgramCacheKey=()=>'coast-terrain-photo-3';return m;}
function rail(batch,begin,end,off,mobile=false){const step=mobile?12:6;for(let z=begin;z<end-.01;z+=step){const z1=Math.min(z+step,end),x=roadX(z)+off,x1=roadX(z1)+off,y=roadY(z),y1=roadY(z1);const a=[x,y+.64,z], b=[x1,y1+.64,z1], c=[x1,y1+.95,z1],d=[x,y+.95,z], sign=Math.sign(off),upper0=[x-.05*sign,y+.96,z],upper1=[x1-.05*sign,y1+.96,z1];const mid0=[x-.10*sign,y+.80,z],mid1=[x1-.10*sign,y1+.80,z1];batch.face(a,b,mid1,mid0,mult(sc.steel,.78));batch.face(mid0,mid1,c,d,sc.steel);batch.face(d,c,upper1,upper0,mult(sc.white,.88));const zp=z+1.2;box(batch,roadX(zp)+off+.11*sign,roadY(zp)+.38,zp,.105,.92,.15,sc.post);if(Math.abs(Math.floor(z/step))%3===0)box(batch,x-.081*sign,y+.84,z,.13,.065,.17,sc.white);}}
function signTexture(){const c=makeCanvas(768,256);if(!c)return null;const g=c.getContext('2d');if(!g)return null;g.fillStyle='#215348';g.fillRect(0,0,768,256);g.strokeStyle='#d1d6bf';g.lineWidth=7;g.strokeRect(8,8,752,240);g.fillStyle='#e7ecdd';g.font='bold 72px Arial,sans-serif';g.fillText('COAST ROAD',39,113);g.font='38px Arial,sans-serif';g.fillText('NORTHBOUND',42,188);g.lineWidth=14;g.strokeStyle='#ecedda';g.beginPath();g.moveTo(671,192);g.lineTo(671,65);g.moveTo(642,96);g.lineTo(671,66);g.lineTo(700,96);g.stroke();return tex(c);}
function photoPlane(batch,coords){let i=batch.v(coords[0],white,[0,0]);batch.v(coords[1],white,[1,0]);batch.v(coords[2],white,[1,1]);batch.v(coords[3],white,[0,1]);batch.q(i,i+1,i+2,i+3);}
function cabin(b,o,z,s=1){let x=roadX(z)+o,y=ground(o,z);const wall=tint(0xddd5b7),roof=tint(0x865c40),glass=tint(0x3d5960);box(b,x,y+1.35*s,z,5.0*s,3*s,7*s,wall);box(b,x,y+2.95*s,z,6*s,.24*s,7.7*s,roof);for(let i=0;i<3;i++){box(b,x-2.51*s,y+1.7*s,z+(i-1)*1.95*s,.05*s,1.05*s,1.04*s,glass);}box(b,x+1.25*s,y+3.6*s,z+1.6*s,.52*s,1.2*s,.58*s,sc.shale);}
function lighthouse(b,o,z){const x=roadX(z)+o,y=ground(o,z),rings=[[0,1.25,sc.white],[.4,1.17,sc.white],[6.5,.81,sc.white],[7,.84,sc.amber],[8.2,.81,sc.amber],[9,.78,sc.white],[9.25,1.05,sc.white],[9.47,1.05,sc.steel],[9.5,.77,sc.dark],[10.43,.76,sc.dark],[10.47,1.0,sc.amber],[11.28,.09,sc.amber]];for(let i=1;i<rings.length;i++)for(let k=0;k<12;k++){let a=k*TAU/12,e=(k+1)*TAU/12,p=(j,t)=>[x+Math.cos(t)*rings[j][1],y+rings[j][0],z+Math.sin(t)*rings[j][1]];b.face(p(i-1,e),p(i-1,a),p(i,a),p(i,e),rings[i][2]);}box(b,x,y+1.2,z+3.2,3.2,2.4,2.5,sc.white);box(b,x,y+2.37,z+3.2,3.6,.3,2.9,sc.amber);}
// An irregular sea stack, built as a weathered ring mesh rather than a sphere.
// The same angular displacement runs through the rings so the strata line up.
function seaStack(b,x,z,sx,sz,h,seed){
 const R=rng(seed,840),n=16,taper=[1.16,1.03,.9,.81,.68,.52,.37],up=[-.22,.02,.22,.41,.64,.86,1.0],rs=Array.from({length:n},()=>.76+.44*R()),caps=Array.from({length:n},()=>.88+.17*R()),offset=(R()-.5)*1.05,skew=(R()-.5)*.34;let prev=[];
 for(let j=0;j<taper.length;j++){let ring=[];for(let k=0;k<n;k++){let a=k*TAU/n+offset,rx=sx*rs[k]*taper[j],rz=sz*rs[k]*taper[j],v=up[j],wx=x+Math.cos(a)*rx+skew*sx*v,wz=z+Math.sin(a)*rz+.1*sz*v,wy=WATER+h*v*(j>=3?caps[k]:1);
 let c=j===0?sc.shale:j===1?blend(sc.shale,sc.sand,.13):j===6?blend(sc.shale,sc.moss,.55):blend(sc.shale,sc.stone,.2+.39*R());ring.push(b.v([wx,wy,wz],mult(c,.77+.20*R()+.04*j)));}
 if(j)for(let k=0;k<n;k++){let l=(k+1)%n;b.q(prev[l],prev[k],ring[k],ring[l]);}
 prev=ring;}let center=b.v([x+sx*skew,WATER+h*1.01,z+.1*sz],sc.moss);for(let k=0;k<n;k++)b.i.push(center,prev[(k+1)%n],prev[k]);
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
function drawTerrain(tile,z0,mobile=false){
const land=tile.ground,road=tile.road;const count=mobile?16:32;
for(let j=0;j<=count;j++){let z=z0+L*j/count, rx=roadX(z),y=roadY(z),edge=cliffEdge(z),be=beachWidth(z);
 // Profiles remain in identical order on either side of tile seams.
 const os=mobile?[-edge-36,-edge-9-be,-edge-5.6,-edge-4.4,-edge-3,-edge,-8.3,-7.25,7.25,8.3,10.3,13,16,22,32,52,83,130,220,380,650,1000,1620]:
 [-edge-47,-edge-19-be,-edge-9-be,-edge-5.6,-edge-4.4,-edge-3.0,-edge-1.55,-edge,-(edge+8.3)/2,-8.3,-7.5, 7.5,8.3,10.3,13,16,20,25,32,41,54,70,94,125,166,216,288,380,505,680,910,1250,1870];let last=-1;
 for(let n=0;n<os.length;n++){let o=os[n],vy=ground(o,z),i=land.v([rx+o,vy,z],landColor(o,z,vy));if(j&&n&&!(os[n-1]<0&&o>0))land.q(i-os.length-1,i-1,i,i-os.length);last=i;}
 }
 // Keep the full road curve and identical lane surface in both quality modes.
 for(let j=0;j<=32;j++){const z=z0+L*j/32,rx=roadX(z),y=roadY(z),a=road.v([rx-7.5,y,z],white,[0,z/48]),b=road.v([rx+7.5,y,z],white,[1,z/48]);if(j)road.q(a-2,a,b,b-2);}
}
function makeTile(w,id){
const mobile=w.quality==='low',z0=id*L,z1=z0+L, tile={id,mobile,group:new THREE.Group(),foam:new Batch(),ground:new Batch(),road:new Batch(),prop:new Batch(),sign:new Batch(),plants:[],rocks:[]};
drawTerrain(tile,z0,mobile);const foam=tile.foam;
if(!mobile)for(let j=0;j<=48;j++){const z=z0+L*j/48,e=cliffEdge(z);let lo=e+3,hi=e+10+beachWidth(z);
 for(let k=0;k<9;k++){const m=(lo+hi)*.5;if(ground(-m,z)>WATER)lo=m;else hi=m;}const shoreline=roadX(z)-(hi+lo)*.5,i=foam.v([shoreline+.46,WATER+.08,z],white,[0,z*.25]);foam.v([shoreline-4.6,WATER+.08,z],white,[1,z*.25]);if(j)foam.q(i-2,i-1,i+1,i);}
const props=tile.prop,pr=rng(id,33);rail(props,z0,z1,-8.38,mobile);
for(let i=0;i<4;i++){let z=z0+(i+.5)*48,x=roadX(z)+8.45,y=ground(8.45,z),sl=roadSlope(z);box(props,x,y+.48,z,.13,.96,.15,sc.white,-Math.atan(sl));box(props,x,y+.82,z+.08,.09,.12,.045,sc.amber,-Math.atan(sl));}
if(((id%5)+5)%5===0){let z=z0+91,rx=roadX(z),o=10.20,y=ground(o,z);for(const add of [-1.65,1.65])box(props,rx+o+add,y+1.86,z,.105,3.74,.12,sc.steel);
let x=rx+o,cy=y+3.30,xl=x-2.24,xr=x+2.24;let yp=cy-.745,yt=cy+.745;photoPlane(tile.sign,[[xl,yp,z+.03],[xr,yp,z+.03],[xr,yt,z+.03],[xl,yt,z+.03]]);box(props,x,cy,z-.022,4.52,1.54,.055,seaSign);}
if(((id%16)+16)%16===14){let z=z0+104,off=-cliffEdge(z)+2.6;lighthouse(props,off,z);}
if(((id%13)+13)%13===9){let z=z0+42;for(let k=0;k<3;k++){cabin(props,33+k*3.7,z+k*16,.88+pr()*.23);}}
if(((id%8)+8)%8===6){const zz=z0+99,xx=roadX(zz)-72-pr()*55;
  seaStack(props,xx,zz,8+pr()*6,13+pr()*14,13+pr()*12,id*31-1);
  seaStack(props,xx-11,zz+29,4.8,7.3,8.2,id*31-2);
  seaStack(props,xx-14,zz-37,3.95,8.7,6.6,id*31-3);
 }
 if(((id%17)+17)%17===14){const zz=z0+71,xx=roadX(zz)-365;seaStack(props,xx,zz,54,105,31,id+87);seaStack(props,xx+36,zz-50,27,54,24,id+88);}
function plant(slot,o,z,width,height,rot){const pigment=.85+.15*pr();if(mobile&&slot>=5)return;const x=roadX(z)+o,y=ground(o,z);tile.plants.push([slot,x,y-.05,z,width,height,rot,pigment]);}
for(let i=0;i<80;i++){const z=z0+pr()*L;let left=pr()<.17,e=cliffEdge(z),off=left?-mix(10.8,Math.max(11,e-1.1),pr()):12+Math.pow(pr(),1.43)*120;
 if(!left&&noise(off*.015,z*.005,27)<.24)continue;
 let v=pr(),slot=v<.51?Math.floor(pr()*3):3+Math.floor(pr()*2),height=(slot<3?5.0:7.6)+pr()*8.8;
 if(left&&pr()<.48){slot=5;height=1.1+3.0*pr();}
 if(!left&&off<19&&ground(off,z)>4&&pr()<.6)continue;
 plant(slot,off,z,height*(slot<3?1.09:slot===5?1.55:.64),height,pr()*TAU);
}
for(let i=0;i<172;i++){const z=z0+pr()*L, left=pr()<.49,e=cliffEdge(z),o=left?-mix(8.78,Math.max(9,e-.4),pr()):8.8+Math.pow(pr(),1.5)*27,slot=pr()<.27?5:pr()<.65?6:7;const sz=slot===5?.42+pr()*1.4:.3+pr()*.66;plant(slot,o,z,sz*(slot===5?1.4:1.2),sz,pr()*TAU);}
for(let i=0;i<32;i++){const z=z0+pr()*L,e=cliffEdge(z),left=i%3!==0,off=left?-(e+4+Math.pow(pr(),.72)*31):11+pr()*38;const y=ground(off,z),deep=y<WATER;const sz=left?1.25+Math.pow(pr(),2)*3.8:.6+pr()*2.1;tile.rocks.push([roadX(z)+off,deep?Math.max(y,WATER-1.55):y-.22*sz,z,sz*(.9+pr()*.61),sz*(.44+pr()*.7),sz*(1+pr()*.9),pr()*TAU,pr()-.5]);}
// Dark contact patches under mature trees keep them grounded without shadow maps.
const shadow=tint(0x5c684e);
if(!mobile)for(let n=0;n<tile.plants.length;n++){const [slot,x,y,z,width,height]=tile.plants[n];if(slot>=5)continue;const o=x-roadX(z),s=width*.16;if(Math.abs(ground(o+s,z)-ground(o-s,z))>1.5)continue;
 let i=props.v([x,ground(o,z)+.022,z],mult(shadow,.78));for(let k=0;k<=6;k++){let a=-k*TAU/6,xx=x+s*Math.cos(a),zz=z+s*Math.sin(a)*.8,off=xx-roadX(zz);props.v([xx,ground(off,zz)+.027,zz],blend(shadow,landColor(off,zz,ground(off,zz)),.79));if(k)props.i.push(i,i+k,i+k+1);}}
function mesh(b,mat){if(!b.i.length)return;const o=new THREE.Mesh(b.geo(),mat);o.matrixAutoUpdate=false;o.updateMatrix();tile.group.add(o);}
mesh(tile.foam,w.foamMat);delete tile.foam;mesh(tile.ground,mobile?w.landMatLow:w.landMat);mesh(tile.road,w.roadMat);mesh(tile.prop,w.propMat);mesh(tile.sign,w.signMat);delete tile.ground;delete tile.road;delete tile.prop;delete tile.sign;return tile;}
export class World{
 constructor(scene,quality='high'){
 this.scene=scene;this.quality=quality;this.tiles=new Map();
 this._disposed=false;this._roadRequested=false;this._terrainRequested=false;this._photoAttached=false;
 this._assetTextures=new Set();this._photoUniforms={uCoastRock:{value:null},uCoastGround:{value:null},uCoastPhotoMix:{value:0}};this.root=new THREE.Group();this.root.name='Coastal road and Highlands';scene.add(this.root);
 this.roadMap=asphalt();this.foliageMap=floraAtlas();this.signMap=signTexture();
 this.foamMat=foamMaterial();this.roadMat=new THREE.MeshLambertMaterial({map:this.roadMap,color:this.roadMap?0xe4e4df:0x535657});this.landMat=landMaterial(this._photoUniforms);this.landMatLow=new THREE.MeshLambertMaterial({vertexColors:true});this.propMat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});this.signMat=new THREE.MeshLambertMaterial({map:this.signMap,color:this.signMap?0xffffff:0x315846,side:THREE.DoubleSide});
 this.foliageMat=new THREE.MeshBasicMaterial({map:this.foliageMap,side:THREE.DoubleSide,alphaTest:.43,color:this.foliageMap?0xffffff:0x55684a});this.foliageMat.forceSinglePass=true;
 this.foliage=[];this.foliageHigh=[];this.foliageLow=[];for(let s=0;s<8;s++){const hi=planeAtlas(s),lo=s<5?planeAtlas(s,2):null;this.foliageHigh.push(hi);this.foliageLow.push(lo);const im=new THREE.InstancedMesh(quality==='low'&&lo?lo:hi,this.foliageMat,s<5?400:1250);im.count=0;im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);im.frustumCulled=false;this.root.add(im);this.foliage.push(im);}
 this.rockHigh=stoneGeometry();this.rockLow=stoneGeometry(0);this.rocks=new THREE.InstancedMesh(quality==='low'?this.rockLow:this.rockHigh,this.propMat,450);this.rocks.count=0;this.rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.rocks.frustumCulled=false;this.root.add(this.rocks);
 const wg=new THREE.PlaneGeometry(5400,5400);wg.rotateX(-PI/2);
 this.waterGeo=wg;
 // Economy sea: no per-fragment procedural waves, derivative or specular work.
 // A tapered, vertex-colored mesh covers just the visible ocean; standard fog
 // merges it with the same horizon as the terrain. The high shader is unchanged.
 this.waterGeoLow=new THREE.PlaneGeometry(2600,3200,10,8);this.waterGeoLow.rotateX(-PI/2);this.waterGeoLow.translate(-1220,0,0);
 const wp=this.waterGeoLow.attributes.position,cols=[],deep=tint(0x216f7c),shore=tint(0x529da2);for(let i=0;i<wp.count;i++){const x=wp.getX(i),a=Math.exp(-(((x+12)/410)**2));cols.push(...blend(deep,shore,a));}
 this.waterGeoLow.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
 this.waterMat=waterMaterial();this.waterMatLow=new THREE.MeshBasicMaterial({vertexColors:true,color:0xffffff});
 this.water=new THREE.Mesh(quality==='low'?this.waterGeoLow:wg,quality==='low'?this.waterMatLow:this.waterMat);this.water.position.y=WATER;this.water.name='Pacific swell';this.root.add(this.water);
 this.obj=new THREE.Object3D();this.col=new THREE.Color();this.elapsed=0;this.zone=Infinity;this.sun=null;this._configureQuality();this.update(0,0,.57);this._loadRoadPhoto();if(this.quality==='high')this._loadTerrainPhotos();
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
 _configureQuality(){
 const mobile=this.quality==='low';for(let s=0;s<this.foliage.length;s++){const m=this.foliage[s];m.geometry=mobile&&this.foliageLow[s]?this.foliageLow[s]:this.foliageHigh[s];m.visible=!mobile||s<5;}
 this.rocks.geometry=mobile?this.rockLow:this.rockHigh;this.water.geometry=mobile?this.waterGeoLow:this.waterGeo;this.water.material=mobile?this.waterMatLow:this.waterMat;
 for(const t of [this.roadMap,this.foliageMap,this.signMap])if(t&&t.anisotropy!==(mobile?1:4)){t.anisotropy=mobile?1:4;t.needsUpdate=true;}
 }
 setQuality(v){v=v==='low'?'low':'high';if(v===this.quality)return;this.quality=v;this._configureQuality();this.zone=Infinity;if(v==='high')this._loadTerrainPhotos();}
 refill(z){
 let id=Math.floor(z/L),mobile=this.quality==='low',far=mobile?3:6,back=mobile?1:2;
 for(const [i,t] of this.tiles){if(t.mobile!==mobile||i<id-far||i>id+back){this.root.remove(t.group);for(const m of t.group.children)m.geometry.dispose();this.tiles.delete(i);}}
 for(let i=id-far;i<=id+back;i++)if(!this.tiles.has(i)){const t=makeTile(this,i);this.tiles.set(i,t);this.root.add(t.group);}
 for(const m of this.foliage)m.count=0;this.rocks.count=0;
 for(const [zone,t] of this.tiles){let d=Math.abs(zone-id);
   for(let j=0;j<t.plants.length;j++){const [s,x,y,z0,w,h,a,k]=t.plants[j],m=this.foliage[s];if(m.count>=m.instanceMatrix.count)continue;
   if(mobile&&(s>=5||d>1||j%3!==0))continue;
   if(!mobile&&s>=5&&d>2)continue;if(!mobile&&s<5&&d>=3&&j%2!==0)continue;
   this.obj.position.set(x,y,z0);this.obj.rotation.set(0,a,0);this.obj.scale.set(w,h,w);this.obj.updateMatrix();m.setMatrixAt(m.count,this.obj.matrix);this.col.setRGB(k,k*.994,k*.981);m.setColorAt(m.count++,this.col);}
   for(let ri=0;ri<t.rocks.length;ri++){if(mobile&&(d>1||ri%4!==0))continue;const [x,y,zz,w,h,len,a,q]=t.rocks[ri],m=this.rocks;this.obj.position.set(x,y,zz);this.obj.rotation.set(q*.36,a,q*.27);this.obj.scale.set(w,h,len);this.obj.updateMatrix();m.setMatrixAt(m.count++,this.obj.matrix);}
 }
 for(const m of this.foliage){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}this.rocks.instanceMatrix.needsUpdate=true;this.zone=id;
 }
 update(z,dt=0,phase=.57){if(!Number.isFinite(z))z=0;if(!Number.isFinite(dt))dt=0;if(!Number.isFinite(phase))phase=.57;
 if(Math.floor(z/L)!==this.zone)this.refill(z);
 const photoTarget=this.quality==='high'&&this._photoUniforms.uCoastRock.value&&this._photoUniforms.uCoastGround.value?1:0;
 const elapsedDelta=Math.min(.12,Math.max(0,dt));
 this._photoUniforms.uCoastPhotoMix.value=mix(this._photoUniforms.uCoastPhotoMix.value,photoTarget,1-Math.exp(-3.7*(elapsedDelta||1/60)));
 this.elapsed+=elapsedDelta;this.water.position.x=roadX(z);this.water.position.z=z;const u=this.waterMat.uniforms;u.uTime.value=this.elapsed;
 if(this.scene.fog?.color)u.uSky.value.copy(this.scene.fog.color);else if(this.scene.background?.isColor)u.uSky.value.copy(this.scene.background);
 if(!this.sun)this.sun=this.scene.children.find(o=>o.isDirectionalLight)||null;
 const sun=this.sun;let light=1;if(sun){u.uSun.value.copy(sun.position).sub(sun.target.position).normalize();light=clamp(.25+.36*Math.max(sun.intensity,0),.28,1.12);}u.uDay.value=light;this.foamMat.uniforms.uTime.value=this.elapsed;this.foamMat.uniforms.uDay.value=light;
 this.foliageMat.color.setScalar(light);
 if(this.quality==='low')this.waterMatLow.color.setScalar(clamp(light*.84,.22,.93));
 }
 dispose(){if(this._disposed)return;this._disposed=true;this.scene.remove(this.root);
 for(const t of this._assetTextures)t.dispose();this._assetTextures.clear();this._photoUniforms.uCoastRock.value=null;this._photoUniforms.uCoastGround.value=null;
 const geometries=new Set([...this.foliageHigh,...this.foliageLow,this.rockHigh,this.rockLow,this.waterGeo,this.waterGeoLow]);
 this.root.traverse(m=>{if(m.geometry)geometries.add(m.geometry);if(m.isInstancedMesh)m.dispose();});for(const g of geometries)g?.dispose();
 for(const a of [this.landMat,this.landMatLow,this.foamMat,this.roadMat,this.propMat,this.signMat,this.foliageMat,this.waterMat,this.waterMatLow,this.roadMap,this.foliageMap,this.signMap])a?.dispose();this.tiles.clear();}
}
