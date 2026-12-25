import assert from 'node:assert/strict';import {addMooredLaunch,addLandingSafety} from './docs/harbour-dressing.js';
import {World} from './docs/world.js';import * as T from './docs/vendor/three.module.js';
const tint=x=>x,mult=(x,f)=>x*f;
function fixture(surface=()=>-8){const faces=[],boxes=[],triangles=[];return{faces,boxes,triangles,b:{face:(...v)=>faces.push(v),tri:(...v)=>triangles.push(v)},ctx:{box:(_,...v)=>boxes.push(v),tint,mult,surface}};}
const water=0;
for(let v=0;v<3;v++){
 const f=fixture();const meta=addMooredLaunch(f.b,{x:0,z:0,water,paint:1,variant:v},f.ctx);
 assert.ok(meta.depth===8&&meta.draft===.38);
 const pts=[...f.faces.flatMap(x=>x.slice(0,4)),...f.triangles.flatMap(x=>x.slice(0,3))];
 assert.ok(pts.length>300);assert.ok(pts.every(p=>p.every(Number.isFinite)));
 assert.ok(Math.max(...pts.map(p=>Math.abs(p[0])))<=1.081);
 assert.ok(Math.min(...pts.map(p=>p[2]))>=-2.901&&Math.max(...pts.map(p=>p[2]))<=2.821);
 assert.ok(Math.min(...pts.map(p=>p[1]))>=-.381&&Math.max(...pts.map(p=>p[1]))>=.68);
 assert.ok(f.boxes.filter(p=>Math.abs(p[1]-.35)<.001).length===6,'actual 3 two-slat benches');
 // At least several open floor panels at the actual interior sole below
 // the gunwales; no filled white rectangular full-deck plane.
 assert.ok(f.faces.filter(face=>face.slice(0,4).every(p=>p[1]>.13&&p[1]<.18)).length>=25);
 const g=fixture(),dock=[2,1.39,-2.8];
 addMooredLaunch(g.b,{x:0,z:0,water,paint:1,variant:v,dock},g.ctx);
 assert.equal(g.faces.length-f.faces.length,50,'bounded 10-segment, 5-sided mooring line');
 const rope=g.faces.slice(-50).flatMap(face=>face.slice(0,4));
 assert.ok(rope.some(p=>Math.hypot(p[0]-dock[0],p[1]-dock[1],p[2]-dock[2])<.025));
 assert.ok(rope.every(p=>p[1]>0),'mooring line sag below water');
}
const ramp={xa:0,xb:8,y0:1,y1:2,z:2,water:0},f=fixture();
assert.ok(addLandingSafety(f.b,ramp,f.ctx));assert.equal(f.faces.length,100);assert.equal(f.boxes.length,12);
for(const [x,y,z,w,h,d] of f.boxes){assert.ok(x-w/2>0&&x+w/2<8);assert.ok(Math.abs(z-2)+d/2<1.36);}
for(const r of [{...ramp,xb:2},{...ramp,y1:6}])assert.equal(addLandingSafety(f.b,r,f.ctx),false);
const dry=fixture(()=>12);assert.equal(addLandingSafety(dry.b,ramp,dry.ctx),false);assert.equal(dry.boxes.length,0);
const w=new World(new T.Scene(),'high');w.update(-2400);const t=w.tiles.get(-13),y=t.yacht;
assert.ok(y?.geometry&&y.pierGap>1&&y.depth>3);
assert.ok(y.fallbackCount>500,'rich launch fallback range must include all mooring/interior indices');
assert.ok(y.geometry.drawRange.start===0);w.setQuality('low');w.update(-2400);assert.equal(w.tiles.get(-13).yacht,undefined);w.dispose();
console.log(JSON.stringify({passed:'all three formed hulls, bounded draft/beam/length, benches and open sole, mooring endpoints, pile-aligned safety gating and actual yacht fallback lifecycle'}));
