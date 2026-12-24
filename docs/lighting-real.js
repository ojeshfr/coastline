import * as THREE from './vendor/three.module.js';
import { HDRLoader } from './vendor/loaders/HDRLoader.js';
/** Optional, locally bundled CC0 sky reflection. One PMREM bake per session;
 * never blocks boot or modifies the low-quality renderer.
 */
export class ReflectionEnvironment {
 constructor(renderer,scene){
  this.renderer=renderer;this.scene=scene;this.base=scene.environment;this.wanted=false;this.pending=null;this.target=null;this.disposed=false;
 }
 setHigh(enabled){
  if(this.disposed)return;
  this.wanted=!!enabled;
  if(!this.wanted){this.scene.environment=this.base;return;}
  if(this.target){this.scene.environment=this.target.texture;return;}
  if(this.pending)return;
  // Real renderer required; test/compatibility adapters keep their baseline.
  if(!this.renderer?.isWebGLRenderer)return;
  const loader=new HDRLoader();
  this.pending=loader.loadAsync(new URL('./assets/environment/kloppenheim_05_puresky.hdr',import.meta.url).href)
   .then(tex=>{
    if(this.disposed){tex.dispose();return;}
    tex.mapping=THREE.EquirectangularReflectionMapping;
    let generator;
    try{
     generator=new THREE.PMREMGenerator(this.renderer);
     this.target=generator.fromEquirectangular(tex);
     if(this.wanted)this.scene.environment=this.target.texture;
    }finally{generator?.dispose();tex.dispose();}
   })
   .catch(err=>{if(!this.disposed)console.warn('Detailed sky reflection unavailable; retaining procedural reflection.',err?.message||err);})
   .finally(()=>{this.pending=null;});
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;this.wanted=false;this.scene.environment=this.base;this.target?.dispose();this.target=null;
 }
}
