// Read-only, non-rendering release checks. Run from any directory: node qa-test.mjs
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {Script,createContext} from 'node:vm';
const dist=path.join(path.dirname(fileURLToPath(import.meta.url)),'docs');
const source=(s)=>fs.readFileSync(path.resolve(dist,s),'utf8');
const mod=(s)=>import(pathToFileURL(path.resolve(dist,s)));
const ok=(cond,msg)=>assert.ok(cond,msg);
const finite=(v,label)=>ok(Number.isFinite(v),label+' must be finite: '+v);
const local=(base,s)=>path.resolve(path.dirname(base),s);
let failed=0,count=0;const diagnostics=[];
async function test(title,fn){try{await fn(); console.log('PASS',title);count++}catch(e){failed++;console.error('FAIL',title,e.stack||e);}}
await test('HTML entry point, no duplicate element IDs, viewport, all touch and menu controls',()=>{
 const html=source('index.html');const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length,'duplicate DOM ID');
 for(const id of ['game','garage','carList','driveBtn','cameraBtn','pauseBtn','resetBtn','settingsBtn','tiltBtn','steeringSelect','qualitySelect','trafficSelect','timeSelect','loading','toast','speed','gear','distance','captureBtn','snapshotBox','snapshotImage','snapshotDownload','renderInfo','cinematicSelect','speedFx','resolutionSelect','hudSelect','handbrakeBtn','driftKeyHint','driftIndicator','routePreview','pauseDistance','pauseNearMisses','chaseStyleSelect','driftCameraSelect','weatherSelect']) ok(ids.includes(id),id);
 for(const name of ['left','right','gas','brake','handbrake']) assert.match(html,new RegExp(`data-control="${name}"`));
 assert.match(html,/viewport-fit\s*=\s*cover/);assert.match(html,/<script[^>]*type="module"[^>]*src="\.\/main\.js"/i);
});
await test('All local script/CSS module imports resolve and parse, runtime bundle size',()=>{
 const html=source('index.html'),scripts=[...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)].map(m=>m[1]).filter(s=>s.startsWith('.')||s.startsWith('/'));
 const todo=scripts.map(s=>path.resolve(dist,s));const seen=new Set();let total=0,compressed=0;
 while(todo.length){let file=todo.pop();if(seen.has(file))continue;seen.add(file);const rel=path.relative(dist,file);ok(rel!==''&&!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep),file+' outside dist');ok(fs.existsSync(file),file+' missing');let text=fs.readFileSync(file,'utf8');total+=Buffer.byteLength(text);compressed+=gzipSync(text).length;if(!/\.js$/.test(file))continue;
 execFileSync(process.execPath,['--check',file],{stdio:'pipe'});
 for(const m of text.matchAll(/(?:^|\n|;)\s*(?:import\s+(?:[^;'"]+?\sfrom\s*)?|export\s*\{[^;]+?\}\s*from\s*)["']([^"']+)["']/g)){if(m[1].startsWith('.'))todo.push(local(file,m[1]));else if(!m[1].startsWith('data:'))throw Error('Nonlocal module '+m[1]+' in '+file)}
 }
 diagnostics.push('Reachable CSS/JS '+seen.size+' files: '+(total/1024).toFixed(0)+' KiB raw / '+(compressed/1024).toFixed(0)+' KiB gzip estimate (not observed transfer).');
});
const HD_files=Object.freeze({gt:'gt-hd.glb',apex:'sports-hd.glb',sedan:'sedan-hd.glb',suv:'suv-hd.glb'});
const knownHashes={
 'gt-hd.glb':'12263d23607d1617754e34f97021c46f0d04b9af7c6067f31e77209cd0a05477',
 'sports-hd.glb':'0c89b0fa3d311cc7bb85160f5196ec23e11e66905e838bb59a8acc0fd1b69e85',
 'sedan-hd.glb':'4e110f8fc8bb4ef270d08b33524349020b727b129ca94858d5030e7a75bdebaa',
 'suv-hd.glb':'790f4b97e3721c5b016b8a42bd48dff13362e98a76933f5067f807a0fdc0456a'
};
const actualFetch=globalThis.fetch,localFetchCounts=new Map(),downloadGates=new Map(),cockpitFetchCounts=new Map();
const cockpitNames=['coastline-cockpit-high-v14.glb','coastline-cockpit-v6-low.glb'];
const cockpitCounter=()=>[...cockpitFetchCounts.values()].reduce((n,v)=>n+v,0);
const oldBitmap=globalThis.createImageBitmap,oldSelf=globalThis.self;
let embeddedBitmapHeaders=0;
let failFile=null;
globalThis.fetch=async input=>{
 const fileURL=new URL(typeof input==='string'?input:input?.url||input?.href);
 if(fileURL.protocol==='blob:'){ok(fileURL.href.startsWith('blob:nodedata:'),'unexpected nonlocal blob');return actualFetch(input);}
 ok(fileURL.protocol==='file:','QA attempted nonlocal fetch '+fileURL.href);
 const file=fileURLToPath(fileURL),name=path.basename(file);
 if(file.startsWith(path.join(dist,'assets','cockpit')+path.sep)&&cockpitNames.includes(name)){cockpitFetchCounts.set(name,(cockpitFetchCounts.get(name)||0)+1);const b=fs.readFileSync(file);return {ok:true,headers:new Headers({'content-length':String(b.length)}),arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};}
 ok(file.startsWith(path.join(dist,'assets','cars')+path.sep)&&Object.values(HD_files).includes(name),'unexpected QA fetch '+file);
 localFetchCounts.set(name,(localFetchCounts.get(name)||0)+1);
 if(downloadGates.has(name))await downloadGates.get(name);
 if(failFile===name){failFile=null;return {ok:false,status:404};}
 const b=fs.readFileSync(file);return {ok:true,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
};
await test('All bundled GLBs, texture files and licenses match verified release manifest and stay local',()=>{
 let bytes=0;const credits=source('assets/cars/ATTRIBUTION.txt'),env=source('assets/environment/ATTRIBUTION.txt');
 assert.match(credits,/CC0 1.0 Universal/);assert.match(credits,/3DAssets.dev/);assert.match(credits,/https:\/\/creativecommons.org\/publicdomain\/zero\/1.0\//);
 for(const name of Object.values(HD_files)){
  const b=fs.readFileSync(path.join(dist,'assets/cars',name));bytes+=b.length;assert.equal(b.subarray(0,4).toString(),'glTF');assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);const hash=createHash('sha256').update(b).digest('hex');assert.equal(hash,knownHashes[name],name+' original verified CC0 bytes changed');ok(credits.includes(name)&&credits.includes(hash),'missing model attribution '+name);
  const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());const accessors=j.accessors;
  const tris=j.meshes.flatMap(m=>m.primitives).reduce((sum,p)=>sum+accessors[p.indices??p.attributes.POSITION].count/3,0);
  ok(tris>8500&&tris<12000&&j.meshes.length<=20,'hero mesh triangle/primitive budget');
  ok(![...(j.buffers||[]),...(j.images||[])].some(r=>r.uri),'external resource in GLB');
  assert.equal((j.images||[]).length,0,'unexpected embedded image budget');assert.equal((j.nodes||[]).filter(n=>/^wheel-(front|rear)-(left|right)$/.test(n.name)).length,4,'four wheel pivots');
  assert.deepEqual(j.extensionsRequired,['KHR_mesh_quantization']);ok(j.animations.some(a=>a.name==='wheel-roll'),'missing wheel roll clip');
 }
 let texBytes=0;assert.match(env,/Poly Haven/);assert.match(env,/CC0 1.0/);for(const name of ['clean_asphalt.webp','rock_06.webp','coast_ground.webp']){const b=fs.readFileSync(path.join(dist,'assets/environment',name));texBytes+=b.length;assert.equal(b.subarray(0,4).toString(),'RIFF');assert.equal(b.subarray(8,12).toString(),'WEBP');assert.equal(b.readUInt32LE(4)+8,b.length);ok(b.length>=5000&&b.length<=350000,'texture size budget');ok(env.includes(name),'missing texture credit '+name);}
 assert.match(source('vendor/THREE-LICENSE.txt'),/MIT License/);ok(fs.existsSync(path.join(dist,'vendor/loaders/GLTFLoader.js'))&&fs.existsSync(path.join(dist,'vendor/utils/BufferGeometryUtils.js')),'local loader files');
 diagnostics.push('Release assets: '+bytes+' original CC0 car bytes (4 SHA256 matches), '+texBytes+' B local licensed environment files (3 valid WebP headers). No external resource URI.');
});
await test('Foliage RGBA: verified local CC0 atlas bytes, alpha channel and dimensions; same-texture asynchronous upload and safe fallback',async()=>{
 const T=await mod('vendor/three.module.js'),{World}=await mod('world.js'),credits=source('assets/environment/FOLIAGE-ATTRIBUTION.txt');
 const b=fs.readFileSync(path.join(dist,'assets/environment/foliage-atlas.webp'));
 assert.equal(b.length,406356);assert.equal(createHash('sha256').update(b).digest('hex'),'a5e933cebeb47e4c005898972cd034c3d5fe50d91d47cebac7bf8e5d934959c4');
 assert.match(credits,/CC0 1.0 Universal/);assert.match(credits,/polyhaven.com\/a\/pine_tree_01/);assert.match(credits,/polyhaven.com\/a\/grass_medium_01/);assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');assert.equal(b.readUInt32LE(4)+8,b.length);
 let dimensions=null,alpha=false;for(let pos=12;pos+8<=b.length;){const name=b.toString('ascii',pos,pos+4),n=b.readUInt32LE(pos+4),o=pos+8;ok(o+n<=b.length,'bad WebP chunk');
  if(name==='VP8X'){assert.ok(b[o]&16,'missing WebP alpha flag');dimensions=[1+b.readUIntLE(o+4,3),1+b.readUIntLE(o+7,3)];}
  if(name==='ALPH')alpha=true;pos=o+n+(n%2);
 }assert.deepEqual(dimensions,[1536,768]);ok(alpha,'missing actual WebP alpha subchunk');
 const originalLoader=T.ImageLoader.prototype.load,oldDoc=globalThis.document;const jobs=[];const worlds=[];
 function fixture(){if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;const scene=new T.Scene(),w=new World(scene,'low');worlds.push(w);const procedural={width:1536,height:768,procedural:true};w.foliageMap=new T.Texture(procedural);w.foliageMat.map=w.foliageMap;return {scene,w,procedural,texture:w.foliageMap,before:sceneStats(scene)};}
 try{
  T.ImageLoader.prototype.load=function(url,success,progress,fail){jobs.push({url,success,fail});return {};};
  const f=fixture();globalThis.document={};f.w._loadFoliagePhoto();assert.equal(jobs.length,1);assert.ok(jobs[0].url.endsWith('/assets/environment/foliage-atlas.webp'));assert.equal(f.texture.image,f.procedural);jobs[0].fail(new Error('synthetic 404'));assert.equal(f.texture.image,f.procedural);assert.equal(f.w._foliagePhotoAttached,false);f.w._loadFoliagePhoto();assert.equal(jobs.length,1,'duplicated request after failure in same world');
  const invalid=fixture();globalThis.document={};invalid.w._loadFoliagePhoto();jobs.at(-1).success({naturalWidth:64,naturalHeight:64});assert.equal(invalid.texture.image,invalid.procedural,'bad atlas dimensions displaced fallback');
  const good=fixture();globalThis.document={};good.w._loadFoliagePhoto();const realImage={naturalWidth:1536,naturalHeight:768};jobs.at(-1).success(realImage);assert.equal(good.w.foliageMap,good.texture);assert.equal(good.w.foliageMat.map,good.texture);assert.equal(good.texture.image,realImage);assert.equal(good.w._foliagePhotoAttached,true);assert.equal(sceneStats(good.scene).triangles,good.before.triangles,'atlas changed geometry budget');
  const late=fixture();globalThis.document={};late.w._loadFoliagePhoto();late.w.dispose();jobs.at(-1).success(realImage);assert.equal(late.texture.image,late.procedural,'late response resurrected disposed atlas');
 }finally{T.ImageLoader.prototype.load=originalLoader;if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;for(const w of worlds)if(!w._disposed)w.dispose();}
 diagnostics.push('Foliage: exact CC0 derivative hash, alpha-bearing 1536x768 WebP (406,356 B), one same-identity texture upgrade; bad size, 404 and late-disposal are safe. Actual pixel alpha decoded separately via Pillow.');
});
await test('Asphalt normal atlas: licensed local original derivative, noncolor tangent normals only on High, async failure fallback and cache',async()=>{
 const T=await mod('vendor/three.module.js'),{World}=await mod('world.js');const b=fs.readFileSync(path.join(dist,'assets/environment/asphalt-normal-atlas.webp')),credits=source('assets/environment/ASPHALT-NORMAL-ATTRIBUTION.txt');
 assert.equal(b.length,35540);assert.equal(createHash('sha256').update(b).digest('hex'),'01a561ce221df2ae074d85395678a67a23ee46263d401f619edaa411dae91a0e');assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');assert.equal(b.readUInt32LE(4)+8,b.length);assert.match(credits,/CC0/);assert.match(credits,/polyhaven.com\/a\/clean_asphalt/);
 const oldDoc=globalThis.document,oldLoad=T.TextureLoader.prototype.load,jobs=[],worlds=[];
 const fixture=()=>{if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;const w=new World(new T.Scene(),'low');worlds.push(w);w.roadMap=new T.Texture({width:512,height:1024});return w;};
 try{T.TextureLoader.prototype.load=function(url,success,progress,fail){const map=new T.Texture();jobs.push({url,success,fail,map});return map;};
  const w=fixture();globalThis.document={};w._loadRoadNormal();assert.equal(jobs.length,0,'performance requested normal asset');assert.equal(w.roadMat.normalMap,null);w.setQuality('high');let normals=jobs.filter(j=>j.url.endsWith('/asphalt-normal-atlas.webp'));assert.equal(normals.length,1);assert.equal(w.roadMatHigh.normalMap,null,'normal material changed before download');const job=normals[0];job.map.image={naturalWidth:512,naturalHeight:1024};job.success(job.map);assert.equal(w.roadMatHigh.normalMap,job.map);assert.equal(job.map.colorSpace,T.NoColorSpace);assert.equal(w.roadMatHigh.normalMapType,T.TangentSpaceNormalMap);ok(w.roadMatHigh.normalScale.x>.4&&w.roadMatHigh.normalScale.x<1,'normal perturbation disproportionate');
  w.setQuality('low');assert.equal(w.roadMat,w.roadMatLow);assert.equal(w.roadMat.normalMap,null,'low still sampled high normal');w.setQuality('high');assert.equal(jobs.filter(j=>j.url.endsWith('/asphalt-normal-atlas.webp')).length,1,'cached normal fetched again');assert.equal(w.roadMat.normalMap,job.map);
  const f=fixture();globalThis.document={};f.setQuality('high');const bad=jobs.filter(j=>j.url.endsWith('/asphalt-normal-atlas.webp')).at(-1);bad.fail(new Error('synthetic 404'));assert.equal(f.roadMatHigh.normalMap,null);assert.equal(f._roadNormalAttached,false);f.setQuality('low');assert.equal(f.roadMat.normalMap,null,'failure affected low');
 }finally{T.TextureLoader.prototype.load=oldLoad;if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;for(const w of worlds)if(!w._disposed)w.dispose();}
 diagnostics.push('New high-only asphalt normal: verified CC0 hash, 35,540 B, non-color tangent normal sampling only in High; low no request, 404 keeps fallback; map reused.');
});
await test('Masonry: licensed 512px photo, selected 2m UV faces, high-only shader, bounded requests and disposal',async()=>{
 const T=await mod('vendor/three.module.js'),{World}=await mod('world.js'),{roadX}=await mod('road.js'),b=fs.readFileSync(path.join(dist,'assets/environment/stone_wall_512.webp')),credits=source('assets/environment/MASONRY-ATTRIBUTION.txt');
 assert.equal(b.length,51276);const hash=createHash('sha256').update(b).digest('hex');assert.equal(hash,'dba9095a14fe0a92c01c3ccb94c46ed405e8ab3be0628941005a5d0e4177b71c');
 assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');assert.equal(b.readUInt32LE(4)+8,b.length);assert.match(credits,/CC0 1.0 Universal/);assert.match(credits,/polyhaven.com\/a\/stone_wall/);ok(credits.includes(hash),'missing exact derivative attribution');
 let dims;for(let pos=12;pos+8<=b.length;){const name=b.toString('ascii',pos,pos+4),n=b.readUInt32LE(pos+4),o=pos+8;ok(o+n<=b.length,'bad WebP chunk');if(name==='VP8 '&&n>=10){assert.deepEqual([...b.subarray(o+3,o+6)],[157,1,42]);dims=[b.readUInt16LE(o+6)&16383,b.readUInt16LE(o+8)&16383];}if(name==='VP8X')dims=[1+b.readUIntLE(o+4,3),1+b.readUIntLE(o+7,3)];pos=o+n+(n%2);}assert.deepEqual(dims,[512,512]);
 const oldDoc=globalThis.document,oldLoad=T.TextureLoader.prototype.load,jobs=[],worlds=[];let tagged=0,untagged=0,offshoreTagged=0,offshoreFaces=0,orchardTagged=0,forecourtTagged=0;const surfaceTags=new Set(),forecourts=new WeakSet();
 const fixture=()=>{if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;const scene=new T.Scene(),w=new World(scene,'low');worlds.push(w);return {w,scene};};
 const stoneJobs=()=>jobs.filter(j=>j.url.endsWith('/stone_wall_512.webp'));
 try{T.TextureLoader.prototype.load=function(url,success,progress,fail){const map=new T.Texture();let disposed=0;map.addEventListener('dispose',()=>disposed++);jobs.push({url,success,fail,map,get disposed(){return disposed}});return map;};
  const {w,scene}=fixture();globalThis.document={};w._loadMasonryPhoto();assert.equal(stoneJobs().length,0,'low fetched masonry');w.update(0);ok([...w.tiles.values()].every(t=>t.group.children.every(m=>m.material!==w.propMatHigh&&!m.geometry.attributes.coastStoneUv)),'low allocated masonry attribute/material');
  w.setQuality('high');assert.equal(stoneJobs().length,1);assert.equal(w._masonryAttached,false);const j=stoneJobs()[0];j.map.image={naturalWidth:512,naturalHeight:512};j.success(j.map);assert.equal(w._masonryUniforms.uMasonryMap.value,j.map);assert.equal(j.map.colorSpace,T.SRGBColorSpace);assert.equal(j.map.wrapS,T.RepeatWrapping);assert.equal(w._masonryAttached,true);
  for(let k=0;k<23;k++){w.update(-192*k,1/60,.57);for(const t of w.tiles.values())for(const mesh of t.group.children){const a=mesh.geometry.attributes.coastStoneUv;if(mesh.material!==w.propMatHigh){ok(!a,'masonry UV on unrelated material');continue;}const q=mesh.geometry.attributes.position;assert.equal(a.count,q.count);assert.equal(a.itemSize,3);
   const r=t.hamletTerraces,f=t.hamletForecourt,inRange=(i,r)=>!!r&&i>=r.first&&i<r.first+r.vertexCount;
   const fixedForecourt=!!f&&!forecourts.has(mesh.geometry);let wallMaskCount=0,forecourtMaskCount=0;
   if(t.id===-3){ok(r&&f,'missing exact tile -3 wall or forecourt ranges');assert.equal(f.triangles,2864);assert.equal(f.added,1894);assert.equal(f.count,8592);assert.equal(f.vertexCount,8592);assert.equal(f.lift,.032);ok(Math.abs(f.area-547.2134531447273)<1e-6,'forecourt area metadata');ok(f.border&&f.courses,'missing verified paving layout');ok(Number.isInteger(f.first)&&f.first>=0&&f.first+f.vertexCount<=a.count&&f.first+f.vertexCount<=r.first,'forecourt range overlaps orchard or leaves prop buffer');}else ok(!r&&!f,'wall or forecourt range escaped tile -3');
   for(let i=0;i<a.count;i++){const mask=a.getZ(i);if(inRange(i,f))assert.equal(mask,7,'forecourt range must use relief tag 7');ok(Number.isInteger(mask)&&mask>=0&&mask<=7,'unknown prop surface tag');surfaceTags.add(mask);if(mask===1){tagged++;const u=a.getX(i)*2,v=a.getY(i)*2,x=q.getX(i),y=q.getY(i),z=q.getZ(i);ok((Math.abs(u-x)<.002&&Math.abs(v-y)<.002)||(Math.abs(u-z)<.002&&Math.abs(v-y)<.002)||(Math.abs(u-x)<.002&&Math.abs(v-z)<.002),'masonry world UV scale wrong');}else if(mask===7){if(t.id===-3&&inRange(i,f)){forecourtTagged++;forecourtMaskCount++;const x=q.getX(i),y=q.getY(i),z=q.getZ(i);ok(Math.abs(a.getX(i)*2-x)<.002&&Math.abs(a.getY(i)*2-z)<.002,'forecourt masonry world UV scale wrong');if(fixedForecourt){const off=x-roadX(z);ok(off>=11.16&&off<=21.65&&z>=-520-.001&&z<=-440+.001,'forecourt escaped fixed footprint');ok(Math.abs(y-w.planarSurfaceHeight(x,z)-.032)<.001,'forecourt no longer conforms to streamed terrain');}}else{orchardTagged++;wallMaskCount++;ok(t.id===-3&&r&&i>=r.first&&i<r.first+r.vertexCount,'tag 7 escaped existing orchard wall or exact forecourt');ok(Math.abs(a.getX(i)*2-q.getZ(i))<.002&&Math.abs(a.getY(i)*2-q.getY(i))<.002,'orchard masonry world UV scale wrong');}}else if(mask===2){offshoreTagged++;const x=q.getX(i),y=q.getY(i),z=q.getZ(i);ok(x-roadX(z)<-8.25,'rock material inside road or inland');finite(a.getX(i),'offshore rock arc-length U');finite(a.getY(i),'offshore rock strata V'); /* V129 arc-length seam geometry is independently tested in qa-v129-sea-landmark-shapes.mjs. */}else if(mask===0){untagged++;assert.equal(a.getX(i),0);assert.equal(a.getY(i),0);}else{finite(a.getX(i),'prop UV x');finite(a.getY(i),'prop UV y');}}
   if(r)assert.equal(wallMaskCount,2020,'existing orchard relief count');if(f)assert.equal(forecourtMaskCount,f.vertexCount,'exact forecourt relief count');
   const idx=mesh.geometry.index;let pavingLinks=0,pavingArea=0;for(let i=0;i<idx.count;i+=3){const n=+(a.getZ(idx.getX(i))===2)+ +(a.getZ(idx.getX(i+1))===2)+ +(a.getZ(idx.getX(i+2))===2);if(n){assert.equal(n,3,'offshore rock tag interpolates into unrelated material');offshoreFaces++;}const h=+(a.getZ(idx.getX(i))===7)+ +(a.getZ(idx.getX(i+1))===7)+ +(a.getZ(idx.getX(i+2))===7);if(h){assert.equal(h,3,'orchard tag interpolates into unrelated material');const ids=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)],p=ids.filter(j=>inRange(j,f)).length;if(p){assert.equal(p,3,'forecourt triangle crosses material range');if(fixedForecourt){assert.deepEqual(ids,[f.first+pavingLinks,f.first+pavingLinks+1,f.first+pavingLinks+2],'forecourt direct Batch triangle order');const [a,b,c]=ids.map(j=>[q.getX(j),q.getY(j),q.getZ(j)]),area2=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);ok(area2<0,'forecourt degenerate or reversed triangle');pavingArea-=area2*.5;const [x,y,z]=a.map((v,j)=>(v+b[j]+c[j])/3);ok(Math.abs(y-w.planarSurfaceHeight(x,z)-.032)<.001,'forecourt triangle lift mismatch');}pavingLinks+=3;}else ok(ids.every(j=>inRange(j,r)),'tag 7 triangle escaped existing orchard wall');}}
   if(f){assert.equal(pavingLinks,8592,'exact integrated forecourt index count');if(fixedForecourt){ok(Math.abs(pavingArea-547.2134531447273)<.001,'forecourt Float32 footprint area changed');forecourts.add(mesh.geometry);}}
  }}
  ok(tagged>0&&untagged>tagged,'masonry should affect only selected prop faces');assert.deepEqual([...surfaceTags].sort(),[0,1,2,3,4,5,6,7],'missing material tags');ok(orchardTagged>0,'missing existing orchard wall material');ok(forecourtTagged>0,'missing actual forecourt material');ok(offshoreTagged>100&&offshoreFaces>100,'missing actual offshore rock material geometry');ok(w._masonryUniforms.uMasonryMix.value>.5);const sample={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'};w.propMatHigh.onBeforeCompile(sample);assert.match(sample.vertexShader,/coastStoneUv/);assert.match(sample.fragmentShader,/texture2D\(uMasonryMap/);assert.equal(sample.uniforms.uMasonryMap,w._masonryUniforms.uMasonryMap);
  w.setQuality('low');ok([...w.tiles.values()].every(t=>t.group.children.every(m=>m.material!==w.propMatHigh)),'old high material still sampled after switch');w.update(0);ok([...w.tiles.values()].every(t=>t.group.children.every(m=>!m.geometry.attributes.coastStoneUv)),'low rebuild retained UV buffers');w.setQuality('high');assert.equal(stoneJobs().length,1,'masonry re-requested');w.dispose();assert.equal(j.disposed,1);assert.equal(w._masonryUniforms.uMasonryMap.value,null);assert.equal(scene.children.length,0);
  for(const scenario of ['fail','wrong','late']){const {w:f}=fixture();globalThis.document={};f.setQuality('high');const j=stoneJobs().at(-1);if(scenario==='fail')j.fail(new Error('synthetic 404'));else if(scenario==='wrong'){j.map.image={naturalWidth:64,naturalHeight:64};j.success(j.map);}else{f.dispose();j.map.image={naturalWidth:512,naturalHeight:512};j.success(j.map);}assert.equal(f._masonryAttached,false);assert.equal(f._masonryUniforms.uMasonryMap.value,null);assert.equal(j.disposed,1);}
 }finally{T.TextureLoader.prototype.load=oldLoad;if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;for(const w of worlds)if(!w._disposed)w.dispose();}
 diagnostics.push('Masonry: licensed 51,276 B 512² WebP hash, '+tagged+' sampled masked 2m-world UV vertices on selected faces, '+offshoreTagged+' offshore rock vertices / '+offshoreFaces+' whole rock triangles with exact strata UV, high-only shared material, no low request/attribute; wrong size, 404 and late disposal safe.');
});
await test('Render resolution policy: 1080p/720p aspect-fit both orientations, unchanged fixed target under adaptive/quality switches, safe device caps',async()=>{
 const {renderPixelRatio}=await mod('render-resolution.js');
 for(const [w,h] of [[1920,1080],[2560,1600],[1280,720],[720,1280],[932,430],[430,932],[393,852],[3440,1440]]){
  for(const mode of ['1080','720']){
   const L=mode==='1080'?1920:1280,S=mode==='1080'?1080:720,mw=w>=h?L:S,mh=w>=h?S:L;
   const expect=Math.max(.35,Math.min(3,Math.min(mw/w,mh/h)));const r=renderPixelRatio({width:w,height:h,mode,quality:'high',mobile:false,devicePixelRatio:1,adaptiveScale:1});
   ok(Math.abs(expect-r)<1e-10,'wrong aspect-fit '+w+'×'+h+' '+mode);
   const degraded=renderPixelRatio({width:w,height:h,mode,quality:'low',mobile:true,devicePixelRatio:3,adaptiveScale:.48});assert.equal(r,degraded,'fixed resolution changed under adaptive policy');
   const bw=Math.floor(w*r),bh=Math.floor(h*r);ok(bw<=mw+1&&bh<=mh+1,'nominal target overflow');ok(Math.abs(bw/bh-w/h)<.005,'aspect was stretched');
   if(expect>.35&&expect<3)ok(Math.abs(mw-bw)<=1||Math.abs(mh-bh)<=1,'fit failed to reach target edge');
  }
 }
 const a=renderPixelRatio({width:932,height:430,mode:'auto',quality:'low',mobile:true,devicePixelRatio:3,adaptiveScale:1});assert.equal(a,.9);
 ok(renderPixelRatio({width:932,height:430,mode:'auto',quality:'low',mobile:true,devicePixelRatio:3,adaptiveScale:.5})<a,'adaptive failure to lower resolution');
 assert.equal(renderPixelRatio({width:0,height:430,mode:'1080'}),1);assert.equal(renderPixelRatio({width:NaN,height:430,mode:'720'}),1);ok(renderPixelRatio({width:100,height:100,mode:'1080'})<=3);
 diagnostics.push('Resolution: eight viewport shapes × two fixed target sizes, both orientations and quality/adaptive pressure; exact aspect fit within safe density cap, no stretched framebuffer.');
});
await test('CameraRig: bounded speed-FOV, level reduced-motion, coherent chase frame at 30/60/120 Hz, mode/cut/teleport recovery',async()=>{
 const T=await mod('vendor/three.module.js'),{CameraRig}=await mod('camera-rig.js'),{roadX,roadSlope,roadY,roadGrade}=await mod('road.js');
 const state=t=>{const z=-12*t-1.5*t*t,speed=12+3*t,lateralSpeed=2.1*Math.cos(t*.6);return Object.freeze({x:roadX(z)+3.5*Math.sin(t*.6),z,speed,lateralSpeed,heading:Math.atan(roadSlope(z))-Math.atan2(lateralSpeed,speed),steer:.5*Math.cos(t*.6),shake:0});};
 let maxPos=0,maxAngle=0,maxFov=0,maxX=0;
 for(const aspect of [2.16,.46])for(const mode of ['chase','cockpit']){
  const out=[];for(const hz of [30,60,120]){
    const rig=new CameraRig(),cam=new T.PerspectiveCamera(57,aspect,.07,3800);
    for(let i=0;i<=hz*10;i++){const p=state(i/hz);ok(rig.update(cam,p,{dt:1/hz,mode,chaseStyle:'wide',carHeight:1.27,aspect}),'camera update');cam.updateMatrixWorld(true);ok(cam.position.toArray().every(Number.isFinite)&&cam.quaternion.toArray().every(Number.isFinite)&&cam.fov>=50&&cam.fov<=79,'camera finite FOV bounds');
     if(mode==='chase'){const c=new T.Vector3(p.x,roadY(p.z)+.64,p.z).project(cam);ok(Math.abs(c.x)<.72&&c.y>-.9&&c.y<.35,'car drifted offscreen');maxX=Math.max(maxX,Math.abs(c.x));ok(cam.position.y-roadY(cam.position.z)>2.5&&cam.position.y-roadY(cam.position.z)<5,'chase road clearance');}else ok(cam.position.y-roadY(cam.position.z)>=.85&&cam.position.y-roadY(cam.position.z)<=1.8,'cockpit road clearance');
    }
    out.push({p:cam.position.clone(),q:cam.quaternion.clone(),f:cam.fov});
  }
  maxPos=Math.max(maxPos,out[0].p.distanceTo(out[2].p));maxAngle=Math.max(maxAngle,out[0].q.angleTo(out[2].q));maxFov=Math.max(maxFov,Math.abs(out[0].f-out[2].f));ok(maxPos<.15&&maxAngle<.02&&maxFov<.5,'camera behavior changed based on render FPS');
 }
 const rig=new CameraRig(),c=new T.PerspectiveCamera(57,2.16,.07,3800),p={x:5.25,z:0,heading:.3,speed:0,steer:.6,lateralSpeed:0,shake:0};
 const option={dt:1/60,mode:'chase',chaseStyle:'wide',aspect:2.16,carHeight:1.27,first:true};
 rig.update(c,p,option);const f0=c.fov,d0=c.position.distanceTo(new T.Vector3(p.x,0,p.z));p.speed=50/3.6;rig.update(c,p,option);const f50=c.fov;ok(Math.abs(f50-f0)<=.3,'ordinary road speed falsely widened FOV');p.speed=100/3.6;rig.update(c,p,option);const f100=c.fov;ok(f100-f0>=-.2&&f100-f0<2,'100 km/h FOV exaggerated');p.speed=300/3.6;rig.update(c,p,option);const f300=c.fov,d300=c.position.distanceTo(new T.Vector3(p.x,0,p.z));ok(f300-f0>4.5&&f300-f0<9&&d300-d0>.2&&d300-d0<=1,'high speed lens/dolly exceeds realistic tuning');diagnostics.push('Stationary/50/100/300 km/h chase FOV: '+[f0,f50,f100,f300].map(x=>x.toFixed(2)).join('/')+'°; high speed dolly '+(d300-d0).toFixed(2)+' m.');
 const quiet={...option,reducedMotion:true};p.speed=0;p.shake=0;rig.update(c,p,quiet);const f=c.fov,q=c.quaternion.clone(),pos=c.position.clone();p.speed=73;p.shake=1;p.steer=-1;rig.update(c,p,{...quiet,first:false});ok(Math.abs(c.fov-f)<.04&&c.position.distanceTo(pos)<1e-6&&c.quaternion.angleTo(q)<1e-6,'reduced motion ignored');
 const before=c.position.clone();assert.equal(rig.update(c,p,{mode:'garage',dt:.016}),false);assert.ok(c.position.equals(before),'garage rig changed showroom pose');
 p.x=roadX(-80000);p.z=-80000;ok(rig.update(c,p,{...option,first:false}));ok(Math.hypot(c.position.x-p.x,c.position.z-p.z)<11,'teleport left old camera behind');ok(rig.update(c,p,{...option,first:false,mode:'cockpit'}));ok(Math.hypot(c.position.x-p.x,c.position.z-p.z)<1,'cockpit switch left old chase pose');assert.equal(rig.update(c,{...p,x:NaN},option),false,'nonfinite pose accepted');
 for(const kmh of [50,100]){
  const vr=new CameraRig(),cam=new T.PerspectiveCamera(57,1.6,.07,3800),v=kmh/3.6,k={x:0,z:0,speed:v,heading:0,steer:0,lateralSpeed:0,shake:0};vr.update(cam,k,{mode:'chase',chaseStyle:'wide',dt:1/60,first:true});const initialZ=cam.position.z;for(let j=1;j<=600;j++){k.z=-v*j/60;vr.update(cam,k,{mode:'chase',chaseStyle:'wide',dt:1/60});}ok(Math.abs((initialZ-cam.position.z)-v*10)<.025,'camera faked forward speed');
 }
 let minClearance=Infinity,maxClearance=-Infinity,cover=0;
 for(const start of [-100000,-50000,-1000,-380,0,380,1000,50000,100000])for(const aspect of [2.16,.46])for(const mode of ['chase','cockpit'])for(const reducedMotion of [false,true]){
  const carHeight=mode==='cockpit'?1.27:1.52,cam=new T.PerspectiveCamera(57,aspect,.07,3800),r=new CameraRig();
  for(let k=0;k<20;k++){const z=start-k*8,p={x:roadX(z)+3.5,z,heading:Math.atan(roadSlope(z)),speed:100/3.6,steer:.4,lateralSpeed:.5,shake:0};r.update(cam,p,{mode,chaseStyle:'wide',aspect,dt:1/60,carHeight,reducedMotion,first:k===0});cam.updateMatrixWorld(true);const gap=cam.position.y-roadY(cam.position.z);minClearance=Math.min(minClearance,gap);maxClearance=Math.max(maxClearance,gap);ok(gap>(mode==='cockpit'?.9:2.5)&&gap<(mode==='cockpit'?1.65:5),'hill camera intersected/hovered');if(mode==='chase'){const c=new T.Vector3(p.x,roadY(z)+carHeight*.5,z).project(cam);ok(Math.abs(c.x)<.8&&c.y>-.95&&c.y<.45,'hill chase car cropped '+start);}else{const f=cam.getWorldDirection(new T.Vector3()),zAhead=cam.position.z+34*f.z,targetY=roadY(zAhead);ok(Math.abs((cam.position.y+34*f.y)-targetY-gap)<.18,'cockpit looks excessively through/above graded roadway');}cover++;}
 }
 diagnostics.push('Elevation camera: '+cover+' crest/grade/long jump frames, min/max road-relative eye clearance '+minClearance.toFixed(3)+'/'+maxClearance.toFixed(3)+' m; reduced motion retains terrain alignment.');
 diagnostics.push('CameraRig cross-FPS final deltas: '+maxPos.toFixed(4)+' m / '+maxAngle.toFixed(5)+' rad / '+maxFov.toFixed(3)+'° FOV; max chase projected |x|='+maxX.toFixed(3)+'. Reduced motion and teleport cuts passed.');
});
await test('High reflection HDR: local source hash/CC0, real HDRLoader parse and no fetch on performance or compatibility adapter',async()=>{
 const T=await mod('vendor/three.module.js'),{HDRLoader}=await mod('vendor/loaders/HDRLoader.js'),{ReflectionEnvironment}=await mod('lighting-real.js');
 const b=fs.readFileSync(path.join(dist,'assets/environment/kloppenheim_05_puresky.hdr')),credits=source('assets/environment/SKY-ATTRIBUTION.txt');
 assert.equal(createHash('sha256').update(b).digest('hex'),'9da5a7f9c799fa6e41cac8fbc4fb7aa2d4556e2f00ce9943abe0fd83b6d4caf5');
 assert.match(credits,/CC0 1.0 Universal/);assert.match(credits,/polyhaven.com\/a\/kloppenheim_05_puresky/);ok(b.length<1500000,'HDR download budget');
 const parsed=new HDRLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));assert.equal(parsed.width,1024);assert.equal(parsed.height,512);assert.equal(parsed.data.length,1024*512*4);
 let peak=0;for(let i=0;i<parsed.data.length;i+=197){const v=parsed.type===T.HalfFloatType?T.DataUtils.fromHalfFloat(parsed.data[i]):parsed.data[i];finite(v,'HDR sample');peak=Math.max(peak,v);}ok(peak>1,'not an HDR intensity range');
 const scene=new T.Scene(),base=new T.Texture();scene.environment=base;const holder=new ReflectionEnvironment({},scene);holder.setHigh(false);assert.equal(scene.environment,base);holder.setHigh(true);assert.equal(holder.pending,null,'non-WebGL or compatibility requested reflection asset');assert.equal(scene.environment,base);holder.dispose();assert.equal(scene.environment,base);
 diagnostics.push('High reflection: verified CC0 '+b.length+' byte 1K HDR, parsed all '+parsed.data.length+' channels, sampled peak intensity '+peak.toFixed(1)+'. Performance/compat keep base map, real GPU PMREM deferred to browser check.');
});
await test('Analytic road tangent matches sampled derivative over 200km and chunk boundaries',async()=>{
 const T=await mod('vendor/three.module.js'),{roadX,roadY,roadSlope,roadGrade,roadMetric,roadPitch,roadRoll}=await mod('road.js');let maxGrade=0,maxHeight=0,normalError=0,derivative=0;
 for(let i=0;i<=2050;i++){const z=100000-i*99.17,h=.05,y=roadY(z),g=roadGrade(z);finite(y,'height');finite(roadX(z),'road x');const delta=(roadX(z+h)-roadX(z-h))/(2*h),dy=(roadY(z+h)-roadY(z-h))/(2*h);ok(Math.abs(delta-roadSlope(z))<.005,'tangent at '+z);derivative=Math.max(derivative,Math.abs(dy-g));ok(Math.abs(dy-g)<1e-8,'grade derivative');ok(y>=0&&y<=19&&Math.abs(g)<=.04375,'implausible terrain elevation');assert.equal(roadMetric(z),Math.hypot(1,roadSlope(z),g));maxGrade=Math.max(maxGrade,Math.abs(g));maxHeight=Math.max(maxHeight,y);
  for(const heading of [Math.atan(roadSlope(z)),0,.6,-1.1,Math.PI]){const n=new T.Vector3(0,1,-g).normalize(),q=new T.Quaternion().setFromEuler(new T.Euler(roadPitch(z,heading),heading,roadRoll(z,heading),'YXZ')),up=new T.Vector3(0,1,0).applyQuaternion(q),fwd=new T.Vector3(0,0,-1).applyQuaternion(q);const err=Math.max(up.distanceTo(n),Math.abs(n.dot(fwd)));normalError=Math.max(normalError,err);ok(err<1e-10,'road pose not tangent');}
 }
 ok(maxGrade>.03&&maxHeight>15,'road still effectively flat');diagnostics.push('Analytic V7 road: sampled grade up to '+(maxGrade*100).toFixed(3)+'%, height '+maxHeight.toFixed(3)+'m, derivative error '+derivative+', orientation error '+normalError+'.');
});
await test('Speed curve: advertised top speeds attained, natural coast and safe braking for all five cars',async()=>{
 const {CAR_TYPES}=await mod('cars.js'),{stepSpeed}=await mod('driving.js'),limits=[];
 for(const car of CAR_TYPES){const vmax=car.maxSpeed/3.6;let v=0,sec=1/60;
  for(let j=0;j<21600;j++){const last=v;v=stepSpeed(car,v,1,0,sec);ok(v>=last-1e-9&&v<=vmax+1e-9,'full-throttle speed range');}
  ok(v>=vmax*.99,car.id+' attainable top speed '+Math.round(v*3.6)+' vs '+car.maxSpeed);limits.push(Math.round(v*3.6));const top=v;let coast=top,brake=top;
  for(let j=0;j<60;j++){coast=stepSpeed(car,coast,0,0,sec);brake=stepSpeed(car,brake,0,1,sec);}
  ok(brake<coast&&coast<top,'coasting and brake deceleration');for(let j=0;j<600;j++)brake=stepSpeed(car,brake,0,1,sec);assert.equal(brake,0,'braking cannot reverse');assert.equal(stepSpeed(car,0,0,0,sec),0);
 }
 diagnostics.push('Verified full-throttle tops, no traffic: '+limits.join('/')+' km/h after 360 simulated seconds (matches garage).');
});
await test('SI speed and distance calibration at 50/100 km/h, real curved/steered displacement, stable 0–100 and brake-stop across fixed rates',async()=>{
 const {CAR_TYPES}=await mod('cars.js'),{stepSpeed,stepSteering,gearForSpeed,syncRoadPose}=await mod('driving.js'),{roadX,roadSlope,roadY,roadGrade}=await mod('road.js');
 const create=(speed=0,z=0)=>syncRoadPose({x:roadX(z),z,offset:0,heading:Math.atan(roadSlope(z)),speed,steer:0,lateralSpeed:0,shake:0,distance:0});
 const row=[],desired=100/3.6;const exact={gt:[4.66,41.85],apex:[3.43,40.14],sedan:[6.73,44.71],suv:[9.08,47.40],porsche:[3.90,40.14]};
 const run=(car,hz)=>{const dt=1/hz;const speedFixture=create();let n=0;
  while(speedFixture.speed<desired&&n<hz*15){stepSteering(speedFixture,car,{steer:0,gas:1,brake:0,handbrake:0},dt,'assisted');n++;}
  const launch=n/hz;const stop=create(desired);let j=0,g=0;
  while(stop.speed>0&&j<hz*8){const old=stop.speed;const prev=stop.distance;stepSteering(stop,car,{steer:0,gas:1,brake:1},dt,'assisted');g=Math.max(g,(old-stop.speed)/(9.80665*dt));ok(stop.speed<=old+1e-9&&stop.distance>=prev,'brake did not override throttle');j++;}
  assert.equal(stop.speed,0,'brake never reached zero');ok(g<=1.01,'braking exceeded one g budget');return {launch,seconds:j/hz,stop:stop.distance};
 };
 for(const c of CAR_TYPES){
  const a=run(c,30),b=run(c,60),d=run(c,120);
  ok(Math.abs(b.launch-exact[c.id][0])<.15&&Math.abs(b.stop-exact[c.id][1])<.3,'class calibration drift/reset');
  ok(Math.abs(a.launch-d.launch)<.07&&Math.abs(a.stop-d.stop)<.1&&Math.abs(a.seconds-d.seconds)<.07,'class physics depends on timestep');
  assert.equal(gearForSpeed(c,0),'N');let last=0,all=new Set();for(let i=1;i<=100;i++){const g=gearForSpeed(c,c.maxSpeed/3.6*i/100);ok(typeof g==='number'&&g>=last&&g>=1&&g<=6,'nominal gear progression');last=g;all.add(g)}assert.equal(all.size,6);
  row.push(c.id+' '+b.launch.toFixed(2)+'s / '+b.stop.toFixed(2)+'m / '+b.seconds.toFixed(2)+'s');
 }
 const car=CAR_TYPES[0],travelRows=[];
 for(const kmh of [50,100])for(const hz of [30,60,120]){
  const v=kmh/3.6,dt=1/hz;let lo=0,hi=1;
  for(let i=0;i<45;i++){let mid=(lo+hi)/2;if(stepSpeed(car,v,mid,0,dt)>v)hi=mid;else lo=mid;}
  const pedal=(lo+hi)/2;
  for(const start of [0,-380,380])for(const [mode,duration,steer] of [['assisted',10,false],['assisted',10,true],['manual',1,false]]){
   const p=create(v,start);let actual=0,maxOff=0,vertical=0;
   for(let t=0;t<hz*duration;t++){
    const before={x:p.x,y:p.y,z:p.z,speed:p.speed};stepSteering(p,car,{gas:pedal,brake:0,steer:steer?.35*Math.sin(t/hz*2.3):0},dt,mode);const d=Math.hypot(p.x-before.x,p.y-before.y,p.z-before.z);vertical+=Math.abs(p.y-before.y);ok(Math.abs(p.y-roadY(p.z))<1e-10&&Math.abs(p.roadGrade-roadGrade(p.z))<1e-10,'sim height/grade disagreement');const intended=(before.speed+p.speed)*.5*dt;ok(Math.abs(d-intended)<.008,'steering added phantom speed: '+mode+' '+d+'/'+intended);actual+=d;maxOff=Math.max(maxOff,Math.abs(p.offset));
   }
   if(steer)ok(maxOff>.3&&maxOff<6.61,'steering test did not actually move laterally');
   ok(Math.abs(p.speed-v)<.008,'calculated steady speed drift');ok(Math.abs(p.distance-actual)<.002,'trip is not real world travel');ok(Math.abs(p.distance-v*duration)<.12,'distance not km/h-calibrated '+kmh+' '+mode+' '+p.distance);if(start!==0&&mode==='assisted'&&!steer)ok(vertical>.3,'up/downhill fixture did not traverse elevation');if(hz===60&&mode==='assisted'&&!steer&&start===0)travelRows.push(kmh+' km/h ×10s = '+p.distance.toFixed(3)+' m');
  }
 }
 diagnostics.push('SI speed distance: '+travelRows.join('; ')+'. 30/60/120 Hz class calibration (0–100 seconds / 100–0m / braking seconds): '+row.join('; ')+'. All use fictitious tuning, not manufacturers.');
});
await test('Manual steering drifts on bends while assisted follows road, lateral response and boundary braking',async()=>{
 const {CAR_TYPES}=await mod('cars.js'),{stepSteering}=await mod('driving.js'),{roadX,roadSlope}=await mod('road.js');const car=CAR_TYPES[0],dt=1/60;
 const base=z=>({x:roadX(z),z,speed:22,steer:0,heading:Math.atan(roadSlope(z)),offset:0,distance:0,lateralSpeed:0,shake:0});
 const a=base(-145),m=base(-145);const neutral={gas:.22,brake:0,steer:0};
 for(let i=0;i<300;i++){stepSteering(a,car,neutral,dt,'assisted');stepSteering(m,car,neutral,dt,'manual');for(const p of [a,m]){for(const k of ['x','z','speed','steer','heading','offset','distance','lateralSpeed','shake'])finite(p[k],k);ok(Math.abs(p.offset)<=6.63,'car penetrated road side');}}
 ok(Math.abs(a.offset)<.05,'assisted did not follow bend');ok(Math.abs(m.offset)>2.0,'manual is still locked to road');ok(m.shake>0&&m.speed<a.speed-2,'shoulder should reduce speed/indicate contact');ok(m.distance>0&&a.distance>m.distance,'trip distance progression');
 for(const mode of ['manual','assisted']){
  const left=base(0),right=base(0),idle=base(0);
  for(let i=0;i<40;i++){stepSteering(left,car,{...neutral,steer:-1},dt,mode);stepSteering(right,car,{...neutral,steer:1},dt,mode);stepSteering(idle,car,neutral,dt,mode);}
  ok(left.offset<idle.offset-.4&&right.offset>idle.offset+.4,'left/right sign mismatch in '+mode);
 }
 diagnostics.push('Bend from z=-145 m, five seconds hands off: assisted '+a.offset.toFixed(2)+' m offset, manual '+m.offset.toFixed(2)+' m and shoulder slowing to '+(m.speed*3.6).toFixed(0)+' km/h.');
});
class Surface {constructor(){this.events=new Map;this.style={};this.dataset={};this.classList={toggle(){},add(){},remove(){}};}
 addEventListener(t,fn){const a=this.events.get(t)||[];a.push(fn);this.events.set(t,a);}
 removeEventListener(t,fn){const a=this.events.get(t)||[];this.events.set(t,a.filter(f=>f!==fn));}
 setAttribute(){}setPointerCapture(){}hasPointerCapture(){return false}releasePointerCapture(){}
 fire(type,values={}){const e={type,target:this,cancelable:true,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...values};for(const f of this.events.get(type)||[])f(e);return e;}
}
function inputRig(){let now=1;const win=new Surface,doc=new Surface,orientation=new Surface;win.screen={orientation};orientation.angle=0;win.performance={now:()=>now};win.setTimeout=setTimeout;win.clearTimeout=clearTimeout;win.isSecureContext=true;doc.defaultView=win;doc.nodeType=9;doc.hidden=false;const buttons=Object.fromEntries(['left','right','gas','brake','handbrake'].map(name=>{let b=new Surface;b.dataset.control=name;return [name,b]}));doc.querySelectorAll=()=>Object.values(buttons);return {win,doc,orientation,buttons,advance(n){now+=n}}}
await test('Keyboard, simultaneous two-finger input, pointer cancellation, pause and focus loss',async()=>{
 const {Controls}=await mod('controls.js');const {win,doc,buttons}=inputRig();const c=new Controls(doc);const zero={steer:0,gas:0,brake:0,handbrake:0};
 assert.deepEqual(c.sample(),zero);
 win.fire('keydown',{code:'KeyW'});win.fire('keydown',{code:'KeyD'});assert.equal(c.sample().gas,1);assert.equal(c.sample().steer,1);
 win.fire('keyup',{code:'KeyD'});assert.equal(c.sample().steer,0);win.fire('blur');assert.deepEqual(c.sample(),zero);
 buttons.left.fire('pointerdown',{pointerType:'touch',pointerId:7}); buttons.gas.fire('pointerdown',{pointerType:'touch',pointerId:8});assert.deepEqual(c.sample(),{steer:-1,gas:1,brake:0,handbrake:0});
 win.fire('pointercancel',{pointerId:7});assert.deepEqual(c.sample(),{steer:0,gas:1,brake:0,handbrake:0});buttons.gas.fire('lostpointercapture',{pointerId:8});assert.deepEqual(c.sample(),zero);
 buttons.brake.fire('pointerdown',{pointerType:'touch',pointerId:9});doc.hidden=true;doc.fire('visibilitychange');doc.hidden=false;assert.deepEqual(c.sample(),zero);
 c.setActive(false);win.fire('keydown',{code:'KeyW'});assert.deepEqual(c.sample(),zero);c.setActive(true);assert.deepEqual(c.sample(),zero);
 win.fire('keydown',{code:'Space'});assert.equal(c.sample().brake,1);assert.equal(c.sample().handbrake,0);
 c.setHandbrakeEnabled(true);assert.deepEqual(c.sample(),zero);win.fire('keydown',{code:'KeyW'});win.fire('keydown',{code:'KeyA'});win.fire('keydown',{code:'Space'});assert.deepEqual(c.sample(),{steer:-1,gas:1,brake:0,handbrake:1});win.fire('keyup',{code:'Space'});
 buttons.handbrake.fire('pointerdown',{pointerType:'touch',pointerId:10});assert.equal(c.sample().handbrake,1);win.fire('pointercancel',{pointerId:10});assert.equal(c.sample().handbrake,0);c.setHandbrakeEnabled(false);assert.deepEqual(c.sample(),zero);buttons.handbrake.fire('pointerdown',{pointerType:'touch',pointerId:11});assert.equal(c.sample().handbrake,0);c.dispose();});
