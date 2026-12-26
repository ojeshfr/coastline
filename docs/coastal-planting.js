// Vegetation sits in air/salt-exposure bands, not in a uniform roadside hedge.
// Candidate coordinates are in metres along the same gameplay road. These
// functions are called only while building a High tile, never per frame.
export function hillsideCanopyField(offset,z){
 return Math.max(0,Math.min(1,.50+.28*Math.sin(z*.048+offset*.064+1.7)+.16*Math.cos(z*.027-offset*.118-.9)+.06*Math.sin(z*.107+offset*.19)));
}
// Counter-based (independent of the base game's random stream). Dense hills
// leave irregular clearings; sea-facing crowns are low, inland hollows tall.
export function coastalCandidates(id,z0,h2,zoneAt) {
 const cards=[];
 const add=(slot,off,z,h,w,seed,kind)=>cards.push({slot,off,z,h,w,angle:h2(id,seed,9713)*Math.PI*2,tint:.84+.15*h2(id,seed,9714),kind});
 const zones=[[38,35,69,0],[32,68,116,1],[32,19,57,2],[44,12.2,30,3],[36,-31,-11.3,4],[27,25,101,5]];
 for(const [count,min,max,layer] of zones){for(let i=0;i<count;i++){
  const n=61*layer+i,z=z0+192*(i+.17+.66*h2(id,n,9700))/count;
  const {wood,region,village,bridge,edge}=zoneAt(z);
  if(bridge>.08||village>.12)continue;
  const dry=layer===4,shelter=layer===5;
  if(dry){if(region.exposure<.53||h2(id,n,9707)>.63*region.exposure)continue;}
  else if(shelter){if(wood>.40||region.exposure>.77||region.moisture<.37||h2(id,n,9707)>.53*region.moisture)continue;}
  else if(wood<.47||h2(id,n,9707)>.49+.48*wood)continue;
  let off=min+(max-min)*h2(id,n,9701)+(layer<2?4.5:1)*Math.sin(z*.031+.61);
  if(dry&&off < -edge+1.3)continue;
  const island=hillsideCanopyField(off,z);
  if(island<(dry?.46:shelter?.40:layer===3?.42:.25))continue;
  const p=h2(id,n,9702),j=h2(id,n,9703);let slot,h,w,kind;
  if(dry){slot=5;h=.59+1.35*j;w=h*(1.18+.54*p);kind='headland scrub';}
  else if(shelter){slot=p<.60?5:p<.85?0:4;h=slot===5?1.2+2.25*j:5.8+4.1*j;w=h*(slot===5?1.32:slot===4?.64:1.08);kind='sheltered hollow';}
  else if(layer>=2){slot=5;h=(layer===2?1.27:.72)+(layer===2?2.10:1.20)*j;w=h*(1.15+.38*p);kind='woodland understory';}
  else{const conifer=layer===1?.67:.39;slot=p<conifer?(island>.60?3:4):(p>.93?0:p>.72?1:2);h=(layer===1?12.5:9.7)+(layer===1?6.23:5.71)*j;w=h*(slot===0?.96:slot===1?.90:slot===2?.74:slot===3?.61:.64);kind=layer===1?'hillside back':'hillside mid';}
  add(slot,off,z,h,w,n,kind);
 }}
 // Bounded High-only clustered low green shrub/grass-like clumps on the
 // livable coastal verge (including semi-exposed and sheltered pockets).
 // Separate counter-based seed namespace keeps existing layers 0..5 exact.
 const vergeSides=[
  {side:-1,clusters:5,perCluster:5,layer:6,kind:'coastal verge scrub'},
  {side:1,clusters:5,perCluster:5,layer:7,kind:'landward verge scrub'}
 ];
 for(const {side,clusters,perCluster,layer,kind} of vergeSides){
  for(let c=0;c<clusters;c++){
   const cn=97*layer+c*13;
   const cz=z0+192*(c+.14+.72*h2(id,cn,9800))/clusters;
   const anchor=zoneAt(cz);
   if(anchor.bridge>.08||anchor.village>.12)continue;
   const woodFactor=side>0&&anchor.wood>.55?.45:1;
   const pocketKeep=side<0?.86:.88;
   if(h2(id,cn,9801)>pocketKeep*woodFactor)continue;
   const shelterBoost=1-.32*anchor.region.exposure+.28*anchor.region.moisture;
   const span=side<0?Math.max(0,anchor.edge-1.3-9.35):12.5;
   if(side<0&&span<1.1)continue;
   const centerOff=side<0?-(9.45+span*(.12+.72*h2(id,cn,9802))):9.45+span*(.08+.76*h2(id,cn,9802));
   const pocketField=hillsideCanopyField(centerOff,cz);
   const minPocket=side<0?(anchor.region.exposure>.53?.28:.24):.26;
   if(pocketField<minPocket)continue;
   for(let j=0;j<perCluster;j++){
    const n=cn*17+j;
    const isAnchor=j<2&&h2(id,n,9803)<.62;
    const boost=Math.min(1.08,Math.max(.80,shelterBoost));
    const h=isAnchor?(.68+.46*h2(id,n,9804))*boost:(.38+.38*h2(id,n,9804))*boost;
    const w=h*(isAnchor?(1.26+.42*h2(id,n,9805)):(1.38+.52*h2(id,n,9805)));
    const z=cz+(h2(id,n,9806)-.5)*(isAnchor?8.4:13.6);
    if(z<z0+.5||z>z0+191.5)continue;
    const {wood,region,village,bridge,edge}=zoneAt(z);
    if(bridge>.08||village>.12)continue;
    const keepProb=Math.min(.94,(side<0?.58+.22*region.moisture+.12*(1-Math.abs(region.exposure-.55)):.64+.20*region.moisture)*(wood>.55&&side>0?.58:1));
    if(h2(id,n,9807)>keepProb)continue;
    const rawOff=centerOff+(h2(id,n,9808)-.5)*(isAnchor?3.6:6.2);
    const minClear=8.3+w*.57+.05;
    const off=side<0?Math.min(-minClear,rawOff):Math.max(minClear,Math.min(25.5,rawOff));
    if(side<0&&off<-edge+1.3)continue;
    const island=hillsideCanopyField(off,z);
    if(island<(side<0?.30:.32))continue;
    const tint=.78+.26*h2(id,n,9809);
    cards.push({slot:5,off,z,h,w,angle:h2(id,n,9810)*Math.PI*2,tint,kind});
   }
  }
 }
 return cards;
}
// Hash mature trunks + substantial shrubs, not every blade. Keeps deterministic
// minimum spacing across the in-tile candidate population at bounded cost.
export function createStemIndex(plants){
 const cells=new Map(),key=(x,z)=>Math.floor(x/8)+','+Math.floor(z/8);
 function put(x,z,r){const k=key(x,z),c=cells.get(k);if(c)c.push([x,z,r]);else cells.set(k,[[x,z,r]]);}
 for(const [slot,x,,z,width,height] of plants)if(slot<5||slot===5&&height>1.05)put(x,z,Math.min(3.75,width*(slot<5?.18:.21)));
 return {accept(x,z,r){const ix=Math.floor(x/8),iz=Math.floor(z/8);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const group=cells.get((ix+a)+','+(iz+b));if(group)for(const [px,pz,pr] of group)if((x-px)**2+(z-pz)**2<(r+pr)**2)return false;}put(x,z,r);return true;}};
}
