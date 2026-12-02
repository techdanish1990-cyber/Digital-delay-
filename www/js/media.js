/* File Echo: audio YA video file kholna. Video ho to uska awaaz wala hissa nikalta hai.
   Pehle browser ka decodeAudioData (chhoti file), badi file ya fail hone par phone ka apna decoder (DDMedia plugin,
   thoda thoda karke, memory bhar nahi). Browser + Node dono me chalta hai (test ke liye). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DDMedia = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_VIDEO_SEC = 600;                     // video se nikli awaaz: 10 min tak
  var WEB_MAX_BYTES = 25 * 1024 * 1024;        // isse badi video seedha phone ke decoder se
  var NATIVE_MAX_BYTES = 2000 * 1024 * 1024;   // isse badi file nahi
  var UP_CHUNK = 3 * 65536;                    // 192 KB, 3 ka multiple => base64 saaf
  var DOWN_CHUNK = 196608;                     // 4 se divide hota hai => poore frame
  var VIDEO_EXT = /\.(mp4|m4v|mov|3gp|3gpp|3g2|mkv|webm|avi|ts|mts|m2ts|flv|wmv|mpg|mpeg)$/i;

  function isVideo(f) {
    if (!f) return false;
    var t = String(f.type || '').toLowerCase();
    if (t.indexOf('video/') === 0) return true;
    if (t.indexOf('audio/') === 0) return false;
    return VIDEO_EXT.test(String(f.name || ''));
  }
  function fail(code, extra) { return Object.assign(new Error(code), { code: code }, extra || {}); }

  function toB64(u8) {
    var s = '', step = 0x8000;
    for (var i = 0; i < u8.length; i += step) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + step, u8.length)));
    return btoa(s);
  }
  function fromB64(b64) {
    var s = atob(b64), n = s.length, u8 = new Uint8Array(n);
    for (var i = 0; i < n; i++) u8[i] = s.charCodeAt(i);
    return u8;
  }

  /* native plugin ka reject code -> hamara error */
  function mapNativeErr(e) {
    var m = String((e && (e.code || e.message)) || e || '');
    if (m.indexOf('noaudio') === 0) return fail('noaudio');
    if (m.indexOf('toolong') === 0) { var sec = parseInt((m.split('|')[1] || '0'), 10) || 0; return fail('toolong', { seconds: sec }); }
    if (m.indexOf('space') === 0) return fail('big');
    return fail('bad');
  }

  /* phone ke decoder se: file -> (thoda thoda bhej kar) -> WAV -> (thoda thoda padh kar) -> AudioBuffer */
  async function viaNative(file, ctx, nat, opts) {
    var maxSec = opts.maxSec || MAX_VIDEO_SEC, stage = opts.onStage || function () {};
    if (file.size > NATIVE_MAX_BYTES) throw fail('big');
    var id = null;
    try {
      var h;
      try { h = await nat.begin({ size: file.size }); } catch (e) { throw mapNativeErr(e); }
      id = h.id;
      stage('upload');
      try {
        for (var off = 0; off < file.size; off += UP_CHUNK) {
          var piece = new Uint8Array(await file.slice(off, Math.min(off + UP_CHUNK, file.size)).arrayBuffer());
          await nat.append({ id: id, data: toB64(piece) });
        }
      } catch (e) { throw mapNativeErr(e); }
      stage('extract');
      var info;
      try { info = await nat.extract({ id: id, maxSec: maxSec }); } catch (e) { throw mapNativeErr(e); }
      if (!info || !(info.frames > 0) || !(info.rate > 0)) throw fail('noaudio');
      if (info.frames / info.rate > maxSec * 1.05) throw fail('toolong', { seconds: Math.round(info.frames / info.rate) });
      var ch = info.channels === 2 ? 2 : 1, buf = ctx.createBuffer(ch, info.frames, info.rate);
      var L = buf.getChannelData(0), R = ch === 2 ? buf.getChannelData(1) : null, pos = 0, byteOff = 0;
      while (pos < info.frames) {
        var r;
        try { r = await nat.read({ id: id, offset: byteOff, length: DOWN_CHUNK }); } catch (e) { throw mapNativeErr(e); }
        var u8 = fromB64(r.data || '');
        if (!u8.length) break;
        var frames = Math.floor(u8.length / (2 * ch));
        var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        for (var i = 0; i < frames && pos + i < info.frames; i++) {
          L[pos + i] = dv.getInt16(i * 2 * ch, true) / 32768;
          if (R) R[pos + i] = dv.getInt16(i * 2 * ch + 2, true) / 32768;
        }
        pos += frames; byteOff += frames * 2 * ch;
      }
      if (pos < info.frames * 0.98) throw fail('bad');
      return buf;
    } finally {
      if (id) { try { await nat.release({ id: id }); } catch (e) { /* ignore */ } }
    }
  }

  /**
   * file: File. ctx: AudioContext. opts: { native: plugin|null, maxSec, onStage(name), webMaxBytes }.
   * Returns Promise<AudioBuffer>. Reject: Error with .code = noaudio | toolong (.seconds) | big | bad
   */
  async function open(file, ctx, opts) {
    opts = opts || {};
    var nat = opts.native || null, video = isVideo(file), maxSec = opts.maxSec || MAX_VIDEO_SEC;
    var webMax = opts.webMaxBytes != null ? opts.webMaxBytes : WEB_MAX_BYTES;
    var tryWeb = !video || file.size <= webMax || !nat;
    if (tryWeb) {
      try {
        var ab = await file.arrayBuffer();
        var buf = await new Promise(function (res, rej) {
          var p = ctx.decodeAudioData(ab, res, rej);
          if (p && typeof p.catch === 'function') p.catch(function () { /* already handled through rej */ });
        });
        if (video && buf.duration > maxSec) throw fail('toolong', { seconds: Math.round(buf.duration) });
        return buf;
      } catch (e) {
        if (e && e.code === 'toolong') throw e;
        /* neeche phone ke decoder ko mauka */
      }
    }
    if (nat) return viaNative(file, ctx, nat, opts);
    throw fail('bad');
  }

  return { open: open, isVideo: isVideo, viaNative: viaNative, toB64: toB64, fromB64: fromB64, mapNativeErr: mapNativeErr,
           MAX_VIDEO_SEC: MAX_VIDEO_SEC, WEB_MAX_BYTES: WEB_MAX_BYTES, NATIVE_MAX_BYTES: NATIVE_MAX_BYTES };
});
