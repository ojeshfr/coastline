// Real source normals remain in the Lambert lighting. The unlit hazel leaf
// diffuse median is 1.24x its prelit card, so use a gentler bounded floor
// than the olive. No additional texture lookup or emissive light at night.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const RULE={
 leaf:{base:.92,bounce:.56,credit:.75,strength:.78,cap:1.18},
 bark:{base:1.04,bounce:0,credit:.82,strength:.74,cap:1.18}
};
export function hazelFloorTint(canopy,bounce,leaf){
 const r=leaf?RULE.leaf:RULE.bark;return canopy.map((v,i)=>clamp(v*(r.base+r.bounce*bounce[i]),0,r.cap));
}
export function hazelIndirectFill(diffuse,direct,indirect,canopy,bounce,leaf){
 const r=leaf?RULE.leaf:RULE.bark,target=hazelFloorTint(canopy,bounce,leaf);
 return target.map((v,i)=>r.strength*Math.max(0,diffuse[i]*v-indirect[i]-direct[i]*r.credit));
}
export function installHazelIndirect(material,leaf,canopy,bounce,snow={value:0}){
 const r=leaf?RULE.leaf:RULE.bark,f=x=>x.toFixed(4);
 material.customProgramCacheKey=()=>leaf?'coast-hazel-indirect-v1-leaf':'coast-hazel-indirect-v1-bark';
 material.onBeforeCompile=s=>{
  s.uniforms.uCoastHazelCanopy={value:canopy};s.uniforms.uCoastHazelBounce=bounce;s.uniforms.uCoastHazelSnow=snow;
  if(leaf){
   s.vertexShader='varying float vCoastHazelUp;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    #ifdef USE_INSTANCING
     vCoastHazelUp=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*objectNormal).y;
    #else
     vCoastHazelUp=normalize(mat3(modelMatrix)*objectNormal).y;
    #endif`);
  }
  s.fragmentShader=(leaf?'varying float vCoastHazelUp; uniform float uCoastHazelSnow;\n':'')+'uniform vec3 uCoastHazelCanopy,uCoastHazelBounce;\n'+s.fragmentShader;
  if(leaf){
   s.fragmentShader=s.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
    if(uCoastHazelSnow>.001){
     float snL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(snL)*vec3(.74,.84,.90),uCoastHazelSnow*.38);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.66,.76),clamp(smoothstep(.15,.72,vCoastHazelUp)*uCoastHazelSnow*.92,0.,.88));
    }`);
  }
  const anchor='vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;';
  s.fragmentShader=s.fragmentShader.replace(anchor,`
   vec3 coastHazelFloorTint=clamp(uCoastHazelCanopy*(vec3(${f(r.base)})+${f(r.bounce)}*uCoastHazelBounce),vec3(0.),vec3(${f(r.cap)}));
   vec3 coastHazelDeficit=max(diffuseColor.rgb*coastHazelFloorTint-reflectedLight.indirectDiffuse-${f(r.credit)}*reflectedLight.directDiffuse,vec3(0.));
   reflectedLight.indirectDiffuse+=${f(r.strength)}*coastHazelDeficit;
   ${anchor}
  `);
 };
}
