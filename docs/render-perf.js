/* Coastline local-only opt-in performance inspector. No network, storage,
 * tracking, hardware fingerprint, new renderer, timer loop or game mutation.
 * Collect actual completed drive-frame intervals, CPU callback wall time and
 * optional nonblocking WebGL2 elapsed queries. */
const finite = Number.isFinite;
const pos = n => finite(n) && n >= 0;
const sampleCount = n => finite(n) && n >= 0 ? Math.floor(n) : null;
const CAPACITY=1800;
const WINDOW_MS=8000;
const REPORT_MS=500;
const GPU_INTERVAL_MS=250;
const POLL_INTERVAL_MS=125;
const MAX_PENDING=3;
const MAX_QUERY_AGE_MS=3000;

class WindowSamples {
  constructor(capacity=CAPACITY) {
    this.capacity=capacity;this.values=new Float64Array(capacity);
    this.stamps=new Float64Array(capacity);this.start=0;this.n=0;
  }
  clear(){this.start=0;this.n=0;}
  trim(now){
    while(this.n && this.stamps[this.start]<now-WINDOW_MS){
      this.start=(this.start+1)%this.capacity;this.n--;
    }
  }
  add(value,stamp){
    if(!pos(value)||!finite(stamp))return;
    this.trim(stamp);
    if(this.n===this.capacity){this.start=(this.start+1)%this.capacity;this.n--;}
    const i=(this.start+this.n)%this.capacity;
    this.stamps[i]=stamp;this.values[i]=value;this.n++;
  }
  summary(now) {
    this.trim(now);
    if(!this.n)return {n:0,median:null,p95:null,mean:null,spanMs:0};
    const values=new Array(this.n);let sum=0;
    for(let j=0;j<this.n;j++){const v=this.values[(this.start+j)%this.capacity];values[j]=v;sum+=v;}
    values.sort((a,b)=>a-b);
    const m=Math.floor(this.n/2),p95=Math.max(0,Math.ceil(.95*this.n)-1);
    return {n:this.n,median:this.n%2?values[m]:(values[m-1]+values[m])*.5,
      p95:values[p95],mean:sum/this.n,
      spanMs:this.stamps[(this.start+this.n-1)%this.capacity]-this.stamps[this.start]};
  }
}

