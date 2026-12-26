// Adaptive quality decisions, separate from the displayed FPS counter. Feed it
// active driving frame intervals only. A change is a trial: it is undone, then
// held off, if it does not help. Times are seconds of sampled driving.
const WINDOW_SECONDS = 4, WINDOW_SAMPLES = 20, STALL_SECONDS = 1;
const DEGRADE = 1, UPGRADE = 2;

export class AdaptiveQuality {
  constructor() { this.reset(); }

  // Explicit user context change: forget trials, holds and backoff.
  reset() {
    this.time = 0; this.trial = 0; this.settle = false;
    this.baseline = 0; this.previousQuality = 'high'; this.previousScale = 1;
    // Each degrade remedy keeps its own failure record; one that did not help
    // never rules out the other. The cooldown only spaces the two apart.
    this.action = ''; this.cooldown = 0;
    this.remedies = {quality: {failures: 0, failedMean: 0, hold: 0},
      resolution: {failures: 0, failedMean: 0, hold: 0}};
    this.upgradeFailures = 0; this.upgradeHold = 0; this.upgradedAt = -Infinity;
    this.changedAt = -Infinity;
    this.interrupt();
  }

  // Pause, hidden tab or context loss: never join samples across the gap.
  interrupt() {
    this.sum = 0; this.count = 0; this.max = 0;
    this.bad = 0; this.badSum = 0; this.good = 0;
    if (this.trial) this.settle = true;
  }

  // As reset(), but returns the state to restore if a trial was still unproven.
  cancel() {
    const back = this.trial ? this.previous() : null;
    this.reset();
    return back;
  }

  previous() { return {quality: this.previousQuality, scale: this.previousScale}; }

  failUpgrade() {
    this.upgradeFailures++;
    this.upgradeHold = this.time + Math.min(560, 35 * 2 ** this.upgradeFailures);
    this.upgradedAt = -Infinity;
  }

  begin(kind, quality, scale, nextQuality, nextScale) {
    this.trial = kind; this.settle = true;
    this.previousQuality = quality; this.previousScale = scale;
    this.changedAt = this.time; this.bad = 0; this.badSum = 0; this.good = 0;
    return {quality: nextQuality, scale: nextScale};
  }

  // Returns null (the normal case) or the {quality, scale} to apply.
  sample(seconds, quality, scale, canScale, canUpgrade) {
    if (!(seconds > 0) || seconds > STALL_SECONDS) return null;
    this.time += seconds; this.sum += seconds; this.count++;
    if (seconds > this.max) this.max = seconds;
    if (this.sum < WINDOW_SECONDS || this.count < WINDOW_SAMPLES) return null;
    // The single longest frame in a window never drives a decision.
    const mean = (this.sum - this.max) / (this.count - 1);
    this.sum = 0; this.count = 0; this.max = 0;
    // The first window after a change holds rebuild/compile hitches.
    if (this.settle) { this.settle = false; return null; }
    const fps = 1 / mean, slow = fps < (quality === 'high' ? 42 : 38);

    if (this.trial === DEGRADE) {
      this.trial = 0; this.changedAt = this.time;
      const remedy = this.remedies[this.action];
      if (mean <= this.baseline * .88) {
        remedy.failures = 0; remedy.failedMean = 0;
        if (this.time - this.upgradedAt < 60) this.failUpgrade();
        return null;
      }
      remedy.failures++;
      remedy.failedMean = this.baseline;
      remedy.hold = this.time + Math.min(480, 60 * 2 ** (remedy.failures - 1));
      this.cooldown = this.time + 60;
      this.settle = true;
      return this.previous();
    }
    if (this.trial === UPGRADE) {
      this.trial = 0;
      if (!slow) return null;
      this.failUpgrade(); this.changedAt = this.time; this.settle = true;
      return this.previous();
    }

    if (slow) {
      this.good = 0; this.badSum += mean;
      if (++this.bad < 2) return null;
      const baseline = this.badSum / 2;
      this.bad = 0; this.badSum = 0;
      // After a useless reduction, retry that same remedy only once its hold has
      // passed AND performance is clearly worse (a steady frame cap never qualifies).
      if (this.time < this.cooldown) return null;
      const open = name => {
        const remedy = this.remedies[name];
        return this.time >= remedy.hold && baseline > remedy.failedMean * 1.15;
      };
      this.baseline = baseline;
      if (quality === 'high' && open('quality')) {
        this.action = 'quality';
        return this.begin(DEGRADE, quality, scale, 'low', scale);
      }
      if (canScale && scale > .48 && open('resolution')) {
        this.action = 'resolution';
        return this.begin(DEGRADE, quality, scale, quality, Math.max(.48, scale * .78));
      }
      return null;
    }
    this.bad = 0; this.badSum = 0;
    if (fps <= 57) { this.good = 0; return null; }
    if (++this.good < 2) return null;
    for (const remedy of Object.values(this.remedies)) remedy.failedMean = 0;
    const raiseScale = canScale && scale < .98;
    if (!canUpgrade || (quality !== 'low' && !raiseScale) || this.time - this.changedAt <= 35 || this.time < this.upgradeHold) return null;
    this.upgradedAt = this.time;
    return raiseScale
      ? this.begin(UPGRADE, quality, scale, quality, Math.min(1, scale + .12))
      : this.begin(UPGRADE, quality, scale, 'high', scale);
  }
}

// Pure rendering-density policy. Dimensions are logical CSS pixels, not framebuffer pixels.
const clampRatio = ratio => Math.max(.35, Math.min(3, ratio));
const positive = (value, fallback = 1) => Number.isFinite(value) && value > 0 ? value : fallback;

/**
 * Fixed resolutions are bounding boxes, not aspect ratios: a widescreen or portrait
 * display fills its existing viewport without stretching the camera image. Auto uses
 * the quality/device cap and the performance controller's adaptive scale.
 */
export function renderPixelRatio({
  width, height, mode = 'auto', quality = 'high', mobile = false,
  devicePixelRatio = 1, adaptiveScale = 1
} = {}) {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return 1;
  if (mode === '1080' || mode === '720') {
    const landscape = width >= height;
    const longSide = mode === '1080' ? 1920 : 1280;
    const shortSide = mode === '1080' ? 1080 : 720;
    const maxWidth = landscape ? longSide : shortSide;
    const maxHeight = landscape ? shortSide : longSide;
    return clampRatio(Math.min(maxWidth / width, maxHeight / height));
  }
  const cap = quality === 'low' ? (mobile ? .90 : .94) : (mobile ? 1.25 : 1.65);
  return clampRatio(Math.min(positive(devicePixelRatio), cap) * positive(adaptiveScale));
}
