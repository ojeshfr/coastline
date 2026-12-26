// Six species are laid out in two rows of three. Each species has its own
// independent side, 60° and 120° source projections. Slot counts, normals,
// dimensions, silhouettes in the shadow pass, and grass UVs are not multiplied.
import * as THREE from './vendor/three.module.js';
import {createLeafResponse,installLeafResponse,updateLeafResponse,updateLeafWind} from './foliage-light-response.js';
export const FOLIAGE_ATLAS_WIDTH=2880,FOLIAGE_ATLAS_HEIGHT=640;
export function orthographicCard(base,slot) {
 const g=base.clone(),uv=g.getAttribute('uv'),row=Math.floor(slot/3);
 for(let a=0;a<3;a++){const col=(slot%3)*3+a,u=(col+.002)/9,v=(col+.998)/9,top=1-(row+.002)/2,bottom=1-(row+.998)/2,i=a*4;uv.setXY(i,u,bottom);uv.setXY(i+1,v,bottom);uv.setXY(i+2,v,top);uv.setXY(i+3,u,top);}
 return g;
}
function browserMotionPreference(){try{return typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;}catch{return null;}}
export class FoliageViews{
 constructor({motionPreference=browserMotionPreference()}={}){this.motionPreference=motionPreference;this.requested=false;this.ended=false;this.geometry=[];this.mat=null;this.map=null;this.light=createLeafResponse();}
 request(w,loader){
  if(this.ended||this.requested||w.quality!=='high'||!w.foliageMap||(!loader&&typeof document==='undefined'))return;
  this.requested=true;const done=w._beginTextureLoad?.()||(()=>{});
  try{(loader||new THREE.ImageLoader()).load(new URL('./assets/environment/foliage-orthoviews.webp',import.meta.url).href,img=>{
   try{if(this.ended||w._disposed||this.mat||(img.naturalWidth||img.width)!==FOLIAGE_ATLAS_WIDTH||(img.naturalHeight||img.height)!==FOLIAGE_ATLAS_HEIGHT)return;
   const t=new THREE.Texture(img);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;t.needsUpdate=true;
   const m=w.foliageMat.clone();m.map=t;m.color=w.foliageMat.color;m.forceSinglePass=true;installLeafResponse(m,this.light);m.needsUpdate=true;
   this.map=t;this.mat=m;this.geometry=w.foliageHigh.slice(0,6).map(orthographicCard);this.sync(w);}finally{done();}
  },undefined,done);}catch{done();/* baseline atlas remains active */}
 }
 sync(w){for(let i=0;i<6;i++){const m=w.foliage[i],hi=w.quality==='high'&&this.mat;m.material=hi?this.mat:w.foliageMat;m.geometry=hi?this.geometry[i]:(w.quality==='low'&&w.foliageLow[i]?w.foliageLow[i]:w.foliageHigh[i]);}}
 updateLight(sun,hemi,phase,direction,valley=null){if(this.mat&&!this.ended)updateLeafResponse(this.light,sun,hemi,phase,direction,valley);}
 updateWind(elapsed,dt,weather){if(this.mat&&!this.ended)updateLeafWind(this.light,elapsed,dt,weather,!!this.motionPreference?.matches);}
 dispose(){this.ended=true;for(const g of this.geometry)g.dispose();this.geometry=[];this.mat?.dispose();this.map?.dispose();this.mat=this.map=null;}
}
