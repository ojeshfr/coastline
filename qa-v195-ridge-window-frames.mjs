import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import * as current from './docs/ridge-market.js';
import {reverseV191RailWorld} from './qa-support/v191-rail-world-pin.mjs';
import {assertRailLaps,normalizedRailGeometry} from './qa-support/v191-rail-lap-normalize.mjs';
const SHA=b=>createHash('sha256').update(b).digest('hex'),worldURL=new URL('./docs/world.js',import.meta.url),ridgeURL=new URL('./docs/ridge-market.js',import.meta.url),oracleURL=new URL('./qa-support/v188-ridge-market.js',import.meta.url);
const base=readFileSync(oracleURL),now=readFileSync(ridgeURL),world=readFileSync(worldURL);
assert.equal(SHA(base),'b70e95b1ffda50fce7e7ad25369a9eb9b558cfceeca0a76f63e102fb2a50cc62');
assert.equal(SHA(now),'f0750dae89109b5096dd2aac1db8a6738c5d7dafc392aaeaa3a99fc847dc92a6');
assert.equal(SHA(world),'30e5d6f0de6ba51f28ce2d137f902b4d2e5b085840d3e8c292f1e13f1a1248cb','exact V191 world under V195 ridge candidate');
const originalWorld=reverseV191RailWorld(world.toString('utf8'));
assert.equal(SHA(originalWorld),'9e52ff9f6a2a4bc8a3efe69ccb3020e3ba4c8d80a8fa364eeaca9560eb920d5b','independently restored original V188 world');
const railURL=new URL('./qa-support/v188-rail-profile.js',import.meta.url);
assert.equal(SHA(readFileSync(railURL)),'38c5735a709bad558a07f1b334cdf0f404014b6c8332b8462a406170ffd369e2','exact V188 rail oracle');
assert.equal(SHA(readFileSync(new URL('./docs/rail-profile.js',import.meta.url))),'6082f4e8bd3e43d61a34f60fea658c8ad4f7aa6e45395b85079e61828e7f624d','exact signed-zero V191 rail');
const unique=(s,a,b)=>{assert.equal(s.split(a).length,2);return s.replace(a,b);};
const oldCode=now.toString(),start=oldCode.indexOf('// Proud timber/metal glazing members'),end=oldCode.indexOf('export function buildRidgeMarket(',start);
assert(start>=0&&end>start);
let inverse=oldCode.slice(0,start)+oldCode.slice(end);
inverse=unique(inverse,'  const windowFrames = mobile ? null : addRidgeWindowFrames(b, plan.buildings, tint, firstI);\n','');
inverse=unique(inverse,'    ...(windowFrames && windowFrames.triangles ? { windowFrames } : {}),\n','');
assert.deepEqual(Buffer.from(inverse),base,'strict inverse restores exact old source bytes');
const absolute=(s,url)=>s.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const baseModule=data(absolute(base.toString(),ridgeURL)),old=await import(baseModule);
const oldWorld=unique(world.toString(),"from './ridge-market.js';","from '"+baseModule+"';");
const exportsCode='\nexport {Batch,drawTerrain,tileSurface,roadX,roadSlope,h2,box,tint,mult,makeTile};';
const A=await import(data(absolute(oldWorld,worldURL)+exportsCode)),B=await import(data(absolute(world.toString(),worldURL)+exportsCode));
const rawV188=unique(unique(originalWorld,"from './ridge-market.js';","from '"+baseModule+"';"),"from './rail-profile.js';","from '"+railURL.href+"';");
const C=await import(data(absolute(rawV188,worldURL)+exportsCode));
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const host=quality=>({quality,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshLambertMaterial({side:T.DoubleSide})]))});
const cleanInfo=info=>{const {windowFrames,vertexCount,triangles,...rest}=info;return rest;};
const eq=(a,b,label)=>assert.deepEqual(a,b,label);
const variants=['high','low'],stats=[];
function oldPanes(plan){
 const groups={storefronts:[],upperFront:[],upperSide:[]};
 for(const s of plan.buildings){
  if(s.arcade){
   const n=s.d>11.4?3:2,span=s.d-1.4,w=Math.min(2.9,span/n-0.72)*.8;
   for(let j=0;j<n;j++)groups.storefronts.push({s,side:0,u:-span/2+span*(j+.5)/n,y:s.yFloor+2.42*.58,w,h:2.42*.55,plane:-s.w/2-.075,bar:.08,cross:.065,offset:.30});
  }
  if(s.tier!==0)continue;
  for(let f=1;f<s.floors;f++){
   const y=s.yFloor+s.floorH+(f-1)*s.upperH+1.36,n=s.d>11.8?3:2,span=s.d-2.6;
   for(let k=0;k<n;k++)groups.upperFront.push({s,side:0,u:-span/2+span*k/(n-1),y,w:.8,h:1.02,plane:-s.w/2-.115,bar:.06,cross:.055,offset:0});
   for(const side of [-1,1])groups.upperSide.push({s,side,u:-s.w*.16,y,w:.72,h:.96,plane:side*(s.d/2+.11),bar:.06,cross:.055,offset:0});
  }
 }
 return groups;
}
const coord=(p,u,y)=>{const {s,side,plane}=p,x=side?u:plane,z=side?plane:u;return [s.x+x*s.co+z*s.si,y,s.z-x*s.si+z*s.co];};
const expectedRects=p=>{
 const {u,y,w,h,bar,cross,offset}=p,a=u-w/2,b=u+w/2,lo=y-h/2,hi=y+h/2,l=u-bar/2,r=u+bar/2,bot=y+offset-cross/2,top=y+offset+cross/2;
 return [[l,r,lo,hi],[a,l,bot,top],[r,b,bot,top]].map(([a,b,c,d])=>{const q=[coord(p,a,c),coord(p,b,c),coord(p,b,d),coord(p,a,d)];return p.side<0?q.reverse():q;});
};
function normalize(g,frame){
 const dv=frame.v1-frame.v0,out={};for(const [k,a]of Object.entries(g.attributes)){
  const t=new a.array.constructor(a.array.length-dv*a.itemSize),start=frame.v0*a.itemSize,end=frame.v1*a.itemSize;
  t.set(a.array.subarray(0,start));t.set(a.array.subarray(end),start);out[k]=t;
 }
 const ix=g.index.array;const indices=[...ix.slice(0,frame.i0),...ix.slice(frame.i1)].map(i=>{assert(i<frame.v0||i>=frame.v1,'unrelated index uses a frame vertex');return i>=frame.v1?i-dv:i;});
 return {attrs:out,indices};
}
const sameAll=(a,b,label)=>{
 eq(Object.keys(a.attributes),Object.keys(b.attributes),label+' attribute names');
 for(const k of Object.keys(a.attributes)){assert.equal(a.attributes[k].itemSize,b.attributes[k].itemSize);eq(a.attributes[k].array,b.attributes[k].array,label+' '+k);}
 eq(a.index.array,b.index.array,label+' indices');eq(a.drawRange,b.drawRange,label+' drawRange');
};
for(const quality of variants)for(const id of [-23,-24]){
 const mobile=quality==='low',z0=id*192,terrain={mobile,ground:new B.Batch(),road:new B.Batch()};B.drawTerrain(terrain,z0,mobile);
 const surface=(x,z)=>B.tileSurface(terrain,z0,x,z),ctx={roadX:B.roadX,roadSlope:B.roadSlope,surface,h2:B.h2,box:B.box,tint:B.tint,mult:B.mult};
 const scratch=module=>{const prop=new B.Batch(!mobile),tile={prop,plants:[]},info=module.buildRidgeMarket(tile,id,mobile,ctx);return {prop,info,plants:tile.plants};};
 const a=scratch(old),b=scratch(current),f=b.info.windowFrames;
 eq(cleanInfo(a.info),cleanInfo(b.info),'all old plan/furnishing identities and ranges');eq(a.plants,b.plants,'plant identities');
 for(const k of ['p','c','u','i','stone'])if(a.prop[k])eq(b.prop[k].slice(0,a.prop[k].length),a.prop[k],k+' old exact raw prefix');
 if(mobile){eq(a.info,b.info,'Low complete metadata unchanged');for(const k of ['p','c','u','i','stone'])eq(a.prop[k],b.prop[k],'Low complete raw '+k);}
 else{
  assert(f&&f.triangles>0&&f.triangles<=300);assert.equal(f.v0,a.prop.p.length/3);assert.equal(f.i0,a.prop.i.length);
  assert.equal(f.v1-f.v0,f.triangles*2);assert.equal(f.i1-f.i0,f.triangles*3);assert.equal(b.info.triangles-a.info.triangles,f.triangles);assert.equal(b.info.vertexCount-a.info.vertexCount,f.v1-f.v0);
  const groups=oldPanes(old.planRidgeMarketChunk(id,{surface,roadX:B.roadX,roadSlope:B.roadSlope,h2:B.h2}));
  const chosen=[];let remaining=Math.min(300,current.RIDGE_MARKET_HIGH_CHUNK_TRIANGLES-a.info.triangles);
  for(const k of ['storefronts','upperFront','upperSide']){
   const count=groups[k].length,selected=count*6<=remaining;assert.equal(f[k],selected?count:0,'whole frontage group only');
   if(selected){remaining-=count*6;chosen.push(...groups[k]);}
  }
  assert(f.storefronts>0&&f.upperFront>0,'actual street storefront and upper frontage must be visibly treated');
  assert.equal(f.triangles,chosen.length*6);
  const ag=a.prop.geo(),bg=b.prop.geo(),meshA=new T.Mesh(ag,new T.MeshBasicMaterial({side:T.DoubleSide})),meshB=new T.Mesh(bg,meshA.material);
  meshA.updateMatrixWorld(true);meshB.updateMatrixWorld(true);let probeCount=0;
  for(let i=0;i<chosen.length;i++){
   const p=chosen[i],rects=expectedRects(p);let color=new T.Color(i<f.storefronts?0x5f584b:0xc1b4a0).toArray();
   for(let j=0;j<3;j++){
    const vv=f.v0+i*12+j*4,ii=f.i0+i*18+j*6,q=rects[j];
    eq(b.prop.i.slice(ii,ii+6),[0,1,3,1,2,3].map(x=>vv+x),'exact welded cross geometry quad');
    for(let k=0;k<4;k++){
     const actual=b.prop.p.slice((vv+k)*3,(vv+k+1)*3);
     assert(actual.every((x,n)=>Math.abs(x-q[k][n])<1e-9),'actual pane-local frame position');
     eq(b.prop.c.slice((vv+k)*3,(vv+k+1)*3),color,'muted known frame color');eq(b.prop.stone.slice((vv+k)*3,(vv+k+1)*3),[0,0,0],'no new material tag');
    }
    const normal=p.side?new T.Vector3(p.s.si*p.side,0,p.s.co*p.side):new T.Vector3(-p.s.co,0,p.s.si);
    const A0=new T.Vector3(...q[0]),C0=new T.Vector3(...q[1]),D0=new T.Vector3(...q[2]),E0=new T.Vector3(...q[3]);
    assert(C0.clone().sub(A0).cross(E0.clone().sub(A0)).normalize().dot(normal)>.99999,'outward winding');
    for(const [u,v] of [[.5,.5],[.18,.18],[.82,.82]]){
     const center=A0.clone().lerp(C0,u).lerp(E0.clone().lerp(D0,u),v);
     const ray=new T.Raycaster(center.clone().addScaledVector(normal,.04),normal.clone().negate(),0,.10);
     const before=ray.intersectObject(meshA,false)[0],after=ray.intersectObject(meshB,false)[0];
     assert(before&&after,'actual old pane and new frame ray hits required');
     assert(Math.abs(before.distance-.055)<.0015,'old pane must physically support frame 15mm proud');
     assert(Math.abs(after.distance-.04)<.0015,'actual added frame surface not buried');
     assert(after.faceIndex===ii/3||after.faceIndex===ii/3+1,'must hit exact new frame face');probeCount++;
    }
   }
  }
  ag.dispose();bg.dispose();meshA.material.dispose();stats.push({id,quality,frame:f,probeCount});
 }
 // Independently exercise complete real tile assembly, not only scratch batches.
 const ah=host(quality),bh=host(quality),ch=host(quality),at=A.makeTile(ah,id),bt=B.makeTile(bh,id),ct=C.makeTile(ch,id);
 eq(ct.group.children.length,at.group.children.length,'both new details keep exact V188 draws');eq(ct.plants,at.plants,'both new details keep exact V188 plants');
 eq(at.group.children.length,bt.group.children.length,'same actual node/draw count');eq(at.plants,bt.plants,'same actual tile plants');
 for(let k=0;k<at.group.children.length;k++){
  const x=at.group.children[k],y=bt.group.children[k],v188=ct.group.children[k];
  if(mobile||y.material!==bh.propMatHigh){sameAll(x.geometry,y.geometry,'all other complete tile meshes');sameAll(v188.geometry,x.geometry,'all other complete tile meshes exact V188');continue;}
  eq(x.geometry.userData.railLapStarts,y.geometry.userData.railLapStarts,'both ridge variants keep exact existing rail lap range offsets');
  const railA=assertRailLaps(x.geometry,id),railB=assertRailLaps(y.geometry,id);eq(railA,railB,'all independent rail physical metrics unchanged by ridge frames');
  const oldRail=normalizedRailGeometry(x.geometry,id);sameAll(v188.geometry,oldRail,'independent V188 full prop original bytes after rail-only inverse, before ridge frames');oldRail.dispose();
  const frame=bt.ridgeMarket.windowFrames,n=normalize(y.geometry,frame);eq(Object.keys(n.attrs),Object.keys(x.geometry.attributes));
  for(const key of Object.keys(n.attrs))eq(n.attrs[key],x.geometry.attributes[key].array,'all original full prop bytes '+key);
  eq(new x.geometry.index.array.constructor(n.indices),x.geometry.index.array,'all original full prop indices');
  eq(x.geometry.drawRange,y.geometry.drawRange,'same whole prop draw range');
  assert.equal(y.geometry.index.count-x.geometry.index.count,frame.triangles*3);assert.equal(y.geometry.attributes.position.count-x.geometry.attributes.position.count,frame.v1-frame.v0);
  eq(cleanInfo(at.ridgeMarket),cleanInfo(bt.ridgeMarket),'full actual old plan/furnishing identities');
 }
 at.group.traverse(o=>o.geometry?.dispose());bt.group.traverse(o=>o.geometry?.dispose());ct.group.traverse(o=>o.geometry?.dispose());for(const k of mats){ah[k].dispose();bh[k].dispose();ch[k].dispose();}
}
console.log(JSON.stringify({pass:true,stats},null,2));
