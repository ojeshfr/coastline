// Stamped W-shaped visual beam: height above road, inset toward traffic, tint.
export const W_PROFILE=Object.freeze([
  [.64,0,.79],[.657,.024,.89],[.703,.088,.97],[.734,.088,.94],[.793,.018,.76],
  [.852,.088,.96],[.883,.088,.92],[.932,.024,.86],[.95,0,.91]
].map(Object.freeze));

export function addHighRail(batch,{begin,end,off,at,roadX,roadY,terrainAt,sc,scenicKind,box,mult}){
  const sign=Math.sign(off),step=6;
  const point=(z,part)=>[roadX(z)+at(z)-part[1]*sign,roadY(z)+part[0],z];
  for(let z=begin;z<end-.01;z+=step){
    const z1=Math.min(z+step,end);
    for(let i=0;i<W_PROFILE.length-1;i++){
      const p=W_PROFILE[i],q=W_PROFILE[i+1],t=(p[2]+q[2])*.5;
      batch.face(point(z,p),point(z1,p),point(z1,q),point(z,q),mult(sc.steel,t));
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
