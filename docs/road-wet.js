/* Original High-only wet-road surface model. World-metre masks from the
   existing hash noise and the existing asphalt albedo; no new texture, pass,
   geometry or physics change. Crown, ruts and grade only distribute water in
   shading: the road mesh stays flat across. Sky/specular response only, not
   a reflection of roadside objects. Every output is exactly neutral dry. */
export const wetRoadMaskGLSL=`
 // WET-MASK-BEGIN
 float wetFilm=0.,wetPuddle=0.,wetPuddleRaw=0.,wetDamp=0.,wetPaint=0.;
 float wetOffset=(vWetUv.x-.5)*15.;
 float wetZ=vWetWorld.z;
 if(uRoadWetness>.002){
   float broad=roadWetNoise(vec2(wetOffset*.19,wetZ*.041)+vec2(17.1,21.4));
   float patchNoise=roadWetNoise(vec2(wetOffset*.83,wetZ*.21)+vec2(3.2,6.1));
   float edgeNoise=roadWetNoise(vec2(wetOffset*2.3+wetZ*.09,wetZ*.83)+vec2(44.,7.));
   // Same signed grade as the road profile. Water leaves the crown sideways
   // and runs downhill, so runoff streaks follow that combined direction.
   float grade=.03125*sin(wetZ/240.)+.0125*sin(wetZ/160.);
   float flatness=1.-smoothstep(.007,.04375,abs(grade));
   float across=abs(wetOffset);
   float flowZ=wetZ+across*clamp(grade/.02,-2.,2.);
   float runoff=roadWetNoise(vec2(flowZ*.62,across*.37)+vec2(9.3,31.7));
   // Existing wheel paths: two shallow ruts in each 3.5 m lane.
   float local=mod(wetOffset+7.,3.5)-1.75;
   float rut=(1.-smoothstep(.14,.46,abs(abs(local)-.78)))*(1.-smoothstep(6.6,7.1,across));
   float gutter=smoothstep(5.5,7.2,across);
   float crown=1.-smoothstep(0.,1.5,across);
   float hollow=.40*patchNoise+.22*broad+.20*edgeNoise+.18*runoff
     +rut*(.035+.085*broad)+gutter*.09-crown*.055-(1.-flatness)*.06;
   // Aggregate tips from the existing asphalt albedo break shallow margins.
   float luma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
   float wetDist=length(cameraPosition-vWetWorld);
   float tips=clamp((luma-.06)*1.6,-.03,.06)*(1.-smoothstep(16.,55.,wetDist));
   float level=mix(.86,.53,smoothstep(.28,.98,uRoadWetness));
   float depth=hollow-level-tips;
   float soft=clamp(fwidth(depth),.018,.12);
   float pooling=smoothstep(.28,.72,uRoadWetness);
   wetPuddleRaw=smoothstep(-soft,soft+.012,depth)*pooling;
   // Saturated rim around each pool: darker than film, not yet a mirror.
   wetDamp=smoothstep(-.11,.0,depth)*pooling;
   // Once rain stops, tyres carry the thin film out of the wheel paths first.
   float drying=(1.-smoothstep(.02,.30,uRoadRain))*(1.-smoothstep(.82,.98,uRoadWetness));
   wetFilm=smoothstep(.035,.70,uRoadWetness)*(.66+.34*smoothstep(.2,.8,.6*broad+.4*runoff))*(1.-.48*rut*drying*(1.-wetDamp));
   // Protect visible paint and the exact original line dimensions/atlas phase.
   float edgePaint=max(roadWetLine(wetOffset,-7.02,.13),roadWetLine(wetOffset,7.02,.13));
   float centerPaint=max(roadWetLine(wetOffset,-.13,.12),roadWetLine(wetOffset,.13,.12));
   float dash=smoothstep(.735,.755,fract(vWetUv.y*4.));
   float lanePaint=dash*max(roadWetLine(wetOffset,-3.5,.115),roadWetLine(wetOffset,3.5,.115));
   float paintLuma=smoothstep(.24,.54,luma);
   wetPaint=clamp(max(max(edgePaint,centerPaint),max(lanePaint,paintLuma)),0.,1.);
   // Subtle rain/distance/paint breakup prevents overly bright mirror blankets
   // while keeping puddles richly dark via wetPuddleRaw below.
   float wetNearFade=1.-smoothstep(24.,78.,wetDist);
   float wetBreak=.86+.14*smoothstep(.15,.85,.55*edgeNoise+.45*runoff);
   float wetRainSoft=1.-.20*smoothstep(.08,.75,uRoadRain);
   float wetPaintSoft=1.-.28*wetPaint;
   wetPuddle=wetPuddleRaw*wetBreak*wetRainSoft*wetPaintSoft*(.68+.32*wetNearFade);
 }
 float wetDark=1.-wetFilm*mix(.42,.11,wetPaint)-max(wetDamp*.13,wetPuddleRaw*.22)*(1.-.75*wetPaint);
 diffuseColor.rgb*=wetDark;
 // WET-MASK-END
`;
// CPU diagnostic/reference to the exact shader expressions above and to the
// roughness/coat/sky expressions in wetRoadMaterial. Not used by the renderer;
// `far` stands for the aggregate distance fade, `footprint` for fwidth(depth).
const fract=x=>x-Math.floor(x),mix=(a,b,t)=>a+(b-a)*t,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
function sm(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
function hash(x,y){let a=fract(x*.1031),b=fract(y*.11369),d=a*(b+19.19)+b*(a+19.19);a+=d;b+=d;return fract((a+b)*a);}
function noise(x,y){const i=Math.floor(x),j=Math.floor(y),a=sm(0,1,fract(x)),b=sm(0,1,fract(y));return mix(mix(hash(i,j),hash(i+1,j),a),mix(hash(i,j+1),hash(i+1,j+1),a),b);}
const line=(x,p,w,aa)=>1-sm(w*.5,w*.5+Math.max(aa,.012),Math.abs(x-p));
export function wetRoadReference({o,z,luma=.06,wetness=0,rain=0,far=0,dist,footprint=0,aa=.012,envIntensity=.45}){
 let film=0,puddle=0,puddleRaw=0,damp=0,paint=0;
 if(wetness>.002){
  const broad=noise(o*.19+17.1,z*.041+21.4),patch=noise(o*.83+3.2,z*.21+6.1),edge=noise(o*2.3+z*.09+44,z*.83+7);
  const grade=.03125*Math.sin(z/240)+.0125*Math.sin(z/160),flatness=1-sm(.007,.04375,Math.abs(grade)),across=Math.abs(o);
  const runoff=noise((z+across*clamp(grade/.02,-2,2))*.62+9.3,across*.37+31.7);
  const local=3.5*fract((o+7)/3.5)-1.75,rut=(1-sm(.14,.46,Math.abs(Math.abs(local)-.78)))*(1-sm(6.6,7.1,across));
  const hollow=.40*patch+.22*broad+.20*edge+.18*runoff+rut*(.035+.085*broad)+sm(5.5,7.2,across)*.09-(1-sm(0,1.5,across))*.055-(1-flatness)*.06;
  const tipFade=dist!==undefined?1-sm(16,55,dist):1-far;
  const depth=hollow-mix(.86,.53,sm(.28,.98,wetness))-clamp((luma-.06)*1.6,-.03,.06)*tipFade;
  const soft=clamp(footprint,.018,.12),pooling=sm(.28,.72,wetness);
  puddleRaw=sm(-soft,soft+.012,depth)*pooling;damp=sm(-.11,0,depth)*pooling;
  const drying=(1-sm(.02,.30,rain))*(1-sm(.82,.98,wetness));
  film=sm(.035,.70,wetness)*(.66+.34*sm(.2,.8,.6*broad+.4*runoff))*(1-.48*rut*drying*(1-damp));
  const dash=sm(.735,.755,fract(z/12));
  paint=clamp(Math.max(line(o,-7.02,.13,aa),line(o,7.02,.13,aa),line(o,-.13,.12,aa),line(o,.13,.12,aa),dash*Math.max(line(o,-3.5,.115,aa),line(o,3.5,.115,aa)),sm(.24,.54,luma)));
  const nearFade=dist!==undefined?1-sm(24,78,dist):1-far;
  const wetBreak=.86+.14*sm(.15,.85,.55*edge+.45*runoff);
  const rainSoft=1-.20*sm(.08,.75,rain);
  const paintSoft=1-.28*paint;
  puddle=puddleRaw*wetBreak*rainSoft*paintSoft*(.68+.32*nearFade);
 }
 const dark=1-film*mix(.42,.11,paint)-Math.max(damp*.13,puddleRaw*.22)*(1-.75*paint);
 const roughness=clamp(mix(mix(mix(mix(.91,.76,paint),mix(.55,.44,paint),film),.42,damp),.46,puddle),.078,1);
 const clearcoat=clamp(film*.26+damp*.12+puddle,0,1),coatRoughness=clamp(mix(mix(.30,.20,damp),.075,puddle),.0525,1);
 const specular=mix(1,.3,puddle);
 const water=(1-sm(.08,.30,coatRoughness))*clamp(wetness*4),skyIntensity=mix(envIntensity,Math.max(envIntensity,.68),water);
 return {film,puddle,puddleRaw,damp,paint,dark,roughness,clearcoat,coatRoughness,specular,skyIntensity};
}
