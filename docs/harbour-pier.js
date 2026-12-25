// Original planked coastal pier, with actual board seams and founded original supports.
// All pieces stay in the existing High prop mesh.
const CROWN=.026;
const variation=n=>.87+.24*((Math.imul(n+241,1103515245)>>>7)%1024)/1023;

// Model the whole deck as one low substrate and independently chamfered boards.
// along is the travel axis. Each transverse board crown is at the old deck top.
function layBoards(b,{len,width,point,timber,mult,seed=0}){
  if(!(len>.001&&width>0))return;
  const count=Math.max(1,Math.ceil(len/.32)),pitch=len/count;
  for(let i=0;i<count;i++){
    const begin=i*pitch+(i===0?0:Math.min(.009,pitch*.09));
    const end=(i+1)*pitch-(i===count-1?0:Math.min(.009,pitch*.09));
    const bevel=Math.min(.014,(end-begin)*.20),edge=CROWN*.65;
    const v=mult(timber,variation(i+seed));
    const band=(a,h,d,k,c)=>b.face(point(a,h,-width/2),point(d,k,-width/2),point(d,k,width/2),point(a,h,width/2),c);
    band(begin,-edge,begin+bevel,0,mult(v,.76));band(begin+bevel,0,end-bevel,0,v);
    band(end-bevel,0,end,-edge,mult(v,.91));
  }
}
function bollard(b,x,y,z,{box,tint,mult}){
  const iron=tint(0x49524e),foot=tint(0x827865);
  box(b,x,y+.029,z,.29,.058,.29,foot);
  box(b,x,y+.21,z,.145,.37,.145,iron);
  box(b,x,y+.38,z,.29,.12,.19,mult(iron,1.11));
  box(b,x,y+.455,z,.205,.03,.205,mult(iron,1.19));
}
function timberPost(b,x,y,z,{box,tint,mult}){
  const wood=tint(0x776650),cap=tint(0x484c48);
  box(b,x,y+.25,z,.235,.50,.235,wood);
  box(b,x,y+.515,z,.245,.065,.245,cap);
  box(b,x,y+.075,z,.255,.055,.255,mult(cap,.97));
}
function ropeCoil(b,x,y,z,c,mult){
  const turns=2.35,segments=34,point=(i,side)=>{const t=i/segments,a=t*turns*Math.PI*2,r=.034+.15*t+side*.011;return [x+Math.cos(a)*r,y+.009+.006*t,z+Math.sin(a)*r];};
  for(let i=0;i<segments;i++)b.face(point(i,-1),point(i+1,-1),point(i+1,1),point(i,1),mult(c,.85+.13*((i%3)/2)));
}
// footprint identical to the pre-existing boxes, including T-junction intersection.
export function addPierDeck(b,x,y,z,length,width,travelAxis,thickness,ctx,hideStart=0){
  const {box,timber,mult,tint}=ctx,alongX=travelAxis==='x';
  const top=y+thickness*.5;
  box(b,x,y-CROWN/2,z,(alongX?length:width),thickness-CROWN,(alongX?width:length),mult(timber,.63));
  const point=(a,h,c)=>alongX?[x-length*.5+a,top+h,z+c]:[x+c,top+h,z-length*.5+a];
  // The crosspiece spans the main deck's final metre. Let its own boards
  // cap the junction: retain the buried substrate but prevent overlap at crowns.
  const hidden=Math.min(length-.001,Math.max(0,hideStart));
  layBoards(b,{len:length-hidden,width,point:(a,h,c)=>point(a+hidden,h,c),timber,mult,seed:alongX?17:93});
  // Open working waterfront: bollards rather than a walkway-wide decorative railing.
  const placements=alongX?[[-9.4,-1],[-2.3,1],[5.0,-1],[10.1,1]]:[[-6.65,-1],[-3.9,1],[3.8,-1],[6.6,1]];
  for(const [a,side] of placements){
    const c=side*(width*.5-.29);
    const [xx,,zz]=point(a+length*.5,0,c);
    timberPost(b,xx,top,zz,ctx);
    const [mx,,mz]=point(a+length*.5+.57,0,c-side*.39);
    bollard(b,mx,top,mz,ctx);
    const [rx,,rz]=point(a+length*.5+.98,0,c-side*.61);
    ropeCoil(b,rx,top,rz,tint(0xc4af83),mult);
  }
}
// Keep the original landing end heights and horizontal width. Existing fascia
// and foundation piles remain in world.js. Deck crown follows that same grade.
export function addLandingBoards(b,{xa,xb,y0,y1,z,timber,mult}){
  const length=xb-xa; if(length<=.20)return;
  const point=(a,h,c)=>[xa+a,y0+(y1-y0)*a/length+h,z+c],half=1.36;
  b.face(point(0,-CROWN,-half),point(length,-CROWN,-half),point(length,-CROWN,half),point(0,-CROWN,half),mult(timber,.61));
  layBoards(b,{len:length,width:half*2,point,timber,mult,seed:101});
}
