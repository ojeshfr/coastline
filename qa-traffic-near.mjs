import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {createCar,setTrafficVisualDistance,updateCarVisual} from './docs/cars.js';
const expected={
 gt:[2952,1.91,4.62,1.27,'8be4a01fb92f69e48274b0d5e61a44097fc42f04438dc6c7cddb527191c40305','a9de2c9928c70ae2b708a231edaef61261793518b814138d61f1a40e720490ad','d19f63b805ba3a458250fec8a6a018d81915c4b4ee72ea9cab290e01885086c4'],
 apex:[2932,2,4.54,1.15,'173813386b06bc353e7ad1231b9cf8c582663ab28f8a0d9d93f88517cc2243f1','962564b1a40df9445d9a26301d1cb6b6391bba852740bef268da5bef30467aa7','a8ff004398baf3268aea88451f418161c598d935963234d3b0b04b14eb7fa175'],
 sedan:[2916,1.83,4.64,1.46,'d47a9d015fed3e3c506c75630d586f8933d759290afd30c1da165b187e695e6e','ded05a1f74989aecfcba35bfc04df614f5d0f1c7ace959b9b6cd760491cc517b','e8bd4e2c03da3d07fa6c740721cfea315d08c2ee72d46dd2d374705177858c38'],
 suv:[3000,1.94,4.58,1.77,'be4ecbca2237d4b1e1df54ea8b632a673890e65e35eeefafbbe7f005bba7e381','2b61ea797ffdee26e375d763c93c9c7e8cc44929ed6d814471d5f7218fa93833','15c05b2c13d55087b9425d4180f64bd8420c4fcc2330adc97760eb8c58862b70'],
 van:[2884,1.96,4.87,2.17,'4fac1e114feb89f7cc9be4ed1127856af7d485a72f332d2713dfe69afd176eea',null,'abd55cfcafa8204cc3153b2ee260bc767ad269f41cb5b1d7a179474f2eaf006f'],
};
function digest(c){let h=createHash('sha256');c.traverse(m=>{if(!m.isMesh)return;for(const a of [m.geometry.index,...['position','normal','color'].map(k=>m.geometry.attributes[k])])h.update(new Uint8Array(a.array.buffer,a.array.byteOffset,a.array.byteLength));});return h.digest('hex');}
for(const [id,[old,w,l,h,tailHash,playerHash,farHash]] of Object.entries(expected)){
 const c=createCar(id,'#647884',{traffic:true}),t=c.userData.tailLights,near=c.getObjectByName('paint').geometry;
 const tris=c.children.reduce((n,m)=>n+m.geometry.index.count/3,0);
 assert.ok(tris<=old);assert.equal(c.children.length,3);assert.deepEqual([c.userData.width,c.userData.length,c.userData.height],[w,l,h]);assert.deepEqual(c.userData.wheels,[]);
 assert.ok(Math.abs(new T.Box3().setFromObject(c,true).min.y)<1e-6);assert.equal(digest(t),tailHash);
 for(const m of c.children){for(const a of Object.values(m.geometry.attributes))assert.ok(a.array.every(Number.isFinite));}
 updateCarVisual(c,{brake:true});const brake=t.material;
 assert.equal(setTrafficVisualDistance(c,125),true);assert.equal(digest(c),farHash);assert.equal(t.material,brake);
 assert.equal(setTrafficVisualDistance(c,95),true);assert.equal(c.getObjectByName('paint').geometry,near);assert.equal(t.material,brake);assert.equal(digest(t),tailHash);
 assert.equal(setTrafficVisualDistance(c,160),true);assert.equal(digest(c),farHash);
 if(playerHash){const p=createCar(id);assert.equal(digest(p),playerHash);assert.equal(p.userData.wheels.length,4);}
 console.log('PASS',id,old+'→'+tris+' triangles, frozen LOD/brakelight/player hashes exact, collision dimensions unchanged');
}
