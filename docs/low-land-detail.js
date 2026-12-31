/* Economy terrain: restrained, one-sample real CC0 ground luminance.
 * The unmodified Lambert vertex colour remains the exact fallback.
 * World-continuous oblique projection avoids UV tile/chunk seams and stretches
 * substantially less on roadside slopes than purely horizontal XZ projection.
 */
import * as THREE from './vendor/three.module.js';

export const LOW_LAND_DETAIL_SPEC=Object.freeze({
  file:'coast-ground-low-detail.webp',
  url:new URL('./assets/environment/coast-ground-low-detail.webp',import.meta.url),
  width:512,height:512,bytes:20346,
  sha256:'443c7163c0c56f21306e999630354d03e283bb0c7e43523d9b45a2e78eee7def',
  mean:0.338,repeatMetres:3.15,fadeNear:25,fadeFar:110,
  maxGPUMipBytes:1398100 // 512 RGBA8 through 1x1, no other detail textures
});

export function lowLandProjection(x,y,z){
  const u=x+.38*y,v=z+.27*y;
  return [(.9063078*u+.4226183*v)/3.15+.13*Math.sin(.17*u+.11*v),
    (-.4226183*u+.9063078*v)/3.15+.13*Math.sin(-.13*u+.19*v)];
}
export function lowLandFade(distance){
  const t=Math.max(0,Math.min(1,(distance-25)/85));
  return 1-t*t*(3-2*t);
}
export function lowLandFactor(luminance,distance,mix=1){
  const gain=Math.max(.73,Math.min(1.33,1+(luminance-.338)*5.8));
  return 1+(gain-1)*lowLandFade(distance)*Math.max(0,Math.min(1,mix));
}

