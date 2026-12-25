/* High-only, alpha-tested low plants from six actual CC0 source meshes.
   One atlas, one instanced pool, no extra shadow pass. Species selection is
   a per-instance UV row, not a material/mesh draw split or runtime sampler. */
import * as T from './vendor/three.module.js';
import {coastRegion,terraceBreaks} from './coast-regions.js';
import {MAX_VISIBLE_SUCCESSION} from './succession-pockets.js';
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
 return cover;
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
export function groundcoverMaterial(map,light){
 const material=new T.MeshBasicMaterial({map,alphaTest:.29,side:T.DoubleSide});material.color=light;material.forceSinglePass=true;
 material.customProgramCacheKey=()=> 'coastline-cover-rows-v1';
 material.onBeforeCompile=shader=>{
  // Three r180 map UV is populated by uv_vertex when USE_MAP is set.
  shader.vertexShader='attribute float coverRow;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv.y -= coverRow;\n#endif');
 };
 return material;
}
export class GroundCover{
 constructor(){this.requested=false;this.ended=false;this.mesh=null;this.image=null;this.zone=null;this.material=null;this.map=null;this.obj=new T.Object3D();this.col=new T.Color();}
 request(w,loader){
  if(this.ended||this.requested||w.quality!=='high'||!w.foliageMap||(!loader&&typeof document==='undefined'))return;
  this.requested=true;
  try{(loader||new T.ImageLoader()).load(new URL('./assets/environment/groundcover-views.webp',import.meta.url).href,img=>{
   if(this.ended||w._disposed||this.image||(img.naturalWidth||img.width)!==COVER_WIDTH||(img.naturalHeight||img.height)!==COVER_HEIGHT)return;
   this.image=img;this.sync(w);
  },undefined,()=>{});}catch{/* no additional plants rendered */}
 }
 sync(w){
  if(this.ended)return;if(w.quality!=='high'){if(this.mesh){this.mesh.visible=false;this.mesh.count=0;}this.zone=null;return;}
  if(!this.mesh&&this.image){
   this.map=new T.Texture(this.image);this.map.colorSpace=T.SRGBColorSpace;this.map.anisotropy=4;this.map.needsUpdate=true;
   this.material=groundcoverMaterial(this.map,w.foliageMat.color);
   const m=this.mesh=new T.InstancedMesh(coverGeometry(),this.material,POOL);m.name='Coastal bracken, grasses and scrub';m.count=0;m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.frustumCulled=false;m.castShadow=false;m.receiveShadow=false;w.root.add(m);
  }
  if(this.mesh){this.mesh.visible=true;this.refill(w,w.zone);}
  this.request(w);
 }
 refill(w,id){
  const m=this.mesh;if(!m||w.quality!=='high'||!Number.isFinite(id)||this.zone===id||!w.tiles.has(id)||w.tiles.get(id).mobile)return;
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
  m.instanceMatrix.needsUpdate=true;m.geometry.attributes.coverRow.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;
 }
 dispose(w){if(this.ended)return;this.ended=true;if(this.mesh){w.root.remove(this.mesh);this.mesh.geometry.dispose();this.mesh.dispose();this.material.dispose();this.map.dispose();}this.mesh=this.map=this.material=this.image=null;}
}
