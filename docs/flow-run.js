// Score only completed, forward highway passes. Time comes from fixed physics
// steps, so pausing never consumes the streak window.
const WINDOW = 9;
const MIN_SPEED = 26;
const MIN_GAIN = 7;

export class FlowRun {
  constructor() { this.enabled = false; this.reset(); }
  reset() {
    this.score = 0;
    this.streak = 0;
    this.time = 0;
    this.lastAward = Infinity;
    this.lastZ = null;
    this.until = 0;
    this.suspend();
  }
  suspend() {
    this.passes = new WeakMap();
    this.lastZ = null;
    this.eligible = false;
    this.pending = null;
  }
  begin(dt, z, eligible) {
    this.time += dt;
    this.step = (this.step || 0) + 1;
    this.pending = null;
    if (this.time >= this.until) this.streak = 0;
    this.eligible = eligible && this.lastZ !== null && z < this.lastZ && this.lastZ-z <= 5;
    this.lastZ = z;
    if (!this.eligible) this.passes = new WeakMap();
    if (!eligible) this.streak = 0;
  }
  forget(actor) { this.passes.delete(actor); }
  sample(actor, previous, along, previousSide, side, width, length, speed, allowed) {
    if (!this.eligible || !allowed || actor.dir !== -1 || actor.route || actor.hit ||
        speed < MIN_SPEED || speed - actor.v < MIN_GAIN || along >= previous) {
      this.forget(actor);
      return;
    }
    let pass = this.passes.get(actor);
    // The traffic actor latches counted at its first center crossing. A
    // current pass may finish, but the same spawn cannot arm another.
    if (!pass && actor.counted) return;
    if (previous > length+.4 && previous < 19) {
      if (!pass || pass.step !== this.step-1) pass = {crossed:false, step:0, sign:0};
      this.passes.set(actor,pass);
    }
    if (!pass || (pass.step && pass.step !== this.step-1)) return;
    pass.step = this.step;
    if (previous >= 0 && along < 0) {
      const cross = previousSide + (side-previousSide)*previous/(previous-along);
      const gap = Math.abs(cross)-width;
      pass.crossed = gap >= .30 && gap <= 1.05 && previousSide*side > 0;
      pass.sign = Math.sign(cross);
      pass.gap = gap;
    }
    if (pass.crossed && Math.sign(side)!==pass.sign) pass.crossed = false;
    if (along > -length-.65) return;
    if (pass.crossed && (!this.pending || pass.gap < this.pending.gap)) this.pending = pass;
    this.forget(actor);
  }
  finish(z, contact) {
    if (contact) { this.streak = 0; this.suspend(); return; }
    if (!this.pending || this.lastAward-z < 18) return;
    this.lastAward = z;
    this.streak = Math.min(this.streak+1,5);
    this.score += (this.pending.gap < .57 ? 90 : 60) * this.streak;
    this.until = this.time + WINDOW;
    this.pending = null;
  }
}
