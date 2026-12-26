import assert from 'node:assert/strict';
import {createHash, webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {AUDIO_BANK} from './docs/audio-assets.js';
import {CarAudio, recordedEngineCoverage} from './docs/car-audio.js';

let assertions = 0;
function check(v, msg) { assert.ok(v, msg); assertions++; }
function eq(a, b, msg) { assert.deepEqual(a, b, msg); assertions++; }

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return {promise, resolve, reject};
}

async function flush(n = 6) {
  for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0));
}

class MockParam {
  constructor() {
    this.value = 0;
    this.instant = [];
    this.targets = [];
  }
  cancelScheduledValues() {}
  setValueAtTime(v, t) {
    this.value = v;
    this.instant.push([v, t]);
  }
  setTargetAtTime(v, t, tc) {
    this.value = v;
    this.targets.push([v, t, tc]);
  }
}

class MockNode {
  constructor() {
    this.connected = [];
    this.gain = new MockParam();
    this.playbackRate = new MockParam();
    this.started = false;
    this.stopped = false;
    this.disconnected = false;
    this.loop = false;
    this.loopStart = 0;
    this.loopEnd = 0;
  }
  connect(n) { this.connected.push(n); return n; }
  disconnect() { this.disconnected = true; }
  start(t, offset) { this.started = true; this.startAt = [t, offset]; }
  stop() { this.stopped = true; }
}

const baseURL = 'https://local.example/game/car-audio.js';
const packagedEntries = [...AUDIO_BANK.engines.porsche, AUDIO_BANK.tyre, AUDIO_BANK.rain];
const idleClip = AUDIO_BANK.engines.porsche.find(c => c.rpm === 1050);
const midClip = AUDIO_BANK.engines.porsche.find(c => c.rpm === 2040);
const bytesByUrl = new Map();
const entryBySize = new Map();

for (const entry of packagedEntries) {
  const buf = readFileSync(new URL('./docs/' + entry.path.slice(2), import.meta.url));
  eq(createHash('sha256').update(buf).digest('hex'), entry.sha256, 'sha256 ' + entry.path);
  eq(buf.length, entry.bytes, 'bytes ' + entry.path);
  check(entry.license && entry.author && entry.source?.startsWith('https://'), 'attribution ' + entry.path);
  bytesByUrl.set(new URL(entry.path, baseURL).href, buf);
  entryBySize.set(buf.length, entry);
}

const okResponse = url => {
  const b = bytesByUrl.get(url);
  if (!b) return {ok: false, status: 404};
  return {
    ok: true,
    headers: {get: () => String(b.length)},
    arrayBuffer: async () => Uint8Array.from(b).buffer,
  };
};

const sr = 1000;
function makeAudioBuffer(entry) {
  const len = Math.round(entry.duration * sr);
  const pcm = Float32Array.from({length: len}, (_, i) => Math.sin(i * 0.05) * 0.2);
  return {
    duration: entry.duration,
    length: len,
    sampleRate: sr,
    numberOfChannels: 1,
    getChannelData: () => pcm,
  };
}

function createControllableHarness() {
  const fetchGates = new Map();
  const decodeGates = new Map();
  const fetchCalls = [];
  let createdContexts = 0;

  const ensureFetch = path => {
    const key = new URL(path, baseURL).href;
    if (!fetchGates.has(key)) fetchGates.set(key, deferred());
    return fetchGates.get(key);
  };
  const ensureDecode = path => {
    if (!decodeGates.has(path)) decodeGates.set(path, deferred());
    return decodeGates.get(path);
  };

  class ControllableContext {
    constructor() {
      createdContexts++;
      this.state = 'suspended';
      this.currentTime = 0;
      this.destination = {};
      this.sources = [];
      this.decodeCalls = 0;
    }
    createGain() { return new MockNode(); }
    createBufferSource() {
      const n = new MockNode();
      this.sources.push(n);
      return n;
    }
    createBuffer(ch, length, sampleRate) {
      const data = new Float32Array(length);
      return {numberOfChannels: ch, length, sampleRate, duration: length / sampleRate, getChannelData: () => data};
    }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    decodeAudioData(buf) {
      this.decodeCalls++;
      const entry = entryBySize.get(buf.byteLength);
      if (!entry) return Promise.reject(new Error('unknown buffer'));
      return ensureDecode(entry.path).promise;
    }
  }

  const fetcher = async (url, options) => {
    fetchCalls.push([url, options]);
    const gate = fetchGates.get(url) || ensureFetch(url);
    return gate.promise;
  };

  const resolveFetch = path => ensureFetch(path).resolve(okResponse(new URL(path, baseURL).href));
  const failFetch = (path, status = 500) => ensureFetch(path).resolve({ok: false, status});
  const resolveDecode = path => {
    const entry = packagedEntries.find(e => e.path === path);
    ensureDecode(path).resolve(makeAudioBuffer(entry));
  };
  const failDecode = (path, err = new Error('decode failed')) => ensureDecode(path).reject(err);

  const audio = new CarAudio({
    bank: AUDIO_BANK,
    allowApproxSynth: true,
    Context: ControllableContext,
    fetcher,
    subtle: webcrypto.subtle,
    baseURL,
  });

  return {
    audio,
    fetchCalls,
    get createdContexts() { return createdContexts; },
    resolveFetch,
    failFetch,
    resolveDecode,
    failDecode,
  };
}

