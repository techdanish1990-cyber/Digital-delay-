/* Trial + plan ka hisaab (saaf logic, DOM nahi). Android me asli trial/purchase check native (DDLicensePlugin) karta hai;
   yahan ka trial-hisaab sirf browser fallback + test ke liye hai (native DDTrial.java ka jodi). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.DDLicense = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TRIAL_MS = 24 * 60 * 60 * 1000;
  var PLANS = [
    { key: 'monthly',  id: 'dd_monthly_99',    type: 'subs',  inr: 99 },
    { key: 'yearly',   id: 'dd_yearly_999',    type: 'subs',  inr: 999 },
    { key: 'lifetime', id: 'dd_lifetime_4999', type: 'inapp', inr: 4999 }
  ];
  function planById(id) { for (var i = 0; i < PLANS.length; i++) if (PLANS[i].id === id) return PLANS[i]; return null; }

  /** cfg: {paywall}. st: native/fallback status {leftMs, expired, plan}. -> {mode: off|unknown|purchased|trial|expired, locked, plan, leftMs} */
  function decide(cfg, st) {
    if (!cfg || !cfg.paywall) return { mode: 'off', locked: false, plan: '', leftMs: 0 };
    if (!st) return { mode: 'unknown', locked: false, plan: '', leftMs: 0 };
    var okPlan = ['monthly', 'yearly', 'lifetime'].indexOf(st.plan) >= 0;
    if (!okPlan) st = { leftMs: st.leftMs, expired: st.expired, plan: '' };
    if (st.plan) return { mode: 'purchased', locked: false, plan: st.plan, leftMs: 0 };
    var left = Math.max(0, +st.leftMs || 0);
    if (st.expired || left <= 0) return { mode: 'expired', locked: true, plan: '', leftMs: 0 };
    return { mode: 'trial', locked: false, plan: '', leftMs: left };
  }

  /** ms -> {h, m} (kam se kam 1 min dikhao jab tak trial chal raha ho) */
  function fmtLeft(ms) {
    var mins = Math.max(1, Math.ceil(ms / 60000));
    return { h: Math.floor(mins / 60), m: mins % 60 };
  }

  /** Browser fallback: trial ki ghadi. store = {get(k), set(k, v)}. Native DDTrial jaisa: ghadi sirf aage badhti hai,
      aur 'used' (uptime se gina hua) alag se jodta hai, taaki date peeche karne se trial na badhe. */
  function trialStep(store, now, boot) {
    var raw = store.get('lic');
    var s = null;
    if (raw) { try { s = JSON.parse(raw); } catch (e) { s = 'bad'; } }
    var fresh = false;
    if (!s) { s = { f: now, l: now, u: 0, e: boot }; fresh = true; }
    if (s === 'bad' || typeof s !== 'object' || [s.f, s.l, s.u, s.e].some(function (x) { return typeof x !== 'number' || !isFinite(x); })) {
      return { first: 0, lastSeen: 0, leftMs: 0, expired: true, tampered: true, rolledBack: false, fresh: false };
    }
    var rolledBack = !fresh && now < s.l;
    var eff = Math.max(now, s.l), used = s.u;
    if (!fresh) {
      if (boot >= s.e) used += boot - s.e;
      else used += (now >= s.l) ? Math.max(boot, now - s.l) : boot;
    }
    var elapsed = Math.max(eff - s.f, used);
    store.set('lic', JSON.stringify({ f: s.f, l: eff, u: used, e: boot }));
    var left = Math.max(0, TRIAL_MS - elapsed);
    return { first: s.f, lastSeen: eff, leftMs: left, expired: left <= 0, tampered: false, rolledBack: rolledBack, fresh: fresh };
  }

  return { TRIAL_MS: TRIAL_MS, PLANS: PLANS, planById: planById, decide: decide, fmtLeft: fmtLeft, trialStep: trialStep };
});
