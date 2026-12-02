/* v2.8.0: Community presets (online). Ek hi jagah server ka address hai: PRESETS_SERVER_URL.
   Yahan sirf logic hai (sanitize, client, Hinglish error). HTTP native DDPresets plugin karta hai (HTTPS GET). Kuch bhi eval nahi hota. */
(function (root) {
  'use strict';

  /* ONE config constant. Server URL yahin swap hoga (REPORT.md me steps). */
  var PRESETS_SERVER_URL = 'https://script.google.com/macros/s/AKfycbwto9nLZWHZcJWBWP4mOS2mf4aug3936RnNlar1voEiVg6HDlDHnfl8evNBq5XA4DRN/exec';

  var NAME_MAX = 40, AUTHOR_MAX = 30, DATA_MAX = 3000, LIST_MAX = 50, MODE_MAX = 5;
  var DEFAULT_AUTHOR = 'Anonymous';
  var ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

  /* Sirf wahi keys jo app.js snap() banata hai. Koi aur key aaye to ignore. */
  var NUM_KEYS = { elevel: [0, 10], fback: [0, 10], dtime: [0, 10], elevel2: [0, 10], fback2: [0, 10], dtime2: [0, 10] };
  var MODE_KEYS = { mode: 1, mode2: 1 };
  var BOOL_KEYS = { on: 1, hold: 1, dual: 1, pp: 1 };
  var NEEDED = ['elevel', 'fback', 'dtime', 'mode'];

  function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  function clampNum(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* Text: control characters out, spaces trimmed, cut by characters (not bytes) */
  function cleanText(s, max) {
    if (typeof s !== 'string') return '';
    var t = s.replace(/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
    var chars = Array.from(t);
    return chars.length > max ? chars.slice(0, max).join('') : t;
  }

  /* JSON parse with no eval. Bad input gives null. */
  function parseJsonSafe(text) {
    if (typeof text !== 'string' || text.length === 0 || text.length > 20000) return null;
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  /* One preset (the snap() format). Unknown keys dropped, numbers clamped, wrong types dropped. Null if the core numbers are missing. */
  function sanitizePreset(raw) {
    if (!isPlainObject(raw)) return null;
    var out = {};
    var k, v;
    for (k in NUM_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
      v = raw[k];
      if (typeof v !== 'number' || !isFinite(v)) continue;
      out[k] = clampNum(v, NUM_KEYS[k][0], NUM_KEYS[k][1]);
    }
    for (k in MODE_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
      v = raw[k];
      if (typeof v !== 'number' || !isFinite(v)) continue;
      out[k] = clampNum(Math.round(v), 0, MODE_MAX);
    }
    for (k in BOOL_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
      if (typeof raw[k] === 'boolean') out[k] = raw[k];
    }
    for (var i = 0; i < NEEDED.length; i++) if (!(NEEDED[i] in out)) return null;
    return out;
  }

  /* Data from the server: a JSON string (or already an object). Null when broken. */
  function sanitizeData(data) {
    var obj = typeof data === 'string' ? parseJsonSafe(data) : data;
    return sanitizePreset(obj);
  }

  /* One list row from the server */
  function sanitizeItem(raw) {
    if (!isPlainObject(raw) || typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return null;
    var dl = typeof raw.downloads === 'number' && isFinite(raw.downloads) ? Math.max(0, Math.min(1e9, Math.floor(raw.downloads))) : 0;
    var t = typeof raw.t === 'number' && isFinite(raw.t) ? raw.t : 0;
    return {
      id: raw.id,
      name: cleanText(raw.name, NAME_MAX) || '(bina naam)',
      author: cleanText(raw.author, AUTHOR_MAX) || DEFAULT_AUTHOR,
      downloads: dl,
      t: t
    };
  }

  /* List answer: {"ok":true,"items":[...]} */
  function sanitizeList(obj) {
    if (!isPlainObject(obj) || obj.ok !== true || !Array.isArray(obj.items)) return null;
    var out = [];
    for (var i = 0; i < obj.items.length && out.length < LIST_MAX; i++) {
      var it = sanitizeItem(obj.items[i]);
      if (it) out.push(it);
    }
    return out;
  }

  /* Get answer: {"ok":true,name,author,data} */
  function sanitizeGet(obj) {
    if (!isPlainObject(obj) || obj.ok !== true) return null;
    var p = sanitizeData(obj.data);
    if (!p) return null;
    return { name: cleanText(obj.name, NAME_MAX) || '(bina naam)', author: cleanText(obj.author, AUTHOR_MAX) || DEFAULT_AUTHOR, p: p };
  }

  /* Publish input check. Returns {ok, name, author, data} or {ok:false, code:'bad'} */
  function preparePublish(name, author, p) {
    var n = cleanText(name, NAME_MAX);
    if (!n) return { ok: false, code: 'bad' };
    var a = cleanText(author, AUTHOR_MAX) || DEFAULT_AUTHOR;
    var clean = sanitizePreset(p);
    if (!clean) return { ok: false, code: 'bad' };
    var data = JSON.stringify(clean);
    if (data.length > DATA_MAX) return { ok: false, code: 'bad' };
    return { ok: true, name: n, author: a, data: data };
  }

  /* Hinglish messages for the member. No raw error text, no internal names. */
  var MSG = {
    offline: 'Internet nahi chal raha. Connection check karke phir try karein.',
    limit: 'Aaj ki publish limit khatam ho gayi (din me limit hai). Kal phir try karein.',
    bad: 'Server ne ye preset qabool nahi kiya. Naam ya preset check karke phir try karein.',
    server: 'Abhi server se baat nahi ho paayi. Thodi der baad phir try karein.',
    notset: 'Community presets abhi set nahi hue hain.'
  };
  function errorText(code) { return MSG[code] || MSG.server; }

  function isConfigured() { return typeof PRESETS_SERVER_URL === 'string' && /^https:\/\//.test(PRESETS_SERVER_URL) && PRESETS_SERVER_URL.indexOf('PLACEHOLDER') < 0; }

  /* Client. bridge.request(baseUrl, action, params) -> Promise<{status, body}> (native plugin; status -1 = no network).
     Every method resolves with a sanitized value or rejects with {code}. */
  function createClient(bridge, baseUrl) {
    var base = baseUrl === undefined ? PRESETS_SERVER_URL : baseUrl;
    function call(action, params) {
      if (!bridge || typeof bridge.request !== 'function') return Promise.reject({ code: 'server' });
      if (!/^https:\/\//.test(base || '')) return Promise.reject({ code: 'notset' });
      return Promise.resolve().then(function () { return bridge.request(base, action, params || {}); }).then(function (res) {
        if (!res || res.status === -1) throw { code: 'offline' };
        var obj = parseJsonSafe(res.body);
        if (res.status !== 200 || !isPlainObject(obj)) throw { code: 'server' };
        if (obj.ok !== true) throw { code: obj.err === 'limit' ? 'limit' : (obj.err === 'bad' ? 'bad' : 'server') };
        return obj;
      });
    }
    return {
      list: function (q) {
        return call('list', { q: cleanText(q || '', 40) }).then(function (obj) {
          var items = sanitizeList(obj);
          if (!items) throw { code: 'server' };
          return items;
        });
      },
      get: function (id) {
        if (typeof id !== 'string' || !ID_RE.test(id)) return Promise.reject({ code: 'bad' });
        return call('get', { id: id }).then(function (obj) {
          var r = sanitizeGet(obj);
          if (!r) throw { code: 'server' };
          return r;
        });
      },
      publish: function (name, author, p) {
        var pr = preparePublish(name, author, p);
        if (!pr.ok) return Promise.reject({ code: 'bad' });
        return call('publish', { name: pr.name, author: pr.author, data: pr.data }).then(function (obj) {
          if (typeof obj.id !== 'string' || !ID_RE.test(obj.id)) throw { code: 'server' };
          return obj.id;
        });
      }
    };
  }

  var api = {
    PRESETS_SERVER_URL: PRESETS_SERVER_URL,
    NAME_MAX: NAME_MAX, AUTHOR_MAX: AUTHOR_MAX, DATA_MAX: DATA_MAX, LIST_MAX: LIST_MAX, DEFAULT_AUTHOR: DEFAULT_AUTHOR,
    cleanText: cleanText, parseJsonSafe: parseJsonSafe, sanitizePreset: sanitizePreset, sanitizeData: sanitizeData,
    sanitizeItem: sanitizeItem, sanitizeList: sanitizeList, sanitizeGet: sanitizeGet, preparePublish: preparePublish,
    errorText: errorText, isConfigured: isConfigured, createClient: createClient
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DDCommunity = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
