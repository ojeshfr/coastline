// Headless contract checks for the High groundcover sun/wind material. This does
// not compile GLSL on a GPU and says nothing about appearance.
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {GroundCover,coverGeometry,groundcoverMaterial,createCoverUniforms,updateCoverUniforms,COVER_WIDTH as W,COVER_HEIGHT as H} from './docs/groundcover.js';

const near=(a,b,e=1e-6)=>assert(Math.abs(a-b)<e,a+' != '+b);

// Geometry is unchanged: three crossed cards, roots exactly at y=0.
const geo=coverGeometry(),pos=geo.attributes.position;
assert.equal(pos.count,12);assert.equal(geo.index.count,18);
assert.deepEqual(Object.keys(geo.attributes).sort(),['coverRow','normal','position','uv']);
for(let a=0;a<3;a++)assert.deepEqual([0,1,2,3].map(i=>pos.getY(a*4+i)),[0,0,1,1]);
geo.dispose();

// Material: same atlas and cutout, one extra-texture-free program patch.
const map=new T.Texture(),col=new T.Color(.6,.8,.7),u=createCoverUniforms(),mat=groundcoverMaterial(map,col,u);
assert.equal(mat.map,map);assert.equal(mat.color,col);assert.equal(mat.alphaTest,.29);assert(mat.forceSinglePass&&!mat.transparent);
const shader={uniforms:{},vertexShader:T.ShaderLib.basic.vertexShader,fragmentShader:T.ShaderLib.basic.fragmentShader};
mat.onBeforeCompile(shader);
for(const k of Object.keys(u))assert.equal(shader.uniforms[k],u[k],'uniform is shared by reference: '+k);
const vs=shader.vertexShader,fs=shader.fragmentShader;
for(const s of ['#include <uv_vertex>','#include <begin_vertex>','#include <project_vertex>','vMapUv.y -= coverRow;','transformed.y>0.','coverTip*coverTip','vCoverHeight=position.y;'])assert(vs.includes(s),s);
assert(vs.indexOf('coverWorldShift')>vs.indexOf('#include <begin_vertex>')&&vs.indexOf('coverWorldShift')<vs.indexOf('#include <project_vertex>'));
assert(fs.indexOf('uCoverSunTint*')>fs.indexOf('#include <alphatest_fragment>'),'shading follows the cutout');
assert(!/diffuseColor\.a\s*[*+\-]?=/.test(fs));const sampleTokens=t=>(t.match(/\b(?:texture2D|sampler2D)\b/g)||[]).length;assert.equal(sampleTokens(vs+fs),sampleTokens(T.ShaderLib.basic.vertexShader+T.ShaderLib.basic.fragmentShader),'no additional sampling tokens versus stock shader');
for(const s of ['varying float vCoverHeight;','varying float vCoverBack;'])assert(vs.includes(s)&&fs.includes(s),s);
// Missing chunks keep only the atlas row patch.
const partial={vertexShader:T.ShaderLib.basic.vertexShader};mat.onBeforeCompile(partial);
assert(partial.vertexShader.includes('vMapUv.y -= coverRow;'));assert(!partial.vertexShader.includes('uCoverWind'));
mat.dispose();

// Uniforms come only from existing world state.
const world=()=>({elapsed:12.5,_weather:{wind:[.012,.0038],rain:0,cloudCover:0},_foliageViews:{motionPreference:{matches:false}},
 sun:{color:new T.Color(1,.72,.45),intensity:2},waterMat:{uniforms:{uSun:{value:new T.Vector3(.6,.3,-.7)}}},_houseUniforms:{uHouseNight:{value:0}}});