const driveState = (carId, rpm, extra = {}) => ({
  carId,
  sim: {speed: 22, driftActive: false, slipAngle: 0, rearSlip: 0, frontSlip: 0, rearGrip: 1, ...(extra.sim || {})},
  transmission: {
    rpm,
    idleRpm: carId === 'apex' ? 900 : carId === 'porsche' ? 850 : 780,
    redline: carId === 'apex' ? 8400 : carId === 'porsche' ? 7600 : 7000,
    shiftTorqueMultiplier: 1,
    ...(extra.transmission || {}),
  },
  input: {gas: 0.45, brake: 0, ...(extra.input || {})},
  weather: {rain: 0, ...(extra.weather || {})},
  cameraMode: extra.cameraMode || 'chase',
  driving: true,
});

// 1. Unlock then pending low-RPM Porsche: no synth or recording before both clips settle.
//    Generic cars (apex, gt, sedan, suv) still start their unique synth promptly.
//    After both Porsche clips succeed (even while rain is still pending), actual low-mid
//    voices ease in with a smooth gain ramp; high-RPM synth remains where recording absent.
{
  const h = createControllableHarness();
  const {audio} = h;
  eq(audio.context, null, 'no autoplay context before enable');
  eq(h.fetchCalls.length, 0, 'no fetch before enable');

  const pendingEnable = audio.enable();
  await flush();
  check(audio.status().loading, 'still loading while fetches pending');
  check(audio.status().enabled, 'enabled after unlock with allowApproxSynth');

  audio.setDriving(true);

  // Generic cars start promptly while recordings are still pending.
  for (const id of ['apex', 'gt', 'sedan', 'suv']) {
    audio.context.currentTime += 0.05;
    audio.update(driveState(id, 1400), 0.05);
    eq(audio.voices.size, 0, id + ' uses no recorded voice');
    check(audio.status().genericEngineActive && audio.status().genericEngineVoiceCount >= 1, id + ' starts unique synth promptly');
    eq(audio.status().approxSynthActive, false, id + ' never triggers flat-six fallback');
    check([...audio.synthVoices.keys()].every(k => k.startsWith('generic-' + id + '-')), id + ' voices scoped to car');
  }

  // Switch to Porsche while both flat-six recordings are still pending fetch.
  audio.context.currentTime += 0.05;
  audio.update(driveState('porsche', 1500), 0.05);
  eq(audio.voices.size, 0, 'porsche emits no recording while both pending');
  eq(audio.synthVoices.size, 0, 'porsche emits no temporary synth while both pending');
  eq(audio.status().approxSynthActive, false, 'approxSynthActive false while pending');
  eq(audio.status().genericEngineActive, false, 'genericEngineActive false for porsche');

  // Resolve ONLY idle clip fetch + decode; mid clip is still pending.
  h.resolveFetch(idleClip.path);
  await flush();
  h.resolveDecode(idleClip.path);
  await flush();

  for (const rpm of [950, 1050, 1500, 2040, 3000]) {
    audio.context.currentTime += 0.05;
    audio.update(driveState('porsche', rpm), 0.05);
    eq(audio.voices.size, 0, 'no partial porsche recording at ' + rpm + ' rpm while mid pending');
    eq(audio.synthVoices.size, 0, 'no premature synth at ' + rpm + ' rpm while mid pending');
    eq(audio.status().approxSynthActive, false, 'no approxSynthActive at ' + rpm + ' rpm while mid pending');
  }

  // Resolve mid clip fetch + decode (tyre and rain still pending).
  h.resolveFetch(midClip.path);
  await flush();
  h.resolveDecode(midClip.path);
  await flush();

  // Actual low-mid Porsche recordings now start with smooth gain ramp, zero synth.
  audio.context.currentTime += 0.05;
  audio.update(driveState('porsche', 1500), 0.05);
  eq(audio.voices.size, 2, 'both porsche low-mid recordings active after both settle');
  check(audio.voices.has(idleClip.path) && audio.voices.has(midClip.path), 'exact porsche clips active');
  eq(audio.synthVoices.size, 0, 'zero synth at 1500 rpm once both recordings loaded');
  eq(audio.status().approxSynthActive, false, 'approxSynthActive false at 1500 rpm');
  for (const path of [idleClip.path, midClip.path]) {
    const v = audio.voices.get(path);
    check(v.gain.gain.instant.length >= 1 && v.gain.gain.instant[0][0] === 0, 'gain starts at 0 for ' + path);
    check(v.gain.gain.targets.length >= 1, 'gain ramps with setTargetAtTime for ' + path);
    const [target, , tc] = v.gain.gain.targets[0];
    check(target > 0 && tc >= 0.08, 'smooth onset gain ramp for ' + path + ' (tc=' + tc + ')');
  }

  for (let rpm = 1050; rpm <= 2040; rpm += 10) {
    eq(recordedEngineCoverage(AUDIO_BANK.engines.porsche, rpm), 1, 'fully covered low/mid recording ' + rpm);
    audio.context.currentTime += 0.05;
    audio.update(driveState('porsche', rpm), 0.05);
    eq(audio.synthVoices.size, 0, 'no robotic blend inside recorded RPM band ' + rpm);
  }
  // High RPM synth remains where verified recording coverage is absent.
  eq(recordedEngineCoverage(AUDIO_BANK.engines.porsche, 6000), 0);
  audio.context.currentTime += 0.05;
  audio.update(driveState('porsche', 6000), 0.05);
  check(audio.synthVoices.size >= 1 && audio.status().approxSynthActive, 'high-rpm synth active at 6000 rpm');
  eq(audio.status().genericEngineActive, false, 'generic synth not used for porsche at 6000 rpm');
  for (const path of [idleClip.path, midClip.path]) {
    const v = audio.voices.get(path);
    if (v) eq(v.gain.gain.value, 0, 'recorded voice faded out at 6000 rpm');
  }

  // Finish remaining clips (tyre & rain) and verify clean completion.
  h.resolveFetch(AUDIO_BANK.tyre.path);
  await flush();
  h.resolveDecode(AUDIO_BANK.tyre.path);
  await flush();
  h.resolveFetch(AUDIO_BANK.rain.path);
  await flush();
  h.resolveDecode(AUDIO_BANK.rain.path);
  await flush();

  check(await pendingEnable, 'enable completes cleanly');
  eq(audio.status().loading, false);
  eq(audio.status().loaded, 4);
  eq(audio.status().failed, 0);
  eq(h.createdContexts, 1, 'single AudioContext created');
  audio.dispose();
}

