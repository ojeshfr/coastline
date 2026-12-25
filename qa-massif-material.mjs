import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import * as T from './docs/vendor/three.module.js';import {remoteIsletGuard} from './docs/massif-shapes.js';
const srcPath=new URL('./docs/world.js',import.meta.url),source=readFileSync(srcPath,'utf8').replace(/\r\n/g,'\n'),start=source.indexOf('function massifMaterial('),end=source.indexOf('function masonryMaterial',start),material=source.slice(start,end);
const haze=material.slice(material.indexOf("s.fragmentShader=s.fragmentShader.replace('#include <tonemapping_fragment>'"),material.indexOf('mat.customProgramCacheKey'));
assert.equal(createHash('sha256').update(haze).digest('hex'),'0a4ecde5d55e6c4f15171f83ffa13ac23d454c422896422022ca63c0ead43559','exact original optical-depth, air scatter, discard, output');
const text=source.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,srcPath).href+b).replaceAll('import.meta.url',JSON.stringify(srcPath.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(text+'\nexport {massifMaterial};').toString('base64'));
const mat=m.massifMaterial({}),sh={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};mat.onBeforeCompile(sh);assert.equal(mat.customProgramCacheKey(),'coast-massif-airlight-4-ecotones');assert.equal(mat.fog,false);
assert.equal(material.match(/coastMassNoise\(/g)?.length,4,'exact original 3 noise evaluations');assert.equal(material.match(/texture(?:2D|Cube|Grad|Lod)?\(/g)?.length,undefined,'no added sampled texture');assert.equal(sh.fragmentShader.match(/diffuseColor\.rgb\*=coastMassSurface\(/g)?.length,1);assert.equal(sh.fragmentShader.match(/normal=normalize\(normal-mg\*massifReliefGate\)/g)?.length,1);
assert.ok(sh.fragmentShader.indexOf('float mhx=dFdx(massifBedHeight)')<sh.fragmentShader.indexOf('if(massifReliefGate>.0001'));assert.ok(sh.fragmentShader.indexOf('normal=normalize(normal-mg*massifReliefGate)')<sh.fragmentShader.indexOf('#include <lights_lambert_fragment>'));
for(const p of ['inverseTransformDirection(normal,viewMatrix)','mod(p.z+505.+1632.,3264.)','return mix(oldSurface,target,surfaceGate*.68)','oldSurface*.62,oldSurface*1.50','min(1.,.16*inversesqrt(max(dot(mg,mg),1.e-12)))'])assert.ok(sh.fragmentShader.includes(p));
assert.ok(T.ShaderChunk.lights_lambert_pars_fragment.includes('dot( geometryNormal, directLight.direction )'));mat.dispose();
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t,sm=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);},mod=(x,y)=>((x%y)+y)%y,fract=x=>x-Math.floor(x);
function hash(x,y){let a=fract(x*.1031),b=fract(y*.11369);const d=a*(b+21.19)+b*(a+21.19);a+=d;b+=d;return fract((a+b)*a);}
function noise(x,y){const i=Math.floor(x),j=Math.floor(y),u=sm(0,1,x-i),v=sm(0,1,y-j);return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);}
const reserve=z=>sm(184,278,Math.abs(mod(z+505+1632,3264)-1632));
let os=0;for(let i=-50;i<=50;i++)for(let p=-310;p<=310;p+=2.5){const z=-505+i*3264+p;assert.ok(Math.abs(reserve(z)-remoteIsletGuard(z))<1e-12);os++;}
function evalSurface([x,y,z],[nx,ny,nz],d,foot){
 const qx=z+.39*x,qy=x-.34*y,b=noise(qx*.0105,qy*.0105),t=noise(qx*.034+6*b,qy*.0079),f=noise(qx*.077+1.9*t,y*.062+qy*.022),rib=(1-Math.abs(2*t-1))**2,layer=.5+.5*Math.sin(y*.117+x*.017+z*.011+3.5*b),detail=1-sm(4,15,foot);
 const damp=clamp(.66+.44*b-.16*rib+.16*(f-.5)*detail,0,1),bed=clamp(.79+.21*layer+.23*b+.28*(f-.5)*detail,0,1.35),old=[.71,.80,.74].map((a,i)=>mix(a,[1.12,1.08,.99][i],damp)*bed);
 const slope=1-clamp(ny,0,1),high=sm(80,250,y),shelter=.52*b+.22*(1-rib)+.12*(.5+.5*nz)+.14*(1-high),rock=clamp(.74*sm(.08,.40,slope)+.26*high+.18*rib,0,1),forest=sm(.32,.64,shelter)*(1-sm(.13,.43,slope))*(1-.35*high)*(1-.62*rock),eco=forest-rock+.42*(f-.5)*detail,wood=sm(-.10,.45,eco),lithic=sm(-.10,.40,-eco),split=.5+.5*Math.sin(y*.31+x*.022+z*.018+2.4*t+2*f),fractured=sm(.23,.69,.58*f+.42*rib),bedRock=sm(-.10,.40,rock-forest);
 const zoned=[1.18,1.17,1.08].map((a,i)=>mix(mix(a,[.64,.82,.65][i],wood),[1.53,1.46,1.29][i],lithic)),canopy=sm(.25,.72,f),gain=1+lithic*((.10*(layer-.5)+.12*(split-.5))*(.25+.75*fractured)+.08*(rib-.5)+.19*(fractured-.5))+(.14*(f-.5)+.30*wood*(canopy-.5))*detail;
 const shore=sm(2,20,y+11.6),sGate=reserve(z)*shore*(1-sm(900,1650,d)),hGate=reserve(z)*shore*(1-sm(3,12,foot))*(1-sm(850,1550,d)),target=zoned.map((a,i)=>clamp(clamp(a*gain,.64,1.68),old[i]*.62,old[i]*1.5)),now=old.map((a,i)=>mix(a,target[i],sGate*.68));
 return {old,now,sGate,hGate,wood,lithic,h:bedRock*(1.48*(layer-.5)+.70*(split-.5)+1.22*(rib-.5)+.85*(f-.5))};
}
let samples=0,protectedSamples=0,nearActive=0,maxRatio=0,minRatio=Infinity,maxHeight=0,wooded=0,lithic=0;
for(let i=0;i<240;i++)for(const y of [-35,-11.6,-9.6,-2,20,100,200,450])for(const d of [200,550,910,1300,1650,3300])for(const ny of [.1,.35,.65,.85,.99]){
 const z=-48e3+i*407.735,x=-350-900*Math.sin(i*.83),nz=Math.sqrt(1-ny*ny)*Math.sin(i*.35),nx=Math.sqrt(Math.max(0,1-ny*ny-nz*nz)),foot=1+8*(i%11)/10,r=evalSurface([x,y,z],[nx,ny,nz],d,foot);
 assert(r.now.every(Number.isFinite)&&Number.isFinite(r.h));if(r.sGate===0){assert.deepEqual(r.now,r.old);protectedSamples++;}else nearActive++;
 if(d>=1550||y<=-9.6||reserve(z)===0||foot>=12)assert.equal(r.hGate,0);
 for(let k=0;k<3;k++){const q=r.now[k]/r.old[k];assert(q>=.7416-1e-9&&q<=1.34+1e-9);minRatio=Math.min(minRatio,q);maxRatio=Math.max(maxRatio,q);}
 maxHeight=Math.max(maxHeight,Math.abs(r.h));wooded+=r.sGate>.1&&r.wood>.75; lithic+=r.sGate>.1&&r.lithic>.75;samples++;
}
assert(nearActive>8000&&protectedSamples>8000&&wooded>300&&lithic>300&&maxHeight<2.18);
// Same bounded surface-gradient math as actual shader, independent of scene
// projection. Degenerate screen derivatives preserve the current normal.
const perturb=(n,x,y,hx,hy,gate)=>{const r1=y.clone().cross(n),r2=n.clone().cross(x),det=x.dot(r1);if(gate<=.0001||Math.abs(det)<=1e-6)return n.clone();const g=r1.multiplyScalar(hx).addScaledVector(r2,hy).multiplyScalar(Math.sign(det)/Math.abs(det));g.multiplyScalar(Math.min(1,.16/Math.sqrt(Math.max(g.lengthSq(),1e-12))));return n.clone().addScaledVector(g,-gate).normalize();};
let normals=0,maxAngle=0;for(let i=0;i<180;i++){
 const n=new T.Vector3(Math.cos(i*.71)*.72,.70,Math.sin(i*.71)*.72).normalize(),t=new T.Vector3(0,0,1).cross(n).normalize(),b=n.clone().cross(t);
 for(const sx of [.01,.2,1,6,30])for(const gate of [0,.15,.55,1])for(const k of [-2,-.4,0,.7,3]){
  const nx=perturb(n,t.clone().multiplyScalar(sx),b.clone().multiplyScalar(.3*sx).addScaledVector(t,.17*sx),k*sx,-.8*k*sx,gate);
  assert(nx.toArray().every(Number.isFinite));assert(Math.abs(nx.length()-1)<1e-9);
  const angle=nx.angleTo(n);assert(angle<=Math.atan(.16)+2e-8);maxAngle=Math.max(maxAngle,angle);
  if(gate===0)assert.deepEqual(nx,n);normals++;
 }
 assert.deepEqual(perturb(n,t,t,1,2,1),n);
}
console.log(JSON.stringify({samples,isletGuardChecks:os,protectedSamples,nearActive,minRatio,maxRatio,wooded,lithic,maxHeight,normals,maxAngleDeg:maxAngle*180/Math.PI,exactAirShader:true,noiseEvaluations:3,additionalTextures:0,scope:'source hook and CPU material/gradient math, real WebGL visual/timing gate pending'}));
