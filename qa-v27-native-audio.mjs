import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, rmSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {basename, dirname, extname, join, normalize, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {AUDIO_BANK} from './docs/audio-assets.js';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const DOCS_DIR = join(ROOT, 'docs');
const MP3_PATH = join(ROOT, 'audio-research', 'rain-source.mp3');
const PROFILE_DIR = join(ROOT, '.qa-v27-profile');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function inspectMp3Header(buf) {
  // Skip ID3v2 tag if present.
  let offset = 0;
  if (buf.length > 10 && buf.subarray(0, 3).toString('latin1') === 'ID3') {
    const size =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    offset = 10 + size;
  }
  const bitratesV1L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
  const ratesV1 = [44100, 48000, 32000, 0];
  for (let i = offset; i < Math.min(buf.length - 4, offset + 65536); i++) {
    if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) {
      const versionBits = (buf[i + 1] >> 3) & 0x03;
      const layerBits = (buf[i + 1] >> 1) & 0x03;
      const bitrateIdx = (buf[i + 2] >> 4) & 0x0f;
      const rateIdx = (buf[i + 2] >> 2) & 0x03;
      const chMode = (buf[i + 3] >> 6) & 0x03;
      if (versionBits === 3 && layerBits === 1 && bitrateIdx > 0 && bitrateIdx < 15 && rateIdx < 3) {
        const bitrateKbps = bitratesV1L3[bitrateIdx];
        const sampleRate = ratesV1[rateIdx];
        const channels = chMode === 3 ? 1 : 2;
        const audioBytes = Math.max(0, buf.length - i);
        const estDuration = bitrateKbps ? (audioBytes * 8) / (bitrateKbps * 1000) : null;
        return {frameOffset: i, mpeg: 'MPEG-1 Layer III', bitrateKbps, sampleRate, channels, estDuration};
      }
    }
  }
  return null;
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  return candidates.find(p => existsSync(p)) || null;
}

function startStaticServer() {
  return new Promise((resolvePromise, rejectPromise) => {
    const server = createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath === '/__qa_mp3__/rain-source.mp3' && existsSync(MP3_PATH)) {
        const data = readFileSync(MP3_PATH);
        res.writeHead(200, {'Content-Type': 'audio/mpeg', 'Content-Length': String(data.length)});
        res.end(data);
        return;
      }
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const full = normalize(join(DOCS_DIR, rel));
      if (!full.startsWith(DOCS_DIR) || !existsSync(full) || statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const data = readFileSync(full);
      const ext = extname(full).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': String(data.length),
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
    server.on('error', rejectPromise);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolvePromise({server, origin: `http://127.0.0.1:${addr.port}`});
    });
  });
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function waitForDevToolsPort(proc, timeoutMs = 15000) {
  return new Promise((resolvePromise, rejectPromise) => {
    let stderr = '';
    const timer = setTimeout(() => rejectPromise(new Error(`Timed out waiting for browser DevTools URL. stderr=${stderr}`)), timeoutMs);
    proc.stderr.on('data', chunk => {
      stderr += chunk.toString('utf8');
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\r\n]+)/);
      if (m) {
        clearTimeout(timer);
        resolvePromise(m[1]);
      }
    });
    proc.once('exit', code => {
      clearTimeout(timer);
      rejectPromise(new Error(`Browser exited early with code ${code}. stderr=${stderr}`));
    });
  });
}

function createCdpClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let nextId = 1;
  const pending = new Map();
  const opened = new Promise((resolvePromise, rejectPromise) => {
    ws.addEventListener('open', resolvePromise, {once: true});
    ws.addEventListener('error', rejectPromise, {once: true});
  });
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const {resolve: res, reject: rej} = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
      else res(msg.result);
    }
  });
  return {
    async ready() { await opened; },
    send(method, params = {}) {
      const id = nextId++;
      return new Promise((res, rej) => {
        pending.set(id, {resolve: res, reject: rej});
        ws.send(JSON.stringify({id, method, params}));
      });
    },
    close() { try { ws.close(); } catch {} },
  };
}

async function terminateChild(proc, timeoutMs = 5000) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  await new Promise(resolvePromise => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      clearTimeout(hardTimer);
      resolvePromise();
    };
    proc.once('exit', done);
    proc.once('close', done);
    try { proc.kill(); } catch { done(); return; }
    const killTimer = setTimeout(() => {
      try { if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL'); } catch {}
    }, Math.min(2000, timeoutMs));
    const hardTimer = setTimeout(done, timeoutMs);
  });
}

async function removeProfileDir(dir, {retries = 8, delayMs = 150} = {}) {
  const target = resolve(dir);
  if (dirname(target) !== ROOT || basename(target) !== '.qa-v27-profile') {
    throw new Error(`Refusing to remove unexpected profile path: ${target}`);
  }
  if (!existsSync(target)) return;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      rmSync(target, {recursive: true, force: true, maxRetries: 3, retryDelay: 100});
      return;
    } catch (err) {
      if (attempt === retries || !['EPERM', 'EBUSY', 'ENOTEMPTY'].includes(err?.code)) {
        throw err;
      }
      await new Promise(r => setTimeout(r, delayMs));
    }
  }
}