await test('Tilt denial preserves touch, explicit permission and neutral calibration, stale reading expires',async()=>{
 const {Controls}=await mod('controls.js');const {win,doc,buttons,orientation,advance}=inputRig();const c=new Controls(doc);win.DeviceOrientationEvent={requestPermission:async()=>'denied'};assert.equal(await c.enableTilt(),false);buttons.right.fire('pointerdown',{pointerType:'touch',pointerId:1});assert.equal(c.sample().steer,1);c.clear();
 win.DeviceOrientationEvent.requestPermission=async()=>'granted';const received=c.enableTilt();await new Promise(r=>setImmediate(r));win.fire('deviceorientation',{alpha:0,beta:10,gamma:7});assert.equal(await received,true);assert.equal(c.sample().steer,0);
 advance(50);win.fire('deviceorientation',{alpha:0,beta:10,gamma:28});ok(c.sample().steer>.2,'portrait lean');orientation.angle=90;orientation.fire('change');assert.equal(c.sample().steer,0);
 advance(20);win.fire('deviceorientation',{alpha:0,beta:10,gamma:7});advance(80);win.fire('deviceorientation',{alpha:0,beta:33,gamma:7});ok(c.sample().steer>.2,'landscape lean');
 advance(1100);assert.equal(c.sample().steer,0);c.disableTilt();assert.equal(c.tiltEnabled,false);c.dispose();
});
function sceneStats(root){
 const geometry=new Set(),materials=new Set();let n=0,mesh=0,instances=0,draws=0,triangles=0;
 root.traverse(o=>{n++;const v=[...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray()];ok(v.every(Number.isFinite),'non-finite object '+o.name);
 if(!o.isMesh)return;mesh++;let g=o.geometry;const nInstances=o.isInstancedMesh?o.count:1;const nCalls=Array.isArray(o.material)?Math.max(1,g.groups.length):1;draws+=nCalls;instances+=nInstances;triangles+=((g.index?.count||g.attributes.position.count)/3)*nInstances;
 if(!geometry.has(g)){geometry.add(g);const p=g.attributes.position;ok(p?.count>0,'empty mesh '+o.name);for(const k of ['position','normal','color','uv']){const a=g.attributes[k];if(!a?.array)continue;let stride=Math.max(1,Math.floor(a.array.length/25000));for(let i=0;i<a.array.length;i+=stride){if(!Number.isFinite(a.array[i]))throw Error(k+'['+i+'] on '+o.name+' nonfinite');}}if(g.index){for(const i of g.index.array)if(!Number.isInteger(i)||i<0||i>=p.count)throw Error('index '+i+' out of '+p.count+' on '+o.name);}}
 for(const m of Array.isArray(o.material)?o.material:[o.material]){ok(m?.isMaterial,'material');materials.add(m);}
 if(o.isInstancedMesh){const a=o.instanceMatrix.array;ok(o.count<=a.length/16,'instances beyond buffer');for(let i=0;i<16*o.count;i++)if(!Number.isFinite(a[i]))throw Error('nonfinite instance matrix');}
 });return {nodes:n,mesh,instances,draws,triangles:Math.round(triangles),geometries:geometry.size,materials:materials.size};}
