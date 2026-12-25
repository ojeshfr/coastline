import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {createCar,setTrafficVisualDistance,updateCarVisual} from './docs/cars.js';
const expected={
 gt:[2952,1.91,4.62,1.27,'8be4a01fb92f69e48274b0d5e61a44097fc42f04438dc6c7cddb527191c40305','05843c9b86c692eb350df5cb800d01817675b83e6ad13b397a609a6221f760f3','d19f63b805ba3a458250fec8a6a018d81915c4b4ee72ea9cab290e01885086c4'],
 apex:[2932,2,4.54,1.15,'173813386b06bc353e7ad1231b9cf8c582663ab28f8a0d9d93f88517cc2243f1','962564b1a40df9445d9a26301d1cb6b6391bba852740bef268da5bef30467aa7','a8ff004398baf3268aea88451f418161c598d935963234d3b0b04b14eb7fa175'],
 sedan:[2916,1.83,4.64,1.46,'d47a9d015fed3e3c506c75630d586f8933d759290afd30c1da165b187e695e6e','ded05a1f74989aecfcba35bfc04df614f5d0f1c7ace959b9b6cd760491cc517b','e8bd4e2c03da3d07fa6c740721cfea315d08c2ee72d46dd2d374705177858c38'],
 suv:[3000,1.94,4.58,1.77,'be4ecbca2237d4b1e1df54ea8b632a673890e65e35eeefafbbe7f005bba7e381','2b61ea797ffdee26e375d763c93c9c7e8cc44929ed6d814471d5f7218fa93833','15c05b2c13d55087b9425d4180f64bd8420c4fcc2330adc97760eb8c58862b70'],
 van:[2884,1.96,4.87,2.17,'4fac1e114feb89f7cc9be4ed1127856af7d485a72f332d2713dfe69afd176eea',null,'abd55cfcafa8204cc3153b2ee260bc767ad269f41cb5b1d7a179474f2eaf006f'],
};
function digest(c){let h=createHash('sha256');c.traverse(m=>{if(!m.isMesh)return;for(const a of [m.geometry.index,...['position','normal','color'].map(k=>m.geometry.attributes[k])])h.update(new Uint8Array(a.array.buffer,a.array.byteOffset,a.array.byteLength));});return h.digest('hex');}
function checkGtMesh(m,maxDegenerate=0){
 const g=m.geometry,idx=g.index,pos=g.attributes.position,nrm=g.attributes.normal,col=g.attributes.color;
 assert.ok(idx&&idx.count>0&&idx.count%3===0,m.name+': missing or non-triangular index');
 assert.ok(pos&&pos.itemSize===3&&pos.count>0,m.name+': invalid position attribute');
 assert.ok(nrm&&nrm.itemSize===3&&nrm.count===pos.count,m.name+': invalid normal attribute');
 assert.ok(col&&col.itemSize===3&&col.count===pos.count,m.name+': invalid color attribute');
 assert.ok(g.boundingSphere&&Number.isFinite(g.boundingSphere.radius)&&g.boundingSphere.radius>0,m.name+': invalid boundingSphere');
 for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite),m.name+': non-finite attribute');
 assert.ok(idx.array.every(i=>Number.isInteger(i)&&i>=0&&i<pos.count),m.name+': index out of range');
 let degenerate=0;
 const pa=new T.Vector3(),pb=new T.Vector3(),pc=new T.Vector3(),ab=new T.Vector3(),ac=new T.Vector3();
 for(let i=0;i<idx.count;i+=3){
  pa.fromBufferAttribute(pos,idx.getX(i));pb.fromBufferAttribute(pos,idx.getX(i+1));pc.fromBufferAttribute(pos,idx.getX(i+2));
  ab.subVectors(pb,pa);ac.subVectors(pc,pa);
  if(ab.cross(ac).length()<=1e-10)degenerate++;
 }
 let zeroNormals=0;
 for(let i=0;i<nrm.count;i++){
  const len=Math.hypot(nrm.getX(i),nrm.getY(i),nrm.getZ(i));
  if(len===0)zeroNormals++;
  else assert.ok(Math.abs(len-1)<1e-3,m.name+': non-unit normal');
 }
 assert.ok(degenerate<idx.count/3,m.name+': all triangles degenerate');
 assert.ok(degenerate<=maxDegenerate,m.name+': unexpected degenerate triangles');
 assert.ok(zeroNormals<=maxDegenerate,m.name+': unexpected zero-length normals');
}
for(const [id,[old,w,l,h,tailHash,playerHash,farHash]] of Object.entries(expected)){
 const c=createCar(id,'#647884',{traffic:true}),t=c.userData.tailLights,near=c.getObjectByName('paint').geometry;
 const tris=c.children.reduce((n,m)=>n+m.geometry.index.count/3,0);
 assert.ok(tris<=old);assert.equal(c.children.length,3);assert.deepEqual([c.userData.width,c.userData.length,c.userData.height],[w,l,h]);assert.deepEqual(c.userData.wheels,[]);
 const nearBox=new T.Box3().setFromObject(c,true);assert.ok(Math.abs(nearBox.min.y)<1e-6);assert.equal(digest(t),tailHash);
 for(const m of c.children){for(const a of Object.values(m.geometry.attributes))assert.ok(a.array.every(Number.isFinite));}
 updateCarVisual(c,{brake:true});const brake=t.material;
 assert.equal(setTrafficVisualDistance(c,125),true);assert.equal(digest(c),farHash);assert.equal(t.material,brake);
 assert.equal(setTrafficVisualDistance(c,95),true);assert.equal(c.getObjectByName('paint').geometry,near);assert.equal(t.material,brake);assert.equal(digest(t),tailHash);
 assert.equal(setTrafficVisualDistance(c,160),true);assert.equal(digest(c),farHash);
 if(playerHash){
  const p=createCar(id);assert.equal(digest(p),playerHash);assert.equal(p.userData.wheels.length,4);
  if(id==='gt'){
   const roleNames=['paint','glass','trim','bulbs','tails'];
   assert.deepEqual(p.children.slice(0,5).map(m=>m.name),roleNames);
   assert.equal(p.children.length,9);
   assert.equal(p.userData.typeId,'gt');
   assert.deepEqual([p.userData.width,p.userData.length,p.userData.height],[w,l,h]);
   assert.equal(p.userData.tailLights,p.getObjectByName('tails'));
   assert.equal(p.getObjectByName('paint').castShadow,true);
   assert.equal(p.getObjectByName('paint').receiveShadow,true);
   assert.equal(p.getObjectByName('trim').castShadow,true);
   for(const name of roleNames)checkGtMesh(p.getObjectByName(name),name==='paint'?2:0);
   const wheels=p.userData.wheels,pTail=p.userData.tailLights,pIdle=pTail.material;
   assert.notEqual(pIdle,brake);
   assert.equal(setTrafficVisualDistance(p,500),false);
   p.updateMatrixWorld(true);
   const pBox=new T.Box3().setFromObject(p,true);
   assert.ok(Math.abs(pBox.min.y)<1e-5);
   assert.ok(pBox.getSize(new T.Vector3()).distanceTo(nearBox.getSize(new T.Vector3()))<.16);
   const [fl,fr,rl,rr]=wheels;
   for(const [i,wh] of wheels.entries()){
    assert.ok(wh.isMesh&&wh.name==='alloy wheel'&&wh.parent.isGroup&&wh.parent.parent===p);
    checkGtMesh(wh,0);
    assert.ok(Math.abs(new T.Box3().setFromObject(wh,true).min.y)<1e-5);
    assert.ok(wh.parent.position.x*(i%2===0?-1:1)>0);
   }
   assert.equal(fl.geometry,rl.geometry);assert.equal(fr.geometry,rr.geometry);assert.notEqual(fl.geometry,fr.geometry);
   assert.ok(Math.abs(fl.parent.position.x+fr.parent.position.x)<1e-6);
   assert.ok(Math.abs(rl.parent.position.x+rr.parent.position.x)<1e-6);
   assert.equal(fl.parent.position.z,fr.parent.position.z);assert.equal(rl.parent.position.z,rr.parent.position.z);
   assert.ok(fl.parent.position.z<rl.parent.position.z);
   assert.ok(Math.abs((rl.parent.position.z-fl.parent.position.z)-2.69)<1e-6);
   updateCarVisual(p,{speed:20,steer:.5,dt:.05,brake:true});
   assert.equal(pTail.material,brake);
   assert.equal(setTrafficVisualDistance(p,500),false);
   assert.equal(pTail.material,brake);
   const rolled=wheels.map(wh=>wh.rotation.x);
   for(const rx of rolled)assert.ok(Math.abs(rx-(-20*.05/.345))<1e-6);
   for(const wh of [fl,fr])assert.ok(Math.abs(wh.parent.rotation.y-(-.5*.36))<1e-6);
   for(const wh of [rl,rr])assert.equal(wh.parent.rotation.y,0);
   updateCarVisual(p,{speed:0,wheelSteer:1.2,dt:0,brake:false});
   assert.equal(pTail.material,pIdle);
   assert.deepEqual(wheels.map(wh=>wh.rotation.x),rolled);
   for(const wh of [fl,fr])assert.ok(Math.abs(wh.parent.rotation.y-(-.55))<1e-6);
   for(const wh of [rl,rr])assert.equal(wh.parent.rotation.y,0);
  }
 }
 console.log('PASS',id,old+'→'+tris+' triangles, frozen LOD/brakelight/player hashes exact, collision dimensions unchanged');
}
