/** Original Coastline automotive instrumentation. Mount inside the cabin's
 * coastlineInstrumentMount, centered on its 295 × 132 mm aperture, facing +Z.
 * One static display texture, one small rate-limited LCD texture, optional
 * two actual 3D needle meshes. No external font/assets or per-frame geometry allocations.
 * Speed is authoritative m/s. Gear/RPM are presentation estimates unless
 * supplied by a drivetrain simulation; there is no claimed physical gearbox.
 */
import * as THREE from './vendor/three.module.js';
import {installInstrumentLight,instrumentLightTarget,adaptInstrumentLight} from './instrument-lighting.js';
const WIDTH=.290,HEIGHT=.127,FACE_W=1024,FACE_H=448,TAU=Math.PI*2;
const START=140*Math.PI/180,SWEEP=260*Math.PI/180;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const number=(v,fallback)=>Number.isFinite(v)?v:fallback;
const SPEC=Object.freeze({
 gt:{name:'MARÉE GT',variant:'analog',max:280,major:40,tach:8,red:7000,idle:780,radius:.345,ratios:[13.86,8.47,5.85,4.54,3.73,3.157],accent:'#e1b898',needle:'#ff9866',white:'#ede7dd'},
 apex:{name:'VELA R',variant:'sport',max:340,major:40,tach:10,red:8400,idle:900,radius:.345,ratios:[13.49,9.34,6.93,5.48,4.48,3.86,3.32],accent:'#e9bc70',needle:'#f3b26e',white:'#eeeae2'},
 porsche:{name:'911',variant:'sport',max:320,major:40,tach:8,red:7600,idle:850,radius:.345,ratios:[14.35,9.43,6.97,5.453,4.51,3.731,3.157,2.624],accent:'#d5d8d7',needle:'#ff5951',white:'#f2f3f2'},
 sedan:{name:'LINEA S',variant:'analog',max:240,major:40,tach:8,red:6500,idle:740,radius:.325,ratios:[14.555,8.774,6.027,4.674,3.936,3.198],accent:'#a9c6dd',needle:'#b7e2e7',white:'#e0eaf0'},
 suv:{name:'ALTA TRAIL',variant:'tour',max:220,major:40,tach:6,red:5800,idle:760,radius:.385,ratios:[18.2875,10.83,7.4575,5.415,4.37,3.705],accent:'#a8cfb6',needle:'#b7dfbe',white:'#e6efe8'},
});
const getSpec=t=>SPEC[t]||SPEC.gt;
/** Use same readout for HTML HUD and cabin so gear can never contradict itself.
 * Calculated from a car-specific nominal ratio schedule if not explicitly supplied.
 */
