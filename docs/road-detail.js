/* Original High-only close-up asphalt detail for dry daylight. World-metre
   procedural masks on the existing hash noise; no new texture, sample, draw,
   geometry or physics change. Albedo and the existing normal-map strength
   only. Wet, damp and low-sun frames keep the previous road exactly.
   Thin features are box-filtered by their pixel footprint, so a crack that is
   narrower than a pixel fades instead of widening into a drawn line. */
export const roadDetailGLSL=`
 // ROAD-DETAIL-BEGIN
 float rdRelief=1.;
 float rdFootX=max(fwidth(wetOffset),.002),rdFootZ=max(fwidth(wetZ),.002);
 if(uRoadWetness<.002&&uRoadSunDir.y>.05){
  float rdDist=length(cameraPosition-vWetWorld);
  if(rdDist<120.){
   float rdAmount=(1.-smoothstep(0.,.002,uRoadWetness))*smoothstep(.05,.23,uRoadSunDir.y);
   float rdX=wetOffset,rdZ=wetZ,rdAbs=abs(rdX),rdFoot=max(rdFootX,rdFootZ);
   float rdLuma=smoothstep(.24,.54,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)));
   float rdLines=max(max(max(roadWetLine(rdX,-7.02,.13),roadWetLine(rdX,7.02,.13)),max(roadWetLine(rdX,-.13,.12),roadWetLine(rdX,.13,.12))),
     smoothstep(.735,.755,fract(vWetUv.y*4.))*max(roadWetLine(rdX,-3.5,.115),roadWetLine(rdX,3.5,.115)));
   float rdProtect=clamp(max(rdLines,rdLuma),0.,1.);
   // Binder and aggregate mottling at three scales. Each octave fades out
   // before its cell approaches the pixel footprint (no distant shimmer).
   float rdFine=(1.-smoothstep(.012,.032,rdFoot))*(1.-smoothstep(9.,20.,rdDist));
   float rdMid=(1.-smoothstep(.06,.16,rdFoot))*(1.-smoothstep(24.,48.,rdDist));
   float rdBroad=1.-smoothstep(65.,120.,rdDist);
   float rdWrapZ=mod(rdZ,2048.);
   float rdGain=1.;
   if(rdFine>0.)rdGain*=1.+.15*(roadWetNoise(vec2(rdX*28.,rdWrapZ*28.)+vec2(5.3,2.9))-.5)*rdFine;
   if(rdMid>0.)rdGain*=1.+.11*(roadWetNoise(vec2(rdX*5.9,rdWrapZ*5.3)+vec2(71.2,13.7))-.5)*rdMid;
   rdGain*=1.+.08*(roadWetNoise(vec2(rdX*1.15,rdZ*.61)+vec2(27.4,63.1))-.5)*rdBroad;
   // Cut-and-fill repairs: rare, lane-contained, softened corners with a thin
   // variable bitumen overband joint instead of a harsh rectangular outline.
   float rdSeal=0.,rdFill=0.;
   if(rdAbs<7.){
    float rdLane=floor((rdX+7.)/3.5),rdLocal=mod(rdX+7.,3.5)-1.75;
    float rdPz=rdZ/53.3+rdLane*.377,rdPc=floor(rdPz);
    float rdPs=roadWetHash(vec2(rdPc+91.5,rdLane+17.3));
    if(rdPs>.72){
     float rdHalfL=.6+1.5*fract(rdPs*17.3),rdHalfW=.45+.4*fract(rdPs*29.1);
     float rdDz=(fract(rdPz)-(.2+.6*fract(rdPs*7.9)))*53.3;
     float rdDx=rdLocal-.5*(fract(rdPs*43.7)-.5);
     float rdCorner=.09;
     float rdWarpX=.06*(roadWetNoise(vec2(rdWrapZ*3.7,rdLane+.5))-.5)+.024*(roadWetNoise(vec2(rdWrapZ*10.7,rdLane+3.1))-.5);
     float rdWarpZ=.06*(roadWetNoise(vec2(rdLocal*3.7,rdPc+.5))-.5)+.024*(roadWetNoise(vec2(rdLocal*10.7,rdPc+7.3))-.5);
     vec2 rdQ=vec2(abs(rdDx)-rdHalfW+rdCorner-rdWarpX,abs(rdDz)-rdHalfL+rdCorner-rdWarpZ);
     float rdSdf=length(max(rdQ,vec2(0.)))+min(max(rdQ.x,rdQ.y),0.)-rdCorner;
     float rdF=rdQ.x>rdQ.y?rdFootX:rdFootZ;
     float rdPatchFade=1.-smoothstep(60.,120.,rdDist);
     rdFill=clamp(-rdSdf/rdF+.5,0.,1.)*rdPatchFade;
     float rdSealW=.0085*(.68+.64*roadWetNoise(vec2(rdWrapZ*4.3+rdDx*1.9,rdLocal*4.3+rdDz*1.9)+vec2(14.3,6.7)));
     rdSeal=clamp((min(abs(rdSdf)+.5*rdF,rdSealW)-max(abs(rdSdf)-.5*rdF,-rdSealW))/rdF,0.,1.)*rdPatchFade;
     rdGain*=mix(1.,fract(rdPs*5.3)>.65?1.06:.89,rdFill)*mix(1.,.78,rdSeal);
    }
   }
   // Edge fatigue: an intermittent wandering longitudinal crack inside each
   // edge line, with short slanted branches running out toward the shoulder.
   float rdCrack=0.;
   if(rdAbs>6.2&&rdDist<48.){
    float rdSide=step(0.,rdX);
    float rdCz=rdZ/23.7+rdSide*.43;
    float rdSeed=roadWetHash(vec2(floor(rdCz)+71.5,rdSide*13.+2.3));
    if(rdSeed>.5){
     float rdAlong=fract(rdCz);
     float rdEnv=smoothstep(.04,.2,rdAlong)*(1.-smoothstep(.72,.96,rdAlong))*(1.-smoothstep(22.,48.,rdDist));
     float rdPath=6.58+.22*(roadWetNoise(vec2(rdZ*.31,rdSide*7.+3.7))-.5)
       +.07*(roadWetNoise(vec2(rdZ*1.7,rdSide+11.2))-.5)+.022*(roadWetNoise(vec2(rdWrapZ*8.3,rdSide+29.))-.5);
     float rdW=.005+.006*roadWetNoise(vec2(rdZ*.9,rdSide+5.));
     float rdD=rdAbs-rdPath;
     rdCrack=clamp((min(rdD+.5*rdFootX,rdW)-max(rdD-.5*rdFootX,-rdW))/rdFootX,0.,1.);
     float rdBz=rdZ/1.9+rdSide*.5,rdBc=floor(rdBz);
     float rdBs=roadWetHash(vec2(rdBc+5.5,rdSide+41.));
     if(rdBs>.55){
      float rdLen=.12+.24*fract(rdBs*9.);
      float rdBd=(fract(rdBz)-.5)*1.9+rdD*(fract(rdBs*23.)-.5)*1.2+.03*(roadWetNoise(vec2(rdAbs*14.,rdBc))-.5);
      float rdBranch=clamp((min(rdBd+.5*rdFootZ,.006)-max(rdBd-.5*rdFootZ,-.006))/rdFootZ,0.,1.);
      rdBranch*=smoothstep(-.012,.012,rdD)*(1.-smoothstep(rdLen*.6,rdLen,rdD));
      rdCrack=max(rdCrack,rdBranch);
     }
     rdCrack*=rdEnv;
    }
   }
   rdGain*=1.-.48*rdCrack;
   // Paint wear: small scuffs and broad grime. Luminance only, never removal.
   float rdPaintGain=1.;
   if(rdProtect>0.){
    float rdScuff=smoothstep(.56,.82,roadWetNoise(vec2(rdX*38.,rdWrapZ*14.)+vec2(8.8,4.4)));
    float rdGrime=smoothstep(.35,.8,roadWetNoise(vec2(rdX*2.1,rdZ*.7)+vec2(37.,19.)));
    rdPaintGain=1.-.09*rdScuff*rdFine-.04*rdGrime*rdMid;
   }
   diffuseColor.rgb*=mix(1.,mix(rdGain,rdPaintGain,rdProtect),rdAmount);
   // Sharper aggregate relief nearby from the existing normal map; flatter on
   // bitumen seals and fresh fill.
   float rdNear=1.-smoothstep(8.,30.,rdDist);
   rdRelief=mix(1.,(1.+.36*rdNear*(1.-rdProtect))*mix(1.,.55,max(rdSeal,.6*rdFill)),rdAmount);
  }
 }
 // ROAD-DETAIL-END
`;
// CPU diagnostic/reference to the exact shader expressions above. Not used by
// the renderer; footX/footZ stand for fwidth(wetOffset)/fwidth(wetZ).
const fract=x=>x-Math.floor(x),mix=(a,b,t)=>a+(b-a)*t,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
function sm(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
function hash(x,y){let a=fract(x*.1031),b=fract(y*.11369),d=a*(b+19.19)+b*(a+19.19);a+=d;b+=d;return fract((a+b)*a);}
function noise(x,y){const i=Math.floor(x),j=Math.floor(y),a=sm(0,1,fract(x)),b=sm(0,1,fract(y));return mix(mix(hash(i,j),hash(i+1,j),a),mix(hash(i,j+1),hash(i+1,j+1),a),b);}
const line=(x,p,w,aa)=>1-sm(w*.5,w*.5+Math.max(aa,.012),Math.abs(x-p));
const cover=(d,half,f)=>clamp((Math.min(d+.5*f,half)-Math.max(d-.5*f,-half))/f);
export function roadDetailReference({o,z,luma=.06,wetness=0,sun=.55,dist=6,footX=.006,footZ=.012}){
 const out={gain:1,paintGain:1,finish:1,relief:1,fill:0,seal:0,crack:0,protect:1};
 if(wetness>=.002||sun<=.05||dist>=120)return out;
 footX=Math.max(footX,.002);footZ=Math.max(footZ,.002);
 const amount=(1-sm(0,.002,wetness))*sm(.05,.23,sun),abs=Math.abs(o),foot=Math.max(footX,footZ);
 const l=sm(.24,.54,luma),protect=clamp(Math.max(line(o,-7.02,.13,footX),line(o,7.02,.13,footX),line(o,-.13,.12,footX),line(o,.13,.12,footX),sm(.735,.755,fract(z/12))*Math.max(line(o,-3.5,.115,footX),line(o,3.5,.115,footX)),l));
 const fine=(1-sm(.012,.032,foot))*(1-sm(9,20,dist)),mid=(1-sm(.06,.16,foot))*(1-sm(24,48,dist)),broad=1-sm(65,120,dist);
 const wz=z-2048*Math.floor(z/2048);
 let gain=1;
 if(fine>0)gain*=1+.15*(noise(o*28+5.3,wz*28+2.9)-.5)*fine;
 if(mid>0)gain*=1+.11*(noise(o*5.9+71.2,wz*5.3+13.7)-.5)*mid;
 gain*=1+.08*(noise(o*1.15+27.4,z*.61+63.1)-.5)*broad;
 let seal=0,fill=0;
 if(abs<7){
  const lane=Math.floor((o+7)/3.5),local=3.5*fract((o+7)/3.5)-1.75,pz=z/53.3+lane*.377,pc=Math.floor(pz),ps=hash(pc+91.5,lane+17.3);
  if(ps>.72){
   const halfL=.6+1.5*fract(ps*17.3),halfW=.45+.4*fract(ps*29.1),dz=(fract(pz)-(.2+.6*fract(ps*7.9)))*53.3,dx=local-.5*(fract(ps*43.7)-.5);
   const corner=.09;
   const warpX=.06*(noise(wz*3.7,lane+.5)-.5)+.024*(noise(wz*10.7,lane+3.1)-.5);
   const warpZ=.06*(noise(local*3.7,pc+.5)-.5)+.024*(noise(local*10.7,pc+7.3)-.5);
   const qx=Math.abs(dx)-halfW+corner-warpX,qy=Math.abs(dz)-halfL+corner-warpZ;
   const sdf=Math.hypot(Math.max(qx,0),Math.max(qy,0))+Math.min(Math.max(qx,qy),0)-corner;
   const f=qx>qy?footX:footZ,fade=1-sm(60,120,dist);
   fill=clamp(-sdf/f+.5)*fade;
   const sealW=.0085*(.68+.64*noise(wz*4.3+dx*1.9+14.3,local*4.3+dz*1.9+6.7));
   seal=cover(Math.abs(sdf),sealW,f)*fade;
   gain*=mix(1,fract(ps*5.3)>.65?1.06:.89,fill)*mix(1,.78,seal);
  }
 }
 let crack=0;
 if(abs>6.2&&dist<48){
  const side=o>=0?1:0,cz=z/23.7+side*.43,seed=hash(Math.floor(cz)+71.5,side*13+2.3);
  if(seed>.5){
   const along=fract(cz),env=sm(.04,.2,along)*(1-sm(.72,.96,along))*(1-sm(22,48,dist));
   const path=6.58+.22*(noise(z*.31,side*7+3.7)-.5)+.07*(noise(z*1.7,side+11.2)-.5)+.022*(noise(wz*8.3,side+29)-.5);
   const half=.005+.006*noise(z*.9,side+5),d=abs-path;
   crack=cover(d,half,footX);
   const bz=z/1.9+side*.5,bc=Math.floor(bz),bs=hash(bc+5.5,side+41);
   if(bs>.55){
    const len=.12+.24*fract(bs*9),bd=(fract(bz)-.5)*1.9+d*(fract(bs*23)-.5)*1.2+.03*(noise(abs*14,bc)-.5);
    crack=Math.max(crack,cover(bd,.006,footZ)*sm(-.012,.012,d)*(1-sm(len*.6,len,d)));
   }
   crack*=env;
  }
 }
 gain*=1-.48*crack;
 let paintGain=1;
 if(protect>0){
  const scuff=sm(.56,.82,noise(o*38+8.8,wz*14+4.4)),grime=sm(.35,.8,noise(o*2.1+37,z*.7+19));
  paintGain=1-.09*scuff*fine-.04*grime*mid;
 }
 const near=1-sm(8,30,dist);
 const relief=mix(1,(1+.36*near*(1-protect))*mix(1,.55,Math.max(seal,.6*fill)),amount);
 return {gain,paintGain,finish:mix(1,mix(gain,paintGain,protect),amount),relief,fill,seal,crack,protect};
}
