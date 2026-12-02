/* Digital Delay audio engine (Web Audio). Live aur Offline dono me ek hi graph use hota hai. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DDEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_DELAY = 4;            // DelayNode max (seconds)
  var LIMIT_TH = 0.9;           // dd_dsp.h ke kOutLimit ke barabar (test/quality.test.js check karta hai)
  function softLimit(x, th) { var a = Math.abs(x); if (a <= th) return x; var r = 1 - th, y = th + r * Math.tanh((a - th) / r); return x < 0 ? -y : y; }
  var _curve = null;
  function softLimitCurve() {
    if (_curve) return _curve;
    var N = 8193, c = new Float32Array(N);
    for (var i = 0; i < N; i++) c[i] = softLimit(i / (N - 1) * 2 - 1, LIMIT_TH);
    return (_curve = c);
  }
  var FB_LOOP = 0.85;          // echo loop: 0.96 par loop bhadakta tha (File Echo crackle). Loop ka lowpass (Q .707) gain 1.0 se upar nahi jaata; 0.96 x 0.85 < 1 har frequency par
  var FB_CAP = 0.9;             // live feedback ceiling (HOLD ke bahar)
  var MAX_TAIL = 20;            // offline echo tail cap (seconds)

  // Mode knob: 6 steps. min/max = D.TIME ke 0..10 ka range (ms)
  var MODES = [
    { id: '50',   label: '50ms',     min: 12.5, max: 50 },
    { id: '200',  label: '200ms',    min: 25,   max: 200 },
    { id: '800',  label: '800ms',    min: 50,   max: 800 },
    { id: '3200', label: '3200ms',   min: 200,  max: 3200 },
    { id: 'mod',  label: 'MODULATE', min: 50,   max: 800 },
    { id: 'ana',  label: 'ANALOG',   min: 40,   max: 800 }
  ];

  function clamp(v, a, b) { v = +v; if (!isFinite(v)) v = a; return v < a ? a : v > b ? b : v; }

  // v2.7 Dual Delay: dusri (SHORT) line ke knobs *2 naam se; Long line = purane elevel/fback/dtime/mode.
  // dual / eq / micDb / outDb "state" me nahi, alag (app ki settings) se aate hain; sanitize unhe saaf karta hai.
  var EQ_HZ = [80, 250, 1000, 4000, 10000], EQ_Q = 1.0;
  var EQ_PRESETS = { naat: [2, 0, -2, 3, 4], flat: [0, 0, 0, 0, 0], bass: [8, 4, 0, -1, 0], clear: [-4, -2, 1, 4, 3] };

  function eqVal(p, i) { var v = p && p.eq ? +p.eq[i] : 0; return isFinite(v) ? clamp(v, -12, 12) : 0; }

  function defaults() {
    return { on: false, elevel: 5, fback: 4, dtime: 5, mode: 1, hold: false,
             elevel2: 4, fback2: 3, dtime2: 6.6, mode2: 1,
             pp: false,                     // Ping-pong: echo left/right bounce
             comp: false, compAmt: 5,       // Compressor (awaaz barabar)
             rvMix: 0, rvSize: 5,           // Reverb: mix 0 = band
             nc: false, ncTh: 5 };          // Noise cut (gate): threshold
  }

  /** Reset: sab kuch zero / off (footswitch ka on-off alag rehta hai) */
  function zeros() {
    return { on: false, elevel: 0, fback: 0, dtime: 0, mode: 0, hold: false,
             elevel2: 0, fback2: 0, dtime2: 0, mode2: 0,
             pp: false, comp: false, compAmt: 0, rvMix: 0, rvSize: 0, nc: false, ncTh: 0 };
  }

  function bpmFromMs(ms) { return ms > 0 ? 60000 / ms : 0; }
  function msFromBpm(bpm) { return bpm > 0 ? 60000 / bpm : 0; }

  function delayMs(mode, dtime) {
    var m = MODES[clamp(Math.round(mode), 0, MODES.length - 1)];
    return m.min + (m.max - m.min) * (clamp(dtime, 0, 10) / 10);
  }

  /** knob values -> audio parameters */
  function derive(p) {
    var mi = clamp(Math.round(p.mode), 0, MODES.length - 1);
    var m = MODES[mi];
    var ms = delayMs(mi, p.dtime);
    var wet = clamp(p.elevel, 0, 10) / 10 * 1.3;          // 0..1.3
    var fb = clamp(p.fback, 0, 10) / 10 * 0.96 * FB_LOOP;  // 0..0.82 (loop kabhi runaway nahi)
    var gate = 1;
    if (!p.on) { wet = 0; fb = 0; gate = 0; }             // OFF: sirf dry
    else if (p.hold) { fb = FB_LOOP; gate = 0; wet = Math.max(wet, 0.9); } // HOLD: echo loop, naya input band
    var on = !!p.on;
    // ---- v2.7: SHORT line (sirf dual me) + EQ + mic / output boost ----
    var dual = !!p.dual;
    var mi2 = clamp(Math.round(p.mode2 != null ? p.mode2 : 1), 0, MODES.length - 1), m2 = MODES[mi2];
    var ms2 = delayMs(mi2, p.dtime2 != null ? p.dtime2 : 6.6);
    var wet2 = dual && on ? clamp(p.elevel2 != null ? p.elevel2 : 4, 0, 10) / 10 * 1.3 : 0;
    var fb2 = dual && on ? clamp(p.fback2 != null ? p.fback2 : 3, 0, 10) / 10 * 0.96 * FB_LOOP : 0;
    if (dual && on && p.hold) { fb2 = FB_LOOP; wet2 = Math.max(wet2, 0.6); }
    var eqg = [], eqOn = false, ei;
    for (ei = 0; ei < 5; ei++) { var g = eqVal(p, ei); eqg.push(g); if (Math.abs(g) > 0.05) eqOn = true; }
    var micDb = clamp(p.micDb || 0, 0, 24), outDb = clamp(p.outDb || 0, 0, 12);
    var amt = clamp(p.compAmt != null ? p.compAmt : 5, 0, 10);
    var compOn = false;                                    // v2.7.5: compressor hata diya, hamesha off
    var compTh = -12 - amt * 2.4;                          // -12 .. -36 dB
    var compRatio = 2 + amt * 0.6;                         // 2 .. 8
    var makeupDb = (-compTh) * (1 - 1 / compRatio) * 0.35; // halka makeup
    var rvm = 0;                                           // v2.7.5: reverb hata diya, hamesha 0
    var rvs = clamp(p.rvSize != null ? p.rvSize : 5, 0, 10);
    var ncTh = clamp(p.ncTh != null ? p.ncTh : 5, 0, 10);
    return {
      wet: wet, fb: fb, gate: gate,
      delaySec: ms / 1000, ms: ms, bpm: bpmFromMs(ms),
      lpHz: m.id === 'ana' ? 2200 : 9000,
      lfoDepth: m.id === 'mod' ? 0.003 : 0,               // 3ms
      lfoHz: 0.6,
      pp: on && !!p.pp,
      comp: compOn, compThDb: compTh, compRatio: compRatio, compMakeup: Math.pow(10, makeupDb / 20),
      rvMix: rvm / 10 * 0.8, rvSize: rvs / 10, rvSec: 0.4 + rvs / 10 * 2.6,
      nc: false, ncDb: -75 + ncTh * 4.5,            // -75 .. -30 dB
      dual: dual, wet2: wet2, fb2: fb2, delaySec2: ms2 / 1000, ms2: ms2,
      lpHz2: m2.id === 'ana' ? 2200 : 9000, lfoDepth2: m2.id === 'mod' ? 0.003 : 0,
      eq: eqg, eqOn: eqOn, micDb: micDb, outDb: outDb,
      inGain: Math.pow(10, micDb / 20), outGain: Math.pow(10, outDb / 20)
    };
  }

  function sanitize(p) {
    var d = defaults();
    p = p || {};
    return {
      on: !!p.on,
      elevel: clamp(p.elevel != null ? p.elevel : d.elevel, 0, 10),
      fback: clamp(p.fback != null ? p.fback : d.fback, 0, 10),
      dtime: clamp(p.dtime != null ? p.dtime : d.dtime, 0, 10),
      mode: clamp(Math.round(p.mode != null ? p.mode : d.mode), 0, MODES.length - 1),
      hold: !!p.hold,
      elevel2: clamp(p.elevel2 != null ? p.elevel2 : d.elevel2, 0, 10),
      fback2: clamp(p.fback2 != null ? p.fback2 : d.fback2, 0, 10),
      dtime2: clamp(p.dtime2 != null ? p.dtime2 : d.dtime2, 0, 10),
      mode2: clamp(Math.round(p.mode2 != null ? p.mode2 : d.mode2), 0, MODES.length - 1),
      dual: !!p.dual,
      eq: [0, 1, 2, 3, 4].map(function (i) { return eqVal(p, i); }),
      micDb: clamp(p.micDb || 0, 0, 24), outDb: clamp(p.outDb || 0, 0, 12),
      pp: !!p.pp,
      // v2.7.5: compressor, reverb aur noise cut hata diye gaye hain: purani settings / presets ke bawajood hamesha off (0)
      comp: false,
      compAmt: clamp(p.compAmt != null ? p.compAmt : d.compAmt, 0, 10),
      rvMix: 0,
      rvSize: clamp(p.rvSize != null ? p.rvSize : d.rvSize, 0, 10),
      nc: false,
      ncTh: clamp(p.ncTh != null ? p.ncTh : d.ncTh, 0, 10)
    };
  }

  /** Noise cut (gate): ek hi algorithm live (web), offline aur native C++ me. */
  function makeGate(sr, thDb) {
    var thr = Math.pow(10, thDb / 20);
    var aEnv = Math.exp(-1 / (0.001 * sr)), rEnv = Math.exp(-1 / (0.01 * sr));
    var aG = Math.exp(-1 / (0.004 * sr)), rG = Math.exp(-1 / (0.04 * sr));
    var holdN = Math.round(0.08 * sr), floor = 0.03;
    var env = 0, g = floor, hold = 0, open = false;
    return {
      setThreshold: function (db) { thr = Math.pow(10, db / 20); },
      process: function (inp, out, n) {
        n = n == null ? inp.length : n;
        for (var i = 0; i < n; i++) {
          var x = inp[i], a = x < 0 ? -x : x;
          env = a > env ? a + (env - a) * aEnv : a + (env - a) * rEnv;
          if (env > thr) { open = true; hold = holdN; }
          else if (open) { if (hold > 0) hold--; else open = false; }
          var tg = open ? 1 : floor;
          g = tg > g ? tg + (g - tg) * aG : tg + (g - tg) * rG;
          out[i] = x * g;
        }
      }
    };
  }

  /** Compressor: dd_dsp.h jaisa hi algorithm (soft knee 12 dB, attack 5 ms, release 200 ms, halka makeup).
   *  v2.6: pehle yahan browser ka DynamicsCompressor tha, jo apna bada auto-makeup jodta tha (File Echo me awaaz
   *  ~2x tez, sine par THD+N -70 dB) aur native se bilkul alag chalta tha. step(a) = ek sample ka |level| do, gain lo. */
  function makeComp(sr, thDb, ratio, makeup) {
    var th = thDb, slope = 1 - 1 / Math.max(1, ratio), mk = clamp(makeup, 1, 8);
    var cA = 1 - Math.exp(-1 / (0.005 * sr)), cR = 1 - Math.exp(-1 / (0.2 * sr)), cSm = 1 - Math.exp(-1 / (0.005 * sr));
    var env = 0, gain = 1;
    return {
      set: function (thDb2, ratio2, makeup2) { th = thDb2; slope = 1 - 1 / Math.max(1, ratio2); mk = clamp(makeup2, 1, 8); },
      step: function (a) {
        env += (a - env) * (a > env ? cA : cR);
        var lvl = 20 * Math.log(env + 1e-9) / Math.LN10, over = lvl - th, gr = 0;
        if (over > 6) gr = over * slope;
        else if (over > -6) gr = slope * (over + 6) * (over + 6) / 24;
        var tg = Math.pow(10, -gr / 20) * mk;
        gain += (tg - gain) * cSm;
        return gain;
      },
      process: function (inp, out, n) {
        n = n == null ? inp.length : n;
        for (var i = 0; i < n; i++) { var x = inp[i]; out[i] = x * this.step(x < 0 ? -x : x); }
      }
    };
  }

  /** Reverb impulse: seed wala shor, tez gholne wala (hamesha ek jaisa) */
  function makeImpulse(ctx, sec) {
    var sr = ctx.sampleRate, n = Math.max(64, Math.floor(sec * sr));
    var buf = ctx.createBuffer(2, n, sr);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c), seed = 1234567 + c * 7919, lp = 0;
      for (var i = 0; i < n; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var r = (seed / 4294967296) * 2 - 1, t = i / n;
        lp += (r - lp) * (0.9 - 0.7 * t);                  // upar ki awaaz jaldi ghatti
        d[i] = lp * Math.pow(1 - t, 3) * Math.exp(-4 * t) * 2.2;
      }
    }
    return buf;
  }

  /**
   * Graph (stereo): input -> [noise cut] -> [compressor] -> head
   *   head -> dry -> bus ; head -> gate -> delay(L) -> wet -> bus
   *   Normal : delay -> lp -> fb -> delay (mono echo, dono taraf)
   *   Ping-pong : delay(L) -> lp -> xLR -> delay(R) -> lpR -> xRL -> delay(L); L echo sirf left, R echo sirf right
   *   bus -> out ; bus -> reverb(convolver) -> out
   */
  function createChain(ctx, opts) {
    var protect = !!(opts && opts.protect), protectOn = protect;   // live (Web Audio) path: HPF 100 Hz + limiter + feedback clamp
    var input = ctx.createGain();
    var dry = ctx.createGain();
    var gate = ctx.createGain();
    var delay = ctx.createDelay(MAX_DELAY);
    var delayR = ctx.createDelay(MAX_DELAY);
    var lp = ctx.createBiquadFilter();
    var lpR = ctx.createBiquadFilter();
    var fb = ctx.createGain();       // L -> L (normal)
    var xLR = ctx.createGain();      // L -> R (ping-pong)
    var xRL = ctx.createGain();      // R -> L (ping-pong)
    var wet = ctx.createGain();      // normal echo out (dono taraf)
    var ppL = ctx.createGain();      // ping-pong: left echo
    var ppR = ctx.createGain();      // ping-pong: right echo
    var merger = ctx.createChannelMerger(2);
    var bus = ctx.createGain();
    var out = ctx.createGain();
    var conv = ctx.createConvolver();
    var rvGain = ctx.createGain();
    var lfo = ctx.createOscillator();
    var lfoGain = ctx.createGain();
    var head = ctx.createGain();     // compressor/noise-cut ke baad
    // v2.7: mic boost (limiter ke saath), 5-band EQ, SHORT delay line (Dual Delay)
    var micGain = ctx.createGain(), micLim = ctx.createWaveShaper();
    var eqNodes = EQ_HZ.map(function (f) { var b = ctx.createBiquadFilter(); b.type = 'peaking'; b.frequency.value = f; b.Q.value = EQ_Q; b.gain.value = 0; return b; });
    var post = ctx.createGain();     // EQ ke baad: dry aur echo yahin se nikalte hain
    var delay2 = ctx.createDelay(MAX_DELAY), lp2 = ctx.createBiquadFilter(), fb2 = ctx.createGain(), wet2 = ctx.createGain();
    var lfoGain2 = ctx.createGain();
    var comp = null, makeup = null;
    // v2.6: compressor ab hamara apna (makeComp, native jaisa): live me ScriptProcessor, offline me buffer pehle se compress.
    // Browser ka DynamicsCompressor sirf tab jab ScriptProcessor hai hi nahi (purane engine) aur offline nahi.
    if (!(opts && opts.noComp)) { try { comp = ctx.createDynamicsCompressor(); makeup = ctx.createGain(); } catch (e) { comp = null; } }

    lp.type = 'lowpass'; lp.frequency.value = 9000; lp.Q.value = 0.707;
    lpR.type = 'lowpass'; lpR.frequency.value = 9000; lpR.Q.value = 0.707;
    fb.gain.value = 0; xLR.gain.value = 0; xRL.gain.value = 0;
    wet.gain.value = 0; ppL.gain.value = 0; ppR.gain.value = 0;
    gate.gain.value = 0; dry.gain.value = 1; rvGain.gain.value = 0;
    delay.delayTime.value = 0.1; delayR.delayTime.value = 0.1;
    delay2.delayTime.value = 0.1; lp2.type = 'lowpass'; lp2.frequency.value = 9000; lp2.Q.value = 0.707;
    fb2.gain.value = 0; wet2.gain.value = 0; lfoGain2.gain.value = 0; micGain.gain.value = 1;
    lfo.type = 'sine'; lfo.frequency.value = 0.6; lfoGain.gain.value = 0;
    try { conv.normalize = true; } catch (e) { /* ignore */ }

    var hpf = null, limiter = ctx.createWaveShaper(), limOn = false;
    var micLimOn = false;
    function setMicLim(on) {             // mic boost ke saath hi: boost se garam mic chain ko clip nahi kar sakta
      if (on === micLimOn) return;
      micLimOn = on;
      try { micLim.curve = on ? softLimitCurve() : null; } catch (e) { /* old engines: passthrough */ }
    }
    var limOver = '2x';
    function setLimiter(on) {            // ek hi soft limiter (0.9 se upar tanh): live protect ya Output boost ke saath
      // boost / EQ ke saath oversample band: 2x filter hard-clip par 1.0 se upar overshoot deta hai, memoryless curve kabhi 0.976 se upar nahi jaati
      var ov = (outBoosted || micBoosted || eqBoosted) ? 'none' : '2x';
      if (on === limOn && ov === limOver) return;
      limOn = on; limOver = ov;
      try { if (on) limiter.oversample = ov; } catch (e) { /* old engines */ }
      try { limiter.curve = on ? softLimitCurve() : null; } catch (e) { /* curve ek hi baar set hota hai; purane engines: passthrough */ }
    }
    var pre = input;
    input.connect(micGain); micGain.connect(micLim); pre = micLim;
    if (protect) {
      hpf = ctx.createBiquadFilter(); hpf.type = 'highpass'; hpf.frequency.value = 100; hpf.Q.value = 0.707;
      // v2.6: pehle yahan DynamicsCompressor tha (-3 dB, ratio 20): wo +1.76 dB makeup gain aur pumping/distortion
      // dalta tha (0.9 sine par THD+N -62 dB, gaane+echo par SNR ~19-26 dB). Ab native (dd_dsp.h) jaisa hi
      // soft limiter: 0.9 tak bilkul seedha, uske upar tanh se 1.0 tak. Memoryless, koi gain change nahi.
      micLim.connect(hpf); pre = hpf;
    }

    // noise cut live (web) me ScriptProcessor se; offline me buffer pehle se saaf kiya jata hai
    var sp = null, gateState = null, compState = null, ncOn = false, compOn = false, gateDb = -52.5, compP = { th: -24, ratio: 4, mk: 1 };
    var canGate = protect && typeof ctx.createScriptProcessor === 'function';
    var nodeComp = !!comp && !canGate;      // purane engine ke liye hi
    function rewire() {
      try { pre.disconnect(); } catch (e) { /* ignore */ }
      try { if (sp) sp.disconnect(); } catch (e) { /* ignore */ }
      try { if (comp) { comp.disconnect(); makeup.disconnect(); } } catch (e) { /* ignore */ }
      var cur = pre;
      if ((ncOn || compOn) && canGate) {
        if (!sp) {
          sp = ctx.createScriptProcessor(512, 1, 1);
          gateState = makeGate(ctx.sampleRate, gateDb);
          compState = makeComp(ctx.sampleRate, compP.th, compP.ratio, compP.mk);
          sp.onaudioprocess = function (ev) {
            var inp = ev.inputBuffer.getChannelData(0), o = ev.outputBuffer.getChannelData(0), n = inp.length;
            if (ncOn) gateState.process(inp, o, n); else o.set(inp);
            if (compOn) compState.process(o, o, n);
          };
        }
        cur.connect(sp); cur = sp;
      }
      if (compOn && nodeComp) { cur.connect(comp); comp.connect(makeup); cur = makeup; }
      cur.connect(head);
    }
    head.connect(eqNodes[0]);
    for (var qi = 0; qi < 4; qi++) eqNodes[qi].connect(eqNodes[qi + 1]);
    eqNodes[4].connect(post);
    post.connect(dry); dry.connect(bus);
    post.connect(gate); gate.connect(delay);
    gate.connect(delay2); delay2.connect(wet2); wet2.connect(bus);
    delay2.connect(lp2); lp2.connect(fb2); fb2.connect(delay2);
    lfoGain2.connect(delay2.delayTime);
    delay.connect(wet); wet.connect(bus);
    delay.connect(ppL); ppL.connect(merger, 0, 0);
    delayR.connect(ppR); ppR.connect(merger, 0, 1); merger.connect(bus);
    delay.connect(lp); lp.connect(fb); fb.connect(delay);
    lp.connect(xLR); xLR.connect(delayR);
    delayR.connect(lpR); lpR.connect(xRL); xRL.connect(delay);
    lfo.connect(lfoGain); lfoGain.connect(delay.delayTime); lfoGain.connect(delayR.delayTime); lfo.connect(lfoGain2);
    bus.connect(out);
    bus.connect(conv); conv.connect(rvGain); rvGain.connect(out);
    rewire();
    out.connect(limiter);
    setLimiter(protect);
    lfo.start();

    var rvIdx = -1;
    function buildReverb(sizeSec) {
      var idx = Math.round(sizeSec * 10);
      if (idx === rvIdx) return;
      rvIdx = idx;
      try { conv.buffer = makeImpulse(ctx, sizeSec); } catch (e) { /* ignore */ }
    }

    var TC = 0.04;
    function setP(param, v, immediate) {
      if (immediate) { param.value = v; return; }
      var t = ctx.currentTime;
      try { param.cancelScheduledValues(t); } catch (e) { /* ignore */ }
      param.setTargetAtTime(v, t, TC);
    }

    var outBoosted = false, micBoosted = false, eqBoosted = false;
    var chain = {
      input: input, out: limiter, limiter: limiter, protectOn: protect,
      /** live: HPF 100 Hz + limiter + feedback cap ON; File Echo: transparent (offline render jaisa) */
      setProtect: function (on) {
        if (!protect) return;
        protectOn = !!on;
        try {
          hpf.frequency.value = protectOn ? 100 : 5;
        } catch (e) { /* ignore */ }
        setLimiter(protectOn || outBoosted || eqBoosted);
        setMicLim(micBoosted);
      },
      isProtected: function () { return protectOn; },
      nodes: { micGain: micGain, eq: eqNodes, delay2: delay2, wet2: wet2, fb2: fb2, out: out, dry: dry, gate: gate, delay: delay, delayR: delayR, lp: lp, fb: fb, xLR: xLR, xRL: xRL, wet: wet, ppL: ppL, ppR: ppR, merger: merger, conv: conv, rvGain: rvGain, comp: comp, lfoGain: lfoGain },
      params: null,
      setParams: function (p, opts) {
        var im = !!(opts && opts.immediate);
        var d = derive(sanitize(p));
        chain.params = d;
        var fbv = (protectOn && !(d.fb >= 1)) ? Math.min(d.fb, FB_CAP) : d.fb;
        setP(wet.gain, d.pp ? 0 : d.wet, im);
        setP(ppL.gain, d.pp ? d.wet : 0, im);
        setP(ppR.gain, d.pp ? d.wet : 0, im);
        setP(fb.gain, d.pp ? 0 : fbv, im);
        setP(xLR.gain, d.pp ? fbv : 0, im);
        setP(xRL.gain, d.pp ? fbv : 0, im);
        setP(gate.gain, d.gate, im);
        setP(delay.delayTime, d.delaySec, im);
        setP(delayR.delayTime, d.delaySec, im);
        setP(lp.frequency, d.lpHz, im);
        setP(lpR.frequency, d.lpHz, im);
        setP(lfoGain.gain, d.lfoDepth, im);
        lfo.frequency.value = d.lfoHz;
        var fbv2 = (protectOn && !(d.fb2 >= 1)) ? Math.min(d.fb2, FB_CAP) : d.fb2;
        setP(wet2.gain, d.wet2, im);
        setP(fb2.gain, fbv2, im);
        setP(delay2.delayTime, d.delaySec2, im);
        setP(lp2.frequency, d.lpHz2, im);
        setP(lfoGain2.gain, d.lfoDepth2, im);
        for (var ei = 0; ei < 5; ei++) setP(eqNodes[ei].gain, d.eq[ei], im);
        setP(micGain.gain, d.inGain, im);
        setP(out.gain, d.outGain, im);
        outBoosted = d.outDb > 0; micBoosted = d.micDb > 0; eqBoosted = !!d.eqOn;
        setMicLim(micBoosted);
        setLimiter(protectOn || outBoosted || eqBoosted);
        if (d.rvMix > 0) buildReverb(d.rvSec);
        setP(rvGain.gain, d.rvMix * 4, im);   // convolver normalize hota hai, isliye upar se badhao
        compP.th = d.compThDb; compP.ratio = d.compRatio; compP.mk = d.compMakeup;
        if (compState) compState.set(compP.th, compP.ratio, compP.mk);
        if (nodeComp) {
          try {
            comp.threshold.value = d.compThDb; comp.ratio.value = d.compRatio; comp.knee.value = 12;
            comp.attack.value = 0.005; comp.release.value = 0.2; makeup.gain.value = d.compMakeup;
          } catch (e) { /* ignore */ }
        }
        gateDb = d.ncDb;
        if (gateState) gateState.setThreshold(gateDb);
        var compWanted = d.comp && (canGate || nodeComp);
        if (d.nc !== ncOn || compWanted !== compOn) { ncOn = d.nc; compOn = compWanted; rewire(); }
        return d;
      },
      /** mic input band: gate + dry turant band (stop karte waqt click nahi) */
      dispose: function () {
        try { lfo.stop(); } catch (e) { /* ignore */ }
        if (sp) sp.onaudioprocess = null;
        [input, micGain, micLim, hpf, limiter, dry, gate, delay, delayR, lp, lpR, fb, xLR, xRL, wet, ppL, ppR, merger, bus, conv, rvGain, comp, makeup, head, post, delay2, lp2, fb2, wet2, lfoGain2, sp, out, lfo, lfoGain].concat(eqNodes).forEach(function (n) { try { if (n) n.disconnect(); } catch (e) { /* ignore */ } });
      }
    };
    return chain;
  }

  /** echo ki poonch (seconds) jab tak -60dB na ho jaye */
  function lineTail(delaySec, fb, rv) {
    var base = delaySec + 0.3 + rv;
    if (fb < 0.001) return base;
    var n = Math.log(0.001) / Math.log(Math.min(fb, 0.999));
    return clamp(n * delaySec + delaySec + 0.3 + rv, base, MAX_TAIL);
  }
  function tailSeconds(d) {
    var rv = d.rvMix > 0 ? d.rvSec : 0, t = lineTail(d.delaySec, d.fb, rv);
    if (d.dual && d.wet2 > 0) t = Math.max(t, lineTail(d.delaySec2, d.fb2, rv));
    return t;
  }

  /** Noise cut + compressor ke saath taiyaar source copy (offline). Compressor stereo me linked (dono side ek hi gain, image nahi hilti). */
  function gatedBuffer(ctx, srcBuffer, d) {
    if (typeof d === 'number') d = { nc: true, ncDb: d, comp: false };   // purana bulana: sirf noise cut
    var nch = srcBuffer.numberOfChannels, n = srcBuffer.length, sr = srcBuffer.sampleRate, nb = ctx.createBuffer(nch, n, sr);
    var chs = [], c, i;
    for (c = 0; c < nch; c++) {
      var o = new Float32Array(n);
      if (d.nc) makeGate(sr, d.ncDb).process(srcBuffer.getChannelData(c), o, n); else o.set(srcBuffer.getChannelData(c));
      chs.push(o);
    }
    if (d.comp) {
      var cp = makeComp(sr, d.compThDb, d.compRatio, d.compMakeup);
      for (i = 0; i < n; i++) {
        var a = 0;
        for (c = 0; c < nch; c++) { var v = chs[c][i]; if (v < 0) v = -v; if (v > a) a = v; }
        var g = cp.step(a);
        for (c = 0; c < nch; c++) chs[c][i] *= g;
      }
    }
    for (c = 0; c < nch; c++) nb.getChannelData(c).set(chs[c]);
    return nb;
  }

  /**
   * Offline render: srcBuffer (AudioBuffer-jaisa) ko current settings se guzaro, echo tail ke saath.
   * Footswitch ON maana jata hai (user ne effect maanga hai); HOLD offline me nahi lagta.
   * Returns { channels:[Float32Array,Float32Array], sampleRate, length, tail, peak, gain }.
   */
  function renderOffline(OfflineCtor, srcBuffer, params, opts) {
    opts = opts || {};
    var p = sanitize(params); p.on = true; p.hold = false; p.micDb = 0;   // mic boost sirf live mic ke liye
    var d = derive(p);
    var sr = srcBuffer.sampleRate;
    var tail = opts.tail != null ? opts.tail : tailSeconds(d);
    var len = srcBuffer.length + Math.ceil(tail * sr);
    var ctx = new OfflineCtor(2, len, sr);
    var chain = createChain(ctx, { noComp: true });
    chain.setParams(p, { immediate: true });
    var src = ctx.createBufferSource();
    src.buffer = (d.nc || d.comp) ? gatedBuffer(ctx, srcBuffer, d) : srcBuffer;
    src.connect(chain.input);
    chain.out.connect(ctx.destination);
    src.start(0);
    return ctx.startRendering().then(function (ab) {
      var chs = [ab.getChannelData(0), ab.getChannelData(1)];
      var peak = 0, i, j;
      for (j = 0; j < 2; j++) { var c = chs[j]; for (i = 0; i < c.length; i++) { var a = c[i] < 0 ? -c[i] : c[i]; if (a > peak) peak = a; } }
      var g = 1;
      if (opts.normalize !== false && peak > 0.98) {   // clipping se bachao
        g = 0.98 / peak;
        for (j = 0; j < 2; j++) { var cc = chs[j]; for (i = 0; i < cc.length; i++) cc[i] *= g; }
      }
      return { channels: chs, sampleRate: sr, length: ab.length, tail: tail, peak: peak, gain: g };
    });
  }

  /** Tap tempo: last 4 taps ka average gap (ms). taps = timestamps (ms). Null agar kam taps. */
  function tapAverage(taps) {
    var t = taps.slice(-4);
    if (t.length < 2) return null;
    var sum = 0;
    for (var i = 1; i < t.length; i++) sum += t[i] - t[i - 1];
    return sum / (t.length - 1);
  }

  /** ms -> {mode, dtime}. currentMode agar MODULATE/ANALOG ho aur ms uske range me ho to wahi rahe. */
  function msToSetting(ms, currentMode) {
    ms = clamp(ms, 12.5, 3200);
    var cm = MODES[currentMode];
    if (cm && (cm.id === 'mod' || cm.id === 'ana') && ms >= cm.min && ms <= cm.max) {
      return { mode: currentMode, dtime: (ms - cm.min) / (cm.max - cm.min) * 10 };
    }
    var order = [0, 1, 2, 3];
    for (var k = 0; k < order.length; k++) {
      var m = MODES[order[k]];
      if (ms <= m.max) {
        var lo = Math.max(ms, m.min);
        return { mode: order[k], dtime: clamp((lo - m.min) / (m.max - m.min) * 10, 0, 10) };
      }
    }
    return { mode: 3, dtime: 10 };
  }

  return {
    softLimit: softLimit, LIMIT_TH: LIMIT_TH, MODES: MODES, MAX_DELAY: MAX_DELAY, MAX_TAIL: MAX_TAIL, FB_CAP: FB_CAP,
    EQ_HZ: EQ_HZ, EQ_PRESETS: EQ_PRESETS, defaults: defaults, zeros: zeros, sanitize: sanitize, delayMs: delayMs, derive: derive,
    createChain: createChain, tailSeconds: tailSeconds, renderOffline: renderOffline,
    tapAverage: tapAverage, msToSetting: msToSetting, clamp: clamp,
    bpmFromMs: bpmFromMs, msFromBpm: msFromBpm, makeGate: makeGate, makeComp: makeComp
  };
});
