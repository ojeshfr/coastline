/* Saltline motor works • Original procedural vehicle sculpture. No remote assets. */
import * as THREE from './vendor/three.module.js';

export const CAR_TYPES = [
  {id:'gt',name:'Marée GT',category:'Sport coupé',color:'#b74e31',maxSpeed:244,accel:7.4,handling:1.03,description:'A long-bonnet grand tourer with quick turn-in and a planted rear.'},
  {id:'apex',name:'Vela R',category:'Supercar',color:'#e6a72d',maxSpeed:342,accel:9.1,handling:1.12,description:'A low, mid-engine wedge. The sharpest car on the coast.'},
  {id:'sedan',name:'Linea S',category:'Sport sedan',color:'#537d8d',maxSpeed:250,accel:5.8,handling:0.98,description:'A balanced four-door built for smooth, unhurried miles.'},
  {id:'suv',name:'Alta Trail',category:'Touring SUV',color:'#718059',maxSpeed:210,accel:4.4,handling:0.88,description:'Upright glass, a taller stance and easy, predictable steering.'},
  {id:'porsche',name:'Porsche 911',category:'Unbadged sports coupé',color:'#969b9e',maxSpeed:320,accel:8.0,handling:1.08,description:'Licensed 911-style rear-engine coupé with an independent Coastline simulation tune, not manufacturer specifications.'},
];
// Retired from player selection only: models, tuning and AI traffic keep these ids.
export const RETIRED_PLAYER_CARS=Object.freeze({gt:'porsche'});
export const GARAGE_CAR_TYPES=Object.freeze(CAR_TYPES.filter(c=>!Object.hasOwn(RETIRED_PLAYER_CARS,c.id)));
export const DEFAULT_PLAYER_CAR_ID='apex';
export function resolvePlayerCarId(id){if(GARAGE_CAR_TYPES.some(c=>c.id===id))return id;return typeof id==='string'&&Object.hasOwn(RETIRED_PLAYER_CARS,id)?RETIRED_PLAYER_CARS[id]:DEFAULT_PLAYER_CAR_ID;}
// z profiles run from the front bumper (-1) to tail (+1).
const DATA={
  gt:{w:1.91,l:4.62,h:1.27,r:.345,wb:2.69,front:-1.39,rear:1.30,base:.18,belt:.79,roof:1.27,glassF:-.63,roofF:-.04,roofR:.51,glassR:1.21,tip:.52,tail:.70,track:.025},
  apex:{w:2.00,l:4.54,h:1.15,r:.345,wb:2.68,front:-1.30,rear:1.38,base:.14,belt:.69,roof:1.15,glassF:-1.05,roofF:-.41,roofR:.20,glassR:.80,tip:.36,tail:.67,track:.024},
  sedan:{w:1.83,l:4.64,h:1.46,r:.325,wb:2.77,front:-1.37,rear:1.40,base:.20,belt:.86,roof:1.46,glassF:-.91,roofF:-.40,roofR:.64,glassR:1.37,tip:.65,tail:.81,track:.031},
  suv:{w:1.94,l:4.58,h:1.77,r:.385,wb:2.76,front:-1.33,rear:1.43,base:.28,belt:1.02,roof:1.74,glassF:-.99,roofF:-.58,roofR:1.48,glassR:1.79,tip:.83,tail:1.04,track:.038},
  porsche:{w:1.90,l:4.54,h:1.30,r:.345,wb:2.45,front:-1.2255,rear:1.2257,base:.14,belt:.79,roof:1.30,glassF:-.79,roofF:-.36,roofR:.32,glassR:1.52,tip:.57,tail:.75,track:.055},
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
// Traffic headlamps live inside the existing trim draw. A per-vertex mask and one
// shared uniform light them: no extra mesh, light, texture or per-car material.
const trafficLampLevel={value:0};
function lampGeo(batch,ranges){
 const g=batch.geo(),mask=new Float32Array(batch.p.length/3);for(const [from,to] of ranges)mask.fill(1,from,to);
 g.setAttribute('coastLamp',new THREE.BufferAttribute(mask,1));return g;
}
function markLamp(batch,ranges,draw){const from=batch.p.length/3;draw();ranges.push([from,batch.p.length/3]);}
function trafficTrimMaterial(){
 const key='trafficTrim';if(M.has(key))return M.get(key);
 const m=new THREE.MeshStandardMaterial({color:'#ffffff',vertexColors:true,metalness:.13,roughness:.59});
 m.onBeforeCompile=shader=>{
  shader.uniforms.coastLampLevel=trafficLampLevel;
  shader.vertexShader='attribute float coastLamp;\nvarying float vCoastLamp;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCoastLamp=coastLamp;');
  shader.fragmentShader='uniform float coastLampLevel;\nvarying float vCoastLamp;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*(2.4*coastLampLevel*vCoastLamp);');
 };
 m.customProgramCacheKey=()=>'coast-traffic-lamp-1';
 M.set(key,m);return m;
}
// Same on-rule as the player's beam (dark, or partly in daytime rain/snow).
export function setTrafficHeadlamps({night=0,rain=0,snow=0}={}){
 const level=Math.max(Number.isFinite(night)?night:0,Number.isFinite(rain)?rain*.42:0,Number.isFinite(snow)?snow*.38:0),t=clamp((level-.15)/.67,0,1);
 trafficLampLevel.value=t*t*(3-2*t);
}
const INK='#17222a',RUBBER='#22292a',SEAM='#3a4140',CHROME='#a0aeb1',ALLOY='#7d898e',DARKGLASS='#193140';
function profile(d,z){
 let f=Math.abs(z/(d.l*.5)),t=Math.pow(f,3.5), front=z<0;
 let shoulder=d.belt+(front?d.tip-d.belt:d.tail-d.belt)*Math.pow(f,3.4);
 let swell=.019*Math.exp(-Math.pow((z-d.front)/.50,2))+.021*Math.exp(-Math.pow((z-d.rear)/.50,2));
 let width=d.w*.5*(1-(front?.17:.13)*t)+swell;
 if(d===DATA.porsche){width=d.w*.5*(1-(front?.29:.16)*Math.pow(f,3.6))+.045*Math.exp(-Math.pow((z-d.rear)/.60,2));shoulder+=.050*Math.exp(-Math.pow((z-d.front)/.52,2));}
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
// The lightweight player keeps the base model's three rear batches.
// These pieces share their existing materials and never enter traffic LODs.
function compactVela(trim,tail,z){
 const plate=[0,0,1],dark='#101723',steel='#dde4e8';
 const fascia=(s,x,y,depth)=>[s*x,y+.044*x*x,z+depth-.032*x*x];
 const ribbon=(batch,s,x0,x1,y0,y1,depth,c,n=4)=>
  batch.patch(n,1,(u,v)=>fascia(s,mix(x0,x1,u),mix(y0,y1,v),depth),plate,c);
 trim.box(0,.466,z+.013,1.42,.215,.024,dark);
 trim.box(0,.247,z+.025,1.41,.154,.046,'#1f2732');
 trim.box(0,.417,z+.033,.449,.152,.034,'#111923');
 trim.box(0,.417,z+.055,.400,.114,.012,'#d5e5ec');
 for(let j=0;j<5;j++)trim.box((j-2)*.041,.417,z+.064,j%2?.011:.019,.042,.006,INK);
 for(const s of [-1,1]){
  ribbon(trim,s,0,.84,.556,.714,.049,dark,9);
  ribbon(tail,s,.123,.81,.663,.681,.056,'#ff4335',7);
  ribbon(trim,s,.145,.801,.581,.588,.058,steel,6);
  for(let j=0;j<12;j++){
   const x=.167+.051*j,p=(u,y)=>fascia(s,u,y,.057);
   tail.q(p(x,.604),p(x+.029,.604),p(x+.045,.645),p(x+.016,.645),'#ff342b',plate);
  }
  trim.q([0,.598,z+.057],[s*.104,.668,z+.057],[s*.057,.668,z+.058],[0,.63,z+.058],steel,plate);
  for(let j=0;j<4;j++)ribbon(trim,s,.221,.69,.388+j*.041,.397+j*.041,.043,'#637482',3);
  for(const x of [.12,.27,.638])trim.box(s*x,.193,z+.064,.02,.127,.09,ALLOY);
  const tip=(a,r,l)=>[s*(.484+r*Math.cos(a)),.293+r*.78*Math.sin(a),z+l];
  for(let j=0;j<16;j++){
   const a=j*Math.PI/8,b=a+Math.PI/8;
   trim.q(tip(a,.097,.076),tip(b,.097,.076),tip(b,.071,.077),tip(a,.071,.077),steel,plate);
   trim.tri(tip(a,.071,.077),tip(b,.071,.077),tip(a,0,.073),'#090d13',plate);
  }
  trim.box(s*.483,.811,z-.157,.039,.183,.079,INK);
  trim.box(s*.846,.919,z-.161,.024,.087,.242,'#202b3c');
  // Split carbon wing with swept endcaps and a rolled bright edge.
  trim.patch(10,1,(u,v)=>[s*u*.847,.885+.039*u*u+.021*v,z-.232+v*.165-.061*u*u],[0,1,0],'#28364a');
  trim.patch(10,1,(u,v)=>[s*u*.847,.884+.039*u*u+.022*v,z-.067-.061*u*u],plate,'#181e27');
  trim.patch(10,1,(u,v)=>[s*u*.847,.901+.039*u*u+.006*v,z-.066-.061*u*u],plate,CHROME);
 }
}

// Compact bodywork shares the sky palette and key direction already computed
// for this frame. Analytic relief gives parallax without a second scene render.
const compactSky={
 uFinishHorizon:{value:new THREE.Color(.45,.6,.79)},
 uFinishZenith:{value:new THREE.Color(.05,.16,.36)},
 uFinishKey:{value:new THREE.Vector3(-.65,.67,-.36).normalize()},
 uFinishTint:{value:new THREE.Color(1,.91,.76)},
 uFinishWeather:{value:new THREE.Vector3(1,0,0)}
};
export function setCompactSky(state){
 const {colors,keyDir,day,snow,cloudCover}=state;
 compactSky.uFinishHorizon.value.fromArray(colors.horizon);
 compactSky.uFinishZenith.value.fromArray(colors.zenith);
 compactSky.uFinishTint.value.fromArray(colors.sun);
 compactSky.uFinishKey.value.fromArray(keyDir);
 compactSky.uFinishWeather.value.set(day,snow,cloudCover);
}
function compactFinish(kind,tint){
 const key='compact-'+kind+':'+tint;
 if(M.has(key))return M.get(key);
 const m=material(kind,tint).clone();
 m.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,compactSky);
  shader.vertexShader='varying vec3 finishPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n finishPoint=position;');
  shader.fragmentShader=`
   varying vec3 finishPoint;
   uniform vec3 uFinishHorizon,uFinishZenith,uFinishKey,uFinishTint,uFinishWeather;
   float coastPeak(float x){
    float a=floor(x);
    vec2 h=fract(vec2(a,a+1.)*.1031);
    h*=h+33.33;h=fract(h*(h+h));
    return mix(h.x,h.y,fract(x));
   }
  `+shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec3 eye=normalize(vViewPosition);
   vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
   float grazing=1.-clamp(dot(normal,eye),0.,1.);
   float day=uFinishWeather.x;
   float snow=uFinishWeather.y;
   float shine=grazing*grazing;
   // A curved backlight sees a wider vertical arc than the coarse mesh.
   float altitude=ray.y;
   #ifdef COAST_COMPACT_GLASS
    float base=smoothstep(.13,.92,vColor.b*5.);
    altitude-=max(ray.y,0.)*(1.-base)*1.34;
   #endif
   vec2 sampleAt=cameraPosition.xz*.024+ray.xz*10.;
   float az=sampleAt.x+sampleAt.y*.51;
   float crest=.11+.25*coastPeak(az)+.098*coastPeak(az*3.6)+.036*coastPeak(az*11.);
   float edge=smoothstep(-.044,.064,altitude-crest);
   vec3 mist=uFinishHorizon*(.76+.47*(1.-day));
   vec3 sky=mix(mist,uFinishZenith*.74,smoothstep(.08,1.,altitude));
   float streak=coastPeak(az*.7+altitude*8.)*.68+.32*coastPeak(az*3.+altitude*21.);
   sky+=mix(vec3(.022,.036,.058),vec3(.22,.24,.27),day)*streak*uFinishWeather.z;
   vec3 bluff=mist*(.092+.32*snow*smoothstep(crest-.12,crest,altitude)*streak);
   vec3 env=mix(bluff,sky,edge);
   float glint=pow(max(0.,dot(ray,uFinishKey)),96.)*(1.-.78*uFinishWeather.z);
   env+=uFinishTint*glint*(.35+day);
   #ifdef COAST_COMPACT_GLASS
    float heatWire=abs(fract(finishPoint.y*23.)-.5);
    float wire=1.-smoothstep(.002,.035+fwidth(heatWire)*.22,heatWire);
    outgoingLight=outgoingLight*.36+env*(.65+.49*shine)+vec3(.008,.019,.031);
    outgoingLight*=1.-.25*wire*smoothstep(.15,.35,finishPoint.z);
   #else
    outgoingLight+=diffuseColor.rgb*(.105+.165*smoothstep(-.12,.84,altitude));
    outgoingLight+=env*(.25+.62*shine)+vec3(.038,.074,.114)*shine;
   #endif
   #include <opaque_fragment>
  `);
 };
 if(kind==='glass')m.defines={...m.defines,COAST_COMPACT_GLASS:1};
 m.customProgramCacheKey=()=>'coast-compact-finish-2-'+kind;
 M.set(key,m);return m;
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
 const isTall=id==='suv'||id==='van', bw=w*(isTall?.91:.87),rw=bw*(id==='apex'?.71:id==='porsche'?.76:isTall?.90:.80),yb=d.belt+.08;
 const rr=d.roof+.02, F=d.glassF,A=d.roofF,R=d.roofR,E=d.glassR;
 const glassColor=(u,v)=>{let bottom=color('#142835'),top=color(isTall?'#486476':'#4b687a'),t=.25+.64*v+.07*Math.cos(u*3.6);return [0,1,2].map(i=>mix(bottom[i],top[i],t));};
 function wind(x,t,front){let z=mix(front?F:E,front?A:R,t),a=mix(bw*.965,rw,t),y=mix(yb+.01,rr-.028,t);return [x*a,y+.024*(1-x*x),z+(front?-1:1)*(.047*(1-x*x))];}
 for(let front of [true,false]){
  B.patch(lod?4:8,2,(u,v)=>wind(u*2-1,v,front),[0,.6,front?-1:1],glassColor);
  for(let s of [-1,1]){let a=wind(s,0,front),b=wind(s,1,front);P.tube(a,b,isTall?.055:.044,bodyCol,6);}
 }
 // Roof centre & side cant rails.
 P.patch(8,3,(u,v)=>{let x=u*2-1;return [x*rw,mix(rr-.024,rr+.025,1-x*x)+(id==='porsche'?.025:.013)*Math.sin(v*Math.PI),mix(A,R,v)];},[0,1,0],bodyCol);
 for(let s of [-1,1]){
  let sidePoint=(u,v)=>{let a=mix(F,A,v),b=mix(E,R,v);return [s*(mix(bw,rw,v)+.009*Math.sin(u*Math.PI)),mix(yb,rr-.029,v),mix(a,b,u)];};
  B.patch(4,2,sidePoint,[s,0,0],(u,v)=>glassColor(1-u,.66*v));
  let sideRail=(u,v)=>sidePoint(u,v);
  P.tube(sideRail(0,1),sideRail(1,1),.028,bodyCol,6);
  D.tube(sideRail(0,.03),sideRail(1,.03),.018,CHROME,5);
  if(id!=='apex'){let b=id==='gt'||id==='porsche'?.74:.48;D.tube(sideRail(b,0),sideRail(b,1),id==='suv'?.045:.032,INK,5);}
  if(isTall)D.tube(sideRail(.78,0),sideRail(.80,1),.041,INK,5);
  if(id==='van'){let a=sidePoint(.49,.10),b=sidePoint(.99,.10),c=sidePoint(.99,.91),e=sidePoint(.49,.91);for(let p of [a,b,c,e])p[0]+=.016*s;P.q(a,b,c,e,bodyCol,[s,0,0]);}
  let mz=F+.14, my=yb+.025, mx=bw-.025;
  D.tube([s*mx,my,mz],[s*(w+.058),my+.075,mz-.05],.024,INK,5);
  P.box(s*(w+.091),my+.075,mz-.076,.15,.096,.16,bodyCol);
  B.box(s*(w+.091),my+.074,mz+.002,.115,.067,.016,'#8299a4');
  // Flush handles, door shut lines & sculpted rocker panel.
  let rz1=d.front+d.r+.08,rz2=d.rear-d.r-.08;
  D.tube([s*w*.956,d.base+.068,rz1],[s*w*.956,d.base+.068,rz2],isTall?.045:.032,INK,5);
  if(!lod)for(let z of (id==='gt'||id==='apex'||id==='porsche'?[R+.02]:[.00,1.02])){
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
  if(id==='porsche'){
   const cx=s*w*.73,cz=zF+.25,cy=profile(d,cz).s+.060;
   const pt=(ang,rise=0)=>[cx+.105*Math.cos(ang),cy+.055*Math.sin(ang)+rise,cz+.19*Math.sin(ang)];
   for(let j=0;j<16;j++){const a=j*Math.PI/8,b=(j+1)*Math.PI/8;D.tri([cx,cy,cz],pt(a),pt(b),'#283338',[0,1,-.3]);L.tri([cx,cy+.009,cz],pt(a,.009),pt(b,.009),'#e5f1f1',[0,1,-.3]);}
  }else{D.box(s*mix(a,b,.5),y-.018,zF,.035+(b-a),isTall?.098:.067,.037,INK);
  L.q([s*a,y-.014,zF-.028],[s*b,y-.002,zF-.028],[s*b,y+(isTall?.048:.033),zF-.026],[s*a,y+.015,zF-.026],'#d7eeef',[0,0,-1]);}
  if(!lod){L.box(s*b,y-.008,zF-.026,.024,.057,.009,'#fff0ca');D.box(s*f.w*.74,mix(d.base,f.s,.36),zF,.17,.05,.034,INK);}
 }
 D.box(0,d.base+.045,zR-.036,r.w*1.72,.100,.14,INK);
 let tailY=r.s-.009,full=id==='gt'||id==='apex'||id==='porsche';
 if(full){D.box(0,tailY,zR+.003,r.w*1.65,.072,.020,INK);T.box(0,tailY+.008,zR+.016,r.w*1.48,.020,.013,'#f1543a');}
 for(let s of [-1,1]){let cx=r.w*(full?.81:.68);
  for(let line=0;line<(id==='apex'?1:2);line++){let yy=tailY+.010-line*.034;T.box(s*cx,yy,zR+.019,full?.136:r.w*.37,id==='apex'?.035:.024,.018,'#ff4b37');}
  if(id!=='van'){D.box(s*r.w*.64,d.base+.093,zR-.015,id==='gt'?.164:.13,.081,.09,ALLOY);D.box(s*r.w*.64,d.base+.093,zR+.031,id==='gt'?.129:.094,.045,.012,INK);}
 }
 // Neutral coastal plates with tiny abstract registration stripes.
 D.box(0,mix(d.base,r.s,.49),zR+.011,.37,.109,.022,'#d6d4b8');
 if(!lod)for(let j=0;j<5;j++)D.box((j-2)*.035,mix(d.base,r.s,.49),zR+.026,.012+(j%2)*.005,.031,.008,'#455663');
 // Vela's open deck vents & integrated ducktail; grand-tourer spoiler lip.
 if(id==='apex'||id==='gt'||id==='porsche'){
  let z=half-.13,y=profile(d,z).s+.083;P.box(0,y+.01,z,w*1.50,.047,.14,bodyCol);
  if(id==='apex')for(let j=0;j<(lod?3:6);j++){let zz=E+.16+j*.14;D.box(0,profile(d,zz).s+.089,zz,w*.76,.012,.057,INK);}
 }
 if(!lod&&id==='apex')compactVela(D,T,zR);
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
 const d=DATA[id],P=new Batch(),D=new Batch(),w=d.w/2,h=d.l/2,tall=id==='suv'||id==='van',lamps=[];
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
  markLamp(D,lamps,()=>D.q([side*a,y-.018,-h-.025],[side*b,y-.004,-h-.025],[side*b,y+.035,-h-.025],[side*a,y+.017,-h-.025],'#d7eeef',[0,0,-1]));
 }
 const fascia=profile(d,-h),yy=mix(d.base,fascia.s,.45);
 D.q([-w*.50,yy-.07,-h-.012],[w*.50,yy-.07,-h-.012],[w*.50,yy+.07,-h-.012],[-w*.50,yy+.07,-h-.012],INK,[0,0,-1]);
 // Preserve the rear bright registration and dark lower bumper: both remain visible at subcompact screen sizes.
 const aft=profile(d,h),backY=mix(d.base,aft.s,.49),backZ=h+.029;
 D.q([-.185,backY-.0545,backZ],[.185,backY-.0545,backZ],[.185,backY+.0545,backZ],[-.185,backY+.0545,backZ],'#d6d4b8',[0,0,1]);
 D.q([-aft.w*.86,d.base-.005,h+.009],[aft.w*.86,d.base-.005,h+.009],[aft.w*.86,d.base+.095,h+.009],[-aft.w*.86,d.base+.095,h+.009],INK,[0,0,1]);
 return {paint:P.geo(),trim:lampGeo(D,lamps)};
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

// Purpose-built near highway silhouettes. The player and frozen distant traffic
// have independent geometry. All three mesh/material roles and collision bounds
// remain fixed; the brake lamp mesh is unchanged from the original.
function nearTrafficGeometry(id){
 const d=DATA[id],P=new Batch(),D=new Batch(),T=new Batch(),w=d.w*.5,h=d.l*.5,tall=id==='suv'||id==='van',van=id==='van',sport=id==='gt'||id==='apex';
 const frontWrap=sport?.175:van?.085:.135, rearWrap=sport?.085:van?.045:.068,lamps=[];
 // Longitudinal samples: chamfered nose/tail, full 8-segment open wheel arches,
 // and smooth mid-body stations without redundant strips.
 const zs=new Set([-h,-h+.08,-h+.25,h-.25,h-.08,h]);
 for(const wz of [d.front,d.rear]){
  const rr=d.r+.045;
  for(let j=0;j<=8;j++)zs.add(wz-rr*Math.cos(j*Math.PI/8));
  zs.add(wz-rr-.022);zs.add(wz+rr+.022);
 }
 const midLo=d.front+d.r+.085,midHi=d.rear-d.r-.085;
 for(let j=1;j<=5;j++)zs.add(mix(midLo,midHi,j/6));
 const zlist=[...zs].sort((a,b)=>a-b);
 const side=(x,y,z,sgn)=>[x*sgn,y,z];
 function nearProfile(z){
  const q=profile(d,z),f=Math.abs(z/h);
  let s=q.s+.007,half=q.w;
  if(id==='apex'){
   const haunch=Math.exp(-Math.pow((z-d.rear)/.52,2));
   half+=.028*haunch;s+=.026*haunch-.018*Math.exp(-Math.pow((z+h*.52)/.45,2));
  }else if(id==='gt'){
   const haunch=Math.exp(-Math.pow((z-d.rear)/.56,2));
   half+=.022*haunch;s+=.018*haunch+.022*Math.exp(-Math.pow((z-(h-.16))/.24,2));
  }else if(id==='sedan'){
   if(z>d.glassR)s+=.024*(1-Math.pow(clamp((z-d.glassR)/Math.max(.1,h-d.glassR),0,1),2.5));
   half+=.008*Math.exp(-Math.pow((z-d.rear)/.48,2));
  }else if(id==='suv'){
   const flare=Math.max(Math.exp(-Math.pow((z-d.front)/.36,2)),Math.exp(-Math.pow((z-d.rear)/.36,2)));
   half+=.018*flare;s+=.016*(1-f*f*.5);
  }else if(van){
   if(z>d.glassF+.25)s+=.038;
  }
  return {w:half,s};
 }
 function section(z,sgn){
  const q=nearProfile(z),wheelZ=Math.min(Math.abs(z-d.front),Math.abs(z-d.rear));
  const rr=d.r+.045,arch=wheelZ<rr?d.r+Math.sqrt(Math.max(0,rr*rr-wheelZ*wheelZ)):d.base;
  const b=Math.max(d.base,arch),s=q.s,half=q.w,inArch=wheelZ<rr;
  const fz=z<d.front?clamp((d.front-z)/(h+d.front),0,1):z>d.rear?clamp((z-d.rear)/(h-d.rear),0,1):0;
  const wrap=(z<0?frontWrap:rearWrap)*Math.pow(fz,1.9);
  const archFlare=inArch?(id==='suv'?.020:sport?.016:.011)*Math.sin(Math.acos(clamp(wheelZ/rr,0,1))):0;
  const sillTuck=inArch?0:(van?.012:.020);
  const hoodDome=(id==='gt'&&z<d.glassF)?.020*Math.sin(clamp((d.glassF-z)/Math.max(.1,d.glassF+h),0,1)*Math.PI):0;
  // 8-point (7-segment) cross section: underbody, rocker undercut, lower flank,
  // crisp shoulder crease, chamfered upper fender, hood/deck bevel and crown.
  const pts=[
   [0,d.base+.022],
   [half*.84,b],
   [half*(.955-sillTuck)+archFlare,b+.020],
   [half*(.996+archFlare*.4),mix(b,s,.44)],
   [half*(1.005+archFlare*.25),s-.020],
   [half*.905,s+.026],
   [half*.56,s+.064+hoodDome*.45],
   [0,s+.086+hoodDome]
  ];
  return pts.map(([x,y])=>side(x,y,z-Math.sign(z)*wrap*Math.pow(x/Math.max(.01,half),2),sgn));
 }
 for(const s of [-1,1]){
  const rows=zlist.map(z=>section(z,s));
  P.patch(rows.length-1,7,(u,v)=>rows[Math.round(u*(rows.length-1))][Math.round(v*7)],(u,v)=>v<.16?[0,-1,0]:v>.65?[s*.24,1,0]:[s,0,0],(u,v)=>v<.15?'#a7a79e':v<.29?'#c8cac1':'#ffffff');
  // Chamfered 3D front and rear bumper caps instead of flat vertical slabs.
  for(const [z,index] of [[-h,0],[h,rows.length-1]]){
   const a=rows[index],sgnEnd=Math.sign(z),midY=mix(d.base,a[5][1],.45);
   const b=a.map((p,k)=>{
    const zPush=k<=1?-.024:k<=3?.014:k===4?.008:.002;
    return [p[0]*.66,mix(p[1],midY,.24),k<=1?p[2]-sgnEnd*.024:mix(p[2],sgnEnd*(h+zPush),.60)];
   });
   const center=[0,midY,sgnEnd*(h+.006)];
   for(let k=0;k<7;k++){
    P.q(a[k],a[k+1],b[k+1],b[k],k<2?'#b9bbb2':'#ffffff',[0,0,sgnEnd]);
    P.tri(center,b[k],b[k+1],'#ffffff',[0,0,sgnEnd]);
   }
  }
  // Outer arch lip (dark cladding on SUV) plus closed inner wheel-well liner.
  for(const z of [d.front,d.rear]){
   const rr=d.r+.045;
   for(let j=0;j<8;j++){
    function lip(k,depth){const a=k*Math.PI/8,pz=z-rr*Math.cos(a),py=d.r+rr*Math.sin(a),px=nearProfile(pz).w;return side(px*(depth?.83:(id==='suv'?.975:.952)),py+(depth?-.010:.002),pz,s);}
    const inner=(k)=>{const a=k*Math.PI/8,pz=z-rr*.92*Math.cos(a),py=d.r+rr*.90*Math.sin(a);return side(w*.58,py-.015,pz,s);};
    D.q(lip(j,false),lip(j+1,false),lip(j+1,true),lip(j,true),id==='suv'?'#252c2e':'#1c2225',[s*.4,-1,0]);
    D.q(lip(j,true),lip(j+1,true),inner(j+1),inner(j),'#14191c',[s,0,0]);
   }
  }
 }
 // Continuous curved roof, tumblehome side glasshouse, recessed glazing and
 // sculpted painted pillars per vehicle class.
 const F=d.glassF,A=d.roofF,R=d.roofR,E=d.glassR;
 const bw=w*(tall?.91:.87),rw=bw*(id==='apex'?.71:tall?.90:.80),low=d.belt+.08,top=d.roof+.02;
 const halfCanopy=(t,v)=>mix(bw,rw,Math.pow(t,1.16))+(van?.008:.020)*Math.sin(t*Math.PI)-.024*Math.sin(v*Math.PI)*t;
 const edge=(v,t,sgn)=>side(halfCanopy(t,v),mix(low,top-.022,t)+.014*Math.sin(t*Math.PI)+.008*Math.sin(v*Math.PI),mix(mix(F,E,v),mix(A,R,v),t),sgn);
 function glassEnd(fr,u,t,recess=0){
  const x=u*2-1,v=fr?0:1,e=edge(v,t,1),arch=(1-x*x);
  return [x*(e[0]-recess*.35),e[1]+.031*arch*t,e[2]+(fr?-1:1)*((.048*(1-t)+.014*t)*arch-recess)];
 }
 function bodyHeight(x,z){
  const q=section(z,1);
  for(let i=q.length-1;i>3;i--){
   const a=q[i],b=q[i-1];if(x<=b[0]&&x>=a[0])return mix(a[1],b[1],(x-a[0])/Math.max(.001,b[0]-a[0]));
  }
  return q[4][1]-.015;
 }
 const seal=(p,t)=>[p[0],mix(bodyHeight(Math.abs(p[0]),p[2])-.016,p[1],t),p[2]];
 for(const s of [-1,1])P.patch(8,1,(u,v)=>seal(edge(u,0,s),v),[s,0,0],'#ffffff');
 for(const f of [true,false])P.patch(8,1,(u,v)=>seal(glassEnd(f,u,0),v),[0,.4,f?-1:1],'#ffffff');
 const baseGlass='#19313d',glassColor=(u,v)=>{const a=color('#162c37'),b=color('#527080');const k=.08+.78*v;return a.map((x,i)=>mix(x,b[i],k));};
 // Smooth 4-segment longitudinal roof crown meeting both curved windshield headers.
 P.patch(8,4,(u,v)=>{const x=u*2-1,a=glassEnd(true,u,1),b=glassEnd(false,u,1);return [mix(a[0],b[0],v),mix(a[1],b[1],v)+.015*Math.sin(v*Math.PI)*(1-x*x),mix(a[2],b[2],v)];},[0,1,0],'#ffffff');
 // Front windscreen recessed behind painted A-pillars.
 D.patch(6,3,(u,v)=>{const uu=mix(.06,.94,u),rec=(1-Math.pow(v,4))*(1-Math.pow(u*2-1,6))*.010;return glassEnd(true,uu,v,rec);},[0,.65,-1],glassColor);
 for(const [u0,u1] of [[0,.075],[.925,1]])P.patch(1,3,(u,v)=>glassEnd(true,mix(u0,u1,u),v),[0,.65,-1],'#ffffff');
 if(van){
  P.patch(8,3,(u,v)=>glassEnd(false,u,v),[0,.3,1],'#ffffff');
  for(const [u0,u1] of [[.08,.47],[.53,.92]])D.patch(2,1,(u,v)=>{const p=glassEnd(false,mix(u0,u1,u),mix(.40,.88,v));p[2]+=.008;return p;},[0,.4,1],baseGlass);
  D.patch(1,2,(u,v)=>{const p=glassEnd(false,.5+(u-.5)*.005,v);p[2]+=.008;return p;},[0,.3,1],'#343b3e');
  D.box(-.06,low+.28,E-.04,.026,.095,.030,INK);D.box(.06,low+.28,E-.04,.026,.095,.030,INK);
 }else{
  D.patch(6,3,(u,v)=>{const uu=mix(.06,.94,u),rec=(1-Math.pow(v,4))*(1-Math.pow(u*2-1,6))*.010;return glassEnd(false,uu,v,rec);},[0,.65,1],glassColor);
  for(const [u0,u1] of [[0,.08],[.92,1]])P.patch(1,3,(u,v)=>glassEnd(false,mix(u0,u1,u),v),[0,.65,1],'#ffffff');
 }
 for(const sg of [-1,1]){
  const intervals=van?[[0,.07,'paint'],[.07,.35,'glass'],[.35,.40,'trim'],[.40,1,'paint']]:
   id==='gt'?[[0,.065,'paint'],[.065,.70,'glass'],[.70,.75,'trim'],[.75,.93,'glass'],[.93,1,'paint']]:
   id==='apex'?[[0,.085,'paint'],[.085,.84,'glass'],[.84,1,'paint']]:
   id==='suv'?[[0,.065,'paint'],[.065,.41,'glass'],[.41,.45,'trim'],[.45,.75,'glass'],[.75,.80,'trim'],[.80,.935,'glass'],[.935,1,'paint']]:
   [[0,.07,'paint'],[.07,.47,'glass'],[.47,.515,'trim'],[.515,.93,'glass'],[.93,1,'paint']];
  for(const [u0,u1,type] of intervals){
   const segs=type==='glass'?(van?3:4):1;
   (type==='paint'?P:D).patch(segs,3,(u,v)=>{
    const p=edge(mix(u0,u1,u),v,sg);
    if(type==='glass'){
     const ux=Math.min(u,1-u),vx=Math.min(v,1-v),bevel=clamp(ux*7,0,1)*clamp(vx*6,0,1);
     p[0]-=sg*.014*bevel;
    }
    return p;
   },[sg,0,0],type==='paint'?'#ffffff':type==='trim'?INK:glassColor);
  }
  const railStart=edge(0,.035,sg),railEnd=edge(1,.035,sg);
  D.tube(railStart,railEnd,.012,van?'#374044':id==='apex'?INK:'#94a5ab',4);
  // Swept wing mirrors with recessed mirror face.
  const mx=w+.09,my=low+.10,mz=F+.07;
  D.tube([sg*(bw-.023),low+.016,F+.14],[sg*mx,my,mz],.024,INK,4);
  function mir(u,v){return [sg*(mx+(.073*Math.cos(u*Math.PI*2))*(1-.20*v)),my+.045*Math.sin(u*Math.PI*2)*(1-.16*v),mz+mix(-.075,.075,v)];}
  P.patch(6,1,mir,[sg,0,0],'#ffffff');
  for(let j=0;j<6;j++){const a=j/6,b=(j+1)/6;P.tri([sg*mx,my,mz-.075],mir(a,0),mir(b,0),'#ffffff',[0,0,-1]);D.tri([sg*mx,my,mz+.075],mir(a,1),mir(b,1),'#798e9d',[0,0,1]);}
  // Sculpted lower rocker skirt between the wheel arches.
  const rz1=d.front+d.r+.05,rz2=d.rear-d.r-.05,skX=w*.955;
  D.patch(2,1,(u,v)=>[sg*(skX+(v===0?-.018:.014)),d.base+.015+v*.052,mix(rz1,rz2,u)],[sg,-.3,0],id==='suv'?'#262c2e':'#1c2326');
  // Flush door handles and subtle shut lines.
  for(const z of sport?[R+.09]:van?[F+.87,R-.57]:[-.18,.94]){
   const q=nearProfile(z),y=q.s-.061;
   D.box(sg*q.w,y,z,.014,.026,.138,INK);
   D.q([sg*(q.w+.004),y-.055,z+.105],[sg*(q.w*.993+.007),y-.055,z+.116],[sg*(q.w*.96+.007),Math.max(d.base+.10,y-.38),z+.116],[sg*(q.w*.96+.007),Math.max(d.base+.10,y-.38),z+.105],'#39464b',[sg,0,0]);
  }
  if(id==='apex'){
   const aa=nearProfile(.76).w;
   D.q([sg*(aa+.002),.39,.38],[sg*(aa+.005),.58,.96],[sg*(aa+.028),.74,1.05],[sg*(aa+.028),.65,.72],'#141b1f',[sg,0,0]);
  }
  if(id==='suv'){
   D.tube([sg*rw*.82,top+.034,A+.05],[sg*rw*.82,top+.034,R-.06],.021,'#8c959a',5);
   for(const z of [A+.14,R-.16])D.box(sg*rw*.82,top+.016,z,.034,.045,.055,INK);
  }
  if(van){
   const f=d.front+.9,r=d.rear-.30,y=d.belt+.20;
   D.q([sg*(w*.89+.01),y,f],[sg*(w*.89+.01),y+.012,f],[sg*(w*.89+.01),y+.012,r],[sg*(w*.89+.01),y,r],'#6f7c83',[sg,0,0]);
  }
 }
 // Class rear aero: ducktail/spoiler/louvers.
 if(sport){const z=h-.13,y=nearProfile(z).s+.084;P.box(0,y+.01,z,w*1.50,.045,.14,'#ffffff');}
 if(id==='apex')for(let j=0;j<5;j++){const zz=E+.18+j*.15;D.box(0,nearProfile(zz).s+.088,zz,w*.76,.012,.055,INK);}
 if(id==='suv')P.box(0,top+.008,R+.10,rw*1.85,.036,.16,'#ffffff');
 // Sculpted front & rear fascia: curved wraparound recessed headlamp pockets,
 // class-specific grille/slats/chin splitter, rear diffuser and exhausts.
 const ff=nearProfile(-h),rr=nearProfile(h),zr=h+.006;
 const frontZ=(x,off=.012)=>-h+frontWrap*Math.pow(clamp(Math.abs(x)/Math.max(.1,ff.w),0,1),2)-off;
 const backZ=(x,off=.012)=>h-rearWrap*Math.pow(clamp(Math.abs(x)/Math.max(.1,rr.w),0,1),2)+off;
 const frontPt=(x,y,off=.012)=>[x,y,frontZ(x,off)];
 const backPt=(x,y,off=.012)=>[x,y,backZ(x,off)];
 // Front upper grille + horizontal bars (sport/sedan/suv/van) & lower chin intake.
 const intakeY=mix(d.base,ff.s,.43),intakeW=ff.w*(id==='apex'?.62:tall?.58:.50),intakeH=(ff.s-d.base)*(van?.39:sport?.31:.38);
 D.patch(4,1,(u,v)=>frontPt((u*2-1)*intakeW*mix(1,.88,v),intakeY+mix(-intakeH*.52,intakeH*.50,v),.014),[0,0,-1],INK);
 for(let k=0;k<2;k++){
  const gy=intakeY-intakeH*.18+k*intakeH*.36;
  D.patch(4,1,(u,v)=>frontPt((u*2-1)*intakeW*.86,gy+v*.010,.020),[0,0,-1],id==='apex'?'#3b4448':'#7e8c91');
 }
 // Front chin splitter / SUV skid plate.
 D.patch(4,1,(u,v)=>frontPt((u*2-1)*ff.w*.80*mix(1,.94,v),d.base+mix(.016,.056,v),mix(.026,.018,v)),[0,-.3,-1],id==='suv'?'#7f8c90':INK);
 // Recessed wraparound headlamp pockets & side brake/fog ducts.
 const hy=ff.s-.024,hIn=ff.w*(sport?.44:van?.56:.53),hOut=ff.w*.91;
 for(const sg of [-1,1]){
  const a=sg*hIn,b=sg*hOut,n=[0,0,-1];
  // Outer dark recessed housing hugging the curved front corner.
  D.patch(2,1,(u,v)=>frontPt(mix(a,b,u),mix(hy-.050,hy+(tall?.030:.018),v)+u*.012,.012),n,'#182127');
  // Metallic reflector step & crisp DRL signature inside housing.
  D.patch(2,1,(u,v)=>frontPt(mix(a+sg*.012,b-sg*.010,u),mix(hy-.040,hy+(tall?.022:.012),v)+u*.012,.016),n,'#8899a0');
  markLamp(D,lamps,()=>D.patch(2,1,(u,v)=>frontPt(mix(a+sg*.014,b-sg*.012,u),mix(hy+.002,hy+(tall?.022:.014),v)+u*.012,.021),n,'#e5f3ef'));
  const px=sg*mix(hIn,hOut,.62);
  markLamp(D,lamps,()=>D.q(frontPt(px-.025,hy-.030,.024),frontPt(px+.025,hy-.030,.024),frontPt(px+.025,hy+.006,.024),frontPt(px-.025,hy+.006,.024),'#fff1cc',n));
  // Lower side brake-duct / fog pocket.
  D.q(frontPt(sg*ff.w*.64,intakeY-.040,.016),frontPt(sg*ff.w*.88,intakeY-.032,.016),frontPt(sg*ff.w*.88,intakeY+.022,.016),frontPt(sg*ff.w*.64,intakeY+.014,.016),'#161d21',n);
 }
 // Rear fascia: recessed tail-lamp housing framing the frozen T brake meshes,
 // diffuser/valance, dual exhausts and coastal license plate.
 const origR=profile(d,h),tailY=origR.s-.009;
 if(sport){
  D.box(0,tailY,zr-.001,origR.w*1.66,.076,.020,INK);
  T.box(0,tailY+.008,zr+.016,origR.w*1.48,.020,.013,'#f1543a');
 }
 for(const sg of [-1,1]){
  const cx=origR.w*(sport?.81:.68),tw=sport?.136:origR.w*.37;
  D.box(sg*cx,tailY-.008,zr-.028,tw+.034,.114,.076,'#1f2428');
  if(!sport)D.q([sg*(cx-tw*.42),tailY-.013,zr+.015],[sg*(cx+tw*.42),tailY-.013,zr+.015],[sg*(cx+tw*.42),tailY-.003,zr+.015],[sg*(cx-tw*.42),tailY-.003,zr+.015],'#d7e4e8',[0,0,1]);
  for(let line=0;line<(id==='apex'?1:2);line++){const yy=tailY+.010-line*.034;T.box(sg*cx,yy,zr+.019,tw,id==='apex'?.035:.024,.018,'#ff4b37');}
  if(!van){
   D.tube([sg*rr.w*.60,d.base+.078,backZ(rr.w*.60,-.012)],[sg*rr.w*.60,d.base+.078,backZ(rr.w*.60,.026)],id==='gt'||id==='apex'?.040:.032,'#939fa4',6);
   for(let j=0;j<6;j++){const a0=j*Math.PI/3,a1=(j+1)*Math.PI/3,ex=sg*rr.w*.60,ey=d.base+.078,ez=backZ(rr.w*.60,.026),er=id==='gt'||id==='apex'?.030:.024;
    D.tri([ex,ey,ez],[ex+er*Math.cos(a0),ey+er*Math.sin(a0),ez],[ex+er*Math.cos(a1),ey+er*Math.sin(a1),ez],'#13171a',[0,0,1]);
   }
  }
 }
 D.patch(4,1,(u,v)=>backPt((u*2-1)*rr.w*.84*mix(1,.94,v),d.base+mix(.016,.098,v),mix(.012,.020,v)),[0,-.2,1],id==='suv'?'#283034':INK);
 if(sport)for(const fx of [-.34,0,.34])D.box(rr.w*fx,d.base+.056,backZ(rr.w*fx,.022),.022,.070,.026,'#14191c');
 const py=mix(d.base,origR.s,.49);
 D.q([-.20,py-.066,zr+.005],[.20,py-.066,zr+.005],[.20,py+.066,zr+.005],[-.20,py+.066,zr+.005],'#192024',[0,0,1]);
 D.box(0,py,zr+.013,.37,.109,.012,'#d6d4b8');
 for(let j=0;j<3;j++)D.box((j-1)*.055,py,zr+.022,.016,.031,.006,'#596465');
 if(van)D.box(.07,rr.s+.20,zr-.17,.14,.03,.025,INK);
 // Proportioned 16-segment wheels (bottom vertex exact y=0), rounded tread &
 // sidewall shoulders, inner barrel, rotor, rim lip and class-specific spokes.
 const tyre=new Batch(),rad=d.r,steps=16,th=rad*.67,outer=th*.50;
 const ri=rad*(id==='apex'?.73:id==='gt'?.71:id==='sedan'?.66:id==='suv'?.61:.58);
 const pt=(x,r,a)=>[x,r*Math.sin(a),r*Math.cos(a)];
 const rings=[[-outer,rad*.84],[-outer*.76,rad],[outer*.76,rad],[outer,rad*.84],[outer+.003,ri]];
 for(let k=0;k<rings.length-1;k++){
  const [x,r]=rings[k],[xx,rr2]=rings[k+1];
  tyre.patch(steps,1,(u,v)=>pt(mix(x,xx,v),mix(r,rr2,v),u*2*Math.PI),u=>[k===0?-.35:k===3?.7:.15,Math.sin(u*2*Math.PI),Math.cos(u*2*Math.PI)],k===1?'#171c20':'#282e31');
 }
 const ring=(a,b,x,xx,c)=>tyre.patch(steps,1,(u,v)=>pt(mix(x,xx,v),mix(a,b,v),u*2*Math.PI),[1,0,0],c);
 const disk=(r,x,c)=>{for(let i=0;i<steps;i++)tyre.tri([x,0,0],pt(x,r,i*2*Math.PI/steps),pt(x,r,(i+1)*2*Math.PI/steps),c,[1,0,0]);};
 disk(ri,outer-.024,'#22282c');
 disk(ri*.72,outer-.016,van?'#32393e':'#5e686e');
 ring(ri,ri*.88,outer+.003,outer+.012,'#93a1aa');
 disk(ri*.24,outer+.017,'#738088');
 const count=id==='apex'?5:id==='gt'?7:6;
 for(let j=0;j<count;j++){
  const a=j*2*Math.PI/count,tw=van?.16:.095;
  if(id==='apex'){
   for(const off of [-.14,.14])tyre.q(pt(outer+.017,ri*.22,a+off-.06),pt(outer+.017,ri*.22,a+off+.06),pt(outer+.012,ri*.90,a+off*.6+.05),pt(outer+.012,ri*.90,a+off*.6-.05),'#9da8b0',[1,0,0]);
  }else{
   tyre.q(pt(outer+.018,ri*.22,a-tw),pt(outer+.018,ri*.22,a+tw),pt(outer+.012,ri*.91,a+tw+.10),pt(outer+.012,ri*.91,a-tw+.10),van?'#7d8a91':'#a7b2b9',[1,0,0]);
  }
 }
 if(sport)tyre.q([outer-.011,-.05,ri*.42],[outer-.011,.05,ri*.42],[outer-.011,.05,ri*.66],[outer-.011,-.05,ri*.66],'#a53f2b',[1,0,0]);
 const track=w-rad*.335-d.track;for(const z of [d.front,d.rear])for(const s of [-1,1])D.append(tyre,[s*track,rad,z],s);
 return {paint:P.geo(),trim:lampGeo(D,lamps),tails:T.geo()};
}

// Sculpted player-only Marée GT coupe geometry.
// Keeps DATA.gt physics bounds, wheel animation, material contract, draw count,
// other player classes, and all AI traffic LODs unchanged.
function playerGtGeometry(){
 const d=DATA.gt,P=new Batch(),B=new Batch(),D=new Batch(),L=new Batch(),T=new Batch();
 const bodyCol='#ffffff',w=d.w*.5,half=d.l*.5,rr=d.r+.056;
 const frontWrap=.175,rearWrap=.135,frontStart=d.front-rr,rearStart=d.rear+rr;
 const zs=new Set();
 for(let i=0;i<=20;i++)zs.add(-half+d.l*i/20);
 for(const z of [-half+.04,-half+.10,-half+.19,-half+.32,half-.32,half-.19,half-.10,half-.04])zs.add(z);
 for(const wz of [d.front,d.rear]){
  zs.add(wz-rr-.020);zs.add(wz+rr+.020);
  for(let i=0;i<=12;i++)zs.add(wz-rr*Math.cos(i*Math.PI/12));
 }
 const zlist=[...new Set([...zs].map(z=>Math.round(clamp(z,-half,half)*1e5)/1e5))].sort((a,b)=>a-b);
 const gtProfile=(z)=>{
  const q=profile(d,z);
  const fSwell=Math.exp(-Math.pow((z-d.front)/.44,2));
  const waist=Math.exp(-Math.pow((z+.20)/.58,2));
  const haunch=Math.exp(-Math.pow((z-1.24)/.56,2));
  const haunchLift=Math.exp(-Math.pow((z-1.16)/.55,2));
  const duck=Math.exp(-Math.pow((z-(half-.15))/.27,2));
  const noseDrop=Math.pow(clamp((-1.82-z)/Math.max(.01,half-1.82),0,1),1.8);
  const width=q.w+.016*fSwell-.016*waist+.036*haunch;
  const shoulder=q.s+.014*fSwell+.028*haunchLift+.040*duck-.022*noseDrop;
  return {w:width,s:shoulder,haunch:haunchLift,fSwell,duck};
 };
 const frontW=gtProfile(-half).w,rearW=gtProfile(half).w;
 const endZ=(face,x,off=0)=>{
  const wrap=face<0?frontWrap:rearWrap,refW=face<0?frontW:rearW;
  const xf=clamp(Math.abs(x)/Math.max(.01,refW),0,1);
  return face*(half-wrap*Math.pow(xf,1.9)+off);
 };
 const frontZ=(x,off=0)=>endZ(-1,x,off),backZ=(x,off=0)=>endZ(1,x,off);
 const ringWrap=(z,x,halfW)=>{
  if(z<frontStart){
   const fz=clamp((frontStart-z)/Math.max(.01,half+frontStart),0,1);
   return z+frontWrap*Math.pow(fz,1.85)*Math.pow(clamp(Math.abs(x)/Math.max(.01,halfW),0,1),1.9);
  }
  if(z>rearStart){
   const rz=clamp((z-rearStart)/Math.max(.01,half-rearStart),0,1);
   return z-rearWrap*Math.pow(rz,1.80)*Math.pow(clamp(Math.abs(x)/Math.max(.01,halfW),0,1),1.9);
  }
  return z;
 };
 function gtRing(z,sgn){
  const q=gtProfile(z),a=q.w;
  const wheelZ=Math.min(Math.abs(z-d.front),Math.abs(z-d.rear));
  const inArch=wheelZ<rr;
  const arch=inArch?d.r+Math.sqrt(Math.max(0,rr*rr-wheelZ*wheelZ)):d.base;
  const b=Math.max(d.base,arch),s=Math.max(q.s,arch+.048),gap=Math.max(.050,s-b);
  const archFlare=inArch?.016*Math.sin(Math.acos(clamp(wheelZ/rr,-1,1))):0;
  const sillTuck=inArch?0:.026;
  const midSpan=1-clamp(Math.abs(z+.05)/.88,0,1);
  const scallop=inArch?0:.020*midSpan*midSpan;
  const haunchShelf=.015*q.haunch;
  const hoodT=z<d.glassF?clamp((d.glassF-z)/Math.max(.01,half+d.glassF),0,1):0;
  const hoodDome=hoodT>0?.020*Math.sin(hoodT*Math.PI):0;
  const fenderRidge=hoodT>0?.012*Math.sin(clamp((d.glassF-z)/Math.max(.01,1.62),0,1)*Math.PI)*q.fSwell:0;
  const pts=[
   [0,d.base+.014],
   [a*.72,d.base+.014],
   [a*.84,b],
   [a*(.950-sillTuck)+archFlare,b+gap*.22],
   [a*(.978-scallop*.75+archFlare*.85),b+gap*.50],
   [a*(1.002+archFlare*.40),b+gap*.78],
   [a*(.992+archFlare*.22),s-gap*.04],
   [a*.915,s+.028+haunchShelf],
   [a*.755,s+.050+fenderRidge*.7],
   [a*.440,s+.062+hoodDome*.65],
   [0,s+.080+hoodDome]
  ];
  return pts.map(([x,y])=>[sgn*x,y,ringWrap(z,x,a)]);
 }
 // Coach-built side body in 3 crease groups (underbody, sculpted flank/haunch, upper deck/hood).
 for(const sgn of [-1,1]){
  const rows=zlist.map(z=>gtRing(z,sgn)),last=rows.length-1;
  P.patch(last,2,(u,v)=>rows[Math.round(u*last)][Math.round(v*2)],[0,-1,0],'#aba79c');
  P.patch(last,4,(u,v)=>rows[Math.round(u*last)][2+Math.round(v*4)],[sgn,0,0],bodyCol);
  P.patch(last,4,(u,v)=>rows[Math.round(u*last)][6+Math.round(v*4)],[sgn*.20,1,0],bodyCol);
  // Smooth curved 3D front and rear bumper caps sharing exact ring vertices & endZ curve.
  for(const [face,idx] of [[-1,0],[1,last]]){
   const a=rows[idx],midY=mix(d.base,a[6][1],.46);
   const b=a.map(([x,y],k)=>{
    const nx=x*.72,out=k<=1?-.016:k<=4?.012:k<=7?.008:.002;
    const ny=k>=5?mix(y,midY,.14):mix(y,midY,.22);
    return [nx,ny,endZ(face,nx,out*.60)];
   });
   const c=a.map(([x,y],k)=>{
    const nx=x*.34,out=k<=1?-.012:k<=4?.012:k<=7?.008:.002;
    return [nx,mix(y,midY,.54),endZ(face,nx,out*.85)];
   });
   const ctr=[0,midY,face*(half+.009)];
   for(let k=0;k<10;k++){
    const col=k<2?'#b4b2a8':bodyCol;
    P.q(a[k],a[k+1],b[k+1],b[k],col,[0,0,face]);
    P.q(b[k],b[k+1],c[k+1],c[k],col,[0,0,face]);
    P.tri(ctr,c[k],c[k+1],col,[0,0,face]);
   }
  }
  // Curved painted return arch lip + closed dark inner wheel-well liner.
  for(const wz of [d.front,d.rear]){
   const steps=14,inX=sgn*w*.62;
   const lipPt=(k,inner)=>{
    const ang=k*Math.PI/steps,pz=wz-rr*Math.cos(ang),py=d.r+rr*Math.sin(ang),px=gtProfile(pz).w;
    return [sgn*px*(inner?.835:.958),py,pz];
   };
   const wellPt=(k)=>{const ang=k*Math.PI/steps;return [inX,d.r+rr*Math.sin(ang),wz-rr*Math.cos(ang)];};
   for(let k=0;k<steps;k++){
    const ang=(k+.5)*Math.PI/steps;
    D.q(lipPt(k,false),lipPt(k+1,false),lipPt(k+1,true),lipPt(k,true),'#1b2125',[sgn*.25,-Math.sin(ang),Math.cos(ang)]);
    D.q(lipPt(k,true),lipPt(k+1,true),wellPt(k+1),wellPt(k),'#13181b',[sgn,0,0]);
    D.tri([inX,d.r,wz],wellPt(k),wellPt(k+1),'#111619',[sgn,0,0]);
   }
   // Vertical lower arch skirt closures bridging wheel springline down to sill base.
   for(const [k,dir] of [[0,1],[steps,-1]]){
    const a=lipPt(k,false),b=lipPt(k,true),e=wellPt(k);
    D.q(a,[a[0],d.base,a[2]],[b[0],d.base,b[2]],b,'#1b2125',[0,0,dir]);
    D.q(b,[b[0],d.base,b[2]],[inX,d.base,e[2]],e,'#13181b',[sgn,0,0]);
   }
  }
  // Sculpted lower rocker blade with subtle rear aero kick ahead of rear wheel.
  const rz1=d.front+rr-.01,rz2=d.rear-rr+.01,skX=w*.945;
  D.patch(4,1,(u,v)=>{
   const fin=Math.pow(clamp((u-.72)/.28,0,1),2)*.018;
   return [sgn*(skX+(v===0?-.022:.016+fin)),d.base+.012+v*(.050+fin*.8),mix(rz1,rz2,u)];
  },[sgn,-.25,0],'#1a2125');
 }
 // Fastback curved glasshouse, tapered rear plan-view & sculpted C-pillar sail panels.
 const F=d.glassF,A=d.roofF,R=d.roofR,E=1.26;
 const low=d.belt+.08,top=d.roof+.02,bw=w*.865,rw=bw*.77;
 const canopyPt=(u,t,sgn)=>{
  const pinch=.058*Math.pow(clamp((u-.32)/.68,0,1),1.55)*(.42+.58*t);
  const hx=mix(bw,rw,Math.pow(t,1.15))+.026*Math.sin(t*Math.PI)-pinch;
  const yBase=low+.024*Math.pow(u,2.2);
  const y=mix(yBase,top-.024,t)+.018*Math.sin(t*Math.PI)+.016*Math.sin(u*Math.PI);
  const z=mix(mix(F,E,u),mix(A,R,u),t);
  return [sgn*hx,y,z];
 };
 const endGlass=(fr,u,t,recess=0)=>{
  const x=u*2-1,edge=canopyPt(fr?0:1,t,1),arch=1-x*x;
  const bow=(fr?.068:.062)*(1-(fr?.65:.55)*t)*arch;
  return [x*(edge[0]-recess*.30),edge[1]+.030*arch*t,edge[2]+(fr?-1:1)*(bow-recess)];
 };
 const deckY=(x,z)=>{
  const q=gtRing(clamp(z,-half,half),1);
  for(let i=q.length-1;i>5;i--){
   const hi=q[i],lo=q[i-1];
   if(x<=lo[0]&&x>=hi[0])return mix(hi[1],lo[1],(x-hi[0])/Math.max(.001,lo[0]-hi[0]));
  }
  return q[6][1]-.012;
 };
 const seal=(p,t)=>[p[0],mix(deckY(Math.abs(p[0]),p[2])-.020,p[1],t),p[2]];
 for(const sgn of [-1,1])P.patch(10,1,(u,v)=>seal(canopyPt(u,0,sgn),v),[sgn,.15,0],bodyCol);
 for(const fr of [true,false])P.patch(10,1,(u,v)=>seal(endGlass(fr,u,0),v),[0,.35,fr?-1:1],bodyCol);
 const glassCol=(u,v)=>{const a=color('#132834'),b=color('#527285'),k=.10+.74*v+.06*Math.cos((u-.5)*3.4);return a.map((c,i)=>mix(c,b[i],clamp(k,0,1)));};
 // Smooth fastback roof flowing into both curved headers + subtle central shark-fin.
 P.patch(10,6,(u,v)=>{
  const x=u*2-1,a=endGlass(true,u,1),b=endGlass(false,u,1);
  return [mix(a[0],b[0],v),mix(a[1],b[1],v)+.014*Math.sin(v*Math.PI)*(1-x*x),mix(a[2],b[2],v)];
 },[0,1,0],bodyCol);
 const finY=top+.014;
 D.q([-.012,finY-.012,.38],[.012,finY-.012,.38],[.008,finY+.028,.47],[-.008,finY+.028,.47],'#1a2227',[0,.3,-1]);
 D.q([-.012,finY-.012,.38],[0,finY+.028,.47],[0,finY-.010,.50],[-.012,finY-.012,.49],'#1a2227',[-1,.2,0]);
 D.q([.012,finY-.012,.38],[.012,finY-.012,.49],[0,finY-.010,.50],[0,finY+.028,.47],'#1a2227',[1,.2,0]);
 // Recessed curved front windshield & fastback rear glass with dark frit border & painted pillars.
 for(const fr of [true,false]){
  const n=[0,.72,fr?-1:1];
  const uLo=fr?.065:.085,uHi=fr?.935:.915;
  B.patch(8,4,(u,v)=>{
   const uu=mix(uLo,uHi,u),rec=(.012+.006*(1-v))*(1-Math.pow(u*2-1,6))*(1-Math.pow(v,5));
   return endGlass(fr,uu,v,rec);
  },n,(u,v)=>{
   const rim=Math.min(u,1-u)<.07||v<.06||v>.93;
   return rim?'#111c23':glassCol(u,v);
  });
  for(const [a0,a1] of [[0,uLo+.010],[uHi-.010,1]])P.patch(1,4,(u,v)=>endGlass(fr,mix(a0,a1,u),v),n,bodyCol);
 }
 // Side glazing: painted A-pillar, door glass, gloss B-pillar, tapering quarter window, sculpted C-pillar.
 for(const sgn of [-1,1]){
  const spans=[[0,.075,'paint'],[.075,.61,'glass'],[.61,.665,'trim'],[.665,.87,'glass'],[.87,1,'paint']];
  for(const [u0,u1,kind] of spans){
   const nx=kind==='glass'?4:1;
   (kind==='paint'?P:kind==='trim'?D:B).patch(nx,3,(u,v)=>{
    const uu=mix(u0,u1,u);
    const p=canopyPt(uu,v,sgn);
    if(kind==='glass'){
     if(u0>.6&&v===0)p[1]+=.048*Math.pow(u,1.6);
     const bevel=clamp(Math.min(u,1-u)*7,0,1)*clamp(Math.min(v,1-v)*6,0,1);
     p[0]-=sgn*.014*bevel;
    }
    return p;
   },[sgn,.25,0],kind==='paint'?bodyCol:kind==='trim'?INK:(u,v)=>{
    const rim=Math.min(u,1-u)<.08||v<.07||v>.92;
    return rim?'#132028':glassCol(1-u,.68*v);
   });
   // Painted door-line kick closing the tapered bottom edge under the rear quarter window.
   if(kind==='glass'&&u0>.6){
    P.patch(4,1,(u,v)=>{
     const uu=mix(u0,u1,u),p=canopyPt(uu,0,sgn);
     p[1]+=v*.050*Math.pow(u,1.6);
     return p;
    },[sgn,.25,0],bodyCol);
   }
  }
  // Curved brushed-alloy beltline and upper window arch trim following the canopy contour.
  for(let i=0;i<6;i++){
   const u0=i/6,u1=(i+1)/6;
   D.tube(canopyPt(u0,.028,sgn),canopyPt(u1,.028,sgn),.010,CHROME,5);
   D.tube(canopyPt(u0,.985,sgn),canopyPt(u1,.985,sgn),.009,'#263036',5);
  }
  // Aerodynamic teardrop wing mirrors hugging the door shoulder.
  const mx=w+.088,my=low+.115,mz=-.55;
  D.tube([sgn*(bw-.025),low+.030,-.49],[sgn*mx,my,mz],.020,INK,5);
  const mir=(u,v)=>{
   const a=u*Math.PI*2,t=1-.22*Math.pow(1-v,2);
   return [sgn*(mx+.072*Math.cos(a)*t),my+.044*Math.sin(a)*t,mz+mix(-.075,.075,v)];
  };
  P.patch(8,2,mir,u=>[sgn*Math.cos(u*Math.PI*2),Math.sin(u*Math.PI*2),-.15],bodyCol);
  for(let k=0;k<8;k++){
   const a=k/8,b=(k+1)/8;
   P.tri([sgn*mx,my,mz-.078],mir(a,0),mir(b,0),bodyCol,[0,0,-1]);
   B.tri([sgn*mx,my,mz+.075],mir(a,1),mir(b,1),'#7e95a1',[0,0,1]);
  }
  // Flush door handles & subtle curved door shut lines.
  const hz=.56,hq=gtProfile(hz),hy=hq.s-.070;
  D.box(sgn*(hq.w+.002),hy,hz,.014,.024,.132,INK);
  D.box(sgn*(hq.w+.006),hy+.002,hz,.006,.009,.102,CHROME);
  for(const sz of [-.58,.68]){
   const sq=gtRing(sz,sgn);
   for(let k=3;k<6;k++)D.tube([sq[k][0]+sgn*.003,sq[k][1],sq[k][2]],[sq[k+1][0]+sgn*.003,sq[k+1][1],sq[k+1][2]],.004,SEAM,4);
  }
 }
 // Front fascia: curved splitter, wide low GT grille, brake-duct intakes & wraparound headlamps.
 D.patch(8,1,(u,v)=>{
  const x=(u*2-1)*frontW*.90*mix(1,.96,v),y=mix(.168,.210,v),off=mix(.048,.020,v);
  return [x,y,frontZ(x,off)];
 },[0,-.28,-1],'#161d22');
 const gW=frontW*.52,gLo=.220,gHi=.415;
 D.patch(6,1,(u,v)=>{
  const x=(u*2-1)*gW*mix(1,.89,v),y=mix(gLo,gHi,v);
  return [x,y,frontZ(x,.020)];
 },[0,0,-1],'#12181c');
 for(let k=0;k<3;k++){
  const gy=mix(gLo+.032,gHi-.030,k/2);
  D.patch(6,1,(u,v)=>{const x=(u*2-1)*gW*.88;return [x,gy+v*.010,frontZ(x,.027)];},[0,0,-1],'#414e54');
 }
 for(const sgn of [-1,1]){
  const dIn=frontW*.58,dOut=frontW*.88;
  D.patch(2,1,(u,v)=>{const x=sgn*mix(dIn,dOut,u);return [x,mix(.238,.382,v)+u*.012,frontZ(x,.020)];},[0,0,-1],'#13191d');
  D.patch(2,1,(u,v)=>{const x=sgn*mix(dIn,dOut,u);return [x,mix(.305,.316,v)+u*.012,frontZ(x,.026)];},[0,0,-1],'#333d42');
  // Recessed wraparound headlamp housings with swept DRL brow & dual projector optics.
  const hIn=frontW*.50,hOut=frontW*.93,n=[sgn*.18,0,-1];
  const hPt=(u,v,off)=>[(sgn*mix(hIn,hOut,u)),mix(.432,.508,v)+.026*u,frontZ(mix(hIn,hOut,u),off)];
  D.patch(4,1,(u,v)=>hPt(u,v,.021),n,'#141c22');
  D.patch(4,1,(u,v)=>hPt(mix(.06,.94,u),mix(.16,.84,v),.026),n,'#728590');
  L.patch(4,1,(u,v)=>hPt(mix(.06,.96,u),mix(.68,.92,v),.031),n,'#e1f4f7');
  for(const cu of [.34,.66]){
   const px=sgn*mix(hIn,hOut,cu),py=.466+.026*cu,pz=frontZ(mix(hIn,hOut,cu),.033);
   L.q([px-.028,py-.018,pz],[px+.028,py-.018,pz],[px+.028,py+.018,pz],[px-.028,py+.018,pz],'#fff5d6',n);
  }
 }
 // Sculpted integrated rear ducktail rising smoothly along the curved rear deck wrap.
 const dkPt=(u,v)=>{
  const ax=Math.abs(u*2-1),x=(u*2-1)*rearW*.88,edge=1-Math.pow(ax,3.2);
  const zBack=backZ(x,.010),zBase=zBack-.29,z=mix(zBase,zBack,v);
  const deckDrop=.044*Math.pow(ax,2.1);
  const baseY=gtProfile(clamp(z,-half,half)).s+.076-deckDrop;
  const rise=.044*Math.pow(v,1.4)*edge;
  return [x,baseY+rise,z];
 };
 P.patch(10,3,dkPt,[0,.92,.38],bodyCol);
 P.patch(10,1,(u,v)=>{
  const p=dkPt(u,1),drop=mix(.002,.042,v)*(1-.55*Math.pow(Math.abs(u*2-1),3.0));
  return [p[0],p[1]-drop,p[2]+v*.008];
 },[0,.2,1],bodyCol);
 D.patch(10,1,(u,v)=>{
  const p=dkPt(u,1);
  return [p[0],p[1]-.042*(1-.55*Math.pow(Math.abs(u*2-1),3.0))-v*.009,p[2]+.010];
 },[0,0,1],'#151c20');
 // Hero rear fascia: smoked lightbar recess, continuous LED blade + twin corner wings (T batch for braking).
 const lSpan=rearW*.86,lBaseY=.648;
 D.patch(10,1,(u,v)=>{
  const x=(u*2-1)*lSpan,arch=.008*(1-Math.pow(u*2-1,2)),y=lBaseY+mix(-.048,.048,v)+arch;
  return [x,y,backZ(x,.020)];
 },[0,0,1],'#14191e');
 T.patch(10,1,(u,v)=>{
  const x=(u*2-1)*rearW*.78,arch=.009*Math.pow(u*2-1,2),y=lBaseY+.008+arch+mix(-.008,.008,v);
  return [x,y,backZ(x,.029)];
 },[0,0,1],'#ff3c2a');
 for(const sgn of [-1,1]){
  for(const [yo,h] of [[.034,.016],[-.027,.016]]){
   T.patch(4,1,(u,v)=>{
    const x=sgn*mix(rearW*.47,rearW*.82,u),y=lBaseY+yo+mix(-h*.5,h*.5,v)+.005*u;
    return [x,y,backZ(x,.031)];
   },[sgn*.16,0,1],'#ff4a36');
  }
  // Steady low-profile white reverse bar nestled cleanly between the red blade and lower wing.
  D.patch(2,1,(u,v)=>{
   const x=sgn*mix(rearW*.50,rearW*.68,u),y=lBaseY-.005+mix(-.0045,.0045,v);
   return [x,y,backZ(x,.028)];
  },[sgn*.1,0,1],'#d6e5ea');
  // Subtle non-flashing corner bumper reflectors.
  D.patch(2,1,(u,v)=>{
   const x=sgn*mix(rearW*.71,rearW*.83,u),y=mix(.336,.352,v);
   return [x,y,backZ(x,.022)];
  },[sgn*.18,0,1],'#6c221e');
 }
 // Recessed rear license plate cove + neutral coastal registration plate.
 D.patch(4,1,(u,v)=>{
  const x=(u*2-1)*mix(.23,.26,v),y=mix(.365,.545,v);
  return [x,y,backZ(x,.018)];
 },[0,0,1],'#182024');
 D.box(0,.455,backZ(0,.026),.37,.110,.012,'#d6d4b8');
 for(let j=0;j<5;j++)D.box((j-2)*.036,.455,backZ(0,.034),.012+(j%2)*.005,.032,.006,'#455663');
 // Sculpted lower rear diffuser valance, 4 vertical strakes & quad round bevelled exhausts.
 D.patch(8,1,(u,v)=>{
  const x=(u*2-1)*rearW*.86*mix(.96,1,v),y=mix(.182,.314,v);
  return [x,y,backZ(x,mix(.018,.026,v))];
 },[0,-.22,1],'#181f24');
 for(const fx of [-.26,-.10,.10,.26]){
  const x=rearW*fx,z1=backZ(x,.016),z2=backZ(x,.044);
  D.box(x,.246,(z1+z2)*.5,.018,.112,Math.max(.020,z2-z1),'#12171b');
 }
 for(const sgn of [-1,1]){
  for(const fx of [.48,.62]){
   const ex=sgn*rearW*fx,ey=.250,z0=backZ(ex,.008),z1=backZ(ex,.048),er=.036,ir=.027;
   D.tube([ex,ey,z0],[ex,ey,z1],er,CHROME,8,er*.96);
   for(let j=0;j<8;j++){
    const a0=j*Math.PI/4,a1=(j+1)*Math.PI/4;
    D.tri([ex,ey,z1-.006],[ex+ir*Math.cos(a0),ey+ir*Math.sin(a0),z1],[ex+ir*Math.cos(a1),ey+ir*Math.sin(a1),z1],'#111619',[0,0,1]);
   }
  }
 }
 // Reuse exact wheel geometry & axle locations so rolling, steering and ground contact stay intact.
 const tyre=wheelBatch(d.r,false,'gt'),track=w-d.r*.335-d.track;
 const locs=[[-track,d.r,d.front],[track,d.r,d.front],[-track,d.r,d.rear],[track,d.r,d.rear]];
 const left=new Batch();left.append(tyre,[0,0,0],-1);
 return {paint:P.geo(),glass:B.geo(),trim:D.geo(),bulbs:L.geo(),tails:T.geo(),locs,wheel:tyre.geo(),wheelL:left.geo()};
}

export function createCar(typeId='gt',tint,opts={}){
 const id=DATA[typeId]?typeId:'gt',traffic=!!opts?.traffic,key=id+(traffic?'L':'H');if(!G.has(key))G.set(key,traffic?nearTrafficGeometry(id):(id==='gt'?playerGtGeometry():make(id,false)));let spec=G.get(key),o=new THREE.Group();
 const preset=CAR_TYPES.find(x=>x.id===id),paint=tint??preset?.color??'#c8c8ba';
 o.name=preset?.name??'Coastal delivery van';o.userData.typeId=id;o.userData.wheels=[];
 o.userData.width=DATA[id].w;o.userData.length=DATA[id].l;o.userData.height=DATA[id].h;
 const finish=traffic?material:compactFinish;
 for(let [k,m] of [['paint',finish('paint',paint)],['glass',finish('glass','#ffffff')],['trim',traffic?trafficTrimMaterial():material('trim')],['bulbs',material('light')],['tails',material('tail')]]){if(!spec[k])continue;let item=mesh(spec[k],m,k);item.castShadow=k==='paint'||(!traffic&&k==='trim');item.receiveShadow=k==='paint';o.add(item);if(k==='tails')o.userData.tailLights=item;}
 if(traffic)trafficLods.set(o,{id,near:spec,paint:o.getObjectByName('paint'),trim:o.getObjectByName('trim'),far:false});
 if(!traffic)for(let [x,y,z] of spec.locs){let w=mesh(x<0?spec.wheelL:spec.wheel,material('trim'),'alloy wheel');let pivot=new THREE.Group();pivot.position.set(x,y,z);pivot.add(w);o.add(pivot);o.userData.wheels.push(w);}
 return o;
}
// Shared lit material is never mutated: the off material is assigned only to player bulbs.
export function setPlayerHeadlamps(o,off=false){
 if(!o||o.userData.headlampsOff===off||(o.userData.headlampsOff===undefined&&!off))return;
 const lamps=o.children.find(n=>n.name==='bulbs');if(lamps)lamps.material=off?material('lampOff','#5e686b'):material('light');
 o.userData.headlampsOff=off;
}
export function updateCarVisual(o,{speed=0,steer=0,wheelSteer,dt=0,brake=false,handbrake=0}={}){
 let wheels=o.userData.wheels||[],d=DATA[o.userData.typeId]||DATA.gt;for(let i=0;i<wheels.length;i++){let w=wheels[i];w.rotation.x=(w.rotation.x-speed*dt/d.r*(i<2?1:1-THREE.MathUtils.smoothstep(handbrake,.06,.81)))%(2*Math.PI);if(i<2)w.parent.rotation.y=Number.isFinite(wheelSteer)?-Math.max(-.55,Math.min(.55,wheelSteer)):-steer*.36;}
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
