/* Paywall: trial ka samay, plans, Restore, aur "trial khatam" par start rokna.
   Direct APK (paywall band) me ye sab chupchap band rehta hai: koi lock nahi, koi Plans button nahi. */
(function (root) {
  'use strict';
  var L = root.DDLicense, N = root.DDNative, I = root.DDI18N;
  var Lic = N && N.license;
  var $ = function (id) { return document.getElementById(id); };
  var FALLBACK_PRICE = { monthly: '₹99', yearly: '₹999', lifetime: '₹4999' };

  var opts = null;
  var st = null;            // last status {paywall, leftMs, expired, plan, ...}
  var stAt = 0;             // performance.now() when st arrived
  var paywallOn = false;    // known after first status
  var prices = {};          // plan id -> price text from Google Play
  var isOpen = false, busy = false;
  var msgKey = null, msgP = null, lastMode = '';
  var timer = null, lastNative = 0;

  function perf() { return (root.performance && performance.now) ? performance.now() : Date.now(); }
  function tr(k, p) { return I.t(k, p); }

  function decision() {
    if (!paywallOn) return L.decide({ paywall: false }, null);
    var s = st ? { leftMs: st.leftMs - (perf() - stAt), expired: st.expired, plan: st.plan } : null;
    return L.decide({ paywall: true }, s);
  }

  /* ---------- status lena ---------- */
  function browserStatus() {
    var cfg = root.DD_CONFIG || {};
    if (!cfg.paywall) return { paywall: false };
    var store = { get: function (k) { try { return localStorage.getItem('dd.' + k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem('dd.' + k, v); } catch (e) { /* ignore */ } } };
    var r = L.trialStep(store, Date.now(), Math.round(perf()));
    return { paywall: true, leftMs: r.leftMs, expired: r.expired, plan: '', billing: false };
  }
  function apply(s) {
    if (!s) return;
    st = s; stAt = perf(); paywallOn = !!s.paywall;
  }
  async function refresh(askPlay) {
    try {
      var s;
      if (Lic) s = askPlay ? await Lic.refresh() : await Lic.status();
      else s = browserStatus();
      apply(s);
    } catch (e) {
      // Native se jawab na mile to kisi ko lock nahi karte (direct customers ko kabhi lock nahi hona chahiye)
      if (!st) { paywallOn = false; }
    }
    lastNative = perf();
    paint(); check();
    return s_ok();
  }
  function s_ok() { return !!st; }

  /* ---------- UI ---------- */
  function leftText(ms) {
    var f = L.fmtLeft(ms);
    return f.h > 0 ? tr('pw.hm', { h: f.h, m: f.m }) : tr('pw.min', { m: f.m });
  }
  function leftShort(ms) {
    var f = L.fmtLeft(ms);
    return f.h > 0 ? tr('pw.hm.c', { h: f.h, m: f.m }) : tr('pw.min.c', { m: f.m });
  }
  function planName(k) { return tr('pw.' + k); }
  function setMsg(key, p) {
    msgKey = key; msgP = p || null;
    var el = $('pw-msg'); if (!el) return;
    el.textContent = key ? tr(key, p) : '';
    el.hidden = !key;
  }
  function paint() {
    var d = decision();
    var show = paywallOn;
    var pill = $('trialpill'); if (pill) { pill.hidden = !(show && d.mode === 'trial'); if (!pill.hidden) { pill.textContent = leftShort(d.leftMs); pill.setAttribute('aria-label', tr('pw.pill', { left: leftText(d.leftMs) })); } }
    var sec = $('plans-sec'); if (sec) sec.hidden = !show;
    var line = $('plans-line');
    if (line && show) line.textContent = d.mode === 'purchased' ? tr('pw.sub.bought', { plan: planName(d.plan) }) : d.mode === 'expired' ? tr('pw.left.exp') : d.mode === 'trial' ? tr('pw.left', { left: leftText(d.leftMs) }) : '';
    var t = $('pw-title'), s = $('pw-sub');
    if (t && s) {
      t.textContent = tr(d.mode === 'expired' ? 'pw.title.expired' : 'pw.title');
      s.textContent = d.mode === 'purchased' ? tr('pw.sub.bought', { plan: planName(d.plan) }) : d.mode === 'expired' ? tr('pw.sub.expired') : tr('pw.sub.trial', { left: leftText(d.leftMs) });
    }
    var cards = document.querySelectorAll('.pw-plan');
    for (var i = 0; i < cards.length; i++) {
      var k = cards[i].dataset.plan, p = L.PLANS.filter(function (x) { return x.key === k; })[0];
      cards[i].querySelector('.pw-pp').textContent = prices[p.id] || FALLBACK_PRICE[k];
      cards[i].classList.toggle('cur', d.mode === 'purchased' && d.plan === k);
      cards[i].disabled = busy;
    }
    var r = $('pw-restore'); if (r) r.disabled = busy;
    if (msgKey) setMsg(msgKey, msgP);
  }
  function loadPrices() {
    if (!Lic) return;
    Lic.products().then(function (r) { if (r && r.prices) { prices = r.prices; paint(); } }, function () { /* fallback prices */ });
  }
  function open() {
    if (!paywallOn || isOpen) return;
    isOpen = true;
    var el = $('pw'); el.hidden = false;
    try { history.pushState({ pw: 1 }, ''); } catch (e) { /* ignore */ }
    setMsg(null); paint(); loadPrices();
    requestAnimationFrame(function () { el.classList.add('show'); });
    var body = $('pw-body'); if (body) body.scrollTop = 0;
  }
  function close(viaBack) {
    if (!isOpen) return;
    isOpen = false;
    var el = $('pw'); el.classList.remove('show'); el.hidden = true;
    if (!viaBack && history.state && history.state.pw) { try { history.back(); } catch (e) { /* ignore */ } }
  }

  /* ---------- gate: start rokna ---------- */
  function gate() {
    var d = decision();
    if (!d.locked) return true;
    if (opts && opts.toast) opts.toast(tr('pw.locked'), 3500);
    open();
    return false;
  }
  /** Trial abhi khatam hua ho aur kuch chal raha ho: use aaram se roko, phir paywall dikhao */
  function check() {
    var d = decision();
    var was = lastMode; lastMode = d.mode;
    paint();
    if (d.locked && was && was !== 'expired') {
      Promise.resolve(opts && opts.onLock ? opts.onLock() : null).then(open, open);
    }
  }

  /* ---------- kharidna / restore ---------- */
  async function buy(planKey) {
    if (busy) return;
    var p = L.PLANS.filter(function (x) { return x.key === planKey; })[0]; if (!p) return;
    busy = true; setMsg('pw.wait'); paint();
    var res = 'unavailable';
    try { if (Lic) { var r = await Lic.buy({ id: p.id }); apply(r); res = r && r.result ? r.result : 'error'; } }
    catch (e) { res = 'error'; }
    busy = false;
    if (res === 'purchased' || res === 'owned') {
      var d = decision();
      if (d.mode === 'purchased') { setMsg(null); if (opts && opts.toast) opts.toast(tr('pw.buy.ok'), 3000); close(); paint(); return; }
      res = 'error';
    }
    setMsg(res === 'pending' ? 'pw.buy.pending' : res === 'canceled' ? 'pw.buy.cancel' : res === 'unavailable' ? 'pw.unavail' : 'pw.buy.fail');
    paint();
  }
  async function restore() {
    if (busy) return;
    busy = true; setMsg('pw.restoring'); paint();
    var ok = false;
    try { if (Lic) { var r = await Lic.refresh(); apply(r); ok = !!(r && r.ok); } else { setMsg('pw.unavail'); busy = false; paint(); return; } }
    catch (e) { ok = false; }
    busy = false;
    var d = decision();
    if (d.mode === 'purchased') { setMsg(null); if (opts && opts.toast) opts.toast(tr('pw.restore.ok'), 3000); close(); paint(); return; }
    setMsg(ok ? 'pw.restore.none' : 'pw.restore.fail');
    paint();
  }

  function init(o) {
    opts = o || {};
    var cards = document.querySelectorAll('.pw-plan');
    for (var i = 0; i < cards.length; i++) cards[i].addEventListener('click', function (e) { buy(e.currentTarget.dataset.plan); });
    $('pw-restore').addEventListener('click', restore);
    $('pw-close').addEventListener('click', function () { close(); });
    $('b-plans').addEventListener('click', function () { if (opts.closeSheet) opts.closeSheet(); open(); });
    $('trialpill').addEventListener('click', open);
    I.onChange(function () { paint(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(false); });
    window.addEventListener('focus', function () { refresh(false); });
    timer = setInterval(function () {
      if (perf() - lastNative > 60000) refresh(false); else check();
    }, 10000);
    // Launch par: pehle status, phir Play se poochho (uninstall/reinstall ke baad purchase wapas aa jaye)
    return refresh(false).then(function () {
      lastMode = decision().mode;
      if (paywallOn && Lic) { return refresh(true).then(function () { lastMode = decision().mode; if (decision().locked) open(); }); }
      if (decision().locked) open();
    });
  }

  root.DDPaywall = {
    init: init, gate: gate, open: open, close: close, refresh: refresh, restore: restore, buy: buy,
    isOpen: function () { return isOpen; }, enabled: function () { return paywallOn; },
    snapshot: function () { return decision(); }, tick: check
  };
})(typeof self !== 'undefined' ? self : this);
