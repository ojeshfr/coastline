import * as THREE from './vendor/three.module.js';

const clamp = (v,a=0,b=1) => Math.max(a, Math.min(b,v));
const lerp = (a,b,t) => a+(b-a)*t;
const smooth = (a,b,x) => { const t=clamp((x-a)/(b-a)); return t*t*(3-2*t); };
const wrap = (v,n=1) => ((v%n)+n)%n;
const srgbLinear = c => c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4;
const rgb = h => [0,2,4].map(i=>srgbLinear(parseInt(h.slice(i,i+2),16)/255));
const palette = src=>Object.fromEntries(Object.entries(src).map(([k,h])=>[k,rgb(h)]));
const DAY=palette({zenith:'2865a6',horizon:'c5d8de',sun:'fff4dc',cloud:'f5f6f4',cloudShade:'596e88',ambient:'c5ddf9',ground:'a7ac96'});
const GOLDEN=palette({zenith:'435e9c',horizon:'e6b27b',sun:'ffab60',cloud:'fbd9ac',cloudShade:'666785',ambient:'a7bfe7',ground:'c0ac8b'});
const TWILIGHT=palette({zenith:'243753',horizon:'aa8c8a',sun:'ffb179',cloud:'b9a2a4',cloudShade:'3a475f',ambient:'718cb9',ground:'786f81'});
const NIGHT=palette({zenith:'07152a',horizon:'25394d',sun:'bacff7',cloud:'3a4c63',cloudShade:'172941',ambient:'8da2cf',ground:'626874'});
const STORM=palette({zenith:'566275',horizon:'a7b3ba',sun:'dde5e3',cloud:'d8dfe0',cloudShade:'4c5663',ambient:'acbdcc',ground:'899791'});
const RAIN=palette({zenith:'3f4a58',horizon:'889ba5',sun:'b9c2c6',cloud:'9faeb7',cloudShade:'333e4c',ambient:'90a3b4',ground:'798785'});
const SNOW=palette({zenith:'4b6078',horizon:'a9bac8',sun:'d6e3f0',cloud:'cfd9e2',cloudShade:'57687c',ambient:'a2b8d1',ground:'94a2b0'});
const KEYS=Object.keys(DAY);
const MODES=Object.freeze(['changing','clear','partly','overcast','rain','snow']);
const CONDITIONS={
  clear:{cloudCover:.14,rain:0,wetness:0,mist:.08,snow:0},
  partly:{cloudCover:.48,rain:0,wetness:0,mist:.16,snow:0},
  overcast:{cloudCover:.86,rain:0,wetness:.14,mist:.48,snow:0},
  rain:{cloudCover:.96,rain:.88,wetness:.98,mist:.84,snow:0},
  snow:{cloudCover:.84,rain:0,wetness:0,mist:.54,snow:.92},
  clearing:{cloudCover:.56,rain:0,wetness:.78,mist:.38,snow:0},
  dry:{cloudCover:.27,rain:0,wetness:.14,mist:.12,snow:0}
};
const WEATHER_KEYS=Object.keys(CONDITIONS.clear);
const CYCLE=['partly','overcast','rain','clearing','dry','clear','partly'];
const segmentSeconds=75;
function blendFields(a,b,t,keys){return Object.fromEntries(keys.map(k=>[k,lerp(a[k],b[k],t)]))}
export const WEATHER_MODES=MODES;
// High-only marine visibility. Cool low-altitude air carries condensed
// droplets; clearer air aloft preserves the elevated coastal view. Keep
// the existing scene Fog material/near-far contract and all Economy/clear
// values exact. This is an analytic weather approximation, not simulation.
export function applyMarineFog(fog,state,quality,eyeY){
 const low=quality==='low';
 fog.near=(low?125:150)*state.fogNearFactor;fog.far=(low?560:1050)*state.fogFarFactor;
 const mist=clamp(Number.isFinite(state.mist)?state.mist:0);
 const gate=quality==='high'?smooth(.20,.72,mist):0;
 // A negative density is the exact pre-existing water-haze path.
 if(gate<=0)return -1;
 const height=Math.max(0,(Number.isFinite(eyeY)?eyeY:0)+11.6);
 const scaleHeight=28+28*mist,h=height/scaleHeight,density=Math.exp(-h),local=gate*density;
 // Maintain a close visibility floor even under heavy rain. All ordinary
 // geometry still shares the same existing single fog shader and palette.
 fog.near*=1-.38*local;fog.far*=1-.20*local;
 // Analytic vertical density integrated from the eye to the flat ocean.
 // This is uniform over the entire plane, so compute it once per frame
 // not an extra per-pixel exponential or fullscreen pass.
 const meanDensity=h===0?1:-Math.expm1(-h)/h;
 const layered=.00090+.00095*mist+(.00025+.0030*mist)*meanDensity;
 return lerp(.00090+.0022*mist,layered,gate);
}

