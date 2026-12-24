/* Coastline's camera-projected Canvas scenery. Pure local geometry/sprites;
 * the simulation and traffic are shared with the WebGL version, not duplicated. */
import {roadX,roadSlope} from './road.js';
import {gearForSpeed} from './driving.js';
import {CAR_TYPES} from './cars.js';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), mix=(a,b,t)=>a+(b-a)*t;
const hash=n=>{let x=Math.sin(n*140.936+727.19)*43758.5453123;return x-Math.floor(x);};
const mod=(a,b)=>((a%b)+b)%b;
const CARS={gt:{color:'#b74e31',w:1.91,h:1.27},apex:{color:'#e6a72d',w:2,h:1.12},sedan:{color:'#537d8d',w:1.83,h:1.46},suv:{color:'#718059',w:1.94,h:1.77},van:{color:'#d8dad4',w:1.96,h:2.12}};
const PAINTS=['#e5e0d3','#7b8a93','#31475b','#b5b4ab','#914b41','#e4e4dc','#63775f','#46505d','#ceaa78','#818691'];
const parse=hex=>[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];
const RGB=(a,b,t)=>a.map((v,i)=>Math.round(mix(v,b[i],t)));
const color=a=>'rgb('+a.join(',')+')';
function path(ctx,points,fill,stroke=null,line=1) {
  ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(let k=1;k<points.length;k++)ctx.lineTo(points[k][0],points[k][1]);ctx.closePath();
  if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=line;ctx.stroke();}
}
function ellipse(ctx,x,y,rx,ry,fill){if(!(rx>0&&ry>0))return;ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();}
function gradient(ctx,x0,y0,x1,y1,stops){let g=ctx.createLinearGradient(x0,y0,x1,y1);for(const [p,c] of stops)g.addColorStop(p,c);return g;}
const P=p=>[p.x,p.y];
const quad=(ctx,a,b,c,d,col)=>path(ctx,[P(a),P(b),P(c),P(d)],col,col,.45);

