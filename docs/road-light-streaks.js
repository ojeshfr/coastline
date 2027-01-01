/* High-only road illumination for the player and the nearest three cars.
   Diffuse lamp spill and a separate wet-surface reflection share positions. */
export const STREAK_MAX=4;
export const STREAK_RANGE=120;
const TAIL=.22,BRAKE=.62,HEAD=1;

export function createStreakUniforms(Vector4){
 const four=()=>[new Vector4(),new Vector4(),new Vector4(),new Vector4()];
 return {uStreakPos:{value:four()},uStreakAxis:{value:four()},uStreakBody:{value:four()},uStreakHeight:{value:new Float32Array(4)},uStreakCount:{value:0},uExhaustLight:{value:0}};
}

const near=[null,null,null],nearDistance=[0,0,0];

// pos: x, road height, z, half length. axis: forward x, forward z, rear, front.
function pack(u,slot,model,rear,front){
 const p=model.position,yaw=model.rotation.y;
 const {width,height}=model.userData;
 // Read the original body swatch, also present under the detailed models.
 let tint;
 for(const mesh of model.children||[]){
  if(mesh.name==='paint'){tint=mesh.material?.color;break;}
 }
 const w=Number.isFinite(width)?Math.max(.55,Math.min(1.25,width*.5)):.955;
 u.uStreakBody.value[slot].set(tint?.r??.24,tint?.g??.25,tint?.b??.28,w);
 u.uStreakHeight.value[slot]=Number.isFinite(height)?Math.max(.85,Math.min(2.6,height)):1.25;
 u.uStreakPos.value[slot].set(p.x,p.y,p.z,(model.userData.length||4.55)*.5);
 u.uStreakAxis.value[slot].set(-Math.sin(yaw),-Math.cos(yaw),rear,front);
}
function hasHeadlamps(model){
 const parts=model.children;
 for(let i=0;i<parts.length;i++)if(parts[i].name==='bulbs')return true;
 return false;
}

/* player: the createCar group, or null (garage) for no reflections at all.
   actors: Traffic actors. Brake state is read from what is actually shown:
   the player's current tail-lamp material and each actor's brakeState. */
export function packVehicleLights(u,player,actors,enabled){
 u.uStreakCount.value=0;u.uExhaustLight.value=0;
 if(!enabled||!player)return 0;
 const origin=player.position;
 if(!Number.isFinite(origin.x+origin.y+origin.z+player.rotation.y))return 0;
 const tail=player.userData.tailLights?.material;
 const pulse=player.userData.exhaustPulse;
 if(Number.isFinite(pulse))u.uExhaustLight.value=Math.max(0,Math.min(1,pulse));
 pack(u,0,player,tail?(tail.color.g>.9?BRAKE:TAIL):0,hasHeadlamps(player)&&player.userData.headlampsOff!==true?HEAD:0);
 let found=0;
 for(let i=0,n=actors?actors.length:0;i<n;i++){
  const a=actors[i];
  if(!a.active||!a.model.visible||!a.model.userData.tailLights)continue;
  const p=a.model.position,dx=p.x-origin.x,dz=p.z-origin.z,d=dx*dx+dz*dz;
  if(!(d<=STREAK_RANGE*STREAK_RANGE)||!Number.isFinite(p.y+a.model.rotation.y))continue;
  let slot=found;
  while(slot>0&&d<nearDistance[slot-1])slot--;
  if(slot>=STREAK_MAX-1)continue;
  for(let k=Math.min(found,STREAK_MAX-2);k>slot;k--){near[k]=near[k-1];nearDistance[k]=nearDistance[k-1];}
  near[slot]=a;nearDistance[slot]=d;
  if(found<STREAK_MAX-1)found++;
 }
 for(let i=0;i<found;i++){pack(u,i+1,near[i].model,near[i].brakeState?BRAKE:TAIL,HEAD);near[i]=null;}
 return u.uStreakCount.value=found+1;
}

