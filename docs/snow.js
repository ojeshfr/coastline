import * as THREE from './vendor/three.module.js';
import {galleryRainRoofNear,GALLERY_RAIN_GLSL} from './gallery-rain.js';

export const MAX_SNOW_FLAKES=1440;
const LOW_SNOW_FLAKES=320;
const clamp=x=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
const fract=x=>x-Math.floor(x);
function seed(i,k){return fract(Math.sin(i*127.19+k*91.7)*43758.5453123);}

export const SNOW_VERTEX=`
attribute vec4 flakeSeed;
uniform float snowClock,snowStrength,daylight;
uniform vec3 snowOrigin,viewerVelocity;
uniform vec2 weatherWind;
uniform vec3 snowBeamOrigin,snowBeamDirection;
uniform vec4 snowBeamShape; // gate, distance, outer cosine, inner cosine
varying vec2 vUv;
varying float vOpacity,vBeamScatter;
void main(){
 vUv=uv;
 vec3 box=vec3(29.,13.,36.);
 float fallSpeed=1.15+flakeSeed.y*1.25;
 vec2 breeze=-weatherWind*(190.+95.*flakeSeed.x);
 vec3 velocity=vec3(breeze.x,-fallSpeed,breeze.y);
 float swirlPhase=snowClock*(1.15+1.05*flakeSeed.w)+flakeSeed.z*6.2831853;
 vec3 flutter=vec3(
   sin(swirlPhase)*.46+cos(swirlPhase*.63)*.22,
   sin(swirlPhase*1.31+1.1)*.12,
   cos(swirlPhase*.91)*.42
 );
 vec3 r=mod(flakeSeed.xyz*box+velocity*snowClock-snowOrigin,box)-box*.5+flutter;
 r.y+=2.5;
 float dist=length(r);
 float nearFade=smoothstep(1.65,3.6,dist);
 float nearBoost=1.+.35*(1.-smoothstep(2.2,8.5,dist));
 float volumeFade=(1.-smoothstep(box.x*.37,box.x*.49,abs(r.x)))
   *(1.-smoothstep(box.z*.38,box.z*.49,abs(r.z)))
   *(1.-smoothstep(box.y*.40,box.y*.49,abs(r.y-2.5)));
 vOpacity=clamp(snowStrength*nearFade*volumeFade*mix(.66,.90,daylight)*mix(.65,1.0,flakeSeed.y)*nearBoost/(1.+dist*.028),0.,.92);
 vBeamScatter=0.;
 if(snowBeamShape.x>0.){
   vec3 lightRay=snowOrigin+r-snowBeamOrigin;
   float lampDistance=max(.001,length(lightRay));
   float facing=dot(lightRay/lampDistance,snowBeamDirection);
   float cone=smoothstep(snowBeamShape.z,snowBeamShape.w,facing);
   float range=1.-smoothstep(.72*snowBeamShape.y,snowBeamShape.y,lampDistance);
   float scatter=cone*range/(1.+.007*lampDistance*lampDistance);
   vOpacity*=mix(1.,.86+1.55*scatter,snowBeamShape.x);
   vBeamScatter=snowBeamShape.x*scatter;
 }
 vec4 mvPosition=modelViewMatrix*vec4(r,1.);
 float flakeSize=mix(.025,.067,flakeSeed.w)*(.86+.24*snowStrength);
 // Differentiate perspective projection. Forward motion produces outward
 // streaks at the edges and small drifting flakes at the vanishing point.
 vec3 relView=(viewMatrix*vec4(velocity-viewerVelocity,0.)).xyz;
 vec2 relXY=relView.xy+relView.z*mvPosition.xy/max(1.,-mvPosition.z);
 float relLen=length(relXY);
 vec2 dir=relLen>.5?relXY/relLen:vec2(0.,-1.);
 vec2 perp=vec2(-dir.y,dir.x);
 float stretch=1.+min(2.35,relLen*.0045/flakeSize);
 vOpacity/=sqrt(stretch);
 mvPosition.xy+=dir*(position.y*flakeSize*stretch)+perp*(position.x*flakeSize);
 gl_Position=projectionMatrix*mvPosition;
}
`;

