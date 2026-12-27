// Node CPU-geometry gates; no graphics context, asset downloads or device timing.
import assert from 'node:assert/strict';
import {addHighRail,W_PROFILE} from './docs/rail-profile.js';
import {addRuralCabin} from './docs/rural-cabin.js';
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const rX=z=>.1*z+.0001*z*z,rY=z=>.006*z,offAt=z=>7.85+.3*Math.sin(z/35);
const sample=(batch,off,z)=>-.025*z+off*.22-.1;
const colors={steel:1,post:2,white:3},times=(a,b)=>a*b;
assert.deepEqual(W_PROFILE.map(p=>p[0]),W_PROFILE.map(p=>p[0]).sort((a,b)=>a-b));
for(const off of [-1,1])for(const [begin,end] of [[0,12],[12,13.1],[13.1,18.3],[-12,0]]){
  const faces=[],boxes=[],verts=[],at=z=>off*offAt(z),b={face:(...pts)=>faces.push(pts),v:(p)=>{verts.push(p);return verts.length-1;},q:(...ids)=>faces.push(ids.map(i=>verts[i]))};
  addHighRail(b,{begin,end,off,at,roadX:rX,roadY:rY,terrainAt:sample,sc:colors,scenicKind:()=>'',box:(_,...p)=>boxes.push(p),mult:times});
  assert.equal(b.railLapNormals.length,Math.ceil((end-begin)/6)*8,'each original W band has one shared-cut lap');
  for(const [a,b,c,d] of faces)for(const pt of [a,b,c,d]){
    assert.ok(pt.every(Number.isFinite));assert.ok(pt[2]>=begin&&pt[2]<=end);
    assert.ok(Math.abs(pt[0]-rX(pt[2]))>7.45,'face intrudes on the carriageway');
  }
  const posts=boxes.filter(p=>p[3]===.105);for(let i=0;i<posts.length;i++){
    const [x,y,z,,h]=posts[i];assert.ok(z>=begin&&z<end);
    eq(y+h/2,rY(z)+.84);assert.ok(y-h/2<=sample(null,x-rX(z),z)-.12+1e-7);
    if(i)eq(z-posts[i-1][2],3);
  }
}
for(const sign of [-1,1])for(const s of [.75,1,1.35]){
  const roof=[],gables=[],boxes=[],samples=[],o=21*sign,z=72,b={mappedFace:(...v)=>roof.push(v),tri:(...v)=>gables.push(v)};
  const terrainAt=(_,o,z)=>{const y=sample(null,o,z);samples.push(y);return y;};
  addRuralCabin(b,o,z,s,{roadX:rX,roadSlope:z=>.1+.0002*z,terrainAt,box:(_,...p)=>boxes.push(p),h2:()=>.642,tint:x=>x,mult:times});
  assert.equal(roof.length,2);assert.equal(gables.length,2);
  assert.ok(roof.every(([pts,,uv,tag])=>pts.length===4&&pts.every(p=>p.every(Number.isFinite))&&uv.length===4&&tag===4));
  assert.ok(roof[0][0][1][1]>roof[0][0][0][1]);assert.ok(roof[1][0][0][1]>roof[1][0][1][1]);
  assert.ok(gables.every(p=>p[4].tag===3));
  const masonry=boxes.filter(p=>p[8]===true);assert.equal(masonry.length,2);
  for(const [[,y,,,height],underlying] of [[masonry[0],samples.slice(1,64)],[masonry[1],samples.slice(64)]]){
    assert.ok(underlying.length>0);assert.ok(y-height/2<Math.min(...underlying));
  }
  assert.ok(boxes.some(p=>p[8]===5));
}
console.log('PASS pitched/photo-tagged roofs, grounded cabin+stoop on 2 slopes × 3 scales, road clearance, founded posts, 3 m spacing and truncated strips');