await test('Every garage model and cockpit has finite distinct 3D geometry at vehicle scale',async()=>{
 const T=await mod('vendor/three.module.js');const M=await mod('cars.js');ok(M.CAR_TYPES.length>=3,'garage has <3 options');const ids=new Set(),dims=[];
 for(const car of M.CAR_TYPES){ok(!ids.has(car.id),car.id+' duplicated');ids.add(car.id);finite(car.maxSpeed,'car.maxSpeed');
 let obj=M.createCar(car.id,car.color,{traffic:false});const s=sceneStats(obj);ok(s.triangles>160,'missing model detail for '+car.id);const box=new T.Box3().setFromObject(obj);const size=box.getSize(new T.Vector3());ok(size.x>1.1&&size.x<4&&size.z>2.8&&size.z<8&&size.y>.65&&size.y<4,'dimensions '+car.id+' '+size.toArray());ok(box.min.y>-.4&&box.min.y<.4,'ground height '+car.id+' '+box.min.y);
 const wheels=obj.userData.wheels;ok(wheels?.length>=4,'visible wheels '+car.id);M.updateCarVisual?.(obj,{speed:22,steer:.3,dt:1/60,brake:true});
 let traffic=M.createCar(car.id,car.color,{traffic:true});const t=sceneStats(traffic);if(M.createCockpit)sceneStats(M.createCockpit(car.id));dims.push([car.id,...size.toArray().map(f=>f.toFixed(1)),s.draws,t.draws]);}
 diagnostics.push('Models: id,width,height,length,draw groups (player/traffic): '+JSON.stringify(dims));ok(new Set(dims.map(a=>a.slice(1,4).join(','))).size>1,'same model box for all garage cars');});