export function sampleWeather(seconds=0,mode='changing'){
 const t=Number.isFinite(seconds)?Math.max(0,seconds):0;
 if(MODES.includes(mode)&&mode!=='changing')return {...CONDITIONS[mode],mode,wind:[.012,.0038]};
 // Rain clears before the wet road dries; a non-random clock is reproducible.
 const segment=wrap(t,segmentSeconds*(CYCLE.length-1))/segmentSeconds;
 const i=Math.floor(segment),blend=smooth(.0,.90,segment-i);
 const w=blendFields(CONDITIONS[CYCLE[i]],CONDITIONS[CYCLE[i+1]],blend,WEATHER_KEYS);
 return {...w,mode:'changing',wind:[.012,.0038]};
}
export class WeatherTransition {
 constructor(mode='changing',weatherSeconds=0,duration=2.2){
   this.mode=MODES.includes(mode)?mode:'changing';
   this.duration=Number.isFinite(duration)?clamp(duration,.25,8):2.2;
   this.current=sampleWeather(weatherSeconds,this.mode);
   this.from=null;this.elapsed=this.duration;
 }
 get active(){return this.from!==null}
 setMode(mode,weatherSeconds=0){
   const m=MODES.includes(mode)?mode:'changing';
   if(m===this.mode)return false;
   this.from={...this.current,wind:[...this.current.wind]};
   this.mode=m;this.elapsed=0;return true;
 }
 sample(weatherSeconds=0,visualDelta=0){
   const to=sampleWeather(weatherSeconds,this.mode);
   if(!this.active){this.current=to;return to;}
   this.elapsed=Math.min(this.duration,this.elapsed+(Number.isFinite(visualDelta)?Math.max(0,visualDelta):0));
   const t=smooth(0,this.duration,this.elapsed);
   this.current={...blendFields(this.from,to,t,WEATHER_KEYS),mode:this.mode,wind:this.from.wind.map((v,i)=>lerp(v,to.wind[i],t))};
   if(this.elapsed>=this.duration){this.current=to;this.from=null;}
   return this.current;
 }
}
function mixRGB(a,b,t){return a.map((v,i)=>lerp(v,b[i],t))}
function norm(a){const l=Math.hypot(...a)||1;return a.map(v=>v/l)}
export function sampleAtmosphere(phase=.58,elapsedSeconds=0,mode='changing',weatherOverride=null){
 const p=wrap(Number.isFinite(phase)?phase:.58),a=(p-.25)*2*Math.PI;
 const elevation=.87*Math.sin(a), horizontal=Math.sqrt(Math.max(0,1-elevation*elevation));
 const dir=norm([-Math.cos(a),0,-.60]);
 const sunDir=[dir[0]*horizontal,elevation,dir[2]*horizontal];
 // An inclined lunar orbit places a low winter moon over the inlet.
 const lunarAngle=-2.31+(p-.93)*Math.PI*2;
 const moonDir=norm([Math.cos(lunarAngle),.245+.12*Math.sin((p-.93)*Math.PI*2),Math.sin(lunarAngle)]);
 const day=smooth(-.16,.18,elevation), dawn=smooth(-.20,-.06,elevation), daylight=smooth(-.055,.19,elevation);
 const warm=(1-smooth(.09,.41,elevation))*daylight;
 const weather=weatherOverride||sampleWeather(elapsedSeconds,mode);
 const snow=clamp(Number.isFinite(weather.snow)?weather.snow:0);
 const grey=smooth(.45,.95,weather.cloudCover);
 const colors={};
 for(const k of KEYS){
   const twilightColor=mixRGB(NIGHT[k],TWILIGHT[k],dawn);
   const noonColor=mixRGB(DAY[k],GOLDEN[k],warm);
   const clear=mixRGB(twilightColor,noonColor,daylight);
   // Storm tint is scaled in linear space: no bright grey sky during night.
   const stormDay=mixRGB(STORM[k],RAIN[k],weather.rain);
   const stormNight=NIGHT[k].map(v=>v*(1-.27*weather.rain));
   const storm=mixRGB(stormNight,stormDay,day);
   let col=mixRGB(clear,storm,grey*.83);
   if(snow>0){
     const snowNight=(k==='ambient'||k==='ground')?mixRGB(NIGHT[k],SNOW[k],.16):NIGHT[k].map(v=>v*.94);
     const snowTone=mixRGB(snowNight,SNOW[k],day);
     col=mixRGB(col,snowTone,snow*.86);
   }
   colors[k]=col;
 }
 const solarAngle=Math.atan2(sunDir[2],sunDir[0]);
 const delta=lunarAngle-solarAngle;
 const keyAngle=solarAngle+Math.atan2(Math.sin(delta),Math.cos(delta))*(1-smooth(.045,.25,day));
 const keyY=lerp(moonDir[1],Math.max(.035,sunDir[1]),smooth(.045,.25,day));
 const keyH=Math.sqrt(Math.max(0,1-keyY*keyY));
 const keyDir=[keyH*Math.cos(keyAngle),keyY,keyH*Math.sin(keyAngle)];
 const sunVisible=smooth(-.025,.025,elevation);
 const transmission=1-grey*.86;
 // Preserve the daytime/golden grading and the dark sky itself. Ease in a
 // modest moon/sky bounce and longer low-beam throw only after late twilight.
 const nightAid=smooth(.55,.98,1-day);
 // Diffuse moonlight through cloud and cool upward bounce from snow.
 // Leave the road-facing beam independent of the night fill.
 const sunIntensity=(lerp(.09,2.68,smooth(-.035,.22,elevation))+.025*nightAid)*transmission+.31*nightAid*(1-.42*grey);
 const ambientIntensity=(lerp(.59,1.58,day)*(1-.18*grey)+.19*nightAid*(1-.25*grey))*(1+.05*snow*day)+nightAid*(.10+.17*snow);
 const environmentIntensity=lerp(.11,.51,day)*(1-.31*grey)+.035*nightAid*(1-.45*grey);
 // Keep the same one warm dipped spotlight and its distance attenuation.
 // Additional rain/snow visibility is concentrated in its road-facing cone.
 const precipBeam=Math.max(weather.rain*.42,snow*.38);
 const headlightIntensity=760*Math.max(1-day,precipBeam)+nightAid*(620+120*Math.max(weather.rain,snow*.85));
 const headlightRange=90+18*nightAid+8*snow*nightAid;
 const roadRetroStrength=nightAid*(1-.17*weather.wetness);
 const veil=nightAid*snow;
 const fogNearFactor=(1-.65*weather.mist)*(1-.58*veil), fogFarFactor=(1-.68*weather.mist)*(1-.29*veil);
 const label=day<.25?'Night':elevation<.05?'Twilight':warm>.65?(p<.5?'Sunrise':'Golden hour'):'Daylight';
 const weatherLabel=snow>.28?'Snow':weather.rain>.28?'Rain':weather.cloudCover>.72?'Overcast':weather.cloudCover>.28?'Partly cloudy':'Clear';
 return {...weather,snow,colors,phase:p,day,warm,night:1-day,sunDir,moonDir,keyDir,sunVisible,sunIntensity,ambientIntensity,environmentIntensity,headlightIntensity,headlightRange,roadRetroStrength,fogNearFactor,fogFarFactor,label,weatherLabel};
}

