/* Local CC0 rock-scan relief for high quality. The two Blender-reduced scans
   are seated against the actual streamed triangle surface. No canvas impostors,
   mountaintop copies, extra shadow draws, third-party URLs or low-mode requests. */
import * as THREE from './vendor/three.module.js';
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),mix=(a,b,f)=>a+(b-a)*f;
// Fragment-space geologic beds project two contiguous, orthobaked source
// scans in metre-scaled layers. Alternating influence, diagonal seams and
// soft, mirrored extension avoid a repeated rectangular photograph.
const bedGL=`uniform sampler2D uCoastBedSample;
vec3 coastBedColor(vec3 p){
 float bend=.22*sin(p.z*.075+p.y*.13)+.085*sin(p.y*.52-p.z*.032);
 vec2 a=vec2(p.z*.137+p.y*.014,p.y*.225+p.z*.010+bend);
 vec2 b=vec2(p.z*.092-p.y*.019,p.y*.157+p.z*.007-.69*bend);
 vec2 aa=1.-abs(fract(a*.5)*2.-1.),bb=1.-abs(fract(b*.5+.31)*2.-1.);
 vec3 ac=texture2D(uCoastBedSample,vec2(.0011+.4978*aa.x,.002+.996*aa.y)).rgb;
 vec3 bc=texture2D(uCoastBedSample,vec2(.5011+.4978*bb.x,.002+.996*bb.y)).rgb;
 float zone=smoothstep(-.64,.72,sin(p.z*.058+p.y*.105)+.65*sin(p.z*.017-p.y*.16));
 return mix(ac,bc,zone);
}
`;
// The reduced scans are rectangular source crops. An asymmetric, rounded
// erosion envelope suppresses the imposed panel boundary without discarding
// the real central stratification. No extra geometry, stochastic shader noise
// or dependent texture fetches.
export function erosionWeight(sx,sy,source,phase){
 const dx=2*(sx-.5)+.14*Math.sin(sy*13.3+phase)+.055*Math.sin(sy*32.9-phase*.8)+(sy-.5)*.18;
 const dy=2*(sy-.51)+.10*Math.sin(sx*15.2-phase)+.04*Math.sin(sx*34.2+phase*.6);
 const d=Math.hypot(dx,dy*.84);
 const t=clamp((1.12-d)/.47,0,1);
 return source*t*t*(3-2*t);
}
const smooth01=t=>{const u=clamp(t,0,1);return u*u*(3-2*u);};
export function decodeCrags(ab){
 const b=new Uint8Array(ab);if(b.length<32||b.length>550000||String.fromCharCode(...b.subarray(0,8))!=='CRAGV012')throw Error('Invalid coastal mesh');
 const dv=new DataView(ab);let off=8;const out=[];
 for(let i=0;i<2;i++){if(off+8>b.length)throw Error('Truncated coastal mesh');const nv=dv.getUint32(off,true),ni=dv.getUint32(off+4,true);off+=8;
  if(nv<200||nv>12000||ni%3||ni<300||ni>18000||off+nv*12+ni*2>b.length)throw Error('Invalid coastal mesh counts');
  const a=new Uint16Array(ab,off,nv*6);off+=nv*12;const ix=new Uint16Array(ab,off,ni);off+=ni*2;
  for(const j of ix)if(j>=nv)throw Error('Invalid coastal mesh index');out.push({a,ix,nv});
 }
 if(off!==b.length)throw Error('Coastal mesh suffix');return out;
}
// For fixed Z, the A-B-D/B-C-D terrain grid consists of two linear
// segments per quad. This inverts that real contour, avoiding a separately
// guessed wall plane or interpolation of an unrelated analytic ground.
function sample(t,p,z,targetFrac){
 const s=t.terrainStride,step=t.terrainStep,j=clamp(Math.floor((z-t.id*192)/step),0,t.terrainCount-1),f=clamp((z-t.id*192)/step-j,0,1),a0=j*s*3,b0=a0+s*3;
 const inter=(a,b,k)=>mix(p[a+k],p[b+k],f);
 let toe=inter(a0+14*3,b0+14*3,1),top=toe,topX=0;
 for(let i=15;i<=26;i++){const ay=inter(a0+i*3,b0+i*3,1);if(ay>top){top=ay;topX=inter(a0+i*3,b0+i*3,0);}}
 const y=mix(toe,top,targetFrac);
 for(let i=13;i<27;i++){
  const a=a0+i*3,b=b0+i*3,d=a+3,c=b+3,x0=inter(a,b,0),y0=inter(a,b,1),xd=inter(d,b,0),yd=inter(d,b,1),x1=inter(d,c,0),y1=inter(d,c,1);
  if(y0<=y&&yd>=y&&yd>y0+1e-8)return [mix(x0,xd,(y-y0)/(yd-y0)),y,top-toe];
  if(yd<=y&&y1>=y&&y1>yd+1e-8)return [mix(xd,x1,(y-yd)/(y1-yd)),y,top-toe];
 }
 return [topX,y,top-toe];
}
// Independent height query at the final displaced X. A folded shelf may
// dip again behind its first high contour: do not assume X-inset means burial.
function groundAt(t,p,x,z){
 const s=t.terrainStride,step=t.terrainStep,j=clamp(Math.floor((z-t.id*192)/step),0,t.terrainCount-1),f=clamp((z-t.id*192)/step-j,0,1),r=j*s*3,n=r+s*3;
 for(let i=11;i<28;i++){const a=r+i*3,b=n+i*3,d=a+3,c=b+3,lo=mix(p[a],p[b],f),hi=mix(p[d],p[c],f);if(x<lo-1e-7||x>hi+1e-7)continue;
  const diag=mix(p[d],p[b],f),yD=mix(p[d+1],p[b+1],f);if(x<=diag)return mix(mix(p[a+1],p[b+1],f),yD,clamp((x-lo)/Math.max(1e-7,diag-lo),0,1));
  return mix(yD,mix(p[d+1],p[c+1],f),clamp((x-diag)/Math.max(1e-7,hi-diag),0,1));}return -Infinity;
}
// The low-relief perimeter uses the adjoining real terrain's interpolated
// normal, at the same X/Z on the same two triangles used by groundAt.
// It fades to the actual scan normal in the central exposed relief.
function hostNormalAt(t,p,n,x,z){
 const stride=t.terrainStride,step=t.terrainStep,j=clamp(Math.floor((z-t.id*192)/step),0,t.terrainCount-1),f=clamp((z-t.id*192)/step-j,0,1),r=j*stride*3,next=r+stride*3;
 for(let i=11;i<28;i++){
  const a=r+i*3,b=next+i*3,d=a+3,c=b+3,lo=mix(p[a],p[b],f),hi=mix(p[d],p[c],f);
  if(x<lo-1e-7||x>hi+1e-7)continue;
  const diag=mix(p[d],p[b],f),left=x<=diag;
  const u=left?clamp((x-lo)/Math.max(1e-7,diag-lo),0,1):clamp((x-diag)/Math.max(1e-7,hi-diag),0,1);
  const out=[0,1,2].map(k=>{const e=mix(n[d+k],n[b+k],f);return left?mix(mix(n[a+k],n[b+k],f),e,u):mix(e,mix(n[d+k],n[c+k],f),u);});
  const size=Math.hypot(...out);return size>1e-7?out.map(v=>v/size):null;
 }
 return null;
}
export class CoastalCrags{
 constructor(world,env){this.w=world;this.env=env;this.loaded=false;this.done=false;this.requested=false;this.tiles=new Map();this.maps=[];this.zone=Infinity;this.job=null;this.cancelJob=null;this.ctl=null;this.samples=null;this.mat=null;}
 _load(){
  if(this.loaded||this.requested||typeof document==='undefined'||this.w.quality!=='high'||this.done)return;this.requested=true;this.ctl=new AbortController();
  const url=n=>new URL('./assets/environment/'+n,import.meta.url).href;
  const get=(f,srgb)=>new Promise((ok,fail)=>{const l=new THREE.TextureLoader(),map=l.load(url(f),t=>{if(this.done){fail(Error('Disposed'));return;}if(t.image.width!==(f.includes('-beds')?1024:2048)||t.image.height!==(f.includes('-beds')?512:1024)){fail(Error('Invalid atlas'));return;}
    t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;t.anisotropy=4;ok(t);},undefined,fail);this.maps.push(map);});
  Promise.all([fetch(url('coastal-crags.bin'),{signal:this.ctl.signal}).then(r=>{if(!r.ok)throw Error('Missing coastal mesh');return r.arrayBuffer();}).then(decodeCrags),
   get('coastal-crags-color.webp',true),get('coastal-crags-normal.webp',false),get('coastal-crags-beds.webp',true)]).then(([a,c,n,b])=>{if(!this.done)this.attach(a,c,n,b);}).catch(()=>{/* Existing host wall is always valid and stays visible. */});
 }
 attach(data,color,normal,beds){
  if(this.done||this.loaded)return false;this.samples=data;const u=this.w._photoUniforms;
  if(!beds)return false;u.uCoastBedSample={value:beds};
  this.hostCompile=this.w.landMat.onBeforeCompile;this.hostKey=this.w.landMat.customProgramCacheKey;
  this.w.landMat.onBeforeCompile=(sh,renderer)=>{this.hostCompile.call(this.w.landMat,sh,renderer);
   sh.uniforms.uCoastBedSample=u.uCoastBedSample;sh.fragmentShader=bedGL+sh.fragmentShader;
   const mark='diffuseColor.rgb=mix(diffuseColor.rgb,bedrock*slate,cliffStrength*.90);';
   sh.fragmentShader=sh.fragmentShader.replace(mark,mark+`\n vec3 strata=coastBedColor(vCoastP);
    vec3 field=vec3(.303,.287,.245)*clamp(strata/vec3(.232,.227,.196),vec3(.33),vec3(2.34));
    diffuseColor.rgb=mix(diffuseColor.rgb,field,cliffStrength*.76);`);};
  this.w.landMat.customProgramCacheKey=()=>'coast-land-strata-v12-'+this.hostKey.call(this.w.landMat);this.w.landMat.needsUpdate=true;
  this.mat=new THREE.MeshStandardMaterial({color:0xffffff,map:color,normalMap:normal,roughness:1,metalness:0,side:THREE.DoubleSide,envMapIntensity:.10});this.mat.normalScale.set(.62,.62);
  this.mat.onBeforeCompile=s=>{Object.assign(s.uniforms,u);s.vertexShader='attribute float coastEmbed; varying float vEmbed; varying vec3 vCoastCragP;\n'+s.vertexShader;
   s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCoastCragP=(modelMatrix*vec4(transformed,1.)).xyz; vEmbed=coastEmbed;');
   s.fragmentShader=bedGL+'varying float vEmbed; varying vec3 vCoastCragP; uniform sampler2D uCoastCliffAlbedo; uniform float uCoastCliffMix;\n'+s.fragmentShader;
   s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    if(uCoastCliffMix>.001){vec3 p=vCoastCragP;vec2 uv=vec2(p.z+p.y*.075,p.y+p.x*.039)*.39;
     vec3 host=mix(texture2D(uCoastCliffAlbedo,uv).rgb,texture2D(uCoastCliffAlbedo,uv*.348+vec2(.31,.63)).rgb,.27);
     vec3 matched=vec3(.345,.323,.273)*clamp(host/vec3(.134,.10945,.0907),vec3(.34),vec3(2.3));
     vec3 field=vec3(.303,.287,.245)*clamp(coastBedColor(p)/vec3(.232,.227,.196),vec3(.33),vec3(2.34)); matched=mix(matched,field,.76);
     diffuseColor.rgb=mix(diffuseColor.rgb,matched,uCoastCliffMix*(1.-.74*smoothstep(.13,.82,vEmbed)));
    }`);
   s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    normal=normalize(mix(nonPerturbedNormal,normal,smoothstep(.14,.84,vEmbed)));
   `);};this.mat.customProgramCacheKey=()=>'coast-crag-eroded-v15-a';
  this.loaded=true;this.sync(this.w.zone);return true;
 }
 make(t){
  if(t.mobile||['village','viaduct'].includes(t.feature))return null;
  const mesh=t.group.children.find(m=>m.material===this.w.landMat),host=mesh?.geometry.attributes.position.array,hostNormals=mesh?.geometry.attributes.normal.array;if(!host||!hostNormals)return null;
  const {h2,roadX,rightCut}=this.env;const pos=[],uv=[],weight=[],blend=[],inds=[],stats=[];const id=t.id,z0=id*192;
  for(let j=0;j<5;j++){
   const r=k=>h2(id,j,20400+k),center=z0+19+j*38+(r(1)-.5)*5;
   const width=Math.min(2*(center-z0-1),2*(z0+191-center),15+12*r(2)),cut=rightCut(center);
   if(width<12||cut.weight<.40||cut.weight*cut.height<5.5)continue;
   const sel=(Math.floor(r(7)*7)+j)&1,src=this.samples[sel],base=pos.length/3;
   const reversed=r(3)>.5,full=.45+.28*r(4),lo=-.14-.06*r(5),tilt=(r(8)-.5)*.048,bulge=.52+.53*r(9),maxOut=.92+.43*r(10),phase=r(11)*Math.PI*2;
   let minClear=Infinity,maxVisible=0,edgeBurial=Infinity,below=0,minSpan=Infinity;
   for(let i=0;i<src.nv;i++){
    const k=i*6,sx=src.a[k]/65535,sy=src.a[k+1]/65535,sd=src.a[k+2]/65535,ew=erosionWeight(sx,sy,src.a[k+5]/65535,phase);
    const z=center+(sx-.5)*(reversed?-width:width),fx=clamp(lo+sy*full+tilt*(sx-.5),.008,.976);
    const [hx,yy,span]=sample(t,host,z,fx),y=yy+Math.min(0,lo+sy*full+tilt*(sx-.5))*span;minSpan=Math.min(minSpan,span);
    // Edges lie behind native terrain (positive X). Depressed cracks can
    // also expose the host. No rectangular cards or offsets into the road.
    const inset=.32+.10*(1.-sy);let d=ew*(.26+bulge*(sd-.23)+.12*Math.sin(sy*5.7+sx*3.1))-inset*(1-ew);
    d=Math.min(d,maxOut);const x=Math.max(roadX(z)+9.18,hx-d);
    let anchored=y;if(ew<.33){const real=groundAt(t,host,x,z),k=1-clamp((ew-.025)/.305,0,1),drape=k*k*(3.-2.*k);
      if(Number.isFinite(real))anchored=mix(y,Math.min(y,real-.46),drape);
    }
    pos.push(x,anchored,z);uv.push(src.a[k+3]/65535,src.a[k+4]/65535);weight.push(ew);blend.push(ew*smooth01((hx-x-.02)/.50));
    minClear=Math.min(minClear,x-roadX(z)-7.5);maxVisible=Math.max(maxVisible,hx-x);if(ew<.01)edgeBurial=Math.min(edgeBurial,x-hx);if(x>=hx)below++;
   }
   for(let i=0;i<src.ix.length;i+=3){const ia=base+src.ix[i],ib=base+src.ix[i+1],ic=base+src.ix[i+2];if(reversed)inds.push(ia,ic,ib);else inds.push(ia,ib,ic);}
   stats.push({sel,center,width,minClear,maxVisible,edgeBurial,below,total:src.nv,minSpan});
  }
  if(!inds.length)return null;
  // A long outer triangle could span a recess even when both its vertices
  // are buried. Sink just that outer ridge below every sampled intervening
  // face, taking the maximum correction once per vertex to avoid accumulation.
  const sinks=new Float32Array(weight.length),checked=new Set();
  for(let k=0;k<inds.length;k+=3)for(let c=0;c<3;c++){
   const a=inds[k+c],b=inds[k+(c+1)%3];if(weight[a]>.012||weight[b]>.012)continue;
   const key=Math.min(a,b)*weight.length+Math.max(a,b);if(checked.has(key))continue;checked.add(key);
   const ai=3*a,bi=3*b,span=Math.hypot(pos[bi]-pos[ai],pos[bi+2]-pos[ai+2]);
   const steps=Math.min(72,Math.max(8,Math.ceil(span/.12))),margin=.23;let sink=0;
   for(let j=1;j<steps;j++){const f=j/steps,x=mix(pos[ai],pos[bi],f),z=mix(pos[ai+2],pos[bi+2],f),y=mix(pos[ai+1],pos[bi+1],f),surface=groundAt(t,host,x,z);
     if(Number.isFinite(surface))sink=Math.max(sink,y-surface+margin);}
   sinks[a]=Math.max(sinks[a],sink);sinks[b]=Math.max(sinks[b],sink);
  }
  for(let i=0;i<sinks.length;i++)pos[i*3+1]-=sinks[i];const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('coastEmbed',new THREE.Float32BufferAttribute(blend,1));g.setIndex(inds);g.computeVertexNormals();
  const normals=g.attributes.normal.array,positions=g.attributes.position.array;
  for(let i=0;i<blend.length;i++){
   const fade=1-smooth01((blend[i]-.12)/.67);if(fade<.003)continue;
   const k=i*3,hn=hostNormalAt(t,host,hostNormals,positions[k],positions[k+2]);if(!hn)continue;
   const same=normals[k]*hn[0]+normals[k+1]*hn[1]+normals[k+2]*hn[2]>=0?1:-1;
   for(let c=0;c<3;c++)normals[k+c]=mix(normals[k+c],hn[c]*same,fade);
   const len=Math.hypot(normals[k],normals[k+1],normals[k+2]);if(len>1e-7)for(let c=0;c<3;c++)normals[k+c]/=len;
  }
  g.computeBoundingSphere();
  const m=new THREE.Mesh(g,this.mat);m.name='Photogrammetry · coastal quarry beds';m.castShadow=false;m.receiveShadow=true;m.userData.cragSites=stats;m.matrixAutoUpdate=false;m.updateMatrix();this.w.root.add(m);return m;
 }
 _clearJob(){if(this.job!==null){this.cancelJob?.(this.job);this.job=null;this.cancelJob=null;}}
 _stream(){
  const next=()=>{for(let id=this.zone;id>=this.zone-2;id--)if(!this.tiles.has(id)&&this.w.tiles.has(id))return id;return null;};
  if(!this.loaded||this.done||this.w.quality!=='high'||!Number.isFinite(this.zone)||next()===null||this.job!==null)return;
  if(typeof window==='undefined'){for(let id=next();id!==null;id=next())this.tiles.set(id,this.make(this.w.tiles.get(id)));return;}
  // Rest of High stays playable during local decoding. Never mount all
  // three scan batches on the same player's animation tick.
  const pump=deadline=>{this.job=null;this.cancelJob=null;if(this.done||this.w.quality!=='high')return;
   if(deadline&&!deadline.didTimeout&&deadline.timeRemaining()<9){this._stream();return;}
   const id=next();if(id!==null)this.tiles.set(id,this.make(this.w.tiles.get(id)));this._stream();};
  if(typeof window.requestIdleCallback==='function'){
   this.cancelJob=x=>window.cancelIdleCallback(x);this.job=window.requestIdleCallback(pump,{timeout:600});
  }else{this.cancelJob=x=>clearTimeout(x);this.job=setTimeout(()=>pump(null),25);}
 }
 sync(zone){
  if(this.done)return;this.zone=zone;const high=this.w.quality==='high';
  const wanted=id=>high&&this.w.tiles.has(id)&&id>=zone-2&&id<=zone;
  for(const [id,m] of this.tiles)if(!wanted(id)){if(m){this.w.root.remove(m);m.geometry.dispose();}this.tiles.delete(id);}
  if(!high){this._clearJob();return;}this._load();this._stream();
 }
 dispose(){if(this.done)return;this.done=true;this._clearJob();this.ctl?.abort();for(const m of this.tiles.values())if(m){this.w.root.remove(m);m.geometry.dispose();}this.tiles.clear();this.samples=null;if(this.hostCompile){this.w.landMat.onBeforeCompile=this.hostCompile;this.w.landMat.customProgramCacheKey=this.hostKey;this.w.landMat.needsUpdate=true;}if(this.w._photoUniforms.uCoastBedSample)this.w._photoUniforms.uCoastBedSample.value=null;for(const t of this.maps)t.dispose();this.maps=[];this.mat?.dispose();}
}
