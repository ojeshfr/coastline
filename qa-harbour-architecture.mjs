// Original prop geometry QA. CPU only, no network or WebGL.
import assert from 'node:assert/strict';
import {addPierDeck,addLandingBoards} from './docs/harbour-pier.js';
import {addViewPavilion,addVistaFurniture} from './docs/vista-pavilion.js';
const near=(a,b)=>Math.abs(a-b)<1e-7;
const tint=x=>x,mult=(x,k)=>x*k;
function fixture(){const faces=[],maps=[],boxes=[];return {faces,maps,boxes,b:{face:(...v)=>faces.push(v),mappedFace:(...v)=>maps.push(v)},box:(_,...v)=>boxes.push(v)};}
for(const [length,width,axis,thickness] of [[27,4.7,'x',.47],[18.1,5.8,'z',.48]]){
 const f=fixture(),x=7,y=2,z=-19,top=y+thickness*.5;
 addPierDeck(f.b,x,y,z,length,width,axis,thickness,{box:f.box,timber:10,mult,tint},axis==='x'?1:0);
 const [cx,cy,cz,sx,sy,sz]=f.boxes[0];
 assert.ok(near(cx,x)&&near(cz,z));assert.ok(near(cy-sy/2,y-thickness/2));
 assert.equal(sx,axis==='x'?length:width);assert.equal(sz,axis==='x'?width:length);
 const count=Math.ceil((length-(axis==='x'?1:0))/.32);assert.equal(f.faces.length,3*count+4*34);
 const strip=f.faces.slice(0,3*count);
 for(const face of strip)for(const p of face.slice(0,4)){
   assert.ok(p.every(Number.isFinite));
   assert.ok(p[0]>=x-sx/2-1e-7&&p[0]<=x+sx/2+1e-7&&p[2]>=z-sz/2-1e-7&&p[2]<=z+sz/2+1e-7);
   assert.ok(p[1]>=top-.027&&p[1]<=top+1e-7);
 }
 if(axis==='x')assert.ok(near(Math.min(...strip.flatMap(f=>f.slice(0,4).map(p=>p[0]))),x-length/2+1));
 assert.ok(strip.filter((a,i)=>i%3===1).every(face=>face.slice(0,4).every(p=>near(p[1],top))));
 for(let i=1;i<count;i++){
   const prev=strip[3*i-1].slice(0,4),next=strip[3*i].slice(0,4),ax=axis==='x'?0:2;
   assert.ok(Math.min(...next.map(p=>p[ax]))-Math.max(...prev.map(p=>p[ax]))>.01,'actual seam missing');
 }
 for(const [x1,y1,z1,w,h,d] of f.boxes.slice(1)){
   assert.ok(x1-w/2>=x-sx/2&&x1+w/2<=x+sx/2&&z1-d/2>=z-sz/2&&z1+d/2<=z+sz/2,'mooring hardware intrudes beyond original dock plan');
   assert.ok(y1-h/2>=top-1e-7);
 }
 assert.equal(f.boxes.length,29); // 1 deck, 4 three-piece posts, 4 four-piece bollards
}
for(const length of [.21,8.6,31.3]){
 const f=fixture(),xa=-21,xb=xa+length,y0=-10,y1=-3,z=15;
 addLandingBoards(f.b,{xa,xb,y0,y1,z,timber:10,mult});
 assert.equal(f.faces.length,1+3*Math.ceil(length/.32));assert.equal(f.boxes.length,0);
 for(const face of f.faces)for(const p of face.slice(0,4)){
   const reference=y0+(y1-y0)*(p[0]-xa)/length;
   assert.ok(p[0]>=xa-1e-7&&p[0]<=xb+1e-7&&Math.abs(p[2]-z)<=1.36000001);
   assert.ok(p[1]>=reference-.027&&p[1]<=reference+1e-7);
 }
}
for(const slope of [-.19,.16]){
 const f=fixture(),z=74,roadX=k=>.032*k+.0006*k*k,terrainAt=(b,o,k)=>.11*(o+17.1)+slope*(k-z)+.1*Math.sin(k);
 const ctx={roadX,terrainAt,overlookSurface:(o,k)=>Math.max(.14,terrainAt(null,o,k)+.061),box:f.box,tint,mult};
 addViewPavilion(f.b,z,ctx);const foundation=f.boxes[0],x=roadX(z)-17.1,y=ctx.overlookSurface(-17.1,z);
 assert.equal(foundation[3],2.8);assert.equal(foundation[5],4.9);
 for(let i=0;i<=6;i++)for(let j=0;j<=8;j++){
  const dx=-1.4+2.8*i/6,zz=z-2.45+4.9*j/8;
  assert.ok(foundation[1]-foundation[4]/2<=terrainAt(null,x+dx-roadX(zz),zz)-.089);
 }
 assert.equal(f.maps.filter(m=>m[3]===4).length,2);
 assert.equal(f.maps.filter(m=>m[3]===1).length,28);
 for(const [pts,,uv,tag] of f.maps)if(tag===1)for(let k=0;k<pts.length;k++){assert.ok(near(uv[k][0],pts[k][0]/2));assert.ok(near(uv[k][1],pts[k][2]/2));}
 assert.ok(f.boxes.some(p=>p[8]===true));
 assert.ok(f.faces.length>=150,'missing timber rafters or braces');
 for(const [pts] of f.maps)for(const pt of pts)assert.ok(pt[0]-roadX(pt[2])<-12.5,'shelter encroaches on bays');
 addVistaFurniture(f.b,z+24,ctx);
 assert.ok(f.boxes.length>30);
}
console.log('PASS actual bevelled planks / seams, preserved two pier footprints, open mooring fixtures, grade-following landing, grounded pavilion on positive and negative slopes, photo tile roof and timber frame.');