await test('Real GLTFLoader: actual four models, asynchronous cancel/retry/cache, garage or high-detail gate, wheel animation and original visual restoration',async()=>{
 const T=await mod('vendor/three.module.js'),{CAR_TYPES,createCar}=await mod('cars.js'),api=await mod('realcars.js');
 const bodyResponses={};const scene=new T.Scene(), make=id=>{const car=createCar(id,CAR_TYPES.find(c=>c.id===id).color);scene.add(car);return car};
 const finds=(car)=>car.children.find(o=>o.name?.startsWith('coastline-detailed-'));
 const stable=(originals)=>originals.every(([o,v])=>o.visible===v);
 const verify=(car,id)=>{
   const d=finds(car);ok(d?.visible,'detail not mounted '+id);const stat=sceneStats(d);ok(stat.triangles>=8500&&stat.triangles<=20000&&stat.mesh<=32,'detail geometry budget');
   const box=new T.Box3().setFromObject(d,true),size=box.getSize(new T.Vector3());for(const [i,k] of ['width','height','length'].entries())ok(Math.abs(size.toArray()[i]-car.userData[k])<.06,'normalized '+id+' '+k+' '+size.toArray());
   ok(Math.abs(box.min.y)<.1,'ground height '+box.min.y);ok(Math.abs(Math.abs(d.rotation.y)-Math.PI)<.01,'source +Z orientation not normalized');
   const wheels=[];d.traverse(o=>{if(/^wheel-(front|rear)-(left|right)$/.test(o.name))wheels.push(o)});assert.equal(wheels.length,4);
   const paints=new Set(),glass=new Set(),tails=new Set();d.traverse(o=>{if(o.isMesh){const m=o.material;if(m.name==='paint')paints.add(m);if(m.name==='glass')glass.add(m);if(m.name==='accent'&&m.emissiveIntensity===.5)tails.add(m);}});
   ok(paints.size>0&&[...paints].every(m=>m.isMeshPhysicalMaterial&&m.clearcoat>.95&&m.roughness<.4&&!m.transparent),'high paint clearcoat');
   ok(glass.size>0&&[...glass].every(m=>m.isMeshPhysicalMaterial&&m.clearcoat>=.5&&m.transmission===0&&!m.transparent),'glazed high material must avoid costly transmission');
   ok(tails.size>0,'real hero needs brake lamps');
   const before=wheels.map(w=>w.quaternion.clone());api.updateDetailedCar(car,{speed:23,steer:.7,dt:.1,brake:true});ok([...tails].every(m=>m.emissiveIntensity>2),'brake lamps failed');api.updateDetailedCar(car,{speed:0,steer:.7,dt:0,brake:false});ok([...tails].every(m=>m.emissiveIntensity===.5),'brake release failed');
   ok(wheels.every((w,i)=>w.quaternion.angleTo(before[i])>.02&&w.quaternion.toArray().every(Number.isFinite)),'wheel animation finite and applied');
   const body=d.getObjectByName('coastline-body-suspension');ok(body?.children.length>0&&wheels.every(w=>w.parent!==body),'rig should have independent body and wheel anchors');
   const updateBody=(a,l,active)=>{for(let j=0;j<24;j++)api.updateDetailedCar(car,{speed:20,steer:.5,dt:1/60,acceleration:a,lateralAcceleration:l,suspensionActive:active});};
   updateBody(0,0,true);ok(Math.abs(body.rotation.x)<1e-6&&Math.abs(body.rotation.z)<1e-6,'steady speed gives false suspension motion');
   const anchors=wheels.map(w=>w.getWorldPosition(new T.Vector3()));updateBody(-8,5,true);ok(body.rotation.x>.006&&body.rotation.x<=.041&&body.rotation.z<-.006&&body.rotation.z>=-.051,'brake/turn lean not signed or bounded');
   bodyResponses[id]=[body.rotation.x,Math.abs(body.rotation.z)];ok(wheels.every((w,i)=>w.getWorldPosition(new T.Vector3()).distanceTo(anchors[i])<1e-6),'body suspension moved wheel anchor');
   updateBody(6,-5,true);ok(body.rotation.x<0&&body.rotation.z>0,'opposite acceleration/turn not recovered');updateBody(9,9,false);assert.equal(body.rotation.x,0,'disable should neutralize body');assert.equal(body.rotation.z,0);
   return stat.triangles;
 };
 let resolve0;downloadGates.set(HD_files.gt,new Promise(r=>resolve0=r));const gt=make('gt');const originals=gt.children.map(o=>[o,o.visible]);const pending=api.requestDetailedCar(gt,'gt',{quality:'high'});ok(stable(originals)&&!finds(gt),'procedural hidden before load');api.setDetailedCarVisible(gt,false);resolve0();downloadGates.delete(HD_files.gt);assert.equal(await pending,false,'canceled pending upgrade activated');
 ok(stable(originals)&&!finds(gt),'cancel damaged fallback');
 assert.equal(await api.requestDetailedCar(gt,'gt',{quality:'high'}),true);assert.equal(localFetchCounts.get(HD_files.gt),1,'same local asset downloaded twice');ok(originals.every(([o])=>!o.visible),'duplicate procedural vehicle');const counts=[verify(gt,'gt')];api.setDetailedCarVisible(gt,false);ok(stable(originals)&&!finds(gt).visible,'lower quality should restore originals');
 assert.equal(await api.requestDetailedCar(gt,'gt',{quality:'low'}),false);assert.equal(await api.requestDetailedCar(gt,'gt',{quality:'low',garage:true}),true);api.setDetailedCarVisible(gt,false);
 const failed=make('sedan'),failedOriginals=failed.children.map(o=>[o,o.visible]);failFile=HD_files.sedan;assert.equal(await api.requestDetailedCar(failed,'sedan',{quality:'high'}),false);ok(stable(failedOriginals)&&!finds(failed),'failed local model removed fallback');assert.equal(await api.requestDetailedCar(failed,'sedan',{quality:'high'}),true);counts.push(verify(failed,'sedan'));
 let release;downloadGates.set(HD_files.apex,new Promise(r=>release=r));const sports=make('apex');const late=api.requestDetailedCar(sports,'apex',{quality:'high'});scene.remove(sports);release();downloadGates.delete(HD_files.apex);assert.equal(await late,false,'detached car accepted stale load');scene.add(sports);assert.equal(await api.requestDetailedCar(sports,'apex',{quality:'high'}),true);counts.push(verify(sports,'apex'));
 const suv=make('suv');assert.equal(await api.requestDetailedCar(suv,'suv',{quality:'high'}),true);counts.push(verify(suv,'suv'));assert.ok(bodyResponses.suv[0]>bodyResponses.apex[0]*1.25&&bodyResponses.suv[1]>bodyResponses.apex[1]*1.25,'SUV suspension should feel softer than supercar');
 // A replaced car releases only the cloned mutable materials, never shared geometry.
 assert.equal(await api.requestDetailedCar(gt,'gt',{quality:'high'}),true);
 const previous=finds(gt),paint=new Set(),geos=new Set();let materialDisposals=0,geometryDisposals=0;
 previous.traverse(o=>{if(o.isMesh){if(o.material?.isMeshPhysicalMaterial||o.material?.name==='accent'&&o.material?.emissiveIntensity===.5)paint.add(o.material);geos.add(o.geometry)}});
 ok(paint.size>0,'no instance paint to dispose');for(const mat of paint)mat.addEventListener('dispose',()=>materialDisposals++);for(const g of geos)g.addEventListener('dispose',()=>geometryDisposals++);
 api.disposeDetailedCar(gt);assert.equal(previous.parent,null);ok(stable(originals),'dispose failed to restore procedural visibility');assert.equal(materialDisposals,paint.size,'instance PBR/light materials not disposed');assert.equal(geometryDisposals,0,'shared source geometry disposed unexpectedly');assert.equal(await api.requestDetailedCar(gt,'gt',{quality:'high'}),true);assert.equal(localFetchCounts.get(HD_files.gt),1);api.disposeDetailedCar(gt);
 diagnostics.push('Real car loader parsed all four originals in Node, normalized bounds/wheels and tested slow cancel, removed selection, simulated 404/retry, cache, quality restore and clone-only disposal: '+counts.join('/')+' actual triangles. Real body rig neutral/response/wheels preserved; SUV softer than sports.');
});
await test('Original cockpit GLBs: actual parser, local embedded texture, calibrated mount, useful gauge aperture and responsive projection',async()=>{
 const T=await mod('vendor/three.module.js'),{GLTFLoader}=await mod('vendor/loaders/GLTFLoader.js'),api=await mod('cockpit-loader.js'),inst=await mod('cockpit-instruments.js'),credits=source('assets/cockpit/ATTRIBUTION.txt');
 assert.match(credits,/original project-created geometry/i);assert.match(credits,/No commercial vehicle model/i);assert.match(credits,/Mirror surfaces are decorative/i);
 // Node has no WebGL or image decoder. Actual embedded PNG bytes are fetched
 // from their in-process Blob URL; validate the IHDR, then supply dimensions
 // to real GLTFLoader. Browser pixel decoding and GPU are separate evidence.
 globalThis.self=globalThis;globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(b.toString('ascii',12,16),'IHDR');const width=b.readUInt32BE(16),height=b.readUInt32BE(20);assert.deepEqual([width,height],[256,256]);embeddedBitmapHeaders++;return {width,height,close(){}};};
 const levels=['high','low'],sources=new Map();let total=0,clear=0,rays=0;const pStats=[];
 for(let idx=0;idx<levels.length;idx++){
  const level=levels[idx],name=cockpitNames[idx],b=fs.readFileSync(path.join(dist,'assets','cockpit',name)),hash=createHash('sha256').update(b).digest('hex');assert.equal(hash,['994fd001b807cb0468dd1ffc332f3249146ec910467b6d0f4a11a2a466091aad','8be6bcceb94b3807f69f626bd981a258b1bc34e10b5919ba37ac6fa722366db5'][idx],'final cockpit asset hash changed');ok(credits.includes(hash)&&credits.includes(name),'cockpit exact bytes missing verified provenance');ok(b.length<(level==='high'?1250000:850000),'cockpit bytes over budget');total+=b.length;
  const array=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),doc=api.validateEmbeddedCockpitGlb(array);assert.equal(doc.images.length,level==='high'?2:1);assert.ok(doc.images.every(img=>img.mimeType==='image/png'));ok(![...doc.images,...doc.buffers].some(r=>r.uri),'external cockpit dependency');
  const parsed=await new GLTFLoader().parseAsync(array,'');const {root,mount,pivot}=api.validateCockpitScene(parsed);sources.set(level,root);
  const stats=sceneStats(root);ok(stats.triangles>10000&&stats.triangles<(level==='high'?34000:23000)&&stats.draws<=(level==='high'?18:15),'cockpit topology budget');
  pStats.push(level+' '+b.length+' B / '+stats.triangles+' tris / '+stats.draws+' draws');
  const center=mount.getWorldPosition(new T.Vector3());ok(Math.abs(center.x)<.02&&Math.abs(center.y+.182)<.03&&Math.abs(center.z+.87)<.05,'invalid mount');
  for(const [w,h] of [[1920,1080],[932,430],[430,932],[390,844]]){const camera=new T.PerspectiveCamera(w<h?72:62,w/h,.07,3800);camera.updateMatrixWorld(true);for(const x of [-.145,.145])for(const y of [-.05,.05]){const p=mount.localToWorld(new T.Vector3(x,y,.058)).project(camera);ok(Math.abs(p.x)<.99&&p.y>-.88&&p.y<.3,'instrument cropped '+w+'×'+h+' '+p.toArray());}}
  for(const steer of [-1,-.5,0,.5,1]){inst.updateCockpitSteering(root,steer);assert.ok(Math.abs(pivot.rotation.z+steer*Math.PI*.58)<1e-8);root.updateMatrixWorld(true);
   // Core gauge/needle and central speed/gear LCD points intentionally inside
   // the recessed opening. Bezel edges can be hidden by physical hood/lip.
   for(const x of [-.12,-.08,-.04,0,.04,.08,.12])for(const y of [-.05,-.025,0,.025,.05]){const dest=mount.localToWorld(new T.Vector3(x,y,.058));const cast=new T.Raycaster(new T.Vector3(),dest.clone().normalize(),.07,dest.length()-.003);const hits=cast.intersectObject(root,true).filter(h=>h.object.material?.opacity>.65);rays++;if(!hits.length)clear++;else throw Error(level+' cockpit critical readout obstructed at '+x+','+y+' steer '+steer+' by '+hits[0].object.name);}
  }
 }
 assert.equal(embeddedBitmapHeaders,3);ok(sceneStats(sources.get('low')).triangles<sceneStats(sources.get('high')).triangles*.8,'low cabin not sufficiently smaller');ok(total<2100000,'combined cabin download budget');
 // Validate fail-closed external-uri and malformed metadata without any fetch.
 const bad=Buffer.from(JSON.stringify({asset:{version:'2.0'},buffers:[{uri:'https://invalid.example/remote.bin'}]}));const bytes=Buffer.alloc(20+bad.length);bytes.write('glTF');bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(bytes.length,8);bytes.writeUInt32LE(bad.length,12);bytes.writeUInt32LE(0x4e4f534a,16);bad.copy(bytes,20);assert.throws(()=>api.validateEmbeddedCockpitGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),/External GLB resources/);
 assert.throws(()=>api.validateCockpitScene(new T.Group()),/one instrument mount/);
 diagnostics.push('Original cabin assets: '+pStats.join('; ')+'; all three embedded PNGs 256² (two High, one Low), no URI. Actual Three.js mesh/anchor/ray checks '+clear+'/'+rays+' critical opening points at five steer values; four viewport projections, no GPU/PBR pixels claimed.');
});
await test('Cockpit runtime functional instruments and isolated async hosts: true speed/gear/steer, low LCD budget, cancellation, failure/retry, pooled resources',async()=>{
 const T=await mod('vendor/three.module.js'),I=await mod('cockpit-instruments.js'),C=await mod('cockpit-loader.js'),{CAR_TYPES,createCockpit}=await mod('cars.js'),{gearForSpeed}=await mod('driving.js');
 function canvasFactory(w,h){const labels=[];const ctx=new Proxy({measureText:v=>({width:String(v).length*18}),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),fillText(v){labels.push(String(v));}},{get:(o,k)=>k in o?o[k]:(...a)=>{ok(a.filter(x=>typeof x==='number').every(Number.isFinite),'nonfinite canvas coordinate');}});return {width:w,height:h,labels,getContext:()=>ctx};}
 for(const car of CAR_TYPES){const pack=I.createCockpitInstruments(car.id,{quality:'low',canvasFactory}),st=pack.userData.instrumentState;assert.equal(st.face.width,512);assert.equal(st.face.height,224);ok(st.display.material.map.image.width<=384,'low LCD too large');const zero=I.updateCockpitInstruments(pack,{speed:0,gear:'N',phase:.5,force:true});assert.equal(zero.kmh,0);assert.equal(zero.gear,'N');assert.equal(zero.rpmSource,'derived');const version=st.display.material.map.version,initialNeedles=st.needles.map(n=>n.rotation.z);
  const gauge=I.updateCockpitInstruments(pack,{speed:100/3.6,gear:gearForSpeed(car,100/3.6),phase:.93,dt:1/60});assert.equal(gauge.kmh,100);assert.equal(gauge.gear,gearForSpeed(car,100/3.6));ok(gauge.rpm>0&&gauge.rpmFraction<=1&&gauge.speedFraction>0,'drivetrain presentation invalid');assert.equal(st.display.material.map.version,version,'LCD uploaded immediately despite low rate cap');if(st.needles.length)ok(st.needles.some((n,i)=>Math.abs(n.rotation.z-initialNeedles[i])>.1),'analog needles static');I.updateCockpitInstruments(pack,{speed:100/3.6,gear:gauge.gear,phase:.93,dt:.2});ok(st.display.material.map.version>version);assert.ok(st.canvas.labels.includes('100')&&st.canvas.labels.includes(String(gauge.gear)),'LCD did not paint actual speed/gear');ok(pack.children[0].material.toneMapped===false&&pack.children[0].material.fog===false&&pack.children[0].material.color.r>.7,'night instrument face too dark or scene-dependent');
  const next=st.display.material.map.version;I.updateCockpitInstruments(pack,{speed:100/3.6,gear:gauge.gear,phase:.93,dt:1});assert.equal(st.display.material.map.version,next,'unchanged LCD uploaded again');
 }
 // Use real pool loading with actual signed local files. Distinct host copies
 // share source geometry. Concurrent hosts share one download per level.
 const pool=C.createCockpitAssetPool(),first=C.createCockpitHost('gt',{fallback:createCockpit('gt'),assetPool:pool,canvasFactory}),second=C.createCockpitHost('suv',{fallback:createCockpit('suv'),assetPool:pool,canvasFactory}),before=cockpitCounter();assert.equal(C.cockpitHostStatus(first).active,'fallback');assert.equal(first.visible,false);
 const a=C.setCockpitHostActive(first,{visible:true,quality:'high'}),b=C.setCockpitHostActive(second,{visible:true,quality:'high'});await C.cancelCockpitHost(first);assert.equal(await a,false,'hidden request attached');assert.equal(await b,true);assert.equal(cockpitCounter()-before,1,'both hosts fetched separate high copies');assert.equal(C.cockpitHostStatus(first).active,'fallback');assert.equal(C.cockpitHostStatus(second).active,'high');ok(Math.abs(second.userData.cockpitHostState.packs.get('high').position.z-.055)<.001,'actual detailed cluster offset not calibrated');assert.ok(await C.setCockpitHostActive(first,{visible:true,quality:'high'}));assert.equal(cockpitCounter()-before,1,'cached high re-fetched');
 const one=first.userData.cockpitHostState.instances.get('high'),two=second.userData.cockpitHostState.instances.get('high'),p1=one.getObjectByName('coastlineSteeringPivot'),p2=two.getObjectByName('coastlineSteeringPivot');assert.notEqual(p1,p2);C.updateCockpitHost(first,{speed:100/3.6,gear:3,steer:.5,phase:.93,dt:.2});assert.ok(Math.abs(p1.rotation.z+.5*Math.PI*.58)<1e-8);ok(Math.abs(p2.rotation.z)<1e-9,'steering leaked across host clones');
 const trim=(root)=>{const m=[];root.traverse(o=>{if(o.isMesh&&o.material?.name==='Cabin · warm saddle hide')m.push(o.material)});return m[0];};
 const raw=await pool.request('high'),t1=trim(one),t2=trim(two),baseTrim=trim(raw);ok(t1&&t2&&baseTrim&&t1===baseTrim&&t2!==baseTrim,'default GT should share original trim; recolored SUV should own clone');ok(!t1.color.equals(t2.color),'distinct vehicle trim styles lost');const rawTint=baseTrim.color.clone();let trimDispose=0;t2.addEventListener('dispose',()=>trimDispose++);

 const hi=first.userData.cockpitHostState.instances.get('high');let sharedGeom;hi.traverse(o=>{if(o.isMesh&&!sharedGeom)sharedGeom=o.geometry});let disposed=0;sharedGeom.addEventListener('dispose',()=>disposed++);
 assert.ok(await C.setCockpitHostActive(first,{visible:true,quality:'low'}));assert.equal(C.cockpitHostStatus(first).active,'low');assert.equal(hi.visible,false);assert.ok(C.cockpitHostStatus(first).functional);assert.equal(cockpitCounter()-before,2,'unexpected low request count');await C.cancelCockpitHost(first);assert.equal(first.visible,false);assert.equal(C.cockpitHostStatus(first).visible,false);C.disposeCockpitHost(first);assert.equal(disposed,0,'shared GLB source disposed by host');assert.equal(trimDispose,0,'other host trim disposed early');ok(baseTrim.color.equals(rawTint),'source trim recolored');assert.equal(first.children.length,0);
 // Controlled stale quality transition and explicit retry, no network.
 const sourceHigh=await pool.request('high'),sourceLow=await pool.request('low');let calls=0,resHigh,lowAttempts=0;const staged=C.createCockpitAssetPool({loadAsset:(lvl)=>{calls++;if(lvl==='high')return new Promise(r=>resHigh=r);return ++lowAttempts===1?Promise.reject(Error('synthetic failed low')):Promise.resolve(sourceLow);}});
 const third=C.createCockpitHost('apex',{fallback:createCockpit('apex'),assetPool:staged,canvasFactory});const stale=C.setCockpitHostActive(third,{visible:true,quality:'high'});await Promise.resolve();const failed=C.setCockpitHostActive(third,{visible:true,quality:'low'});assert.equal(await failed,false);assert.match(C.cockpitHostStatus(third).error,/synthetic failed/);resHigh(sourceHigh);assert.equal(await stale,false);assert.equal(C.cockpitHostStatus(third).active,'fallback');assert.ok(await C.setCockpitHostActive(third,{visible:true,quality:'high',retry:true}));assert.equal(C.cockpitHostStatus(third).active,'high');assert.equal(calls,2,'cached high unexpectedly downloaded again');assert.ok(await C.setCockpitHostActive(third,{visible:true,quality:'low',retry:true}),'failed low did not recover when explicitly retried');assert.equal(C.cockpitHostStatus(third).active,'low');assert.equal(calls,3);
 C.disposeCockpitHost(third);C.disposeCockpitHost(second);assert.equal(trimDispose,1,'SUV-owned trim clone did not dispose');ok(baseTrim.color.equals(rawTint),'shared source trim changed');
 diagnostics.push('Four original per-class instruments: authoritative m/s→km/h and matching gear, derived RPM, analog physical needles, low 512px face & rate-limited LCD, emissive-readable night materials; shared one local request per high/low, canceled/superseded result stays fallback, cloned steering independent, disposal preserves source.');
});
await test('Traffic: 180 simulation seconds, finite return values, bounded pool and reset',async()=>{
 const T=await mod('vendor/three.module.js');const {Traffic}=await mod('traffic.js');const {roadX,roadSlope}=await mod('road.js');const scene=new T.Scene(), sim=new Traffic(scene,'high');const player={x:0,y:0,z:0,speed:30,heading:0};sim.reset(0);let contact=0,near=0,maxSpeed=0,checkpoints=[];
 for(let i=0;i<10800;i++){const t=i/60;player.speed=5+34*(1+Math.sin(t*.063))*.5;player.z-=player.speed/60;player.x=roadX(player.z)+(i%2400<1700?5.25:1.75);player.heading=Math.atan(roadSlope(player.z));const r=sim.update(player,1/60);assert.equal(typeof r.collision,'boolean');ok(Number.isFinite(r.nearby)&&r.nearby>=0&&r.nearby<250,'nearby');ok(Number.isFinite(r.nearMisses)&&r.nearMisses>=0,'nearMisses');contact+=r.collision?1:0;near+=r.nearMisses;maxSpeed=Math.max(maxSpeed,player.speed);
 if(i%1200===1199){checkpoints.push(sceneStats(scene).mesh);const shadow=scene.children.find(o=>/contact shadows/.test(o.name));ok(shadow?.isInstancedMesh,'missing pooled contact-shadow mesh');assert.equal(shadow.count,sim.actors.filter(a=>a.active).length,'contact shadows count');}}
 ok(checkpoints.some(n=>n>0),'no AI car mesh');ok(Math.max(...checkpoints)<Math.min(...checkpoints)*1.8+20,'pool unbounded '+checkpoints);ok(contact<60,'repeated contacts '+contact);sim.reset(-1234);player.z=-1234;player.x=roadX(player.z)+5.25;sim.update(player,1/60);sim.setQuality?.('low');sim.update(player,1/60);sceneStats(scene);const finalShadow=scene.children.find(o=>/contact shadows/.test(o.name));assert.equal(finalShadow.count,sim.actors.filter(a=>a.active).length,'stale contact shadows after lowering density');
 diagnostics.push('Traffic 180s: sampled scene meshes '+checkpoints.join(',')+'; contacts '+contact+', new near misses '+near+'.');});
