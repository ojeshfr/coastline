
/* Near olive only: reconcile the prelit card's calibrated canopy average
   with the much darker normal-lit source mesh. A bounded indirect diffuse
   fill leaves real direct light, texture/vertex tint, alpha and fog intact.
   Not emissive, true SSS, a new light or another texture lookup. */
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const RULE={
 leaf:{base:1.04,bounce:.70,credit:.75,strength:.80,cap:1.30},
 bark:{base:1.14,bounce:0,credit:.82,strength:.76,cap:1.30}
};
export function oliveFloorTint(canopy,bounce,leaf){
 const r=leaf?RULE.leaf:RULE.bark;
 return canopy.map((v,i)=>clamp(v*(r.base+r.bounce*bounce[i]),0,r.cap));
}
// CPU reference matches the shader's componentwise indirect-light addition.
export function oliveIndirectFill(diffuse,direct,indirect,canopy,bounce,leaf){
 const r=leaf?RULE.leaf:RULE.bark,target=oliveFloorTint(canopy,bounce,leaf);
 return target.map((v,i)=>r.strength*Math.max(0,diffuse[i]*v-indirect[i]-direct[i]*r.credit));
}
export function installOliveIndirect(material,leaf,canopy,bounce,snow={value:0}){
 const r=leaf?RULE.leaf:RULE.bark,f=x=>x.toFixed(4);
 material.customProgramCacheKey=()=>leaf?'coast-olive-indirect-fill-v1-leaf':'coast-olive-indirect-fill-v1-bark';
 material.onBeforeCompile=s=>{
  // The existing canopy color and leaf bounce are live shared objects,
  // already updated by World.update for real weather, sun and night.
  s.uniforms.uCoastOliveCanopy={value:canopy};s.uniforms.uCoastOliveBounce=bounce;s.uniforms.uCoastOliveSnow=snow;
  if(leaf){
   s.vertexShader='varying float vCoastOliveUp;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    #ifdef USE_INSTANCING
     vCoastOliveUp=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*objectNormal).y;
    #else
     vCoastOliveUp=normalize(mat3(modelMatrix)*objectNormal).y;
    #endif`);
  }
  s.fragmentShader=(leaf?'varying float vCoastOliveUp; uniform float uCoastOliveSnow;\n':'')+'uniform vec3 uCoastOliveCanopy,uCoastOliveBounce;\n'+s.fragmentShader;
  if(leaf){
   s.fragmentShader=s.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
    if(uCoastOliveSnow>.001){
     float snL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(snL)*vec3(.74,.84,.90),uCoastOliveSnow*.38);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.66,.76),clamp(smoothstep(.15,.72,vCoastOliveUp)*uCoastOliveSnow*.92,0.,.88));
    }`);
  }
  const anchor='vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;';
  s.fragmentShader=s.fragmentShader.replace(anchor,`
   vec3 coastOliveFloorTint=clamp(uCoastOliveCanopy*(vec3(${f(r.base)})+${f(r.bounce)}*uCoastOliveBounce),vec3(0.),vec3(${f(r.cap)}));
   vec3 coastOliveDeficit=max(diffuseColor.rgb*coastOliveFloorTint-reflectedLight.indirectDiffuse-${f(r.credit)}*reflectedLight.directDiffuse,vec3(0.));
   reflectedLight.indirectDiffuse+=${f(r.strength)}*coastOliveDeficit;
   ${anchor}
  `);
 };
}