// Up to four pairs of front and rear lobes on wet pavement.
// Each lobe covers both lamps of a pair. No derivatives inside the branches.
export const roadLightStreakGLSL=`
uniform vec4 uStreakPos[4],uStreakAxis[4];
uniform vec4 uStreakBody[4];
uniform float uStreakHeight[4];
uniform int uStreakCount;
uniform float uExhaustLight;
vec3 roadLampSpill(vec3 p,vec3 albedo){
 vec3 sum=vec3(0.);
 for(int i=0;i<4;i++){
  if(i>=uStreakCount)break;
  vec4 pos=uStreakPos[i],axis=uStreakAxis[i];
  vec2 rel=p.xz-pos.xz;
  if(dot(rel,rel)>840.||abs(p.y-pos.y)>2.)continue;
  float along=dot(rel,axis.xy),side=abs(dot(rel,vec2(-axis.y,axis.x)));
  float back=-along-pos.w;
  if(back>-.35&&back<5.&&side<3.8){
   float spread=.50+.32*max(back,0.);
   float x=(side-.68)/spread;
   float red=exp(-x*x)*smoothstep(-.35,.22,back)*(1.-smoothstep(.5,5.,back))/(1.+back*back*.61);
   sum+=vec3(.96,.018,.006)*red*axis.z;
   if(i==0){
    // Light deposited by the hot exhaust follows the two outlets as the
    // car rotates. It shares the actual shift envelope, including its echo.
    float burn=0.;
    if(uExhaustLight>.001&&back<1.65){
      vec2 q=vec2((side-.445)/.27,(back-.44)/.49);
      burn=uExhaustLight*exp(-dot(q,q))*smoothstep(-.08,.2,back);
    }
    sum+=vec3(5.9,1.63,.24)*burn;
   }
  }
  // Player has a real spotlight. Traffic projects twin short pools
  // anchored to its heading, with a common soft falloff at distance.
  float d=along-pos.w;
  if(i>0&&d>0.&&d<26.&&side<6.){
   float x=(side-.67)/(.47+.20*d);
   float reach=smoothstep(.2,2.,d)*(1.-smoothstep(12.,26.,d));
   sum+=vec3(1.,.91,.76)*exp(-x*x)*reach*axis.w*(1.75/(1.+.027*d*d));
  }
 }
 return sum*clamp(albedo*1.6,vec3(.08),vec3(.68));
}
// Inverse perspective projection onto the car's near end. The ray from
// the eye passes through this road pixel, then meets the virtual bumper
// below the road plane. This keeps lamp spacing correct during an orbit
// or powerslide. Blur is in projected vehicle metres, not screen pixels.
vec4 roadLightStreaks(vec3 world,float eye,float gloss,float aa){
 vec3 sum=vec3(0.);
 float cover=0.;
 for(int i=0;i<4;i++){
  if(i>=uStreakCount)break;
  vec4 pos=uStreakPos[i],axis=uStreakAxis[i];
  vec2 viewer=cameraPosition.xz-pos.xz;
  float axisEye=dot(viewer,axis.xy);
  float plane=abs(axisEye)-pos.w;
  if(plane<=.08)continue;
  vec2 facing=axis.xy*sign(axisEye);
  vec2 ray=cameraPosition.xz-world.xz;
  float towards=dot(ray,facing);
  if(towards<=plane*.22||towards>=plane)continue;
  float ratio=plane/towards;
  float h=eye*(ratio-1.);
  vec2 virtualPoint=viewer-ray*ratio;
  float side=abs(dot(virtualPoint,vec2(-facing.y,facing.x)));
  if(side>3.8)continue;
  vec4 body=uStreakBody[i];
  float halfWidth=body.w,roof=uStreakHeight[i];
  bool front=axisEye>0.;
  float span=length(viewer-facing*pos.w);
  float incidence=plane/max(span,.08);
  float fade=smoothstep(.05,.55,incidence)*(1.-smoothstep(80.,117.,span));
  float intensity=front?axis.w:axis.z;
  float spread=mix(.32,.125,gloss)+.006*span+min(.18,aa)*.45;
  float lensHeight=(front?.59:.67)+.28*(roof-1.15);
  float a=(side-.685*halfWidth)*max(.46,incidence)/spread;
  float b=(h-lensHeight)/(mix(.63,.235,gloss)+.034*span+min(.20,aa));
  // Preserve a tight reflection inside the softer elongated scattering.
  float dist=a*a+b*b;
  float core=1./(1.+dist*2.8);
  float haze=1./(1.+.48*a*a+.24*b*b);
  float lens=.88*haze*haze+(1.42+1.05*gloss)*core*core;
  float visibility=fade*smoothstep(.015,.19,h)*(1.-smoothstep(2.8,3.8,side));
  vec3 color=front?vec3(.78,.90,1.):vec3(1.,.032,.011);
  float loss=1./(1.+.00028*span*span);
  sum+=color*intensity*lens*loss*visibility;
  // A softened reflection of the painted bumper and lower grille anchors
  // the lights to the body. Keep dark paint dark even on a bright snow bank.
  float panel=(1.-smoothstep(halfWidth-.23,halfWidth+.13,side))
             *(1.-smoothstep(.46*roof,.87*roof,h))*visibility*loss;
  cover+=panel*.61;
  sum+=panel*body.rgb*(.043+.185*smoothstep(.20,.62,h));
  if(i==0&&!front){
   // Twin exhaust bursts share their timing with the actual engine event.
   vec2 fire=vec2((side-.445)/(.14+.35*spread),(h-.345)/.28);
   sum+=vec3(3.6,1.10,.21)*uExhaustLight*visibility*exp(-dot(fire,fire));
   float strip=(1.-smoothstep(.12,.72,side))*exp(-1.75*b*b);
   sum+=color*axis.z*.31*strip*visibility;
  }
 }
 return vec4(sum,min(cover,.77));
}
`;

