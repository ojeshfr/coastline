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

export function fitVela(body){
  const trim=new Trim(), led=new Trim(), kit=new T.Group();
  kit.name='Vela R • alpine package';
  kit.position.copy(body.group.position).multiplyScalar(-1);
  body.group.add(kit);
  const carbon=0x262d39, alloy=0xb9c7db, shadow=0x10131d;
  // Swept two-surface ducktail, rolled edge and end caps.
  const blade=(x,t)=>[x,.847+.039*x*x+.024*t,-2.018-.183*t+.184*x*x];
  trim.strip(-.867,.867,x=>[blade(x,0),blade(x,1)],carbon,36);
  trim.strip(-.867,.867,x=>[blade(x,1),[x,blade(x,1)[1]-.024,blade(x,1)[2]+.004]],shadow,36);
  trim.strip(-.867,.867,x=>[blade(x,.95),blade(x,1.01)],0x8994a3,36);
  const zBack=x=>-2.298+.133*x*x+.058*x**4;
  const bar=(batch,a,b,y,h,z,col,steps)=>batch.strip(a,b,x=>[[x,y(x),z(x)],[x,y(x)+h,z(x)]],col,steps);
  for(const s of [-1,1]){
    for(const x of [.46,.49]){
      const [u,v,w]=blade(x*s,.74);
      trim.quad([u,.763,-2.062],[u,.761,-1.95],[u,v-.009,w+.063],[u,v,w],carbon);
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
    for(const x of [.115,.252,.585]){
      const a=x*s,z=-2.326+.16*x*x;
      trim.quad([a,.093,z],[a,.202,z+.037],[a,.203,z+.16],[a,.111,z+.23],carbon);
      trim.quad([a,.093,z],[a,.202,z+.037],[a+.014*s,.202,z+.037],[a+.014*s,.093,z],0x6b7686);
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
  trim.strip(-.653,.653,x=>[[x,.135,-2.318+.167*x*x],[x,.153,-2.315+.167*x*x]],carbon,22);
  bar(trim,-.21,.21,()=>.593,.103,x=>zBack(x)-.013,shadow);
  // Inlaid chrome V monogram.
  for(const s of [-1,1]){
    trim.quad([0,.608,-2.317],[.086*s,.667,-2.317],[.046*s,.667,-2.317],[0,.630,-2.317],0xffffff);
    bar(led,s*.053,s*.199,()=>.665,.008,x=>zBack(x)-.019,0xff2933);
  }
  const metal=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,metalness:.66,roughness:.31});
  // Cool environmental fill remains visible under the rear overhang.
  metal.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight+=diffuseColor.rgb*(.095+.33*abs(normal.y));
      #include <opaque_fragment>
    `);
  };
  const lamps=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.18,emissive:0xffffff});
  lamps.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>','totalEmissiveRadiance*=vColor.rgb;');
  };
  const plate=registration(),mist=condensate();
  kit.add(mist);
  kit.add(trim.mesh(metal,'Machined trim'),led.mesh(lamps,'Faceted LED optics'),plate);
  return {
    update(brake,speed,dt,cold){
      lamps.emissiveIntensity=brake?6.5:1.55;
      const u=mist.material.uniforms;
      u.clock.value=(u.clock.value+dt)%100;
      u.density.value=cold*(1-T.MathUtils.smoothstep(Math.abs(speed),1,10));
      u.speed.value=Math.abs(speed);
      mist.visible=u.density.value>.01;
    },
    dispose(){plate.material.map.dispose();for(const m of kit.children){m.geometry.dispose();m.material.dispose();}}
  };
}
