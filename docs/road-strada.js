/* High-only MIT Strada packed chip detail integration for Coastline asphalt.
   Uses unmodified docs/assets/environment/strada-chip.png (1024x1024 RGBA,
   NoColorSpace, flipY=true, RepeatWrapping).
   Channel packing from upstream reference-mit/strada/art/surfaces.py:
     R: 0.5 + 0.5 * p / sqrt(1 + p^2 + q^2),  p = (h[x-1] - h[x+1]) * 0.285  (+X normal deriv)
     G: 0.5 - 0.5 * q / sqrt(1 + p^2 + q^2),  q = (h[r-1] - h[r+1]) * 0.285  (+Z/+v deriv w/ flipY)
     B: aggregate height/luminance (mean ~0.476)
     A: aggregate roughness variation (mean ~0.503)
   Real-metre UV scales from upstream reference-mit/strada/src/surface.js:
     .359 (2.7855 m tile, ~2.72 mm/texel) and vec2(.129, .166) + .418 (7.75 m x 6.02 m breakup).
   See docs/assets/environment/STRADA-ATTRIBUTION.txt for full MIT attribution. */
export const STRADA_CHIP_SPEC=Object.freeze({
 file:'./assets/environment/strada-chip.png',
 width:1024,
 height:1024,
 colorSpace:'NoColorSpace',
 wrap:'RepeatWrapping',
 flipY:true,
 anisotropy:4,
 wrapPeriod:5000,
 rotation:Object.freeze([.8,.6]),
 scaleA:.359,
 scaleB:Object.freeze([.129,.166]),
 offsetB:.418,
 lumMean:.476,
 roughMean:.503,
 maxDerivAxis:.45,
 maxWorldDelta:.35,
 atlasMinAtten:.46,
 fadeNearA:26,
 fadeFarA:72,
 footNearA:.035,
 footFarA:.14,
 fadeNearB:48,
 fadeFarB:110,
 footNearB:.10,
 footFarB:.32
});
export const roadStradaGLSL=`
 // ROAD-STRADA-BEGIN
 vec2 chipDeriv=vec2(0.);
 float chipRoughDelta=0.,chipNormalBlend=0.;
 if(uRoadChipMix>.001){
  // Precompute continuous metre-space gradients before distance branching so
  // explicit textureGrad mip selection stays well-defined across mod wrap seams.
  // Branch asphalt uses a narrow stripe-free texture-atlas slice: UV.x is
  // not a metre coordinate there. Surface material must use actual world XZ.
  vec2 chipMetre=vWetWorld.xz;
  vec2 chipDx=dFdx(chipMetre),chipDy=dFdy(chipMetre);
  float chipFoot=max(length(chipDx),length(chipDy));
  float chipDist=length(cameraPosition-vWetWorld);
  float chipFadeA=(1.-smoothstep(.035,.14,chipFoot))*(1.-smoothstep(26.,72.,chipDist))*uRoadChipMix;
  float chipFadeB=(1.-smoothstep(.10,.32,chipFoot))*(1.-smoothstep(48.,110.,chipDist))*uRoadChipMix;
  if(chipFadeA>.001||chipFadeB>.001){
   // Opposite rational 3-4-5 rotations avoid aligned repeat bands, at the
   // same real-metre source scales. 5000*scale*.6/.8 are all integral,
   // so the centered wrap preserves phase at every X/Z wrap and tile join.
   // Analytic screen gradients precede the wrap and follow the same rotation.
   vec2 chipWrap=mod(chipMetre+2500.,5000.)-2500.;
   const mat2 chipRot=mat2(.8,.6,-.6,.8);
   const mat2 chipRotT=mat2(.8,-.6,.6,.8);
   vec4 chipA=vec4(.5,.5,.476,.503);
   if(chipFadeA>.001)chipA=textureGrad(uRoadChipMap,(chipRot*chipWrap)*.359,(chipRot*chipDx)*.359,(chipRot*chipDy)*.359);
   vec4 chipB=vec4(.5,.5,.476,.503);
   if(chipFadeB>.001)chipB=textureGrad(uRoadChipMap,(chipRotT*chipWrap)*vec2(.129,.166)+.418,(chipRotT*chipDx)*vec2(.129,.166),(chipRotT*chipDy)*vec2(.129,.166));
   // Preserve Coastline lane markings and bright paint contrast (dry and wet).
   float chipLuma=smoothstep(.24,.54,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)));
   float chipEdgeL=max(roadWetLine(wetOffset,-7.02,.13),roadWetLine(wetOffset,7.02,.13));
   float chipCtrL=max(roadWetLine(wetOffset,-.13,.12),roadWetLine(wetOffset,.13,.12));
   float chipDashL=smoothstep(.735,.755,fract(vWetUv.y*4.))*max(roadWetLine(wetOffset,-3.5,.115),roadWetLine(wetOffset,3.5,.115));
   float chipProtect=clamp(max(max(chipEdgeL,chipCtrL),max(chipDashL,chipLuma)),0.,1.);
   // Centered B height/luminance modulation keeps mean asphalt tone unchanged.
   float chipLum=(chipA.b-.476)*chipFadeA*.62+(chipB.b-.476)*chipFadeB*.38;
   float chipAlbedoGain=clamp(1.+chipLum*mix(.52,.08,chipProtect)*mix(1.,.35,wetPuddle),.74,1.28);
   diffuseColor.rgb*=chipAlbedoGain;
   // Centered A roughness modulation responds physically to wet film and pools.
   float chipRoughRaw=(chipA.a-.503)*chipFadeA*.65+(chipB.a-.503)*chipFadeB*.35;
   chipRoughDelta=clamp(chipRoughRaw*mix(.26,.06,chipProtect)*mix(1.,.55,wetFilm)*mix(1.,.10,wetPuddle),-.14,.14);
   // Unpack source tangent derivatives and apply the inverse octave
   // rotations so the existing world (+X,+Z) normal response stays aligned.
   vec2 chipGrad=(chipRotT*((chipA.rg-.5)*2.))*chipFadeA*.72+(chipRot*((chipB.rg-.5)*2.))*chipFadeB*.38;
   chipGrad=clamp(chipGrad,vec2(-.45),vec2(.45));
   float chipNGain=mix(.42,.08,chipProtect)*mix(1.,.62,wetFilm)*mix(1.,.05,wetPuddle);
   chipDeriv=chipGrad*chipNGain;
   // Attenuate broad atlas normal where crisp chip relief is active to avoid double-strong normals.
   chipNormalBlend=clamp(chipFadeA,0.,1.);
  }
 }
 // ROAD-STRADA-END
`;
export const roadStradaNormalGLSL=`
 // ROAD-STRADA-NORMAL-BEGIN
 if(dot(chipDeriv,chipDeriv)>1.e-8){
  float chipGrade=.03125*sin(wetZ/240.)+.0125*sin(wetZ/160.);
  float chipInvLen=inversesqrt(1.+chipGrade*chipGrade);
  vec3 chipDeltaW=vec3(chipDeriv.x,chipDeriv.y*chipGrade*chipInvLen,chipDeriv.y*chipInvLen);
  float chipLen=length(chipDeltaW);
  if(chipLen>.35)chipDeltaW*=.35/chipLen;
  normal=normalize(normal+mat3(viewMatrix)*chipDeltaW);
 }
 // ROAD-STRADA-NORMAL-END
`;
// CPU deterministic reference matching the exact shader expressions above.
const fract=x=>x-Math.floor(x),mix=(a,b,t)=>a+(b-a)*t,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
function sm(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
const modPos=(x,m)=>((x%m)+m)%m;
const line=(x,p,w,aa)=>1-sm(w*.5,w*.5+Math.max(aa,.012),Math.abs(x-p));
export function roadStradaUV(x,z){
 const period=STRADA_CHIP_SPEC.wrapPeriod,half=period*.5;
 const wx=modPos(x+half,period)-half,wz=modPos(z+half,period)-half;
 return {
  wrapX:wx,wrapZ:wz,
  uvA:[(.8*wx-.6*wz)*STRADA_CHIP_SPEC.scaleA,(.6*wx+.8*wz)*STRADA_CHIP_SPEC.scaleA],
  uvB:[(.8*wx+.6*wz)*STRADA_CHIP_SPEC.scaleB[0]+STRADA_CHIP_SPEC.offsetB,(-.6*wx+.8*wz)*STRADA_CHIP_SPEC.scaleB[1]+STRADA_CHIP_SPEC.offsetB]
 };
}
export function roadStradaReference({
 o=0,z=0,luma=.06,dist=6,foot=.01,aa=.012,
 mixStrength=1,wetFilm=0,wetPuddle=0,
 chipA=[.5,.5,.476,.503],chipB=[.5,.5,.476,.503]
}){
 if(mixStrength<=.001)return {fadeA:0,fadeB:0,protect:0,albedoGain:1,roughDelta:0,deriv:[0,0],atlasAtten:1,chipNormalBlend:0,worldDelta:[0,0,0]};
 const fadeA=(1-sm(.035,.14,foot))*(1-sm(26,72,dist))*mixStrength;
 const fadeB=(1-sm(.10,.32,foot))*(1-sm(48,110,dist))*mixStrength;
 if(fadeA<=.001&&fadeB<=.001)return {fadeA,fadeB,protect:0,albedoGain:1,roughDelta:0,deriv:[0,0],atlasAtten:1,chipNormalBlend:0,worldDelta:[0,0,0]};
 const a=fadeA>.001?chipA:[.5,.5,.476,.503],b=fadeB>.001?chipB:[.5,.5,.476,.503];
 const l=sm(.24,.54,luma);
 const edgeL=Math.max(line(o,-7.02,.13,aa),line(o,7.02,.13,aa));
 const ctrL=Math.max(line(o,-.13,.12,aa),line(o,.13,.12,aa));
 const dashL=sm(.735,.755,fract(z/12))*Math.max(line(o,-3.5,.115,aa),line(o,3.5,.115,aa));
 const protect=clamp(Math.max(edgeL,ctrL,dashL,l));
 const lum=(a[2]-.476)*fadeA*.62+(b[2]-.476)*fadeB*.38;
 const albedoGain=clamp(1+lum*mix(.52,.08,protect)*mix(1,.35,wetPuddle),.74,1.28);
 const roughRaw=(a[3]-.503)*fadeA*.65+(b[3]-.503)*fadeB*.35;
 const roughDelta=clamp(roughRaw*mix(.26,.06,protect)*mix(1,.55,wetFilm)*mix(1,.10,wetPuddle),-.14,.14);
 const ax=(a[0]-.5)*2,ay=(a[1]-.5)*2,bx=(b[0]-.5)*2,by=(b[1]-.5)*2;
 const gx=clamp((.8*ax+.6*ay)*fadeA*.72+(.8*bx-.6*by)*fadeB*.38,-.45,.45);
 const gy=clamp((-.6*ax+.8*ay)*fadeA*.72+(.6*bx+.8*by)*fadeB*.38,-.45,.45);
 const nGain=mix(.42,.08,protect)*mix(1,.62,wetFilm)*mix(1,.05,wetPuddle);
 const deriv=[gx*nGain,gy*nGain];
 const chipNormalBlend=clamp(fadeA);
 const atlasAtten=mix(1,.46,chipNormalBlend);
 const grade=.03125*Math.sin(z/240)+.0125*Math.sin(z/160);
 const invLen=1/Math.hypot(1,grade);
 let worldDelta=[deriv[0],deriv[1]*grade*invLen,deriv[1]*invLen];
 const len=Math.hypot(...worldDelta);
 if(len>.35)worldDelta=worldDelta.map(v=>v*.35/len);
 return {fadeA,fadeB,protect,albedoGain,roughDelta,deriv,atlasAtten,chipNormalBlend,worldDelta};
}
