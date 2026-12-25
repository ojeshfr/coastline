import * as THREE from './vendor/three.module.js';

export const MAX_RAIN_DROPS=768;
const clamp=x=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
const fract=x=>x-Math.floor(x);
function seed(i,k){return fract(Math.sin(i*111.39+k*77.7)*43451.727)}

export const RAIN_VERTEX=`
attribute float endpoint;
uniform float rainClock,rainStrength,daylight;
uniform vec3 rainOrigin,viewerVelocity;
uniform vec2 weatherWind;
varying float vOpacity;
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
 gl_Position=projectionMatrix*modelViewMatrix*vec4(worldOffset,1.);
}
`;
export const RAIN_FRAGMENT=`
uniform vec3 rainColor;
varying float vOpacity;
void main(){
 if(vOpacity<.002)discard;
 gl_FragColor=vec4(rainColor,vOpacity);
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
   rainClock:{value:0},rainStrength:{value:0},daylight:{value:1},rainOrigin:{value:new THREE.Vector3()},viewerVelocity:{value:new THREE.Vector3()},weatherWind:{value:new THREE.Vector2()},rainColor:{value:new THREE.Color(.37,.43,.47)}
 },vertexShader:RAIN_VERTEX,fragmentShader:RAIN_FRAGMENT});
 const field=new THREE.LineSegments(geometry,material);field.frustumCulled=false;field.renderOrder=5;field.visible=false;field.name='Coastline rain field';
 return field;
}
export function updateRainField(field,cameraPosition,state,{quality='high',timeSeconds=0,enabled=true,reducedMotion=false,viewerSpeed=0,viewerHeading=0}={}){
 const intensity=enabled&&!reducedMotion?clamp(state?.rain):0;
 const ceiling=quality==='high'?MAX_RAIN_DROPS:0;
 const count=Math.min(ceiling,Math.floor(ceiling*intensity));
 field.visible=intensity>.025&&count>0;field.geometry.setDrawRange(0,field.visible?count*2:0);
 const u=field.material.uniforms;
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
 return count;
}
export function disposeRainField(field){
 field.removeFromParent();field.geometry.dispose();field.material.dispose();
}
