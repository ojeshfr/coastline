// Coastline original: pooled fine verge vegetation. Geometry units are metres.
// No dependency/network request beyond the game's two existing CC0 grass cells.
// Camera-centred visibility, world-fixed positions; no camera-facing flower billboards.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const hash=(a,b,c)=>{let x=Math.imul(a|0,0x2c1b3c6d)^Math.imul(b|0,0x297a2d39)^Math.imul(c|0,0x1b56c4e9); x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);return ((x^(x>>>15))>>>0)/4294967296;};
const CELL=4,RADIUS=80;
export function seedCell(cell,place) {
 const out=[];
 for(let side of [-1,1]) {
  // Landscape-scale succession: high/dry straw, green swales and gaps; avoid symmetric mirrored dots.
  const center=(cell+.5)*CELL,climate=.50+.24*Math.sin(center*.032+side*2.07)+.16*Math.sin(center*.071+side*1.53)+.1*Math.cos(center*.012-side*.9);
  if(hash(cell,side,1)>.42+.56*climate)continue;
  const cen=9.3+Math.pow(hash(cell,side,13),1.65)*5.6,spread=.60+hash(cell,side,15)*1.45;
  const n=4+Math.floor(16*climate+9*hash(cell,side,19)),green=hash(cell,side,21)<.11+.65*climate, bloom=green && climate>.54 && hash(cell,side,17)<.39;
  for(let j=0;j<n;j++){
   const h=k=>hash(cell,side*(j+2),k);
   const z=(cell+h(2))*CELL,w=.24+.54*h(5),o=side*clamp(cen+(h(3)+h(4)-1)*spread,8.48,16.8),p=place(z,o,w);
   if(!p || !p.every(Number.isFinite))continue;
   const height=(.18+.32*h(6))*(green?.86:1.04),blossom=bloom&&h(8)<.43;
   out.push([p[0],p[1]-.022,z,w,height,h(9)*Math.PI,green?0:1,blossom,h(10),.84+.14*h(11)]);
  }
 }
 return out;
}
function flowerGeometry(T){
 const v=[],rgb=[],idx=[];
 const vert=(x,y,z,c)=>{v.push(x,y,z);rgb.push(...c);return v.length/3-1;},tri=(a,b,c)=>idx.push(a,b,c);
 const green=[.10,.15,.047],tip=[.19,.25,.075],petal=[.68,.53,.17],mid=[.35,.205,.043],cream=[.69,.65,.43];
 for(let stalk=0;stalk<5;stalk++){
  const h=.15+hash(stalk,30,5)*.19,r=.10*hash(stalk,4,7),a=stalk*2.4,x=r*Math.cos(a),z=r*Math.sin(a),lean=.028*Math.cos(a+.5),zz=.025*Math.sin(a+.5);
  const b0=vert(x-.003,0,z,green),b1=vert(x+.003,0,z,green),b2=vert(x+lean+.0017,h,z+zz,tip),b3=vert(x+lean-.0017,h,z+zz,tip);tri(b0,b1,b2);tri(b0,b2,b3);
  for(let j=0;j<2;j++){const a2=a+j*Math.PI,stem=vert(x+lean*.3,h*(.20+.12*j),z+zz*.3,green),lf=vert(x+.018*Math.cos(a2+.7),h*.36,z+.018*Math.sin(a2+.7),tip),end=vert(x+.041*Math.cos(a2),h*.51,z+.041*Math.sin(a2),tip);tri(stem,lf,end);}
  const cx=x+lean,cz=z+zz,rad=.011+.012*hash(stalk,7,9),c=vert(cx,h+.001,cz,mid),n=5+Math.floor(hash(stalk,21,17)*3),baseColour=stalk%3===0?cream:petal;
  // Three open composite flowers; the two smaller upright buds keep repeated clumps organic.
  if(stalk===1||stalk===4){const top=vert(cx+.002,h+.012,cz+.001,tip),br=[];for(let j=0;j<5;j++){const k=j*2*Math.PI/5;br.push(vert(cx+.004*Math.cos(k),h-.001,cz+.004*Math.sin(k),green));}for(let j=0;j<5;j++)tri(br[j],top,br[(j+1)%5]);continue;}
  const ring=[];
  for(let j=0;j<n;j++){const t=j*2*Math.PI/n+a,ux=Math.cos(t),uz=Math.sin(t),vx=-uz,vz=ux,rr=rad*(.83+.27*hash(stalk,j,18)),ww=rad*.27,base=rad*.24;
   const point=(along,across,lift,color)=>{const dx=ux*along+vx*across,dz=uz*along+vz*across;return vert(cx+dx,h+lift+dx*.31+dz*.14,cz+dz,color)};
   const inner=point(base,0,0,mid),l=point(rr*.61,ww,-.001,baseColour),tl=point(rr*.91,ww*.70,.001,baseColour),tr=point(rr*.95,-ww*.65,.002,baseColour),r=point(rr*.60,-ww,-.001,baseColour);
   tri(inner,l,tl);tri(inner,tl,tr);tri(inner,tr,r);ring.push(inner);
  }
  for(let j=0;j<n;j++)tri(c,ring[(j+1)%n],ring[j]);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
export class VergeDetail{
 constructor(T,root,grassGeometries,grassMaterial,place){
  this.T=T;this.root=root;this.place=place;this.cache=new Map();this.band=null;
  this.obj=new T.Object3D();this.color=new T.Color();this.flowers=flowerGeometry(T);
  this.flowerMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  this.meshes=[...grassGeometries,this.flowers].map((g,i)=>{
    const mesh=new T.InstancedMesh(g,i===2?this.flowerMat:grassMaterial,i===2?250:1250);mesh.count=0;mesh.name=['Fine green verge','Fine straw verge','Ochre and ivory flower umbels'][i];mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=false;root.add(mesh);return mesh;
  });
 }
 update(z,enabled=true){
  if(!enabled||!Number.isFinite(z)){for(const m of this.meshes){m.visible=false;m.count=0;}this.band=null;this.cache.clear();return;}
  for(const m of this.meshes)m.visible=true;
  const band=Math.floor(z/CELL);if(band===this.band)return;this.band=band;
  const anchor=(band+.5)*CELL;for(const m of this.meshes)m.count=0;
  const emit=(i,x,y,z,w,h,rot,pigment)=>{
   const m=this.meshes[i];if(m.count>=m.instanceMatrix.count)return;
   this.obj.position.set(x,y,z);this.obj.scale.set(w,h,w);this.obj.rotation.set(0,rot,0);this.obj.updateMatrix();m.setMatrixAt(m.count,this.obj.matrix);
   if(i!==2){this.color.setRGB(pigment,pigment,pigment);m.setColorAt(m.count,this.color);}m.count++;
  };
  for(let k=band-RADIUS/CELL;k<=band+RADIUS/CELL;k++){
   if(!this.cache.has(k))this.cache.set(k,seedCell(k,this.place));
   for(const p of this.cache.get(k)){
    const [x,y,pz,w,h,rot,slot,bloom,rank,tone]=p,d=Math.abs(pz-anchor);
    // Far LOD: only ~one in three; taper the thinned members in a 20m transition.
    const far=rank<.34?clamp((80-d)/15,0,1):clamp((63-d)/21,0,1);
    if(far>.04)emit(slot,x,y,pz,w*far,h*far,rot,tone);
    const bf=clamp((49-d)/15,0,1);if(bloom&&bf>.04)emit(2,x,y,pz,(.92+rank*.45)*bf,(1.03+rank*.55)*bf,rot,1);
   }
  }
  for(const k of this.cache.keys())if(Math.abs(k-band)>RADIUS/CELL)this.cache.delete(k);
  for(const m of this.meshes){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
 }
 dispose(){for(const m of this.meshes){this.root.remove(m);m.dispose();}this.flowers.dispose();this.flowerMat.dispose();this.cache.clear();}
}
