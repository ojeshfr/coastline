import {reverseV181StreetDetail,townModuleURL} from './qa-support/v181-street-detail-pin.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {reverseV174Balcony} from './qa-support/v174-balcony-pin.mjs';
const url = new URL('./docs/world.js', import.meta.url);
const src = readFileSync(url, 'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a+new URL(p,url).href+b).replaceAll('import.meta.url', JSON.stringify(url.href));
const townURL=new URL('./docs/coastal-town.js',import.meta.url);
const priorTown=reverseV181StreetDetail(readFileSync(townURL,'utf8'));
const {makeTile,roadX,roadY}=await import('data:text/javascript;base64,'+Buffer.from(src.replace(townURL.href,townModuleURL(priorTown,townURL))+'\nexport {makeTile,roadX,roadY};').toString('base64'));
const oldTown=reverseV174Balcony(priorTown).replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,townURL).href+b);
const oldURL='data:text/javascript;base64,'+Buffer.from(oldTown).toString('base64');
const before=await import('data:text/javascript;base64,'+Buffer.from(src.replace(townURL.href,oldURL)+'\nexport {makeTile};').toString('base64'));
const materials=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const pins={
'high-20':{hash:'eceaed4fba28131a818516591a1e4054d6a3fd8fc79a26f8f318b717065c00f0',triangles:22594,draws:5},
'high-21':{hash:'8769353ff2fb263f64a969066391e9aee2844344efc6c638599ec18d9c575982',triangles:22741,draws:5},
'high-22':{hash:'fa9c57fc3e71aa8b16871ff7891b7af0d91aa5586ec554075ef459ef452a7b0c',triangles:19325,draws:5},
'low-20':{hash:'d02a8de00f221303fb4cc3d22f59976c8060ab96c92544adef0a50a5696be87a',triangles:468,draws:4},
'low-21':{hash:'4c3ae01950767960d41dcbe42cc10babe0d7345eccc2c5c6433b1cf1a23ec057',triangles:408,draws:3},
'low-22':{hash:'9734fcf7abcee1a6e7cb505f3671e48570b2ed0d51b703b8373c3101666164be',triangles:406,draws:3}
}; // pinned from exact V168 before source edits
function signature(tile,ranges=[],includeNormals=false){
  const omitted=new Set();for(const r of ranges)for(let n=r.vertexStart;n<r.vertexStart+r.vertexCount;n++)omitted.add(n);
  return hash(tile.group.children.map(mesh=>{
    const g=mesh.geometry;
    const isProp=mesh.material.name==='prop';
    const omit=isProp?omitted:new Set();
    const props={};for(const [key,a] of Object.entries(g.attributes)){
      if(key==='normal'&&!includeNormals)continue; // derived normals are independently checked for new triangles below
      props[key]=[];for(let i=0;i<a.count;i++)if(!omit.has(i))for(let j=0;j<a.itemSize;j++)props[key].push(a.array[i*a.itemSize+j]);
    }
    const index=[], remap=new Map();let j=0;for(let i=0;i<g.attributes.position.count;i++)if(!omit.has(i))remap.set(i,j++);
    for(let i=0;i<g.index.count;i+=3){const tri=[g.index.array[i],g.index.array[i+1],g.index.array[i+2]];
      if(tri.some(v=>omit.has(v))){assert.ok(tri.every(v=>omit.has(v)),'old indices cross new assembly');continue;}
      index.push(...tri.map(v=>remap.get(v)));
    }
    return [props,index];
  }));
}
// Explicit GPU upload size, including the one Uint16→Uint32 promotion.
const byteBudget={ '-22':[3144,51264], '-21':[195030,81984], '-20':[1608,26688] };
const bufferBytes=t=>t.group.children.reduce((a,m)=>[a[0]+m.geometry.index.array.byteLength,a[1]+Object.values(m.geometry.attributes).reduce((n,v)=>n+v.array.byteLength,0)],[0,0]);
const rendererSource=readFileSync(new URL('./docs/vendor/three.module.js',import.meta.url),'utf8');
assert.match(rendererSource,/instanceof Uint32Array\)\s*[^;]*UNSIGNED_INT/,'vendored renderer supports UInt32 index uploads');
assert.match(rendererSource,/const t="webgl2"/,'vendored renderer requests WebGL2');
let totalTriangles=0,totalBalconies=0,totalPots=0,totalCloths=0;
for(const quality of ['high','low'])for(const id of [-20,-21,-22]){
  const host={quality,_cottage:{variant:'sculta'},...Object.fromEntries(materials.map(k=>[k,new T.MeshLambertMaterial({name:k.startsWith('propMat')?'prop':k,side:T.DoubleSide})]))};
  const tile=makeTile(host,id), town=tile.coastalTown,balconies=town.balconyLife??[];
  const sig=signature(tile,balconies), key=quality+id;
  assert.equal(sig,pins[key].hash,key+' all original geometry, attributes and indices unchanged after removing only new vertices/triangles');
  assert.equal(tile.group.children.length,pins[key].draws,'no draw added');
  const old=before.makeTile(host,id);
  const beforeBytes=bufferBytes(old),afterBytes=bufferBytes(tile),delta=afterBytes.map((n,i)=>n-beforeBytes[i]);
  assert.deepEqual(delta,quality==='high'?byteBudget[id]:[0,0],'exact index and attribute upload-byte delta');
  const gNew=tile.group.children.find(m=>m.material.name==='prop').geometry,gOld=old.group.children.find(m=>m.material.name==='prop').geometry;
  if(quality==='high'&&id===-21){
    assert.equal(gOld.index.array.constructor,Uint16Array);assert.equal(gNew.index.array.constructor,Uint32Array);
    assert.ok(gOld.attributes.position.count<=65535&&gNew.attributes.position.count>65535);
  }else assert.equal(gNew.index.array.constructor,gOld.index.array.constructor);
  console.log('gpu-buffer-bytes',JSON.stringify({quality,id,beforeBytes,afterBytes,delta}));
  assert.equal(signature(tile,balconies,true),signature(old,[],true),'including exact old normals, after removing ONLY V174');
  const {balconyLife,triangles:ignoredTriangles,vertexCount:ignoredVertices,...currentMeta}=town;
  const {triangles:oldTriangles,vertexCount:oldVertices,...oldMeta}=old.coastalTown;
  assert.deepEqual(currentMeta,oldMeta,'all historic town planning/placement metadata exact');
  assert.equal(town.vertexCount-oldVertices,balconies.reduce((sum,r)=>sum+r.vertexCount,0));
  const lampMeta=t=>t.townScanLampSites?.map(({fallback,...r})=>({...r,fallback:fallback&&{starts:Array.from(fallback.starts),original:Array.from(fallback.original),hidden:fallback.hidden}}));
  assert.deepEqual(lampMeta(tile),lampMeta(old),'lamp range and anchors exact');
  old.group.traverse(o=>o.geometry?.dispose());

  if(quality==='low'){assert.equal(balconies.length,0);assert.equal(town.triangles,pins[key].triangles);tile.group.traverse(o=>o.geometry?.dispose());continue;}
  assert.ok(balconies.length>=2 && balconies.length<=14, 'actual balcony count '+id+': '+balconies.length);
  assert.equal(balconies.length,town.facadeDepth.balconyCorbels);
  let tris=0,pots=0,cloths=0,visible=0,minOffset=100,maxDist=0;
  const prop=tile.group.children.find(mesh=>mesh.material.name==='prop');
  const pos=prop.geometry.attributes.position;
  for(const r of balconies){
    assert.ok(r.vertexCount>0 && r.triangles>=64 && r.triangles<=136);
    assert.ok(r.kind==='rail'||r.kind==='pot'||r.kind==='cloth');
    if(r.kind==='pot')pots++;if(r.kind==='cloth')cloths++;
    tris+=r.triangles;
    const p=(lx,y,lz)=>new T.Vector3(r.x+lx*r.co+lz*r.si,y,r.z-lx*r.si+lz*r.co);
    for(let k=r.vertexStart;k<r.vertexStart+r.vertexCount;k++){
      const x=pos.getX(k),y=pos.getY(k),z=pos.getZ(k),dx=x-r.x,dz=z-r.z;
      const lx=dx*r.co-dz*r.si,lz=dx*r.si+dz*r.co;
      assert.ok([x,y,z].every(Number.isFinite));
      assert.ok(lx>=r.faceX-.88-.002&&lx<=r.faceX+.002,'within exact slab depth');
      assert.ok(Math.abs(lz-r.wz)<=1.025+.002,'within slab width');
      assert.ok(y>=r.by+.05-.002&&y<=r.by+.985+.002,'within upper railing envelope');
      minOffset=Math.min(minOffset,x-roadX(z));
    }
    // Every added triangle is finite/nondegenerate; all vertex normals finite.
    const g=prop.geometry, idx=g.index.array, normals=g.attributes.normal;
    let found=0;
    for(let k=0;k<idx.length;k+=3)if(idx[k]>=r.vertexStart&&idx[k]<r.vertexStart+r.vertexCount){
      const [a,c,d]=[idx[k],idx[k+1],idx[k+2]].map(n=>new T.Vector3().fromBufferAttribute(pos,n));
      assert.ok(c.sub(a).cross(d.sub(a)).lengthSq()>1e-11,'nondegenerate new mesh');
      found++;
    }
    assert.equal(found,r.triangles);
    for(let k=r.vertexStart;k<r.vertexStart+r.vertexCount;k++){
      const n=new T.Vector3().fromBufferAttribute(normals,k);
      assert.ok(n.lengthSq()>.99&&n.lengthSq()<1.01,'valid derived normal');
    }
    // Supporting original slab is unchanged. From just above it, shoot down
    // at the negative-side pot base and require an old upward-facing triangle.
    if(r.kind==='pot'){
      const support=p(r.faceX-.46,r.by+.091,r.wz-.73);
      const hit=new T.Raycaster(support,new T.Vector3(0,-1,0),0,.01).intersectObject(prop).find(h=>h.face.a<r.vertexStart);
      assert.ok(hit&&Math.abs(hit.point.y-(r.by+.09))<.002,'terracotta base on original slab');
      // Actual first outer pottery triangles must face radially outward.
      for(let k=r.vertexStart+128;k<r.vertexStart+128+8;k++){
        const v=new T.Vector3().fromBufferAttribute(pos,k),n=new T.Vector3().fromBufferAttribute(normals,k);
        const radial=v.sub(p(r.faceX-.46,v.y,r.wz-.73));
        assert.ok(n.dot(radial)>.05,'pot shell points outwards');
      }
    }
    // Actual road eye to the front centre at a nearby legal main-road station;
    // test true new geometry visibility against retained prop/land in Three.
    const aim=p(r.faceX-.83,r.by+.62,r.wz-.2255);
    let seen=false;
    for(const shift of [-8,-4,0,4,8]){
      const z=aim.z+shift, eye=new T.Vector3(roadX(z)+3.0,roadY(z)+1.55,z);
      const direction=aim.clone().sub(eye),dist=direction.length();
      maxDist=Math.max(maxDist,dist);
      const ray=new T.Raycaster(eye,direction.normalize(),0,dist+.2);
      const hits=ray.intersectObjects(tile.group.children,false);
      if(hits.length&&hits[0].object===prop&&hits[0].face.a>=r.vertexStart&&hits[0].face.a<r.vertexStart+r.vertexCount){seen=true;break;}
    }
    if(seen)visible++;
    if(r.kind!=='rail'){const z=aim.z+4;const eye=[roadX(z)+3.0,roadY(z)+1.55,z];console.log('camera',JSON.stringify({id,kind:r.kind,eye:eye.map(v=>+v.toFixed(3)),look:aim.toArray().map(v=>+v.toFixed(3)),fov:48}));}
  }
  assert.ok(visible>=Math.ceil(balconies.length*.5),'at least half of assemblies visible from true road-height probes');
  assert.ok(minOffset>=10.5,'new geometry stays clear of C1/shoulder');
  assert.ok(maxDist<35,'visible at human-scale roadside ranges');
  assert.equal(town.triangles-pins[key].triangles,tris,'exact added triangles');
  assert.ok(tris<=960);
  assert.ok(pots<=1&&cloths<=1,'selectively lived-in, not repetitive');
  totalTriangles+=tris;totalBalconies+=balconies.length;totalPots+=pots;totalCloths+=cloths;
  console.log(JSON.stringify({id,quality,assemblies:balconies.length,pots,cloths,visible,triangles:tris,minOffset,maxDist}));
  tile.group.traverse(o=>o.geometry?.dispose());
}
{
  assert.ok(totalTriangles<=2000);
  assert.ok(totalBalconies>=15&&totalPots===3&&totalCloths===3);
  console.log('PASS V174',JSON.stringify({totalTriangles,totalBalconies,totalPots,totalCloths}));
}
