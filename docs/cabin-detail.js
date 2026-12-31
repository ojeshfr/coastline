import * as T from './vendor/three.module.js';

// Cabin V14 coordinates, in metres. Geometry is assembled only once per
// loaded high cabin. Keep stationary trim separate from the wheel pivot.
class Hardware {
  positions=[]; normals=[]; colors=[];
  add(geometry,color,x,y,z,angle=0){
    geometry.rotateZ(angle);geometry.translate(x,y,z);
    const {position,normal}=geometry.attributes,index=geometry.index;
    const c=new T.Color(color);
    for(let i=0;i<(index?.count??position.count);i++){
      const k=index?index.getX(i):i;
      this.positions.push(position.getX(k),position.getY(k),position.getZ(k));
      this.normals.push(normal.getX(k),normal.getY(k),normal.getZ(k));
      this.colors.push(c.r,c.g,c.b);
    }
    geometry.dispose();
  }
  box(x,y,z,w,h,d,col,a=0){this.add(new T.BoxGeometry(w,h,d),col,x,y,z,a);}
  ring(x,y,z,r,thick,col){
    this.add(new T.TorusGeometry(r,thick,6,48),col,x,y,z);
  }
  panel(x,y,z,w,h,r,depth,col){
    const s=new T.Shape(),u=w/2,v=h/2;
    s.moveTo(-u+r,-v);s.lineTo(u-r,-v);s.quadraticCurveTo(u,-v,u,-v+r);
    s.lineTo(u,v-r);s.quadraticCurveTo(u,v,u-r,v);
    s.lineTo(-u+r,v);s.quadraticCurveTo(-u,v,-u,v-r);
    s.lineTo(-u,-v+r);s.quadraticCurveTo(-u,-v,-u+r,-v);
    this.add(new T.ExtrudeGeometry(s,{depth,curveSegments:4,bevelThickness:.001,bevelSize:.001,bevelSegments:2}),col,x,y,z-depth);
  }
  bake(parent,name,glowing=false){
    const g=new T.BufferGeometry();
    for(const [key,data] of [['position',this.positions],['normal',this.normals],['color',this.colors]])
      g.setAttribute(key,new T.Float32BufferAttribute(data,3));
    const material=glowing?new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false}):
      new T.MeshStandardMaterial({vertexColors:true,metalness:.61,roughness:.29,envMapIntensity:1.1});
    if(!glowing)material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
        'outgoingLight+=diffuseColor.rgb*(.10+.23*abs(normal.y));\n#include <opaque_fragment>');
    };
    const mesh=new T.Mesh(g,material);
    mesh.name=name;parent.add(mesh);
    return mesh;
  }
}

// The forward-only dashboard ends above the footwell. Close the body
// behind it so a sideways glance cannot expose asphalt under the dash.
// A single unlit batch keeps the dark lining out of the direct sun.
export function addCabinLiner(host){
  const trim=new Hardware();
  trim.box(.265,-.63,-1.13,2.08,.90,.055,0x141923);
  trim.box(.265,-.79,-.46,2.1,.05,1.52,0x0b1017);
  trim.box(.265,-.60,-.91,1.93,.54,.13,0x10141b);
  for(const [x,sign] of [[-.674,1],[1.20,-1]]){
    trim.box(x,-.58,-.46,.08,.82,1.34,0x151c26);
    trim.box(x+.06*sign,-.52,-.42,.064,.47,1.18,0x0c1119);
    trim.box(x+.095*sign,-.352,-.46,.004,.008,1.03,0x414858);
  }
  trim.box(.79,-.432,-.78,.68,.126,.12,0x1a202a);
  trim.box(.79,-.374,-.72,.49,.004,.006,0x313947);
  trim.box(.79,-.406,-.72,.10,.014,.009,0x555e6c);
  trim.box(.79,-.410,-.713,.093,.008,.003,0x11151a);
  return trim.bake(host,'Footwell lining and glovebox',true);
}