export const SNOW_GALLERY_VERTEX=SNOW_VERTEX
 .replace('varying float vOpacity,vBeamScatter;\nvoid main(){',`varying float vOpacity,vBeamScatter;\n${GALLERY_RAIN_GLSL}\nvoid main(){`)
 .replace(' r.y+=2.5;',` r.y+=2.5;
 if(rainRoofIntercept(snowOrigin+r,velocity)){
   vOpacity=0.;vBeamScatter=0.;
   gl_Position=vec4(2.,2.,2.,1.);return;
 }`);

export const SNOW_FRAGMENT=`
uniform vec3 snowColor,snowBeamColor;
varying vec2 vUv;
varying float vOpacity,vBeamScatter;
void main(){
 vec2 p=vUv*2.-1.;
 float r=length(p);
 float soft=1.-smoothstep(.24,.96,r);
 float alpha=vOpacity*soft*(.55+.45*soft);
 if(alpha<.003)discard;
 vec3 c=snowColor;
 if(vBeamScatter>0.)c=mix(c,snowBeamColor*.92,clamp(vBeamScatter*1.45,0.,.90));
 gl_FragColor=vec4(c,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`;

export function createSnowField(){
 const geometry=new THREE.InstancedBufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,-.5,.5,0,.5,.5,0],3));
 geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));
 // The view-space perp/dir basis has negative determinant; reverse winding for FrontSide.
 geometry.setIndex([0,2,1,2,3,1]);
 const seeds=new Float32Array(MAX_SNOW_FLAKES*4);
 for(let i=0;i<MAX_SNOW_FLAKES;i++){
   const k=i*4;
   seeds[k]=seed(i+1,3);
   seeds[k+1]=seed(i+1,5);
   seeds[k+2]=seed(i+1,11);
   seeds[k+3]=seed(i+1,17);
 }
 geometry.setAttribute('flakeSeed',new THREE.InstancedBufferAttribute(seeds,4));
 geometry.instanceCount=0;
 const material=new THREE.ShaderMaterial({
   transparent:true,depthWrite:false,depthTest:true,
   uniforms:{
     snowClock:{value:0},snowStrength:{value:0},daylight:{value:1},
     snowOrigin:{value:new THREE.Vector3()},viewerVelocity:{value:new THREE.Vector3()},
     weatherWind:{value:new THREE.Vector2()},snowColor:{value:new THREE.Color(.76,.82,.88)},
     snowBeamOrigin:{value:new THREE.Vector3()},snowBeamDirection:{value:new THREE.Vector3(0,0,-1)},
     snowBeamShape:{value:new THREE.Vector4(0,1,.90,.98)},snowBeamColor:{value:new THREE.Color(1,1,1)},
     rainRoofBounds:{value:new THREE.Vector4()},rainRoofProfile:{value:new THREE.Vector2()},rainRoofSections:{value:null}
   },
   vertexShader:SNOW_VERTEX,fragmentShader:SNOW_FRAGMENT
 });
 const field=new THREE.Mesh(geometry,material);
 field.frustumCulled=false;field.renderOrder=5;field.visible=false;field.name='Coastline snow field';
 return field;
}

