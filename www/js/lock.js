/* Lock (offline account + activation code) ka dimaag. UI se alag, taaki Node me test ho sake.
   - Account: phone + username + password, sirf customer ke phone me (kahin upload nahi).
   - Activation code: Ed25519 signature, message = username(chhota) + "|" + DeviceID. App ke paas sirf PUBLIC key hai.
   - Discount code (v2.6.1): chhota code NAAM10-K7Q2, 4 akshar ki jaanch = HMAC-SHA256 ke pehle 20 bit. Activation (Ed25519) se bilkul alag, kabhi mix nahi hota.
   - Same file tools/code-generator.html me bhi andar daali jaati hai (build-generator.js), taaki dono taraf ek hi format rahe. */
(function (root, factory) {
  var ED = (typeof module === 'object' && module.exports) ? require('./ed25519.js') : root.DDEd25519;
  var api = factory(ED);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DDLock = api;
})(typeof self !== 'undefined' ? self : this, function (ED) {
  'use strict';

  var ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // Crockford base32 (I, L, O, U nahi)
  var CODE_CHARS = 103;                              // 64 bytes = 512 bit -> 103 akshar
  var GROUP = 5;
  var MAX_TRIES = 5, LOCK_MS = 5 * 60 * 1000;

  /* ---------- input saaf karna / jaanchna ---------- */
  function normUser(u) { return String(u == null ? '' : u).trim().toLowerCase(); }
  function userOk(u) { return /^[a-z0-9._]{3,20}$/.test(normUser(u)); }
  function normPhone(p) { return String(p == null ? '' : p).replace(/[\s\-().]/g, ''); }
  function phoneOk(p) { return /^\+?[0-9]{8,15}$/.test(normPhone(p)); }
  function phoneDigits(p) { return normPhone(p).replace(/\D/g, ''); }
  function passOk(p) { p = String(p == null ? '' : p); return p.length >= 6 && p.length <= 64; }

  function canonDevice(d) { return String(d == null ? '' : d).toUpperCase().replace(/[^0-9A-F]/g, ''); }
  function deviceOk(d) { return canonDevice(d).length === 16; }
  function formatDevice(d) { var c = canonDevice(d); return c.replace(/(.{4})(?=.)/g, '$1-'); }
  function message(user, dev) { return normUser(user) + '|' + canonDevice(dev); }

  /* ---------- code <-> bytes ---------- */
  function groupCode(s) { var o = []; for (var i = 0; i < s.length; i += GROUP) o.push(s.substr(i, GROUP)); return o.join('-'); }
  function encodeCode(bytes) {
    var out = '', acc = 0, bits = 0;
    for (var i = 0; i < bytes.length; i++) {
      acc = (acc << 8) | bytes[i]; bits += 8;
      while (bits >= 5) { out += ALPHA.charAt((acc >> (bits - 5)) & 31); bits -= 5; }
      acc &= (1 << bits) - 1;
    }
    if (bits > 0) out += ALPHA.charAt((acc << (5 - bits)) & 31);
    return groupCode(out);
  }
  /** customer ka paste kiya text -> saaf akshar (galat akshar mile to null) */
  function cleanCode(text) {
    var s = String(text == null ? '' : text).toUpperCase().replace(/[^0-9A-Z]/g, '');
    s = s.replace(/O/g, '0').replace(/[IL]/g, '1');
    for (var i = 0; i < s.length; i++) if (ALPHA.indexOf(s.charAt(i)) < 0) return null;
    return s;
  }
  function decodeCode(text) {
    var s = cleanCode(text);
    if (!s || s.length !== CODE_CHARS) return null;
    var out = [], acc = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      acc = (acc << 5) | ALPHA.indexOf(s.charAt(i)); bits += 5;
      if (bits >= 8) { out.push((acc >> (bits - 8)) & 255); bits -= 8; acc &= (1 << bits) - 1; }
    }
    if (acc !== 0) return null;                      // bache hue bit zero hone chahiye
    return new Uint8Array(out);
  }
  function prettyCode(text) { var s = cleanCode(text); return s ? groupCode(s) : ''; }

  /* ---------- code banana (sirf generator tool me) aur jaanchna ---------- */
  function makeCode(seedHex, user, dev) {
    if (!userOk(user)) throw new Error('username');
    if (!deviceOk(dev)) throw new Error('device');
    return encodeCode(ED.sign(ED.fromHex(seedHex), message(user, dev)));
  }
  function verifyCode(pubHex, user, dev, text) {
    if (!ED || !ED.supported) return { ok: false, why: 'nobigint' };
    if (!userOk(user) || !deviceOk(dev)) return { ok: false, why: 'input' };
    var sig = decodeCode(text);
    if (!sig) return { ok: false, why: 'format' };
    return ED.verify(ED.fromHex(pubHex), message(user, dev), sig) ? { ok: true } : { ok: false, why: 'bad' };
  }

  /* ---------- discount code (v2.6.1, chhota code) ----------
     Code ki shakl:  NAAM + VALUE            -> TBM10 = 10 percent, TBM50RS = Rs 50 (RS = seedhe rupaye)
                     optional aakhri tareekh -> TBM10-261231 (YYMMDD, us din ke aakhir tak)
                     phir 4 akshar ki jaanch -> TBM10-K7Q2, TBM10-261231-K7Q2
     Jaanch = HMAC-SHA256(secret, "DDD2|NAAM|P|10|20261231|username-ya-*") ke pehle 20 bit, Crockford base32 ke 4 akshar.
     Username wala code customer ko dikhta same hai, par sirf usi username par chalta hai (username jaanch ke andar hai).
     Secret app me bhi hai (offline jaanch ke liye) - APK ko reverse engineer karne wala nikal sakta hai. Yahan ye manzoor hai. */
  var DISC_PREFIX = 'DDD2';
  var DISC_TRIES = 5, DISC_LOCK_MS = 60 * 1000;
  var DISC_BODY = /^([A-Z]{2,12})(\d{1,4})(RS)?$/;

  function sha256(bytes) {
    var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var n = bytes.length, total = ((n + 9 + 63) >> 6) << 6, m = new Uint8Array(total);
    m.set(bytes); m[n] = 0x80;
    var bitsHi = Math.floor(n / 0x20000000), bitsLo = (n << 3) >>> 0;
    m[total - 8] = bitsHi >>> 24; m[total - 7] = (bitsHi >>> 16) & 255; m[total - 6] = (bitsHi >>> 8) & 255; m[total - 5] = bitsHi & 255;
    m[total - 4] = bitsLo >>> 24; m[total - 3] = (bitsLo >>> 16) & 255; m[total - 2] = (bitsLo >>> 8) & 255; m[total - 1] = bitsLo & 255;
    var w = new Array(64);
    function rr(x, k) { return (x >>> k) | (x << (32 - k)); }
    for (var o = 0; o < total; o += 64) {
      for (var i = 0; i < 16; i++) w[i] = ((m[o + 4 * i] << 24) | (m[o + 4 * i + 1] << 16) | (m[o + 4 * i + 2] << 8) | m[o + 4 * i + 3]) | 0;
      for (i = 16; i < 64; i++) {
        var s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var t1 = (h + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        var t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = new Uint8Array(32);
    for (var j = 0; j < 8; j++) { out[4 * j] = H[j] >>> 24; out[4 * j + 1] = (H[j] >>> 16) & 255; out[4 * j + 2] = (H[j] >>> 8) & 255; out[4 * j + 3] = H[j] & 255; }
    return out;
  }
  function asciiBytes(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
  function hexBytes(hex) { var o = new Uint8Array(hex.length >> 1); for (var i = 0; i < o.length; i++) o[i] = parseInt(hex.substr(2 * i, 2), 16); return o; }
  function hmacSha256(key, msg) {
    if (key.length > 64) key = sha256(key);
    var ip = new Uint8Array(64 + msg.length), op = new Uint8Array(96), i;
    for (i = 0; i < 64; i++) { var k = i < key.length ? key[i] : 0; ip[i] = k ^ 0x36; op[i] = k ^ 0x5c; }
    ip.set(msg, 64); op.set(sha256(ip), 64);
    return sha256(op);
  }
  function secretOk(hex) { return /^[0-9a-fA-F]{64}$/.test(String(hex || '')); }

  function discName(n) { return String(n == null ? '' : n).replace(/\s+/g, '').toUpperCase(); }
  function discNameOk(n) { return /^[A-Z]{2,12}$/.test(discName(n)); }
  function discTypeOk(t) { return t === 'F' || t === 'P'; }
  function discValueOk(t, v) { return typeof v === 'number' && v % 1 === 0 && v >= 1 && v <= (t === 'P' ? 99 : 9999); }
  function ymdOk(e) {
    if (e === 0) return true;
    if (typeof e !== 'number' || e % 1 !== 0 || e < 20240101 || e > 20991231) return false;
    var y = Math.floor(e / 10000), m = Math.floor(e / 100) % 100, d = e % 100;
    return m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();
  }
  function todayYmd(ms) { var d = new Date(ms == null ? Date.now() : ms); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
  function discBody(d) { return discName(d.name) + d.value + (d.type === 'F' ? 'RS' : ''); }
  function discMessage(d) {
    return [DISC_PREFIX, discName(d.name), d.type, d.value, d.exp || 0, d.user ? normUser(d.user) : '*'].join('|');
  }
  /** pehle 20 bit -> 4 akshar */
  function discCheck(secretHex, d) {
    var h = hmacSha256(hexBytes(secretHex), asciiBytes(discMessage(d)));
    var v = (h[0] << 12) | (h[1] << 4) | (h[2] >> 4);
    return ALPHA.charAt((v >> 15) & 31) + ALPHA.charAt((v >> 10) & 31) + ALPHA.charAt((v >> 5) & 31) + ALPHA.charAt(v & 31);
  }
  function discCheckFields(d) {
    if (!d || !discNameOk(d.name)) throw new Error('name');
    if (!discTypeOk(d.type)) throw new Error('type');
    if (!discValueOk(d.type, d.value)) throw new Error('value');
    if (!ymdOk(d.exp || 0)) throw new Error('expiry');
    if (d.user && !userOk(d.user)) throw new Error('user');
  }
  function yymmdd(e) { return String(e).slice(2); }
  function discText(d, check) { return discBody(d) + (d.exp ? '-' + yymmdd(d.exp) : '') + '-' + check; }
  /** sirf generator tool me. d = {name, type:'P'|'F', value, exp: YYYYMMDD ya 0, user: '' ya username} */
  function makeDiscount(secretHex, d) {
    if (!secretOk(secretHex)) throw new Error('secret');
    discCheckFields(d);
    var dd = { name: discName(d.name), type: d.type, value: d.value, exp: d.exp || 0, user: d.user ? normUser(d.user) : '' };
    return discText(dd, discCheck(secretHex, dd));
  }
  /** check ke 4 akshar saaf karna (O->0, I/L->1); galat akshar (U waghera) par null */
  function cleanCheck(t) {
    t = String(t).replace(/O/g, '0').replace(/[IL]/g, '1');
    if (t.length !== 4) return null;
    for (var i = 0; i < 4; i++) if (ALPHA.indexOf(t.charAt(i)) < 0) return null;
    return t;
  }
  /** paste/type kiye text me se saare mumkin codes (aas-paas ka text, lowercase, space, extra hyphen sab chalta hai) */
  function parseDiscounts(text) {
    var raw = String(text == null ? '' : text).toUpperCase()
      .replace(/(\d)[\s-]+(RS)(?![A-Z0-9])/g, '$1$2').replace(/(^|[^A-Z0-9])([A-Z]{2,12})[\s-]+(\d)/g, '$1$2$3');
    var tk = raw.split(/[^A-Z0-9]+/).filter(Boolean), out = [];
    for (var i = 0; i < tk.length; i++) {
      var m = DISC_BODY.exec(tk[i]);
      if (!m || (m[2].charAt(0) === '0')) continue;
      var d = { name: m[1], type: m[3] ? 'F' : 'P', value: parseInt(m[2], 10), exp: 0, user: '' }, j = i + 1;
      if (!discValueOk(d.type, d.value)) continue;
      if (tk[j] && /^\d{6}$/.test(tk[j])) { d.exp = parseInt('20' + tk[j], 10); if (!ymdOk(d.exp)) continue; j++; }
      var ck = tk[j] ? cleanCheck(tk[j]) : null;
      if (!ck) continue;
      d.check = ck; d.body = discBody(d); d.code = discText(d, ck);
      out.push(d);
    }
    return out;
  }
  function parseDiscount(text) { return parseDiscounts(text)[0] || null; }
  function discCanon(d) { return d.code || discText(d, d.check); }
  /** jaanch: {ok:true, d} ya {ok:false, why: format|bad|expired|nosecret}. Username galat ho to 'bad' (code ke andar user chhupa hai). */
  function verifyDiscount(secretHex, text, user, today) {
    if (!secretOk(secretHex)) return { ok: false, why: 'nosecret' };
    var cands = parseDiscounts(text);
    if (!cands.length) return { ok: false, why: 'format' };
    var u = userOk(user) ? normUser(user) : '', expired = null;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i], tries = u ? ['', u] : [''];
      for (var t = 0; t < tries.length; t++) {
        var dd = { name: c.name, type: c.type, value: c.value, exp: c.exp, user: tries[t] };
        if (discCheck(secretHex, dd) !== c.check) continue;
        dd.check = c.check; dd.body = c.body; dd.code = c.code;
        if (dd.exp && (today == null ? todayYmd() : today) > dd.exp) { expired = expired || dd; continue; }
        return { ok: true, d: dd };
      }
    }
    return expired ? { ok: false, why: 'expired', d: expired } : { ok: false, why: 'bad', d: cands[0] };
  }
  /** qeemat: percent round hoti hai, Rs 1 se neeche kabhi nahi */
  function discPrice(price, d) {
    price = Number(price);
    var off = d.type === 'P' ? Math.round(price * d.value / 100) : d.value;
    var fin = Math.max(1, price - off);
    return { base: price, off: price - fin, final: fin };
  }
  function discQuote(price, d) {
    var q = discPrice(price, d);
    return { name: d.name, body: discBody(d), type: d.type, value: d.value, exp: d.exp, user: d.user, code: discCanon(d), base: q.base, off: q.off, final: q.final };
  }

  /* ---------- account + activation (store: async get/set/del) ---------- */
  function create(store, cfg) {
    cfg = cfg || {};
    var pub = cfg.publicKey, secret = cfg.discountSecret, getDevice = cfg.device || function () { return Promise.resolve(''); };
    var cache = { act: undefined };
    function readJson(k) { return store.get(k).then(function (v) { if (!v) return null; try { return JSON.parse(v); } catch (e) { return null; } }); }
    function acct() { return readJson('acct'); }
    function now() { return cfg.now ? cfg.now() : Date.now(); }

    function failState() { return readJson('fail').then(function (f) { return f && typeof f === 'object' ? f : { n: 0, until: 0 }; }); }
    function lockedFor(f) { var left = (f.until || 0) - now(); return left > 0 ? left : 0; }
    /** galat try ginna; 5 galat par 5 minute ruko */
    function wrong(f) {
      f.n = (f.n || 0) + 1;
      if (f.n >= MAX_TRIES) { f.n = 0; f.until = now() + LOCK_MS; }
      return store.set('fail', JSON.stringify(f)).then(function () { return f; });
    }
    function clearFail() { return store.del('fail'); }
    function dFail() { return readJson('dfail').then(function (f) { return f && typeof f === 'object' ? f : { n: 0, until: 0 }; }); }
    /** baaki intezaar (ms). Phone ki tareekh peeche karne se 60 second se zyada nahi rukna padta. */
    function dLeft(f) { var left = (f.until || 0) - now(); return left > 0 ? Math.min(left, DISC_LOCK_MS) : 0; }

    function validate(a, needPhone, needUser) {
      var e = {};
      if (needPhone && !phoneOk(a.phone)) e.phone = 'lk.e.phone';
      if (needUser && !userOk(a.user)) e.user = 'lk.e.user';
      if (!passOk(a.pass)) e.pass = 'lk.e.pass';
      else if (a.pass !== a.pass2) e.pass2 = 'lk.e.match';
      return e;
    }

    return {
      MAX_TRIES: MAX_TRIES,
      account: acct,
      hasAccount: function () { return acct().then(function (a) { return !!a; }); },
      createAccount: function (a) {
        a = a || {};
        return acct().then(function (old) {
          if (old) return { ok: false, exists: true, errors: {} };
          var e = validate(a, true, true);
          if (Object.keys(e).length) return { ok: false, errors: e };
          var rec = { u: normUser(a.user), ph: normPhone(a.phone), pw: String(a.pass), t: now() };
          return store.set('acct', JSON.stringify(rec)).then(function () {
            cache.act = undefined;
            return (a.stay === false ? store.del('session') : store.set('session', '1')).then(function () { return { ok: true }; });
          });
        });
      },
      login: function (a) {
        a = a || {};
        return Promise.all([acct(), failState()]).then(function (r) {
          var rec = r[0], f = r[1], left = lockedFor(f);
          if (!rec) return { ok: false, reason: 'noaccount' };
          if (left > 0) return { ok: false, reason: 'locked', leftMs: left };
          if (normUser(a.user) === rec.u && String(a.pass) === rec.pw) {
            return clearFail().then(function () { return (a.stay === false ? store.del('session') : store.set('session', '1')); }).then(function () { return { ok: true }; });
          }
          return wrong(f).then(function (f2) {
            var l2 = lockedFor(f2);
            if (l2 > 0) return { ok: false, reason: 'locked', leftMs: l2 };
            return { ok: false, reason: normUser(a.user) === rec.u ? 'badpw' : 'baduser', triesLeft: MAX_TRIES - f2.n };
          });
        });
      },
      /** password bhool gaye: account wala phone number sahi ho to naya password (username wahi rehta hai, code chalta rahta hai) */
      resetPassword: function (a) {
        a = a || {};
        return Promise.all([acct(), failState()]).then(function (r) {
          var rec = r[0], f = r[1], left = lockedFor(f);
          if (!rec) return { ok: false, reason: 'noaccount' };
          if (left > 0) return { ok: false, reason: 'locked', leftMs: left };
          var e = validate({ pass: a.pass, pass2: a.pass2 }, false, false);
          if (Object.keys(e).length) return { ok: false, errors: e };
          if (!phoneOk(a.phone) || phoneDigits(a.phone) !== phoneDigits(rec.ph)) {
            return wrong(f).then(function (f2) {
              var l2 = lockedFor(f2);
              return l2 > 0 ? { ok: false, reason: 'locked', leftMs: l2 } : { ok: false, reason: 'badphone', triesLeft: MAX_TRIES - f2.n };
            });
          }
          rec.pw = String(a.pass);
          return store.set('acct', JSON.stringify(rec)).then(clearFail).then(function () { return store.set('session', '1'); }).then(function () { return { ok: true }; });
        });
      },
      /* ---- discount code ---- */
      /** 5 galat code par 60 second ruko (store me 'dfail', app band karke kholne par bhi bacha rehta hai) */
      discLockedFor: function () { return dFail().then(dLeft); },
      applyDiscount: function (text, price) {
        return acct().then(function (rec) {
          if (!rec) return { ok: false, why: 'noaccount' };
          if (!String(text || '').replace(/\s+/g, '')) return { ok: false, why: 'empty' };
          return dFail().then(function (f) {
            var left = dLeft(f);
            if (left > 0) return { ok: false, why: 'wait', leftMs: left };
            var v = verifyDiscount(secret, text, rec.u, cfg.today ? cfg.today() : undefined);
            if (v.ok) {
              return store.del('dfail').then(function () { return store.set('disc', discCanon(v.d)); }).then(function () { return { ok: true, quote: discQuote(price, v.d) }; });
            }
            // activation code galti se yahan paste ho gaya / expire code (asli code hai) / secret nahi: galat try nahi ginte
            var actLike = (cleanCode(text) || '').length === CODE_CHARS;
            if ((v.why !== 'bad' && v.why !== 'format') || actLike) return v;
            f.n = (f.n || 0) + 1;
            var res = { ok: false, why: v.why, triesLeft: DISC_TRIES - f.n };
            if (f.n >= DISC_TRIES) { f.n = 0; f.until = now() + DISC_LOCK_MS; res = { ok: false, why: 'wait', leftMs: DISC_LOCK_MS }; }
            return store.set('dfail', JSON.stringify(f)).then(function () { return res; });
          });
        });
      },
      /** saved code abhi bhi sahi hai? (expiry/username dobara check). Sahi nahi to hata dete hain. */
      discount: function (price) {
        return Promise.all([acct(), store.get('disc')]).then(function (r) {
          if (!r[0] || !r[1]) return null;
          var v = verifyDiscount(secret, r[1], r[0].u, cfg.today ? cfg.today() : undefined);
          if (!v.ok) return store.del('disc').then(function () { return null; });
          return discQuote(price, v.d);
        }).catch(function () { return null; });
      },
      clearDiscount: function () { return store.del('disc'); },
      logout: function () { return store.del('session'); },
      loggedIn: function () { return Promise.all([acct(), store.get('session')]).then(function (r) { return !!r[0] && r[1] === '1'; }); },
      lockedLeft: function () { return failState().then(lockedFor); },

      /** pehle se saved code abhi bhi isi username + isi phone ke liye sahi hai? */
      activated: function () {
        return Promise.all([acct(), store.get('act'), getDevice()]).then(function (r) {
          if (!r[0] || !r[1]) return false;
          return verifyCode(pub, r[0].u, r[2], r[1]).ok;
        }).catch(function () { return false; });
      },
      activate: function (text) {
        return Promise.all([acct(), getDevice()]).then(function (r) {
          var rec = r[0], dev = r[1];
          if (!rec) return { ok: false, why: 'noaccount' };
          if (!String(text || '').replace(/[\s\-]/g, '')) return { ok: false, why: 'empty' };
          var v = verifyCode(pub, rec.u, dev, text);
          if (!v.ok) return v;
          return store.set('act', prettyCode(text)).then(function () { return { ok: true }; });
        });
      },
      profile: function () {
        return Promise.all([acct(), store.get('act'), getDevice()]).then(function (r) {
          var rec = r[0]; if (!rec) return null;
          var ok = !!r[1] && verifyCode(pub, rec.u, r[2], r[1]).ok;
          return { user: rec.u, phone: rec.ph, pass: rec.pw, code: ok ? r[1] : '', device: formatDevice(r[2]), activated: ok };
        });
      },
      /** kaunsi screen: account / login / lock / open */
      state: function () {
        var self = this;
        return acct().then(function (rec) {
          if (!rec) return 'account';
          return store.get('session').then(function (s) {
            if (s !== '1') return 'login';
            return self.activated().then(function (a) { return a ? 'open' : 'lock'; });
          });
        });
      }
    };
  }

  /** Customer ko Mustafa ke WhatsApp par bhejne wala message (Mustafa ki bhasha me, taaki wo asaani se padh sake) */
  function waText(price, user, phone, dev, disc) {
    var pay = disc ? disc.final : price;
    return 'Salam Mustafa bhai, maine Digital Delay Max ke Rs ' + pay + ' pay kar diye hain. Payment ka screenshot is message ke saath bhej raha hoon.\n\n' +
      'Username: ' + normUser(user) + '\nPhone: ' + phone + '\nDevice ID: ' + formatDevice(dev) + '\n' +
      (disc ? 'Discount code: ' + disc.code + ' (-Rs ' + disc.off + ')\nPay: Rs ' + disc.final + '\n' : '') +
      '\nPlease activation code bhej dein.';
  }
  function waUrl(number, text) { return 'https://wa.me/' + String(number || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(text); }

  return {
    ALPHA: ALPHA, CODE_CHARS: CODE_CHARS, MAX_TRIES: MAX_TRIES, LOCK_MS: LOCK_MS, DISC_TRIES: DISC_TRIES, DISC_LOCK_MS: DISC_LOCK_MS,
    normUser: normUser, userOk: userOk, normPhone: normPhone, phoneOk: phoneOk, passOk: passOk,
    canonDevice: canonDevice, deviceOk: deviceOk, formatDevice: formatDevice, message: message,
    encodeCode: encodeCode, decodeCode: decodeCode, cleanCode: cleanCode, prettyCode: prettyCode,
    makeCode: makeCode, verifyCode: verifyCode, create: create,
    DISC_PREFIX: DISC_PREFIX, sha256: sha256, hmacSha256: hmacSha256, discName: discName, discNameOk: discNameOk, discCheck: discCheck, ymdOk: ymdOk, todayYmd: todayYmd, discMessage: discMessage,
    makeDiscount: makeDiscount, parseDiscount: parseDiscount, parseDiscounts: parseDiscounts, verifyDiscount: verifyDiscount, discPrice: discPrice, discQuote: discQuote, waText: waText, waUrl: waUrl
  };
});
