
import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import * as T from './docs/vendor/three.module.js';import {World} from './docs/world.js';import {GLTFLoader} from './docs/vendor/loaders/GLTFLoader.js';import {roadX} from './docs/road.js';import {OliveHero,planOliveAnchor,validateOliveGLB} from './docs/olive-hero.js';
const bytes=fs.readFileSync(new URL('./docs/assets/environment/olive-tree-hero.glb',import.meta.url)),ab=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
assert.equal(createHash('sha256').update(bytes).digest('hex'),'c0d2ef5772448e50d011e1f7ffa971fa46d9f01bef127457d548f07edf178484');
assert(validateOliveGLB(ab));assert(!validateOliveGLB(ab.slice(0,100)));const n=bytes.readUInt32LE(12),j=JSON.parse(bytes.toString('utf8',20,20+n)),start=28+n;
function sceneFromBytes(){
 const scene=new T.Group();
 for(const p of j.meshes.map(x=>x.primitives[0])){const g=new T.BufferGeometry();for(const [key,k] of [['position','POSITION'],['normal','NORMAL'],['uv','TEXCOORD_0'],['color','COLOR_0'],['index','index']]){
  const a=j.accessors[k==='index'?p.indices:p.attributes[k]],v=j.bufferViews[a.bufferView],b=ab.slice(start+v.byteOffset,start+v.byteOffset+v.byteLength),C={5121:Uint8Array,5123:Uint16Array,5126:Float32Array}[a.componentType],attr=new T.BufferAttribute(new C(b),{SCALAR:1,VEC2:2,VEC3:3}[a.type],!!a.normalized);
  if(k==='index')g.setIndex(attr);else g.setAttribute(key,attr);
 }
 const m=new T.MeshStandardMaterial({map:new T.Texture({width:p.material===1?1024:512,height:p.material===1?1024:512}),alphaTest:p.material===1?.5:0,side:p.material===1?T.DoubleSide:T.FrontSide,vertexColors:true});
 scene.add(new T.Mesh(g,m));}return scene;
}
// Real GLTFLoader parse, with only bitmap pixel decode replaced in Node.
globalThis.self=globalThis;let decoded=[];
globalThis.createImageBitmap=async blob=>{const bytes=new Uint8Array(await blob.arrayBuffer()),v=new DataView(bytes.buffer);let width,height;
 if(blob.type==='image/png'){assert.equal(v.getUint32(0),0x89504e47);width=v.getUint32(16);height=v.getUint32(20);}
 else{assert.equal(blob.type,'image/jpeg');assert.equal(v.getUint16(0),0xffd8);let i=2;
  while(i<bytes.length){assert.equal(bytes[i],255);const m=bytes[i+1],n=v.getUint16(i+2);if(m===0xc0||m===0xc2){height=v.getUint16(i+5);width=v.getUint16(i+7);break;}i+=2+n;}
 }assert(width&&height);decoded.push([blob.type,width,height]);return {width,height,close(){}};
};
const actualGLTF=await new GLTFLoader().parseAsync(ab,'');assert.equal(decoded.length,2);assert(decoded.some(x=>x[0]==='image/jpeg'&&x[1]===512&&x[2]===512));assert(decoded.some(x=>x[0]==='image/png'&&x[1]===1024&&x[2]===1024));
let actual=new World(new T.Scene(),'high');
actual.update(-2016,.016,.57);
const a=actual._oliveHero.sites[0],t=actual.tiles.get(-11),m=actual.foliage[0];assert(a);assert.equal(actual._oliveHero.sites.length,1);const plan=planOliveAnchor(t,roadX);assert.equal(a.plant,plan.plant);assert.equal(a.plant[0],0);assert.equal(a.plant[3],-2025.0224416553042); // actual V18 planted anchor
const before=Array.from(m.instanceColor.array),matrix=Array.from(m.instanceMatrix.array),allPlant=JSON.stringify([...actual.tiles].map(([i,p])=>[i,p.plants,p.landmarkGroves,p.groundcover]));
const count=m.count,casts=m.castShadow;const obj=actualGLTF.scene;assert(actual._oliveHero.attach(obj));assert.equal(obj.visible,false,'atlas missing -> preserve actual card');
assert.deepEqual(Array.from(m.instanceColor.array),before);
actual.foliageMap=new T.Texture();actual.foliageMat.map=actual.foliageMap;actual._foliageViews.request(actual,{load(u,cb){cb({width:2880,height:640});}});
assert(actual._foliageViews.mat);
actual._oliveHero.sync(-2016);assert(obj.visible&&actual._oliveHero.active===a);
assert.equal(m.count,count);assert.equal(m.castShadow,casts);assert.deepEqual(Array.from(m.instanceMatrix.array),matrix);
const now=Array.from(m.instanceColor.array),changes=now.flatMap((v,i)=>v===before[i]?[]:[i]);assert.deepEqual(changes,[a.poolIndex*3]);assert.equal(now[changes[0]],-1);
assert.equal(JSON.stringify([...actual.tiles].map(([i,p])=>[i,p.plants,p.landmarkGroves,p.groundcover])),allPlant);
assert(obj.children.every(x=>!x.castShadow&&!x.receiveShadow&&x.material.isMeshLambertMaterial));assert.equal(obj.children.reduce((n,x)=>n+x.geometry.index.count/3,0),7396);
const sh={uniforms:{},vertexShader:T.ShaderLib.basic.vertexShader,fragmentShader:T.ShaderLib.basic.fragmentShader};
actual._foliageViews.mat.onBeforeCompile(sh);assert(sh.vertexShader.includes('if(instanceColor.r<0.)gl_Position'));assert(!T.ShaderLib.depth.vertexShader.includes('instanceColor.r<0.'));assert(!actual.foliageMat.onBeforeCompile.toString().includes('instanceColor.r<0.'));
const [,x,y,z,w,h]=a.plant,box=new T.Box3().setFromObject(obj);assert.equal(obj.position.x,x);assert.equal(obj.position.z,z);assert(Math.abs(box.max.y-(y+h))<.00001);assert(box.min.y<y-.20);
for(const part of obj.children){const p=part.geometry.attributes.position;for(let i=0;i<p.count;i++){const v=new T.Vector3().fromBufferAttribute(p,i);assert(Math.hypot(v.x*obj.scale.x,v.z*obj.scale.z)<w/2+.000001);}}
actual._oliveHero.sync(z-75);assert(obj.visible,'hysteresis between 65 and 86');actual._oliveHero.sync(z-87);assert(!obj.visible);assert.deepEqual(Array.from(m.instanceColor.array),before);
actual._oliveHero.sync(z);assert(obj.visible);actual._oliveHero.beginRefill();assert(!obj.visible&&actual._oliveHero.sites.length===0);assert.deepEqual(Array.from(m.instanceColor.array),before);
actual.zone=Infinity;actual.update(-2016,.016,.57);assert(obj.visible);assert.equal(actual._oliveHero.sites[0].plant[3],z);
actual.setQuality('low');assert.equal(actual._oliveHero.asset,null);assert.equal(actual._oliveHero.sites.length,0);assert(!obj.parent);actual.update(-2016,.016,.57);assert(actual.foliage.every(q=>q.material===actual.foliageMat));assert(!actual.foliage[0].instanceColor.array.some(v=>v<0));actual.dispose();
// Use controlled asynchronous callbacks to exercise stale, invalid and
// exact GLB lifecycle with no network, browser, renderer or login.
const host={quality:'low',root:new T.Group(),foliage:[new T.InstancedMesh(new T.BufferGeometry(),new T.MeshBasicMaterial(),2)],_foliageViews:{mat:null}};
let requested=0,parsed=0,cb;const loader=new OliveHero(host,{browser:true,fetcher:async()=>{requested++;return {ok:true,headers:new Headers(),arrayBuffer:async()=>ab};},loaderFactory:()=>({parse(data,path,done){parsed++;cb=done;}})});
await loader.request();assert.equal(requested,0);host.quality='high';await loader.request();assert.equal(parsed,1);
host.quality='low';loader.suspend();const stale=sceneFromBytes();let released=0;stale.children[0].geometry.addEventListener('dispose',()=>released++);cb({scene:stale});assert.equal(released,1);assert.equal(loader.asset,null);
host.quality='high';const wrong=new T.Group();assert.equal(loader.attach(wrong),false);assert.equal(loader.asset,null);loader.dispose();
const failed=new OliveHero(host,{browser:true,fetcher:async()=>({ok:false})});await failed.request();assert(failed.failed);assert.equal(failed.asset,null);failed.dispose();
console.log(JSON.stringify({anchor:{plantIndex:plan.plantIndex,z,x,y,width:w,height:h,offset:x-roadX(z),base:box.min.y,top:box.max.y,radialClearance:x-roadX(z)-w-8.5},parts:2,triangles:7396,addedShadowCastMeshes:0,cardShadowGeometryUntouched:true,lowNoLoad:true,exactRoundtripColor:true,atlasFailSafe:true,staleLoadDisposed:true,realGLTFLoaderParse:true,bitmapPixelDecodeNotExercised:true,actualGLBBytes:bytes.length},null,2));