class AsyncGpuSampler {
  constructor(onSample,onDisjoint) {
    this.onSample=onSample;this.onDisjoint=onDisjoint;
    this.gl=null;this.ext=null;this.renderer=null;this.active=null;this.pending=[];
    this.status='unavailable';this.lastStart=-Infinity;this.lastPoll=-Infinity;
  }
  lost(){try{return !!this.gl?.isContextLost?.();}catch{return true;}}
  _delete(query){if(query&&!this.lost()){try{this.gl?.deleteQuery(query);}catch{}}}
  clearPending({lost=false}={}) {
    if(this.active){const a=this.active;this.active=null;
      if(!lost&&!this.lost()){try{this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);}catch{}this._delete(a.query);}
    }
    if(!lost&&!this.lost())for(const e of this.pending)this._delete(e.query);
    this.pending.length=0;this.lastStart=-Infinity;this.lastPoll=-Infinity;
  }
  detach({lost=false}={}) {
    this.clearPending({lost});
    this.renderer=null;this.gl=null;this.ext=null;this.status=lost?'context-lost':'unavailable';
  }
  attach(renderer) {
    if(renderer===this.renderer)return;
    this.detach();this.renderer=renderer||null;
    if(!renderer){this.status='2d/unavailable';return;}
    try {
      const gl=renderer.getContext?.();this.gl=gl||null;
      if(!gl||this.lost()||!gl.createQuery||!gl.beginQuery||!gl.endQuery||
        !gl.getQueryParameter||!gl.getQuery||!gl.getParameter||!gl.deleteQuery){
        this.status='unsupported';return;
      }
      const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
      if(!ext||!finite(ext.TIME_ELAPSED_EXT)||!finite(ext.GPU_DISJOINT_EXT)){
        this.status='unsupported';return;
      }
      const bits=gl.getQuery(ext.TIME_ELAPSED_EXT,ext.QUERY_COUNTER_BITS_EXT);
      if(!finite(bits)||bits<=0){this.status='unsupported';return;}
      this.ext=ext;this.status='waiting';
      // Clear prior disjoint state before collecting our own measurements.
      gl.getParameter(ext.GPU_DISJOINT_EXT);
    }catch{this.status='unsupported';this.ext=null;}
  }
  _fail() {
    this.clearPending({lost:this.lost()});
    this.ext=null;this.status=this.lost()?'context-lost':'unavailable';
    this.onDisjoint(); // remove stale readings on error, not a guessed value
  }
  _disjoint() {
    this.clearPending();this.status='disjoint';this.onDisjoint();
  }
  resetSegment(){
    this.clearPending({lost:this.lost()});
    if(this.ext)this.status='waiting';
  }
  poll(now){
    if(!this.ext||!this.pending.length||now-this.lastPoll<POLL_INTERVAL_MS)return;
    if(this.lost()){this._fail();return;}
    this.lastPoll=now;
    try {
      // FIFO consumption: explicit availability first; no wait, busy loop,
      // finish(), readPixels(), sync wait, or QUERY_RESULT before available.
      while(this.pending.length){
        const entry=this.pending[0];
        if(now<=entry.stamp)break; // not in same rAF task
        if(now-entry.stamp>MAX_QUERY_AGE_MS){this.pending.shift();this._delete(entry.query);continue;}
        const available=this.gl.getQueryParameter(entry.query,this.gl.QUERY_RESULT_AVAILABLE);
        const disjoint=this.gl.getParameter(this.ext.GPU_DISJOINT_EXT);
        if(disjoint){this._disjoint();return;}
        if(!available)break;
        const raw=this.gl.getQueryParameter(entry.query,this.gl.QUERY_RESULT);
        this.pending.shift();this._delete(entry.query);
        // Spec returns nanoseconds using full JS Number range.
        if(pos(raw)&&raw>0){this.onSample(raw/1e6,entry.stamp);this.status='sampled';}
      }
    }catch{this._fail();}
  }
  begin(stamp){
    if(!this.ext||this.active||this.pending.length>=MAX_PENDING||
       stamp-this.lastStart<GPU_INTERVAL_MS)return;
    if(this.lost()){this._fail();return;}
    this.lastStart=stamp;
    let query=null;
    try {
      if(this.gl.getParameter(this.ext.GPU_DISJOINT_EXT)){this._disjoint();this.lastStart=stamp;return;}
      // Avoid ending or nesting another tool's already-active elapsed query.
      if(this.gl.getQuery(this.ext.TIME_ELAPSED_EXT,this.gl.CURRENT_QUERY))return;
      query=this.gl.createQuery();if(!query)return;
      this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT,query);
      this.active={query,stamp};
    }catch{
      if(query)this._delete(query);
      this._fail();
    }
  }
  end(success) {
    const a=this.active;if(!a)return;
    this.active=null;
    if(this.lost()){this._fail();return;}
    try{
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      if(success)this.pending.push(a);else this._delete(a.query);
    }catch{
      this._delete(a.query);this._fail();
    }
  }
  summary(){return {status:this.status,pending:this.pending.length,capacity:MAX_PENDING,samplingIntervalMs:GPU_INTERVAL_MS};}
}

