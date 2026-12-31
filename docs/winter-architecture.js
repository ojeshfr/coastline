// Roof-only snow for the existing opaque cottage and beacon materials.
const declarations=`
uniform float uRoofSnow;
varying vec4 vRoofSnowSurface;
`;
const vertex=`
#include <project_vertex>
vRoofSnowSurface=vec4(0.);
if(uRoofSnow>0.){
 vec4 roofPosition=vec4(transformed,1.);
 #ifdef USE_INSTANCING
  roofPosition=instanceMatrix*roofPosition;
 #endif
 // Keep the loader's decoded node transform, including the beacon scale.
 vRoofSnowSurface=vec4((modelMatrix*roofPosition).xyz,
  inverseTransformDirection(transformedNormal,viewMatrix).y);
}
`;
const patchFunctions=`
float roofSnowHash(vec2 cell){
 vec3 q=fract(vec3(cell.xyx)*vec3(.1271,.11369,.13787));
 q+=dot(q,q.yzx+19.73);
 return fract((q.x+q.z)*q.y);
}
float roofSnowPatch(vec2 p){
 vec2 i=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(roofSnowHash(i),roofSnowHash(i+vec2(1.,0.)),f.x),
            mix(roofSnowHash(i+vec2(0.,1.)),roofSnowHash(i+vec2(1.)),f.x), f.y);
}
`;
const fragment=`
#include <roughnessmap_fragment>
if(uRoofSnow>0. && gl_FrontFacing && vRoofSnowSurface.w>.39){
 float snow=clamp(uRoofSnow,0.,1.);
 float ledge=smoothstep(.39,.85,vRoofSnowSurface.w);
 vec2 ground=vRoofSnowSurface.xz;
 float pockets=roofSnowPatch(ground*.83);
 float grain=roofSnowPatch(ground*2.7+vec2(11.8,-5.1));
 float deposit=smoothstep(.24,.83,.68*pockets+.32*grain+.22*snow);
 float cover=snow*ledge*deposit*.88;
 // Let the tile albedo and original normal map carry the roof relief.
 float tileValue=clamp(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)),0.,1.);
 vec3 crust=vec3(.65,.71,.77)*(.79+.17*grain+.22*sqrt(tileValue));
 diffuseColor.rgb=mix(diffuseColor.rgb,crust,cover);
 roughnessFactor=mix(roughnessFactor,.96,cover);
}
`;

export function applyRoofSnow(meshes,nodeName,materialName,snowUniform){
 if(!Number.isFinite(snowUniform?.value))return false;
 const roofs=meshes.filter(m=>m.name===nodeName&&m.material?.name===materialName);
 if(roofs.length!==1)return false;
 const roof=roofs[0],material=roof.material;
 if(!material.isMeshStandardMaterial||material.transparent||material.alphaTest>0||
    material.transmission>0||meshes.some(m=>m!==roof&&m.material===material))return false;
 const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.onBeforeCompile=function(shader,renderer){
  previous.call(this,shader,renderer);
  if(!shader.vertexShader.includes('#include <project_vertex>')||
     !shader.fragmentShader.includes('#include <roughnessmap_fragment>'))return;
  shader.uniforms.uRoofSnow=snowUniform;
  shader.vertexShader=declarations+shader.vertexShader.replace('#include <project_vertex>',vertex);
  shader.fragmentShader=declarations+patchFunctions+
   shader.fragmentShader.replace('#include <roughnessmap_fragment>',fragment);
 };
 material.customProgramCacheKey=()=>key+'|coast-roof-snow-v1';
 return true;
}
