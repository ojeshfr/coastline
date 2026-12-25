
/* Macro substrate weights derived from the actual authored canopy and
   succession beds. No new plants, terrain probes, height or color writes. */
const CELL=8,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
function crownGrid(tile,roadX,z0){
 const grid=new Map(),baseX=roadX(z0),key=(x,z)=>x*128+z;
 let crowns=0,lobes=0;
 function insert(x,z,ux,uz,rx,rz,kind,amount=1,dry=0){
  const r=Math.max(rx,rz),e={x,z,ux,uz,ix:1/(rx*rx),iz:1/(rz*rz),kind,amount,dry};
  for(let i=Math.floor((x-r-baseX)/CELL);i<=Math.floor((x+r-baseX)/CELL);i++)for(let j=Math.floor((z-r-z0)/CELL);j<=Math.floor((z+r-z0)/CELL);j++){
   const k=key(i,j);let items=grid.get(k);if(!items)grid.set(k,items=[]);items.push(e);
  }
 }
 // Source-scaled canopy envelope and soft organic litter halo; mature
 // canopy dominates, existing substantial hazels contribute only lightly.
 for(const [slot,x,,z,w,h,yaw] of [...tile.plants,...(tile.landmarkGroves?.members||[])]){
  if(slot>=6||slot===5&&h<1.35||slot<5&&h<4)continue;
  const o=x-roadX(z);if(o<8.6||o>123)continue;
  const shrub=slot===5,broad=slot<3,r=shrub?clamp(w*.52+1.1,1.4,4.9):clamp(w*.56+(broad?2.35:1.85),2.5,13);
  insert(x,z,Math.cos(yaw),Math.sin(yaw),r*(broad?1.05:.95),r*(broad?.92:1.02),'crown',shrub?.25:1);crowns++;
 }
 for(const p of tile.successionCover?.patches||[]){
  const [ux,uz]=p.contour,[rx,rz]=p.radii,wet=p.wetCount/Math.max(1,p.count);
  insert(p.centerX,p.centerZ,ux,uz,rx+1.65,rz+1.15,'lobe',p.kind==='dry'?0:.42+.58*wet,p.kind==='dry'?.85:.12*(1-wet));lobes++;
 }
 return {grid,baseX,key,crowns,lobes};
}
function field(index,x,z,z0,out){
 const items=index.grid.get(index.key(Math.floor((x-index.baseX)/CELL),Math.floor((z-z0)/CELL)));
 if(!items){out[0]=out[1]=out[2]=out[3]=0;return;}
 let canopy=0,wet=0,dry=0;
 for(const p of items){
  const dx=x-p.x,dz=z-p.z,u=dx*p.ux+dz*p.uz,v=dx*p.uz-dz*p.ux,dd=u*u*p.ix+v*v*p.iz;
  if(dd>=1.0)continue;
  const k=1-smooth(.15,1.0,dd);
  if(p.kind==='crown')canopy=1-(1-canopy)*(1-k*p.amount);
  else{wet=Math.max(wet,k*p.amount);dry=Math.max(dry,k*p.dry);}
 }
 out[0]=canopy;out[1]=wet;out[2]=dry;out[3]=items.length;
}
// Use the already built, nonuniform terrain row around the vertex. No
// extra terrainHeight or tileSurface queries; curvature is a modest
// topographic suitability cue, not a simulated flow or drainage field.
function shape(p,i,row,col,stride,rows,out){
 const a=Math.max(0,col-1),b=Math.min(stride-1,col+1),l=3*(row*stride+a),r=3*(row*stride+b),
 up=3*(Math.max(0,row-1)*stride+col),down=3*(Math.min(rows-1,row+1)*stride+col),c=i*3;
 const x=p[c],y=p[c+1],span=Math.max(.001,p[r]-p[l]),zspan=Math.max(.001,p[down+2]-p[up+2]);
 const gx=(p[r+1]-p[l+1])/span,gz=(p[down+1]-p[up+1])/zspan;
 const xChord=mix(p[l+1],p[r+1],clamp((x-p[l])/span)),zChord=(p[up+1]+p[down+1])*.5;
 out[0]=Math.sqrt(gx*gx+gz*gz);out[1]=clamp((xChord+zChord)*.5-y,-.45,.45);
}
// Forest and sward use different source maps, so a genuinely dominant
// substrate matters more than increasing both old belt weights together.
export function woodlandSubstrateWeights(forest,sward,climate,canopy,wet,dry,hollow,out=[0,0]){
 const peak=Math.max(forest,sward),cover=clamp(canopy*(.91+.18*sward));
 const island=smooth(.14,.78,sward),moisture=.68+.32*climate,open=1-cover;
 const growth=clamp((.50+.43*island+.10*clamp(.5+hollow)) * moisture+.25*wet-.18*dry,.25,.98);
 out[0]=clamp(peak*(.12+.84*cover));out[1]=clamp(peak*(.12+open*(.26+.62*growth)+.08*wet*open)*(1-.09*dry));return out;
}
export function refineWoodlandSubstrate(tile,z0,roadX,water,allowed){
 const land=tile.ground;if(tile.mobile||!land?.floor||!land.sward||!land.cliff||tile.feature&&tile.feature!=='grove'||tile.cottage||tile.beacon||tile.yacht)return null;
 const stride=tile.terrainStride,rows=tile.terrainCount+1,p=land.p,f=land.floor,s=land.sward,cl=land.cliff;
 if(p.length!==3*stride*rows||s.length!==2*stride*rows||f.length!==2*stride*rows||cl.length!==f.length)return null;
 // Most non-woodland High tiles exit before building a local grid.
 let potential=false;for(let i=0;i<f.length;i+=2)if(f[i]>.23){potential=true;break;}
 if(!potential)return null;
 const index=crownGrid(tile,roadX,z0);if(index.crowns<5)return null;
 const retain=[...(tile.retainingSites||[]),...(tile.retainingSite?[tile.retainingSite]:[])].filter(q=>Number.isFinite(q?.start+q?.end+q?.off));
 let vertices=0,checks=0,maxCell=0;
 // Scratch scalars are allocated once per tile, not per vertex. Marker
 // storage is separate until the existing interleaved attribute is packed.
 const terrain=[0,0],a=[0,0,0,0],weights=[0,0],marker=new Float32Array(stride*rows);
 for(let j=0;j<rows;j++){
  const z=p[j*stride*3+2],local=z-z0,seam=smooth(3,14,local)*(1-smooth(178,189,local));if(seam<=0)continue;
  const rx=roadX(z);
  for(let n=0;n<stride;n++){
   const i=j*stride+n,o=p[i*3]-rx,y=p[i*3+1],forest=f[i*2],gravel=f[i*2+1],sward=s[i*2],climate=s[i*2+1],cut=cl[i*2];
   if(o<=11.4||o>=105||y<=water+1||forest<=.14||sward<=.02||gravel>.025||cut>=.045||!allowed(o,z))continue;
   let blocked=false;for(const q of retain)if(z>q.start-3&&z<q.end+3&&Math.abs(o-q.off)<3.1){blocked=true;break;}if(blocked)continue;
   const baseGate=seam*smooth(11.4,15.2,o)*(1-smooth(82,105,o))*smooth(.14,.39,forest)*smooth(.02,.11,sward);
   if(baseGate<.003)continue;
   shape(p,i,j,n,stride,rows,terrain);if(terrain[0]>=.83)continue;
   const gate=baseGate*(1-smooth(.45,.83,terrain[0]))*(1-smooth(.002,.045,cut));
   if(gate<.003)continue;
   field(index,p[i*3],z,z0,a);checks+=a[3];maxCell=Math.max(maxCell,a[3]);
   woodlandSubstrateWeights(forest,sward,climate,a[0],a[1],a[2],terrain[1],weights);
   f[i*2]=mix(forest,weights[0],gate);s[i*2]=mix(sward,weights[1],gate);marker[i]=gate;
   vertices++;
  }
 }
 if(vertices)land.habitat=marker;return vertices?{vertices,checks,maxCell,crowns:index.crowns,lobes:index.lobes}:null;
}