await test('Controlled traffic encounters: close pass, impact debounce, safe/blocked lane changes and follow spacing',async()=>{
 // These fixtures set up actor positions, then exercise the actual public update path (no mocked collision or driver logic).
 const T=await mod('vendor/three.module.js'),{Traffic}=await mod('traffic.js'),{roadX,roadSlope}=await mod('road.js');
 const make=(n)=>{let s=new Traffic(new T.Scene(),'low');s._count=n;return s;};
 const place=(a,{z=0,lane=3,v=0,desired=27,direction=-1}={})=>{
  const laneX=[-5.25,-1.75,1.75,5.25][lane];Object.assign(a,{z,v,desired,active:true,dir:direction,lane,target:lane,lateral:laneX,x:roadX(z)+laneX,acc:0,drive:0,brain:-1,relax:100,
   touch:false,touched:false,haveRelative:false,counted:false,wander:0,latV:0,laneTime:0});};
 function cross(extra){let s=make(1),a=s.actors[0];place(a);let hits=0,near=0;
  for(const z of [9,4,0,-3,-7,-8,-9]){let p={x:roadX(z)+5.25+extra*Math.hypot(1,roadSlope(z)),z,speed:22};let r=s.update(p,.08);if(r.collision)hits++;near+=r.nearMisses;}
  return [hits,near];}
 assert.deepEqual(cross(0),[1,0],'one collision and no reward for overlapping');assert.deepEqual(cross(2.45),[0,1],'one close-pass reward without contact');assert.deepEqual(cross(6),[0,0],'roomy pass');
 const farPlayer={x:roadX(-130)-5.25,z:-130,speed:1};
 const setup=(blocked)=>{const s=make(blocked?3:2);place(s.actors[0],{z:0,v:27,desired:33});place(s.actors[1],{z:-24,v:9,desired:14});if(blocked)place(s.actors[2],{z:8,lane:2,v:31,desired:34});s.actors[0].relax=-1;return s;};
 const a=setup(false);a.update(farPlayer,1/60);assert.equal(a.actors[0].target,2,'fast driver should reserve clear passing lane');
 for(let j=0;j<290;j++)a.update(farPlayer,1/60);assert.equal(a.actors[0].lane,2,'lane change should complete');
 const b=setup(true);b.update(farPlayer,1/60);assert.equal(b.actors[0].target,3,'must not cut off fast car already next to us');ok(b.actors[0].drive<-1,'must slow for leader');b.actors[0].relax=99;b.actors[1].relax=99;
 let gap=Infinity;for(let j=0;j<300;j++){b.update(farPlayer,1/60);const [follow,lead]=b.actors;gap=Math.min(gap,follow.z-lead.z-(lead.length+follow.length)/2);}
 ok(gap>=1.15,'violated bumper spacing: '+gap);diagnostics.push('Scripted encounters: one impact; one near miss; roomy pass zero. Open lane accepted, occupied lane rejected. Minimum held bumper spacing '+gap.toFixed(2)+' m.');});
await test('Traffic V6: deterministic vehicle classes, pre-signal lane reservation/lamp side and timing, metre travel, continuous yaw and straddling-player braking',async()=>{
 const T=await mod('vendor/three.module.js'),{Traffic}=await mod('traffic.js'),{roadX,roadSlope,roadY,roadGrade,roadMetric,roadPitch,roadRoll}=await mod('road.js'),lanes=[-5.25,-1.75,1.75,5.25],dt=1/60;
 const p={x:roadX(-110)+12,z:-110,speed:0,heading:Math.atan(roadSlope(-110)),lateralSpeed:0},setup=(n)=>{const sc=new T.Scene(),t=new Traffic(sc,'high');t._count=n;return {t,sc};};
 const fixture=(a,{z,lane,v,dir,desired=v+7})=>{const lateral=lanes[lane];Object.assign(a,{active:true,z,x:roadX(z)+lateral,v,dir,lane,target:lane,lateral,desired,headway:1.45,maxAccel:2,acc:0,drive:0,latV:0,brain:-1,relax:100,wander:0,signalLead:0,signalOn:false,signalSide:0,signalClock:0,laneTime:0,haveRelative:false,touch:false,touched:false,counted:false});a.roadV=v/roadMetric(z);a.yaw=Math.atan(roadSlope(z))+(dir>0?Math.PI:0);a.model.position.set(a.x,roadY(z)+.01,z);a.model.rotation.set(roadPitch(z,a.yaw),a.yaw,roadRoll(z,a.yaw),'YXZ');};
 const a1=new Traffic(new T.Scene(),'high'),a2=new Traffic(new T.Scene(),'high');const snap=t=>t.actors.map(a=>[a.model.userData.typeId,a.dir,a.lane,a.z,a.desired,a.headway,a.maxAccel]);assert.deepEqual(snap(a1),snap(a2),'seeded initial traffic changed');a1.reset(-300);a2.reset(-300);assert.deepEqual(snap(a1),snap(a2),'reset nondeterministic');
 const classes=new Map;for(const a of a1.actors){const k=a.model.userData.typeId;classes.set(k,a.profile);if(a.active){ok(a.desired>=a.profile[0]&&a.desired<=a.profile[1]+a.profile[2],'cruise outside class range');ok(a.headway>=a.profile[4]&&a.headway<=a.profile[5],'following headway outside profile');}}
 for(const k of ['van','suv','sedan','gt','apex'])ok(classes.has(k),'missing class '+k);ok(classes.get('van')[1]<classes.get('apex')[0]&&classes.get('van')[4]>classes.get('apex')[4],'class-dependent speed/headway lost');
 let maxYawRate=0,maxMoveError=0,minShadowClear=Infinity;
 for(const dir of [-1,1]){const {t,sc}=setup(2),[car,lead]=t.actors;const lane=dir<0?3:0;fixture(car,{z:0,lane,v:27,dir,desired:33});fixture(lead,{z:dir*33,lane,v:15,dir,desired:18});car.relax=-1;const player={...p,z:dir<0?-60:60};player.x=roadX(player.z)+12;t.update(player,dt);assert.equal(car.target,lane^1);assert.equal(car.signalSide,-1);ok(car.signalLead>.60&&car.signalLead<.97);assert.equal(car.signalOn,true);assert.equal(car.laneTime,0);assert.equal(car.lateral,lanes[lane]);const inst=t._indicators;assert.equal(inst.count,2);assert.equal(inst.visible,true);assert.equal(inst.instanceMatrix.count,36);assert.equal(sc.children.filter(o=>/indicators/.test(o.name)).length,1);
  const frontWraps={van:.085,suv:.135,sedan:.135,gt:.175,apex:.175},m=new T.Matrix4(),pt=new T.Vector3(),quat=new T.Quaternion(),scale=new T.Vector3(),yAxis=new T.Vector3(0,1,0);
  const checkLamps=(isFar)=>{for(let i=0;i<2;i++){inst.getMatrixAt(i,m);m.decompose(pt,quat,scale);const lp=pt.clone().sub(car.model.position).applyQuaternion(car.model.quaternion.clone().invert());const end=i===0?-1:1,lx=car.signalSide*car.width*.335,ly=end<0?car.profile[8]-.049:car.profile[9]-.062;let lz=end*(car.length*.5+.046),yaw=0;if(end<0&&!isFar){const wrap=frontWraps[car.type];ok(wrap>0,'missing front wrap for '+car.type);const ffw=car.width*.415,u=Math.min(1,Math.abs(lx)/ffw);lz=-car.length*.5+wrap*u*u-.042;yaw=-car.signalSide*Math.atan(2*wrap*Math.abs(lx)/(ffw*ffw));}ok(Math.abs(lp.x-lx)<.0001&&Math.abs(lp.z-lz)<.0001&&Math.abs(lp.y-ly)<.0001,'lamp not attached in physical local frame');const expQ=car.model.quaternion.clone().multiply(new T.Quaternion().setFromAxisAngle(yAxis,yaw));ok(quat.angleTo(expQ)<.0001,'lamp orientation mismatch');}};
  assert.equal(car.farLod,false);checkLamps(false);car.farLod=true;t._syncIndicators();assert.equal(inst.count,2);checkLamps(true);car.farLod=false;t._syncIndicators();
  let flashedOff=false,changed=false,leadFrames=0;for(let k=0;k<300;k++){const old={x:car.x,z:car.z,v:car.v,yaw:car.yaw,lead:car.signalLead};t.update(player,dt);const dy=Math.atan2(Math.sin(car.yaw-old.yaw),Math.cos(car.yaw-old.yaw));maxYawRate=Math.max(maxYawRate,Math.abs(dy/dt));ok(Math.abs(dy)<=.90*dt+1e-7,'one-frame yaw snap');if(old.lead>dt+1e-6){leadFrames++;assert.equal(car.laneTime,0);assert.equal(car.lateral,lanes[lane]);}if(car.target!==car.lane&&!car.signalOn)flashedOff=true;if(car.lane===(lane^1))changed=true;const moved=Math.hypot(car.x-old.x,roadY(car.z)-roadY(old.z),car.z-old.z),budget=(car.v+old.v)*.5*dt;maxMoveError=Math.max(maxMoveError,moved-budget);ok(moved<=budget+.004,'traffic exceeded SI speed displacement budget');const normal=new T.Vector3(0,1,-roadGrade(car.z)).normalize(),bodyUp=new T.Vector3(0,1,0).applyQuaternion(car.model.quaternion);ok(bodyUp.distanceTo(normal)<1e-9&&Math.abs(car.model.position.y-roadY(car.z)-.01)<1e-9,'traffic body deviated from grade');const sm=new T.Matrix4();t._shadows.getMatrixAt(0,sm);const sn=new T.Vector3(0,1,0).transformDirection(sm);ok(sn.distanceTo(normal)<1e-5,'traffic shadow tilted away from roadway');for(const sx of [-.5,.5])for(const sz of [-.5,.5]){const corner=new T.Vector3(sx,0,sz).applyMatrix4(sm),gap=corner.y-roadY(corner.z);minShadowClear=Math.min(minShadowClear,gap);ok(gap>.005,'traffic shadow penetrated road');}if(changed)break;}
  ok(leadFrames>=35&&flashedOff,'missing visible lead/blink off interval');ok(changed&&car.signalSide===0&&!car.signalOn,'signal did not clear after passing');t.setQuality('sparse');t.reset(0);assert.equal(t._indicators.count,0);assert.equal(t._indicators.visible,false,'reset left stale lamps');
 }
 // A stopped player exactly between two travel lanes must be sensed by both.
 for(const lane of [2,3]){const {t}=setup(1),a=t.actors[0];fixture(a,{z:0,lane,v:25,dir:-1,desired:32});const z=-24;t.update({x:roadX(z)+3.5,z,speed:0,heading:Math.atan(roadSlope(z)),lateralSpeed:0},dt);ok(a.drive<-3&&a.brakeState,'straddling player not braking traffic in lane '+lane);}
 diagnostics.push('Traffic V6: five class profiles and exact repeated reset, both travel directions reserve and signal before moving, correctly sided pooled front/rear lamps, blink+clear, straddling player brakes both lanes; peak yaw '+maxYawRate.toFixed(3)+' rad/s, positive movement excess '+maxMoveError.toFixed(6)+' m.');
});
await test('Scenery: repeatable bounded streaming through 50 km, road and terrain geometry finite',async()=>{
 const T=await mod('vendor/three.module.js');const {World}=await mod('world.js');const scene=new T.Scene(),world=new World(scene,'low');const samples=[];
 for(const z of [0,-191,-192,-385,-1000,-2000,-5000,-17000,-50000,0]){world.update(z,1/60,.57);samples.push(sceneStats(scene));}
 ok(samples.every(s=>s.mesh>0&&s.triangles>1000),'no meaningful scene');const g=samples.map(s=>s.geometries);ok(Math.max(...g)<Math.min(...g)*2.5+20,'geometry pool unbounded: '+g);world.setQuality?.('high');world.update(-300,1/60,.57);let high=sceneStats(scene);
 diagnostics.push('Environment: low last '+JSON.stringify(samples.at(-1))+'; high '+JSON.stringify(high)+' (scene totals before camera/frustum).');});
