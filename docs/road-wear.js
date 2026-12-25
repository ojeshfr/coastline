/* Original High dry-road albedo variation. World metre coordinates, no
   UV/geometry change, new texture lookup, normal/roughness modification.
   Wet and low-light branches remain the original road material. */
export const dryRoadWearGLSL=`
 // DRY-WEAR-BEGIN
 // Restrict to clear pavement and sufficient daylight; unchanged wet
 // shader at its existing .002 threshold and unchanged night retro paint.
 if(uRoadWetness<.002&&uRoadSunDir.y>.05){
  float wrAmount=(1.-smoothstep(0.,.002,uRoadWetness))*smoothstep(.05,.23,uRoadSunDir.y);
  float wrX=wetOffset,wrZ=wetZ;
  float wrMacro=roadWetNoise(vec2(wrX*.27,wrZ*.028)+vec2(19.4,8.1));
  float wrLane=floor((wrX+7.)/3.5);
  float wrLocal=mod(wrX+7.,3.5)-1.75;
  float wrTrack=(1.-smoothstep(.17,.43,abs(abs(wrLocal)-.78)))*(1.-smoothstep(6.91,7.16,abs(wrX)))*(.48+.52*wrMacro);
  float wrEdge=smoothstep(6.45,7.48,abs(wrX))*(.52+.48*wrMacro);
  // Rare resurfacing patches have their own world-length cells independent
  // of the old 48m texture repeats; each cell and lane edge dies to zero.
  float wrCellZ=wrZ/39.7+wrLane*.271;
  float wrCell=floor(wrCellZ),wrAlong=fract(wrCellZ);
  float wrSeed=roadWetHash(vec2(wrCell+32.5,wrLane+6.1));
  float wrCenter=.29+.36*fract(wrSeed*7.1),wrHalf=.05+.07*fract(wrSeed*13.7);
  float wrPatch=step(.84,wrSeed)*(1.-smoothstep(wrHalf*.65,wrHalf,abs(wrAlong-wrCenter)))*(1.-smoothstep(.68,1.29,abs(wrLocal-.36*(wrSeed-.5))));
  float wrGain=(.945+.125*wrMacro)*(1.-.135*wrTrack)*(1.-.13*wrPatch);
  vec3 wrAsphalt=vec3(wrGain)*mix(vec3(1.),vec3(1.115,1.068,.946),wrEdge*.73);
  // Old mark locations, dash phasing and actual bright contrast are
  // the safety authority. Aging only changes luminance, never removes
  // any paint pixel or alters the atlas shape. Contrast stays readable.
  float wrMarkEdge=max(roadWetLine(wrX,-7.02,.13),roadWetLine(wrX,7.02,.13));
  float wrMarkCenter=max(roadWetLine(wrX,-.13,.12),roadWetLine(wrX,.13,.12));
  float wrMarkDash=smoothstep(.735,.755,fract(vWetUv.y*4.))*max(roadWetLine(wrX,-3.5,.115),roadWetLine(wrX,3.5,.115));
  float wrLuma=smoothstep(.24,.54,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)));
  float wrProtect=clamp(max(max(wrMarkEdge,wrMarkCenter),max(wrMarkDash,wrLuma)),0.,1.);
  float wrAge=1.-.052*smoothstep(.23,.83,wrMacro)*wrLuma;
  vec3 wrFinish=mix(wrAsphalt,vec3(1.),wrProtect)*wrAge;
  diffuseColor.rgb*=mix(vec3(1.),wrFinish,wrAmount);
 }
 // DRY-WEAR-END
`;
// CPU diagnostic/reference to the exact shader expressions (same GLSL
// constants, modulo, smoothstep and hash). Not used by render loop.
const fract=x=>x-Math.floor(x),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,x){const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);}
function hash(x,y){let a=fract(x*.1031),b=fract(y*.11369),d=a*(b+19.19)+b*(a+19.19);a+=d;b+=d;return fract((a+b)*a);}
function noise(x,y){let i=Math.floor(x),j=Math.floor(y),a=sm(0,1,fract(x)),b=sm(0,1,fract(y));return mix(mix(hash(i,j),hash(i+1,j),a),mix(hash(i,j+1),hash(i+1,j+1),a),b);}
const line=(x,p,w,aa)=>1-sm(w*.5,w*.5+Math.max(aa,.012),Math.abs(x-p));
export function dryWearReference({o,z,luma,wetness=0,sun=.55,aa=.012}){
 if(wetness>=.002||sun<=.05)return {gain:[1,1,1],amount:0,track:0,patch:0,edge:0,protect:1};
 const amount=(1-sm(0,.002,wetness))*sm(.05,.23,sun),macro=noise(o*.27+19.4,z*.028+8.1),lane=Math.floor((o+7)/3.5),local=3.5*fract((o+7)/3.5)-1.75;
 const track=(1-sm(.17,.43,Math.abs(Math.abs(local)-.78)))*(1-sm(6.91,7.16,Math.abs(o)))*(.48+.52*macro);
 const edge=sm(6.45,7.48,Math.abs(o))*(.52+.48*macro),zc=z/39.7+lane*.271,cell=Math.floor(zc),along=fract(zc),seed=hash(cell+32.5,lane+6.1),center=.29+.36*fract(seed*7.1),half=.05+.07*fract(seed*13.7);
 const patch=Number(seed>=.84)*(1-sm(half*.65,half,Math.abs(along-center)))*(1-sm(.68,1.29,Math.abs(local-.36*(seed-.5))));
 const g=(.945+.125*macro)*(1-.135*track)*(1-.13*patch);
 const l=sm(.24,.54,luma),protect=Math.min(1,Math.max(line(o,-7.02,.13,aa),line(o,7.02,.13,aa),line(o,-.13,.12,aa),line(o,.13,.12,aa),sm(.735,.755,fract(z/12))*Math.max(line(o,-3.5,.115,aa),line(o,3.5,.115,aa)),l));
 const age=1-.052*sm(.23,.83,macro)*l;
 const gain=[1.115,1.068,.946].map(c=>mix(1,mix(g*mix(1,c,edge*.73),1,protect)*age,amount));
 return {gain,amount,track,patch,edge,protect};
}