function selectGallerySnowShader(field,cameraPosition,roof,wind,visible){
 const active=visible&&galleryRainRoofNear(roof,cameraPosition,wind),material=field.material,u=material.uniforms;
 if(active){
   if(field.userData.gallerySnowRoof!==roof){
     field.userData.gallerySnowRoof=roof;u.rainRoofBounds.value.set(roof.start,roof.end,roof.width,roof.thickness);
     u.rainRoofProfile.value.set(roof.crossSlope,roof.step);u.rainRoofSections.value=roof.samples;
   }
 }else if(field.userData.gallerySnowRoof){
   field.userData.gallerySnowRoof=null;u.rainRoofSections.value=null;u.rainRoofBounds.value.set(0,0,0,0);u.rainRoofProfile.value.set(0,0);
 }
 const shader=active?SNOW_GALLERY_VERTEX:SNOW_VERTEX;
 if(material.vertexShader!==shader){material.vertexShader=shader;material.needsUpdate=true;}
 return active;
}

export function updateSnowField(field,cameraPosition,state,{quality='high',timeSeconds=0,enabled=true,reducedMotion=false,viewerSpeed=0,viewerHeading=0,headlight=null,galleryRoof=null}={}){
 const intensity=enabled&&!reducedMotion?clamp(state?.snow):0;
 const ceiling=quality==='high'?MAX_SNOW_FLAKES:LOW_SNOW_FLAKES;
 const count=Math.min(ceiling,Math.floor(ceiling*intensity));
 field.visible=intensity>.025&&count>0;
 field.geometry.instanceCount=field.visible?count:0;
 selectGallerySnowShader(field,cameraPosition,galleryRoof,state?.wind,field.visible&&quality==='high');
 const u=field.material.uniforms;
 u.snowBeamShape.value.x=0;
 if(!field.visible){u.viewerVelocity.value.set(0,0,0);return 0;}
 field.position.copy(cameraPosition);u.snowOrigin.value.copy(cameraPosition);
 const speed=Math.max(0,Math.min(100,Number.isFinite(viewerSpeed)?viewerSpeed:0)),heading=Number.isFinite(viewerHeading)?viewerHeading:0;
 u.viewerVelocity.value.set(-Math.sin(heading)*speed,0,-Math.cos(heading)*speed);
 u.snowClock.value=Number.isFinite(timeSeconds)?Math.max(0,timeSeconds):0;
 u.snowStrength.value=intensity;u.daylight.value=clamp(state.day);
 const w=state.wind||[0,0];u.weatherWind.value.set(Number.isFinite(w[0])?w[0]:0,Number.isFinite(w[1])?w[1]:0);
 const c=state.colors?.horizon||[.65,.72,.78],day=u.daylight.value;
 u.snowColor.value.setRGB(...c.map((v,idx)=>Math.max(.32+.08*idx,Math.min(.94,(Number.isFinite(v)?v:.6)*(.44+.06*idx)+.50*day))));
 const night=1-day,t=clamp((night-.08)/.65),gate=t*t*(3-2*t);
 if(gate>0&&headlight?.isSpotLight&&headlight.target?.position&&headlight.color?.isColor&&
   Number.isFinite(headlight.intensity)&&headlight.intensity>0&&Number.isFinite(headlight.distance)&&headlight.distance>1&&
   Number.isFinite(headlight.angle)&&headlight.angle>0&&headlight.angle<Math.PI*.5&&Number.isFinite(headlight.penumbra)){
   const p=headlight.position,q=headlight.target.position,col=headlight.color,dir=u.snowBeamDirection.value;
   if(Number.isFinite(p.x+p.y+p.z+q.x+q.y+q.z+col.r+col.g+col.b)){
     dir.copy(q).sub(p);
     if(dir.lengthSq()>.001){
       dir.normalize();u.snowBeamOrigin.value.copy(p);u.snowBeamColor.value.copy(col);
       const outer=Math.cos(headlight.angle),inner=Math.max(outer+.0001,Math.cos(headlight.angle*(1-clamp(headlight.penumbra))));
       u.snowBeamShape.value.set(gate*clamp(headlight.intensity/1050),headlight.distance,outer,inner);
     }
   }
 }
 return count;
}

export function disposeSnowField(field){
 field.removeFromParent();field.geometry.dispose();field.material.dispose();
}
