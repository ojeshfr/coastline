// High-only visual finish on the existing Stonegate prop strip. No new meshes,
// attributes, asset requests or physics. Existing CC0 mineral map pair and
// terrain photo readiness/wetness uniforms are shared with the terrain pass.
export const STONEGATE_SHOULDER_TAG=8;
export const STONEGATE_SHOULDER_SCALE=3.2;
export function stonegateShoulderVisual(p,outer){
 const x=p[0],z=p[2],c=.838670568,s=.544639035;
 // Fixed world-space rotation makes the repeating 3.2m source less aligned
 // with the road. Both normal and colour maps use the same affine projection.
 const uv=[(c*x-s*z)/STONEGATE_SHOULDER_SCALE,(s*x+c*z)/STONEGATE_SHOULDER_SCALE];
 // Same endpoint always has the same colour, including across chunk seams.
 const tone=.95+.035*Math.sin(z*.17+x*.071+1.2)+.022*Math.cos(z*.061-x*.19);
 // Tag 8's quarter-unit payload is a continuous outer-edge dust amount.
 return {uv,tag:STONEGATE_SHOULDER_TAG+(outer?.25:0),tone};
}
export function decorateStonegateShoulderMaterial(material){
 const before=material.onBeforeCompile,key=material.customProgramCacheKey;
 material.onBeforeCompile=function(s,renderer){
  before.call(this,s,renderer);
  // These exact uniforms already belong to World._photoUniforms and are
  // provided by the original masonry compile hook. No new loader/lifecycle.
  s.fragmentShader='uniform sampler2D uCoastMineral,uCoastMineralNormal; uniform float uCoastFloorMix;\n'+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
  vec2 sgGravelDx=dFdx(vCoastStoneUv.xy),sgGravelDy=dFdy(vCoastStoneUv.xy);
  float sgGravelRange=length(vViewPosition);
  if(vCoastStoneUv.z>7.5&&vCoastStoneUv.z<8.5&&uCoastFloorMix>.001){
   float sgDust=smoothstep(8.,8.25,vCoastStoneUv.z);
   float sgAmount=uCoastFloorMix*(1.-smoothstep(35.,110.,sgGravelRange));
   if(sgAmount>.005){
    vec3 sgGravel=texture2DGradEXT(uCoastMineral,vCoastStoneUv.xy,sgGravelDx,sgGravelDy).rgb;
    // Measured source linear-light means. Limit the contrast, retaining the
    // locally authored shoulder tone instead of turning it into dark mud.
    float sgGain=clamp(dot(sgGravel,vec3(.2126,.7152,.0722))/.1137,.57,1.56);
    vec3 sgChroma=clamp(sgGravel/vec3(.1505,.1080,.0622),vec3(.62),vec3(1.52));
    vec3 sgDetail=mix(vec3(sgGain),sgChroma,.28);
    float sgWeather=clamp(uApronWetness,0.,1.);
    diffuseColor.rgb*=mix(vec3(1.),sgDetail,sgAmount*(.84-.12*sgDust));
    diffuseColor.rgb*=mix(vec3(1.),vec3(1.035,1.020,.977),sgDust*sgAmount*(1.-sgWeather));
    diffuseColor.rgb*=1.-.17*sgWeather*sgAmount;
   }
  }
  `);
  // Reuse the original uniformly evaluated tangent-frame derivatives. This
  // independent branch cannot modify the cliff, masonry or hamlet tag paths.
  const anchor='vec3 rdp1=dFdx(-vViewPosition),rdp2=dFdy(-vViewPosition);vec2 rdu1=dFdx(vCoastStoneUv.xy),rdu2=dFdy(vCoastStoneUv.xy);';
  s.fragmentShader=s.fragmentShader.replace(anchor,anchor+`
    if(vCoastStoneUv.z>7.5&&vCoastStoneUv.z<8.5&&uCoastFloorMix>.01){
     float sgNormalAmount=uCoastFloorMix*.58*(1.-smoothstep(24.,72.,sgGravelRange));
     if(sgNormalAmount>.015){
      vec3 gp2=cross(rdp2,normal),gp1=cross(normal,rdp1);
      vec3 gt=gp2*rdu1.x+gp1*rdu2.x,gb=gp2*rdu1.y+gp1*rdu2.y;
      float gi=inversesqrt(max(max(dot(gt,gt),dot(gb,gb)),1.e-8));
      vec3 gn=texture2DGradEXT(uCoastMineralNormal,vCoastStoneUv.xy,sgGravelDx,sgGravelDy).xyz*2.-1.;
      gn.xy*=sgNormalAmount;gn.z=max(gn.z,.28);
      normal=normalize(mat3(gt*gi,gb*gi,normal)*gn);
     }
    }`);
 };
 material.customProgramCacheKey=()=>key.call(material)+'-stonegate-shoulder8';
 return material;
}
