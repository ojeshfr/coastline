/** Original restrained premium PBR finishes for fictional Vela and Linea.
 * The legal locally shipped HDR is already the scene.environment on High.
 * No second texture, reflection probe, generated artwork or clearcoat shader
 * allocation. Match actual metallic / roughness response with shared PMREM.
 * Caller only invokes this on a cloned High cabin and owns any new materials.
 */
const FINISH=Object.freeze({
 suv:{alloy:'#a5a69e',alloyRough:.32,hideRough:.56,leatherRough:.54,glass:'#53616a'},
 apex:{alloy:'#899197',alloyRough:.28,hideRough:.51,leatherRough:.51,glass:'#52616b'},
 porsche:{alloy:'#a2a7ad',alloyRough:.28,hideRough:.50,leatherRough:.51,glass:'#53616a'},
 sedan:{alloy:'#b5babc',alloyRough:.33,hideRough:.57,leatherRough:.55,glass:'#58656b'},
});
export function refineCabinFinish(root,typeId,owned){
 const f=FINISH[typeId];if(!f||!root?.isObject3D||!(owned instanceof Set))return 0;
 const names=new Set(['Cabin · brushed satin alloy','Cabin · graphite leather','Cabin · warm saddle hide','Cabin · dimpled matte steering grip','Cabin · smoked instrument glass']),copies=new Map();
 function recolor(m){
  if(!m?.isMeshStandardMaterial||!names.has(m.name))return m;
  if(copies.has(m))return copies.get(m);
  const o=owned.has(m)?m:m.clone();owned.add(o);copies.set(m,o);
  if(m.name==='Cabin · brushed satin alloy'){
   o.color.set(f.alloy);o.roughness=f.alloyRough;o.metalness=.91;o.envMapIntensity=.94;
  }else if(m.name==='Cabin · smoked instrument glass'){
   // Existing dark glass fallback remains decorative when live inset is
   // disabled; restrained silver-coated specular response, no fake road.
   o.color.set(f.glass);o.roughness=.20;o.metalness=.69;o.envMapIntensity=.78;
   if(o.isMeshPhysicalMaterial){o.clearcoat=.34;o.clearcoatRoughness=.22;}
  }else {
   o.roughness=m.name==='Cabin · warm saddle hide'?f.hideRough:f.leatherRough;
   if(o.normalMap&&o.normalScale?.isVector2)o.normalScale.setScalar(.78);
   o.envMapIntensity=1;
   // Object-local leather fibres and softened edge lighting. Fade out the
   // fine grain at grazing angles to avoid sparkle on the wheel and dash.
   o.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vHide;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vHide=position;');
    shader.fragmentShader='varying vec3 vHide;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 weave=vec2(vHide.x+vHide.z*.31,vHide.y-vHide.z*.72)*463.;
      vec3 p3=fract(floor(weave).xyx*vec3(.1031,.1030,.0973));
      p3+=dot(p3,p3.yzx+33.33);
      float grain=fract((p3.x+p3.y)*p3.z)-.5;
      float fade=1.-smoothstep(.63,1.34,max(fwidth(weave.x),fwidth(weave.y)));
      float fres=1.-abs(dot(normal,normalize(vViewPosition)));
      outgoingLight+=diffuseColor.rgb*(.14+.38*fres*fres)*vec3(.56,.78,1.);
      outgoingLight*=1.+grain*.31*fade;
      #include <opaque_fragment>
    `);
   };
  }
  return o;
 }
 root.traverse(o=>{if(o.isMesh&&o.material)o.material=Array.isArray(o.material)?o.material.map(recolor):recolor(o.material);});return copies.size;
}
