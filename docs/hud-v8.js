/** Presentation-only Coastline HUD. No input listeners on the game canvas,
 * no physics mutation, no rendering work, no duplicate simulation state.
 * Root supplies authoritative camera/handling/physical-gauge availability.
 */
import {buildNetworkOverlay,routeNetworkMask} from './route-network-preview.js';
export const HUD_MODES=Object.freeze(['adaptive','full','minimal','immersive']);
export const HUD_STORAGE_KEY='coastline-hud-presentation-v8';
export function normalizeHudMode(value){return HUD_MODES.includes(value)?value:'adaptive';}
export function resolveHudPresentation({mode='adaptive',cameraMode='chase',physicalInstruments=false,handlingMode='assisted',handbrakeAvailable=false,driftActive=false}={}){
 mode=normalizeHudMode(mode);const camera=cameraMode==='cockpit'?'cockpit':'chase',driftMode=handlingMode==='drift'||handlingMode==='sport',sport=driftMode&&handbrakeAvailable===true;
 // Only hide a duplicate speedometer automatically when the actual in-car
 // instruments exist and are functional. Loading/failure retains full speed.
 const hasGauges=camera==='cockpit'&&physicalInstruments===true,visible=mode!=='immersive';
 return {mode,camera,handling:driftMode?'sport':handlingMode==='manual'||handlingMode==='freeroam'?handlingMode:'assisted',showSpeed:visible&&(mode==='full'||!hasGauges),showTrip:mode==='adaptive'||mode==='full',showScene:mode==='adaptive'||mode==='full',showBrand:visible,showRoute:mode==='full'||mode==='adaptive'&&camera==='chase',showHandbrake:sport,showDrift:sport&&driftActive===true&&visible};
}
/** Actual road centerline preview. The road stays aligned around its local
 * tangent instead of twitching with drift yaw; the driver arrow reflects the
 * actual body heading. Metric callback (V7 roadMetric) converts sampled travel
 * metres into z; fall back to the 2D derivative for older flat roads.
 */
export function buildRoutePreview({sim,roadX,roadMetric,activeRouteId,ahead=180,behind=28,step=4}={}){
 if(!sim||!Number.isFinite(sim.x)||!Number.isFinite(sim.z)||typeof roadX!=='function')return null;
 const z0=sim.z,x0=sim.x,slope=(z)=>(roadX(z+.25)-roadX(z-.25))/.5,tangent=Math.atan(slope(z0)),sense=sim.freeRoam===true&&Math.cos(sim.heading-tangent)<0?-1:1,heading=sense<0?tangent+Math.PI:tangent;if(!Number.isFinite(heading))return null;
 const metric=z=>{const v=typeof roadMetric==='function'?roadMetric(z):Math.hypot(1,slope(z));return Number.isFinite(v)&&v>0?Math.max(1,v):1;};
 const zStep=(z,d)=>{const mid=z+d/metric(z)*.5;return z+d/metric(mid);};
 const safeAhead=Math.max(1,Math.min(300,Number.isFinite(ahead)?ahead:180)),safeBehind=Math.max(0,Math.min(80,Number.isFinite(behind)?behind:28)),spacing=Math.max(2,Math.min(12,Number.isFinite(step)?step:4));
 const cos=Math.cos(heading),sin=Math.sin(heading),scale=.34,cx=66,cy=70,coords=[];
 let back=z0;for(let rem=safeBehind;rem>1e-6;){const d=Math.min(spacing,rem);back=zStep(back,sense*d);rem-=d;}
 let z=back;for(let d=0;d<=safeAhead+safeBehind+1e-6;){const wx=roadX(z);if(!Number.isFinite(wx))return null;const dx=wx-x0,dz=z-z0,rx=dx*cos-dz*sin,forward=-dx*sin-dz*cos;coords.push([cx+rx*scale,cy-forward*scale]);const ds=Math.min(spacing,safeAhead+safeBehind-d);if(ds<1e-6)break;z=zStep(z,-sense*ds);d+=ds;}
 const data=coords.map(([x,y],i)=>(i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)).join(' ');
 const driver=Number.isFinite(sim.heading)?sim.heading:heading,delta=Math.atan2(Math.sin(driver-heading),Math.cos(driver-heading));
 const result={path:data,rotation:-delta*180/Math.PI,points:coords.length,lookAheadMetres:safeAhead};
 if(typeof activeRouteId==='string'){const network=buildNetworkOverlay({sim,activeRouteId,zFrom:back,zTo:z,heading,sense,ahead:safeAhead,scale,cx,cy});if(network)result.network=network;}
 return result;
}
export function feedbackTone(text){const m=String(text||'').trim().toLowerCase();if(/^(impact|collision|off[- ]road|handbrake unavailable|tilt unavailable|graphics paused)/.test(m))return 'warning';if(/^(close pass|near miss|drift complete)/.test(m))return 'positive';return 'neutral';}
function storageOrNull(storage){if(storage!==undefined)return storage;try{return globalThis.localStorage||null;}catch{return null;}}
function readMode(storage){try{return normalizeHudMode(storage?.getItem?.(HUD_STORAGE_KEY));}catch{return 'adaptive';}}
function writeMode(storage,mode){try{storage?.setItem?.(HUD_STORAGE_KEY,mode);}catch{/* private mode / blocked storage is harmless */}}
function setData(el,key,value){if(el?.dataset&&el.dataset[key]!==value)el.dataset[key]=value;}
function mirror(target,source){if(target&&source&&target.textContent!==source.textContent)target.textContent=source.textContent;}
function show(el,visible){if(el&&el.hidden===visible)el.hidden=!visible;}
/** Optional initialMode and storage let the root own preferences or test in
 * Node. A native select change persists locally, without altering game prefs.
 */
