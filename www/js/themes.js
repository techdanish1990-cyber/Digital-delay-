/* Themes (v2.6): 4 saaf rang, nayi pedal ke colour variations. Koi image nahi, sab CSS gradient.
   Classic (cream + cyan), Raat (kaala pedal), Ivory, Zumurrud (emerald).
   Purane (hataye gaye) theme id ka saved value app.js me Classic par aa jata hai. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DDThemes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* rang ke chhote helpers (contrast / mix) */
  function rgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
  function hex(a) { return '#' + a.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  function mix(a, b, t) { var x = rgb(a), y = rgb(b); return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]); }
  function lum(h) { var c = rgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function contrast(a, b) { var x = lum(a), y = lum(b); if (x < y) { var t = x; x = y; y = t; } return (x + 0.05) / (y + 0.05); }
  function bestInk(bg) { return contrast('#ffffff', bg) >= contrast('#000000', bg) ? '#ffffff' : '#0a0a0a'; }

  /* o: b = pedal body [light, mid, dark]; cap = [c1..c4, edge]; sheet/btn/accent for the sheets */
  function make(id, name, o) {
    var v = {
      /* purane (sheets, guide, paywall, theme preview) */
      '--body-img': 'linear-gradient(180deg,' + o.b[0] + ' 0%,' + o.b[1] + ' 45%,' + o.b[2] + ' 100%)',
      '--body-size': '100% 100%', '--body-pos': '0 0', '--body-rep': 'no-repeat', '--body-color': o.b[1],
      '--ink': o.ink, '--title': o.title, '--title-shadow': 'none',
      '--panel': '#101112', '--panel-img': 'none', '--label': '#e4e4e2', '--ring': '#050506', '--mark': '#ffffff',
      '--btn-bg': o.btnBg, '--btn-ink': o.btnInk, '--btn-edge': 'rgba(0,0,0,.35)',
      '--sheet-bg': o.sheetBg, '--sheet-ink': o.sheetInk, '--sheet-edge': o.dark ? 'rgba(255,255,255,.2)' : 'rgba(0,0,0,.18)',
      '--accent': o.accent, '--accent-ink': bestInk(o.accent), '--foot': '#141416', '--foot-edge': '#6d6d73',
      '--cap': 'radial-gradient(circle at 38% 30%,' + o.cap[0] + ' 0,' + o.cap[1] + ' 38%,' + o.cap[2] + ' 78%,' + o.cap[3] + ' 100%)',
      '--cream-img': 'none', '--dev-shadow': 'none', '--chip': 'transparent',
      /* nayi pedal */
      '--pd-b1': o.b[0], '--pd-b2': o.b[1], '--pd-b3': o.b[2], '--pd-bhi': o.bhi, '--pd-bsh': o.bsh, '--pd-bout': o.bout, '--pd-shine': o.shine || 'rgba(255,255,255,.55)',
      '--pd-p1': '#1d1e20', '--pd-p2': '#0f1011', '--pd-p3': '#09090a',
      '--pd-c1': o.cap[0], '--pd-c2': o.cap[1], '--pd-c3': o.cap[2], '--pd-c4': o.cap[3], '--pd-cedge': o.cap[4], '--pd-ptr': o.ptr || '#0a0b0c',
      '--pd-read': o.read || '#9bd8f5', '--pd-sel': o.read || '#9bd8f5',
      '--pd-ink': o.title, '--pd-sub': o.sub, '--pd-ig': o.ig, '--pd-title': o.title, '--pd-tsh': o.tsh,
      '--pd-t1': o.t[0], '--pd-t2': o.t[1], '--pd-tink': o.t[2], '--pd-lit': o.lit || '#2cb6ee',
      '--pd-pad1': o.pad ? o.pad[0] : '#26272a', '--pd-pad2': o.pad ? o.pad[1] : '#16171a', '--pd-pad3': o.pad ? o.pad[2] : '#0c0c0e',
      '--pd-emb': o.emb || '#232427', '--pd-padline': o.padline,
      '--pd-bar1': o.bar ? o.bar[0] : '#2a2c30', '--pd-bar2': o.bar ? o.bar[1] : '#181a1d', '--pd-barink': '#d9d6c8',
      '--pd-fpill': '#17191c', '--pd-fink': '#a8a597'
    };
    return { id: id, name: name, cat: 'classic', bg: [o.b[0], o.b[1], o.b[2]], halo: null, vars: v };
  }

  var THEMES = [
    make('classic', 'Classic', {
      b: ['#f5f1df', '#efe9d1', '#e6dfc5'], bhi: '#fffef7', bsh: 'rgba(120,108,70,.38)', bout: '#b7af92',
      cap: ['#74d6ff', '#33b9f2', '#1b9fe0', '#1487c4', '#0a6fa6'],
      ink: '#2b2a26', title: '#1b3a8f', sub: '#27439a', ig: '#4a5c9a', tsh: '0 1px 0 rgba(255,255,255,.6)',
      t: ['#2a4cb0', '#15307f', '#ffffff'], padline: '#c7bf9f',
      btnBg: '#d9d2bb', btnInk: '#25231f', sheetBg: '#f3edda', sheetInk: '#25231f', accent: '#1f4fb8'
    }),
    make('raat', 'Raat', {
      dark: 1, b: ['#2c2d31', '#1d1e21', '#131416'], bhi: 'rgba(255,255,255,.22)', bsh: 'rgba(0,0,0,.55)', bout: '#000000', shine: 'rgba(255,255,255,.07)',
      cap: ['#8fe0ff', '#4cc4f5', '#22a5e6', '#168dca', '#0a6fa6'],
      ink: '#d6e9f2', title: '#8fdcff', sub: '#8fc4e0', ig: '#7fa2c8', tsh: '0 1px 0 rgba(0,0,0,.6)',
      t: ['#32363d', '#1a1c20', '#8fdcff'], padline: '#3c3d42', pad: ['#202124', '#141517', '#0a0a0b'], emb: '#2e2f33',
      bar: ['#2e3035', '#1a1c1f'],
      btnBg: '#2a2c34', btnInk: '#ece9de', sheetBg: '#1e2027', sheetInk: '#ece9de', accent: '#4cc4f5'
    }),
    make('ivory', 'Ivory', {
      b: ['#ffffff', '#f7f4ea', '#e9e5d6'], bhi: '#ffffff', bsh: 'rgba(120,110,80,.26)', bout: '#cdc7b0',
      cap: ['#f6f6f8', '#d3d4da', '#a8aab3', '#8c8e99', '#6d6f78'],
      ink: '#2b2a28', title: '#2d2f36', sub: '#4a4c54', ig: '#5f6068', tsh: '0 1px 0 rgba(255,255,255,.8)',
      t: ['#4b4e57', '#2a2c32', '#ffffff'], padline: '#cfc9b2',
      btnBg: '#e8e3d2', btnInk: '#25231f', sheetBg: '#fbf9f1', sheetInk: '#25231f', accent: '#3a3d49'
    }),
    make('zumurrud', 'Zumurrud', {
      dark: 1, b: ['#238663', '#1b6e51', '#0e4a37'], bhi: 'rgba(255,255,255,.4)', bsh: 'rgba(0,40,20,.5)', bout: '#06291d', shine: 'rgba(255,255,255,.22)',
      cap: ['#ffeaa6', '#f2c548', '#d29d1c', '#a8760e', '#7a560a'],
      ink: '#ffffff', title: '#fff1c6', sub: '#e9d9a2', ig: '#cfe8d8', tsh: '0 1px 0 rgba(0,40,20,.7)',
      t: ['#16583f', '#0a3326', '#ffe9b0'], lit: '#ffd55a', padline: '#0a3a2a', pad: ['#1f2a25', '#121a16', '#0a0f0c'], emb: '#26322c',
      btnBg: '#cfe6d9', btnInk: '#0d2f22', sheetBg: '#eaf4ee', sheetInk: '#0d2f22', accent: '#0e7a53'
    }),
    make("studio-gold", "Studio Gold", {
      dark: 1,
      b: ["#292929", "#1c1c1c", "#101010"],
      bhi: "rgba(255,255,255,.10)", bsh: "rgba(0,0,0,.65)", bout: "#080808",
      shine: "rgba(255,255,255,.09)",
      cap: ["#fff0bd", "#e7ca82", "#c9a75b", "#a7833c", "#755a2a"],
      ink: "#eee9dc", title: "#f2dfb0", sub: "#d4c49f", ig: "#b9ad91",
      tsh: "0 1px 0 rgba(0,0,0,.7)",
      t: ["#49443a", "#24221e", "#f0dfb8"],
      lit: "#e3c477", read: "#e5c77b", ptr: "#080808",
      padline: "#5a4a2c", pad: ["#292929", "#191919", "#0c0c0c"],
      emb: "#292929", bar: ["#303030", "#191919"],
      btnBg: "#33302a", btnInk: "#f2ead7",
      sheetBg: "#202020", sheetInk: "#eee9dc", accent: "#d8b66b"
    })
  ];
  var CATS = ["classic"];

  function get(id) { for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i]; return THEMES[0]; }
  function apply(id, el) {
    var t = get(id), st = (el || document.documentElement).style;
    for (var k in t.vars) st.setProperty(k, t.vars[k]);
    return t;
  }
  function cssText(id) {
    var t = get(id), s = '';
    for (var k in t.vars) s += k + ':' + t.vars[k] + ';';
    return s;
  }
  function register(def) { THEMES.push(def); return def; }
  return { THEMES: THEMES, CATS: CATS, contrast: contrast, mix: mix, get: get, apply: apply, cssText: cssText, register: register };
});