// 2. Partial failure + settle: no premature fallback while the other clip is still decoding.
{
  const h = createControllableHarness();
  const {audio} = h;
  const pendingEnable = audio.enable();
  await flush();
  audio.setDriving(true);

  // idle fails permanently (HTTP 404), mid is still pending decode.
  h.failFetch(idleClip.path, 404);
  await flush();
  h.resolveFetch(midClip.path);
  await flush();

  audio.context.currentTime += 0.05;
  audio.update(driveState('porsche', 1500), 0.05);
  eq(audio.voices.size, 0, 'no recorded voice before mid settles');
  eq(audio.synthVoices.size, 0, 'no premature fallback synth while mid still decoding');
  eq(audio.status().approxSynthActive, false);

  // Now mid succeeds -> both Porsche clip attempts have settled.
  h.resolveDecode(midClip.path);
  await flush();

  // At mid RPM (2040), real mid recording plays with no synth.
  audio.context.currentTime += 0.05;
  audio.update(driveState('porsche', 2040), 0.05);
  eq(audio.voices.size, 1, 'only succeeded mid clip plays at 2040 rpm');
  check(audio.voices.has(midClip.path), 'mid recording active');
  eq(audio.synthVoices.size, 0, 'zero synth at 2040 rpm where mid clip covers');

  // At idle RPM (1050), mid coverage is partial but existing high-RPM fallback cannot cover idle.
  audio.context.currentTime += 0.05;
  audio.update(driveState('porsche', 1050), 0.05);
  eq(audio.synthVoices.size, 0, 'no high-RPM synthetic voice below its existing range');
  check(audio.voices.has(midClip.path), 'remaining verified anchor still available at idle');
  audio.context.currentTime += 0.05;
  audio.update(driveState('porsche', 4200), 0.05);
  check(audio.synthVoices.size >= 1 && audio.status().approxSynthActive, 'fallback synth blends in within its supported range after partial failure settled');

  h.resolveFetch(AUDIO_BANK.tyre.path);
  await flush();
  h.resolveDecode(AUDIO_BANK.tyre.path);
  await flush();
  h.resolveFetch(AUDIO_BANK.rain.path);
  await flush();
  h.resolveDecode(AUDIO_BANK.rain.path);
  await flush();

  check(await pendingEnable);
  eq(audio.status().loaded, 3);
  eq(audio.status().failed, 1);
  audio.dispose();
}

