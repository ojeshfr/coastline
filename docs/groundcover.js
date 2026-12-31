/* High-only, alpha-tested low plants from six actual CC0 source meshes.
   One atlas, one instanced pool, no extra shadow pass. Species selection is
   a per-instance UV row, not a material/mesh draw split or runtime sampler. */
import * as T from './vendor/three.module.js';
import {coastRegion,terraceBreaks} from './coast-regions.js';
import {MAX_VISIBLE_SUCCESSION} from './succession-pockets.js';
import {scenicKind} from './offroad-surface.js';
import {woodlandCorridor} from './woodland-pocket.js';
import {STONEGATE_COVER_LIMITS} from './stonegate-understory.js';
import {inTownHillside} from './town-hillside-pigment.js';
const TAU=Math.PI*2,PI=Math.PI,SIZE=192,ROWS=6,POOL=1024;
export const COVER_WIDTH=768,COVER_HEIGHT=1536;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const ASPECT=[2.758,1.477,.783,1.373,1.985,1.059];
// fern / meadow grass / juniper / lavender / heather / red oat grass
const HT=[[.38,.92],[.18,.69],[.78,1.88],[.29,.71],[.19,.43],[.24,.90]];
// Deterministic clustered planting with whole-route habitat rather than
// evenly distributed roadside decorations. Terrain is a separate concern.
export function coverCandidates(id,h2,at) {
 const start=id*SIZE,out=[];
 const emit=(i,j,band,o,z,slot,scale=1) => {
  const k=i*17+j+[0,503,1009,1511,2017][band],u=h2(id,k,9812),ss=h2(id,k,9813);
  const h=(HT[slot][0]+u*(HT[slot][1]-HT[slot][0]))*scale,w=h*ASPECT[slot]*(.85+.30*ss);
  out.push({slot,o,z,w,h,a:h2(id,k,9814)*TAU,k:.76+.24*h2(id,k,9815),band});
 };
 for(let i=0;i<30;i++){
  const z=start+SIZE*(i+.15+.70*h2(id,i,9800))/30,zone=at(z),r=zone.r;
  // keep the existing views, village plazas and bridge architecture clear.
  if(zone.bridge>.12)continue;
  const seed=h2(id,i,9801),choose=h2(id,i,9802);
  let band,o,slot,group=8,spread=1;
  if(zone.village>.30){
   // Only uncrowded cultivated benches, not village roads or wall tops.
   if(seed<.38)continue;
   band=4;const t=terraceBreaks(z),ix=Math.min(2,Math.floor(choose*3));
   o=t[ix]+1.55+(t[ix+1]-t[ix]-3.1)*h2(id,i,9803);slot=seed>.83?3:seed>.59?5:1;group=7;spread=.85;
  } else if(seed<.22&&zone.edge>12.8) {
   band=0;o=-(10.3+(zone.edge-12.2)*h2(id,i,9803));
   slot=choose<.11?2:choose<.28?4:choose<.52?1:5;group=slot===2?3:7;spread=.86;
  } else if(seed<.46||r.exposure>.76) {
   band=1;
   // Low bushes and clumps rooted on the toe, and occasional succulents
   // above a cut when its actual mesh allows a visible level shelf.
   const ridge=zone.cut.weight>.36;
   if(ridge)o=zone.cut.toe+(choose<.22?3.4+3.2*h2(id,i,9803):-.72-1.05*h2(id,i,9803));
   else o=10.4+8.3*h2(id,i,9803);
   slot=r.moisture>.58&&choose<.18?0:choose<.15?2:choose<.28?3:choose<.39?4:choose<.66?1:5;
   group=slot===2?3:8;spread=.84;
  } else if(r.woodland>.48) {
   band=2;const x=h2(id,i,9803),patch=.65+.35*Math.sin(z*.047+x*TAU);
   o=14.6+Math.pow(x,1.5)*54;slot=choose<.64?0:choose<.78?1:choose<.9?2:4;group=Math.round((slot===2?4:9)*patch);spread=1.9;
  } else {
   band=3;o=15.8+Math.pow(h2(id,i,9803),1.6)*46;
   slot=r.moisture>.52&&choose<.22?0:choose<.20?2:choose<.37?3:choose<.58?4:choose<.76?1:5;
   group=slot===2?3:8;spread=1.8;
  }
  for(let j=0;j<group;j++){
   const k=i*17+j+band*503,radius=.55+(slot===2?2:1.30)*h2(id,k,9804),theta=h2(id,k,9805)*TAU;
   const zz=clamp(z+spread*1.77*radius*Math.sin(theta),start+.6,start+SIZE-.6);
   const oo=o+spread*radius*Math.cos(theta);
   const variant=h2(id,k,9806);
   let s=slot;if(j>2&&variant<.13&&band!==4)s=band===2?1:5;
   emit(i,j,band,oo,zz,s,band===0?.86:1);
  }
 }
 return out;
}
function occupiedIndex(rocks,plants) {
 const cells=new Map(),S=8;
 function insert(x,z,r){const k=Math.floor(x/S)+','+Math.floor(z/S);if(!cells.has(k))cells.set(k,[]);cells.get(k).push([x,z,r]);}
 // Mature trunk bases and large boulders, not canopy widths: the forest
 // undergrowth may share a canopy island while remaining outside bark.
 for(const [slot,x,,z,w,h] of plants)if(slot<5||slot===5&&h>.85)insert(x,z,clamp(w*(slot<5?.07:.27),.16,1.25));
 for(const [x,,z,w,,d] of rocks)insert(x,z,Math.min(5.3,Math.max(w,d)*.77));
 return (x,z,r)=>{
  const a=Math.floor(x/S),b=Math.floor(z/S);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
   const items=cells.get((a+i)+','+(b+j));if(items)for(const [px,pz,rr] of items)if((x-px)**2+(z-pz)**2<(r+rr)**2)return false;
  }insert(x,z,r);return true;
 };
}
export function plantCover({id,h2,at,surface,roadX,allowed,rocks,plants,water}){
 const cover=[],empty=occupiedIndex(rocks,plants);
 for(const c of coverCandidates(id,h2,at)){
  const {slot,o,z,w,h,a,k,band}=c;
  if(Math.abs(o)<8.45+w*.62||!allowed(o,z,w,h,band))continue;
  const x=roadX(z)+o,y=surface(x,z);
  if(!Number.isFinite(y)||y<water+.5)continue;
  // Four-sided samples bound steep ledges at metre scale; no probe of expensive
  // normal/terrain color and no additional contact meshes/shadow geometry.
  const d=Math.min(.70,w*.40),sy=Math.max(Math.abs(surface(x+d,z)-y),Math.abs(surface(x-d,z)-y)),sz=Math.max(Math.abs(surface(x,z+d)-y),Math.abs(surface(x,z-d)-y)),sl=sy*sy+sz*sz;
  if(!Number.isFinite(sl)||sl>d*d*(slot===2?.70:1.07)**2)continue;
  if(!empty(x,z,Math.min(.75,Math.max(.115,w*.17))))continue;
  cover.push([slot,x,y-.034,z,w,h,a,k,band]);
 }
 const drifts=placeSeawardDrifts({id,h2,at,surface,roadX,allowed,rocks,plants,water,empty});
 if(drifts.length)cover.drifts=drifts;
 return cover;
}
export const MAX_TILE_DRIFT=32,MAX_VISIBLE_DRIFT=72;
// Sparse grass / heather drifts on the seaward bench. They use their own salts
// and live beside the legacy list, never in it: grove, succession, gallery and
// the legacy pool order all iterate the array entries only.
export function seawardDriftCandidates(id,h2,at){
 const out=[];
 // Open coast only: landmarks, their props and the periodic lighthouse tile
 // keep their whole tile clear.
 if(scenicKind(id)!==''||((id%16)+16)%16===14)return out;
 for(let i=0;i<6;i++){
  if(h2(id,i,9861)<.30)continue;
  const z=(id+(i+.2+.6*h2(id,i,9860))/6)*SIZE,zone=at(z),outer=zone.edge-1.7;
  if(zone.bridge>.12||zone.village>.12||outer<13)continue;
  const o=-(12.5+(outer-12.5)*h2(id,i,9862)),choose=h2(id,i,9863),main=choose<.42?4:choose<.74?1:5;
  for(let j=0;j<8;j++){
   const k=i*8+j,r=Math.sqrt(h2(id,k,9864)),theta=h2(id,k,9865)*TAU;
   const slot=h2(id,k,9866)<.18?1:main,u=h2(id,k,9867);
   // Lower, tighter plants than the legacy maxima: an understated drift.
   const h=HT[slot][0]+u*(HT[slot][1]-HT[slot][0])*.72,w=h*ASPECT[slot]*(.85+.30*h2(id,k,9868));
   out.push({slot,o:o+1.3*r*Math.cos(theta),z:clamp(z+3.4*r*Math.sin(theta),id*SIZE+.8,(id+1)*SIZE-.8),w,h,a:h2(id,k,9869)*TAU,k:.76+.22*h2(id,k,9870),band:6});
  }
 }
 return out;
}
// `empty` already holds rocks, trunks and every accepted legacy plant; running
// last, a drift can only fill space the legacy pass left free.
function placeSeawardDrifts({id,h2,at,surface,roadX,allowed,rocks,plants,water,empty}){
 const out=[];
 for(const {slot,o,z,w,h,a,k,band} of seawardDriftCandidates(id,h2,at)){
  if(out.length>=MAX_TILE_DRIFT)break;
  const half=w*.56;
  // Whole card seaward of rail, apron and gallery piers, inland of the brow.
  if(o+half>-11.6||[z-half,z,z+half].some(zz=>o-half<-(at(zz).edge-1.1)))continue;
  // Woodland enclosure props are placed later on both verges; stay out.
  if(woodlandCorridor(z,0,0)>.05||!allowed(o,z,w,h,band))continue;
  const x=roadX(z)+o,y=surface(x,z);
  if(!Number.isFinite(y)||y<water+2)continue;
  const d=Math.max(.4,w*.5),near=[surface(x+d,z),surface(x-d,z),surface(x,z+d),surface(x,z-d)];
  if(!near.every(v=>Math.abs(v-y)<=d*.75)||!(surface(x-1.2,z)>=y-1.1))continue;
  if(rocks.some(([rx,,rz,rw,,rd])=>(x-rx)**2+(z-rz)**2<(Math.max(rw,rd)*1.15+half)**2))continue;
  if(plants.some(([ps,px,,pz,pw])=>(x-px)**2+(z-pz)**2<(pw*(ps<5?.07:.36)+w*.3)**2))continue;
  if(!empty(x,z,Math.max(.14,w*.26)))continue;
  out.push([slot,x,y-.034,z,w,h,a,k,band]);
 }
 return out;
}
// Juniper thickets with tall leaders and low grass/heather at their margins.
export const MAX_TOWN_HILLSIDE_COVER=144;
const TOWN_THICKETS=[
 [54,-3704,5,10],[62,-3698,6,12],[54,-3685,4,8],
 [68,-3681,7,11],[83,-3678,7,9],[98,-3689,8,9],
 [86,-3710,8,12],[67,-3724,6,10],[58,-3740,6,12],
 [78,-3756,8,12],[102,-3740,9,13],[96,-3703,7,9],
 [55,-3667,4,7],[69,-3665,6,6],
];
export function plantTownHillside({id,h2,surface,roadX,roadY,allowed,rocks,plants,cover}){
 if(id!==-20)return [];
 const out=[],reserve=occupiedIndex(rocks,plants);
 for(const [slot,x,,z,width] of cover)reserve(x,z,width*(slot===2?.48:.32));
 for(let group=0;group<TOWN_THICKETS.length;group++){
  const [centerO,centerZ,spreadO,spreadZ]=TOWN_THICKETS[group];
  const rotation=h2(id,group,2181)*TAU;
  for(let member=0;member<22;member++){
   if(out.length===MAX_TOWN_HILLSIDE_COVER)return out;
   const k=group*22+member,angle=h2(id,k,2182)*TAU+rotation;
   const tall=member<3,shrub=member<12,slot=shrub?2:member%2===0?4:5;
   const r=(tall?.42:shrub?.82:1)*Math.sqrt(h2(id,k,2183));
   const u=h2(id,k,2184);
   const height=tall?2.6+1.25*u:shrub?.9+1.45*u:.45+.61*u;
   const width=height*(tall?.86:shrub?1.22:1.75),pad=width*.58;
   const o=centerO+Math.cos(angle)*r*spreadO,z=centerZ+Math.sin(angle)*r*spreadZ,x=roadX(z)+o;
   if(![-pad,0,pad].every(dz=>[-pad,0,pad].every(dx=>{
    const zz=z+dz,off=x+dx-roadX(zz);
    return off>49&&off<125&&zz>-3820&&zz<-3652&&allowed(off,zz,width,height,7);
   })))continue;
   const y=surface(x,z),rise=y-roadY(z);
   if(!Number.isFinite(rise)||rise<5)continue;
   const dx=Math.max(Math.abs(surface(x+pad,z)-y),Math.abs(surface(x-pad,z)-y));
   const dz=Math.max(Math.abs(surface(x,z+pad)-y),Math.abs(surface(x,z-pad)-y));
   if(!(Math.hypot(dx,dz)<pad*(tall?.75:.94)))continue;
   if(rocks.some(([rx,,rz,rw,,rd])=>Math.hypot(x-rx,z-rz)<Math.max(rw,rd)*1.15+pad))continue;
   if(!reserve(x,z,pad))continue;
   out.push([slot,x,y-.055,z,width,height,h2(id,k,2185)*TAU,.77+.23*h2(id,k,2186)]);
  }
 }
 return out;
}
export function coverGeometry() {
 const p=[],uv=[],index=[];
 for(let i=0;i<3;i++){const a=i*PI/3,c=.5*Math.cos(a),s=.5*Math.sin(a),k=p.length/3;
  p.push(-c,0,-s,c,0,s,c,1,s,-c,1,-s);
  const u=(i+.003)/3,v=(i+.997)/3,lo=.003/ROWS,hi=.997/ROWS;
  // Shader subtracts row offset from an atlas top-aligned band. This
  // leaves all six sets of geometry identical and uses the same 18 views.
  uv.push(u,1-hi,v,1-hi,v,1-lo,u,1-lo);index.push(k,k+1,k+2,k,k+2,k+3);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();
 const row=new T.InstancedBufferAttribute(new Float32Array(POOL),1);row.setUsage(T.DynamicDrawUsage);g.setAttribute('coverRow',row);return g;
}
// Wind is (world dir x, world dir z, wrapped phase, strength). A zero strength
// and black sun tint leave only the static root shading.
export function createCoverUniforms(){
 return {uCoverWind:{value:new T.Vector4(1,0,0,0)},uCoverSunDirection:{value:new T.Vector3(0,1,0)},uCoverSunTint:{value:new T.Color(0,0,0)},uCoverSnow:{value:0}};
}
// Pure read of existing world state: no own clock or smoothing, so a paused or
// repeated render (including a second pass in one frame) gives the same values.
export function updateCoverUniforms(u,w){
 const wind=u.uCoverWind.value,tint=u.uCoverSunTint.value,weather=w?._weather;
 if(u.uCoverSnow)u.uCoverSnow.value=Number.isFinite(weather?.snow)?clamp(weather.snow,0,1):0;
 wind.w=0;tint.setRGB(0,0,0);
 if(Number.isFinite(w?.elapsed)&&!w._foliageViews?.motionPreference?.matches){
  const a=weather?.wind,valid=Number.isFinite(a?.[0])&&Number.isFinite(a?.[1])&&Math.hypot(a[0],a[1])>1e-6;
  const x=valid?a[0]:.012,z=valid?a[1]:.0038,len=Math.hypot(x,z),speed=valid?len:0;
  const rain=Number.isFinite(weather?.rain)?clamp(weather.rain,0,1):0,cloud=Number.isFinite(weather?.cloudCover)?clamp(weather.cloudCover,0,1):0;
  // Same rate and strength law as the canopy wind. Integer harmonics in the
  // shader keep the wrapped phase continuous.
  wind.set(x/len,z/len,((w.elapsed*1.38)%TAU+TAU)%TAU,clamp(.30+.48*rain+.10*cloud+.10*clamp(speed/.02,0,1),0,1));
 }
 const sun=w?.sun,c=sun?.color,dir=w?.waterMat?.uniforms?.uSun?.value,night=w?._houseUniforms?.uHouseNight?.value;
 if(!c||!dir||!Number.isFinite(night)||!Number.isFinite(sun.intensity+c.r+c.g+c.b+dir.x+dir.y+dir.z)||dir.x*dir.x+dir.y*dir.y+dir.z*dir.z<1e-8)return;
 u.uCoverSunDirection.value.copy(dir).normalize();
 // The phase-derived night factor stops the moon proxy acting as sunlight.
 const direct=clamp(sun.intensity/2.68,0,1)*(1-clamp(night,0,1)),l=Math.max(.08,.2126*c.r+.7152*c.g+.0722*c.b);
 tint.setRGB(direct*clamp(c.r/l,.50,1.30),direct*clamp(c.g/l,.50,1.30),direct*clamp(c.b/l,.45,1.30));
}
export function groundcoverMaterial(map,light,uniforms=createCoverUniforms()){
 const material=new T.MeshBasicMaterial({map,alphaTest:.29,side:T.DoubleSide});material.color=light;material.forceSinglePass=true;
 material.customProgramCacheKey=()=> 'coastline-cover-rows-v1';
 material.onBeforeCompile=shader=>{
  // Three r180 map UV is populated by uv_vertex when USE_MAP is set.
  shader.vertexShader='attribute float coverRow;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv.y -= coverRow;\n#endif');
  // All or nothing: a missing chunk keeps the plain atlas program rather
  // than leaving a varying written in one stage and absent from the other.
  if(!shader.vertexShader.includes('#include <begin_vertex>')||!shader.vertexShader.includes('#include <project_vertex>')||!shader.fragmentShader?.includes('#include <alphatest_fragment>'))return;
  shader.uniforms=Object.assign(shader.uniforms||{},uniforms);
  shader.vertexShader='uniform vec4 uCoverWind; uniform vec3 uCoverSunDirection; varying float vCoverHeight; varying float vCoverBack; varying vec3 vCoverWorld;\n'+shader.vertexShader
   .replace('#include <begin_vertex>',`#include <begin_vertex>
   #ifdef USE_INSTANCING
    // Height-squared bend: y=0 root vertices are never displaced.
    if(uCoverWind.w>0.&&transformed.y>0.){
     vec3 coverAnchor=(modelMatrix*instanceMatrix[3]).xyz;
     vec3 coverAxisX=mat3(modelMatrix)*instanceMatrix[0].xyz;
     vec3 coverAxisZ=mat3(modelMatrix)*instanceMatrix[2].xyz;
     float coverPhase=dot(coverAnchor.xz,vec2(.10,.066));
     float coverWave=.72*sin(uCoverWind.z+coverPhase)+.28*sin(2.*uCoverWind.z+coverPhase*1.618+.8);
     // Atlas row 2 is woody juniper, which bends much less than the rest.
     float coverStiff=abs(coverRow-2./6.)<.05?.35:1.;
     float coverTip=clamp(transformed.y,0.,1.);
     float coverShift=min(.055*length(instanceMatrix[1].xyz),.06)*coverStiff*uCoverWind.w*coverWave*coverTip*coverTip;
     vec3 coverWorldShift=coverShift*vec3(uCoverWind.x,0.,uCoverWind.y);
     transformed.x+=dot(coverWorldShift,coverAxisX)/max(dot(coverAxisX,coverAxisX),.000001);
     transformed.z+=dot(coverWorldShift,coverAxisZ)/max(dot(coverAxisZ,coverAxisZ),.000001);
    }
   #endif`)
   .replace('#include <project_vertex>',`#include <project_vertex>
   vec4 coverWorld=vec4(transformed,1.);
   #ifdef USE_INSTANCING
    coverWorld=instanceMatrix*coverWorld;
   #endif
   vCoverWorld=(modelMatrix*coverWorld).xyz;
   vec3 coverRay=vCoverWorld-cameraPosition;
   float coverForward=clamp(dot(coverRay,uCoverSunDirection)*inversesqrt(max(dot(coverRay,coverRay),.000001)),0.,1.);
   vCoverBack=coverForward*coverForward;
   vCoverHeight=position.y;`);
  // RGB only, after the alpha test, so the cutout silhouette is unchanged.
  shader.fragmentShader='uniform vec3 uCoverSunTint; uniform float uCoverSnow; varying float vCoverHeight; varying float vCoverBack; varying vec3 vCoverWorld;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
   diffuseColor.rgb*=mix(.70,1.,smoothstep(0.,.45,vCoverHeight));
   diffuseColor.rgb*=vec3(1.)+smoothstep(.15,.90,vCoverHeight)*uCoverSunTint*(vec3(.05,.055,.025)+vCoverBack*vec3(.18,.24,.07));
   if(uCoverSnow>.001){
    float gcL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(gcL)*vec3(.87,.89,.92),uCoverSnow*.74);
    float gcTip=smoothstep(.20,.80,vCoverHeight)*smoothstep(.012,.055,gcL);
    float gcPatch=.62+.38*sin(vCoverWorld.x*1.4+vCoverWorld.z*1.1+vCoverWorld.y*1.7);
    float gcSnow=clamp(gcTip*gcPatch*uCoverSnow*.95,0.,.84);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.56,.59,.64),vec3(.67,.70,.74),gcPatch),gcSnow);
   }`);
 };
 return material;
}
export class GroundCover{
 constructor(){this.requested=false;this.ended=false;this.mesh=null;this.image=null;this.zone=null;this.material=null;this.map=null;this.obj=new T.Object3D();this.col=new T.Color();
  // Data references the pool was last built from: groundcover of id-3..id+3,
  // then authored pocket members of id-1..id+1.
  this.seen=new Array(10).fill(null);}
 request(w,loader){
  if(this.ended||this.requested||w.quality!=='high'||!w.foliageMap||(!loader&&typeof document==='undefined'))return;
  this.requested=true;
  try{(loader||new T.ImageLoader()).load(new URL('./assets/environment/groundcover-views.webp',import.meta.url).href,img=>{
   if(this.ended||w._disposed||this.image||(img.naturalWidth||img.width)!==COVER_WIDTH||(img.naturalHeight||img.height)!==COVER_HEIGHT)return;
   this.image=img;this.sync(w);
  },undefined,()=>{});}catch{/* no additional plants rendered */}
 }
 sync(w){
  if(this.ended)return;if(w.quality!=='high'){if(this.mesh){this.mesh.visible=false;this.mesh.count=0;}this.zone=null;this.seen.length=10;this.seen.fill(null);return;}
  if(!this.mesh&&this.image){
   this.map=new T.Texture(this.image);this.map.colorSpace=T.SRGBColorSpace;this.map.anisotropy=4;this.map.needsUpdate=true;
   const uniforms=createCoverUniforms();this.material=groundcoverMaterial(this.map,w.foliageMat.color,uniforms);
   const m=this.mesh=new T.InstancedMesh(coverGeometry(),this.material,POOL);m.name='Coastal bracken, grasses and scrub';m.onBeforeRender=()=>updateCoverUniforms(uniforms,w);m.count=0;m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.frustumCulled=false;m.castShadow=false;m.receiveShadow=false;w.root.add(m);
  }
  if(this.mesh){this.mesh.visible=true;this.refill(w,w.zone);}
  this.request(w);
 }
 refill(w,id){
  const m=this.mesh;if(!m||w.quality!=='high'||!Number.isFinite(id)||!w.tiles.has(id)||w.tiles.get(id).mobile)return;
  // A U-turn swaps far tiles without changing id, so compare the data too.
  let changed=this.zone!==id;
  for(let i=0;i<10;i++){
   const pocket=i>6,t=w.tiles.get(id+(pocket?i-8:i-3));
   const data=pocket?t?.successionCover?.members:t&&!t.mobile?t.groundcover:null,used=(data?.length||(!pocket&&data?.drifts?.length))?data:null;
   if(this.seen[i]!==used){this.seen[i]=used;changed=true;}
  }
  // Track the three near Stonegate arrays as well as the original ten.
  for(let i=0;i<3;i++){const t=w.tiles.get(id+i-1),used=w.stonegatePreview===true&&t&&!t.mobile?t.stonegateUnderstory||null:null;if(this.seen[10+i]!==used){this.seen[10+i]=used;changed=true;}}
  if(!changed)return;
  this.zone=id;m.count=0;
  // Nearest tiles are emitted first; tiny vegetation is not worth rendering
  // beyond 2 tile widths. Thin short plants in the second ring; juniper persists to ring 3.
  for(let d=0;d<=3;d++){
   for(const tileId of d===0?[id]:[id-d,id+d]){
    const t=w.tiles.get(tileId);
    if(!t||t.mobile||!t.groundcover)continue;
    for(const [slot,x,y,z,width,height,a,k] of t.groundcover){
     if(slot!==2&&(d===3||d===2&&height<.62))continue;if(m.count>=POOL)break;
     this.obj.position.set(x,y,z);this.obj.rotation.set(0,a,0);this.obj.scale.set(width,height,width);this.obj.updateMatrix();
     const i=m.count++;m.setMatrixAt(i,this.obj.matrix);m.geometry.attributes.coverRow.setX(i,slot/ROWS);this.col.setRGB(k,k*.994,k*.98);m.setColorAt(i,this.col);
    }
   }
  }
  // Keep every original visible instance first; authored near pockets
  // disappear before baseline plants when the existing pool is full.
  let extra=0;
  near:for(const tileId of [id,id-1,id+1]){
   for(const [slot,x,y,z,width,height,a,k] of w.tiles.get(tileId)?.successionCover?.members||[]){
    if(extra>=MAX_VISIBLE_SUCCESSION||m.count>=POOL)break near;
    this.obj.position.set(x,y,z);this.obj.rotation.set(0,a,0);this.obj.scale.set(width,height,width);this.obj.updateMatrix();
    const i=m.count++;m.setMatrixAt(i,this.obj.matrix);m.geometry.attributes.coverRow.setX(i,slot/ROWS);this.col.setRGB(k,k*.994,k*.98);m.setColorAt(i,this.col);extra++;
   }
  }
  // Seaward drifts take only spare pool slots, after everything above.
  let drift=0;
  drifts:for(const tileId of [id,id-1,id+1]){
   const t=w.tiles.get(tileId);if(!t||t.mobile)continue;
   for(const [slot,x,y,z,width,height,a,k] of t.groundcover?.drifts||[]){
    if(drift>=MAX_VISIBLE_DRIFT||m.count>=POOL)break drifts;
    this.obj.position.set(x,y,z);this.obj.rotation.set(0,a,0);this.obj.scale.set(width,height,width);this.obj.updateMatrix();
    const i=m.count++;m.setMatrixAt(i,this.obj.matrix);m.geometry.attributes.coverRow.setX(i,slot/ROWS);this.col.setRGB(k,k*.994,k*.98);m.setColorAt(i,this.col);drift++;
   }
  }
  // Stonegate's low meadow detail is lowest priority, near tiles only.
  // The original 1024-card allocation, all originals and draws stay fixed.
  let understory=0;
  stonegate:for(const tileId of [id,id-1,id+1]){
   const t=w.tiles.get(tileId);if(w.stonegatePreview!==true||!t||t.mobile)continue;
   for(const [slot,x,y,z,width,height,a,k] of t.stonegateUnderstory||[]){
    if(understory>=STONEGATE_COVER_LIMITS.visible||m.count>=POOL)break stonegate;
    this.obj.position.set(x,y,z);this.obj.rotation.set(0,a,0);this.obj.scale.set(width,height,width);this.obj.updateMatrix();
    const i=m.count++;m.setMatrixAt(i,this.obj.matrix);m.geometry.attributes.coverRow.setX(i,slot/ROWS);this.col.setRGB(k,k*.994,k*.98);m.setColorAt(i,this.col);understory++;
   }
  }
  const hillside=Math.abs(id+20)<=1?w.tiles.get(-20)?.groundcover?.townHillside:null;
  for(const [slot,x,y,z,width,height,a,k] of hillside||[]){
   if(m.count>=POOL)break;
   this.obj.position.set(x,y,z);this.obj.rotation.set(0,a,0);this.obj.scale.set(width,height,width);this.obj.updateMatrix();
   const i=m.count++;m.setMatrixAt(i,this.obj.matrix);m.geometry.attributes.coverRow.setX(i,slot/ROWS);this.col.setRGB(k,k*.994,k*.98);m.setColorAt(i,this.col);
  }
  m.instanceMatrix.needsUpdate=true;m.geometry.attributes.coverRow.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;
 }
 dispose(w){if(this.ended)return;this.ended=true;if(this.mesh){w.root.remove(this.mesh);this.mesh.geometry.dispose();this.mesh.dispose();this.material.dispose();this.map.dispose();}this.mesh=this.map=this.material=this.image=null;this.seen.fill(null);}
}
