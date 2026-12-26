/**
 * Approved nonmusical recording manifest.
 * Populate ONLY with individually verified, locally bundled CC0/CC-BY real
 * recorded sound-effect files; use exact SHA-256, source author/title/link,
 * source timestamps, and measured RPM/loop metadata. No source URLs are
 * played or fetched.
 *
 * Verified recordings packaged:
 * - Porsche 911 (`porsche` slot only): two derived Porsche 911 boxer rev loops
 *   (CC BY 4.0, jerry.berumen, Freesound #772802 public HQ player preview).
 *   Estimated flat-six anchors only (1050 and 2040 rpm, 3 firing pulses/rev);
 *   source recording variant is not an exact 992 Carrera claim.
 *   Vela R (`apex`), Marée GT (`gt`), Linea S (`sedan`), and Alta Trail (`suv`)
 *   use separately labeled original procedural engine effects in ./generic-engine-sfx.js.
 * - Tire squeal: derived loop from BigSoundBank s0500 (CC0-1.0, Joseph SARDIN).
 * - Rain: rain-on-windshield.mp3 from BigSoundBank s1297 (CC0-1.0).
 * Local user-selected radio is independent. Any optional high-RPM synthesis
 * fallback lives separately in ./engine-synth-fallback.js (never listed here).
 */
const FLAT_SIX_RECORDINGS=Object.freeze([
      Object.freeze({
        path:'./assets/audio/porsche-911-idle-1050.wav',
        sha256:'a4a28f28128c8186553efabcfc9f71b6b185cd35cccefe1021ee9d90a6351134',
        title:'Porsche 911 boxer rev (derived idle loop, ~1050 rpm est.)',
        author:'jerry.berumen (Freesound #772802, public HQ preview)',
        source:'https://freesound.org/people/jerry.berumen/sounds/772802/',
        license:'CC-BY-4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
        recorded:true,
        rpm:1050,
        rpmNote:'Estimated from flat-six 3 firing pulses/rev; source recording variant is not an exact 992 Carrera claim',
        sourceStart:4.15,sourceEnd:8.75,
        bytes:441644,duration:4.6,sampleRate:48000,channels:1,peak:0.3800969730518924,
        crossfade:0.15,loopStart:0.15,loopEnd:null,trimGain:1,
      }),
      Object.freeze({
        path:'./assets/audio/porsche-911-mid-2040.wav',
        sha256:'f697e25c33711dd465f474981c0ef8d14478a7bfb1bcb1fff7710a34e2510f17',
        title:'Porsche 911 boxer rev (derived mid loop, ~2040 rpm est.)',
        author:'jerry.berumen (Freesound #772802, public HQ preview)',
        source:'https://freesound.org/people/jerry.berumen/sounds/772802/',
        license:'CC-BY-4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
        recorded:true,
        rpm:2040,
        rpmNote:'Estimated from flat-six 3 firing pulses/rev; source recording variant is not an exact 992 Carrera claim',
        sourceStart:33.7,sourceEnd:34.32,
        bytes:59564,duration:0.62,sampleRate:48000,channels:1,peak:0.4686166116478855,
        crossfade:0.08,loopStart:0.08,loopEnd:null,trimGain:1,
      }),
  ]);
export const AUDIO_BANK=Object.freeze({
  engines:Object.freeze({porsche:FLAT_SIX_RECORDINGS}),
  tyre:Object.freeze({
    path:'./assets/audio/tire-squeal-loop.wav',
    sha256:'6744302cf4486b5c665de8e91f4ad2fc216b01deb278fa5b739f2bc9310c7fad',
    title:'Tire squeal (derived loop, s0500)',
    author:'Joseph SARDIN (BigSoundBank)',
    source:'https://bigsoundbank.com/tire-squeal-s0500.html',
    license:'CC0-1.0',licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/',
    recorded:true,
    sourceStart:14.25,sourceEnd:14.95,
    bytes:67244,duration:0.7,sampleRate:48000,channels:1,peak:0.6765901783478862,
    crossfade:0.05,loopStart:0.05,loopEnd:null,trimGain:1,
  }),
  wind:null,
  rain:Object.freeze({
    path:'./assets/audio/rain-on-windshield.mp3',
    sha256:'3f0a8edf87e058cc6fce22eaaf41175fd2bd27a79437608d8d5ece2b608d709a',
    title:'Rain on car windshield #2',author:'Joseph SARDIN (BigSoundBank)',
    source:'https://bigsoundbank.com/rain-on-car-windshield-2-s1297.html',
    license:'CC0-1.0',licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/',
    recorded:true,
    // File facts, checked by qa-audio.mjs and qa-v27-native-audio.mjs.
    bytes:3401508,duration:84.9549375,sampleRate:48000,channels:1,
    // Seconds of tail blended with the head after decoding (seamless loop).
    crossfade:3,loopStart:3,loopEnd:null,trimGain:1,
  }),
});