const cleanMeta = m => ({
  quality:typeof m.quality==='string'?m.quality:'unknown',
  qualityMode:typeof m.qualityMode==='string'?m.qualityMode:null,
  resolutionMode:typeof m.resolutionMode==='string'?m.resolutionMode:null,
  width:sampleCount(m.width),height:sampleCount(m.height),
  resolutionScale:pos(m.resolutionScale)?m.resolutionScale:null,
  camera:typeof m.camera==='string'?m.camera:null,
  traffic:typeof m.traffic==='string'?m.traffic:null,
  timeMode:typeof m.timeMode==='string'?m.timeMode:null,
  weather:typeof m.weather==='string'?m.weather:null,
  car:typeof m.car==='string'?m.car:null,
  chaseStyle:typeof m.chaseStyle==='string'?m.chaseStyle:null,
  steering:typeof m.steering==='string'?m.steering:null,
  cinematic:typeof m.cinematic==='string'?m.cinematic:null,
  hudMode:typeof m.hudMode==='string'?m.hudMode:null,
  software:!!m.softwareGL,
  renderer:m.renderer?'WebGL':'Compatibility 2D',
  shadowEnabled:!!m.shadowEnabled,
  postFx:typeof m.postFx==='string'?m.postFx:'off:off:0',
  planarSelected:!!m.planarSelected,
});
const freezeSnapshot = obj => {for(const value of Object.values(obj))if(value&&typeof value==='object'&&!Object.isFrozen(value))freezeSnapshot(value);return Object.freeze(obj);};
const signature = m => [m.renderer,m.software,m.quality,m.qualityMode,m.resolutionMode,m.width,m.height,m.resolutionScale,m.camera,m.traffic,m.timeMode,m.weather,m.car,m.chaseStyle,m.steering,m.cinematic,m.hudMode,m.shadowEnabled,m.postFx,m.planarSelected].join('|');

/**
 * Caller contract:
 * - Off by default; do not create metadata object or draw closure when off.
 * - beginFrame() only for active drive frames that will actually render.
 * - measureRender() wraps one complete synchronous rendered frame (all render
 *   passes at once). Call finishFrame() after JS/HUD work to record CPU time.
 * - suspend() on overlay/hidden; contextLost() on loss.
 * - No FPS or GPU time interpretation beyond measured cadence/submission.
 */
