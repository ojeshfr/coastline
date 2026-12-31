// Coastline original: pooled fine verge vegetation, shrubs, and roadside stones.
// Geometry units are metres. No dependency/network request beyond the game's
// existing CC0 grass cells. Camera-centred visibility, world-fixed positions;
// no camera-facing flower billboards.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
const hash=(a,b,c)=>{let x=Math.imul(a|0,0x2c1b3c6d)^Math.imul(b|0,0x297a2d39)^Math.imul(c|0,0x1b56c4e9); x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);return ((x^(x>>>15))>>>0)/4294967296;};
const CELL=4,RADIUS=80;

export function seedCell(cell,place) {
 const out=[];
 for(const side of [-1,1]) {
  // Landscape-scale succession: high/dry straw, green swales, shrub rosettes,
  // and shoulder-edge scree stones; avoid symmetric mirrored patterns.
  const center=(cell+.5)*CELL;
  const climate=clamp(.50+.24*Math.sin(center*.032+side*2.07)+.16*Math.sin(center*.071+side*1.53)+.10*Math.cos(center*.012-side*.9),0,1);
  const patch=clamp(.50+.30*Math.sin(center*.113-side*1.31)+.20*Math.cos(center*.047+side*2.41),0,1);

  // Ecological tinting: damp swales lean cool olive-emerald; dry shoulders lean warm ochre.
  const ecoTint=(dryness,tone)=>[
   tone*mix(.88,1.06,dryness),
   tone*mix(.96,.95,dryness),
   tone*mix(.82,.76,dryness)
  ];

  // 1. Roadside shoulder stones / scree clusters (breaks up flat gravel/grass transition).
  if(hash(cell,side,31)<.46+.28*(1-climate)){
   const stoneCen=8.55+Math.pow(hash(cell,side,33),1.85)*2.55;
   const stoneCount=1+Math.floor(hash(cell,side,35)*3.4);
   for(let j=0;j<stoneCount;j++){
    const h=k=>hash(cell,side*(j+41),k);
    const z=(cell+h(2))*CELL;
    const w=.24+.34*h(5);
    const o=side*clamp(stoneCen+(h(3)+h(4)-1)*.85,8.32,12.2);
    const p=place(z,o,w);
    if(!p||!p.every(Number.isFinite))continue;
    const height=(.11+.18*h(6))*(.85+.30*h(7));
    const tone=.80+.22*h(11);
    const warm=.35+.55*h(12);
    const tx=p.length>=4?p[2]:0,tz=p.length>=4?p[3]:0;
    out.push([p[0],p[1]-.028*height,z,w,height,h(9)*Math.PI*2,4,false,h(10),tone,tone*mix(.95,1.06,warm),tone*mix(.93,1.00,warm),tone*mix(.88,.90,warm),tx,tz]);
   }
  }

  // 2. Layered grass, straw, and emergent flower clusters.
  if(hash(cell,side,1)<=.44+.54*climate){
   const cen=9.2+Math.pow(hash(cell,side,13),1.55)*5.8;
   const spread=.65+hash(cell,side,15)*1.55;
   const n=4+Math.floor(15*climate+9*hash(cell,side,19));
   const green=hash(cell,side,21)<.13+.65*climate;
   const bloom=green&&climate>.50&&hash(cell,side,17)<.42;
   for(let j=0;j<n;j++){
    const h=k=>hash(cell,side*(j+2),k);
    const z=(cell+h(2))*CELL;
    const oAbs=clamp(cen+(h(3)+h(4)-1)*spread,8.46,16.8);
    // Low prostrate tufts near the asphalt shoulder; taller tussocks further out.
    const bankFrac=smooth(8.5,13.8,oAbs);
    const w=(.24+.50*h(5))*(.82+.30*bankFrac);
    const o=side*oAbs;
    const p=place(z,o,w);
    if(!p||!p.every(Number.isFinite))continue;
    // Mixed-species edge: ~28% companion tufts break up single-color cell monotony.
    const isCompanion=h(14)<.28;
    const isGreen=isCompanion?!green:green;
    const height=(.16+.31*h(6))*(.72+.42*bankFrac)*(isGreen?.88:1.05);
    const blossom=bloom&&h(8)<.43;
    const tone=.82+.18*h(11);
    const dryness=clamp((1-climate)*.65+(1-bankFrac)*.35+(isGreen?-.15:.25),0,1);
    const [tr,tg,tb]=ecoTint(dryness,tone);
    const tx=p.length>=4?p[2]:0,tz=p.length>=4?p[3]:0;
    out.push([p[0],p[1]-.022,z,w,height,h(9)*Math.PI*2,isGreen?0:1,blossom,h(10),tone,tr,tg,tb,tx*.7,tz*.7]);
   }
  }

  // 3. Low coastal verge shrubs / leafy rosettes (layered mid-verge & rock-toe anchor).
  if(hash(cell,side,51)<.34+.38*climate+.14*patch){
   const shrubCen=9.5+Math.pow(hash(cell,side,53),1.35)*5.6;
   const shrubCount=1+Math.floor((climate*.7+.3*patch)*2.8);
   for(let j=0;j<shrubCount;j++){
    const h=k=>hash(cell,side*(j+73),k);
    const z=(cell+h(2))*CELL;
    const w=.42+.44*h(5);
    const o=side*clamp(shrubCen+(h(3)+h(4)-1)*1.15,8.95,16.4);
    const p=place(z,o,w);
    if(!p||!p.every(Number.isFinite))continue;
    const height=(.22+.26*h(6))*(.85+.30*climate);
    const tone=.82+.18*h(11);
    const dryness=clamp((1-climate)*.55+(1-patch)*.25,0,1);
    const [tr,tg,tb]=ecoTint(dryness,tone);
    const tx=p.length>=4?p[2]:0,tz=p.length>=4?p[3]:0;
    out.push([p[0],p[1]-.024,z,w,height,h(9)*Math.PI*2,3,false,h(10),tone,tr,tg,tb,tx*.65,tz*.65]);
   }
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

// Multi-frond coastal verge shrub / rosette with crown self-occlusion.
function shrubGeometry(T){
 const v=[],rgb=[],idx=[];
 const vert=(x,y,z,c)=>{v.push(x,y,z);rgb.push(...c);return v.length/3-1;},tri=(a,b,c)=>idx.push(a,b,c);
 const crown=[.055,.085,.038],midLeaf=[.115,.175,.065],tipLeaf=[.195,.265,.095],dryTip=[.285,.245,.115];
 const fronds=9;
 for(let f=0;f<fronds;f++){
  const angle=f*(Math.PI*2/fronds)+(hash(f,11,3)-.5)*.38;
  const inner=f%3===0;
  const reach=inner?.24+.08*hash(f,12,4):.36+.14*hash(f,13,5);
  const rise=inner?.62+.28*hash(f,14,6):.34+.22*hash(f,15,7);
  const w0=.028,w1=.068+.026*hash(f,16,8),w2=.022;
  const cx=Math.cos(angle),cz=Math.sin(angle),px=-cz,pz=cx;
  const tipCol=f===4?dryTip:tipLeaf;
  const r0=vert(cx*.03-px*w0,0,cz*.03-pz*w0,crown);
  const r1=vert(cx*.03+px*w0,0,cz*.03+pz*w0,crown);
  const m0=vert(cx*reach*.55-px*w1,rise*.66,cz*reach*.55-pz*w1,midLeaf);
  const m1=vert(cx*reach*.55+px*w1,rise*.66,cz*reach*.55+pz*w1,midLeaf);
  const t0=vert(cx*reach-px*w2,rise*.94,cz*reach-pz*w2,tipCol);
  const t1=vert(cx*reach+px*w2,rise*.94,cz*reach+pz*w2,tipCol);
  const apex=vert(cx*(reach+.06),rise*.86,cz*(reach+.06),tipCol);
  tri(r0,r1,m1);tri(r0,m1,m0);
  tri(m0,m1,t1);tri(m0,t1,t0);
  tri(t0,t1,apex);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(idx);g.computeVertexNormals();return g;
}

// Clustered weathered limestone / coastal scree stones for shoulder break-up.
function stoneGeometry(T){
 const v=[],rgb=[],idx=[];
 const vert=(x,y,z,c)=>{v.push(x,y,z);rgb.push(...c);return v.length/3-1;};
 const addStone=(ox,oy,oz,rx,ry,rz,yaw,seed)=>{
  const cy=Math.cos(yaw),sy=Math.sin(yaw);
  const baseCol=[.32+.06*hash(seed,1,2),.30+.05*hash(seed,2,3),.26+.04*hash(seed,3,4)];
  const topCol=[baseCol[0]*1.22,baseCol[1]*1.20,baseCol[2]*1.14];
  const botCol=[baseCol[0]*.68,baseCol[1]*.67,baseCol[2]*.64];
  const ring=[];
  const sides=6;
  for(let i=0;i<sides;i++){
   const a=i*(Math.PI*2/sides)+hash(seed,i,5)*.35;
   const rad=.72+.34*hash(seed,i,6);
   const lx=Math.cos(a)*rx*rad,lz=Math.sin(a)*rz*rad;
   ring.push(vert(ox+lx*cy-lz*sy,oy+ry*.15*hash(seed,i,7),oz+lx*sy+lz*cy,botCol));
  }
  const mid=[];
  for(let i=0;i<sides;i++){
   const a=i*(Math.PI*2/sides)+.22+hash(seed,i,8)*.30;
   const rad=.56+.28*hash(seed,i,9);
   const lx=Math.cos(a)*rx*rad,lz=Math.sin(a)*rz*rad;
   mid.push(vert(ox+lx*cy-lz*sy,oy+ry*(.58+.28*hash(seed,i,10)),oz+lx*sy+lz*cy,baseCol));
  }
  const apex=vert(ox+(hash(seed,11,12)-.5)*rx*.25,oy+ry,oz+(hash(seed,12,13)-.5)*rz*.25,topCol);
  for(let i=0;i<sides;i++){
   const j=(i+1)%sides;
   idx.push(ring[i],ring[j],mid[j],ring[i],mid[j],mid[i]);
   idx.push(mid[i],mid[j],apex);
  }
 };
 addStone(0,0,0,.46,.95,.36,.3,1);
 addStone(.34,-.02,.18,.28,.62,.24,1.4,2);
 addStone(-.30,-.03,-.16,.24,.50,.22,-.9,3);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(idx);g.computeVertexNormals();return g;
}

export class VergeDetail{
 constructor(T,root,grassGeometries,grassMaterial,place){
  this.T=T;this.root=root;this.place=place;this.cache=new Map();this.band=null;
  this.obj=new T.Object3D();this.color=new T.Color();
  this.flowers=flowerGeometry(T);
  this.shrubs=shrubGeometry(T);
  this.stones=stoneGeometry(T);
  this.flowerMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const specs=[
   {geo:grassGeometries[0],mat:grassMaterial,cap:1250,name:'Fine green verge'},
   {geo:grassGeometries[1],mat:grassMaterial,cap:1250,name:'Fine straw verge'},
   {geo:this.flowers,mat:this.flowerMat,cap:250,name:'Ochre and ivory flower umbels'},
   {geo:this.shrubs,mat:this.flowerMat,cap:320,name:'Coastal verge shrub rosettes'},
   {geo:this.stones,mat:this.flowerMat,cap:320,name:'Roadside verge stones'}
  ];
  this.meshes=specs.map(s=>{
   const mesh=new T.InstancedMesh(s.geo,s.mat,s.cap);
   mesh.count=0;mesh.name=s.name;
   mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
   mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=false;
   root.add(mesh);return mesh;
  });
 }
 update(z,enabled=true){
  if(!enabled||!Number.isFinite(z)){for(const m of this.meshes){m.visible=false;m.count=0;}this.band=null;this.cache.clear();return;}
  for(const m of this.meshes)m.visible=true;
  const band=Math.floor(z/CELL);if(band===this.band)return;this.band=band;
  const anchor=(band+.5)*CELL;for(const m of this.meshes)m.count=0;
  const emit=(i,x,y,pz,w,h,rot,tr,tg,tb,tx,tz)=>{
   const m=this.meshes[i];if(!m||m.count>=m.instanceMatrix.count)return;
   this.obj.position.set(x,y,pz);this.obj.scale.set(w,h,w);this.obj.rotation.set(tx,rot,tz);this.obj.updateMatrix();
   m.setMatrixAt(m.count,this.obj.matrix);
   this.color.setRGB(tr,tg,tb);m.setColorAt(m.count,this.color);
   m.count++;
  };
  for(let k=band-RADIUS/CELL;k<=band+RADIUS/CELL;k++){
   if(!this.cache.has(k))this.cache.set(k,seedCell(k,this.place));
   for(const p of this.cache.get(k)){
    const [x,y,pz,w,h,rot,slot,bloom,rank,tone,tr=tone,tg=tone,tb=tone,tx=0,tz=0]=p;
    const d=Math.abs(pz-anchor);
    if(slot===0||slot===1){
     // Far LOD: ~one in three persists to 80m; smooth taper avoids popping.
     const far=rank<.36?1-smooth(62,80,d):1-smooth(42,64,d);
     if(far>.04)emit(slot,x,y,pz,w*far,h*far,rot,tr,tg,tb,tx,tz);
     const bf=1-smooth(34,52,d);
     if(bloom&&bf>.04)emit(2,x,y,pz,(.92+rank*.45)*bf,(1.03+rank*.55)*bf,rot,1,1,1,tx*.6,tz*.6);
    }else if(slot===3){
     const sf=rank<.45?1-smooth(56,76,d):1-smooth(38,56,d);
     if(sf>.04)emit(3,x,y,pz,w*sf,h*sf,rot,tr,tg,tb,tx,tz);
    }else if(slot===4){
     const rf=rank<.50?1-smooth(50,68,d):1-smooth(34,52,d);
     if(rf>.04)emit(4,x,y,pz,w*rf,h*rf,rot,tr,tg,tb,tx,tz);
    }
   }
  }
  for(const k of this.cache.keys())if(Math.abs(k-band)>RADIUS/CELL)this.cache.delete(k);
  for(const m of this.meshes){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
 }
 dispose(){
  for(const m of this.meshes){this.root.remove(m);m.dispose();}
  this.flowers.dispose();this.shrubs.dispose();this.stones.dispose();
  this.flowerMat.dispose();this.cache.clear();
 }
}
