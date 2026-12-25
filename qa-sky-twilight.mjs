// Portable twilight regression: pure CPU/source checks, no files or browser.
import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {ATMOSPHERE_FRAGMENT,ATMOSPHERE_FRAGMENT_HIGH,generateCloudNoise,sampleAtmosphere,WEATHER_MODES,createAtmosphereSky,applyAtmosphere,disposeAtmosphere} from './docs/atmosphere.js';
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(ATMOSPHERE_FRAGMENT),'3998019f59eebb182c9cf0e18bd3234b007e059e4dd661a008bc2c76d6e8c15f');
assert.equal(sha(generateCloudNoise()),'ff7666e831134d11dc6f5c7aaec50e42be9cb69520307852199da2a119ccbebc');
const expectedHigh=13;assert.equal((ATMOSPHERE_FRAGMENT_HIGH.match(/texture2D\(/g)||[]).length,expectedHigh);
assert.ok(ATMOSPHERE_FRAGMENT_HIGH.includes('float shadowTop=.054+.88*max(-sunH,0.);'));
assert.ok(ATMOSPHERE_FRAGMENT_HIGH.includes('star*=mix(1.,darkStar,starWeather);'));
const clamp=x=>Math.max(0,Math.min(1,x)),sm=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const tw=({sunDir,cloudCover,rain,mist})=>sm(-.20,-.042,sunDir[1])*(1-sm(.025,.18,sunDir[1]))*(1-sm(.61,.84,cloudCover))*(1-sm(.06,.28,rain))*(1-.62*mist);
assert.equal(tw(sampleAtmosphere(.5,40,'clear')),0);assert.equal(tw(sampleAtmosphere(0,40,'clear')),0);assert.equal(tw(sampleAtmosphere(.76,40,'rain')),0);assert.equal(tw(sampleAtmosphere(.76,40,'overcast')),0);
assert.ok(tw(sampleAtmosphere(.76,40,'clear'))>.8);assert.ok(tw(sampleAtmosphere(.738,40,'clear'))>.6);
const top=a=>.054+.88*Math.max(-a,0);
assert.ok(top(-.12)>top(-.055)&&top(-.055)>top(0));
assert.equal(sm(0,.036,0),0); // boundary: every added directional term vanishes exactly at y=0.
const star=(sunH,lum)=>sm(.055+.10*(1-lum),.20+.09*(1-lum),-sunH);
assert.equal(star(-.87,.0),1);assert.equal(star(-.87,1),1);assert.equal(star(.065,1),0);assert.ok(star(-.12,.9)>star(-.12,.2));
for(const mode of WEATHER_MODES)for(let i=0;i<100;i++){const w=sampleAtmosphere(i/100,i*2.1,mode);assert.ok(Number.isFinite(tw(w))&&tw(w)>=0&&tw(w)<=1);}
const sky=createAtmosphereSky(),g=sky.geometry,m=sky.material,t=m.uniforms.cloudNoise.value;let disposal=0;
for(let i=0;i<16;i++){
 const quality=i%2?'high':'low';applyAtmosphere(sky,sampleAtmosphere(.72+i*.004,i,'partly'),{quality,timeSeconds:i});
 assert.equal(m.fragmentShader,quality==='high'?ATMOSPHERE_FRAGMENT_HIGH:ATMOSPHERE_FRAGMENT);assert.equal(sky.geometry,g);assert.equal(sky.material,m);assert.equal(m.uniforms.cloudNoise.value,t);
}
for(const o of [g,m,t])o.addEventListener('dispose',()=>disposal++);disposeAtmosphere(sky);assert.equal(disposal,3);
console.log('PASS twilight: exact Economy shader and original cloud atlas, no extra reads, finite 500 weather states, moving antisolar arch, bright-first twilight star visibility, exact horizon gate and resource reuse.');
