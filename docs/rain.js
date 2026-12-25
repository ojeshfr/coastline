import * as THREE from './vendor/three.module.js';
import {galleryRainRoofNear,GALLERY_RAIN_GLSL} from './gallery-rain.js';

export const MAX_RAIN_DROPS=768;
const clamp=x=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
const fract=x=>x-Math.floor(x);
function seed(i,k){return fract(Math.sin(i*111.39+k*77.7)*43451.727)}

export const RAIN_VERTEX=`
attribute float endpoint;
uniform float rainClock,rainStrength,daylight;
uniform vec3 rainOrigin,viewerVelocity;
uniform vec2 weatherWind;
uniform vec3 rainBeamOrigin,rainBeamDirection;
uniform vec4 rainBeamShape; // gate, distance, outer cosine, inner cosine
varying float vOpacity,vBeamScatter;
void main(){
 vec3 box=vec3(36.,16.,44.);
 // Same deterministic world-space drop pool. The sky advects by a
 // positive texture-coordinate drift, so actual clouds travel opposite
 // that vector. Use the same physical wind direction for the heavier drops.
 float fallSpeed=5.5+position.y*4.;
 vec2 breeze=-weatherWind*(155.+45.*position.x);
 vec3 velocity=vec3(breeze.x,-fallSpeed,breeze.y);
 vec3 r=mod(position*box+velocity*rainClock-rainOrigin,box)-box*.5;
 r.y+=3.;
 // Finite exposure along the *apparent* ray velocity. A parked camera
 // sees ordinary slant rain; at motorway speed, incoming rain elongates
 // and radiates across the image. Only trail changes, not physical drops.
 vec3 relative=velocity-viewerVelocity;
 float relativeSpeed=length(relative);
 float exposure=.026+position.z*.025;
 vec3 trail=relative*min(exposure,1.45/max(.001,relativeSpeed));
 vec3 worldOffset=r-endpoint*trail;
 // Fade near the player and smoothly at the periodic volume edges.
 float dist=length(r);
 float nearFade=smoothstep(2.6,5.5,dist);
 float volumeFade=(1.-smoothstep(box.x*.36,box.x*.49,abs(r.x)))*(1.-smoothstep(box.z*.37,box.z*.49,abs(r.z)))*(1.-smoothstep(box.y*.40,box.y*.49,abs(r.y-3.)));
 // Approximate exposure spreading and drop-size variation, avoiding
 // unnaturally opaque lines as projected streaks grow with speed.
 float thin=mix(1.,.69,smoothstep(16.,58.,relativeSpeed));
 float sizeLight=mix(.89,1.10,position.y);
 vOpacity=rainStrength*nearFade*volumeFade*mix(.33,.58,daylight)*thin*sizeLight*(1.-endpoint*.80)/(1.+dist*.025);
 vBeamScatter=0.;
 if(rainBeamShape.x>0.){
   // Actual scene headlamp cone, range and current intensity, in the
   // same world coordinates as the existing physical rain pool. Outside
   // the light path night rain is less visible. Never a glass/UI overlay.
   vec3 lightRay=rainOrigin+r-rainBeamOrigin;
   float lampDistance=max(.001,length(lightRay));
   float facing=dot(lightRay/lampDistance,rainBeamDirection);
   float cone=smoothstep(rainBeamShape.z,rainBeamShape.w,facing);
   float range=1.-smoothstep(.72*rainBeamShape.y,rainBeamShape.y,lampDistance);
   float scatter=cone*range/(1.+.008*lampDistance*lampDistance);
   float dim=.62+1.05*scatter;
   vOpacity*=mix(1.,dim,rainBeamShape.x);
   vBeamScatter=rainBeamShape.x*scatter;
 }
 gl_Position=projectionMatrix*modelViewMatrix*vec4(worldOffset,1.);
}
`;
// Separate vertex program only while the real built gallery is within the
// visible rain volume. All original exterior/Low rain shaders are unchanged.
export const RAIN_GALLERY_VERTEX=RAIN_VERTEX
 .replace('varying float vOpacity,vBeamScatter;\nvoid main(){',`varying float vOpacity,vBeamScatter;\n${GALLERY_RAIN_GLSL}\nvoid main(){`)
 .replace(' vec3 worldOffset=r-endpoint*trail;',` vec3 worldOffset=r-endpoint*trail;
 vec3 physicalHead=rainOrigin+r;
 // Both endpoints share the same physical drop and reverse fall trajectory.
 if(rainRoofIntercept(physicalHead,velocity)){
   vOpacity=0.;vBeamScatter=0.;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(worldOffset,1.);return;
 }
 // A relative-motion streak can otherwise extend through a shelter edge.
 if(endpoint>.5)worldOffset=r-trail*rainRoofVisibleTrail(physicalHead,trail,velocity);`);
export const RAIN_FRAGMENT=`
uniform vec3 rainColor,rainBeamColor;
varying float vOpacity,vBeamScatter;
void main(){
 if(vOpacity<.002)discard;
 vec3 c=rainColor;
 if(vBeamScatter>0.)c=mix(c,rainBeamColor*.54,clamp(vBeamScatter*1.35,0.,.85));
 gl_FragColor=vec4(c,vOpacity);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`;