const s=createCoverUniforms(),w=world(),wind=s.uCoverWind.value,tint=s.uCoverSunTint.value;
updateCoverUniforms(s,w);const first=[...wind.toArray(),...tint.toArray()];
near(Math.hypot(wind.x,wind.y),1);assert(wind.w>0&&wind.w<=1);near(wind.z,(12.5*1.38)%(Math.PI*2));
assert(tint.r>tint.g&&tint.g>tint.b&&tint.b>0,'warm low sun');near(s.uCoverSunDirection.value.length(),1);
updateCoverUniforms(s,w);assert.deepEqual([...wind.toArray(),...tint.toArray()],first,'paused world is stable');
w.elapsed=13;updateCoverUniforms(s,w);assert.notEqual(wind.z,first[2]);
w._weather.rain=1;updateCoverUniforms(s,w);assert(wind.w>first[3]);
w._houseUniforms.uHouseNight.value=1;updateCoverUniforms(s,w);assert.deepEqual(tint.toArray(),[0,0,0]);assert(wind.w>0);
w._foliageViews.motionPreference.matches=true;updateCoverUniforms(s,w);assert.equal(wind.w,0);
for(const broken of [null,{},{...world(),elapsed:NaN,sun:null}]){updateCoverUniforms(s,broken);assert.equal(wind.w,0);assert.deepEqual(tint.toArray(),[0,0,0]);}
updateCoverUniforms(s,{...world(),_weather:{wind:[0,0]}});assert([...wind.toArray()].every(Number.isFinite)&&wind.w>0);

// Pool: Low creates nothing; High keeps record order, transforms, rows, tints.
function makeWorld(){
 const x={...world(),quality:'high',foliageMap:map,foliageMat:{color:col},root:new T.Group(),zone:0,tiles:new Map()};
 for(let i=-4;i<=4;i++)x.tiles.set(i,{id:i,mobile:false,groundcover:[[0,10,1,i*192,.5,.9,.3,1,1],[2,12,1.5,i*192+3,1.1,1.8,1,.9,0]],successionCover:{members:[[5,14,2,i*192+7,.4,.6,2,.8,3]]}});
 return x;
}
let loads=0;const loader={load(url,done){loads++;done({width:W,height:H});}};
const low=makeWorld(),lc=new GroundCover();low.quality='low';lc.request(low,loader);lc.sync(low);
assert.equal(loads,0);assert.equal(lc.mesh,null);assert.equal(lc.material,null);assert.equal(low.root.children.length,0);lc.dispose(low);

const x=makeWorld(),c=new GroundCover(),records=JSON.stringify([...x.tiles]);
c.request(x,loader);const m=c.mesh;
assert.equal(loads,1);assert.equal(x.root.children.length,1);assert(!m.castShadow&&!m.receiveShadow&&!m.customDepthMaterial);
const expected=[];
for(let d=0;d<=3;d++)for(const id of d===0?[0]:[-d,d])for(const p of x.tiles.get(id).groundcover)if(p[0]===2||!(d===3||d===2&&p[5]<.62))expected.push(p);
for(const id of [0,-1,1])expected.push(...x.tiles.get(id).successionCover.members);
assert.equal(m.count,expected.length);
const obj=new T.Object3D(),got=new T.Matrix4(),tc=new T.Color(),row=m.geometry.attributes.coverRow;
function parity(){
 for(const [i,[slot,px,py,pz,width,height,a,k]] of expected.entries()){
  obj.position.set(px,py,pz);obj.rotation.set(0,a,0);obj.scale.set(width,height,width);obj.updateMatrix();
  m.getMatrixAt(i,got);assert.deepEqual(got.elements,Array.from(new Float32Array(obj.matrix.elements)));
  m.getColorAt(i,tc);assert.deepEqual(tc.toArray(),Array.from(new Float32Array([k,k*.994,k*.98])));
  assert.equal(row.getX(i),Math.fround(slot/6));
 }
}
parity();
const versions=()=>[m.instanceMatrix.version,m.instanceColor.version,row.version],before=versions();
m.onBeforeRender();x.elapsed+=5;m.onBeforeRender();
assert.deepEqual(versions(),before,'wind never rewrites instances');parity();assert.equal(JSON.stringify([...x.tiles]),records);
const live={uniforms:{},vertexShader:T.ShaderLib.basic.vertexShader,fragmentShader:T.ShaderLib.basic.fragmentShader};
c.material.onBeforeCompile(live);near(live.uniforms.uCoverWind.value.z,(x.elapsed*1.38)%(Math.PI*2));
x.quality='low';c.sync(x);assert(!m.visible&&m.count===0);
c.dispose(x);assert.equal(x.root.children.length,0);
console.log('PASS groundcover sun/wind: unchanged geometry and pool parity, rooted shader contract, deterministic world-driven uniforms, reduced motion, Low creates nothing.');
