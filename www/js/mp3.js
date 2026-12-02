/* MP3 encoder wrapper (lamejs / LAME, offline, www/js/lame.min.js - LGPL, https://lame.sourceforge.net).
   App ab recording MP3 me save karti hai, hamesha 10 MB se kam.
   Browser + Node dono me chalta hai (Node me pehle global.lamejs set karo, ya opts.lame do). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DDMp3 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_BYTES = 9500000;                // hamara maqsad: isse kam (10 MB = 10,000,000 se bhi kam)
  var HARD_BYTES = 9900000;               // encode ke baad bhi ye paar na ho
  var BITRATES = [128, 112, 96, 80, 64];  // auto (bina choice ke): upar se neeche; 64 sabse kam
  var ALL_BITRATES = [320, 256, 192, 160, 128, 112, 96, 80, 64];   // user ki choice (256 / 320): ye upar se shuru
  var MIN_KBPS = 64;
  var MP3_RATES = [32000, 44100, 48000];  // jin sample rate ko seedha encode karte hain
  var MIME = 'audio/mpeg', EXT = 'mp3';

  /* kbps ka ek second me bytes */
  function bytesPerSec(kbps) { return kbps * 1000 / 8; }
  /* 1 MP3 frame = 1152 sample; size ka andaza thoda upar (header/flush) */
  function estimateBytes(sec, kbps) { return Math.ceil(sec * bytesPerSec(kbps)) + 2000; }
  /* sabse lamba time jo MIN_KBPS par bhi MAX_BYTES me aata hai */
  function maxSeconds() { return Math.floor((MAX_BYTES - 2000) / bytesPerSec(MIN_KBPS)); }
  /* duration (sec) ke liye bitrate: 128 jab tak 9.5 MB me aaye, warna 112/96/80/64; bahut lamba ho to null.
     want (320 / 256 user choice): wahi se shuru, jo 9.5 MB me aaye; nahi to neeche wale. */
  function pickBitrate(sec, want) {
    var list = BITRATES, k = want ? ALL_BITRATES.indexOf(want) : -1;
    if (k >= 0) list = ALL_BITRATES.slice(k);
    for (var i = 0; i < list.length; i++) if (estimateBytes(sec, list[i]) <= MAX_BYTES) return list[i];
    return null;
  }
  function fileName(base) { return String(base) + '.' + EXT; }

  /* limiter: 0.9 tak seedha, uske upar narm (tanh) se 1.0 ke neeche; clip nahi hota. Float se hi shuru, sirf aakhir me 16-bit. */
  function lim(x) { var a = Math.abs(x); if (a <= 0.9) return x; var y = 0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1); return x < 0 ? -y : y; }
  function pcm16(f) {
    var n = f.length, o = new Int16Array(n);
    for (var i = 0; i < n; i++) { var x = lim(f[i]); o[i] = x < 0 ? Math.round(x * 32768) : Math.round(x * 32767); }
    return o;
  }
  /* resample (sirf jab sample rate MP3 ka na ho): windowed-sinc, 32 tap. Neeche jate waqt cutoff naye Nyquist ke andar
     (aliasing nahi), upar jate waqt images nahi. v2.6: pehle seedha linear tha (HF dab jati thi, aliasing aati thi). */
  var SINC_HALF = 16, SINC_PHASES = 1024;
  function sincTable(cut) {
    var T = new Float32Array((SINC_PHASES + 1) * 2 * SINC_HALF);
    for (var ph = 0; ph <= SINC_PHASES; ph++) {
      var fr = ph / SINC_PHASES, sum = 0, base = ph * 2 * SINC_HALF;
      for (var k = -SINC_HALF + 1; k <= SINC_HALF; k++) {
        var x = k - fr, a = Math.PI * x * cut, sinc = Math.abs(x) < 1e-9 ? 1 : Math.sin(a) / a;
        var w = 0.42 + 0.5 * Math.cos(Math.PI * x / SINC_HALF) + 0.08 * Math.cos(2 * Math.PI * x / SINC_HALF);   // Blackman
        if (Math.abs(x) >= SINC_HALF) w = 0;
        var v = sinc * w * cut; T[base + k + SINC_HALF - 1] = v; sum += v;
      }
      for (var j = 0; j < 2 * SINC_HALF; j++) T[base + j] /= sum;       // DC gain bilkul 1
    }
    return T;
  }
  function resample(f, from, to) {
    if (from === to) return f;
    var n = Math.max(1, Math.round(f.length * to / from)), o = new Float32Array(n), r = from / to, len = f.length;
    var T = sincTable(Math.min(1, to / from) * 0.95), W = 2 * SINC_HALF;
    for (var i = 0; i < n; i++) {
      var p = i * r, k = Math.floor(p), ph = Math.round((p - k) * SINC_PHASES), base = ph * W, s = 0, i0 = k - SINC_HALF + 1;
      if (i0 >= 0 && i0 + W <= len) { for (var j = 0; j < W; j++) s += T[base + j] * f[i0 + j]; }
      else { for (var j2 = 0; j2 < W; j2++) { var q = i0 + j2; s += T[base + j2] * (q < 0 ? 0 : q >= len ? 0 : f[q]); } }
      o[i] = s;
    }
    return o;
  }
  function targetRate(sr) { return MP3_RATES.indexOf(sr) >= 0 ? sr : 44100; }

  function tick() { return new Promise(function (res) { setTimeout(res, 0); }); }

  /**
   * channels: [Float32Array] (mono) ya [L, R] (stereo). Mono mono hi rehta hai, stereo stereo.
   * Returns Promise<{ u8, kbps, sampleRate, channels, seconds, mime, ext }>.
   * Bahut lamba (64 kbps par bhi 9.5 MB se bada) ho to reject: Error('too-long').
   */
  function encode(channels, sampleRate, opts) {
    opts = opts || {};
    var want = opts.kbps && ALL_BITRATES.indexOf(opts.kbps) >= 0 ? opts.kbps : null;   // 320 / 256 user choice; nahi to auto
    var lame = opts.lame || (typeof lamejs !== 'undefined' ? lamejs : null) || (typeof self !== 'undefined' && self.lamejs) || null;
    if (!lame || !lame.Mp3Encoder) return Promise.reject(new Error('no-encoder'));
    if (!channels || !channels.length) return Promise.reject(new Error('no-channels'));
    var sr = targetRate(sampleRate), nch = channels.length > 1 ? 2 : 1;
    var pre = channels[0].length / sampleRate;                       // lamba hone ka pehle hi pata chal jaye
    if (pickBitrate(pre) === null) return Promise.reject(Object.assign(new Error('too-long'), { seconds: pre }));
    var chs = [];
    for (var c = 0; c < nch; c++) chs.push(sr === sampleRate ? channels[c] : resample(channels[c], sampleRate, sr));
    var n = chs[0].length; if (nch === 2) n = Math.min(n, chs[1].length);
    var sec = n / sr, kbps = pickBitrate(sec, want);
    if (kbps === null) return Promise.reject(Object.assign(new Error('too-long'), { seconds: sec }));
    return run(lame, chs, nch, n, sr, kbps, sec).then(function (out) {
      // bahut hi kam mauqe par size phir bhi bada ho: ek kadam kam bitrate par dobara
      var idx = BITRATES.indexOf(kbps);
      if (out.u8.length > HARD_BYTES && idx >= 0 && idx < BITRATES.length - 1) return run(lame, chs, nch, n, sr, BITRATES[idx + 1], sec);
      return out;
    }).then(function (out) {
      if (out.u8.length > HARD_BYTES) throw Object.assign(new Error('too-long'), { seconds: sec });
      return out;
    });
  }

  function run(lame, chs, nch, n, sr, kbps, sec) {
    var enc = new lame.Mp3Encoder(nch, sr, kbps), parts = [], total = 0, BLOCK = 1152, STEP = BLOCK * 64, pos = 0;
    function push(b) { if (b && b.length) { parts.push(b); total += b.length; } }
    function step() {
      var t0 = Date.now();
      while (pos < n && Date.now() - t0 < 25) {            // thoda thoda karke, taaki screen atke nahi
        var end = Math.min(pos + STEP, n), L = pcm16(chs[0].subarray(pos, end));
        push(nch === 2 ? enc.encodeBuffer(L, pcm16(chs[1].subarray(pos, end))) : enc.encodeBuffer(L));
        pos = end;
      }
      if (pos < n) return tick().then(step);
      push(enc.flush());
      var u8 = new Uint8Array(total), o = 0;
      parts.forEach(function (p) { u8.set(new Uint8Array(p.buffer, p.byteOffset, p.length), o); o += p.length; });
      return { u8: u8, kbps: kbps, sampleRate: sr, channels: nch, seconds: sec, mime: MIME, ext: EXT };
    }
    return Promise.resolve().then(step);
  }

  return { encode: encode, pickBitrate: pickBitrate, lim: lim, ALL_BITRATES: ALL_BITRATES, estimateBytes: estimateBytes, maxSeconds: maxSeconds, fileName: fileName,
           MAX_BYTES: MAX_BYTES, HARD_BYTES: HARD_BYTES, MIN_KBPS: MIN_KBPS, resample: resample, MIME: MIME, EXT: EXT, BITRATES: BITRATES };
});
