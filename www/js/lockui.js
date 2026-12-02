/* Lock build ki screens: account banao, login, LOCK (payment guide + activate), Profile.
   Sirf lock APK me chalta hai. Direct / Play build me enabled() = false aur ye kuch bhi nahi dikhata.
   Dimaag (account, code check) lock.js me hai; ye file sirf screens jodti hai. */
(function (root) {
  'use strict';
  var L = root.DDLock, N = root.DDNative, I = root.DDI18N;
  var $ = function (id) { return document.getElementById(id); };
  var cfg = function () { return root.DD_LOCK || {}; };
  function tr(k, p) { return I.t(k, p); }

  var opts = {}, on = false, core = null, device = '', st = '', ram = false;
  var view = '', shown = false, inited = false;
  var errs = {};           // field -> {k, p}  (bhasha badle to dobara likhte hain)
  var gmsg = {};           // form -> {k, p}
  var readyP = null;
  var dq = null;           // laga hua discount (quote) ya null
  var vidOk = null;        // guide video file mili? (null = abhi pata nahi)
  var trl = null;          // 24 ghante trial (native): {leftMs, expired, at} ya null
  var userOpen = false;    // user ne trial ke dauran khud lock screen kholi (pill / banner)
  var busyFn = null;       // live / record / file chal rahi hai? (safe point)
  var pollT = null;
  var TRIAL_POLL_MS = 15000;

  /* ---------- storage + device ---------- */
  function nativeStore(P) {
    return {
      get: function (k) { return P.get({ key: k }).then(function (r) { return r && r.value != null ? String(r.value) : null; }); },
      set: function (k, v) { return P.set({ key: k, value: String(v) }); },
      del: function (k) { return P.del({ key: k }); }
    };
  }
  function localStore() {
    var K = 'dd.lk.';
    function w(fn) { return new Promise(function (res, rej) { try { res(fn()); } catch (e) { rej(e); } }); }
    return {
      get: function (k) { return w(function () { return localStorage.getItem(K + k); }); },
      set: function (k, v) { return w(function () { localStorage.setItem(K + k, String(v)); }); },
      del: function (k) { return w(function () { localStorage.removeItem(K + k); }); }
    };
  }
  function localDevice() {
    var c = root.DD_CONFIG || {};
    if (c.device) return c.device;
    try {
      var d = localStorage.getItem('dd.lk.dev');
      if (!d) { d = ''; for (var i = 0; i < 16; i++) d += '0123456789ABCDEF'.charAt(Math.floor(Math.random() * 16)); localStorage.setItem('dd.lk.dev', d); }
      return d;
    } catch (e) { return '0000000000000000'; }
  }
  /** lock build hai ya nahi: native batata hai. Jawab na mile to lock nahi lagate (direct customers ko kabhi band nahi karna). */
  function detect() {
    var P = N && N.lock;
    if (P) {
      return P.status().then(function (s) {
        if (s && s.lock) return { on: true, dev: s.deviceId || '', store: nativeStore(P) };
        return { on: false };
      }).catch(function () { return { on: false }; });
    }
    var c = root.DD_CONFIG || {};
    return Promise.resolve(c.lock ? { on: true, dev: localDevice(), store: localStore() } : { on: false });
  }

  /* ---------- chhote madadgaar ---------- */
  function clip(text) {
    try {
      if (root.navigator && navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    } catch (e) { /* neeche fallback */ }
    return new Promise(function (res, rej) {
      try {
        var t = document.createElement('textarea');
        t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.appendChild(t); t.select(); t.setSelectionRange(0, text.length);
        var ok = document.execCommand && document.execCommand('copy');
        t.remove(); ok ? res() : rej(new Error('copy'));
      } catch (e) { rej(e); }
    });
  }
  function toast(m, ms) { if (opts.toast) opts.toast(m, ms); }
  function copyBtn(btn, getText) {
    btn.addEventListener('click', function () {
      var txt = getText(); if (!txt) return;
      clip(txt).then(function () {
        var old = btn.textContent; btn.textContent = tr('lk.copied');
        toast(tr('lk.copied'), 1400);
        setTimeout(function () { btn.textContent = tr('lk.copy'); }, 1500);
        void old;
      }).catch(function () { toast(tr('lk.e.fail'), 2500); });
    });
  }
  function minutes(ms) { return Math.max(1, Math.ceil(ms / 60000)); }

  function setErr(el, e) {
    if (!el) return;
    if (e && e.k) { el.textContent = tr(e.k, e.p); el.hidden = false; } else { el.textContent = ''; el.hidden = true; }
  }
  var FIELD_EL = { 'a.ph': 'lk-e-a-ph', 'a.user': 'lk-e-a-user', 'a.pw': 'lk-e-a-pw', 'a.pw2': 'lk-e-a-pw2' };
  var GEL = { a: 'lk-e-a', l: 'lk-e-l', f: 'lk-e-f', c: 'lk-e-c', d: 'lk-e-d' };
  function paintErrs() {
    Object.keys(FIELD_EL).forEach(function (f) { setErr($(FIELD_EL[f]), errs[f]); });
    Object.keys(GEL).forEach(function (g) { setErr($(GEL[g]), gmsg[g]); });
  }
  function clearErrs() { errs = {}; gmsg = {}; paintErrs(); }

  /* ---------- screens ---------- */
  var VIEWS = ['account', 'login', 'forgot', 'lock'];
  function setView(v) {
    view = v;
    closePlayer();
    VIEWS.forEach(function (n) { $('lk-v-' + n).hidden = n !== v; });
    $('lk-out').hidden = !(v === 'lock');
    clearErrs();
    paintStatic();
    var b = $('lk-body'); if (b) b.scrollTop = 0;
  }
  function paintStatic() {
    var price = cfg().price;
    $('lk-title').textContent = tr('lk.lock.title', { price: price });
    $('lk-s1').textContent = tr('lk.s1', { price: dq ? dq.final : price });
    paintExtras();
    var att = tr('lk.attempts', { n: L.MAX_TRIES, min: Math.round(L.LOCK_MS / 60000) });
    ['lk-att-a', 'lk-att-l', 'lk-att-f'].forEach(function (id) { $(id).textContent = att; });
    var q = $('lk-qr'); q.alt = tr('lk.qr.alt');
    $('lk-dev').textContent = L.formatDevice(device);
    var eyes = document.querySelectorAll('.lk-eye');
    for (var i = 0; i < eyes.length; i++) eyes[i].setAttribute('aria-label', tr(eyes[i].getAttribute('aria-pressed') === 'true' ? 'lk.hide' : 'lk.show'));
    paintErrs();
  }
  function showOverlay(soft) {
    var o = $('lk');
    if (opts.closeSheet) opts.closeSheet();
    if (!soft && opts.onLock) { try { opts.onLock(); } catch (e) { /* ignore */ } }
    o.hidden = false; shown = true;
    requestAnimationFrame(function () { o.classList.add('show'); });
  }
  function hideOverlay() {
    var o = $('lk'); shown = false;
    closePlayer();
    o.classList.remove('show'); o.hidden = true;
    var inp = o.querySelectorAll('input,textarea');
    for (var i = 0; i < inp.length; i++) if (inp[i].type !== 'checkbox') inp[i].value = '';
    var eyes = o.querySelectorAll('.lk-eye');
    for (var j = 0; j < eyes.length; j++) eyes[j].setAttribute('aria-pressed', 'false');
    var pws = o.querySelectorAll('.lk-pw input');
    for (var k = 0; k < pws.length; k++) pws[k].type = 'password';
  }
  function paintFooter() {
    var b = $('b-profile-f'); if (b) b.hidden = !(on && st === 'open');
  }

  /** account / login / lock / open ka faisla; screen badlo */
  function calc() {
    if (!on || !core) return Promise.resolve('open');
    if (ram) return core.activated().then(function (a) { return a ? 'open' : 'lock'; });
    return core.state();
  }
  /* ---------- 24 ghante ka free trial (sirf lock build; clock native me, DDTrial) ---------- */
  function readTrial() {
    var P = N && N.lock;
    if (!on || !P || !P.trial) return Promise.resolve(null);
    return P.trial().then(function (t) { return t && t.on ? { leftMs: Number(t.leftMs) || 0, expired: !!t.expired, at: Date.now() } : null; })
      .catch(function () { return null; });
  }
  /** v2.7.7: server se trial start lo (background, UI nahi rukta). Activated user par kuch nahi. */
  function serverSync() {
    var P = N && N.lock;
    if (!on || !P || !P.syncTrial) return;
    P.syncTrial().then(function (r) { if (r && r.ran) return refresh(); }).catch(function () { /* offline: local trial hi chalega */ });
  }
  /** abhi kitna baaki (poll ke beech bhi ghatta rahe) */
  function leftNow() { return trl ? trl.leftMs - (Date.now() - trl.at) : 0; }
  function trialLive() { return !!(trl && !trl.expired && leftNow() > 0); }
  function trialEnded() { return !!(trl && (trl.expired || leftNow() <= 0)); }
  function busy() { return !!(busyFn && busyFn()); }
  function leftText(ms) {
    var mins = Math.max(1, Math.ceil(ms / 60000));
    if (ms >= 3600000) return tr('lk.trial.h', { n: Math.floor(ms / 3600000) });
    return tr('lk.trial.m', { n: mins });
  }
  function paintTrial() {
    var pill = $('lktrial'); if (!pill) return;
    var show = on && trialLive() && st !== 'open';
    pill.hidden = !show;
    if (show) pill.textContent = tr('lk.trial.pill', { left: leftText(leftNow()) });
  }
  function paintTrialBox() {
    var b = $('lk-trial'), x = $('lk-x'); if (!b) return;
    var end = on && trialEnded() && st !== 'open', run = on && trialLive() && userOpen && st !== 'open';
    b.hidden = !(end || run);
    b.classList.toggle('end', end);
    if (end) b.textContent = tr('lk.trial.end');
    else if (run) b.textContent = tr('lk.trial.run', { left: leftText(leftNow()) });
    if (x) x.hidden = !run;
  }
  function closeTrialScreen() { userOpen = false; hideOverlay(); }

  function refresh() {
    return readTrial().then(function (t) { trl = t; return calc(); }).then(function (s) {
      var prev = st; st = s;
      if (s !== 'open') serverSync();
      paintFooter(); paintTrial();
      if (s === 'open') { userOpen = false; if (shown) hideOverlay(); return s; }
      var live = trialLive();
      // trial chal raha hai: user ne na kholi to screen nahi lagate
      if (live && !userOpen) { if (shown) hideOverlay(); return s; }
      // trial khatam, lekin live / record / file chal rahi hai: safe point (chalna band hone) par dikhayenge
      if (!live && busy() && !shown) return s;
      var want = s === 'account' ? 'account' : s === 'login' ? (view === 'forgot' && shown ? 'forgot' : 'login') : 'lock';
      if (!shown || want !== view || prev !== s) { showOverlay(live); setView(want); if (want === 'lock') { loadQr(); probeVideo(); } }
      paintTrialBox();
      if (want === 'lock') loadDisc();
      return s;
    });
  }
  function loadQr() {
    var q = $('lk-qr'), src = cfg().qr || 'img/pay-qr.jpg';
    if (q.getAttribute('src') !== src) q.setAttribute('src', src);
  }

  /* ---------- forms ---------- */
  function failMsg(g) { gmsg[g] = { k: 'lk.e.fail' }; paintErrs(); }
  function onAccount(e) {
    e.preventDefault();
    var a = { phone: $('lk-a-ph').value, user: $('lk-a-user').value, pass: $('lk-a-pw').value, pass2: $('lk-a-pw2').value, stay: $('lk-a-stay').checked };
    core.createAccount(a).then(function (r) {
      errs = {}; gmsg = {};
      if (r.ok) { ram = true; return refresh(); }
      if (r.exists) { gmsg.a = { k: 'lk.e.exists' }; return refresh().then(paintErrs); }
      var m = r.errors || {};
      if (m.phone) errs['a.ph'] = { k: m.phone };
      if (m.user) errs['a.user'] = { k: m.user };
      if (m.pass) errs['a.pw'] = { k: m.pass };
      if (m.pass2) errs['a.pw2'] = { k: m.pass2 };
      paintErrs();
      var first = m.phone ? 'lk-a-ph' : m.user ? 'lk-a-user' : m.pass ? 'lk-a-pw' : 'lk-a-pw2';
      try { $(first).focus(); } catch (x) { /* ignore */ }
    }).catch(function () { failMsg('a'); });
  }
  function onLogin(e) {
    e.preventDefault();
    var stay = $('lk-l-stay').checked;
    core.login({ user: $('lk-l-user').value, pass: $('lk-l-pw').value, stay: stay }).then(function (r) {
      errs = {}; gmsg = {};
      if (r.ok) { ram = true; $('lk-l-pw').value = ''; return refresh(); }
      if (r.reason === 'locked') gmsg.l = { k: 'lk.e.locked', p: { min: minutes(r.leftMs) } };
      else if (r.reason === 'noaccount') { return refresh(); }
      else gmsg.l = { k: 'lk.e.badpw', p: { n: r.triesLeft } };
      $('lk-l-pw').value = '';
      paintErrs();
    }).catch(function () { failMsg('l'); });
  }
  function onForgot(e) {
    e.preventDefault();
    core.resetPassword({ phone: $('lk-f-ph').value, pass: $('lk-f-pw').value, pass2: $('lk-f-pw2').value }).then(function (r) {
      errs = {}; gmsg = {};
      if (r.ok) { ram = true; return refresh(); }
      if (r.reason === 'locked') gmsg.f = { k: 'lk.e.locked', p: { min: minutes(r.leftMs) } };
      else if (r.reason === 'badphone') gmsg.f = { k: 'lk.e.badphone', p: { n: r.triesLeft } };
      else if (r.reason === 'noaccount') return refresh();
      else if (r.errors) gmsg.f = { k: r.errors.pass || r.errors.pass2 || 'lk.e.fail' };
      paintErrs();
    }).catch(function () { failMsg('f'); });
  }
  function onActivate() {
    var text = $('lk-code').value;
    core.activate(text).then(function (r) {
      errs = {}; gmsg = {};
      if (r.ok) { ram = ram || false; toast(tr('lk.ok.act'), 3500); $('lk-code').value = ''; return refresh(); }
      var k = r.why === 'format' && L.parseDiscount(text) ? 'lk.e.code.disc' : r.why === 'empty' ? 'lk.e.code.empty' : r.why === 'bad' ? 'lk.e.code.bad' : r.why === 'nobigint' ? 'lk.e.bigint' : 'lk.e.code';
      gmsg.c = { k: k };
      paintErrs();
    }).catch(function () { failMsg('c'); });
  }
  function onWhatsApp() {
    core.account().then(function (a) {
      if (!a) return null;
      return core.discount(cfg().price).then(function (q) { dq = q; return a; });
    }).then(function (a) {
      if (!a) return;
      var url = L.waUrl(cfg().whatsapp, L.waText(cfg().price, a.u, a.ph, device, dq));
      $('lk-wa').setAttribute('data-href', url);
      if (N && N.openUrl) N.openUrl(url); else root.open(url, '_blank');
    });
  }
  function onQrDownload() {
    var src = cfg().qr || 'img/pay-qr.jpg';
    fetch(src).then(function (r) { if (!r.ok) throw new Error('qr'); return r.arrayBuffer(); }).then(function (buf) {
      var ext = /\.jpe?g$/i.test(src) ? 'jpg' : 'png', mime = ext === 'jpg' ? 'image/jpeg' : 'image/png';
      return N.saveFile(new Uint8Array(buf), 'DigitalDelay-payment-QR.' + ext, mime, 'downloads');
    }).then(function (r) {
      $('lk-qrdl').setAttribute('data-saved', (r && r.path) || '1');
      toast(tr('lk.qr.saved'), 3500);
    }).catch(function () { toast(tr('lk.qr.fail'), 3500); });
  }
  function onEye(btn) {
    var inp = $(btn.getAttribute('data-eye')), show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    btn.setAttribute('aria-label', tr(show ? 'lk.hide' : 'lk.show'));
  }
  function logout() {
    core.logout().then(function () { ram = false; return refresh(); });
  }

/* ---------- v2.6: discount code + guide video (screens JS se bante hain) ---------- */
  var CSS = '' +
    '.lk-vid{display:flex!important;align-items:center;justify-content:center;gap:1rem;flex-wrap:wrap;margin:.2rem 0 1.2rem!important;padding:.9rem 1.2rem!important;min-height:6rem;font-size:1.9rem;font-weight:800;text-align:center;line-height:1.25}' +
    '.lk-vid[hidden],.lk-disc [hidden],#lk-player[hidden]{display:none!important}' +
    '.lk-vid svg{width:3rem;height:3rem;flex:0 0 auto}' +
    '.lk-vid span{min-width:0;overflow-wrap:anywhere}' +
    '.lk-vid small{display:block;width:100%;font-size:1.25rem;font-weight:500;opacity:.9}' +
    '.lk-disc{margin:.4rem 0 1rem;padding:1rem;border:.1rem solid var(--sheet-edge,rgba(127,127,127,.5));border-radius:1rem;background:rgba(127,127,127,.1)}' +
    '.lk-dt{font-size:1.6rem;font-weight:800;margin:0 0 .3rem;overflow-wrap:anywhere}' +
    '.lk-drow{display:flex;gap:.6rem;align-items:stretch;margin-top:.5rem}' +
    '.lk-drow input{flex:1 1 auto;min-width:0;width:auto!important;font-size:1.5rem!important}' +
    '.lk-drow .btn{flex:0 0 auto;min-width:0;max-width:45%;font-size:1.5rem;font-weight:800;overflow-wrap:anywhere}' +
    '.lk-dinfo{font-size:1.4rem;font-weight:700;overflow-wrap:anywhere;line-height:1.4}' +
    '.lk-dcalc{margin:.4rem 0;font-size:2.2rem;font-weight:800;letter-spacing:.01em;overflow-wrap:anywhere;text-align:center;direction:ltr}' +
    '.lk-dpay{font-size:1.6rem;font-weight:800;text-align:center;overflow-wrap:anywhere}' +
    '#lk>#lk-player{position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;background:#000;color:#fff}' +
    '#lk-player .lk-ph{flex:0 0 auto;display:flex;justify-content:flex-end;padding:.8rem 1rem;background:#000}' +
    '#lk-player .lk-pc{min-height:4.6rem;padding:.4rem 1.6rem;border-radius:1.1rem;border:.1rem solid rgba(255,255,255,.5);background:rgba(255,255,255,.14);color:#fff;font:inherit;font-size:1.7rem;font-weight:800}' +
    '#lk-player video{flex:1 1 auto;min-height:0;width:100%;background:#000;object-fit:contain}' +
    '#lk-player .lk-pf{margin:0;padding:1rem 1.4rem;font-size:1.5rem;text-align:center;color:#ffb4a8}' +
    'html[data-nl] .lk-dinfo,html[data-nl] .lk-dpay,html[data-nl] .lk-vid{line-height:1.6}';
  var PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9.5 7.6v8.8l7.2-4.4z" fill="currentColor"/></svg>';
  var built = false;
  function buildExtras() {
    if (built) return; built = true;
    var st1 = document.createElement('style'); st1.id = 'lk-extra-css'; st1.textContent = CSS; document.head.appendChild(st1);
    var lockV = $('lk-v-lock'), sub = lockV.querySelector('.lk-sub'), qrbox = lockV.querySelector('.lk-qrbox');
    // 1) video button: guide ke sabse upar
    var vb = document.createElement('button');
    vb.type = 'button'; vb.id = 'lk-vid'; vb.className = 'btn pri wide lk-vid'; vb.hidden = true;
    vb.innerHTML = PLAY + '<span id="lk-vid-t"></span><small id="lk-vid-s"></small>';
    lockV.insertBefore(vb, sub);
    // 2) discount block: QR se pehle
    var d = document.createElement('div'); d.id = 'lk-disc'; d.className = 'lk-disc';
    d.innerHTML = '<div class="lk-dt" id="lk-d-t"></div><p class="lk-small" id="lk-d-h"></p>' +
      '<div class="lk-drow" id="lk-d-form"><input id="lk-d-in" type="text" dir="ltr" spellcheck="false" autocapitalize="characters" autocorrect="off" autocomplete="off"><button class="btn" id="lk-d-go" type="button"></button></div>' +
      '<em class="lk-err lk-gerr" id="lk-e-d" role="alert" hidden></em>' +
      '<div id="lk-d-on" hidden><div class="lk-dinfo" id="lk-d-info"></div><div class="lk-dcalc" id="lk-d-calc" dir="ltr"></div><div class="lk-dpay" id="lk-d-pay"></div><button class="lk-link" id="lk-d-rm" type="button"></button></div>';
    lockV.insertBefore(d, qrbox);
    // 3) player: poori screen
    var pl = document.createElement('div'); pl.id = 'lk-player'; pl.hidden = true; pl.setAttribute('role', 'dialog'); pl.setAttribute('aria-modal', 'true');
    pl.innerHTML = '<div class="lk-ph"><button class="lk-pc" id="lk-pclose" type="button"></button></div><video id="lk-pvid" controls playsinline preload="none"></video><p class="lk-pf" id="lk-pfail" role="alert" hidden></p>';
    $('lk').appendChild(pl);
    vb.addEventListener('click', openPlayer);
    $('lk-pclose').addEventListener('click', closePlayer);
    $('lk-pvid').addEventListener('error', function () { if ($('lk-pvid').getAttribute('src')) { $('lk-pfail').hidden = false; } });
    $('lk-d-go').addEventListener('click', onDiscApply);
    $('lk-d-in').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); onDiscApply(); } });
    $('lk-d-rm').addEventListener('click', onDiscRemove);
  }
  function paintExtras() {
    if (!built) return;
    $('lk-vid-t').textContent = tr('lk.vid.btn'); $('lk-vid-s').textContent = tr('lk.vid.sub');
    $('lk-vid').setAttribute('aria-label', tr('lk.vid.btn') + '. ' + tr('lk.vid.sub'));
    $('lk-vid').hidden = vidOk !== true;
    $('lk-pclose').textContent = tr('lk.vid.close'); $('lk-pclose').setAttribute('aria-label', tr('lk.vid.close'));
    $('lk-pvid').setAttribute('aria-label', tr('lk.vid.aria')); $('lk-pfail').textContent = tr('lk.vid.fail');
    $('lk-d-t').textContent = tr('lk.d.title'); $('lk-d-h').textContent = tr('lk.d.hint');
    $('lk-d-in').setAttribute('placeholder', tr('lk.d.ph')); $('lk-d-in').setAttribute('aria-label', tr('lk.d.title'));
    $('lk-d-go').textContent = tr('lk.d.apply'); $('lk-d-rm').textContent = tr('lk.d.remove');
    var on2 = !!dq;
    $('lk-d-form').hidden = on2; $('lk-d-h').hidden = on2; $('lk-d-on').hidden = !on2;
    if (on2) {
      $('lk-d-info').textContent = tr(dq.type === 'P' ? 'lk.d.infop' : 'lk.d.info', { name: dq.body, value: dq.value });
      $('lk-d-calc').textContent = tr('lk.d.calc', { base: dq.base, off: dq.off, final: dq.final });
      $('lk-d-pay').textContent = tr('lk.d.pay', { final: dq.final });
    }
  }
  function loadDisc() {
    if (!core) return Promise.resolve();
    return core.discount(cfg().price).then(function (q) {
      var ch = JSON.stringify(q) !== JSON.stringify(dq); dq = q;
      if (ch || built) { paintExtras(); if ($('lk-s1')) $('lk-s1').textContent = tr('lk.s1', { price: dq ? dq.final : cfg().price }); }
    });
  }
  var waitTimer = null, waitUntil = 0;
  function stopWait() { if (waitTimer) { clearInterval(waitTimer); waitTimer = null; } }
  /** 5 galat codes ke baad: "N second baad try karo" jo har second ghat-ta hai */
  function showWait(ms) {
    stopWait(); waitUntil = Date.now() + ms;
    var tick = function () {
      var left = Math.ceil((waitUntil - Date.now()) / 1000);
      if (left <= 0) { stopWait(); if (gmsg.d && gmsg.d.k === 'lk.d.e.wait') gmsg.d = null; paintErrs(); return; }
      gmsg.d = { k: 'lk.d.e.wait', p: { sec: left } }; paintErrs();
    };
    tick(); waitTimer = setInterval(tick, 1000);
  }
  function onDiscApply() {
    var text = $('lk-d-in').value;
    core.applyDiscount(text, cfg().price).then(function (r) {
      gmsg.d = null;
      if (r.ok) { stopWait(); dq = r.quote; $('lk-d-in').value = ''; toast(tr('lk.d.ok'), 2500); paintStatic(); return; }
      if (r.why === 'wait') { showWait(r.leftMs); return; }
      var k = r.why === 'empty' ? 'lk.d.e.empty' : r.why === 'bad' ? 'lk.d.e.bad' : r.why === 'expired' ? 'lk.d.e.expired' :
        (L.cleanCode(text) || '').length === L.CODE_CHARS ? 'lk.d.e.act' : 'lk.d.e.format';
      gmsg.d = { k: k }; paintErrs();
    }).catch(function () { gmsg.d = { k: 'lk.e.fail' }; paintErrs(); });
  }
  function onDiscRemove() {
    core.clearDiscount().then(function () { dq = null; gmsg.d = null; paintStatic(); }).catch(function () { /* ignore */ });
  }
  /* guide video: file hai ya nahi, bina codec ke check (fetch). Nahi mili to button chhupa rehta hai. */
  function videoSrc() { return cfg().guideVideo || 'media/lock-guide.mp4'; }
  function probeVideo() {
    if (vidOk !== null) { paintExtras(); return; }
    var done = function (ok) { vidOk = !!ok; paintExtras(); };
    try {
      fetch(videoSrc(), { headers: { Range: 'bytes=0-0' } }).then(function (r) {
        var ct = (r.headers && r.headers.get && r.headers.get('content-type')) || '';
        var good = r.ok && (!ct || /video|octet-stream|mp4/i.test(ct));
        try { if (r.body && r.body.cancel) r.body.cancel(); } catch (e) { /* ignore */ }
        done(good);
      }).catch(function () { done(false); });
    } catch (e) { done(false); }
  }
  function openPlayer() {
    var pl = $('lk-player'), v = $('lk-pvid');
    $('lk-pfail').hidden = true;
    v.setAttribute('src', videoSrc());
    pl.hidden = false;
    try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () { /* user play dabayega */ }); } catch (e) { /* ignore */ }
    try { $('lk-pclose').focus(); } catch (e) { /* ignore */ }
  }
  function closePlayer() {
    if (!built) return;
    var pl = $('lk-player'); if (!pl || pl.hidden) return;
    var v = $('lk-pvid');
    try { v.pause(); } catch (e) { /* ignore */ }
    v.removeAttribute('src'); try { v.load(); } catch (e) { /* ignore */ }
    pl.hidden = true;
  }

  /* ---------- Profile ---------- */
  var pf = null, pfShow = false;
  function renderProfile() {
    if (!on || !core) return Promise.resolve();
    return core.profile().then(function (p) {
      pf = p; if (!p) return;
      $('pf-user').textContent = p.user;
      $('pf-phone').textContent = p.phone;
      $('pf-pass').textContent = pfShow ? p.pass : '•'.repeat(Math.min(Math.max(p.pass.length, 6), 14));
      var e = $('pf-eye'); e.setAttribute('aria-pressed', pfShow ? 'true' : 'false'); e.setAttribute('aria-label', tr(pfShow ? 'lk.hide' : 'lk.show'));
      $('pf-code').textContent = p.code || tr('lk.pf.nocode');
      $('pf-code-copy').hidden = !p.code;
      $('pf-dev').textContent = p.device;
      $('pf-status').textContent = tr(p.activated ? 'lk.pf.act' : 'lk.pf.notact');
    });
  }
  function openProfile() { pfShow = false; return renderProfile(); }

  /* ---------- start ---------- */
  function buildLangs() {
    var box = $('lk-langs'); box.innerHTML = '';
    I.LANGS.forEach(function (l) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'lbtn'; b.dataset.lang = l.code;
      b.setAttribute('lang', l.html); b.setAttribute('dir', l.dir); b.textContent = l.name;
      b.setAttribute('aria-pressed', I.get() === l.code ? 'true' : 'false');
      if (I.get() === l.code) b.classList.add('sel');
      b.addEventListener('click', function () { if (opts.setLanguage) opts.setLanguage(l.code); else I.set(l.code); });
      box.appendChild(b);
    });
  }

  function wire() {
    buildExtras();
    buildLangs();
    $('lk-v-account').addEventListener('submit', onAccount);
    $('lk-v-login').addEventListener('submit', onLogin);
    $('lk-v-forgot').addEventListener('submit', onForgot);
    $('lk-forgot').addEventListener('click', function () { setView('forgot'); });
    $('lk-f-back').addEventListener('click', function () { setView('login'); });
    $('lk-act').addEventListener('click', onActivate);
    $('lk-wa').addEventListener('click', onWhatsApp);
    $('lk-qrdl').addEventListener('click', onQrDownload);
    $('lk-out').addEventListener('click', logout);
    $('lk-x').addEventListener('click', closeTrialScreen);
    $('lktrial').addEventListener('click', function () { userOpen = true; refresh(); });
    $('pf-logout').addEventListener('click', logout);
    $('pf-eye').addEventListener('click', function () { pfShow = !pfShow; renderProfile(); });
    copyBtn($('lk-dev-copy'), function () { return L.formatDevice(device); });
    copyBtn($('pf-dev-copy'), function () { return L.formatDevice(device); });
    copyBtn($('pf-code-copy'), function () { return pf && pf.code; });
    var eyes = document.querySelectorAll('.lk-eye');
    for (var i = 0; i < eyes.length; i++) eyes[i].addEventListener('click', function (e) { onEye(e.currentTarget); });
    var qr = $('lk-qr');
    qr.addEventListener('error', function () { qr.setAttribute('data-bad', '1'); });
    I.onChange(function () {
      buildLangs();
      if (shown) paintStatic();
      if (on) { var b = $('pf-eye'); if (b && !$('sheet-profile').classList.contains('open')) return; renderProfile(); }
    });
  }

  function init(o) {
    opts = o || {};
    busyFn = typeof opts.busy === 'function' ? opts.busy : null;
    if (inited) return readyP;
    inited = true;
    readyP = detect().then(function (d) {
      on = !!d.on;
      if (!on) { paintFooter(); return 'off'; }
      device = d.dev || '';
      core = L.create(d.store, { publicKey: cfg().publicKey, discountSecret: cfg().discountSecret, device: function () { return Promise.resolve(device); } });
      wire(); paintStatic();
      pollT = setInterval(function () { refresh().catch(function () { /* ignore */ }); }, TRIAL_POLL_MS);
      if (root.document) root.document.addEventListener('visibilitychange', function () { if (!root.document.hidden) refresh().catch(function () { /* ignore */ }); });
      return refresh();
    }).catch(function () { on = false; paintFooter(); return 'off'; });
    return readyP;
  }

  /** engine / recording start karne se pehle: activate nahi to roko (nahi to true) */
  function gate() {
    if (!on) return true;
    if (st === 'open') return true;
    if (trialLive()) return true;   // 24 ghante ka trial: app poori chalegi
    toast(tr('lk.locked.toast'), 2500);
    if (core) refresh();
    return false;
  }
  /** Android back: forgot -> login; baaki screens par back se app me nahi ghusna (false = native Exit box) */
  function back() {
    if (!shown) return false;
    if (built && !$('lk-player').hidden) { closePlayer(); return true; }
    if (view === 'forgot') { setView('login'); return true; }
    if (userOpen && trialLive()) { closeTrialScreen(); return true; }
    return false;
  }

  root.DDLockUI = {
    init: init, gate: gate, back: back, refresh: refresh, openProfile: openProfile, renderProfile: renderProfile,
    enabled: function () { return on; }, isOpen: function () { return shown; }, state: function () { return st; },
    view: function () { return view; }, core: function () { return core; }, device: function () { return device; },
    ready: function () { return readyP; }, discount: function () { return dq; }, videoShown: function () { return built && !$('lk-vid').hidden; }
  };
})(typeof self !== 'undefined' ? self : this);
