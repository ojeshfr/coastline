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
export function createSwardUniforms(){return {uCoastSwardColor:{value:null},uCoastSwardNormal:{value:null},uCoastSwardMix:{value:0}};}
export const SWARD_FILES=[['uCoastSwardColor','sward-leaf-soil.webp',768,true],['uCoastSwardNormal','sward-leaf-soil-normal.webp',512,false]];
// Helpers are supplied to the existing one-pass Lambert terrain material.
// RGB carries photographed albedo, alpha stores source leaf-vs-soil mask.
// Zero extra texture fetches; breaks up 2m tiling using world-space clusters,
// varied lush/olive/straw shades, grounded basal AO and crisp blade-tip contrast.
export const SWARD_GLSL=`
vec3 swardClusterField(vec2 p){
 vec2 w=p+vec2(2.4*sin(p.y*.071+.9)+1.1*cos(p.x*.13-p.y*.09),2.2*cos(p.x*.063-1.2)+1.0*sin(p.y*.14+p.x*.08));
 float macro=clamp(.5+.28*sin(w.x*.052+w.y*.039+.7)+.22*cos(w.x*.029-w.y*.061-.4),0.,1.);
 float meso=clamp(.5+.26*sin(w.x*.21+w.y*.17+1.3)+.16*cos(w.x*.31-w.y*.27-.8)+.08*sin(w.x*.49+w.y*.43),0.,1.);
 float tuft=clamp(.5+.28*sin(w.x*1.13+w.y*.87+.5)+.22*cos(w.x*.94-w.y*1.29-1.1),0.,1.);
 return vec3(macro,meso,tuft);
}
vec3 swardGrade(vec4 texel,float climate){
 float leaf=clamp((texel.a*255.-4.)/251.,0.,1.);
 vec3 field=swardClusterField(vCoastP.xz);
 float macro=field.x,meso=field.y,tuft=field.z;
 float nearBlade=1.-smoothstep(22.,88.,length(cameraPosition-vCoastP));
 // Break up 2m tile repetition into organic grass clumps and earthy gaps.
 float edgeBreak=smoothstep(.01,.16,leaf)*((meso-.50)*.34+(tuft-.50)*.14*nearBlade);
 float edgeMask=clamp(smoothstep(.06,.58,leaf+edgeBreak),0.,1.);
 // Grounded basal contact contrast where tufts rise out of humus/soil.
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
 float tipLift=clamp(1.+(tuft-.48)*.20*leaf*nearBlade+(meso-.50)*.14,.78,1.26);
 vec3 blades=texel.rgb*bladeTint*tipLift;
 return mix(soil,blades,edgeMask)*mix(1.,basalAO,.85);
}
`;
