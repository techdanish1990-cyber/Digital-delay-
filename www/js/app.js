/* Digital Delay - UI aur logic */
(function () {
  'use strict';
  var MD = window.DDMedia, E = window.DDEngine, W = window.DDWav, M3 = window.DDMp3, T = window.DDThemes, N = window.DDNative, I = window.DDI18N, PW = window.DDPaywall, LK = window.DDLockUI;
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var app = $('app');

  /* ---------- storage ---------- */
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  };

  /* ---------- bhasha (language) ---------- */
  function tr(k, p) { return I.t(k, p); }
  var langCode = store.get('dd.lang', I.DEFAULT);
  if (!I.has(langCode)) langCode = I.DEFAULT;
  I.set(langCode, true);
  // status text: key yaad rakhte hain, taaki bhasha badalte hi dobara translate ho
  function setSt(el, key, params) {
    el.dataset.sk = key;
    if (params) el.dataset.sp = JSON.stringify(params); else delete el.dataset.sp;
    el.textContent = tr(key, params);
  }
  function retrSt() {
    var n = document.querySelectorAll('[data-sk]');
    for (var i = 0; i < n.length; i++) {
      var p = null; try { p = n[i].dataset.sp ? JSON.parse(n[i].dataset.sp) : null; } catch (e) { p = null; }
      n[i].textContent = tr(n[i].dataset.sk, p);
    }
  }
  function modeLabel(i) {
    var m = E.MODES[i];
    return m.id === 'mod' ? tr('mode.mod') : m.id === 'ana' ? tr('mode.ana') : m.label;
  }

  /* ---------- screen fit: ek hi screen, scroll nahi ---------- */
  function textFocused() {
    var a = document.activeElement;
    return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.type !== 'range';
  }
  function fit() {
    var w = window.innerWidth, h = window.innerHeight;
    if (!textFocused() || !fit.u) {
      fit.u = Math.max(0.5, Math.min(w / 360, h / 640));
      root.style.setProperty('--u', fit.u.toFixed(4));
      fit.k = Math.max(0.5, Math.min(w / 390, h / 844));
      root.style.setProperty('--k', fit.k.toFixed(4) + 'px');
    }
    app.style.width = w + 'px';
    app.style.height = h + 'px';
    var tbEl = document.getElementById('toolbar');
    if (tbEl) { var tr0 = tbEl.getBoundingClientRect(); if (tr0.height > 0) root.style.setProperty('--pgb', Math.max(40, Math.round(h - tr0.top + 7 * (fit.k || 1))) + 'px'); }
  }
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', function () { setTimeout(fit, 120); });
  document.addEventListener('focusout', function () { setTimeout(fit, 60); });
  fit();

  /* ---------- state ---------- */
  var saved = store.get('dd.state', null);
  var state = E.sanitize(saved || E.defaults());
  state.on = false; state.hold = false;
  // Effects: sirf ping-pong (compressor, reverb, noise cut hata diye gaye; engine me hamesha off)
  var FX_FLAGS = ['pp'], FX_NUMS = [];
  function persist() {
    var o = { elevel: state.elevel, fback: state.fback, dtime: state.dtime, mode: state.mode,
      elevel2: state.elevel2, fback2: state.fback2, dtime2: state.dtime2, mode2: state.mode2, dual: !!state.dual,
      eq: state.eq.slice(), micDb: state.micDb, outDb: state.outDb };
    FX_FLAGS.concat(FX_NUMS).forEach(function (k) { o[k] = state[k]; });
    store.set('dd.state', o);
  }
  // EQ kahan lage (Live Mic / File Echo) - app ki setting
  var eqScope = store.get('dd.eqscope', null) || { live: true, file: true };
  // File me mic boost nahi; EQ sirf jahan chuna ho. Live / record: mic boost + EQ (live ke liye).
  function audioState(kind) {
    var s = {}; for (var k in state) s[k] = state[k];
    if (kind === 'file') s.micDb = 0;
    if (!(kind === 'file' ? eqScope.file : eqScope.live)) s.eq = [0, 0, 0, 0, 0];
    return s;
  }
  function curKind() { return A.mode === 'file' ? 'file' : 'live'; }

  /* ---------- toast ---------- */
  var toastT = null;
  function toast(msg, ms) {
    var t = $('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.classList.remove('show'); }, ms || 3000);
  }

  /* ---------- knobs ---------- */
  var knobs = {};
  var MODE_ANG = [-135, -63, -25, 25, 63, 135];
  function knobLabel(el) { return tr(el.dataset.ak) + (el.dataset.sfx ? ' - ' + tr('dual.short') : ''); }
  function makeKnob(el, key) {
    var isMode = key === 'mode' || key === 'mode2';
    var base = key.replace(/2$/, ''), sfx = key !== base;
    var stepK = base === 'fback' ? 0.1 : 0.5;     // v2.8: feedback ka step bareek (0.1)
    var skirt = document.createElement('div'); skirt.className = 'skirt';
    var capb = document.createElement('div'); capb.className = 'capb';
    var cap = document.createElement('div'); cap.className = 'cap';
    var ptr = document.createElement('i'); ptr.className = 'ptr';
    cap.appendChild(ptr); capb.appendChild(cap);
    el.appendChild(skirt); el.appendChild(capb);
    el.tabIndex = 0;
    el.setAttribute('role', 'slider');
    el.dataset.ak = { elevel: 'k.elevel', fback: 'k.fback', dtime: 'k.dtime', mode: 'k.mode' }[base];
    if (sfx) el.dataset.sfx = '1';
    el.setAttribute('aria-label', knobLabel(el));
    el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', isMode ? '5' : '10');
    var drag = null;
    el.addEventListener('pointerdown', function (e) {
      drag = { y: e.clientY, v: state[key], id: e.pointerId };
      el.classList.add('press');
      try { el.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      e.preventDefault();
    });
    el.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var u = (fit.k || 1) * 1.08, dy = drag.y - e.clientY;
      if (isMode) setParam(key, Math.round(drag.v + dy / (30 * u)));
      else setParam(key, Math.round((drag.v + dy / (17 * u)) * 10) / 10);
    });
    function end() { drag = null; el.classList.remove('press'); }
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('keydown', function (e) {
      var up = e.key === 'ArrowUp' || e.key === 'ArrowRight', dn = e.key === 'ArrowDown' || e.key === 'ArrowLeft';
      if (!up && !dn) return;
      e.preventDefault();
      setParam(key, Math.round((state[key] + (up ? 1 : -1) * (isMode ? 1 : stepK)) * 10) / 10);
    });
    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      setParam(key, Math.round((state[key] + (e.deltaY < 0 ? 1 : -1) * (isMode ? 1 : stepK)) * 10) / 10);
    }, { passive: false });
    knobs[key] = { el: el, cap: cap };
  }
  ['elevel', 'fback', 'dtime', 'mode', 'elevel2', 'fback2', 'dtime2', 'mode2'].forEach(function (k) { makeKnob($('k-' + k), k); });

  // MODE ring: marker + leader line (SVG) aur label (button), k units me
  function buildRing(boxId, svgId, key, only) {
    var box = $(boxId), svg = $(svgId), NS = 'http://www.w3.org/2000/svg';
    // marker (x,y), leader points, label (x,y), align: 'l' = left-aligned at x, 'r' = ends at x
    var G = [
      { m: [-28, 30.5], p: [[-26, 34.5], [-26, 67.5], [-22, 67.5]], l: [-19, 67.5], a: 'l' },
      { m: [-35.5, -17], p: [[-37.5, -21], [-45, -34]], l: [-46, -37], a: 'r' },
      { m: [-17, -34.5], p: [[-15, -38.5], [-15, -49.5], [-22, -49.5]], l: [-26, -51], a: 'r' },
      { m: [17.5, -34.5], p: [[19.5, -38.5], [19.5, -65.5], [13, -65.5]], l: [9, -66], a: 'r' },
      { m: [36, -16.5], p: [[38, -20.5], [38, -81.5], [31.5, -81.5]], l: [28, -82.5], a: 'r' },
      { m: [29, 30.5], p: [[31, 34.5], [31, 89.5], [24, 89.5]], l: [20, 89.5], a: 'r' }
    ];
    E.MODES.forEach(function (m, i) {
      var g = G[i];
      var gr = document.createElementNS(NS, 'g'); gr.setAttribute('class', 'mg'); gr.dataset.i = i;
      var r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', g.m[0] - 2); r.setAttribute('y', g.m[1] - 2); r.setAttribute('width', 4); r.setAttribute('height', 4); r.setAttribute('rx', 1);
      var pl = document.createElementNS(NS, 'polyline');
      pl.setAttribute('points', g.p.map(function (q) { return q.join(','); }).join(' '));
      var full = !only || only.indexOf(i) >= 0;
      if (full) gr.appendChild(pl);
      gr.appendChild(r); svg.appendChild(gr);
      if (!full) return;
      var b = document.createElement('button');
      b.className = 'ml'; b.type = 'button'; b.textContent = modeLabel(i); b.dataset.i = i;
      b.style.left = 'calc(var(--k) * ' + g.l[0] + ')';
      b.style.top = 'calc(var(--k) * ' + g.l[1] + ')';
      b.style.transform = g.a === 'r' ? 'translate(-100%,-50%)' : 'translate(0,-50%)';
      b.addEventListener('click', function () { setParam(key, i); });
      box.appendChild(b);
    });
  }
  buildRing('modelabels', 'modering', 'mode', null);
  buildRing('modelabels2', 'modering2', 'mode2', [0, 5]);

  function buildModeOpts() {
    var sel = $('mini-mode'), v = sel.value;
    sel.innerHTML = E.MODES.map(function (m, i) { return '<option value="' + i + '">' + modeLabel(i) + '</option>'; }).join('');
    sel.value = v || String(state.mode);
  }
  buildModeOpts();
  function relabelStatic() {
    var ks = document.querySelectorAll('[data-ak]');
    for (var i = 0; i < ks.length; i++) ks[i].setAttribute('aria-label', knobLabel(ks[i]));
    var ml = document.querySelectorAll('.ml');
    for (var j = 0; j < ml.length; j++) ml[j].textContent = modeLabel(+ml[j].dataset.i);
    buildModeOpts();
  }

  function fmtMs(ms) { return ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : Math.round(ms) + ' ms'; }
  /* v2.8: delay ms haath se likho (tap-tempo wala mapping; mode bhi wahi sahi chunta hai) */
  async function manualMs() {
    var cur = Math.round(E.delayMs(state.mode, state.dtime));
    var v = await askText(tr('ms.prompt'), String(cur), tr('dlg.save'));
    if (v == null || String(v).trim() === '') return;
    var ms = parseFloat(String(v).replace(',', '.'));
    if (!isFinite(ms) || ms < 12.5) { toast(tr('ms.bad'), 3000); return; }
    var s = E.msToSetting(ms, state.mode);
    state.mode = s.mode; state.dtime = Math.round(s.dtime * 10) / 10;
    render(); applyAudio(); persist(); mark();
    var got = E.delayMs(state.mode, state.dtime);
    if (Math.abs(got - ms) > ms * 0.02) toast(tr('ms.near', { t: fmtMs(got) }), 2800);
  }
  $('mms').tabIndex = 0; $('mms').setAttribute('role', 'button');
  $('mms').addEventListener('click', manualMs);

  function render() {
    ['elevel', 'fback', 'dtime'].forEach(function (k) {
      var v = state[k];
      knobs[k].cap.style.transform = 'rotate(' + (-135 + 27 * v) + 'deg)';
      $('v-' + k).textContent = v.toFixed(1);
      knobs[k].el.setAttribute('aria-valuenow', v.toFixed(1));
    });
    knobs.mode.cap.style.transform = 'rotate(' + MODE_ANG[state.mode] + 'deg)';
    knobs.mode.el.setAttribute('aria-valuenow', state.mode);
    var m = E.MODES[state.mode];
    $('mn').textContent = modeLabel(state.mode);
    var ms = E.delayMs(state.mode, state.dtime), bpm = Math.round(E.bpmFromMs(ms));
    $('mms').textContent = tr('tempo.line', { t: fmtMs(ms), b: bpm });
    var ml = document.querySelectorAll('#modelabels .ml');
    for (var i = 0; i < ml.length; i++) ml[i].classList.toggle('sel', +ml[i].dataset.i === state.mode);
    var mgs = document.querySelectorAll('#modering .mg');
    for (var q = 0; q < mgs.length; q++) mgs[q].classList.toggle('sel', +mgs[q].dataset.i === state.mode);
    render2();
    $('led').classList.toggle('on', state.on);
    var tb = $('tap-bpm'); if (tb) tb.textContent = tr('tap.bpm', { b: bpm });
    $('foot').classList.toggle('on', state.on);
    $('foot').setAttribute('aria-pressed', state.on);
    $('ftstate').textContent = tr(state.on ? 'ft.off' : 'ft.on');
    $('hold').classList.toggle('on', state.hold);
    $('hold').setAttribute('aria-pressed', state.hold);
    // mini controls (Effect lagake Save aur Effects sheet)
    ['elevel', 'fback', 'dtime'].concat(FX_NUMS).forEach(function (k) {
      var rs = document.querySelectorAll('[data-mini="' + k + '"]'), os = document.querySelectorAll('[data-mout="' + k + '"]');
      for (var a = 0; a < rs.length; a++) if (document.activeElement !== rs[a]) rs[a].value = state[k];
      for (var b = 0; b < os.length; b++) os[b].textContent = state[k].toFixed(1);
    });
    FX_FLAGS.forEach(function (k) {
      var bs = document.querySelectorAll('[data-flag="' + k + '"]'), ss = document.querySelectorAll('[data-fstate="' + k + '"]'), nd = document.querySelectorAll('[data-needs="' + k + '"]');
      for (var a = 0; a < bs.length; a++) { bs[a].classList.toggle('sel', state[k]); bs[a].classList.toggle('on', state[k]); bs[a].setAttribute('aria-pressed', state[k]); }
      for (var b = 0; b < ss.length; b++) ss[b].textContent = tr(state[k] ? 'rep.on' : 'rep.off');
      for (var c = 0; c < nd.length; c++) nd[c].classList.toggle('dim', !state[k]);
    });
    var mm = $('mini-mode'); if (mm.value !== String(state.mode)) mm.value = String(state.mode);
  }

  // Dual Delay + EQ + boost: screen par dikhao
  function render2() {
    ['elevel2', 'fback2', 'dtime2'].forEach(function (k) {
      var v = state[k];
      knobs[k].cap.style.transform = 'rotate(' + (-135 + 27 * v) + 'deg)';
      $('v-' + k).textContent = v.toFixed(1);
      knobs[k].el.setAttribute('aria-valuenow', v.toFixed(1));
    });
    knobs.mode2.cap.style.transform = 'rotate(' + MODE_ANG[state.mode2] + 'deg)';
    knobs.mode2.el.setAttribute('aria-valuenow', state.mode2);
    var m2 = modeLabel(state.mode2);
    $('mrange').textContent = m2;
    var ml2 = document.querySelectorAll('#modelabels2 .ml');
    for (var i = 0; i < ml2.length; i++) ml2[i].classList.toggle('sel', +ml2[i].dataset.i === state.mode2);
    var mg2 = document.querySelectorAll('#modering2 .mg');
    for (var q = 0; q < mg2.length; q++) mg2[q].classList.toggle('sel', +mg2[q].dataset.i === state.mode2);
    $('pedal').classList.toggle('dual', !!state.dual);
    document.querySelectorAll('.seg').forEach(function (sg) {
      sg.classList.toggle('d', !!state.dual);
      sg.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-checked', String((b.dataset.dual === '1') === !!state.dual)); });
    });
    ['micDb', 'outDb'].forEach(function (k) {
      var r = $('r-' + k); if (document.activeElement !== r) r.value = state[k];
      r.style.setProperty('--p', (state[k] / (+r.max) * 100) + '%');
      $('o-' + k).textContent = '+' + Math.round(state[k]) + ' dB';
    });
    var tn = $('theme-name'); if (tn) { var th = T.THEMES.filter(function (t) { return t.id === themeId; })[0]; tn.textContent = th ? String(th.name || th.id).toUpperCase() : ''; }
    renderEq();
  }

  function applyAudio(immediate) {
    if (A.chain) A.chain.setParams(audioState(curKind()), { immediate: !!immediate });
    if (A.native) pushNative();
  }
  // knob ghoomte waqt native engine ko bahut zyada call na jayein (30 ms me ek)
  var nPend = null;
  function nativeParams() { var d = E.derive(E.sanitize(audioState('live'))); d.hold = !!(state.on && state.hold); return d; }
  function pushNative() {
    if (!DDL || nPend) return;
    nPend = setTimeout(function () { nPend = null; if (A.native) { try { DDL.setParams(nativeParams()).catch(function () { /* ignore */ }); } catch (e) { /* ignore */ } } }, 30);
  }

  function setParam(key, val) {
    if (!(val === val)) return;
    var v = (key === 'mode' || key === 'mode2') ? E.clamp(Math.round(val), 0, 5) : E.clamp(val, 0, 10);
    if (state[key] === v) return;
    state[key] = v;
    render(); applyAudio(); persist(); mark();
  }
  function setState(obj) {
    var s = E.sanitize(obj);
    state.elevel = s.elevel; state.fback = s.fback; state.dtime = s.dtime; state.mode = s.mode;
    // purane (single) preset me dusri line nahi hoti: tab dual / short line jaisi hai waisi rehti hai
    if (obj.dual != null) state.dual = !!obj.dual;
    if (obj.elevel2 != null) { state.elevel2 = s.elevel2; state.fback2 = s.fback2; state.dtime2 = s.dtime2; state.mode2 = s.mode2; }
    FX_FLAGS.concat(FX_NUMS).forEach(function (k) { state[k] = s[k]; });
    if (obj.hold != null) state.hold = !!obj.hold;
    render(); applyAudio(); persist(); mark();
  }
  function setDual(v) {
    v = !!v;
    if (state.dual === v) return;
    state.dual = v;
    if (v && state.mode < 2) state.mode = 2;       // LONG line ke liye lamba range
    render(); applyAudio(); persist(); mark();
    toast(tr(v ? 'dual.on' : 'dual.off'), 1600);
  }
  document.querySelectorAll('.seg').forEach(function (sg) {
    sg.addEventListener('click', function (e) { var b = e.target.closest('button[data-dual]'); if (b) setDual(b.dataset.dual === '1'); });
  });
  document.querySelectorAll('[data-boost]').forEach(function (el) {
    el.addEventListener('input', function () {
      var k = el.dataset.boost; state[k] = E.clamp(Math.round(parseFloat(el.value) || 0), 0, +el.max);
      el.style.setProperty('--p', (state[k] / (+el.max) * 100) + '%'); $('o-' + k).textContent = '+' + state[k] + ' dB';
      applyAudio(); if (A.native) pushNative(); persist();
    });
  });

  /* ---------- Equalizer ---------- */
  var EQ_NAMES = ['80', '250', '1K', '4K', '10K'];
  var eqEls = [];
  (function () {
    var box = $('eq-bands');
    EQ_NAMES.forEach(function (nm, i) {
      var b = document.createElement('div'); b.className = 'eqb';
      var v = document.createElement('div'); v.className = 'eqv';
      var s = document.createElement('div'); s.className = 'eqs'; s.tabIndex = 0; s.setAttribute('role', 'slider');
      s.setAttribute('aria-valuemin', '-12'); s.setAttribute('aria-valuemax', '12'); s.setAttribute('aria-label', nm + ' Hz');
      var fill = document.createElement('i'); fill.className = 'eqfill'; var k = document.createElement('i'); k.className = 'eqk';
      s.appendChild(fill); s.appendChild(k);
      var l = document.createElement('div'); l.textContent = nm; l.className = 'eqn';
      var hz = document.createElement('div'); hz.className = 'eqm'; hz.textContent = 'Hz';
      b.appendChild(v); b.appendChild(s); b.appendChild(l); b.appendChild(hz); box.appendChild(b);
      var dragging = false;
      function setFromY(y) {
        var r = s.getBoundingClientRect(), pad = r.height * 0.04, t = (y - r.top - pad) / (r.height - 2 * pad);
        setEq(i, Math.round(12 - 24 * Math.min(1, Math.max(0, t))));
      }
      s.addEventListener('pointerdown', function (e) { dragging = true; s.classList.add('drag'); try { s.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } setFromY(e.clientY); e.preventDefault(); });
      s.addEventListener('pointermove', function (e) { if (dragging) setFromY(e.clientY); });
      var stop = function () { dragging = false; s.classList.remove('drag'); };
      s.addEventListener('pointerup', stop); s.addEventListener('pointercancel', stop);
      s.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
        if (e.key === 'Home') { e.preventDefault(); setEq(i, 0); return; }
        if (!d) return; e.preventDefault(); setEq(i, state.eq[i] + d);
      });
      eqEls.push({ v: v, s: s, fill: fill, k: k });
    });
  })();
  function setEq(i, v) {
    v = E.clamp(Math.round(v), -12, 12);
    if (state.eq[i] === v) return;
    state.eq[i] = v; renderEq(); applyAudio(); if (A.native) pushNative(); persist();
  }
  function setEqPreset(id) {
    var p = E.EQ_PRESETS[id]; if (!p) return;
    state.eq = p.slice(); renderEq(); applyAudio(true); if (A.native) pushNative(); persist();
  }
  function renderEq() {
    for (var i = 0; i < 5; i++) {
      var v = state.eq[i], pct = (12 - v) / 24 * 92 + 4, mid = 50, e = eqEls[i];
      e.k.style.top = pct + '%';
      e.fill.style.top = Math.min(pct, mid) + '%'; e.fill.style.height = Math.abs(pct - mid) + '%';
      e.v.textContent = (v > 0 ? '+' : '') + v;
      e.s.setAttribute('aria-valuenow', v); e.s.setAttribute('aria-valuetext', (v > 0 ? '+' : '') + v + ' dB');
    }
    var any = state.eq.some(function (x) { return x !== 0; }), on = any && (eqScope.live || eqScope.file);
    $('eq-led').classList.toggle('off', !on);
    $('sheet-eq').querySelector('.eqbox').classList.toggle('off', !on && any);
    document.querySelectorAll('.eqp').forEach(function (b) {
      var p = E.EQ_PRESETS[b.dataset.eqp]; var sel = p && p.every(function (x, j) { return x === state.eq[j]; });
      b.classList.toggle('sel', !!sel); b.setAttribute('aria-pressed', !!sel);
    });
    $('eq-live').setAttribute('aria-checked', String(!!eqScope.live)); $('eq-file').setAttribute('aria-checked', String(!!eqScope.file));
  }
  document.querySelectorAll('.eqp').forEach(function (b) { b.addEventListener('click', function () { setEqPreset(b.dataset.eqp); }); });
  ['live', 'file'].forEach(function (w) {
    $('eq-' + w).addEventListener('click', function () {
      eqScope[w] = !eqScope[w]; store.set('dd.eqscope', eqScope); renderEq(); applyAudio(true); if (A.native) pushNative();
    });
  });

  function setFlag(key, v) {
    v = !!v;
    if (state[key] === v) return;
    state[key] = v;
    render(); applyAudio(); persist(); mark();
    if (key === 'pp') toast(tr(v ? 'pp.on' : 'pp.off'), 1800);
  }
  document.querySelectorAll('[data-flag]').forEach(function (el) {
    el.addEventListener('click', function () { setFlag(el.dataset.flag, !state[el.dataset.flag]); });
  });

  document.querySelectorAll('[data-mini]').forEach(function (el) {
    el.addEventListener('input', function () { setParam(el.dataset.mini, parseFloat(el.value)); });
  });

  /* ---------- footswitch, hold, tap ---------- */
  function setOn(v) { state.on = !!v; render(); applyAudio(); }
  $('foot').addEventListener('click', function () { setOn(!state.on); });
  $('hold').addEventListener('click', function () {
    state.hold = !state.hold;
    if (state.hold && !state.on) { state.on = true; }
    render(); applyAudio();
    toast(tr(state.hold ? 'st.hold.on' : 'st.hold.off'), 1600);
  });
  var taps = [];
  function doTap() {
    var now = Date.now();
    if (taps.length && now - taps[taps.length - 1] > 2500) taps = [];
    taps.push(now); if (taps.length > 4) taps.shift();
    var avg = E.tapAverage(taps);
    if (avg == null) { toast(tr('st.tap'), 1200); return; }
    var s = E.msToSetting(avg, state.mode);
    state.mode = s.mode; state.dtime = Math.round(s.dtime * 10) / 10;
    render(); applyAudio(); persist(); mark();
    var ms = E.delayMs(state.mode, state.dtime);
    toast(tr(Math.abs(ms - avg) > avg * 0.12 ? 'tap.near' : 'tap.set', { t: fmtMs(ms), b: Math.round(E.bpmFromMs(ms)) }), 1800);
  }
  $('tap').addEventListener('click', doTap);

  /* ---------- v2.7.3: TAP for the SHORT line (dual only). Tapped gap ko 80-250 ms me laate hain (aadha/dugna karke) ---------- */
  var taps2 = [];
  function doTap2() {
    var now = Date.now();
    if (taps2.length && now - taps2[taps2.length - 1] > 2500) taps2 = [];
    taps2.push(now); if (taps2.length > 4) taps2.shift();
    var avg = E.tapAverage(taps2);
    if (avg == null) { toast(tr('st.tap'), 1200); return; }
    var ms = avg, folded = false;
    while (ms > 250) { ms /= 2; folded = true; }
    while (ms < 80) { ms *= 2; folded = true; }
    var s = E.msToSetting(ms, state.mode2);
    state.mode2 = s.mode; state.dtime2 = Math.round(s.dtime * 10) / 10;
    render(); applyAudio(); persist(); mark();
    var got = E.delayMs(state.mode2, state.dtime2);
    toast(tr(folded ? 'tap2.fold' : 'tap2.set', { t: fmtMs(got), b: Math.round(E.bpmFromMs(got)) }), 1800);
  }
  $('b-tap-short').addEventListener('click', doTap2);

  /* ---------- Reset: sab echo settings zero / off ---------- */
  // Presets, recordings, theme, language, light/dark aur mic/speaker choice ko haath nahi lagta.
  function resetAll() {
    var z = E.sanitize(E.zeros());
    state.elevel = z.elevel; state.fback = z.fback; state.dtime = z.dtime; state.mode = z.mode;
    state.hold = false;
    state.elevel2 = z.elevel2; state.fback2 = z.fback2; state.dtime2 = z.dtime2; state.mode2 = z.mode2;   // dual on/off, EQ aur boost wahi rehte hain
    // v2.7.5: comp, nc, rvMix aur baaki purane FX keys bhi reset/off hon
    FX_FLAGS.concat(FX_NUMS, ['comp', 'nc', 'rvMix', 'compAmt', 'rvSize', 'ncTh']).forEach(function (k) { state[k] = z[k]; });
    taps = [];
    render(); applyAudio(true); persist(); mark();
  }
  async function askReset() {
    if (locked) return;
    if (!(await askConfirm(tr('reset.ask'), tr('dlg.yes'), tr('reset.no')))) return;
    resetAll();
    toast(tr('reset.done'), 1800);
  }
  $('b-reset').addEventListener('click', askReset);

  /* ---------- audio engine (app) ---------- */
  var DDL = N.live || null;
  var A = { native: false, ctx: null, chain: null, monitor: null, recDest: null, mode: null, stream: null, micSrc: null, dryDest: null, fileSrc: null };
  var micId = store.get('dd.mic', ''), spkId = store.get('dd.spk', '');

  function ensureAudio() {
    if (!A.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      A.ctx = new AC({ latencyHint: 'interactive' });
      A.chain = E.createChain(A.ctx, { protect: true });
      A.monitor = A.ctx.createGain();
      // Pehle/Baad: chain.out -> fxSel (Baad = effect) aur seedha file -> by (Pehle = original); dono mix me
      A.fxSel = A.ctx.createGain(); A.by = A.ctx.createGain(); A.by.gain.value = 0; A.mix = A.ctx.createGain();
      A.chain.out.connect(A.fxSel); A.fxSel.connect(A.mix); A.by.connect(A.mix);
      A.mix.connect(A.monitor); A.monitor.connect(A.ctx.destination);
      A.recDest = A.ctx.createMediaStreamDestination();
      // v2.8: recording ko -3 dB headroom + narm limiter (clip na ho). Sunayi wala path nahi badla.
      var recCurve = new Float32Array(8193);
      for (var ri = 0; ri < recCurve.length; ri++) recCurve[ri] = E.softLimit(ri / (recCurve.length - 1) * 2 - 1, 0.9);
      A.recGain = A.ctx.createGain(); A.recGain.gain.value = 0.708;
      A.recLim = A.ctx.createWaveShaper(); A.recLim.curve = recCurve;
      A.mix.connect(A.recGain); A.recGain.connect(A.recLim); A.recLim.connect(A.recDest);
      // level meter ke liye: input (mic / file) aur output (jo sunayi deta hai)
      A.anIn = A.ctx.createAnalyser(); A.anIn.fftSize = 1024; A.anIn.smoothingTimeConstant = 0;
      A.anOut = A.ctx.createAnalyser(); A.anOut.fftSize = 1024; A.anOut.smoothingTimeConstant = 0;
      A.mix.connect(A.anOut);
      A.chain.setParams(audioState(curKind()), { immediate: true });
      applySink();
    }
    if (A.ctx.state === 'suspended') A.ctx.resume();
    return A.ctx;
  }
  function setMonitor(v) { A.monitor.gain.setTargetAtTime(v, A.ctx.currentTime, 0.02); }
  // Pehle (original) / Baad (effect). quick=true to turant, warna ~15ms crossfade
  function abApply(which, quick) {
    if (!A.fxSel) return;
    var after = which !== 'before', t = A.ctx.currentTime;
    if (quick) { A.fxSel.gain.cancelScheduledValues(t); A.by.gain.cancelScheduledValues(t); A.fxSel.gain.value = after ? 1 : 0; A.by.gain.value = after ? 0 : 1; }
    else { A.fxSel.gain.setTargetAtTime(after ? 1 : 0, t, 0.015); A.by.gain.setTargetAtTime(after ? 0 : 1, t, 0.015); }
  }
  function ensureOn() { if (!state.on) { setOn(true); toast(tr('st.pedalon'), 1400); } }

  function micError(e) {
    var n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError')
      return tr('mic.denied');
    if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError')
      return tr('mic.none');
    if (n === 'NotReadableError' || n === 'AbortError')
      return tr('mic.busy');
    return tr('mic.fail');
  }
  function getMic() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject({ name: 'NotFoundError' });
    var audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    if (micId) audio.deviceId = { ideal: micId };
    return navigator.mediaDevices.getUserMedia({ audio: audio });
  }

  /* ---------- recorder helpers ---------- */
  function pickMime() {
    if (!window.MediaRecorder) return '';
    var c = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < c.length; i++) if (MediaRecorder.isTypeSupported(c[i])) return c[i];
    return '';
  }
  function startRecorder(stream) {
    var mime = pickMime();
    var rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    var chunks = [];
    rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    var done = new Promise(function (res) {
      rec.onstop = function () { res(new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' })); };
    });
    rec.start(250);
    return { rec: rec, done: done };
  }
  function decodeBlob(blob) {
    return blob.arrayBuffer().then(function (ab) {
      return new Promise(function (res, rej) { A.ctx.decodeAudioData(ab, res, rej); });
    });
  }

  var R = { wet: null, dry: null, kind: null, t0: 0, timer: null, paused: false, pt: 0, pms: 0 };   // chal rahi recording
  var last = null;   // dikh rahi recording { id, blob, u8 (MP3 bytes), dry (AudioBuffer), name }
  var sess = [];     // is session ki recordings (delete hui bhi, wapas laane ke liye)
  var delOps = [], delRedo = [], delSeq = 0;
  var recId = 0;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function stamp() { var d = new Date(); return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()); }
  function clock(ms) { var s = Math.floor(ms / 1000); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); }
  /* recording ka naam: dikhne wala naam (date/time ke saath) aur file ke liye safe naam */
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function defName(kind) {
    var d = new Date();
    return 'DigitalDelay ' + (kind === 'direct' ? 'seedha ' : '') + d.getDate() + ' ' + MON[d.getMonth()] + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fileSafe(n) {
    n = String(n == null ? '' : n).replace(/:/g, '.').replace(/[\/\\*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 40).trim();
    return n || ('DigitalDelay-' + stamp());
  }
  function cleanName(n) { return String(n == null ? '' : n).replace(/\s+/g, ' ').trim().slice(0, 40); }
  /* Save format: MP3 320 / 256 kbps ya WAV 24 / 16 bit (source rate, float se). Choice store me yaad rehti hai. */
  var EXP_FMTS = { 'mp3-320': { kbps: 320 }, 'mp3-256': { kbps: 256 }, 'wav-24': { bits: 24 }, 'wav-16': { bits: 16 } };
  function expFmt() { var v = store.get('exp.fmt', 'mp3-320'); return EXP_FMTS[v] ? v : 'mp3-320'; }
  function abChannels(ab) { var ch = []; for (var ci = 0; ci < Math.min(2, ab.numberOfChannels); ci++) ch.push(ab.getChannelData(ci)); return ch; }
  /* float channels -> save ke bytes. MP3 me 10 MB ka guard rahta hai (bahut lamba ho to too-long). */
  async function encodeExport(channels, sr, fmt) {
    var f = EXP_FMTS[fmt] || EXP_FMTS['mp3-320'];
    if (f.bits) return { u8: W.encodeWav(channels, sr, f.bits), ext: 'wav', mime: 'audio/wav', fmt: fmt };
    var mp = await M3.encode(channels, sr, { kbps: f.kbps });
    return { u8: mp.u8, ext: M3.EXT, mime: M3.MIME, kbps: mp.kbps, fmt: fmt };
  }
  function setRecBytes(rec, ex) { rec.u8 = ex.u8; rec.ext = ex.ext; rec.mime = ex.mime; rec.kbps = ex.kbps; rec.fmt = ex.fmt; rec.blob = new Blob([ex.u8], { type: ex.mime }); }

  function liveStatus(key, params) { setSt($('live-status'), key, params); }
  function elapsed() { return (R.paused ? R.pt : Date.now()) - R.t0 - R.pms; }

  function updateButtons() {
    var m = A.mode, rec = !!R.wet;
    $('b-live').textContent = tr(m === 'live' ? 'live.stop' : 'live.start');
    $('b-live').classList.toggle('rec', m === 'live');
    $('b-live').classList.toggle('pri', m !== 'live');
    $('b-live').disabled = m === 'direct';
    $('b-rec').textContent = tr(rec && R.kind === 'live' ? 'rec.stop' : 'rec');
    $('b-rec').classList.toggle('rec', rec && R.kind === 'live');
    $('b-rec-main').classList.toggle('rec', rec && R.kind === 'live');
    $('b-rec').disabled = m === 'direct';
    $('b-play').textContent = tr(m === 'file' ? 'file.stop' : 'file.play');
    $('b-play').classList.toggle('rec', m === 'file');
    $('b-play').classList.toggle('pri', m !== 'file');          // v2.8: Play / Stop saaf dikhe
    $('b-play').setAttribute('aria-pressed', m === 'file');
    $('b-live').setAttribute('aria-pressed', m === 'live');
    $('b-play').disabled = !fileBuf || m === 'live' || m === 'direct';
    $('b-file-save').disabled = !fileBuf || fileBusy;
    $('b-file-ab').disabled = !fileBuf;
    var pb = $('b-pause');
    pb.hidden = !rec || !R.wet.rec || typeof R.wet.rec.pause !== 'function';
    pb.textContent = tr(R.paused ? 'rec.resume' : 'rec.pause');
    pb.classList.toggle('rec', !!R.paused);
  }

  function startRecording(kind) {
    R.kind = kind;
    R.wet = startRecorder(A.recDest.stream);
    R.dry = A.dryDest ? startRecorder(A.dryDest.stream) : null;
    R.t0 = Date.now(); R.paused = false; R.pt = 0; R.pms = 0;
    clearInterval(R.timer);
    function tick() {
      if (!R.paused && M3 && elapsed() >= M3.maxSeconds() * 1000) {     // 10 MB se bada MP3 na ban jaye: recording rok do
        clearInterval(R.timer); toast(tr('rec.maxlen', { t: clock(M3.maxSeconds() * 1000) }), 7000);
        if (R.kind === 'direct') stopSources(); else finishRecording();
        return;
      }
      liveStatus(R.paused ? 'rec.paused' : R.kind === 'direct' ? 'rec.running.direct' : 'rec.running', { t: clock(elapsed()) });
    }
    R.timer = setInterval(tick, 250); tick();
    updateButtons();
  }

  async function finishRecording() {
    await finishRecording0();
    if (A.native) releaseRecMic();       // native live me Record ke liye alag khola mic band
  }
  async function finishRecording0() {
    if (!R.wet) return;
    var wet = R.wet, dry = R.dry, kind = R.kind, dur = elapsed();
    R.wet = null; R.dry = null; clearInterval(R.timer); R.paused = false;
    try { wet.rec.stop(); if (dry) dry.rec.stop(); } catch (e) { /* ignore */ }
    updateButtons();
    liveStatus('rec.preparing');
    var wetBlob = await wet.done, dryBlob = dry ? await dry.done : null;
    if (dur < 400 || !wetBlob.size) { liveStatus('rec.short'); return; }
    var rec = { id: ++recId, name: defName(kind), dry: null, kind: kind };
    try {
      var wb = await decodeBlob(wetBlob);
      rec.ab = wb;                                             // float; format badalne par dobara encode
      try { setRecBytes(rec, await encodeExport(abChannels(wb), wb.sampleRate, expFmt())); }
      catch (e2) {                                             // MP3 na ban paye (bahut lamba) to recording khoni nahi chahiye: WAV
        setRecBytes(rec, { u8: W.audioBufferToWav(wb, 16), ext: 'wav', mime: 'audio/wav', fmt: 'wav-16' });
      }
    } catch (e) {
      rec.blob = wetBlob; rec.ext = /mp4/.test(wetBlob.type) ? 'm4a' : 'webm'; rec.mime = wetBlob.type || 'audio/webm';
      rec.u8 = new Uint8Array(await wetBlob.arrayBuffer());
    }
    if (dryBlob && dryBlob.size) { try { rec.dry = await decodeBlob(dryBlob); } catch (e) { rec.dry = null; } }
    if (last && !last.deleted) dropRec(last);     // purani dikh rahi recording badal gayi (pehle jaisa)
    sess.push(rec); last = rec; fxCache = null;
    showResult(); updateDelbar();
    liveStatus('rec.done', { t: clock(dur) });
  }

  /* ---------- recording delete / undo / redo / restore ---------- */
  function dropRec(r) {
    sess = sess.filter(function (x) { return x !== r; });
    delOps = delOps.filter(function (x) { return x !== r; });
    delRedo = delRedo.filter(function (x) { return x !== r; });
  }
  function deletedList() { return sess.filter(function (r) { return r.deleted; }); }
  function doDelete(r) {
    r.deleted = true; r.delSeq = ++delSeq;
    if (last === r) last = null;
    var dl = deletedList();
    while (dl.length > 6) { dropRec(dl.shift()); }
    showResult(); updateDelbar();
  }
  function doUndelete(r) {
    if (last && !last.deleted && last !== r) doDelete(last);   // dikh rahi recording khoyi nahi, wo bhi wapas laayi ja sakti hai
    r.deleted = false; last = r; fxCache = null;
    showResult(); updateDelbar();
  }
  function updateDelbar() {
    var dl = deletedList();
    $('delbar').hidden = !(dl.length || delOps.length || delRedo.length);
    $('b-del-undo').disabled = !delOps.length;
    $('b-del-redo').disabled = !delRedo.length;
    $('b-restore').disabled = !dl.length;
    setSt($('rec-count'), 'rec.count', { n: sess.length });
  }
  $('b-rec-del').addEventListener('click', function () {
    if (!last) return;
    var r = last; doDelete(r); delOps.push(r); delRedo = []; updateDelbar();
    liveStatus('rec.deleted');
  });
  $('b-del-undo').addEventListener('click', function () {
    var r = delOps.pop();
    if (!r) { toast(tr('rec.nonedel'), 2000); return; }
    delRedo.push(r); doUndelete(r); updateDelbar(); liveStatus('rec.restored');
  });
  $('b-del-redo').addEventListener('click', function () {
    var r = delRedo.pop();
    if (!r) return;
    delOps.push(r); doDelete(r); updateDelbar(); liveStatus('rec.redeleted');
  });
  $('b-restore').addEventListener('click', function () {
    var dl = deletedList().sort(function (a, b) { return b.delSeq - a.delSeq; });
    if (!dl.length) { toast(tr('rec.nonedel'), 2000); return; }
    var r = dl[0];
    delOps = delOps.filter(function (x) { return x !== r; });
    delRedo = delRedo.filter(function (x) { return x !== r; });
    doUndelete(r); updateDelbar(); liveStatus('rec.restored');
  });
  $('b-pause').addEventListener('click', function () {
    if (!R.wet) return;
    try {
      if (!R.paused) { R.wet.rec.pause(); if (R.dry) R.dry.rec.pause(); R.paused = true; R.pt = Date.now(); }
      else { R.wet.rec.resume(); if (R.dry) R.dry.rec.resume(); R.pms += Date.now() - R.pt; R.paused = false; }
    } catch (e) { return; }
    liveStatus(R.paused ? 'rec.paused' : R.kind === 'direct' ? 'rec.running.direct' : 'rec.running', { t: clock(elapsed()) });
    updateButtons();
  });

  function showResult() {
    var au = $('rec-audio');
    abReset();
    if (!last) {
      $('result').hidden = true; $('fx').hidden = true;
      try { au.pause(); } catch (e) { /* ignore */ }
      if (au.dataset.url) { URL.revokeObjectURL(au.dataset.url); delete au.dataset.url; }
      au.removeAttribute('src');
      return;
    }
    $('result').hidden = false;
    $('rec-name').textContent = last.name;
    $('exp-fmt').value = expFmt();
    if (au.dataset.url) URL.revokeObjectURL(au.dataset.url);
    var url = URL.createObjectURL(last.blob); au.dataset.url = url; au.src = url;
    $('b-rec-ab').hidden = !last.dry;
    $('fx').hidden = !last.dry;
    $('fx-audio').hidden = true; $('fx-audio').removeAttribute('src'); $('b-fx-share').hidden = true; $('b-fx-ab').hidden = true;
  }

  /* ---------- Pehle / Baad (saved recording): ek tap se original <-> effect, wahi position ---------- */
  var abRec = 'after', abFx = 'after', abFile = 'after', dryUrlStr = null;
  function dryUrl() {
    if (dryUrlStr) return dryUrlStr;
    if (!last || !last.dry) return null;
    try {
      dryUrlStr = URL.createObjectURL(new Blob([W.audioBufferToWav(last.dry)], { type: 'audio/wav' }));
    } catch (e) { dryUrlStr = null; }
    return dryUrlStr;
  }
  function abReset() {
    if (dryUrlStr) { URL.revokeObjectURL(dryUrlStr); dryUrlStr = null; }
    abRec = 'after'; abFx = 'after'; markAB();
  }
  function markAB() {
    [['b-rec-ab', abRec], ['b-fx-ab', abFx], ['b-file-ab', abFile]].forEach(function (x) {
      var b = $(x[0]), before = x[1] === 'before';
      b.classList.toggle('sel', before); b.setAttribute('aria-pressed', before);
      b.querySelector('.tstate').textContent = tr(before ? 'ab.before' : 'ab.after');
    });
  }
  // audio element ka source badlo, position aur play/pause wahi rakho
  function swapSrc(au, url) {
    var t = au.currentTime, playing = !au.paused && !au.ended;
    au.addEventListener('loadedmetadata', function () {
      try { if (isFinite(t) && t > 0) au.currentTime = Math.min(t, (au.duration || t)); } catch (e) { /* ignore */ }
      if (playing) { try { var p = au.play(); if (p && p.catch) p.catch(function () { /* ignore */ }); } catch (e) { /* ignore */ } }
    }, { once: true });
    au.src = url;
  }
  function abToggle(auId, which) {
    if (!last || !last.dry) return;
    var au = $(auId), cur = which === 'rec' ? abRec : abFx, to = cur === 'after' ? 'before' : 'after';
    var url = to === 'before' ? dryUrl() : au.dataset.url;
    if (!url) { toast(tr('ab.fail'), 3000); return; }
    if (which === 'rec') abRec = to; else abFx = to;
    swapSrc(au, url); markAB();
    toast(tr(to === 'before' ? 'ab.before.on' : 'ab.after.on'), 1500);
  }
  $('b-rec-ab').addEventListener('click', function () { abToggle('rec-audio', 'rec'); });
  $('b-fx-ab').addEventListener('click', function () { abToggle('fx-audio', 'fx'); });

  /* ---------- recording ka naam ---------- */
  $('b-rec-rename').addEventListener('click', async function () {
    if (!last) return;
    var r = last;
    var nn = cleanName(await askText(tr('rec.nameprompt'), r.name, tr('dlg.keep')));
    if (!nn) return;
    r.name = nn; fxCache = null;
    if (last === r) $('rec-name').textContent = nn;
    toast(tr('rec.renamed'), 2000);
  });

  async function stopSources() {
    if (R.wet) await finishRecording();
    if (A.native) await nativeStop();
    if (A.fileSrc) { try { A.fileSrc.onended = null; A.fileSrc.stop(); } catch (e) { /* ignore */ } try { A.fileSrc.disconnect(); } catch (e) { /* ignore */ } A.fileSrc = null; }
    if (A.micSrc) { try { A.micSrc.disconnect(); } catch (e) { /* ignore */ } A.micSrc = null; }
    if (A.stream) { A.stream.getTracks().forEach(function (t) { t.stop(); }); A.stream = null; }
    A.dryDest = null;
    if (A.mode === 'live') { stopPoll(); hideChips(); }
    A.mode = null;
    meterReset();
    updateButtons();
  }

  function mErr(e) {
    var n = e && e.name;
    liveStatus(n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError' ? 'mic.denied' :
      n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError' ? 'mic.none' :
      n === 'NotReadableError' || n === 'AbortError' ? 'mic.busy' : 'mic.fail');
  }
  async function startMic(kind) {
    await stopSources();
    if (!(PW.gate() && LK.gate())) { updateButtons(); return false; }   // trial khatam: mic start nahi, paywall dikhao
    ensureAudio();
    var stream;
    try { stream = await getMic(); }
    catch (e) {
      if (micId && e && e.name === 'OverconstrainedError') { micId = ''; store.set('dd.mic', ''); try { stream = await getMic(); } catch (e2) { toast(micError(e2), 5000); mErr(e2); return false; } }
      else { toast(micError(e), 5000); mErr(e); return false; }
    }
    A.stream = stream;
    A.micSrc = A.ctx.createMediaStreamSource(stream);
    A.dryDest = A.ctx.createMediaStreamDestination();
    A.micSrc.connect(A.chain.input);
    A.micSrc.connect(A.dryDest);
    A.micSrc.connect(A.anIn);
    abApply('after', true);
    A.chain.setProtect(true); applyAudio(true);
    setMonitor(kind === 'live' ? 1 : 0);
    A.mode = kind;
    ensureOn();
    updateButtons();
    return true;
  }


  /* ---------- level meter (IN / OUT) + clip chetavni ---------- */
  var CLIP_AT = 0.9, CLIP_HOLD = 1500, REL_TAU = 0.3;
  var MT = { i: 0, o: 0, ci: 0, co: 0, raf: 0, t: 0, nIn: 0, nOut: 0, nHas: false, force: null, warned: false, buf: null, pi: -1, po: -1, cip: false, cop: false, idle: null, note: null };
  function pctOf(p) { if (p <= 0.001) return 0; var d = 20 * Math.log10(p); return Math.max(0, Math.min(1, (d + 60) / 60)); }
  function peakOf(an) {
    if (!MT.buf || MT.buf.length !== an.fftSize) MT.buf = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(MT.buf);
    var m = 0, b = MT.buf;
    for (var k = 0; k < b.length; k++) { var v = b[k] < 0 ? -b[k] : b[k]; if (v > m) m = v; }
    return m;
  }
  function meterReset() {
    MT.i = MT.o = 0; MT.ci = MT.co = 0; MT.nIn = MT.nOut = 0; MT.warned = false;
    meterPaint(Date.now());
  }
  function meterPaint(now) {
    var pi = pctOf(MT.i), po = pctOf(MT.o), idle = A.mode === null && !MT.force;
    var ci = now < MT.ci, co = now < MT.co;
    if (Math.abs(pi - MT.pi) > 0.004) { MT.pi = pi; $('m-in').querySelector('.mbar i').style.clipPath = 'inset(0 ' + ((1 - pi) * 100).toFixed(1) + '% 0 0)'; }
    if (Math.abs(po - MT.po) > 0.004) { MT.po = po; $('m-out').querySelector('.mbar i').style.clipPath = 'inset(0 ' + ((1 - po) * 100).toFixed(1) + '% 0 0)'; }
    if (ci !== MT.cip) { MT.cip = ci; $('m-in').querySelector('.mclip').classList.toggle('on', ci); }
    if (co !== MT.cop) { MT.cop = co; $('m-out').querySelector('.mclip').classList.toggle('on', co); }
    var inNA = idle || (A.native && !MT.nHas);
    if (idle !== MT.idle || inNA !== MT.inNA) { MT.idle = idle; MT.inNA = inNA; $('m-in').classList.toggle('idle', inNA); $('m-out').classList.toggle('idle', idle); }
    var note = ci || co;
    if (note !== MT.note) { MT.note = note; $('clip-note').hidden = !note; }
  }
  function meterFrame(ts) {
    MT.raf = requestAnimationFrame(meterFrame);
    if (document.hidden) return;
    var dt = MT.t ? Math.min(0.1, (ts - MT.t) / 1000) : 0.016; MT.t = ts;
    var pi = 0, po = 0, now = Date.now();
    if (MT.force) { pi = MT.force[0]; po = MT.force[1]; }
    else if (A.mode !== null) {
      if (A.native) { pi = MT.nIn; po = MT.nOut; MT.nIn = 0; MT.nOut = 0; }
      else if (A.ctx && A.anOut) { po = peakOf(A.anOut); pi = A.mode === 'direct' || A.mode === 'live' || A.mode === 'file' ? peakOf(A.anIn) : 0; }
    }
    var rel = Math.exp(-dt / REL_TAU);
    MT.i = Math.max(pi, MT.i * rel); MT.o = Math.max(po, MT.o * rel);   // jhat se upar, dheere se neeche
    if (pi >= CLIP_AT) MT.ci = now + CLIP_HOLD;
    if (po >= CLIP_AT) MT.co = now + CLIP_HOLD;
    if ((now < MT.ci || now < MT.co) && !MT.warned && !MT.force) { MT.warned = true; toast(tr('meter.clip'), 4500); }
    meterPaint(now);
  }
  if (window.requestAnimationFrame) MT.raf = requestAnimationFrame(meterFrame);

  /* ---------- naya live engine (native) + status ---------- */
  var audioPref = store.get('dd.audio', 'auto');
  if (['auto', 'low', 'compat'].indexOf(audioPref) < 0) audioPref = 'auto';
  var capsInfo = null, poll = null, pollT0 = 0, lastEvSeen = 0, fbUntil = 0, routeNow = null, nativeInfo = null, goneSince = 0;
  /* live sirf headphones / earphones / Bluetooth par chalega (phone ka speaker / mic nahi) */
  function headsetOn() { return !!(routeNow && (routeNow.wired || routeNow.usb || routeNow.bluetooth || routeNow.other)); }
  /* v2.9.1: a refusal with no headset is written to the on-device Problem report (with the device types Android sees) */
  function noheadLog() {
    try { var p = DDL && DDL.nohead && DDL.nohead(); if (p && p.catch) p.catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
  }
  async function headsetNow() {
    if (!DDL) return true;
    try { var d = await DDL.devices(); if (d && d.route) showRoute(d.route); } catch (e) { /* ignore */ }
    return headsetOn();
  }

  /* ---------- live engine ke mic / speaker (phone, Bluetooth, USB, wire) ---------- */
  var nIn = parseInt(store.get('dd.nin', 0), 10) || 0, nOut = parseInt(store.get('dd.nout', 0), 10) || 0;
  function devLabel(d) {
    var k = tr('dn.kind.' + (d.kind || 'other'));
    return d.name ? k + ' - ' + d.name : k;
  }
  function fillOne(sel, list, cur, autoKey) {
    sel.textContent = '';
    var a = document.createElement('option'); a.value = '0'; a.textContent = tr(autoKey); sel.appendChild(a);
    list.forEach(function (d) {
      var o = document.createElement('option'); o.value = String(d.id); o.textContent = devLabel(d); sel.appendChild(o);
    });
    sel.value = String(cur);
    if (sel.value !== String(cur)) sel.value = '0';
  }
  function fillNative(devs) {
    if (!devs) return;
    fillOne($('sel-nmic'), devs.inputs || [], nIn, 'dn.auto');
    fillOne($('sel-nspk'), devs.outputs || [], nOut, 'dn.autospk');
    setSt($('dev-note3'), 'dn.found', { i: (devs.inputs || []).length, o: (devs.outputs || []).length });
  }
  async function loadNative() {
    var box = $('nat-dev');
    var caps = await loadCaps();
    if (!caps || !caps.native || !DDL) { box.hidden = true; return; }
    box.hidden = false;
    try { fillNative(await DDL.devices()); } catch (e) { box.hidden = true; }
  }
  function micMessages(res, devs, inId) {
    var n2 = $('dev-note2'), msg = null;
    var inList = (devs && devs.inputs) || [];
    var chosen = inList.filter(function (d) { return d.id === inId; })[0];
    if (res && res.fellBack) toast(tr('dn.fell'), 6000);
    if (res && res.phoneMicWired && !(res && res.btMic)) msg = 'dn.wiredphone';
    else if (res && res.btMic) msg = 'dn.bt';
    else if (chosen && chosen.kind === 'bluetooth') msg = 'dn.btfail';
    if (msg) { setSt(n2, msg); n2.hidden = false; toast(tr(msg), 7000); }
    else {
      n2.hidden = true;
      var other = !inId && inList.filter(function (d) { return d.kind === 'bluetooth' || d.kind === 'usb'; })[0];
      if (other) toast(tr('dn.tip', { k: tr('dn.kind.' + other.kind) }), 7000);
    }
  }
  $('sel-nmic').addEventListener('change', function (e) {
    nIn = parseInt(e.target.value, 10) || 0; store.set('dd.nin', nIn);
    if (A.native) { nativeStop().then(function () { return startLive(); }); }
  });
  $('sel-nspk').addEventListener('change', function (e) {
    nOut = parseInt(e.target.value, 10) || 0; store.set('dd.nout', nOut);
    if (A.native) { nativeStop().then(function () { return startLive(); }); }
  });

  function loadCaps() {
    if (!DDL) return Promise.resolve(null);
    if (capsInfo) return Promise.resolve(capsInfo);
    return DDL.caps().then(function (c) { capsInfo = c || {}; showCaps(); return capsInfo; }).catch(function () { return null; });
  }
  function showCaps() {
    var el = $('cap-note');
    if (!capsInfo || !DDL) { el.hidden = true; return; }
    el.hidden = false;
    setSt(el, capsInfo.pro ? 'live.cap.pro' : capsInfo.lowLatency ? 'live.cap.low' : 'live.cap.none');
  }
  function showRoute(r) {
    routeNow = r || routeNow;
    $('bt-note').hidden = !(routeNow && routeNow.bluetooth);
  }
  function engineChip(native) {
    var el = $('chip-eng'); el.hidden = false; setSt(el, native ? 'live.eng.native' : 'live.eng.web');
  }
  function latChip(ms, est) {
    var el = $('chip-lat'); el.hidden = false;
    if (ms == null || ms < 0) { delete el.dataset.sk; el.textContent = tr('live.lat', { ms: '--' }); return; }
    setSt(el, est ? 'live.lat.web' : 'live.lat', { ms: Math.round(ms) });
  }
  function fbChip(active) {
    var el = $('chip-fbk'), now = Date.now();
    if (active) fbUntil = now + 2500;
    var on = now < fbUntil;
    el.hidden = false; el.classList.toggle('hit', on);
    var k = on ? 'live.fbk' : 'live.fbk.ok';
    if (el.dataset.sk !== k) setSt(el, k);
  }
  function hideChips() {
    ['chip-lat', 'chip-eng', 'chip-fbk', 'bt-note'].forEach(function (id) { $(id).hidden = true; });
    $('chip-fbk').classList.remove('hit'); fbUntil = 0;
  }
  function webLatencyMs() {
    if (!A.ctx) return -1;
    var b = (A.ctx.baseLatency || 0) + (A.ctx.outputLatency || 0);
    return b > 0 ? b * 1000 + 30 : -1;   // + mic ka andaza
  }
  function startPoll() {
    stopPoll();
    pollT0 = Date.now(); lastEvSeen = Date.now();
    engineChip(!!A.native);
    if (!A.native) { latChip(webLatencyMs(), true); fbChip(false); }
    poll = setInterval(pollOnce, A.native ? 120 : 250); pollOnce();
  }
  function stopPoll() { if (poll) { clearInterval(poll); poll = null; } }
  var polling = false;
  function pollOnce() {
    if (A.mode !== 'live') { stopPoll(); return; }
    if (!A.native) {
      latChip(webLatencyMs(), true); fbChip(false);
      if (DDL && !polling) { polling = true; DDL.status().then(function (s) { if (s) showRoute(s.route); }).catch(function () { /* ignore */ }).then(function () { polling = false; }); }
      return;
    }
    if (polling) return;
    polling = true;
    DDL.status().then(function (s) {
      polling = false;
      if (!s || !A.native || A.mode !== 'live') return;
      showRoute(s.route);
      if (s.inPeak != null) { MT.nHas = true; MT.nIn = Math.max(MT.nIn, +s.inPeak || 0); MT.nOut = Math.max(MT.nOut, +s.outPeak || 0); }
      else { MT.nHas = false; MT.nOut = Math.max(MT.nOut, +s.peak || 0); }   // purana engine: sirf OUT
      latChip(s.latencyMs, false);
      fbChip(!!s.feedback);
      if (s.evAt && s.evAt > lastEvSeen) {
        lastEvSeen = s.evAt;
        if (s.ev === 'focus' && s.reason === 'paused') toast(tr('live.paused'), 5000);
        else if (s.ev === 'focus' && s.reason === 'resumed') toast(tr('live.resumed'), 3000);
        else if (s.ev === 'route' && s.reason === 'mic-fallback') toast(tr('live.micfb'), 7000);
        else if (s.ev === 'route') toast(tr('live.route'), 3500);
        else if (s.ev === 'stopped') { nativeEnded(s.reason); return; }
      }
      // engine chhota sa restart bhi kar sakta hai: thodi der ruk kar hi maane ki band ho gaya
      if (!s.running && !s.paused && Date.now() - pollT0 > 2000) {
        goneSince = goneSince || Date.now();
        if (Date.now() - goneSince > 2500) nativeEnded('gone');
      } else goneSince = 0;
    }).catch(function () { polling = false; });
  }
  // engine bahar se band hua (doosri app / notification ka Roko / kuch aur)
  function nativeEnded(reason) {
    if (!A.native) return;
    A.native = false; A.mode = null; stopPoll(); hideChips();
    if (R.wet) { finishRecording0().then(releaseRecMic); } else releaseRecMic();
    updateButtons();
    if (reason === 'notification') liveStatus('live.stopped');
    else if (reason === 'nohead') { liveStatus('live.needhead'); toast(tr('live.needhead'), 6000); }
    else { liveStatus('live.stopped'); toast(tr('live.lost'), 6000); }
  }
  async function nativeStart() {
    var caps = await loadCaps();
    if (!caps || !caps.native) {
      if (audioPref === 'low') toast(tr('aud.nonative'), 4500);
      return false;
    }
    ensureOnQuiet();
    var res, devs = null, inId = nIn, outId = nOut;
    try { devs = await DDL.devices(); } catch (e) { devs = null; }
    if (devs && devs.route) showRoute(devs.route);
    if (!headsetOn()) { noheadLog(); return 'nohead'; }
    if (devs) {
      fillNative(devs);
      var okIn = !inId || (devs.inputs || []).some(function (d) { return d.id === inId; });
      var okOut = !outId || (devs.outputs || []).some(function (d) { return d.id === outId; });
      if (!okIn || !okOut) {
        if (!okIn) { inId = 0; nIn = 0; store.set('dd.nin', 0); }
        if (!okOut) { outId = 0; nOut = 0; store.set('dd.nout', 0); }
        fillNative(devs);
        toast(tr('dn.gone'), 5000);
      }
    } else { inId = 0; outId = 0; }
    try {
      res = await DDL.start({
        mode: audioPref === 'low' ? 1 : 0, params: nativeParams(), inputId: inId, outputId: outId,
        texts: { title: tr('live.notif.title'), text: tr('live.notif.text'), stop: tr('live.notif.stop') }
      });
    } catch (e) {
      var m = String((e && (e.code || e.message)) || '');
      if (m.indexOf('nohead') >= 0) return 'nohead';
      return m.indexOf('perm') >= 0 ? 'perm' : false;
    }
    A.native = true; A.mode = 'live'; nativeInfo = res || null;
    if (A.ctx) { try { A.ctx.suspend(); } catch (e) { /* ignore */ } }
    showRoute(res && res.route);
    maybeSpeakerHint(res && res.route);
    micMessages(res, devs, inId);
    startPoll();
    updateButtons();
    return true;
  }
  async function nativeStop() {
    var was = A.native;
    A.native = false; stopPoll(); hideChips();
    if (nPend) { clearTimeout(nPend); nPend = null; }
    if (was && DDL) { try { await DDL.stop(); } catch (e) { /* ignore */ } }
    if (A.ctx && A.ctx.state === 'suspended') { try { A.ctx.resume(); } catch (e) { /* ignore */ } }
    A.mode = null;
  }
  function ensureOnQuiet() { if (!state.on) { setOn(true); toast(tr('st.pedalon'), 1400); } }
  function maybeSpeakerHint(r) {
    r = r || routeNow;
    if (!r || !r.speaker || r.wired || r.usb || r.bluetooth || r.other) return;
    if (store.get('dd.spkhint', false)) return;
    store.set('dd.spkhint', true);
    setTimeout(function () { toast(tr('live.spkhint'), 8000); }, 1500);
  }

  /* ---------- Audio settings (Auto / Low-latency / Compatible) ---------- */
  function markAud() {
    var bs = document.querySelectorAll('[data-aud]');
    for (var i = 0; i < bs.length; i++) { var on = bs[i].dataset.aud === audioPref; bs[i].classList.toggle('sel', on); bs[i].setAttribute('aria-pressed', on); }
  }
  document.querySelectorAll('[data-aud]').forEach(function (b) {
    b.addEventListener('click', async function () {
      var v = b.dataset.aud;
      if (v === audioPref) return;
      audioPref = v; store.set('dd.audio', v); markAud();
      toast(tr('aud.set', { m: tr('aud.' + v) }), 2500);
      if (A.mode === 'live') { await startLive(); }
    });
  });
  markAud();
  if (DDL) loadCaps();
  // Problem report: phone par hi likha hua, kuch bhejta nahi. Button sirf text copy karta hai.
  $('b-report').addEventListener('click', async function () {
    var txt = '';
    try { if (DDL) { var rr = await DDL.report(); txt = (rr && rr.text) || ''; } } catch (e) { txt = ''; }
    if (!txt) { toast(tr('pr.empty'), 4000); return; }
    var done = false;
    try { if (navigator.clipboard) { await navigator.clipboard.writeText(txt); done = true; } } catch (e) { done = false; }
    if (!done) {
      try {
        var ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta);
        ta.select(); done = document.execCommand('copy'); document.body.removeChild(ta);
      } catch (e) { done = false; }
    }
    toast(tr(done ? 'pr.copied' : 'pr.fail'), 4000);
  });

  var liveBusy = false;
  async function startLive() {
    if (liveBusy) return;
    liveBusy = true;
    try {
      await stopSources();
      if (!(PW.gate() && LK.gate())) { updateButtons(); return; }       // trial khatam: engine start nahi
      if (!(await headsetNow())) { noheadLog(); toast(tr('live.needhead'), 6000); liveStatus('live.needhead'); updateButtons(); return; }
      var tryNative = !!DDL && audioPref !== 'compat';
      if (tryNative) {
        var r = await nativeStart();
        if (r === true) { liveStatus('live.running'); return; }
        if (r === 'perm') { toast(tr('mic.denied'), 6000); liveStatus('mic.denied'); return; }
        if (r === 'nohead') { toast(tr('live.needhead'), 6000); liveStatus('live.needhead'); return; }
        toast(tr(audioPref === 'low' ? 'live.engfail' : 'live.fallback'), 5000);
      }
      if (!headsetOn() && DDL) { noheadLog(); toast(tr('live.needhead'), 6000); liveStatus('live.needhead'); return; }
      if (await startMic('live')) { liveStatus('live.running'); startPoll(); }
    } finally { liveBusy = false; updateButtons(); }
  }
  $('b-rec-main').addEventListener('click', function () {
    // pedal ka RECORD: live ya file chal raha ho / record ho raha ho to seedha Record; warna Live sheet kholo
    if (R.wet || A.mode === 'live' || A.mode === 'file') { $('b-rec').click(); return; }
    openSheet('live'); toast(tr('rec.needlive'), 4000);
  });
  function setLangCode() { var e = $('lang-code'); if (e) e.textContent = String(I.get()).toUpperCase(); render2(); }
  $('b-live').addEventListener('click', async function () {
    if (A.mode === 'live') { await stopSources(); liveStatus('live.stopped'); return; }
    await startLive();
  });
  $('b-rec').addEventListener('click', async function () {
    if (R.wet && R.kind === 'live') { await finishRecording(); return; }
    if (!(PW.gate() && LK.gate())) return;
    if (A.mode === 'live' && A.native) {
      // native engine me Record: mic alag se web me bhi kholte hain (sirf record ke liye, awaaz nahi sunayi deti)
      ensureAudio();
      var st;
      try { st = await getMic(); } catch (e) { toast(tr('live.recfail'), 5000); return; }
      A.stream = st;
      A.micSrc = A.ctx.createMediaStreamSource(st);
      A.dryDest = A.ctx.createMediaStreamDestination();
      A.micSrc.connect(A.chain.input); A.micSrc.connect(A.dryDest);
      abApply('after', true);
      A.chain.setProtect(true); applyAudio(true);
      setMonitor(0);
      startRecording('live');
      toast(tr('live.recnative'), 4000);
      return;
    }
    if (A.mode === 'live' || A.mode === 'file') { startRecording('live'); return; }
    toast(tr('rec.needlive'), 4500);
  });
  function releaseRecMic() {
    if (A.micSrc) { try { A.micSrc.disconnect(); } catch (e) { /* ignore */ } A.micSrc = null; }
    if (A.stream) { A.stream.getTracks().forEach(function (t) { t.stop(); }); A.stream = null; }
    A.dryDest = null;
    if (A.ctx && A.mode === 'live' && A.native) { try { A.ctx.suspend(); } catch (e) { /* ignore */ } }
  }

  async function saveRec(rec, u8, name, mime, statusEl) {
    try {
      var r = await N.saveFile(u8, name, mime, 'music');
      toast(tr('save.ok', { path: r.path }), 5000);
      if (statusEl) setSt(statusEl, 'save.status', { path: r.path });
      return r;
    } catch (e) {
      toast(tr('save.fail'), 5000);
      return null;
    }
  }

  $('b-rec-save').addEventListener('click', async function () {
    if (!last) return;
    var r = last;
    // save se pehle naam poochho (pehle se bhara hua, chaaho to badlo)
    var nn = cleanName(await askText(tr('rec.nameprompt'), r.name, tr('dlg.save')));
    if (!nn) return;
    if (r.name !== nn) { r.name = nn; fxCache = null; if (last === r) $('rec-name').textContent = nn; }
    saveRec(r, r.u8, fileSafe(r.name) + '.' + r.ext, r.mime, $('live-status'));
  });
  $('exp-fmt').addEventListener('change', async function () {
    var old = last && last.fmt, nv = this.value;
    store.set('exp.fmt', nv);
    if (!last || !last.ab) return;
    var r = last;
    try { setRecBytes(r, await encodeExport(abChannels(r.ab), r.ab.sampleRate, nv)); }
    catch (e) { store.set('exp.fmt', old || 'mp3-320'); this.value = old || 'mp3-320'; toast(tr('mp3.toolong'), 6000); return; }
    if (last === r) showResult();
  });
  $('b-rec-share').addEventListener('click', function () {
    if (!last) return;
    shareAudio(last.u8, fileSafe(last.name) + '.' + last.ext, last.mime);
  });
  async function shareAudio(u8, name, mime) {
    try {
      var ok = await N.shareFile(u8, name, mime, name);
      if (!ok) toast(tr('share.unsupported'), 4500);
    } catch (e) {
      if (!(e && /cancel|abort/i.test(String(e.message || e)))) toast(tr('share.fail'), 3500);
    }
  }

  /* ---------- Effect lagake Save (offline render) ---------- */
  var fxCache = null;
  function fxKey() { return last.id + '|' + [state.elevel, state.fback, state.dtime, state.mode, state.elevel2, state.fback2, state.dtime2, state.mode2, state.dual ? 1 : 0, eqScope.live ? state.eq.join(':') : 'x', state.outDb].concat(FX_FLAGS.map(function (k) { return state[k] ? 1 : 0; }), FX_NUMS.map(function (k) { return state[k]; })).join(','); }
  async function renderFx() {
    if (!last || !last.dry) return null;
    var key = fxKey();
    if (fxCache && fxCache.key === key) return fxCache;
    var r = await E.renderOffline(window.OfflineAudioContext || window.webkitOfflineAudioContext, last.dry, audioState('live'));
    var wavU8 = W.encodeWav(r.channels, r.sampleRate);     // sirf sunne (preview) ke liye
    fxCache = { key: key, r: r, mp3: null, blob: new Blob([wavU8], { type: 'audio/wav' }), clipped: r.gain < 1 };
    return fxCache;
  }
  /* save / share ke liye chosen format (ek baar banta hai, format badle to dobara) */
  async function fxExp(c) {
    var fmt = expFmt();
    if (c.ex && c.fmt === fmt) return c.ex;
    c.ex = await encodeExport(c.r.channels, c.r.sampleRate, fmt); c.fmt = fmt; return c.ex;
  }
  function mp3Err(e, el) {
    if (e && e.message === 'too-long') { if (el) setSt(el, 'mp3.toolong'); else toast(tr('mp3.toolong'), 6000); }
    else toast(tr('save.fail'), 5000);
  }
  var fxBusy = false;
  async function fxRun(save) {
    if (fxBusy) return;
    if (!last || !last.dry) { toast(tr('fx.needrec'), 3000); return; }
    fxBusy = true; $('b-fx-prev').disabled = true; $('b-fx-save').disabled = true;
    liveStatus('fx.working');
    try {
      var c = await renderFx();
      var au = $('fx-audio');
      if (au.dataset.url) URL.revokeObjectURL(au.dataset.url);
      au.dataset.url = URL.createObjectURL(c.blob); au.src = au.dataset.url; au.hidden = false;
      $('b-fx-share').hidden = false;
      abFx = 'after'; $('b-fx-ab').hidden = false; markAB();
      if (save) { var ex = await fxExp(c); await saveRec(last, ex.u8, fileSafe(last.name) + '-effect.' + ex.ext, ex.mime, $('live-status')); }
      else { liveStatus('fx.ready'); try { au.currentTime = 0; au.play(); } catch (e) { /* ignore */ } }
    } catch (e) { if (e && e.message === 'too-long') liveStatus('mp3.toolong'); else liveStatus('fx.fail'); }
    fxBusy = false; $('b-fx-prev').disabled = false; $('b-fx-save').disabled = false;
  }
  $('b-fx-prev').addEventListener('click', function () { fxRun(false); });
  $('b-fx-save').addEventListener('click', function () { fxRun(true); });
  $('b-fx-share').addEventListener('click', async function () {
    try { var c = await renderFx(); if (c) { var ex = await fxExp(c); shareAudio(ex.u8, fileSafe(last.name) + '-effect.' + ex.ext, ex.mime); } }
    catch (e) { mp3Err(e); }
  });

  /* ---------- File echo ---------- */
  var fileBuf = null, fileName = '', fileBusy = false, fileOut = null;
  $('b-pick').addEventListener('click', function () { $('file-in').click(); });
  $('file-in').addEventListener('change', async function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    setSt($('file-status'), MD.isVideo(f) ? 'file.video' : 'file.opening');
    try {
      await stopSources();
      ensureAudio();
      var buf = await MD.open(f, A.ctx, { native: N.media || null, onStage: function () { setSt($('file-status'), 'file.video'); } });
      fileBuf = buf; fileName = f.name.replace(/\.[^.]+$/, '') || 'audio'; fileOut = null;
      abFile = 'after'; markAB();
      delete $('file-name').dataset.sk; $('file-name').textContent = f.name + '  (' + clock(buf.duration * 1000) + ')';
      setSt($('file-status'), buf.duration > 600 ? 'file.long' : 'file.ready');
      $('b-file-share').hidden = true;
    } catch (err) {
      fileBuf = null;
      setSt($('file-name'), 'file.none');
      var ec = err && err.code;
      setSt($('file-status'), ec === 'noaudio' ? 'file.noaudio' : ec === 'toolong' ? 'file.vtoolong' : ec === 'big' ? 'file.big' : 'file.bad');
    }
    e.target.value = '';
    updateButtons();
  });
  /* Repeat / Loop: ON ho to recording khatam hote hi seedha dobara (bina gap), effect live */
  var repeatOn = store.get('dd.repeat', false) === true;
  function markRep() {
    var b = $('b-repeat'); b.classList.toggle('sel', repeatOn); b.setAttribute('aria-pressed', repeatOn);
    $('rep-state').textContent = tr(repeatOn ? 'rep.on' : 'rep.off');
  }
  $('b-repeat').addEventListener('click', function () {
    repeatOn = !repeatOn; store.set('dd.repeat', repeatOn); markRep();
    if (A.fileSrc) { try { A.fileSrc.loop = repeatOn; } catch (e) { /* ignore */ } }
    toast(tr(repeatOn ? 'rep.set.on' : 'rep.set.off'), 1800);
  });
  markRep();
  $('b-file-ab').addEventListener('click', function () {
    if (!fileBuf) return;
    abFile = abFile === 'after' ? 'before' : 'after';
    if (A.mode === 'file') abApply(abFile, false);     // chalte hue, wahi position par
    markAB();
    toast(tr(abFile === 'before' ? 'ab.before.on' : 'ab.after.on'), 1500);
  });
  $('b-play').addEventListener('click', async function () {
    if (A.mode === 'file') { await stopSources(); setSt($('file-status'), 'file.stopped'); return; }
    if (!fileBuf) return;
    await stopSources();
    if (!(PW.gate() && LK.gate())) { updateButtons(); return; }
    ensureAudio();
    var src = A.ctx.createBufferSource();
    src.buffer = fileBuf; src.loop = repeatOn; src.connect(A.chain.input); src.connect(A.by); src.connect(A.anIn);
    abApply(abFile, true);
    A.chain.setProtect(false); applyAudio(true);     // File Echo: saaf, saved file jaisa
    setMonitor(1);
    src.onended = function () { if (A.fileSrc === src) { A.fileSrc = null; A.mode = null; updateButtons(); setSt($('file-status'), 'file.finished'); } };
    A.fileSrc = src; A.mode = 'file';
    ensureOn();
    src.start();
    setSt($('file-status'), 'file.playing');
    updateButtons();
  });
  $('b-file-save').addEventListener('click', async function () {
    if (!fileBuf || fileBusy) return;
    fileBusy = true; updateButtons();
    setSt($('file-status'), 'file.rendering');
    try {
      var r = await E.renderOffline(window.OfflineAudioContext || window.webkitOfflineAudioContext, fileBuf, audioState('file'));
      var ex = await encodeExport(r.channels, r.sampleRate, expFmt()), u8 = ex.u8;
      var name = fileName + '-echo-' + stamp() + '.' + ex.ext;
      var res = await saveRec(null, u8, name, ex.mime, $('file-status'));
      if (res) { fileOut = { u8: u8, name: name, mime: ex.mime }; $('b-file-share').hidden = false; }
      else setSt($('file-status'), 'file.savefail');
    } catch (e) { setSt($('file-status'), e && e.message === 'too-long' ? 'mp3.toolong' : 'file.renderfail'); }
    fileBusy = false; updateButtons();
  });
  $('b-file-share').addEventListener('click', function () { if (fileOut) shareAudio(fileOut.u8, fileOut.name, fileOut.mime); });

  /* ---------- Mic / Speaker setting ---------- */
  function fillSel(sel, list, cur, dkey, nkey) {
    sel.innerHTML = '';
    var o = document.createElement('option'); o.value = ''; o.textContent = tr(dkey); o.dataset.dk = dkey; sel.appendChild(o);
    list.forEach(function (d, i) {
      var op = document.createElement('option'); op.value = d.deviceId; op.textContent = d.label || tr(nkey, { n: i + 1 }); sel.appendChild(op);
    });
    sel.value = cur && list.some(function (d) { return d.deviceId === cur; }) ? cur : '';
  }
  var canSink = !!(window.AudioContext && AudioContext.prototype.setSinkId);
  function mErrNote(note, e) {
    var n = e && e.name;
    setSt(note, n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError' ? 'mic.denied' :
      n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError' ? 'mic.none' :
      n === 'NotReadableError' || n === 'AbortError' ? 'mic.busy' : 'mic.fail');
  }
  async function loadDevices() {
    var note = $('dev-note');
    try { var s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(function (t) { t.stop(); }); }
    catch (e) { mErrNote(note, e); toast(micError(e), 5000); return; }
    try {
      var all = await navigator.mediaDevices.enumerateDevices();
      var ins = all.filter(function (d) { return d.kind === 'audioinput'; });
      var outs = all.filter(function (d) { return d.kind === 'audiooutput'; });
      fillSel($('sel-mic'), ins, micId, 'dev.defmic', 'dev.micN');
      fillSel($('sel-spk'), outs, spkId, 'dev.defspk', 'dev.spkN');
      $('sel-spk').disabled = !canSink;
      if (canSink) setSt(note, 'dev.found.out', { i: ins.length, o: outs.length });
      else setSt(note, 'dev.found.in', { i: ins.length });
    } catch (e) { setSt(note, 'dev.fail'); }
  }
  function applySink() {
    if (A.ctx && canSink && spkId) { try { A.ctx.setSinkId(spkId).catch(function () { /* ignore */ }); } catch (e) { /* ignore */ } }
  }
  $('b-devices').addEventListener('click', function () { loadNative(); loadDevices(); });
  $('devdet').addEventListener('toggle', function () { if ($('devdet').open) loadNative(); });
  $('tut-video').addEventListener('error', function () { $('tut-fail').hidden = false; });
  $('sel-mic').addEventListener('change', async function (e) {
    micId = e.target.value; store.set('dd.mic', micId);
    if (A.mode === 'live') { await startLive(); }
  });
  $('sel-spk').addEventListener('change', function (e) {
    spkId = e.target.value; store.set('dd.spk', spkId);
    if (A.ctx && canSink) { try { A.ctx.setSinkId(spkId || '').catch(function () { toast(tr('spk.fail'), 3000); }); } catch (e2) { /* ignore */ } }
  });

  /* ---------- sheets ---------- */
  // PAGES = neeche ke 5 tab (poora cream page); OVERS = unke upar khulne wali choti sheet (Theme, Effects, Tutorial, Profile)
  var PAGES = ['live', 'file', 'presets', 'eq', 'devices'], OVERS = ['themes', 'tutorial', 'profile'];
  var current = null, over = null, histPushed = false, skipPop = 0;   // skipPop: hamari apni history.back() ka popstate ignore karo
  function syncTabs() {
    document.querySelectorAll('.tb').forEach(function (b) {
      var on = b.dataset.open === current; b.classList.toggle('act', on); b.setAttribute('aria-pressed', on);
    });
  }
  function openSheet(name) {
    var isOver = OVERS.indexOf(name) >= 0;
    if (!isOver && PAGES.indexOf(name) < 0) return;
    if (isOver ? over === name : (current === name && !over)) return;
    if (isOver) {
      if (over === 'tutorial') stopTut();
      over = name;
      OVERS.forEach(function (s) { $('sheet-' + s).classList.toggle('open', s === name); });
      $('backdrop').classList.add('show');
    } else {
      if (over) { if (over === 'tutorial') stopTut(); over = null; OVERS.forEach(function (s) { $('sheet-' + s).classList.remove('open'); }); $('backdrop').classList.remove('show'); }
      current = name;
      PAGES.forEach(function (s) { $('sheet-' + s).classList.toggle('open', s === name); });
    }
    if (!histPushed) { try { history.pushState({ dd: 1 }, ''); histPushed = true; } catch (e) { /* ignore */ } }
    if (name === 'presets') renderPresets();
    if (name === 'themes') buildThemes();
    if (name === 'live') render();
    if (name === 'eq') renderEq();
    if (name === 'tutorial') { $('tut-fail').hidden = true; }
    if (name === 'profile') LK.openProfile();
    syncTabs();
  }
  function stopTut() { var v = $('tut-video'); if (v && v.pause) { try { v.pause(); } catch (e) { /* ignore */ } } }
  function popHist(viaBack) {
    if (viaBack) { histPushed = false; return; }
    if (histPushed && history.state && history.state.dd) {
      histPushed = false; skipPop++;
      try { history.back(); } catch (e) { skipPop--; }
      // popstate kabhi na aaye to skip counter atak nahi jaana chahiye (agli asli back ko nigal jaata tha)
      setTimeout(function () { skipPop = 0; }, 400);
    }
  }
  // sabse upar wali sheet band karo (overlay, nahi to page)
  function closeSheet(viaBack) {
    if (!over && !current) return;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (over) {
      if (over === 'tutorial') stopTut();
      $('sheet-' + over).classList.remove('open'); over = null; $('backdrop').classList.remove('show');
      if (current) { if (viaBack) { try { history.pushState({ dd: 1 }, ''); histPushed = true; } catch (e) { /* ignore */ } } return; }
    } else { $('sheet-' + current).classList.remove('open'); current = null; }
    syncTabs();
    popHist(viaBack);
  }
  function closeAll(viaBack) {
    if (!over && !current) return;
    if (over === 'tutorial') stopTut();
    PAGES.concat(OVERS).forEach(function (s) { $('sheet-' + s).classList.remove('open'); });
    over = null; current = null; $('backdrop').classList.remove('show'); syncTabs();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    popHist(viaBack);
  }
  window.addEventListener('popstate', function () {
    if (skipPop > 0) { skipPop--; return; }
    if (LK.isOpen()) return;
    if (PW.isOpen()) { PW.close(true); return; }
    if (guideOpen) { closeGuide(true); return; }
    if (!$('dlg').hidden) { closeDlg(null); return; }
    if (over || current) { histPushed = false; closeSheet(true); }
  });
  document.addEventListener('click', function (e) {
    var o = e.target.closest && e.target.closest('[data-open]');
    if (o) {
      // tab dobara dabao to pedal par wapas
      if (o.classList.contains('tb') && current === o.dataset.open && !over) { closeSheet(); return; }
      openSheet(o.dataset.open); return;
    }
    if (e.target.closest && e.target.closest('[data-close]')) closeSheet();
  });
  $('backdrop').addEventListener('click', function () { closeSheet(); });

  /* ---------- dialog (naam / confirm) ---------- */
  var dlgRes = null;
  function closeDlg(v) { $('dlg').hidden = true; $('dlg-no').textContent = tr('dlg.cancel'); var r = dlgRes; dlgRes = null; if (r) r(v); }
  function askText(title, initial, okLabel) {
    return new Promise(function (res) {
      dlgRes = res;
      $('dlg-title').textContent = title;
      var i = $('dlg-input'); i.hidden = false; i.value = initial || '';
      $('dlg-ok').textContent = okLabel || tr('dlg.ok');
      $('dlg').hidden = false;
      setTimeout(function () { i.focus(); i.select(); }, 60);
    });
  }
  function askConfirm(title, okLabel, noLabel) {
    return new Promise(function (res) {
      dlgRes = function (v) { res(v !== null); };
      $('dlg-no').textContent = noLabel || tr('dlg.cancel');
      $('dlg-title').textContent = title;
      $('dlg-input').hidden = true;
      $('dlg-ok').textContent = okLabel || tr('dlg.yes');
      $('dlg').hidden = false;
    });
  }
  $('dlg-no').addEventListener('click', function () { closeDlg(null); });
  $('dlg-ok').addEventListener('click', function () { closeDlg($('dlg-input').hidden ? true : $('dlg-input').value.trim() || null); });
  $('dlg-input').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('dlg-ok').click(); });

  /* ---------- presets ---------- */
  var presets = store.get('dd.presets', []);
  if (!Array.isArray(presets)) presets = [];
  function savePresets() { store.set('dd.presets', presets); mark(); }
  /* 14 taiyaar Naat presets (v2.6): sab me Ping-pong ON aur mode 800 ms. Delete / overwrite nahi hote; apply aur "apne naam se save" hota hai. */
  var BUILTIN = [
    ['Sartaba qadam hai tane sultan e zaman phool', 8.3, 3.1, 9.5],
    ['Chamak Tujhse Paate Hai Sab Paane wale', 6.5, 3.5, 6.5],
    ['Wallah Wallah', 6.5, 6.0, 7.0],
    ['Wo sue lalazar phirte hai', 6.5, 5.5, 4.5],
    ['Maslake Ala Hazrat Salamat Rahe', 6.5, 3.5, 7.0],
    ['Unka Mangta Hu', 6.5, 3.5, 9.5],
    ['Al madad peerane peer', 6.0, 4.0, 8.6],
    ['An Nabi Sallu Alaih', 5.0, 4.5, 5.0],
    ['Arsh e haq hai', 6.2, 5.7, 6.5],
    ['Aye chist nagar wale', 6.2, 6.5, 6.6],
    ['Ab to bas ek hi dhoon hai', 5.6, 5.2, 7.1],
    ['Qasida e Meraaj', 6.6, 5.0, 9.0],
    ['Kya batau kya madina hai', 5.0, 5.0, 10.0],
    ['Nemate bant-ta jis samt', 6.0, 5.6, 8.5]
  ].map(function (a, i) {
    return { id: 'builtin' + (i + 1), builtin: true, name: a[0], p: { elevel: a[1], fback: a[2], dtime: a[3], mode: 2, pp: true, hold: false } };
  });
  [
    ['Dual Delay - Naat Hall', { elevel: 6.5, fback: 4.5, dtime: 7.0, mode: 2, elevel2: 4.0, fback2: 3.0, dtime2: 5.0, mode2: 1 }],
    ['Dual Delay - Slap + Lamba', { elevel: 6.0, fback: 4.0, dtime: 9.5, mode: 2, elevel2: 3.5, fback2: 2.0, dtime2: 8.0, mode2: 0 }],
    ['Dual Delay - Wide Echo', { elevel: 6.8, fback: 5.0, dtime: 4.5, mode: 3, elevel2: 4.5, fback2: 3.5, dtime2: 8.0, mode2: 1 }]
  ].forEach(function (a, i) {
    var p = a[1]; p.pp = true; p.hold = false; p.dual = true;
    BUILTIN.push({ id: 'builtin' + (15 + i), builtin: true, name: a[0], p: p });
  });
  function pid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function snap() {
    var o = { elevel: state.elevel, fback: state.fback, dtime: state.dtime, mode: state.mode, hold: state.hold, on: state.on };
    if (state.dual) { o.dual = true; o.elevel2 = state.elevel2; o.fback2 = state.fback2; o.dtime2 = state.dtime2; o.mode2 = state.mode2; }
    FX_FLAGS.concat(FX_NUMS).forEach(function (k) { o[k] = state[k]; });
    return o;
  }
  function summary(p) {
    var m = E.MODES[E.clamp(p.mode, 0, 5)];
    if (p.dual) return tr('dual.title') + '  |  ' + tr('dual.long') + ' ' + modeLabel(E.clamp(p.mode, 0, 5)) + ' ' + (+p.dtime).toFixed(1) + '/' + (+p.fback).toFixed(1) + '/' + (+p.elevel).toFixed(1) +
      '  |  ' + tr('dual.short') + ' ' + modeLabel(E.clamp(p.mode2 || 0, 0, 5)) + ' ' + (+p.dtime2 || 0).toFixed(1) + '/' + (+p.fback2 || 0).toFixed(1) + '/' + (+p.elevel2 || 0).toFixed(1) + fxSummary(p);
    return tr('k.mode') + ' ' + modeLabel(E.clamp(p.mode, 0, 5)) + '  |  ' + tr('k.dtime') + ' ' + (+p.dtime).toFixed(1) + '  |  ' + tr('k.fback') + ' ' + (+p.fback).toFixed(1) + '  |  ' + tr('k.elevel') + ' ' + (+p.elevel).toFixed(1) + (p.hold ? '  |  ' + tr('hold') : '') + fxSummary(p);
  }
  function fxSummary(p) {
    var a = [];
    if (p.pp) a.push(tr('pp.name'));
    if (p.comp) a.push(tr('comp.name'));
    if (p.rvMix > 0) a.push(tr('rv.mix') + ' ' + (+p.rvMix).toFixed(1));
    if (p.nc) a.push(tr('nc.name'));
    return a.length ? '  |  ' + a.join(', ') : '';
  }
  function b64url(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64url(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); }
  function makeCode(p) {
    var q = p.p, o = { n: p.name, e: q.elevel, f: q.fback, d: q.dtime, m: q.mode, h: q.hold ? 1 : 0, o: q.on ? 1 : 0 };
    // naye effects sirf tab jodte hain jab on / badle hue ho (purane code chhote rahein)
    if (q.dual) { o.du = 1; o.e2 = q.elevel2; o.f2 = q.fback2; o.d2 = q.dtime2; o.m2 = q.mode2; }
    if (q.pp) o.pp = 1;
    if (q.comp) { o.c = 1; o.ca = q.compAmt; }
    if (q.rvMix > 0) { o.rm = q.rvMix; o.rs = q.rvSize; }
    if (q.nc) { o.nc = 1; o.nt = q.ncTh; }
    return 'DD1:' + b64url(JSON.stringify(o));
  }
  function parseCode(text) {
    var m = /DD1[:.]([A-Za-z0-9_\-]+)/.exec(text || '');
    if (!m) return null;
    try {
      var o = JSON.parse(unb64url(m[1]));
      var nums = [o.e, o.f, o.d, o.m];
      for (var i = 0; i < nums.length; i++) if (typeof nums[i] !== 'number' || !isFinite(nums[i])) return null;
      var num = function (v) { return typeof v === 'number' && isFinite(v) ? v : undefined; };
      var s = E.sanitize({ elevel: o.e, fback: o.f, dtime: o.d, mode: o.m, hold: !!o.h, on: !!o.o,
        dual: !!o.du, elevel2: num(o.e2), fback2: num(o.f2), dtime2: num(o.d2), mode2: num(o.m2),
        pp: !!o.pp, comp: !!o.c, compAmt: num(o.ca), rvMix: num(o.rm), rvSize: num(o.rs), nc: !!o.nc, ncTh: num(o.nt) });
      return { name: String(o.n || 'Import').slice(0, 40), p: s };
    } catch (e) { return null; }
  }
  function shareText(p) {
    return tr('pre.sharehead', { name: p.name }) + '\n' +
      (p.p.dual ? tr('dual.title') + ' - ' + tr('dual.long') + '\n' : '') + tr('k.mode') + ': ' + modeLabel(p.p.mode) + '\n' + tr('k.dtime') + ': ' + p.p.dtime.toFixed(1) + '\n' + tr('k.fback') + ': ' + p.p.fback.toFixed(1) + '\n' + tr('k.elevel') + ': ' + p.p.elevel.toFixed(1) +
      (p.p.dual ? '\n' + tr('dual.short') + '\n' + tr('k.mode') + ': ' + modeLabel(p.p.mode2) + '\n' + tr('k.dtime') + ': ' + (+p.p.dtime2).toFixed(1) + '\n' + tr('k.fback') + ': ' + (+p.p.fback2).toFixed(1) + '\n' + tr('k.elevel') + ': ' + (+p.p.elevel2).toFixed(1) : '') +
      '\n' + tr('hold') + ': ' + tr(p.p.hold ? 'ft.on' : 'ft.off') +
      (p.p.pp ? '\n' + tr('pp.name') + ': ' + tr('ft.on') : '') + (p.p.comp ? '\n' + tr('comp.name') + ': ' + p.p.compAmt.toFixed(1) : '') +
      (p.p.rvMix > 0 ? '\n' + tr('rv.mix') + ': ' + p.p.rvMix.toFixed(1) + ' / ' + p.p.rvSize.toFixed(1) : '') + (p.p.nc ? '\n' + tr('nc.name') + ': ' + p.p.ncTh.toFixed(1) : '') + '\n\n' +
      tr('pre.sharefoot') + '\n' + makeCode(p);
  }
  function renderPresets() {
    var q = $('preset-search').value.trim().toLowerCase();
    var box = $('preset-list'); box.innerHTML = '';
    var match = function (p) { return !q || p.name.toLowerCase().indexOf(q) >= 0; };
    var list = BUILTIN.filter(match).concat(presets.filter(match));
    if (!list.length) {
      var d = document.createElement('div'); d.className = 'empty';
      d.textContent = tr(presets.length ? 'pre.empty.search' : 'pre.empty');
      box.appendChild(d); return;
    }
    list.forEach(function (p) {
      var row = document.createElement('div'); row.className = 'prow' + (p.builtin ? ' builtin' : ''); row.dataset.id = p.id;
      var n = document.createElement('div'); n.className = 'pn'; n.textContent = p.name;
      if (p.builtin) { var bg = document.createElement('span'); bg.className = 'pbadge'; bg.textContent = tr('pre.builtin'); n.appendChild(bg); }
      var s = document.createElement('div'); s.className = 'ps'; s.textContent = summary(p.p);
      var a = document.createElement('div'); a.className = 'pa';
      var acts = p.builtin ? [['pre.load', 'load', 'btn sm pri'], ['pre.saveas', 'saveas', 'btn sm'], ['pre.wa', 'wa', 'btn sm']]
        : [['pre.load', 'load', 'btn sm pri'], ['pre.ren', 'ren', 'btn sm'], ['pre.del', 'del', 'btn sm'], ['pre.wa', 'wa', 'btn sm']];
      acts.forEach(function (b) {
        var bt = document.createElement('button'); bt.className = b[2]; bt.textContent = tr(b[0]); bt.dataset.act = b[1]; a.appendChild(bt);
      });
      row.appendChild(n); row.appendChild(s); row.appendChild(a); box.appendChild(row);
    });
  }
  $('preset-search').addEventListener('input', renderPresets);
  $('preset-list').addEventListener('click', async function (e) {
    var bt = e.target.closest('button'); if (!bt) return;
    var row = bt.closest('.prow'); var p = BUILTIN.concat(presets).filter(function (x) { return x.id === row.dataset.id; })[0]; if (!p) return;
    var act = bt.dataset.act;
    if (act === 'saveas') {
      var nm2 = await askText(tr('dlg.presetname'), tr('pre.copyname', { name: p.name }).slice(0, 40), tr('dlg.save'));
      if (!nm2) return;
      presets.unshift({ id: pid(), name: nm2.slice(0, 40), p: JSON.parse(JSON.stringify(p.p)), t: Date.now() });
      savePresets(); renderPresets(); toast(tr('pre.saved', { name: nm2 }), 2000);
    } else if (p.builtin && (act === 'ren' || act === 'del')) { return; }
    else if (act === 'load') { setState(p.p); toast(tr('pre.loaded', { name: p.name }), 2000); }
    else if (act === 'ren') {
      var nn = await askText(tr('dlg.rename'), p.name, tr('dlg.keep'));
      if (nn) { p.name = nn.slice(0, 40); savePresets(); renderPresets(); }
    } else if (act === 'del') {
      if (await askConfirm(tr('dlg.delconfirm', { name: p.name }), tr('pre.del'))) { presets = presets.filter(function (x) { return x !== p; }); savePresets(); renderPresets(); }
    } else if (act === 'wa') {
      try { var ok = await N.shareWhatsApp(shareText(p), p.name); if (!ok) toast(tr('share.unsupported2'), 3000); }
      catch (err) { /* cancel */ }
    }
  });
  $('b-preset-new').addEventListener('click', async function () {
    var nm = await askText(tr('dlg.presetname'), tr('pre.defname', { n: presets.length + 1 }), tr('dlg.save'));
    if (!nm) return;
    presets.unshift({ id: pid(), name: nm.slice(0, 40), p: snap(), t: Date.now() });
    savePresets(); $('preset-search').value = ''; renderPresets();
    toast(tr('pre.saved', { name: nm }), 2000);
  });
  $('b-import').addEventListener('click', async function () {
    var r = parseCode($('import-box').value);
    if (!r) { toast(tr('pre.badcode'), 4000); return; }
    var nm = await askText(tr('dlg.presetname'), r.name, tr('dlg.save'));
    if (!nm) return;
    presets.unshift({ id: pid(), name: nm.slice(0, 40), p: r.p, t: Date.now() });
    savePresets(); $('import-box').value = ''; $('preset-search').value = ''; renderPresets();
    toast(tr('pre.imported', { name: nm }), 3500);
  });

  /* ---------- community presets (v2.8.0, online) ---------- */
  /* Server se baat sirf Android ke native DDPresets plugin se hoti hai. Browser me "abhi set nahi" dikhega. */
  var comPlug = null;
  function comBridge() {
    if (comPlug) return comPlug;
    var Cap = window.Capacitor;
    if (!Cap || typeof Cap.isNativePlatform !== 'function' || !Cap.isNativePlatform()) return null;
    try { comPlug = typeof Cap.registerPlugin === 'function' ? Cap.registerPlugin('DDPresets') : ((Cap.Plugins || {}).DDPresets || null); } catch (e) { comPlug = null; }
    return comPlug;
  }
  var COM_ERR = { offline: 'com.err.offline', limit: 'com.err.limit', bad: 'com.err.bad', server: 'com.err.server', notset: 'com.err.notset' };
  var comItems = [];
  function comSay(t) { $('com-msg').textContent = t || ''; }
  function comClient() { var b = comBridge(); return b && window.DDCommunity ? window.DDCommunity.createClient(b) : null; }
  function comFail(e) { comSay(tr(COM_ERR[e && e.code] || 'com.err.server')); }
  function comRender() {
    var box = $('com-list'); box.innerHTML = '';
    comItems.forEach(function (it) {
      var row = document.createElement('div'); row.className = 'prow';
      var n = document.createElement('div'); n.className = 'pn'; n.textContent = it.name;
      var s = document.createElement('div'); s.className = 'ps'; s.textContent = tr('com.by', { a: it.author }) + ' \u00b7 ' + tr('com.dl', { n: it.downloads });
      var a = document.createElement('div'); a.className = 'pa';
      [['com.preview', 'prev'], ['com.save', 'save']].forEach(function (b) {
        var bt = document.createElement('button'); bt.className = 'btn sm'; bt.textContent = tr(b[0]); bt.dataset.act = b[1]; bt.dataset.id = it.id; a.appendChild(bt);
      });
      row.appendChild(n); row.appendChild(s); row.appendChild(a); box.appendChild(row);
    });
  }
  async function comLoad() {
    var c = comClient(); if (!c) { comSay(tr('com.err.notset')); return; }
    comSay(tr('com.loading'));
    try { comItems = await c.list($('com-search').value.trim()); comRender(); comSay(comItems.length ? '' : tr('com.empty')); }
    catch (e) { comItems = []; comRender(); comFail(e); }
  }
  function comSaveLocal(r) {
    presets.unshift({ id: pid(), name: r.name.slice(0, 40), p: JSON.parse(JSON.stringify(r.p)), t: Date.now() });
    savePresets(); renderPresets(); comSay(tr('com.saved', { name: r.name }));
  }
  function comShowPrev(r) {
    var box = $('com-prev'); box.hidden = false; box.innerHTML = '';
    var n = document.createElement('div'); n.className = 'pn'; n.textContent = r.name;
    var s = document.createElement('div'); s.className = 'ps'; s.style.whiteSpace = 'pre-line';
    var txt = ''; try { txt = summary(r.p); } catch (e) { txt = ''; }
    s.textContent = tr('com.by', { a: r.author }) + '\n' + txt;
    var a = document.createElement('div'); a.className = 'pa';
    var sv = document.createElement('button'); sv.className = 'btn sm pri'; sv.textContent = tr('com.save');
    sv.addEventListener('click', function () { comSaveLocal(r); });
    var bk = document.createElement('button'); bk.className = 'btn sm'; bk.textContent = tr('com.back');
    bk.addEventListener('click', function () { box.hidden = true; box.innerHTML = ''; });
    a.appendChild(sv); a.appendChild(bk);
    box.appendChild(n); box.appendChild(s); box.appendChild(a);
  }
  async function comGet(id, act) {
    var c = comClient(); if (!c) { comSay(tr('com.err.notset')); return; }
    comSay(tr('com.loading'));
    try { var r = await c.get(id); comSay(''); if (act === 'save') comSaveLocal(r); else comShowPrev(r); }
    catch (e) { comFail(e); }
  }
  $('b-comm').addEventListener('click', function () {
    var box = $('com-box'); var open = box.hidden; box.hidden = !open;
    this.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) comLoad();
  });
  $('b-com-go').addEventListener('click', comLoad);
  $('com-search').addEventListener('keydown', function (e) { if (e.key === 'Enter') comLoad(); });
  $('com-list').addEventListener('click', function (e) {
    var bt = e.target.closest('button'); if (!bt) return;
    $('com-prev').hidden = true;
    comGet(bt.dataset.id, bt.dataset.act);
  });
  $('b-com-pub').addEventListener('click', async function () {
    var c = comClient(); if (!c) { comSay(tr('com.err.notset')); return; }
    var nm = $('com-pname').value.trim();
    if (!nm) { comSay(tr('com.noname')); return; }
    comSay(tr('com.loading'));
    try { await c.publish(nm, $('com-pauthor').value, snap()); $('com-pname').value = ''; await comLoad(); comSay(tr('com.pub.ok')); }
    catch (e) { comFail(e); }
  });

  /* ---------- themes ---------- */
  var themeId = store.get('dd.theme', 'classic');
  if (!T.THEMES.some(function (t) { return t.id === themeId; })) themeId = 'classic';
  /* Light / Dark: theme ke upar. Theme ke var inline lagte hain, isliye dark ke var bhi theme ke BAAD inline lagte hain */
  var darkOn = store.get('dd.dark', false) === true;
  function applyMode(t) {
    var bc = t.vars['--body-color'];
    root.setAttribute('data-mode', darkOn ? 'dark' : 'light');
    if (!darkOn) return bc;
    var st = root.style, sb = '#1e2027', base = /^#[0-9a-f]{6}$/i.test(bc || '') ? bc : '#14151a';
    var top = T.mix(base, '#14151a', 0.85), bot = T.mix(base, '#0b0c0f', 0.9);
    var V = {
      '--body-color': bot, '--body-img': 'linear-gradient(180deg,' + top + ',' + bot + ')', '--body-size': '100% 100%', '--body-pos': '0 0', '--body-rep': 'no-repeat',
      '--ink': '#e6e3d8', '--title': '#9db8ff', '--title-shadow': 'none',
      '--btn-bg': '#2a2c34', '--btn-ink': '#ece9de', '--btn-edge': 'rgba(255,255,255,.18)',
      '--sheet-bg': sb, '--sheet-ink': '#ece9de', '--sheet-edge': 'rgba(255,255,255,.14)',
      '--chip': 'transparent', '--dev-shadow': 'none', '--cream-img': 'none'
    };
    for (var k in V) st.setProperty(k, V[k]);
    var acc = t.vars['--accent'] || '#d4a84a', n = 0;
    try {
      while (T.contrast(acc, sb) < 4.5 && n++ < 14) acc = T.mix(acc, '#ffffff', 0.15);
      st.setProperty('--accent', acc);
      st.setProperty('--accent-ink', T.contrast(acc, '#101010') >= T.contrast(acc, '#ffffff') ? '#101010' : '#ffffff');
    } catch (e) { /* ignore */ }
    return bot;
  }
  function markMode() {
    var bs = document.querySelectorAll('.modegrp [data-mode]');
    for (var i = 0; i < bs.length; i++) { var on = (bs[i].dataset.mode === 'dark') === darkOn; bs[i].classList.toggle('sel', on); bs[i].setAttribute('aria-pressed', on); }
  }
  function setDark(v, quiet) {
    v = !!v; if (v === darkOn && quiet) return;
    darkOn = v; store.set('dd.dark', v);
    applyTheme(themeId, true); markMode();
    if (!quiet) toast(tr(v ? 'mode.set.dark' : 'mode.set.light'), 1800);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.modegrp [data-mode]');
    if (b) setDark(b.dataset.mode === 'dark');
  });
  function applyTheme(id, quiet) {
    if (!T.THEMES.some(function (t) { return t.id === id; })) id = 'classic';
    themeId = id; var t = T.apply(id);
    var bc = applyMode(t);
    var mc = document.querySelector('meta[name=theme-color]');
    if (mc) mc.setAttribute('content', bc);
    store.set('dd.theme', id);
    if (!quiet) mark();
  }
  function buildThemes() {
    var g = $('theme-grid'), keep = $('sheet-themes').querySelector('.sbody'), sc = keep ? keep.scrollTop : 0;
    g.innerHTML = '';
    T.CATS.forEach(function (c) {
      var list = T.THEMES.filter(function (t) { return t.cat === c; });
      if (!list.length) return;
      var h = document.createElement('h3'); h.className = 'tcat'; h.textContent = tr('cat.' + c); h.dataset.cat = c;
      var grid = document.createElement('div'); grid.className = 'tgrid';
      list.forEach(function (t) {
        var b = document.createElement('button'); b.className = 'tile'; b.dataset.id = t.id; b.type = 'button';
        var nm = I.themeName(t.id, t.name);
        b.setAttribute('aria-label', nm);
        b.innerHTML = '<span class="tprev" style="' + T.cssText(t.id).replace(/"/g, '&quot;') + '"><i><s></s><s></s><s></s></i><b>Delay</b></span><span class="tname"></span>';
        b.lastChild.textContent = nm;
        b.addEventListener('click', function () { applyTheme(t.id); markTheme(); });
        grid.appendChild(b);
      });
      g.appendChild(h); g.appendChild(grid);
    });
    markTheme();
    if (keep) keep.scrollTop = sc;
  }
  function markTheme() {
    var tl = document.querySelectorAll('.tile');
    for (var i = 0; i < tl.length; i++) {
      var on = tl[i].dataset.id === themeId;
      tl[i].classList.toggle('sel', on); tl[i].setAttribute('aria-pressed', on);
    }
  }
  applyTheme(themeId, true); markMode();

  /* ---------- undo / redo (knob, preset, theme) ---------- */
  var hUndo = [], hRedo = [], hBase = '', hT = null, hApplying = false;
  function histSnap() { return JSON.stringify({ s: [state.elevel, state.fback, state.dtime, state.mode].concat(FX_FLAGS.map(function (k) { return state[k] ? 1 : 0; }), FX_NUMS.map(function (k) { return state[k]; }), [state.elevel2, state.fback2, state.dtime2, state.mode2, state.dual ? 1 : 0]), th: themeId, p: presets }); }
  function histCommit() {
    clearTimeout(hT); hT = null;
    var cur = histSnap();
    if (cur !== hBase) { hUndo.push(hBase); if (hUndo.length > 60) hUndo.shift(); hRedo = []; hBase = cur; }
    updateHist();
  }
  function mark() {
    if (hApplying) return;
    clearTimeout(hT); hT = setTimeout(histCommit, 450);
    updateHist();
  }
  function histApply(str) {
    var o = JSON.parse(str);
    hApplying = true;
    try {
      state.elevel = o.s[0]; state.fback = o.s[1]; state.dtime = o.s[2]; state.mode = o.s[3];
      var fx = E.sanitize({ pp: o.s[4], comp: o.s[5], nc: o.s[6], compAmt: o.s[7], rvMix: o.s[8], rvSize: o.s[9], ncTh: o.s[10] });
      FX_FLAGS.concat(FX_NUMS).forEach(function (k) { state[k] = fx[k]; });
      if (o.s.length > 11) { var d2 = E.sanitize({ elevel2: o.s[11], fback2: o.s[12], dtime2: o.s[13], mode2: o.s[14] }); state.elevel2 = d2.elevel2; state.fback2 = d2.fback2; state.dtime2 = d2.dtime2; state.mode2 = d2.mode2; state.dual = !!o.s[15]; }
      render(); applyAudio(); persist();
      applyTheme(o.th, true); markTheme();
      presets = o.p; store.set('dd.presets', presets); renderPresets();
    } finally { hApplying = false; }
  }
  function histMove(dir) {
    histCommit();
    var from = dir < 0 ? hUndo : hRedo, to = dir < 0 ? hRedo : hUndo;
    if (!from.length) { toast(tr('hist.none'), 1800); return false; }
    to.push(hBase); hBase = from.pop();
    histApply(hBase); updateHist();
    toast(tr(dir < 0 ? 'hist.undone' : 'hist.redone'), 1600);
    return true;
  }
  function updateHist() {
    var pend = hBase !== '' && histSnap() !== hBase;
    var bs = document.querySelectorAll('[data-hist]');
    for (var i = 0; i < bs.length; i++) {
      var u = bs[i].dataset.hist === 'undo';
      bs[i].disabled = u ? !(hUndo.length || pend) : !hRedo.length;
      bs[i].setAttribute('aria-label', tr(u ? 'hist.undo.long' : 'hist.redo.long'));
      bs[i].setAttribute('title', tr(u ? 'hist.undo.long' : 'hist.redo.long'));
    }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-hist]');
    if (b && !b.disabled) histMove(b.dataset.hist === 'undo' ? -1 : 1);
  });

  /* ---------- bhasha picker ---------- */
  function buildLangs() {
    var box = $('lang-list'); box.innerHTML = '';
    I.LANGS.forEach(function (l) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'lbtn'; b.dataset.lang = l.code;
      b.setAttribute('lang', l.html); b.setAttribute('dir', l.dir); b.textContent = l.name;
      b.addEventListener('click', function () { setLanguage(l.code); });
      box.appendChild(b);
    });
    markLang();
  }
  function markLang() {
    var bs = document.querySelectorAll('.lbtn');
    for (var i = 0; i < bs.length; i++) { var on = bs[i].dataset.lang === I.get(); bs[i].classList.toggle('sel', on); bs[i].setAttribute('aria-pressed', on); }
  }
  function pushLang() { if (DDL) { try { DDL.setLang({ lang: I.get() }).catch(function () { /* ignore */ }); } catch (e) { /* ignore */ } } }
  function setLanguage(code) {
    if (!I.has(code)) return;
    I.set(code);     // html lang/dir + saari static text turant badal jaati hai; neeche baaki
    store.set('dd.lang', I.get());
  }
  function onLang() {
    relabelStatic(); render(); updateButtons(); retrSt(); markRep(); pushLang(); setLangCode();
    var d = document.querySelectorAll('option[data-dk]');
    for (var i = 0; i < d.length; i++) d[i].textContent = tr(d[i].dataset.dk);
    renderPresets(); buildThemes(); markLang(); updateHist(); updateDelbar(); guideDots();
    markMode(); markAwake(); markAB();
  }
  I.onChange(function () { onLang(); toast(tr('lang.set'), 1600); });
  buildLangs(); pushLang(); setLangCode();

  /* ---------- guide (full-screen slides) ---------- */
  var guideOpen = false, gIdx = 0, G_N = 9, gDrag = null;
  function gRtl() { return document.documentElement.getAttribute('dir') === 'rtl'; }
  function guideDots() {
    var box = $('g-dots');
    if (box.children.length !== G_N) {
      box.innerHTML = '';
      for (var i = 0; i < G_N; i++) {
        (function (k) {
          var d = document.createElement('button'); d.type = 'button'; d.className = 'gd';
          d.addEventListener('click', function () { guideGo(k); });
          box.appendChild(d);
        })(i);
      }
    }
    for (var j = 0; j < G_N; j++) {
      box.children[j].setAttribute('aria-label', tr('guide.dot', { n: j + 1, m: G_N }));
      box.children[j].classList.toggle('on', j === gIdx);
      box.children[j].setAttribute('aria-current', j === gIdx ? 'true' : 'false');
    }
    $('g-back').disabled = gIdx === 0;
    $('g-back').style.visibility = gIdx === 0 ? 'hidden' : 'visible';
    $('g-next').textContent = tr(gIdx === G_N - 1 ? 'guide.done' : 'guide.next');
    $('g-skip').style.visibility = gIdx === G_N - 1 ? 'hidden' : 'visible';
  }
  function guidePlace(px) {
    var tk = $('g-track');
    tk.style.transform = 'translateX(calc(' + (gRtl() ? '' : '-') + gIdx * 100 + '% + ' + (px || 0) + 'px))';
  }
  function guideGo(i) {
    gIdx = Math.max(0, Math.min(G_N - 1, i));
    guidePlace(0); guideDots();
    var sl = document.querySelectorAll('.gs');
    for (var k = 0; k < sl.length; k++) { sl[k].setAttribute('aria-hidden', k === gIdx ? 'false' : 'true'); if (k === gIdx) sl[k].scrollTop = 0; }
  }
  function openGuide() {
    if (guideOpen) return;
    guideOpen = true; store.set('dd.guide', true);
    $('guide').hidden = false;
    try { history.pushState({ gd: 1 }, ''); } catch (e) { /* ignore */ }
    $('g-track').classList.add('nox'); guideGo(0);
    void $('g-track').offsetWidth; $('g-track').classList.remove('nox');
    requestAnimationFrame(function () { $('guide').classList.add('show'); });
  }
  function closeGuide(viaBack) {
    if (!guideOpen) return;
    guideOpen = false;
    $('guide').classList.remove('show'); $('guide').hidden = true;
    if (!viaBack && history.state && history.state.gd) { try { history.back(); } catch (e) { /* ignore */ } }
  }
  $('b-guide').addEventListener('click', openGuide);
  $('b-guide-f').addEventListener('click', openGuide);
  $('g-skip').addEventListener('click', function () { closeGuide(); });
  $('g-back').addEventListener('click', function () { guideGo(gIdx - 1); });
  $('g-next').addEventListener('click', function () { if (gIdx === G_N - 1) closeGuide(); else guideGo(gIdx + 1); });
  (function () {
    var v = $('g-view'), tk = $('g-track');
    v.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('button,a')) return;
      gDrag = { x: e.clientX, y: e.clientY, dx: 0, lock: null, id: e.pointerId };
    });
    v.addEventListener('pointermove', function (e) {
      if (!gDrag) return;
      var dx = e.clientX - gDrag.x, dy = e.clientY - gDrag.y;
      if (gDrag.lock == null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) gDrag.lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (gDrag.lock !== 'x') return;
      gDrag.dx = dx;
      try { v.setPointerCapture(gDrag.id); } catch (x) { /* ignore */ }
      tk.classList.add('drag'); guidePlace(dx);
    });
    function end() {
      if (!gDrag) return;
      var dx = gDrag.dx, lock = gDrag.lock; gDrag = null;
      tk.classList.remove('drag');
      if (lock === 'x' && Math.abs(dx) > 40) {
        var fwd = gRtl() ? dx > 0 : dx < 0;
        guideGo(gIdx + (fwd ? 1 : -1));
      } else guideGo(gIdx);
    }
    v.addEventListener('pointerup', end); v.addEventListener('pointercancel', end);
  })();
  document.addEventListener('keydown', function (e) {
    if (!guideOpen) return;
    var r = gRtl() ? -1 : 1;
    if (e.key === 'ArrowRight') guideGo(gIdx + r); else if (e.key === 'ArrowLeft') guideGo(gIdx - r);
    else if (e.key === 'Escape') closeGuide();
  });


  /* ---------- Screen on rakho + Lock (galti se touch na ho) ---------- */
  var awakeOn = store.get('dd.awake', false) === true, wl = null, wlBusy = false;
  function applyAwake() {
    try { N.keepAwake(awakeOn); } catch (e) { /* ignore */ }
    if (!navigator.wakeLock) return;
    if (awakeOn && !document.hidden) {
      if (wl || wlBusy) return;
      wlBusy = true;
      navigator.wakeLock.request('screen').then(function (l) {
        wlBusy = false; wl = l;
        l.addEventListener('release', function () { if (wl === l) wl = null; });
        if (!awakeOn) { try { l.release(); } catch (e) { /* ignore */ } wl = null; }
      }).catch(function () { wlBusy = false; });
    } else if (wl) {
      try { wl.release(); } catch (e) { /* ignore */ }
      wl = null;
    }
  }
  function markAwake() {
    var b = $('b-awake'); b.classList.toggle('sel', awakeOn); b.setAttribute('aria-pressed', awakeOn);
    $('awake-state').textContent = tr(awakeOn ? 'rep.on' : 'rep.off');
  }
  $('b-awake').addEventListener('click', function () {
    awakeOn = !awakeOn; store.set('dd.awake', awakeOn); markAwake(); applyAwake();
    toast(tr(awakeOn ? 'awake.on' : 'awake.off'), 2000);
  });
  markAwake(); applyAwake();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) applyAwake(); });

  var locked = false, HOLD_MS = 800;
  function placeUnlock() {
    var ov = $('lockov'), u = $('b-unlock'), r = $('b-lock').getBoundingClientRect(), o = ov.getBoundingClientRect();
    u.style.insetInlineEnd = 'auto'; u.style.right = 'auto';
    u.style.left = (r.left - o.left) + 'px'; u.style.top = (r.top - o.top) + 'px';
  }
  function setLocked(v, quiet) {
    v = !!v; if (v === locked) return;
    if (v) {
      if (!$('dlg').hidden) closeDlg(null);
      if (guideOpen) closeGuide();
      closeAll();
    }
    locked = v;
    $('lockov').hidden = !v;
    $('lockov').classList.remove('nudge');
    if (v) placeUnlock();
    if (!quiet) toast(tr(v ? 'lock.on' : 'lock.off'), 1800);
  }
  // dabaye rakhne wala button: HOLD_MS tak dabao to done(), jaldi chhod do to tap-hint
  function holdBtn(btn, done, onTap) {
    var tm = null;
    btn.style.setProperty('--hold', HOLD_MS + 'ms');
    btn.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || tm) return;
      btn.classList.add('holding');
      tm = setTimeout(function () { tm = null; btn.classList.remove('holding'); done(); }, HOLD_MS);
    });
    btn.addEventListener('pointerup', function () {
      if (!tm) return;
      clearTimeout(tm); tm = null; btn.classList.remove('holding'); onTap();
    });
    function drop() { if (tm) { clearTimeout(tm); tm = null; } btn.classList.remove('holding'); }
    btn.addEventListener('pointercancel', drop); btn.addEventListener('pointerleave', drop);
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // keyboard / TalkBack: seedha click (detail 0) = ek hi baar me
    btn.addEventListener('click', function (e) { if (e.detail === 0) done(); });
  }
  function nudgeLock() {
    var ov = $('lockov'); ov.classList.remove('nudge'); void ov.offsetWidth; ov.classList.add('nudge');
    toast(tr('lock.hold'), 1400);
  }
  holdBtn($('b-lock'), function () { setLocked(true); }, function () { toast(tr('lock.holdlock'), 2200); });
  holdBtn($('b-unlock'), function () { setLocked(false); }, nudgeLock);
  $('lockov').addEventListener('pointerdown', function (e) { if (e.target === $('lockov') || e.target.closest('.lockbanner')) nudgeLock(); });
  $('lockov').addEventListener('click', function (e) { e.stopPropagation(); });
  window.addEventListener('resize', function () { if (locked) placeUnlock(); });


  /* ---------- Android back: pehle dialog / guide / sheet band, warna native Exit-Cancel box ---------- */
  window.DDBack = function () {
    if (locked) { nudgeLock(); return true; }      // lock me back bhi band
    if (LK.isOpen()) return LK.back();
    if (!$('dlg').hidden) { closeDlg(null); return true; }
    if (PW.isOpen()) { PW.close(); return true; }
    if (guideOpen) { closeGuide(); return true; }
    if (over || current) { closeSheet(); return true; }
    return false;
  };

  /* ---------- start ---------- */
  (function () { var a = $('sel-mic').options[0], b = $('sel-spk').options[0]; a.dataset.dk = 'dev.defmic'; b.dataset.dk = 'dev.defspk'; a.textContent = tr('dev.defmic'); b.textContent = tr('dev.defspk'); })();
  guideDots(); retrSt();
  render(); updateButtons(); updateDelbar();
  hBase = histSnap(); updateHist();
  // pehli baar guide dikhao (skip ho sakta hai, Setting me hamesha milega)
  if (!store.get('dd.guide', false)) setTimeout(openGuide, 350);
  // Trial / Plans: direct APK me paywall band hota hai (kuch bhi lock nahi). Trial khatam hote hi jo chal raha ho use aaram se roko.
  PW.init({ toast: toast, closeSheet: function () { closeAll(true); }, onLock: function () { return stopSources(); } });
  // Lock build: account / login / LOCK screens (direct + play me kuch nahi karta)
  LK.init({ toast: toast, setLanguage: setLanguage, closeSheet: function () { closeAll(true); }, onLock: function () { return stopSources(); },
    busy: function () { return A.mode !== null || !!R.wet; } });   // trial khatam + live / record chal raha: lock screen safe point par
  // Browser tab chhupe to mic band (battery + privacy)
  document.addEventListener('visibilitychange', function () { if (A.ctx && A.mode === null && document.hidden) A.ctx.suspend(); });

  window.DD = {
    audioPref: function () { return audioPref; }, repeat: function () { return repeatOn; }, back: window.DDBack,
    state: state, setParam: setParam, resetAll: resetAll, setOn: setOn, openSheet: openSheet, closeSheet: closeAll, closeTop: closeSheet, setDual: setDual, setEq: setEq, setEqPreset: setEqPreset, audioState: audioState, eqScope: eqScope, A: A,
    presets: function () { return presets; }, parseCode: parseCode, makeCode: makeCode,
    themeId: function () { return themeId; }, applyTheme: applyTheme, fit: fit,
    setLanguage: setLanguage, lang: function () { return I.get(); },
    dark: function () { return darkOn; }, setDark: setDark, awake: function () { return awakeOn; },
    locked: function () { return locked; }, setLocked: setLocked, holdMs: HOLD_MS,
    meter: function () { return { i: MT.i, o: MT.o, clipIn: Date.now() < MT.ci, clipOut: Date.now() < MT.co }; },
    meterFeed: function (i, o) { MT.force = (i == null) ? null : [i, o]; MT.i = MT.o = 0; MT.ci = MT.co = 0; MT.warned = false; },
    abFile: function () { return abFile; }, defName: defName, fileSafe: fileSafe,
    undo: function () { return histMove(-1); }, redo: function () { return histMove(1); },
    pw: PW, lk: LK, openGuide: openGuide, closeGuide: closeGuide, guideIndex: function () { return gIdx; }, guideOpen: function () { return guideOpen; },
    recs: function () { return { shown: last ? last.id : null, total: sess.length, deleted: deletedList().length }; },
    addFakeRec: function (dur, withDry) {
      var sr = 8000, n = Math.round(sr * (dur || 1)), f = new Float32Array(n), dry = null;
      for (var i = 0; i < n; i++) f[i] = Math.sin(i / 20) * 0.3;
      if (withDry) { ensureAudio(); dry = A.ctx.createBuffer(1, n, sr); var g = dry.getChannelData(0); for (var j = 0; j < n; j++) g[j] = Math.sin(j / 9) * 0.2; }
      var u8 = W.encodeWav([f], sr), rec = { id: ++recId, name: 'test-' + recId, dry: dry, kind: 'direct', u8: u8, blob: new Blob([u8], { type: 'audio/wav' }), ext: 'wav', mime: 'audio/wav' };
      if (last && !last.deleted) dropRec(last);
      sess.push(rec); last = rec; fxCache = null; showResult(); updateDelbar(); return rec.id;
    }
  };
})();
