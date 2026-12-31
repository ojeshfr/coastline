/* Coastline's camera-projected Canvas scenery. Pure local geometry/sprites;
 * the simulation and traffic are shared with the WebGL version, not duplicated. */
import * as THREE from './vendor/three.module.js';
import {CameraRig} from './camera-rig.js';
import {roadX,roadSlope,roadY} from './road.js';
import {gearForSpeed} from './driving.js';
import {CAR_TYPES} from './cars.js';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), mix=(a,b,t)=>a+(b-a)*t;
const SEA_LEVEL=-11.6, NEAR=.32;
const hash=n=>{let x=Math.sin(n*140.936+727.19)*43758.5453123;return x-Math.floor(x);};
const mod=(a,b)=>((a%b)+b)%b;
const CARS={gt:{color:'#b74e31',w:1.91,h:1.27,l:4.62},apex:{color:'#e6a72d',w:2,h:1.15,l:4.54},sedan:{color:'#537d8d',w:1.83,h:1.46,l:4.64},suv:{color:'#718059',w:1.94,h:1.77,l:4.58},porsche:{color:'#969b9e',w:1.90,h:1.30,l:4.54},van:{color:'#d8dad4',w:1.96,h:2.12,l:4.87}};
const PAINTS=['#e5e0d3','#7b8a93','#31475b','#b5b4ab','#914b41','#e4e4dc','#63775f','#46505d','#ceaa78','#818691'];
const parse=hex=>[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];
const RGB=(a,b,t)=>a.map((v,i)=>Math.round(mix(v,b[i],t)));
const color=a=>'rgb('+a.join(',')+')';
const linearToRGB=c=>c.map(v=>Math.round(255*clamp(v<=.0031308?12.92*v:1.055*Math.pow(Math.max(0,v),1/2.4)-.055,0,1)));
function path(ctx,points,fill,stroke=null,line=1) {
  ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(let k=1;k<points.length;k++)ctx.lineTo(points[k][0],points[k][1]);ctx.closePath();
  if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=line;ctx.stroke();}
}
function ellipse(ctx,x,y,rx,ry,fill){if(!(rx>0&&ry>0))return;ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();}
function gradient(ctx,x0,y0,x1,y1,stops){let g=ctx.createLinearGradient(x0,y0,x1,y1);for(const [p,c] of stops)g.addColorStop(p,c);return g;}
const P=p=>[p.x,p.y];
// Clip road polygons in camera coordinates, before perspective division. This
// prevents the nearest sloped bands stretching across the screen when a curve
// or crest approaches the camera's near plane.
function nearClip(a,b){const t=(NEAR-a.d)/(b.d-a.d);const rx=mix(a.rx,b.rx,t),uy=mix(a.uy,b.uy,t);return {x:a.cx+a.f*rx/NEAR,y:a.cy-a.f*uy/NEAR,d:NEAR,rx,uy,cx:a.cx,cy:a.cy,f:a.f};}
function quad(ctx,a,b,c,d,col){const points=[a,b,c,d];if(points.every(p=>p.d>=NEAR)){path(ctx,points.map(P),col,col,.45);return;}const clipped=[];for(let i=0;i<points.length;i++){const u=points[i],v=points[(i+1)%points.length],inside=u.d>=NEAR,next=v.d>=NEAR;if(inside)clipped.push(u);if(inside!==next)clipped.push(nearClip(u,v));}if(clipped.length>=3)path(ctx,clipped.map(P),col,col,.45);}


