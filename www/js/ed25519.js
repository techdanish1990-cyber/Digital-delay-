/* Ed25519 (RFC 8032) + SHA-512, sirf pure JavaScript (BigInt). Koi library nahi, internet nahi.
   App sirf VERIFY karta hai (public key se). Sign karne ka kaam sirf tools/code-generator.html me hota hai.
   Same file Node tests me bhi chalti hai (Node crypto ke Ed25519 se cross-check hota hai). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DDEd25519 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var HAS_BIGINT = typeof BigInt === 'function';
  if (!HAS_BIGINT) return { supported: false };

  /* ---------- SHA-512 ---------- */
  var M64 = (BigInt(1) << BigInt(64)) - BigInt(1);
  var K = ('428a2f98d728ae22 7137449123ef65cd b5c0fbcfec4d3b2f e9b5dba58189dbbc 3956c25bf348b538 59f111f1b605d019 923f82a4af194f9b ab1c5ed5da6d8118 ' +
    'd807aa98a3030242 12835b0145706fbe 243185be4ee4b28c 550c7dc3d5ffb4e2 72be5d74f27b896f 80deb1fe3b1696b1 9bdc06a725c71235 c19bf174cf692694 ' +
    'e49b69c19ef14ad2 efbe4786384f25e3 0fc19dc68b8cd5b5 240ca1cc77ac9c65 2de92c6f592b0275 4a7484aa6ea6e483 5cb0a9dcbd41fbd4 76f988da831153b5 ' +
    '983e5152ee66dfab a831c66d2db43210 b00327c898fb213f bf597fc7beef0ee4 c6e00bf33da88fc2 d5a79147930aa725 06ca6351e003826f 142929670a0e6e70 ' +
    '27b70a8546d22ffc 2e1b21385c26c926 4d2c6dfc5ac42aed 53380d139d95b3df 650a73548baf63de 766a0abb3c77b2a8 81c2c92e47edaee6 92722c851482353b ' +
    'a2bfe8a14cf10364 a81a664bbc423001 c24b8b70d0f89791 c76c51a30654be30 d192e819d6ef5218 d69906245565a910 f40e35855771202a 106aa07032bbd1b8 ' +
    '19a4c116b8d2d0c8 1e376c085141ab53 2748774cdf8eeb99 34b0bcb5e19b48a8 391c0cb3c5c95a63 4ed8aa4ae3418acb 5b9cca4f7763e373 682e6ff3d6b2b8a3 ' +
    '748f82ee5defb2fc 78a5636f43172f60 84c87814a1f0ab72 8cc702081a6439ec 90befffa23631e28 a4506cebde82bde9 bef9a3f7b2c67915 c67178f2e372532b ' +
    'ca273eceea26619c d186b8c721c0c207 eada7dd6cde0eb1e f57d4f7fee6ed178 06f067aa72176fba 0a637dc5a2c898a6 113f9804bef90dae 1b710b35131c471b ' +
    '28db77f523047d84 32caab7b40c72493 3c9ebe0a15c9bebc 431d67c49c100d4c 4cc5d4becb3e42b6 597f299cfc657e2a 5fcb6fab3ad6faec 6c44198c4a475817')
    .split(' ').map(function (h) { return BigInt('0x' + h); });
  var H0 = ['6a09e667f3bcc908', 'bb67ae8584caa73b', '3c6ef372fe94f82b', 'a54ff53a5f1d36f1', '510e527fade682d1', '9b05688c2b3e6c1f', '1f83d9abfb41bd6b', '5be0cd19137e2179']
    .map(function (h) { return BigInt('0x' + h); });

  function rotr(x, n) { return ((x >> BigInt(n)) | (x << BigInt(64 - n))) & M64; }

  function sha512(msg) {
    var len = msg.length;
    var padLen = ((len + 17 + 127) >> 7) << 7;
    var buf = new Uint8Array(padLen);
    buf.set(msg); buf[len] = 0x80;
    var bits = len * 8;
    for (var i = 0; i < 8; i++) buf[padLen - 1 - i] = Math.floor(bits / Math.pow(2, 8 * i)) & 255;
    var H = H0.slice(), W = new Array(80);
    for (var off = 0; off < padLen; off += 128) {
      for (var t = 0; t < 16; t++) {
        var w = BigInt(0);
        for (var j = 0; j < 8; j++) w = (w << BigInt(8)) | BigInt(buf[off + t * 8 + j]);
        W[t] = w;
      }
      for (t = 16; t < 80; t++) {
        var s0 = rotr(W[t - 15], 1) ^ rotr(W[t - 15], 8) ^ (W[t - 15] >> BigInt(7));
        var s1 = rotr(W[t - 2], 19) ^ rotr(W[t - 2], 61) ^ (W[t - 2] >> BigInt(6));
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) & M64;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 80; t++) {
        var S1 = rotr(e, 14) ^ rotr(e, 18) ^ rotr(e, 41);
        var ch = (e & f) ^ ((~e & M64) & g);
        var t1 = (h + S1 + ch + K[t] + W[t]) & M64;
        var S0 = rotr(a, 28) ^ rotr(a, 34) ^ rotr(a, 39);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) & M64;
        h = g; g = f; f = e; e = (d + t1) & M64; d = c; c = b; b = a; a = (t1 + t2) & M64;
      }
      H[0] = (H[0] + a) & M64; H[1] = (H[1] + b) & M64; H[2] = (H[2] + c) & M64; H[3] = (H[3] + d) & M64;
      H[4] = (H[4] + e) & M64; H[5] = (H[5] + f) & M64; H[6] = (H[6] + g) & M64; H[7] = (H[7] + h) & M64;
    }
    var out = new Uint8Array(64);
    for (i = 0; i < 8; i++) for (j = 0; j < 8; j++) out[i * 8 + j] = Number((H[i] >> BigInt(56 - 8 * j)) & BigInt(255));
    return out;
  }

  /* ---------- curve ---------- */
  var P = (BigInt(1) << BigInt(255)) - BigInt(19);
  var L = (BigInt(1) << BigInt(252)) + BigInt('27742317777372353535851937790883648493');
  var ZERO = BigInt(0), ONE = BigInt(1), TWO = BigInt(2);
  function mod(a, m) { var r = a % m; return r >= ZERO ? r : r + m; }
  function pow(b, e, m) {
    var r = ONE; b = mod(b, m);
    while (e > ZERO) { if (e & ONE) r = (r * b) % m; b = (b * b) % m; e >>= ONE; }
    return r;
  }
  function inv(a) { return pow(a, P - TWO, P); }
  var D = mod(BigInt(-121665) * inv(BigInt(121666)), P);
  var D2 = mod(D * TWO, P);
  var SQRTM1 = pow(TWO, (P - ONE) / BigInt(4), P);

  function recoverX(y, sign) {
    if (y >= P) return null;
    var y2 = (y * y) % P;
    var x2 = mod((y2 - ONE) * inv(mod(D * y2 + ONE, P)), P);
    if (x2 === ZERO) return sign ? null : ZERO;
    var x = pow(x2, (P + BigInt(3)) / BigInt(8), P);
    if (mod(x * x - x2, P) !== ZERO) x = (x * SQRTM1) % P;
    if (mod(x * x - x2, P) !== ZERO) return null;
    if ((x & ONE) !== BigInt(sign)) x = P - x;
    return x;
  }
  var BY = mod(BigInt(4) * inv(BigInt(5)), P);
  var BX = recoverX(BY, 0);
  var BASE = [BX, BY, ONE, (BX * BY) % P];
  var IDENT = [ZERO, ONE, ONE, ZERO];

  function add(p, q) {
    var A = mod((p[1] - p[0]) * (q[1] - q[0]), P), B = ((p[1] + p[0]) * (q[1] + q[0])) % P;
    var C = (p[3] * D2 % P) * q[3] % P, Dd = (p[2] * TWO % P) * q[2] % P;
    var E = mod(B - A, P), F = mod(Dd - C, P), G = (Dd + C) % P, H = (B + A) % P;
    return [E * F % P, G * H % P, F * G % P, E * H % P];
  }
  function mul(s, p) {
    var q = IDENT;
    while (s > ZERO) { if (s & ONE) q = add(q, p); p = add(p, p); s >>= ONE; }
    return q;
  }
  function encodePoint(p) {
    var zi = inv(p[2]);
    var x = p[0] * zi % P, y = p[1] * zi % P;
    var out = leBytes(y, 32);
    if (x & ONE) out[31] |= 0x80;
    return out;
  }
  function decodePoint(b) {
    if (b.length !== 32) return null;
    var y = leInt(b.subarray(0, 32)) & ((ONE << BigInt(255)) - ONE);
    var sign = (b[31] >> 7) & 1;
    var x = recoverX(y, sign);
    if (x === null) return null;
    return [x, y, ONE, (x * y) % P];
  }
  function leInt(b) { var r = ZERO; for (var i = b.length - 1; i >= 0; i--) r = (r << BigInt(8)) | BigInt(b[i]); return r; }
  function leBytes(n, len) { var o = new Uint8Array(len); for (var i = 0; i < len; i++) { o[i] = Number(n & BigInt(255)); n >>= BigInt(8); } return o; }
  function concat() {
    var n = 0, i; for (i = 0; i < arguments.length; i++) n += arguments[i].length;
    var o = new Uint8Array(n), p = 0;
    for (i = 0; i < arguments.length; i++) { o.set(arguments[i], p); p += arguments[i].length; }
    return o;
  }
  function utf8(s) {
    if (typeof TextEncoder === 'function') return new TextEncoder().encode(s);
    var e = unescape(encodeURIComponent(s)), o = new Uint8Array(e.length);
    for (var i = 0; i < e.length; i++) o[i] = e.charCodeAt(i);
    return o;
  }
  function toMsg(m) { return typeof m === 'string' ? utf8(m) : m; }

  function expand(seed) {
    var h = sha512(seed), a = h.slice(0, 32);
    a[0] &= 248; a[31] &= 127; a[31] |= 64;
    return { a: leInt(a), prefix: h.slice(32) };
  }
  function publicKey(seed) { return encodePoint(mul(expand(seed).a, BASE)); }

  function sign(seed, msg) {
    msg = toMsg(msg);
    var ex = expand(seed), A = encodePoint(mul(ex.a, BASE));
    var r = mod(leInt(sha512(concat(ex.prefix, msg))), L);
    var R = encodePoint(mul(r, BASE));
    var k = mod(leInt(sha512(concat(R, A, msg))), L);
    var S = mod(r + k * ex.a, L);
    return concat(R, leBytes(S, 32));
  }

  function verify(pub, msg, sig) {
    try {
      msg = toMsg(msg);
      if (!pub || pub.length !== 32 || !sig || sig.length !== 64) return false;
      var A = decodePoint(pub); if (!A) return false;
      var R = decodePoint(sig.subarray(0, 32)); if (!R) return false;
      var S = leInt(sig.subarray(32, 64)); if (S >= L) return false;
      var k = mod(leInt(sha512(concat(sig.subarray(0, 32), pub, msg))), L);
      var left = mul(S, BASE), right = add(R, mul(k, A));
      // x1*z2 == x2*z1 aur y1*z2 == y2*z1
      return mod(left[0] * right[2] - right[0] * left[2], P) === ZERO && mod(left[1] * right[2] - right[1] * left[2], P) === ZERO;
    } catch (e) { return false; }
  }

  function hex(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += (u8[i] < 16 ? '0' : '') + u8[i].toString(16); return s; }
  function fromHex(h) {
    h = String(h || '').replace(/[^0-9a-fA-F]/g, '');
    if (h.length % 2) return new Uint8Array(0);
    var o = new Uint8Array(h.length / 2);
    for (var i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16);
    return o;
  }

  return { supported: true, sha512: sha512, publicKey: publicKey, sign: sign, verify: verify, hex: hex, fromHex: fromHex, utf8: utf8 };
});
