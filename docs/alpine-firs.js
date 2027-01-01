import * as T from './vendor/three.module.js';
import {roadX,roadY} from './road.js';
import {L,h2,bridgeWeight,scenicWeight} from './offroad-surface.js';

// Spaced groups with gaps for the pass lighting and signs. Place the roots on
// the actual rendered terrain before the tile's construction arrays are freed.
export function planFirs(tile,surface,blocked,rightCut){
 const {id,feature,mobile}=tile,trees=[];
 if(tile.rockfallGallery||tile.stonegate||tile.harbourRockReserve||
    !['','grove','beacon','overlook'].includes(feature)||id===-4)return trees;
 const z0=id*L;
 for(let group=0;group<6;group++){
  const r=k=>h2(id,group,32170+k);
  const focus=id===-1&&group===5?-11:id===-1&&group===3?-82:
   z0+L*(group+.32+.38*r(0))/6;
  if(group!==5&&r(1)<.18)continue;
  for(let j=0;j<(mobile?3:5);j++){
   const z=focus+[0,3.7,-4.1,7.1,-7.5][j]+(r(7*j+3)-.5)*1.7;
   if(z<z0+3||z>z0+L-3||Math.abs(z-z0-91)<7||bridgeWeight(z)>.01||
      scenicWeight(z,'village',44,75)>.03)continue;
   if(z<0&&z>-554&&Math.abs(z+14+44*Math.round((-z-14)/44))<2.4)continue;
   const cut=rightCut(z),near=Math.max(9.98,Math.min(cut.toe-.5,11.6));
   const off=near+.32*(r(7*j+4)-.5)+(j===0?.14:j>2?-.44:0);
   const x=roadX(z)+off,y=surface(x,z);
   const h=(j===0?6.25+3.55*r(5):j>2?1.4+1.31*r(7*j+5):2.45+3.15*r(7*j+5));
   const w=Math.min(h*(.46+.17*r(7*j+6)),(off-8.34)*1.76);
   if(!Number.isFinite(y)||y<roadY(z)-.9||y>roadY(z)+1.95||blocked(off,z,w*.55))continue;
   if(tile.retainingSite&&z>=tile.retainingSite.start-2&&z<=tile.retainingSite.end+2)continue;
   if(Math.abs(surface(x+.2,z)-surface(x-.2,z))>.57)continue;
   if(tile.plants.some(([s,px,,pz])=>s<5&&(x-px)**2+(z-pz)**2<2.25))continue;
   trees.push({x,y:y-.13,z,w,h,angle:r(7*j+7)*Math.PI,tint:.81+.29*r(7*j+8)});
  }
 }
 return trees;
}

// Split the silhouette into tapered strips so upper crown pixels don't
// spend most of their time sampling empty corners. Layers never face the eye.
function crown(planes){
 const p=[],uv=[],indices=[];
 for(let j=0;j<planes;j++){
  const angle=j*Math.PI/planes,c=Math.cos(angle),s=Math.sin(angle);
  for(const [v,radius] of [[0,.49],[.34,.492],[.72,.315],[1,.125]]){
   const i=p.length/3;
   for(const side of [-1,1]){
    p.push(side*radius*c,v*(1-j*.056),side*radius*s);
    uv.push((.5+radius*side+(j%2))*.5,v);
   }
   if(v>0)indices.push(i-2,i-1,i,i,i-1,i+1);
  }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geo.setIndex(indices);return geo;
}

export class PassFirs{
 constructor(world){
  this.high=crown(3);this.low=crown(2);
  const mat=this.mat=new T.MeshBasicMaterial({side:T.DoubleSide,alphaTest:.41});
  mat.onBeforeCompile=shader=>{
   const env=world._roadWetUniforms,retro=world._roadRetroUniforms;
   Object.assign(shader.uniforms,{uFirSnow:world._snowUniform,uFirSun:env.uRoadSunDir,
    uFirLamp:retro.uRoadLampPosition,uFirForward:retro.uRoadLampDirection,
    uFirBeam:retro.uRoadRetroStrength,uFirPools:env.uPassLamps});
   shader.vertexShader='varying vec3 firLight; uniform vec3 uFirLamp,uFirForward,uFirSun; uniform float uFirBeam,uFirPools;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
    float day=smoothstep(-.15,.19,uFirSun.y);
    vec3 ambient=mix(vec3(.157,.206,.294),vec3(.93,.97,1.),day);
    float zLamp=-14.-44.*clamp(floor((-p.z-14.)/44.+.5),0.,12.);
    float spill=1.-smoothstep(1.,10.5,abs(p.z-zLamp));
    vec3 ray=p-uFirLamp;
    float d=max(.1,length(ray));
    float beam=smoothstep(.892,.987,dot(ray/d,uFirForward))*(1.-smoothstep(10.,53.,d))*uFirBeam;
    firLight=ambient*(.71+.46*position.y)+vec3(1.,.54,.22)*spill*uFirPools*(1.-day)*.71
             +vec3(1.12,1.08,1.)*beam;
    firLight*=.85+.15*smoothstep(-1.4,1.4,instanceMatrix[3].x-p.x);
    firLight+=vec3(.33,.23,.09)*day*max(0.,-uFirSun.x)*position.y;
   `);
   shader.fragmentShader='varying vec3 firLight; uniform float uFirSnow;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
    vec4 tree=texture2D(map,vMapUv);
    diffuseColor.a=tree.a;
    vec3 needles=mix(vec3(.103,.158,.106),vec3(.18,.116,.072),tree.b);
    float dust=smoothstep(.018,.53,tree.g+.08*tree.r)*uFirSnow;
    vec3 cap=vec3(.81,.87,.93)*(.233+.98*tree.g);
    diffuseColor.rgb=mix(needles*(.15+tree.r*tree.r*2.8),cap,dust)*firLight;
   `);
  };
  mat.customProgramCacheKey=()=>'coast-pass-firs-1';
  const mesh=this.mesh=new T.InstancedMesh(this.high,mat,150);
  mesh.name='Coast pass firs';mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;
  world.root.add(mesh);
  if(typeof document==='undefined')return;
  const done=world._beginTextureLoad();
  this.map=new T.TextureLoader().load(new URL('./assets/alpine-firs.webp',import.meta.url).href,t=>{
   if(!world._disposed&&t.image.width===1024&&t.image.height===1024){
    mat.map=t;mat.needsUpdate=true;mesh.visible=mesh.count>0;
   }
   done();
  },undefined,done);
 }
 refill(world,zone,mobile){
  const {mesh}=this,transform=world.obj;
  mesh.geometry=mobile?this.low:this.high;mesh.count=0;
  for(const [id,tile] of world.tiles){
   if(Math.abs(id-zone)>(mobile?1:2))continue;
   for(const t of tile.firs){
    transform.position.set(t.x,t.y,t.z);transform.rotation.set(0,t.angle,0);
    transform.scale.set(t.w,t.h,t.w);transform.updateMatrix();
    mesh.setMatrixAt(mesh.count,transform.matrix);
    mesh.setColorAt(mesh.count++,world.col.setScalar(t.tint));
   }
  }
  mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  mesh.visible=!!this.mat.map&&mesh.count>0;
 }
 dispose(){
  this.mesh.removeFromParent();this.mesh.dispose();
  this.high.dispose();this.low.dispose();this.mat.dispose();this.map?.dispose();
 }
}