async function main() {
  const report = {assets: {}, browser: null, checks: {}, pass: false};

  // 1. Read-only asset metadata/hash verification.
  const rainPath = join(DOCS_DIR, AUDIO_BANK.rain.path.slice(2));
  const rainBytes = readFileSync(rainPath);
  const rainSha = sha256Hex(rainBytes);
  const rainHeader = inspectMp3Header(rainBytes);
  report.assets.packagedMp3 = {
    path: AUDIO_BANK.rain.path,
    bytes: rainBytes.length,
    sha256: rainSha,
    header: rainHeader,
    matchesManifest: rainSha === AUDIO_BANK.rain.sha256 && rainBytes.length === AUDIO_BANK.rain.bytes,
  };
  assert.ok(report.assets.packagedMp3.matchesManifest, 'Packaged MP3 must match manifest SHA-256 and size');
  assert.ok(rainHeader, 'Packaged MP3 must have a valid MPEG-1 Layer III header');
  assert.equal(rainHeader.sampleRate, AUDIO_BANK.rain.sampleRate);
  assert.equal(rainHeader.channels, AUDIO_BANK.rain.channels);

  if (existsSync(MP3_PATH)) {
    const mp3Bytes = readFileSync(MP3_PATH);
    report.assets.candidateMp3 = {
      path: 'audio-research/rain-source.mp3',
      bytes: mp3Bytes.length,
      sha256: sha256Hex(mp3Bytes),
      header: inspectMp3Header(mp3Bytes),
    };
  }

  // 2. Launch isolated headless browser against actual docs/index.html.
  const browserPath = findBrowser();
  assert.ok(browserPath, 'No local Chrome or Edge binary found');
  if (typeof WebSocket !== 'function') throw new Error('Global WebSocket unavailable in this Node version');

  await removeProfileDir(PROFILE_DIR);
  mkdirSync(PROFILE_DIR, {recursive: true});

  const {server, origin} = await startStaticServer();
  let proc = null;
  let cdp = null;
  try {
    proc = spawn(browserPath, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      `--user-data-dir=${PROFILE_DIR}`,
      '--remote-debugging-port=0',
      `${origin}/index.html`,
    ], {stdio: ['ignore', 'ignore', 'pipe']});

    const browserWsUrl = await waitForDevToolsPort(proc);
    const debugOrigin = browserWsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*$/, '');
    const targets = await fetchJson(`${debugOrigin}/json/list`);
    const page = targets.find(t => t.type === 'page' && t.url.startsWith(origin)) || targets.find(t => t.type === 'page');
    assert.ok(page?.webSocketDebuggerUrl, 'No page target found');

    cdp = createCdpClient(page.webSocketDebuggerUrl);
    await cdp.ready();
    await cdp.send('Runtime.enable');

    const evalJs = async expression => {
      const result = await cdp.send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'Eval failed');
      }
      return result.result?.value;
    };

    // Wait for page DOM ready.
    for (let i = 0; i < 40; i++) {
      const ready = await evalJs('document.readyState === "complete" && !!document.getElementById("driveAudioStatus")');
      if (ready) break;
      await new Promise(r => setTimeout(r, 250));
    }

    report.browser = {
      binary: browserPath,
      userAgent: await evalJs('navigator.userAgent'),
      origin,
      profileDir: '.qa-v27-profile',
    };

    // Check actual DOM entry point punctuation & initial status.
    const uiStatus = await evalJs(`(() => ({
      driveAudioStatus: document.getElementById('driveAudioStatus')?.textContent || '',
      localRadioStatus: document.getElementById('localRadioStatus')?.textContent || '',
      toggleText: document.getElementById('driveAudioToggle')?.textContent || '',
    }))()`);
    report.checks.uiStatus = uiStatus;
    assert.ok(!uiStatus.driveAudioStatus.endsWith('.'), `Unexpected trailing period in driveAudioStatus: ${uiStatus.driveAudioStatus}`);
    assert.ok(!uiStatus.localRadioStatus.endsWith('.'), `Unexpected trailing period in localRadioStatus: ${uiStatus.localRadioStatus}`);

    // Real browser AudioContext decode + seam + dry/rain/pause/hide checks via docs/car-audio.js.
    const audioResult = await evalJs(`(async () => {
      const {CarAudio} = await import('./car-audio.js');
      const {AUDIO_BANK} = await import('./audio-assets.js');
      const audio = new CarAudio({bank: AUDIO_BANK});
      const beforeEnable = {contextNull: audio.context === null, status: audio.status()};
      const enabled = await audio.enable();
      if (!enabled) {
        return {beforeEnable, enabled, status: audio.status()};
      }
      const entry = audio.buffers.get(AUDIO_BANK.rain.path);
      const buf = entry.buffer;
      const ch0 = buf.getChannelData(0);
      const f = Math.round(AUDIO_BANK.rain.crossfade * buf.sampleRate);
      const seamEnd = ch0[buf.length - 1];
      const seamNext = ch0[f];
      const seamAbsDiff = Math.abs(seamEnd - seamNext);

      // Dry weather -> zero active rain voice.
      audio.setDriving(true);
      audio.update({sim:{speed:25},transmission:{rpm:2500,idleRpm:800,redline:7000},input:{gas:0.5,brake:0},weather:{rain:0},driving:true}, 0.05);
      const dryVoices = audio.voices.size;

      // Rain -> active looped rain voice.
      audio.update({sim:{speed:25},transmission:{rpm:2500,idleRpm:800,redline:7000},input:{gas:0.5,brake:0},weather:{rain:1},driving:true}, 0.05);
      const rainVoice = audio.voices.get(AUDIO_BANK.rain.path);
      const rainState = {
        voices: audio.voices.size,
        loop: rainVoice?.source?.loop ?? false,
        loopStart: rainVoice?.source?.loopStart ?? null,
        loopEnd: rainVoice?.source?.loopEnd ?? null,
      };

      // Pause / stop driving -> voices cleared.
      audio.setDriving(false);
      const pausedVoices = audio.voices.size;

      // Resume driving in rain, then hide tab -> voices cleared and context suspended.
      audio.setDriving(true);
      audio.update({sim:{speed:25},transmission:{rpm:2500,idleRpm:800,redline:7000},input:{gas:0.5,brake:0},weather:{rain:1},driving:true}, 0.05);
      const beforeHideVoices = audio.voices.size;
      audio.setHidden(true);
      await new Promise(r => setTimeout(r, 150));
      const afterHide = {voices: audio.voices.size, contextState: audio.context?.state};

      audio.dispose();
      return {
        beforeEnable,
        enabled,
        decoded: {
          duration: buf.duration,
          sampleRate: buf.sampleRate,
          numberOfChannels: buf.numberOfChannels,
          length: buf.length,
          loopStart: entry.start,
          loopEnd: entry.end,
          crossfadeSamples: f,
          seamEnd,
          seamNext,
          seamAbsDiff,
        },
        dryVoices,
        rainState,
        pausedVoices,
        beforeHideVoices,
        afterHide,
      };
    })()`);

    report.checks.packagedMp3Decode = audioResult;
    assert.equal(audioResult.beforeEnable.contextNull, true, 'No AudioContext before explicit enable');
    assert.equal(audioResult.enabled, true, 'Packaged MP3 failed to verify or decode in browser');
    assert.equal(audioResult.decoded.numberOfChannels, AUDIO_BANK.rain.channels);
    assert.equal(audioResult.decoded.sampleRate, AUDIO_BANK.rain.sampleRate);
    assert.ok(Math.abs(audioResult.decoded.duration - AUDIO_BANK.rain.duration) < 0.05, 'Decoded duration mismatch');
    assert.equal(audioResult.dryVoices, 0, 'Dry weather must have zero active rain voices');
    assert.equal(audioResult.rainState.voices, 1, 'Rain weather must activate rain voice');
    assert.equal(audioResult.rainState.loop, true, 'Rain voice must loop');
    assert.ok(Math.abs(audioResult.rainState.loopStart - AUDIO_BANK.rain.loopStart) < 0.001);
    assert.ok(Math.abs(audioResult.rainState.loopEnd - audioResult.decoded.duration) < 0.01);
    assert.equal(audioResult.pausedVoices, 0, 'Pause/stop driving must clear voices');
    assert.equal(audioResult.beforeHideVoices, 1);
    assert.equal(audioResult.afterHide.voices, 0, 'Hide must clear voices');
    assert.equal(audioResult.afterHide.contextState, 'suspended', 'Hide must suspend AudioContext');

    // Optional read-only real browser decode check for audio-research/rain-source.mp3.
    if (report.assets.candidateMp3) {
      const mp3Decode = await evalJs(`(async () => {
        try {
          const res = await fetch('/__qa_mp3__/rain-source.mp3');
          if (!res.ok) return {ok: false, error: 'HTTP ' + res.status};
          const bytes = await res.arrayBuffer();
          const ctx = new AudioContext();
          const buf = await ctx.decodeAudioData(bytes.slice(0));
          await ctx.close();
          return {ok: true, duration: buf.duration, sampleRate: buf.sampleRate, numberOfChannels: buf.numberOfChannels, length: buf.length};
        } catch (e) {
          return {ok: false, error: String(e)};
        }
      })()`);
      report.checks.candidateMp3Decode = mp3Decode;
    }

    report.pass = true;
    console.log(JSON.stringify(report, null, 2));
  } finally {
    cdp?.close();
    await terminateChild(proc);
    server.close();
    await removeProfileDir(PROFILE_DIR);
  }
}

main().catch(err => {
  console.error('FAIL:', err?.stack || err);
  process.exit(1);
});