function wheelTrim(pivot,color){
  const detail=new Hardware();
  // Double thread through the top grain. Follow the flattened upper rim.
  for(const side of [-1,1]){
    for(let i=0;i<41;i++){
      const a=side*(.083+i*.033),s=Math.sin(a),c=Math.cos(a);
      const x=.1545*s,y=.15*c;
      for(const row of [-1,1])
        detail.box(x+row*.004*s,y+row*.004*c,.0161,.0032,.0012,.0013,color,-a+row*.26);
    }
    // Milled paddles with engraved + / – faces and cooling slots.
    const x=side*.101;
    detail.panel(x,.031,-.064,.024,.104,.008,.007,0x97a1ae);
    detail.panel(x,.037,-.062,.019,.083,.006,.002,0x303743);
    for(let i=0;i<4;i++)detail.box(x,.01+i*.008,-.0604,.012,.002,.001,0x8998a5,-.22*side);
    detail.box(x,.059,-.060,.012,.0024,.001,0xffffff);
    if(side>0)detail.box(x,.059,-.060,.0024,.012,.001,0xffffff);
    detail.box(side*.077,.009,-.067,.061,.012,.009,0x434952,side*.33);
  }
  return detail.bake(pivot,'Contrast thread and brushed paddles');
}

const unit=x=>T.MathUtils.clamp(Number(x)||0,0,1);
function telemetry(canvas,spec,readout,sample){
  const c=canvas.getContext('2d');
  const angle=T.MathUtils.clamp((sample.slipAngle||0)*180/Math.PI,-90,90);
  const amber=spec.accent,white='#f2f5f7',muted='#a6bcc7';
  const faint='#253741';
  const fill=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  function label(text,x,y,size,color,align='left'){
    c.fillStyle=color;c.font='bold '+size+'px Arial';c.textAlign=align;c.fillText(text,x,y);
  }
  const shade=c.createLinearGradient(0,0,70,240);
  shade.addColorStop(0,'#1b2c36');shade.addColorStop(.58,'#0c151e');shade.addColorStop(1,'#060c12');
  fill(0,0,544,224,shade);
  label('SLIP ANGLE',111,35,20,muted,'center');
  const cx=111,cy=143;
  for(let i=-10;i<=10;i++){
    const a=i*.117;
    c.save();c.translate(cx,cy);c.rotate(a);
    fill(-1.6,-87,3.2,i%5===0?14:7,Math.abs(i)>=8?'#fe7050':'#acc1ce');
    c.restore();
  }
  c.save();c.translate(cx,cy);c.rotate(T.MathUtils.clamp(angle/30,-1,1)*1.17);
  fill(-3,-88,6,23,amber);c.restore();
  label(Math.round(Math.abs(angle))+'°',cx,cy+9,58,white,'center');
  label(sample.handbrake>.1?'E-BRAKE':Math.abs(angle)>6?'DRIFT':'GRIP',cx,201,22,sample.handbrake>.1?'#ff8258':amber,'center');
  fill(220,20,2,184,faint);
  const rows=[['GAS',unit(sample.throttle),'#78dcd4'],['BRAKE',Math.max(unit(sample.brake),unit(sample.handbrake)),'#ff7758']];
  for(let i=0;i<2;i++){
    const [name,v,col]=rows[i],y=35+i*64;
    label(name,246,y,20,muted);label(Math.round(100*v)+'%',520,y,22,white,'right');
    for(let j=0;j<25;j++)fill(246+j*11,y+10,9,16,j<v*25?col:faint);
  }
  fill(245,145,274,2,faint);
  label(readout.kmh+' km/h',245,195,35,white);label('G '+readout.gear,520,195,35,amber,'right');
}