export class HudPresenter {
 constructor(doc=globalThis.document,{initialMode,storage,onModeChange}={}){
  this.doc=doc;this.storage=storageOrNull(storage);this.mode=initialMode===undefined?readMode(this.storage):normalizeHudMode(initialMode);this.onModeChange=onModeChange;
  const byId=id=>doc?.getElementById?.(id)||null;this.elements={root:byId('driveView'),select:byId('hudSelect'),distance:byId('distance'),nearMisses:byId('nearMisses'),pauseDistance:byId('pauseDistance'),pauseNearMisses:byId('pauseNearMisses'),handbrake:byId('handbrakeBtn'),keyHint:byId('driftKeyHint'),drift:byId('driftIndicator'),toast:byId('toast'),route:byId('routePreview'),routeLabel:byId('routeLabel'),routeBase:byId('routePathBase'),routeLine:byId('routePathLine'),routePlayer:byId('routePlayer'),routeAlternate:byId('routePathAlternate'),routeCue:byId('routeCue')};
  this.inputs={cameraMode:'chase',physicalInstruments:false,handlingMode:'assisted',handbrakeAvailable:false,driftActive:false,sim:null,roadX:null,roadMetric:null,routeName:'Road ahead',activeRouteId:null};this.routeKey='';
  this.handleSelect=()=>this.setMode(this.elements.select?.value,{notify:true});
  this.elements.select?.addEventListener?.('change',this.handleSelect);this.apply();
 }
 setMode(mode,{persist=true,notify=false}={}){
  const next=normalizeHudMode(mode),changed=next!==this.mode;this.mode=next;if(persist)writeMode(this.storage,next);const result=this.apply();if(changed&&notify)this.onModeChange?.(next,result);return result;
 }
 update(input={}){for(const key of Object.keys(this.inputs))if(Object.prototype.hasOwnProperty.call(input,key))this.inputs[key]=input[key];return this.apply();}
 apply(){const e=this.elements,s=resolveHudPresentation({mode:this.mode,...this.inputs});
  if(e.select&&e.select.value!==s.mode)e.select.value=s.mode;
  setData(e.root,'camera',s.camera);setData(e.root,'hudMode',s.mode);setData(e.root,'handling',s.handling);
  for(const [key,visible] of [['showSpeed',s.showSpeed],['showTrip',s.showTrip],['showScene',s.showScene],['showBrand',s.showBrand]])setData(e.root,key,visible?'yes':'no');
  show(e.handbrake,s.showHandbrake);show(e.keyHint,s.showHandbrake);show(e.drift,s.showDrift);
  const i=this.inputs,sim=i.sim;let routeVisible=false;
  if(e.routeLabel&&e.routeLabel.textContent!==i.routeName)e.routeLabel.textContent=i.routeName;
  if(s.showRoute&&sim&&typeof i.roadX==='function'){
   const key=[Math.round(sim.x*4),Math.round(sim.z*1.5),Math.round((sim.heading||0)*40),i.routeName,i.activeRouteId,routeNetworkMask(sim)].join('/');
   if(key!==this.routeKey||e.route?.hidden){const route=buildRoutePreview(i);if(route){this.routeKey=key;e.routeBase?.setAttribute?.('d',route.path);e.routeLine?.setAttribute?.('d',route.path);e.routeAlternate?.setAttribute?.('d',route.network?.alternatePath||'');if(e.routeCue){const cue=route.network?.cue;e.routeCue.textContent=cue?.text||'';show(e.routeCue,!!cue);}e.routePlayer?.setAttribute?.('transform',`rotate(${route.rotation.toFixed(1)} 66 70)`);routeVisible=true;}else {this.routeKey='';e.routeAlternate?.setAttribute?.('d','');show(e.routeCue,false);}}else routeVisible=true;
  }
  show(e.route,routeVisible);
  mirror(e.pauseDistance,e.distance);mirror(e.pauseNearMisses,e.nearMisses);
  setData(e.toast,'tone',feedbackTone(e.toast?.textContent));return s;
 }
 dispose(){this.elements.select?.removeEventListener?.('change',this.handleSelect);}
}
