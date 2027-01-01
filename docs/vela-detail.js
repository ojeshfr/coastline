import * as T from './vendor/three.module.js';

// Vela V10 coordinates, in metres before body suspension and garage scale.
// Bake the trim into a single opaque mesh. The stop lamps share a second
// batch so their brightness changes without touching shared GLB materials.
class Trim {
  p=[]; c=[];
  quad(a,b,c,d,color) {
    const rgb = new T.Color(color);
    for(const v of [a,b,d,b,c,d]){
      this.p.push(...v);
      this.c.push(rgb.r,rgb.g,rgb.b);
    }
  }
  strip(x0,x1,path,color,segments=12) {
    let a=path(x0);
    for(let k=1;k<=segments;k++){
      const b=path(x0+(x1-x0)*k/segments);
      this.quad(a[0],a[1],b[1],b[0],color);
      a=b;
    }
  }
  mesh(material,name){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));
    g.computeVertexNormals();
    const mesh=new T.Mesh(g,material);
    mesh.name=name;
    return mesh;
  }
}

function registration(){
  const canvas=document.createElement('canvas');
  canvas.width=768;canvas.height=216;
  const c=canvas.getContext('2d');
  c.fillStyle='#11151c';c.fillRect(0,0,768,216);
  c.strokeStyle='#778494';c.lineWidth=6;c.strokeRect(5,5,758,206);
  const grad=c.createLinearGradient(0,10,0,216);
  grad.addColorStop(0,'#ffffff');grad.addColorStop(.62,'#b5c6d6');grad.addColorStop(1,'#748599');
  c.fillStyle=grad;c.fillRect(15,14,738,188);
  c.fillStyle='#154067';c.fillRect(15,14,85,188);
  c.fillStyle='#e5f4ff';c.textAlign='center';c.font='bold 38px Arial';c.fillText('CL',57,174);
  c.strokeStyle='#ffcc58';c.lineWidth=9;
  for(let i=0;i<3;i++){
    c.beginPath();c.moveTo(30,92-i*16);c.lineTo(57,71-i*16);c.lineTo(84,92-i*16);c.stroke();
  }
  c.fillStyle='#111b27';c.font='bold 152px Consolas, monospace';c.fillText('CL-01',421,177);
  c.font='bold 27px Arial';c.fillText('C O A S T L I N E',421,48);
  for(const x of [134,711])for(const y of [41,174]){
    c.beginPath();c.arc(x,y,10,0,2*Math.PI);c.fill();
    c.fillStyle='#9ba5af';c.fillRect(x-5,y-4,10,5);c.fillStyle='#111b27';
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const plate=new T.Mesh(new T.BoxGeometry(.429,.123,.014),new T.MeshStandardMaterial({
    map,roughness:.33,metalness:.16,emissiveMap:map,emissive:0xf0f6ff,emissiveIntensity:.42
  }));
  plate.name='Backlit enamel CL-01';plate.position.set(0,.48,-2.309);
  return plate;
}

// A single instanced draw builds expanding jets from overlapping volume
// slices. Each cross section moves along the local exhaust axis in metres.
// The last slice per pipe supplies soft scattered light around the outlet.
export function fitAfterfire(host,quad=false){
  const plane=new T.PlaneGeometry(),g=new T.InstancedBufferGeometry();
  g.setIndex(plane.index);
  g.setAttribute('position',plane.attributes.position);
  const outlets=[];
  // Vela faces +Z. Both 992 bodies use -Z with the same factory centres.
  for(const s of [-1,1]){
    if(quad)outlets.push([s*.352,.315,2.276,.039],[s*.471,.315,2.258,.039]);
    else outlets.push([s*.45,.3,-2.347,.052]);
  }
  const source=[],slice=[];
  outlets.forEach((p,i)=>{
    for(let n=0;n<=22;n++){
      source.push(...p);
      slice.push(n/21,i);
    }
  });
  g.setAttribute('nozzle',new T.InstancedBufferAttribute(new Float32Array(source),4));
  g.setAttribute('slice',new T.InstancedBufferAttribute(new Float32Array(slice),2));
  g.instanceCount=slice.length/2;
  const power={value:0},clock={value:0};
  const mat=new T.ShaderMaterial({
    uniforms:{power,clock},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec4 nozzle;
      attribute vec2 slice;
      uniform float power,clock;
      varying vec2 p;
      varying vec3 light;
      varying float density;
      void main(){
        p=position.xy*2.;
        float t=slice.x,seed=slice.y*25.81;
        float phase=clock*87.+seed;
        float flicker=.92+.08*sin(phase*.73);
        vec3 center=nozzle.xyz;
        float r=nozzle.w;
        float side=sign(center.z);
        if(t>1.){
          center.z+=side*.075;
          r*=5.1;
          light=vec3(.60,.15,.055);
          density=.39*power;
        }else{
          float swell=sin(t*3.14159);
          float travel=t*r*(8.7+4.6*power)*flicker*(.31+.69*sqrt(power));
          center.z+=side*travel;
          center.y+=.045*t*t*power;
          vec2 turbulence=vec2(sin(phase-t*10.),cos(phase*1.17-t*9.))
                         +.6*vec2(sin(phase*.77-t*24.),cos(phase*.63-t*19.));
          center.xy+=turbulence*(.005+.024*t)*t;
          r*=max(.16,(1.-t*t)*(.96+.62*swell+.18*turbulence.y));
          r*=.68+.32*power;
          vec3 blue=vec3(.105,.38,1.7);
          vec3 hot=vec3(2.05,.99,.23);
          vec3 ember=vec3(1.53,.152,.012);
          light=mix(blue,hot,smoothstep(.16,.39,t));
          light=mix(light,ember,smoothstep(.33,.82,t));
          density=.43*power*(1.-smoothstep(.68,1.03,t))*flicker;
        }
        vec4 eye=modelViewMatrix*vec4(center,1.);
        eye.xy+=p*r;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 p;
      varying vec3 light;
      varying float density;
      void main(){
        float r2=dot(p,p);
        float glow=(.73*exp(-r2*3.3)+.32*exp(-r2*11.))*(1.-smoothstep(.66,1.,r2));
        gl_FragColor=vec4(light,density*glow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const m=new T.Mesh(g,mat);m.name='Exhaust afterfire';
  m.frustumCulled=false;m.visible=false;m.renderOrder=4;
  host.add(m);
  return {
    update(strength,dt){
      power.value=Number.isFinite(strength)?T.MathUtils.clamp(strength,0,1):0;
      m.visible=power.value>.005;
      clock.value=(clock.value+dt)%120;
    },
    dispose(){m.removeFromParent();g.dispose();mat.dispose();}
  };
}

// Two short plumes entrain cold air at idle. They fade as the car leaves
// the plume, so no smoke is carried along behind the car at driving speed.
function condensate(){
  const q=new T.PlaneGeometry(),g=new T.InstancedBufferGeometry();
  g.setAttribute('position',q.attributes.position);g.setIndex(q.index);
  g.instanceCount=28;
  const mat=new T.ShaderMaterial({
    uniforms:{clock:{value:0},density:{value:0},speed:{value:0}},
    depthWrite:false,transparent:true,
    vertexShader:`uniform float clock,density,speed;
      varying vec2 uvP;varying float opacity;
      void main(){
        float i=float(gl_InstanceID),side=mod(i,2.)*2.-1.;
        float t=fract(i/28.+clock*1.14);
        float phase=i*34.74+clock*1.85;
        vec3 p=vec3(side*.45+t*(sin(phase)*.085+.095*t),
           .30+.16*t*t+.046*cos(phase)*t,-2.346-t*(.68+speed*.037));
        vec4 eye=modelViewMatrix*vec4(p,1.);
        uvP=position.xy*2.;
        eye.xy+=position.xy*(.087+.49*t);
        opacity=density*.073*smoothstep(0.,.21,t)*(1.-smoothstep(.25,1.,t));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`varying vec2 uvP; varying float opacity;
      void main(){
        float alpha=opacity*(1.-smoothstep(.08,1.,length(uvP)));
        gl_FragColor=vec4(.55,.51,.54,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const m=new T.Mesh(g,mat);m.frustumCulled=false;m.visible=false;
  m.name='Cold exhaust vapor';
  return m;
}

// The rear calipers sit on the fixed hubs, while the rim flange, polished
// spoke edges and recessed hex fasteners rotate with the original wheels.
function rearHardware(body,wheels,material){
  const mounted=[],calipers=new Trim();
  for(const w of wheels){
    if(w.front)continue;
    const s=Math.sign(w.node.position.x),rim=new Trim();
    const point=(a,r,x)=>[x*s,r*Math.sin(a),r*Math.cos(a)];
    for(const [ri,ro,xi,xo,tint] of [
      [.236,.245,.156,.151,0xe9e8e1],[.228,.236,.151,.156,0x555e68],
      [.251,.261,.150,.153,0x242830],[.302,.306,.151,.151,0x35383c],
      [.024,.044,.157,.154,0x76838c],[0,.024,.158,.158,0x161b21]
    ])rim.strip(0,Math.PI*2,a=>[point(a,ri,xi),point(a,ro,xo)],tint,48);
    for(let i=0;i<5;i++){
      const phi=i*Math.PI*.4;
      const bolt=(angle,r,x)=>[s*x,.034*Math.sin(phi)+r*Math.sin(angle),.034*Math.cos(phi)+r*Math.cos(angle)];
      rim.strip(0,Math.PI*2,a=>[bolt(a,.007,.161),bolt(a,.004,.158)],0xd4d9e3,6);
      rim.strip(0,Math.PI*2,a=>[bolt(a,.004,.158),bolt(a,0,.158)],0x13161b,6);
    }
    const mesh=rim.mesh(material,'Rear forged rim detailing');
    w.node.add(mesh);mounted.push(mesh);
    const axle=(a,r,x)=>point(a,r,x).map((v,k)=>v+w.node.position.getComponent(k));
    for(const [ri,ro,xi,xo,c] of [[.122,.20,.119,.119,0xcf2c11],[.20,.210,.119,.11,0xff4e1f],[.210,.210,.11,.072,0x791702]]){
      calipers.strip(-.44,.36,a=>[axle(a,ri,xi),axle(a,ro,xo)],c,10);
    }
  }
  const brakes=calipers.mesh(material,'Rear calipers');
  body.group.parent.add(brakes);mounted.push(brakes);
  return mounted;
}

// Paired first-order hydraulic stages give a smooth, bounded response even
// to a one-frame tap. All distances are metres and the hinge rotates in radians.
export class ActiveAero {
  constructor(){this.reset();}
  reset(){this.valve=0;this.lift=0;this.angle=0;this.servo=0;}
  step(speed,brake,dt,enabled=true){
    if(!enabled||speed<1){this.reset();return;}
    const t=Math.max(0,Math.min(.25,dt));
    const flow=T.MathUtils.smoothstep(speed,14,34);
    const airBrake=brake?T.MathUtils.smoothstep(speed,9,23):0;
    const target=.135*Math.max(flow,airBrake);
    const pitch=.069*flow+.35*airBrake;
    const travel=t*(target>this.lift?10:6.4),flap=t*(brake?17:10);
    const k=Math.exp(-travel),m=Math.exp(-flap);
    this.lift=target+((this.lift-target)+(this.valve-target)*travel)*k;
    this.valve=target+(this.valve-target)*k;
    this.angle=pitch+((this.angle-pitch)+(this.servo-pitch)*flap)*m;
    this.servo=pitch+(this.servo-pitch)*m;
  }
}

export function fitVela(body,wheels=[]){
  const trim=new Trim(), led=new Trim(), stop=new Trim(), kit=new T.Group();
  kit.name='Vela R • alpine package';
  kit.position.copy(body.group.position).multiplyScalar(-1);
  body.group.add(kit);
  const foil=new Trim(),risers=new Trim(),aero=new ActiveAero();
  const carbon=0x262d39, alloy=0xb9c7db, shadow=0x10131d;
  // Swept two-surface ducktail, rolled edge and end caps.
  const blade=(x,t)=>[x,.862+.043*x*x+.034*t,-2.018-.183*t+.184*x*x];
  foil.strip(-.867,.867,x=>[blade(x,0),blade(x,1)],carbon,36);
  foil.strip(-.867,.867,x=>[blade(x,1),[x,blade(x,1)[1]-.024,blade(x,1)[2]+.004]],shadow,36);
  foil.strip(-.867,.867,x=>[blade(x,.95),blade(x,1.01)],0x8994a3,36);
  const zBack=x=>-2.298+.133*x*x+.058*x**4;
  const bar=(batch,a,b,y,h,z,col,steps)=>batch.strip(a,b,x=>[[x,y(x),z(x)],[x,y(x)+h,z(x)]],col,steps);
  // Rounded swept return on the underside. A thin, recessed centre brake
  // strip follows the wing curvature so lamp alignment survives body roll.
  const lower=(x,t)=>{const [u,y,z]=blade(x,t);return [u,y-.008-.016*t,z+.004*t];};
  foil.strip(-.867,.867,x=>[lower(x,0),lower(x,1)],carbon,36);
  foil.strip(-.867,.867,x=>[blade(x,0),lower(x,0)],shadow,36);
  bar(stop,-.281,.281,x=>blade(x,1)[1]-.019,.012,x=>blade(x,1)[2]-.002,0xff1912,16);
  for(const s of [-1,1]){
    // Alternating satin and gloss bands, inset fasteners and a clean
    // trailing edge remain attached to the moving wing.
    const end=.867*s;
    const mark=(x,t,h)=>{const p=blade(s*x,t);p[1]+=h;return p;};
    for(const x of [.735,.767,.799]){
      foil.quad(mark(x,0,.002),mark(x+.021,0,.002),mark(x-.026,.95,.002),mark(x-.047,.95,.002),0xe6a32d);
    }
    foil.strip(.30,.84,x=>[mark(x,1.027,-.006),mark(x,1.027,-.014)],0x8795a7,18);
    for(const x of [.448,.502]){
      const hub=(a,r)=>[s*x+r*Math.cos(a),.891+r*Math.sin(a),-2.13];
      foil.strip(0,Math.PI*2,a=>[hub(a,.019),hub(a,.011)],alloy,12);
      foil.strip(0,Math.PI*2,a=>[hub(a,.010),hub(a,0)],shadow,6);
    }
    foil.quad(blade(end,0),blade(end,1),lower(end,1),lower(end,0),carbon);
    const cap=(t,h)=>{const [x,y,z]=blade(end,t);return [x+t*.026*s,y+h,z];};
    foil.quad(cap(0,-.016),cap(0,.004),cap(.97,.04),cap(1.08,-.045),carbon);
    foil.quad(cap(0,.004),cap(.97,.040),cap(.97,.033),cap(0,-.003),alloy);
    // Dark carbon air outlets and a pair of retroreflectors in the outer
    // haunches wrap onto the rear quarter panels.
    const flank=(y,t,inset=0)=>{
      const x=.718+.16*t+(y-.40)*.14;
      return [x*s,y,-2.234+.063*t+.06*t*t-inset];
    };
    for(let k=0;k<5;k++){
      const t=k/5,u=(k+1)/5;
      trim.quad(flank(.265,t),flank(.56,t),flank(.56,u),flank(.265,u),shadow);
      trim.quad(flank(.55,t,.004),flank(.565,t,.004),flank(.565,u,.004),flank(.55,u,.004),0x952328);
    }
    for(let k=0;k<4;k++){
      const y=.31+.059*k;
      trim.strip(.04,.96,t=>[flank(y,t,.008),flank(y+.021,t,.018)],carbon,6);
      trim.strip(.04,.96,t=>[flank(y+.021,t,.018),flank(y+.026,t,.018)],0x727d88,6);
    }
    // Fixed guide, telescoping piston and two-tone sleeve under each
    // hinge. Stroke remains inside the guide at full deployment.
    const shaft=(a,r,y)=>[s*.475+r*Math.cos(a),y,-2.086+r*Math.sin(a)];
    for(const [lo,hi,r,c] of [[.752,.844,.042,carbon],[.841,.852,.044,alloy],[.852,.857,.04,shadow]])
      trim.strip(0,Math.PI*2,a=>[shaft(a,r,lo),shaft(a,r,hi)],c,14);
    for(const [lo,hi,r,c] of [[.694,.878,.021,alloy],[.864,.882,.028,shadow],[.878,.895,.034,carbon]])
      risers.strip(0,Math.PI*2,a=>[shaft(a,r,lo),shaft(a,r,hi)],c,14);
    for(const x of [.444,.506]){
      const u=x*s;
      foil.quad([u,.865,-2.055],[u,.867,-2.127],[u,.892,-2.154],[u,.890,-2.024],alloy);
    }
    for(let j=0;j<6;j++){
      const z=-1.46-j*.093;
      const louvers=x=>.803+.045*x*x-j*.0015;
      trim.strip(.18*s,.565*s,x=>[[x,louvers(x),z+.038],[x,louvers(x)+.012,z-.013]],carbon);
      bar(trim,.18*s,.565*s,x=>louvers(x)+.007,.005,()=>z-.013,0x6e7984);
    }
    // Soot-black cores surrounded by three concentric machined lips.
    const tip=(a,r,z)=>[s*(.45+Math.cos(a)*r),.300+Math.sin(a)*r*.81,z+Math.cos(a)*.009];
    for(const [r0,z0,r1,z1,col] of [
      [.082,-2.238,.085,-2.334,0x798591],[.085,-2.334,.079,-2.342,0xe8eeff],
      [.079,-2.342,.068,-2.342,0x9baac2],[.068,-2.342,.064,-2.338,alloy],
      [.064,-2.338,.061,-2.289,0x393947],[.061,-2.289,0,-2.289,0x08090b]
    ])trim.strip(0,Math.PI*2,a=>[tip(a,r0,z0),tip(a,r1,z1)],col,36);
    // The diffuser follows the rear overhang and frames each exhaust.
    // Continuous curved lip, turned-up edges, and real kick-up fins.
    const apron=x=>-2.35+.188*x*x+.079*x**4;
    const lip=x=>.119+.076*x*x+.185*x**8;
    trim.strip(0,.842*s,x=>[[x,lip(x),apron(x)],[x,lip(x)+.044,apron(x)+.016]],carbon,28);
    trim.strip(0,.842*s,x=>[[x,lip(x)+.041,apron(x)+.013],[x,lip(x)+.048,apron(x)+.017]],0x818993,28);
    trim.strip(0,.842*s,x=>[[x,lip(x)+.044,apron(x)+.016],[x,lip(x)+.155,apron(x)+.119]],0x252a31,28);
    trim.strip(.645*s,.84*s,x=>[[x,lip(x)+.046,apron(x)+.017],[x,.27+.76*(Math.abs(x)-.645),apron(x)+.042]],carbon,10);
    trim.strip(0,Math.PI*2,a=>[tip(a,.091,-2.312),tip(a,.115,-2.289)],0x262c36,32);
    for(const x of [.115,.252,.585]){
      const a=x*s,z=apron(x)-.019;
      trim.quad([a,.121,z],[a,.253,z+.047],[a,.254,z+.16],[a,.122,z+.23],carbon);
      trim.quad([a,.121,z],[a,.253,z+.047],[a+.014*s,.253,z+.047],[a+.014*s,.121,z],0x657382);
    }
    // Microperforated grille follows the bumper. Cell centres are open.
    const grill=x=>zBack(x)-.009;
    for(let j=0;j<5;j++)for(let i=0;i<14;i++){
      const x=.232+.033*i+.0165*(j%2),y=.421+.028*j;
      const v=(k,r)=>{const a=(k+.5)*Math.PI/3,u=(x+Math.cos(a)*r)*s;return [u,y+Math.sin(a)*r,grill(u)]};
      for(let k=0;k<6;k++)trim.quad(v(k,.019),v(k+1,.019),v(k+1,.015),v(k,.015),k>2?0x3e4755:0x677382);
    }
    const belt=x=>.644+.055*x*x;
    // Smoke lens housings enclose a continuous light pipe and sequential
    // facets. The two layers sit proud of the original red lens geometry.
    bar(trim,.17*s,.804*s,x=>belt(x)-.046,.093,x=>zBack(x)-.014,shadow,28);
    bar(led,.183*s,.784*s,x=>belt(x)+.019,.010,x=>zBack(x)-.019,0xff2933,28);
    for(let i=0;i<16;i++){
      const u=(.208+i*.035)*s;
      const v=(x,h)=>[x,belt(x)+h,zBack(x)-.02];
      led.quad(v(u,-.026),v(u+.022*s,-.026),v(u+.037*s,.005),v(u+.015*s,.005),0xf41114);
    }
    bar(trim,.18*s,.79*s,x=>belt(x)-.04,.004,x=>zBack(x)-.019,0x9494a2,22);
  }
  // Recessed rear fog lens centered under the number plate.
  bar(trim,-.088,.088,()=>.228,.071,()=>-2.327,shadow);
  for(let i=-3;i<=3;i++)bar(trim,i*.021-.007,i*.021+.007,()=>.241,.041,()=>-2.33,0xa31c14,1);
  bar(trim,-.21,.21,()=>.593,.103,x=>zBack(x)-.013,shadow);
  // Inlaid chrome V monogram.
  for(const s of [-1,1]){
    trim.quad([0,.608,-2.317],[.086*s,.667,-2.317],[.046*s,.667,-2.317],[0,.630,-2.317],0xffffff);
    bar(led,s*.053,s*.199,()=>.665,.008,x=>zBack(x)-.019,0xff2933);
  }
  const metal=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,metalness:.66,roughness:.31});
  // Cool environmental fill remains visible under the rear overhang.
  metal.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vBraid;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      vBraid=transformed;
      #include <project_vertex>
    `);
    shader.fragmentShader='varying vec3 vBraid;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 diagonal=vec2(vBraid.x+vBraid.y-vBraid.z,vBraid.x-vBraid.y+vBraid.z)*103.;
      float seen=1.-smoothstep(.42,1.25,max(length(dFdx(diagonal)),length(dFdy(diagonal))));
      float twill=sin(diagonal.x*3.14159)*sin(diagonal.y*3.14159);
      float mask=1.-smoothstep(.045,.105,max(diffuseColor.b,diffuseColor.r));
      outgoingLight+=diffuseColor.rgb*(.113+.365*abs(normal.y));
      outgoingLight+=mask*vec3(.013,.017,.025)*(.43+.57*abs(normal.y))*(1.+.72*twill*seen);
      #include <opaque_fragment>
    `);
  };
  const lamps=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.18,emissive:0xffffff});
  lamps.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>','totalEmissiveRadiance*=vColor.rgb;');
  };
  const hardware=rearHardware(body,wheels,metal);
  const stopMat=new T.MeshStandardMaterial({side:T.DoubleSide,color:0x6c1210,roughness:.24,emissive:0xff1309});
  const highStop=stop.mesh(stopMat,'Centre brake ribbon');
  const wing=foil.mesh(metal,'Vela active rear wing');
  const rods=risers.mesh(metal,'Hydraulic lift rods');
  for(const part of [wing,highStop]){
    part.geometry.translate(0,-.885,2.086);
    part.position.set(0,.885,-2.086);
  }
  kit.add(wing,highStop,rods);
  const plate=registration(),mist=condensate();
  const fire=fitAfterfire(kit);
  kit.add(mist);
  kit.add(trim.mesh(metal,'Machined trim'),led.mesh(lamps,'Faceted LED optics'),plate);
  return {
    update(brake,speed,dt,cold,afterfire,motion){
      aero.step(speed,brake,dt,motion);
      wing.position.y=highStop.position.y=.885+aero.lift;
      wing.rotation.x=highStop.rotation.x=aero.angle;
      rods.position.y=aero.lift;
      fire.update(afterfire,dt);
      lamps.emissiveIntensity=brake?6.5:1.55;
      stopMat.emissiveIntensity=brake?7.5:.022;
      const u=mist.material.uniforms;
      u.clock.value=(u.clock.value+dt)%100;
      u.density.value=cold*(1-T.MathUtils.smoothstep(Math.abs(speed),1,10));
      u.speed.value=Math.abs(speed);
      mist.visible=u.density.value>.01;
    },
    dispose(){
      fire.dispose();
      plate.material.map.dispose();
      for(const m of hardware){m.removeFromParent();m.geometry.dispose();}
      const materials=new Set();
      for(const m of kit.children){m.geometry.dispose();materials.add(m.material);}
      for(const m of materials)m.dispose();
    }
  };
}