export function cockpitReadout(typeId='gt',{speed=0,gear,rpm,throttle=0}={}){
 const spec=getSpec(typeId),v=clamp(number(speed,0),0,125),kmh=Math.round(v*3.6);
 const wheelRpm=v*60/(TAU*spec.radius);
 let g;
 if(gear==='N'||gear==='R'||gear===0)g=0;
 else if(Number.isFinite(gear))g=clamp(Math.round(gear),1,spec.ratios.length);
 else if(v<.3)g=0;
 else {g=1;while(g<spec.ratios.length&&wheelRpm*spec.ratios[g-1]>spec.red*.91)g++;}
 const fallback=g===0?spec.idle+clamp(number(throttle,0),0,1)*1200:Math.max(spec.idle,wheelRpm*spec.ratios[g-1]);
 const tach=clamp(number(rpm,fallback),0,spec.tach*1000);
 return {kmh,gear:gear==='R'?'R':g===0?'N':g,rpm:Math.round(tach),rpmSource:Number.isFinite(rpm)?'supplied':'derived',speedFraction:clamp(kmh/spec.max,0,1),rpmFraction:clamp(tach/(spec.tach*1000),0,1)};
}
function defaultCanvasFactory(w,h){if(typeof document!=='undefined'){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h);throw new Error('Cockpit instruments require a Canvas 2D factory');}
function textureFor(canvas){const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;t.minFilter=THREE.LinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=false;t.anisotropy=1;t.needsUpdate=true;return t;}
function rounded(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.lineTo(x+w-r,y);c.quadraticCurveTo(x+w,y,x+w,y+r);c.lineTo(x+w,y+h-r);c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);c.lineTo(x+r,y+h);c.quadraticCurveTo(x,y+h,x,y+h-r);c.lineTo(x,y+r);c.quadraticCurveTo(x,y,x+r,y);c.closePath();}
function rect(c,x,y,w,h,r,fill,stroke,sw=1){rounded(c,x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.lineWidth=sw;c.strokeStyle=stroke;c.stroke();}}
function text(c,value,x,y,{size=22,weight=500,color='#cad1ce',align='center',family='Arial, Helvetica, sans-serif'}={}){c.textBaseline='alphabetic';c.textAlign=align;c.fillStyle=color;c.font=`${weight} ${size}px ${family}`;c.fillText(String(value),x,y);}
function tracking(c,value,cx,y,{size=18,weight=600,color='#788188',spacing=3}={}){c.font=`${weight} ${size}px Arial, Helvetica, sans-serif`;c.fillStyle=color;c.textAlign='left';c.textBaseline='alphabetic';let width=0;for(const ch of value)width+=c.measureText(ch).width+spacing;width-=spacing;let x=cx-width/2;for(const ch of value){c.fillText(ch,x,y);x+=c.measureText(ch).width+spacing;}}
function arc(c,x,y,r,a,b,color,lw){c.beginPath();c.arc(x,y,r,a,b);c.strokeStyle=color;c.lineWidth=lw;c.stroke();}
function polar(cx,cy,r,a){return [cx+r*Math.cos(a),cy+r*Math.sin(a)];}
function line(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
const ANALOG=[{x:218,y:245,r:168},{x:806,y:245,r:168}];
function dial(c,slot,spec,isTach,high=false){
 const {x,y,r}=slot,max=isTach?spec.tach:spec.max,major=isTach?1:spec.major,count=Math.round(max/major),sub=isTach?4:4;
 const grad=c.createRadialGradient(x,y,15,x,y,r+7);grad.addColorStop(0,'#111819');grad.addColorStop(.72,'#0d1314');grad.addColorStop(1,'#070c0d');c.beginPath();c.arc(x,y,r+8,0,TAU);c.fillStyle=grad;c.fill();
 arc(c,x,y,r+7,0,TAU,'#3b4546',3);arc(c,x,y,r+2,0,TAU,'#1b282c',5);arc(c,x,y,r-10,START,START+SWEEP,'#3e5155',2);
 if(isTach){const red=START+SWEEP*spec.red/(spec.tach*1000);arc(c,x,y,r-10,red,START+SWEEP,'#cc6952',6);}
 for(let j=0;j<=count*sub;j++){const t=j/(count*sub),a=START+SWEEP*t,main=j%sub===0;
  line(c,polar(x,y,r-15,a),polar(x,y,r-(main?34:23),a),isTach&&t>=spec.red/(spec.tach*1000)?'#df806c':main?'#d3ddd9':'#677778',main?3:1.5);
  if(main){const [px,py]=polar(x,y,r-53,a);text(c,Math.round(t*max),px,py+8,{size:high?30:27,weight:600,color:'#e2e9e5'});}
 }
 text(c,isTach?'×1000 r/min':'km/h',x,y+67,{size:20,weight:500,color:'#8eaaa9'});
 // Original twilight glow and concentric machine-finish rings; no duplicated vehicle logo.
 arc(c,x,y,r-3,START+.02,START+SWEEP-.02,'#75898b',1);
 line(c,[x-18,y-42],[x+18,y-42],spec.accent,2);
}
function staticFace(canvas,spec){const c=canvas.getContext('2d');if(!c)throw new Error('No Canvas 2D');c.save();c.scale(canvas.width/FACE_W,canvas.height/FACE_H);c.clearRect(0,0,FACE_W,FACE_H);
 const base=c.createLinearGradient(0,0,0,FACE_H);base.addColorStop(0,'#172125');base.addColorStop(.45,'#0b1115');base.addColorStop(1,'#0a1011');rect(c,3,3,1018,442,24,base,'#546364',3);rect(c,13,13,998,422,19,null,'#273538',2);
 if(spec.variant==='analog'){
  const high=canvas.width>=1024;dial(c,ANALOG[0],spec,false,high);dial(c,ANALOG[1],spec,true,high);
  rect(c,409,103,206,260,15,'#091011','#303c3e',2);rect(c,417,111,190,244,9,'#0c1517','#151f20',1);
  tracking(c,spec.name,512,77,{size:19,color:spec.accent,spacing:2});tracking(c,'GEAR',512,258,{size:16,color:'#7c9496',spacing:3});
  line(c,[434,236],[590,236],'#2d4545',2);line(c,[429,343],[595,343],'#203335',1);
 }else if(spec.variant==='tour'){
  tracking(c,spec.name,174,51,{size:21,color:spec.accent,spacing:2});tracking(c,'TOURING',856,51,{size:18,color:'#81999a',spacing:3});
  rect(c,76,91,502,297,20,'#0b1619','#324b4d',2);
  tracking(c,'SPEED / KM/H',327,134,{size:19,color:'#79989a',spacing:2.5});line(c,[110,356],[544,356],spec.accent,2);
  const cx=778,cy=245,rad=149;arc(c,cx,cy,rad+5,0,TAU,'#334b4b',3);arc(c,cx,cy,rad,START,START+SWEEP,'#233b3b',7);
  for(let i=0;i<=spec.tach;i++){const a=START+SWEEP*i/spec.tach;line(c,polar(cx,cy,rad+10,a),polar(cx,cy,rad-2,a),'#809b9b',2);if(i%2===0){const t=polar(cx,cy,rad-30,a);text(c,i,t[0],t[1]+7,{size:canvas.width>=1024?25:20,color:canvas.width>=1024?'#c2d4d1':'#b5cbc8'});}}
  tracking(c,'GEAR',778,214,{size:16,color:'#81999a',spacing:3});text(c,'×1000 r/min',778,352,{size:19,color:'#81999a'});
 }else{
  const sport=spec.variant==='sport';tracking(c,spec.name,126,48,{size:18,color:spec.accent,spacing:2.1});tracking(c,sport?'DRIVE':'TOURING',900,48,{size:17,color:'#73898b',spacing:3});
  const x0=80,x1=944,y=95,w=x1-x0,major=spec.tach;
  rect(c,x0-8,y-13,w+16,62,12,'#0b1316','#314247',2);
  for(let i=0;i<=major;i++){const tx=x0+i*w/major;line(c,[tx,y+49],[tx,y+56],'#80999c',2);text(c,i,tx,y+82,{size:canvas.width>=1024?27:22,color:canvas.width>=1024?'#a4b9b7':'#93adae'});}
  tracking(c,'ENGINE / ×1000 r/min',512,199,{size:16,color:'#789294',spacing:2});
  rect(c,105,214,506,177,18,'#0b1518','#27393d',2);rect(c,639,214,281,177,18,'#0b1518','#27393d',2);
  tracking(c,'SPEED / KM/H',358,245,{size:17,color:'#81989a',spacing:2.5});tracking(c,'GEAR',780,245,{size:17,color:'#81989a',spacing:3});
  line(c,[133,374],[583,374],spec.accent,2);line(c,[668,374],[893,374],'#2e4346',2);
 }
 c.restore();return c;
}
function dynamicRect(spec){return spec.variant==='analog'?{x:417,y:111,w:190,h:244}:{x:72,y:79,w:880,h:313};}
function makeDisplay(canvas,spec,readout){const c=canvas.getContext('2d'),r=dynamicRect(spec);c.save();c.setTransform(canvas.width/r.w,0,0,canvas.height/r.h,-r.x*canvas.width/r.w,-r.y*canvas.height/r.h);c.clearRect(r.x,r.y,r.w,r.h);
 if(spec.variant==='analog'){
  text(c,readout.kmh,512,197,{size:76,weight:600,color:spec.white});text(c,'km/h',512,222,{size:18,weight:500,color:'#86a1a4'});
  text(c,readout.gear,512,327,{size:65,weight:600,color:spec.accent});
 }else if(spec.variant==='tour'){
  text(c,readout.kmh,327,296,{size:142,weight:600,color:spec.white});
  text(c,readout.gear,778,305,{size:96,weight:600,color:spec.accent});
  const n=40;for(let i=0;i<n;i++){const f=(i+.45)/n,on=f<=readout.rpmFraction,red=f>=spec.red/(spec.tach*1000),color=on?(red?'#ed806e':spec.accent):(red?'#402c2b':'#213a3c');arc(c,778,245,142,START+SWEEP*(i/n)+.012,START+SWEEP*((i+1)/n)-.012,color,7);}
 }else{
  const n=40,x=80,w=864,d=w/n,y=95,h=36;
  for(let i=0;i<n;i++){const f=(i+.45)/n,on=f<=readout.rpmFraction,red=f>=spec.red/(spec.tach*1000);const color=on?(red?'#f07c62':spec.accent):(red?'#3b2626':'#213135');rect(c,x+i*d+2,y,d-4,h,2,color);}
  text(c,readout.kmh,358,357,{size:116,weight:600,color:spec.white});text(c,readout.gear,780,357,{size:116,weight:600,color:spec.accent});
 }
 c.restore();
}
function toLocalX(x){return WIDTH*(x/FACE_W-.5);}
function toLocalY(y){return HEIGHT*(.5-y/FACE_H);}
function makeNeedle(slot,spec){
 const length=slot.r*(WIDTH/FACE_W)*.80,tail=.0068,half=.0015,tip=.00042,hub=.0045;
 const shape=new THREE.Shape();shape.moveTo(-tail,-half);shape.lineTo(length,-tip);shape.lineTo(length+.0015,0);shape.lineTo(length,tip);shape.lineTo(-tail,half);shape.closePath();
 // One small physical gauge needle and its pivot; geometry rotates as one.
 const needle=new THREE.Mesh(new THREE.ShapeGeometry(shape),new THREE.MeshBasicMaterial({color:spec.needle,toneMapped:false,fog:false,side:THREE.DoubleSide}));
 needle.name='coastlineGaugeNeedle';needle.position.set(toLocalX(slot.x),toLocalY(slot.y),.0042);needle.frustumCulled=false;
 const disk=new THREE.Mesh(new THREE.CircleGeometry(hub,16),new THREE.MeshStandardMaterial({color:'#8c9c9c',metalness:.82,roughness:.33,side:THREE.DoubleSide}));disk.position.set(needle.position.x,needle.position.y,.0046);disk.frustumCulled=false;return {needle,disk};
}
function makeDisplayMesh(canvas,rect,z){const t=textureFor(canvas),mat=new THREE.MeshBasicMaterial({map:t,transparent:true,alphaTest:.02,depthWrite:false,toneMapped:false,fog:false});const w=WIDTH*rect.w/FACE_W,h=HEIGHT*rect.h/FACE_H,o=new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat);o.position.set(toLocalX(rect.x+rect.w/2),toLocalY(rect.y+rect.h/2),z);o.frustumCulled=false;o.renderOrder=2;return o;}
export function createCockpitInstruments(typeId='gt',{quality='high',canvasFactory=defaultCanvasFactory}={}){
 const spec=getSpec(typeId),high=quality!=='low',group=new THREE.Group();group.name='coastlineFunctionalInstruments';
 const face=canvasFactory(high?1024:512,high?448:224);staticFace(face,spec);
 const geo=new THREE.PlaneGeometry(WIDTH,HEIGHT),faceMaterial=new THREE.MeshBasicMaterial({map:textureFor(face),alphaTest:.08,toneMapped:false,fog:false});const surface=new THREE.Mesh(geo,faceMaterial);surface.name='coastlineInstrumentFace';surface.position.z=.0008;surface.frustumCulled=false;group.add(surface);
 const dynamic=dynamicRect(spec),w=spec.variant==='analog'?(high?256:160):(high?576:384),h=Math.round(w*dynamic.h/dynamic.w),canvas=canvasFactory(w,h),display=makeDisplayMesh(canvas,dynamic,.0025);display.name='coastlineInstrumentLCD';group.add(display);const panelLight=high?{face:installInstrumentLight(faceMaterial,false),display:installInstrumentLight(display.material,true),value:0}:null;
 const needles=[];if(spec.variant==='analog'){for(const slot of ANALOG){const n=makeNeedle(slot,spec);group.add(n.needle,n.disk);needles.push(n.needle);}}
 const state={typeId:SPEC[typeId]?typeId:'gt',spec,quality:high?'high':'low',face,canvas,display,needles,panelLight,elapsed:1e4,stamp:'',readout:null,paintedReadout:null};group.userData.instrumentState=state;
 updateCockpitInstruments(group,{speed:0,dt:1,phase:.5,force:true});return group;
}
/** Updates physical needles every frame; LCD only when speed/gear/tach display
 * actually changes, with a rate limit to minimize mobile texture uploads.
 */
