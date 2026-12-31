import * as T from './vendor/three.module.js';
import {roadX,roadY} from './road.js';
import {ground} from './offroad-surface.js';

// The illuminated approach stops before the rock gallery. Shells are
// batched by material. The nearest fitting also lights moving objects.
const START=-14, STEP=44, COUNT=13;
const site=i=>START-i*STEP;
export const roadPoolsGLSL=`
  float lampZ=-14.-44.*clamp(floor((-wetZ-14.)/44.+.5),0.,12.);
  float nightPool=1.-smoothstep(-.15,.04,uRoadSunDir.y);
  float glaze=clamp(.86*wetFilm+wetPuddle+.78*snowSlushWet,0.,1.)*(1.-.82*snowPackMatte);
  float footprint=max(fwidth(wetOffset),fwidth(wetZ));
  // Project the virtual lamp through the graded road, independently of
  // the diffuse light pool. On a grazing view the reflected image can
  // fall several pole spacings in front of its source.
  if(uPassLamps>.5&&nightPool>.001&&glaze>.002&&wetZ>-560.&&wetZ<50.){
    float eyeY=clamp(cameraPosition.y-7.5*(1.-cos(cameraPosition.z/240.))-2.*(1.-cos(cameraPosition.z/160.)),.58,10.);
    float scale=eyeY/(6.255+eyeY);
    vec2 viewLine=vWetWorld.xz-cameraPosition.xz;
    float virtualZ=cameraPosition.z+viewLine.y/scale;
    float firstIndex=floor((-virtualZ-14.)/44.);
    float textureFade=1.-smoothstep(.04,.32,footprint);
    float grain=mix(.5,roadWetNoise(vec2(wetOffset*4.,wetZ*15.)),textureFade);
    float ripple=roadWetNoise(vec2(wetOffset*1.4,wetZ*4.));
    float broken=mix(.21,1.56,smoothstep(.2,.78,.64*grain+.36*ripple));
    float brdf=0.;
    for(int j=0;j<2;j++){
      float index=firstIndex+float(j);
      if(index<0.||index>12.)continue;
      float zLamp=-14.-44.*index;
      float xLamp=25.*sin(zLamp/158.)+10.*sin(zLamp/73.)+65.*sin(zLamp/530.)+6.52;
      vec2 span=vec2(xLamp,zLamp)-cameraPosition.xz;
      float distanceToLight=max(.001,length(span));
      vec2 axis=span/distanceToLight;
      vec2 gap=viewLine-span*scale;
      float along=dot(gap,axis);
      float across=dot(gap,vec2(-axis.y,axis.x))+.11*(grain-.5)+.19*(ripple-.5);
      float breadth=(.125+.24*scale+distanceToLight*.0015)*mix(1.,.75,wetPuddle);
      vec2 lobe=vec2(across/breadth,along/(scale*min(14.,4.+distanceToLight*.11)));
      float area=dot(lobe,lobe);
      float fade=smoothstep(5.,14.,distanceToLight)*(1.-smoothstep(104.,188.,distanceToLight));
      fade*=1.-smoothstep(24.,44.,abs(virtualZ-zLamp));
      brdf+=fade*(.19*exp(-.22*area)+.90*exp(-1.6*area));
    }
    outgoingLight+=vec3(1.,.48,.145)*nightPool*glaze*brdf*broken;
  }
  if(uPassLamps>.5&&nightPool>.001&&abs(wetZ-lampZ)<21.){
    float xSite=25.*sin(lampZ/158.)+10.*sin(lampZ/73.)+65.*sin(lampZ/530.)+6.52;
    vec2 delta=vWetWorld.xz-vec2(xSite,lampZ);
    // Road optics throw most light into the traffic lanes.
    vec2 throwDir=(delta+vec2(1.58,0.))*vec2(.132,.075);
    float r2=dot(throwDir,throwDir);
    float beam=exp(-1.36*r2)*(1.-smoothstep(1.7,2.47,r2));
    vec3 amber=vec3(1.,.478,.153);
    outgoingLight+=diffuseColor.rgb*amber*nightPool*beam*(1.60-.44*snowPackMatte);
    vec3 eye=normalize(cameraPosition-vWetWorld);
    vec3 reflected=reflect(-eye,normalize(vec3(0.,1.,-(.03125*sin(wetZ/240.)+.0125*sin(wetZ/160.)))));
    vec3 L=normalize(vec3(-delta.x,6.3,-delta.y));
    // Wet aggregate scatters the reflected lamp over a narrow streak.
    // Let patchy meltwater break the streak and hide it on matte powder.
    float alignment=clamp(dot(reflected,L),0.,1.);
    float glint=pow(alignment,43.);
    float fleck=clamp(.81+14.*snowReliefHeight+.16*dot(normal,vec3(.45,.62,.42)),.62,1.3);
    float shine=glint*.038+glaze*(glint*.48+1.8*pow(alignment,152.))*fleck;
    outgoingLight+=amber*shine*nightPool*sqrt(beam);
  }
  // Raised road studs along the double line. Fade before they alias.
  float studGap=abs(mod(wetZ+4.,8.)-4.);
  vec2 studOffset=vec2(wetOffset,studGap);
  float stud=(1.-smoothstep(.039,.069+footprint*.6,length(studOffset)))*(1.-smoothstep(.09,.55,footprint));
  outgoingLight=mix(outgoingLight,vec3(1.,.62,.095)*(1.1+nightPool),stud);
`;