// 3. Total Porsche clip failure: waits until both fail before bounded fallback synth starts.
{
  const h = createControllableHarness();
  const {audio} = h;
  const pendingEnable = audio.enable();
  await flush();
  audio.setDriving(true);

  h.failFetch(idleClip.path, 404);
  await flush();
  h.resolveFetch(midClip.path);
  await flush();

  audio.context.currentTime += 0.05;
  audio.update(driveState('porsche', 1600), 0.05);
  eq(audio.synthVoices.size, 0, 'still no fallback while second clip decoding');

  h.failDecode(midClip.path);
  await flush();

  audio.context.currentTime += 0.05;
  audio.update(driveState('porsche', 1600), 0.05);
  check(audio.synthVoices.size >= 1 && audio.status().approxSynthActive, 'bounded fallback starts after both clips permanently failed');
  eq(audio.voices.size, 0, 'no recorded voices when both failed');

  h.failFetch(AUDIO_BANK.tyre.path, 404);
  await flush();
  h.failFetch(AUDIO_BANK.rain.path, 404);
  await flush();

  check(await pendingEnable, 'still enabled with bounded synth fallback');
  eq(audio.status().loaded, 0);
  eq(audio.status().failed, 4);
  audio.dispose();
}

// 4. Hidden/resume while pending + dispose ignores stale fetch/decode completions.
{
  const h = createControllableHarness();
  const {audio} = h;
  const pendingEnable = audio.enable();
  await flush();
  audio.setDriving(true);
  audio.update(driveState('gt', 1500), 0.05);
  check(audio.synthVoices.size >= 1, 'gt playing before hide');

  audio.setHidden(true);
  eq(audio.context.state, 'suspended', 'hidden suspends context');
  eq(audio.synthVoices.size, 0, 'hidden clears synth voices');
  eq(audio.voices.size, 0, 'hidden clears recorded voices');

  audio.setHidden(false);
  check(audio.status().needsGesture, 'needsGesture after unhide');
  check(await audio.resumeFromGesture(), 'resumeFromGesture restores running');
  eq(audio.context.state, 'running');

  // Still pending for Porsche -> must stay silent after resume.
  audio.context.currentTime += 0.05;
  audio.update(driveState('porsche', 1500), 0.05);
  eq(audio.voices.size, 0, 'still no recording after resume while pending');
  eq(audio.synthVoices.size, 0, 'still no synth after resume while pending');

  // Dispose mid-flight, then resolve stale fetches/decodes.
  audio.dispose();
  h.resolveFetch(idleClip.path);
  h.resolveFetch(midClip.path);
  h.resolveFetch(AUDIO_BANK.tyre.path);
  h.resolveFetch(AUDIO_BANK.rain.path);
  h.resolveDecode(idleClip.path);
  h.resolveDecode(midClip.path);
  h.resolveDecode(AUDIO_BANK.tyre.path);
  h.resolveDecode(AUDIO_BANK.rain.path);
  await flush();

  check(!(await pendingEnable), 'disposed enable returns false');
  eq(audio.status().enabled, false, 'remains disabled after stale completion');
  eq(audio.status().loaded, 0, 'stale decode does not populate buffers');
  eq(audio.context, null, 'context cleared after dispose');
}

console.log('PASS', assertions, 'assertions; deterministic async startup handoff tests');
