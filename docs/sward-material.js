/* Original fictional coastline sward field. Only material coverage, never
   altered vertices, physics, road, collision, water, or cliff relief. */
const clamp=x=>Math.max(0,Math.min(1,x));
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
// Pure JS mirror of the world-space grass cluster breakup in SWARD_GLSL.
// Uses smooth domain-warped waves so High terrain grass reads as grounded
// multi-shade clusters and edge transitions instead of a flat 2m tile blanket.
export function swardClusterField(x,z){
 const wx=x+2.4*Math.sin(z*.071+.9)+1.1*Math.cos(x*.13-z*.09);
 const wz=z+2.2*Math.cos(x*.063-1.2)+1.0*Math.sin(z*.14+x*.08);
 const macro=clamp(.5+.28*Math.sin(wx*.052+wz*.039+.7)+.22*Math.cos(wx*.029-wz*.061-.4));
 const meso=clamp(.5+.26*Math.sin(wx*.21+wz*.17+1.3)+.16*Math.cos(wx*.31-wz*.27-.8)+.08*Math.sin(wx*.49+wz*.43));
 const tuft=clamp(.5+.28*Math.sin(wx*1.13+wz*.87+.5)+.22*Math.cos(wx*.94-wz*1.29-1.1));
 return {macro,meso,tuft};
}
export function swardTag(o,y,water,region,bridge,village,cliff,coarse,patch,seaward=null){
 if(o<0){
  if(!seaward)return [0,0];
  const k=-o,look=seaward.look||0;
  const apronOuter=Number.isFinite(seaward.apronOuter)?seaward.apronOuter:-8.06-10.1*look;
  if(k<=10.2||y<=water+1.65||bridge>.14||cliff>.045)return [0,0];
  if(look>0&&o>=apronOuter-.35)return [0,0];
  if(Number.isFinite(seaward.edge)&&k>seaward.edge+.5)return [0,0];
  let grassLike=1;
  if(seaward.base){
   const b=seaward.base,gDiff=(b[1]-b[2])/(b[1]+.001),rExcess=(b[0]-b[1])/(b[1]+.001);
   grassLike=sm(.36,.50,gDiff)*(1-sm(.20,.30,rExcess));
   if(grassLike<=.001)return [0,0];
  }
  const climate=clamp(.12+.93*region.moisture-.23*region.exposure);
  const aboveShore=sm(water+1.65,water+3.25,y);
  const apronClear=look>0?sm(apronOuter-.35,apronOuter-2.35,o):1;
  const edge=sm(10.2,14.5+1.2*patch,k)*apronClear*aboveShore*(Number.isFinite(seaward.edge)?1-sm(seaward.edge-.2,seaward.edge+.5,k):1);
  const protectedLand=(1-sm(.01,.14,bridge))*(1-sm(.05,.45,village))*(1-sm(.50,.82,region.cultivation))*(1-sm(.002,.045,cliff));
  const leafIsland=sm(.18,.79,.54*coarse+.46*patch);
  const habitat=.72+.28*climate;
  const amount=clamp(edge*protectedLand*grassLike*habitat*(.22+.78*leafIsland)*.68);
  return [amount,amount>0?climate:0];
 }
 if(o<=10.2||o>=245||y<=water+.35||bridge>.14||cliff>.045)return [0,0];
 const climate=clamp(.12+.93*region.moisture-.23*region.exposure);
 const edge=sm(10.2,15.9,o)*(1-sm(145,245,o));
 const protectedLand=(1-sm(.01,.14,bridge))*(1-village*(1-sm(36.6,44.6,o)))*(1-sm(.002,.045,cliff));
 // Richer clustered islands with organic bare-soil transitions; never a flat blanket.
 const leafIsland=sm(.18,.79,.54*coarse+.46*patch);
 const habitat=.72+.28*climate;
 const amount=clamp(edge*protectedLand*habitat*(.16+.84*leafIsland));
 return [amount,amount>0?climate:0];
}
// Near/mid ground breakup: hashed value noise on two rotated lattices, so clumps
// and soil gaps do not line up like crossed sine waves. JS mirrors of SWARD_GLSL
// (float64 here, float32 on the GPU: same structure, not bit-identical).
const fract=x=>x-Math.floor(x),wrap=x=>((x%512)+512)%512;
function hash(x,y){
 let a=fract(x*.1031),b=fract(y*.1031),c=a;
 const d=a*(b+33.33)+b*(c+33.33)+c*(a+33.33);a+=d;b+=d;c+=d;
 return fract((a+b)*c);
}
function noise(x,y){
 const ix=Math.floor(x),iy=Math.floor(y),u=sm(0,1,x-ix),v=sm(0,1,y-iy);
 const x0=wrap(ix),x1=wrap(ix+1),y0=wrap(iy),y1=wrap(iy+1);
 const a=hash(x0,y0),b=hash(x1,y0),c=hash(x0,y1),d=hash(x1,y1);
 return a+(b-a)*u+((c+(d-c)*u)-(a+(b-a)*u))*v;
}
// footprint is the approximate world size of one pixel in metres. Each octave
// settles to its neutral mean (.5) before its cells become subpixel.
export function swardGroundField(x,z,footprint=0){
 const keep=cell=>1-sm(.18,.55,footprint/cell),mean=(n,k)=>.5+(n-.5)*k;
 const patch=mean(noise((.7986*x-.6018*z)/6.5,(.6018*x+.7986*z)/6.5),keep(6.5));
 const w=(patch-.5)*1.4;
 const clump=mean(noise((.9336*x+.3584*z)/1.7+w+19.7,(-.3584*x+.9336*z)/1.7-w+7.3),keep(1.7));
 return {patch,clump};
}
export function swardEdgeMask(leaf,patch,clump){
 return sm(.06,.58,leaf+sm(.01,.16,leaf)*((patch-.5)*.44+(clump-.5)*.22));
}
// Static, smooth 2m albedo/normal projection. Rotation and low-frequency
// independent sine bends break the repeated leaf/soil islands without a second
// texture lookup, stochastic tile borders, or time/camera-dependent phase.
// J maps metre-space world XZ to UV; row-major in the CPU test mirror.
export function swardTextureProjection(x,z){
 const c=.906307787,s=.422618262,qx=c*x-s*z,qz=s*x+c*z;
 const a=.43*qz+1.2,b=.29*qx+.18*qz-.5,d=.46*qx-.8,e=-.20*qx+.31*qz+1.7;
 const ca=Math.cos(a),cb=Math.cos(b),cd=Math.cos(d),ce=Math.cos(e);
 const j00=.5+.25*.29*cb,j01=.42*.43*ca+.25*.18*cb;
 const j10=.39*.46*cd-.22*.20*ce,j11=.5+.22*.31*ce;
 return {uv:[.5*qx+.42*Math.sin(a)+.25*Math.sin(b),.5*qz+.39*Math.sin(d)+.22*Math.sin(e)],
  jac:[j00*c+j01*s,-j00*s+j01*c,j10*c+j11*s,-j10*s+j11*c]};
}
// Material-only inland town slope. Continuous in world coordinates, no new
// vertex, collision, route, texture or allocation. Same envelope as the GLSL.
export function townHillMeadowGate(o,z,rise,up,sward,cliff,gravel){
 if(z<=-4224||z>=-3648||o<=13.3||o>=235)return 0;
 const hill=sm(46,57,o)*(1-sm(166,235,o))*sm(2.5,8,rise);
 // Banks outside paved shoulders/sidewalks and an intentionally conservative
 // 9m clearance around the existing non-driveable service street reserve.
 const branchBand=sm(-3838,-3834,z)*(1-sm(-3654,-3650,z));
 const branchO=5.25+11.375*(1-Math.cos(Math.PI*2*clamp((-3660-z)/168)));
 const clear=1-branchBand*(1-sm(9,12,Math.abs(o-branchO)));
 const bank=sm(13.3,17.6,o)*(1-sm(41,54,o))*sm(1.25,3.8,rise)*(1-sm(.97,.997,up))*clear;
 return sm(-4224,-4200,z)*(1-sm(-3665,-3648,z))*Math.max(hill,bank)*
  sm(.40,.79,up)*sm(.008,.13,sward)*(1-sm(.002,.045,cliff))*(1-sm(.012,.060,gravel));
}
export function createSwardUniforms(){return {uCoastSwardColor:{value:null},uCoastSwardNormal:{value:null},uCoastSwardMix:{value:0}};}
export const SWARD_FILES=[['uCoastSwardColor','sward-leaf-soil.webp',768,true],['uCoastSwardNormal','sward-leaf-soil-normal.webp',512,false]];
// Helpers are supplied to the existing one-pass Lambert terrain material.
// RGB carries photographed albedo, alpha stores source leaf-vs-soil mask.
// Zero extra texture fetches; breaks up 2m tiling using world-space clusters,
// varied lush/olive/straw shades, grounded basal AO and crisp blade-tip contrast.
// Only swardClusterField().x (broad climate drift) still drives shading; patch
// and clump detail come from swardGroundField. No screen derivatives are used
// because swardGrade runs inside a per-pixel branch: footprint is estimated
// from camera distance and view elevation.
export const SWARD_GLSL=`
vec3 swardClusterField(vec2 p){
 vec2 w=p+vec2(2.4*sin(p.y*.071+.9)+1.1*cos(p.x*.13-p.y*.09),2.2*cos(p.x*.063-1.2)+1.0*sin(p.y*.14+p.x*.08));
 float macro=clamp(.5+.28*sin(w.x*.052+w.y*.039+.7)+.22*cos(w.x*.029-w.y*.061-.4),0.,1.);
 float meso=clamp(.5+.26*sin(w.x*.21+w.y*.17+1.3)+.16*cos(w.x*.31-w.y*.27-.8)+.08*sin(w.x*.49+w.y*.43),0.,1.);
 float tuft=clamp(.5+.28*sin(w.x*1.13+w.y*.87+.5)+.22*cos(w.x*.94-w.y*1.29-1.1),0.,1.);
 return vec3(macro,meso,tuft);
}
float swardHash(vec2 p){
 vec3 q=fract(vec3(p.xyx)*.1031);
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
float swardNoise(vec2 p){
 vec2 i=floor(p),f=p-i,u=f*f*(3.-2.*f);
 vec2 a=mod(i,512.),b=mod(i+1.,512.);
 return mix(mix(swardHash(a),swardHash(vec2(b.x,a.y)),u.x),mix(swardHash(vec2(a.x,b.y)),swardHash(b),u.x),u.y);
}
vec2 swardGroundField(vec2 p,float footprint){
 float patchN=mix(.5,swardNoise(vec2(.7986*p.x-.6018*p.y,.6018*p.x+.7986*p.y)/6.5),1.-smoothstep(.18,.55,footprint/6.5));
 float w=(patchN-.5)*1.4;
 float clumpN=mix(.5,swardNoise(vec2(.9336*p.x+.3584*p.y,-.3584*p.x+.9336*p.y)/1.7+vec2(w+19.7,7.3-w)),1.-smoothstep(.18,.55,footprint/1.7));
 return vec2(patchN,clumpN);
}

// Continental meadow behind the founded coastal town. Two smoothly feathered
// scales represent scrub/soil distribution rather than giant tiled blades.
// The third, sub-metre scale fades with the world-space pixel footprint.
float townHillMeadowGate(vec3 p,float up,float sward,float cliff,float gravel){
 float z=p.z;
 if(z<=-4224.||z>=-3648.)return 0.;
 float o=p.x-(25.*sin(z/158.)+10.*sin(z/73.)+65.*sin(z/530.));
 if(o<=13.3||o>=235.)return 0.;
 float rise=p.y-(7.5*(1.-cos(z/240.))+2.*(1.-cos(z/160.)));
 float hill=smoothstep(46.,57.,o)*(1.-smoothstep(166.,235.,o))*smoothstep(2.5,8.,rise);
 float branchBand=smoothstep(-3838.,-3834.,z)*(1.-smoothstep(-3654.,-3650.,z));
 float branchO=5.25+11.375*(1.-cos(6.2831853*clamp((-3660.-z)/168.,0.,1.)));
 float clear=1.-branchBand*(1.-smoothstep(9.,12.,abs(o-branchO)));
 float bank=smoothstep(13.3,17.6,o)*(1.-smoothstep(41.,54.,o))*smoothstep(1.25,3.8,rise)*(1.-smoothstep(.97,.997,up))*clear;
 return smoothstep(-4224.,-4200.,z)*(1.-smoothstep(-3665.,-3648.,z))*max(hill,bank)*
  smoothstep(.40,.79,up)*smoothstep(.008,.13,sward)*
  (1.-smoothstep(.002,.045,cliff))*(1.-smoothstep(.012,.060,gravel));
}
vec3 townHillMeadowField(vec2 p,float footprint){
 vec2 q=mat2(.819152,.573576,-.573576,.819152)*p;
 float stand=swardNoise(q/17.0+vec2(17.3,8.5));
 vec2 r=mat2(.559193,-.829038,.829038,.559193)*p;
 float other=swardNoise(r/12.6+vec2(35.1,71.7));
 vec2 warp=vec2(1.15*stand,-1.2*other);
 float middle=swardNoise(r/5.8+warp+vec2(9.1,16.4));
 float fine=mix(.5,swardNoise(q/1.45+warp*1.6+vec2(37.5,11.6)),1.-smoothstep(.18,.55,footprint/1.45));
 float leaf=smoothstep(.21,.79,.36*stand+.25*other+.29*middle+.10*fine);
 return vec3(leaf,middle,fine);
}
// The exact analytic Jacobian gives continuous gradients inside divergent
// terrain branches and lets the source GL normals follow the warped blades.
vec2 swardTextureUV(vec2 p,out mat2 J){
 const mat2 rot=mat2(.906307787,.422618262,-.422618262,.906307787);
 vec2 q=rot*p;
 vec4 wave=vec4(.43*q.y+1.2,.29*q.x+.18*q.y-.5,.46*q.x-.8,-.20*q.x+.31*q.y+1.7);
 vec4 w=sin(wave),k=cos(wave);
 mat2 W=mat2(.5+.25*.29*k.y,.39*.46*k.z-.22*.20*k.w,
             .42*.43*k.x+.25*.18*k.y,.5+.22*.31*k.w);
 J=W*rot;
 return q*.5+vec2(.42*w.x+.25*w.y,.39*w.z+.22*w.w);
}
vec3 swardGrade(vec4 texel,float climate){
 float leaf=clamp((texel.a*255.-4.)/251.,0.,1.);
 float macro=swardClusterField(vCoastP.xz).x;
 vec3 ray=cameraPosition-vCoastP;
 float range=length(ray);
 float footprint=range*.0015/max(abs(ray.y)/max(range,.001),.08);
 vec2 ground=swardGroundField(vCoastP.xz,footprint);
 float meso=ground.x,tuft=ground.y;
 float nearBlade=1.-smoothstep(22.,88.,range);
 float edgeBreak=smoothstep(.01,.16,leaf)*((meso-.50)*.44+(tuft-.50)*.22);
 float edgeMask=clamp(smoothstep(.06,.58,leaf+edgeBreak),0.,1.);
 float fringe=4.*edgeMask*(1.-edgeMask);
 float basalAO=mix(.78,1.,smoothstep(.02,.48,leaf));
 vec3 soilTint=mix(vec3(.96,.88,.76),vec3(.74,.80,.66),clamp(climate*.72+macro*.28,0.,1.));
 vec3 soil=texel.rgb*soilTint*mix(.86,1.04,meso);
 // Multi-shade coastal foliage: emerald/moss hollows, meadow green, sunlit
 // young shoots and warm dry-fescue margins (no neon or plain flat blanket).
 vec3 emerald=vec3(.58,1.18,.54);
 vec3 meadow=vec3(.76,1.30,.64);
 vec3 sunlit=vec3(1.06,1.28,.66);
 vec3 straw=vec3(1.18,1.00,.68);
 float lushWeight=clamp(climate*.78+.32*macro-.16*(1.-meso),0.,1.);
 vec3 greenShade=mix(mix(straw,emerald,.58),meadow,clamp(.35+.55*meso,0.,1.));
 vec3 bladeTint=mix(straw,greenShade,smoothstep(.12,.82,lushWeight));
 bladeTint=mix(bladeTint,sunlit,smoothstep(.52,.92,tuft)*leaf*.38*nearBlade);
 bladeTint=mix(bladeTint,straw,fringe*.30*(1.-.45*climate));
 float tipLift=clamp(1.+(tuft-.50)*.18*leaf*nearBlade+(meso-.50)*.14,.78,1.26);
 vec3 blades=texel.rgb*bladeTint*tipLift;
 return mix(soil,blades,edgeMask)*mix(1.,basalAO,.85);
}
`;