export function installLowLandShader(material,uniforms){
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec3 vLowLandWorld; varying vec2 vLowLandUV;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n'+
      'vLowLandWorld=(modelMatrix*vec4(transformed,1.)).xyz;\n'+
      'vec2 llp=vLowLandWorld.xz+vLowLandWorld.y*vec2(.38,.27);\n'+
      'vLowLandUV=vec2(.9063078*llp.x+.4226183*llp.y,-.4226183*llp.x+.9063078*llp.y)/3.15;\n'+
      'vLowLandUV+=.13*sin(vec2(dot(llp,vec2(.17,.11)),dot(llp,vec2(-.13,.19))));\n');
    shader.fragmentShader=`varying vec3 vLowLandWorld; varying vec2 vLowLandUV; uniform sampler2D uLowLandMap; uniform float uLowLandMix,uLowLandSnow;
float llHash(vec2 p){p=fract(p*vec2(.1031,.11369));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
float llNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(llHash(i),llHash(i+vec2(1.,0.)),f.x),mix(llHash(i+vec2(0.,1.)),llHash(i+1.),f.x),f.y);
}
`+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      // One texture lookup, multiplied into the existing linear RGB equally:
      // no injected hue or changes to the Lambert lighting/fog/shadow pipeline.
      if(uLowLandMix>.001){
        float llFade=1.-smoothstep(25.,110.,length(vLowLandWorld-cameraPosition));
        float llLum=texture2D(uLowLandMap,vLowLandUV).r;
        float llGain=clamp(1.+(llLum-.338)*5.8,.73,1.33);
        diffuseColor.rgb*=mix(1.,llGain,llFade*uLowLandMix);
      }
      vec3 llCross=cross(dFdx(vLowLandWorld),dFdy(vLowLandWorld));
      vec3 llUp=abs(llCross*inversesqrt(max(dot(llCross,llCross),1.e-8)));
      if(uLowLandSnow>.001){
        float llElev=smoothstep(-11.3,-9.8,vLowLandWorld.y);
        float llMacro=llNoise(vLowLandWorld.xz*.045+vec2(13.7,5.2));
        float llPatch=llNoise(vLowLandWorld.xz*.21+vec2(41.3,17.9)+llMacro*1.3);
        float llFlat=smoothstep(.46,.84,llUp.y+(llMacro-.5)*.22+(llPatch-.5)*.12);
        float llScour=smoothstep(.24,.78,.55*llMacro+.45*llPatch);
        float llCov=clamp(llFlat*llElev*(.34+.56*llScour)*uLowLandSnow,0.,.86);
        float llL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(llL)*vec3(.90,.93,.97),uLowLandSnow*.54);
        float llRelief=clamp(llL/.15,.78,1.16);
        vec3 llDirty=vec3(.36,.37,.39)*mix(1.,llRelief,.55);
        vec3 llClean=mix(vec3(.51,.53,.57),vec3(.65,.67,.71),clamp(.4*llMacro+.6*llPatch,0.,1.))*mix(1.,llRelief,.28);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(llDirty,llClean,smoothstep(.28,.72,llCov)),llCov);
      }`);
  };
  material.customProgramCacheKey=()=> 'coastline-low-land-detail-v1';
  return material;
}

async function decodeLocalWebP(bytes){
  const blob=new Blob([bytes],{type:'image/webp'});
  if(typeof createImageBitmap==='function'){
    try{return await createImageBitmap(blob);}catch{/* browser HTML decode fallback */}
  }
  if(typeof Image==='undefined'||typeof URL.createObjectURL!=='function')throw Error('Image decode unavailable');
  const u=URL.createObjectURL(blob);
  try{
    return await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Image decode failed'));im.src=u;});
  }finally{URL.revokeObjectURL(u);}
}
function makeTexture(image){
  const map=new THREE.Texture(image);
  map.colorSpace=THREE.NoColorSpace; // encoded grayscale is deliberately a scalar, never an RGB albedo
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
  map.generateMipmaps=true;map.anisotropy=1;map.flipY=false;map.needsUpdate=true;
  return map;
}
function disposeImage(image){try{image?.close?.();}catch{/* cleanup should not alter fallback */}}
function closeMap(map){if(!map)return;disposeImage(map.image);map.dispose();}
function exactWebP(bytes){
  if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==LOW_LAND_DETAIL_SPEC.bytes)return false;
  const d=new DataView(bytes);
  return d.getUint32(0,false)===0x52494646&&d.getUint32(4,true)===d.byteLength-8&&d.getUint32(8,false)===0x57454250;
}
function digestHex(bytes){return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');}

export class LowLandDetail {
  constructor({
    browser=typeof document!=='undefined',
    fetcher=globalThis.fetch?.bind(globalThis),
    digest=globalThis.crypto?.subtle?.digest.bind(globalThis.crypto.subtle),
    decoder=decodeLocalWebP,textureFactory=makeTexture
  }={}){
    this.browser=browser;this.fetcher=fetcher;this.digest=digest;this.decoder=decoder;this.textureFactory=textureFactory;
    this.active=false;this.requested=false;this.failed=false;this.disposed=false;this.map=null;this.promise=null;this.controller=null;
    this.uniforms={uLowLandMap:{value:null},uLowLandMix:{value:0},uLowLandSnow:{value:0}};
    this.material=installLowLandShader(new THREE.MeshLambertMaterial({vertexColors:true}),this.uniforms);
  }
  setQuality(quality){
    if(this.disposed)return;
    this.active=quality==='low';
    if(!this.active){
      // Pending decoded map can remain cached for the next Low selection but is
      // not bound or uploaded in High. High uses its original material/program.
      this.uniforms.uLowLandMap.value=null;this.uniforms.uLowLandMix.value=0;
    }else if(this.map)this.uniforms.uLowLandMap.value=this.map;
    else if(!this.requested)void this.request();
  }
  request(){
    if(this.promise)return this.promise;
    if(!this.browser||!this.active||this.requested||this.disposed||!this.fetcher||!this.digest)return null;
    this.requested=true;
    const controller=this.controller=new AbortController();
    this.promise=(async()=>{
      let image=null,map=null;
      try{
        const res=await this.fetcher(LOW_LAND_DETAIL_SPEC.url.href,{signal:controller.signal,mode:'same-origin',credentials:'same-origin'});
        if(this.disposed||!res.ok)throw Error('Unavailable');
        const bytes=await res.arrayBuffer();
        if(this.disposed||!exactWebP(bytes)||digestHex(await this.digest('SHA-256',bytes))!==LOW_LAND_DETAIL_SPEC.sha256)throw Error('Invalid low ground texture');
        if(this.disposed)return false;
        image=await this.decoder(bytes);
        if(this.disposed||(image.naturalWidth||image.width)!==LOW_LAND_DETAIL_SPEC.width||(image.naturalHeight||image.height)!==LOW_LAND_DETAIL_SPEC.height)throw Error('Invalid decoded low ground texture');
        map=this.textureFactory(image);image=null;
        if(this.disposed){closeMap(map);return false;}
        this.map=map;
        if(this.active)this.uniforms.uLowLandMap.value=map;
        return true;
      }catch{
        disposeImage(image);
        if(map&&!this.map)closeMap(map);
        if(!this.disposed)this.failed=true;
        return false;
      }finally{
        if(this.controller===controller)this.controller=null;
      }
    })();
    return this.promise;
  }
  update(dt){
    if(this.disposed||!this.active||!this.map)return;
    const v=this.uniforms.uLowLandMix;
    const elapsed=Number.isFinite(dt)?Math.max(0,Math.min(.12,dt)):0;
    // A progressive attach avoids flashing a hard texture pop mid-drive.
    v.value+= (1-v.value)*(1-Math.exp(-6*elapsed));
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;this.active=false;this.controller?.abort();this.controller=null;
    this.uniforms.uLowLandMap.value=null;this.uniforms.uLowLandMix.value=0;
    closeMap(this.map);this.map=null;
    // World retains ownership of its shared Lambert material and disposes it once.
  }
}
