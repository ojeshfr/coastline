// Stamped W-shaped visual beam: height above road, inset toward traffic, tint.
export const W_PROFILE=Object.freeze([
  [.64,0,.79],[.657,.024,.89],[.703,.088,.97],[.734,.088,.94],[.793,.018,.76],
  [.852,.088,.96],[.883,.088,.92],[.932,.024,.86],[.95,0,.91]
].map(Object.freeze));

export const RAIL_LAP_WIDTH=.055;
const LAP_GAIN=Object.freeze([.75,.80,.82,.77,.75,.80,.82,.77]);
const f32=Math.fround,lerp=(a,b,t)=>a.map((x,k)=>x+(b[k]-x)*t);
const norm32=n=>{const r=1/(Math.sqrt(n[0]*n[0]+n[1]*n[1]+n[2]*n[2])||1);return n.map(x=>f32(x*r));};
// Exactly reproduce the previous indexed quad's Float32 normal accumulation
// (A,B,D then B,C,D). The narrow lap cannot alter the original fold shading.
function oldQuadNormals(points){
 const p=points.map(a=>a.map(f32)),cross=(i,j,k)=>{const u=p[k].map((x,n)=>x-p[j][n]),v=p[i].map((x,n)=>x-p[j][n]);return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];};
 const n0=cross(0,1,3),n1=cross(1,2,3),first32=x=>f32(0+x),a=norm32(n0.map(first32)),c=norm32(n1.map(first32)),shared=norm32(n0.map((x,k)=>f32(first32(x)+n1[k])));return [a,shared,c,shared];
}
export function appendRailLap(batch,a,b,c,d,color,edgeColor){
 const span=Math.hypot(b[0]-a[0],b[2]-a[2]);if(!Number.isFinite(span)||span<.20){batch.face(a,b,c,d,color);return false;}
 const t=1-RAIL_LAP_WIDTH/span,e=lerp(a,b,t),f=lerp(d,c,t);
 // At extremely distant coordinates the Float32 cut could quantize away.
 // Keep that original strip exactly instead of emitting a degenerate joint.
 if(f32(e[2])===f32(a[2])||f32(e[2])===f32(b[2])){batch.face(a,b,c,d,color);return false;}
 const first=batch.v(a,color);batch.v(b,edgeColor);batch.v(c,edgeColor);batch.v(d,color);batch.v(e,color);batch.v(f,color);
 batch.q(first,first+4,first+5,first+3);batch.q(first+4,first+1,first+2,first+5);
 const n=oldQuadNormals([a,b,c,d]),nE=norm32(lerp(n[0],n[1],t)),nF=norm32(lerp(n[3],n[2],t));
 (batch.railLapNormals??=[]).push([first,[...n.flat(),...nE,...nF]]);
 return true;
}

export function addHighRail(batch,{begin,end,off,at,roadX,roadY,terrainAt,sc,scenicKind,box,mult}){
  const sign=Math.sign(off),step=6;
  const point=(z,part)=>[roadX(z)+at(z)-part[1]*sign,roadY(z)+part[0],z];
  for(let z=begin;z<end-.01;z+=step){
    const z1=Math.min(z+step,end);
    for(let i=0;i<W_PROFILE.length-1;i++){
      const p=W_PROFILE[i],q=W_PROFILE[i+1],t=(p[2]+q[2])*.5;
      appendRailLap(batch,point(z,p),point(z1,p),point(z1,q),point(z,q),mult(sc.steel,t),mult(sc.steel,t*LAP_GAIN[i]));
    }
    const u=[.95,.003],v=[.95,-.024];
    batch.face(point(z,u),point(z1,u),point(z1,v),point(z,v),mult(sc.white,.79));
    for(const along of [1.2,4.2]){
      const zp=z+along;if(zp>=z1)continue;
      const ro=at(zp),py=roadY(zp),tile=Math.floor(zp/192);
      const onDeck=scenicKind(tile)==='viaduct'&&Math.abs(zp-(tile+.5)*192)<=60&&Math.abs(ro)<8.42;
      const po=ro+(onDeck?-.08:.11)*sign,base=onDeck?py-.08:Math.min(py-.08,terrainAt(batch,po,zp)-.12),cap=py+.84;
      box(batch,roadX(zp)+po,(base+cap)*.5,zp,.105,cap-base,.15,sc.post);
      const center=roadX(zp)+ro+.042*sign;
      box(batch,center,py+.793,zp,.12,.16,.15,mult(sc.post,.94));
      const bx=roadX(zp)+ro-.024*sign,sz=.023;
      batch.face([bx,py+.793-sz,zp-sz],[bx,py+.793-sz,zp+sz],[bx,py+.793+sz,zp+sz],[bx,py+.793+sz,zp-sz],mult(sc.white,.80));
    }
    if(Math.abs(Math.floor(z/step))%3===0){
      const p=point(z,[.84,.101]);
      box(batch,p[0],p[1],p[2],.055,.065,.17,mult(sc.white,.97));
    }
  }
}
