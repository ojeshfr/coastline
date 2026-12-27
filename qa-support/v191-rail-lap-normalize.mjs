import assert from 'node:assert/strict';
import * as T from '../docs/vendor/three.module.js';
import {roadX,roadY} from '../docs/road.js';
import {scenicKind,lookoutWeight} from '../docs/offroad-surface.js';
const PROFILE=[[.64,0],[.657,.024],[.703,.088],[.734,.088],[.793,.018],[.852,.088],[.883,.088],[.932,.024],[.95,0]],GAINS=[.75,.80,.82,.77,.75,.80,.82,.77],f=Math.fround;
const lerp=(a,b,t)=>a.map((x,k)=>x+(b[k]-x)*t),dist=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]));
const oldFaces=id=>{const z0=id*192,zc=z0+96,faces=[];const point=(z,p,side)=>[roadX(z)+(side<0?-8.38-10.9*lookoutWeight(z):8.38)-p[1]*side,roadY(z)+p[0],z];const run=(start,end,side)=>{for(let z=start;z<end-.01;z+=6){const q=Math.min(z+6,end);for(let k=0;k<8;k++){const a=point(z,PROFILE[k],side),b=point(q,PROFILE[k],side),c=point(q,PROFILE[k+1],side),d=point(z,PROFILE[k+1],side),span=Math.hypot(b[0]-a[0],b[2]-a[2]),cut=1-.055/span,e=lerp(a,b,cut),g=lerp(d,c,cut);if(span>=.20&&f(e[2])!==f(a[2])&&f(e[2])!==f(b[2]))faces.push({points:[a,b,c,d,e,g],gain:GAINS[k],cut});}}};run(z0,z0+192,-1);if(scenicKind(id)==='viaduct')run(zc-60,zc+60,1);return faces;};
function read(a,i){return [a.getX(i),a.getY(i),a.getZ(i)];}
function cross(a,b,c){const u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]);return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];}
const area=(a,b,c)=>Math.hypot(...cross(a,b,c))*.5;
export function assertRailLaps(geometry,id){
 const starts=geometry.userData.railLapStarts,faces=oldFaces(id),p=geometry.attributes.position,c=geometry.attributes.color,n=geometry.attributes.normal;assert(Array.isArray(starts));assert.equal(starts.length,faces.length);assert(starts.every((x,i)=>Number.isInteger(x)&&x>=0&&x+6<=p.count&&(i===0||x>=starts[i-1]+6)),'exact disjoint lap ranges');
 // Independent old geometry normals from actual Three normal generation, not production normal helper.
 const old=new T.BufferGeometry(),oldPos=[],oldIndex=[];for(let i=0;i<faces.length;i++){oldPos.push(...faces[i].points.slice(0,4).flat());const j=i*4;oldIndex.push(j,j+1,j+3,j+1,j+2,j+3);}old.setAttribute('position',new T.Float32BufferAttribute(oldPos,3));old.setIndex(oldIndex);old.computeVertexNormals();const oldN=old.attributes.normal;
 let maxAreaDelta=0,maxWidthError=0,oldArea=0,newArea=0;
 const ix=geometry.index.array,byStart=new Map(starts.map((v,i)=>[v,i])),seen=new Set();
 for(let j=0;j<ix.length;){const first=ix[j];if(!byStart.has(first)){j+=3;continue;}assert(!seen.has(first),'duplicate lap triangles');seen.add(first);assert.deepEqual(Array.from(ix.slice(j,j+12)),[0,4,3,4,5,3,4,1,5,1,2,5].map(k=>first+k),'exact main and shared-cut lap triangles');j+=12;}
 assert.equal(seen.size,starts.length);
 for(let i=0;i<starts.length;i++){const start=starts[i],ref=faces[i],v=Array.from({length:6},(_,k)=>read(p,start+k));for(let k=0;k<6;k++)assert.deepEqual(v[k],ref.points[k].map(f),'actual original corners and shared interpolated cut');
  const col=read(c,start);for(const k of [3,4,5])assert.deepEqual(read(c,start+k),col,'main zinc color unchanged');for(const k of [1,2])for(let j=0;j<3;j++)assert(Math.abs(read(c,start+k)[j]-col[j]*ref.gain)<2e-7,'restrained zinc gradient endpoint');
  for(let k=0;k<4;k++)assert.deepEqual(read(n,start+k),read(oldN,i*4+k),'original Float32 W-fold normal');for(const [k,a,b]of [[4,0,1],[5,3,2]]){const target=new T.Vector3(...lerp(read(oldN,i*4+a),read(oldN,i*4+b),ref.cut)).normalize().toArray();assert(dist(read(n,start+k),target)<2e-7,'interpolated seam normal');}
  const before=area(v[0],v[1],v[3])+area(v[1],v[2],v[3]),after=area(v[0],v[4],v[3])+area(v[4],v[5],v[3])+area(v[4],v[1],v[5])+area(v[1],v[2],v[5]);assert(before>0);for(const [a,b,c]of [[0,4,3],[4,5,3],[4,1,5],[1,2,5]])assert(cross(v[a],v[b],v[c]).reduce((s,x,k)=>s+x*read(n,start)[k],0)>0,'lap winding or degeneracy');
  const d=Math.abs(before-after);assert(d<=Math.max(2e-5,before*.0005),'coplanar split area changed');maxAreaDelta=Math.max(maxAreaDelta,d);oldArea+=before;newArea+=after;
  const width=Math.hypot(v[1][0]-v[4][0],v[1][2]-v[4][2]);maxWidthError=Math.max(maxWidthError,Math.abs(width-.055));assert(width>.045&&width<.065,'actual lap width');
 }
 old.dispose();return {laps:starts.length,addedTriangles:starts.length*2,addedVertices:starts.length*2,maxAreaDelta,maxWidthError,oldArea,newArea};
}
export function railBaseVertex(geometry,i){const starts=geometry.userData.railLapStarts||[];assert(!starts.some(s=>i===s+4||i===s+5),'metadata points to added lap vertex');return i-2*starts.filter(s=>s+6<=i).length;}
export function normalizedRailGeometry(geometry,id){
 assertRailLaps(geometry,id);const starts=geometry.userData.railLapStarts,begin=new Set(starts),extras=new Set(starts.flatMap(s=>[s+4,s+5])),edge=new Map(starts.flatMap(s=>[[s+1,s],[s+2,s]])),count=geometry.attributes.position.count,map=new Int32Array(count).fill(-1);let next=0;for(let i=0;i<count;i++)if(!extras.has(i))map[i]=next++;
 const out=new T.BufferGeometry();for(const [name,a]of Object.entries(geometry.attributes)){const n=a.itemSize,x=new a.array.constructor(next*n);for(let i=0;i<count;i++)if(map[i]>=0){const src=name==='color'&&edge.has(i)?edge.get(i):i;x.set(a.array.subarray(src*n,(src+1)*n),map[i]*n);}out.setAttribute(name,new T.BufferAttribute(x,n,a.normalized));}
 const indices=[],ix=geometry.index.array,range=geometry.drawRange,end=range.start+range.count;let removedBefore=0,removedInside=0;
 for(let j=0;j<ix.length;){const first=ix[j];if(begin.has(first)){indices.push(...[0,1,3,1,2,3].map(k=>map[first+k]));if(j+12<=range.start)removedBefore+=6;else if(j>=range.start&&j+12<=end)removedInside+=6;else assert(j>=end,'draw range cuts a rail lap');j+=12;}
 else{for(const v of ix.slice(j,j+3)){assert(map[v]>=0,'orphaned added lap vertex');indices.push(map[v]);}j+=3;}}
 out.setIndex(indices);out.setDrawRange(range.start-removedBefore,Number.isFinite(range.count)?range.count-removedInside:Infinity);return out;
}
