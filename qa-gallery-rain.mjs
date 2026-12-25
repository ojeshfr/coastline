import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {galleryRainIntercept,galleryRainClip,galleryRainRoofNear} from './docs/gallery-rain.js';
import {createRainField,updateRainField,disposeRainField,RAIN_VERTEX,RAIN_GALLERY_VERTEX,RAIN_FRAGMENT,MAX_RAIN_DROPS} from './docs/rain.js';
const url=new URL('./docs/world.js',import.meta.url),src=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {makeTile,roadX,roadY};').toString('base64'));
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const host=q=>({quality:q,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshLambertMaterial({side:T.DoubleSide})]))});
const w=host('high'),tile=m.makeTile(w,-4),plan=tile.rockfallGallery,roof=plan.rainRoof;
assert.ok(roof);assert.equal(roof.samples.length,50);assert.equal(roof.start,-664);assert.equal(roof.end,-616);assert.equal(roof.step,2);assert.equal(roof.width,30.45);assert.equal(roof.thickness,.79);assert.equal(roof.crossSlope,.058);
const props=tile.group.children.find(n=>n.material===w.propMatHigh),g=props.geometry,all=g.index.array,slab=[];let n=0;
// Actual authoring order: 6 quads/section (top, underside, left bands,
// right fascia) and 2 end quads, before beams, columns, fixtures.
const faceCount=24*12+4;
for(let i=0;i<all.length&&n<faceCount;i+=3){const a=all[i],b=all[i+1],c=all[i+2];if(a>=plan.first&&a<plan.first+plan.count&&b>=plan.first&&b<plan.first+plan.count&&c>=plan.first&&c<plan.first+plan.count){slab.push(a,b,c);n++;}}
assert.equal(n,faceCount);const geometry=g.clone();geometry.setIndex(slab);geometry.setDrawRange(0,slab.length);const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));mesh.updateMatrixWorld(true);
const points=g.attributes.position;let matchedStations=0;
for(let i=0;i<25;i++){
 const X=roof.samples[2*i],Y=roof.samples[2*i+1],Z=roof.start+i*roof.step;let lower=false,upper=false;
 for(const k of slab){if(Math.abs(points.getX(k)-X)<.00005&&Math.abs(points.getZ(k)-Z)<.00005){if(Math.abs(points.getY(k)-Y)<.00005)lower=true;if(Math.abs(points.getY(k)-(Y+roof.thickness))<.00005)upper=true;}}
 assert.ok(lower&&upper,`actual slab station ${i}`);matchedStations++;
}
let rayChecks=0,hits=0,misses=0;const ray=new T.Raycaster(),origin=new T.Vector3(),reverse=new T.Vector3();
function meshIntercept(p,v){origin.fromArray(p);reverse.set(-v[0],-v[1],-v[2]).normalize();ray.set(origin,reverse);ray.near=.001/reverse.y;ray.far=20/reverse.y;return ray.intersectObject(mesh,false).length>0;}
function check(p,v,message,expected=undefined){const actual=galleryRainIntercept(roof,p,v),raw=meshIntercept(p,v);assert.equal(actual,raw,JSON.stringify({message,p,v,actual,raw}));if(expected!==undefined)assert.equal(actual,expected,message);rayChecks++;if(actual)hits++;else misses++;return actual;}
function location(z,o,h){let i=Math.max(0,Math.min(23,Math.floor((z-roof.start)/roof.step))),t=(z-(roof.start+i*roof.step))/roof.step,x=roof.samples[i*2]+t*(roof.samples[i*2+2]-roof.samples[i*2]),y=roof.samples[i*2+1]+t*(roof.samples[i*2+3]-roof.samples[i*2+1]);return [x+o,y+.058*o+h,z];}
// o measured inland from actual left edge; h relative to actual underside.
for(const z of [-663.9,-662,-640,-618,-616.1]){
 check(location(z,15,-3),[0,-7,0],'vertical rain below solid roof',true);
 check(location(z,15,.90),[0,-7,0],'rain above roof preserved',false);
 check(location(z,-.2,-2),[0,-7,0],'open seaward exterior',false);
 check(location(z,roof.width+.2,-2),[0,-7,0],'outside inland roof',false);
 check(location(z,.1,-3),[2.4,-7,0],'wind from open side genuine ingress',false);
 check(location(z,.1,-3),[-2.4,-7,0],'reverse wind intercepted',true);
 check(location(z,.12,-.08),[2.1,-7,0],'thin fascia/slab interception before exiting side',true);
}
for(const z of [roof.start-.20,roof.end+.20])check(location(z,15,-2),[0,-7,0],'open portal outside',false);
const openHead=location(roof.end+.20,15,-2),trail=[0,0,1],fraction=galleryRainClip(roof,openHead,trail,[0,-7,0]);
assert.ok(fraction>0&&fraction<.21);assert.equal(galleryRainIntercept(roof,openHead.map((v,i)=>v-fraction*trail[i]),[0,-7,0]),false);assert.equal(galleryRainIntercept(roof,openHead.map((v,i)=>v-trail[i]),[0,-7,0]),true);
assert.equal(galleryRainClip(roof,location(-640,15,-2),trail,[0,-7,0]),0);assert.equal(galleryRainClip(roof,location(-640,-5,-2),trail,[0,-7,0]),1);
const field=createRainField(),camera=new T.Vector3(m.roadX(-640)+5.25,m.roadY(-640)+2.6,-640),state={rain:.88,day:.5,wind:[.012,.0038],colors:{horizon:[.4,.4,.4]}};
assert.equal(field.material.vertexShader,RAIN_VERTEX);assert.equal(field.material.fragmentShader,RAIN_FRAGMENT);const originalVersion=field.material.version;
let count=updateRainField(field,camera,state,{quality:'high',timeSeconds:12.3,galleryRoof:roof});assert.equal(count,675);assert.equal(field.material.vertexShader,RAIN_GALLERY_VERTEX);assert.equal(field.material.version,originalVersion+1);assert.equal(field.material.uniforms.rainRoofSections.value,roof.samples);assert.equal(field.geometry.drawRange.count,1350);
assert.equal(updateRainField(field,camera,state,{quality:'high',timeSeconds:12.5,galleryRoof:roof,viewerSpeed:28,viewerHeading:.2}),675);assert.equal(field.material.version,originalVersion+1);assert.equal(field.material.uniforms.rainRoofSections.value,roof.samples);
const seeds=field.geometry.attributes.position.array,mod=(x,b)=>x-Math.floor(x/b)*b;
const pools=[];
for(const [station,lateral,clock,wind] of [[-640,5.25,12.3,[.012,.0038]],[-665,5.25,8.9,[.012,.0038]],[-615,5.25,3.7,[.012,.0038]],[-640,-12,21.2,[-.012,.0038]]]){
 const eye=[m.roadX(station)+lateral,m.roadY(station)+2.6,station];let blocked=0,open=0,clipped=0;
 for(let i=0;i<count;i++){
  const j=i*6,sx=seeds[j],sy=seeds[j+1],sz=seeds[j+2],fall=5.5+sy*4,velocity=[-wind[0]*(155+45*sx),-fall,-wind[1]*(155+45*sx)],head=[eye[0]+mod(sx*36+velocity[0]*clock-eye[0],36)-18,eye[1]+mod(sy*16+velocity[1]*clock-eye[1],16)-8+3,eye[2]+mod(sz*44+velocity[2]*clock-eye[2],44)-22];
  if(check(head,velocity,`exact seed pool ${station}/${i}`)){blocked++;continue;}open++;
  const apparent=[velocity[0],velocity[1],velocity[2]+28],len=Math.hypot(...apparent),exposure=Math.min(.026+sz*.025,1.45/Math.max(.001,len)),t=apparent.map(x=>x*exposure),f=galleryRainClip(roof,head,t,velocity);
  if(f<1){clipped++;assert.ok(!galleryRainIntercept(roof,head.map((x,k)=>x-f*t[k]),velocity));}
 }
 assert.equal(blocked+open,count);assert.ok(open>0);pools.push({station,lateral,blocked,open,clipped});
}
assert.ok(pools[0].blocked>0&&pools[0].open>0);assert.ok(pools[1].open>0&&pools[2].open>0&&pools[3].open>0);
for(const [position,weather,opts] of [[camera,{...state,rain:0},{quality:'high',galleryRoof:roof}],[camera,state,{quality:'low',galleryRoof:roof}],[camera,state,{quality:'high',galleryRoof:null}],[new T.Vector3(0,20,0),state,{quality:'high',galleryRoof:roof}],[camera,state,{quality:'high',galleryRoof:roof,reducedMotion:true}]]){
 updateRainField(field,position,weather,opts);assert.equal(field.material.vertexShader,RAIN_VERTEX);assert.equal(field.material.fragmentShader,RAIN_FRAGMENT);assert.equal(field.material.uniforms.rainRoofSections.value,null);
}
assert.ok(galleryRainRoofNear(roof,camera,state.wind));assert.equal(galleryRainRoofNear(roof,new T.Vector3(2000,0,-640),state.wind),false);
assert.equal(RAIN_GALLERY_VERTEX.split('rainRoofIntercept(physicalHead,velocity)').length,2);assert.ok(RAIN_GALLERY_VERTEX.includes('if(endpoint>.5)worldOffset'));assert.ok(RAIN_GALLERY_VERTEX.includes('rainRoofClipRange'));
const low=host('low'),lowTile=m.makeTile(low,-4);assert.equal(lowTile.rockfallGallery,undefined);
// Test-only, no new rain pose/physics/material geometry in production.
disposeRainField(field);geometry.dispose();mesh.material.dispose();for(const a of [w,low])for(const k of mats)a[k].dispose();
console.log(JSON.stringify({actualSlabTriangles:n,matchedStations,rayChecks,hits,misses,seedPools:pools,portalTailClip:fraction,originalOutsideShader:true,originalLowShader:true,originalRainPool:MAX_RAIN_DROPS,originalCount:675},null,2));
