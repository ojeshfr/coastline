// A compact pitched-roof vernacular cabin. Every surface shares the roadside prop draw.
export function addRuralCabin(b,o,z,s,{roadX,roadSlope,terrainAt,box,h2,tint,mult}){
  const x=roadX(z)+o,y=terrainAt(b,o,z),a=-Math.atan(roadSlope(z)),ca=Math.cos(a),sa=Math.sin(a);
  const p=(dx,h,dz)=>[x+(dx*ca+dz*sa)*s,y+h*s,z+(-dx*sa+dz*ca)*s];
  const bx=(dx,h,dz,w,H,d,c,tag=false)=>{const q=p(dx,h,dz);box(b,...q,w*s,H*s,d*s,c,a,tag);};
  const seed=Math.round(z*11+o*19),r=h2(seed,233,4),t=h2(seed,234,4);
  const walls=[0xded2b7,0xd6be95,0xc7cdbf,0xe4daca],roofs=[0x8e5844,0x6e6c61,0x9c694e];
  const wall=tint(walls[Math.floor(r*4)%4]),roof=tint(roofs[Math.floor(t*3)%3]),trim=tint(0xdcd0b6),stone=tint(0xb4a78c),shade=tint(0x455356),glass=tint(0x58757c),shutter=tint(r>.5?0x607a6a:0x79816a);
  // The height sampler takes an offset from the curved road, not world X.
  const ground=(dx,dz)=>{const q=p(dx,0,dz);return (terrainAt(b,q[0]-roadX(q[2]),q[2])-y)/s;};
  let base=-.30;
  for(let i=0;i<=6;i++)for(let j=0;j<=8;j++)base=Math.min(base,ground(-2.7+5.4*i/6,-3.7+7.4*j/8)-.13);
  bx(0,(base+.18)*.5,0,5.4,.18-base,7.4,stone,true);
  bx(0,1.51,0,5,2.74,7,wall,3);bx(0,2.895,0,5.13,.15,7.12,trim);
  const eave=2.94,ridge=4.12,w=2.78,d=3.83,slope=Math.hypot(w,ridge-eave)*s*.5,run=d*s;
  b.mappedFace([p(-w,eave,-d),p(0,ridge,-d),p(0,ridge,d),p(-w,eave,d)],roof,[[0,0],[0,slope],[run,slope],[run,0]],4);
  b.mappedFace([p(0,ridge,-d),p(w,eave,-d),p(w,eave,d),p(0,ridge,d)],mult(roof,.82),[[0,slope],[0,0],[run,0],[run,slope]],4);
  for(const e of [-1,1])b.tri(p(-2.5,2.87,e*3.5),p(0,ridge-.075,e*3.5),p(2.5,2.87,e*3.5),wall,{plane:'xy',scale:1,tag:3});
  bx(0,ridge,0,.14,.13,7.7,mult(roof,.82));for(const side of [-1,1])bx(side*w,eave-.047,0,.11,.10,7.66,mult(roof,.70));
  bx(1.04,3.65,-1.68,.52,1.14,.58,wall,3);bx(1.04,4.23,-1.68,.65,.12,.72,stone);
  const face=o>0?-1:1;
  for(const dz of [-2.08,1.78]){
    const xx=face*2.52,near=xx+face*.075,lit=h2(seed,Math.round(dz*50),9)>.62;
    bx(xx,1.63,dz,.10,1.14,1.10,trim);bx(near,1.63,dz,.035,.96,.94,shade);
    bx(near+face*.026,1.63,dz,.024,.79,.76,glass,lit?5:false);bx(near+face*.07,1.63,dz,.035,.85,.06,trim);bx(near+face*.07,1.16,dz,.15,.09,1.17,trim);
    for(const k of [-1,1])bx(xx+face*.11,1.65,dz+k*.67,.07,.97,.24,shutter);
  }
  bx(face*2.555,1.03,-.18,.095,1.95,.96,tint(0x646e5f));bx(face*2.61,1.47,-.18,.035,.51,.46,shade,5);
  let stepBase=.04;
  for(const dx of [face*2.48,face*2.8,face*3.12])for(const dz of [-.80,-.18,.44])stepBase=Math.min(stepBase,ground(dx,dz)-.08);
  bx(face*2.80,(stepBase+.30)*.5,-.18,.64,.30-stepBase,1.24,stone,true);
  bx(0,1.58,3.53,.98,1.04,.085,trim);bx(0,1.58,3.586,.79,.84,.035,glass);
}
