// Portable CPU regression: High relative-speed rain + cockpit night lamp visibility.
// Run from any directory: node qa-rain-presentation.mjs. No browser, fixture or writes.
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {MAX_RAIN_DROPS,RAIN_VERTEX,RAIN_FRAGMENT,createRainField,updateRainField,disposeRainField} from './docs/rain.js';
import {sampleAtmosphere,WEATHER_MODES} from './docs/atmosphere.js';
import {roadX,roadY,roadSlope} from './docs/road.js';
import {CameraRig} from './docs/camera-rig.js';
const near=(a,b,e=1e-10)=>assert.ok(Math.abs(a-b)<e,a+' vs '+b);
const f=createRainField(),g=f.geometry,m=f.material,u=m.uniforms,positions=g.attributes.position.array,ends=g.attributes.endpoint.array;
assert.equal(MAX_RAIN_DROPS,768);assert.equal(positions.length,768*6);assert.equal(ends.length,768*2);assert.equal(g.drawRange.count,0);
assert.ok(f.isLineSegments&&!f.visible&&m.transparent&&m.depthTest&&!m.depthWrite);
for(let j=0;j<MAX_RAIN_DROPS;j++){for(let k=0;k<3;k++)assert.equal(positions[j*6+k],positions[j*6+3+k]);assert.equal(ends[j*2],0);assert.equal(ends[j*2+1],1);}
assert.ok(RAIN_VERTEX.includes('relative=velocity-viewerVelocity')&&RAIN_VERTEX.includes('1.45/max(.001,relativeSpeed)'));
assert.ok(RAIN_VERTEX.includes('rainOrigin+r-rainBeamOrigin')&&RAIN_VERTEX.includes('if(rainBeamShape.x>0.)'));
assert.ok(!/texture(?:2D|Grad|Lod|Cube)?\s*\(/.test(RAIN_VERTEX+RAIN_FRAGMENT),'new rain texture sampling');
const z=-440,sim={x:roadX(z)+5.25,z,y:roadY(z),heading:Math.atan(roadSlope(z)),speed:100/3.6,steer:0,lateralSpeed:0,shake:0,distance:440,acceleration:0,lateralAcceleration:0};
const c=new T.PerspectiveCamera(62,16/9,.07,3800);
new CameraRig().update(c,sim,{dt:1/60,mode:'cockpit',carHeight:1.27,aspect:16/9,first:true});c.updateProjectionMatrix();c.updateMatrixWorld(true);
const rainy=sampleAtmosphere(0,40,'rain'),dayRain=sampleAtmosphere(.5,40,'rain');
const light=new T.SpotLight('#ffefd4',rainy.headlightIntensity,rainy.headlightRange,.43,.62,1.4);
const forward=new T.Vector3(-Math.sin(sim.heading),0,-Math.cos(sim.heading)),base=new T.Vector3(sim.x,sim.y,sim.z);
light.position.copy(base).addScaledVector(forward,2);light.position.y=roadY(light.position.z)+.55;light.target.position.copy(base).addScaledVector(forward,24);light.target.position.y=roadY(light.target.position.z)+.04;
let visibleCases=0,hiddenCases=0;
for(let i=0;i<60;i++){
 const quality=i%3?'high':'low',state=sampleAtmosphere(.58+i*.001,i*2.3,WEATHER_MODES[i%5]),reducedMotion=i%11===0,expected=(quality==='high'&&!reducedMotion&&state.rain>.025)?Math.floor(MAX_RAIN_DROPS*state.rain):0;
 const n=updateRainField(f,c.position,state,{quality,reducedMotion,timeSeconds:i*2.3,viewerSpeed:sim.speed,viewerHeading:sim.heading,cockpit:false,headlight:light});
 assert.equal(n,expected);assert.equal(f.visible,n>0);assert.equal(g.drawRange.count,n*2);assert.equal(f.geometry,g);assert.equal(f.material,m);assert.equal(g.attributes.position.array,positions);assert.equal(g.attributes.endpoint.array,ends);assert.equal(u.rainBeamShape.value.x,0);if(n)visibleCases++;else{assert.equal(u.viewerVelocity.value.length(),0);hiddenCases++;}
}
const cases=[
 [rainy,{cockpit:true,headlight:light},true,true],
 [rainy,{cockpit:false,headlight:light},true,false],
 [dayRain,{cockpit:true,headlight:light},true,false],
 [rainy,{quality:'low',cockpit:true,headlight:light},false,false],
 [sampleAtmosphere(0,40,'clear'),{cockpit:true,headlight:light},false,false],
 [rainy,{reducedMotion:true,cockpit:true,headlight:light},false,false],
 [rainy,{enabled:false,cockpit:true,headlight:light},false,false],
 [rainy,{cockpit:true},true,false]
];
for(let i=0;i<64;i++){
 const [weather,opts,visible,beam]=cases[i%cases.length];const n=updateRainField(f,c.position,weather,{viewerSpeed:sim.speed,viewerHeading:sim.heading,timeSeconds:40,...opts});
 assert.equal(n,visible?Math.floor(MAX_RAIN_DROPS*weather.rain):0);assert.equal(f.visible,visible);assert.equal(u.rainBeamShape.value.x>0,beam);assert.equal(g.drawRange.count,2*n);
}
const active={cockpit:true,headlight:light,viewerSpeed:sim.speed,viewerHeading:sim.heading,timeSeconds:40};
updateRainField(f,c.position,rainy,active);
assert.ok(u.rainBeamShape.value.x>.99);near(u.rainBeamShape.value.y,light.distance);near(u.rainBeamShape.value.z,Math.cos(light.angle));near(u.rainBeamShape.value.w,Math.cos(light.angle*(1-light.penumbra)));assert.ok(u.rainBeamColor.value.equals(light.color));assert.ok(u.rainBeamOrigin.value.equals(light.position));assert.ok(u.rainBeamDirection.value.distanceTo(light.target.position.clone().sub(light.position).normalize())<1e-10);
const saved=light.target.position.clone(),brightness=light.intensity;
light.intensity=0;updateRainField(f,c.position,rainy,active);assert.equal(u.rainBeamShape.value.x,0);light.intensity=brightness;
light.target.position.copy(light.position);updateRainField(f,c.position,rainy,active);assert.equal(u.rainBeamShape.value.x,0);light.target.position.copy(saved);
updateRainField(f,c.position,rainy,{...active,viewerSpeed:100/3.6,viewerHeading:Math.PI/3});
near(u.viewerVelocity.value.x,-Math.sin(Math.PI/3)*100/3.6);near(u.viewerVelocity.value.z,-Math.cos(Math.PI/3)*100/3.6);
updateRainField(f,c.position,rainy,{...active,viewerSpeed:Infinity,viewerHeading:NaN});assert.equal(u.viewerVelocity.value.length(),0);
updateRainField(f,c.position,rainy,{...active,viewerSpeed:320,viewerHeading:0});near(u.viewerVelocity.value.length(),100);
updateRainField(f,c.position,rainy,{...active,viewerSpeed:0,viewerHeading:2});assert.equal(u.viewerVelocity.value.length(),0);
updateRainField(f,c.position,rainy,active);
const vp=new T.Matrix4().multiplyMatrices(c.projectionMatrix,new T.Matrix4().multiplyMatrices(c.matrixWorldInverse,new T.Matrix4().makeTranslation(...c.position.toArray())));
const cp=c.position.toArray(),box=[36,16,44],mod=(x,n)=>((x%n)+n)%n;
const getDrop=(i,t)=>{const a=Array.from(positions.slice(i*6,i*6+3)),v=[-rainy.wind[0]*(155+45*a[0]),-(5.5+4*a[1]),-rainy.wind[1]*(155+45*a[0])],r=a.map((x,j)=>mod(x*box[j]+v[j]*t-cp[j],box[j])-box[j]*.5);r[1]+=3;return {a,v,r};};
const clip=p=>new T.Vector4(...p,1).applyMatrix4(vp),inside=p=>p.w>0&&Math.abs(p.x)<=p.w&&Math.abs(p.y)<=p.w&&Math.abs(p.z)<=p.w;
const count=g.drawRange.count/2,statistics={};
for(const kmh of [0,50,100,160,250]){
 const lengths=[],velocity=forward.clone().multiplyScalar(kmh/3.6).toArray();
 for(const t of [5,20,40,60,90,116])for(let i=0;i<count;i++){
  const {a,v,r}=getDrop(i,t),relative=v.map((n,j)=>n-velocity[j]),d=Math.hypot(...relative),span=Math.min(.026+.025*a[2],1.45/Math.max(.001,d)),trail=relative.map(x=>x*span);assert.ok(Math.hypot(...trail)<=1.450000001);
  if(Math.hypot(...r)<5.5)continue;const h=clip(r),q=clip(r.map((x,j)=>x-trail[j]));if(!inside(h)||!inside(q))continue;
  lengths.push(Math.hypot((h.x/h.w-q.x/q.w)*480,(h.y/h.w-q.y/q.w)*270));
 }
 lengths.sort((a,b)=>a-b);assert.ok(lengths.length>400);statistics[kmh]={median:lengths[Math.floor(lengths.length*.5)],p90:lengths[Math.floor(lengths.length*.9)]};
}
assert.ok(statistics[100].median>statistics[50].median*1.20);assert.ok(statistics[160].p90>statistics[100].p90);assert.ok(statistics[250].p90<90);
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
let total=0,lit=0,dark=0,strong=0;const shape=u.rainBeamShape.value,lp=u.rainBeamOrigin.value,ld=u.rainBeamDirection.value,world=new T.Vector3(),ray=new T.Vector3();
for(const t of [5,20,40,60,90,116])for(let i=0;i<count;i++){
 const {r}=getDrop(i,t);if(Math.hypot(...r)<5.5||!inside(clip(r)))continue;
 world.fromArray(r).add(c.position);if(world.y<roadY(world.z))continue;
 ray.copy(world).sub(lp);const d=ray.length(),facing=ray.normalize().dot(ld),scatter=smooth(shape.z,shape.w,facing)*(1-smooth(.72*shape.y,shape.y,d))/(1+.008*d*d),gain=.62+1.05*scatter;
 assert.ok(gain>=.62&&gain<=1.67&&Number.isFinite(gain));total++;if(scatter>.05)lit++;else dark++;if(scatter>.2)strong++;
}
assert.ok(total>400&&lit>30&&strong>10&&dark>lit);assert.equal(g.attributes.position.array,positions);assert.equal(g.attributes.endpoint.array,ends);
let disposals=0;g.addEventListener('dispose',()=>disposals++);m.addEventListener('dispose',()=>disposals++);const scene=new T.Scene();scene.add(f);disposeRainField(f);assert.equal(disposals,2);assert.equal(scene.children.length,0);
console.log('PASS rain: unchanged 768-drop pool; 60 quality/weather switches, 64 cockpit-beam gates, bounded true-speed trails, valid headlamp cone, and two-resource disposal.');
console.log(JSON.stringify({visibleCases,hiddenCases,apparentTrailsPx:statistics,nightBeam:{total,lit,strong,dark}},null,2));
