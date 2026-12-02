/* Native (Android) madad: file save, share, link kholna. Browser me simple fallback. */
(function (root) {
  'use strict';
  var Cap = root.Capacitor;
  var isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());

  // Seedha bridge se plugin bulao (alag runtime ki zaroorat nahi)
  function plugin(name) {
    if (!Cap) return null;
    if (typeof Cap.nativePromise === 'function') {
      return new Proxy({}, { get: function (t, method) {
        if (method === 'then') return undefined;
        return function (opts) { return Cap.nativePromise(name, String(method), opts || {}); };
      } });
    }
    try {
      if (typeof Cap.registerPlugin === 'function') return Cap.registerPlugin(name);
      return (Cap.Plugins || {})[name] || null;
    } catch (e) { return null; }
  }
  var DD = isNative ? plugin('DDNative') : null;
  var Share = isNative ? plugin('Share') : null;
  var Lic = isNative ? plugin('DDLicense') : null;  // trial + Google Play purchase (sirf Play build me active)
  var LockP = isNative ? plugin('DDLock') : null;  // lock build: account + activation code storage, Device ID
  var Media = isNative ? plugin('DDMedia') : null; // File Echo: video se awaaz nikalna (phone ka decoder)
  var Live = isNative ? plugin('DDLive') : null;   // naya live audio engine (Oboe)

  var CHUNK = 3 * 65536; // 192 KB (3 ka multiple => base64 jod saaf)

  function b64(u8) { return root.DDWav.toBase64(u8); }

  /** u8 ko file me likho. folder: 'music' | 'downloads' | 'cache'. Returns {path, uri} */
  async function saveFile(u8, name, mime, folder) {
    folder = folder || 'music';
    if (DD) {
      var h = await DD.saveBegin({ name: name, mime: mime, folder: folder });
      try {
        for (var i = 0; i < u8.length; i += CHUNK) {
          await DD.saveAppend({ id: h.id, data: b64(u8.subarray(i, Math.min(i + CHUNK, u8.length))) });
        }
        var r = await DD.saveEnd({ id: h.id });
        return { path: r.path || h.path, uri: r.uri };
      } catch (e) {
        try { await DD.saveAbort({ id: h.id }); } catch (e2) { /* ignore */ }
        throw e;
      }
    }
    // Browser fallback: download
    var blob = new Blob([u8], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
    return { path: 'Downloads/' + name, uri: null, browser: true };
  }

  async function shareFile(u8, name, mime, title) {
    if (Share && DD) {
      var r = await saveFile(u8, name, mime, 'cache');
      await Share.share({ title: title || name, files: [r.uri], dialogTitle: 'Bhejo' });
      return true;
    }
    if (root.navigator && navigator.canShare) {
      var f = new File([u8], name, { type: mime });
      if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: title || name }); return true; }
    }
    return false;
  }

  async function shareText(text, title) {
    if (Share) { await Share.share({ title: title || 'Digital Delay', text: text, dialogTitle: 'Bhejo' }); return true; }
    if (root.navigator && navigator.share) { await navigator.share({ title: title || 'Digital Delay', text: text }); return true; }
    return false;
  }

  /** Pehle seedha WhatsApp, na mile to share sheet */
  async function shareWhatsApp(text, title) {
    if (DD) {
      try { var r = await DD.shareToWhatsApp({ text: text }); if (r && r.ok) return true; } catch (e) { /* fallback */ }
    }
    return shareText(text, title);
  }

  function openUrl(url) {
    if (DD) { return DD.openUrl({ url: url }).catch(function () { root.open(url, '_blank'); }); }
    root.open(url, '_blank', 'noopener');
    return Promise.resolve();
  }

  /** Screen on rakho (native window flag). Purana build ho to chupchap ignore. */
  function keepAwake(on) {
    if (!DD) return Promise.resolve(false);
    try { return Promise.resolve(DD.keepAwake({ on: !!on })).then(function () { return true; }, function () { return false; }); }
    catch (e) { return Promise.resolve(false); }
  }

  root.DDNative = { isNative: isNative, live: Live, media: Media, license: Lic, lock: LockP, keepAwake: keepAwake, saveFile: saveFile, shareFile: shareFile, shareText: shareText, shareWhatsApp: shareWhatsApp, openUrl: openUrl };
})(typeof self !== 'undefined' ? self : this);