await test('Scenic districts: deterministic sequence, exact adjacent road/land seams, quality receiver policy, bounded 4.2 km streaming and 50 km jump',async()=>{
 const T=await mod('vendor/three.module.js'),{World}=await mod('world.js'),{roadX,roadY,roadGrade}=await mod('road.js');const scene=new T.Scene(),w=new World(scene,'high');
 const expected=['overlook','village','arch','viaduct','beacon','grove','harbour'];const observed=new Map;let high=0,low=0,highBatches=0,lowBatches=0,seams=0,bridgeChecks=0,minShoulderGap=Infinity,maxRoadError=0;
 const edge=(mesh,z)=>{const p=mesh.geometry.attributes.position,rows=[];for(let i=0;i<p.count;i++)if(Math.abs(p.getZ(i)-z)<.002)rows.push([p.getX(i),p.getY(i),p.getZ(i)]);return rows.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);};
 for(const [quality,budget] of [['high',290000],['low',9500],['high',290000]]){
  w.setQuality(quality);
  for(let id=0;id>=-22;id--){const z=(id+.5)*192;w.update(z,1/60,.57);const stats=sceneStats(scene);ok(stats.triangles<=budget,quality+' exceeded geometry budget: '+stats.triangles);ok(w.tiles.size<=(quality==='high'?9:6),'unbounded chunks');ok(stats.mesh<=(quality==='high'?59:29),'scenery mesh budget exceeded '+stats.mesh);if(quality==='high'){high=Math.max(high,stats.triangles);highBatches=Math.max(highBatches,stats.mesh);}else{low=Math.max(low,stats.triangles);lowBatches=Math.max(lowBatches,stats.mesh);}
   for(const [tileId,t] of w.tiles){if(observed.has(tileId))assert.equal(t.feature,observed.get(tileId),'landmark changed after quality/distance change');else observed.set(tileId,t.feature);
    const road=t.group.children.find(o=>o.material===w.roadMat),land=t.group.children.find(o=>o.material===(quality==='high'?w.landMat:w.landMatLow));
    ok(road&&land,'missing road/land for scenic district');const rp=road.geometry.attributes.position,uv=road.geometry.attributes.uv,rn=road.geometry.attributes.normal;ok(uv?.count===rp.count,'missing calibrated road UV');
    const mainVertexCount=rp.count-(t.townBranch?.asphaltVertices??0)-(t.ridgeSpur?.asphaltVertices??0);assert.equal(mainVertexCount,66,'C1 vertex count changed');for(let i=0;i<mainVertexCount;i+=2){ok(Math.abs(rp.getX(i+1)-rp.getX(i)-15)<.002,'road lane width drift');ok(Math.abs(uv.getY(i)*48-rp.getZ(i))<.01,'road z-coordinate paint repeat mismatch');const z=rp.getZ(i),h=roadY(z),g=roadGrade(z);for(const j of [i,i+1]){const err=Math.abs(rp.getY(j)-h);maxRoadError=Math.max(maxRoadError,err);ok(err<.00005,'road surface differs from simulation');ok(Math.abs(rn.getZ(j)+g/Math.hypot(1,g))<1e-6,'road shading normal discontinuity');}if(i+2<mainVertexCount){const mid=(z+rp.getZ(i+2))/2;ok(Math.abs((rp.getY(i)+rp.getY(i+2))/2-roadY(mid))<.0011,'road interpolation excessive');}}const landPos=land.geometry.attributes.position,stride=t.terrainStride,step=t.terrainStep,inner=quality==='high'?10:7,z0=tileId*192;for(let row=0;row<192/step;row++)for(const f of [0,.5,1]){const z=z0+(row+f)*step,ri=Math.min(31,Math.floor((z-z0)/6)),u=(z-z0-ri*6)/6,roadYInterp=rp.getY(ri*2)*(1-u)+rp.getY((ri+1)*2)*u;for(const k of [inner,inner+1]){const ly=landPos.getY(row*stride+k)*(1-f)+landPos.getY((row+1)*stride+k)*f;minShoulderGap=Math.min(minShoulderGap,roadYInterp-ly);ok(roadYInterp-ly>.063&&roadYInterp-ly<.079,'shoulder gap/overlap at '+z);}}
    if(t.feature==='viaduct'){const prop=t.group.children.find(o=>o.material===w.propMat||o.material===w.propMatHigh);ok(prop,'viaduct prop missing');const a=prop.geometry.attributes.position;let soffit=false,foot=false,deck=false;for(let j=0;j<a.count;j++){const z=a.getZ(j),off=Math.abs(a.getX(j)-roadX(z)),dy=a.getY(j)-roadY(z);if(off<8.43&&Math.abs(dy+1.15)<.0001)soffit=true;if(Math.abs(a.getY(j)+15.2)<.0001)foot=true;if(off<8.43&&Math.abs(dy+.032)<.0001)deck=true;}ok(soffit&&foot&&deck,'grade-lock bridge piers/deck missing');bridgeChecks++;}
    assert.equal(w.water.position.y,-11.6,'ocean moved with road');assert.equal(road.receiveShadow,quality==='high');assert.equal(land.receiveShadow,quality==='high');ok(t.group.children.every(o=>!o.castShadow||(quality==='high'&&o.material===w.propMatHigh&&Math.abs(tileId-w.zone)<=1)),'excess scenery shadow caster');
    const next=w.tiles.get(tileId+1);if(!next)continue;const seam=(tileId+1)*192;const nr=next.group.children.find(o=>o.material===w.roadMat),nl=next.group.children.find(o=>o.material===(quality==='high'?w.landMat:w.landMatLow));
    for(const [m,n] of [[road,nr],[land,nl]]){const a=edge(m,seam),b=edge(n,seam);ok(a.length>=2&&a.length===b.length,'road/land vertex seam missing');for(let j=0;j<a.length;j++)ok(a[j].every((v,k)=>Math.abs(v-b[j][k])<.001),'road or land discontinuity '+tileId+' '+a[j]+' vs '+b[j]);seams++;}
   }
  }
  for(const jump of [-50000,50000,-100000,100000,0]){w.update(jump,1/60,.57);assert.equal(w.water.position.y,-11.6);ok(sceneStats(scene).triangles<=budget,'distance jump exceeded budget');ok(w.tiles.size<=(quality==='high'?9:5),'long jump unbounded chunks');}
 }
 for(let i=0;i<expected.length;i++)assert.equal(observed.get(-1-2*i),expected[i],'missing district sequence');
 ok(bridgeChecks>0,'no viaduct samples');diagnostics.push('Grade world: '+bridgeChecks+' viaduct fixtures, minimum shoulder clearance '+minShoulderGap.toFixed(4)+'m, maximum road height error '+maxRoadError.toFixed(6)+'m; ocean fixed through ±100km jumps.');w.dispose();assert.equal(scene.children.length,0,'world failed to detach on disposal');
 diagnostics.push('Scenic districts: '+expected.join('→')+'; '+seams+' road/terrain seam comparisons, high max '+high+' tris / '+highBatches+' meshes; low '+low+' tris / '+lowBatches+' meshes. High receivers only.');
});
await test('High-only across-bay mountain shapes: geometry, weather haze, streaming and disposal',async()=>{
 const T=await mod('vendor/three.module.js'),{World}=await mod('world.js');const scene=new T.Scene();scene.fog=new T.Fog(0xc8e7f3,150,1050);const w=new World(scene,'high');w.update(0,.01,.58);const initial=w._massif;ok(initial?.isMesh,'missing high massif');ok(initial.geometry.attributes.position.count>2000&&initial.geometry.index.count/3<=14784,'massif budget');const before=sceneStats(scene);w.update(-15,.01,.58);assert.equal(w._massif.geometry,initial.geometry);w.setWeather({mist:.9,wetness:1});assert.equal(w._massifUniforms.uMassifMist.value,.9);w.setWeather({mist:-9});assert.equal(w._massifUniforms.uMassifMist.value,0);let disposed=0;initial.geometry.addEventListener('dispose',()=>disposed++);w.update(-100000,.01,.58);assert.equal(w._massif,initial);assert.equal(disposed,1);ok(sceneStats(scene).triangles<=290000,'unbounded long jump environment');w.setQuality('low');w.update(0,.01,.58);assert.equal(w._massif,null);ok(sceneStats(scene).triangles<=9500,'low mountain geometry leaked');w.setQuality('high');w.update(0,.01,.58);ok(w._massif);w.dispose();assert.equal(scene.children.length,0);
 diagnostics.push('Across-bay massif: high-only one draw, <=14,784 triangles, weather haze, fixed-window world streaming and quality disposal verified.');
});
await test('Automatic powertrain: actual wheel-coupled RPM, six/seven/eight gears, shift dip and preserved acceleration',async()=>{
 const {Powertrain,POWERTRAIN_PROFILES}=await mod('powertrain.js'),{stepSpeed}=await mod('driving.js'),{CAR_TYPES}=await mod('cars.js'),{cockpitReadout}=await mod('cockpit-instruments.js');let results=[];
 for(const car of CAR_TYPES){let worst=0;const p=POWERTRAIN_PROFILES[car.id];for(const hz of [30,60,120]){const dt=1/hz,pt=new Powertrain(car,0),baseline=new Powertrain(car,0,{shiftDynamics:false});let v=0,bv=0,t=0,bt=0,attenuated=false;
  for(let i=0;i<hz*18;i++){const gas=pt.beginStep(car,v,1,0,dt),bg=baseline.beginStep(car,bv,1,0,dt);attenuated ||= gas<.999;const nv=stepSpeed(car,v,gas,0,dt),nb=stepSpeed(car,bv,bg,0,dt),lim=100/3.6;if(!t&&nv>=lim)t=(i+(lim-v)/(nv-v))*dt;if(!bt&&nb>=lim)bt=(i+(lim-bv)/(nb-bv))*dt;v=nv;bv=nb;const tx=pt.telemetry(v);ok(Object.isFrozen(tx)&&tx.gear>=1&&tx.gear<=p.ratios.length&&Number.isFinite(tx.rpm)&&tx.rpm<=p.redline*1.025,'invalid transmission state');if(v>=p.lockSpeed&&tx.lockedRpm>=p.idle)ok(Math.abs(tx.rpm-tx.lockedRpm)<1e-7,'uncoupled engine at cruise');const gauge=cockpitReadout(car.id,{speed:v,gear:tx.gear,rpm:tx.rpm});assert.equal(gauge.gear,tx.gear);assert.equal(gauge.kmh,Math.round(v*3.6));}
  ok(t>0&&bt>0&&attenuated,'no shift or acceleration');worst=Math.max(worst,Math.abs(t/bt-1));ok(worst<.02,'shift dynamics changed 0–100 >2%');pt.reset(car,0);assert.equal(pt.telemetry(0).gear,1);}
 results.push(car.id+' '+(worst*100).toFixed(3)+'%');}
 diagnostics.push('Powertrain 30/60/120Hz automatic force-feedback calibration; max 0–100 A/B change per class: '+results.join(', ')+'. Actual wheel-coupled RPM and cockpit gear match.');
});
for(const mode of ['webgl','desktop','denied','compat-pref'])await test('Production '+(mode==='denied'?'Canvas2D failover':mode==='compat-pref'?'explicit compatibility preference':mode==='desktop'?'desktop fixed resolution':'WebGL loop')+' with instrumented drawing backend: drive, pause, garage, cockpit, reset, hidden tab, preferences and mobile traffic',async()=>{
 // Integration, not browser testing: run the production entry text (no WebGL/GPU) while keeping meshes/scene/input/AI active.
 const desktop=mode==='desktop',forceFallback=mode==='denied'||mode==='compat-pref',forceDenied=mode==='denied',systemReduced=mode==='denied';let width=desktop?1280:932,height=desktop?720:430;const T=await mod('vendor/three.module.js'),carApi=await mod('cars.js'),roadApi=await mod('road.js'),worldApi=await mod('world.js'),trafficApi=await mod('traffic.js'),controlApi=await mod('controls.js'),driveApi=await mod('driving.js'),realApi=await mod('realcars.js'),cameraApi=await mod('camera-rig.js'),reflectApi=await mod('lighting-real.js'),resApi=await mod('render-resolution.js'),cockpitApi=await mod('cockpit-loader.js'),powerApi=await mod('powertrain.js'),weatherApi=await mod('atmosphere.js'),rainApi=await mod('rain.js'),hudApi=await mod('hud-v8.js'),fxApi=await mod('drift-effects.js'),perfApi=await mod('render-perf.js'),soundApi=await mod('car-audio.js'),soundUi=await mod('audio-ui.js'),tachApi=await mod('chase-instrument.js'),garageApi=await mod('garage-preview.js'),impactApi=await mod('collision-response.js'),bodyApi=await mod('suspension.js'),exteriorApi=await mod('exterior-ibl.js'),contactApi=await mod('tyre-grounding.js'),shadowApi=await mod('shadow-stabilization.js'),planarApi=await mod('scenic-planar.js'),porscheApi=await mod('porsche-preview.js');let launches=0,reloads=0,hdRequests=0,cabinHosts=0,skyResources=0,rainFields=0;const wrappedWeather={...weatherApi,createAtmosphereSky(...a){skyResources++;return weatherApi.createAtmosphereSky(...a)}};const wrappedRain={...rainApi,createRainField(...a){rainFields++;return rainApi.createRainField(...a)}};const cabinBefore=cockpitCounter();const wrappedCockpit={...cockpitApi,createCockpitHost(...a){cabinHosts++;return cockpitApi.createCockpitHost(...a)}};const wrappedReal={...realApi,requestDetailedCar(...a){hdRequests++;return realApi.requestDetailedCar(...a)}};const flush=async()=>{for(let i=0;i<4;i++)await new Promise(r=>setImmediate(r));};
 const {win,doc,buttons}=inputRig(),html=source('index.html'),ids=Array.from(html.matchAll(/\sid="([^"]+)"/g),m=>m[1]);
 let drawCommands=0,ctx2dSeen=0,recentText=[],recentRot=[];const numbers=args=>{for (let x of args)if(typeof x==='number'&&!Number.isFinite(x))throw Error('nonfinite drawing coordinate');};function instrumented2d(canvas){ctx2dSeen++; const s={canvas,createLinearGradient(...a){numbers(a);return {addColorStop(...v){numbers(v);assert.ok(v[0]>=0&&v[0]<=1)}}},createRadialGradient(...a){return this.createLinearGradient(...a)},createPattern(){return {setTransform(){}}},measureText(s){return {width:String(s).length*5}},getLineDash:()=>[]};return new Proxy(s,{get:(o,k)=>k in o?o[k]:(...args)=>{numbers(args);if(k==='fillText'){recentText.push(String(args[0]));if(recentText.length>50)recentText.shift();}if(k==='rotate'){recentRot.push(args[0]);if(recentRot.length>50)recentRot.shift();}if(['arc','ellipse'].includes(k))assert.ok(args[2]>=0);drawCommands++;},set:(o,k,v)=>{if(typeof v==='number')finite(v,k);o[k]=v;return true}})};const els=new Map,closers=['garage','pause','pause','settings','settings'].map(v=>Object.assign(new Surface(),{dataset:{close:v}}));let rendered=0,frameView=null;
 function node(id=''){let e=new Surface;e.id=id;e.width=width;e.height=height;e.children=[];e.removeAttribute=k=>{delete e[k]};e.toDataURL=type=>{assert.equal(type,'image/png');ok(e.width>0&&e.height>0,'empty snapshot canvas');return 'data:image/png;base64,iVBORw0KGgo='};e.hidden=false;e.style.setProperty=function(k,v){this[k]=v};e.setAttribute=function(k,v){this[k]=v};e.append=(...kids)=>{e.children.push(...kids)};e.replaceChildren=()=>{e.children=[]};e.contains=x=>e===x||e.children.some(n=>n?.contains?.(x));e.focus=()=>{doc.activeElement=e;};e.getBoundingClientRect=()=>({width,height});e.querySelector=()=>({focus(){doc.activeElement=e}});e.getContext=type=>type==='2d'?instrumented2d(e):null;e.cloneNode=()=>node(e.id);e.replaceWith=b=>els.set(e.id,b);e.querySelectorAll=()=>[];return e;}
 for(let id of ids)els.set(id,node(id));for(let k of ['garage','pause','settings','snapshotBox','perfInspector'])els.get(k).hidden=true;doc.getElementById=id=>els.get(id)||null;doc.createElement=type=>node();doc.documentElement=node('html');doc.activeElement=node('body');doc.querySelectorAll=s=>s==='[data-control]'?Object.values(buttons):s==='[data-close]'?closers:[];doc.visibilityState='visible';const badge=node();doc.querySelector=()=>badge;els.get('garage').querySelectorAll=()=>[closers[0],...els.get('carList').children,els.get('driveBtn')];for(let c of closers)c.focus=()=>{doc.activeElement=c;};els.get('garage').querySelector=()=>closers[0];
 let now=1500,next=null,liveRenderer=null;win.performance={now:()=>now};const vals=new Map(desktop?[['coastline-v1','broken json']]:forceFallback?[['coastline-v1',JSON.stringify({steering:'manual',...(mode==='compat-pref'?{quality:'compat',cinematic:'off',resolution:'720'}:{})})]]:[]);const prefs={getItem:k=>vals.get(k)||null,setItem:(k,v)=>vals.set(k,v)};
 class FakeRenderer {
  constructor({canvas}={}){
   this.canvas=canvas;launches++;if(forceDenied)throw Error('deliberately unavailable for compatibility test');
   this.info={render:{calls:1,triangles:0}};this.shadowMap={enabled:false,type:null,autoUpdate:true,needsUpdate:false};
   this.autoClear=true;this.ratio=1;this._renderTarget=null;this._clearColor=new T.Color(0x000000);this._clearAlpha=1;
   this._viewport=new T.Vector4(0,0,canvas?.width||0,canvas?.height||0);this._scissor=new T.Vector4(0,0,canvas?.width||0,canvas?.height||0);this._scissorTest=false;
   this._bufWidth=canvas?.width||0;this._bufHeight=canvas?.height||0;this.extensions={has:()=>false};this.reflectionRenders=0;this.clearCalls=0;this.renderTargetChanges=0;
   liveRenderer=this;
  }
  getRenderTarget(){return this._renderTarget;}
  setRenderTarget(target){this._renderTarget=target??null;this.renderTargetChanges++;}
  getClearColor(target){return target.copy(this._clearColor);}
  getClearAlpha(){return this._clearAlpha;}
  setClearColor(color,alpha=1){this._clearColor.set(color);this._clearAlpha=alpha;}
  getViewport(target){return target.copy(this._viewport);}
  setViewport(x,y,w,h){if(x?.isVector4)this._viewport.copy(x);else this._viewport.set(x,y,w,h);return this._viewport;}
  getScissor(target){return target.copy(this._scissor);}
  setScissor(x,y,w,h){if(x?.isVector4)this._scissor.copy(x);else this._scissor.set(x,y,w,h);return this._scissor;}
  getScissorTest(){return this._scissorTest;}
  setScissorTest(enable){this._scissorTest=!!enable;}
  getDrawingBufferSize(target){return target.set(this.canvas?.width??this._bufWidth,this.canvas?.height??this._bufHeight);}
  clear(){this.clearCalls++;}
  setPixelRatio(v){this.ratio=v;}
  setSize(w,h){this._viewport.set(0,0,w,h);this._scissor.set(0,0,w,h);this._bufWidth=Math.floor(w*(this.ratio||1));this._bufHeight=Math.floor(h*(this.ratio||1));if(this.canvas){this.canvas.width=this._bufWidth;this.canvas.height=this._bufHeight;}}
  render(scene,cam){
   if(this._renderTarget!==null){this.reflectionRenders++;return;}
   rendered++;const lamp=scene.children.find(o=>o.isSpotLight),ambient=scene.children.find(o=>o.isHemisphereLight),solar=scene.children.find(o=>o.isDirectionalLight),sky=scene.children.find(o=>o.name==='Coastline Atmosphere'),rain=scene.children.find(o=>o.name==='Coastline rain field');const cab=cam.children.find(o=>o.name.startsWith('Cabin'));const body=scene.children.find(o=>o.userData?.typeId&&o.visible&&o.name===carApi.CAR_TYPES.find(c=>c.id===o.userData.typeId)?.name);frameView={fov:cam.fov,cabVisible:!!cab?.visible,viewOffset:!!cam.view?.enabled,position:cam.position.toArray(),pixelRatio:this.ratio,shadowEnabled:this.shadowMap.enabled,casters:scene.children.filter(o=>o.isDirectionalLight&&o.castShadow).length,lamp:lamp?{intensity:lamp.intensity,distance:lamp.distance,angle:lamp.angle,decay:lamp.decay,targetGap:lamp.position.distanceTo(lamp.target.position),pos:lamp.position.toArray(),target:lamp.target.position.toArray()}:null,ambient:ambient?.intensity,fog:scene.fog?{color:scene.fog.color.toArray(),near:scene.fog.near,far:scene.fog.far}:null,sky:sky?{horizon:sky.material.uniforms.horizon.value.toArray(),rain:sky.material.uniforms.rain.value,cover:sky.material.uniforms.cloudCover.value,detail:sky.material.uniforms.detail.value,clock:sky.material.uniforms.cloudClock.value,texture:sky.material.uniforms.cloudNoise.value.uuid}:null,rain:rain?{visible:rain.visible,draw:rain.geometry.drawRange.count,geometry:rain.geometry.uuid,material:rain.material.uuid}:null,solar:solar?{intensity:solar.intensity,color:solar.color.toArray(),dir:solar.position.clone().sub(solar.target.position).normalize().toArray()}:null,body:body?{pos:body.position.toArray(),quat:body.quaternion.toArray(),order:body.rotation.order}:null,mode:'mesh'};
  }
 }
 class FakePM {constructor(){}fromEquirectangular(){return {texture:new T.Texture()}}dispose(){}}
 let liveTraffic=null;class ObservedTraffic extends trafficApi.Traffic{constructor(...args){super(...args);liveTraffic=this;}};const ctx=createContext({THREE:{...T,WebGLRenderer:FakeRenderer,PMREMGenerator:FakePM},...carApi,...roadApi,...worldApi,...trafficApi,Traffic:ObservedTraffic,...controlApi,...driveApi,...wrappedReal,...cameraApi,...reflectApi,...resApi,...wrappedCockpit,...powerApi,...wrappedWeather,...wrappedRain,...hudApi,...fxApi,...perfApi,...soundApi,...soundUi,...tachApi,...garageApi,...impactApi,...bodyApi,...exteriorApi,...contactApi,...shadowApi,...planarApi,...porscheApi,document:doc,window:win,performance:win.performance,location:{search:"",reload(){reloads++}},innerWidth:width,innerHeight:height,devicePixelRatio:desktop?1:3,localStorage:prefs,matchMedia:q=>({matches:!desktop&&String(q).includes('pointer')||systemReduced&&String(q).includes('prefers-reduced-motion'),addEventListener(){},removeEventListener(){}}),requestAnimationFrame:fn=>{next=fn;return 1},cancelAnimationFrame:()=>{next=null},setTimeout:()=>1,clearTimeout(){},console:{...console,warn:(m,...args)=>{if(!String(m).includes('WebGL unavailable'))console.warn(m,...args)}}});
 const bare=s=>s.replace(/^import [^;]+;\s*$/gm,'');if(forceFallback){let cf=bare(source('fallback.js')).replace(/\bexport\s+(?=(?:default\s+)?(?:class|function|const|let|var)\s)/g,'');ctx.CanvasWorld=new Script('(function(){'+cf+';return CanvasWorld})()',{filename:'coastline-fallback-harness.js'}).runInContext(ctx);const real=ctx.CanvasWorld.prototype.render;ctx.CanvasWorld.prototype.render=function(sim,opts){rendered++;frameView={mode:opts.cameraMode,phase:opts.phase,speed:sim.speed,steer:sim.steer,transmission:opts.transmission,weather:opts.weather,chaseStyle:opts.chaseStyle,trafficCount:opts.trafficActors.length};return real.call(this,sim,opts);};}
 const src=source('main.js').replace(/^import [^;]+;\s*$/gm,'');new Script(src,{filename:'coastline-main-harness.js'}).runInContext(ctx);
 const frames=(n,ms=1000/60)=>{for(let i=0;i<n;i++){now+=ms;assert.equal(typeof next,'function','no animation frame scheduled');next(now);}};
 const dbg=()=>win.coastlineDebug(), key=(name,down)=>win.fire(down?'keydown':'keyup',{code:name});
 const show=(id)=>els.get(id).onclick();const select=(id,value)=>{const e=els.get(id);e.value=value;if(typeof e.onchange==='function')e.onchange({target:e});else e.fire('change',{target:e})};
 await flush();assert.equal(els.get('loading').hidden,true,'boot incomplete');if(mode==='compat-pref')assert.equal(launches,0,'explicit compat attempted WebGL');else assert.equal(launches,1);if(forceFallback){assert.equal(hdRequests,0,'compat requested HD car resources');assert.equal(cabinHosts,0,'compatibility allocated cockpit host');assert.equal(dbg().cockpit,null);assert.equal(skyResources,0,'compat allocated sky texture');assert.equal(rainFields,0,'compat allocated rain field');assert.equal(cockpitCounter(),cabinBefore,'compatibility fetched cabin');}if(forceFallback){ok(ctx2dSeen>0&&drawCommands>0,'no 2d rendering');assert.match(badge.textContent,/compatibility/i);assert.equal(dbg().graphics,'compatibility')}else{ok(rendered>0,'initial scene never drawn');assert.equal(dbg().graphics,'WebGL2');assert.equal(skyResources,1);assert.equal(rainFields,1)};assert.equal(dbg().quality,desktop?'high':'low','initial graphics budget');
 const checkFixed=(target)=>{const r=resApi.renderPixelRatio({width,height,mode:target,quality:dbg().quality,mobile:!desktop,devicePixelRatio:desktop?1:3,adaptiveScale:dbg().resolutionScale});const round=forceFallback?Math.round:Math.floor;const got=dbg().buffer;ok(got.width===round(width*r)&&got.height===round(height*r),'wrong framebuffer for '+target+' '+got.width+'×'+got.height+' expected '+round(width*r)+'×'+round(height*r));return [got.width,got.height];};
 if(desktop){assert.equal(dbg().resolution,'1080','desktop default must be 1080 even invalid prefs');assert.deepEqual(checkFixed('1080'),[1920,1080]);frames(70,160);assert.equal(dbg().quality,'low','slow fixed-mode renderer should lower geometry quality');assert.deepEqual(checkFixed('1080'),[1920,1080],'fixed 1080 silently downsampled');show('pauseBtn');show('settingsBtn');select('resolutionSelect','auto');select('qualitySelect','low');closers.find(x=>x.dataset.close==='settings').onclick();closers.find(x=>x.dataset.close==='pause').onclick();frames(130);assert.equal(dbg().quality,'low');}
 else if(mode==='compat-pref'){assert.equal(dbg().resolution,'720','saved fixed compatibility resolution not read');checkFixed('720');}
 else {assert.equal(dbg().resolution,'auto','mobile should default Adaptive');if(!forceFallback)ok(frameView.pixelRatio<=1,'mobile initial pixel budget not capped');else ok(dbg().buffer.width*dbg().buffer.height<1442000,'compat auto exceeded safe pixel cap');}const expectedSteering=forceFallback?'manual':'freeroam';assert.equal(dbg().steering,expectedSteering,'saved/manual preference restored or new driver defaults to freeroam');assert.equal(els.get('steeringSelect').value,expectedSteering,'steering selector matches initial preference');if(mode!=='webgl')assert.equal(JSON.parse(prefs.getItem('coastline-v1')).steering,expectedSteering,'stored steering preference mismatch');if(!forceFallback){show('pauseBtn');show('settingsBtn');select('steeringSelect','assisted');assert.equal(dbg().steering,'assisted');assert.equal(els.get('steeringSelect').value,'assisted');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).steering,'assisted','assisted preference not saved');closers.find(x=>x.dataset.close==='settings').onclick();closers.find(x=>x.dataset.close==='pause').onclick();}
 const prefBefore=mode==='compat-pref'?'off':'on';assert.equal(dbg().cinematic,prefBefore);const fxStyle=els.get('driveView').style;assert.equal(fxStyle['--cinematic-enabled'],prefBefore==='on'&&!systemReduced?'1':'0');const startFov=frameView?.fov;key('KeyW',true);frames(180);assert.ok(dbg().speed*3.6>60&&dbg().distance>2,'acceleration');ok(Number(fxStyle['--speed-meter'])>0&&Number(fxStyle['--speed-meter'])<=1,'speed meter update');ok(Number(fxStyle['--speed-effect'])>0&&Number(fxStyle['--speed-effect'])<=1,'speed dependent effect value');if(!forceFallback)ok(frameView.fov>=startFov-.45&&frameView.fov<=startFov+2.5,'ordinary speed FOV exaggerated');
 show('pauseBtn');const before=dbg();assert.equal(before.overlay,'pause');assert.equal(els.get('hudFps').textContent,'–','pause must invalidate drive FPS');ok(Math.abs(before.y-roadApi.roadY(before.z))<1e-9,'driver pose not synchronized');let drawBefore=rendered;frames(90);assert.equal(dbg().z,before.z,'moved under a pause overlay');assert.equal(dbg().speed,before.speed,'throttle leaked under pause');assert.equal(dbg().simSeconds,before.simSeconds,'paused advanced simulation seconds');assert.equal(dbg().wallSeconds,before.wallSeconds,'paused accrued drive-wall time');ok(rendered-drawBefore<=24,'paused render was not throttled: '+(rendered-drawBefore)+' / 90 draws');show('captureBtn');assert.equal(els.get('snapshotBox').hidden,false,'snapshot panel not revealed');assert.match(els.get('snapshotImage').src,/^data:image\/png;/);assert.equal(els.get('snapshotDownload').href,els.get('snapshotImage').src);assert.match(els.get('snapshotDownload').download,/^coastline-.*\.png$/);assert.equal(dbg().distance,before.distance,'snapshot advanced physics');
 show('settingsBtn');assert.equal(dbg().overlay,'settings');
 // Actual production RAF runs its visual weather clock while the drive clock
 // remains frozen. Validate exact state/scene registration, not just sampler.
 select('weatherSelect','clear');frames(160);assert.equal(dbg().weatherMode,'clear');assert.equal(dbg().weather.rain,0);assert(!dbg().weather.transitioning);
 const frozenWeather=dbg();const objectsBefore=forceFallback?null:{sky:frameView.sky.texture,rain:frameView.rain.geometry,material:frameView.rain.material};
 if(!forceFallback){
   select('qualitySelect','high');await flush();frames(8);
   const expectedClear=weatherApi.sampleAtmosphere(.58+frozenWeather.simSeconds/540,frozenWeather.simSeconds,'clear');
   assert.equal(frameView.fog.near,150*expectedClear.fogNearFactor,'High clear near range changed');
   assert.equal(frameView.fog.far,1050*expectedClear.fogFarFactor,'High clear far range changed');
 }
 select('weatherSelect','rain');assert.equal(dbg().weatherMode,'rain');assert.equal(dbg().weather.rain,0,'weather snapped at selection');assert(dbg().weather.transitioning);
 frames(60);assert(dbg().weather.rain>.12&&dbg().weather.rain<.88,'weather did not progress visually while paused');
 frames(100);const rainy=dbg();assert(!rainy.weather.transitioning);ok(Math.abs(rainy.weather.rain-.88)<1e-9,'rain target failed');
 for(const k of ['speed','z','x','distance','simSeconds','wallSeconds'])assert.equal(rainy[k],frozenWeather[k],'paused weather advanced '+k);
 if(!forceFallback){
   assert.equal(frameView.sky.texture,objectsBefore.sky);assert.equal(frameView.rain.geometry,objectsBefore.rain);assert.equal(frameView.rain.material,objectsBefore.material);
   assert(frameView.rain.visible&&frameView.rain.draw===1350,'high rain pool count');assert.equal(frameView.sky.rain,.88);assert.deepEqual(frameView.fog.color,frameView.sky.horizon);
   const priorFog={...frameView.fog},eye=frameView.position[1];frames(30);
   assert.deepEqual(frameView.fog,priorFog,'fog compounded per frame');
   ok(Math.abs(frameView.position[1]-eye)<1e-8,'frozen camera altitude changed during fog comparison');
   const expected=weatherApi.sampleAtmosphere(.58+frozenWeather.simSeconds/540,frozenWeather.simSeconds,'rain');
   assert.equal(expected.mist,.84,'rain fixture must fully activate marine layer');
   // Rain saturates the marine gate. Compute expected ranges independently
   // from the measured stationary camera eye, sea level and layer scale.
   const height=Math.max(0,eye+11.6),density=Math.pow(Math.E,-height/(28*(1+expected.mist)));
   const oldNear=150*expected.fogNearFactor,oldFar=1050*expected.fogFarFactor;
   const near=oldNear*(1-.38*density),far=oldFar*(1-.20*density);
   ok(Math.abs(frameView.fog.near-near)<1e-8,'High rain altitude-aware near range invalid');
   ok(Math.abs(frameView.fog.far-far)<1e-8,'High rain altitude-aware far range invalid');
   ok(frameView.fog.near>40&&frameView.fog.far>frameView.fog.near&&frameView.fog.near<oldNear&&frameView.fog.far<oldFar,'High rain visibility bounds invalid');
   ok(Number.isFinite(frameView.solar.intensity)&&frameView.solar.intensity>=0,'invalid key light');
   select('qualitySelect','low');await flush();frames(8);
   assert(!frameView.rain.visible&&frameView.rain.draw===0,'low rain drawing');assert.equal(frameView.sky.detail,0);assert.equal(frameView.rain.geometry,objectsBefore.rain);
   assert.equal(frameView.fog.near,125*expected.fogNearFactor,'Low rain near range changed');
   assert.equal(frameView.fog.far,560*expected.fogFarFactor,'Low rain far range changed');
 }
 else {assert.equal(frameView.weather.rain,.88);assert.equal(frameView.weather.mist,.84);}
 select('weatherSelect','clear');frames(160);assert.equal(dbg().weather.rain,0);assert(!dbg().weather.transitioning);assert.equal(JSON.parse(prefs.getItem('coastline-v1')).weather,'clear');
 if(!forceFallback){const expected=weatherApi.sampleAtmosphere(.58+frozenWeather.simSeconds/540,frozenWeather.simSeconds,'clear');assert.equal(frameView.fog.near,125*expected.fogNearFactor,'Low clear near range changed');assert.equal(frameView.fog.far,560*expected.fogFarFactor,'Low clear far range changed');}
 select('hudSelect','immersive');assert.equal(els.get('driveView').dataset.showSpeed,'no');assert.equal(els.get('driveView').dataset.showTrip,'no');select('hudSelect','adaptive');assert.equal(els.get('driveView').dataset.showSpeed,'yes');assert.equal(els.get('pauseDistance').textContent,els.get('distance').textContent);
 select('driftCameraSelect','off');assert.equal(dbg().driftCameraMode,'off');select('driftCameraSelect','on');assert.equal(dbg().driftCameraMode,'on');

 select('resolutionSelect','1080');const p1080=checkFixed('1080');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).resolution,'1080');assert.match(els.get('renderInfo').textContent,new RegExp(p1080[0]+'×'+p1080[1]));
 select('resolutionSelect','720');const p720=checkFixed('720');ok(p720[0]*p720[1]<p1080[0]*p1080[1],'720 target did not reduce framebuffer');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).resolution,'720');
 [width,height]=[height,width];win.fire('resize');const rotated=checkFixed('720');ok(Math.abs(rotated[0]-p720[1])<=1&&Math.abs(rotated[1]-p720[0])<=1,'orientation changed shape');select('resolutionSelect','1080');checkFixed('1080');[width,height]=[height,width];win.fire('resize');checkFixed('1080');select('resolutionSelect','auto');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).resolution,'auto');if(forceFallback)ok(dbg().buffer.width*dbg().buffer.height<1442000,'compat auto pixel cap');
 assert.equal(els.get('snapshotBox').hidden,true,'snapshot preview leaked settings');assert.equal(els.get('snapshotImage').src,undefined);assert.equal(els.get('snapshotDownload').href,undefined);select('cinematicSelect','off');assert.equal(dbg().cinematic,'off');assert.equal(fxStyle['--cinematic-enabled'],'0');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).cinematic,'off');select('cinematicSelect','on');assert.equal(dbg().cinematic,'on');assert.equal(fxStyle['--cinematic-enabled'],systemReduced?'0':'1','system-reduced motion override');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).cinematic,'on');
 if(!forceFallback){select('qualitySelect','high');await flush();frames(8);assert.equal(dbg().hdCar,true,'high should load real car');ok(frameView.shadowEnabled&&frameView.casters===1,'high directional shadow not enabled');select('qualitySelect','low');await flush();frames(8);assert.equal(dbg().hdCar,false,'performance should use procedural car');ok(!frameView.shadowEnabled&&!frameView.casters,'performance left expensive shadows on');}select('timeSelect','night');frames(12);if(!forceFallback){ok(frameView.lamp.intensity>=700&&frameView.lamp.distance>=80&&frameView.lamp.angle<.5&&frameView.lamp.decay>1,'night lamp weak/invalid');ok(frameView.lamp.targetGap>16&&frameView.lamp.targetGap<27,'headlight aim outside road near range');const lp=frameView.lamp.pos,lt=frameView.lamp.target;ok(Math.abs(lp[1]-roadApi.roadY(lp[2])-.55)<.00001&&Math.abs(lt[1]-roadApi.roadY(lt[2])-.04)<.00001,'headlight does not track slope');ok(frameView.ambient>=.5,'night ambient too weak');}else assert.equal(frameView.phase,.93);select('timeSelect','day');frames(12);if(!forceFallback)assert.equal(frameView.lamp.intensity,0,'day consumes headlight glare');else assert.equal(frameView.phase,.50);select('timeSelect','golden');select('steeringSelect','assisted');assert.equal(dbg().steering,'assisted');select('steeringSelect','manual');assert.equal(dbg().steering,'manual');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).steering,'manual','manual preference not saved');assert.match(els.get('timeOfDay').textContent,/^Golden hour · Clear/);
 select('trafficSelect','light');const light=dbg().traffic;select('trafficSelect','busy');const busy=dbg().traffic;select('trafficSelect','normal');const normal=dbg().traffic;
 closers.find(x=>x.dataset.close==='settings').onclick();assert.equal(dbg().overlay,'pause');closers.find(x=>x.dataset.close==='pause').onclick();assert.equal(dbg().overlay,null);const coastSpeed=dbg().speed;frames(30);ok(dbg().speed<=coastSpeed,'held throttle resumed after modal');key('KeyW',false);
 // Mode selection and actual keyboard/pointer input, including stale keys and
 // cancellation. The independent Sport suite verifies precise slide physics.
 show('pauseBtn');show('settingsBtn');select('steeringSelect','drift');assert.equal(dbg().steering,'drift');assert(!els.get('handbrakeBtn').hidden);const modal=dbg();key('KeyW',true);key('Space',true);frames(30);assert.equal(dbg().z,modal.z);assert.equal(dbg().drift.handbrake,0);key('KeyW',false);key('Space',false);
 closers.find(x=>x.dataset.close==='settings').onclick();closers.find(x=>x.dataset.close==='pause').onclick();key('KeyW',true);frames(60);key('KeyW',false);key('KeyA',true);key('Space',true);frames(18);assert(dbg().drift.active&&dbg().drift.handbrake>.8&&Number.isFinite(dbg().drift.slipAngle),'Space did not engage Sport pressure');key('Space',false);key('KeyA',false);buttons.handbrake.fire('pointerdown',{pointerType:'touch',pointerId:21});frames(12);assert(dbg().drift.handbrake>.8,'touch handbrake not wired');win.fire('pointercancel',{pointerId:21});frames(60);assert(dbg().drift.handbrake<.01,'canceled touch left pressure');
 show('pauseBtn');show('settingsBtn');select('steeringSelect','manual');assert(!dbg().drift.active&&!dbg().drift.drifting&&dbg().drift.slipAngle===0&&dbg().drift.handbrake===0);assert(els.get('handbrakeBtn').hidden);select('chaseStyleSelect','close');assert.equal(dbg().chaseStyle,'close');
 closers.find(x=>x.dataset.close==='settings').onclick();closers.find(x=>x.dataset.close==='pause').onclick();
 show('cameraBtn');frames(2);assert.equal(dbg().camera,'chase');assert.equal(dbg().chaseStyle,'wide');show('cameraBtn');frames(2);assert.equal(dbg().camera,'cockpit');if(!forceFallback){assert.equal(frameView.cabVisible,true,'cockpit not drawn before garage');for(let j=0;j<24&&dbg().cockpit?.pending;j++)await flush();ok(dbg().cockpit.active==='low'||dbg().cockpit.active==='high','real cabin not loaded into WebGL host: '+JSON.stringify(dbg().cockpit));}else{assert.equal(frameView.mode,'cockpit');assert.ok(recentText.includes(String(Math.round(frameView.speed*3.6)))&&recentText.includes('KM/H  ·  '+frameView.transmission.gear),'fallback cockpit did not draw live speed/gear');key('KeyD',true);frames(5);key('KeyD',false);ok(recentRot.some(a=>Math.abs(a)>.015&&Math.abs(a)<=.48),'fallback wheel not responsive');}
 show('garageBtn');await flush();frames(3);assert.ok(liveTraffic.actors.every(a=>!a.model.visible),'garage traffic occludes preview');if(forceFallback)assert.equal(frameView.trafficCount,0,'compat garage rendered road traffic');assert.equal(dbg().hdCar,!forceFallback,'garage should preview detail except compat');if(!forceFallback){assert.equal(frameView.cabVisible,false,'garage rendered cockpit');assert.equal(frameView.viewOffset,true,'garage projection should frame the vehicle outside panel');}assert.equal(els.get('game').inert,true,'background canvas must not steal focus');assert.equal(els.get('hud').inert,true);const lastFocus=els.get('driveBtn');lastFocus.focus();doc.fire('keydown',{code:'Tab'});assert.equal(doc.activeElement,closers[0]);doc.fire('keydown',{code:'Tab',shiftKey:true});assert.equal(doc.activeElement,lastFocus);const rows=els.get('carList').children;assert.equal(rows.length,carApi.GARAGE_CAR_TYPES.length);const legacyIndex=carApi.GARAGE_CAR_TYPES.findIndex(c=>c.id==='suv');rows[legacyIndex].focus();rows[legacyIndex].onclick();assert.equal(doc.activeElement,els.get('carList').children[legacyIndex],'selected garage card should retain focus');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).car,'suv');await flush();assert.equal(dbg().hdCar,!forceFallback,'selected model preview');show('driveBtn');await flush();assert.ok(liveTraffic.actors.every(a=>a.model.visible===a.active),'garage resume failed to restore exact active traffic visibility');assert.equal(dbg().overlay,null);if(!forceFallback)assert.equal(dbg().hdCar,false,'performance drive should drop garage detail');frames(3);assert.equal(dbg().camera,'cockpit','garage lost saved cockpit preference');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).camera,'cockpit');if(!forceFallback){assert.equal(frameView.cabVisible,true,'cockpit view was not restored');assert.equal(frameView.viewOffset,false,'garage projection leaked into driving');}else assert.equal(frameView.mode,'cockpit','fallback lost cockpit state');show('cameraBtn');assert.equal(dbg().camera,'chase');assert.equal(dbg().chaseStyle,'close');
 key('KeyW',true);frames(89);const hiddenState=dbg(),hiddenDist=hiddenState.distance;doc.hidden=true;doc.visibilityState='hidden';doc.fire('visibilitychange');frames(3,20_000);assert.equal(dbg().distance,hiddenDist);assert.equal(dbg().simSeconds,hiddenState.simSeconds);assert.equal(dbg().wallSeconds,hiddenState.wallSeconds);doc.hidden=false;doc.visibilityState='visible';doc.fire('visibilitychange');frames(1,60_000);assert.ok(dbg().distance-hiddenDist<2,'giant catchup on return');ok(dbg().simSeconds-hiddenState.simSeconds<.04&&dbg().wallSeconds-hiddenState.wallSeconds<.04,'giant wall-clock catchup on foreground');key('KeyW',false);
 show('pauseBtn');const trip=dbg().distance;show('resetBtn');assert.equal(dbg().overlay,null);assert.equal(dbg().speed,0);assert.equal(dbg().distance,trip);ok(Math.abs(dbg().y-roadApi.roadY(dbg().z))<1e-9,'reset lost elevation');ok(Math.abs(dbg().x-roadApi.roadX(dbg().z)-5.25)<1e-5,'reset off road');assert(!dbg().drift.active&&!dbg().drift.drifting&&dbg().drift.handbrake===0);assert.equal(dbg().transmission.gear,1);
 if(!forceFallback){show('pauseBtn');show('settingsBtn');select('qualitySelect','auto');await flush();closers.find(x=>x.dataset.close==='settings').onclick();closers.find(x=>x.dataset.close==='pause').onclick();}for(const hz of [30,60,120]){const before=dbg();frames(hz*2,1000/hz);const after=dbg();ok(Math.abs(after.wallSeconds-before.wallSeconds-2)<.004&&Math.abs(after.simSeconds-before.simSeconds-2)<=.04,'elapsed seconds depended on render Hz '+hz);}
 const longBefore=dbg();frames(75,160);if(!forceFallback){if(desktop)assert.equal(dbg().quality,'low','sustained slow frames did not trial Low');else{ok(dbg().resolutionScale<.99&&dbg().resolutionScale>=.47,'adaptive resolution failed to respond to sustained slow frames');ok(frameView.pixelRatio<.90,'reduced resolution not applied to renderer');}}frames(65,160);await flush();const longAfter=dbg();ok(Math.abs(longAfter.wallSeconds-longBefore.wallSeconds-22.4)<.008&&Math.abs(longAfter.simSeconds-longBefore.simSeconds-22.4)<.05,'ordinary slow frames diluted simulated time');ok(Math.abs(longAfter.droppedSeconds-longBefore.droppedSeconds)<.003,'within-catchup slow rendering dropped time');
 assert.equal(els.get('hudFps').textContent,els.get('fps').textContent,'visible counter must match actual measured display');assert.equal(els.get('fpsBadge').hidden,false);const measured=Number(els.get('fps').textContent);ok(measured>=5&&measured<=7,'6.25 fps wall clock reported as '+measured);if(!forceFallback){assert.equal(dbg().resolutionScale,1,'unhelpful reduction not reverted');assert.equal(dbg().quality,desktop?'high':'low','unhelpful quality trial not reverted');}if(forceFallback)ok(drawCommands>400,'insufficient actual 2d projection commands');
 const stallA=dbg();frames(1,1000);const stallB=dbg();ok(Math.abs(stallB.wallSeconds-stallA.wallSeconds-1)<.005&&Math.abs(stallB.simSeconds-stallA.simSeconds-.30)<=.04&&Math.abs(stallB.droppedSeconds-stallA.droppedSeconds-.70)<.005,'long stall cap/telemetry misreported');diagnostics.push('Production '+(forceFallback?'compatibility loop (real projection, mock Canvas2D):':'WebGL loop (mock drawing backend):')+' drive/pause/reset/garage/cockpit/preferences, modal focus, manual steering persistence, paused-render throttle and background recovery passed. Mobile low graphics traffic counts Light/Normal/Busy: '+[light,normal,busy].join('/')+'.');
 {// Free roam through the real settings, keyboard, loop, traffic and renderer.
  const back=s=>closers.find(x=>x.dataset.close===s).onclick(),rel=()=>{const d=dbg(),a=d.heading-Math.atan(roadApi.roadSlope(d.z));return Math.atan2(Math.sin(a),Math.cos(a));};
  show('pauseBtn');show('settingsBtn');select('trafficSelect','light');select('steeringSelect','freeroam');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).steering,'freeroam');back('settings');show('resetBtn');
  assert.equal(dbg().routeFacing,1);const trip=dbg().distance;key('KeyA',true);let n=0;for(;Math.abs(rel())<3&&n<1800;n++){key('KeyW',dbg().speed<3.6);frames(1);}
  key('KeyA',false);ok(n<1800&&dbg().routeFacing===-1,'keyboard U-turn did not complete');
  const paused=dbg();show('pauseBtn');frames(20);assert.equal(dbg().z,paused.z);assert.equal(dbg().heading,paused.heading);back('pause');
  const z=dbg().z;for(let i=0;i<300;i++){const d=dbg(),e=rel(),err=e-Math.sign(e)*Math.PI+.12*(d.offset+5.25);key('KeyW',d.speed<9);key('KeyD',err>.04);key('KeyA',err<-.04);frames(1);}
  for(const k of ['KeyW','KeyA','KeyD'])key(k,false);ok(dbg().z>z+10,'did not drive back along +z');ok(dbg().distance>trip,'trip did not grow');
  show('pauseBtn');show('resetBtn');ok(dbg().speed===0&&dbg().routeFacing===-1&&Math.abs(dbg().offset+5.25)<1e-6&&Math.abs(rel())>3.14,'reset lost return direction');
  key('KeyS',true);frames(60);ok(dbg().reversing&&(forceFallback||els.get('gear').textContent==='R'),'held brake did not engage reverse');key('KeyS',false);
  show('pauseBtn');show('settingsBtn');select('steeringSelect','manual');ok(dbg().speed===0&&!dbg().reversing&&dbg().routeFacing===1&&Math.abs(rel())<1e-9&&Math.abs(dbg().offset-5.25)<1e-6,'leaving free roam did not restore the original direction');
  select('trafficSelect','normal');back('settings');back('pause');const m=dbg().z;key('KeyW',true);frames(60);key('KeyW',false);ok(dbg().z<m,'manual no longer drives forward');
 }
 if(!forceFallback){// Context changes during an active adaptive trial, through production wiring.
  const baseQuality=desktop?'high':'low',active=()=>desktop?dbg().quality==='low':dbg().resolutionScale<.99;
  const startTrial=async()=>{select('qualitySelect','auto');await flush();frames(60,160);ok(active(),'no adaptive trial to interrupt');};
  const restored=label=>{assert.equal(dbg().quality,baseQuality,label+' left trial quality');assert.equal(dbg().resolutionScale,1,label+' left trial scale');};
  await startTrial();show('pauseBtn');closers.find(x=>x.dataset.close==='pause').onclick();ok(active(),'plain pause cancelled the trial');
  win.fire('resize');ok(active(),'unchanged viewport cancelled the trial');
  width+=40;win.fire('resize');restored('viewport');width-=40;win.fire('resize');
  await startTrial();show('cameraBtn');restored('camera');show('cameraBtn');show('cameraBtn');assert.equal(dbg().camera,'chase');assert.equal(dbg().chaseStyle,'close');
  for(const [id,value,back] of [['trafficSelect','light','normal'],['resolutionSelect','720','auto'],['weatherSelect','rain','clear'],['timeSelect','night','golden']]){await startTrial();select(id,value);restored(id);select(id,back);}
  const garageCar=id=>{show('garageBtn');els.get('carList').children[carApi.GARAGE_CAR_TYPES.findIndex(c=>c.id===id)].onclick();};
  const original=JSON.parse(prefs.getItem('coastline-v1')).car;await startTrial();garageCar(carApi.GARAGE_CAR_TYPES.find(c=>c.id!==original).id);restored('car');garageCar(original);show('driveBtn');await flush();
  select('qualitySelect','auto');await flush();
  if(liveRenderer&&liveRenderer.reflectionRenders>0){
   const vp=new T.Vector4(),sc=new T.Vector4(),cc=new T.Color();
   assert.equal(liveRenderer.getRenderTarget(),null,'reflection capture leaked render target');
   assert.equal(liveRenderer.getScissorTest(),false,'reflection capture leaked scissor test');
   assert.equal(liveRenderer.autoClear,true,'reflection capture leaked autoClear');
   assert.equal(liveRenderer.getClearAlpha(),1,'reflection capture leaked clear alpha');
   assert.ok(liveRenderer.getClearColor(cc).equals(new T.Color('#b9d9ed')),'reflection capture leaked clear color');
   assert.equal(liveRenderer.shadowMap.autoUpdate,false,'reflection capture leaked shadowMap.autoUpdate');
   liveRenderer.getViewport(vp);liveRenderer.getScissor(sc);
   ok(vp.z>0&&vp.w>0&&sc.z>0&&sc.w>0,'reflection capture leaked invalid viewport/scissor');
  }
 }
 if(desktop){
  const canvas=els.get('game'),pause=els.get('pauseBtn'),camera=els.get('cameraBtn'),[garageX,pauseX,resume,settingsX]=closers;
  resume.id='resumeBtn';
  const trigger=(b,detail)=>{b.focus();b.onclick({detail})};
  const shouldFocus=(el,msg)=>assert.equal(doc.activeElement,el,msg);
  trigger(pause,1);trigger(els.get('settingsBtn'),1);select('steeringSelect','drift');trigger(settingsX,1);
  assert.equal(dbg().overlay,'pause','closing settings returned prematurely to road');
  trigger(resume,1);shouldFocus(canvas,'pointer Resume left the Pause button focused');
  const hb=win.fire('keydown',{code:'Space',target:doc.activeElement});assert.equal(hb.defaultPrevented,true,'gameplay Space not consumed');
  win.fire('keydown',{code:'KeyA',target:canvas});frames(3);assert.ok(dbg().drift.handbrake>.12,'actual physics did not receive handbrake after Resume');
  win.fire('keyup',{code:'Space',target:canvas});win.fire('keyup',{code:'KeyA',target:canvas});
  trigger(pause,1);trigger(pauseX,1);shouldFocus(canvas,'pointer close should hand control to road');
  trigger(pause,0);trigger(pauseX,0);shouldFocus(pause,'keyboard close should restore original opener');
  trigger(pause,0);doc.fire('keydown',{code:'Escape'});shouldFocus(pause,'Escape should restore original opener');
  trigger(pause,0);trigger(resume,0);shouldFocus(canvas,'explicit keyboard Resume should hand control to road');
  trigger(camera,1);shouldFocus(canvas,'pointer camera left the HUD focused');
  trigger(camera,0);shouldFocus(camera,'keyboard camera should keep native button focus');
  const browserButton={dataset:{},closest(){return this},matches(){return false}};
  const native=win.fire('keydown',{code:'Space',target:browserButton});assert.equal(native.defaultPrevented,false,'native button lost keyboard activation');
  trigger(els.get('garageBtn'),1);trigger(garageX,1);shouldFocus(canvas,'pointer garage close returned to HUD');
  trigger(els.get('garageBtn'),0);trigger(els.get('driveBtn'),0);shouldFocus(canvas,'explicit Drive should focus road');
  trigger(pause,1);trigger(els.get('resetBtn'),1);shouldFocus(canvas,'Reset should focus road');
  assert.equal(dbg().drift.handbrake,0,'held handbrake leaked through reset and overlay cycle');
  diagnostics.push('Road-focus regression: actual handlers and physics passed pointer/keyboard Resume, X, Escape, modal nesting, cameras, Drive and Reset; native HUD Space left unconsumed.');
 }
 assert.equal(dbg().performanceInspector.enabled,false,'inspector not off by default');assert.equal(els.get('perfInspector').hidden,true);
 show('pauseBtn');show('settingsBtn');if(!forceFallback)select('qualitySelect','low');select('resolutionSelect','720');select('performanceInspectorSelect','on');select('fpsCounterSelect','off');assert.equal(els.get('fpsBadge').hidden,true);select('fpsCounterSelect','on');assert.equal(els.get('fpsBadge').hidden,false);
 assert.equal(JSON.parse(prefs.getItem('coastline-v1')).performanceInspector,'on');assert.equal(els.get('perfInspector').hidden,true,'paused inspector visible');
 closers.find(x=>x.dataset.close==='settings').onclick();closers.find(x=>x.dataset.close==='pause').onclick();frames(45);let perf=dbg().performanceInspector;
 assert.ok(perf.enabled&&perf.state==='active'&&perf.frame.n>=20&&Math.abs(perf.fps-60)<.1,'actual loop inspector cadence '+JSON.stringify(perf));assert.equal(perf.meta.width,dbg().buffer.width);assert.equal(perf.meta.height,dbg().buffer.height);
 assert.equal(els.get('perfInspector').hidden,false);assert.match(els.get('perfInspector').textContent,/60\.0 FPS/);assert.equal(perf.gpu.n,0);
 doc.hidden=true;doc.visibilityState='hidden';doc.fire('visibilitychange');assert.equal(els.get('hudFps').textContent,'–','hidden must invalidate drive FPS');frames(1,15000);assert.equal(dbg().performanceInspector.state,'hidden');assert.equal(els.get('perfInspector').hidden,true);
 doc.hidden=false;doc.visibilityState='visible';doc.fire('visibilitychange');frames(1,15000);assert.equal(dbg().performanceInspector.frame.n,0,'hidden gap polluted active frame cadence');assert.equal(els.get('hudFps').textContent,'–','first resumed frame must not report stale FPS');frames(35);
 show('pauseBtn');show('settingsBtn');select('performanceInspectorSelect','off');assert.equal(dbg().performanceInspector.enabled,false);assert.equal(els.get('perfInspector').hidden,true);assert.equal(JSON.parse(prefs.getItem('coastline-v1')).performanceInspector,'off');
 const reloadBefore=reloads;select('qualitySelect',mode==='compat-pref'?'auto':'compat');assert.equal(reloads,reloadBefore+1,'changing compatibility must reload renderer once');assert.equal(JSON.parse(prefs.getItem('coastline-v1')).quality,mode==='compat-pref'?'auto':'compat');if(forceFallback){assert.equal(hdRequests,0,'2D requested HD car');assert.equal(cabinHosts,0,'2D created cabin host');assert.equal(cockpitCounter(),cabinBefore,'2D fetched cockpit GLB');}await flush();ok(light<normal&&normal<busy,'All density choices must still work on mobile low graphics; got Light/Normal/Busy '+[light,normal,busy].join('/'));
});
console.log('\n'+diagnostics.join('\n')+'\n'+count+' tests passed; '+failed+' failed.');
globalThis.fetch=actualFetch;if(oldBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=oldBitmap;if(oldSelf===undefined)delete globalThis.self;else globalThis.self=oldSelf;
if(failed)process.exitCode=1;