export class CanvasWorld {
  constructor(canvas){
    this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});
    if(!this.ctx)throw new Error('Canvas 2D is unavailable');
    this.w=1;this.h=1;this.pixelRatio=1;this.time=0;this.distances=[];
    // Shared render-only camera math: no WebGL context, renderer, extra draw
    // calls or dependencies. This keeps close/wide, grade, drift and reduced
    // motion behavior consistent across WebGL and compatibility views.
    this.viewRig=new CameraRig();this.viewCamera=new THREE.PerspectiveCamera(57,1,.07,3800);this.viewDirection=new THREE.Vector3();
    let d=1.6;while(d<1200){this.distances.push(d);d+=d<21?1.35:d<64?2.6:d<150?5.5:d<310?11:d<650?26:62;}this.distances.push(1200);
    this.resize();
  }
  resize(pixelRatioOverride=null){
    const b=this.canvas.getBoundingClientRect?.();
    this.w=Math.max(1,Math.floor(b?.width||this.canvas.clientWidth||globalThis.innerWidth||this.canvas.width));
    this.h=Math.max(1,Math.floor(b?.height||this.canvas.clientHeight||globalThis.innerHeight||this.canvas.height));
    // A capped physical buffer makes the CPU renderer safe on high-density phones.
    this.pixelRatio=Number.isFinite(pixelRatioOverride)&&pixelRatioOverride>0?Math.max(.35,Math.min(3,pixelRatioOverride)):Math.min(globalThis.devicePixelRatio||1,1.4,Math.sqrt(1440000/(this.w*this.h)));
    this.canvas.width=Math.max(1,Math.round(this.w*this.pixelRatio));this.canvas.height=Math.max(1,Math.round(this.h*this.pixelRatio));
    this.ctx.setTransform(this.pixelRatio,0,0,this.pixelRatio,0,0);
  }
  theme(phase,weather=null){
    const sun=Math.sin((phase-.25)*Math.PI*2), day=clamp((sun+.14)/.38,0,1), warm=clamp(1-Math.abs(sun)/.5,0,1)*day;
    this.day=day;this.warm=warm;this.sunY=sun;this.palette={};this.skyH=RGB([33,51,71],RGB([211,232,239],[248,199,154],warm*.88),day);
    this.top=RGB([9,20,42],RGB([74,140,184],[87,113,153],warm*.73),day);
    this.fogScale=1;this.rain=0;this.snow=0;this.roadNight=0;
    if(weather?.colors?.horizon?.length===3&&weather?.colors?.zenith?.length===3){
      this.skyH=linearToRGB(weather.colors.horizon);this.top=linearToRGB(weather.colors.zenith);
      this.day=clamp(weather.day*(1-.24*weather.mist-.12*weather.rain-.08*clamp(weather.snow||0,0,1)),0,1);this.warm=clamp(weather.warm,0,1);
      this.sunY=weather.sunDir?.[1]??sun;this.fogScale=1+1.5*clamp(weather.mist,0,1);this.rain=clamp(weather.rain,0,1);this.snow=clamp(weather.snow||0,0,1);this.roadNight=clamp(Number.isFinite(weather.roadRetroStrength)?weather.roadRetroStrength:0,0,1);
    }
    this.fogColor=this.skyH;this.fogCache=new Map();
  }
  tint(hex,depth=0,variation=0){
    const q=Math.round(depth/36),v=Math.round(variation*20)/20,k=hex+'|'+q+'|'+v;
    let c=this.fogCache.get(k);if(c)return c;
    let base=parse(hex),dark=base.map((n,i)=>Math.round(n*mix(.37,1,this.day)+(i===2?11:0)*(1-this.day)));
    let s=dark.map((n,i)=>clamp(n*(1+v)+(i===0?11:i===1?2:-7)*this.warm,0,255));
    c=color(RGB(s,this.fogColor,clamp((q*36-42)*this.fogScale/1250,0,.88)));
    this.fogCache.set(k,c);return c;
  }
  // Approximate the same world-space cone on the existing depth bands. No
  // extra Canvas draw calls; daytime returns the original tint byte for byte.
  roadTint(hex,depth,z,offset,variation=0,marking=false){
    if(this.roadNight<=.001)return this.tint(hex,depth,variation);
    const x=roadX(z)+offset,dx=x-this.roadLampX,dz=z-this.roadLampZ,d=Math.hypot(dx,dz);
    if(d<.01||d>105)return this.tint(hex,depth,variation);
    const smooth=(a,b,v)=>{const k=clamp((v-a)/(b-a),0,1);return k*k*(3-2*k);};
    const cone=smooth(.91,.978,(dx*this.roadLampDX+dz*this.roadLampDZ)/d);
    const beam=cone*smooth(2,6,d)*(1-smooth(72,105,d))/(1+(d/31)**2)*this.roadNight;
    return this.tint(hex,depth,variation+(marking?1.06:.48)*beam);
  }
  project(x,y,z){
    const dx=x-this.camX,dz=z-this.camZ,dy=y-this.camY,forward=-dx*this.sin-dz*this.cos,rx=dx*this.cos-dz*this.sin;
    // True perspective with a grade-aware camera pitch. Preserve the signed
    // camera-space depth for clipping/culling, never pretend a behind-camera
    // vertex is an object in front of the windshield.
    const cosP=this.cosPitch,sinP=this.sinPitch,dep=forward*cosP+dy*sinP,uy=dy*cosP-forward*sinP,s=this.f/Math.max(NEAR,dep),cx=this.w*.5,cy=this.h*.5;
    return {x:cx+s*rx,y:cy-s*uy,s,d:dep,rx,uy,cx,cy,f:this.f};
  }
  // Road and all road-relative props share the actual analytic elevation.
  track(z,offset,y=0){return this.project(roadX(z)+offset,roadY(z)+y,z);}
  sea(z,offset){return this.project(roadX(z)+offset,SEA_LEVEL,z);}
  shore(z,offset,amount){return this.project(roadX(z)+offset,mix(SEA_LEVEL,roadY(z),amount),z);}
  coast(z){return -14.5-6.8*(.5+.5*Math.sin(z*.016))+2.8*Math.sin(z*.046)+2.1*Math.cos(z*.071);}
  cliff(z){return 22.5+5.8*Math.sin(z*.018)+4.6*Math.cos(z*.007)+2.5*Math.sin(z*.058)+1.3*Math.sin(z*.096);}
  cliffHeight(z){return 16.7+9*Math.sin(z*.015+.4)+5.0*Math.cos(z*.037)+1.9*Math.sin(z*.13);}
  // Inclusive grid indices between two distances ahead of the camera.
  cells(far,near,step){
    const a=this.camZ-(this.way||1)*far,b=this.camZ-(this.way||1)*near;
    return [Math.ceil(Math.min(a,b)/step),Math.floor(Math.max(a,b)/step)];
  }
  drawSky(){
    const g=this.ctx,w=this.w,h=this.h,hy=this.horizon;
    g.fillStyle=gradient(g,0,0,0,hy*1.06,[[0,color(this.top)],[.63,color(RGB(this.top,this.skyH,.56))],[1,color(this.skyH)]]);
    g.fillRect(0,0,w,h);
    const sX=w*(.19+.07*Math.sin(this.camZ*.0005)),sY=hy*(.80-clamp(this.sunY,0,1)*.69);
    if(this.day>.02){
      let r=Math.min(w,h)*.19,gl=g.createRadialGradient(sX,sY,0,sX,sY,r);gl.addColorStop(0,'rgba(255,238,185,'+(.48*this.day)+')');gl.addColorStop(1,'rgba(255,238,185,0)');g.fillStyle=gl;g.fillRect(0,0,w,hy);
      ellipse(g,sX,sY,Math.max(5,w*.013),Math.max(5,w*.013),this.warm>.5?'#ffe3a7':'#fff7df');
    }else{
      for(let i=0;i<72;i++){let x=mod(hash(i*7.3)*w-this.camZ*.003,w),y=hash(i*11.1)*hy*.84;
        ellipse(g,x,y,.45+hash(i*4)*.85,.45+hash(i*4)*.85,'rgba(213,231,252,'+(.18+.48*hash(i+54))+')');}
      ellipse(g,w*.22,hy*.24,Math.max(7,w*.011),Math.max(7,w*.011),'#cedef2');
    }
    // Low, soft marine clouds. Elliptical radial lobes keep a light photographic wash.
    if(this.day>.12)for(let i=0;i<11;i++){
      const x=mod(hash(i*5.7)*w*1.4-this.camZ*.009,w*1.4)-w*.2,
      y=hy*(.16+hash(i*2.9)*.60),rx=w*(.065+.09*hash(i+83)),ry=hy*(.028+.055*hash(i+5));
      g.save();g.translate(x,y);g.scale(rx,ry);
      const cg=g.createRadialGradient(0,0,0,0,0,1);cg.addColorStop(0,'rgba(255,250,237,'+(.24*this.day)+')');cg.addColorStop(.65,'rgba(255,250,237,'+(.08*this.day)+')');cg.addColorStop(1,'rgba(255,250,237,0)');g.fillStyle=cg;g.fillRect(-1,-1,2,2);g.restore();
    }
    // Ocean, distant headlands and horizon haze.
    const sea0=RGB([27,46,67],[123,179,191],this.day),sea1=RGB([9,29,43],[32,107,124],this.day);
    g.fillStyle=gradient(g,0,hy,0,h,[[0,color(sea0)],[.11,color(RGB(sea0,sea1,.32))],[1,color(sea1)]]);g.fillRect(0,hy,w,h-hy);
    for(let k=0;k<3;k++){
      let pts=[[0,hy+2]],base=hy*(.99-k*.015),phase=this.camZ*.0015;
      for(let x=0;x<=w*.63;x+=Math.max(4,w/110)){
        let a=clamp(1-x/(w*.63),0,1),hill=(.3+.7*Math.abs(Math.sin(x*.0067+k*2+phase)))*a;
        pts.push([x,base-hill*hy*(.16-k*.028)-Math.sin(x*.018+k+phase)*hy*.021*a]);}
      pts.push([w*.63,hy+2]);path(g,pts,this.tint(['#607f80','#7d9b98','#94afa9'][k],k*150+230));}
    // Ocean glints lie on a fixed world-space sea plane. Elevating the road
    // increases actual eye height over water; the sea never follows roadY.
    g.lineCap='round';
    const [glint0,glint1]=this.cells(1550,22,34);
    for(let j=glint0;j<=glint1;j++){
      const z=j*34+hash(j*7.3)*12,base=roadX(z)+this.coast(z)-10;
      for(let i=0;i<8;i++){const x=base-8-i*63-hash(j*13+i*9)*44,len=3+hash(j*19+i*3)*12;
        const a=this.project(x,SEA_LEVEL+.018,z),b=this.project(x+len,SEA_LEVEL+.018,z);if(a.d<NEAR||b.d<NEAR||a.y<hy-.4||a.y>h+10||Math.max(a.x,b.x)<-10||Math.min(a.x,b.x)>w+10)continue;
        const depthFade=clamp(a.s/7,.16,1);g.strokeStyle='rgba(207,245,239,'+(this.day*(.04+.18*depthFade)).toFixed(3)+')';g.lineWidth=clamp(a.s*.095,.55,1.5);g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke();}
    }
    // Irregular wave-cut stacks stand offshore and help anchor the horizon.
    const [stack0,stack1]=this.cells(850,65,142);
    for(let i=stack0;i<=stack1;i++){
      if(hash(i*3.7)<.33)continue;
      const z=i*142+hash(i*8)*34,x=roadX(z)+this.coast(z)-29-hash(i*12)*25,hgt=4.8+hash(i*22)*8,wid=5+hash(i*11)*6;
      const b=this.project(x,SEA_LEVEL,z),t=this.project(x,SEA_LEVEL+hgt,z);if(b.d<NEAR||t.d<NEAR||b.x< -wid*b.s||b.x>this.w+wid*b.s)continue;
      const sx=wid*b.s,sy=b.y-t.y,depth=b.d;
      ellipse(g,b.x,b.y,sx*.99,Math.max(.8,b.s*.32),this.tint('#bad8cf',depth));
      path(g,[[b.x-sx*.76,b.y],[b.x-sx*.52,t.y+sy*.19],[b.x-sx*.17,t.y+sy*.02],[b.x+sx*.18,t.y+sy*.075],[b.x+sx*.35,t.y+sy*.34],[b.x+sx*.72,b.y]],this.tint('#6e7b70',depth));
      path(g,[[b.x-sx*.17,t.y+sy*.02],[b.x+sx*.18,t.y+sy*.075],[b.x+sx*.35,t.y+sy*.34],[b.x+sx*.72,b.y],[b.x+sx*.08,b.y]],this.tint('#8d9883',depth));
    }
  }
  band(a,b){
    const g=this.ctx,zt=a.z,zn=b.z,dep=(a.d+b.d)*.5,near=dep<130,v=Math.sin(zt*.32)*.035+Math.cos(zt*.09)*.025;
    const t=(z,x,y)=>this.track(z,x,y), f=(x,y)=>t(zt,x,y), n=(x,y)=>t(zn,x,y);
    const coastA=this.coast(zt),coastB=this.coast(zn),clA=this.cliff(zt),clB=this.cliff(zn),hA=this.cliffHeight(zt),hB=this.cliffHeight(zn);
    const fill=(xa,ya,xb,yb,col)=>quad(g,f(xa,ya),f(xb,yb),n(xb,yb),n(xa,ya),col);
    // A shoreline lip and exposed strata, traced continuously along the road.
    const loA=this.sea(zt,coastA-3.5),loB=this.sea(zn,coastB-3.5),
      waterA=this.sea(zt,coastA-5.3),waterB=this.sea(zn,coastB-5.3);
    quad(g,waterA,loA,loB,waterB,this.tint('#a0d5ca',dep,v));
    quad(g,loA,f(coastA,0),n(coastB,0),loB,this.tint('#978e76',dep,v));
    if(near){const sa=this.shore(zt,coastA-1.1,.64),sb=this.shore(zn,coastB-1.1,.64),ta=this.shore(zt,coastA-.2,.89),tb=this.shore(zn,coastB-.2,.89);quad(g,loA,sa,sb,loB,this.tint('#6a6b62',dep,v*.9));
      quad(g,sa,ta,tb,sb,this.tint('#b1a189',dep,v));}
    const snow=this.snow>0.05;
    quad(g,f(coastA,0),f(-8.0,0),n(-8.0,0),n(coastB,0),this.tint(snow?'#b5c6d6':'#82916b',dep,v));
    fill(-9.25,0,-7.5,0,this.tint(snow?'#c8d6e3':'#b4af90',dep,v));
    // Earth above and beside the road. Layered sandstone bluff catches the light.
    quad(g,f(7.5,0),f(clA,0),n(clB,0),n(7.5,0),this.tint(snow?'#b9c9d8':'#7f8761',dep,v));
    const topA=f(clA+2.9,hA),topB=n(clB+2.9,hB);
    const footA=f(clA,.02),footB=n(clB,.02);
    const farTopA=f(clA+35,hA+9),farTopB=n(clB+35,hB+9);
    quad(g,topA,farTopA,farTopB,topB,this.tint(snow?'#bacad8':'#65794e',dep,v));
    quad(g,footA,topA,topB,footB,this.tint(snow?'#6e7884':'#8a7960',dep,v+Math.sin(zt*.49)*.10));
    if(dep<300){
      const strata=[0,.19,.35,.49,.66,.84,1],cols=snow?['#5b6470','#6d7682','#646d79','#78828e','#69727e','#757f8b']:['#786f5e','#91836c','#857861','#9b9076','#8b806a','#989075'];
      for(let j=0;j<strata.length-1;j++){
        let l=strata[j],r=strata[j+1], x0=clA+2.9*l+Math.sin(zt*.058+j*1.7)*1.12,x1=clA+2.9*r+Math.sin(zt*.058+(j+1)*1.7)*1.12;
        let y0=clB+2.9*l+Math.sin(zn*.058+j*1.7)*1.12,y1=clB+2.9*r+Math.sin(zn*.058+(j+1)*1.7)*1.12;
        quad(g,f(x0,hA*l),f(x1,hA*r),n(y1,hB*r),n(y0,hB*l),this.tint(cols[j],dep,v+Math.sin(zt*.72+j*.49)*.05));
      }
    }
    quad(g,f(clA+2.9,hA),f(clA+5,hA+1.2),n(clB+5,hB+1.2),n(clB+2.9,hB),this.tint(snow?'#c6d4e2':'#76824e',dep,v));
    fill(7.5,0,8.9,0,this.tint(snow?'#cad8e4':'#aaa486',dep,v));
    // The asphalt has a soft faint irregular grain, not harsh checkerboard bands.
    const bandZ=(zt+zn)*.5;
    fill(-7.5,0,7.5,0,this.roadTint(snow?'#6a737a':'#5f6564',dep,bandZ,this.roadLaneOffset,Math.sin(zt*.95)*.008+v*.16));
    if(snow){
      fill(-7.5,.005,-6.42,.005,this.roadTint('#c7d5e2',dep,bandZ,-7.0,v*.18));
      fill(6.42,.005,7.5,.005,this.roadTint('#c7d5e2',dep,bandZ,7.0,v*.18));
      fill(-.34,.005,.34,.005,this.roadTint('#9aa8b6',dep,bandZ,0,v*.14));
      if(dep<240)for(const tr of [-6.03,-4.47,-2.53,-.97,.97,2.53,4.47,6.03])fill(tr-.36,.007,tr+.36,.007,this.roadTint('#464e54',dep,bandZ,tr,v*.08));
    }
    if(dep<180){
      fill(-7.45,.006,-6.95,.006,this.roadTint(snow?'#b5c4d2':'#777c78',dep,bandZ,-7.2,v*.25));
      fill(6.95,.006,7.45,.006,this.roadTint(snow?'#b5c4d2':'#777c78',dep,bandZ,7.2,v*.25));
    }
    for(let off of [-7.03,7.03])fill(off-.06,.015,off+.06,.015,this.roadTint('#f1eee2',dep,bandZ,off,0,true));
    for(let off of [-.11,.11])fill(off-.047,.015,off+.047,.015,this.roadTint('#edcd73',dep,bandZ,off,0,true));
    if(dep>260)for(let off of [-3.5,3.5])fill(off-.038,.016,off+.038,.016,this.tint('#b8b7ad',dep));else this.markings(zt,zn,dep);
    // Sea guardrail with a dark back and silver lip.
    fill(-8.37,.64,-8.21,.64,this.tint('#c0c5bf',dep));
    quad(g,f(-8.31,.45),f(-8.31,.74),n(-8.31,.74),n(-8.31,.45),this.tint('#8a9795',dep));
    quad(g,f(-8.34,.674),f(-8.34,.737),n(-8.34,.737),n(-8.34,.674),this.tint('#d7ddd4',dep));
  }
  markings(farZ,nearZ,dep){
    // Integrate near lane dashes into each depth band so a nearer hill can
    // occlude the paint beyond the crest. Three metres of paint / twelve-metre
    // stride matches the shared world atlas (one stripe every 12 m).
    if(farZ>nearZ)[farZ,nearZ]=[nearZ,farZ];
    const g=this.ctx,start=Math.floor(farZ/12)*12;
    for(let z=start;z<nearZ;z+=12){const a=Math.max(z,farZ),b=Math.min(z+3,nearZ);if(b-a<.001)continue;
      for(let off of [-3.5,3.5])quad(g,this.track(a,off-.064,.021),this.track(a,off+.064,.021),this.track(b,off+.064,.021),this.track(b,off-.064,.021),this.roadTint('#f2eee4',dep,(a+b)*.5,off,0,true));
    }
  }
  tree(x,y,z,kind,big){
    const c=this.ctx,p=this.project(x,roadY(z)+y,z);if(p.d<1.6||p.x<-100||p.x>this.w+100||p.y>this.h+60)return;
    const s=p.s,hi=big*s;if(hi<3)return;const wid=kind===0?hi*.26:hi*.59,light=this.tint(this.snow>.1?'#485e54':'#4e683f',p.d),dark=this.tint(this.snow>.1?'#2e433c':'#304d38',p.d);
    ellipse(c,p.x+wid*.20,p.y,Math.max(1,wid*.68),Math.max(.8,hi*.045),'rgba(35,47,38,.19)');
    c.fillStyle=this.tint('#665744',p.d);c.fillRect(p.x-Math.max(.7,hi*.024),p.y-hi*.48,Math.max(1.1,hi*.048),hi*.48);
    if(kind===0){
      path(c,[[p.x,p.y-hi],[p.x-wid*.23,p.y-hi*.85],[p.x-wid*.50,p.y-hi*.42],[p.x-wid*.25,p.y-hi*.14],[p.x+wid*.3,p.y-hi*.17],[p.x+wid*.50,p.y-hi*.44],[p.x+wid*.24,p.y-hi*.84]],dark);
      path(c,[[p.x,p.y-hi],[p.x-wid*.24,p.y-hi*.46],[p.x-wid*.10,p.y-hi*.17],[p.x+wid*.09,p.y-hi*.25],[p.x+wid*.14,p.y-hi*.72]],light);
      if(this.snow>.1)path(c,[[p.x,p.y-hi],[p.x-wid*.22,p.y-hi*.83],[p.x-.08*wid,p.y-hi*.74],[p.x+wid*.18,p.y-hi*.79],[p.x+wid*.22,p.y-hi*.85]],this.tint('#cddbe6',p.d));
    }else{
      for(let k=0;k<3;k++){
        let yy=p.y-hi*(.42+k*.185), ww=wid*(.9-k*.18);
        path(c,[[p.x,yy-hi*.39],[p.x-ww*.54,yy-hi*.08],[p.x-ww*.66,yy+hi*.085],[p.x+ww*.58,yy+hi*.06],[p.x+ww*.36,yy-hi*.07]],k===1?light:dark);
        if(this.snow>.1)ellipse(c,p.x-ww*.06,yy-hi*.19,ww*.34,hi*.08,this.tint('#cddbe6',p.d));
      }
      ellipse(c,p.x-wid*.19,p.y-hi*.68,wid*.22,hi*.094,light);
    }
  }
  prop(z,i){
    const g=this.ctx,dep=(this.camZ-z)*(this.way||1);
    if(dep<1.6)return;
    // Continuous delineator posts, occasionally interrupted by trees and coastal scrub.
    let p=this.track(z,-8.30,0),t=this.track(z,-8.30,.83);
    if(p.x>-15&&p.x<this.w+15&&p.y<this.h+40){
      const width=Math.max(.8,p.s*.080);g.fillStyle=this.tint('#5f6c6a',dep);g.fillRect(p.x-width/2,t.y,width,p.y-t.y);
      g.fillStyle=this.tint('#efc36b',dep);g.fillRect(t.x-width/2,t.y+.04*p.s,width,Math.max(.7,p.s*.10));
    }
    if(i%3===0){
      let side=hash(i*2)> .35?1:-1,off= side===1 ? 10.7+hash(i*7)*3.2 : this.coast(z)+2.7+hash(i)*3.6;
      this.tree(roadX(z)+off,0,z,hash(i*19)<.54?0:1,3.9+hash(i*83)*4.3);
    } 
    if(i%11===0){
      const z2=z-1.2,offset=this.cliff(z2)+5.7+hash(i*5)*5;
      this.tree(roadX(z2)+offset,this.cliffHeight(z2)+1,z2,1,4.5+hash(i*29)*3);
    }
    if(i%4===0){
      const pp=this.track(z,10.6+hash(i)*2.2,.06),ss=pp.s;
      if(ss>1&&pp.x>-30&&pp.x<this.w+30&&pp.y<this.h+20){
        for(let k=0;k<4;k++)ellipse(g,pp.x+(k-1.5)*ss*.21,pp.y-ss*(.32+hash(i*4+k)*.2),ss*.30,ss*.30,this.tint(k%2?'#6f844e':'#566d44',dep));}
    }
    if(i%43===7){
      let sign=this.track(z,10.1,2.0),b=this.track(z,10.1,0);if(sign.s>1.5&&sign.x>0&&sign.x<this.w&&b.y<this.h+30){
        g.fillStyle=this.tint('#87918c',dep);g.fillRect(b.x-sign.s*.048,sign.y,sign.s*.09,b.y-sign.y);
        const rw=sign.s*.90,rh=sign.s*.65;g.fillStyle=this.tint('#357260',dep);g.fillRect(sign.x-rw/2,sign.y-rh/2,rw,rh);g.strokeStyle=this.tint('#e8e9d6',dep);g.lineWidth=Math.max(.6,sign.s*.027);g.strokeRect(sign.x-rw*.43,sign.y-rh*.43,rw*.86,rh*.86);
        if(sign.s>25){g.fillStyle='#e7eee5';g.font=Math.max(7,sign.s*.13)+'px sans-serif';g.textAlign='center';g.fillText('COAST',sign.x,sign.y-rh*.03);g.fillText('ROUTE 1',sign.x,sign.y+rh*.21);}
      }
    }
  }
  car(x,z,type,paint,front=false,isPlayer=false,brake=false,signalSide=0,bodyHeading=null,surfaceY=null){
    const g=this.ctx,spec=CARS[type]||CARS.gt;
    let p=this.project(x,isPlayer&&Number.isFinite(surfaceY)?surfaceY:roadY(z),z),ww=spec.w*p.s,hh=spec.h*p.s,yawSkew=null;
    if(isPlayer&&Number.isFinite(bodyHeading)){
      // The 2D sprite depicts the visible rear of the player, not a billboard
      // pinned at an arbitrary size. Project the actual rear plane and body
      // heading; close feels close, and drift shifts perspective only when
      // the actual body/camera headings differ.
      const a=Math.sin(bodyHeading),b=Math.cos(bodyHeading),rear=spec.l*.47,rx=x+a*rear,rz=z+b*rear,half=spec.w*.5;
      const baseY=Number.isFinite(surfaceY)?surfaceY:roadY(rz);
      p=this.project(rx,baseY,rz);
      const left=this.project(rx-b*half,Number.isFinite(surfaceY)?surfaceY:roadY(rz+a*half),rz+a*half),right=this.project(rx+b*half,Number.isFinite(surfaceY)?surfaceY:roadY(rz-a*half),rz-a*half);
      if(left.d>NEAR&&right.d>NEAR)ww=Math.abs(right.x-left.x);else ww=spec.w*p.s;
      hh=spec.h*p.s;const delta=Math.atan2(Math.sin(bodyHeading-this.cameraYaw),Math.cos(bodyHeading-this.cameraYaw));yawSkew=clamp(Math.sin(delta)*.34,-.21,.21);
    }
    if(p.d<1.9||ww<1.5||p.x<-ww||p.x>this.w+ww||p.y>this.h+hh*.4)return;
    const h=hh/ww, tall=type==='suv'||type==='van', apex=type==='apex',porsche=type==='porsche';
    const paintRGB=parse(paint),lit=color(paintRGB.map(n=>Math.round(clamp(n*(.73+.27*this.day)+21,0,255)))),dark=color(paintRGB.map(n=>Math.round(n*(.43+.20*this.day))));
    g.save();g.translate(p.x,p.y);g.scale(ww,ww);
    let lean=yawSkew??clamp((this.w*.5-p.x)/this.w,-.6,.6)*(isPlayer?.12:.24),roof=apex?.62:porsche?.75:tall?.85:.72;
    const poly=(a,c)=>path(g,a,c),r=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h);};
    ellipse(g,.02,-.012,.62,.10,'rgba(17,27,26,.40)');r(-.49,-h*.32,.17,h*.31,'#202627');r(.32,-h*.32,.17,h*.31,'#202627');
    poly([[-.47,-.07],[-.51,-h*.36],[-.44,-h*.59],[-.34+lean,-h*.97],[.35+lean,-h*.97],[.45,-h*.59],[.51,-h*.36],[.47,-.07],[0,-.035]],dark);
    const bodyGrad=gradient(g,0,-h*.89,0,-.09,[[0,lit],[.52,paint],[1,dark]]);
    poly([[-.51,-h*.34],[-.48,-h*.57],[-.37,-h*.67],[-.32+lean,-h*.94],[.30+lean,-h*.94],[.39,-h*.66],[.48,-h*.55],[.51,-h*.34],[.43,-.095],[-.44,-.095]],bodyGrad);
    // Roof and glass reflect the sky; fronts get bonnet, backs a luggage deck.
    const glass=gradient(g,0,-h*.94,0,-h*.52,[[0,this.day>.2?'#7896a0':'#293d50'],[.42,'#314b55'],[1,'#18282f']]);
    poly([[-(.30*roof+.09),-h*.60],[-.26+lean,-h*.90],[.26+lean,-h*.90],[(.30*roof+.09),-h*.60]],glass);
    poly([[-.26+lean,-h*.91],[.26+lean,-h*.91],[.32+lean*.7,-h*.96],[-.28+lean*.7,-h*.96]],lit);
    poly([[-.48,-h*.56],[-.32,-h*.61],[.32,-h*.61],[.48,-h*.56],[.42,-h*.44],[-.42,-h*.44]],lit);
    poly([[-.43,-h*.40],[.43,-h*.40],[.46,-h*.23],[-.46,-h*.23]],paint);
    const lamp=front?(isPlayer&&this.headlightMode==='off'?'#5e686b':'#fff4d5'):brake?'#ff4e39':'#d64634';if(ww>6){
      if(porsche&&front){ellipse(g,-.32,-h*.44,.098,h*.15,'#26343c');ellipse(g,.32,-h*.44,.098,h*.15,'#26343c');ellipse(g,-.32,-h*.44,.078,h*.12,lamp);ellipse(g,.32,-h*.44,.078,h*.12,lamp);}
      else if(porsche){r(-.422,-h*.378,.844,h*.043,lamp);r(-.415,-h*.355,.11,h*.07,lamp);r(.305,-h*.355,.11,h*.07,lamp);}
      else{let L=[[-.44,-h*.39],[-.17,-h*.39],[-.19,-h*.29],[-.43,-h*.27]],R=L.map(([x,y])=>[-x,y]);poly(L,lamp);poly(R,lamp);
      r(-.406,-h*.36,.225,h*.024,front?'#ffffff':'#ffaaa1');r(.181,-h*.36,.225,h*.024,front?'#ffffff':'#ffaaa1');}
      if(signalSide===-1||signalSide===1){const side=front?-signalSide:signalSide,px=side<0?-.445:.30;r(px,-h*.385,.145,h*.07,'#ffad38');if(ww>24)r(px+.025,-h*.366,.095,h*.022,'#ffe0a0');}
    }
    r(-.40,-h*.19,.8,h*.085,'#222a2b');r(-.122,-h*.36,.244,h*.12,'#dce0d3');r(-.087,-h*.333,.17,h*.044,'#596463');
    if(!front&&type==='apex'){r(-.40,-h*.54,.8,h*.045,'#2e3734');r(-.38,-h*.54,.04,h*.16,'#242b29');r(.34,-h*.54,.04,h*.16,'#242b29');}
    if(ww>35){
      g.strokeStyle='rgba(255,249,219,.28)';g.lineWidth=.009;g.beginPath();g.moveTo(-.46,-h*.5);g.lineTo(-.30,-h*.54);g.lineTo(.30,-h*.54);g.lineTo(.46,-h*.5);g.stroke();
      if(!front){ellipse(g,0,-h*.46,.034,.021,'#c9d7d5');r(-.055,-h*.145,.11,h*.033,'#717b77');}
      r(-.455,-h*.14,.07,.027,'#444c48');r(.385,-h*.14,.07,.027,'#444c48');
    }
    if(front&&this.day<.3){g.globalCompositeOperation='screen';ellipse(g,-.30,-h*.34,.15,.11,'rgba(255,235,170,.23)');ellipse(g,.30,-h*.34,.15,.11,'rgba(255,235,170,.23)');}
    g.restore();
  }
  cockpit(sim,type,transmission){
    const g=this.ctx,w=this.w,h=this.h, spec=CARS[type]||CARS.gt,cy=h*.79,car=CAR_TYPES.find(c=>c.id===type)||CAR_TYPES[0];
    // Windshield, door tops, dark dashboard and steering wheel. Thin pillars
    // keep the road legible, especially on portrait screens.
    path(g,[[0,0],[w*.025,0],[w*.06,h*.26],[w*.10,cy],[0,h]],'#1d2727');
    path(g,[[w,0],[w*.975,0],[w*.94,h*.26],[w*.90,cy],[w,h]],'#1d2727');
    path(g,[[0,h*.89],[w*.12,h*.80],[w*.30,h*.775],[w*.50,h*.815],[w*.72,h*.77],[w*.89,h*.80],[w,h*.88],[w,h],[0,h]],gradient(g,0,h*.76,0,h,[[0,'#495653'],[.12,'#253231'],[.44,'#1c2526'],[1,'#11191b']]));
    path(g,[[0,h*.88],[w*.15,h*.83],[w*.35,h*.805],[w*.53,h*.83],[w*.73,h*.804],[w*.9,h*.84],[w,h*.88],[w,h*.897],[w*.9,h*.858],[w*.72,h*.825],[w*.53,h*.847],[w*.35,h*.825],[w*.15,h*.846],[0,h*.90]],spec.color);
    const wheelX=w*(w<h?.46:.34),wheelY=h*.925,wr=Math.min(w*.165,h*.128);
    // Physical Sport/Drift physics exposes front-wheel angle in radians. Use
    // the measured angle, normalized by its .54-rad lock; ordinary input uses
    // the existing normalized steer, both matching the V6 cabin wheel range.
    const wheelSample=(sim.driftActive===true||sim.drifting===true)&&Number.isFinite(sim.wheelSteer)?sim.wheelSteer/.54:Number.isFinite(sim.steer)?sim.steer:0;
    const tilt=clamp(wheelSample,-1,1)*Math.PI*.58;
    // Recessed instrument binnacle with live vehicle speed and a central vent.
    const bx=wheelX,by=h*.765,bw=wr*1.78,bh=wr*.56;
    path(g,[[bx-bw*.60,by+bh*.7],[bx-bw*.48,by+bh*.17],[bx-bw*.29,by-bh*.13],[bx+bw*.29,by-bh*.13],[bx+bw*.48,by+bh*.17],[bx+bw*.6,by+bh*.7]],'#111c1c');
    g.fillStyle='#98e4d3';g.font='600 '+Math.max(9,wr*.26)+'px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(String(Math.round((sim.speed||0)*3.6)),bx,by+bh*.23);
    g.fillStyle='#a0bbb3';g.font=Math.max(8,wr*.115)+'px sans-serif';g.fillText('KM/H  ·  '+(transmission?.gear??gearForSpeed(car,sim.speed||0)),bx,by+bh*.57);
    if(Number.isFinite(sim.handbrake)&&sim.handbrake>.1){g.fillStyle='#f3b76f';g.font='600 '+Math.max(8,wr*.105)+'px sans-serif';g.fillText('HB',bx+bw*.40,by+bh*.25);}
    if(w>h){const vx=w*.66,vy=h*.87,vw=w*.13;g.fillStyle='#141e20';g.fillRect(vx-vw*.5,vy,vw,h*.047);g.strokeStyle='#5c6966';g.lineWidth=1.4;for(let j=1;j<4;j++){g.beginPath();g.moveTo(vx-vw*.43,vy+h*.012*j);g.lineTo(vx+vw*.43,vy+h*.012*j);g.stroke();}}

    g.save();g.translate(wheelX,wheelY);g.rotate(tilt);
    g.lineWidth=wr*.19;g.strokeStyle='#141c1e';g.beginPath();g.arc(0,0,wr*.88,0,Math.PI*2);g.stroke();
    g.lineWidth=wr*.065;g.strokeStyle='#65706e';g.beginPath();g.arc(0,0,wr*.91,0,Math.PI*2);g.stroke();
    for(let a of [.56,Math.PI-.56,Math.PI/2])path(g,[[Math.cos(a-.08)*wr*.86,Math.sin(a-.08)*wr*.86],[Math.cos(a+.08)*wr*.86,Math.sin(a+.08)*wr*.86],[0,wr*.22],[-wr*.15,-wr*.07]],'#414a48');
    ellipse(g,0,0,wr*.36,wr*.30,'#222b2d');ellipse(g,0,-wr*.02,wr*.09,wr*.09,'#9db5ac');g.restore();
  }
  render(sim,{trafficActors=[],phase=.58,cameraMode='chase',selected='gt',reducedMotion=false,cinematicMode='on',transmission=null,chaseStyle,driftAware=true,glance=0,rear=false,dt=1/60,first=false,weather=null,headlightMode='auto',playerBrake=false}={}){
    if(!sim||!Number.isFinite(sim.z)||!Number.isFinite(sim.x))return;
    const g=this.ctx,w=this.w,h=this.h,cockpit=cameraMode==='cockpit';
    const heading=Number.isFinite(sim.heading)?sim.heading:Math.atan(roadSlope(sim.z)),spec=CARS[selected]||CARS.gt,aspect=clamp(w/h,.32,4),view=this.viewCamera;
    if(view.aspect!==aspect){view.aspect=aspect;view.updateProjectionMatrix();}
    if(!this.viewRig.update(view,sim,{mode:cockpit?'cockpit':'chase',chaseStyle,driftAware,glance,rear,dt,first,reducedMotion:reducedMotion||cinematicMode==='off',aspect,carHeight:spec.h,carWidth:spec.w,carLength:spec.l}))return;
    this.camX=view.position.x;this.camY=view.position.y;this.camZ=view.position.z;
    // Use the shared rig's actual position, lens and direction. Deliberately
    // omit procedural camera roll here: compatibility sprites and the simple
    // sea/sky horizon stay stable, while pitch and physical hills still agree.
    view.getWorldDirection(this.viewDirection);
    const yaw=Math.atan2(-this.viewDirection.x,-this.viewDirection.z),pitch=Math.asin(clamp(this.viewDirection.y,-1,1));this.cameraYaw=yaw;this.sin=Math.sin(yaw);this.cos=Math.cos(yaw);
    this.cosPitch=Math.cos(pitch);this.sinPitch=Math.sin(pitch);
    this.f=h/(2*Math.tan(view.fov*Math.PI/360));this.horizon=h*.5+this.f*Math.tan(pitch);
    this.time=(globalThis.performance?.now?.()||Date.now())*.001;this.theme(Number.isFinite(phase)?phase:.58,weather);this.headlightMode=headlightMode;if(headlightMode==='off')this.roadNight=0;else if(headlightMode==='on')this.roadNight=Math.max(.24,this.roadNight);
    this.roadLampDX=-Math.sin(heading);this.roadLampDZ=-Math.cos(heading);this.roadLampX=sim.x+this.roadLampDX*2;this.roadLampZ=sim.z+this.roadLampDZ*2;this.roadLaneOffset=clamp(sim.x-roadX(sim.z),-7.25,7.25);
    // Free roam can look back along the route; mirror the painter's ordering.
    const way=this.way=this.cos<0?-1:1;
    this.drawSky();
    const seg=this.distances.map(d=>({z:this.camZ-way*d/Math.max(.7,Math.abs(this.cos)),d}));
    let props=[],[propFirst,last]=this.cells(315,2.8,5.3);
    for(let i=propFirst;i<=last;i++)props.push({z:i*5.3,i});
    for(const actor of trafficActors){if(actor.active!==false&&Number.isFinite(actor.z)&&Number.isFinite(actor.x)&&(this.camZ-actor.z)*way>1.6&&(this.camZ-actor.z)*way<780)props.push({z:actor.z,actor});}
    // The player sprite is projected at the rear plane; depth-sort it at
    // the rearmost footprint corner as well, or the next road band would
    // incorrectly paint over the bumper and tyres in close mode.
    const facing=rear?heading+Math.PI:heading;
    if(!cockpit)props.push({z:sim.z+Math.cos(facing)*spec.l*.47+way*(Math.abs(Math.sin(heading))*spec.w*.5+.08),player:true});
    props.sort((a,b)=>(a.z-b.z)*way);
    const drawProp=p=>{if(p.player){this.car(sim.x,sim.z,selected,spec.color,rear,true,playerBrake||(Number.isFinite(sim.handbrake)&&sim.handbrake>.1),0,facing,sim.offroad&&Number.isFinite(sim.y)?sim.y:null);return;}if(p.actor){const a=p.actor,type=a.model?.userData?.typeId||a.model?.userData?.type||'sedan';this.car(a.x,a.z,type,PAINTS[mod((a.i||0)*7+Math.floor((a.i||0)/3),PAINTS.length)],a.dir*way>0,false,a.brakeState,a.signalOn?a.signalSide:0);return;}this.prop(p.z,p.i);};
    // Terrain, lane paint and props are depth-ordered together. A nearer
    // sloped road band naturally obscures lower parts of a distant car or tree
    // beyond a crest instead of drawing the billboard through solid terrain.
    let pi=0;while(pi<props.length&&(props[pi].z-seg[seg.length-1].z)*way<0)pi++;
    for(let i=seg.length-1;i>0;i--){this.band(seg[i],seg[i-1]);while(pi<props.length&&(props[pi].z-seg[i-1].z)*way<=0)drawProp(props[pi++]);}
    while(pi<props.length)drawProp(props[pi++]);
    if(this.rain>.025&&!reducedMotion){
      g.strokeStyle='rgba(215,230,239,'+(.10+.13*this.rain)+')';g.lineWidth=.8;g.beginPath();
      const time=(sim.simSeconds||0)*.48;
      for(let i=0;i<Math.floor(40*this.rain);i++){
        const x=mod(hash(i*12+7)+time*.035,1)*w,y=mod(hash(i*17+29)+time*(.7+.3*hash(i+8)),1)*h;
        const length=Math.min(24,h*.033)*(0.6+.6*hash(i+13));g.moveTo(x,y);g.lineTo(x-length*.2,y+length);
      }
      g.stroke();
    }else if(this.snow>.025&&!reducedMotion){
      const time=(sim.simSeconds||0)*.18;
      const count=Math.floor(56*this.snow);
      g.fillStyle='rgba(228,238,248,'+((.24+.28*this.day)*this.snow).toFixed(3)+')';
      g.beginPath();
      for(let i=0;i<count;i++){
        const drift=Math.sin(time*2.2+i*1.7)*.015;
        const x=mod(hash(i*13+5)-time*(.18+.10*hash(i+3))+drift,1)*w;
        const y=mod(hash(i*19+31)+time*(.42+.28*hash(i+9)),1)*h;
        const r=Math.max(1.2,Math.min(3.8,h*.0032*(.7+.8*hash(i+15))));
        g.moveTo(x+r,y);g.arc(x,y,r,0,Math.PI*2);
      }
      g.fill();
    }
    if(cockpit)this.cockpit(sim,selected,transmission);
    // A restrained photographic vignette adds depth without concealing UI.
    let vignette=g.createRadialGradient(w*.51,h*.48,h*.26,w*.50,h*.49,Math.hypot(w,h)*.65);vignette.addColorStop(0,'rgba(12,27,29,0)');vignette.addColorStop(.69,'rgba(12,27,29,0)');vignette.addColorStop(1,'rgba(11,25,27,.14)');g.fillStyle=vignette;g.fillRect(0,0,w,h);
  }
}
