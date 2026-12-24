/** Original gauge-coating illumination for desktop High. Existing transparent
 * LCD artwork is the live emissive print mask; background pixels and inactive
 * bars are not emissive. No new textures/programmed instruments or render pass.
 * Three's existing map chunk handles sRGB decoding and alpha as before.
 */
const clamp=v=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0));
export const INSTRUMENT_LIGHT_GLSL=`
uniform float coastGaugeNight;
uniform float coastGaugeOverlay;
vec4 coastlineGaugeLight(vec4 sampleColor,float nightAmount,float overlayKind){
 float peak=max(sampleColor.r,max(sampleColor.g,sampleColor.b));
 // The original screen artwork distinguishes dark substrate/disabled segments
 // from illuminated colored ticks, print and active numerals. Threshold in
 // the same linear space as Three's sRGB canvas-texture sampling.
 float activePrint=smoothstep(.037,.205,peak);
 float nearBlack=mix(.24,.14,overlayKind);
 float fullLight=mix(.64,.68,overlayKind);
 float physicalGain=mix(nearBlack,fullLight,activePrint);
 sampleColor.rgb*=mix(1.,physicalGain,nightAmount);
 // Original LCD alpha is authoritative; never paint an opaque background
 // onto its transparent, live pixels. Quiet inactive segments at night.
 float maskGain=mix(1.,mix(.72,1.,activePrint),overlayKind*nightAmount);
 sampleColor.a*=maskGain;
 return sampleColor;
}
`;
/** Bind to MeshBasicMaterial rather than duplicating face, font or gauge:
 * keep identical draw order, alpha-test, CanvasTexture, disposal and fog policy.
 */
export function installInstrumentLight(material,overlay=false){
 const lights={night:{value:0},overlay:{value:overlay?1:0}};material.userData.coastGaugeLight=lights;
 material.onBeforeCompile=shader=>{
  shader.uniforms.coastGaugeNight=lights.night;shader.uniforms.coastGaugeOverlay=lights.overlay;
  shader.fragmentShader=INSTRUMENT_LIGHT_GLSL+'\n'+shader.fragmentShader.replace('#include <map_fragment>',
    '#include <map_fragment>\n diffuseColor=coastlineGaugeLight(diffuseColor,coastGaugeNight,coastGaugeOverlay);');
 };
 material.customProgramCacheKey=()=> 'coastline-gauge-coating-1';
 return lights;
}
/** Day-night / weather adaption follows existing authoritative sky.
 * Cloud cover can only add modest dimming while daylight remains.
 */
export function instrumentLightTarget(night,cloudCover=0){
 const darkness=clamp(night),overcast=clamp(cloudCover);
 return clamp(darkness+(1-darkness)*.095*overcast*overcast);
}
export function adaptInstrumentLight(previous,target,dt,force=false){
 const p=clamp(previous),t=clamp(target);if(force||dt===0||!Number.isFinite(dt))return t;
 return p+(t-p)*(1-Math.exp(-Math.min(1,Math.max(0,dt))/.16));
}
