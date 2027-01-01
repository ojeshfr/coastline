/* High-only road illumination for the player and the nearest three cars.
   Diffuse lamp spill and a separate wet-surface reflection share positions. */
export const STREAK_MAX=4;
export const STREAK_RANGE=120;
const TAIL=.22,BRAKE=.62,HEAD=1;

export function createStreakUniforms(Vector4){
 const four=()=>[new Vector4(),new Vector4(),new Vector4(),new Vector4()];
 return {uStreakPos:{value:four()},uStreakAxis:{value:four()},uStreakCount:{value:0},uExhaustLight:{value:0}};
}

const near=[null,null,null],nearDistance=[0,0,0];

// pos: x, road height, z, half length. axis: forward x, forward z, rear, front.
function pack(u,slot,model,rear,front){
 const p=model.position,yaw=model.rotation.y;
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
// end: lamp-pair centre on the road plane; facing: the way the lenses point.
float roadStreakLobe(vec3 world,vec2 end,vec2 facing,float roadY,float lampHeight,float puddle){
 vec2 toCamera=cameraPosition.xz-end;
 float span=length(toCamera);
 if(span<.5)return 0.;
 vec2 dir=toCamera/span,perp=vec2(-dir.y,dir.x),rel=world.xz-end;
 float along=dot(rel,dir),across=dot(rel,perp);
 if(along<=0.||along>=span||abs(across)>4.)return 0.;
 float seen=smoothstep(.05,.45,dot(facing,dir));
 if(seen<=0.)return 0.;
 // Planar mirror point of a lamp seen from the camera height.
 float eye=max(cameraPosition.y-roadY,.35);
 float centre=span*lampHeight/(lampHeight+eye);
 float stretch=mix(3.2,1.7,puddle)+centre*.35;
 float width=mix(.20,.10,puddle)+along*.004+length(cameraPosition-world)*.0012;
 float side=.68*abs(dot(vec2(-facing.y,facing.x),perp))*(1.-along/span);
 float a=(along-centre)/stretch,b=(abs(across)-side)/width;
 return seen*exp(-a*a-b*b)*smoothstep(0.,.5,along);
}
vec3 roadLightStreaks(vec3 world,float puddle){
 vec3 sum=vec3(0.);
 for(int i=0;i<4;i++){
  if(i>=uStreakCount)break;
  vec4 pos=uStreakPos[i],axis=uStreakAxis[i];
  if(abs(world.y-pos.y)>3.)continue;
  vec2 forward=axis.xy,offset=forward*pos.w;
  if(axis.z>0.)sum+=vec3(1.,.065,.025)*axis.z*roadStreakLobe(world,pos.xz-offset,-forward,pos.y,.72,puddle);
  if(axis.w>0.)sum+=vec3(.90,.94,1.)*axis.w*roadStreakLobe(world,pos.xz+offset,forward,pos.y,.62,puddle);
 }
 return sum;
}
`;

// Count is zero by day, on Low and in the garage.
export const roadLightStreakApplyGLSL=`
  if(uStreakCount>0)outgoingLight+=roadLampSpill(vWetWorld,diffuseColor.rgb)*uRoadRetroStrength;
  // Pressure-polished tracks expose a thin liquid film even when the
  // rest of the lane is dry powder. Suppress glints on packed snow.
  float trackFilm=snowSlushWet*(1.-snowPackMatte)*(.38+.29*polishedTrack);
  if(uStreakCount>0&&wetFilm+wetPuddle+trackFilm>.001){
    float shine=clamp(wetFilm*.16+wetPuddle*.84+trackFilm,0.,1.);
    vec3 streakPoint=vWetWorld;
    // The head of a wet reflection ripples across the ruts. Break up the
    // smooth lobe as it crosses rough patches without moving the lamps.
    streakPoint.xz+=vec2(.12,.37)*iceRipple;
    outgoingLight+=roadLightStreaks(streakPoint,wetPuddle)*shine*(1.+.73*iceRipple)*uRoadRetroStrength;
  }
`;