export class PassLights {
  constructor(scene){
    const group=this.group=new T.Group();
    group.name='Alpine approach';
    const positions=[],normals=[],colors=[],emit=[],halos=[];
    const push=(geo,x,y,z,tint,angle=0)=>{
      geo.rotateZ(angle);geo.translate(x,y,z);
      const p=geo.attributes.position,n=geo.attributes.normal,idx=geo.index;
      const col=new T.Color(tint);
      for(let j=0;j<(idx?.count||p.count);j++){
        const k=idx?idx.getX(j):j;
        positions.push(p.getX(k),p.getY(k),p.getZ(k));colors.push(col.r,col.g,col.b);
        normals.push(n.getX(k),n.getY(k),n.getZ(k));emit.push(tint===0xf3e0b2?1:0);
      }
      geo.dispose();
    };
    const taper=(x,y,z,a,b,h,c,angle)=>push(new T.CylinderGeometry(a,b,h,10),x,y,z,c,angle);
    const box=(x,y,z,w,h,d,c)=>push(new T.BoxGeometry(w,h,d),x,y,z,c);
    const steel=0x7c8993,dark=0x242e3a;
    for(let i=0;i<COUNT;i++){
      const z=site(i),x=roadX(z)+8.86,y=roadY(z);
      const base=Math.min(y+.15,ground(8.86,z,true));
      taper(x,(base+y+5.35)*.5,z,.058,.105,y+5.35-base,steel);
      taper(x,base+.18,z,.154,.18,.46,dark);
      taper(x,base+.028,z,.24,.25,.12,0x505866);
      for(const side of [-1,1]){
        box(x,base+.27,z+.165*side,.12,.16,.018,0x7f8b95);
        box(x,base+.27,z+.178*side,.09,.106,.012,dark);
        box(x,base+1.38,z+.09*side,.12,.37,.031,dark);
        box(x,base+1.38,z+.108*side,.091,.28,.013,0xf4bb58);
      }
      taper(x,base+.48,z,.102,.15,.15,steel);
      for(const v of [.82,1.05,4.78,5.31])taper(x,y+v,z,.11,.11,.067,v>2?dark:0xe8bc5e);
      const arm=(a,b,r,c)=>{
        const dx=b[0]-a[0],dy=b[1]-a[1];
        taper(x+(a[0]+b[0])*.5,y+(a[1]+b[1])*.5,z,r,r,Math.hypot(dx,dy)+.03,c,Math.atan2(-dx,dy));
      };
      const path=[[0,5.34],[-.06,5.78],[-.23,6.08],[-.50,6.31],[-.92,6.43],[-2.32,6.43]];
      for(let n=1;n<path.length;n++)arm(path[n-1],path[n],.052,steel);
      arm([0,4.8],[-1.48,6.42],.027,dark);
      arm([-.16,5.91],[-1.25,6.43],.021,steel);
      taper(x,y+5.32,z,.115,.105,.19,dark);
      taper(x,y+5.4,z,.116,.116,.023,steel);
      box(x-1.77,y+6.41,z,.27,.17,.19,steel);
      box(x-2.34,y+6.38,z,1.10,.14,.42,dark);
      box(x-2.34,y+6.47,z,.93,.054,.35,steel);
      // Die-cast cooling fins and two separate optical cells in each
      // luminaire. Keep both lenses in the same batch as the pole.
      for(let f=0;f<6;f++)box(x-2.62+f*.11,y+6.51,z,.024,.055,.29,dark);
      for(const side of [-1,1]){
        box(x-2.34+.252*side,y+6.298,z,.472,.048,.326,0xf3e0b2);
        box(x-2.34,y+6.31,z+.186*side,1.054,.056,.038,steel);
      }
      halos.push(x-2.34,y+6.255,z);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    g.setAttribute('diode',new T.Float32BufferAttribute(emit,1));
    this.night={value:0};this.mist={value:0};
    const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.39,roughness:.45});
    metal.onBeforeCompile=shader=>{
      shader.uniforms.lampPower=this.night;
      shader.vertexShader='attribute float diode; varying float isLens;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\n isLens=diode;');
      shader.fragmentShader='uniform float lampPower; varying float isLens;\n'+shader.fragmentShader.replace(
        '#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=vec3(5.3,3.0,1.5)*isLens*lampPower;');
    };
    const casing=new T.Mesh(g,metal);
    group.add(casing);
    const glow=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry();
    glow.setIndex(quad.index);glow.setAttribute('position',quad.attributes.position);
    glow.setAttribute('origin',new T.InstancedBufferAttribute(new Float32Array(halos),3));
    glow.instanceCount=COUNT;
    const lamps=new T.Mesh(glow,new T.ShaderMaterial({
      uniforms:{power:this.night,haze:this.mist},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`attribute vec3 origin; varying vec2 p; varying float weight;
        void main(){
          vec4 eye=modelViewMatrix*vec4(origin,1.);
          weight=(1.-smoothstep(135.,320.,-eye.z))*smoothstep(1.,4.,-eye.z);
          p=position.xy*vec2(6.4,8.1)-vec2(0.,1.92);eye.xy+=p;eye.z+=.37;
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader:`uniform float power,haze; varying vec2 p; varying float weight;
        void main(){
          float r=length(p);
          vec2 lampFace=p*vec2(2.8,12.);
          float lens=exp(-dot(lampFace,lampFace));
          float air=exp(-r*1.65)*.17+exp(-r*5.)*.51;
          float spill=smoothstep(.02,.54,-p.y)*exp(-r*1.18-.93*abs(p.x));
          float depth=max(0.,-p.y);
          float radius=.51+.54*depth;
          float cone=(1.-smoothstep(.06,radius,abs(p.x)))*smoothstep(.08,.78,depth);
          cone*=1.-smoothstep(1.1,5.8,depth);
          air+=spill*.11+cone*(.016+.086*haze)/(1.+depth*.47);
          air*=1.-smoothstep(1.1,2.1,p.y);
          float flare=exp(-abs(p.y)*44.-abs(p.x)*1.75)*.24;
          vec3 light=vec3(1.,.426,.115)*(air+flare)+vec3(2.47,1.57,.66)*lens;
          gl_FragColor=vec4(light*weight*power,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }));
    lamps.frustumCulled=false;group.add(lamps);
    this.bounce=new T.PointLight(0xffbf7e,0,16,2);
    group.add(this.bounce);
    scene.add(group);
  }
  present(z,state,high){
    // Keep the light count stable when entering or leaving the approach.
    this.group.visible=high;
    this.night.value=state.night;
    this.mist.value=T.MathUtils.clamp((state.mist||0)+.64*(state.snow||0)+.46*(state.rain||0),0,1);
    const i=Math.round((START-z)/STEP),p=site(i);
    this.bounce.position.set(roadX(p)+6.52,roadY(p)+6.15,p);
    this.bounce.intensity=i<0||i>=COUNT?0:94*state.night*(1-T.MathUtils.smoothstep(Math.abs(z-p),9,21.8));
  }
}