// A periodic value-noise atlas packs three independent, fractally layered fields.
// It is project-generated, mipmapped and seam-safe, and ships without image assets.
function hash(x,y,seed){
 let n=Math.imul(x+1779033703,1597334677)^Math.imul(y+1013904223,3812015801)^Math.imul(seed,2246822519);
 n=Math.imul(n^(n>>>16),2246822519); n=Math.imul(n^(n>>>13),3266489917);
 return ((n^(n>>>16))>>>0)/4294967295;
}
function valueNoise(x,y,cells,seed){
 const u=x*cells,v=y*cells,ix=Math.floor(u),iy=Math.floor(v);
 const fx=u-ix,fy=v-iy,tx=fx*fx*(3-2*fx),ty=fy*fy*(3-2*fy);
 const h=(a,b)=>hash(wrap(a,cells),wrap(b,cells),seed);
 return lerp(lerp(h(ix,iy),h(ix+1,iy),tx),lerp(h(ix,iy+1),h(ix+1,iy+1),tx),ty);
}
function fractal(x,y,seed,base){
 return .54*valueNoise(x,y,base,seed)+.26*valueNoise(x,y,base*2,seed+17)+.13*valueNoise(x,y,base*4,seed+23)+.07*valueNoise(x,y,base*8,seed+41);
}
export function generateCloudNoise(size=256){
 if(!Number.isInteger(size)||size<64||size>512||(size&(size-1)))throw new Error('Cloud noise size must be power of two, 64–512');
 const bytes=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const sx=(x+.5)/size,sy=(y+.5)/size,i=(y*size+x)*4;
   bytes[i]=Math.round(fractal(sx,sy,49,5)*255);
   bytes[i+1]=Math.round(fractal(sx,sy,131,11)*255);
   bytes[i+2]=Math.round(fractal(sx,sy,263,4)*255);
   bytes[i+3]=255;
 }
 return bytes;
}
export const ATMOSPHERE_FRAGMENT=`
varying vec3 vDir;
uniform vec3 sunDir,moonDir,zenith,horizon,sunColor,cloudColor,cloudShade;
uniform float night,detail,cloudCover,rain,snow,mist,sunVisible,cloudClock;
uniform sampler2D cloudNoise;
uniform vec2 wind;
float hsh(vec2 p){p=fract(p*vec2(.1031,.11369));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
float clouds(vec2 uv){
 vec4 a=texture2D(cloudNoise,uv);
 vec2 warp=(a.gb-.5)*.075;
 vec4 b=texture2D(cloudNoise,uv*1.91+warp+vec2(.39,.21));
 return a.r*.76+b.g*.24;
}
vec3 atmosphere(vec3 d){
 float y=max(0.,d.y);
 float mu=dot(d,sunDir);
 float forward=max(mu,0.);
 float sunAbove=1.-night;
 // This is analytic, direction-dependent sky scattering, not a volumetric atmosphere.
 float rayleigh=.75*(1.+mu*mu);
 float horizonBlend=1.-exp(-y*(3.65-mist*1.40));
 vec3 c=mix(horizon,zenith,horizonBlend);
 c*=mix(1.,mix(.92,1.05,rayleigh/1.5),smoothstep(.015,.22,y));
 float precip=max(rain,snow*.85);
 float aureole=pow(forward,7.)*.055+pow(forward,44.)*.16+pow(forward,260.)*.12;
 float solarDisk=smoothstep(.99990,.999965,mu)*sunVisible*4.;
 float twilightGlow=exp(-max(d.y,0.)*5.)*pow(forward,4.)*.16;
 c+=sunColor*(solarDisk+aureole*sunAbove+twilightGlow*sunAbove)*(1.-.78*precip);
 vec2 drift=wind*cloudClock*.08;
 vec2 p=d.xz/(y+.13)*.12+drift;
 float fade=smoothstep(.008,.085,d.y);
 float threshold=mix(.78,.285,cloudCover);
 float f;float cloudLight;
 if(detail>.5){
   f=clouds(p)+(texture2D(cloudNoise,p*4.6+vec2(.17,.61)).g-.5)*.105;
   vec2 lightXZ=sunDir.xz/max(.18,length(sunDir.xz));
   float lightDensity=clouds(p+lightXZ*.025);
   float derivative=clamp((f-lightDensity)*5.+.5,0.,1.);
   float thickness=smoothstep(threshold-.018,threshold+.26,f);
   cloudLight=clamp(.46+derivative*.72-thickness*.38,0.,1.);
   vec2 cirrusCoord=vec2(p.x*.62-p.y*.21,p.x*.48+p.y*2.25)*.72-drift*.7;
   float cirrus=texture2D(cloudNoise,cirrusCoord+vec2(.72,.42)).g*.72+texture2D(cloudNoise,cirrusCoord*.47).b*.28;
   float upper=smoothstep(.55,.77,cirrus)*fade*(1.-precip*.7)*(.20+.22*cloudCover);
   vec3 cirrusTint=mix(cloudColor,sunColor,.20*sunAbove);
   c=mix(c,cirrusTint,upper);
 }else{
   // Economy uses the same noise atlas. Break up overcast bands with a
   // second frequency, then light the thin fringes from above.
   vec3 base=texture2D(cloudNoise,p).rgb;
   float tuft=texture2D(cloudNoise,p*3.57+base.gb*.12).g;
   f=.66*base.r+.20*base.g+.14*tuft;
   cloudLight=clamp(.49+(tuft-.46)*1.28+(base.b-base.r)*.88,.05,1.);
   threshold=mix(.74,.434,cloudCover);
 }
 float body=smoothstep(threshold-.032,threshold+.065,f)*fade;
 float opac=body*(.82+.17*cloudCover);
 float horizonFog=exp(-d.y*12.)*(.36+mist*.40);
 vec3 cloud=mix(cloudShade,cloudColor,clamp(cloudLight,0.,1.));
 float silver=smoothstep(.52,1.,forward)*smoothstep(.018,.12,d.y)*(.12+.16*(1.-cloudCover))*sunAbove;
 cloud+=sunColor*silver*(1.-body*.45);
 cloud=mix(cloud,horizon,clamp(horizonFog,0.,.9));
 c=mix(c,cloud,opac);
 // Pinpoint stars and a subtle moon are cloud-occluded and never visible in daylight.
 if(night>.015){
  vec2 starGrid=vec2(atan(d.z,d.x),asin(clamp(d.y,-1.,1.)))*260.;
  float seed=hsh(floor(starGrid));
  float radius=mix(.06,.19,hsh(floor(starGrid)+49.));
  float stars=step(.994,seed)*(1.-smoothstep(radius*.35,radius+.035,length(fract(starGrid)-.5)));
  float moonDot=dot(d,moonDir);
  float moon=smoothstep(.99985,.99994,moonDot);
  float glow=pow(max(moonDot,0.),400.)*.07;
  c+=(vec3(.73,.85,1.)*stars*.40+vec3(.74,.80,.87)*(moon*.77+glow))*night*fade*(1.-opac)*(1.-precip*.65);
 }
 // Distant relief for the lightweight renderer. The samples are functions
 // of bearing and elevation only, so the mountains stay fixed as the weather
 // moves. A lower foreground silhouette overlaps the snowy high ridge.
 if(detail<.5){
  float phase=max(dot(d,moonDir),0.);
  float disk=smoothstep(.99971,.99985,phase);
  float halo=pow(phase,52.)*.045+pow(phase,437.)*.091;
  c+=night*(vec3(.54,.79,1.)*halo+vec3(.66,.78,.93)*disk)*fade*(1.-.91*rain)*(1.-.59*body);
  float nightEdge=night*fade*(1.-rain);
  c+=vec3(.020,.039,.074)*nightEdge*cloudLight*body;
  if(d.y<.39){
   vec2 bearing=d.xz/max(.01,length(d.xz));
   vec3 band=texture2D(cloudNoise,bearing*.94+vec2(.31,.68)).rgb;
   vec3 spine=texture2D(cloudNoise,bearing*3.65+vec2(.71,.45)).rgb;
   float line=.14+.19*(band.r-.5)+.11*(band.g-.5)+.085*(spine.r-.5)+.037*(spine.g-.5);
   line*=.97-.28*smoothstep(-.65,.05,d.x);
   vec3 cut=texture2D(cloudNoise,bearing*3.5+vec2(.69,-.32)*d.y).rgb;
   float ice=smoothstep(.09,.19,d.y+.16*(cut.r-.5)+.115*(spine.g-.5))*(.39+.61*snow);
   float light=clamp(.67+1.28*(cut.g-.5)+.58*(spine.b-.5),.15,1.);
   vec3 stone=mix(horizon*.49,vec3(.008,.016,.034),night);
   vec3 snowCap=mix(vec3(.44,.54,.65),vec3(.064,.103,.176),night);
   vec3 face=mix(stone,snowCap,ice*.79)*light;
   float shoulder=.038+.049*band.b+.064*(spine.b-.5);
   face=mix(face,stone*(.56+.38*cut.g),1.-smoothstep(shoulder-.002,shoulder+.002,d.y));
   face=mix(horizon,face,smoothstep(-.014,.089,d.y)*(.86-.46*mist));
   c=mix(c,face,1.-smoothstep(line-.0015,line+.0015,d.y));
  }
 }
 return max(vec3(0.),c);
}
void main(){
 gl_FragColor=vec4(atmosphere(normalize(vDir)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`;
