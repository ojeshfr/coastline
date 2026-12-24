// Optional, independent of post FX. One stable light-space texel grid for
// a following orthographic directional light. This is NOT softer shadows;
// it reduces sub-texel crawl at fixed sun direction with the same PCFSoft
// filter, same frustum size, and no additional draw or render target.
import {Vector3} from './vendor/three.module.js';
export class StableShadowTarget{
 constructor(){this.forward=new Vector3();this.right=new Vector3();this.up=new Vector3();}
 snap(out,desired,lightDirection,shadow){
  out.copy(desired);const c=shadow?.camera,m=shadow?.mapSize;
  if(!c?.isOrthographicCamera||c.view?.enabled||!m||!Number.isFinite(c.zoom)||c.zoom<=0||m.x<=0||m.y<=0)return false;
  const tx=(c.right-c.left)/(m.x*c.zoom),ty=(c.top-c.bottom)/(m.y*c.zoom);
  if(!(tx>0&&ty>0&&Number.isFinite(tx+ty)))return false;
  // Three orthographic light camera lookAt basis uses +Z from target to light,
  // +X = up × Z, +Y = Z × X. Ignore near-parallel singular orientations.
  const z=this.forward.copy(lightDirection);
  if(!(z.lengthSq()>1.e-12&&Number.isFinite(z.lengthSq())))return false;
  z.normalize();const x=this.right.crossVectors(c.up,z);
  if(x.lengthSq()<1.e-6)return false;x.normalize();
  const y=this.up.crossVectors(z,x).normalize();
  const px=desired.dot(x),py=desired.dot(y),dx=Math.round(px/tx)*tx-px,dy=Math.round(py/ty)*ty-py;
  if(!Number.isFinite(dx+dy))return false;
  // max half a texel along either light-camera axis, no change in view
  // direction or target/light separation; no world axis snap needed.
  out.addScaledVector(x,dx).addScaledVector(y,dy);
  return true;
 }
}