export class CanvasWorld {
  constructor(canvas){
    this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});
    if(!this.ctx)throw new Error('Canvas 2D is unavailable');
    this.w=1;this.h=1;this.pixelRatio=1;this.time=0;this.distances=[];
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
  theme(phase){
    const sun=Math.sin((phase-.25)*Math.PI*2), day=clamp((sun+.14)/.38,0,1), warm=clamp(1-Math.abs(sun)/.5,0,1)*day;
    this.day=day;this.warm=warm;this.sunY=sun;this.palette={};this.skyH=RGB([33,51,71],RGB([211,232,239],[248,199,154],warm*.88),day);
    this.top=RGB([9,20,42],RGB([74,140,184],[87,113,153],warm*.73),day);
    this.fogColor=this.skyH;
    this.fogCache=new Map();
  }
  tint(hex,depth=0,variation=0){
    const q=Math.round(depth/36),v=Math.round(variation*20)/20,k=hex+'|'+q+'|'+v;
    let c=this.fogCache.get(k);if(c)return c;
    let base=parse(hex),dark=base.map((n,i)=>Math.round(n*mix(.37,1,this.day)+(i===2?11:0)*(1-this.day)));
    let s=dark.map((n,i)=>clamp(n*(1+v)+(i===0?11:i===1?2:-7)*this.warm,0,255));
    c=color(RGB(s,this.fogColor,clamp((q*36-42)/1250,0,.88)));
    this.fogCache.set(k,c);return c;
  }
  project(x,y,z){
    const dx=x-this.camX,dz=z-this.camZ,dep=Math.max(.32,-dx*this.sin-dz*this.cos),sx=this.f*(dx*this.cos-dz*this.sin)/dep;
    return {x:this.w*.5+sx,y:this.horizon+this.f*(this.camY-y)/dep,s:this.f/dep,d:dep};
  }
  track(z,offset,y=0){return this.project(roadX(z)+offset,y,z);}
  coast(z){return -14.5-6.8*(.5+.5*Math.sin(z*.016))+2.8*Math.sin(z*.046)+2.1*Math.cos(z*.071);}
  cliff(z){return 22.5+5.8*Math.sin(z*.018)+4.6*Math.cos(z*.007)+2.5*Math.sin(z*.058)+1.3*Math.sin(z*.096);}
  cliffHeight(z){return 16.7+9*Math.sin(z*.015+.4)+5.0*Math.cos(z*.037)+1.9*Math.sin(z*.13);}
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
    // Ocean surface glints; bounded count and moving world-space phases.
    const band=h-hy;g.lineCap='round';
    for(let j=1;j<49;j++){
      let depth=2.2+Math.pow(j/48,2.35)*band,y=hy+depth,scale=depth/band;
      g.strokeStyle='rgba(207,245,239,'+(this.day*(.063+.24*scale)).toFixed(3)+')';g.lineWidth=.65+scale*1.2;
      g.beginPath();
      for(let i=0;i<8;i++){let x=mod(hash(i*88+j*1.7)*w*1.2+this.camZ*scale*.13+Math.sin(this.time*.9+j)*4,w*1.2)-w*.1;
        let len=(8+hash(j*19+i)*68)*(scale+.12);g.moveTo(x,y);g.lineTo(x+len,y+.45*scale);}
      g.stroke();
    }
    // Irregular wave-cut stacks stand offshore and help anchor the horizon.
    for(let i=Math.ceil((this.camZ-850)/142);i<=Math.floor((this.camZ-65)/142);i++){
      if(hash(i*3.7)<.33)continue;
      const z=i*142+hash(i*8)*34,x=roadX(z)+this.coast(z)-29-hash(i*12)*25,hgt=4.8+hash(i*22)*8,wid=5+hash(i*11)*6;
      const b=this.project(x,-7.2,z),t=this.project(x,hgt-7.2,z);if(b.x< -wid*b.s||b.x>this.w+wid*b.s)continue;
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
    const loA=f(coastA-3.5,-7.2),loB=n(coastB-3.5,-7.2),
      waterA=f(coastA-5.3,-7.2),waterB=n(coastB-5.3,-7.2);
    quad(g,waterA,loA,loB,waterB,this.tint('#a0d5ca',dep,v));
    quad(g,loA,f(coastA,0),n(coastB,0),loB,this.tint('#978e76',dep,v));
    if(near){quad(g,loA,f(coastA-1.1,-2.6),n(coastB-1.1,-2.6),loB,this.tint('#6a6b62',dep,v*.9));
      quad(g,f(coastA-1.1,-2.6),f(coastA-.2,-.8),n(coastB-.2,-.8),n(coastB-1.1,-2.6),this.tint('#b1a189',dep,v));}
    quad(g,f(coastA,0),f(-8.0,0),n(-8.0,0),n(coastB,0),this.tint('#82916b',dep,v));
    fill(-9.25,0,-7.5,0,this.tint('#b4af90',dep,v));
    // Earth above and beside the road. Layered sandstone bluff catches the light.
    quad(g,f(7.5,0),f(clA,0),n(clB,0),n(7.5,0),this.tint('#7f8761',dep,v));
    const topA=f(clA+2.9,hA),topB=n(clB+2.9,hB);
    const footA=f(clA,.02),footB=n(clB,.02);
    const farTopA=f(clA+35,hA+9),farTopB=n(clB+35,hB+9);
    quad(g,topA,farTopA,farTopB,topB,this.tint('#65794e',dep,v));
    quad(g,footA,topA,topB,footB,this.tint('#8a7960',dep,v+Math.sin(zt*.49)*.10));
    if(dep<300){
      const strata=[0,.19,.35,.49,.66,.84,1],cols=['#786f5e','#91836c','#857861','#9b9076','#8b806a','#989075'];
      for(let j=0;j<strata.length-1;j++){
        let l=strata[j],r=strata[j+1], x0=clA+2.9*l+Math.sin(zt*.058+j*1.7)*1.12,x1=clA+2.9*r+Math.sin(zt*.058+(j+1)*1.7)*1.12;
        let y0=clB+2.9*l+Math.sin(zn*.058+j*1.7)*1.12,y1=clB+2.9*r+Math.sin(zn*.058+(j+1)*1.7)*1.12;
        quad(g,f(x0,hA*l),f(x1,hA*r),n(y1,hB*r),n(y0,hB*l),this.tint(cols[j],dep,v+Math.sin(zt*.72+j*.49)*.05));
      }
    }
    quad(g,f(clA+2.9,hA),f(clA+5,hA+1.2),n(clB+5,hB+1.2),n(clB+2.9,hB),this.tint('#76824e',dep,v));
    fill(7.5,0,8.9,0,this.tint('#aaa486',dep,v));
    // The asphalt has a soft faint irregular grain, not harsh checkerboard bands.
    fill(-7.5,0,7.5,0,this.tint('#5f6564',dep,Math.sin(zt*.95)*.008+v*.16));
    if(dep<180){
      fill(-7.45,.006,-6.95,.006,this.tint('#777c78',dep,v*.25));
      fill(6.95,.006,7.45,.006,this.tint('#777c78',dep,v*.25));
    }
    for(let off of [-7.03,7.03])fill(off-.06,.015,off+.06,.015,this.tint('#f1eee2',dep));
    for(let off of [-.11,.11])fill(off-.047,.015,off+.047,.015,this.tint('#edcd73',dep));
    if(dep>260)for(let off of [-3.5,3.5])fill(off-.038,.016,off+.038,.016,this.tint('#b8b7ad',dep));
    // Sea guardrail with a dark back and silver lip.
    fill(-8.37,.64,-8.21,.64,this.tint('#c0c5bf',dep));
    quad(g,f(-8.31,.45),f(-8.31,.74),n(-8.31,.74),n(-8.31,.45),this.tint('#8a9795',dep));
    quad(g,f(-8.34,.674),f(-8.34,.737),n(-8.34,.737),n(-8.34,.674),this.tint('#d7ddd4',dep));
  }
  markings(){
    const g=this.ctx,start=Math.ceil((this.camZ-258)/12)*12,last=this.camZ-1.9;
    for(let z=start;z<last;z+=12){
      const za=Math.min(z+5.1,last),dep=this.camZ-z;
      for(let off of [-3.5,3.5])quad(g,this.track(z,off-.064,.021),this.track(z,off+.064,.021),this.track(za,off+.064,.021),this.track(za,off-.064,.021),this.tint('#f2eee4',dep));
    }
  }
  tree(x,y,z,kind,big){
    const c=this.ctx,p=this.project(x,y,z);if(p.d<1.6||p.x<-100||p.x>this.w+100||p.y>this.h+60)return;
    const s=p.s,hi=big*s;if(hi<3)return;const wid=kind===0?hi*.26:hi*.59,light=this.tint('#4e683f',p.d),dark=this.tint('#304d38',p.d);
    ellipse(c,p.x+wid*.20,p.y,Math.max(1,wid*.68),Math.max(.8,hi*.045),'rgba(35,47,38,.19)');
    c.fillStyle=this.tint('#665744',p.d);c.fillRect(p.x-Math.max(.7,hi*.024),p.y-hi*.48,Math.max(1.1,hi*.048),hi*.48);
    if(kind===0){
      path(c,[[p.x,p.y-hi],[p.x-wid*.23,p.y-hi*.85],[p.x-wid*.50,p.y-hi*.42],[p.x-wid*.25,p.y-hi*.14],[p.x+wid*.3,p.y-hi*.17],[p.x+wid*.50,p.y-hi*.44],[p.x+wid*.24,p.y-hi*.84]],dark);
      path(c,[[p.x,p.y-hi],[p.x-wid*.24,p.y-hi*.46],[p.x-wid*.10,p.y-hi*.17],[p.x+wid*.09,p.y-hi*.25],[p.x+wid*.14,p.y-hi*.72]],light);
    }else{
      for(let k=0;k<3;k++){
        let yy=p.y-hi*(.42+k*.185), ww=wid*(.9-k*.18);
        path(c,[[p.x,yy-hi*.39],[p.x-ww*.54,yy-hi*.08],[p.x-ww*.66,yy+hi*.085],[p.x+ww*.58,yy+hi*.06],[p.x+ww*.36,yy-hi*.07]],k===1?light:dark);
      }
      ellipse(c,p.x-wid*.19,p.y-hi*.68,wid*.22,hi*.094,light);
    }
  }
  prop(z,i){
    const g=this.ctx,dep=this.camZ-z;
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
  car(x,z,type,paint,front=false,isPlayer=false,brake=false,signalSide=0){
    const g=this.ctx,p=this.project(x,0,z),spec=CARS[type]||CARS.gt,scale=p.s,ww=spec.w*scale,hh=spec.h*scale;
    if(p.d<1.9||ww<1.5||p.x<-ww||p.x>this.w+ww||p.y>this.h+hh*.4)return;
    const h=hh/ww, tall=type==='suv'||type==='van', apex=type==='apex';
    const paintRGB=parse(paint),lit=color(paintRGB.map(n=>Math.round(clamp(n*(.73+.27*this.day)+21,0,255)))),dark=color(paintRGB.map(n=>Math.round(n*(.43+.20*this.day))));
    g.save();g.translate(p.x,p.y);g.scale(ww,ww);
    let lean=clamp((this.w*.5-p.x)/this.w,-.6,.6)*(isPlayer?.12:.24),roof=apex?.62:tall?.85:.72;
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
    const lamp=front?'#fff4d5':brake?'#ff4e39':'#d64634';if(ww>6){
      let L=[[-.44,-h*.39],[-.17,-h*.39],[-.19,-h*.29],[-.43,-h*.27]],R=L.map(([x,y])=>[-x,y]);poly(L,lamp);poly(R,lamp);
      r(-.406,-h*.36,.225,h*.024,front?'#ffffff':'#ffaaa1');r(.181,-h*.36,.225,h*.024,front?'#ffffff':'#ffaaa1');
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
  cockpit(sim,type){
    const g=this.ctx,w=this.w,h=this.h, spec=CARS[type]||CARS.gt,cy=h*.79,car=CAR_TYPES.find(c=>c.id===type)||CAR_TYPES[0];
    // Windshield, door tops, dark dashboard and steering wheel. Thin pillars
    // keep the road legible, especially on portrait screens.
    path(g,[[0,0],[w*.025,0],[w*.06,h*.26],[w*.10,cy],[0,h]],'#1d2727');
    path(g,[[w,0],[w*.975,0],[w*.94,h*.26],[w*.90,cy],[w,h]],'#1d2727');
    path(g,[[0,h*.89],[w*.12,h*.80],[w*.30,h*.775],[w*.50,h*.815],[w*.72,h*.77],[w*.89,h*.80],[w,h*.88],[w,h],[0,h]],gradient(g,0,h*.76,0,h,[[0,'#495653'],[.12,'#253231'],[.44,'#1c2526'],[1,'#11191b']]));
    path(g,[[0,h*.88],[w*.15,h*.83],[w*.35,h*.805],[w*.53,h*.83],[w*.73,h*.804],[w*.9,h*.84],[w,h*.88],[w,h*.897],[w*.9,h*.858],[w*.72,h*.825],[w*.53,h*.847],[w*.35,h*.825],[w*.15,h*.846],[0,h*.90]],spec.color);
    const wheelX=w*(w<h?.46:.34),wheelY=h*.925,wr=Math.min(w*.165,h*.128),tilt=(sim.steer||0)*.48;
    // Recessed instrument binnacle with live vehicle speed and a central vent.
    const bx=wheelX,by=h*.765,bw=wr*1.78,bh=wr*.56;
    path(g,[[bx-bw*.60,by+bh*.7],[bx-bw*.48,by+bh*.17],[bx-bw*.29,by-bh*.13],[bx+bw*.29,by-bh*.13],[bx+bw*.48,by+bh*.17],[bx+bw*.6,by+bh*.7]],'#111c1c');
    g.fillStyle='#98e4d3';g.font='600 '+Math.max(9,wr*.26)+'px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(String(Math.round((sim.speed||0)*3.6)),bx,by+bh*.23);
    g.fillStyle='#a0bbb3';g.font=Math.max(8,wr*.115)+'px sans-serif';g.fillText('KM/H  ·  '+gearForSpeed(car,sim.speed||0),bx,by+bh*.57);
    if(w>h){const vx=w*.66,vy=h*.87,vw=w*.13;g.fillStyle='#141e20';g.fillRect(vx-vw*.5,vy,vw,h*.047);g.strokeStyle='#5c6966';g.lineWidth=1.4;for(let j=1;j<4;j++){g.beginPath();g.moveTo(vx-vw*.43,vy+h*.012*j);g.lineTo(vx+vw*.43,vy+h*.012*j);g.stroke();}}

    g.save();g.translate(wheelX,wheelY);g.rotate(tilt);
    g.lineWidth=wr*.19;g.strokeStyle='#141c1e';g.beginPath();g.arc(0,0,wr*.88,0,Math.PI*2);g.stroke();
    g.lineWidth=wr*.065;g.strokeStyle='#65706e';g.beginPath();g.arc(0,0,wr*.91,0,Math.PI*2);g.stroke();
    for(let a of [.56,Math.PI-.56,Math.PI/2])path(g,[[Math.cos(a-.08)*wr*.86,Math.sin(a-.08)*wr*.86],[Math.cos(a+.08)*wr*.86,Math.sin(a+.08)*wr*.86],[0,wr*.22],[-wr*.15,-wr*.07]],'#414a48');
    ellipse(g,0,0,wr*.36,wr*.30,'#222b2d');ellipse(g,0,-wr*.02,wr*.09,wr*.09,'#9db5ac');g.restore();
  }
  render(sim,{trafficActors=[],phase=.58,cameraMode='chase',selected='gt'}={}){
    if(!sim||!Number.isFinite(sim.z))return;
    const g=this.ctx,w=this.w,h=this.h,cockpit=cameraMode==='cockpit';
    const heading=Number.isFinite(sim.heading)?sim.heading:Math.atan(roadSlope(sim.z));
    this.sin=Math.sin(heading);this.cos=Math.cos(heading);
    const back=cockpit?-.22:7.4+(sim.speed||0)*.018;
    this.camX=sim.x+this.sin*back+(cockpit?-.22*this.cos:0);
    this.camZ=sim.z+this.cos*back;
    this.camY=cockpit?Math.max(1.1,(CARS[selected]?.h||1.27)*.85):3.36+(sim.speed||0)*.009;
    this.horizon=h*(cockpit?.48:.385);this.f=h*(w<h?.80:.94);
    this.time=(globalThis.performance?.now?.()||Date.now())*.001;this.theme(phase);
    this.drawSky();
    const seg=this.distances.map(d=>({z:this.camZ-d/Math.max(.7,this.cos),d}));
    for(let i=seg.length-1;i>0;i--)this.band(seg[i],seg[i-1]);
    this.markings();
    let props=[],first=Math.ceil((this.camZ-315)/5.3),last=Math.floor((this.camZ-2.8)/5.3);
    for(let i=first;i<=last;i++)props.push({z:i*5.3,i});
    // Roadside scenery and actual simulation actor positions sort together.
    for(const actor of trafficActors){if(actor.active!==false&&Number.isFinite(actor.z)&&Number.isFinite(actor.x)&&actor.z<this.camZ-1.6&&actor.z>this.camZ-780)props.push({z:actor.z,actor});}
    if(!cockpit)props.push({z:sim.z,player:true});
    props.sort((a,b)=>a.z-b.z);
    for(const p of props){
      if(p.player){this.car(sim.x,sim.z,selected,(CARS[selected]||CARS.gt).color,false,true);continue;}
      if(p.actor){const a=p.actor,type=a.model?.userData?.typeId||a.model?.userData?.type||'sedan';this.car(a.x,a.z,type,PAINTS[mod((a.i||0)*7+Math.floor((a.i||0)/3),PAINTS.length)],a.dir>0,false,a.brakeState,a.signalOn?a.signalSide:0);continue;}
      this.prop(p.z,p.i);
    }
    if(cockpit)this.cockpit(sim,selected);
    // A restrained photographic vignette adds depth without concealing UI.
    let vignette=g.createRadialGradient(w*.51,h*.48,h*.26,w*.50,h*.49,Math.hypot(w,h)*.65);vignette.addColorStop(0,'rgba(12,27,29,0)');vignette.addColorStop(.69,'rgba(12,27,29,0)');vignette.addColorStop(1,'rgba(11,25,27,.14)');g.fillStyle=vignette;g.fillRect(0,0,w,h);
  }
}