export function updateCockpitInstruments(group,{speed=0,gear,rpm,throttle=0,phase=.5,night,atmosphereNight,cloudCover=0,dt=1/60,force=false,forceDisplay=false}={}){
 const state=group?.userData?.instrumentState;if(!state)return null;
 const {spec,canvas,display,needles,typeId}=state,readout=cockpitReadout(typeId,{speed,gear,rpm,throttle});state.readout=readout;
 if(needles.length){needles[0].rotation.z=-(START+SWEEP*readout.speedFraction);needles[1].rotation.z=-(START+SWEEP*readout.rpmFraction);}
 // Strong, readable instrument backlight in dark scenes, gently dimmed to
 // preserve the actual road view. Same day/night phase semantics as the sky.
 const sunlight=Math.sin((number(phase,.5)-.25)*TAU),phaseNight=1-clamp((sunlight+.14)/.38,0,1),nightness=clamp(number(state.panelLight&&state.quality==='high'?atmosphereNight:undefined,number(night,phaseNight)),0,1),dim=1-.21*nightness;
 if(state.panelLight&&state.quality==='high'){
  const light=state.panelLight;light.value=adaptInstrumentLight(light.value,instrumentLightTarget(nightness,cloudCover),dt,force);
  light.face.night.value=light.display.night.value=light.value;
  group.children[0].material.color.setScalar(1);display.material.color.setScalar(1);
  for(const n of needles)n.material.color.set(spec.needle).multiplyScalar(1-.35*light.value);
 }else{
  if(state.panelLight){state.panelLight.face.night.value=state.panelLight.display.night.value=0;state.panelLight.value=0;}
  group.children[0].material.color.setScalar(dim);display.material.color.setScalar(1-.16*nightness);for(const n of needles)n.material.color.set(spec.needle).multiplyScalar(1-.07*nightness);
 }
 const stamp=`${readout.kmh}/${readout.gear}/${spec.variant==='analog'?'':Math.round(readout.rpmFraction*40)}`;state.elapsed+=clamp(number(dt,1/60),0,1);
 if(force||(stamp!==state.stamp&&(forceDisplay||state.elapsed>=1/(state.quality==='low'?9:14)))){makeDisplay(canvas,spec,readout);display.material.map.needsUpdate=true;state.elapsed=0;state.stamp=stamp;state.paintedReadout=Object.freeze({...readout});}
 return readout;
}
// A duplicate digital HUD must mirror the LCD that was actually painted,
// not the newer per-frame needle/readout state.
export function getCockpitPaintedReadout(group){return group?.userData?.instrumentState?.paintedReadout||null;}
/** Steering wheel rotation uses the real normalized steer value, not scripted
 * decoration. Positive steer is right/clockwise as seen by the driver. */
export function updateCockpitSteering(root,steer=0){const pivot=root?.name==='coastlineSteeringPivot'?root:root?.getObjectByName?.('coastlineSteeringPivot');if(!pivot)return false;const input=clamp(number(steer,0),-1,1);pivot.rotation.z=input===0?0:-input*Math.PI*.58;return true;}
/** Optional quality adjustment without rebuilding/varying geometry when the
 * adaptive renderer changes modes. This only affects future LCD uploads. */
export function setCockpitInstrumentQuality(group,quality){const s=group?.userData?.instrumentState;if(!s)return false;s.quality=quality==='low'?'low':'high';return true;}
