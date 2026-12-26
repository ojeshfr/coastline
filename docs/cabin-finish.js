/** Original restrained premium PBR finishes for fictional Vela and Linea.
 * The legal locally shipped HDR is already the scene.environment on High.
 * No second texture, reflection probe, generated artwork or clearcoat shader
 * allocation. Match actual metallic / roughness response with shared PMREM.
 * Caller only invokes this on a cloned High cabin and owns any new materials.
 */
const FINISH=Object.freeze({
 apex:{alloy:'#899197',alloyRough:.28,hideRough:.51,leatherRough:.51,glass:'#52616b'},
 porsche:{alloy:'#a2a7ad',alloyRough:.28,hideRough:.50,leatherRough:.51,glass:'#53616a'},
 sedan:{alloy:'#b5babc',alloyRough:.33,hideRough:.57,leatherRough:.55,glass:'#58656b'},
});
export function refineCabinFinish(root,typeId,owned){
 const f=FINISH[typeId];if(!f||!root?.isObject3D||!(owned instanceof Set))return 0;
 const names=new Set(['Cabin · brushed satin alloy','Cabin · graphite leather','Cabin · warm saddle hide','Cabin · smoked instrument glass']),copies=new Map();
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
   if(o.normalMap&&o.normalScale?.isVector2)o.normalScale.setScalar(.62);
   o.envMapIntensity=1;
  }
  return o;
 }
 root.traverse(o=>{if(o.isMesh&&o.material)o.material=Array.isArray(o.material)?o.material.map(recolor):recolor(o.material);});return copies.size;
}