export function fitCabinDetail(instance,pack){
  const pivot=instance.getObjectByName('coastlineSteeringPivot');
  const tilt=instance.getObjectByName('coastlineSteeringTilt');
  if(!pivot||!tilt||typeof document==='undefined')return null;
  const {spec}=pack.userData.instrumentState;
  const body=new Hardware(),lights=new Hardware(),items=[];
  const steel=0xa7b2be,black=0x171c24,accent=spec.accent;
  const x=.354,y=-.300,z=-.610;
  // Layered display surround with a recessed black seal and a silver lip.
  body.panel(x,y,z-.008,.280,.127,.012,.032,0x242931);
  body.panel(x,y,z-.005,.276,.122,.010,.004,steel);
  body.panel(x,y,z-.002,.273,.119,.009,.003,black);
  for(const side of [-1,1]){
    const sx=x+side*.128;
    for(let j=-1;j<=1;j++){
      body.panel(sx,y+j*.034,z,.011,.029,.003,.003,0x414957);
      lights.box(sx,y+j*.034,z+.002,.006,.0015,.001,j===0?accent:0x7e8a98);
    }
  }
  // Vent rings echo the manufacturer's instrument colour. Retain the
  // stock air vanes and their original radial geometry.
  for(const [vx,vy,r] of [[-.367,-.206,.038],[.328,-.194,.042],[.455,-.194,.042]]){
    body.ring(vx,vy,-.696,r,.0019,steel);
    lights.ring(vx,vy,-.694,r-.003,.00074,accent);
    body.box(vx,vy,-.695,.004,.020,.004,0xc7cfd6);
    lights.box(vx,vy,-.692,.002,.006,.001,accent);
  }
  for(const [a,b] of [[-.52,-.187],[.185,.209],[.494,.967]]){
    const mid=(a+b)/2,span=b-a;
    body.box(mid,-.282,-.612,span,.025,.01,0x222b36);
    body.box(mid,-.293,-.606,span,.002,.002,steel);
    lights.box(mid,-.274,-.606,span,.0018,.002,accent);
    const n=Math.floor(span/.005);
    for(let i=1;i<n;i++)body.box(a+i*.005,-.284,-.606,.0015,.012,.001,0x58606c,-.33);
  }
  // Shift light recess above wheel, just under the primary cluster.
  body.panel(0,-.234,-.779,.185,.019,.005,.028,black);
  for(let i=-6;i<=6;i++)body.box(i*.013,-.234,-.776,.010,.005,.002,0x303434);
  items.push(body.bake(instance,'Console and turbine trim'),lights.bake(instance,'Cabin fibre optics',true));
  tilt.position.y+=.014;
  items.push(wheelTrim(pivot,accent));
  const lamps=new T.InstancedMesh(new T.BoxGeometry(.0095,.004,.0015),new T.MeshBasicMaterial({toneMapped:false}),13);
  const pose=new T.Matrix4();
  for(let i=0;i<13;i++){
    lamps.setMatrixAt(i,pose.makeTranslation((i-6)*.013,-.234,-.774));
    lamps.setColorAt(i,new T.Color(i<6?'#67dfca':i<10?'#ffc563':'#ff5234'));
  }
  lamps.name='Shift LEDs';lamps.frustumCulled=false;instance.add(lamps);items.push(lamps);
  const canvas=document.createElement('canvas');canvas.width=544;canvas.height=224;
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=false;map.minFilter=T.LinearFilter;
  const lcd=new T.Mesh(new T.PlaneGeometry(.238,.098),new T.MeshBasicMaterial({map,toneMapped:false,fog:false}));
  lcd.name='Cabin telemetry';lcd.position.set(x,y,z);
  instance.add(lcd);items.push(lcd);
  let elapsed=1,last='',lastReading=null;
  return {
    update(sample,reading){
      const dim=1-.25*unit(sample.atmosphereNight);
      lamps.count=Math.round(unit((reading.rpm/spec.red-.50)*2.1)*13);
      lcd.material.color.setScalar(dim);
      elapsed+=Math.max(0,sample.dt??0);
      if(elapsed<1/15&&!sample.forceDisplay&&reading===lastReading)return;
      lastReading=reading;
      const stamp=[reading.kmh,reading.gear,Math.round((sample.slipAngle||0)*180/Math.PI),Math.round(unit(sample.throttle)*100),Math.round(unit(sample.brake)*100),Math.round(unit(sample.handbrake)*100)].join('/');
      if(stamp!==last){
        telemetry(canvas,spec,reading,sample);map.needsUpdate=true;last=stamp;
      }
      elapsed=0;
    },
    dispose(){
      map.dispose();
      for(const mesh of items){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();mesh.dispose?.();}
    }
  };
}