export function createRainField(){
 const positions=new Float32Array(MAX_RAIN_DROPS*6),ends=new Float32Array(MAX_RAIN_DROPS*2);
 for(let i=0;i<MAX_RAIN_DROPS;i++){
   for(let j=0;j<2;j++){const k=(i*2+j)*3;positions[k]=seed(i+1,3);positions[k+1]=seed(i+1,5);positions[k+2]=seed(i+1,11);ends[i*2+j]=j;}
 }
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('endpoint',new THREE.BufferAttribute(ends,1));geometry.setDrawRange(0,0);
 const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,uniforms:{
   rainClock:{value:0},rainStrength:{value:0},daylight:{value:1},rainOrigin:{value:new THREE.Vector3()},viewerVelocity:{value:new THREE.Vector3()},weatherWind:{value:new THREE.Vector2()},rainColor:{value:new THREE.Color(.37,.43,.47)},
   rainBeamOrigin:{value:new THREE.Vector3()},rainBeamDirection:{value:new THREE.Vector3(0,0,-1)},rainBeamShape:{value:new THREE.Vector4(0,1,.90,.98)},rainBeamColor:{value:new THREE.Color(1,1,1)},
   rainRoofBounds:{value:new THREE.Vector4()},rainRoofProfile:{value:new THREE.Vector2()},rainRoofSections:{value:null}
 },vertexShader:RAIN_VERTEX,fragmentShader:RAIN_FRAGMENT});
 const field=new THREE.LineSegments(geometry,material);field.frustumCulled=false;field.renderOrder=5;field.visible=false;field.name='Coastline rain field';
 return field;
}
function selectGalleryRainShader(field,cameraPosition,roof,wind,visible){
 const active=visible&&galleryRainRoofNear(roof,cameraPosition,wind),material=field.material,u=material.uniforms;
 if(active){
   if(field.userData.galleryRainRoof!==roof){
     field.userData.galleryRainRoof=roof;u.rainRoofBounds.value.set(roof.start,roof.end,roof.width,roof.thickness);
     u.rainRoofProfile.value.set(roof.crossSlope,roof.step);u.rainRoofSections.value=roof.samples;
   }
 }else if(field.userData.galleryRainRoof){
   field.userData.galleryRainRoof=null;u.rainRoofSections.value=null;u.rainRoofBounds.value.set(0,0,0,0);u.rainRoofProfile.value.set(0,0);
 }
 const shader=active?RAIN_GALLERY_VERTEX:RAIN_VERTEX;
 if(material.vertexShader!==shader){material.vertexShader=shader;material.needsUpdate=true;}
 return active;
}
export function updateRainField(field,cameraPosition,state,{quality='high',timeSeconds=0,enabled=true,reducedMotion=false,viewerSpeed=0,viewerHeading=0,cockpit=false,headlight=null,galleryRoof=null}={}){
 const intensity=enabled&&!reducedMotion?clamp(state?.rain):0;
 const ceiling=quality==='high'?MAX_RAIN_DROPS:0;
 const count=Math.min(ceiling,Math.floor(ceiling*intensity));
 field.visible=intensity>.025&&count>0;field.geometry.setDrawRange(0,field.visible?count*2:0);
 selectGalleryRainShader(field,cameraPosition,galleryRoof,state?.wind,field.visible&&quality==='high');
 const u=field.material.uniforms;
 // Reset on every mode switch first: chase/garage/day/no-rain/reduced
 // motion/Low retain the original output; no lingering active uniform.
 u.rainBeamShape.value.x=0;
 if(!field.visible){u.viewerVelocity.value.set(0,0,0);return 0;}
 field.position.copy(cameraPosition);u.rainOrigin.value.copy(cameraPosition);
 // Simulation speed is already m/s. Horizontal travel direction includes
 // drift velocity rather than the body yaw; no inferred browser frame rate
 // or delta from a camera cut, and no motion while garage/paused.
 const speed=Math.max(0,Math.min(100,Number.isFinite(viewerSpeed)?viewerSpeed:0)),heading=Number.isFinite(viewerHeading)?viewerHeading:0;
 u.viewerVelocity.value.set(-Math.sin(heading)*speed,0,-Math.cos(heading)*speed);
 u.rainClock.value=Number.isFinite(timeSeconds)?Math.max(0,timeSeconds):0;u.rainStrength.value=intensity;u.daylight.value=clamp(state.day);
 const w=state.wind||[0,0];u.weatherWind.value.set(Number.isFinite(w[0])?w[0]:0,Number.isFinite(w[1])?w[1]:0);
 const c=state.colors?.horizon||[.4,.4,.4],day=u.daylight.value;
 u.rainColor.value.setRGB(...c.map(v=>Math.max(.08,Math.min(.62,(Number.isFinite(v)?v:.4)*.55+.12*day))));
 // Existing world headlight is a root-level SpotLight with a world-space
 // target. Borrow position, beam cone and linear color; own no extra light.
 const night=1-day,t=clamp((night-.15)/.67),gate=t*t*(3-2*t);
 if(cockpit&&gate>0&&headlight?.isSpotLight&&headlight.target?.position&&headlight.color?.isColor&&
   Number.isFinite(headlight.intensity)&&headlight.intensity>0&&Number.isFinite(headlight.distance)&&headlight.distance>1&&
   Number.isFinite(headlight.angle)&&headlight.angle>0&&headlight.angle<Math.PI*.5&&Number.isFinite(headlight.penumbra)){
   const p=headlight.position,q=headlight.target.position,col=headlight.color,dir=u.rainBeamDirection.value;
   if(Number.isFinite(p.x+p.y+p.z+q.x+q.y+q.z+col.r+col.g+col.b)){
     dir.copy(q).sub(p);
     if(dir.lengthSq()>.001){
       dir.normalize();u.rainBeamOrigin.value.copy(p);u.rainBeamColor.value.copy(col);
       const outer=Math.cos(headlight.angle),inner=Math.max(outer+.0001,Math.cos(headlight.angle*(1-clamp(headlight.penumbra))));
       u.rainBeamShape.value.set(gate*clamp(headlight.intensity/1100),headlight.distance,outer,inner);
     }
   }
 }
 return count;
}
export function disposeRainField(field){
 field.removeFromParent();field.geometry.dispose();field.material.dispose();
}