// Keep the lightweight sky in a separate program. Compile the separate
// High program only when selected; quality changes, never weather, change it.
const COAST_HIGH_SKY=`// Directional marine clouds and higher wind-driven ice layers.
// Rayleigh/Mie-inspired angular response, two bounded cloud deck heights.
float coastSolarDisk(float cosTheta,float angularRadius){
 float edge=cos(angularRadius);
 float foot=max(fwidth(cosTheta)*.72,0.0000012);
 return smoothstep(edge-foot,edge+foot,cosTheta);
}
float coastMie(float ct,float g){
 float den=max(1.+g*g-2.*g*ct,.0001);
 float inv=inversesqrt(den);
 return (1.-g*g)*inv*inv*inv;
}
float coastCloudDensity(vec4 a,vec4 b,vec4 fine){
 // Shape comes from large condensate pockets, and smaller-scale erosion
 // rather than simply stacking equally bright, uniform noise.
 return .70*a.r+.30*b.r+(a.b-.5)*.16+(b.g-.5)*.085+(fine.g-.5)*.115;
}
vec3 coastHighAtmosphere(vec3 d){
 float y=max(d.y,0.),mu=clamp(dot(d,sunDir),-1.,1.);
 float forward=max(mu,0.),day=1.-night,sunH=sunDir.y;
 float warm=(1.-smoothstep(.08,.43,sunH))*smoothstep(-.20,.08,sunH);
 float az=dot(d.xz,sunDir.xz)*inversesqrt(max(dot(sunDir.xz,sunDir.xz),.003));
 float haze=clamp(mist,0.,1.);
 float precip=max(rain,snow*.85);
 float storm=smoothstep(.62,.98,cloudCover);
 float horizonBlend=1.-exp(-y*(3.65-1.40*haze));
 vec3 c=mix(horizon,zenith,horizonBlend);
 float rayleigh=.75*(1.+mu*mu);
 c*=mix(1.,mix(.92,1.05,rayleigh/1.5),smoothstep(.015,.22,y));
 // Horizon colours use the existing live palette, with the directional
 // twilight band easing in above the geometric horizon. Preserve y=0
 // fog colour so sea/land and the sky do not reveal a grading seam.
 float boundary=smoothstep(.0,.036,y);
 float skyWarm=warm*boundary*exp(-y*4.8)*(1.-.87*storm);
 float towards=smoothstep(-.10,.94,az);
 vec3 sunset=sunColor*mix(.11,.23,towards);
 c+=sunset*skyWarm;
 vec3 warmBand=c*vec3(1.12,.83,.61)+sunColor*.055;
 c=mix(c,warmBand,skyWarm*(.32+.56*towards));
 c=mix(c,c*vec3(.89,.94,1.06),warm*boundary*smoothstep(.17,.68,y)*.46*(1.-storm));
 // A cool upper sky above the sunlit haze. The horizon matches sea fog.
 float amber=warm*day*(1.-storm)*boundary;
 float upperBand=smoothstep(.04,.48,y);
 float blueSky=day*(1.-warm)*(1.-storm)*upperBand;
 c*=mix(vec3(1.),vec3(.54,.76,1.07),blueSky);
 c*=mix(vec3(1.),vec3(.48,.61,.95),amber*upperBand);
 c+=vec3(.22,.042,.008)*amber*(1.-upperBand)*(.56+.44*towards);
 float anti=1.-smoothstep(-.94,-.10,az);
 vec3 belt=mix(vec3(.31,.12,.20),cloudShade,.46);
 c=mix(c,c+belt*.09,anti*skyWarm*exp(-abs(y-.075)*8.)*.78);
 // Clear, low-sun scattering is directional. Preserve the exact sea/fog
 // horizon by easing every additional term from zero at geometric y=0.
 // This is analytic twilight grading, not a volumetric optical solution.
 float twilight=smoothstep(-.20,-.042,sunH)*(1.-smoothstep(.025,.18,sunH));
 twilight*=(1.-smoothstep(.61,.84,cloudCover))*(1.-smoothstep(.06,.28,precip))*(1.-.62*haze);
 if(twilight>.001){
   float sunward=smoothstep(-.24,.96,az);
   float solarHeight=(y-.070)/.135;float nearBand=exp(-solarHeight*solarHeight)*boundary;
   // A warm, long-path aerosol/Rayleigh-inspired band fades into the
   // cooler sky above. Avoid an orange wash over the entire hemisphere.
   vec3 chromatic=mix(vec3(1.12,.68,.40),vec3(1.03,.95,.84),smoothstep(.06,.28,y));
   c=mix(c,c*chromatic,twilight*sunward*nearBand*.73);
   c+=sunColor*vec3(.070,.026,.008)*twilight*sunward*nearBand;
   // Antisolar blue-gray Earth shadow rises with solar depression; a
   // softly reddened scattering arch lies above, rather than a static
   // pink stripe at a fixed elevation. Same gate at dawn, dusk and storm.
   float antiWeight=1.-smoothstep(-.87,.04,az);
   float shadowTop=.054+.88*max(-sunH,0.);
   float shadowBand=(1.-smoothstep(shadowTop-.025,shadowTop+.032,y))*boundary;
   vec3 eclipsed=c*vec3(.61,.73,.96)+zenith*.012;
   c=mix(c,eclipsed,twilight*antiWeight*shadowBand*.74);
   float archHeight=(y-shadowTop-.064)/.069;float pinkArch=exp(-archHeight*archHeight)*boundary;
   vec3 backscatter=c*vec3(1.28,.81,1.18)+sunColor*vec3(.060,.013,.039);
   c=mix(c,backscatter,twilight*antiWeight*pinkArch*.64);
 }
 // Finite angular aerosol halo and physically small solar disk. Mie lobe
 // has a slight warm broadened aureole near sunset, not screen-space bloom.
 float g=mix(.81,.72,haze);
 float mie=coastMie(mu,g);
 float clearSight=(1.-.74*storm)*(1.-.72*precip);
 float halo=min(mie*(.0026+.0037*warm),.23)+pow(forward,11.)*.052;
 float haloWarm=pow(forward,25.)*.19*warm+pow(forward,4.)*.077*warm;
 c+=sunColor*(halo+haloWarm)*day*clearSight*boundary;
 float sunAtten=exp(-(.045+.065*haze)/max(.07,sunH+.13));
 float solar=coastSolarDisk(mu,.00495)*sunVisible*sunAtten*5.4*(1.-.90*precip)*(1.-storm*.982);
 c+=sunColor*solar;

 // Curvature-inspired finite slant distances for a lower marine cloud deck.
 // It is a projected slab, not a volumetric density march or a 3D cloud.
 // No horizon singularity, and no linked movement to vehicle/road origin.
 float deck=.19/(y+sqrt(y*y+.025));
 vec2 drift=wind*cloudClock*.068;
 vec2 p=d.xz*deck+drift;
 vec4 broad=texture2D(cloudNoise,p);
 vec2 warp=(broad.gb-.5)*.125;
 vec2 q=p*1.89+warp+vec2(.26,.59);
 vec4 medium=texture2D(cloudNoise,q);
 vec4 erosion=texture2D(cloudNoise,p*4.63+warp*.72+vec2(.37,.19));
 float f=coastCloudDensity(broad,medium,erosion);
 // Add a distant layer of small turbulent cells. Project onto a
 // shallower shell than the large banks to avoid a smeared horizon.
 vec2 iceUV=.74*d.xz/(.56+y)+drift*.64;
 mat2 shear=mat2(.7986,.6018,-.6018,.7986);
 vec4 tufts=texture2D(cloudNoise,iceUV+warp*.45);
 vec2 turbulence=shear*iceUV*2.38+(tufts.br-.5)*.19;
 vec4 crests=texture2D(cloudNoise,turbulence+drift*.26);
 // Finer sheared cells break up the contour of the larger rolls.
 vec4 grains=texture2D(cloudNoise,turbulence*3.16+crests.rg*.22);
 float lobe=grains.b-.5;
 float filamentNoise=(grains.g-.5)*.57+(crests.g-.5)*.29+(erosion.g-.5)*.14;
 float textureField=.46*tufts.g+.28*crests.r+.16*crests.g+.10*grains.b;
 float trim=textureField-.50;
 float threshold=mix(.737,.351,cloudCover);
 f+=trim*.58+filamentNoise*.135;
 float nearCloud=smoothstep(.008,.062,y);
 // Sunlit detached marine banks can have crisp rounded elements and
 // darker relief. Retain the original full night/twilight, heavy rain,
 // and geometric horizon behavior. No atlas or sample-count change.
 float sculpt=(.55+.45*smoothstep(.08,.32,sunH))*(1.-.72*rain)*smoothstep(.025,.16,y);
 float core=f-(erosion.g-.5)*.115;
 // Small erosion modulates only the boundary of the larger condensate
 // cell, avoiding uniform high-frequency speckle inside clear air.
 float cellEdge=1.-smoothstep(.025,.12,abs(f-threshold));
 float relief=(medium.g-.5)*.036+(erosion.r-.5)*.105+(erosion.b-.5)*.048;
 f+=sculpt*cellEdge*relief;
 float raw=max(f-threshold+.041,0.);
 float density=raw*smoothstep(threshold-.053,threshold+.022,f);
 float optical=density*(9.0+9.4*storm)*(1.+.38*(1.-smoothstep(.08,.66,y)))*mix(1.,1.34,sculpt);
 float body=1.-exp(-optical);
 float feather=clamp(fwidth(f)*.85,.008,.024);
 float cover=mix(smoothstep(threshold-.038,threshold+.044,f),smoothstep(threshold-feather,threshold+.023+feather,f),sculpt);
 float opacity=mix(cover,body,mix(.53,.29,sculpt))*nearCloud*(.91+.085*cloudCover);

 // Two up-light samples estimate optical thickness towards the light.
 // Concentrated sun is hidden inside dense clouds. Broad directional
 // silver lining naturally follows the current sunlight and thickness.
 vec2 skyLight=mix(sunDir.xz,moonDir.xz,night);
 vec2 sunXZ=skyLight*inversesqrt(max(.025,dot(skyLight,skyLight)));
 vec2 lOff=sunXZ*mix(.049,.022,smoothstep(.06,.75,sunH));
 vec4 sunA=texture2D(cloudNoise,p+lOff);
 vec4 sunB=texture2D(cloudNoise,q+lOff*1.89);
 float ahead=.70*sunA.r+.30*sunB.r+(sunA.b-.5)*.16+(sunB.g-.5)*.085;
 float iceAhead=texture2D(cloudNoise,iceUV+warp*.45+sunXZ*.022).g;
 ahead+=(iceAhead-.5)*.39;
 float lightDepth=max(0.,ahead-threshold+.022)*7.8+density*1.75;
 float direct=exp(-lightDepth);
 float edgeFacing=smoothstep(-.025,.085,f-ahead);
 float cloudyLight=clamp(.12+direct*.68+edgeFacing*.26-density*.48,.05,.98);
 cloudyLight=mix(cloudyLight,cloudyLight*.67+.10,storm*.64);
 // Rounded pseudo-height on the same projected deck. The light-facing
 // difference compares identical low/mid-frequency density fields rather
 // than directionalizing unpaired fine erosion. Dense undersides darken
 // gently; the existing solar halo and colour still own the illumination.
 float roundHeight=sqrt(clamp((core-threshold+.020)/.18,0.,1.));
 float aheadHeight=sqrt(clamp((ahead-threshold+.020)/.18,0.,1.));
 float smallSlope=.19*((broad.g-sunA.g)+(medium.b-sunB.b));
 float face=smoothstep(-.16,.22,roundHeight-aheadHeight+smallSlope*2.8);
 float underside=smoothstep(.12,.85,roundHeight)*(1.-.35*smoothstep(.1,.8,y));
 float sculptLight=clamp(.20+direct*.60+face*.40-underside*.27,.07,.98);
 cloudyLight=mix(cloudyLight,sculptLight,sculpt);
 vec3 cloud=mix(cloudShade,cloudColor,cloudyLight);
 float rolling=smoothstep(-.12,.16,tufts.g-iceAhead+trim*.36);
 float bank=smoothstep(.02,.24,density);
 // Light strikes the exposed caps and falls away into leeward folds.
 float rollLight=smoothstep(-.17,.17,tufts.g-iceAhead+.75*filamentNoise+.26*lobe);
 float fold=rollLight-.5;
 float thickness=smoothstep(.03,.19,density-filamentNoise*.11);
 cloud*=1.+day*(.34*fold-.14*thickness)*(1.-rain*.65);
 float capLight=(1.-thickness)*(.4+.6*edgeFacing)*(.4+.6*rollLight);
 cloud+=cloudColor*capLight*.18*day;
 cloud*=mix(.87,1.12,rolling)*(1.-.16*bank);
 cloud+=cloudColor*.12*(1.-bank)*rolling*day;
 cloud*=1.+.07*edgeFacing*(1.-storm);
 float silver=(min(coastMie(mu,.84)*.0044,.28)+.024*pow(forward,16.))*exp(-density*4.5)*day*(1.-storm*.83);
 cloud+=sunColor*silver*(.52+.48*edgeFacing);
 float sideWarm=warm*day*(.14+.54*edgeFacing)*(.28+.72*towards)*(1.-storm);
 cloud=mix(cloud,cloud*vec3(1.12,.82,.68)+sunColor*.13,sideWarm);
 // Warm, translucent rims bleed into a violet underside at low sun.
 vec3 shaded=cloud*vec3(.75,.63,.89)+vec3(.051,.018,.069);
 vec3 sunlit=cloud*vec3(1.04,.77,.52)+vec3(.36,.105,.022);
 cloud=mix(cloud,mix(shaded,sunlit,clamp(.12+.68*cloudyLight+.30*fold,.0,1.)),amber*.87);
 cloud=mix(cloud,horizon,clamp(exp(-y*(10.5-2.*haze))*(.38+.50*haze),0.,.91));

 // Disconnected higher wisps: a different projected shell and anisotropic
 // streak field, drifting independently above the denser maritime deck.
 vec2 hiP=d.xz*(.094/(y+sqrt(y*y+.009))) - drift*.45 +vec2(.31,.48);
 vec2 streak=vec2(hiP.x*.69-hiP.y*.32,hiP.x*.76+hiP.y*2.45);
 vec4 cirrusA=texture2D(cloudNoise,streak);
 vec4 cirrusB=texture2D(cloudNoise,streak*vec2(3.82,6.14)+cirrusA.rb*.42+vec2(.29,.38));
 float veil=.71*cirrusA.g+.29*cirrusB.b;
 // Keep the high ice-cloud deck as fine filaments rather than broad
 // translucent smears. Existing two anisotropic samples and weather gate.
 float filament=veil+(cirrusA.r-.5)*.10+(cirrusB.g-.5)*.24;
 float wispShape=mix(smoothstep(.53,.77,veil),smoothstep(.56,.745,filament),sculpt*.75);
 float wisps=wispShape*smoothstep(.025,.14,y)*(.19+.105*cloudCover)*(1.-.93*storm);
 wisps*=(.63+.56*crests.g)*(1.+.65*amber);
 vec3 cirrusColor=mix(cloudColor,sunColor,.15*day+.26*warm*day);
 cirrusColor*=mix(vec3(1.),vec3(1.08,.69,.56),amber);
 cirrusColor=mix(cirrusColor,horizon,exp(-y*8.)*.43);
 // Behind the lower layer.
 c=mix(c,cirrusColor,wisps);
 c=mix(c,cloud,opacity);

 // Celestial details use cloud transmission and marine extinction. Integer
 // longitude cells wrap consistently and pixel-footprint filtering avoids
 // hard random pinpoints when the camera turns. No extra texture fetch.
 if(night>.015){
  float longitude=dot(d.xz,d.xz)>.0000001?atan(d.z,d.x):0.;
  vec2 grid=vec2((longitude/6.28318530718+.5)*1600.,(asin(clamp(d.y,-1.,1.))/3.14159265+.5)*800.);
  vec2 cell=floor(grid);cell.x=mod(cell.x,1600.);
  float seed=hsh(cell),lum=hsh(cell+42.3);
  float rad=mix(.047,.17,lum);
  vec2 center=vec2(hsh(cell+12.4),hsh(cell+26.9))*.36+.32;
  float px=clamp(max(fwidth(grid.x),fwidth(grid.y))*.52,.008,.24);
  float star=step(.9958,seed)*(1.-smoothstep(max(0.,rad-px),rad+px,length(fract(grid)-center)))*mix(.13,.52,lum);
  // The dark-sky population does not appear all at once in a luminous
  // sunset. Let bright sources emerge before faint ones as the Sun sinks.
  // At full night the existing stable star field is exactly restored.
  float starWeather=(1.-smoothstep(.61,.84,cloudCover))*(1.-smoothstep(.06,.28,precip));
  float darkStar=smoothstep(.055+.10*(1.-lum),.20+.09*(1.-lum),-sunH);
  star*=mix(1.,darkStar,starWeather);
  float moonDot=clamp(dot(d,moonDir),-1.,1.);
  float moon=coastSolarDisk(moonDot,.0205);
  vec3 east=normalize(cross(moonDir,vec3(0.,1.,0.)));
  vec2 disc=vec2(dot(d,east),dot(d,cross(east,moonDir)))/.0205;
  // Foreshorten surface texture at the limb and keep the bright rim
  // from flattening lunar detail in the display tone mapper.
  float radius=clamp(length(disc),0.,1.);
  vec2 globe=disc/(1.+sqrt(max(0.,1.-radius*radius)));
  vec4 surface=texture2D(cloudNoise,globe*.38+vec2(.47,.31));
  float maria=smoothstep(.38,.63,dot(surface.rgb,vec3(.35,.42,.23)));
  float lunarLight=(.13+.92*maria+.36*surface.g)*(1.-.36*smoothstep(.44,1.,radius));
  lunarLight*=1.+.14*clamp(disc.x,-1.,1.);
  float frost=snow*(1.-rain);
  float arc=length(d-moonDir);
  float mistRing=exp(-arc*6.4)+1.6*exp(-arc*21.);
  vec4 vapor=texture2D(cloudNoise,streak*2.5+vec2(.71,.55));
  float front=smoothstep(.37,.64,textureField+.11*(vapor.g-.50));
  float broken=clamp(.56+.41*(1.-opacity)+.22*cirrusB.g-.55*front,.14,1.);
  float backlit=exp(-arc*3.75);
  float rim=clamp(.19+rollLight*.48+rolling*.18+edgeFacing*.22,0.,1.)*(1.-bank*.72);
  // Dark inner condensate and soft, pale rims facing the moon.
  vec3 winterCloud=mix(vec3(.004,.009,.026),vec3(.048,.084,.144),rim);
  winterCloud+=vec3(.13,.24,.34)*backlit*rim;
  // Ice crystals scatter the moon into a faint corona behind passing
  // streamers. Thin edges catch more light than the dense foreground.
  float threads=smoothstep(.18,.76,.63*vapor.g+.37*cirrusB.g);
  float shafts=exp(-arc*8.6)*broken*(.26+.74*threads);
  winterCloud+=vec3(.081,.137,.19)*shafts*rim;
  winterCloud*=.82+.22*threads+.38*fold;
  float banks=smoothstep(.30,.66,textureField+.62*(f-.44));
  float frostDeck=clamp(.15+cloudCover,0.,1.)*(1.-.73*rain)*smoothstep(.01,.21,y);
  c=mix(c,winterCloud,night*frostDeck*(.41+.44*banks));
  c*=1.-.36*night*banks*frostDeck;
  vec3 scattering=vec3(.078,.165,.33)*mistRing*broken*(.69+.64*smoothstep(.19,.72,tufts.g));
  scattering+=vec3(.21,.29,.41)*exp(-arc*37.)*(.50+.50*broken);
  scattering+=vec3(.024,.038,.063)*shafts;
  scattering+=vec3(.029,.069,.127)*exp(-y*4.6)*(.48+crests.r);
  float openSky=clamp((1.-.46*opacity)+frost*.22-.22*front-.11*(1.-threads),0.,1.)*(1.-.91*rain);
  // Preserve lunar surface detail through the near halo.
  scattering*=1.-.73*moon*openSky;
  c+=night*smoothstep(.015,.135,y)*(scattering*(.62+.38*frost)*(1.-.84*rain)
     +vec3(.99,1.18,1.42)*moon*lunarLight*openSky);
  float lunarHalo=min(coastMie(moonDot,.88)*.00032,.025)+pow(max(moonDot,0.),31.)*.013;
  float transmit=smoothstep(.015,.14,y)*(1.-opacity)*(1.-wisps)*(1.-.86*precip)*(1.-storm*.92)*(1.-haze*.36);
  c+=(vec3(.77,.86,1.)*star+vec3(.71,.79,.90)*lunarHalo)*night*transmit;
 }
 return max(vec3(0.),c);
}
`;
export const ATMOSPHERE_FRAGMENT_HIGH=ATMOSPHERE_FRAGMENT.replace(
 'void main(){\n gl_FragColor=vec4(atmosphere(normalize(vDir)),1.);',
 COAST_HIGH_SKY+'\nvoid main(){\n gl_FragColor=vec4(coastHighAtmosphere(normalize(vDir)),1.);');