// The exposure and sub-pixel grain below are shared with the street lamps.
export const roadLightStreakApplyGLSL=`
  if(uStreakCount>0)outgoingLight+=roadLampSpill(vWetWorld,diffuseColor.rgb)*uRoadRetroStrength;
  float trackFilm=clamp(snowSlushWet*.56+polishedTrack*.32,0.,1.)*(1.-.93*snowPackMatte);
  float roadWater=clamp(wetFilm*.32+wetPuddle*.89+trackFilm,0.,1.);
  float roadGloss=clamp(.13*wetFilm+.92*wetPuddle+.68*polishedTrack+.16*trackFilm,0.,1.);
  float reflectionPixel=max(fwidth(wetOffset),fwidth(wetZ));
  float eyeOnRoad=clamp(cameraPosition.y-7.5*(1.-cos(cameraPosition.z/240.))-2.*(1.-cos(cameraPosition.z/160.)),.35,10.);
  vec2 wavelet=vec2(0.);
  float highlights=1.;
  if((uStreakCount>0||uPassLamps>.5)&&roadWater>.0005){
    // Short transverse wavelets break the image into horizontal slivers.
    // Anchor them to the surface and filter them out beyond pixel scale.
    float fine=1.-smoothstep(.022,.107,reflectionPixel);
    float coarse=1.-smoothstep(.09,.54,reflectionPixel);
    wavelet.x=(roadWetNoise(vec2(wetOffset*3.7,wetZ*17.))-.5)*fine;
    wavelet.y=(roadWetNoise(vec2(wetOffset*1.71,wetZ*4.15))-.5)*coarse;
    wavelet+=iceRipple*vec2(.28,.19)*coarse;
    highlights=clamp(.95+1.19*wavelet.x+.78*wavelet.y,.28,1.68);
    if(uStreakCount>0){
      vec3 streakPoint=vWetWorld;
      streakPoint.xz+=vec2(.112*wavelet.x+.176*wavelet.y,.39*wavelet.x-.207*wavelet.y);
      vec4 imageLight=roadLightStreaks(streakPoint,eyeOnRoad,roadGloss,reflectionPixel);
      float film=roadWater*uRoadRetroStrength*(1.-wetPaint*.34);
      outgoingLight*=1.-film*imageLight.a;
      outgoingLight+=imageLight.rgb*film*highlights;
    }
  }
`;
