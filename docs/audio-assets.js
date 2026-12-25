/**
 * Approved nonmusical recording manifest.
 * Populate ONLY with individually verified, locally bundled CC0/CC-BY real
 * recorded sound-effect files; use exact SHA-256, source author/title/link,
 * and measured RPM/loop metadata. No source URLs are played or fetched.
 *
 * Only rain is packaged: no engine, tyre or wind recording is approved, so
 * those stay silent. Local user-selected radio is independent.
 */
export const AUDIO_BANK=Object.freeze({
  engines:Object.freeze({}),
  tyre:null,wind:null,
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