export class RenderPerformanceInspector {
  constructor({now=()=>performance.now(),onUpdate=()=>{}}={}){
    this.now=now;this.onUpdate=onUpdate;this.enabled=false;this.state='disabled';
    this.windows=null;this.frame=null;this.lastFrame=null;this.renderer=null;
    this.lastReport=-Infinity;this.segment=null;this.meta=null;this.lastRender=null;
    this.snapshot=Object.freeze({enabled:false,state:'disabled'});
    this.gpu=new AsyncGpuSampler((ms,t)=>this.windows?.gpu.add(ms,t),()=>this.windows?.gpu.clear());
  }
  _emit(snapshot){
    this.snapshot=freezeSnapshot(snapshot);
    try{this.onUpdate(this.snapshot);}catch{} // diagnostic UI cannot stop game
  }
  setEnabled(enabled){
    const next=!!enabled;if(next===this.enabled)return;
    this.enabled=next;this.frame=null;this.lastFrame=null;this.segment=null;this.meta=null;this.lastRender=null;this.lastReport=-Infinity;
    this.gpu.detach();this.renderer=null;
    if(next){
      this.windows={frame:new WindowSamples(),cpu:new WindowSamples(),submit:new WindowSamples(),
        gpu:new WindowSamples(64),calls:new WindowSamples(),triangles:new WindowSamples()};
      this.state='waiting';this._emit({enabled:true,state:'waiting'});
    }else{
      this.windows=null;this.state='disabled';this._emit({enabled:false,state:'disabled'});
    }
  }
  _clearSegment(){
    this.frame=null;this.lastFrame=null;this.lastRender=null;this.lastReport=-Infinity;
    if(this.windows)for(const window of Object.values(this.windows))window.clear();
    this.gpu.resetSegment();
  }
  suspend(reason='paused'){
    if(!this.enabled||this.state===reason)return;
    this._clearSegment();this.segment=null;this.state=reason;
    this._emit({enabled:true,state:reason});
  }
  contextLost(){
    if(!this.enabled)return;
    this.gpu.detach({lost:true});this._clearSegment();this.renderer=null;this.segment=null;
    this.state='context-lost';this._emit({enabled:true,state:'context-lost'});
  }
  beginFrame(rafStamp,meta={}){
    if(!this.enabled)return false;
    if(meta.active===false||!finite(rafStamp)){
      this.suspend(meta.reason||'paused');return false;
    }
    if(this.frame)this.abortFrame(); // incomplete previous frame, never count
    const clean=cleanMeta(meta),key=signature(clean),renderer=meta.renderer||null;
    if(this.state!=='active'||key!==this.segment||renderer!==this.renderer||
       (this.lastFrame!==null&&rafStamp<=this.lastFrame)){
      this._clearSegment();this.segment=key;this.state='active';this.renderer=renderer;
      this.gpu.attach(this.renderer);
    }
    this.meta=clean;
    this.frame={stamp:rafStamp,cpuStart:this.now(),rendered:false,submit:0,info:null,shadowUpdated:null};
    // At most three pending queries, polled in a later rAF task after their
    // submission, while active. No independent timer is scheduled.
    this.gpu.poll(rafStamp);
    return true;
  }
  measureRender(renderer,draw){
    if(!this.enabled||!this.frame)return draw();
    const frame=this.frame;
    let info=renderer?.info||null,reset=false,oldAutoReset=null,success=false;
    // Scoped manual reset includes all passes in this complete drive render.
    // Never leave global auto-reset changed for captures/PMREM/other renderers.
    if(info&&typeof info.reset==='function'&&typeof info.autoReset==='boolean'){
      oldAutoReset=info.autoReset;
      try{info.autoReset=false;info.reset();reset=true;}catch{try{info.autoReset=oldAutoReset;}catch{}info=null;}
    }else info=null;
    if (renderer?.shadowMap?.enabled)frame.shadowUpdated=!!(renderer.shadowMap.autoUpdate||renderer.shadowMap.needsUpdate);
    if(renderer&&renderer===this.renderer)this.gpu.begin(frame.stamp);
    const before=this.now();
    try {
      const result=draw();success=true;return result;
    } finally {
      const elapsed=this.now()-before;
      if(renderer&&renderer===this.renderer)this.gpu.end(success);
      try {
        if(success&&frame===this.frame){
          frame.rendered=true;
          if(pos(elapsed))frame.submit+=elapsed;
          if(reset&&info){
            const calls=sampleCount(info.render?.calls),triangles=sampleCount(info.render?.triangles);
            if(calls!==null&&triangles!==null){
              const previous=frame.info;
              frame.info={calls:calls+(previous?.calls||0),triangles:triangles+(previous?.triangles||0),
                geometries:sampleCount(info.memory?.geometries),textures:sampleCount(info.memory?.textures)};
            }
          }
        }
      }catch{
        // Metrics failure must not affect successful drawing.
      }finally{
        if(reset)try{info.autoReset=oldAutoReset;}catch{}
        if(!success)this.abortFrame();
      }
    }
  }
  abortFrame(){
    if(this.frame){this.gpu.end(false);this.frame=null;this.lastFrame=null;}
  }
  finishFrame(){
    if(!this.enabled||!this.frame)return false;
    const frame=this.frame;this.frame=null;
    if(!frame.rendered){this.lastFrame=null;return false;}
    const stamp=frame.stamp,elapsed=this.now()-frame.cpuStart;
    if(this.lastFrame!==null&&stamp>this.lastFrame)this.windows.frame.add(stamp-this.lastFrame,stamp);
    this.lastFrame=stamp;
    if(pos(elapsed))this.windows.cpu.add(elapsed,stamp);
    if(pos(frame.submit))this.windows.submit.add(frame.submit,stamp);
    if(frame.info){
      this.windows.calls.add(frame.info.calls,stamp);this.windows.triangles.add(frame.info.triangles,stamp);
      this.lastRender={...frame.info,shadowUpdated:frame.shadowUpdated};
    }else this.lastRender=null;
    if(stamp-this.lastReport>=REPORT_MS){
      this.lastReport=stamp;this._publish(stamp);
    }
    return true;
  }
  _publish(stamp) {
    const stats={};
    for(const [key,window] of Object.entries(this.windows))stats[key]=window.summary(stamp);
    const fps=stats.frame.mean>0?1000/stats.frame.mean:null;
    this._emit({enabled:true,state:'active',meta:{...this.meta},
      frame:stats.frame,cpu:stats.cpu,submit:stats.submit,gpu:stats.gpu,
      gpuQuery:this.gpu.summary(),draws:stats.calls,triangles:stats.triangles,
      fps,lastRender:this.lastRender?{...this.lastRender}:null,windowMs:WINDOW_MS,
      // Frame interval samples and GPU elapsed samples are different sets.
      // Never present their sum as a frame budget or CPU utilization.
      ready:stats.frame.n>=10 && stats.frame.spanMs>=250});
  }
  getSnapshot(){return this.snapshot;}
  dispose(){this.setEnabled(false);}
}