function vec(c){return new THREE.Color().setRGB(...c)}
export function createAtmosphereSky(){
 const noise=new THREE.DataTexture(generateCloudNoise(),256,256,THREE.RGBAFormat,THREE.UnsignedByteType);
 noise.name='Coastline procedural cloud fields';noise.wrapS=noise.wrapT=THREE.RepeatWrapping;noise.minFilter=THREE.LinearMipmapLinearFilter;noise.magFilter=THREE.LinearFilter;noise.generateMipmaps=true;noise.needsUpdate=true;
 const s=sampleAtmosphere();
 const mat=new THREE.ShaderMaterial({
   side:THREE.BackSide,depthWrite:false,uniforms:{
    sunDir:{value:new THREE.Vector3(...s.sunDir)},moonDir:{value:new THREE.Vector3(...s.moonDir)},
    zenith:{value:vec(s.colors.zenith)},horizon:{value:vec(s.colors.horizon)},sunColor:{value:vec(s.colors.sun)},
    cloudColor:{value:vec(s.colors.cloud)},cloudShade:{value:vec(s.colors.cloudShade)},
    night:{value:s.night},detail:{value:1},cloudCover:{value:s.cloudCover},rain:{value:s.rain},snow:{value:s.snow||0},mist:{value:s.mist},sunVisible:{value:s.sunVisible},
    cloudClock:{value:0},wind:{value:new THREE.Vector2(...s.wind)},cloudNoise:{value:noise}
   },
   vertexShader:'varying vec3 vDir; void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:ATMOSPHERE_FRAGMENT_HIGH
 });
 const mesh=new THREE.Mesh(new THREE.SphereGeometry(3200,24,14),mat);mesh.frustumCulled=false;mesh.renderOrder=1000;mesh.name='Coastline Atmosphere';return mesh;
}
export function applyAtmosphere(sky,s,{quality='high',timeSeconds=0}={}){
 const u=sky.material.uniforms;
 u.sunDir.value.fromArray(s.sunDir);u.moonDir.value.fromArray(s.moonDir);
 for(const [k,p] of [['zenith','zenith'],['horizon','horizon'],['sunColor','sun'],['cloudColor','cloud'],['cloudShade','cloudShade']])u[k].value.setRGB(...s.colors[p]);
 for(const k of ['night','cloudCover','rain','mist','sunVisible'])u[k].value=s[k];
 u.snow.value=clamp(Number.isFinite(s.snow)?s.snow:0);
 const high=quality==='high',program=high?ATMOSPHERE_FRAGMENT_HIGH:ATMOSPHERE_FRAGMENT;
 if(sky.material.fragmentShader!==program){sky.material.fragmentShader=program;sky.material.needsUpdate=true;}
 u.detail.value=high?1:0; u.cloudClock.value=Number.isFinite(timeSeconds)?Math.max(0,timeSeconds):0;u.wind.value.fromArray(s.wind);
 return sky;
}
export function disposeAtmosphere(sky){
 sky.material.uniforms.cloudNoise.value.dispose();sky.material.dispose();sky.geometry.dispose();sky.removeFromParent();
}
