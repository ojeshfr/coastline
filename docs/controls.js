// COASTLINE · Input is read once per simulation step. No sensor values leave the device.
const KEY = { ArrowLeft:"left", KeyA:"left", ArrowRight:"right", KeyD:"right",
  ArrowUp:"gas", KeyW:"gas", ArrowDown:"brake", KeyS:"brake", Space:"brake" };
const FALLBACK = { ArrowLeft:"ArrowLeft", ArrowRight:"ArrowRight", ArrowUp:"ArrowUp",
  ArrowDown:"ArrowDown", " ":"Space", Spacebar:"Space", Enter:"Enter",
  a:"KeyA", d:"KeyD", w:"KeyW", s:"KeyS", j:"KeyJ", k:"KeyK", l:"KeyL" };
const NAMES = ["left","right","gas","brake","handbrake"];
const clamp = (v,lo,hi) => Math.max(lo, Math.min(hi,v));
const RAD = Math.PI/180;

export class Controls {
  constructor(root=document) {
    this.root = root;
    this.doc = root.nodeType === 9 ? root : root.ownerDocument;
    this.win = this.doc.defaultView;
    this._buttons = [...root.querySelectorAll("[data-control]")]
      .filter(b => NAMES.includes(b.dataset.control));
    this.active = true; this.handbrakeEnabled = false;
    this.tiltEnabled = false;
    this._cal = null; this._angle = null; this._roll = 0; this._tiltAt = -Infinity;
    this.shift = 0;
    this.padIndex = null; this.resetCameraInput();
    this.padReady = false;
    this.bumpers = 0;
    this._keys = new Map(); this._pointers = new Map(); this._pulses = new Map();
    this._unsub = []; this._request = 0; this._disposed=false;

    const on = (obj,type,fn,opts) => {
      if (!obj?.addEventListener) return;
      obj.addEventListener(type,fn,opts);
      this._unsub.push(() => obj.removeEventListener(type,fn,opts));
    };
    const keyCode = e => e.code || FALLBACK[e.key] || FALLBACK[e.key?.toLowerCase()];
    on(this.win,"keydown",e => {
      if (!this.active || this.doc.hidden || e.defaultPrevented || e.isComposing ||
          e.metaKey || e.ctrlKey || e.altKey || !this._inside(e.target)) return;
      const el = e.target?.closest?.("input,select,textarea,[contenteditable]:not([contenteditable=false]),button,a[href],[role=button]");
      const code = keyCode(e);
      if (!el && (code === "KeyJ" || code === "KeyK" || code === "KeyL")) {
        if (!e.repeat) this._keys.set(code,code === "KeyK" ? "rear" : code === "KeyJ" ? "lookLeft" : "lookRight");
        e.preventDefault();
        return;
      }
      if (!el && (code === "KeyQ" || code === "KeyE")) {
        e.preventDefault();
        if (!e.repeat) this.queueShift(code === "KeyE" ? 1 : -1);
        return;
      }
      let action = code==="Space"&&this.handbrakeEnabled?"handbrake":KEY[code];
      if (el) {
        if (el.matches("input,select,textarea,[contenteditable]:not([contenteditable=false])")) return;
        // Native UI buttons retain Space/Enter activation.
        if (code === "Space" || code === "Enter") {
          if (!NAMES.includes(el.dataset?.control)) return;
          action = el.dataset.control;
        }
      }
      if (!NAMES.includes(action)||(action==="handbrake"&&!this.handbrakeEnabled)) return;
      e.preventDefault();
      if (!this._keys.has(code)) { this._keys.set(code,action); if(action==='handbrake')this.handTap=true; this._paint(); }
    },{passive:false});
    on(this.win,"keyup",e => {
      const code = keyCode(e);
      if (this._keys.delete(code)) { if (this.active) e.preventDefault(); this._paint(); }
    },{passive:false});
    const release = e => {
      const b = this._pointers.get(e.pointerId);
      if (!b || !this._pointers.delete(e.pointerId)) return;
      if (e.cancelable) e.preventDefault();
      this._paint();
    };
    for (const b of this._buttons) {
      b.style.touchAction="none";
      on(b,"pointerdown",e => {
        if (!this.active || this.doc.hidden || b.disabled || (b.dataset.control==="handbrake"&&!this.handbrakeEnabled) ||
            (e.pointerType === "mouse" && e.button !== 0)) return;
        e.preventDefault(); // Do not scroll or move keyboard focus to a pedal.
        this._pointers.set(e.pointerId,b);
        if(b.dataset.control==='handbrake')this.handTap=true;
        try { b.setPointerCapture(e.pointerId); } catch { /* window release is the fallback */ }
        this._paint();
      },{passive:false});
      on(b,"lostpointercapture",release,{passive:false});

      // VoiceOver/keyboard activation without low-level key or pointer events.
      on(b,"click",e => {
        if (e.detail !== 0 || !this.active || b.disabled || this.doc.hidden || (b.dataset.control==="handbrake"&&!this.handbrakeEnabled)) return;
        const ctl=b.dataset.control;
        this.win.clearTimeout(this._pulses.get(ctl));
        this._pulses.set(ctl, this.win.setTimeout(() => {
          this._pulses.delete(ctl); this._paint();
        },220));
        this._paint();
      });
    }
    on(this.win,"pointerup",release,{capture:true,passive:false});
    on(this.win,"pointercancel",release,{capture:true,passive:false});
    on(this.win,"gamepaddisconnected",event=>{
      if(event.gamepad.index === this.padIndex){
        this.padIndex = null; this.padReady = false; this.shift = 0; this.resetCameraInput();
      }
    });
    on(this.win,"blur",()=>this.clear());
    on(this.win,"pagehide",()=>this.clear());
    on(this.doc,"visibilitychange",()=>this.clear());
    on(this.win,"orientationchange",()=>this.recenterTilt());
    on(this.win.screen?.orientation,"change",()=>this.recenterTilt());
  }
  _inside(target) {
    return this.root === this.doc || target === this.win || this.root.contains(target);
  }
  _now() { return this.win.performance?.now?.() ?? Date.now(); }
  _down(action) {
    if (this._pulses.has(action)) return true;
    for (const v of this._keys.values()) if (v === action) return true;
    for (const b of this._pointers.values()) if (b.dataset.control === action) return true;
    return false;
  }
  _paint() {
    for (const b of this._buttons) {
      const pressed=this.active && this._down(b.dataset.control);
      b.classList.toggle("is-held",pressed); b.setAttribute("aria-pressed",String(pressed));
    }
  }
  queueShift(direction) {
    if (this.active && !this.doc.hidden && this.doc.hasFocus()) this.shift = Math.sign(direction);
  }
  takeShift() {
    const direction = this.shift;
    this.shift = 0;
    return direction;
  }
  resetCameraInput(){
    this.padGlance=0;this.padRear=false;this.padView=null;this.cycleView=false;
  }
  takeViewChange(){
    const cycle=this.cycleView;
    this.cycleView=false;
    return cycle;
  }
  rear(){
    return this.active&&!this.doc.hidden&&!this._disposed&&(this._down("rear")||this.padRear);
  }
  glance(){
    if(!this.active||this.doc.hidden||this._disposed)return 0;
    const left=this._down("lookLeft"),right=this._down("lookRight");
    return left||right?Number(right)-Number(left):this.padGlance;
  }
  readPad() {
    let pad;
    try {
      pad = Array.from(this.win.navigator.getGamepads?.() ?? []).find(item => item?.connected && item.mapping === "standard");
    } catch { this.resetCameraInput(); return null; }
    const index = pad?.index ?? null;
    if (this.padIndex !== index) {
      this.padIndex = index; this.resetCameraInput();
      this.padReady = false;
      this.bumpers = 0;
    }
    if (!pad) return null;
    const view=!!pad.buttons[3]?.pressed;
    if(view&&this.padView===false)this.cycleView=true;
    this.padView=view;
    const look=clamp(Number(pad.axes[2])||0,-1,1);
    // Separate enter and release thresholds prevent camera flicker.
    this.padRear=(Number(pad.axes[3])||0)>(this.padRear?.43:.72);
    const magnitude=Math.max(0,(Math.abs(look)-.18)/.82);
    this.padGlance=Math.sign(look)*magnitude*(.45+.55*magnitude);
    const axis = clamp(Number(pad.axes[0]) || 0, -1, 1);
    const pedal = i => clamp((Number(pad.buttons[i]?.value) - .05) / .95 || 0, 0, 1);
    const gas = pedal(7), brake = pedal(6), handbrake=!!pad.buttons[0]?.pressed;
    const left = !!pad.buttons[4]?.pressed, right = !!pad.buttons[5]?.pressed;
    const bumpers = Number(left) + Number(right) * 2;
    if (!this.padReady) {
      this.padReady = Math.abs(axis) <= .16 && !gas && !brake && !bumpers && !handbrake;
      if (!this.padReady) return null;
    }
    if (bumpers === 1 || bumpers === 2) {
      if (!(this.bumpers & bumpers)) this.queueShift(bumpers === 2 ? 1 : -1);
    }
    this.bumpers = bumpers;
    return {steer: Math.sign(axis) * Math.max(0, (Math.abs(axis) - .16) / .84), gas, brake,handbrake};
  }
  sample(consume=false) {
    if (!this.active || this.doc.hidden || this._disposed) return {steer:0,gas:0,brake:0,handbrake:0};
    const tap=this.handTap;if(consume)this.handTap=false;
    const left=this._down("left"),right=this._down("right");
    const tilt=this.tiltEnabled && this._now()-this._tiltAt<800 ? this._roll : 0;
    const pad = this.doc.hasFocus() ? this.readPad() : null;
    return { steer:left||right ? Number(right)-Number(left) : pad?.steer || tilt,
      gas:Math.max(Number(this._down("gas")),pad?.gas ?? 0), brake:Math.max(Number(this._down("brake")),pad?.brake ?? 0), handbrake:Number(this.handbrakeEnabled&&!!(tap||pad?.handbrake||this._down("handbrake"))) };
  }
  setHandbrakeEnabled(enabled) {
    if(this.handbrakeEnabled!==Boolean(enabled)){this.handbrakeEnabled=Boolean(enabled);this.clear();}
  }
  setActive(active) {
    if (this.active !== Boolean(active)) { this.active=Boolean(active); this.clear(); }
  }
  recenterTilt() { this._cal=null; this._angle=null; this._roll=0; this._tiltAt=-Infinity; }
  clear() {
    this.handTap=false;this.resetCameraInput();
    this.shift = 0; this.padReady = false; this.bumpers = 0;
    this._keys.clear();
    const captured=[...this._pointers]; this._pointers.clear();
    for (const [id,b] of captured) {
      try { if (b.hasPointerCapture?.(id)) b.releasePointerCapture(id); } catch { /* ended */ }
    }
    for (const t of this._pulses.values()) this.win.clearTimeout(t);
    this._pulses.clear(); this.recenterTilt(); this._paint();
  }
  _acceptOrientation(e) {
    if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return false;
    const beta=e.beta*RAD,gamma=e.gamma*RAD;
    const raw=this.win.screen?.orientation?.angle ?? this.win.orientation ?? 0;
    const deg=((Number(raw)%360)+360)%360||0, a=deg*RAD;
    // W3C Z-X'-Y'' frame: project gravity onto screen-right, not device-right.
    // Using beta alone in portrait or gamma alone in landscape flips at ±90°.
    const slope = Math.cos(a)*Math.cos(beta)*Math.sin(gamma)+Math.sin(a)*Math.sin(beta);
    const bank = Math.asin(clamp(slope,-1,1))/RAD;
    if (this._cal === null || this._angle !== deg) { this._cal=bank; this._angle=deg; this._roll=0; }
    const diff=bank-this._cal;
    const target=Math.sign(diff)*clamp((Math.abs(diff)-2.4)/23,0,1);
    const now=this._now(), elapsed=now-this._tiltAt;
    // 55ms smoothing, a small dead zone, and stale-reading protection.
    const blend=1-Math.exp(-clamp(elapsed,4,200)/55);
    this._roll+=blend*(target-this._roll); this._tiltAt=now;
    return true;
  }
  async enableTilt() {
    if (this._disposed || this.win.isSecureContext===false || !this.win.DeviceOrientationEvent) return false;
    if (this.tiltEnabled) { this.recenterTilt(); return true; }
    this.disableTilt();
    const id=++this._request, EventClass=this.win.DeviceOrientationEvent;
    try {
      // Must run in the original click handler before any await or timeout.
      if (typeof EventClass.requestPermission==="function" &&
          await EventClass.requestPermission()!=="granted") return false;
    } catch { return false; }
    if (this._disposed || id!==this._request) return false;
    // Some secure embeds expose the interface but never deliver readings.
    // Don't claim tilt works until a finite sample arrives.
    return new Promise(resolve=>{
      let settled=false;
      const finish=ok=>{
        if(settled) return;
        settled=true; this.win.clearTimeout(this._tiltTimer); this._tiltTimer=null;
        this._finishTilt=null; resolve(ok);
      };
      this._finishTilt=finish;
      this._onTilt=e=>{
        if(this._disposed || id!==this._request || this.doc.hidden || !this._acceptOrientation(e)) return;
        this.tiltEnabled=true; finish(true);
      };
      this._tiltTimer=this.win.setTimeout(()=>this.disableTilt(),2000);
      this.win.addEventListener("deviceorientation",this._onTilt,{passive:true});
    });
  }
  disableTilt() {
    ++this._request; this.tiltEnabled=false;
    if (this._onTilt) this.win.removeEventListener("deviceorientation",this._onTilt);
    this._onTilt=null;
    this._finishTilt?.(false);
    if(this._tiltTimer!=null) this.win.clearTimeout(this._tiltTimer);
    this._tiltTimer=null; this.recenterTilt();
  }
  dispose() {
    if(this._disposed) return;
    this._disposed=true; this.active=false;
    this.clear(); this.disableTilt();
    for (const off of this._unsub.splice(0)) off();
  }
}