const ms=n=>finite(n)?n.toFixed(1)+' ms':'—';
const int=n=>finite(n)?Math.round(n).toLocaleString('en-US'):'—';
const summary=(s,min=1)=>s?.n>=min?ms(s.median)+' / '+ms(s.p95)+' (n='+s.n+')':'collecting';
/** DOM-safe text suitable for a compact <pre>, aria-live off. No HTML injection. */
export function formatRenderPerformance(s){
  if(!s?.enabled)return '';
  if(s.state!=='active')return 'Performance inspector · '+(s.state==='waiting'?'waiting for drive':s.state);
  const m=s.meta||{},backend=m.renderer==='WebGL'?(m.software?'WebGL · software detected':'WebGL · hardware not verified'):'Compatibility 2D';
  const q=m.renderer==='WebGL'?(m.qualityMode==='auto'?'Auto → '+m.quality:m.quality):'2D';
  const target=m.resolutionMode==='auto'?(finite(m.resolutionScale)?'Auto '+Math.round(m.resolutionScale*100)+'%':'Auto'):m.resolutionMode?m.resolutionMode+'p':null;
  const scenario=[m.car,m.camera==='chase'&&m.chaseStyle?m.camera+'/'+m.chaseStyle:m.camera,m.weather,m.timeMode,m.traffic?m.traffic+' traffic':null].filter(Boolean).join(' · ');
  const lines=[
    backend+' · '+q+' · '+(m.width??'—')+'×'+(m.height??'—')+(target?' ('+target+')':''),
    ...(scenario?[scenario]:[]),
    ...(m.postFx&&m.postFx!=='off:off:0'?['Post FX requested:actual:samples '+m.postFx]:[]),
    ...(m.planarSelected?['Scenic planar selected (exclusive)']:[]),
    s.ready?(s.fps?.toFixed(1)||'—')+' FPS avg · frame p50/p95 '+summary(s.frame,10):'Collecting active drive frames…',
    'JS + render submit p50/p95 '+summary(s.cpu),
    'Render submit only p50/p95 '+summary(s.submit),
  ];
  if(s.gpuQuery?.status==='sampled'&&s.gpu?.n>=5)lines.push('GPU render sampled p50/p95 '+summary(s.gpu,5));
  else if(s.gpuQuery?.status==='sampled'&&s.gpu?.n)lines.push('GPU render sampled: collecting (n='+s.gpu.n+')');
  else lines.push('GPU render: '+(s.gpuQuery?.status==='waiting'?'waiting for asynchronous samples':s.gpuQuery?.status==='disjoint'?'timer disjoint, samples cleared':'not available'));
  if(s.lastRender)lines.push('Draws '+int(s.lastRender.calls)+' · tris '+int(s.lastRender.triangles)+(m.shadowEnabled&&s.lastRender.shadowUpdated!==null?(s.lastRender.shadowUpdated?' · shadow refresh':' · cached shadow'):''));
  else lines.push('WebGL draws / triangles: —');
  return lines.join('\n');
}
