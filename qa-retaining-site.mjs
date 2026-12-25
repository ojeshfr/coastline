import assert from 'node:assert/strict';import {planRetainingSite,addRetainingSite} from './docs/retaining-site.js';
import {roadX,roadY} from './docs/road.js';import * as T from './docs/vendor/three.module.js';import {World} from './docs/world.js';
const terrainAt=(_,o,z)=>.54*o+.13*Math.sin(z*.13)+.001*z;const h2=(a,b,c)=>((Math.sin(a*91+b*31+c*7)*17491)%1+1)%1;
const fixture={roadX,terrainAt,rightCut:()=>({weight:.2}),h2,sc:{stone:1,shale:.6},mult:(x,n)=>x*n};
for(const kind of ['village','viaduct','harbour','grove','beacon'])assert.equal(planRetainingSite({},2,384,kind,fixture),null);
assert.equal(planRetainingSite({},1,192,'',fixture),null);
for(const invalid of [{...fixture,rightCut:()=>({weight:.7})},{...fixture,terrainAt:()=>2},{...fixture,terrainAt:(_,o)=>-o*2}])assert.equal(planRetainingSite({},2,384,'',invalid),null);
const site=planRetainingSite({},2,384,'',fixture);assert.ok(site&&site.start>384+20&&site.end<576-20);
const faces=[],b={face:(...args)=>faces.push(args)};addRetainingSite(b,2,site,fixture);
assert.ok(faces.length>150&&faces.length<750);
for(const face of faces){
 assert.ok(['xy','xz','zy'].includes(face[5]));
 for(const p of face.slice(0,4)){assert.ok(p.every(Number.isFinite));assert.ok(p[2]>=site.start-1e-7&&p[2]<=site.end+1e-7);assert.ok(p[0]-roadX(p[2])>10.4);}
}
for(let z=site.start;z<site.end;z+=1.9){const grounded=faces.some(f=>f.slice(0,4).some(([x,y,k])=>Math.abs(k-z)<1e-7&&y<=terrainAt(null,x-roadX(z),z)-.10));assert.ok(grounded,'wall core not founded');}
// Actual world's tag1 UVs remain one repeat per two world metres, including
// staggered coping/block, foundation and end-return surfaces.
const w=new World(new T.Scene(),'high');let count=0;
for(const z of [-1878,-2243]){
 w.update(z);const t=w.tiles.get(Math.floor(z/192)),p=t.group.children.find(m=>m.material===w.propMatHigh).geometry,a=p.attributes.coastStoneUv,v=p.attributes.position;
 let nearWall=0;
 for(let i=0;i<a.count;i++)if(a.getZ(i)===1){
  const u=a.getX(i)*2,vv=a.getY(i)*2,x=v.getX(i),y=v.getY(i),zz=v.getZ(i),close=(a,b)=>Math.abs(a-b)<.002;
  assert.ok((close(u,x)&&close(vv,y))||(close(u,zz)&&close(vv,y))||(close(u,x)&&close(vv,zz)));
  if(Math.abs(zz-z)<14&&x-roadX(zz)>10.5&&x-roadX(zz)<18.5)nearWall++;
 }
 assert.ok(nearWall>200,'actual site missing');count+=nearWall;
}
w.setQuality('low');w.update(-2243);assert.ok([...w.tiles.values()].every(t=>t.mobile&&t.group.children.every(m=>!m.geometry.attributes.coastStoneUv)));w.dispose();
console.log(JSON.stringify({actualV15SelectedWallVertices:count,geometryFaces:faces.length,passed:'sparse site selection, reject steep/flat/downhill/crowded landmarks, founded core, road clearance, exact tag1 UVs, Low no masonry allocations'}));
