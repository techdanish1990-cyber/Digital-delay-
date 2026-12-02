/* WAV encoder: 16-bit PCM, stereo. Browser + Node dono me chalta hai. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DDWav = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* limiter: 0.9 tak seedha, uske upar narm (tanh) 1.0 ke neeche. Float se shuru, aakhir me integer. */
  function lim(x) { var a = Math.abs(x); if (a <= 0.9) return x; var y = 0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1); return x < 0 ? -y : y; }
  function clamp16(x) {
    x = lim(x);
    return x < 0 ? Math.round(x * 32768) : Math.round(x * 32767);
  }
  function clamp24(x) {
    x = lim(x);
    return x < 0 ? Math.round(x * 8388608) : Math.round(x * 8388607);
  }

  /**
   * channels: array of Float32Array (1 ya 2 channel). Mono ho to dono side same.
   * Returns Uint8Array (44-byte header + PCM16 stereo interleaved).
   */
  function encodeWav(channels, sampleRate, bits) {
    if (!channels || !channels.length) throw new Error('no-channels');
    var b = bits === 24 ? 24 : 16, bps = b / 8, fr = bps * 2;      // 16 ya 24 bit, stereo
    var L = channels[0];
    var R = channels.length > 1 ? channels[1] : channels[0];
    var n = Math.min(L.length, R.length);
    var dataBytes = n * fr;
    var buf = new ArrayBuffer(44 + dataBytes);
    var v = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + dataBytes, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * fr, true);
    v.setUint16(32, fr, true); v.setUint16(34, b, true);
    str(36, 'data'); v.setUint32(40, dataBytes, true);
    var o = 44, cv = b === 24 ? clamp24 : clamp16;
    for (var i = 0; i < n; i++) {
      if (b === 24) {
        var a = cv(L[i]), c = cv(R[i]);
        v.setUint8(o, a & 255); v.setUint8(o + 1, (a >> 8) & 255); v.setUint8(o + 2, (a >> 16) & 255); o += 3;
        v.setUint8(o, c & 255); v.setUint8(o + 1, (c >> 8) & 255); v.setUint8(o + 2, (c >> 16) & 255); o += 3;
      } else {
        v.setInt16(o, cv(L[i]), true); o += 2;
        v.setInt16(o, cv(R[i]), true); o += 2;
      }
    }
    return new Uint8Array(buf);
  }

  /** AudioBuffer-jaisa object (numberOfChannels, getChannelData, sampleRate) se WAV */
  function audioBufferToWav(ab, bits) {
    var ch = [];
    for (var c = 0; c < Math.min(2, ab.numberOfChannels); c++) ch.push(ab.getChannelData(c));
    return encodeWav(ch, ab.sampleRate, bits);
  }

  /** Uint8Array -> base64 (chunk me, bade data ke liye safe) */
  function toBase64(u8) {
    var CH = 0x8000, s = '';
    for (var i = 0; i < u8.length; i += CH) {
      s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + CH, u8.length)));
    }
    return (typeof btoa === 'function') ? btoa(s) : Buffer.from(s, 'binary').toString('base64');
  }

  return { encodeWav: encodeWav, audioBufferToWav: audioBufferToWav, toBase64: toBase64, lim: lim };
});
