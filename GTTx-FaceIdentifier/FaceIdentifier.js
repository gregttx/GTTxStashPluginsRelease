// Face Identifier
//
// Requires Stash 0.31.0 or newer.
//
// On a scene or image page, finds the faces in the frame on screen and lists the library's
// performers who look most like the face the user picks; the user can add one to the scene or
// image and teach it by confirming. It runs in the browser: nothing leaves the machine.
//
// What this file does: a Face ID button and keys on a scene or image page; a dialog with the
// frame, its faces, hints and the best matches; two writes, each a button of a match's line (a performer
// added, a face kept as a sample); and a performer's samples listed on their page. The design is the working plans'
// `face-identifier.md`; the argued decisions are in NOTES.md next to this file.
(function () {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  //
  // Bound at load: `ui: requires:` in the .yml is topologically sorted by Stash and
  // `useScript` sets `async = false`, so Core has finished running before this line.
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.61.6 or newer, told by the newest export a writing plugin binds (`pressTwice`, a button that asks twice).
  // Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.pressTwice !== 'function') {
    var NAME = 'ᝯㄝₓ Face Identifier', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[fid] ' + NO_CORE);
    // Said where it shows, too. Stash still draws this plugin's settings from its .yml, so a red
    // line goes under its heading on Settings → Plugins, and back whenever Stash redraws it.
    // Plain DOM: no shared code is here to draw it with.
    var mark = function () {
      // Only Settings draws these headings: on any other page a redraw costs no search here.
      if (!/^\/settings/.test(window.location.pathname)) return;
      var hs = document.querySelectorAll('.setting-group h3');
      for (var i = 0; i < hs.length; i++) {
        var h = hs[i], t = h.textContent;
        if ((t !== NAME && t.indexOf(NAME + ' (') !== 0) || (h.nextSibling && h.nextSibling.className === 'gttx-no-core')) continue;
        var line = document.createElement('div');
        line.className = 'gttx-no-core';
        line.style.cssText = 'color:#ff7b72;font-weight:600;margin:4px 0;white-space:normal';   // Core's Bad Result Text Color
        line.textContent = NO_CORE;
        h.parentNode.insertBefore(line, h.nextSibling);
      }
    };
    if (window.MutationObserver) new MutationObserver(mark).observe(document.documentElement, { childList: true, subtree: true });
    mark();
    return;
  }
  // COMPAT: a Core with no `idTag`, where an id follows every name it is written after (since GTTxCore 6.79.0); remove when the Core floor is 6.79.0.
  var idTag = C.idTag || function (id) { return ' [' + id + ']'; }, idMarks = C.idMarks || function (n) { return n; };
  // Shared with every ᝯㄝₓ plugin, from Core.
  var hasOwn = C.hasOwn, coop = C.coop, showDefaults = C.showDefaults, plural = C.plural, el = C.el, button = C.button,
    gqlRequest = C.gqlRequest, entityText = C.entityText, entityTip = C.entityTip, linkTarget = C.linkTarget,
    wireEscape = C.wireEscape, unwireEscape = C.unwireEscape, pressTwice = C.pressTwice, pressDots = C.pressDots,
    pressDisarm = C.pressDisarm, ensureRowSpacing = C.ensureRowSpacing, insertBeforeImportantAction = C.insertBeforeImportantAction;
  // Every plugin's settings through Core's one shared read.
  var pluginConfig = C.pluginConfig;

  var PLUGIN_ID   = 'FaceIdentifier';
  // Byte-identical to the `.yml`'s name: Core's `settingsPage` falls back to finding this plugin's block by its heading.
  var PLUGIN_NAME = 'ᝯㄝₓ Face Identifier';
  // The name a dialog wears; free to be shorter than the manifest's.
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Face Identifier';

  // The one version that proves anything. The settings page reads the manifest over
  // GraphQL and goes current the moment plugins are reloaded, while the browser can
  // still be running a script it cached before the edit - so a heading reading one
  // version over the previous one's behavior is the normal look of a stale script,
  // not a contradiction.
  // This constant travels inside the file. Bump it with the manifest and the yml;
  // the `version` suite fails if the three disagree.
  var PLUGIN_VERSION = '1.0.0';

  // Printed before anything else runs, so a script that loads and then throws is told
  // apart from one that never loaded at all: banner plus error means the new code is
  // running and broken, no banner means the browser is still on the old one. Through
  // whatever the console offers rather than console.info directly: a console without it
  // would take the whole plugin down before anything loaded.
  function fid(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }

  fid('[fid] FaceIdentifier.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-FaceIdentifier/README.md';
  var STYLE_ID = 'fid-style';

  var SETTINGS_TTL_MS = 10000; // settings are re-read at most this often

  // ── Settings ──────────────────────────────────────────────────────────────
  //
  // A key is the storage key: renaming one silently resets it for every install and
  // strands the old value in the config.
  var DEFAULTS = {
    a1ShortcutKey: 'w i',
    a2HideSamplesField: true,
    a3MinFaceSize: 40,
    a4LargestFaceFirst: false,
    a5ExcludeTag: '',
    a6ExcludeField: 'ᱜ╦╦🞮_Face_Exclude',
    a7ScanExcludeTag: '',
    a8ScanExcludeField: 'ᱜ╦╦🞮_Face_Scan_Exclude',
    b1ScanImages: true,
    b2ScanSceneCovers: true,
    a9AutoBuildGallery: false,
    c1KeepLookAlikes: true,
    // Not a setting anybody sets: the one offer of Auto-Build Gallery was answered (`autoOffer`).
    b9AutoBuildOffered: false,
  };
  // Every setting's default, for Core's Reset to Default Settings.
  C.settingDefaults(PLUGIN_ID, function () { return DEFAULTS; });
  // Shown in its box on Stash's settings page from its first paint (Core's `showDefaults`),
  // so each box says the value in force rather than standing empty, off or 0.
  showDefaults(PLUGIN_ID, function () { return DEFAULTS; });

  // Coordinated button placement: its buttons share the page's ᝯㄝₓ row, placed by priority.
  coop().order[PLUGIN_ID] = 3;

  // ── Settings, read ────────────────────────────────────────────────────────
  //
  // An absent key is its default; a stored one keeps its type - a switch true or false, the
  // smallest face a number (unclamped here: the reader clamps), the key as typed, empty meaning off.
  function loadSettings(fresh) {
    return pluginConfig(fresh).then(function (data) {
      var raw = ((data.configuration || {}).plugins || {})[PLUGIN_ID] || {};
      var s = {};
      for (var k in DEFAULTS) {
        if (!hasOwn(DEFAULTS, k)) continue;
        var v = raw[k], d = DEFAULTS[k];
        s[k] = v == null ? d : typeof d === 'boolean' ? v === true || v === 'true'
          : typeof d === 'number' ? Number(v) : String(v);
      }
      return s;
    });
  }

  // Read synchronously and refreshed on a timer: awaiting a settings query inside a click would
  // put a round trip between the press and the dialog for a value that changes once a year.
  // A failed read answers the last known settings rather than the defaults.
  var settingsRead = C.sharedRead(function () {
    return loadSettings().then(null, function () { return settingsRead.last(); });
  }, SETTINGS_TTL_MS);

  function settings() {
    settingsRead();
    return settingsRead.last() || DEFAULTS;
  }

  // Orange writes, blue reads.
  var PLUGIN_BTN_VARIANT = 'btn-warning';
  // The task Stash lists under Settings → Tasks (declared in the yml); the click is taken below, before Stash queues a job.
  var TASK_REBUILD = 'Rebuild Gallery...', TASK_REVIEW = 'Review Face ID Samples...', TASK_SCAN = 'Scan for Face ID...', TASK_LOOK = 'Find Look-Alike Performers...',
    TASK_NAMES = [TASK_REBUILD, TASK_REVIEW, TASK_SCAN, TASK_LOOK];
  var ownTaskName = C.ownTaskName, paintTaskButtons = C.paintTaskButtons;
  var gate = C.gate('fid');
  // What the suites reach: the models and the canvas stood in for (`engine`, `frames`), the clock (`now`), the pure logic.
  var hooks = window.__GTTx__.fid = window.__GTTx__.fid || {};

  // ===== Samples: a face as 512 numbers, kept as 16-bit floats in base64 ============================================
  var DIM = 512, MODEL_ID = 'buffalo_l', SAMPLE_CAP = 8, DUPLICATE_AT = 0.95, WEAK_UNDER = 0.29;
  var _f32 = new Float32Array(1), _u32 = new Uint32Array(_f32.buffer);

  function toHalf(v) {
    _f32[0] = v;
    var x = _u32[0], sign = (x >>> 16) & 0x8000, exp = (x >>> 23) & 0xff, man = x & 0x7fffff, e = exp - 112;
    if (exp === 0xff) return sign | 0x7c00 | (man ? 0x200 : 0);
    if (e >= 31) return sign | 0x7c00;
    if (e <= 0) return e < -10 ? sign : sign | (((man | 0x800000) >> (1 - e)) + 0x1000) >> 13;
    return (sign | (e << 10) | (man >> 13)) + ((man & 0x1000) ? 1 : 0);   // a carry out of the mantissa lands in the exponent, as it should
  }
  function fromHalf(h) {
    var s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
    if (e === 0) return s * m * 5.960464477539063e-8;   // 2^-24
    if (e === 31) return m ? NaN : s * Infinity;
    return s * Math.pow(2, e - 15) * (1 + m / 1024);
  }
  // A vector scaled to length 1, or null when it has none (all zero, or a number that is not one).
  function unit(v) {
    var n = 0, i, out = new Float32Array(v.length);
    for (i = 0; i < v.length; i++) n += v[i] * v[i];
    n = Math.sqrt(n);
    if (!(n > 0) || !isFinite(n)) return null;
    for (i = 0; i < v.length; i++) out[i] = v[i] / n;
    return out;
  }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function encodeVec(v) {
    var s = '', h;
    for (var i = 0; i < v.length; i++) { h = toHalf(v[i]); s += String.fromCharCode(h & 0xff, h >> 8); }
    return btoa(s);
  }
  // The vector a stored sample holds, at length 1 - or null for anything that is not 512 finite numbers.
  // What a build has left, from its own pace so far: `left` images at `done` images in `ms`. Nothing before five images and
  // five seconds - a pace read off less is noise.
  function leftText(left, done, ms) {
    if (!left || done < 5 || ms < 5000) return '';
    var min = left * ms / done / 60000;
    if (min < 1) return 'under a minute left';
    if (min < 60) return 'about ' + Math.round(min) + ' min left';
    var m = Math.round(min / 5) * 5;
    return 'about ' + Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '') + ' left';
  }
  function decodeVec(b64) {
    var s;
    try { s = atob(String(b64)); } catch (e) { return null; }
    if (s.length !== DIM * 2) return null;
    var v = new Float32Array(DIM);
    for (var i = 0; i < DIM; i++) v[i] = fromHalf(s.charCodeAt(i * 2) | (s.charCodeAt(i * 2 + 1) << 8));
    return unit(v);
  }
  // What a performer's Face Samples field holds. `absent` only for a field that is not there: a value that cannot be read is
  // `ok: false`, never an empty list - a write over it would delete what it could not read.
  function parseSamples(text) {
    if (text === undefined || text === null || text === '') return { ok: true, absent: true, model: MODEL_ID, samples: [], off: null };
    var o;
    try { o = JSON.parse(String(text)); } catch (e) { return { ok: false, why: 'it is not JSON' }; }
    if (!o || o.v !== 1 || typeof o.m !== 'string' || !Array.isArray(o.s)) return { ok: false, why: 'it is not a version 1 sample list' };
    var out = [];
    for (var i = 0; i < o.s.length; i++) {
      var x = o.s[i], vec = x && o.m === MODEL_ID ? decodeVec(x.e) : null;
      if (!x || typeof x.e !== 'string' || (o.m === MODEL_ID && !vec)) return { ok: false, why: 'sample ' + (i + 1) + ' is not ' + DIM + ' numbers' };
      out.push({ e: x.e, src: String(x.src || ''), at: String(x.at || ''), vec: vec });
    }
    // `x`: the face of the performer's profile picture set aside as not theirs, by its numbers: { e, at }. With no numbers,
    // { at }: their profile picture is never used, whatever it shows (`all`) - this one, and any given to them later.
    var off = null;
    if (o.x !== undefined && o.x !== null) {
      if (typeof o.x === 'object' && o.x.e === undefined) off = { e: '', at: String(o.x.at || ''), vec: null, all: true };
      else {
        var xv = o.m === MODEL_ID && typeof o.x === 'object' ? decodeVec(o.x.e) : null;
        if (typeof o.x !== 'object' || typeof o.x.e !== 'string' || (o.m === MODEL_ID && !xv)) return { ok: false, why: 'the face set aside is not ' + DIM + ' numbers' };
        off = { e: o.x.e, at: String(o.x.at || ''), vec: xv };
      }
    }
    return { ok: true, absent: false, model: o.m, samples: out, off: off };
  }
  function formatSamples(samples, off) {
    var o = { v: 1, m: MODEL_ID, s: samples.map(function (x) { return { e: x.e, src: x.src, at: x.at }; }) };
    if (off) o.x = off.all ? { at: off.at } : { e: off.e, at: off.at };
    return JSON.stringify(o);
  }
  // Where a sample came from, as text and back: `scene:12@754.2`, `image:9`; `scene:12` with no time is the scene's cover.
  // With the face's place in that picture where it is known: `image:9#200,270,211,277` - left, top, width, height, in the
  // picture's own pixels.
  function sourceText(type, id, seconds, box, nth) {
    // A box hanging off the picture is written as the part inside it: the corner moved in, the size less by as much.
    var x = box ? Math.max(0, box[0]) : 0, y = box ? Math.max(0, box[1]) : 0;
    var at = box ? '#' + [x, y, box[2] - x, box[3] - y].map(function (n) { return Math.max(0, Math.round(n)); }).join(',') : '';
    return type + ':' + id + (type === 'scene' && seconds !== null && seconds !== undefined ? '@' + (Math.round(seconds * 10) / 10) : '') + (nth === undefined || nth === null ? '' : '~' + nth) + at;
  }
  function parseSource(src) {
    // `~n`: the frame of an animated picture the face was found in.
    var m = /^(scene|image):(\d+)(?:@(\d+(?:\.\d+)?))?(?:~(\d+))?(?:#(\d+),(\d+),(\d+),(\d+))?$/.exec(src || '');
    return m ? { type: m[1], id: m[2], seconds: m[3] === undefined ? null : Number(m[3]), n: m[4] === undefined ? undefined : Number(m[4]),
      box: m[5] === undefined ? null : [Number(m[5]), Number(m[6]), Number(m[7]), Number(m[8])] } : null;
  }

  // ===== Search: every sample against the face, a performer scored by its best sample ================================
  // `rows`: [{ id, vec, kind: 'image' | 'sample', src }], `keep(id)` false for a performer the hints hide.
  // Sorted by score, then by id, so one face gives one list.
  function rank(rows, face, keep) {
    var best = {}, list = [], i, r, s;
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      if (keep && !keep(r.id)) continue;
      s = dot(r.vec, face);
      if (!best[r.id]) { best[r.id] = { id: r.id, score: s, row: r, rows: 1 }; list.push(best[r.id]); }
      else { best[r.id].rows++; if (s > best[r.id].score) { best[r.id].score = s; best[r.id].row = r; } }
    }
    list.sort(function (a, b) { return (b.score - a.score) || (Number(a.id) - Number(b.id)); });
    return list;
  }

  // ===== Hints: what the user can see of the person, against what the library says of each performer =================
  var GENDERS = { FEMALE: 'Female', MALE: 'Male', TRANSGENDER_FEMALE: 'Transgender Female', TRANSGENDER_MALE: 'Transgender Male',
    INTERSEX: 'Intersex', NON_BINARY: 'Non-Binary' };
  var HAIR_FOLD = { blond: 'blonde', brown: 'brunette', 'dark brown': 'brunette' }, HAIR_UNKNOWN = { various: 1, other: 1 };
  var CONTINENTS = { AF: 'Africa', AN: 'Antarctica', AS: 'Asia', EU: 'Europe', NA: 'North America', OC: 'Oceania', SA: 'South America' };
  // ISO 3166-1 two-letter codes by continent, two letters each, no separator.
  var CONTINENT_CODES = {
    AF: 'AOBFBIBJBWCDCFCGCICMCVDJDZEGEHERETGAGHGMGNGQGWKEKMLRLSLYMAMGMLMRMUMWMZNANENGRERWSCSDSHSLSNSOSSSTSZTDTGTNTZUGYTZAZMZW',
    AN: 'AQBVGSHMTF',
    AS: 'AEAFAMAZBDBHBNBTCCCNCXCYGEHKIDILINIOIQIRJOJPKGKHKPKRKWKZLALBLKMMMNMOMVMYNPOMPHPKPSQASASGSYTHTJTLTMTRTWUZVNYE',
    EU: 'ADALATAXBABEBGBYCHCZDEDKEEEUESFIFOFRGBGGGIGRHRHUIEIMISITJELILTLULVMCMDMEMKMTNLNOPLPTRORSRUSESISJSKSMUAVAXK',
    NA: 'AGAIAWBBBLBMBQBSBZCACRCUCWDMDOGDGLGPGTHNHTJMKNKYLCMFMQMSMXNIPAPMPRSVSXTCTTUSVCVGVI',
    OC: 'ASAUCKFJFMGUKIMHMPNCNFNRNUNZPFPGPNPWSBTKTOTVUMVUWFWS',
    SA: 'ARBOBRCLCOECFKGFGYPEPYSRUYVE'
  };
  var _continentOf = null;
  function continentOf(code) {
    if (!_continentOf) {
      _continentOf = {};
      Object.keys(CONTINENT_CODES).forEach(function (c) { for (var i = 0; i < CONTINENT_CODES[c].length; i += 2) _continentOf[CONTINENT_CODES[c].substr(i, 2)] = c; });
    }
    return _continentOf[String(code || '').toUpperCase()] || '';
  }
  // The words of a field that holds a list ("Mixed, Latin / Black"), folded for comparing; `shown` keeps the first spelling met.
  function words(text, fold, unknown, shown) {
    var out = [];
    String(text || '').split(/[,\/]/).forEach(function (w) {
      var raw = w.replace(/\s+/g, ' ').trim(), k = raw.toLowerCase();
      if (!k) return;
      if (fold && fold[k]) { k = fold[k]; raw = k.charAt(0).toUpperCase() + k.slice(1); }
      if (unknown && unknown[k]) return;
      if (out.indexOf(k) < 0) out.push(k);
      if (shown && !shown[k]) shown[k] = raw;
    });
    return out;
  }
  // 'unknown' for an empty box, 'none' only for a plain None or No, 'has' for any other text.
  function markState(text) {
    var t = String(text || '').trim();
    return !t ? 'unknown' : /^(none|no)\.?$/i.test(t) ? 'none' : 'has';
  }
  // What the hints read of one performer: each value hint's folded words ([] is unknown), and the two free-text marks.
  function hintFacts(p, shown) {
    shown = shown || {};
    var cont = continentOf(p.country), country = String(p.country || '').toUpperCase();
    return {
      gender: p.gender ? [p.gender] : [],
      race: words(p.ethnicity, null, null, shown.race || (shown.race = {})),
      country: country ? [country] : [],
      continent: cont ? [cont] : [],
      hair: words(p.hair_color, HAIR_FOLD, HAIR_UNKNOWN, shown.hair || (shown.hair = {})),
      tattoos: { state: markState(p.tattoos), text: String(p.tattoos || '').toLowerCase() },
      piercings: { state: markState(p.piercings), text: String(p.piercings || '').toLowerCase() }
    };
  }
  var VALUE_HINTS = ['gender', 'race', 'country', 'continent', 'hair'], MARK_HINTS = ['tattoos', 'piercings'];
  // The pick that stands for "this field is not filled in": no word a library uses starts with a space.
  var UNSET = ' unset';
  // False where a value hint has picks and the performer's field matches none of them: an empty field matches the
  // Undefined pick alone (the user, 2026-12-02: "exclude undefined from other selections and add a [] undefined").
  // Tattoos and Piercings never hide a performer whose text is empty.
  // `hints`: { gender: [..], race: [..], country: [..], continent: [..], hair: [..], tattoos: { mode, text }, piercings: {..} }.
  function hintKeeps(facts, hints) {
    var i, k, picks, have, j, hit, h, f;
    for (i = 0; i < VALUE_HINTS.length; i++) {
      k = VALUE_HINTS[i]; picks = hints[k] || []; have = facts[k];
      if (!picks.length) continue;
      if (!have.length) { if (picks.indexOf(UNSET) < 0) return false; continue; }
      hit = false;
      for (j = 0; j < have.length; j++) if (picks.indexOf(have[j]) >= 0) { hit = true; break; }
      if (!hit) return false;
    }
    for (i = 0; i < MARK_HINTS.length; i++) {
      h = hints[MARK_HINTS[i]] || {}; f = facts[MARK_HINTS[i]];
      if (!h.mode || h.mode === 'any' || f.state === 'unknown') continue;
      if (h.mode === 'has' && f.state !== 'has') return false;
      if (h.mode === 'none' && f.state !== 'none') return false;
      if (h.mode === 'contains' && String(h.text || '').trim() && (f.state !== 'has' || f.text.indexOf(String(h.text).trim().toLowerCase()) < 0)) return false;
    }
    return true;
  }
  function hintsSet(hints) {
    var i, h;
    for (i = 0; i < VALUE_HINTS.length; i++) if ((hints[VALUE_HINTS[i]] || []).length) return true;
    for (i = 0; i < MARK_HINTS.length; i++) { h = hints[MARK_HINTS[i]] || {}; if (h.mode && h.mode !== 'any' && (h.mode !== 'contains' || String(h.text || '').trim())) return true; }
    return false;
  }
  // The picks one value hint offers: every word the library uses for it, the most used first, then by name.
  function hintChoices(allFacts, key, label) {
    var n = {}, out = [];
    allFacts.forEach(function (f) { f[key].forEach(function (w) { n[w] = (n[w] || 0) + 1; }); });
    Object.keys(n).forEach(function (w) { out.push({ value: w, label: label(w), count: n[w] }); });
    out.sort(function (a, b) { return (b.count - a.count) || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0); });
    return out;
  }

  // ===== The detector's answer, decoded (SCRFD: three strides, two anchors a cell) ===================================
  var DET_SIZE = 640, DET_MIN_SCORE = 0.5, DET_OVERLAP = 0.4;
  function overlap(a, b) {
    var i = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i);
  }
  // `outs`: the nine outputs in the model's order - scores, boxes, landmarks, each at strides 8, 16, 32.
  // Faces in the detector's 640 square, the surest first, a face overlapping a surer one dropped.
  function decodeFaces(outs) {
    var dets = [], keep = [];
    [8, 16, 32].forEach(function (st, si) {
      var g = DET_SIZE / st, sco = outs[si], bb = outs[si + 3], kp = outs[si + 6], a, k, cx, cy, kps;
      for (a = 0; a < g * g * 2; a++) {
        if (!(sco[a] >= DET_MIN_SCORE)) continue;
        cx = ((a >> 1) % g) * st; cy = Math.floor((a >> 1) / g) * st; kps = [];
        for (k = 0; k < 5; k++) kps.push([cx + kp[a * 10 + k * 2] * st, cy + kp[a * 10 + k * 2 + 1] * st]);
        dets.push({ score: sco[a], box: [cx - bb[a * 4] * st, cy - bb[a * 4 + 1] * st, cx + bb[a * 4 + 2] * st, cy + bb[a * 4 + 3] * st], kps: kps });
      }
    });
    dets.sort(function (x, y) { return (y.score - x.score) || (x.box[0] - y.box[0]) || (x.box[1] - y.box[1]); });
    dets.forEach(function (d) { for (var i = 0; i < keep.length; i++) if (overlap(keep[i].box, d.box) >= DET_OVERLAP) return; keep.push(d); });
    return keep;
  }
  // The turn, scale and shift that lay a face's five landmarks on the embedder's template: [a, b, tx, ty] of
  // x' = a x - b y + tx, y' = b x + a y + ty. Null for landmarks all in one spot.
  var FACE_SIZE = 112, FACE_TEMPLATE = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];
  function alignment(kps) {
    var ms = [0, 0], md = [0, 0], n1 = 0, n2 = 0, den = 0, i, sx, sy, dx, dy;
    for (i = 0; i < 5; i++) { ms[0] += kps[i][0] / 5; ms[1] += kps[i][1] / 5; md[0] += FACE_TEMPLATE[i][0] / 5; md[1] += FACE_TEMPLATE[i][1] / 5; }
    for (i = 0; i < 5; i++) {
      sx = kps[i][0] - ms[0]; sy = kps[i][1] - ms[1]; dx = FACE_TEMPLATE[i][0] - md[0]; dy = FACE_TEMPLATE[i][1] - md[1];
      n1 += sx * dx + sy * dy; n2 += sx * dy - sy * dx; den += sx * sx + sy * sy;
    }
    if (!(den > 0)) return null;
    var a = n1 / den, b = n2 / den;
    return [a, b, md[0] - (a * ms[0] - b * ms[1]), md[1] - (b * ms[0] + a * ms[1])];
  }
  // The embedder's built-in question: 3 x 112 x 112 numbers in -1..1 from a fixed sequence (no clock, no Math.random).
  function selfTestInput() {
    var n = 3 * FACE_SIZE * FACE_SIZE, t = new Float32Array(n), seed = 1;
    for (var i = 0; i < n; i++) { seed = (seed * 48271) % 2147483647; t[i] = seed / 1073741823.5 - 1; }
    return t;
  }

  // ===== The engine: the two models, run in this browser ==============================================================
  // Everything that needs a canvas, WebGPU or the model files is behind `engine` and `frames`, so the suites put fixed
  // faces and vectors in their place (`__GTTx__.fid.engine`, `.frames`): the models' license keeps them out of the repo.
  var ASSETS = '/plugin/' + PLUGIN_ID + '/assets/';
  // The runtime's folder carries its version: Stash serves an asset with no cache header, so a reused address would come from
  // the browser's cache and the script would run on a runtime it was never tested with.
  var ORT_VERSION = '1.31.1', ORT_DIR = ASSETS + 'ort-' + ORT_VERSION + '/', MODEL_DIR = ASSETS + 'models/buffalo_l/';
  var MODEL_FILES = [
    { key: 'det', name: 'det_10g.onnx', bytes: 16923827, sha256: '5838f7fe053675b1c7a08b633df49e7af5495cee0493c7dcf6697200b85b5b91' },
    { key: 'rec', name: 'w600k_r50.onnx', bytes: 174383860, sha256: '4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43' }
  ];
  var MODEL_FOLDER = 'GTTx-FaceIdentifier/assets/models/buffalo_l/';
  var SELF_TEST_MIN = 0.999;
  // What the embedder answers to `selfTestInput()`, as a sample is kept: read off the model on the processor, where it is the reference.
  var SELF_TEST_ANSWER = 'KqzLrvCopSmuKTCkMyWEpP+pJCotKAWd+6jpJCsfMKjmpausWawnKNErtCLRJHYjJ6tJIFIlVCHvp68kmSZvoDYslSOEpeQoaSoYLa8XZSk0pxcr3iiHrmSt9yRwqjKsHKh2p1Sgc6TQLYcl+JB5pGSl25v/LW6lFqgYJuumNysSq+EfeKz9J/gcCKlYIBCk1yzxqNElr6mtLHMs4Kj3GnWil5x4qsUsbCBtrHIn2CdzKJ6oAawUJW4tGKbQKWyqwaCJJj4dlpkDJMKjJCkjr2asaKZwKpKt9ytBLRwq+6DMoMGpcKsRq/2iWi9pKrqjuasJJr+eHRmEoW8rkKc2qRaqSSnzqV2EiqhsoYwiGBEQLsCoXSt7LfYjyqSiJ1ua86iTKKmp5iKXrD8p15i1IPEkCp9yLa8poidIqYQgjSTFKUGsyhqhrXCqYCo9pjMslqovo0qdaCTWJRuuv6a+rd0SRKPcHUiscSMariQUHqPtrFMslqQ+rKIrQyzXK4kc1C6RJ5EkWKn/GZigByh2rEMryyT7qtWhpCLjKSikRa7ZJKIpBCP0nC2jp516qjoohqhNq8kftST3p+UolCDFqS4e4p7nLyspI6zkLEaiYygdJs0kSBlEjMAo/CUsKoYfSqVdIEiqfpzaJW6kNqT4oH4azptgGyIsmaWlpPMuygIoKs6n3ZwjKssoRidRH22h9yxsJOMij6UWKASZlyrQLE0ssCRYpoSlt6q3qngp0CtLGYKrgSjZKjWhPaDVqlEkySXmKwSaNaqWpFAlrqLGq3cl4JyBKVInNCdjKo8hK687HlOm0ixOoBgsUquup2EopiZepsgssCaXo82r0ivFLSMswKqKoKQpLy1kouQZrajCLEelJKYhHSYoQB2brIgROxl5qaul8a05KVsn7iTqFoqhPqJMLIerTawMqD2pla8gKFCq5yZAnNEoWawRrrSrO6pLK9ylkiu4qE8heptiprEh/ijZpBOqKBUoInQk6CD8pf0cxCPVKCEmzCYrmxUoayRzJ2GkhCStodeoBydznJAriybWqz+nJyj+rk2pkavjoK+kH6IZJpUoP6kSKrOstaUGLuMgvCj9qTMgC66ZrJ4gEC01odIqIi38KP4om5cVpwqnNiO+JBkpzKdeIruoqSzkpNelHyyEoW0pJZDppYinyCYfpwSs56x6Jg4naaj/rIwoEqgCJXwo8y1oKXyns5VDo7WoOhzZJSCt26X2IKYqIx9rpaShQqqfqlKm2yQ1JeynPaLtpkOnhScXnHuYpaiSrAArwhQbrFKtcS2LpSirvw5popscwSbeKaUeKqNSofYqQJhdryWkJqfsJCEoTCESq2CqLK8aIRSmQ6kLpA==';

  function hex(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
    return s;
  }
  // One model file's bytes, asked of the server afresh and checked: a missing, cut or different file is an error that names
  // the file, never a model that answers wrongly.
  // Where the server has none, the copy this browser keeps (`takeModels`) is read and checked the same way; where neither
  // has one the error carries `needModels`, and the dialog offers to take them from the downloaded zip.
  function modelBytes(file, state) {
    return fetch(MODEL_DIR + file.name, { cache: 'no-cache', credentials: 'same-origin' }).then(function (resp) {
      if (resp.ok) return resp.arrayBuffer();
      return modelKept(file.name).then(null, function () { return null; }).then(function (row) {
        if (row && row.bytes) return row.bytes;
        var e = new Error('The model file "' + file.name + '" is neither in ' + MODEL_FOLDER + ' of Stash\'s plugin directory (HTTP ' + resp.status + ') nor kept in this browser (IndexedDB).' +
          (resp.status === 404 ? ' The models are not part of the plugin: each Stash install or browser must get them separately.' : ''));
        e.needModels = true;
        throw e;
      });
    }).then(function (buf) { return checkModel(file, buf, state); });
  }
  function checkModel(file, buf, state) {
    if (buf.byteLength !== file.bytes) return Promise.reject(new Error('The model file "' + file.name + '" is ' + buf.byteLength + ' bytes, not the ' + file.bytes + ' of the one this was tested with.'));
    var subtle = window.crypto && window.crypto.subtle;
    // No hashing outside a secure context (plain http to another machine): the size is checked, and the page says so.
    if (!subtle) { state.unhashed = true; return Promise.resolve(buf); }
    return subtle.digest('SHA-256', buf).then(function (d) {
      if (hex(d) !== file.sha256) throw new Error('The model file "' + file.name + '" is not the one this was tested with (SHA-256 ' + hex(d).slice(0, 12) + '…, expected ' + file.sha256.slice(0, 12) + '…).');
      return buf;
    });
  }
  // The models a browser keeps: IndexedDB `gttx-fid-models`, store `files`, a row a file: { name, bytes }. A database of its
  // own, so the gallery's is never upgraded for it.
  var MODELS_DB = 'gttx-fid-models', MODELS_STORE = 'files', MODELS_ZIP = 'https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip';
  function modelsDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('This browser offers no IndexedDB here, so it cannot keep the models.')); return; }
      var open = window.indexedDB.open(MODELS_DB, 1);
      open.onupgradeneeded = function () { open.result.createObjectStore(MODELS_STORE, { keyPath: 'name' }); };
      open.onsuccess = function () { resolve(open.result); };
      open.onerror = function () { reject(open.error || new Error('IndexedDB refused')); };
    });
  }
  function modelsKept() { return modelsDb().then(function (db) { return idb(db.transaction(MODELS_STORE, 'readonly').objectStore(MODELS_STORE).count()); }); }
  function modelsForget() { return modelsDb().then(function (db) { return idb(db.transaction(MODELS_STORE, 'readwrite').objectStore(MODELS_STORE).clear()); }); }
  function modelKept(name) { return modelsDb().then(function (db) { return idb(db.transaction(MODELS_STORE, 'readonly').objectStore(MODELS_STORE).get(name)); }); }
  // The named entries of a zip, read by its directory: only they are read and inflated, never the whole file.
  function zipEntries(file, names) {
    var tail = Math.min(file.size, 65557);
    return file.slice(file.size - tail).arrayBuffer().then(function (buf) {
      var v = new DataView(buf), at = -1;
      for (var i = buf.byteLength - 22; i >= 0 && at < 0; i--) if (v.getUint32(i, true) === 0x06054b50) at = i;
      if (at < 0) throw new Error('"' + file.name + '" is not a zip file.');
      var start = v.getUint32(at + 16, true);
      return file.slice(start, start + v.getUint32(at + 12, true)).arrayBuffer();
    }).then(function (buf) {
      var v = new DataView(buf), p = 0, found = {}, out = {};
      while (p + 46 <= buf.byteLength && v.getUint32(p, true) === 0x02014b50) {
        var n = v.getUint16(p + 28, true), name = String.fromCharCode.apply(null, new Uint8Array(buf, p + 46, n)).replace(/^.*\//, '');
        if (names.indexOf(name) !== -1) found[name] = { method: v.getUint16(p + 10, true), packed: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) };
        p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      }
      var lacks = names.filter(function (k) { return !found[k]; });
      if (lacks.length) throw new Error('"' + file.name + '" does not hold ' + lacks.join(' or ') + ': it is not InsightFace\'s buffalo_l.zip.');
      return names.reduce(function (chain, k) {
        return chain.then(function () { return file.slice(found[k].at, found[k].at + 30).arrayBuffer(); }).then(function (head) {
          var h = new DataView(head), from = found[k].at + 30 + h.getUint16(26, true) + h.getUint16(28, true), part = file.slice(from, from + found[k].packed);
          if (found[k].method === 0) return part.arrayBuffer();
          if (found[k].method !== 8 || !window.DecompressionStream) throw new Error('This browser cannot unpack "' + k + '" from the zip. Unpack it yourself, into ' + MODEL_FOLDER + ' of Stash\'s plugin directory.');
          return new window.Response(part.stream().pipeThrough(new window.DecompressionStream('deflate-raw'))).arrayBuffer();
        }).then(function (bytes) { out[k] = bytes; });
      }, Promise.resolve()).then(function () { return out; });
    });
  }
  // The two models out of the zip the user picked, each checked as a served one is, then both kept in one transaction:
  // a wrong or cut file keeps nothing.
  function takeModels(file) {
    var state = {};
    return zipEntries(file, MODEL_FILES.map(function (f) { return f.name; })).then(function (got) {
      return Promise.all(MODEL_FILES.map(function (f) { return checkModel(f, got[f.name], state); })).then(function () { return modelsDb(); }).then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(MODELS_STORE, 'readwrite'), store = tx.objectStore(MODELS_STORE);
          MODEL_FILES.forEach(function (f) { store.put({ name: f.name, bytes: got[f.name] }); });
          tx.oncomplete = function () { resolve(state); };
          tx.onerror = tx.onabort = function () { reject(tx.error || new Error('This browser refused to keep the models (its storage may be full).')); };
        });
      });
    });
  }
  // The runtime is an ES module; `import()` is not syntax this script's language level has, so it is asked for by name.
  var importModule = new Function('u', 'return import(u);');

  function RealEngine() { this.ort = null; this.det = null; this.rec = null; this.backend = ''; this.notes = []; this.loading = null; this.chain = Promise.resolve(); }
  // The models loaded once a page: resolves to { backend: 'webgpu' | 'wasm', notes: [..] }.
  RealEngine.prototype.load = function () {
    var self = this;
    if (this.loading) return this.loading;
    var state = {}, bytes = {};
    this.loading = Promise.resolve().then(function () {
      return navigator.gpu ? navigator.gpu.requestAdapter().then(null, function () { return null; }) : null;
    }).then(function (adapter) {
      self.backend = adapter ? 'webgpu' : 'wasm';
      if (!adapter) self.notes.push('This browser offers no WebGPU here, so the models run on the processor: about 3 seconds a face.');
      return importModule(ORT_DIR + 'ort.webgpu.min.mjs').then(null, function (e) {
        throw new Error('The face runtime could not be loaded from this plugin\'s folder (' + ORT_DIR + 'ort.webgpu.min.mjs: ' + ((e && e.message) || e) +
          '). It ships with the plugin: install the plugin again.');
      });
    }).then(function (ort) {
      self.ort = ort;
      ort.env.wasm.wasmPaths = ORT_DIR;
      ort.env.wasm.numThreads = 1;
      return modelBytes(MODEL_FILES[0], state);
    }).then(function (b) { bytes.det = b; return modelBytes(MODEL_FILES[1], state); }).then(function (b) {
      bytes.rec = b;
      if (state.unhashed) self.notes.push('The model files were checked by size only: this page is not a secure context, so the browser offers no hashing.');
      return self.start(bytes);
    }).then(function () { return { backend: self.backend, notes: self.notes }; });
    // A failed load is asked again on the next open: the user may have put the files in place since.
    this.loading.then(null, function () { self.loading = null; });
    return this.loading;
  };
  // Both sessions on `this.backend`, the embedder then asked its built-in question; a WebGPU that answers wrongly is dropped,
  // said, and the processor used in its place.
  RealEngine.prototype.start = function (bytes) {
    var self = this, ort = this.ort, opts = { executionProviders: [this.backend] };
    return ort.InferenceSession.create(new Uint8Array(bytes.det), opts).then(function (s) {
      self.det = s;
      return ort.InferenceSession.create(new Uint8Array(bytes.rec), opts);
    }).then(function (s) {
      self.rec = s;
      return self.runRec(selfTestInput());
    }).then(function (out) {
      var got = unit(out), want = decodeVec(SELF_TEST_ANSWER), cos = got && want ? dot(got, want) : 0;
      if (cos >= SELF_TEST_MIN) return null;
      throw new Error('the embedder answered its built-in question wrongly (cosine ' + cos.toFixed(3) + ')');
    }).then(null, function (e) {
      var was = self.backend, release = [self.det, self.rec].map(function (s) { return s ? s.release().then(null, function () { return null; }) : null; });
      self.det = self.rec = null;
      return Promise.all(release).then(function () {
        if (was !== 'webgpu') throw new Error('The face models do not run in this browser: ' + (e && e.message || e) + '.');
        self.backend = 'wasm';
        self.notes.push('WebGPU is not used here: ' + (e && e.message || e) + '. The models run on the processor: about 3 seconds a face.');
        return self.start(bytes);
      });
    });
  };
  RealEngine.prototype.runRec = function (t) {
    var rec = this.rec, feeds = {};
    feeds[rec.inputNames[0]] = new this.ort.Tensor('float32', t, [1, 3, FACE_SIZE, FACE_SIZE]);
    return rec.run(feeds).then(function (out) { return out[rec.outputNames[0]].data; });
  };
  // Both sessions let go, after a load or a run in flight; the next `load` reads the model files again.
  RealEngine.prototype.unload = function () {
    var self = this;
    return Promise.resolve(this.loading).then(null, function () { return null; }).then(function () {
      return self.queue(function () {
        var was = [self.det, self.rec];
        self.det = self.rec = null; self.loading = null;
        return Promise.all(was.map(function (s) { return s ? s.release().then(null, function () { return null; }) : null; }));
      });
    });
  };
  // One call into a model at a time: the runtime refuses a second run while one is in flight.
  RealEngine.prototype.queue = function (fn) {
    var next = this.chain.then(fn);
    this.chain = next.then(null, function () { return null; });
    return next;
  };
  function canvasOf(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function planes(ctx, size, div) {
    var px = ctx.getImageData(0, 0, size, size).data, n = size * size, t = new Float32Array(3 * n), i, c;
    for (i = 0; i < n; i++) for (c = 0; c < 3; c++) t[c * n + i] = (px[i * 4 + c] - 127.5) / div;
    return t;
  }
  // The faces in `region` ({ x, y, w, h } in the frame's pixels; the whole frame without one), in the frame's pixels.
  RealEngine.prototype.detect = function (frame, region) {
    var self = this, r = region || { x: 0, y: 0, w: frame.width, h: frame.height };
    return this.queue(function () {
      var sc = DET_SIZE / Math.max(r.w, r.h), c = canvasOf(DET_SIZE, DET_SIZE), x = c.getContext('2d'), det = self.det, feeds = {};
      x.fillStyle = '#000'; x.fillRect(0, 0, DET_SIZE, DET_SIZE); x.imageSmoothingQuality = 'high';
      x.drawImage(frame.canvas, r.x, r.y, r.w, r.h, 0, 0, Math.round(r.w * sc), Math.round(r.h * sc));
      feeds[det.inputNames[0]] = new self.ort.Tensor('float32', planes(x, DET_SIZE, 128), [1, 3, DET_SIZE, DET_SIZE]);
      return det.run(feeds).then(function (out) {
        return decodeFaces(det.outputNames.map(function (nm) { return out[nm].data; })).map(function (d) {
          return { score: d.score, box: [d.box[0] / sc + r.x, d.box[1] / sc + r.y, d.box[2] / sc + r.x, d.box[3] / sc + r.y],
            kps: d.kps.map(function (q) { return [q[0] / sc + r.x, q[1] / sc + r.y]; }) };
        });
      });
    });
  };
  // A face as a vector of length 1, or null where its landmarks give no alignment or the model no numbers.
  RealEngine.prototype.embed = function (frame, kps) {
    var self = this;
    return this.queue(function () {
      var al = alignment(kps);
      if (!al) return null;
      var c = canvasOf(FACE_SIZE, FACE_SIZE), x = c.getContext('2d');
      x.fillStyle = '#000'; x.fillRect(0, 0, FACE_SIZE, FACE_SIZE); x.imageSmoothingQuality = 'high';
      x.setTransform(al[0], al[1], -al[1], al[0], al[2], al[3]);
      x.drawImage(frame.canvas, 0, 0);
      return self.runRec(planes(x, FACE_SIZE, 127.5)).then(unit);
    });
  };

  // ===== Frames: what is on screen, as pixels ==========================================================================
  // A frame is { canvas, width, height }. A canvas the browser will not let be read back (a picture from another origin)
  // throws here, with the reason, before anything is searched.
  function frameOf(source, w, h) {
    if (!w || !h) throw new Error('There is no picture to read yet.');
    var c = canvasOf(w, h), x = c.getContext('2d');
    x.drawImage(source, 0, 0, w, h);
    try { x.getImageData(0, 0, 1, 1); } catch (e) { throw new Error('The browser does not let this picture be read (' + (e && e.name || 'error') + ').'); }
    return { canvas: c, width: w, height: h };
  }
  function loaded(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { try { resolve(frameOf(img, img.naturalWidth, img.naturalHeight)); } catch (e) { reject(e); } };
      img.onerror = function () { reject(new Error('the picture could not be loaded')); };
      img.src = src;
    });
  }
  // Which frames of an animated picture of `count` are looked at: first, quarter, middle, three quarters, last - fewer where
  // two of them are the same frame.
  function gifPicks(count) {
    var out = [];
    [0, 0.25, 0.5, 0.75, 1].forEach(function (q) { var i = Math.round((count - 1) * q); if (out.indexOf(i) < 0) out.push(i); });
    return out;
  }
  var RealFrames = {
    // The player's frame as it stands, at the video's own size.
    ofVideo: function (video) {
      if (!video || video.readyState < 2) throw new Error('The player has no frame yet: start the scene, then try again.');
      return frameOf(video, video.videoWidth, video.videoHeight);
    },
    ofImage: function (img) {
      if (!img || !img.complete) throw new Error('The image has not loaded yet.');
      return frameOf(img, img.naturalWidth, img.naturalHeight);
    },
    // A scene's frame at a time, for the review: a video of its own, sought there. Rejects where the browser cannot play it.
    // A second try where the browser could not show the moment itself - a file it cannot play, or one it could not seek in time:
    // Stash's own transcode of the scene started at that moment, whose first frame is the one wanted (the user, 2026-12-05:
    // "build the second try through Stash's transcode stream").
    ofScene: function (url, seconds) {
      var self = this, live = transcodeAt(url, seconds);
      return this.sceneFrame(url, seconds).then(null, function (first) {
        if (!live) throw first;
        // Both reasons, each in its own words (the user, 2026-12-05, of the second try's own reason in the message: "Yes go ahead").
        // Its first frame is near the moment, not the moment (measured on 9998, 2026-12-05: further from the frame asked than
        // the file's own read in 39 scenes of 40), so the picture says so (the user, 2026-12-05: "a tooltip saying it is near
        // the moment. not exact").
        return self.sceneFrame(live, null, true).then(function (f) { f.near = true; return f; }, function (second) { throw new Error(((first && first.message) || first) + '; then ' + ((second && second.message) || second)); });
      });
    },
    // One read of a video: sought to `seconds`, or - null - its first frame as it comes. `live`: it is Stash's transcode, for the words.
    sceneFrame: function (url, seconds, live) {
      return new Promise(function (resolve, reject) {
        var v = document.createElement('video'), over = false, timer = 0, tries = 0, got = false;
        // Chrome can say "seeked" before the frame is painted: the canvas then comes back clear, and was shown as an empty box
        // (the user, 2026-12-02: "It stays background color"; not reproduced in headless Chrome). A clear one is looked at again.
        function shot() {
          var f, d, i, seen = false;
          if (over) return;
          try {
            f = frameOf(v, v.videoWidth, v.videoHeight);
            for (i = 1; i < 4 && !seen; i++) { d = f.canvas.getContext('2d').getImageData(Math.floor(f.width * i / 4), Math.floor(f.height * i / 4), 1, 1).data; seen = d[3] > 0; }
          } catch (e) { end(reject, e); return; }
          if (seen) end(resolve, f);
          else if (++tries > 30) end(reject, new Error(frameWhy('blank', live)));
          else setTimeout(shot, 100);
        }
        function end(fn, arg) {
          if (over) return;
          over = true;
          clearTimeout(timer);
          v.onloadedmetadata = v.onloadeddata = v.onseeked = v.onerror = null;
          v.removeAttribute('src');
          try { v.load(); } catch (e) { /* let go either way */ }
          fn(arg);
        }
        timer = setTimeout(function () { end(reject, new Error(frameWhy('slow', live, got, seconds !== null))); }, SEEK_MS);
        v.muted = true;
        v.preload = 'auto';
        v.onloadedmetadata = function () { got = true; if (seconds !== null) v.currentTime = Math.max(0, Math.min(seconds, (v.duration || seconds) - 0.1)); };
        v.onseeked = function () { if (seconds !== null && !over && !tries) shot(); };
        v.onloadeddata = function () { if (seconds === null && !over && !tries) shot(); };
        v.onerror = function () { var e = v.error; end(reject, new Error(frameWhy('error', live, got, false, e ? { code: e.code, message: e.message } : null))); };
        v.src = url;
      });
    },
    // A picture by its address on this server, for the gallery: rejects where it cannot be fetched or decoded. `n`: the frame
    // of an animated GIF to give, where the browser can take one apart; otherwise the picture as the browser draws it.
    // A picture's bytes as a short text, for one question: is the picture at this address the one read before? Stash puts the
    // entity's update time in the address (`/performer/<id>/image?t=<updated_at>`, internal/api/urlbuilders/performer.go:24) and
    // every update sets a new one (`NewPerformerPartial`, pkg/models/model_performer.go:101), so the address alone moves at any
    // write to the performer, the picture untouched.
    // shortcut: FNV-1a in 32 bits beside the length, two different pictures of one performer agreeing once in billions; a longer hash (SubtleCrypto, HTTPS or localhost only) if a wrong "same" is ever seen.
    hashOf: function (url) {
      return window.fetch(url, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
        var b = new Uint8Array(buf), h = 0x811c9dc5;
        for (var i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193); }
        return b.length + ':' + (h >>> 0).toString(16);
      });
    },
    ofUrl: function (url, n) {
      if (n === undefined || n === null) return loaded(url);
      return RealFrames.framesOfUrl(url, [n]).then(function (fs) { return fs[0]; });
    },
    // The frames of a picture to look for a face in (the user, 2026-12-03, of an animated GIF: "find faces in 5 frames and keep
    // the best? (first, first quarter, middle, third quarter and Last Frame, or less when less than 5 frames)"): those of an
    // animated GIF, each { canvas, width, height, n }; any other picture, a GIF of one frame, and a browser without
    // `ImageDecoder` give the picture alone, as `ofUrl` does. `only`: the frame numbers to give instead of the five.
    framesOfUrl: function (url, only) {
      // The bytes at hand are drawn as they are, not fetched twice. Not through an address of their own: Stash's page policy
      // lets an <img> load `data:` and the network, never `blob:` (`internal/api/server.go`, `imageSrc`, read 2026-12-04).
      var again = function () { return loaded(url).then(function (f) { return [f]; }); };
      var still = function (buf) {
        if (!buf || typeof window.createImageBitmap !== 'function') return again();
        return window.createImageBitmap(new Blob([buf])).then(function (bm) {
          var f;
          try { f = frameOf(bm, bm.width, bm.height); } finally { bm.close(); }
          return [f];
        }, again);
      };
      if (typeof window.ImageDecoder !== 'function' || typeof window.fetch !== 'function') return still();
      return window.fetch(url, { credentials: 'same-origin' }).then(function (res) {
        if (!res.ok) throw new Error('the picture could not be loaded');
        return res.arrayBuffer();
      }).then(function (buf) {
        var head = new Uint8Array(buf.slice(0, 4));
        if (!(head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x38)) return still(buf);   // not "GIF8"
        var dec = new window.ImageDecoder({ data: buf, type: 'image/gif' }), close = function () { try { dec.close(); } catch (e) { /* gone either way */ } };
        // Both: with the bytes at hand `completed` is settled before the frames are listed (seen in Chrome, 2026-12-04).
        return Promise.all([dec.tracks.ready, dec.completed]).then(function () {
          var count = dec.tracks.selectedTrack.frameCount, at = only || gifPicks(count), out = [];
          if (count < 2) return still(buf);
          function next(i) {
            if (i >= at.length) return out;
            var n = Math.max(0, Math.min(at[i], count - 1));
            return dec.decode({ frameIndex: n }).then(function (r) {
              var f;
              try { f = frameOf(r.image, r.image.displayWidth, r.image.displayHeight); } finally { r.image.close(); }
              f.n = n;
              out.push(f);
              return next(i + 1);
            });
          }
          return next(0);
        }).then(function (r) { close(); return r; }, function () { close(); return still(buf); });   // a GIF that cannot be taken apart is a still
      }, function () { return still(); });
    },
    // The frame drawn into a canvas of the dialog's, fitted to `maxW` x `maxH`; the scale it was drawn at.
    // `grow`: a picture smaller than that is drawn larger, to fill it.
    paint: function (canvas, frame, maxW, maxH, grow) {
      var sc = Math.min(grow ? Infinity : 1, maxW / frame.width, maxH / frame.height);
      canvas.width = Math.max(1, Math.round(frame.width * sc)); canvas.height = Math.max(1, Math.round(frame.height * sc));
      canvas.getContext('2d').drawImage(frame.canvas, 0, 0, canvas.width, canvas.height);
      return canvas.width / frame.width;
    },
    // One face of the frame with a margin around it, as tall as the performer's picture it is shown beside.
    crop: function (frame, box) {
      var w = box[2] - box[0], h = box[3] - box[1], pad = Math.round(Math.max(w, h) * 0.2);
      var x = Math.max(0, Math.round(box[0] - pad)), y = Math.max(0, Math.round(box[1] - pad));
      var cw = Math.min(frame.width, Math.round(box[2] + pad)) - x, ch = Math.min(frame.height, Math.round(box[3] + pad)) - y;
      if (cw < 1 || ch < 1) return null;
      var c = document.createElement('canvas');
      c.height = 88; c.width = Math.max(1, Math.round(cw * 88 / ch));
      c.getContext('2d').drawImage(frame.canvas, x, y, cw, ch, 0, 0, c.width, c.height);
      return c;
    },
    // One face of the frame with room around it for the head, at the picture's own size, as a JPEG's `data:` address: a new
    // performer's profile picture. null where nothing can be cut.
    portrait: function (frame, box) {
      var w = box[2] - box[0], h = box[3] - box[1], pad = Math.round(Math.max(w, h) * 0.6);
      var x = Math.max(0, Math.round(box[0] - pad)), y = Math.max(0, Math.round(box[1] - pad));
      var cw = Math.min(frame.width, Math.round(box[2] + pad)) - x, ch = Math.min(frame.height, Math.round(box[3] + pad)) - y;
      if (cw < 1 || ch < 1) return null;
      var c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      c.getContext('2d').drawImage(frame.canvas, x, y, cw, ch, 0, 0, cw, ch);
      return c.toDataURL('image/jpeg', 0.92);
    }
  };

  // ===== The gallery: one face from each performer's profile picture, kept in this browser ==================================
  // IndexedDB `gttx-fid`, store `derived`, a row a performer: { id, stamp, model, vec | null }. `stamp` is the image's address
  // on this server (it carries the time the performer last changed), so another image under the same id is another row;
  // `vec: null` is an image the detector found no face in. A failed fetch writes nothing: unknown, asked again next time.
  var DB_NAME = 'gttx-fid', DB_STORE = 'derived';
  function idb(req) { return new Promise(function (resolve, reject) { req.onsuccess = function () { resolve(req.result); }; req.onerror = function () { reject(req.error || new Error('IndexedDB refused')); }; }); }
  var _db = null;
  function galleryDb() {
    if (_db) return _db;
    _db = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('This browser offers no IndexedDB here, so the gallery cannot be kept.')); return; }
      var open = window.indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = function () { open.result.createObjectStore(DB_STORE, { keyPath: 'id' }); };
      open.onsuccess = function () { resolve(open.result); };
      open.onerror = function () { reject(open.error || new Error('IndexedDB refused')); };
    });
    _db.then(null, function () { _db = null; });
    return _db;
  }
  function galleryRows() { return galleryDb().then(function (db) { return idb(db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).getAll()); }); }
  function galleryRow(id) { return galleryDb().then(function (db) { return idb(db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(String(id))); }); }
  function galleryPut(row) { return galleryDb().then(function (db) { return idb(db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).put(row)); }); }
  function galleryClear() { return galleryDb().then(function (db) { return idb(db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).clear()); }); }
  function galleryDrop(ids) {
    if (!ids.length) return Promise.resolve();
    return galleryDb().then(function (db) {
      var store = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE);
      return Promise.all(ids.map(function (id) { return idb(store.delete(id)); }));
    });
  }
  // The image's address without the server's own name for itself, which changes with how the page was reached.
  function imageStamp(path) { return String(path || '').replace(/^[a-z]+:\/\/[^\/]+/i, ''); }
  function hasOwnImage(path) { return !!path && !/[?&]default=true(&|$)/.test(path); }
  var realEngine = new RealEngine();
  function eng() { return hooks.engine || realEngine; }
  function frm() { return hooks.frames || RealFrames; }

  // ===== The library as a search sees it ================================================================================
  var FIELD = 'ᱜ╦╦🞮_Face_Samples';
  var PERFORMER_FIELDS = 'id name disambiguation alias_list gender birthdate ethnicity country hair_color tattoos piercings image_path custom_fields stash_ids { endpoint stash_id } urls';
  // Every performer, in one read. Rejects unless the list is whole: what is dropped from the gallery afterwards is decided
  // by who is missing from it, and a list cut short would call a performer gone.
  function readPerformers() {
    return gqlRequest('query FIDPerformers { findPerformers(filter: { per_page: -1 }) { count performers { ' + PERFORMER_FIELDS + ' } } }').then(function (d) {
      var r = d && d.findPerformers, list = r && r.performers;
      if (!list || typeof r.count !== 'number' || list.length !== r.count) throw new Error('the performer list came back incomplete');
      return list;
    });
  }
  // Who Face Identifier leaves out, as { id: true }: the performers carrying the tag a setting names. A read that fails
  // fails the library's: a list that might hold an excluded performer is not searched.
  // The two custom fields, described in Custom Fields Bulk Editor's store where it has no text for them and locked there once -
  // a lock stops an edit by hand, never this plugin's own write - as the plugin loads, the settings read: a default description is a
  // default setting (the user, 2026-11-23), filed when those are and not when a dialog opens (2026-12-03: "I still don't see any").
  var SAMPLES_DESCRIPTION = 'The faces confirmed for this performer in ' + PLUGIN_NAME + ' (FID): for each, the numbers a face is ' +
    'matched by, where it was seen and when. Data, not text to read or edit. Read on performers only.\n\nRead and written by FID: ' +
    'a face confirmed in Face ID is added, and Review Face ID Samples and the performer\'s page take one off or set one aside.';
  var EXCLUDE_DESCRIPTION = 'Set to anything but 0, false, no or off, leaves this performer out of ' + PLUGIN_NAME + ' (FID): their ' +
    'image is not read into its gallery, their samples are not compared, and no list names them. Read on performers only.\n\n' +
    'Read by FID; set by hand, or by Leave Performer Out and Take Performer Back in its Review Face ID Samples... dialog.';
  var NOT_DESCRIPTION = 'The performers who are not in this scene or image, one a line as Name [id]: ' + PLUGIN_NAME + ' (FID) does not suggest them for it again. ' +
    'A line ending @cover is of the scene\'s cover alone, and one ending @ and seconds of that frame alone. Read on scenes and images.\n\nRead and written by FID: ' +
    'Exclude Face ID Sample, in Scan for Face ID..., adds a line, and Remove FID Exception..., on the scene\'s or image\'s page, takes one off.';
  var YES_DESCRIPTION = 'The performers recorded as in this scene or image without being added to it, one a line as Name [id]: ' + PLUGIN_NAME + ' (FID) does not list them for it again. ' +
    'A line ending @cover is of the scene\'s cover alone. Read on scenes and images.\n\nRead and written by FID: Confirm Performer, in Scan for Face ID..., adds a line, ' +
    'and Remove Confirmation there, or Remove FID Exception... on the scene\'s or image\'s page, takes one off.';
  var SCAN_DESCRIPTION = 'What ' + PLUGIN_NAME + ' (FID) found when it scanned this scene\'s cover or this image: the date, the face model, how many faces, and the performers they ' +
    'look most like with their scores and places. Data, not text to read or edit. Read on scenes and images.\n\nRead and written by FID: Scan for Face ID... writes it, so a picture ' +
    'is not read twice, and lists it. Taking the field off has the picture scanned again.';
  var SCAN_OUT_DESCRIPTION = 'Set to anything but 0, false, no or off - True, or a few words saying why - leaves this scene or image out of Scan for Face ID... in ' + PLUGIN_NAME +
    ' (FID): its picture is not read, and what an earlier scan found in it is not listed. Read on scenes and images.\n\nRead by FID; set by hand.';
  var LOOK_DESCRIPTION = 'The performers this one looks most like, as ' + PLUGIN_NAME + ' (FID) scores their faces: at most five, the most alike first, one a line as ' +
    'Name [id] and the score. Derived from the faces this browser keeps, and written again when they change. Read on performers only.\n\nRead and written by FID while ' +
    'Keep Look-Alikes in Stash is on: a gallery build and Find Look-Alike Performers... write it, and the performer\'s page shows it under Face ID Samples.';
  var _described = false;
  function describeFields() {
    var api = (coop().api || {}).CustomFieldsBulkEditor;
    if (_described || !api || typeof api.describeField !== 'function') return;
    _described = true;
    // A read that failed is asked again at a later tick: nothing is filed under a default name the settings may have replaced.
    Promise.resolve(settingsRead()).then(function () {
      var mine = {}, exclude = String(settings().a6ExcludeField || '').trim();
      mine[FIELD] = SAMPLES_DESCRIPTION;
      mine[NOT_FIELD] = NOT_DESCRIPTION;
      mine[YES_FIELD] = YES_DESCRIPTION;
      mine[SCAN_FIELD] = SCAN_DESCRIPTION;
      mine[LOOK_FIELD] = LOOK_DESCRIPTION;
      if (exclude && exclude !== FIELD && exclude !== NOT_FIELD && exclude !== SCAN_FIELD) mine[exclude] = EXCLUDE_DESCRIPTION;
      if (scanExcludeField() && !mine[scanExcludeField()]) mine[scanExcludeField()] = SCAN_OUT_DESCRIPTION;
      if (typeof api.lockOnceAll === 'function') api.lockOnceAll(Object.keys(mine)).then(null, function () {});
      Object.keys(mine).forEach(function (name) {
        api.describeField(name, mine[name]).then(null, function () { /* a sentence is not worth an error */ });
      });
    }, function () { _described = false; });
  }

  // The ids of the tags of one name, whatever the case: none for an empty box or a name no tag has.
  function tagIdsNamed(name) {
    name = String(name || '').trim();
    if (!name) return Promise.resolve([]);
    return gqlRequest('query FIDExcludeTag($n: String!) { findTags(tag_filter: { name: { value: $n, modifier: EQUALS } }, filter: { per_page: -1 }) { tags { id name } } }', { n: name }).then(function (d) {
      return ((d && d.findTags && d.findTags.tags) || []).filter(function (t) { return String(t.name).toLowerCase() === name.toLowerCase(); }).map(function (t) { return String(t.id); });
    });
  }
  function excludedByTag() {
    return tagIdsNamed(settings().a5ExcludeTag).then(function (ids) {
      if (!ids.length) return {};
      return gqlRequest('query FIDExcluded($ids: [ID!]) { findPerformers(performer_filter: { tags: { value: $ids, modifier: INCLUDES } }, filter: { per_page: -1 }) { count performers { id } } }', { ids: ids }).then(function (r) {
        var f = r && r.findPerformers, list = f && f.performers, out = {};
        if (!list || typeof f.count !== 'number' || list.length !== f.count) throw new Error('the list of excluded performers came back incomplete');
        list.forEach(function (p) { out[String(p.id)] = true; });
        return out;
      });
    });
  }
  // And those with a value in the custom field another setting names: anything but empty, 0, false, no or off.
  function valueSet(v) { return v != null && !/^(|0|false|no|off)$/i.test(String(v).trim()); }
  function fieldExcludes(p) {
    var key = String(settings().a6ExcludeField || '').trim();
    return !!key && valueSet((p.custom_fields || {})[key]);
  }
  // The same for a scene or image and the scan: the custom field one setting names, and (`scanOuts`) the tag another does.
  function scanExcludeField() { return String(settings().a8ScanExcludeField || '').trim(); }
  // The kinds of picture a scan may read, a switch each (the user, 2026-12-04: "setting options for 3 types of scans each
  // enabled and disable"; frames are the third, with the frames' scan): off, its tick leaves the task's dialog and its button
  // the page.
  function scanKinds() { var s = settings(); return { image: s.b1ScanImages !== false, scene: s.b2ScanSceneCovers !== false }; }
  function scanOuts() {
    return tagIdsNamed(settings().a7ScanExcludeTag).then(function (ids) {
      var tags = {};
      ids.forEach(function (id) { tags[id] = true; });
      return { tags: tags, field: scanExcludeField() };
    });
  }
  // The performers, the faces known of them, and who still waits for the gallery:
  //   rows       [{ id, vec, kind: 'image' | 'sample', src, at }]  what a face is compared with
  //   pending    performers with an image of their own and no row for it yet
  //   noFace     how many images the detector found no face in (`noFaceIds`: whose); `never`: how many are recorded as never used
  //   off        performer id -> the face set aside on them; `offRows`: the gallery row it matched, left out of `rows`
  //   skipped    { other: samples of another model, unreadable: [performer], }
  function loadLibrary() {
    var unkept = false;
    // A browser that keeps nothing (a private window, a full disk) still answers: the gallery is then this dialog's alone.
    return Promise.all([readPerformers(), galleryRows().then(null, function (e) { unkept = (e && e.message) || String(e) || 'refused'; return []; }), excludedByTag()]).then(function (r) {
      // An excluded performer is not in the library a dialog works on, and the face the gallery kept of them goes with the rows of the gone.
      var all = r[0].length, out = [], tagName = String(settings().a5ExcludeTag || '').trim();
      var kept = r[0].filter(function (p) {
        var byTag = !!r[2][String(p.id)], byField = fieldExcludes(p);
        if (byTag || byField) out.push({ p: p, tag: byTag ? tagName : '', field: byField });
        return !byTag && !byField;
      });
      var lib = { excluded: all - kept.length, out: out, performers: kept, byId: {}, facts: {}, shown: {}, rows: [], pending: [], stale: {}, withImage: 0, noFace: 0, never: 0, noFaceIds: [], off: {}, offRows: {}, otherModel: 0, unreadable: [], unkept: unkept };
      var cached = {}, gone = [];
      r[1].forEach(function (row) { cached[row.id] = row; });
      lib.performers.forEach(function (p) {
        var id = String(p.id), stamp = imageStamp(p.image_path), row = cached[id], parsed = parseSamples((p.custom_fields || {})[FIELD]);
        lib.byId[id] = p;
        lib.facts[id] = hintFacts(p, lib.shown);
        delete cached[id];
        if (hasOwnImage(p.image_path)) {
          lib.withImage++;
          // A picture never used is never read: it has its place in the review, and no row.
          if (parsed.ok && parsed.model === MODEL_ID && parsed.off && parsed.off.all) { lib.never++; lib.offRows[id] = { vec: null, box: null }; }
          else if (row && row.stamp === stamp && row.model === MODEL_ID) imageRow(lib, p, parsed, row.vec, row.box, row.n);
          else {
            lib.pending.push(p);
            // The face read at another address, with its picture's hash: the build asks whether the picture is the same one (`buildLocked`).
            if (row && row.model === MODEL_ID && row.h) lib.stale[id] = row;
          }
        }
        if (!parsed.ok) lib.unreadable.push(p);
        else if (parsed.model !== MODEL_ID) lib.otherModel += parsed.samples.length;
        else {
          if (parsed.off) lib.off[id] = parsed.off;
          parsed.samples.forEach(function (s) { lib.rows.push({ id: id, vec: s.vec, kind: 'sample', src: s.src, at: s.at, e: s.e }); });
        }
      });
      // A row whose performer the whole list no longer holds: deleted, or merged away.
      for (var k in cached) if (hasOwn(cached, k)) gone.push(cached[k].id);
      return galleryDrop(gone).then(function () { return lib; }, function () { return lib; });
    });
  }
  // A performer's profile picture as a row - unless its face is the one set aside on them. Told by the numbers, so another image
  // of theirs is used as any other.
  // `n`: the frame of an animated picture the face is in; undefined for a still.
  function imageRow(lib, p, parsed, vec, box, n) {
    var id = String(p.id);
    if (!vec) { lib.noFace++; lib.noFaceIds.push(id); return; }
    if (parsed.ok && parsed.off && parsed.off.vec && dot(parsed.off.vec, vec) >= DUPLICATE_AT) { lib.offRows[id] = { vec: vec, box: box || null, n: n }; return; }
    lib.rows.push({ id: id, vec: vec, kind: 'image', src: '', at: '', box: box || null, n: n });
  }
  function faceArea(f) { return (f.box[2] - f.box[0]) * (f.box[3] - f.box[1]); }
  function largestFace(faces) {
    var best = null, area = -1;
    faces.forEach(function (f) { var a = faceArea(f); if (a > area) { area = a; best = f; } });
    return best;
  }
  // The face a picture stands for: the largest of each frame looked at - one, but for an animated GIF - and of those the one
  // the detector is surest of, the larger on a tie. Resolves to { frame, face }, or null where no frame shows a face.
  // null where the bytes cannot be read, or a stand-in gives none: the picture is then read as a new one.
  function pictureHash(url) {
    var F = frm();
    return F.hashOf ? Promise.resolve().then(function () { return F.hashOf(url); }).then(null, function () { return null; }) : Promise.resolve(null);
  }
  function pictureFace(url) {
    var F = frm();
    return (F.framesOfUrl ? F.framesOfUrl(url) : F.ofUrl(url).then(function (f) { return [f]; })).then(function (frames) {
      var best = null, at = 0;
      function next() {
        var frame = frames[at++];
        if (!frame) return best;
        return eng().detect(frame).then(function (faces) {
          var f = largestFace(faces);
          if (f && (!best || f.score > best.face.score || (f.score === best.face.score && faceArea(f) > faceArea(best.face)))) best = { frame: frame, face: f };
          return next();
        });
      }
      return next();
    });
  }
  // The gallery's waiting performers, one at a time: the image fetched, its largest face embedded and kept. `step(done, failed)`
  // after each; `stopped()` true ends it before the next. Resolves to { done, failed, stopped }. A performer whose image
  // could not be fetched stays pending and is counted, never kept as "no face".
  // Under the browser's one build lock, where it has locks (`BUILD_LOCK`, with the rest of it): not free, a build runs in
  // another tab - or a tab waiting on one holds the lock for the moment it takes to learn of its end - and this one ends
  // as a stopped build that read nothing (`far`), the tab waiting for the release with the others.
  function buildGallery(lib, step, stopped) {
    var L = lockman();
    if (!L) return buildLocked(lib, step, stopped);
    return L.request(BUILD_LOCK, { ifAvailable: true }, function (lock) {
      if (!lock) {
        farWait();
        return farSync().then(function () { return { done: 0, failed: 0, stopped: true, far: true }; });
      }
      _far.mine = true;
      return buildLocked(lib, step, stopped).then(function (r) { _far.mine = false; return r; }, function (e) { _far.mine = false; throw e; });
    });
  }
  function buildLocked(lib, step, stopped) {
    var done = 0, failed = 0, read = 0, queue = lib.pending.slice();
    lib.autoBuilt = true;   // Auto-Build Gallery makes its press once a library read
    // With Keep Look-Alikes in Stash on, a build that read a face ends by working the lists out again and writing those that changed.
    function end(was) {
      tell({ t: 'end' });
      var r = { done: done, failed: failed, stopped: was };
      // `read`, not `done`: pictures only found again at a moved address change no list.
      if (was || !read || !settings().c1KeepLookAlikes) return r;
      // Said for what it is, here and in the other tabs (the user, 2026-12-07, of a line that read "6201 of 6201 ... building in another tab": "(b)").
      lib.looking = true;
      tell({ t: 'look' });
      step(done, failed);
      var over = function () { lib.looking = false; };
      return lookPairs(lib.rows.slice(), stopped).then(function (pairs) { return pairs ? lookStore(lib, pairs, stopped) : null; }).then(function (k) { over(); r.look = k; return r; }, function (e) { over(); throw e; });
    }
    function next() {
      if (stopped()) return end(true);
      var p = queue.shift();
      if (!p) return end(false);
      var id = String(p.id), stamp = imageStamp(p.image_path), old = lib.stale[id];
      return pictureHash(stamp).then(function (h) {
        // The same picture at an address that moved - any write to the performer moves it (`hashOf`): the face read then stands,
        // under the new address, and nothing is looked for (the user, 2026-12-07: "Go ahead (a) and (b)").
        if (h && old && old.h === h) return { vec: old.vec, box: old.box, n: old.n, h: h };
        return pictureFace(stamp).then(function (b) {
          // The face's place is kept with it - and its frame, in an animated picture - so the review can show which face this is.
          return b ? eng().embed(b.frame, b.face.kps).then(function (v) { return v ? { vec: v, box: b.face.box.map(Math.round), n: b.frame.n } : null; }) : null;
        }).then(function (found) { read++; return { vec: found ? found.vec : null, box: found ? found.box : null, n: found ? found.n : undefined, h: h }; });
      }).then(function (found) {
        var vec = found.vec || null, box = found.box || null, row = { id: id, stamp: stamp, model: MODEL_ID, vec: vec, box: box };
        if (found.n !== undefined) row.n = found.n;
        if (found.h) row.h = found.h;
        delete lib.stale[id];
        return galleryPut(row).then(null, function (e) { lib.unkept = lib.unkept || (e && e.message) || String(e) || 'refused'; }).then(function () {
          var at = lib.pending.indexOf(p);
          if (at >= 0) lib.pending.splice(at, 1);
          imageRow(lib, p, parseSamples((p.custom_fields || {})[FIELD]), vec, box, row.n);
          done++;
          tell({ t: 'row', row: row });
        });
      }, function () { failed++; tell({ t: 'beat' }); }).then(function () { step(done, failed); return next(); });
    }
    return Promise.resolve().then(next);
  }

  // ── Styles ────────────────────────────────────────────────────────────────

  // Open Maximized: how the picture opens, kept in this browser alone - the dialog writes nothing to Stash for it.
  var OPEN_MAX_KEY = '__GTTx__.fidOpenMaximized';
  function openMax() { try { return window.localStorage.getItem(OPEN_MAX_KEY) === '1'; } catch (e) { return false; } }
  function keepOpenMax(on) {
    try { if (on) window.localStorage.setItem(OPEN_MAX_KEY, '1'); else window.localStorage.removeItem(OPEN_MAX_KEY); return true; } catch (e) { return false; }
  }
  // Maximize and Restore as the user drew them (2026-12-02): "Medium Square with arrows going out at corners / Large Square with
  // arrows going inward at corners".
  function glyph(d) {
    return '<svg class="fid-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>';
  }
  var GLYPH_MAX = glyph('M8 8h8v8H8zM8 8L3 3M3 6.5V3h3.5M16 8l5-5M17.5 3H21v3.5M8 16l-5 5M3 17.5V21h3.5M16 16l5 5M21 17.5V21h-3.5');
  var GLYPH_RESTORE = glyph('M3 3h18v18H3zM6 6l4.5 4.5M10.5 7.5v3h-3M18 6l-4.5 4.5M13.5 7.5v3h3M6 18l4.5-4.5M10.5 16.5v-3h-3M18 18l-4.5-4.5M13.5 16.5v-3h3');
  // A breathing ring on Core's keyframes, as Core's own (`breatheCss` there) and Stash-Box Sync's: the green ring's opacity alone
  // moves, on a `::after`, which the compositor runs with no repaint. `inset`: the element's border widths, negated.
  function breatheCss(sel, inset) {
    return sel + '{position:relative;box-shadow:0 0 0 2px var(--gttx-fg,#f5f8fa);}' + sel + '::after{content:"";position:absolute;inset:' + (inset || '0') +
      ';border-radius:inherit;box-shadow:0 0 0 3px #28a745;pointer-events:none;animation:gttx-breathe 1s ease-in-out infinite;}';
  }
  var CSS =
    // Kept literally identical to the sibling plugins' CSS wherever the dialogs
    // overlap, down to the hex values; `.tests/style.test.js` pins the overlap.
    '.fid-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.fid-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.fid-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.fid-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.fid-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.fid-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.fid-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.fid-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.fid-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;' +
    'font-size:var(--gttx-fs-body,.8rem);line-height:1.35;min-height:14rem;}' +
    '.fid-line{white-space:pre-wrap;word-break:break-word;}' +
    '.fid-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    '.fid-ERROR{color:var(--gttx-error,#ff7373);} .fid-WARN{color:var(--gttx-highlight,#ffc107);}' +
    '.fid-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.fid-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.fid-foot button{margin-right:.5rem;}' +
    '.fid-foot>.fid-progress{padding:0 .5rem;border-bottom:0;}' +
    // `!important`, because a hidden utility that loses a cascade is not one.
    '.fid-hidden{display:none !important;}' +
    // Stash's own .sub-heading is white-space: normal, so this plugin's description
    // would collapse into one paragraph. Scoped to the group we marked, never to
    // .sub-heading at large: another plugin's description is not ours to reflow.
    '.fid-own-group .sub-heading{white-space:pre-wrap;}' +
    '.fid-own-group .sub-heading .fid-p{margin:0 0 .35em;}' +
    '.fid-own-group .sub-heading .fid-p:last-child{margin-bottom:0;}' +
    // A per-setting description shows its first paragraph and hides the rest in a
    // tooltip. These rules are shared with the sibling plugins and `.tests/style.test.js`
    // compares them with the prefix stripped: keep them byte-identical, or change them
    // all together.
    '.fid-tipped{position:relative;}' +
    '.fid-tip{margin-left:.35rem;cursor:pointer;opacity:.65;font-style:normal;' +
    'font-size:1.05em;}' +
    '.fid-tip:hover,.fid-tip:focus{opacity:1;outline:none;}' +
    // pointer-events:none is load-bearing: a box that took the pointer would fire
    // mouseleave on the name, close, and reopen - a flicker loop while it is hovered.
    '.fid-tipbox{display:none;position:absolute;left:0;bottom:calc(100% + .35rem);' +
    'z-index:1500;width:max-content;max-width:100%;padding:.5rem .65rem;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;' +
    'font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.fid-tipped.fid-tip-open .fid-tipbox{display:block;}' +
    // The group description sits in the group header, outside the <Collapse>, so it is
    // on screen whether the group is expanded or not. Hiding all but the first paragraph
    // is the only thing that shortens it.
    '.fid-desc-collapsed .fid-p:not(:first-child){display:none;}' +
    '.fid-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    '.fid-modal.fid-tall{height:88vh;}' +
    // A dialog's body takes what its height leaves and scrolls there: no share of the window of its own, so a folded description
    // gives a list its lines (the user, 2026-12-05: "does not grow to the full height available after the dialog description is
    // collapsed"), and a long merge plan stays above its footer (seen on 9998, 2026-12-05: the lines ran over Merge and Cancel).
    '.fid-planbody{padding:.75rem 1rem;flex:1 1 auto;min-height:0;overflow:auto;}' +
    '.fid-who-cols{flex:1 1 auto;display:flex;min-height:0;}' +
    '.fid-who-half{overflow:auto;padding:.5rem 1rem;min-width:0;}' +
    '.fid-who-frame{flex:1 1 58%;border-right:1px solid var(--gttx-border,#394b59);display:flex;flex-direction:column;}' +
    // The line ends under the picture pane's right edge: the pane is 58% of the dialog with 1rem of padding, the foot has 1rem a side.
    '.fid-frame-foot{flex:0 0 calc(58% - .84rem);min-width:0;display:flex;align-items:center;gap:.5rem;}' +
    '.fid-frame-foot .fid-legend{flex:1 1 auto;min-width:0;margin:0;}' +
    '.fid-foot .fid-maxbtn{margin-right:0;padding:.2rem .35rem;line-height:1;}' +
    '.fid-glyph{display:block;width:1.3em;height:1.3em;}' +
    '.fid-known,.fid-wrote{margin:0 0 .35rem;}' +
    '.fid-openmax{flex:0 0 auto;margin:0;white-space:nowrap;cursor:pointer;color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-body,.8rem);}' +
    '.fid-openmax input{margin-right:5px;}' +
    '.fid-who-side{flex:1 1 42%;}' +
    '.fid-stage{position:relative;display:inline-block;align-self:flex-start;flex:0 0 auto;line-height:0;cursor:crosshair;-webkit-user-select:none;user-select:none;}' +
    '.fid-face{position:absolute;box-sizing:border-box;border:2px solid var(--gttx-accent,#7cc4ff);color:var(--gttx-accent,#7cc4ff);' +
    'font-size:var(--gttx-fs-body,.8rem);line-height:1.1;font-weight:600;padding:1px 3px;cursor:pointer;}' +
    '.fid-face-on{border-color:var(--gttx-highlight,#ffc107);color:var(--gttx-highlight,#ffc107);}' +
    // The face being searched breathes as a stale Rescan does; a box keeps its place, which the ring's own rule would take.
    breatheCss('.fid-build.fid-glow', '-1px') + breatheCss('.fid-rescan.fid-glow', '-1px') +
    breatheCss('.fid-stage .fid-face-on', '-2px') + '.fid-stage .fid-face-on{position:absolute;}' +
    '.fid-face-small{border-style:dashed;border-color:var(--gttx-dim,#a0b0bc);color:var(--gttx-dim,#a0b0bc);cursor:default;}' +
    '.fid-drag{position:absolute;box-sizing:border-box;border:1px dashed var(--gttx-fg,#f5f8fa);pointer-events:none;}' +
    '.fid-gallery{color:var(--gttx-muted,#a7b6c2);margin-bottom:.5rem;} .fid-building{color:var(--gttx-highlight,#ffc107);}' +
    '.fid-hints{border-top:1px solid var(--gttx-border,#394b59);border-bottom:1px solid var(--gttx-border,#394b59);padding:.5rem 0;margin-bottom:.5rem;}' +
    '.fid-hints-head,.fid-results-head{font-weight:600;margin:.25rem 0;}' +
    '.fid-hints-head{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;}' +
    '.fid-marks{margin-left:auto;display:flex;flex-wrap:wrap;gap:.5rem 1rem;font-weight:400;}' +
    '.fid-markhint{display:flex;align-items:center;gap:.25rem;margin:0;}' +
    '.fid-hint-flat{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem;margin-bottom:.5rem;}' +
    '.fid-hint-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5rem;}' +
    '.fid-hintcol{min-width:0;}' +
    '.fid-hint-name{color:var(--gttx-dim,#a0b0bc);font-size:var(--gttx-fs-body,.8rem);}' +
    '.fid-hintopts{max-height:112px;overflow:auto;border:1px solid var(--gttx-border,#394b59);border-radius:3px;}' +
    '.fid-hintopts-whole{max-height:none;overflow:visible;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}' +
    '.fid-hintopt{display:flex;align-items:flex-start;gap:8px;padding:3px 4px;margin:0;line-height:20px;cursor:pointer;}' +
    '.fid-hintopt>*{min-width:0;}' +
    '.fid-hintopt input{flex:0 0 auto;width:13px;height:13px;margin:4px 0 0;}' +
    '.fid-hintopt-name{overflow-wrap:anywhere;word-break:break-word;}' +
    '.fid-mode{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);' +
    'border-radius:3px;padding:.1rem .35rem;font-size:var(--gttx-fs-strong,.85rem);max-width:100%;}' +
    '.fid-mark-text{width:8rem;}' +
    '.fid-match{display:flex;gap:.5rem;align-items:flex-start;padding:.4rem 0;border-top:1px solid var(--gttx-border,#394b59);}' +
    '.fid-match-img{flex:0 0 auto;width:4rem;height:5.5rem;object-fit:cover;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    '.fid-match-main{flex:1 1 auto;min-width:0;overflow-wrap:anywhere;}' +
    '.fid-match-meta{color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-body,.8rem);}' +
    '.fid-weak{color:var(--gttx-highlight,#ffc107);font-weight:600;}' +
    '.fid-match-btns{flex:0 0 auto;display:flex;flex-direction:column;gap:.25rem;}' +
    '.fid-match-btns button{white-space:nowrap;}' +
    '.fid-quiet{color:var(--gttx-dim,#a0b0bc);padding:.25rem 0;}' +
    '.fid-tally{color:var(--gttx-muted,#a7b6c2);padding:.25rem 0;}' +
    '.fid-tally button{margin-left:.5rem;}' +
    // A matching score, wherever a dialog shows one (the user, 2026-12-05: "Highlight/orange all the matching scores % in the
    // FID dialogs"): the number alone, as a tally's.
    '.fid-tally-num,.fid-score-num{color:var(--gttx-highlight,#ffc107);font-weight:600;}' +
    '.fid-namefind-row{display:flex;align-items:center;gap:.5rem;margin:.25rem 0;white-space:nowrap;}' +
    '.fid-namefind{flex:1 1 auto;min-width:0;}' +
    '.fid-showmore{margin:.5rem 0;}' +
    '.fid-modal.fid-rebuild{width:min(44rem,94vw);}' +
    '.fid-pick-q{margin-bottom:.5rem;}.fid-mergepick-row{display:flex;align-items:baseline;gap:.5rem;padding:.2rem 0;}' +
    // Wider for the list of faces alone: its second filter line holds a tick a gender and the Score range (the user, 2026-12-10: "Widen dialog to fit").
    '.fid-modal.fid-review{width:min(84rem,96vw);}.fid-modal.fid-review:not(.fid-scan){width:min(96rem,96vw);}' +
    '.fid-rev-flabel{font-weight:600;}.fid-review-sortrow .fid-review-tally{margin:0 0 0 auto;}.fid-review-solo .fid-rev-filter,.fid-review-solo .fid-rev-namebox{display:block;width:100%;flex:1 1 100%;}' +
    '.fid-review-top{padding:.5rem 1rem 0;}' +
    '.fid-review-filters{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem 1rem;margin-bottom:.5rem;}' +
    '.fid-rev-filter{margin:0;white-space:nowrap;cursor:pointer;}.fid-rev-filter.fid-rev-off{opacity:.3;cursor:default;}.fid-rev-range{display:inline-flex;align-items:center;gap:.5rem;white-space:nowrap;}.fid-rev-range .fid-pct{width:3.75rem;padding-left:.4rem;padding-right:.4rem;}.fid-rev-pair{display:inline-flex;gap:.5rem;white-space:nowrap;margin-left:auto;}' +
    '.fid-rev-genders{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem 1rem;}' +
    '.fid-rev-namebox{display:inline-block;width:12rem;}' +
    // Stash draws the arrows over the box's right end: room for them after the longest order's name.
    '.fid-rev-sort,.fid-rev-mode,.fid-scan-show{display:inline-block;width:auto;padding-right:1.75rem;vertical-align:middle;}' +
    '.fid-scan-as{display:inline-block;width:17rem;max-width:40vw;vertical-align:middle;margin-left:4px;}' +
    // The face found stands against the ticks, the words between it and the picture (the user, 2026-12-08: "right aligned, just to the left of the ticks").
    '.fid-scan-row .fid-scan-face,.fid-scan-nobody .fid-scan-face{order:1;}.fid-scan-row .fid-scan-acts,.fid-scan-nobody .fid-scan-acts{order:2;}' +
    '.fid-review-tally{margin-bottom:.5rem;}' +
    '.fid-spin{margin-left:.5em;}' +
    '.fid-rev-faces,.fid-sample-faces{display:flex;flex-wrap:wrap;gap:.5rem;align-items:flex-start;}' +
    '.fid-rev-cell{flex:0 0 auto;max-width:14rem;padding:.2rem 0;}' +
    '.fid-rev-cell .fid-rev-own{width:4rem;height:5.5rem;}' +
    '.fid-rev-act{display:block;margin:0;white-space:nowrap;cursor:pointer;color:var(--gttx-highlight,#ffc107);}' +
    '.fid-rev-head .fid-rev-act{display:inline-block;margin-left:1rem;font-weight:400;}' +
    '.fid-rev-what{margin-left:.25rem;}' +
    '.fid-rev-marks{margin:.25rem 0 0 .25rem;}.fid-rev-markkind{margin:.15rem 0 0 1.1rem;font-weight:600;}.fid-rev-marklist{margin:0 0 .25rem 1.7rem;}.fid-rev-markrow{padding:1px 0;}' +
    '.fid-sample-faces{margin:0 0 .5rem;}' +
    '.fid-samples .fid-sample-faces>.fid-rev-pic{display:block;flex:0 0 auto;width:auto;min-width:0;margin:0;padding:0;}' +
    '.fid-rev-group{border-top:1px solid var(--gttx-border,#394b59);padding:.4rem 0;}' +
    // A performer's line set off from the faces under it, as the scan's is (the user, 2026-12-05: "use the same background
    // color for the Performer line than in Scan for Face ID").
    '.fid-rev-head{font-weight:600;padding:4px 6px;border-radius:3px;background:var(--gttx-raised,#3c4f5d);}' +
    // A group's performer, read from across the list, in the review and in the scan: the name alone, which wraps where it is long.
    // Half the scan's: the faces under the line are the pictures to look at, this one only says whose line it is.
    '.fid-rev-head .fid-scan-own{height:44px;width:33px;vertical-align:middle;margin-right:8px;}' +
    '.fid-rev-head .fid-rev-who,.fid-scan-headline .fid-rev-who{font-size:1.7em;font-weight:700;line-height:1.15;}' +
    '.fid-rev-count{font-weight:400;color:var(--gttx-dim,#a0b0bc);}' +
    '.fid-samples-full{color:var(--gttx-good,#84d68a);}.fid-samples-some{color:var(--gttx-highlight,#ffc107);}.fid-samples-few{color:var(--gttx-bad,#ff7b72);}' +
    '.fid-rev-pic{flex:0 0 auto;min-width:4rem;max-width:14rem;color:var(--gttx-dim,#a0b0bc);font-size:var(--gttx-fs-body,.8rem);}' +
    '.fid-rev-pic canvas{display:block;height:5.5rem;width:auto;border-radius:3px;}' +
    '.fid-rev-main{flex:1 1 auto;min-width:0;}' +
    '.fid-rev-score{display:inline-block;min-width:3rem;font-variant-numeric:tabular-nums;}' +
    '.fid-modal.fid-scan{width:min(76rem,96vw);}' +
    '.fid-scan-opts{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem 1rem;margin:.5rem 0;}' +
    '.fid-scan-opt{margin:0;white-space:nowrap;cursor:pointer;}' +
    '.fid-pct{direction:rtl;text-align:right;display:inline-block;width:5rem;}' +
    '.fid-scan-row,.fid-scan-nobody{display:flex;gap:8px;align-items:center;padding:3px 0;border-top:1px solid var(--gttx-border,#394b59);}' +
    '.fid-scan-pic{flex:0 0 auto;height:88px;max-width:192px;object-fit:contain;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    '.fid-scan-who{flex:0 0 auto;height:88px;width:64px;object-fit:cover;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    '.fid-scan-group,.fid-scan-none{padding:4px 0;border-top:1px solid var(--gttx-border,#394b59);}' +
    '.fid-scan-head{display:flex;gap:8px;align-items:center;padding:2px 0;}' +
    '.fid-scan-headline{display:flex;gap:8px;align-items:center;padding:4px 6px;border-radius:3px;background:var(--gttx-raised,#3c4f5d);}' +
    '.fid-scan-headline .fid-scan-head{flex:1 1 auto;min-width:0;}' +
    // A performer's own ticks stand apart from their hits': a bar before them, and short of the hits' column.
    '.fid-scan-allacts{margin-right:3rem;padding-left:.75rem;border-left:3px solid var(--gttx-accent,#7cc4ff);}' +
    '.fid-scan-alllabel{display:block;font-weight:600;}' +
    '.fid-sample-look{margin:.25rem 0;}' +
    '.fid-look-merge{margin-left:auto;align-self:center;flex:none;}' +
    '.fid-merge{width:min(60rem,94vw);}' +
    '.fid-merge-who{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem;margin-bottom:.5rem;}' +
    '.fid-merge-one{display:inline-flex;align-items:center;gap:.5rem;}' +
    '.fid-merge-keep-pic{outline:3px solid var(--gttx-good,#84d68a);outline-offset:1px;}.fid-merge-gone-pic{outline:3px solid var(--gttx-bad,#ff7b72);outline-offset:1px;}' +
    '.fid-merge-gone{color:var(--gttx-bad,#ff7b72);}.fid-merge-from{color:var(--gttx-good,#84d68a);}.fid-merge-took{color:var(--gttx-highlight,#ffc107);}' +
    '.fid-look-urls{color:var(--gttx-good,#84d68a);font-weight:700;}' +
    '.fid-merge-line{padding:2px 0 2px 1.1em;text-indent:-1.1em;overflow-wrap:anywhere;}.fid-merge-line>*{text-indent:0;}' +
    '.fid-merge-label{font-weight:600;color:var(--gttx-highlight,#ffc107);}.fid-merge-label::before{content:"\\2022\\00a0";}' +
    '.fid-merge-gone .fid-merge-label,.fid-WARN .fid-merge-label{color:inherit;}' +
    '.fid-merge-keeper,.fid-merge-choice{display:inline-block;width:auto;max-width:100%;padding-right:1.75rem;}' +
    '.fid-act-now{margin-left:.35rem;padding:0 6px;font-size:var(--gttx-fs-small,.75rem);line-height:16px;vertical-align:baseline;}' +
    '.fid-room .fid-note{max-width:34rem;}' +
    '.fid-scan-part{font-size:var(--gttx-fs-sub,.95rem);}' +
    '.fid-spacer{flex:1 1 auto;}' +
    '.fid-scan-group .fid-scan-row,.fid-scan-none .fid-scan-nobody{margin-left:1.5rem;}' +
    '.fid-scan-none-name{font-weight:600;}' +
    '.fid-scan-own{flex:0 0 auto;height:88px;width:66px;object-fit:cover;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    '.fid-scan-face{flex:0 0 auto;height:88px;overflow:hidden;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    '.fid-scan-face img{display:block;max-width:none;}' +
    '.fid-scan-acts{flex:0 0 auto;}' +
    '.fid-not-row{display:flex;gap:8px;align-items:center;margin:0;padding:2px 0;cursor:pointer;}' +
    '.fid-rev-own{flex:0 0 auto;width:2rem;height:2.75rem;object-fit:cover;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    '.fid-sample-own{display:flex;align-items:center;gap:.5rem;}' +
    '.fid-sample-off,.fid-sample-out{margin:0 0 .25rem;}' +
    // As wide as its words, so the sign stands right after the heading as Annotator's does: that one's box is as wide as its
    // words, this one as wide as the page (seen on 9998, 2026-12-03).
    '.fid-samples .collapse-header{display:inline-flex;align-items:center;}' +
    '.fid-samples .collapse-header>button.collapse-button.btn.btn-primary.minimal,.fid-by{color:var(--gttx-highlight,#ffc107);}' +
    '.fid-by{margin-left:auto;font-size:var(--gttx-fs-body,.8rem);}' +
    '.fid-samples.fid-shut .fid-chev{transform:rotate(-90deg);}' +
    '.fid-samples.fid-shut>.fid-samples-items{display:none;}' +
    // Our own row under the tab strip, where the page draws no action row; the row spaces its own children.
    '.fid-src-row{display:flex;flex-wrap:wrap;column-gap:.5rem;row-gap:.25rem;margin:.5rem 0;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // Core's `settingsPage`: the group found by our setting ids with the heading as
  // fallback, the description split and collapsed, each setting's detail behind a tip,
  // the stale-script banner read off the heading, and the README link. `tasks` is empty
  // because this plugin declares none, so no Settings - Tasks group shares our heading.
  var page = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'fid', keys: ['a3MinFaceSize', 'a4LargestFaceFirst', 'c1KeepLookAlikes'], tasks: TASK_NAMES,
    readmeUrl: README_URL, readmeLabel: 'GTTx-FaceIdentifier/README.md', injectStyle: injectStyle,
  });


  // Two rows of the group, each opening a dialog (Core's `settingsDialog`; their settings are not in the yml and keep their keys),
  // so the page holds three settings and not twelve (the user, 2026-12-07: "They need a bit of reorg. Too long"): how the plugin
  // is used - UI / UX Customizations - and who and what is left out - Exclusion Filters, which took in the scan's own dialog
  // ("Maybe 'Face ID Scanning' should even disapear and be all integrated in 'Exclusion Filters'").
  var UX_SETTINGS = [
    { key: 'a1ShortcutKey', label: 'Shortcut Keys', text: true, dflt: DEFAULTS.a1ShortcutKey, emptyStays: true,
      tip: '# Shortcut Keys (("' + DEFAULTS.a1ShortcutKey + '" by default))\nThe keys that press **Face ID** on a scene or image page: one or two single keys, a space between. ' +
        '"w i" is W, then I within a second.\n\nEmpty turns the shortcut off. Nothing fires while you type in a box. Anything that is not one or two single keys counts as the default.' },
    { key: 'a2HideSamplesField', label: 'Hide the Face ID Samples Field on Performer Pages',
      tip: '# Hide the Face ID Samples Field on Performer Pages ((on by default))\nOn: the "' + FIELD + '" and "ᱜ╦╦🞮_Face_Look_Alikes" custom fields are hidden on a performer\'s page and in its Edit tab. ' +
        'The first holds the numbers a confirmed face is matched by, not text a person reads; the second is shown as links under Face ID Samples on the same page.\n\n' +
        'Off: Stash lists both with the performer\'s other custom fields.' },
    { key: 'a9AutoBuildGallery', label: 'Auto-Build Gallery',
      tip: '# Auto-Build Gallery ((off by default))\nOn: a Face ID dialog that opens while performer images wait for the gallery reads them by itself, the face models loaded for it; ' +
        '**Stop** ends a build, which then waits for a press in that dialog.\n\nOff: the gallery is built at a press of **Build Gallery** alone.\n\nThe first press of Build Gallery offers to turn this on, once.' },
  ];
  function uxSummary(s) {
    var keys = String(s.a1ShortcutKey == null ? DEFAULTS.a1ShortcutKey : s.a1ShortcutKey).trim();
    return [keys ? 'Shortcut keys "' + keys + '"' : 'No shortcut keys', '; the Face ID Samples field ' + (s.a2HideSamplesField !== false ? 'hidden' : 'shown') + ' on performer pages; Auto-Build Gallery ' +
      (s.a9AutoBuildGallery ? 'on' : 'off') + '.'];
  }
  var settingsSaved = function (patch) { var c = settingsRead.last(); if (c) for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; settingsRead.drop(); };
  var UX_ROW = C.settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'fid', key: 'uiux', title: 'UI / UX Customizations',
    line: 'The keys that press Face ID, whether a performer\'s page hides the Face ID Samples field, and whether the gallery builds by itself. Three settings, in a dialog.',
    fields: UX_SETTINGS, summary: uxSummary, settings: settings,
    load: function () { return loadSettings(true); }, saved: settingsSaved,
  });
  var SCAN_SETTINGS = [
    C.fieldHeading('Performers Left Out', 'A performer so marked is left out of Face Identifier: their image is not read into the gallery, their samples are not compared, and no list names them.'),
    { key: 'a5ExcludeTag', label: 'Tag That Leaves a Performer Out', text: true, wide: true, tag: true, mark: function (v) { return C.tagMark(v); },
      tip: '# Tag That Leaves a Performer Out\nThe name of a tag. A performer carrying it is left out of Face Identifier: their image is not read into the gallery, their samples are not ' +
        'compared, and no list names them. Empty by default: nobody is left out by a tag.\n\nThe tag is yours to make and to name here; with no tag of that name, nobody is left out by it. ' +
        'The face this browser kept of such a performer is discarded at the next open.' },
    { key: 'a6ExcludeField', label: 'Custom Field That Leaves a Performer Out', text: true, wide: true, cf: true, dflt: DEFAULTS.a6ExcludeField, emptyStays: true,
      mark: function (v) { return v ? C.cfTipMark(v) : null; },
      tip: '# Custom Field That Leaves a Performer Out\nThe name of a custom field. A performer with a value in it is left out of Face Identifier, as by the tag above. "' +
        DEFAULTS.a6ExcludeField + '" by default.\n\nAny value counts but an empty one, 0, false, no and off. The box empty, nobody is left out by a field. In **Review Face ID Samples...**, ' +
        'the Leave Performer Out tick beside a performer sets it to True, and Take Performer Back takes it off.\n\nWith Custom Fields Bulk Editor installed the field is described there ' +
        'and locked: a lock stops an edit by hand, never these ticks.' },
    C.fieldHeading('What a Scan May Read', 'The kinds of picture Scan for Face ID... offers, each with a button on its own page.', {
      onTip: 'Every kind of picture may be scanned.', offTip: 'No kind may be scanned: the task has nothing to scan.' }),
    { key: 'b1ScanImages', label: 'Scan Images',
      tip: '# Scan Images ((on by default))\nOn: **Scan for Face ID...** offers Images.\n\nOff: it does not.' },
    { key: 'b2ScanSceneCovers', label: 'Scan Scene Covers',
      tip: '# Scan Scene Covers ((on by default))\nOn: **Scan for Face ID...** offers Scene Covers.\n\nOff: it does not.' },
    C.fieldHeading('What a Scan Leaves Out', 'A scene or image so marked is not read by a scan, and what an earlier scan found in it is not listed.'),
    { key: 'a7ScanExcludeTag', label: 'Tag That Leaves a Scene or Image Out of a Scan', text: true, wide: true, tag: true, mark: function (v) { return C.tagMark(v); },
      tip: '# Tag That Leaves a Scene or Image Out of a Scan\nThe name of a tag. A scene or image carrying it is left out of **Scan for Face ID...**: its picture is not read, and what an ' +
        'earlier scan found in it is not listed. Empty by default: nothing is left out by a tag.\n\nThe tag is yours to make and to name here; with no tag of that name, nothing is left ' +
        'out by it. Face ID on the scene\'s or image\'s own page still works.' },
    { key: 'a8ScanExcludeField', label: 'Custom Field That Leaves a Scene or Image Out of a Scan', text: true, wide: true, cf: true, dflt: DEFAULTS.a8ScanExcludeField, emptyStays: true,
      mark: function (v) { return v ? C.cfTipMark(v) : null; },
      tip: '# Custom Field That Leaves a Scene or Image Out of a Scan\nThe name of a custom field. A scene or image with a value in it is left out of **Scan for Face ID...**, as by the ' +
        'tag above. "' + DEFAULTS.a8ScanExcludeField + '" by default.\n\nSet it by hand to True, or to a few words saying why. Any value counts but an empty one, 0, false, no and off. ' +
        'The box empty, nothing is left out by a field.\n\nWith Custom Fields Bulk Editor installed the field is described there and locked: adding it to a scene or image stays open, ' +
        'and changing it or taking it off by hand needs the lock opened there.' },
  ];
  function scanSummary(s) {
    var kinds = [s.b1ScanImages !== false ? 'images' : '', s.b2ScanSceneCovers !== false ? 'scene covers' : ''].filter(Boolean);
    var tag = String(s.a7ScanExcludeTag || '').trim(), field = String(s.a8ScanExcludeField || '').trim();
    var ptag = String(s.a5ExcludeTag || '').trim(), pfield = String(s.a6ExcludeField == null ? DEFAULTS.a6ExcludeField : s.a6ExcludeField).trim();
    var parts = [ptag || pfield ? 'Leaves out a performer ' : 'Leaves no performer out'];
    if (ptag) parts = parts.concat(['tagged ', { text: '"' + ptag + '"', hl: 'semi', tag: true, mark: function () { return C.tagMark(ptag); } }]);
    if (ptag && pfield) parts.push(' or ');
    if (pfield) parts = parts.concat(['holding ', { cf: pfield, hl: 'semi' }]);
    parts.push(kinds.length ? '. A scan reads ' + kinds.join(' and ') : '. A scan reads nothing: both kinds are off');
    if (tag || field) parts.push('; leaves out what is ');
    if (tag) parts = parts.concat(['tagged ', { text: '"' + tag + '"', hl: 'semi', tag: true, mark: function () { return C.tagMark(tag); } }]);
    if (tag && field) parts.push(' or ');
    if (field) parts = parts.concat(['holding ', { cf: field, hl: 'semi' }]);
    return parts.concat('.');
  }
  var SCAN_ROW = C.settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'fid', key: 'filters', title: 'Exclusion Filters',
    line: 'The tag and the custom field that leave a performer out of Face Identifier; what a scan may read - images, scene covers - and the tag and the custom field that leave a scene or image out of it. Six settings, in a dialog.',
    fields: SCAN_SETTINGS, summary: scanSummary, settings: settings,
    load: function () { return loadSettings(true); },
    // What was saved is in force at once: the page's scan button follows its switch at the next tick.
    saved: settingsSaved,
  });

  // Stash's page asked again after a write here, so the page behind the dialog shows the performer just added: every query on
  // screen refetched through Apollo. Without Apollo the page stays as it is until the next navigation.
  function refreshPage() {
    var client = window.__APOLLO_CLIENT__;
    try {
      var p = client && typeof client.refetchQueries === 'function' ? client.refetchQueries({ include: 'active' })
        : client && typeof client.reFetchObservableQueries === 'function' ? client.reFetchObservableQueries() : null;
      if (p && typeof p.then === 'function') p.then(null, function () {});
    } catch (e) {
      console.error('[fid] refreshing the page after a write:', e);
    }
  }

  // ===== Stash, read and written =======================================================================================
  var ENTITIES = {
    scene: { label: 'Scene', route: /^\/scenes\/(\d+)/, journal: 'scenes', one: 'findScene', bulk: 'bulkSceneUpdate', input: 'BulkSceneUpdateInput',
      read: 'findScene(id: $id) { id title files { basename } performers { id } paths { screenshot } }' },
    image: { label: 'Image', route: /^\/images\/(\d+)/, journal: 'images', one: 'findImage', bulk: 'bulkImageUpdate', input: 'BulkImageUpdateInput',
      read: 'findImage(id: $id) { id title visual_files { ... on ImageFile { basename } ... on VideoFile { basename } } performers { id } }' }
  };
  function currentRoute() {
    for (var key in ENTITIES) {
      if (!hasOwn(ENTITIES, key)) continue;
      var m = ENTITIES[key].route.exec(window.location.pathname);
      if (m) return { type: key, id: m[1] };
    }
    return null;
  }
  function performerRoute() { var m = /^\/performers\/(\d+)/.exec(window.location.pathname); return m ? m[1] : null; }
  // The scene or image as it is now: null where Stash has none of that id.
  function readEntity(type, id) {
    var E = ENTITIES[type];
    return gqlRequest('query FIDEntity($id: ID!) { ' + E.read + ' }', { id: String(id) }).then(function (d) {
      var e = d && d[E.one];
      if (!e) return null;
      var files = e.files || e.visual_files || [];
      return { id: String(e.id), title: e.title || '', file: (files[0] && files[0].basename) || '', cover: (e.paths && e.paths.screenshot) || '',
        performers: (e.performers || []).map(function (p) { return String(p.id); }) };
    });
  }
  // A sample's source in words: "Scene [7] at 0:12", "Image [9]", "Scene [7], its cover".
  function sourceLabel(src) {
    return ENTITIES[src.type].label + ' [' + src.id + ']' + (src.seconds !== null ? ' at ' + clock(src.seconds) : src.type === 'scene' ? ', its cover' : '') + (src.n === undefined ? '' : ', frame ' + (src.n + 1));
  }
  function readPerformer(id) {
    return gqlRequest('query FIDPerformer($id: ID!) { findPerformer(id: $id) { id name disambiguation image_path custom_fields tags { id name } } }', { id: String(id) })
      .then(function (d) { return (d && d.findPerformer) || null; });
  }
  function entityLabel(type, ent, id) {
    return (ent ? entityText(ENTITIES[type].label, ent.title, ent.file) : ENTITIES[type].label) + ' [' + id + ']';
  }
  function performerName(p) { return (p.name || 'unnamed') + (p.disambiguation ? ' (' + p.disambiguation + ')' : ''); }
  function performerLabel(p) { return 'Performer "' + performerName(p) + '" [' + p.id + ']'; }
  function sortedIds(ids) { return ids.slice().sort(function (a, b) { return Number(a) - Number(b); }); }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  // The one clock this plugin reads, so a suite can set the day a sample is dated.
  function nowMs() { return typeof hooks.now === 'function' ? hooks.now() : Date.now(); }
  function today() { var d = new Date(nowMs()); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }
  function clock(seconds) {
    var s = Math.floor(seconds), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return (h ? h + ':' + two(m) : String(m)) + ':' + two(s % 60);
  }
  // Recording never holds a write back and never fails it: a history that cannot be written is said in the line, no more.
  // `openPass(label)`: one Undo History run, opened at its first entry - a run with none is never opened. `add` as the
  // journal's own; `finish` resolves to the words for the line.
  function openPass(label) {
    var J = coop().journal, pass = null, on = !!J && typeof J.pass === 'function';
    return { add: function (type, id, name, forward, undo, opts) {
      if (!on) return;
      pass = pass || J.pass({ plugin: PLUGIN_SHORT_NAME, label: label });
      pass.add(type, String(id), name, forward, undo, opts || undefined);
    }, made: function (type, id, name) {
      // An entity this plugin created: taking it back deletes it.
      if (!on) return;
      pass = pass || J.pass({ plugin: PLUGIN_SHORT_NAME, label: label });
      pass.entries([{ type: type, id: String(id), name: name, action: 'create' }]);
    }, finish: function () {
      if (!on) return Promise.resolve(' Undo History is not running, so this is not recorded.');
      if (!pass) return Promise.resolve('');
      return pass.finish().then(function () { return ' Undo History can take it back.'; }, function () { return ' Undo History could not record it.'; });
    } };
  }
  function record(label, type, id, name, forward, undo, opts) {
    var pass = openPass(label);
    pass.add(type, id, name, forward, undo, opts);
    return pass.finish();
  }

  // One performer added to one scene or image. Stash adds the id to the list it holds (`mode: ADD`): no list is sent, so a
  // performer someone else added meanwhile stays. Resolves to { changed, line }. `pass`: the Undo History run of a batch, which
  // the caller finishes; without one the write is a run of its own.
  function addPerformer(type, id, p, pass) {
    var E = ENTITIES[type], lower = E.label.toLowerCase(), before;
    return readEntity(type, id).then(function (ent) {
      if (!ent) throw new Error('The ' + lower + ' is gone.');
      before = ent;
      if (ent.performers.indexOf(String(p.id)) >= 0) return { changed: false, line: 'Already on this ' + lower + ': nothing to add.' };
      return gqlRequest('mutation FIDAddPerformer($input: ' + E.input + '!) { ' + E.bulk + '(input: $input) { id } }',
        { input: { ids: [String(id)], performer_ids: { ids: [String(p.id)], mode: 'ADD' } } }).then(function () {
        return readEntity(type, id);
      }).then(function (after) {
        if (!after || after.performers.indexOf(String(p.id)) < 0) throw new Error('Stash accepted the change, but the performer is not on the ' + lower + ' when it is read back.');
        var entry = [E.journal, id, before.title || before.file, { id: String(id), performer_ids: sortedIds(after.performers) },
          { id: String(id), performer_ids: sortedIds(before.performers) }, before.title ? null : { file: true }];
        if (pass) { pass.add.apply(null, entry); return ''; }
        return record.apply(null, ['Performer added to ' + (type === 'image' ? 'an image' : 'a scene')].concat(entry));
      }).then(function (said) { return { changed: true, line: 'Added.' + said }; });
    });
  }
  // Why a face cannot be saved as a sample of the performer whose field parsed as `parsed`; '' where it can.
  function sampleRefusal(parsed) {
    if (!parsed.ok) return 'The "' + FIELD + '" field of this performer cannot be read (' + parsed.why + '): take the field off on the performer\'s page first.';
    if (parsed.model !== MODEL_ID) return 'The "' + FIELD + '" field of this performer holds samples of another model ("' + parsed.model + '").';
    if (parsed.samples.length >= SAMPLE_CAP) return SAMPLE_CAP + ' samples are kept already: remove one in Review Face ID Samples... first.';
    return '';
  }
  function fieldInput(id, key, value) {
    var cf = {};
    if (value === undefined) return { id: String(id), custom_fields: { remove: [key] } };
    cf[key] = value;
    return { id: String(id), custom_fields: { partial: cf } };
  }
  function sampleInput(id, value) { return fieldInput(id, FIELD, value); }
  // A performer left out of this plugin by the field a setting names (`on`: "True" written), or taken back (the field taken
  // off). Read again right before the write and read back after it; a lock on the field stops an edit by hand, never this.
  // Resolves to { changed, line }.
  function excludeField() { return String(settings().a6ExcludeField || '').trim(); }
  function setExcluded(id, on, pass) {
    var key = excludeField();
    if (!key) return Promise.reject(new Error('The setting "Custom Field That Leaves a Performer Out" names no field.'));
    return readPerformer(id).then(function (p) {
      if (!p) throw new Error('The performer is gone.');
      var cf = p.custom_fields || {}, had = hasOwn(cf, key), was = cf[key];
      if (fieldExcludes(p) === on) return { changed: false, line: on ? 'Left out already: nothing to change.' : 'Not left out by the field: nothing to change.' };
      var forward = fieldInput(id, key, on ? 'True' : undefined);
      return gqlRequest('mutation FIDExclude($input: PerformerUpdateInput!) { performerUpdate(input: $input) { id } }', { input: forward }).then(function () {
        return readPerformer(id);
      }).then(function (after) {
        if (!after || fieldExcludes(after) !== on) throw new Error('Stash accepted the change, but "' + key + '" on ' + performerLabel(p) + ' does not read back as it was written.');
        var entry = ['performers', p.id, p.name, forward, fieldInput(id, key, had ? was : undefined)];
        if (pass) { pass.add.apply(null, entry); return ''; }
        return record.apply(null, [on ? 'Performer left out of Face Identifier' : 'Performer taken back into Face Identifier'].concat(entry));
      }).then(function (said) { return { changed: true, line: (on ? 'Left out.' : 'Taken back.') + said }; });
    });
  }
  // The field written and read back: what Stash holds afterwards must be what was sent, to the character.
  // `pass`: the Undo History run of a batch, which the caller finishes; without one the write is a run of its own.
  function writeSamples(p, was, value, label, pass) {
    return gqlRequest('mutation FIDSamples($input: PerformerUpdateInput!) { performerUpdate(input: $input) { id } }', { input: sampleInput(p.id, value) }).then(function () {
      return readPerformer(p.id);
    }).then(function (after) {
      var now = after ? (after.custom_fields || {})[FIELD] : undefined;
      if (!after || now !== value) throw new Error('Stash accepted the change, but "' + FIELD + '" on ' + performerLabel(p) + ' does not read back as it was written.');
      if (pass) { pass.add('performers', p.id, p.name, sampleInput(p.id, value), sampleInput(p.id, was)); return ''; }
      return record(label, 'performers', p.id, p.name, sampleInput(p.id, value), sampleInput(p.id, was));
    });
  }
  // A face saved as a sample of a performer. The field is read again right before the write and the sample added to what is
  // there now, never to a list read earlier. Resolves to { changed, line, sample }.
  function saveSample(id, vec, src, pass) {
    return readPerformer(id).then(function (p) {
      if (!p) throw new Error('The performer is gone.');
      var was = (p.custom_fields || {})[FIELD], parsed = parseSamples(was), no = sampleRefusal(parsed);
      if (no) throw new Error(no);
      for (var i = 0; i < parsed.samples.length; i++) {
        if (dot(parsed.samples[i].vec, vec) >= DUPLICATE_AT) return { changed: false, line: 'Already a sample: this face is the same as one kept for this performer.' };
      }
      var sample = { e: encodeVec(vec), src: src, at: today() };
      return writeSamples(p, was, formatSamples(parsed.samples.concat([sample]), parsed.off), 'Face sample saved', pass).then(function (said) {
        return { changed: true, line: 'Saved.' + said, sample: sample };
      });
    });
  }
  // One sample taken off, told by its numbers; the field itself with the last one.
  function removeSample(id, e, pass) {
    return readPerformer(id).then(function (p) {
      if (!p) throw new Error('The performer is gone.');
      var was = (p.custom_fields || {})[FIELD], parsed = parseSamples(was);
      if (!parsed.ok) throw new Error('The "' + FIELD + '" field cannot be read (' + parsed.why + ').');
      var left = parsed.samples.filter(function (s) { return s.e !== e; });
      if (left.length === parsed.samples.length) return { changed: false, line: 'That sample is no longer there: nothing to remove.' };
      return writeSamples(p, was, left.length || parsed.off ? formatSamples(left, parsed.off) : undefined, 'Face sample removed', pass).then(function (said) {
        return { changed: true, line: 'Removed.' + said };
      });
    });
  }
  // The face of a performer's profile picture set aside as not theirs (`vec`), their profile picture never used whatever it
  // shows (`true`), or used again (null). Read again right before the write, as a sample is; the samples stay as they are.
  function setAside(id, vec, pass) {
    var all = vec === true;
    return readPerformer(id).then(function (p) {
      if (!p) throw new Error('The performer is gone.');
      var was = (p.custom_fields || {})[FIELD], parsed = parseSamples(was);
      if (!parsed.ok) throw new Error('The "' + FIELD + '" field cannot be read (' + parsed.why + ').');
      if (parsed.model !== MODEL_ID) throw new Error('The "' + FIELD + '" field of this performer holds samples of another model ("' + parsed.model + '").');
      if (!vec && !parsed.off) return { changed: false, line: 'No face is set aside on this performer: nothing to change.' };
      if (all && parsed.off && parsed.off.all) return { changed: false, line: 'Their profile picture is never used already: nothing to change.' };
      if (!all && vec && parsed.off && parsed.off.vec && dot(parsed.off.vec, vec) >= DUPLICATE_AT) return { changed: false, line: 'That face is set aside already: nothing to change.' };
      var off = all ? { all: true, at: today() } : vec ? { e: encodeVec(vec), at: today() } : null;
      return writeSamples(p, was, parsed.samples.length || off ? formatSamples(parsed.samples, off) : undefined,
        all ? 'Profile picture never used' : vec ? 'Profile picture face set aside' : 'Profile picture face used again', pass).then(function (said) {
        return { changed: true, line: (all ? 'Never used.' : vec ? 'Set aside.' : 'In use again.') + said };
      });
    });
  }

  var LEASE_TTL_MS = 60000;

  // ===== Face ID ==================================================================================================
  // Stash's transcode of a scene from a moment on, from the address of its stream: `.../scene/7/stream?apikey=x` at 12.5 is
  // `.../scene/7/stream.mp4?apikey=x&start=12.5`. '' for an address that is not a stream's.
  function transcodeAt(url, seconds) {
    var m = /^([^?#]*\/stream)(\?[^#]*)?$/.exec(String(url || ''));
    return m ? m[1] + '.mp4' + (m[2] ? m[2] + '&' : '?') + 'start=' + encodeURIComponent(String(Math.max(0, Number(seconds) || 0))) : '';
  }
  // Why a read of a scene's video gave no frame, in words; `live` for Stash's transcode. A wait run out says how far the read
  // got, and a refusal what the browser said of it: the two together tell a file Stash could not open from one the browser
  // cannot show.
  function frameWhy(kind, live, got, sought, media) {
    var what = live ? 'Stash\'s transcode of that moment' : 'the scene', codes = { 2: 'the network failed', 3: 'it could not be decoded', 4: 'no video the browser can play came' };
    if (kind === 'slow') return what + ' took too long to read (in ' + SEEK_MS / 1000 + ' seconds ' + (!got ? 'nothing of it arrived' : sought ? 'its length arrived, the moment asked did not' : 'it started, with no first frame') + ')';
    if (kind === 'blank') return 'the browser gave no picture of ' + (live ? what : 'that moment');
    var said = [codes[(media || {}).code], (media || {}).message].filter(Boolean).join(': ');
    return 'the browser cannot play ' + (live ? what : 'this scene') + (said ? ' (' + said + ')' : '');
  }
  var PAGE = 20, LIST = 100, SEEK_MS = 20000, PICTURES = 4, _active = null, _gallery = null, _review = null;
  // Back on this tab or window: under an open, idle dialog the performers are read again, so one added, merged away, given
  // another image or another face sample elsewhere shows (the user, 2026-12-05, of what a Rescan was wanted for: "samples
  // added from another tab, a merge"). Nothing differing, nothing is drawn. No timer: a dialog at rest asks nothing.
  // `ended`: a build in another tab just ended. That is an event, so a hidden tab reads too, and the gallery line is drawn
  // again whatever the read finds: that draw is where Auto-Build Gallery takes up what the other build left.
  function recount(ended) {
    ended = ended === true;   // also a listener: an event is not an end
    if (document.hidden && !ended) return;
    farSync().then(function (moved) {
      var again = ended || moved;
      openRuns().forEach(function (run) {
        if (!run.lib || atWork(run)) { if (again) run.renderGallery(); return; }
        run.recounting = true;
        loadLibrary().then(function (lib) {
          var ids = function (l) { return l.pending.map(function (p) { return p.id; }).join(); };
          var held = function (l) { return l.performers.map(function (p) { return p.id + ' ' + imageStamp(p.image_path) + ' ' + ((p.custom_fields || {})[FIELD] || ''); }).join('\n'); };
          run.recounting = false;
          if (run.closed) return;
          var same = held(lib) === held(run.lib) && ids(lib) === ids(run.lib);
          // The review's Rescan breathes over a list that differs and cannot be drawn again now, and rests over one just compared.
          if (run.staleCheck && (!same || !atWork(run))) { var was = !!run.stale; if (atWork(run)) run.stale = true; else markFresh(run); if (was !== run.stale) run.sync(); }
          if (atWork(run) || same) { if (again) run.renderGallery(); return; }
          run.lib = lib;
          if (run.score) run.score(); else run.render();
        }, function () { run.recounting = false; if (again && !run.closed) run.renderGallery(); });
      });
    });
  }
  document.addEventListener('visibilitychange', recount);
  window.addEventListener('focus', recount);
  // One gallery build at a time in this browser, by a Web Lock (the user, 2026-12-06, of dialogs open in several tabs: the
  // build "seems to be stuck ... should be redesigned cleanly"). A build holds BUILD_LOCK from its first picture to its
  // last write (`buildGallery`), so the browser decides which tab builds, and a build's end is the lock's release - it
  // finished, was stopped, its dialog or its tab closed, its page crashed - never a guess from silence. A tab that finds
  // the lock held waits for it in shared mode (`farWait`: every waiting tab learns at once, none holds a build up) and at
  // the release reads its library again and draws its gallery line (`recount(true)`): with Auto-Build Gallery on, that
  // draw takes up what the other build left. A Stop by hand is the one end no tab takes up: its dialog holds STOP_LOCK,
  // asked for at the press - before the build lock is let go - until it closes or builds again (`stopFlag`, `stopLift`).
  // The channel carries only what is drawn meanwhile: each face as it is kept ('row'), a picture that could not be read
  // ('beat'), the gallery discarded ('clear'). Nothing is decided on a message, and nothing is written for any of this.
  // shortcut: a page with no Web Locks (neither HTTPS nor localhost) leaves each tab to build on its own, two at once reading each picture twice; take turns another way if such a setup is reported slow.
  var BUILD_LOCK = '__GTTx__.fidGallery.build', STOP_LOCK = '__GTTx__.fidGallery.stopped';
  var _far = { on: false, stopped: false, mine: false, waiting: false, look: false, n: 0, ch: null };
  try { if (typeof window.BroadcastChannel === 'function') _far.ch = new window.BroadcastChannel('__GTTx__.fidGallery'); } catch (e) { /* each tab on its own */ }
  function tell(msg) { try { if (_far.ch) _far.ch.postMessage(msg); } catch (e) { /* the build goes on, untold */ } }
  function lockman() { var L = (window.navigator || {}).locks; return L && typeof L.request === 'function' && typeof L.query === 'function' ? L : null; }
  function farOn() { return _far.on; }
  function openRuns() { return [_active, _gallery, _review, _scan, _look].filter(function (run) { return run && !run.closed; }); }
  function atWork(run) { return run.building || run.scanning || run.applying || run.writing || run.clearing || run.comparing || run.recounting; }
  // What the locks say now; resolves to whether that differs from what was known. A build in another tab is an exclusive
  // hold that is not this tab's own - a waiting tab's shared hold is no build.
  function farSync() {
    var L = lockman();
    if (!L) return Promise.resolve(false);
    return L.query().then(function (s) {
      var build = false, stop = false;
      ((s && s.held) || []).forEach(function (l) { if (l.name === BUILD_LOCK && l.mode === 'exclusive') build = true; else if (l.name === STOP_LOCK) stop = true; });
      var on = build && !_far.mine, moved = on !== _far.on || stop !== _far.stopped;
      _far.on = on;
      _far.stopped = stop;
      if (on) farWait();
      return moved;
    }, function () { return false; });
  }
  // One wait at a time for the lock a build in another tab holds; granted, that build is over.
  function farWait() {
    var L = lockman();
    if (!L || _far.waiting) return;
    _far.waiting = true;
    L.request(BUILD_LOCK, { mode: 'shared' }, function () {}).then(null, function () {}).then(function () { _far.waiting = false; farEnd(); });
  }
  function farEnd() {
    _far.n = 0;
    _far.look = false;
    recount(true);
  }
  // A Stop by hand, said to the other tabs for as long as its dialog stays open and does not build.
  function stopFlag(run) {
    var L = lockman();
    if (!L || run.unstop) return;
    var held = new Promise(function (ok) { run.unstop = ok; });
    L.request(STOP_LOCK, { mode: 'shared' }, function () { return held; }).then(null, function () {});
  }
  function stopLift(run) { if (run.unstop) { run.unstop(); run.unstop = null; } }
  function farHeard(ev) {
    var m = (ev && ev.data) || {}, row = m.row;
    // Where the browser has no locks, a build's end is known by its message alone.
    if (m.t === 'end') { if (!lockman()) farEnd(); return; }
    // The other tab's build has read its last picture and compares the look-alikes, still holding its turn.
    if (m.t === 'look') { _far.look = true; openRuns().forEach(function (run) { run.renderGallery(); }); return; }
    if (m.t !== 'row' && m.t !== 'beat' && m.t !== 'clear') return;
    // A message is a hint that a build runs, never the proof: the locks are asked.
    if (!_far.on && !_far.mine) farSync().then(function (moved) { if (moved) openRuns().forEach(function (run) { run.renderGallery(); }); });
    if (m.t === 'clear') { recount(); return; }
    if (m.t === 'row' && (!row || row.model !== MODEL_ID)) return;
    _far.n++;
    openRuns().forEach(function (run) {
      var lib = run.lib, idle = lib && !atWork(run), at = -1;
      if (idle && m.t === 'row') {
        lib.pending.some(function (p, i) { if (String(p.id) === String(row.id) && imageStamp(p.image_path) === row.stamp) at = i; return at >= 0; });
        if (at >= 0) imageRow(lib, lib.pending.splice(at, 1)[0], parseSamples((lib.byId[String(row.id)].custom_fields || {})[FIELD]), row.vec, row.box, row.n);
      }
      // The lists follow a page of images at a time, as under a build of the dialog's own.
      if (idle && run.score && _far.n % PAGE === 0) run.score(); else run.renderGallery();
    });
  }
  if (_far.ch) _far.ch.onmessage = farHeard;
  hooks.farHeard = farHeard;
  hooks.recount = recount;
  // A list drawn again keeps its place: emptied to be filled, its scroller would be back at the top (the user, 2026-12-04:
  // "It scroll back to the top for every press of [Show 20 More]") - at a build's every page too. A filter changed starts
  // from the top (`fromTop`). The page under the dialog is never scrolled: the walk ends at the backdrop.
  function scroller(run) { for (var x = run.listEl; x && x !== run.backdrop; x = x.parentNode) if (x.scrollTop > 0) return x; return null; }
  function fromTop(run) { run.shown = LIST; run.top = true; }
  function keepPlace(proto, name) {
    var draw = proto[name];
    proto[name] = function () {
      var box = scroller(this), at = box ? box.scrollTop : 0, r = draw.apply(this, arguments);
      if (box) box.scrollTop = this.top ? 0 : at;
      this.top = false;
      return r;
    };
  }
  // A score as the user reads it: the cosine of the two faces, as a percent; an unlike pair is 0%, never less.
  function percent(score) { return Math.max(0, Math.round(score * 100)) + '%'; }
  var HINT_LABELS = { gender: 'Gender', race: 'Race', country: 'Country', continent: 'Continent', hair: 'Hair Color' };
  var MARK_LABELS = { tattoos: 'Tattoos', piercings: 'Piercings' };
  var MARK_MODES = [['any', 'Any'], ['has', 'Has'], ['none', 'Has None'], ['contains', 'Text Contains']];
  function noHints() {
    return { gender: [], race: [], country: [], continent: [], hair: [], tattoos: { mode: 'any', text: '' }, piercings: { mode: 'any', text: '' } };
  }
  function minFace() {
    var n = Number(settings().a3MinFaceSize);
    return isFinite(n) ? Math.min(400, Math.max(16, Math.round(n))) : DEFAULTS.a3MinFaceSize;
  }
  function faceWidth(f) { return Math.round(f.box[2] - f.box[0]); }
  function countryName(code) {
    try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code; } catch (e) { return code; }
  }
  // The picture on screen as a frame, the player paused for it: { frame, seconds, resume }.
  // The scene's player once it has shown a frame, else null.
  function sceneVideo() {
    var video = document.querySelector('.VideoPlayer video') || document.querySelector('video');
    return video && !(video.readyState < 2) ? video : null;
  }
  function grab(type) {
    if (type === 'image') {
      // Stash's `ImageView` (`Images/ImageDetails/Image.tsx`): an `img`, or a `video` where the image's file is a clip.
      var img = document.querySelector('.image-image');
      if (!img) throw new Error('No image is on this page yet.');
      return { frame: String(img.tagName).toUpperCase() === 'VIDEO' ? frm().ofVideo(img) : frm().ofImage(img), seconds: null, resume: null };
    }
    var video = sceneVideo();
    // No player, or one that has shown no frame: the scene's cover is searched instead (the user, 2026-12-02).
    if (!video) return { frame: null, seconds: null, resume: null, cover: true };
    var resume = null;
    if (!video.paused && typeof video.pause === 'function') { video.pause(); resume = video; }
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      try { var left = document.exitFullscreen(); if (left && left.then) left.then(null, function () {}); } catch (e) { /* the dialog opens over it either way */ }
    }
    return { frame: frm().ofVideo(video), seconds: video.currentTime || 0, resume: resume };
  }

  // The reads both dialogs stand on, neither waiting for the other: the models, then `then()`; and the library.
  function startReads(run, then) {
    var models = function () {
      eng().load().then(function (info) {
        if (run.closed) return null;
        run.ready = true;
        (info.notes || []).forEach(function (t) { run.say('WARN', t); });
        run.renderGallery();
        return then ? then() : null;
      }).then(null, function (e) {
        if (run.closed) return;
        if (run.facesEl) run.facesEl.textContent = 'No face can be searched.';
        if (e && e.needModels) run.needModels = models;
        run.say('ERROR', (e && e.message) || String(e));
      });
    };
    run.reload = models;
    models();
    loadLibrary().then(function (lib) {
      if (run.closed) return;
      run.lib = lib;
      if (lib.unkept) run.say('WARN', 'This browser keeps no gallery (' + lib.unkept + '), so it is built again at each open.');
      run.render();
    }, function (e) {
      if (run.closed) return;
      run.libFailed = true;
      run.renderGallery();
      run.say('ERROR', 'The performers could not be read (' + ((e && e.message) || e) + '), so there is nobody to compare a face with. Close and try again.');
    });
  }
  // The gallery's line and its Build Gallery / Stop button, on `run`.
  function setText(node, text) { if (node.textContent !== text) node.textContent = text; }
  // "N of 8 samples", its color saying how much a lookup has to compare with (the user, 2026-12-08: "If N is 8: Green (good) /
  // If N is between 4 and 7: Yellow (Warn) / If N is less than 4: Red (Bad)"): the same in the review and in a scan's headline.
  function samplesEl(n) {
    var half = SAMPLE_CAP / 2, s = el('span', n >= SAMPLE_CAP ? 'fid-samples-full' : n >= half ? 'fid-samples-some' : 'fid-samples-few', n + ' of ' + SAMPLE_CAP + ' samples');
    s.title = '# Face ID samples kept of this performer, of the ' + SAMPLE_CAP + ' a performer can keep\nGreen :: all ' + SAMPLE_CAP + '\nYellow :: ' + half + ' to ' + (SAMPLE_CAP - 1) +
      '\nRed :: under ' + half + ', little for a lookup to compare with';
    return s;
  }
  function galleryControls(run) {
    var box = el('div', 'fid-gallery');
    run.galleryLine = el('span', 'fid-gallery-line', 'Reading the performers… ');
    run.buildBtn = button('Build Gallery', 'fid-build');
    run.buildBtn.className = run.buildBtn.className.replace('btn-secondary', 'btn-primary');
    run.buildBtn.addEventListener('click', function () {
      if (run.buildBtn.disabled) return;
      // A build stopped by hand is not started again by itself in this dialog (Auto-Build Gallery).
      if (run.building) { run.stopBuild = true; run.noAuto = true; stopFlag(run); } else { stopLift(run); if (!autoOffer(run)) run.buildGallery(); }
      run.renderGallery();
    });
    run.buildingEl = el('span', 'fid-building', '');
    box.appendChild(run.galleryLine);
    box.appendChild(run.buildingEl);
    box.appendChild(run.buildBtn);
    // What the other tabs are at, asked as the dialog opens: Auto-Build Gallery makes no press before it is known.
    farSync().then(function () { run.farKnown = true; if (!run.closed) run.renderGallery(); });
    return box;
  }

  function WhoRun(type, id) {
    this.type = type;
    this.id = String(id);
    this.ent = null;
    this.frame = null;
    this.seconds = null;
    this.cover = false;       // the scene's cover stands in for a frame
    this.resume = null;
    this.faces = [];
    this.picked = -1;
    this.vecs = {};           // face index -> its vector, or a promise of it
    this.taken = {};          // face index -> { id, name, added, kept }: the performer a write took that face for
    this.lib = null;
    this.ready = false;       // the models are loaded
    this.building = false;
    this.stopBuild = false;
    this.hints = noHints();
    this.showAll = false;
    this.shown = LIST;        // how many of the list are drawn
    this.autoCont = {};       // continents a country's tick ticked, taken off again with it
    this.notes = [];          // [level, text] lines under the title
    this.notList = [];        // the lines marking a performer as not in this scene or image
    this.closed = false;
    injectStyle();
    try {
      var g = grab(type);
      this.frame = g.frame; this.seconds = g.seconds; this.resume = g.resume; this.cover = !!g.cover;
    } catch (e) { this.notes.push(['ERROR', (e && e.message) || String(e)]); }
    this.build();
    wireEscape(this, 'fid');
    _active = this;
    this.render();
    this.start();
    var self = this;
    readNot(type, id).then(function (ent) { if (!self.closed && ent && ent.list.length) { self.notList = ent.list; self.renderResults(); } }, function () {});
  }
  WhoRun.prototype.setTitle = function () {
    this.titleEl.textContent = PLUGIN_SHORT_NAME + ' - Face ID - ' + entityLabel(this.type, this.ent, this.id) +
      (this.seconds === null ? (this.cover && this.frame ? ', its cover' : '') : ' at ' + clock(this.seconds));
  };
  WhoRun.prototype.build = function () {
    var self = this;
    this.backdrop = el('div', 'fid-backdrop');
    this.modal = el('div', 'fid-modal fid-tall');
    var head = el('div', 'fid-head');
    this.titleEl = el('div', 'fid-title', '');
    this.setTitle();
    head.appendChild(this.titleEl);
    head.appendChild(el('div', 'fid-note', 'This dialog only reads. Nothing is written to your library until you press an orange button ' +
      'and confirm what it shows; the pictures and the faces never leave this machine.' + lookWrites()));
    this.notesEl = el('div', 'fid-notes');
    head.appendChild(this.notesEl);
    this.modal.appendChild(head);

    var cols = el('div', 'fid-who-cols');
    var left = el('div', 'fid-who-half fid-who-frame');
    this.stage = el('div', 'fid-stage');
    left.title = 'Click in this pane to maximize the picture, and again to take it back to its size.\n\n' +
      'Click a boxed face to search it. Drag a box around a small face to look for faces in that part again, at full size.';
    this.left = left;
    this.maxed = openMax();
    left.addEventListener('mousedown', function () { self._dragged = false; });
    left.addEventListener('click', function () { if (self._dragged) { self._dragged = false; return; } self.toggleMax(); });
    this.canvas = el('canvas', 'fid-canvas');
    this.stage.appendChild(this.canvas);
    left.appendChild(this.stage);
    // The pane's own line is the dialog's last (the user, 2026-12-02: "That way no space is wasted in the image pane"): Close,
    // what was found, then how the picture opens and the Maximize / Restore button, ending under the pane's right edge.
    var under = el('div', 'fid-frame-foot');
    this.closeBtn = button('Close', 'fid-close');
    this.closeBtn.title = 'Close this dialog. A gallery build stops and picks up where it stopped the next time.';
    this.closeBtn.addEventListener('click', function () { self.close(); });
    under.appendChild(this.closeBtn);
    this.facesEl = el('div', 'fid-legend', '');
    under.appendChild(this.facesEl);
    // The one choice this dialog keeps, by the user's word (2026-12-02): how the picture opens. Maximized or not this time is not kept.
    var keep = el('label', 'fid-openmax'), keepBox = el('input');
    keepBox.type = 'checkbox';
    keepBox.checked = this.maxed;
    keep.title = 'Ticked, Face ID opens with the picture maximized. Kept in this browser; it changes nothing in Stash.\n\n' +
      'It does not change the picture now: the button beside it does.';
    keepBox.addEventListener('change', function () {
      if (!keepOpenMax(keepBox.checked)) { keepBox.checked = openMax(); self.say('WARN', 'This browser keeps no choice here, so Open Maximized holds for this open only.'); }
    });
    keep.appendChild(keepBox);
    keep.appendChild(el('span', '', 'Open Maximized'));
    under.appendChild(keep);
    this.maxBtn = el('button', 'btn btn-secondary fid-maxbtn');
    this.maxBtn.type = 'button';
    this.maxBtn.addEventListener('click', function () { self.toggleMax(); });
    under.appendChild(this.maxBtn);
    this.paintMax();
    cols.appendChild(left);
    this.side = el('div', 'fid-who-half fid-who-side');
    this.side.appendChild(galleryControls(this));
    this.hintsEl = el('div', 'fid-hints');
    this.side.appendChild(this.hintsEl);
    // The head and the name box are built once, so typing keeps its place; only the list under them is redrawn.
    this.resultsEl = el('div', 'fid-results fid-hidden');
    this.resultsHead = el('div', 'fid-results-head', '');
    this.resultsEl.appendChild(this.resultsHead);
    this.knownEl = el('div', 'fid-WARN fid-known fid-hidden', '');
    this.resultsEl.appendChild(this.knownEl);
    this.wroteEl = el('div', 'fid-line fid-wrote fid-hidden', '');   // what the last write for this face did
    this.resultsEl.appendChild(this.wroteEl);
    this.findRow = el('label', 'fid-namefind-row', 'Name Contains ');
    this.findEl = el('input', 'text-input form-control fid-namefind');
    this.findEl.type = 'text';
    this.findEl.placeholder = 'part of a name';
    this.findRow.title = 'Type part of a performer\'s name to narrow the list. A typed name also reaches the performers the gallery has nothing of, ' +
      'after the scored ones, so anyone can be picked by hand.';
    this.findEl.addEventListener('input', function () { fromTop(self); self.renderList(); });
    this.findRow.appendChild(this.findEl);
    this.resultsEl.appendChild(this.findRow);
    this.listEl = el('div', 'fid-matches');
    this.resultsEl.appendChild(this.listEl);
    this.side.appendChild(this.resultsEl);
    cols.appendChild(this.side);
    this.modal.appendChild(cols);

    var foot = el('div', 'fid-foot');
    foot.appendChild(under);
    this.modal.appendChild(foot);
    this.backdrop.appendChild(this.modal);
    document.body.appendChild(this.backdrop);

    if (this.frame) {
      this.paint();
      this.wireDrag();
    }
  };
  // The picture at its own size at most, or - maximized - as large as its pane holds.
  WhoRun.prototype.paint = function () {
    var left = this.left, maxW = Math.max(320, (left.clientWidth || 900) - 32);
    var maxH = this.maxed && left.clientHeight ? Math.max(240, left.clientHeight - 20) : Math.max(240, Math.round((window.innerHeight || 800) * 0.62));
    this.scale = frm().paint(this.canvas, this.frame, maxW, maxH, this.maxed);
    this.paintMax();
  };
  // Maximize / Restore: the glyph and the name say what a press does now. A click in the pane does the same.
  WhoRun.prototype.paintMax = function () {
    var b = this.maxBtn, name = this.maxed ? 'Restore' : 'Maximize';
    b.innerHTML = this.maxed ? GLYPH_RESTORE : GLYPH_MAX;
    b.setAttribute('aria-label', name);
    b.disabled = !this.frame;
    b.title = !this.frame ? 'No picture to ' + name.toLowerCase() + '.'
      : (this.maxed ? 'Restore: take the picture back to its own size.' : 'Maximize: show the picture as large as its pane holds.') +
        '\n\nA click in the picture\'s pane does the same. Open Maximized, beside this, is how the picture opens the next time.';
  };
  WhoRun.prototype.toggleMax = function () {
    if (!this.frame || this.closed) return;
    this.maxed = !this.maxed;
    this.paint();
    this.drawFaces();
  };
  // A write for a face settles whose face it is (the user, 2026-12-02: "Once a performer button is selected, no other performer
  // buttons should be available"): the other performers' buttons are off for that face, and the same face is not kept twice.
  WhoRun.prototype.take = function (at, p, what) {
    var t = this.taken[at];
    if (!t || t.id !== String(p.id)) t = this.taken[at] = { id: String(p.id), name: performerName(p) };
    t[what] = true;
  };
  // The picked face, where it is already somebody's sample - kept in this open, or before it: the same cover or frame opened
  // again gives the same numbers (the user, 2026-12-02: "That should not be allow, and should say it's already identified as a
  // specific performer"). It is theirs from the start, as a face a write settled is.
  WhoRun.prototype.known = function () {
    var at = this.picked, t = this.taken[at], vec = this.vec(), lib = this.lib, best = null, score = DUPLICATE_AT, i, r, sc;
    if (t || !vec || !lib) return t && t.kept ? t : null;
    for (i = 0; i < lib.rows.length; i++) {
      r = lib.rows[i];
      if (r.kind !== 'sample') continue;
      sc = dot(vec, r.vec);
      if (sc >= score) { score = sc; best = r; }
    }
    if (!best) return null;
    t = this.taken[at] = { id: String(best.id), name: lib.byId[best.id] ? performerName(lib.byId[best.id]) : 'a performer', kept: true, before: true };
    return t;
  };
  WhoRun.prototype.say = function (level, text) { this.notes.push([level, text]); this.renderNotes(); };
  WhoRun.prototype.renderNotes = function () {
    var box = this.notesEl;
    while (box.firstChild) box.removeChild(box.firstChild);
    this.notes.forEach(function (n) { box.appendChild(idMarks(el('div', 'fid-line fid-' + n[0], n[1]))); });
    if (this.needModels) box.appendChild(modelOffer(this));
  };
  // Where no model file is at hand: InsightFace's own download, and a picker for the file once it is down. The plugin asks
  // nothing of another machine itself. `run.needModels` is the read to make again once the models are kept.
  function modelOffer(run) {
    var wrap = el('div', 'fid-line fid-models'), link = el('a', 'fid-models-link', 'Download buffalo_l.zip from InsightFace'), pick = el('input'),
      btn = el('button', 'btn ' + PLUGIN_BTN_VARIANT + ' fid-btn', run.takingModels ? 'Reading the File…' : 'Choose the Downloaded File...');
    wrap.appendChild(el('span', '', 'The models are InsightFace\'s, licensed for non-commercial research use only. If applicable to your case, get them from InsightFace, then hand the file over: '));
    link.href = MODELS_ZIP; link.rel = 'noopener noreferrer';
    if (linkTarget()) link.target = linkTarget();
    link.title = 'Starts InsightFace\'s own download of buffalo_l.zip (288 MB) in your browser. Nothing is sent from this page.';
    pick.type = 'file'; pick.accept = '.zip'; pick.style.display = 'none';
    btn.type = 'button'; btn.disabled = !!run.takingModels;
    btn.title = run.takingModels ? 'The two model files are being read out of the zip and checked.'
      : 'Pick the buffalo_l.zip you downloaded. Its two model files are checked and kept in this browser (about 190 MB in IndexedDB), for this Stash address; nothing is uploaded. Alternative is to expand the zip in ' + MODEL_FOLDER + ' of Stash\'s plugin directory.';
    btn.addEventListener('click', function () { pick.click(); });
    pick.addEventListener('change', function () {
      var file = pick.files && pick.files[0];
      if (!file || run.takingModels) return;
      run.takingModels = true; run.renderNotes();
      takeModels(file).then(function () {
        if (run.closed) return;
        var again = run.needModels;
        run.takingModels = false; run.needModels = null;
        run.notes = run.notes.filter(function (n) { return n[0] !== 'ERROR'; });
        run.say('INFO', 'The two model files are kept in this browser.');
        again();
      }, function (e) {
        if (run.closed) return;
        run.takingModels = false;
        run.say('ERROR', (e && e.message) || String(e));
      });
    });
    [link, el('span', '', ' '), btn, pick].forEach(function (x) { wrap.appendChild(x); });
    return wrap;
  }
  // The three reads a lookup stands on, none waiting for another: the models, the library, the scene or image itself.
  // Without a picture the first two still run, so the gallery can be built from a page that has no frame yet.
  WhoRun.prototype.start = function () {
    var self = this;
    var none = 'No picture to search. The gallery can still be built from here.';
    this.facesEl.textContent = this.frame ? 'Loading the face models…' : this.cover ? 'Reading the scene\'s cover…' : none;
    var entRead = readEntity(this.type, this.id).then(function (ent) {
      if (self.closed || !ent) return null;
      self.ent = ent;
      self.setTitle();
      self.renderResults();
      return ent;
    }, function () { return null; /* the title keeps the id alone, and Add reads the scene again itself */ }).then(function (ent) {
      if (self.closed || !self.cover) return null;
      if (!ent || !ent.cover) throw new Error('the scene gave no cover');
      return frm().ofUrl(imageStamp(ent.cover)).then(function (frame) {
        if (self.closed) return;
        self.frame = frame;
        self.paint();
        self.wireDrag();
        self.setTitle();
        if (!self.ready) self.facesEl.textContent = 'Loading the face models…';
        self.say('WARN', 'The player has shown no frame yet, so this is the scene\'s cover. A sample kept from it records the scene with no time, ' +
          'and a cover can be a picture that is not of this scene. For a frame, start the scene and open this again.');
      });
    }).then(null, function (e) {
      if (self.closed) return;
      self.facesEl.textContent = none;
      self.say('ERROR', 'The scene\'s cover could not be read (' + ((e && e.message) || e) + '). Start the scene, then try again.');
    });
    startReads(this, function () { return self.frame ? self.search(null) : self.cover ? entRead.then(function () { return self.frame && !self.closed ? self.search(null) : null; }) : null; });
  };
  // Faces looked for in the whole frame, or in a part of it; found ones replace those they overlap.
  WhoRun.prototype.search = function (region) {
    var self = this;
    this.facesEl.textContent = region ? 'Looking for faces in that part…' : 'Looking for faces…';
    return eng().detect(this.frame, region).then(function (found) {
      if (self.closed) return;
      var fresh = -1;
      // A face found again where one was is that face at full size: its vector is read again; whose face a write took it for stays.
      found.forEach(function (f) {
        for (var i = 0; i < self.faces.length; i++) {
          if (overlap(self.faces[i].box, f.box) >= DET_OVERLAP) { self.faces[i] = f; delete self.vecs[i]; if (fresh < 0 || faceWidth(f) > faceWidth(self.faces[fresh])) fresh = i; return; }
        }
        self.faces.push(f);
        if (fresh < 0 || faceWidth(f) > faceWidth(self.faces[fresh])) fresh = self.faces.length - 1;
      });
      var min = minFace(), can = self.faces.filter(function (f) { return faceWidth(f) >= min; }).length;
      self.facesEl.textContent = !self.faces.length ? 'No face found. Drag a box around one to look at that part again, at full size.'
        : plural(self.faces.length, 'face') + ' found' + (can < self.faces.length ? ', ' + (self.faces.length - can) + ' too small to search' : '') +
          (region && !found.length ? '; none in that part' : '') + '.' +
          (can > 1 ? ' Click a box to search another face.' : can ? '' : ' Drag a box around one to look at that part again, at full size.');
      self.drawFaces();
      // The first face that can be searched is searched without a click (the user's choice, 2026-12-02: the answers on
      // screen are then face 1's until another box is clicked); a part searched again picks its largest find.
      // Which is "first" is a setting while both are tried (the user, 2026-12-02): the detector's surest face, face 1, or the largest.
      var first = -1, largest = settings().a4LargestFaceFirst === true;
      self.faces.forEach(function (f, i) { if (faceWidth(f) >= min && (first < 0 || (largest && faceWidth(f) > faceWidth(self.faces[first])))) first = i; });
      if (region) {
        if (fresh >= 0 && faceWidth(self.faces[fresh]) >= min) self.pick(fresh);
        // The picked face found again and not searched: its vector is read again, or the list waits for it without end.
        else if (self.picked >= 0 && !self.vecs[self.picked]) self.pick(self.picked);
      }
      else if (self.picked < 0 && first >= 0) self.pick(first);
    });
  };
  WhoRun.prototype.drawFaces = function () {
    var self = this, min = minFace(), old = this.stage.querySelectorAll('.fid-face'), i;
    for (i = old.length - 1; i >= 0; i--) old[i].parentNode.removeChild(old[i]);
    this.faces.forEach(function (f, at) {
      var w = faceWidth(f), small = w < min, b = el('div', 'fid-face' + (small ? ' fid-face-small' : '') + (at === self.picked ? ' fid-face-on' : ''), String(at + 1));
      b.style.cssText = 'left:' + Math.round(f.box[0] * self.scale) + 'px;top:' + Math.round(f.box[1] * self.scale) + 'px;width:' +
        Math.max(8, Math.round(w * self.scale)) + 'px;height:' + Math.max(8, Math.round((f.box[3] - f.box[1]) * self.scale)) + 'px;';
      b.title = 'Face ' + (at + 1) + ': ' + w + ' x ' + Math.round(f.box[3] - f.box[1]) + ' pixels, found with score ' + f.score.toFixed(2) + '.\n' +
        (small ? 'Too small to search: the smallest face searched is ' + min + ' pixels wide (Smallest Face to Search, in this plugin\'s settings).'
          : 'Click to search this face.');
      b.addEventListener('mousedown', function (ev) { if (ev.stopPropagation) ev.stopPropagation(); });
      // Its click is its own: the pane under it takes a click as "maximize".
      b.addEventListener('click', function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); if (!small) self.pick(at); });
      self.stage.appendChild(b);
    });
  };
  // A rectangle dragged on the frame is searched again by itself: the detector sees that part at full size.
  WhoRun.prototype.wireDrag = function () {
    var self = this, from = null, box = null;
    var at = function (ev) {
      var r = self.canvas.getBoundingClientRect ? self.canvas.getBoundingClientRect() : { left: 0, top: 0 };
      return [Math.max(0, Math.min(self.canvas.width, ev.clientX - r.left)), Math.max(0, Math.min(self.canvas.height, ev.clientY - r.top))];
    };
    var place = function (p) {
      box.style.cssText = 'left:' + Math.min(from[0], p[0]) + 'px;top:' + Math.min(from[1], p[1]) + 'px;width:' + Math.abs(p[0] - from[0]) + 'px;height:' + Math.abs(p[1] - from[1]) + 'px;';
    };
    this._dragMove = function (ev) { if (from) place(at(ev)); };
    this._dragEnd = function (ev) {
      if (!from) return;
      var p = at(ev), x = Math.min(from[0], p[0]), y = Math.min(from[1], p[1]), w = Math.abs(p[0] - from[0]), h = Math.abs(p[1] - from[1]);
      from = null;
      if (box.parentNode) box.parentNode.removeChild(box);
      document.removeEventListener('mousemove', self._dragMove);
      document.removeEventListener('mouseup', self._dragEnd);
      // A press with no drag to speak of is a click beside the faces, not a part to search.
      self._dragged = !(w < 12 || h < 12);
      if (!self._dragged || !self.ready || self.closed) return;
      self.search({ x: Math.round(x / self.scale), y: Math.round(y / self.scale), w: Math.max(1, Math.round(w / self.scale)), h: Math.max(1, Math.round(h / self.scale)) })
        .then(null, function (e) { if (!self.closed) self.say('ERROR', (e && e.message) || String(e)); });
    };
    this.stage.addEventListener('mousedown', function (ev) {
      if (!self.ready || from || (ev.button && ev.button !== 0)) return;
      if (ev.preventDefault) ev.preventDefault();
      from = at(ev);
      box = el('div', 'fid-drag');
      place(from);
      self.stage.appendChild(box);
      document.addEventListener('mousemove', self._dragMove);
      document.addEventListener('mouseup', self._dragEnd);
    });
  };
  WhoRun.prototype.pick = function (at) {
    var self = this;
    this.picked = at;
    this.showAll = false;
    fromTop(this);
    this.drawFaces();
    if (!this.vecs[at]) {
      this.vecs[at] = eng().embed(this.frame, this.faces[at].kps).then(function (v) { self.vecs[at] = v || 'none'; return v; });
      this.vecs[at].then(function () { if (!self.closed && self.picked === at) self.renderResults(); },
        function (e) { delete self.vecs[at]; if (!self.closed) self.say('ERROR', (e && e.message) || String(e)); });
    }
    this.renderResults();
  };
  // The picked face's vector: null while it is being read, false where the face gave none.
  WhoRun.prototype.vec = function () {
    var v = this.picked < 0 ? null : this.vecs[this.picked];
    return !v || typeof v.then === 'function' ? null : v === 'none' ? false : v;
  };
  WhoRun.prototype.buildGallery = function () {
    var self = this, lib = this.lib, drawn = 0;
    if (!lib || !this.ready || this.building || !lib.pending.length) return;
    this.building = true;
    this.stopBuild = false;
    this.buildFailed = 0;
    buildGallery(lib, function (done, failed) {
      if (self.closed) return;
      self.buildFailed = failed;
      self.renderGallery();
      // The answers follow the gallery as it grows, a few hundred faces at a time.
      if (done - drawn >= 250) { drawn = done; self.renderResults(); }
    }, function () { return self.stopBuild || self.closed; }).then(function (r) {
      self.building = false;
      if (self.closed) return;
      if (r.failed) self.say('WARN', plural(r.failed, 'performer image') + ' could not be read and ' + (r.failed === 1 ? 'is' : 'are') + ' left for the next build.');
      lookSay(self, r.look);
      self.render();
    }, function (e) {
      self.building = false;
      if (self.closed) return;
      self.say('ERROR', 'The gallery build stopped: ' + ((e && e.message) || e));
      self.render();
    });
  };
  // Close is green while nothing in the dialog waits or runs and gray otherwise, as the suite's other dialogs paint theirs
  // (the user, 2026-12-05: "Green, safe option, maybe, unless it's reserved"; "2. yes").
  // Undo History's newest run, '' with none or with no history: what a list compares with to know a write came after it.
  // 'run': the dialog asking, told once in its log where Undo History cannot be read (the fault sweep, 2026-12-10).
  function newestRun(run) {
    var J = coop().journal;
    return J && typeof J.runs === 'function' ? Promise.resolve(J.runs()).then(function (r) { return r && r[0] ? String(r[0].id) : ''; }, function (e) {
      if (run && !run.closed && !run.runSaid && typeof run.say === 'function') {
        run.runSaid = true;
        run.say('WARN', 'Undo History could not be read (' + ((e && e.message) || e) + '), so Rescan will not glow here when another ᝯㄝₓ plugin writes.');
      }
      return '';
    }) : Promise.resolve('');
  }
  // A list just read, or just compared with what Stash holds: not stale, and the run to compare the next write with.
  function markFresh(run) {
    run.stale = false;
    run.readRun = null;   // no comparing until the newest run is known
    newestRun(run).then(function (id) { run.readRun = id; });
  }
  function closeGreen(run) {
    if (!run.closeBtn) return;
    var busy = run.building || run.clearing || run.scanning || run.applying || run.comparing || run.writing || (run.ticks && Object.keys(run.ticks).length);
    C.paintButton(run.closeBtn, busy ? 'btn-secondary' : 'btn-success');
  }
  WhoRun.prototype.renderGallery = function () {
    var lib = this.lib, b = this.buildBtn;
    closeGreen(this);
    if (!lib) {
      setText(this.galleryLine, this.libFailed ? 'The performers could not be read. ' : 'Reading the performers… ');
      b.disabled = true;
      b.title = this.libFailed ? 'The performers could not be read: close and try again.' : 'The performers are still being read.';
      return;
    }
    // The pace is this build's own, from where it started: what an earlier one built says nothing of this machine now.
    // Another tab's build shows as this dialog's own would: its faces arrive as it keeps them (`farHeard`).
    var far = !this.building && farOn(), on = this.building || far;
    if (!on) this.paceFrom = null;
    else if (!this.paceFrom) this.paceFrom = { at: nowMs(), left: lib.pending.length };
    var left = on ? leftText(lib.pending.length, this.paceFrom.left - lib.pending.length, nowMs() - this.paceFrom.at) : '';
    var built = lib.withImage - lib.pending.length, samples = lib.rows.filter(function (r) { return r.kind === 'sample'; }).length;
    setText(this.galleryLine, 'Gallery: ' + built + ' of ' + plural(lib.withImage, 'performer image') + ' built' +
      (lib.noFace ? ', ' + lib.noFace + ' with no face found' : '') + (lib.never ? ', ' + lib.never + ' never used' : '') + '; ' + plural(samples, 'confirmed sample') +
      (lib.otherModel ? '; ' + plural(lib.otherModel, 'sample') + ' of another model not used' : '') +
      (lib.unreadable.length ? '; ' + plural(lib.unreadable.length, 'performer') + ' whose "' + FIELD + '" field cannot be read' : '') +
      (lib.unkept ? '; this browser keeps no gallery, so it is built again at each open' : '') +
      (lib.excluded ? '; ' + plural(lib.excluded, 'performer') + ' left out by the exclusion tag or field' : '') +
      (on ? ' - ' : ' '));
    setText(this.buildingEl, far ? (_far.look ? 'comparing look-alikes in another tab… ' : 'building in another tab…' + (left ? ' ' + left : '') + ' ')
      : this.building && lib.looking ? 'comparing look-alikes… '
      : this.building ? 'building…' + (left ? ' ' + left : '') + (this.buildFailed ? ' (' + this.buildFailed + ' not read)' : '') + ' ' : '');
    setText(b, this.building ? 'Stop' : 'Build Gallery');
    b.disabled = !this.building && (far || !this.ready || !lib.pending.length);
    // Auto-Build Gallery: the press made for the user, once a library read. A build stopped by hand - in this dialog, or in
    // another tab's while that one stays open - or one that left images unread, waits for a press.
    // `autoBuilt` is set where a build really starts (`buildLocked`): a press another tab's build turned away is no build.
    var held = this.noAuto || _far.stopped;
    if (!this.building && !b.disabled && !lib.autoBuilt && !held && this.farKnown && !this.recounting && settings().a9AutoBuildGallery) {
      this.buildGallery();
      if (this.building) { this.renderGallery(); return; }
    }
    var fine = [];
    if (held && !lib.autoBuilt && settings().a9AutoBuildGallery) fine.push('Auto-Build Gallery waits for this press: a build was stopped by hand ' + (this.noAuto ? 'in this dialog.' : 'in another tab, whose dialog is still open.'));
    if (!lockman()) fine.push('This page is on neither HTTPS nor localhost, so the browser gives its tabs no way to take turns: each tab builds on its own.');
    // Images waiting and nothing building: the button breathes, so the eye finds what is missing.
    var glow = !b.disabled && !this.building, has = / fid-glow\b/.test(b.className);
    if (glow !== has) b.className = glow ? b.className + ' fid-glow' : b.className.replace(' fid-glow', '');
    b.title = this.building ? 'Stop the build. What is built is kept, and the next build picks up where this one stopped.'
      : far ? 'The gallery is being built in another tab of this browser - one build at a time: what it builds shows here, and Build Gallery is back when it ends, however it ends.'
      : !lib.pending.length ? 'Every performer image is in the gallery: nothing to build.'
        : !this.ready ? 'The face models are still loading.'
          : '# Build the gallery\nFinds the face in each performer\'s profile picture, ' + plural(lib.pending.length, 'image') + ' to go, and keeps it in this browser - ' +
            'about a minute a thousand on a fast graphics card.\n\n' + (lookWrites() ? 'The faces are kept in this browser.' + lookWrites() + ' Nothing else in your Stash library is changed.'
              : 'Your Stash library is not changed: this works on what the browser keeps.') + ' Closing the dialog stops it; it picks up where it stopped.' +
            (fine.length ? '\n---\n' + fine.join('\n\n') : '');
  };
  WhoRun.prototype.renderHints = function () {
    var self = this, box = this.hintsEl, lib = this.lib;
    while (box.firstChild) box.removeChild(box.firstChild);
    if (!lib) return;
    var head = el('div', 'fid-hints-head'), word = el('span', 'fid-hints-word', 'Hints');
    word.title = '# Hints\nWhat you can see of the person, to narrow the list.\n\nA value that is on hides the performers whose field says otherwise, and those ' +
      'whose field is not filled in unless Undefined is on too. Tattoos and Piercings never hide a performer whose text is empty.\n---\n' +
      'Hints write nothing and clear when this dialog closes.';
    head.appendChild(word);
    var clear = button('Clear Hints', 'fid-clear');
    clear.disabled = !hintsSet(this.hints);
    clear.title = clear.disabled ? 'No hint is set.' : 'Take every hint off.';
    clear.addEventListener('click', function () { if (clear.disabled) return; self.hints = noHints(); self.autoCont = {}; self.showAll = false; fromTop(self); self.renderHints(); self.renderResults(); });
    head.appendChild(clear);
    var marks = el('div', 'fid-marks');
    head.appendChild(marks);
    box.appendChild(head);
    var hinted = function () {
      self.showAll = false;
      fromTop(self);
      clear.disabled = !hintsSet(self.hints);
      clear.title = clear.disabled ? 'No hint is set.' : 'Take every hint off.';
      self.renderResults();
    };
    MARK_HINTS.forEach(function (key) {
      var wrap = el('label', 'fid-markhint', MARK_LABELS[key] + ' '), sel = C.dropdown('fid-mode'), text = el('input', 'text-input form-control fid-mark-text');
      MARK_MODES.forEach(function (m) { var o = el('option', '', m[1]); o.value = m[0]; sel.appendChild(o); });
      sel.value = self.hints[key].mode;
      sel.title = MARK_LABELS[key] + ', as the performer\'s page says: Any asks nothing; Has and Has None hide the other kind; Text Contains hides those whose text lacks yours. ' +
        'Only "None" or "No" counts as none, and an empty box never hides anyone.';
      text.type = 'text';
      text.value = self.hints[key].text;
      text.placeholder = 'text to find';
      text.title = 'Part of the ' + MARK_LABELS[key].toLowerCase() + ' text to look for, any case.';
      if (self.hints[key].mode !== 'contains') text.className += ' fid-hidden';
      var changed = function () {
        self.hints[key] = { mode: sel.value, text: text.value };
        text.className = text.className.replace(' fid-hidden', '') + (sel.value === 'contains' ? '' : ' fid-hidden');
        hinted();
      };
      sel.addEventListener('change', changed);
      text.addEventListener('input', changed);
      wrap.appendChild(sel);
      wrap.appendChild(text);
      marks.appendChild(wrap);
    });
    // The two short lists are shown whole, side by side; the three long ones scroll, in a row under them.
    var all = lib.performers.map(function (p) { return lib.facts[String(p.id)]; }), whole = el('div', 'fid-hint-flat'), grid = el('div', 'fid-hint-grid'), boxes = {};
    var labelOf = { gender: function (w) { return GENDERS[w] || w; }, race: function (w) { return lib.shown.race[w] || w; },
      country: function (w) { return countryName(w) + ' (' + w + ')'; }, continent: function (w) { return CONTINENTS[w] || w; },
      hair: function (w) { return lib.shown.hair[w] || w; } };
    ['gender', 'continent', 'race', 'country', 'hair'].forEach(function (key) {
      var short = key === 'gender' || key === 'continent';
      var col = el('div', 'fid-hintcol'), list = el('div', 'fid-hintopts' + (short ? ' fid-hintopts-whole' : '')), choices = hintChoices(all, key, labelOf[key]);
      // A field no performer has filled in can hide nobody: no list for it.
      if (!choices.length) return;
      col.appendChild(el('div', 'fid-hint-name', HINT_LABELS[key]));
      var unset = all.filter(function (f) { return !f[key].length; }).length;
      if (unset) choices = choices.concat([{ value: UNSET, label: 'Undefined', count: unset }]);
      choices.forEach(function (c) {
        var row = el('label', 'fid-hintopt'), chk = el('input');
        chk.type = 'checkbox';
        chk.checked = self.hints[key].indexOf(c.value) >= 0;
        boxes[key + ':' + c.value] = chk;
        row.title = c.value === UNSET
          ? 'Undefined: ' + plural(c.count, 'performer') + ' whose ' + HINT_LABELS[key] + ' is not filled in. On, they stay listed beside the values that are on; on alone, only they are listed.'
          : c.label + ': ' + plural(c.count, 'performer') + '. On, performers whose ' + HINT_LABELS[key] + ' is another value, or is not filled in, are hidden. ' +
            'Turn Undefined on to keep those with none.' + (key === 'country' ? ' Its continent is turned on with it.' : '');
        chk.addEventListener('change', function () {
          var at = self.hints[key].indexOf(c.value);
          if (chk.checked && at < 0) self.hints[key].push(c.value);
          if (!chk.checked && at >= 0) self.hints[key].splice(at, 1);
          if (key === 'country') self.followCountry(c.value, chk.checked, boxes);
          if (key === 'continent') delete self.autoCont[c.value];
          hinted();
        });
        row.appendChild(chk);
        row.appendChild(el('span', 'fid-hintopt-name', c.label + ' (' + c.count + ')'));
        list.appendChild(row);
        // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
        if (C.filterTick) C.filterTick(row, chk);
      });
      col.appendChild(list);
      (short ? whole : grid).appendChild(col);
    });
    box.appendChild(whole);
    box.appendChild(grid);
  };
  // A country ticked ticks its continent too, and takes it off again with the last of its countries - unless the user ticked it.
  WhoRun.prototype.followCountry = function (code, on, boxes) {
    var cont = continentOf(code), at = this.hints.continent.indexOf(cont);
    if (!cont) return;
    if (on && at < 0) { this.hints.continent.push(cont); this.autoCont[cont] = 1; }
    else if (!on && at >= 0 && this.autoCont[cont] && !this.hints.country.some(function (c) { return continentOf(c) === cont; })) {
      this.hints.continent.splice(at, 1);
      delete this.autoCont[cont];
    } else return;
    if (boxes['continent:' + cont]) boxes['continent:' + cont].checked = on;
  };
  // One performer's line: the picture, the name, how the face scored against them, and the two writes.
  WhoRun.prototype.matchRow = function (p, hit, vec) {
    var self = this, lib = this.lib, id = String(p.id), E = ENTITIES[this.type], row = el('div', 'fid-match');
    if (hasOwnImage(p.image_path)) {
      var img = el('img', 'fid-match-img');
      img.src = imageStamp(p.image_path);
      img.alt = '';
      img.loading = 'lazy';
      row.appendChild(img);
    } else row.appendChild(el('div', 'fid-match-img fid-match-noimg', ''));
    var main = el('div', 'fid-match-main'), name = el('a', 'fid-match-name', performerName(p) + idTag(id, performerName(p)));
    name.href = '/performers/' + id;
    if (linkTarget()) name.target = linkTarget();
    entityTip(name, 'performers', id);
    main.appendChild(name);
    var linked = boxMark(p);
    if (linked) main.appendChild(linked);
    var meta = el('div', 'fid-match-meta'), kept = lib.rows.filter(function (r) { return r.id === id && r.kind === 'sample'; }).length;
    if (hit) {
      var src = hit.row.kind === 'sample' ? parseSource(hit.row.src) : null;
      var score = el('span', 'fid-score', 'Score ');
      score.appendChild(el('span', 'fid-score-num', percent(hit.score)));
      score.title = 'How alike this face and the performer\'s closest one are: the same face scores near 100%, two strangers near 0%. A likeness, not the odds of being right.';
      meta.appendChild(score);
      if (hit.score < WEAK_UNDER) {
        var weak = el('span', 'fid-weak', ' weak');
        weak.title = 'Under ' + percent(WEAK_UNDER) + ', fewer than 6 answers in 10 were right when this was measured on the library.';
        meta.appendChild(weak);
      }
      meta.appendChild(el('span', '', ' - matched ' + (hit.row.kind === 'image' ? 'their profile picture'
        : 'a confirmed sample' + (src ? ' from ' + sourceLabel(src) : '')) +
        '; ' + plural(kept, 'confirmed sample')));
    } else meta.textContent = 'No score: the gallery has nothing of this performer yet; ' + plural(kept, 'confirmed sample');
    main.appendChild(meta);
    row.appendChild(main);
    var btns = el('div', 'fid-match-btns'), lower = E.label.toLowerCase(), took = this.taken[this.picked];
    var other = !took || took.id === id ? '' : took.before ? 'This face is already kept as a sample of ' + took.name + ', so the other performers are off for it. ' +
      'If that is wrong, remove the sample first: in Review Face ID Samples..., or on their page.'
      : 'This face was taken as ' + took.name + ', so the other performers are off for it. A wrong choice is taken back with Undo History; this dialog opened again starts over.';
    var busy = this.writing ? 'A change is being written.' : '';
    var add = button('Add Performer to ' + E.label + pressDots('write'), 'fid-add'), there = !!this.ent && this.ent.performers.indexOf(id) >= 0;
    add.className = add.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    add.disabled = there || !!other || !!busy;
    add.title = other || (there ? 'Already on this ' + lower + '.' : busy || '# Add Performer to ' + E.label + '\nAdds ' + performerLabel(p) + ' to ' + entityLabel(this.type, this.ent, this.id) +
      ', as face ' + (this.picked + 1) + ' of the picture. The ' + lower + '\'s other performers stay as they are.\n---\nWritten at the press, with no further dialog. Undo History can take it back.');
    add.addEventListener('click', function () { self.addTo(add, p); });
    btns.appendChild(add);
    var parsed = parseSamples((p.custom_fields || {})[FIELD]), no = other || (took && took.kept ? 'This face is already kept as a sample of ' + took.name + '.' : '') ||
      (!vec ? 'This face gave no numbers to keep.' : sampleRefusal(parsed)) || busy;
    var what = 'Keep ' + (this.type === 'image' ? 'Image' : 'Frame') + ' as Performer Face ID Sample', is = button(what + pressDots('write'), 'fid-is');
    is.className = is.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    is.disabled = !!no;
    is.title = no || '# ' + what + '\nKeeps face ' + (this.picked + 1) + ' of ' + entityLabel(this.type, this.ent, this.id) + (this.seconds === null ? (this.cover ? ', its cover' : '') : ' at ' + clock(this.seconds)) +
      ' as a sample of ' + performerLabel(p) + ': later lookups compare faces with it as well as with ' +
      'their profile picture. It goes into their "' + FIELD + '" custom field as ' + DIM + ' numbers, not a picture: sample ' + ((parsed.ok ? parsed.samples.length : 0) + 1) + ' of at most ' + SAMPLE_CAP +
      '.\n---\nWritten at the press, with no further dialog. Review Face ID Samples... removes it, and Undo History can take it back.';
    is.addEventListener('click', function () { self.keepAs(is, p, vec); });
    btns.appendChild(is);
    row.appendChild(btns);
    return row;
  };
  // The picked face's answers: every performer with a face in the gallery, best score first, narrowed by the hints and by
  // the name typed above the list.
  WhoRun.prototype.renderResults = function () {
    var on = this.picked >= 0 && !!this.lib;
    this.resultsEl.className = 'fid-results' + (on ? '' : ' fid-hidden');
    if (!on) return;
    var head = 'Face ' + (this.picked + 1) + ' of ' + this.faces.length + ', ' + faceWidth(this.faces[this.picked]) + ' pixels wide';
    if (this.resultsHead.textContent !== head) this.resultsHead.textContent = head;
    var known = this.known();
    this.knownEl.className = 'fid-WARN fid-known' + (known ? '' : ' fid-hidden');
    setText(this.knownEl, known ? 'This face is already kept as a sample of ' + known.name + idTag(known.id, known.name) + ': it is not kept again, and the other performers are off for it.' : '');
    var w = this.wrote && this.wrote.at === this.picked ? this.wrote : null;
    this.wroteEl.className = 'fid-line fid-wrote' + (w ? ' fid-' + w.level : ' fid-hidden');
    setText(this.wroteEl, w ? w.text : '');
    this.renderList();
  };
  WhoRun.prototype.renderList = function () {
    var self = this, box = this.listEl, lib = this.lib, vec = this.vec();
    while (box.firstChild) box.removeChild(box.firstChild);
    this.findRow.className = 'fid-namefind-row' + (vec ? '' : ' fid-hidden');
    if (vec === null) { box.appendChild(el('div', 'fid-quiet', 'Reading the face…')); return; }
    if (vec === false) { box.appendChild(el('div', 'fid-quiet', 'This face gave nothing to compare: its landmarks could not be lined up.')); return; }
    if (!lib.rows.length) {
      box.appendChild(el('div', 'fid-quiet', 'The gallery is empty, so nobody has a score yet: press Build Gallery above. A name typed here still finds anyone.'));
    }
    var typed = this.findEl.value.trim(), q = typed.toLowerCase(), set = hintsSet(this.hints), use = set && !this.showAll, scored = {};
    var named = function (p) { return !q || performerName(p).toLowerCase().indexOf(q) >= 0; };
    var not = notIds(this.notList, this.type !== 'scene' ? '' : this.cover ? 'cover' : String(Math.round((this.seconds || 0) * 10) / 10)), nNot = Object.keys(not).length;
    if (nNot) {
      box.appendChild(el('div', 'fid-quiet', plural(nNot, 'performer') + ' marked as not in this ' + ENTITIES[this.type].label.toLowerCase() + ' ' + (nNot === 1 ? 'is' : 'are') +
        ' not scored here: ' + NOT_LABEL + ', on the page, takes that back.'));
    }
    var every = rank(lib.rows, vec, nNot ? function (pid) { return !not[pid]; } : null);
    every.forEach(function (h) { scored[h.id] = 1; });
    every = every.filter(function (h) { return named(lib.byId[h.id]); });
    // A typed name reaches the performers the gallery has nothing of as well, after the scored ones, by name.
    if (q) {
      lib.performers.filter(function (p) { return !scored[String(p.id)] && named(p); })
        .sort(function (a, b) { var x = performerName(a).toLowerCase(), y = performerName(b).toLowerCase(); return x < y ? -1 : x > y ? 1 : Number(a.id) - Number(b.id); })
        .forEach(function (p) { every.push({ id: String(p.id), score: null, row: null }); });
    }
    var kept = function (h) { return !use || hintKeeps(lib.facts[h.id], self.hints); };
    var list = every.filter(kept), hidden = every.length - list.length, first = list[0], better = 0;
    // How many the hints hide that would stand above the first one shown: the number that says a hint may be wrong.
    every.forEach(function (h) { if (h.row && !kept(h) && (!first || !first.row || h.score > first.score)) better++; });
    var n = Math.min(list.length, this.shown);
    // The totals stand out: how many could be listed, how many the hints hide, and how many of those would lead the list.
    var tally = el('div', 'fid-tally'), put = function (t) { tally.appendChild(typeof t === 'number' ? el('span', 'fid-tally-num', String(t)) : el('span', '', t)); };
    if (list.length) {
      put('Showing ' + n + ' of ');
      put(list.length);
      put(plural(list.length, 'performer').slice(String(list.length).length) + (q ? ' with "' + typed + '" in the name' : ' with a face in the gallery') + ', best score first.');
    } else if (q) put('No performer' + (hidden ? ' the hints allow' : '') + ' has "' + typed + '" in the name.');
    else if (hidden) put('The hints allow nobody in the gallery.');
    if (set) {
      if (!use) put(' Hints are not applied to this face. ');
      else if (!hidden) put(' Hints hide nobody here. ');
      else {
        put(' Hints hide ');
        put(hidden);
        if (better) { put(' more, '); put(better); put(' of them scoring higher than the first shown. '); } else put(' more. ');
      }
      var tog = button(use ? 'Show All' : 'Apply Hints', 'fid-showall');
      tog.title = use ? 'List the performers whatever the hints say, for this face.' : 'Hide again the performers the hints rule out.';
      tog.disabled = use && !hidden;
      if (tog.disabled) tog.title = 'The hints hide nobody here.';
      tog.addEventListener('click', function () { if (tog.disabled) return; self.showAll = use; fromTop(self); self.renderList(); });
      tally.appendChild(tog);
    }
    if (tally.firstChild) box.appendChild(tally);
    list.slice(0, n).forEach(function (h) { box.appendChild(self.matchRow(lib.byId[h.id], h.row ? h : null, vec)); });
    moreButton(box, list.length, n, function () { self.shown += LIST; self.renderList(); }, LIST);
  };
  keepPlace(WhoRun.prototype, 'renderList');
  WhoRun.prototype.render = function () {
    this.renderNotes();
    this.renderGallery();
    this.renderHints();
    this.renderResults();
  };
  // A write from a match's line, with no plan dialog between the press and it (the user, 2026-12-03, asked whether the plan
  // dialogs of these go: "Yes to all"): the button says what it writes, asks twice where Core's switch is on, and what the
  // write did is a line over the list. One at a time; the other buttons are off meanwhile.
  WhoRun.prototype.write = function (btn, verb, write, done) {
    var self = this, at = this.picked;
    if (btn.disabled || this.writing || !pressTwice(this, btn, 'write', verb)) return;
    this.writing = true;
    this.wrote = { at: at, level: 'INFO', text: 'Writing…' };
    this.renderResults();
    // Held for the write and its read-back, so a sibling that reacts to saves knows this is a plugin's.
    var lease = C.lease(PLUGIN_ID, 'Face Identifier (' + verb + ')', LEASE_TTL_MS);
    Promise.resolve().then(write).then(function (r) { return { at: at, level: 'INFO', text: r.line, r: r }; },
      function (e) { return { at: at, level: 'ERROR', text: 'Not written: ' + ((e && e.message) || e) }; }).then(function (w) {
      lease.release();
      self.writing = false;
      if (self.closed) return;
      self.wrote = w;
      if (w.r) done(w.r);
      self.renderResults();
    });
  };
  WhoRun.prototype.addTo = function (btn, p) {
    var self = this, at = this.picked;
    this.write(btn, 'add', function () { return addPerformer(self.type, self.id, p); }, function () {
      self.take(at, p, 'added');
      if (self.ent && self.ent.performers.indexOf(String(p.id)) < 0) self.ent.performers.push(String(p.id));
      refreshPage();
    });
  };
  WhoRun.prototype.keepAs = function (btn, p, vec) {
    var self = this, at = this.picked, src = sourceText(this.type, this.id, this.cover ? null : this.seconds || 0, (this.faces[at] || {}).box);
    this.write(btn, 'save', function () { return saveSample(p.id, vec, src); }, function (r) {
      // Kept now, or found already kept: either way this face is theirs and is not offered again.
      self.take(at, p, 'kept');
      if (!r.changed || !self.lib) return;
      // What this dialog holds follows what was written: the field's text, and the new row a face is compared with.
      var cf = p.custom_fields || (p.custom_fields = {}), now = parseSamples(cf[FIELD]);
      cf[FIELD] = formatSamples((now.ok ? now.samples : []).concat([r.sample]), now.ok ? now.off : null);
      self.lib.rows.push({ id: String(p.id), vec: decodeVec(r.sample.e), kind: 'sample', src: r.sample.src, at: r.sample.at, e: r.sample.e });
      self.renderGallery();
    });
  };
  WhoRun.prototype.close = function () {
    if (this.closed) return;
    this.closed = true;
    stopLift(this);
    this.stopBuild = true;
    pressDisarm(this);
    if (this._dragMove) { document.removeEventListener('mousemove', this._dragMove); document.removeEventListener('mouseup', this._dragEnd); }
    unwireEscape(this);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (_active === this) _active = null;
    // The player goes on only where this dialog stopped it.
    if (this.resume && typeof this.resume.play === 'function') {
      try { var p = this.resume.play(); if (p && p.then) p.then(null, function () {}); } catch (e) { /* the user presses play */ }
    }
  };

  // ===== Auto-Build Gallery, offered once ================================================================================
  // The first press of Build Gallery with the setting off asks whether the gallery should build by itself from now on (the
  // user, 2026-12-04: "offered to be turned On (recommended) the very first [Build Gallery] press when it is off, with a dialog
  // saying where the setting lives ... After that first offer, the offer does not come back"). Either button, or Escape, is
  // the answer: written with `b9AutoBuildOffered` in one settings write, and the build pressed for starts. An answer Stash
  // would not keep is said, and asked once more at the next press. True where it opened: the build then waits for the answer.
  var _offer = null;
  function autoOffer(run) {
    var s = settings(), o = { closed: false };
    if (s.a9AutoBuildGallery || s.b9AutoBuildOffered || _offer) return false;
    _offer = o;
    o.backdrop = el('div', 'fid-backdrop');
    var modal = el('div', 'fid-modal fid-rebuild fid-offer'), head = el('div', 'fid-head'), foot = el('div', 'fid-foot');
    head.appendChild(el('div', 'fid-title', PLUGIN_SHORT_NAME + ' - Auto-Build Gallery'));
    head.appendChild(el('div', 'fid-note', 'Build Gallery reads the profile pictures the gallery holds no face of yet. With Auto-Build Gallery on, ' +
      'a Face ID dialog does that by itself as it opens, whenever pictures wait - recommended.'));
    head.appendChild(el('div', 'fid-note', 'The setting is on Settings → Plugins, under ' + PLUGIN_NAME + ', as Auto-Build Gallery: change it there at any time. This is asked once.'));
    modal.appendChild(head);
    var answer = function (on) {
      if (o.closed) return;
      o.closed = true;
      unwireEscape(o);
      if (o.backdrop.parentNode) o.backdrop.parentNode.removeChild(o.backdrop);
      _offer = null;
      var patch = { b9AutoBuildOffered: true };
      if (on) patch.a9AutoBuildGallery = true;
      C.writePluginSettings(PLUGIN_ID, patch, 'FIDAutoBuild').then(function () {
        var c = settingsRead.last();
        if (c) for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k];
        settingsRead.drop();
      }, function (e) {
        if (!run.closed) run.say('WARN', 'Your answer about Auto-Build Gallery could not be kept (' + ((e && e.message) || e) + '): it is asked again at the next press of Build Gallery.');
      });
      if (run.closed || run.building || run.buildBtn.disabled) return;
      run.buildGallery();
      run.renderGallery();
    };
    o.onBtn = button('Turn On (Recommended)', 'fid-offer-on');
    o.onBtn.className = o.onBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    o.onBtn.title = '# Turn Auto-Build Gallery on\nWrites the setting, and builds the gallery now. From then on a Face ID dialog builds it by itself as it opens, whenever pictures wait; Stop ends a build.';
    o.onBtn.addEventListener('click', function () { answer(true); });
    foot.appendChild(o.onBtn);
    o.closeBtn = button('Leave Off', 'fid-offer-off');
    o.closeBtn.title = '# Leave Auto-Build Gallery off\nBuilds the gallery now, as pressed, and each time only at a press of Build Gallery. Not asked again: the setting is with the plugin\'s others.';
    o.closeBtn.addEventListener('click', function () { answer(false); });
    foot.appendChild(o.closeBtn);
    modal.appendChild(foot);
    o.backdrop.appendChild(modal);
    document.body.appendChild(o.backdrop);
    wireEscape(o, 'fid');
    return true;
  }

  // More samples asked for at one press than a performer has room for: said, and asked (the user, 2026-12-05: "it should
  // say so in a dialog with an [Ok] or [Cancel]"). Its write button says what it keeps, as every button that writes does,
  // and keeps the best-scoring that fit - the hits are listed best first.
  function roomAsk(run, who, asked, fits, go) {
    var o = { closed: false, backdrop: el('div', 'fid-backdrop') }, modal = el('div', 'fid-modal fid-rebuild fid-room'), head = el('div', 'fid-head'), foot = el('div', 'fid-foot');
    head.appendChild(el('div', 'fid-title', PLUGIN_SHORT_NAME + ' - Add Face ID Sample'));
    head.appendChild(el('div', 'fid-note', plural(asked, 'hit') + ' listed here ' + (asked === 1 ? 'offers' : 'offer') + ' a sample of ' + who + ', and there is room for ' + fits + ': a performer keeps at most ' +
      SAMPLE_CAP + ' samples.'));
    head.appendChild(el('div', 'fid-note', fits ? 'Keep ' + fits + (fits === 1 ? ' Sample' : ' Samples') + ' keeps the ' + (fits === 1 ? 'best-scoring one' : fits + ' best-scoring') + ' now. The ' + (asked - fits === 1 ? 'other stays' : 'others stay') + ' ticked: Apply refuses ' +
      (asked - fits === 1 ? 'it' : 'them') + ' while there is no room.' : 'Nothing can be kept: take a sample off in Review Face ID Samples... first.'));
    modal.appendChild(head);
    var answer = function (ok) {
      if (o.closed) return;
      o.closed = true;
      unwireEscape(o);
      if (o.backdrop.parentNode) o.backdrop.parentNode.removeChild(o.backdrop);
      if (ok && !run.closed) go();
    };
    o.okBtn = button('Keep ' + fits + (fits === 1 ? ' Sample' : ' Samples'), 'fid-room-ok');
    o.okBtn.className = o.okBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    o.okBtn.disabled = !fits;
    o.okBtn.title = fits ? '# Keep ' + plural(fits, 'sample') + ' now\nWrites the ' + (fits === 1 ? 'best-scoring one' : fits + ' best-scoring') + ' as ' + (fits === 1 ? 'a sample' : 'samples') + ' of ' + who +
      ', each read again first. Undo History can take it back.' : 'There is no room for another sample of ' + who + '.';
    o.okBtn.addEventListener('click', function () { if (!o.okBtn.disabled) answer(true); });
    foot.appendChild(o.okBtn);
    o.closeBtn = button('Cancel', 'fid-room-cancel');
    o.closeBtn.title = 'Keep none of them, and go back to the list as it is.';
    o.closeBtn.addEventListener('click', function () { answer(false); });
    foot.appendChild(o.closeBtn);
    modal.appendChild(foot);
    o.backdrop.appendChild(modal);
    document.body.appendChild(o.backdrop);
    wireEscape(o, 'fid');
  }

  // ===== The task: the gallery discarded and built again ================================================================
  // The gallery is derived: each row is the face found in one performer's profile picture, kept in this browser. Rebuilding
  // discards the rows and finds every face again. Stash is only read; the confirmed samples it holds are not touched.
  function GalleryRun() {
    var self = this;
    this.lib = null;
    this.ready = false;
    this.building = false;
    this.stopBuild = false;
    this.clearing = false;
    this.notes = [];
    this.closed = false;
    injectStyle();
    this.backdrop = el('div', 'fid-backdrop');
    this.modal = el('div', 'fid-modal fid-rebuild');
    var head = el('div', 'fid-head');
    head.appendChild(el('div', 'fid-title', PLUGIN_SHORT_NAME + ' - Rebuild Gallery'));
    head.appendChild(el('div', 'fid-note', 'The gallery is the face found in each performer\'s profile picture, kept in this browser so Face ID need not find it again. ' +
      'Rebuilding discards those faces and finds every one again. Confirmed samples are not touched' + (lookWrites() ? '.' + lookWrites() : ', and nothing is written to your library.')));
    this.notesEl = el('div', 'fid-notes');
    head.appendChild(this.notesEl);
    this.modal.appendChild(head);
    var body = el('div', 'fid-planbody');
    body.appendChild(galleryControls(this));
    this.modal.appendChild(body);
    var foot = el('div', 'fid-foot');
    // A discard: asked twice under Core's "Ask Twice: Destructive Buttons", which is on unless the user turned it off.
    this.rebuildBtn = button('Rebuild Gallery' + pressDots('danger'), 'fid-rebuild-go');
    this.rebuildBtn.className = this.rebuildBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.rebuildBtn.addEventListener('click', function () {
      if (!self.rebuildBtn.disabled && pressTwice(self, self.rebuildBtn, 'danger', 'discard and rebuild')) self.rebuild();
    });
    foot.appendChild(this.rebuildBtn);
    this.closeBtn = button('Close', 'fid-close');
    this.closeBtn.title = 'Close this dialog. A build stops, and Face ID or this task picks it up where it stopped.';
    this.closeBtn.addEventListener('click', function () { self.close(); });
    // The browser's own copy of the model files, taken from a picked zip: forgotten here, the server's files never touched.
    this.kept = null;
    this.forgetBtn = button('Forget Kept Models' + pressDots('danger'), 'fid-forget-models');
    this.forgetBtn.className = this.forgetBtn.className.replace('btn-secondary', 'btn-danger');
    this.forgetBtn.addEventListener('click', function () {
      if (!self.forgetBtn.disabled && pressTwice(self, self.forgetBtn, 'danger', 'forget the kept models')) self.forgetModels();
    });
    foot.appendChild(this.forgetBtn);
    // Close stands alone at the right edge (the user, 2026-12-05: "move the [Close] button away from the middle of 2 dangerous operations").
    foot.appendChild(el('span', 'fid-spacer'));
    foot.appendChild(this.closeBtn);
    modelsKept().then(null, function (e) { self.keptFailed(e); return 0; }).then(function (n) { if (!self.closed) { self.kept = n; self.renderGallery(); } });
    this.modal.appendChild(foot);
    this.backdrop.appendChild(this.modal);
    document.body.appendChild(this.backdrop);
    wireEscape(this, 'fid');
    _gallery = this;
    this.render();
    startReads(this, null);
  }
  GalleryRun.prototype.say = WhoRun.prototype.say;
  // The count of model files kept in this browser, unread: said once, and counted as none (the fault sweep, 2026-12-09).
  GalleryRun.prototype.keptFailed = function (e) {
    if (this.closed || this.keptSaid) return;
    this.keptSaid = true;
    this.say('WARN', 'The model files kept in this browser could not be counted (' + ((e && e.message) || e) + '), so they read as none here.');
  };
  GalleryRun.prototype.renderNotes = WhoRun.prototype.renderNotes;
  GalleryRun.prototype.buildGallery = WhoRun.prototype.buildGallery;
  GalleryRun.prototype.renderResults = function () {};
  GalleryRun.prototype.renderGallery = function () {
    WhoRun.prototype.renderGallery.call(this);
    var b = this.rebuildBtn, lib = this.lib;
    var why = this.clearing ? 'The gallery is being discarded.' : this.building ? 'Stop the build first.' : farOn() ? 'The gallery is being built in another tab of this browser.' : !lib ? (this.libFailed ? 'The performers could not be read: close and try again.' : 'The performers are still being read.')
      : !this.ready ? 'The face models are not loaded.' : '';
    b.disabled = !!why;
    b.title = why || '# Rebuild the gallery\nDiscards the ' + plural(lib.withImage - lib.pending.length, 'performer image') + ' this browser has built and finds the face in all ' +
      lib.withImage + ' again. Needed only when the gallery looks wrong: a changed image is rebuilt by itself.\n\nConfirmed samples stay. Your Stash library is not changed: this works on what the browser keeps.';
    var f = this.forgetBtn, off = this.building ? 'Stop the build first.' : this.kept == null ? 'Looking for model files kept in this browser.' : !this.kept ? 'This browser keeps no model files.' : '';
    f.disabled = !!off;
    f.title = off || '# Forget the kept models\nRemoves the ' + plural(this.kept, 'model file') + ' this browser keeps, about 190 MB, taken from the zip you picked. ' +
      'The models already loaded are let go with them, so the zip is asked for again at once, unless the files are in the plugin\'s folder on the server: those are never touched.\n\nThe gallery and the samples stay. Your Stash library is not changed: this works on what the browser keeps.';
  };
  GalleryRun.prototype.render = function () { this.renderNotes(); this.renderGallery(); };
  GalleryRun.prototype.forgetModels = function () {
    var self = this;
    this.kept = null;
    this.renderGallery();
    modelsForget().then(function () { return eng().unload(); }).then(function () {
      if (self.closed) return;
      self.kept = 0;
      self.ready = false;
      self.say('INFO', 'The model files kept in this browser are forgotten, and the models loaded from them let go.');
      self.renderGallery();
      self.reload();
    }, function (e) {
      if (self.closed) return;
      self.say('ERROR', 'The kept model files could not be forgotten: ' + ((e && e.message) || e));
      modelsKept().then(null, function (err) { self.keptFailed(err); return 0; }).then(function (n) { if (!self.closed) { self.kept = n; self.renderGallery(); } });
    });
  };
  GalleryRun.prototype.rebuild = function () {
    var self = this;
    this.clearing = true;
    this.lib = null;
    this.libFailed = false;
    this.renderGallery();
    // A browser that keeps nothing has nothing to discard: the build is then the whole of it. A discard that failed is said -
    // the faces kept stand as they were, and only what waits is built (the fault sweep, 2026-12-04: said nowhere before).
    galleryClear().then(null, function (e) {
      if (!self.closed) self.say('WARN', 'The faces this browser keeps could not be discarded (' + ((e && e.message) || e) + '): they stand as they were, and only the pictures that wait are read.');
    }).then(function () { tell({ t: 'clear' }); return loadLibrary(); }).then(function (lib) {
      self.clearing = false;
      if (self.closed) return;
      self.lib = lib;
      self.render();
      self.buildGallery();
      self.renderGallery();
    }, function (e) {
      self.clearing = false;
      if (self.closed) return;
      self.libFailed = true;
      self.say('ERROR', 'The gallery was discarded, but the performers could not be read again (' + ((e && e.message) || e) + '). Close and try again.');
      self.renderGallery();
    });
  };
  GalleryRun.prototype.close = function () {
    if (this.closed) return;
    this.closed = true;
    stopLift(this);
    this.stopBuild = true;
    pressDisarm(this);
    unwireEscape(this);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (_gallery === this) _gallery = null;
  };
  // ===== The task: every performer's confirmed faces, reviewed ==========================================================
  // It reads the performers and the gallery, scores each face against its performer's other faces and against everyone
  // else's, and draws a page of performers with their pictures, one picture at a time. It writes only what is ticked, at
  // Apply (the user, 2026-12-02: "review quickly any mistakes, and possibly outlier").
  function readPaths(type, id) {
    return gqlRequest('query FIDPaths($id: ID!) { ' + (type === 'scene' ? 'findScene(id: $id) { paths { stream screenshot } }' : 'findImage(id: $id) { paths { image } }') + ' }',
      { id: String(id) }).then(function (d) { var e = d && d[ENTITIES[type].one]; return e ? e.paths || {} : null; });
  }
  // The face a row stands for, as a small picture: a canvas, or a rejection saying why there is none. A row whose place in
  // its picture is not known gives the whole picture (`_whole`).
  function rowPicture(p, row) {
    var src = row.kind === 'sample' ? parseSource(row.src) : null;
    var box = src ? (src.box ? [src.box[0], src.box[1], src.box[0] + src.box[2], src.box[1] + src.box[3]] : null) : row.box;
    var frame = row.kind !== 'sample' ? frm().ofUrl(imageStamp(p.image_path), row.n)
      : !src ? Promise.reject(new Error('where it came from is not recorded'))
        : readPaths(src.type, src.id).then(function (paths) {
          if (!paths) throw new Error('that ' + ENTITIES[src.type].label.toLowerCase() + ' is gone');
          if (src.type === 'image') return frm().ofUrl(imageStamp(paths.image), src.n);
          return src.seconds === null ? frm().ofUrl(imageStamp(paths.screenshot)) : frm().ofScene(imageStamp(paths.stream), src.seconds);
        });
    return frame.then(function (f) {
      var c = frm().crop(f, box || [0, 0, f.width, f.height]);
      if (!c) throw new Error('the face is outside the picture');
      c._whole = !box;
      c._near = !!f.near;
      return c;
    });
  }
  // Every performer under review, one entry each (the user, 2026-12-03: "Every performers listed in one list"), with the faces
  // kept of them scored: `own`, the most alike of the same performer's other faces (null where it is alone); `other`, the most
  // alike face of anybody else. A flag marks a suspect sample and sorts, nothing more: "closer" to somebody else than to its
  // own, or "unlike" its own (under WEAK_UNDER).
  //   picture   'face' used | 'none' no profile picture | 'noface' | 'unread' | 'off' the face in it is set aside
  //   out       { tag, field } for a performer left out, who has no face here
  // shortcut: only a performer with two faces or more is compared with everybody - about a second for a few hundred samples,
  // and again every page of a build in the review; in slices once a library keeps thousands.
  function reviewPeople(lib) {
    var by = {}, pending = {}, noFace = {}, people = [];
    lib.rows.forEach(function (r) { (by[r.id] = by[r.id] || []).push(r); });
    lib.pending.forEach(function (p) { pending[String(p.id)] = true; });
    lib.noFaceIds.forEach(function (id) { noFace[id] = true; });
    lib.performers.forEach(function (p) {
      // The profile picture's face first, then the samples as kept: a build puts a picture read after them last in `lib.rows`.
      var id = String(p.id), rows = (by[id] || []).slice().sort(function (a, b) { return (a.kind === 'image' ? 0 : 1) - (b.kind === 'image' ? 0 : 1); });
      var off = lib.off[id] || null, many = rows.length > 1, low = null;
      var items = rows.map(function (r) {
        var own = null, other = null, i, o, sc;
        for (i = 0; many && i < lib.rows.length; i++) {
          o = lib.rows[i];
          if (o === r) continue;
          sc = dot(r.vec, o.vec);
          if (o.id === id) { if (own === null || sc > own) own = sc; }
          else if (!other || sc > other.score) other = { id: o.id, score: sc };
        }
        if (own !== null && (low === null || own < low)) low = own;
        return { row: r, own: own, other: other,
          flag: own !== null && other && other.score > own && other.score >= WEAK_UNDER ? 'closer' : own !== null && own < WEAK_UNDER ? 'unlike' : '' };
      });
      var imaged = items.some(function (x) { return x.row.kind === 'image'; }), parsed = parseSamples((p.custom_fields || {})[FIELD]);
      people.push({ p: p, id: id, items: items, refuse: !parsed.ok ? 'The "' + FIELD + '" field of this performer cannot be read (' + parsed.why + '), so nothing can be written to it.'
        : parsed.model !== MODEL_ID ? 'The "' + FIELD + '" field of this performer holds samples of another model ("' + parsed.model + '"), so nothing can be written to it.' : '', off: off, offRow: lib.offRows[id] || null, out: null, low: low,
        picture: imaged ? 'face' : lib.offRows[id] ? 'off' : !hasOwnImage(p.image_path) ? 'none' : pending[id] ? 'unread' : noFace[id] ? 'noface' : 'unread',
        samples: items.filter(function (x) { return x.row.kind === 'sample'; }).length, flags: items.filter(function (x) { return x.flag; }).length });
    });
    lib.out.forEach(function (o) {
      var parsed = parseSamples((o.p.custom_fields || {})[FIELD]);
      people.push({ p: o.p, id: String(o.p.id), items: [], off: null, offRow: null, out: o, low: null, picture: 'out', samples: parsed.ok ? parsed.samples.length : 0, flags: 0 });
    });
    return people;
  }
  // What the filters keep. The name box takes a part of a name or an alias, or `[id]` for one performer; the state boxes add
  // up - ticked, a performer in any of them is listed; the score range keeps a performer with a scored face inside it.
  // `mode` 'out' turns each filter round (the user, 2026-12-08: "the option to fiter out instead of Filter In Only ... a toggle
  // next to filter with 'In' and 'Out'"; 2026-12-10, of Out leaving out only who every filter matched at once: "I was expecting
  // that all filters would be cover by in and out in opposite fashions"): In lists who every filter set matches, Out leaves out
  // who any filter set matches. With no filter set, everybody is listed either way.
  function reviewDefaults() { return { mode: 'in', name: '', genders: {}, doubt: false, off: false, out: false, noface: false, ranged: false, from: 0, to: 100, sort: 'doubt', remember: false }; }
  function reviewFilter(people, f) {
    var name = String(f.name || '').trim().toLowerCase(), one = /^\[(\d+)\]$/.exec(name), genders = Object.keys(f.genders || {}).filter(function (g) { return f.genders[g]; });
    var states = f.doubt || f.off || f.out || f.noface, ranged = !!f.ranged && (f.from > 0 || f.to < 100);
    return people.filter(function (x) {
      if (f.only != null) return String(x.id) === String(f.only);   // opened from a performer's page: that performer alone, whatever the box shows
      var hits = [];   // one answer for each filter that is set
      if (one) hits.push(x.id === one[1]);
      else if (name) hits.push([x.p.name, x.p.disambiguation].concat(x.p.alias_list || []).some(function (n) { return String(n || '').toLowerCase().indexOf(name) >= 0; }));
      if (genders.length) hits.push(genders.indexOf(x.p.gender || '') >= 0);
      if (states) hits.push(!!((f.doubt && x.flags) || (f.off && x.off) || (f.out && x.out) || (f.noface && x.picture === 'noface')));
      if (ranged) hits.push(x.items.some(function (it) { return it.own !== null && it.own * 100 >= f.from && it.own * 100 <= f.to; }));
      return f.mode === 'out' ? hits.indexOf(true) === -1 : hits.indexOf(false) === -1;
    });
  }
  // "Suspect", not "doubtful" (the user, 2026-12-08: "It sounds more like a face with a doubtfull expression"; "'Suspect' is much better").
  // The keys are kept: a browser may hold one as its remembered sort.
  var REVIEW_SORTS = [['doubt', 'By Most Suspect Face ID Samples'], ['fewest', 'By Fewest Face ID Samples'], ['most', 'By Most Face ID Samples'], ['low', 'By Lowest Face ID Sample Score'], ['name', 'By Name Alphabetically']];
  function reviewSort(list, how) {
    var key = how === 'fewest' ? function (x) { return x.items.length; } : how === 'most' ? function (x) { return -x.items.length; }
      : how === 'low' ? function (x) { return x.low === null ? 2 : x.low; } : how === 'name' ? function () { return 0; } : function (x) { return -x.flags; };
    return list.slice().sort(function (a, b) { return (key(a) - key(b)) || performerName(a.p).localeCompare(performerName(b.p)) || (Number(a.id) - Number(b.id)); });
  }
  // The filters and the sort kept in this browser while Remember Choices is ticked, and only then.
  var REVIEW_KEY = '__GTTx__.fidReview';
  function reviewKept() {
    try { var v = JSON.parse(window.localStorage.getItem(REVIEW_KEY) || 'null'); return v && typeof v === 'object' && v.remember ? v : null; } catch (e) { return null; }
  }
  function reviewKeep(f) {
    try { if (f && f.remember) window.localStorage.setItem(REVIEW_KEY, JSON.stringify(f)); else window.localStorage.removeItem(REVIEW_KEY); return true; } catch (e) { return false; }
  }
  // Core's busy cursor after `anchor` while `on` (the user, 2026-12-03: "There is no progress indicator, spinning cursor during
  // reading what to scan phase"): one a dialog, taken off as the work ends.
  function busyMark(run, on, anchor) {
    if (on && !run.spinEl && anchor.parentNode) { run.spinEl = C.busyCursor('span', 'fid-spin'); anchor.parentNode.insertBefore(run.spinEl, anchor.nextSibling); }
    if (!on && run.spinEl) { if (run.spinEl.parentNode) run.spinEl.parentNode.removeChild(run.spinEl); run.spinEl = null; }
  }
  // `size`: how many a press adds - LIST for a dialog's own list, PAGE (as left out) for a list inside a line of it.
  function moreButton(box, total, shown, more, size, inner) {
    if (total <= shown) return;
    var step = Math.min(size || PAGE, total - shown), b = button('Show ' + step + ' More', 'fid-showmore');
    b.title = 'List the next ' + step + ' of the ' + (total - shown) + ' not shown yet: ' + shown + ' of ' + total + ' are shown. The list stays where it is.' +
      (size && !inner ? ' Scrolled into sight, it is pressed for you.' : '');
    b.addEventListener('click', more);
    box.appendChild(b);
    if (size && !inner) growWatch(b, more);
  }
  // A dialog's own list grows by itself as its end comes into sight (the user, 2026-12-05: "Lists: auto-grow, yes"): the
  // button stays for a press, and where a browser has no observer it is the only way. One list is watched at a time - the
  // last drawn, as one dialog is open at a time; a list inside a line is never watched, or a group would have no end.
  var _grow = null;
  function growWatch(b, more) {
    if (_grow) _grow.disconnect();
    _grow = null;
    if (typeof window.IntersectionObserver !== 'function') return;
    var seen = _grow = new window.IntersectionObserver(function (es) {
      if (seen !== _grow || !es.some(function (e) { return e.isIntersecting; })) return;
      seen.disconnect();
      _grow = null;
      more();
    });
    seen.observe(b);
  }
  // Core's mark for a performer linked to a stash-box, or null with none.
  // COMPAT: a Core with no `boxMark`, where no performer gets the mark (since GTTxCore 6.67.0); remove when the Core floor is 6.67.0.
  function boxMark(p) { return C.boxMark && p ? C.boxMark(p.stash_ids) : null; }
  function performerLink(p) {
    var a = el('a', 'fid-rev-name'), sb = boxMark(p);
    a.appendChild(el('span', 'fid-rev-who', performerName(p)));
    a.appendChild(document.createTextNode(idTag(p.id, performerName(p))));
    a.href = '/performers/' + p.id;
    if (linkTarget()) a.target = linkTarget();
    entityTip(a, 'performers', p.id);
    if (!sb) return a;
    var both = el('span', 'fid-rev-linked');
    both.appendChild(a);
    both.appendChild(sb);
    return both;
  }
  // The face set aside, in words. `now`: 'same' where their profile picture shows it, 'other' where it shows another face now
  // (a new picture), '' where that is not known.
  function offWords(off, now) {
    if (off.all) return 'Never used, whatever it shows' + (off.at ? ', since ' + off.at : '');
    return now === 'same' ? 'Not used' + (off.at ? ', set aside ' + off.at : '')
      : 'A face set aside' + (off.at ? ' ' + off.at : '') + (now === 'other' ? ': the picture shows another face now' : '');
  }
  // What a tick stages, by kind: its words on the line, what it does, and the write. No plan dialog stands between a tick and
  // its write - the ticked lines are the plan, and Apply asks twice (the user, 2026-12-03: "No need for a dialog, the tooltip
  // of the button should say it clearly"; "so the dialog becomes also a staging of actions, like many others").
  var REVIEW_ACTS = {
    out: { label: 'Leave Performer Out', tip: function () { return 'Leave this performer out of ' + PLUGIN_NAME + ': sets the "' + excludeField() + '" custom field on them to "True".\n\n' +
      'Their profile picture is not read, their samples are not compared, and Face ID never names them. Their picture and samples are not touched.'; },
      write: function (j, pass) { return setExcluded(j.p.id, true, pass); } },
    back: { label: 'Take Performer Back', tip: function () { return 'Take the "' + excludeField() + '" custom field off this performer: ' + PLUGIN_NAME + ' compares faces with them again.'; },
      write: function (j, pass) { return setExcluded(j.p.id, false, pass); } },
    aside: { label: 'Do Not Use', tip: function () { return 'Set the face found in this performer\'s profile picture aside as not theirs: Face ID stops comparing faces with it.\n\n' +
      'It is recorded by its ' + DIM + ' numbers in the "' + FIELD + '" custom field, so another picture of theirs is used as any other. Their picture is not touched.'; },
      write: function (j, pass) { return setAside(j.p.id, j.vec, pass); } },
    never: { label: 'Do Not Use', tip: function () { return 'Never use this performer\'s profile picture, whatever it shows: it is not read again, and neither is another picture given to them later, ' +
      'until Use Again.\n\nFace ID then finds them by their samples alone. It is recorded in the "' + FIELD + '" custom field. Their picture is not touched.'; },
      write: function (j, pass) { return setAside(j.p.id, true, pass); } },
    again: { label: 'Use Again', tip: function () { return 'Let Face ID read this performer\'s profile picture and compare faces with its face again.'; },
      write: function (j, pass) { return setAside(j.p.id, null, pass); } },
    remove: { label: 'Remove', tip: function () { return 'Take this sample off the performer. The "' + FIELD + '" custom field goes with its last one.'; },
      write: function (j, pass) { return removeSample(j.p.id, j.e, pass); } }
  };
  // `only`: a performer's id, for the dialog opened from their page - listed alone, and the kept choices neither read nor written.
  function ReviewRun(only) {
    var self = this;
    this.lib = null;
    this.people = [];
    this.solo = only != null;
    this.f = this.solo ? reviewDefaults() : Object.assign(reviewDefaults(), reviewKept() || {});
    if (this.solo) this.f.only = String(only);
    this.ticks = {};          // key -> { key, kind, p, e, vec, label }: what Apply writes
    this.shown = LIST;
    this.marks = null;        // performer id -> their exceptions, confirmations and scan hits; null until read
    this.marksFailed = '';
    this.marksOpen = {};      // 'id|kind' -> opened, for this opening alone
    this.marksShown = {};
    this.queue = [];          // pictures waiting, read a few at once
    this.loading = 0;
    this.ready = true;        // the models load when Build Gallery is pressed here, not at the open
    this.building = false;
    this.applying = false;
    this.wrote = false;
    this.notes = [];
    this.closed = false;
    injectStyle();
    this.backdrop = el('div', 'fid-backdrop');
    this.modal = el('div', 'fid-modal fid-review');
    var head = el('div', 'fid-head'), title = el('div', 'fid-title', PLUGIN_SHORT_NAME + ' - Review Face ID Samples');
    var note = el('div', 'fid-note', 'Every performer, with the faces Face ID compares a face with: the face found in their profile picture, and each sample you kept. ' +
      'Tick what to change on a line - nothing is ticked for you - and press Apply: your Stash library is not changed before that.');
    head.appendChild(title);
    head.appendChild(note);
    // Folded away under the title, and kept so in this browser (Core's `foldDesc`; the user, 2026-12-03: "collapsible (persisted)").
    C.foldDesc(title, [note], 'fid review');
    this.notesEl = el('div', 'fid-notes');
    head.appendChild(this.notesEl);
    this.modal.appendChild(head);
    var body = el('div', 'fid-planbody fid-review-body'), top = el('div', 'fid-review-top');
    // Always in sight: the gallery's line with Build Gallery, the filters, the tally (the user, 2026-12-03: "always visible").
    top.appendChild(galleryControls(this));
    top.appendChild(this.filters());
    this.tallyEl = el(this.sortRow ? 'span' : 'div', 'fid-review-tally', 'Reading the performers…');
    if (this.sortRow) { this.sortRow.appendChild(this.tallyEl); top.appendChild(this.sortRow); } else top.appendChild(this.tallyEl);
    this.modal.appendChild(top);
    this.listEl = el('div', 'fid-review-list');
    body.appendChild(this.listEl);
    this.modal.appendChild(body);
    var foot = el('div', 'fid-foot');
    this.applyBtn = button('Apply' + pressDots('write'), 'fid-apply');
    this.applyBtn.className = this.applyBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.applyBtn.addEventListener('click', function () { if (!self.applyBtn.disabled && pressTwice(self, self.applyBtn, 'write', 'apply')) self.apply(); });
    foot.appendChild(this.applyBtn);
    this.rescanBtn = button('Rescan', 'fid-rescan');
    this.rescanBtn.className = this.rescanBtn.className.replace('btn-secondary', 'btn-primary');
    this.rescanBtn.addEventListener('click', function () { if (!self.rescanBtn.disabled) self.reread(); });
    foot.appendChild(this.rescanBtn);
    this.closeBtn = button('Close', 'fid-close');
    this.closeBtn.addEventListener('click', function () { if (self.applying) { self.stopAsked = true; self.sync(); } else self.close(); });
    foot.appendChild(this.closeBtn);
    this.statusEl = el('span', 'fid-progress', '');
    foot.appendChild(this.statusEl);
    this.modal.appendChild(foot);
    this.backdrop.appendChild(this.modal);
    document.body.appendChild(this.backdrop);
    wireEscape(this, 'fid');
    _review = this;
    // The tab's return reads again by itself (`recount`); these two are for a write in a window standing beside this one.
    this.onShow = function () { if (!document.hidden) self.staleCheck(); };
    window.addEventListener('focus', this.onShow);
    this.modal.addEventListener('mouseenter', this.onShow);
    this.sync();
    this.read();
    this.readMarks(only);
  }
  ReviewRun.prototype.say = WhoRun.prototype.say;
  ReviewRun.prototype.renderNotes = WhoRun.prototype.renderNotes;
  // The filters, the sort and Remember Choices: each changes the list alone, never Stash.
  ReviewRun.prototype.filters = function () {
    var self = this, f = this.f, bar = el('div', 'fid-review-filters'), into = bar;
    var changed = function () { fromTop(self); self.keep(); if (self.pairSync) self.pairSync(); self.render(); };
    // Named for what they are (the user, 2026-12-08: "all Filters. So let's make this clear").
    if (!this.solo) {
      bar.appendChild(el('span', 'fid-rev-flabel', 'Filters:'));
      var modeLab = el('label', 'fid-rev-filter'), mode = el('select', 'input-control form-control fid-rev-mode');
      [['in', 'In'], ['out', 'Out']].forEach(function (m) { var o = el('option', '', m[1]); o.value = m[0]; mode.appendChild(o); });
      mode.value = f.mode === 'out' ? 'out' : 'in';
      modeLab.title = '# Filter In or Out\nIn :: lists the performers that every filter set on this line matches\n' +
        'Out :: each filter set takes out the performers it matches - one that any of them matches is left out\n---\nWith no filter set, both list everybody. ' +
        'Each filter\'s own tooltip is worded for In. The order is not a filter.';
      mode.addEventListener('change', function () { f.mode = mode.value; changed(); });
      modeLab.appendChild(mode);
      // COMPAT: a Core with no `filterChoice`, where the choice stays a dropdown (since GTTxCore 6.83.0); remove when the Core floor is 6.83.0.
      if (C.filterChoice) C.filterChoice(mode);
      bar.appendChild(modeLab);
    }
    var ticks = [], gticks = {};   // the filters of the line, for All On and All Off
    var check = function (cls, label, tip, get, set) {
      var lab = el('label', 'fid-rev-filter ' + cls), b = el('input');
      b.type = 'checkbox';
      b.checked = !!get();
      if (cls !== 'fid-rev-remember') ticks.push([b, set]);
      lab.title = tip;
      b.addEventListener('change', function () { set(!!b.checked); changed(); });
      lab.appendChild(b);
      lab.appendChild(el('span', '', ' ' + label));
      into.appendChild(lab);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (cls !== 'fid-rev-remember' && C.filterTick) C.filterTick(lab, b);
      return b;
    };
    var scoreBoxes = [];
    var num = function (cls, label, tip, key) {
      var lab = el('label', 'fid-rev-filter' + (f.ranged ? '' : ' fid-rev-off')), b = el('input', 'text-input form-control fid-pct ' + cls);
      b.type = 'number';
      b.min = '0';
      b.max = '100';
      b.step = '1';
      b.value = String(f[key]);
      b.placeholder = key === 'from' ? 'Min' : 'Max';
      b.disabled = !f.ranged;
      scoreBoxes.push(b);
      lab.title = tip;
      b.addEventListener('input', function () {
        var v = Number(b.value);
        if (b.value === '' || !isFinite(v) || v < 0 || v > 100) return;   // a number half typed changes nothing
        f[key] = v;
        changed();
      });
      if (label) lab.appendChild(el('span', '', label + ' '));
      lab.appendChild(b);
      bar.appendChild(lab);
    };
    var nameLab = el('label', 'fid-rev-filter'), nameBox = el('input', 'text-input form-control fid-rev-namebox');
    nameBox.type = 'text';
    nameBox.value = f.name;
    nameBox.placeholder = 'Name or alias';
    nameLab.title = '# Name or alias\nLists the performers whose name, disambiguation or an alias contains what you type, in any case; empty lists everybody.\n\n' +
      'An id between square brackets, as [12], lists that performer alone.';
    nameBox.addEventListener('input', function () { delete f.only; f.name = nameBox.value; changed(); });
    nameLab.appendChild(nameBox);
    bar.appendChild(nameLab);
    this.nameBox = nameBox;
    // Opened from a performer's page: their name alone, on the whole line - no other filter, no sort, no tally (the user, 2026-12-08:
    // "use the name+disambiguation instead", "Remove the other filters, so the name filter can take the entire line").
    if (this.solo) { bar.className += ' fid-review-solo'; this.sortRow = null; return bar; }
    // All On and All Off: built here, placed last on the line below.
    var pairBox = el('span', 'fid-rev-pair');
    // A tick a gender the library holds, drawn once it is read; none ticked lists every gender. One box after the other ticks, so
    // they go to the next line together where the line has no room (the user, 2026-12-10: "move them to the last positions in the
    // ticks, so that they appaer all on same line 2 if possible, instead of straddling 2 lines").
    this.genderEl = el('span', 'fid-rev-genders');
    this.genderTick = function (g, n) {
      var lab = el('label', 'fid-rev-filter fid-rev-gender'), b = el('input');
      b.type = 'checkbox';
      b.checked = !!f.genders[g];
      b.disabled = !n && !f.genders[g];   // one ticked before its last performer left can still be unticked
      gticks[g] = b;
      lab.title = b.disabled ? 'No performer in the library has this gender, so there is nothing to list by it.'
        : 'On, performers whose gender is ' + (GENDERS[g] || 'not set') + ' are listed. With no gender on, every gender is.\n\nIn brackets, how many performers of the library have it.';
      b.addEventListener('change', function () { if (b.checked) f.genders[g] = true; else delete f.genders[g]; changed(); });
      lab.appendChild(b);
      lab.appendChild(el('span', '', ' ' + (GENDERS[g] || 'No Gender') + ' (' + n + ')'));
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(lab, b);
      return lab;
    };
    var any = ' With several of these four on, a performer in any of them is listed; with none, everybody is.';
    check('fid-rev-f-doubt', 'Suspect Face ID Sample', '# Suspect Face ID Sample\nOn, lists the performers with a Face ID sample marked suspect:\n' +
      '- closer to another performer\'s sample than to this performer\'s other samples, or\n- under ' + percent(WEAK_UNDER) + ' alike to this performer\'s other samples.\n\n' +
      'It is a comparison of numbers, not a verdict.\n\n' + any.trim(),
      function () { return f.doubt; }, function (v) { f.doubt = v; });
    check('fid-rev-f-off', 'Profile Picture Not Used', '# Profile Picture Not Used\nOn, lists the performers whose profile picture, or the face found in it, is set aside with Do Not Use.' + any,
      function () { return f.off; }, function (v) { f.off = v; });
    check('fid-rev-f-out', 'Performer Left Out', '# Performer Left Out\nOn, lists the performers left out of ' + PLUGIN_NAME + ' entirely, by the exclusion tag or field.' + any,
      function () { return f.out; }, function (v) { f.out = v; });
    check('fid-rev-f-noface', 'No Face Found', '# No Face Found\nOn, lists the performers in whose profile picture no face was found: they are found by their samples alone.' + any,
      function () { return f.noface; }, function (v) { f.noface = v; });
    var range = 'A Face ID sample\'s score is how alike it is to the most alike of the same performer\'s other samples; a performer with one sample has none.\n\n' +
      '0 to 100 lists everybody; narrowed, a performer is listed when a sample of theirs, the profile picture\'s included, scores inside the range.';
    // The range counts only while its tick is set (the user, 2026-12-09: "the Score From X to Y is getting in the way. Maybe it could have
    // a enable/disable tick"); the two numbers are kept either way.
    // One piece of the line, never broken after Score (the user, 2026-12-10: "Keep it all on same line. The number boxes can be smaller"),
    // as "Score: [Min] To [Max]" after the genders (the user, 2026-12-10: "to save width and move it at the end of the genders").
    var lineBar = bar, rangeEl = el('span', 'fid-rev-range');
    bar = into = rangeEl;
    check('fid-rev-f-ranged', 'Score:', '# Score\nOn, the range beside it is a filter. Off, its two numbers are kept and filter nothing: their boxes are off and grayed.\n\n' + range,
      function () { return f.ranged; }, function (v) { f.ranged = v; scoreBoxes.forEach(function (b) { b.disabled = !v; b.parentNode.className = 'fid-rev-filter' + (v ? '' : ' fid-rev-off'); }); });
    num('fid-rev-from', '', '# The lowest score to list\nSet while **Score** is on.\n\n' + range, 'from');
    num('fid-rev-to', 'To', '# The highest score to list\nSet while **Score** is on.\n\n' + range, 'to');
    bar = into = lineBar;
    // All On and All Off, a filter's pair named apart from a list's selection pair, for the filter ticks of this line (the user, 2026-12-09: "Need [Select All] and [Unselect All] for
    // filters except the change ticks"): the genders a performer has, the four lists and Score - never the name, In or Out, the order.
    bar.appendChild(this.genderEl);
    bar.appendChild(rangeEl);
    // The pair closes the line, side by side at its right end, as in the other dialogs (the user, 2026-12-11: "on same line, bigger buttons, at the right side of line").
    bar.appendChild(pairBox);
    var pair = [['All On', true, 'fid-rev-all-on'], ['All Off', false, 'fid-rev-all-off']].map(function (p) {
      var btn = button(p[0], 'fid-rev-all ' + p[2]);
      btn.addEventListener('click', function () {
        ticks.forEach(function (t) { t[0].checked = p[1]; t[1](p[1]); });
        Object.keys(gticks).forEach(function (g) { var b = gticks[g]; if (b.disabled) return; b.checked = p[1]; if (p[1]) f.genders[g] = true; else delete f.genders[g]; });
        changed();
      });
      pairBox.appendChild(btn);
      return [btn, p[1]];
    });
    this.pairSync = function () {
      var all = ticks.map(function (t) { return t[0]; }).concat(Object.keys(gticks).map(function (g) { return gticks[g]; }).filter(function (b) { return !b.disabled; }));
      pair.forEach(function (p) {
        var same = all.every(function (b) { return !!b.checked === p[1]; });
        p[0].disabled = same;
        p[0].title = '# Turn ' + (p[1] ? 'on' : 'off') + ' every filter on this line\nThe genders a performer has, Suspect Face ID Sample, Profile Picture Not Used, Performer Left Out, No Face Found and Score.' +
          (p[1] ? '' : ' With none on, everybody is listed.') + '\n\nThe name box, In or Out and the order stay as they are. Nothing is written.' +
          (same ? '\n---\nEvery one is ' + (p[1] ? 'on' : 'off') + ' already.' : '');
      });
    };
    this.pairSync();
    var sortLab = el('label', 'fid-rev-filter'), sort = el('select', 'input-control form-control fid-rev-sort');
    REVIEW_SORTS.forEach(function (s) { var o = el('option', '', s[1]); o.value = s[0]; sort.appendChild(o); });
    sort.value = f.sort;
    sortLab.title = '# The order of the list\nBy Most Suspect Face ID Samples :: the performers with the most suspect samples first\n' +
      'By Fewest Face ID Samples :: by how many samples are kept of them, the profile picture\'s counted, fewest first\nBy Most Face ID Samples :: the same, most first\n' +
      'By Lowest Face ID Sample Score :: by their weakest sample; a performer with no score - one sample, nothing else to compare with - comes last\n' +
      'By Name Alphabetically :: by name alone\n---\nPerformers that tie are in name order.';
    sort.addEventListener('change', function () { f.sort = sort.value; changed(); });
    sortLab.appendChild(el('span', '', 'Sort '));
    sortLab.appendChild(sort);
    // The sort, Remember Choices and the tally on one line of their own, under the filters (the user, 2026-12-08).
    into = this.sortRow = el('div', 'fid-review-filters fid-review-sortrow');
    into.appendChild(sortLab);
    if (!this.solo) {
      check('fid-rev-remember', 'Remember Choices', '# Remember Choices\nTick to keep these filters and the order for the next time this dialog opens, in this browser.\n---\n' +
        'Unticked, it opens listing everybody. Nothing here is kept in the plugin\'s settings or in Stash.', function () { return f.remember; }, function (v) { f.remember = v; });
    }
    return bar;
  };
  ReviewRun.prototype.keep = function () {
    if (this.solo || reviewKeep(this.f) || this.keepLost) return;
    this.keepLost = true;
    this.say('WARN', 'This browser would not keep these choices, so Remember Choices lasts for this dialog alone.');
  };
  // The library read, again after each write: the list is what Stash holds now, never what this dialog remembers.
  ReviewRun.prototype.read = function () {
    var self = this;
    return loadLibrary().then(function (lib) {
      if (self.closed) return;
      self.lib = lib;
      self.notes = self.notes.filter(function (n) { return n[2]; });   // what the last Apply said stays
      if (self.marksFailed) self.notes.push(['WARN', self.marksSaid()]);   // read once a dialog, so said for as long as it is open
      if (lib.unkept) self.notes.push(['WARN', 'This browser keeps no gallery (' + lib.unkept + '), so the faces of performers\' profile pictures are not here: only the samples are.']);
      markFresh(self);
      self.score();
      if (self.f.only != null && self.nameBox && lib.byId[self.f.only]) self.nameBox.value = self.f.name = performerName(lib.byId[self.f.only]);
    }, function (e) {
      if (self.closed) return;
      self.libFailed = true;
      self.renderGallery();
      setText(self.tallyEl, 'The performers could not be read.');
      self.say('ERROR', 'The performers could not be read (' + ((e && e.message) || e) + '). Close and try again.');
    });
  };
  ReviewRun.prototype.renderGallery = WhoRun.prototype.renderGallery;
  // Whether a ᝯㄝₓ plugin has written since the list was read - Undo History's newest run is another one - in any tab of this
  // browser: Rescan then breathes until the list is read again (the user, 2026-12-08: "make the Rescan glow when data stale").
  // Looked at when the window takes the focus and when the pointer comes onto the dialog; a change made by Stash's own pages,
  // or with Undo History off, is not seen.
  ReviewRun.prototype.staleCheck = function () {
    var self = this;
    if (this.closed || this.readRun == null || this.recounting) return;
    newestRun(this).then(function (id) { if (!self.closed && id !== self.readRun && !self.stale) { self.stale = true; self.sync(); } });
  };
  // The list from the library as it is now: after a read, and as a build adds faces to it.
  ReviewRun.prototype.score = function () {
    var self = this, seen = {}, gs = this.genderEl;
    this.people = reviewPeople(this.lib);
    this.people.forEach(function (x) { seen[x.p.gender || ''] = (seen[x.p.gender || ''] || 0) + 1; });
    // Every gender Stash has, whether or not the library holds one: with its count, off at none (the user, 2026-12-09: "keep them shown
    // disable when 0 and show the count in ()").
    // The most held first (the user, 2026-12-10: "sort the gender appearance by decreasing counts"); a tie stays in Stash's order.
    var want = Object.keys(GENDERS).concat(['']).sort(function (a, b) { return (seen[b] || 0) - (seen[a] || 0); }), counts = want.map(function (g) { return g + ':' + (seen[g] || 0); }).join();
    if (gs && gs._fidKey !== counts) {
      gs._fidKey = counts;
      while (gs.firstChild) gs.removeChild(gs.firstChild);
      want.forEach(function (g) { gs.appendChild(self.genderTick(g, seen[g] || 0)); });
      if (this.pairSync) this.pairSync();
    }
    this.render();
  };
  // The build of Face ID, from here: the models loaded at the press, the lists following a page of images at a time.
  // A library read again under it (a write's plan) ends that build, and it starts again on the new one.
  ReviewRun.prototype.buildGallery = function () {
    var self = this, lib = this.lib, drawn = 0;
    if (!lib || this.building || !lib.pending.length) return;
    this.building = true;
    this.stopBuild = false;
    this.buildFailed = 0;
    var end = function () { self.building = false; return !self.closed; };
    eng().load().then(function (info) {
      if (!self.closed) (info.notes || []).forEach(function (t) { if (!self.notes.some(function (n) { return n[1] === t; })) self.say('WARN', t); });
      return buildGallery(lib, function (done, failed) {
        if (self.closed || self.lib !== lib) return;
        self.buildFailed = failed;
        if (done - drawn >= PAGE) { drawn = done; self.score(); } else self.renderGallery();
      }, function () { return self.stopBuild || self.closed || self.lib !== lib; });
    }).then(function (r) {
      if (!end()) return;
      if (self.lib !== lib) { if (!self.stopBuild) self.buildGallery(); self.renderGallery(); return; }
      if (r.failed) self.say('WARN', plural(r.failed, 'performer image') + ' could not be read and ' + (r.failed === 1 ? 'is' : 'are') + ' left for the next build.');
      lookSay(self, r.look);
      self.score();
    }, function (e) {
      if (!end()) return;
      if (e && e.needModels) self.needModels = function () { self.buildGallery(); };
      self.say('ERROR', 'The gallery build stopped: ' + ((e && e.message) || e));
      if (self.lib) self.score();
    });
  };
  ReviewRun.prototype.render = function () {
    var self = this, lib = this.lib, list = this.listEl;
    this.renderNotes();
    this.renderGallery();
    if (!lib) return;
    this.queue = [];
    this.list = reviewSort(reviewFilter(this.people, this.f), this.f.sort);
    while (list.firstChild) list.removeChild(list.firstChild);
    if (!this.list.length) list.appendChild(el('div', 'fid-quiet', this.people.length ? (this.f.mode === 'out' ? 'These filters leave every performer out.' : 'No performer matches these filters.') : 'The library holds no performer.'));
    this.list.slice(0, this.shown).forEach(function (x) { list.appendChild(self.personEl(x)); });
    moreButton(list, this.list.length, this.shown, function () { self.shown += LIST; self.render(); }, LIST);
    this.sync();
    this.pump();
  };
  keepPlace(ReviewRun.prototype, 'render');
  // The tally, Apply and Close as they stand: after a tick, a filter, a write.
  ReviewRun.prototype.sync = function () {
    var n = Object.keys(this.ticks).length, samples = 0, doubt = 0;
    closeGreen(this);
    this.people.forEach(function (x) { samples += x.samples; if (x.flags) doubt++; });
    if (this.lib) {
      // How many lines are drawn, of how many the filters keep (the user, 2026-12-04: "We need to know how many are visible total").
      var kept = (this.list || []).length;
      setText(this.tallyEl, this.solo ? '' : 'Showing ' + Math.min(this.shown, kept) + ' of ' + plural(kept, 'performer') + (kept < this.people.length ? ' the filters keep, of ' + this.people.length : '') + '; ' +
        plural(samples, 'sample') + ', ' + plural(doubt, 'performer') + ' with a suspect sample; ' + n + ' ticked.');
    }
    setText(this.applyBtn, (n ? 'Apply ' + plural(n, 'Change') : 'Apply') + pressDots('write'));
    this.applyBtn.disabled = !n || this.applying || !!this.reading || !this.lib;
    this.applyBtn.title = this.applying ? 'The changes are being written.' : this.reading ? 'The performers are being read again.' : !n ? 'Tick a change on a line first.'
      : '# Apply the ticked changes\nWrites the ' + plural(n, 'ticked change') + ' to Stash, one after the other, each read again right before it. Stop ends them between two.\n\n' +
        'Undo History records them as one run. A change that fails stays ticked.';
    var build = farOn() || !!this.building;
    this.rescanBtn.disabled = this.applying || !!this.reading || (!this.lib && !this.libFailed) || build;
    this.rescanBtn.title = this.applying ? 'Not while the changes are being written.' : this.reading || (!this.lib && !this.libFailed) ? 'The performers are being read.'
      : build ? 'Not while a gallery build runs.'
        : '# Read the performers again\n' + (this.stale ? '**Something was written since this list was read**: it may no longer show what Stash holds.\n\n' : '') +
          'Reads every performer and their Face ID samples from Stash again, and lists them as they are now: what another tab or dialog wrote since shows. ' +
          'It only reads. What is ticked stays ticked.';
    var rb = this.rescanBtn, glow = !!this.stale && !rb.disabled, has = / fid-glow\b/.test(rb.className);
    if (glow !== has) rb.className = glow ? rb.className + ' fid-glow' : rb.className.replace(' fid-glow', '');
    busyMark(this, this.applying || !!this.reading || (!this.lib && !this.libFailed), this.lib ? this.statusEl : this.tallyEl);
    setText(this.closeBtn, this.applying ? 'Stop' : 'Close');
    this.closeBtn.disabled = this.applying && !!this.stopAsked;
    this.closeBtn.title = !this.applying ? 'Close this dialog. Pictures still loading are let go, and what is ticked is dropped.'
      : this.stopAsked ? 'Stopping after the write under way.' : 'Stop after the write under way. What is written stays written, and is in Undo History.';
  };
  // The ticked changes written, one after the other, as one Undo History run; what failed stays ticked, and is said.
  // `keys`: the ticks to write, for a button that writes its one change; every tick without.
  ReviewRun.prototype.apply = function (keys) {
    var self = this, jobs = (keys || Object.keys(this.ticks)).map(function (k) { return self.ticks[k]; }).filter(Boolean);
    if (!jobs.length || this.applying) return;
    this.applying = true;
    this.stopAsked = false;
    this.notes = this.notes.filter(function (n) { return !n[2]; });
    this.render();
    // Held for the writes and their read-backs, so a sibling that reacts to saves knows these are a plugin's.
    var lease = C.lease(PLUGIN_ID, 'Face Identifier (review)', LEASE_TTL_MS);
    var ctl = { stopped: function () { return !!self.stopAsked || self.closed; }, say: function (t) { lease.renew(); setText(self.statusEl, t); } };
    writeMany(jobs, 'Face samples reviewed', function (j, pass) { return REVIEW_ACTS[j.kind].write(j, pass); }, ctl).then(function (r) {
      jobs.forEach(function (j) { if (j.done) delete self.ticks[j.key]; });
      return r;
    }, function (e) { return { line: 'Not written: ' + ((e && e.message) || e), failed: 1, done: 0 }; }).then(function (r) {
      lease.release();
      self.applying = false;
      if (r.done) self.wrote = true;
      if (self.closed) return;
      self.notes.push([r.failed ? 'ERROR' : 'INFO', r.line, true]);
      // What was written is said at once; the lines are of before the writes until the library is read again, so their
      // ticks wait for it (seen on 9998, 2026-12-03: dead ticks and no result line with nothing said why).
      return self.reread();
    });
  };
  // The performers read again, after an Apply and on Rescan: the lines are of before until it is over, so their ticks wait.
  ReviewRun.prototype.reread = function () {
    var self = this;
    this.reading = true;
    this.libFailed = false;   // a read that failed is tried again
    setText(this.statusEl, 'Reading the performers again…');
    this.render();
    return this.read().then(function () {
      self.reading = false;
      if (self.closed) return;
      setText(self.statusEl, '');
      self.render();
    });
  };
  // A row's picture in its place: the one loaded before, or a wait in the queue. A list drawn again while it is read - a build
  // draws it every page - takes it where the row is now, and does not read it a second time.
  ReviewRun.prototype.picture = function (holder, p, row) {
    row._holder = holder;
    if (row._pic || row._picWhy) { this.showPicture(holder, row); return; }
    holder.textContent = '…';
    holder.title = 'The picture is being read.';
    if (!row._reading) this.queue.push({ p: p, row: row });
  };
  ReviewRun.prototype.showPicture = function (holder, row) {
    holder.textContent = row._pic ? '' : row._picWhy;
    holder.title = !row._pic ? 'This face is known by its numbers alone, so the picture is read again from where it came - and that failed.'
      : (row._pic._whole ? 'The whole picture: where the face is in it was not recorded.' : 'The face, as it is in its picture.') +
        (row._pic._near ? '\n---\nA frame near the sample\'s moment, not the exact one: the scene\'s own file gave no frame, so this is the first frame of Stash\'s transcode of that moment, ' +
          'and the face may be off its place in it. Rescan reads it again.' : '');
    if (row._pic) holder.appendChild(row._pic);
  };
  // A few at once (the user, 2026-12-02: "Can happen in parallel"): a scene's frame is a hidden video seeking, the slow part.
  ReviewRun.prototype.pump = function () {
    while (!this.closed && this.loading < PICTURES && this.queue.length) this.readPicture(this.queue.shift());
  };
  ReviewRun.prototype.readPicture = function (job) {
    var self = this, row = job.row;
    this.loading++;
    row._reading = true;
    rowPicture(job.p, row).then(function (c) { row._pic = c; }, function (e) { row._picWhy = 'No picture: ' + ((e && e.message) || e) + '.'; }).then(function () {
      row._reading = false;
      self.loading--;
      if (self.closed) return;
      self.showPicture(row._holder, row);
      self.pump();
    });
  };
  // A tick that stages one change: `job` is what Apply writes for it. Ticked, it stays so through a list drawn again.
  // `refuse`: why this change cannot be written, said in place of what it does; a tick already made can still be taken off.
  // Its words are a button that writes that one change now, as the scan's are (the user, 2026-12-05: "The ticks are just
  // ticks, would be nicer if they were also [Remove] (now) buttons"; of all six, orange, asked twice: "14. go ahead").
  ReviewRun.prototype.act = function (kind, p, more, refuse) {
    var self = this, A = REVIEW_ACTS[kind], key = p.id + '|' + kind + (more && more.e ? '|' + more.e : ''), lab = el('span', 'fid-rev-act fid-act-' + kind), b = el('input');
    var now = button(A.label + pressDots('tick'), 'fid-act-now'), busy = this.applying ? 'Not while the changes are being written.' : this.reading ? 'Not while the performers are read again.' : '';
    function stage() { self.ticks[key] = Object.assign({ key: key, kind: kind, p: p, label: A.label + ', ' + performerLabel(p) }, more || {}); }
    b.type = 'checkbox';
    b.checked = !!this.ticks[key];
    b.disabled = this.applying || !!this.reading || (!!refuse && !b.checked);
    lab.title = '# ' + A.label + '\n' + (refuse || A.tip() + '\n---\nTicking stages it; Apply writes it, and Undo History can take it back.');
    b.addEventListener('change', function () {
      if (b.checked) stage(); else delete self.ticks[key];
      self.sync();
    });
    now.className = now.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    now.disabled = !!refuse || !!busy;
    now.title = '# ' + A.label + ', now\n' + (refuse || busy || A.tip() + '\n---\nPress to write this one change now: ' + (C.asks('tick') ? 'asks for a second press, ' : '') +
      'the performer is read again first, and Undo History can take it back. Every other tick stays as it is, for Apply.');
    now.addEventListener('click', function () {
      if (now.disabled || self.applying || self.reading || !pressTwice(self, now, 'tick')) return;
      stage();
      self.apply([key]);
    });
    lab.appendChild(b);
    lab.appendChild(now);
    return lab;
  };
  // One face of a line: its picture, its score, where it is from, and its tick.
  ReviewRun.prototype.cell = function (cls) {
    var cell = el('div', 'fid-rev-cell' + (cls ? ' ' + cls : ''));
    cell.pic = cell.appendChild(el('span', 'fid-rev-pic'));
    cell.main = cell.appendChild(el('div', 'fid-rev-main'));
    return cell;
  };
  ReviewRun.prototype.wholePicture = function (cell, p) {
    var img = el('img', 'fid-rev-own');
    img.src = imageStamp(p.image_path);
    img.alt = '';
    img.loading = 'lazy';
    img.title = 'The performer\'s profile picture, whole.';
    cell.pic.appendChild(img);
  };
  ReviewRun.prototype.personEl = function (x) {
    var self = this, p = x.p, box = el('div', 'fid-rev-group'), head = el('div', 'fid-rev-head'), faces = el('div', 'fid-rev-faces'), key = excludeField();
    // Their profile picture before the name, as the scan's line has it: who the line is, at a glance, though the faces under
    // it may show the picture again (the user, 2026-12-06).
    var own0 = el('img', 'fid-scan-own');
    own0.src = imageStamp(p.image_path); own0.alt = ''; own0.loading = 'lazy';
    own0.title = 'The performer\'s profile picture.';
    head.appendChild(own0);
    head.appendChild(performerLink(p));
    var cnt = head.appendChild(el('span', 'fid-rev-count', ' - '));
    cnt.appendChild(samplesEl(x.samples));
    cnt.appendChild(document.createTextNode((x.picture === 'face' ? ' + profile picture' : '') + (x.flags ? ', ' + x.flags + ' suspect' : '')));
    box.appendChild(head);
    if (x.out) {
      if (x.out.tag) box.appendChild(el('div', 'fid-WARN', 'Left out of ' + PLUGIN_NAME + ' by the tag "' + x.out.tag + '": take the tag off to bring them back.'));
      if (x.out.field) {
        box.appendChild(el('div', 'fid-WARN', 'Left out of ' + PLUGIN_NAME + ' by the "' + key + '" custom field.'));
        head.appendChild(this.act('back', p));
      }
      return box;
    }
    if (key) head.appendChild(this.act('out', p));
    // The profile picture first: its face, or the picture whole where none is known of it.
    var own = this.cell('fid-rev-profile');
    if (x.off) {
      var offCell = this.cell('fid-rev-profile fid-rev-aside');
      if (x.off.all) { if (hasOwnImage(p.image_path)) this.wholePicture(offCell, p); }
      else if (x.offRow) this.picture(offCell.pic, p, (x.offRow._row = x.offRow._row || { kind: 'image', box: x.offRow.box, n: x.offRow.n }));
      offCell.main.appendChild(el('div', 'fid-rev-what', 'Profile picture'));
      offCell.main.appendChild(el('div', 'fid-quiet', offWords(x.off, x.offRow ? 'same' : x.picture === 'face' ? 'other' : '')));
      offCell.main.appendChild(this.act('again', p, null, x.refuse));
      faces.appendChild(offCell);
    }
    if (x.picture === 'none') {
      own.main.appendChild(el('div', 'fid-quiet fid-rev-noimage', 'No profile picture.'));
      faces.appendChild(own);
    } else if (x.picture === 'noface' || x.picture === 'unread') {
      this.wholePicture(own, p);
      own.main.appendChild(el('div', 'fid-rev-what', 'Profile picture'));
      own.main.appendChild(el('div', 'fid-quiet fid-rev-noimage', x.picture === 'noface' ? 'No face found.' : 'Not read yet: Build Gallery, above, reads it.'));
      // A picture that gave no face is settled here too, so it is not listed as one to look at again.
      if (x.picture === 'noface') own.main.appendChild(this.act('never', p, null, x.refuse));
      faces.appendChild(own);
    }
    x.items.forEach(function (it) { faces.appendChild(self.faceEl(x, it)); });
    box.appendChild(faces);
    box.appendChild(this.marksEl(x));
    return box;
  };
  // Where the performer is marked in scenes and images (the user, 2026-12-06: "the list of scenes and images with exceptions,
  // confirmations or scan hits. Should be folded line with the count for each. When expanded show details"). Read once, at
  // the open: this dialog writes none of the three fields.
  ReviewRun.prototype.readMarks = function (only) {
    var self = this;
    markIndex(only, function () { return self.closed; }).then(function (ix) {
      if (self.closed) return;
      self.marks = ix;
      self.render();
    }, function (e) {
      if (self.closed) return;
      self.marksFailed = String((e && e.message) || e);
      // In the log too, once: the lines saying so may be scrolled away (the fault sweep, 2026-12-10).
      self.say('WARN', self.marksSaid());
      self.render();
    });
  };
  ReviewRun.prototype.marksSaid = function () {
    return 'The exceptions, confirmations and scan hits could not be read (' + this.marksFailed + '): each performer\'s line says so. Close and open the dialog to try again.';
  };
  ReviewRun.prototype.marksEl = function (x) {
    var self = this, pid = String(x.p.id), box = el('div', 'fid-rev-marks'), m = this.marks ? this.marks[pid] || { not: [], yes: [], hits: [] } : null;
    if (!m) {
      box.appendChild(el('div', 'fid-quiet', this.marksFailed ? 'Their exceptions, confirmations and scan hits could not be read (' + this.marksFailed + '). Close and open the dialog to try again.'
        : 'Reading their exceptions, confirmations and scan hits…'));
      return box;
    }
    // One line of the three counts (the user, 2026-12-06: "Do not use 3 lines to tell me everything ... is 0. Condense them all on the
    // same line and expand that line if any is non 0"): a fold where a count is not 0, opening onto the lists that hold something.
    var total = m.not.length + m.yes.length + m.hits.length, open = !!self.marksOpen[pid] && total > 0;
    var head = el('div', 'fid-scan-head fid-rev-mark' + (total ? ' gttx-fold' : ' fid-quiet'));
    head.appendChild(el('span', 'gttx-twisty', !total ? '' : open ? '▾' : '▸'));
    MARK_KINDS.forEach(function (k, i) {
      if (i) head.appendChild(el('span', 'fid-rev-count', ' · '));
      var one = el('span', 'fid-rev-markone fid-rev-mark-' + k[0] + (m[k[0]].length ? '' : ' fid-quiet'));
      one.appendChild(el('span', 'fid-rev-markname', k[1]));
      one.appendChild(el('span', 'fid-rev-count', ' ' + m[k[0]].length));
      head.appendChild(one);
    });
    var said = '# What scenes and images hold of this performer\n' + MARK_KINDS.map(function (k) { return k[1] + ' :: ' + k[2]; }).join('\n') + '\n\n';
    if (total) {
      C.foldable(head, open, said + (open ? 'Click to fold them.' : 'Click to list them.') + '\n---\nOnly the view changes.');
      head.addEventListener('click', function () { self.marksOpen[pid] = !open; self.render(); });
    } else head.title = said + 'None for this performer.';
    box.appendChild(head);
    if (!open) return box;
    MARK_KINDS.forEach(function (k) {
      var list = m[k[0]], key = pid + '|' + k[0];
      if (!list.length) return;
      var kind = el('div', 'fid-rev-markkind fid-rev-kind-' + k[0], k[1] + ' - ' + list.length);
      kind.title = '# ' + k[1] + '\n' + k[2];
      box.appendChild(kind);
      var shown = self.marksShown[key] || LIST, rows = el('div', 'fid-rev-marklist');
      list.slice(0, shown).forEach(function (r) {
        var row = el('div', 'fid-rev-markrow'), E = ENTITIES[r.it.type].label.toLowerCase(), on = r.it.performers.indexOf(pid) !== -1;
        if (k[0] === 'hits') row.appendChild(el('span', 'fid-rev-score fid-score-num', percent(r.score)));
        row.appendChild(ScanRun.prototype.whereEl(r.it));
        row.appendChild(el('span', 'fid-rev-count', k[0] === 'hits' ? (on ? ' - on the ' + E + ' already' : ' - not on the ' + E)
          : k[0] === 'yes' ? ' - confirmed: in the picture, ' + (on ? 'and on the ' + E : 'not on the ' + E)
            : r.it.type !== 'scene' ? ' - not in it' : r.at === 'cover' ? ' - not in its cover' : !r.at ? ' - not in the whole scene' : ' - not at ' + (isFinite(Number(r.at)) ? clock(Number(r.at)) : r.at)));
        rows.appendChild(row);
      });
      moreButton(rows, list.length, shown, function () { self.marksShown[key] = shown + LIST; self.render(); }, LIST, true);
      box.appendChild(rows);
    });
    return box;
  };
  ReviewRun.prototype.faceEl = function (x, it) {
    var p = x.p, row = it.row, sample = row.kind === 'sample', src = sample ? parseSource(row.src) : null;
    var cell = this.cell((sample ? 'fid-rev-sample' : 'fid-rev-profile') + (it.flag ? ' fid-rev-flagged' : '')), main = cell.main;
    this.picture(cell.pic, p, row);
    var score = el('span', 'fid-rev-score' + (it.own === null ? '' : ' fid-score-num'), it.own === null ? 'Nothing else to compare with.' : percent(it.own));
    score.title = it.own === null ? 'Nothing to compare it with: this performer has no other face.'
      : 'How alike this face is to the most alike of this performer\'s other faces. Under ' + percent(WEAK_UNDER) + ' is weak.';
    main.appendChild(score);
    if (!sample) main.appendChild(el('span', 'fid-rev-what', 'Profile picture'));
    else if (src) {
      var a = el('a', 'fid-rev-what fid-sample-src', sourceLabel(src));
      a.href = '/' + src.type + 's/' + src.id + (src.seconds === null ? '' : '?t=' + Math.floor(src.seconds));
      if (linkTarget()) a.target = linkTarget();
      entityTip(a, ENTITIES[src.type].journal, src.id);
      main.appendChild(a);
    } else main.appendChild(el('span', 'fid-rev-what', 'from an unknown place'));
    if (sample && row.at) main.appendChild(el('div', 'fid-sample-at', 'kept ' + row.at));
    if (it.flag) {
      var other = this.lib.byId[it.other && it.other.id], flag = el('div', 'fid-WARN fid-rev-flag', it.flag === 'closer'
        ? 'Suspect: closer to ' + (other ? performerName(other) : 'a performer') + idTag(it.other.id, other ? performerName(other) : '') + ' (' + percent(it.other.score) + ')'
        : 'Suspect: unlike this performer\'s other samples');
      flag.title = '# A suspect Face ID sample is one worth a look\n- closer to another performer\'s sample than to this performer\'s other samples, or\n- under ' + percent(WEAK_UNDER) +
        ' alike to them.\n\nIt is a comparison of numbers, not a verdict: the other sample may be the wrong one, or the two performers may look alike.';
      main.appendChild(flag);
    }
    main.appendChild(sample ? this.act('remove', p, { e: row.e }, x.refuse) : this.act('aside', p, { vec: row.vec }, x.refuse));
    return cell;
  };
  ReviewRun.prototype.close = function () {
    if (this.closed || this.applying) return;
    this.closed = true;
    stopLift(this);
    this.queue = [];
    pressDisarm(this);
    unwireEscape(this);
    window.removeEventListener('focus', this.onShow);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (_review === this) _review = null;
    // Opened from a performer's page, or over one: what was written shows there at once.
    if (this.wrote) { if (_samples.id) readSamples(_samples.id); refreshPage(); }
  };
  // ===== "Not this performer": the performers a scene or image is known not to show =====================================
  // Kept on the scene or image itself, in a custom field, one performer a line as `Name [id]` (the user, 2026-12-03: "kept in a
  // custom field on the scene ... a list of excluded Performers by Name + ids"). The id decides; the name is for the reader. A
  // line that is not one is kept as it is and never rewritten. Nobody listed is suggested for that scene or image again.
  var NOT_FIELD = 'ᱜ╦╦🞮_Face_Exclude_Performer', NOT_LABEL = 'Remove FID Exception...';
  // **A silent addition**: the same list, of the performers who are in the picture and are not added to its scene or image
  // (the user, 2026-12-05: "a way to record a face being of the right performer without having to add perf to image. The same
  // way a wrong performer is recorded"). It settles the hit: no performer is added and no sample kept.
  var YES_FIELD = 'ᱜ╦╦🞮_Face_Include_Performer';
  var NOT_OPS = { scene: ['sceneUpdate', 'SceneUpdateInput'], image: ['imageUpdate', 'ImageUpdateInput'] };
  function parseNot(text) {
    return String(text == null ? '' : text).split('\n').filter(function (l) { return l.trim(); }).map(function (l) {
      var m = /^(.*?)\s*\[(\d+)\](?:\s*@(\S+))?\s*$/.exec(l);
      return m ? { id: m[2], name: m[1], at: m[3] || '', raw: l } : { id: null, name: l.trim(), raw: l };
    });
  }
  function formatNot(list) { return list.map(function (x) { return x.id ? x.name + ' [' + x.id + ']' + (x.at ? ' @' + x.at : '') : x.raw; }).join('\n'); }
  // Who is not in `place` - 'cover', a frame's seconds, '' for an image: a line with no place is the whole scene or image.
  function notIds(list, place) { var out = {}; list.forEach(function (x) { if (x.id && (!x.at || x.at === place)) out[x.id] = true; }); return out; }
  // `field`: the list read - the exceptions unless the silent additions are asked for. `yes`: the silent additions, either way.
  function readNot(type, id, field) {
    var E = ENTITIES[type];
    return gqlRequest('query FIDNot($id: ID!) { ' + E.one + '(id: $id) { id title custom_fields } }', { id: String(id) }).then(function (d) {
      var e = d && d[E.one], cf = e ? e.custom_fields || {} : {}, was = cf[field || NOT_FIELD];
      return e ? { id: String(e.id), title: e.title || '', was: was, list: parseNot(was), yes: parseNot(cf[YES_FIELD]) } : null;
    });
  }
  // The list of one scene or image changed: `change(list)` gives the new list, or null for nothing to change. Read again right
  // before the write and read back after it; the field itself goes with its last line. Resolves to { changed }.
  function writeNot(type, id, change, pass, field) {
    var op = NOT_OPS[type], E = ENTITIES[type], f = field || NOT_FIELD;
    return readNot(type, id, f).then(function (ent) {
      if (!ent) throw new Error('The ' + E.label.toLowerCase() + ' is gone.');
      var next = change(ent.list);
      if (!next) return { changed: false };
      var text = next.length ? formatNot(next) : undefined, forward = fieldInput(id, f, text);
      return gqlRequest('mutation FIDNotWrite($input: ' + op[1] + '!) { ' + op[0] + '(input: $input) { id } }', { input: forward }).then(function () {
        return readNot(type, id, f);
      }).then(function (after) {
        if (!after || after.was !== text) throw new Error('Stash accepted the change, but "' + f + '" on ' + E.label + ' [' + id + '] does not read back as it was written.');
        pass.add(E.journal, String(id), ent.title, forward, fieldInput(id, f, ent.was));
        return { changed: true };
      });
    });
  }
  // Several writes under one Undo History run, one at a time: `one(job, pass)` resolves to { changed }. A write that fails is
  // counted and said, and the rest go on; `ctl.stopped()` ends it between two. Each job is marked `done` once it holds.
  function writeMany(jobs, label, one, ctl) {
    var pass = openPass(label), done = 0, same = 0, failed = [], at = 0;
    function next() {
      if (at >= jobs.length || ctl.stopped()) return null;
      var job = jobs[at++];
      ctl.say('Writing ' + at + ' of ' + jobs.length + '…');
      return one(job, pass).then(function (r) { job.done = true; if (r.changed) done++; else same++; },
        function (e) { failed.push(job.label + ': ' + String((e && e.message) || e).replace(/\.$/, '')); }).then(next);
    }
    return Promise.resolve().then(next).then(function () { return pass.finish(); }).then(function (said) {
      var left = jobs.length - done - same - failed.length;
      return { changed: done > 0, done: done, failed: failed.length,
        line: done + ' written' + (same ? ', ' + same + ' so already' : '') + (failed.length ? ', ' + failed.length + ' failed - the first: ' + failed[0] : '') +
          (left ? ', ' + left + ' not written: stopped' : '') + '.' + (done ? said : '') };
    });
  }

  // On a scene's or image's page: the performers marked as not in it, each with a tick, and the button that takes the ticked
  // ones off (the user, 2026-12-03: "Should bring a dialog with list of performers in that list") - one write, with no plan
  // dialog (2026-12-03: "Yes to all").
  var _notRun = null;
  function NotRun(type, id) {
    var self = this, E = ENTITIES[type];
    this.type = type; this.id = String(id); this.ent = null; this.ticked = {}; this.closed = false;
    injectStyle();
    this.backdrop = el('div', 'fid-backdrop');
    this.modal = el('div', 'fid-modal fid-rebuild');
    var head = el('div', 'fid-head');
    head.appendChild(el('div', 'fid-title', PLUGIN_SHORT_NAME + ' - Remove FID Exception'));
    head.appendChild(el('div', 'fid-note', 'The performers marked as not in this ' + E.label.toLowerCase() + ', and those confirmed - recorded as in it without being added to it: ' + PLUGIN_NAME +
      ' does not list them for it. Tick the ones to take off, so they can be listed again. Nothing is written until you press Remove.'));
    this.modal.appendChild(head);
    this.listEl = el('div', 'fid-planbody', 'Reading the list…');
    this.modal.appendChild(this.listEl);
    var foot = el('div', 'fid-foot');
    this.statusEl = el('div', 'fid-progress', 'Nothing is written yet.');
    this.modal.appendChild(this.statusEl);
    this.goBtn = button('Remove 0 Exceptions' + pressDots('write'), 'fid-not-go');
    this.goBtn.className = this.goBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.goBtn.addEventListener('click', function () { if (!self.goBtn.disabled && pressTwice(self, self.goBtn, 'write', 'remove')) self.apply(); });
    foot.appendChild(this.goBtn);
    this.closeBtn = button('Close', 'fid-close');
    this.closeBtn.title = 'Close this dialog.';
    this.closeBtn.addEventListener('click', function () { self.close(); });
    foot.appendChild(this.closeBtn);
    this.modal.appendChild(foot);
    this.backdrop.appendChild(this.modal);
    document.body.appendChild(this.backdrop);
    wireEscape(this, 'fid');
    _notRun = this;
    this.render();
    this.read();
  }
  NotRun.prototype.read = function () {
    var self = this;
    readNot(this.type, this.id).then(function (ent) {
      if (self.closed) return;
      self.ent = ent || { list: [], yes: [] };
      // One list for the dialog: each line knows which of the two fields it is in.
      self.ent.list = self.ent.list.map(function (x) { return Object.assign({ kind: 'not' }, x); }).concat((self.ent.yes || []).map(function (x) { return Object.assign({ kind: 'yes' }, x); }));
      self.ticked = {};
      self.render();
    }, function (e) { if (!self.closed) { self.failed = (e && e.message) || String(e); self.render(); } });
  };
  NotRun.prototype.picked = function () { var t = this.ticked; return this.ent ? this.ent.list.filter(function (x, i) { return t[i]; }) : []; };
  NotRun.prototype.render = function () {
    var self = this, box = this.listEl, n = this.picked().length, b = this.goBtn;
    var E = ENTITIES[this.type], whole = !!this.ent && n === this.ent.list.length;
    setText(b, 'Remove ' + plural(n, 'Exception') + pressDots('write'));
    b.disabled = !n || !!this.writing;
    C.paintButton(this.closeBtn, n || this.writing ? 'btn-secondary' : 'btn-success');
    b.title = this.writing ? 'The change is being written.' : n ? '# Remove FID Exceptions\nTakes the ' + plural(n, 'ticked performer') + ' off the list of who is not in ' + E.label + ' [' + this.id + ']: ' +
      PLUGIN_NAME + ' can list them for it again. ' + (whole ? 'It is the whole list, so its custom field - "' + NOT_FIELD + '", or "' + YES_FIELD + '" for a confirmation - is taken off the ' + E.label.toLowerCase() + '.' : 'The others stay listed.') +
      '\n---\nWritten at the press, with no further dialog. Undo History can take it back.'
      : this.ent ? 'Tick a performer first.' : 'The list is still being read.';
    this.closeBtn.disabled = !!this.writing;
    if (!this.ent && !this.failed) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    if (this.failed) { box.appendChild(el('div', 'fid-ERROR', 'The list could not be read (' + this.failed + '). Close and try again.')); return; }
    if (!this.ent.list.length) { box.appendChild(el('div', 'fid-quiet', 'Nobody is marked as not in this ' + ENTITIES[this.type].label.toLowerCase() + '.')); return; }
    this.ent.list.forEach(function (x, i) {
      var row = el('label', 'fid-not-row'), chk = el('input');
      chk.type = 'checkbox';
      chk.checked = !!self.ticked[i];
      chk.disabled = !!self.writing;
      row.title = x.id ? 'Ticked, this performer is taken off the list by Remove.' : 'This line is not a performer as ' + PLUGIN_NAME + ' writes one, "Name [id]". Ticked, it is taken off the list by Remove.';
      chk.addEventListener('change', function () { self.ticked[i] = !!chk.checked; self.render(); });
      row.appendChild(chk);
      if (x.id) row.appendChild(performerLink({ id: x.id, name: x.name }));
      else row.appendChild(el('span', 'fid-WARN', x.raw));
      if (x.kind === 'yes') row.appendChild(el('span', 'fid-rev-count', ' - confirmed: in the picture, not on the ' + E.label.toLowerCase()));
      else if (x.id && self.type === 'scene') row.appendChild(el('span', 'fid-rev-count', x.at === 'cover' ? ' - not in its cover' : !x.at ? ' - not in the whole scene' : ' - not at ' + (isFinite(Number(x.at)) ? clock(Number(x.at)) : x.at)));
      box.appendChild(row);
    });
  };
  // The ticked lines taken off: the list read again right before, one write, read back. What it did is the line over the
  // buttons; a failure keeps the ticks.
  NotRun.prototype.apply = function () {
    var self = this, out = this.picked(), gone = { not: {}, yes: {} };
    if (!out.length || this.writing) return;
    out.forEach(function (x) { gone[x.kind][x.raw] = true; });
    function cut(kind, field) {
      if (!Object.keys(gone[kind]).length) return Promise.resolve({ changed: false });
      return writeNot(self.type, self.id, function (list) {
        var next = list.filter(function (x) { return !gone[kind][x.raw]; });
        return next.length === list.length ? null : next;
      }, pass, field);
    }
    this.writing = true;
    this.statusEl.className = 'fid-progress';
    setText(this.statusEl, 'Writing…');
    this.render();
    // Held for the write and its read-back, so a sibling that reacts to saves knows this is a plugin's.
    var lease = C.lease(PLUGIN_ID, 'Face Identifier (change)', LEASE_TTL_MS), pass = openPass('Face Identifier exceptions removed');
    cut('not', NOT_FIELD).then(function (a) { return cut('yes', YES_FIELD).then(function (b) { return { changed: a.changed || b.changed }; }); }).then(function (r) {
      return r.changed ? pass.finish().then(function (said) { return 'Removed.' + said; }) : 'None of them is listed any more: nothing to change.';
    }).then(function (line) { return [line, '']; }, function (e) { return ['Not written: ' + ((e && e.message) || e), ' fid-ERROR']; }).then(function (x) {
      lease.release();
      self.writing = false;
      if (!x[1]) { _not.key = ''; refreshPage(); }
      if (self.closed) return;
      self.statusEl.className = 'fid-progress' + x[1];
      setText(self.statusEl, x[0]);
      if (x[1]) self.render(); else self.read();
    });
  };
  NotRun.prototype.close = function () {
    if (this.closed || this.writing) return;
    this.closed = true;
    pressDisarm(this);
    unwireEscape(this);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (_notRun === this) _notRun = null;
  };

  // ===== The task: the library's own pictures scanned for faces ==========================================================
  // A scene's cover and an image itself: the faces found in it, each compared with the gallery and the samples as Face ID
  // compares one. What a scan finds is written into a custom field of the scene or image it read (the user, 2026-12-03:
  // "Scan results kept in custom fields"), one line of JSON:
  //   { v: 1, m: 'buffalo_l', cover | image: { at, faces, hits: [[performer id, score, x, y, w, h(, frame of a GIF)], ...] } }
  // so any browser lists it and no picture is read twice. The list is a group a performer; a hit's ticks stage what Apply
  // writes. A hit decided - its performer recorded as not in the picture, or named with the face kept as their sample - is
  // not listed again: only what is undecided is asked again. A face that looks like nobody kept is listed last, under Nobody
  // Yet, where a performer can be created from it (the user, 2026-12-04: "Create Performer and Add to...").
  // shortcut: a hit keeps its matches, not the face's numbers, so a face is compared with the gallery as it was when its
  // picture was read, and a sample's numbers are read from its picture again at Apply; keep the numbers in the browser if
  // stale matches or the second read come to matter.
  var TASK_SCAN_TITLE = 'Scan for Face ID', SCAN_FIELD = 'ᱜ╦╦🞮_Face_Scan', SCAN_READ = 500, SCAN_TOP = 3, PICK_MAX = 50, SCAN_FROM = 50, SCAN_HITS = 64, SCAN_EACH = 8, _scan = null;
  hooks.scan = function () { return _scan; };   // the open scan dialog, for the suites
  // One line for the two reads of the open - a line changed twice within a second would flash twice.
  var SCAN_READING = 'Reading the performers, and what was scanned before…';
  // The same line once the scenes and images scanned before are being listed: how many of how many, and what is left at its own
  // pace (the user, 2026-12-11: it "does not give any remaining time estimate ... it can take a relatively long time if a lot
  // of entities have been scanned already"). `pr` is { n: { scene, image } listed, t: { scene, image } totals or null, at }.
  function scanReadingText(pr, now) {
    if (!pr || pr.t.scene == null || pr.t.image == null) return SCAN_READING;
    var done = pr.n.scene + pr.n.image, total = pr.t.scene + pr.t.image, left = leftText(total - done, done, now - pr.at);
    return 'Reading what was scanned before… ' + done + ' of ' + total + ' scenes and images listed' + (left ? ', ' + left : '') + '.';
  }
  var SCAN_KINDS = {
    scene: { many: 'findScenes', list: 'scenes', filter: 'scene_filter', ftype: 'SceneFilterType', fields: 'id title files { basename } paths { screenshot } performers { id } tags { id } custom_fields' },
    image: { many: 'findImages', list: 'images', filter: 'image_filter', ftype: 'ImageFilterType',
      fields: 'id title visual_files { ... on ImageFile { basename } ... on VideoFile { basename } } paths { image } performers { id } tags { id } custom_fields' }
  };
  function scanPlace(type) { return type === 'scene' ? 'cover' : ''; }
  // The filter of the one scene or image a page's button scans.
  // The field read: what a scan of this model kept of the picture, or null - never scanned, another model's, or not a scan's.
  function parseScan(text, type) {
    var o = null;
    try { o = JSON.parse(String(text == null ? '' : text)); } catch (e) { return null; }
    var part = o && o.v === 1 && o.m === MODEL_ID ? o[type === 'scene' ? 'cover' : 'image'] : null;
    return part && Array.isArray(part.hits) ? part : null;
  }
  // What the field keeps of a picture: the best SCAN_EACH a performer and SCAN_HITS in all, best first.
  function scanCap(hits) {
    var per = {};
    return hits.slice().sort(function (a, b) { return b[1] - a[1]; }).filter(function (x) { per[x[0]] = (per[x[0]] || 0) + 1; return per[x[0]] <= SCAN_EACH; }).slice(0, SCAN_HITS);
  }
  // Every scene or image the filter keeps, a page at a time in id order:
  // [{ type, id, key, title, file, url, gif, performers, scan (what a scan kept, or null), not (its exception lines) }].
  function scanList(type, filter, stopped, step, outs) {
    var K = SCAN_KINDS[type], out = [], pageNo = 1;
    function next() {
      if (stopped()) return out;
      return gqlRequest('query FIDScanList($f: FindFilterType, $x: ' + K.ftype + ') { ' + K.many + '(filter: $f, ' + K.filter + ': $x) { count ' + K.list + ' { ' + K.fields + ' } } }',
        { f: { page: pageNo, per_page: SCAN_READ, sort: 'id', direction: 'ASC' }, x: filter }).then(function (d) {
        var r = d && d[K.many], list = r && r[K.list];
        if (!list || typeof r.count !== 'number') throw new Error('the ' + K.list + ' came back incomplete');
        list.forEach(function (e) {
          var files = e.files || e.visual_files || [], paths = e.paths || {}, cf = e.custom_fields || {}, file = (files[0] && files[0].basename) || '';
          out.push({ type: type, id: String(e.id), key: type + ':' + e.id, title: e.title || '', file: file, gif: type === 'image' && /\.gif$/i.test(file),
            url: imageStamp(type === 'scene' ? paths.screenshot : paths.image), performers: (e.performers || []).map(function (p) { return String(p.id); }),
            scan: parseScan(cf[SCAN_FIELD], type), not: parseNot(cf[NOT_FIELD]), yes: parseNot(cf[YES_FIELD]),
            // Left out of the scan by the tag or the custom field the settings name: not read, its earlier hits not listed.
            out: !!outs && ((e.tags || []).some(function (t) { return outs.tags[String(t.id)]; }) || (!!outs.field && valueSet(cf[outs.field]))) });
        });
        if (step) step(out.length, r.count);
        if (!list.length || out.length >= r.count) return out;
        pageNo++;
        return next();
      });
    }
    return Promise.resolve().then(next);
  }
  // How many scenes and images within a scan's reach were never scanned, by kind and by whether they name a performer: one
  // request of four counts, no entity read. Resolves to { image: { named, bare }, scene: { named, bare } }.
  // shortcut: Stash's filter stands in for the scan's own reading of what is left out, so an exclusion field holding "0",
  // "false", "no" or "off" - set to Stash, not set to the scan - leaves its entity out of this count though a scan reads it;
  // read those entities' values when the count must be exact.
  function scanWaiting(outs) {
    var decl = [], parts = [], vars = {}, tagIds = Object.keys(outs.tags);
    ['image', 'scene'].forEach(function (t) {
      ['named', 'bare'].forEach(function (w) {
        var K = SCAN_KINDS[t], v = t + '_' + w, x = { performer_count: { value: 0, modifier: w === 'bare' ? 'EQUALS' : 'GREATER_THAN' }, custom_fields: [{ field: SCAN_FIELD, modifier: 'IS_NULL' }] };
        if (outs.field) x.custom_fields.push({ field: outs.field, modifier: 'IS_NULL' });
        if (tagIds.length) x.tags = { value: tagIds, modifier: 'EXCLUDES', depth: 0 };
        decl.push('$' + v + ': ' + K.ftype);
        parts.push(v + ': ' + K.many + '(filter: { per_page: 0 }, ' + K.filter + ': $' + v + ') { count }');
        vars[v] = x;
      });
    });
    return gqlRequest('query FIDScanWaiting(' + decl.join(', ') + ') { ' + parts.join(' ') + ' }', vars).then(function (d) {
      var out = { image: {}, scene: {} };
      Object.keys(vars).forEach(function (v) {
        var r = d && d[v], k = v.split('_');
        if (!r || typeof r.count !== 'number') throw new Error('a count came back incomplete');
        out[k[0]][k[1]] = r.count;
      });
      return out;
    });
  }
  // One picture read - an animated GIF in up to five frames - and the faces wide enough to search, each with its best
  // matches among `rows`. Resolves to what the field keeps. Only a file named .gif is fetched whole for its frames: an
  // "image" that is a video clip is left to the browser, which reads no more of it than it shows.
  function scanOne(item, rows) {
    var min = minFace(), hits = [], faces = 0, vecs = {};
    return (item.gif ? frm().framesOfUrl(item.url) : frm().ofUrl(item.url).then(function (f) { return [f]; })).then(function (frames) {
      function frame(k) {
        if (k >= frames.length) return null;
        var fr = frames[k];
        return eng().detect(fr).then(function (found) {
          var can = found.filter(function (f) { return faceWidth(f) >= min; });
          faces += found.length;
          function face(i) {
            if (i >= can.length) return frame(k + 1);
            return eng().embed(fr, can[i].kps).then(function (v) {
              var at = parseSource(sourceText(item.type, item.id, null, can[i].box)).box.concat(fr.n === undefined ? [] : [fr.n]);
              if (v) vecs[at.join(',')] = encodeVec(v);
              // A face with nobody to compare with - no face is kept yet - is kept as a hit of performer 0, who does not exist.
              var ms = v ? rank(rows, v, null).slice(0, SCAN_TOP) : [];
              if (v && !ms.length) hits.push(['0', 0].concat(at));
              ms.forEach(function (m) { hits.push([m.id, Math.round(m.score * 1000) / 1000].concat(at)); });
              return face(i + 1);
            });
          }
          return face(0);
        });
      }
      return frame(0);
    }).then(function () { return scanPart(today(), faces, hits, vecs); });
  }
  // What the field keeps of a picture: its hits, capped, and the numbers of each face that still has one (the user,
  // 2026-12-05: "keep the face details/numbers in the entities ... No need to save anything in the browser"). About 1.4 KB a
  // face. With them a picture is compared again without being read, and a sample is kept without the models.
  function scanPart(at, faces, hits, vecs) {
    var kept = scanCap(hits), has = {}, out = {};
    kept.forEach(function (x) { has[x.slice(2).join(',')] = true; });
    Object.keys(vecs || {}).forEach(function (k) { if (has[k]) out[k] = vecs[k]; });
    return { at: at, faces: faces, hits: kept, vecs: out };
  }
  // Whether the numbers of every face a picture's scan lists are kept.
  function scanKept(item) {
    var part = item.scan, vecs = part && part.vecs;
    return !!vecs && part.hits.every(function (x) { return typeof vecs[x.slice(2).join(',')] === 'string'; });
  }
  // The numbers a scan kept of a hit's face, or null.
  function keptVec(x) {
    var vecs = x.item.scan && x.item.scan.vecs, e = vecs && vecs[x.box.concat(x.n === undefined ? [] : [x.n]).join(',')];
    return e ? decodeVec(e) : null;
  }
  // A picture's hits scored again from those numbers, the picture not read: against every face kept (`rows`), or - `extra`,
  // the faces just kept - what those add to the hits it has. Null where the numbers are not all there to read.
  function scanAgain(item, rows, extra) {
    var part = item.scan, by = {}, order = [], hits = [], ok = scanKept(item);
    if (!ok) return null;
    part.hits.forEach(function (x) { var k = x.slice(2).join(','); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(x); });
    order.forEach(function (k) {
      var v = decodeVec(part.vecs[k]), at = by[k][0].slice(2), best = {};
      if (!v) { ok = false; return; }
      if (extra) by[k].forEach(function (x) { if (String(x[0]) !== '0') best[x[0]] = Number(x[1]); });
      var ranked = rank(extra || rows, v, null);
      (extra ? ranked : ranked.slice(0, SCAN_TOP)).forEach(function (m) { var sc = Math.round(m.score * 1000) / 1000; if (!(best[m.id] >= sc)) best[m.id] = sc; });
      var ms = Object.keys(best).map(function (id) { return [id, best[id]]; }).sort(function (a, b) { return (b[1] - a[1]) || (Number(a[0]) - Number(b[0])); }).slice(0, SCAN_TOP);
      if (!ms.length) hits.push(['0', 0].concat(at));
      ms.forEach(function (m) { hits.push([m[0], m[1]].concat(at)); });
    });
    return ok ? scanPart(part.at, part.faces, hits, part.vecs) : null;
  }
  // What a scan found, written on the scene or image it read and read back in the answer. Not recorded in Undo History (the
  // user, 2026-12-04: "Leave them out of Undo History"): the field is derived, and a scan writes it again. Stash sets the
  // scene's or image's Updated At at any write, this one too.
  function scanWrite(item, part) {
    var op = NOT_OPS[item.type], o = { v: 1, m: MODEL_ID }, text;
    o[item.type === 'scene' ? 'cover' : 'image'] = part;
    text = JSON.stringify(o);
    return gqlRequest('mutation FIDScanWrite($input: ' + op[1] + '!) { ' + op[0] + '(input: $input) { id custom_fields } }', { input: fieldInput(item.id, SCAN_FIELD, text) }).then(function (d) {
      var e = d && d[op[0]];
      if (!e || (e.custom_fields || {})[SCAN_FIELD] !== text) throw new Error('"' + SCAN_FIELD + '" does not read back as it was written');
      item.scan = part;
    });
  }
  // The numbers of a hit's face, read from its picture again: the face the detector finds where the scan found it.
  // `cut`: resolves to { vec, image } instead - `image` the face cut from the picture as a profile picture.
  function scanFace(x, cut) {
    var it = x.item, b = x.box, near = Math.max(4, b[2] * 0.1), image = null;
    return frm().ofUrl(it.url, x.n).then(function (frame) {
      return eng().detect(frame).then(function (faces) {
        var f = faces.filter(function (c) {
          var at = parseSource(sourceText(it.type, it.id, null, c.box)).box;
          return at.every(function (v, i) { return Math.abs(v - b[i]) <= near; });
        })[0];
        if (!f) throw new Error('The face is no longer found at its place in the picture: scan it again, with Read Their Pictures Again ticked');
        if (cut) image = frm().portrait(frame, f.box);
        return eng().embed(frame, f.kps);
      });
    }).then(function (v) {
      if (!v) throw new Error('This face gave nothing to compare');
      return cut ? { vec: v, image: image } : v;
    });
  }
  // What the results ask now, a line a face: the first of its matches that is still a question. A performer no longer in the
  // library, or recorded as not in the picture, gives way to the next match; a face whose performer the scene or image names
  // and whose sample is kept is decided, and so is one that is a face kept of them already. `held`: the hits whose sample
  // this dialog kept, listed until it closes so Remove is at hand.
  // shortcut: a face Apply found to be a sample already, kept from another picture, is ticked for the user again at the next
  // open and answers "so already" again; drop such a hit from the field if that comes up.
  // `nobody`: a list given to be filled with the faces whose best match is under `from` - biggest first, each
  // { key, item, near ({ pid, score }, the nearest, or null), box, n, src, faces, matches ([{ pid, score }], those the scan kept
  // of the face, less the gone and the excluded) }.
  // `also`: { yes, no } - the hits a silent addition or an exception settled are listed as well, marked `was`.
  function scanHits(items, lib, from, held, nobody, also) {
    var out = [], mine = {};
    lib.rows.forEach(function (r) { if (r.kind === 'sample' && r.src) mine[r.id + '|' + r.src] = r.e; });
    items.forEach(function (it) {
      if (!it.scan || it.out) return;
      var no = notIds(it.not, scanPlace(it.type)), yes = notIds(it.yes || [], scanPlace(it.type)), taken = {}, faces = {}, order = [];
      it.scan.hits.forEach(function (x) {
        if (!Array.isArray(x) || x.length < 6) return;
        var k = x.slice(2).join(',');
        if (!faces[k]) { faces[k] = []; order.push(k); }
        faces[k].push(x);
      });
      order.forEach(function (k) {
        var f = faces[k][0], src = sourceText(it.type, it.id, null, [f[2], f[3], f[2] + f[4], f[3] + f[5]], f[6]), near = null;
        for (var i = 0; i < faces[k].length; i++) {
          var x = faces[k][i], pid = String(x[0]), score = Number(x[1]);
          if (!lib.byId[pid] || taken[pid]) continue;
          var key = it.key + '|' + k + '|' + pid, named = it.performers.indexOf(pid) >= 0, e = mine[pid + '|' + src] || null;
          if (no[pid]) {
            if (also && also.no) out.push({ key: key, item: it, pid: pid, score: score, box: x.slice(2, 6), n: x[6], src: src, named: named, e: null, faces: it.scan.faces, was: 'not' });
            continue;
          }
          if (named && (e || score >= DUPLICATE_AT) && (!held[key] || score < from)) return;
          // Added silently: the face is theirs, and is listed for nobody else.
          if (yes[pid]) {
            taken[pid] = true;
            if (also && also.yes) out.push({ key: key, item: it, pid: pid, score: score, box: x.slice(2, 6), n: x[6], src: src, named: named, e: e, faces: it.scan.faces, was: 'yes' });
            return;
          }
          if (score < from) { near = { pid: pid, score: score }; break; }
          taken[pid] = true;
          out.push({ key: key, item: it, pid: pid, score: score, box: x.slice(2, 6), n: x[6], src: src, named: named, e: e, faces: it.scan.faces });
          return;
        }
        // Nobody, unless the face is the sample of somebody the scene or image names - as the face a performer was created from.
        if (!nobody || it.performers.some(function (p) { return !!mine[p + '|' + src]; })) return;
        nobody.push({ key: it.key + '|' + k, item: it, near: near, box: f.slice(2, 6), n: f[6], src: src, faces: it.scan.faces,
          matches: faces[k].filter(function (m) { return !!lib.byId[String(m[0])] && !no[String(m[0])]; }).map(function (m) { return { pid: String(m[0]), score: Number(m[1]) }; }) });
      });
    });
    var byKey = function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; };
    out.sort(function (a, b) { return (b.score - a.score) || byKey(a, b); });
    // Nobody's faces: those most like one performer together, the performers by their best likeness, then the faces like no
    // one, the biggest first (the user, 2026-12-05: "should also sorted by Performers").
    if (nobody) {
      var best = {}, like = function (x) { return x.near && x.near.score >= WEAK_UNDER ? x.near : null; }, size = function (x) { return x.box[2] * x.box[3]; };
      nobody.forEach(function (x) { var m = like(x); if (m) best[m.pid] = Math.max(best[m.pid] || 0, m.score); });
      nobody.sort(function (a, b) {
        var na = like(a), nb = like(b);
        if (!na || !nb) return na ? -1 : nb ? 1 : (size(b) - size(a)) || byKey(a, b);
        if (na.pid !== nb.pid) return (best[nb.pid] - best[na.pid]) || (na.pid < nb.pid ? -1 : 1);
        return (nb.score - na.score) || byKey(a, b);
      });
    }
    return out;
  }
  var SCAN_LABELS = { add: 'Add Face ID Sample', remove: 'Remove Face ID Sample', not: 'Exclude Face ID Sample', yes: 'Confirm Performer', unyes: 'Remove Confirmation', unnot: 'Remove FID Exception' }, NOBODY = 'new', FOUND = 'found';
  var SCAN_SHOWS = [['all', 'All Entities'], ['bare', 'Entities with no Performers'], ['match', 'Entities with the Matching Performer'], ['any', 'Entities with any Performers']];
  // What a tick takes off the same hit: a performer is not both added and recorded as not there, nor added twice over.
  var SCAN_DROPS = { not: ['perf', 'yes', 'add'], yes: ['not'], perf: ['not'], add: ['not'] };
  var SCAN_KINDS_TICKED = ['perf', 'yes', 'add', 'remove', 'not', 'unyes', 'unnot'];
  var GROUP_ACTS = [['yes', SCAN_LABELS.yes], ['perf', 'Add Performer'], ['add', SCAN_LABELS.add], ['remove', SCAN_LABELS.remove], ['not', SCAN_LABELS.not]];
  // The name a performer is created under where none is asked: "GTTx_FID Unnamed-<N>", N one past the highest Stash holds
  // (the user, 2026-12-08: "Like 'GTTx_FID UnNamed-<N>' with N a unique number for the DB, preferably incrementing each time one
  // is generated"). Asked right before each create, so two in one Apply, or one in another tab, take the next. A name freed
  // by a rename of the highest is given again: nothing is kept to count with.
  var UNNAMED = 'GTTx_FID Unnamed-';
  function nextUnnamed() {
    return gqlRequest('query FIDUnnamed($f: FindFilterType, $x: PerformerFilterType) { findPerformers(filter: $f, performer_filter: $x) { performers { name } } }',
      { f: { per_page: -1 }, x: { name: { value: UNNAMED, modifier: 'INCLUDES' } } }).then(function (d) {
      var list = d && d.findPerformers && d.findPerformers.performers, max = 0;
      if (!list) throw new Error('the performers came back incomplete');
      list.forEach(function (p) {
        var name = String(p.name || ''), rest = name.slice(UNNAMED.length);
        if (name.indexOf(UNNAMED) === 0 && /^\d+$/.test(rest)) max = Math.max(max, Number(rest));
      });
      return UNNAMED + (max + 1);
    });
  }
  // A face that looks like nobody: a performer created under a generated name (`nextUnnamed`), with the face cut from the
  // picture as their profile picture and its numbers as their first sample - both in the create itself, so nobody is made
  // without them - then added to the scene or image. Resolves to { changed, line, p, sample }. Two performers of one name
  // Stash refuses: the create fails, is said, and its tick stays.
  // Undo History: the create is recorded as a create (`pass.made`), the add as `addPerformer` does.
  function createFrom(j, pass) {
    var x = j.hit, it = x.item;
    return scanFace(x, true).then(function (f) {
      return nextUnnamed().then(function (name) { return [f, name]; });
    }).then(function (got) {
      var f = got[0], sample = { e: encodeVec(f.vec), src: x.src, at: today() }, cf = {}, input = { name: got[1], custom_fields: cf };
      cf[FIELD] = formatSamples([sample], null);
      if (f.image) input.image = f.image;
      return gqlRequest('mutation FIDCreatePerformer($input: PerformerCreateInput!) { performerCreate(input: $input) { id name disambiguation image_path custom_fields tags { id name } } }',
        { input: input }).then(function (d) {
        var p = d && d.performerCreate;
        if (!p || !p.id) throw new Error('Stash named no new performer');
        pass.made('performers', p.id, p.name);
        if ((p.custom_fields || {})[FIELD] !== cf[FIELD]) throw new Error(performerLabel(p) + ' was created, but "' + FIELD + '" does not read back as it was written');
        return { p: p, sample: sample };
      });
    }).then(function (r) {
      return addPerformer(it.type, it.id, r.p, pass).then(function () { return { changed: true, line: 'Created.', p: r.p, sample: r.sample }; }, function (e) {
        throw new Error(performerLabel(r.p) + ' stands, with this face as a sample, but is not on the ' + ENTITIES[it.type].label.toLowerCase() + ' (' +
          String((e && e.message) || e).replace(/\.$/, '') + '): Apply again adds them');
      });
    });
  }
  var SCAN_ACTS = {
    'new': createFrom,
    perf: function (j, pass) { return addPerformer(j.hit.item.type, j.hit.item.id, j.p, pass); },
    add: function (j, pass) { var kept = keptVec(j.hit); return (kept ? Promise.resolve(kept) : scanFace(j.hit)).then(function (vec) { return saveSample(j.p.id, vec, j.hit.src, pass); }); },
    remove: function (j, pass) { return removeSample(j.p.id, j.hit.e, pass); },
    not: function (j, pass) { return scanLine(j, pass, NOT_FIELD, true); },
    yes: function (j, pass) { return scanLine(j, pass, YES_FIELD, true); },
    unnot: function (j, pass) { return scanLine(j, pass, NOT_FIELD, false); },
    unyes: function (j, pass) { return scanLine(j, pass, YES_FIELD, false); }
  };
  // The performer's line for this picture's place, added to one of the two lists or taken off it.
  function scanLine(j, pass, field, add) {
    var it = j.hit.item, pid = String(j.p.id), place = scanPlace(it.type);
    function is(x) { return x.id === pid && (!x.at || x.at === place); }
    return writeNot(it.type, it.id, function (list) {
      var has = list.some(is);
      return add ? (has ? null : list.concat([{ id: pid, name: performerName(j.p), at: place }])) : (has ? list.filter(function (x) { return !is(x); }) : null);
    }, pass, field);
  }
  function ScanRun() {
    var self = this, kinds = scanKinds();
    this.kinds = kinds;
    this.lib = null;
    this.ready = true;        // the models load when Scan, Build Gallery or Apply needs them, not at the open
    this.building = false;
    this.scanning = false;
    this.applying = false;
    this.stopScan = false;
    this.scope = { image: kinds.image, scene: kinds.scene, named: true, bare: true, again: false, reread: false };
    this.from = SCAN_FROM;
    this.only = false;        // the Ticked filter
    this.show = 'all';        // which hits are listed, by who their scene or image names
    this.find = '';           // the name typed: only the performers it is in
    this.also = { yes: false, no: false };   // the hits a silent addition or an exception settled are listed as well
    this.fresh = [];          // the faces kept by the Apply under way: the scanned pictures are compared with them at its end
    this.asOf = {};           // face key -> the performer picked for a face of nobody to be kept as a sample of; '' where the box was emptied
    this.items = {};          // key -> every scene and image read: those scanned before, and what the last scan had in scope
    this.hits = [];
    this.groups = [];
    this.ticks = {};          // hit key | kind -> the change Apply writes
    this.seen = {};           // hit key -> listed once: a tick made for the user is made once
    this.held = {};           // hit key -> its sample was kept in this dialog
    this.nobody = [];         // the faces that look like nobody, as listed
    this.waiting = null;      // the never scanned, as Stash counts them: { image: { named, bare }, scene: { named, bare } }
    this.created = {};        // face key -> a performer was created from it, or it was added to one made here
    this.folded = {};
    this.more = {};
    this.shown = LIST;
    this.progress = null;
    this.notes = [];
    this.closed = false;
    injectStyle();
    this.backdrop = el('div', 'fid-backdrop');
    this.modal = el('div', 'fid-modal fid-review fid-scan');
    var head = el('div', 'fid-head');
    var title = head.appendChild(el('div', 'fid-title', PLUGIN_SHORT_NAME + ' - ' + TASK_SCAN_TITLE));
    var note = head.appendChild(el('div', 'fid-note', 'Reads each scene\'s cover and each image' +
      ', finds the faces in it, and lists the performers they look most like, a group a performer, then the faces that look like nobody yet. ' +
      'A scan writes what it finds into the "' + SCAN_FIELD + '" custom field of each scene and image it reads, so no picture is read twice; that sets their Updated At to now. ' +
      'Nothing else in your Stash library is changed until you tick changes and press Apply.'));
    // Folded away under the title as the other dialogs' (the user, 2026-12-05: "Make Scan for face ID dialog description collapsable, like others").
    C.foldDesc(title, [note], 'fid scan');
    this.notesEl = el('div', 'fid-notes');
    head.appendChild(this.notesEl);
    this.modal.appendChild(head);
    var body = el('div', 'fid-planbody fid-review-body');
    body.appendChild(galleryControls(this));
    var opts = el('div', 'fid-scan-opts');
    this.boxes = {};
    [['image', 'Images', 'On, each image is scanned; an animated GIF in up to five of its frames.'], ['scene', 'Scene Covers', 'On, each scene\'s cover is scanned.'],
      ['named', 'Entities with any Performers', 'On, the scenes and images that name a performer are scanned: for one missing beside them, and for samples of those they name.'],
      ['bare', 'Entities with no Performers', 'On, the scenes and images that name nobody are scanned.'],
      ['again', 'Also Those Scanned Before', 'Ticked, a scene or image scanned before is compared again with the faces kept now - for a gallery that has grown - from the numbers its scan kept of each face: ' +
        'no picture is read for it, and its results are written again only where they changed. One scanned before those numbers were kept is read again. Off, it is left as it is.'],
      ['reread', 'Read Their Pictures Again', 'Ticked with Also Those Scanned Before, each of those is read again as at its first scan, a few seconds a picture on a processor: for a cover or an image changed since. ' +
        'Off while Also Those Scanned Before is unticked.']].forEach(function (o) {
      var label = el('label', 'fid-scan-opt'), box = el('input');
      box.type = 'checkbox';
      box.checked = !!self.scope[o[0]];
      // A kind switched off in the settings has no tick.
      if (kinds[o[0]] === false) label.hidden = true;
      label.title = o[2] + ' It steers the next scan, and is not kept.';
      box.addEventListener('change', function () { self.scope[o[0]] = !!box.checked; self.renderScan(); });
      label.appendChild(box);
      label.appendChild(el('span', '', ' ' + o[1]));
      self.boxes[o[0]] = box;
      opts.appendChild(label);
      // What is scanned is a filter; how it is scanned - again, read again - stays a tick.
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (o[0] !== 'again' && o[0] !== 'reread' && C.filterTick) C.filterTick(label, box);
    });
    this.scanBtn = button('Scan' + pressDots('write'), 'fid-scan-go');
    this.scanBtn.className = this.scanBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.scanBtn.addEventListener('click', function () {
      if (self.scanBtn.disabled) return;
      if (self.scanning) { self.stopScan = true; self.renderScan(); } else if (pressTwice(self, self.scanBtn, 'write', 'scan')) self.scan();
    });
    opts.appendChild(this.scanBtn);
    // What a press would take up, as the ticks stand (the user, 2026-12-08: "next to the [Scan] button: -the total number of Images remaining to be scanned").
    this.waitEl = el('span', 'fid-rev-count fid-scan-waiting', '');
    opts.appendChild(this.waitEl);
    body.appendChild(opts);
    var view = el('div', 'fid-scan-opts'), from = el('label', 'fid-scan-opt'), fromBox = el('input', 'text-input form-control fid-pct fid-scan-from');
    fromBox.type = 'number'; fromBox.min = '0'; fromBox.max = '100'; fromBox.step = '1'; fromBox.value = String(SCAN_FROM);
    from.title = 'The score a match needs to be listed, in percent: ' + SCAN_FROM + ' unless you change it. Lower lists more hits and more wrong ones. ' +
      'It changes this list alone, and is not kept.';
    fromBox.addEventListener('input', function () {
      var v = Number(fromBox.value);
      self.from = fromBox.value.trim() === '' || !isFinite(v) ? SCAN_FROM : Math.min(100, Math.max(0, v));
      fromTop(self);
      self.suggest();
    });
    from.appendChild(el('span', '', 'Show From '));
    from.appendChild(fromBox);
    from.appendChild(el('span', '', ' %'));
    view.appendChild(el('span', 'fid-rev-flabel', 'Filters:'));
    view.appendChild(from);
    // Which hits are listed, by who their scene or image names (the user, 2026-12-05: "filters to show only entities with no
    // perf, matching perf, with some perf"; "My pick also: one box").
    var showLab = el('label', 'fid-scan-opt'), showBox = el('select', 'input-control form-control fid-scan-show');
    SCAN_SHOWS.forEach(function (o) { var op = el('option', '', o[1]); op.value = o[0]; showBox.appendChild(op); });
    showBox.value = this.show;
    showLab.title = '# Which hits are listed\nAll Entities: every hit. Entities with no Performers: the hits in a scene or image that names nobody. ' +
      'Entities with the Matching Performer: the hits whose scene or image names the performer the face looks like. Entities with any Performers: the hits in one that names somebody, ' +
      'that performer or another.\n\nNobody Yet follows it, except that no face there has a matching performer.\n---\nIt changes this list alone, and is not kept.';
    showBox.addEventListener('change', function () { self.show = showBox.value; fromTop(self); self.render(); });
    showLab.appendChild(el('span', '', 'In '));
    showLab.appendChild(showBox);
    view.appendChild(showLab);
    var only = el('label', 'fid-scan-opt'), onlyBox = el('input', 'fid-scan-only');
    onlyBox.type = 'checkbox';
    only.title = 'Ticked, only the hits with a tick are listed: what Apply will write. It changes this list alone, and is not kept.';
    onlyBox.addEventListener('change', function () { self.only = !!onlyBox.checked; fromTop(self); self.render(); });
    only.appendChild(onlyBox);
    only.appendChild(el('span', '', ' Ticked'));
    view.appendChild(only);
    // What a record settled is out of the list unless asked for (the user, 2026-12-05: "The hit is not listed again, unless a []
    // Show silent additions filter ... [] Show exceptions should also be available as a filter").
    [['yes', 'Confirmed Performers', 'fid-scan-also-yes', 'On, the hits you settled with Confirm Performer are listed as well, each with Remove Confirmation.'],
      ['no', 'Exceptions', 'fid-scan-also-no', 'On, the hits you settled with Exclude Face ID Sample are listed as well, each with Remove FID Exception.']].forEach(function (o) {
      var lab = el('label', 'fid-scan-opt'), b = el('input', o[2]);
      b.type = 'checkbox';
      lab.title = o[3] + ' It changes this list alone, and is not kept.';
      b.addEventListener('change', function () { self.also[o[0]] = !!b.checked; fromTop(self); self.suggest(); });
      lab.appendChild(b);
      lab.appendChild(el('span', '', ' ' + o[1]));
      view.appendChild(lab);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(lab, b);
    });
    var findLab = el('label', 'fid-scan-opt'), findBox = el('input', 'text-input form-control fid-rev-namebox fid-scan-find');
    findBox.type = 'text';
    findBox.placeholder = 'Name or alias';
    findLab.title = '# Name or alias\nLists the performers whose name, disambiguation or an alias contains what you type, in any case, and under Nobody Yet the faces most like one of them; ' +
      'empty lists everybody.\n---\nIt changes this list alone, and is not kept.';
    findBox.addEventListener('input', function () { self.find = findBox.value; fromTop(self); self.render(); });
    findLab.appendChild(findBox);
    view.appendChild(findLab);
    body.appendChild(view);
    this.tallyEl = el('div', 'fid-review-tally', SCAN_READING);
    body.appendChild(this.tallyEl);
    this.listEl = el('div', 'fid-review-list');
    body.appendChild(this.listEl);
    this.modal.appendChild(body);
    var foot = el('div', 'fid-foot');
    this.applyBtn = button('Apply' + pressDots('write'), 'fid-apply');
    this.applyBtn.className = this.applyBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.applyBtn.addEventListener('click', function () { if (!self.applyBtn.disabled && pressTwice(self, self.applyBtn, 'write', 'apply')) self.apply(); });
    foot.appendChild(this.applyBtn);
    this.closeBtn = button('Close', 'fid-close');
    this.closeBtn.addEventListener('click', function () { if (self.applying) { self.stopAsked = true; self.renderScan(); } else self.close(); });
    foot.appendChild(this.closeBtn);
    this.statusEl = el('span', 'fid-progress', '');
    foot.appendChild(this.statusEl);
    // At the footer's right, as Group Organizer's (the user, 2026-12-05: "[Collapse All] [Expand All] buttons at the bottom right of the dialog").
    foot.appendChild(el('span', 'fid-spacer'));
    [['Expand All', false, '# Open Performers Found, every performer\'s group and Nobody Yet\n---\nOnly the view changes.'],
      ['Collapse All', true, '# Fold Performers Found, every performer\'s group and Nobody Yet\nThe list is then its two headings; Performers Found, opened, is a line a performer.\n---\nOnly the view changes: a folded hit is still written as it is ticked.']].forEach(function (o) {
      var b = button(o[0], 'fid-scan-fold-all');
      b.title = o[2];
      b.addEventListener('click', function () {
        self.groups.forEach(function (g) { self.folded[g.pid] = o[1]; });
        self.folded[NOBODY] = self.folded[FOUND] = o[1];
        self.render();
      });
      foot.appendChild(b);
    });
    // The selection pair closes the footer (the user, 2026-12-05: "Add [Unselect All] [Select All] buttons in Scen For Face ID.
    // Select All selects Add Performer and Add Face ID sample (and implicitely Comfirm Performer)"; its reach, "only the hits
    // listed"; of a hit ticked Exclude Face ID Sample left as it is, "OK, make sure the tooltip has that info").
    this.noneBtn = button('Unselect All', 'fid-scan-none-all');
    this.noneBtn.addEventListener('click', function () { if (self.noneBtn.disabled) return; self.ticks = {}; self.render(); });
    foot.appendChild(this.noneBtn);
    this.allBtn = button('Select All', 'fid-scan-all');
    this.allBtn.addEventListener('click', function () { if (self.allBtn.disabled) return; self.selectAll(); self.render(); });
    foot.appendChild(this.allBtn);
    this.modal.appendChild(foot);
    this.backdrop.appendChild(this.modal);
    document.body.appendChild(this.backdrop);
    wireEscape(this, 'fid');
    _scan = this;
    this.render();
    this.read();
  }
  ScanRun.prototype.say = WhoRun.prototype.say;
  ScanRun.prototype.renderNotes = WhoRun.prototype.renderNotes;
  ScanRun.prototype.renderGallery = WhoRun.prototype.renderGallery;
  ScanRun.prototype.buildGallery = ReviewRun.prototype.buildGallery;
  // Called as a gallery build adds faces, and by the return-to-tab read: the hits follow the library as it is now.
  ScanRun.prototype.score = function () { this.suggest(); };
  // The performers, then every scene and image a scan wrote its field on: what was found before is listed with no picture read.
  ScanRun.prototype.read = function () {
    var self = this, stopped = function () { return self.closed; }, was = [{ field: SCAN_FIELD, modifier: 'NOT_NULL' }];
    return Promise.all([loadLibrary(), scanOuts()]).then(function (r) {
      var lib = r[0];
      if (self.closed) return null;
      self.outs = r[1];
      self.lib = lib;
      self.count();
      if (lib.unkept) self.say('WARN', 'This browser keeps no gallery (' + lib.unkept + '), so the faces of performers\' profile pictures are not here: only the samples are.');
      self.finding = true;
      // Both lists at once: each first page gives its total, so the line can say what is left of the whole.
      var pr = self.found = { n: { scene: 0, image: 0 }, t: { scene: null, image: null }, at: nowMs() };
      var step = function (t) { return function (n, total) { if (self.closed) return; pr.n[t] = n; pr.t[t] = total; self.renderScan(); }; };
      self.render();
      return Promise.all([scanList('scene', { custom_fields: was }, stopped, step('scene'), self.outs),
        scanList('image', { custom_fields: was }, stopped, step('image'), self.outs)]).then(function (both) { return both[0].concat(both[1]); }).then(function (list) {
        self.finding = false;
        if (self.closed) return;
        list.forEach(function (it) { if (!self.items[it.key]) self.items[it.key] = it; });
        self.suggest();
      }, function (e) {
        self.finding = false;
        if (self.closed) return;
        self.say('ERROR', 'What was scanned before could not be read (' + ((e && e.message) || e) + '). A scan reads it again.');
        self.render();
      });
    }, function (e) {
      if (self.closed) return;
      self.libFailed = true;
      self.say('ERROR', 'The performers could not be read (' + ((e && e.message) || e) + '). Close and try again.');
      self.render();
    });
  };
  ScanRun.prototype.scan = function () {
    var self = this, lib = this.lib, sc = this.scope;
    if (!lib || this.scanning || this.building || this.applying || !(sc.scene || sc.image) || !(sc.named || sc.bare)) return;
    this.scanning = true;
    this.stopScan = false;
    this.progress = { done: 0, total: 0, failed: 0, reading: 'Reading what to scan…' };
    this.render();
    var stopped = function () { return self.stopScan || self.closed; }, queue = [], chain = Promise.resolve();
    var filter = sc.named && sc.bare ? {} : { performer_count: { value: 0, modifier: sc.bare ? 'EQUALS' : 'GREATER_THAN' } };
    // Held for the scan, renewed at each write, so a sibling that reacts to saves knows these are a plugin's.
    var lease = C.lease(PLUGIN_ID, 'Face Identifier (scan)', LEASE_TTL_MS);
    ['image', 'scene'].filter(function (t) { return sc[t]; }).forEach(function (t) {
      chain = chain.then(function () {
        return scanList(t, filter, stopped, function (n, total) {
          if (self.closed) return;
          lease.renew();
          self.progress.reading = 'Reading what to scan… ' + n + ' of ' + plural(total, t) + ' listed.';
          self.renderScan();   // the line alone: the whole list drawn again at each page made its pictures flicker (the user, 2026-12-10)
        }, self.outs);
      }).then(function (list) {
        list.forEach(function (it) {
          // The same object as before where there was one: a tick made earlier holds it.
          it = self.items[it.key] = Object.assign(self.items[it.key] || {}, it);
          if (it.url && !it.out && (sc.again || !it.scan)) queue.push(it);
        });
      });
    });
    chain.then(function () {
      self.progress = { done: 0, total: queue.length, failed: 0, at: nowMs() };
      if (!queue.length || stopped()) return null;
      self.suggest();
      // A picture scanned before is compared again from the numbers kept of its faces, unless it is to be read: the models are
      // loaded only where a picture is.
      var compared = function (it) { return !!it.scan && !sc.reread && scanKept(it); };
      return Promise.resolve(queue.every(compared) ? null : eng().load()).then(function (info) {
        if (!self.closed && info) (info.notes || []).forEach(function (t) { if (!self.notes.some(function (n) { return n[1] === t; })) self.say('WARN', t); });
        function next() {
          var it = stopped() ? null : queue.shift();
          if (!it) return null;
          return (compared(it) ? Promise.resolve().then(function () {
            var again = scanAgain(it, lib.rows);
            if (!again) throw new Error('the numbers kept of a face cannot be read: scan with Read Their Pictures Again ticked');
            return JSON.stringify(again.hits) === JSON.stringify(it.scan.hits) ? null : again;
          }) : scanOne(it, lib.rows)).then(function (part) { lease.renew(); return part ? scanWrite(it, part) : null; }).then(null, function (e) {
            self.progress.failed++;
            self.progress.why = (e && e.message) || String(e);
          }).then(function () {
            self.progress.done++;
            if (self.closed) return null;
            if (self.progress.done % PAGE) { self.renderScan(); return next(); }
            self.suggest();
            // A comparison reads nothing, so the page is let draw between two lots of them.
            return new Promise(function (res) { later(res); }).then(next);
          });
        }
        return next();
      });
    }).then(function () {
      lease.release();
      self.scanning = false;
      if (self.closed) return;
      var pr = self.progress;
      self.count();
      if (pr.failed) self.say('WARN', plural(pr.failed, 'picture') + ' could not be read or written and ' + (pr.failed === 1 ? 'is' : 'are') + ' left for the next scan - the last: ' + pr.why + '.');
      self.suggest();
    }, function (e) {
      lease.release();
      self.scanning = false;
      if (self.closed) return;
      if (e && e.needModels) self.needModels = function () { self.scan(); };
      self.count();
      self.say('ERROR', 'The scan stopped: ' + ((e && e.message) || e));
      self.suggest();
    });
  };
  ScanRun.prototype.stage = function (x, kind) {
    var E = ENTITIES[x.item.type], p = this.lib.byId[x.pid], name = kind === 'perf' ? 'Add Performer to ' + E.label : SCAN_LABELS[kind];
    // Beside Add Performer the entity's own list is the record; where it names them already, the sample is.
    if (kind === 'yes' && (this.ticks[x.key + '|perf'] || (x.named && (this.ticks[x.key + '|add'] || x.e)))) return;
    this.ticks[x.key + '|' + kind] = { key: x.key + '|' + kind, kind: kind, hit: x, p: p, label: name + ', ' + performerLabel(p) + ', ' + entityLabel(x.item.type, x.item, x.item.id) };
    if (kind === 'perf' || kind === 'add') this.confirmFix(x);
  };
  // Confirm Performer follows the other two (the user, 2026-12-05: "With Add Performer, or Add Face ID ticked, ticks-it automatically
  // disabled"): either says the face is theirs. Beside Add Performer no line is written, the entity then naming them; with Add
  // Face ID Sample alone the line is. Called after a tick of the two is set or taken off.
  // A sample kept of a hit whose scene or image names the performer says it as well.
  ScanRun.prototype.implied = function (x) { return scanOffers(x, 'yes') && (!!this.ticks[x.key + '|perf'] || !!this.ticks[x.key + '|add'] || (x.named && !!x.e)); };
  ScanRun.prototype.confirmFix = function (x) {
    var t = this.ticks, yes = x.key + '|yes';
    if (!scanOffers(x, 'yes')) return;
    if (t[x.key + '|perf'] || (x.named && t[x.key + '|add'])) delete t[yes];
    else if (t[x.key + '|add']) { if (!t[yes]) { this.stage(x, 'yes'); t[yes].auto = true; } }
    else if (t[yes] && t[yes].auto) delete t[yes];   // ticked for the sample alone, it goes with it
  };
  ScanRun.prototype.busy = function () { return this.applying || this.scanning || this.building; };
  // How many more samples a performer can take, by those kept. No tick is held back by it (the user, 2026-12-06: "should
  // only be disabled when it is already taken for that hit ... select them all and let the operation fail once the maximum
  // is reached"): ticked past the room, Apply writes them best first until the performer is full and says the rest, which
  // stay ticked. Only the performer's-line button asks first, with how many fit (`roomAsk`).
  ScanRun.prototype.roomKept = function (pid) {
    var n = 0;
    this.lib.rows.forEach(function (r) { if (r.kind === 'sample' && r.id === pid) n++; });
    return SAMPLE_CAP - n;
  };
  // Add Face ID Sample ticked with an Add Performer, where the hit offers it; true where it now is.
  ScanRun.prototype.withSample = function (x) {
    var key = x.key + '|add';
    if (this.ticks[key]) return true;
    if (!scanOffers(x, 'add')) return false;
    this.stage(x, 'add');
    return true;
  };
  // Select All: Add Performer and Add Face ID Sample ticked on every hit listed that offers them - folded or not, none behind
  // a Show More - with Confirm Performer following as by hand. A hit ticked Exclude Face ID Sample is left as it is.
  // `dry`: how many ticks it would make, making none.
  ScanRun.prototype.selectAll = function (dry) {
    var self = this, t = this.ticks, hits = [], n = 0;
    if (!this.lib || this.finding) return 0;
    this.listed().groups.slice(0, this.shown).forEach(function (v) { hits = hits.concat(v.hits.slice(0, self.more[v.g.pid] || LIST)); });
    hits.sort(function (a, b) { return b.score - a.score; }).forEach(function (x) {
      if (t[x.key + '|not']) return;
      ['perf', 'add'].forEach(function (kind) {
        if (t[x.key + '|' + kind] || !scanOffers(x, kind)) return;
        if (!dry) self.stage(x, kind);
        n++;
      });
    });
    return n;
  };
  ScanRun.prototype.tickedHit = function (x) { var t = this.ticks; return SCAN_KINDS_TICKED.some(function (k) { return !!t[x.key + '|' + k]; }); };
  // The hits as they stand, grouped by performer, best first. A hit new to this dialog whose scene or image names its
  // performer has Add Face ID Sample ticked for the user (2026-12-03), whatever room the performer has (2026-12-06).
  ScanRun.prototype.suggest = function () {
    var self = this, lib = this.lib, by = {}, count = {}, nobody = [], open = {};
    this.groups = [];
    this.hits = lib ? scanHits(Object.keys(this.items).map(function (k) { return self.items[k]; }), lib, this.from / 100, this.held, nobody, this.also) : [];
    this.nobody = nobody.filter(function (x) { return !self.created[x.key]; });
    // A create ticked on a face that is no longer listed as nobody's - Show From was lowered - is dropped: what is not shown is not written.
    this.nobody.forEach(function (x) { open[x.key] = true; });
    Object.keys(this.ticks).forEach(function (k) { if (self.ticks[k].kind === NOBODY && !open[self.ticks[k].hit.key]) delete self.ticks[k]; });
    if (lib) lib.rows.forEach(function (r) { if (r.kind === 'sample') count[r.id] = (count[r.id] || 0) + 1; });
    this.hits.forEach(function (x) {
      if (!by[x.pid]) self.groups.push(by[x.pid] = { pid: x.pid, p: lib.byId[x.pid], hits: [], samples: count[x.pid] || 0 });
      by[x.pid].hits.push(x);
      if (self.seen[x.key]) return;
      self.seen[x.key] = true;
      if (x.named && !x.e && !x.was) self.stage(x, 'add');
    });
    this.render();
  };
  // The Scan and Apply buttons, the boxes that steer a scan and the line saying where it is.
  // The never scanned, counted again: at the open, and after a scan or an Apply. A count that fails leaves the line without it, and says so in the log.
  ScanRun.prototype.count = function () {
    var self = this;
    if (!this.outs) return;
    scanWaiting(this.outs).then(function (w) { self.waiting = w; }, function (e) {
      self.waiting = null;
      var t = 'The pictures never scanned could not be counted (' + ((e && e.message) || e) + '), so their counts show "…" until a scan or an Apply counts them again.';
      if (!self.closed && !self.notes.some(function (n) { return n[1] === t; })) self.say('WARN', t);
    }).then(function () { if (!self.closed) self.renderScan(); });
  };
  // What stands scanned and what Scan would take up, a kind ticked, as the ticks stand (the user, 2026-12-08: "the total number
  // of Scanned Images over the total number Scannable Images ... To be scanned means both to be read and to be compared ... All
  // of those depend of course on what other settings are ticked"): the scanned from this dialog's own list, the never scanned
  // from Stash's counts - "…" until they are read.
  ScanRun.prototype.reach = function () {
    var self = this, sc = this.scope, w = this.waiting, parts = [], left = [], rows = [];
    [['image', 'Image'], ['scene', 'Scene Cover']].forEach(function (k) {
      var t = k[0], scanned = 0, kept = 0;
      if (!sc[t] || self.kinds[t] === false) return;
      Object.keys(self.items).forEach(function (key) {
        var it = self.items[key];
        if (it.type !== t || it.out || !it.scan || !(it.performers.length ? sc.named : sc.bare)) return;
        scanned++;
        if (scanKept(it)) kept++;
      });
      var never = w ? (sc.named ? w[t].named : 0) + (sc.bare ? w[t].bare : 0) : null, compare = sc.again && !sc.reread ? kept : 0;
      var read = never === null ? null : never + (sc.again ? scanned - compare : 0);
      parts.push('Scanned ' + k[1] + 's: ' + scanned + ' of ' + (never === null ? '…' : scanned + never));
      left.push(read === null ? 'Unscanned ' + k[1] + 's: …' : plural(read + compare, 'Unscanned ' + k[1]));
      rows.push(k[1] + 's to read :: ' + (read === null ? '…' : read), k[1] + 's to compare again :: ' + compare);
    });
    return { line: parts.join(' · '), left: left.join(' · '), rows: rows };
  };
  ScanRun.prototype.renderScan = function () {
    var self = this, lib = this.lib, sc = this.scope, pr = this.progress, b = this.scanBtn, keys = Object.keys(this.items), n = Object.keys(this.ticks).length;
    var why = !lib ? (this.libFailed ? 'The performers could not be read: close and try again.' : 'The performers are still being read.')
      : this.building ? 'Stop the gallery build first.' : this.applying ? 'The changes are being written.' : !(sc.scene || sc.image) ? (this.kinds.image && this.kinds.scene ? 'Turn Images or Scene Covers on first.' : this.kinds.image ? 'Turn Images on first.'
          : this.kinds.scene ? 'Turn Scene Covers on first.' : 'Scan Images and Scan Scene Covers are both off in this plugin\'s settings: turn one on first.')
        : !(sc.named || sc.bare) ? 'Turn Entities with any Performers or Entities with no Performers on first.' : '';
    if (this.scanning) setText(b, 'Stop'); else if (!/^Press again/.test(b.textContent)) setText(b, 'Scan' + pressDots('write'));
    b.disabled = !this.scanning && !!why;
    b.title = this.scanning ? 'Stop the scan after the picture under way. What it wrote stays, and the next scan picks up where this one stopped.'
      : why || '# Scan\nReads the pictures in scope that were not scanned before, and lists who their faces look like. About a tenth of a second a picture on a fast graphics card, ' +
        'a few seconds on a processor.\n---\nWrites what it finds into the "' + SCAN_FIELD + '" custom field of each scene and image it reads, which sets their Updated At to now, ' +
        'and nothing else. Not in Undo History: a scan writes the field again.\n\nA scene or image carrying the tag, or with a value in the custom field, that this plugin\'s settings name is left out.';
    ['image', 'scene', 'named', 'bare', 'again'].forEach(function (k) { self.boxes[k].disabled = self.scanning; });
    this.boxes.reread.disabled = this.scanning || !sc.again;
    var scanned = 0, out = 0;
    keys.forEach(function (k) { if (self.items[k].out) out++; else if (self.items[k].scan) scanned++; });
    var left = this.scanning && pr && pr.at ? leftText(pr.total - pr.done, pr.done, nowMs() - pr.at) : '', kept = lib && !this.finding ? this.listed().groups.length : 0;
    closeGreen(this);
    var reach = this.reach();
    setText(this.waitEl, !lib || this.finding || this.scanning ? '' : reach.left);
    this.waitEl.title = '# What Scan would take up, as the ticks stand\n' + reach.rows.join('\n') + '\n---\n' +
      'To read: never scanned - or scanned before, with Read Their Pictures Again ticked - so its picture is read.\n\n' +
      'To compare again: scanned before, and compared with the faces kept now from the numbers its scan kept, no picture read. Only with Also Those Scanned Before ticked.\n\n' +
      'A scene or image left out by the exclusion tag or field is not counted.';
    setText(this.tallyEl, !lib ? (this.libFailed ? 'The performers could not be read.' : SCAN_READING)
      : this.finding ? scanReadingText(this.found, nowMs())
        : this.scanning && pr && pr.reading ? pr.reading
          : !keys.length ? (reach.line ? reach.line + '. ' : '') + 'Nothing is scanned yet: press Scan.'
            : (this.scanning ? scanned + ' of ' + plural(keys.length - out, 'picture') + ' scanned' : reach.line || 'Neither Images nor Scene Covers is on') + (out ? ', ' + out + ' left out by the exclusion tag or field' : '') + (this.scanning ? ' - scanning…' + (left ? ' ' + left : '') : '') +
              (pr && pr.failed ? ' (' + pr.failed + ' not read)' : '') + '; ' + plural(this.hits.length, 'hit') + ' from ' + this.from + '% for ' + plural(this.groups.length, 'performer') + (kept !== this.groups.length ? ' (' + kept + ' kept by the filters' + (kept > this.shown ? ', ' + this.shown + ' shown' : '') + ')' : kept > this.shown ? ' (' + this.shown + ' shown)' : '') + (this.nobody.length ? ', ' + plural(this.nobody.length, 'face') + ' of nobody yet' : '') + ', ' + n + ' ticked.' +
              (lib.pending.length ? ' ' + plural(lib.pending.length, 'performer image') + ' not in the gallery yet: Build Gallery, above, reads ' + (lib.pending.length === 1 ? 'it' : 'them') + '.' : ''));
    busyMark(this, this.scanning || this.applying || !!this.finding || (!lib && !this.libFailed), this.tallyEl);
    var a = this.applyBtn, off = this.applying ? 'The changes are being written.' : this.scanning ? 'Stop the scan first.' : this.building ? 'Stop the gallery build first.' : !n ? 'Tick a change on a hit or a face first.' : '';
    if (!/^Press again/.test(a.textContent) || off) setText(a, (n ? 'Apply ' + plural(n, 'Change') : 'Apply') + pressDots('write'));
    a.disabled = !!off;
    a.title = off || '# Apply the ticked changes\nWrites the ' + plural(n, 'ticked change') + ' to Stash, one after the other, each read again right before it. Stop ends them between two.\n\n' +
      'Undo History records them as one run. A change that fails stays ticked.\n\nA face kept by it - a sample, or a new performer\'s first - is then compared with the faces of every picture scanned, ' +
      'and the scan results that changes are written again, as a scan writes them.';
    var more = this.applying ? 0 : this.selectAll(true);
    this.noneBtn.disabled = this.applying || !n;
    this.noneBtn.title = this.applying ? 'The changes are being written.' : !n ? 'Nothing is ticked.' : '# Untick every change\nEvery tick of this dialog, those a filter hides too.\n---\nNothing is written.';
    this.allBtn.disabled = !more;
    this.allBtn.title = this.applying ? 'The changes are being written.' : !more ? 'No hit listed has an Add Performer or an Add Face ID Sample left to tick.'
      : '# Tick Add Performer and Add Face ID Sample on every hit listed\nOn each hit listed that offers them, folded or not, and on none behind a Show More: ' + plural(more, 'tick') + ' now. ' +
        'Confirm Performer follows, as when you tick them by hand. Add Face ID Sample is ticked on every one: past ' + SAMPLE_CAP + ' samples a performer, Apply keeps the best scores first and refuses the rest, which stay ticked.\n\n' +
        'A hit ticked Exclude Face ID Sample is left as it is, and so are the faces under Nobody Yet and every Remove tick.\n---\nNothing is written until you press Apply.';
    setText(this.closeBtn, this.applying ? 'Stop' : 'Close');
    this.closeBtn.disabled = this.applying && !!this.stopAsked;
    this.closeBtn.title = !this.applying ? 'Close this dialog. A scan stops after the picture under way; what it wrote stays, and what is ticked is dropped.'
      : this.stopAsked ? 'Stopping after the write under way.' : 'Stop after the write under way. What is written stays written, and is in Undo History.';
  };
  ScanRun.prototype.render = function () {
    var list = this.listEl;
    this.renderNotes();
    this.renderGallery();
    this.renderScan();
    while (list.firstChild) list.removeChild(list.firstChild);
    if (!this.lib || this.finding) return;
    var v = this.listed(), groups = v.groups, none = v.none, narrowed = this.show !== 'all' || !!String(this.find || '').trim();
    if (!groups.length && (this.only || narrowed ? !none.length : Object.keys(this.items).length)) {
      list.appendChild(el('div', 'fid-quiet', narrowed ? 'No hit is kept by the filters above.' : this.only ? 'No hit is ticked.' : this.scanning ? 'No hit yet.'
        : 'No hit from ' + this.from + '%: lower Show From to list weaker matches.'));
    }
    if (groups.length) list.appendChild(this.foundEl(groups));
    if (none.length) list.appendChild(this.nobodyEl(none));
  };
  // What the view's filters keep: each performer's group with the hits of it they keep, and the faces of nobody.
  ScanRun.prototype.listed = function () {
    var self = this, show = this.show, find = String(this.find || '').trim().toLowerCase(), groups = [];
    function has(p) { return !find || (!!p && [p.name, p.disambiguation].concat(p.alias_list || []).some(function (t) { return String(t || '').toLowerCase().indexOf(find) >= 0; })); }
    function kind(it, match) { return show === 'bare' ? !it.performers.length : show === 'any' ? it.performers.length > 0 : show === 'match' ? match : true; }
    this.groups.forEach(function (g) {
      if (!has(g.p)) return;
      var hits = g.hits.filter(function (x) { return kind(x.item, x.named) && (!self.only || self.tickedHit(x)); });
      if (hits.length) groups.push({ g: g, hits: hits });
    });
    return { groups: groups, none: this.nobody.filter(function (x) {
      return kind(x.item, false) && (!self.only || !!self.ticks[x.key + '|' + NOBODY] || x.item.performers.some(function (q) { return !!self.ticks[x.key + '|' + q + '|add']; })) && (!find || (!!x.near && x.near.score >= WEAK_UNDER && has(self.lib.byId[x.near.pid])));
    }) };
  };
  // A heading that folds what is under it, drawn as the suite draws one - an arrow before it, the whole line pressed (the
  // user, 2026-12-05: "The Collapse and Expand are litteral. I don't think that the UX/UI GTTx standard"). A link, a tick or
  // a button on the line keeps its own press.
  ScanRun.prototype.foldHead = function (key, cls, tip) {
    var self = this, folded = !!this.folded[key], head = el('div', 'fid-scan-head gttx-fold' + (cls ? ' ' + cls : ''));
    head.appendChild(el('span', 'gttx-twisty', folded ? '▸' : '▾'));
    head.addEventListener('click', function (ev) {
      var t = ev && ev.target, tag = t && t.tagName ? String(t.tagName).toLowerCase() : '';
      if (tag === 'a' || tag === 'input' || tag === 'label' || tag === 'button') return;
      self.folded[key] = !folded;
      self.render();
    });
    return C.foldable(head, !folded, tip);
  };
  // The first part: the performers found, a group each, best score first.
  ScanRun.prototype.foundEl = function (groups) {
    var self = this, box = el('div', 'fid-scan-found'), folded = !!this.folded[FOUND], hits = 0;
    groups.forEach(function (v) { hits += v.hits.length; });
    var head = this.foldHead(FOUND, 'fid-scan-part', folded ? 'Show the performers found.' : 'Hide the performers found. Their ticks stay.'), name = el('span', 'fid-scan-none-name', 'Performers Found');
    name.title = 'The performers a face looks like from Show From, best score first, each with the hits that look like them.';
    head.appendChild(name);
    head.appendChild(el('span', 'fid-rev-count', ' - ' + plural(groups.length, 'performer') + ', ' + plural(hits, 'hit')));
    box.appendChild(head);
    if (folded) return box;
    groups.slice(0, this.shown).forEach(function (v) { box.appendChild(self.groupEl(v.g, v.hits)); });
    moreButton(box, groups.length, this.shown, function () { self.shown += LIST; self.render(); }, LIST);
    return box;
  };
  // Whether a hit's line offers the action.
  function scanOffers(x, kind) {
    if (x.was) return x.was === 'yes' && (kind === 'add' ? !x.e : kind === 'remove' && !!x.e);
    return kind === 'perf' ? !x.named : kind === 'add' ? !x.e : kind === 'remove' ? !!x.e : true;
  }
  // A performer's line carries each action once, for all the hits listed under it (the user, 2026-12-05: "un/select the same
  // action for an entire performer ... When only part of hits selected, perf actions should show tri-state"): ticked where
  // every hit that offers the action has it, half-ticked where some do.
  ScanRun.prototype.allActs = function (g, drawn) {
    var self = this, acts = el('div', 'fid-scan-acts fid-scan-allacts'), boxes = [], who = performerLabel(g.p);
    function on(x, kind) { return !!self.ticks[x.key + '|' + kind] || (kind === 'yes' && self.implied(x)); }
    // The hits of `can` staged for `kind`; the keys now staged, in the list's order: best first.
    function stageAll(can, kind) {
      var keys = [];
      can.forEach(function (x) {
        var key = x.key + '|' + kind;
        if (!self.ticks[key]) {
          self.stage(x, kind);
          // A performer is not both added and recorded as not there, as on a hit's own line.
          (SCAN_DROPS[kind] || []).forEach(function (k) { delete self.ticks[x.key + '|' + k]; });
          if (kind === 'perf') self.withSample(x);
        }
        if (self.ticks[key]) keys.push(key);   // Confirm Performer stages none beside an Add Performer
      });
      return keys;
    }
    acts.appendChild(el('span', 'fid-scan-alllabel', plural(drawn.length, 'hit') + ' listed.'));
    // One hit has its own line's ticks, and no second set here (the user, 2026-12-08: "When only 1 hit listed, don't show the ticks
    // and button on performer headline").
    if (drawn.length < 2) { g.sync = function () {}; return acts; }
    GROUP_ACTS.forEach(function (a) {
      var kind = a[0], can = drawn.filter(function (x) { return scanOffers(x, kind); });
      if (!can.length) return;
      var lab = el('span', 'fid-rev-act fid-act-all fid-act-all-' + kind), b = el('input'), now = button(a[1] + ' On ' + plural(can.length, 'Hit') + pressDots('tick'), 'fid-act-now fid-act-all-now');
      b.type = 'checkbox';
      b.addEventListener('change', function () {
        if (b.checked) stageAll(can, kind); else can.forEach(function (x) { delete self.ticks[x.key + '|' + kind]; self.confirmFix(x); });
        self.render();
      });
      now.className = now.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
      // The button: that action written now on every hit listed here that offers it (the user, 2026-12-05: "a press on the
      // performer's line write every listed hit at once, with Ask Twice. Yes, except if more sample to add than remaining, in
      // which case it should say so in a dialog with an [Ok] or [Cancel]").
      now.addEventListener('click', function () {
        if (now.disabled || self.busy()) return;
        var fits = Math.max(0, self.roomKept(g.pid));
        if (kind === 'add' && can.length > fits) {
          roomAsk(self, who, can.length, fits, function () { self.apply(stageAll(can, kind).slice(0, fits)); });
          return;
        }
        if (pressTwice(self, now, 'tick')) self.apply(stageAll(can, kind));
      });
      lab.appendChild(b);
      lab.appendChild(now);
      acts.appendChild(lab);
      boxes.push({ kind: kind, b: b, lab: lab, can: can, now: now });
    });
    g.sync = function () {
      boxes.forEach(function (o) {
        var n = o.can.filter(function (x) { return on(x, o.kind); }).length, name = GROUP_ACTS.filter(function (a) { return a[0] === o.kind; })[0][1];
        o.b.checked = n === o.can.length;
        o.b.indeterminate = n > 0 && n < o.can.length;
        o.b.disabled = self.applying;
        o.now.disabled = self.busy();
        o.now.title = '# ' + name + ', now, for every hit listed\n' +
          (self.busy() ? 'Not while a scan, a build or an Apply runs.'
              : 'Writes it now on the ' + plural(o.can.length, 'hit') + ' of ' + who + ' listed here that ' + (o.can.length === 1 ? 'offers' : 'offer') + ' it, folded or not, and on no hit that is not listed. ' +
                (o.kind === 'add' ? 'With more of them than ' + who + ' has room for, a dialog says how many fit and asks first. ' : '') +
                (o.kind === 'perf' ? 'Add Face ID Sample is ticked with each, and not written. ' : '') +
                '\n---\n' + (C.asks('tick') ? 'Asks for a second press. ' : '') + 'Each is read again first; Undo History can take the press back as one run. Every other tick stays as it is, for Apply.');
        o.lab.title = '# ' + GROUP_ACTS.filter(function (a) { return a[0] === o.kind; })[0][1] + ', for every hit listed\n' +
          ('Ticks or unticks it on the ' + plural(o.can.length, 'hit') + ' of ' + who + ' listed here that ' + (o.can.length === 1 ? 'offers' : 'offer') + ' it, folded or not; ' + n + ' of them ' +
              (n === 1 ? 'has' : 'have') + ' it now. A hit not listed - behind Show More, or kept out by a filter - is not touched.' +
              (o.kind === 'add' ? ' Every one is ticked, whatever room ' + who + ' has: past ' + SAMPLE_CAP + ' samples a performer, Apply keeps the best scores first and refuses the rest, which stay ticked.' : '') +
              '\n---\nTicking stages; Apply writes.');
      });
    };
    g.sync();
    return acts;
  };
  keepPlace(ScanRun.prototype, 'render');
  // The last group: the faces that look like nobody kept, the biggest first.
  ScanRun.prototype.nobodyEl = function (none) {
    var self = this, box = el('div', 'fid-scan-none'), folded = !!this.folded[NOBODY];
    var head = this.foldHead(NOBODY, 'fid-scan-part', folded ? 'Show the faces that look like nobody.' : 'Hide the faces that look like nobody. Their ticks and names stay.');
    var shown = this.more[NOBODY] || LIST, name = el('span', 'fid-scan-none-name', 'Nobody Yet');
    name.title = 'The faces a scan found whose best match is under Show From: somebody not in your library yet, a performer with no good face kept, or a passer-by. ' +
      'Those most like one performer stand together, the likeliest performer first; then the faces like no one, the biggest first.';
    head.appendChild(name);
    head.appendChild(el('span', 'fid-rev-count', ' - ' + plural(none.length, 'face')));
    box.appendChild(head);
    if (folded) return box;
    none.slice(0, shown).forEach(function (x) { box.appendChild(self.newEl(x)); });
    moreButton(box, none.length, shown, function () { self.more[NOBODY] = shown + LIST; self.render(); }, LIST, true);
    return box;
  };
  // A face of nobody: the picture, the face, where it is, and the tick that creates a performer from it.
  ScanRun.prototype.newEl = function (x) {
    var self = this, it = x.item, E = ENTITIES[it.type], row = el('div', 'fid-scan-nobody'), main = el('div', 'fid-rev-main'), acts = el('div', 'fid-scan-acts');
    var key = x.key + '|' + NOBODY, label = 'Create Performer and Add to ' + E.label, what = entityLabel(it.type, it, it.id), near = x.near && x.near.score >= WEAK_UNDER ? this.lib.byId[x.near.pid] : null;   // a weaker likeness says nothing
    var lab = el('span', 'fid-rev-act fid-act-new'), b = el('input');
    var named = it.performers.map(function (id) { return self.lib.byId[id]; }).filter(Boolean);
    this.pics(row, x);
    main.appendChild(this.whereEl(it));
    var count = el('span', 'fid-rev-count', ' - ' + plural(x.faces, 'face') + ' found' + (x.n === undefined ? '' : ', frame ' + (x.n + 1)) + (near ? ', most like ' : ''));
    if (near) {
      // The name is a link with the performer's hover card, as a name is everywhere (the user, 2026-12-07: "put a link and hoverbox on the performer name").
      var who = el('a', 'fid-rev-name', performerName(near));
      who.href = '/performers/' + near.id;
      if (linkTarget()) who.target = linkTarget();
      entityTip(who, 'performers', near.id);
      count.appendChild(who);
      count.appendChild(document.createTextNode(' at '));
      count.appendChild(el('span', 'fid-score-num', percent(x.near.score)));
    }
    count.appendChild(document.createTextNode(it.performers.length ? ', ' + plural(it.performers.length, 'performer') + ' named' : ', nobody named'));
    main.appendChild(count);
    row.appendChild(main);
    function stage() { self.ticks[key] = { key: key, kind: NOBODY, hit: x, label: label + ', a new performer, ' + what }; }
    // Beside each tick, the button that writes that one change now, as a hit's (the user, 2026-12-05: "Give Nobody Yet's ticks now buttons too").
    var now = button(label + pressDots('tick'), 'fid-act-now'), nowTail = '\n---\nPress to write this one change now: ' + (C.asks('tick') ? 'asks for a second press, ' : '') +
      'the picture is read again first, and Undo History can take it back. Every other tick stays as it is, for Apply.';
    now.className = now.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    // No name is asked: the performer is created under the next free generated one (the user, 2026-12-08: "the name would be a
    // generated on the fly with a generic name ... no name needs to be provided", "Now the Edit Box could be removed").
    var does = 'Creates a performer named "' + UNNAMED + '<N>" - N one past the highest such name Stash holds, read right before the create - with this face cut from the picture ' +
      'as their profile picture and kept as their first Face ID sample, and adds them to ' + what + '.\n\nRename them on their page once you know who it is.';
    function sync() {
      b.checked = !!self.ticks[key];
      b.disabled = self.applying;
      now.disabled = self.busy();
      now.title = '# ' + label + ', now\n' + (self.busy() ? 'Not while a scan, a build or an Apply runs.' : does + nowTail);
      lab.title = '# ' + label + '\n' + does + '\n\nThe picture is read again at Apply. Somebody in your library already under another name becomes a second performer: ' +
        'Find Look-Alike Performers... lists such a pair.\n---\nTicking stages it; Apply writes it, and Undo History can take it back.';
    }
    b.type = 'checkbox';
    b.addEventListener('change', function () {
      if (b.checked) stage(); else delete self.ticks[key];
      sync();
      self.renderScan();
    });
    now.addEventListener('click', function () {
      if (now.disabled || self.busy() || !pressTwice(self, now, 'tick')) return;
      named.forEach(function (q) { delete self.ticks[x.key + '|' + q.id + '|add']; });   // one face is one person
      stage();
      self.apply([key]);
    });
    sync();
    // The button is the tick's words, as on a hit: said once (the user, 2026-12-05: "both a static text and button? Should only be one").
    lab.appendChild(b);
    lab.appendChild(now);
    acts.appendChild(lab);
    // The face is often somebody the library holds already - one the scene or image names (the user, 2026-12-05: "10. yes"), or
    // not: kept as a sample of theirs instead, with nobody created. The performer is picked in a box with a list (the user,
    // 2026-12-08: "The performer selection pulldown should now become an Editbox with a name matching pulldown prefilled with
    // the top FID matches among existing performers who's name partially match the name enterred, sorted by decreasing
    // matching number ... The edit box should offer a clear button to show the full list"): the scan's matches of this face
    // first, best first, then the performers the picture names, then the rest by name, the first PICK_MAX. One picked whom the
    // scene or image does not name is added to it as well (the user, 2026-12-08: "6. Yes"). One face is one person, so this
    // tick and the create are never both on.
    // shortcut: the matches are the three a scan kept of the face, not a new comparison with every performer; compare again
    // (the picture read, as Who Is This? does) if a fourth is ever wanted.
    if (this.lib.performers.length) {
      var as = el('span', 'fid-rev-act fid-act-as'), ab = el('input'), pick = el('input', 'input-control form-control fid-scan-as gttx-suggest-clear');
      var scored = {}, namedIds = {};
      (x.matches || []).forEach(function (m) { if (self.lib.byId[m.pid]) scored[m.pid] = m.score; });
      named.forEach(function (q) { namedIds[String(q.id)] = true; });
      var textOf = function (q) { return performerName(q) + ' [' + q.id + ']'; };
      var idOf = function (text) { var m = /\[(\d+)\]$/.exec(String(text).trim()), q = m && self.lib.byId[m[1]]; return q && textOf(q) === String(text).trim() ? String(q.id) : ''; };
      // The pick starts on the performer the face is most like - not on whoever the picture names first (the user, 2026-12-07,
      // of a face "most like" one of 39 performers named: "the selecting name by defautl was someone else") - then on the first
      // it names, and on nobody where it names none and is like no one.
      var likely = x.near && x.near.score >= WEAK_UNDER && this.lib.byId[x.near.pid] ? this.lib.byId[x.near.pid] : null;
      var pidNow = function () { return hasOwn(self.asOf, x.key) ? String(self.asOf[x.key]) : likely ? String(likely.id) : named[0] ? String(named[0].id) : ''; };
      var asHit = function () { var pid = pidNow(); return { key: x.key + '|' + pid, item: it, pid: pid, score: 0, box: x.box, n: x.n, src: x.src, named: !!namedIds[pid], e: null, faces: x.faces }; };
      var asKeys = function () { var pid = pidNow(); return (namedIds[pid] ? [] : [x.key + '|' + pid + '|perf']).concat([x.key + '|' + pid + '|add']); };
      var drop = function () { Object.keys(self.ticks).forEach(function (k) { if (k !== key && k.indexOf(x.key + '|') === 0) delete self.ticks[k]; }); };
      var asStage = function () { var h = asHit(); if (!h.named) self.stage(h, 'perf'); self.stage(h, 'add'); };
      var typed = false;   // the box holds text that names no performer yet
      ab.type = 'checkbox';
      pick.type = 'search';
      pick.placeholder = 'Type a name';
      pick.value = pidNow() ? textOf(this.lib.byId[pidNow()]) : '';
      as.title = '# Add Face ID Sample of a performer your library holds\nKeeps this face as a sample of the performer in the box, one of at most ' + SAMPLE_CAP +
        ': nobody is created, and the face leaves Nobody Yet. A performer this ' + E.label.toLowerCase() + ' does not name is added to it too. The picture is read again at Apply for the face\'s numbers.' +
        '\n---\nTicking stages it; Apply writes it, and Undo History can take it back.';
      C.suggestBox(pick, function (text) {
        var low = String(text || '').toLowerCase(), rows = [];
        self.lib.performers.forEach(function (q) {
          var id = String(q.id);
          if (low && performerName(q).toLowerCase().indexOf(low) === -1) return;
          rows.push({ id: id, value: textOf(q), score: scored[id], here: !!namedIds[id], note: hasOwn(scored, id) ? percent(scored[id]) : namedIds[id] ? 'named here' : '',
            tip: '# Keep this face as a sample of ' + C.tipEsc(textOf(q)) + '\n' + (hasOwn(scored, id) ? 'The scan found this face ' + percent(scored[id]) + ' like theirs. ' : '') +
              (namedIds[id] ? 'This ' + E.label.toLowerCase() + ' names them.' : 'This ' + E.label.toLowerCase() + ' does not name them: they are added to it as well.') });
        });
        rows.sort(function (r1, r2) {
          var s1 = r1.score === undefined ? -1 : r1.score, s2 = r2.score === undefined ? -1 : r2.score;
          return (s2 - s1) || ((r2.here ? 1 : 0) - (r1.here ? 1 : 0)) || (r1.value.toLowerCase() < r2.value.toLowerCase() ? -1 : 1);
        });
        return rows;
      }, true, null, null, PICK_MAX, 'all');
      var asNow = button(SCAN_LABELS.add + ' of' + pressDots('tick'), 'fid-act-now'), asSync = function () {
        var pid = pidNow(), q = pid && self.lib.byId[pid], no = typed ? 'The box names no performer yet: pick one from its list.' : !q ? 'Pick a performer in the box first.' : '';
        ab.checked = !no && !!self.ticks[x.key + '|' + pid + '|add'];
        ab.disabled = self.applying || !!no;
        pick.disabled = self.applying;
        asNow.disabled = self.busy() || !!no;
        pick.title = '# The performer this face is kept as a sample of\nPress the box, or type part of a name, for the list: the scan\'s matches of this face first, best first, then the performers this ' +
          E.label.toLowerCase() + ' names, then the others by name - the first ' + PICK_MAX + '. The clear sign at its right end empties the box and lists them all again.';
        asNow.title = '# ' + SCAN_LABELS.add + (q ? ' of ' + C.tipEsc(performerName(q)) : '') + ', now\n' +
          (self.busy() ? 'Not while a scan, a build or an Apply runs.' : no ||
            ('Keeps this face as a sample of theirs' + (namedIds[pid] ? '' : ', and adds them to ' + what) + ': nobody is created, and the face leaves Nobody Yet.' + nowTail));
      };
      asNow.className = asNow.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
      ab.addEventListener('change', function () {
        var on = ab.checked;
        drop();
        if (on) { delete self.ticks[key]; b.checked = false; asStage(); }
        self.renderScan();
      });
      b.addEventListener('change', function () { if (b.checked) { drop(); self.renderScan(); } });
      // Typed text is a pick once it names a performer whole - as a row of the list puts it; emptied, it is nobody. A pick moves a
      // tick that was on to the performer now named.
      pick.addEventListener('input', function () {
        var v = String(pick.value).trim(), id = v ? idOf(v) : '', was = !!self.ticks[x.key + '|' + pidNow() + '|add'];
        typed = !!v && !id;
        if (typed) { asSync(); return; }
        if (id === pidNow()) { asSync(); return; }
        drop();
        self.asOf[x.key] = id;
        if (was && id) { delete self.ticks[key]; asStage(); }
        asSync();
        if (was) self.renderScan();
      });
      // Left holding text that names nobody, the box goes back to its pick.
      pick.addEventListener('change', function () { if (!typed) return; typed = false; pick.value = pidNow() ? textOf(self.lib.byId[pidNow()]) : ''; asSync(); });
      asNow.addEventListener('click', function () {
        if (asNow.disabled || self.busy() || !pressTwice(self, asNow, 'tick')) return;
        drop();
        delete self.ticks[key];
        asStage();
        self.apply(asKeys());
      });
      asSync();
      as.appendChild(ab);
      as.appendChild(asNow);   // tick, its words as the button, then the performer
      as.appendChild(pick);
      acts.appendChild(as);
    }
    row.appendChild(acts);
    return row;
  };
  // The picture that was scanned and the face found cut from it, at the head of a line.
  ScanRun.prototype.pics = function (row, x) {
    var it = x.item, pic = el('img', 'fid-scan-pic'), cut = el('div', 'fid-scan-face'), face = el('img');
    pic.src = it.url; pic.alt = ''; pic.loading = 'lazy';
    var what = 'The picture that was scanned: ' + (it.type === 'scene' ? 'the scene\'s cover' : 'the image');
    pic.title = what + '.';
    // Its size as the browser read it: the whole image, or the cover as Stash serves it (the user, 2026-12-06: "Width x Height in pixels").
    pic.addEventListener('load', function () { if (pic.naturalWidth) pic.title = what + ', ' + pic.naturalWidth + 'x' + pic.naturalHeight + ' pixels.'; });
    row.appendChild(pic);
    cut.title = 'The face found in it' + (x.n === undefined ? '.' : ', in frame ' + (x.n + 1) + ' of the animated picture: the picture plays here, so the face shows as that frame passes.');
    cut.style.width = Math.round(88 * x.box[2] / Math.max(1, x.box[3])) + 'px';
    face.alt = ''; face.loading = 'lazy';
    face.addEventListener('load', function () {
      var s = 88 / Math.max(1, x.box[3]);
      face.style.width = (face.naturalWidth * s) + 'px';
      face.style.marginLeft = (-x.box[0] * s) + 'px';
      face.style.marginTop = (-x.box[1] * s) + 'px';
    });
    face.src = it.url;
    cut.appendChild(face);
    row.appendChild(cut);
  };
  // The scene or image a line is of, as a link.
  ScanRun.prototype.whereEl = function (it) {
    var a = el('a', 'fid-rev-what', entityLabel(it.type, it, it.id));
    a.href = '/' + it.type + 's/' + it.id;
    if (linkTarget()) a.target = linkTarget();
    entityTip(a, ENTITIES[it.type].journal, it.id);
    return a;
  };
  // A performer's group: their line, and under it their hits unless folded.
  ScanRun.prototype.groupEl = function (g, hits) {
    var self = this, box = el('div', 'fid-scan-group'), line = el('div', 'fid-scan-headline'), folded = !!this.folded[g.pid], own = el('img', 'fid-scan-own');
    var head = this.foldHead(g.pid, '', folded ? 'Show this performer\'s hits.' : 'Hide this performer\'s hits. Their ticks stay.'), shown = this.more[g.pid] || LIST, drawn = hits.slice(0, shown);
    own.src = imageStamp(g.p.image_path); own.alt = ''; own.loading = 'lazy';
    own.title = 'The performer\'s profile picture.';
    head.appendChild(own);
    head.appendChild(performerLink(g.p));
    var cnt = head.appendChild(el('span', 'fid-rev-count', ' - '));
    cnt.appendChild(samplesEl(g.samples));
    cnt.appendChild(document.createTextNode(', ' + plural(hits.length, 'hit')));
    line.appendChild(head);
    line.appendChild(this.allActs(g, drawn));
    box.appendChild(line);
    if (folded) return box;
    drawn.forEach(function (x) { box.appendChild(self.rowEl(x, g)); });
    moreButton(box, hits.length, shown, function () { self.more[g.pid] = shown + LIST; self.render(); }, LIST, true);
    return box;
  };
  // A hit: the picture, the face found cut from it, where it is, and its ticks.
  ScanRun.prototype.rowEl = function (x, g) {
    var self = this, it = x.item, p = this.lib.byId[x.pid], E = ENTITIES[it.type], lower = E.label.toLowerCase(), row = el('div', 'fid-scan-row'), main = el('div', 'fid-rev-main');
    var acts = el('div', 'fid-scan-acts'), boxes = {};
    this.pics(row, x);
    var score = el('span', 'fid-rev-score fid-score-num', percent(x.score));
    score.title = 'How alike the face is to the most alike face kept of this performer, as Face ID scored it when the picture was scanned.';
    main.appendChild(score);
    main.appendChild(this.whereEl(it));
    main.appendChild(el('span', 'fid-rev-count', ' - ' + plural(x.faces, 'face') + ' found' + (x.n === undefined ? '' : ', frame ' + (x.n + 1)) +
      (x.named ? ', names them already' : it.performers.length ? ', ' + plural(it.performers.length, 'other performer') + ' named' : ', nobody named') +
      (x.was === 'yes' ? ', confirmed' : x.was === 'not' ? ', recorded as not in this picture' : '')));
    row.appendChild(main);
    var who = performerLabel(p), what = entityLabel(it.type, it, it.id), yesSync = null;
    // A tick for Apply and, as its words, a button that writes that one change now - Performer Auto-Tag's line (the user,
    // 2026-12-05: "The actions should also have do it now buttons instead of static text").
    function act(kind, tip) {
      var key = x.key + '|' + kind, lab = el('span', 'fid-rev-act fid-act-' + kind), b = el('input'), held = kind === 'add' && !!x.e, implied = kind === 'yes' && self.implied(x);
      var name = kind === 'perf' ? 'Add Performer to ' + E.label : SCAN_LABELS[kind], now = button(name + pressDots('tick'), 'fid-act-now');
      var kept = 'This face is kept as a sample of ' + who + '. Remove Face ID Sample, under it, takes it off.';
      b.type = 'checkbox';
      b.checked = held || implied || !!self.ticks[key];
      b.disabled = held || implied || self.applying;
      lab.title = '# ' + name + '\n' + (held ? kept : tip + '\n---\nTicking stages it; Apply writes it, and Undo History can take it back.');
      function stage() {
        self.stage(x, kind);
        (SCAN_DROPS[kind] || []).forEach(function (k) {
          delete self.ticks[x.key + '|' + k];
          if (boxes[k] && !boxes[k].disabled) boxes[k].checked = false;
        });
        // Add Performer brings Add Face ID Sample with it, ticked and not written (the user, 2026-12-05: "ticking Add
        // Performer also ticks Add Face ID Sample. Same with [Add Performer Now]").
        if (kind === 'perf' && self.withSample(x) && boxes.add) boxes.add.checked = true;
        if (yesSync) yesSync();
      }
      b.addEventListener('change', function () {
        if (b.checked) stage(); else { delete self.ticks[key]; self.confirmFix(x); if (yesSync) yesSync(); }
        self.renderScan();
        if (g && g.sync) g.sync();
      });
      now.className = now.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
      now.disabled = held || implied || self.busy();
      // Its box and button as the other two ticks leave them, where the row is not drawn again for a tick.
      if (kind === 'yes') yesSync = function () {
        var imp = self.implied(x);
        b.checked = imp || !!self.ticks[key];
        b.disabled = imp || self.applying;
        now.disabled = imp || self.busy();
      };
      now.title = '# ' + name + ', now\n' + (held ? kept : implied ? 'Ticked with Add Performer or Add Face ID Sample: press that one, or Apply.'
        : self.busy() ? 'Not while a scan, a build or an Apply runs.'
          : tip + (kind === 'perf' ? ' Add Face ID Sample is ticked with it, and not written.' : '') + '\n---\nPress to write this one change now: ' +
            (C.asks('tick') ? 'asks for a second press, ' : '') + 'it is read again first, and Undo History can take it back. Every other tick stays as it is, for Apply.');
      now.addEventListener('click', function () {
        if (now.disabled || self.busy() || !pressTwice(self, now, 'tick')) return;
        stage();
        self.apply([key]);
      });
      boxes[kind] = b;
      lab.appendChild(b);
      lab.appendChild(now);
      acts.appendChild(lab);
    }
    var place = it.type === 'scene' ? 'the scene\'s cover, not the whole scene' : 'the image';
    if (x.was === 'not') {
      act('unnot', 'Takes ' + who + ' off the list of who is not in this picture - ' + place + ': the hit is listed again.');
      row.appendChild(acts);
      return row;
    }
    // On every hit, the entity naming the performer or not (the user, 2026-12-08: "Confirming a performer is independent from
    // identifying the face and adding it as a sample").
    if (!x.was) act('yes', 'Records that ' + who + ' is in this picture - ' + place + (x.named ? '' : ' - without adding them to the ' + lower) + ', as a line in the "' + YES_FIELD + '" custom field of the ' + lower +
      ': the hit is settled and not listed again, unless Confirmed Performers, above, is on. No sample is kept by it.\n\n' +
      (x.named ? 'Ticked by itself, and locked, while Add Face ID Sample is ticked: the sample says the face is theirs, and no line is written beside it.'
        : 'Ticked by itself, and locked, while Add Performer or Add Face ID Sample is ticked: either says the face is theirs. Beside Add Performer no line is written - the ' + lower +
          ' then names them; with Add Face ID Sample alone the line is written.'));
    if (!x.named && !x.was) act('perf', 'Adds ' + who + ' to ' + what + '. Its other performers stay as they are.');
    if (x.was === 'yes') act('unyes', 'Takes ' + who + ' off the list of who was confirmed in this picture - ' + place + ': the hit is listed again.');
    act('add', 'Keeps this face as a sample of ' + who + ', one of at most ' + SAMPLE_CAP + ': Face ID compares other faces with it. Its numbers are the ones the scan kept of the face; a picture scanned before they were kept is read again at Apply.');
    if (x.e) act('remove', 'Takes the sample kept from this face off ' + who + '.');
    if (!x.was) act('not', 'Records that ' + who + ' is not in this picture - ' + (it.type === 'scene' ? 'the scene\'s cover, not the whole scene' : 'the image') + ' - as a line in the "' + NOT_FIELD +
      '" custom field of the ' + lower + ': the hit is not listed again. ' + NOT_LABEL + ', on the ' + lower + '\'s page, takes the line off.');
    row.appendChild(acts);
    return row;
  };
  // What a write that held changed, in this dialog's own lists: the next list is drawn from them, with no read of the library.
  ScanRun.prototype.settle = function (j, r) {
    var x = j.hit, it = x.item, lib = this.lib, rows = lib.rows, pid = String((j.kind === NOBODY ? r.p : j.p).id);
    if (j.kind === NOBODY) {
      if (!lib.byId[pid]) { lib.byId[pid] = r.p; lib.performers.push(r.p); }
      if (it.performers.indexOf(pid) < 0) it.performers.push(pid);
      if (r.sample) { rows.push({ id: pid, vec: decodeVec(r.sample.e), kind: 'sample', src: r.sample.src, at: r.sample.at, e: r.sample.e }); this.fresh.push(rows[rows.length - 1]); }
      this.created[x.key] = true;
      return;
    }
    if (j.kind === 'perf' && it.performers.indexOf(pid) < 0) it.performers.push(pid);
    var here = function (l) { return l.id === pid && (!l.at || l.at === scanPlace(it.type)); };
    if (j.kind === 'not') it.not = it.not.concat([{ id: pid, name: performerName(j.p), at: scanPlace(it.type) }]);
    if (j.kind === 'yes') it.yes = (it.yes || []).concat([{ id: pid, name: performerName(j.p), at: scanPlace(it.type) }]);
    if (j.kind === 'unnot') it.not = it.not.filter(function (l) { return !here(l); });
    if (j.kind === 'unyes') it.yes = (it.yes || []).filter(function (l) { return !here(l); });
    if (j.kind === 'add' && r.changed) {
      rows.push({ id: pid, vec: decodeVec(r.sample.e), kind: 'sample', src: r.sample.src, at: r.sample.at, e: r.sample.e });
      this.fresh.push(rows[rows.length - 1]);
      this.held[x.key] = true;
    }
    if (j.kind === 'remove') {
      for (var i = rows.length - 1; i >= 0; i--) if (rows[i].kind === 'sample' && rows[i].id === pid && rows[i].e === x.e) rows.splice(i, 1);
      delete this.held[x.key];
    }
  };
  // The ticked changes written, one after the other, as one Undo History run; what failed stays ticked, and is said.
  // `only`: the keys a button beside a tick wrote for - that change, or that action over a performer's hits - and no other.
  ScanRun.prototype.apply = function (only) {
    var self = this, jobs = (only || Object.keys(this.ticks)).map(function (k) { return self.ticks[k]; }).filter(function (j) { return !!j; });
    if (!jobs.length || this.busy()) return;
    this.applying = true;
    this.stopAsked = false;
    this.notes = this.notes.filter(function (n) { return !n[2]; });
    this.render();
    // Held for the writes and their read-backs, so a sibling that reacts to saves knows these are a plugin's.
    var lease = C.lease(PLUGIN_ID, 'Face Identifier (scan)', LEASE_TTL_MS);
    var ctl = { stopped: function () { return !!self.stopAsked || self.closed; }, say: function (t) { lease.renew(); setText(self.statusEl, t); } };
    // A sample's numbers are read from its picture again, so the models are loaded first where one is ticked.
    Promise.resolve(jobs.some(function (j) { return j.kind === NOBODY || (j.kind === 'add' && !keptVec(j.hit)); }) ? eng().load() : null).then(function () {
      return writeMany(jobs, 'Face ID scan reviewed', function (j, pass) {
        return SCAN_ACTS[j.kind](j, pass).then(function (r) { self.settle(j, r); return r; });
      }, ctl);
    }).then(null, function (e) {
      if (e && e.needModels) self.needModels = function () { self.apply(only); };
      return { line: 'Not written: ' + ((e && e.message) || e), failed: 1, done: 0 };
    }).then(function (r) {
      var fresh = self.fresh;
      self.fresh = [];
      return fresh.length && !self.closed ? self.follow(fresh, ctl).then(function (said) { if (said) r.line += ' ' + said; return r; }) : r;
    }).then(function (r) {
      lease.release();
      self.applying = false;
      jobs.forEach(function (j) { if (j.done) delete self.ticks[j.key]; });
      if (self.closed) return;
      self.notes.push([r.failed ? 'ERROR' : 'INFO', r.line, true]);
      setText(self.statusEl, '');
      self.count();   // a performer added moves a picture from those that name nobody to those that name somebody
      self.suggest();
    });
  };
  // A face just kept is compared at once with every face the scans kept numbers of: a picture whose hits it changes has its
  // field written again, so the other faces of somebody just created leave Nobody Yet for their group with no second scan
  // (the user's question of 2026-12-04, "After a create, how should that person's other pictures follow?"). Not in Undo
  // History, as a scan's writes are not; one that fails follows at the next scan with Also Those Scanned Before.
  ScanRun.prototype.follow = function (fresh, ctl) {
    var self = this, todo = [], done = 0, failed = 0;
    Object.keys(this.items).forEach(function (k) {
      var it = self.items[k], next = it.scan && !it.out ? scanAgain(it, null, fresh) : null;
      if (next && JSON.stringify(next.hits) !== JSON.stringify(it.scan.hits)) todo.push([it, next]);
    });
    var total = todo.length;
    function step() {
      var t = ctl.stopped() ? null : todo.shift();
      if (!t) return null;
      ctl.say('Bringing the scanned pictures up to date… ' + (done + failed + 1) + ' of ' + total);
      return scanWrite(t[0], t[1]).then(function () { done++; }, function () { failed++; }).then(step);
    }
    return Promise.resolve(step()).then(function () {
      return !done && !failed ? '' : plural(done, 'scanned picture') + ' brought up to date with ' + (fresh.length === 1 ? 'the face' : 'the faces') + ' just kept' +
        (failed ? '; ' + failed + ' could not be written, and ' + (failed === 1 ? 'follows' : 'follow') + ' at the next scan with Also Those Scanned Before' : '') + '.';
    });
  };
  ScanRun.prototype.close = function () {
    if (this.closed || this.applying) return;
    this.closed = true;
    stopLift(this);
    this.stopScan = this.stopBuild = true;
    pressDisarm(this);
    unwireEscape(this);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (_scan === this) _scan = null;
  };

  // ===== The task: performers who look alike (a prototype) ===============================================================
  // The user, 2026-12-04: "I want a simple prototype to see if the results are reasonable on my own library" - for a performer
  // entered twice, and for one taken for another. Every face kept of a performer - their profile picture's, in this browser's
  // gallery, and their samples - against every face of everybody else; a pair of performers is scored by its two most alike
  // faces. It only reads, and keeps nothing.
  var TASK_LOOK_TITLE = 'Find Look-Alike Performers', LOOK_FROM = 60, LOOK_FLOOR = 0.4, LOOK_MS = 30, _look = null;
  // Row `i` against every later row of another performer: `best` gains 'a|b' (a the lower id) -> { a, b, score, ra, rb }.
  // ===== Look-alikes kept in Stash =======================================================================================
  // A performer's closest five from `LOOK_FROM`, one a line as `Name [id] 87%` in a custom field of their own (the user,
  // 2026-12-05: "Why not saving them to the stash db?"; "Go ahead"), while Keep Look-Alikes in Stash is on. Derived: worked out
  // again at the end of a gallery build and of a Find Look-Alike scan, and only a list that changed is written. Not in Undo
  // History, as a scan's field is not.
  var LOOK_FIELD = 'ᱜ╦╦🞮_Face_Look_Alikes', LOOK_KEEP = 5;
  // The page's turn between two slices of work, asked by a message to itself: a timer of no delay is slowed to one a second
  // in a tab that is not shown, and in Chrome to one a minute after some minutes there, so a long comparison all but stood
  // still (the user, 2026-12-05, of Find Look-Alike Performers: "Does not seems continue scanning unless the tab is visible").
  var _later = null, _laterQueue = [];
  function later(fn) {
    if (typeof MessageChannel !== 'function') { setTimeout(fn, 0); return; }
    if (!_later) { _later = new MessageChannel(); _later.port1.onmessage = function () { var f = _laterQueue.shift(); if (f) f(); }; }
    _laterQueue.push(fn);
    _later.port2.postMessage(0);
  }
  // Every pair from `LOOK_FLOOR`, in slices that leave the page its turns; null where `stopped` says so.
  function lookPairs(rows, stopped) {
    var best = {}, i = 0;
    return new Promise(function (resolve) {
      (function slice() {
        var until = nowMs() + LOOK_MS;
        if (stopped()) { resolve(null); return; }
        while (i < rows.length) { lookStep(rows, i++, best); if (nowMs() >= until) break; }   // a slice always moves on
        if (i < rows.length) later(slice);
        else resolve(Object.keys(best).map(function (k) { return best[k]; }));
      })();
    });
  }
  // The field's text for each performer who has a look-alike: id -> lines.
  function lookLists(pairs, byId) {
    var of = {}, out = {};
    pairs.forEach(function (x) {
      if (x.score * 100 < LOOK_FROM || !byId[x.a] || !byId[x.b]) return;
      (of[x.a] = of[x.a] || []).push([x.b, x.score]);
      (of[x.b] = of[x.b] || []).push([x.a, x.score]);
    });
    Object.keys(of).forEach(function (id) {
      out[id] = of[id].sort(function (a, b) { return (b[1] - a[1]) || (Number(a[0]) - Number(b[0])); }).slice(0, LOOK_KEEP)
        .map(function (o) { return performerName(byId[o[0]]) + ' [' + o[0] + '] ' + percent(o[1]); }).join('\n');
    });
    return out;
  }
  // The field's lines read back: [{ id, name, score }], a line that is not one left out.
  function lookParse(text) {
    return String(text || '').split('\n').map(function (l) { var m = /^(.*) \[(\d+)\] (\d+%)$/.exec(l.trim()); return m ? { name: m[1], id: m[2], score: m[3] } : null; }).filter(Boolean);
  }
  // Each list that differs from the performer's field written, one after the other, read back; the field taken off where no
  // list is left. { done, failed, left } - `left` where Stop or a close ended it early.
  function lookStore(lib, pairs, stopped) {
    var want = lookLists(pairs, lib.byId), todo = [], done = 0, failed = 0;
    lib.performers.forEach(function (p) {
      var has = String((p.custom_fields || {})[LOOK_FIELD] || ''), next = want[p.id] || '';
      if (has !== next) todo.push([p, next]);
    });
    if (!todo.length) return Promise.resolve({ done: 0, failed: 0, left: 0 });
    var lease = C.lease(PLUGIN_ID, 'Face Identifier (look-alikes)', LEASE_TTL_MS);
    function step() {
      var t = stopped() ? null : todo.shift();
      if (!t) return null;
      lease.renew();
      return gqlRequest('mutation FIDLookWrite($input: PerformerUpdateInput!) { performerUpdate(input: $input) { id custom_fields } }',
        { input: fieldInput(t[0].id, LOOK_FIELD, t[1] || undefined) }).then(function (d) {
        var e = d && d.performerUpdate;
        if (!e || String((e.custom_fields || {})[LOOK_FIELD] || '') !== t[1]) throw new Error('"' + LOOK_FIELD + '" does not read back as it was written');
        t[0].custom_fields = e.custom_fields || {};
        done++;
      }).then(null, function () { failed++; }).then(step);
    }
    return Promise.resolve(step()).then(function () { lease.release(); return { done: done, failed: failed, left: todo.length }; });
  }
  // Said wherever a dialog says it only reads: with Keep Look-Alikes in Stash on, a gallery build that read a face writes.
  function lookWrites() {
    return settings().c1KeepLookAlikes ? ' Keep Look-Alikes in Stash is on: a gallery build that read a face ends by writing the look-alike lists that changed, to the "' + LOOK_FIELD +
      '" custom field of those performers.' : '';
  }
  function lookSay(run, k) {
    if (!k || run.closed || !(k.done || k.failed || k.left)) return;
    run.say(k.failed ? 'WARN' : 'INFO', 'Look-alikes kept in Stash: the ' + (k.done === 1 ? 'list' : 'lists') + ' of ' + plural(k.done, 'performer') + ' brought up to date' +
      (k.failed ? '; ' + k.failed + ' could not be written' : '') + (k.left ? '; ' + k.left + ' left when it was stopped' : '') +
      (k.failed || k.left ? ', and ' + (k.failed + k.left === 1 ? 'follows' : 'follow') + ' at the next build or scan.' : '.'));
  }
  // The performer page's line: the field's lines as links, each with its score.
  function lookLine(p) {
    var list = lookParse((p.custom_fields || {})[LOOK_FIELD]);
    if (!list.length) return null;
    var line = el('div', 'fid-sample-look');
    line.title = '# Look-alikes\nThe performers whose faces Face ID scores most like this one\'s, as kept in the "' + LOOK_FIELD + '" custom field by the last gallery build or Find Look-Alike scan ' +
      'made with Keep Look-Alikes in Stash on.\n---\nA name is as it was then; the link is by id.';
    line.appendChild(el('span', 'fid-sample-looklabel', 'Look-alikes: '));
    list.forEach(function (o, i) {
      var a = el('a', 'fid-rev-name', o.name + idTag(o.id, o.name));
      a.href = '/performers/' + o.id;
      if (linkTarget()) a.target = linkTarget();
      entityTip(a, 'performers', o.id);
      if (i) line.appendChild(document.createTextNode(', '));
      line.appendChild(a);
      line.appendChild(el('span', 'fid-score-num', ' ' + o.score));   // as a dialog's score (the user, 2026-12-05: "20. Go ahead")
    });
    return line;
  }

  function lookStep(rows, i, best) {
    var r = rows[i], j, o, s, k, lo;
    for (j = i + 1; j < rows.length; j++) {
      o = rows[j];
      if (o.id === r.id) continue;
      s = dot(r.vec, o.vec);
      if (s < LOOK_FLOOR) continue;
      lo = Number(r.id) < Number(o.id);
      k = lo ? r.id + '|' + o.id : o.id + '|' + r.id;
      if (!best[k] || s > best[k].score) best[k] = { a: lo ? r.id : o.id, b: lo ? o.id : r.id, score: s, ra: lo ? r : o, rb: lo ? o : r };
    }
  }
  // Its choices - Show From, Auto-Scan - kept in this browser while Remember Choices is ticked, and only then (the user,
  // 2026-12-04: "There should be a persist settings, Off by default. When off, the default 60% and Auto-start come back to
  // defaults on opening dialogs. When On, it keeps the latest user chnages across openings").
  var LOOK_KEY = '__GTTx__.fidLook';
  function lookKept() {
    try { var v = JSON.parse(window.localStorage.getItem(LOOK_KEY) || 'null'); return v && typeof v === 'object' && v.remember ? v : null; } catch (e) { return null; }
  }
  function lookKeep(f) {
    try { if (f.remember) window.localStorage.setItem(LOOK_KEY, JSON.stringify(f)); else window.localStorage.removeItem(LOOK_KEY); return true; } catch (e) { return false; }
  }
  function LookRun() {
    var self = this, kept = lookKept() || {}, keptFrom = Number(kept.from);
    this.lib = null;
    this.ready = true;
    this.building = false;
    this.comparing = false;
    this.pairs = null;        // null until a scan has run on the faces as they are
    this.done = 0;
    this.from = kept.from != null && isFinite(keptFrom) ? Math.min(100, Math.max(LOOK_FLOOR * 100, keptFrom)) : LOOK_FROM;
    this.auto = kept.auto !== false;
    this.remember = !!kept.remember;
    this.shown = LIST;
    this.notes = [];
    this.closed = false;
    injectStyle();
    this.backdrop = el('div', 'fid-backdrop');
    this.modal = el('div', 'fid-modal fid-review fid-scan fid-look');
    var head = el('div', 'fid-head');
    head.appendChild(el('div', 'fid-title', PLUGIN_SHORT_NAME + ' - ' + TASK_LOOK_TITLE));
    head.appendChild(el('div', 'fid-note', 'A prototype. Compares every face kept of a performer - their profile picture\'s, from this browser\'s gallery, and their samples - with every face of ' +
      'everybody else, and lists the pairs of performers who look most alike, best first: a performer entered twice, or one easily taken for another. ' +
      (settings().c1KeepLookAlikes ? 'Keep Look-Alikes in Stash is on: at the end of a scan each performer\'s closest ' + LOOK_KEEP + ' from ' + LOOK_FROM + '% are written to their "' + LOOK_FIELD +
        '" custom field, where the list changed. Nothing else in your Stash library is written.' : 'It only reads: nothing is written to your Stash library, and no list is kept.')));
    this.notesEl = el('div', 'fid-notes');
    head.appendChild(this.notesEl);
    this.modal.appendChild(head);
    var body = el('div', 'fid-planbody fid-review-body');
    body.appendChild(galleryControls(this));
    var opts = el('div', 'fid-scan-opts'), from = el('label', 'fid-scan-opt'), fromBox = el('input', 'text-input form-control fid-pct fid-look-from');
    fromBox.type = 'number'; fromBox.min = '40'; fromBox.max = '100'; fromBox.step = '1'; fromBox.value = String(this.from);   // min: LOOK_FLOOR, as the box reads it
    from.title = '# The score a pair needs to be listed, in percent\n' + LOOK_FROM + ' unless you change it, from ' + (LOOK_FLOOR * 100) + ' to 100: a pair under ' + (LOOK_FLOOR * 100) +
      ' is not kept when the faces are compared. Lower lists more pairs and more wrong ones.\n---\n' +
      'It changes this list alone: no scan is run again for it. Kept for the next time only while Remember Choices is ticked.';
    fromBox.addEventListener('input', function () {
      var v = Number(fromBox.value);
      self.from = fromBox.value.trim() === '' || !isFinite(v) ? LOOK_FROM : Math.min(100, Math.max(LOOK_FLOOR * 100, v));
      fromTop(self);
      self.keep();
      self.render();
    });
    from.appendChild(el('span', '', 'Show From '));
    from.appendChild(fromBox);
    // The range in sight (the user, 2026-12-08: "can only go as low as 40% ... There is no indication of that").
    from.appendChild(el('span', '', ' % (' + (LOOK_FLOOR * 100) + ' to 100)'));
    opts.appendChild(from);
    var choice = function (cls, label, tip, key) {
      var lab = el('label', 'fid-scan-opt ' + cls), b = el('input');
      b.type = 'checkbox';
      b.checked = !!self[key];
      lab.title = tip;
      b.addEventListener('change', function () {
        self[key] = !!b.checked;
        // Ticked with nothing listed, Auto-Scan scans now: the faces as they are count as not scanned yet.
        if (key === 'auto' && self.auto && !self.pairs) self.autoLib = null;
        self.keep();
        self.render();
      });
      lab.appendChild(b);
      lab.appendChild(el('span', '', ' ' + label));
      opts.appendChild(lab);
    };
    choice('fid-look-auto', 'Auto-Scan', '# Auto-Scan\nTicked, as it starts: the scan runs by itself when this dialog opens, once the faces are read, and again when a gallery build has added faces. ' +
      'Stop ends it, and it is not started again on the same faces.\n---\nUnticked, nothing is compared before a press of Scan.', 'auto');
    choice('fid-look-remember', 'Remember Choices', '# Remember Choices\nTick to keep Show From and Auto-Scan for the next time this dialog opens, in this browser.\n---\n' +
      'Unticked, as it starts, it opens at ' + LOOK_FROM + '% with Auto-Scan ticked. Nothing here is kept in the plugin\'s settings or in Stash.', 'remember');
    body.appendChild(opts);
    this.tallyEl = el('div', 'fid-review-tally', 'Reading the performers…');
    body.appendChild(this.tallyEl);
    this.listEl = el('div', 'fid-review-list');
    body.appendChild(this.listEl);
    this.modal.appendChild(body);
    var foot = el('div', 'fid-foot');
    // On the last line, and Stop while it runs, as Scan for Face ID's (the user, 2026-12-04: "moved to the bottom line as a [Scan]
    // button ... turn Scan into one").
    this.goBtn = button('Scan', 'fid-look-go');
    this.goBtn.className = this.goBtn.className.replace('btn-secondary', 'btn-primary');
    this.goBtn.addEventListener('click', function () {
      if (self.goBtn.disabled) return;
      if (self.comparing) self.stop = true; else self.compare();
    });
    foot.appendChild(this.goBtn);
    this.closeBtn = button('Close', 'fid-close');
    this.closeBtn.title = 'Close this dialog. A scan stops, and its list goes with the dialog.';
    this.closeBtn.addEventListener('click', function () { self.close(); });
    foot.appendChild(this.closeBtn);
    this.modal.appendChild(foot);
    this.backdrop.appendChild(this.modal);
    document.body.appendChild(this.backdrop);
    wireEscape(this, 'fid');
    _look = this;
    this.render();
    this.reread();
  }
  // The performers and their faces read, as it opens and again after a merge: the list is of the library as it is.
  LookRun.prototype.reread = function () {
    var self = this;
    this.pairs = null;
    loadLibrary().then(function (lib) {
      if (self.closed) return;
      self.lib = lib;
      if (lib.unkept && !self.unkeptSaid) { self.unkeptSaid = true; self.say('WARN', 'This browser keeps no gallery (' + lib.unkept + '), so the faces of performers\' profile pictures are not here: only the samples are.'); }
      self.render();
    }, function (e) {
      if (self.closed) return;
      self.libFailed = true;
      self.say('ERROR', 'The performers could not be read (' + ((e && e.message) || e) + '). Close and try again.');
      self.render();
    });
  };
  // After a merge: the pairs and the faces of the performer deleted leave the list, with no second read of the library and
  // no second scan (the user, 2026-12-05: "Instead of Rescanning everything after a merge, why not removing the merged line").
  // The look-alike lists kept in Stash that named them are written again from the pairs that are left.
  LookRun.prototype.drop = function (src) {
    var self = this, lib = this.lib, stays = function (p) { return String(p.id) !== String(src); };
    if (!lib) return;
    lib.rows = lib.rows.filter(stays);
    lib.performers = lib.performers.filter(stays);
    lib.pending = lib.pending.filter(stays);
    delete lib.byId[src];
    this.autoRows = lib.rows.length;   // fewer faces, and no reason for Auto-Scan to run again
    if (this.pairs) {
      this.pairs = this.pairs.filter(function (x) { return String(x.a) !== String(src) && String(x.b) !== String(src); });
      if (settings().c1KeepLookAlikes) lookStore(lib, this.pairs, function () { return self.closed; }).then(function (k) { lookSay(self, k); });
    }
    this.render();
  };
  LookRun.prototype.say = WhoRun.prototype.say;
  LookRun.prototype.renderNotes = WhoRun.prototype.renderNotes;
  LookRun.prototype.renderGallery = WhoRun.prototype.renderGallery;
  LookRun.prototype.buildGallery = ReviewRun.prototype.buildGallery;
  // Called as a gallery build adds faces, and by the return-to-tab read: a list made from fewer faces is no longer the answer.
  // The web addresses two performers both hold (the user, 2026-12-05: "indicate when some links are matching in green text"),
  // as the first of them wrote each: compared without the scheme, a leading www., a last slash or the case.
  function urlKey(u) { return String(u || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, ''); }
  function sharedUrls(a, b) {
    var has = {}, seen = {};
    ((b && b.urls) || []).forEach(function (u) { if (urlKey(u)) has[urlKey(u)] = true; });
    return ((a && a.urls) || []).filter(function (u) { var k = urlKey(u), ok = has[k] && !seen[k]; seen[k] = true; return ok; });
  }
  // What two performers' birthdates agree on, as far as both are written - Stash keeps a year alone, or a year and a month
  // (the user, 2026-12-05: "Also indicate if matching Birthdate (or birthyear/month if partial)"); null where they differ
  // or one has none. Two whole dates that differ agree on nothing, the same month or not.
  function sharedBirth(a, b) {
    var D = /^\d{4}(-\d\d){0,2}$/, x = String((a && a.birthdate) || ''), y = String((b && b.birthdate) || ''), n = Math.min(x.length, y.length);
    if (!D.test(x) || !D.test(y) || x.slice(0, n) !== y.slice(0, n)) return null;
    return { what: n === 10 ? 'Birthdate' : n === 7 ? 'Birth Month' : 'Birth Year', a: x, b: y };
  }
  LookRun.prototype.score = function () { if (!this.comparing) this.pairs = null; this.render(); };
  LookRun.prototype.keep = function () {
    if (lookKeep({ from: this.from, auto: this.auto, remember: this.remember }) || this.keepLost) return;
    this.keepLost = true;
    this.say('WARN', 'This browser would not keep these choices, so Remember Choices lasts for this dialog alone.');
  };
  // Every face against every other, a slice at a time so the page stays live and Stop is heard.
  LookRun.prototype.compare = function () {
    var self = this, rows = this.lib.rows.slice(), best = {}, i = 0;
    if (this.comparing || rows.length < 2) return;
    this.comparing = true;
    this.stop = false;
    this.pairs = null;
    this.done = 0;
    function slice() {
      if (self.closed) return;
      var until = nowMs() + LOOK_MS;
      while (!self.stop && i < rows.length) {
        lookStep(rows, i++, best);
        if (nowMs() >= until) break;
      }
      self.done = i;
      if (!self.stop && i < rows.length) { self.render(); later(slice); return; }
      self.comparing = false;
      if (!self.stop) {
        self.compared = rows.length;
        self.pairs = Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) { return (b.score - a.score) || (a.a - b.a) || (a.b - b.b); });
        if (settings().c1KeepLookAlikes) {
          lookStore(self.lib, self.pairs, function () { return self.closed; }).then(function (k) { lookSay(self, k); });
        }
      }
      self.render();
    }
    this.render();
    later(slice);
  };
  LookRun.prototype.render = function () {
    var self = this, lib = this.lib, list = this.listEl, b = this.goBtn, rows = lib ? lib.rows.length : 0;
    this.renderNotes();
    this.renderGallery();
    var why = !lib ? (this.libFailed ? 'The performers could not be read: close and try again.' : 'The performers are still being read.')
      : this.building ? 'Stop the gallery build first.' : rows < 2 ? 'Fewer than two faces are kept: Build Gallery, above, reads the performers\' profile pictures.' : '';
    // Auto-Scan: the press made for the user once the faces are read, and again when a build has added to them - never
    // after a Stop on the same faces, nor while this tab or another builds.
    if (this.auto && !why && !this.comparing && !farOn() && (this.autoLib !== lib || this.autoRows !== rows)) { this.autoLib = lib; this.autoRows = rows; this.compare(); return; }
    setText(b, this.comparing ? 'Stop' : 'Scan');
    b.disabled = !this.comparing && !!why;
    b.title = this.comparing ? 'Stop the scan. Nothing is listed from a scan that did not finish.'
      : why || '# Scan\nCompares the ' + plural(rows, 'face') + ' kept, each with every other: some seconds for a few thousand.\n---\n' + (settings().c1KeepLookAlikes ? 'The comparing is done in this browser. At its end the look-alike lists that changed are written to the "' + LOOK_FIELD + '" custom field of those performers (Keep Look-Alikes in Stash).'
        : 'It only reads, in this browser: nothing is asked of Stash and nothing is written.');
    var shown = (this.pairs || []).filter(function (x) { return x.score >= self.from / 100 && lib.byId[x.a] && lib.byId[x.b]; });
    setText(this.tallyEl, !lib ? (this.libFailed ? 'The performers could not be read.' : 'Reading the performers…')
      : this.comparing ? 'Scanning… ' + this.done + ' of ' + plural(rows, 'face') + '.'
        : !this.pairs ? plural(rows, 'face') + ' kept: press Scan.' +
          (lib.pending.length ? ' ' + plural(lib.pending.length, 'performer image') + ' not in the gallery yet: Build Gallery, above, reads ' + (lib.pending.length === 1 ? 'it' : 'them') + '.' : '')
          : plural(shown.length, 'pair') + ' from ' + this.from + '% among ' + plural(this.compared, 'face') + (shown.length > this.shown ? ', ' + this.shown + ' shown' : '') + '.');
    busyMark(this, this.comparing || (!lib && !this.libFailed), this.tallyEl);
    while (list.firstChild) list.removeChild(list.firstChild);
    if (!lib || !this.pairs) return;
    if (!shown.length) list.appendChild(el('div', 'fid-quiet', 'No pair from ' + this.from + '%: lower Show From to list weaker likenesses.'));
    shown.slice(0, this.shown).forEach(function (x) {
      var row = el('div', 'fid-scan-row'), main = el('div', 'fid-rev-main'), score = el('span', 'fid-rev-score fid-score-num', percent(x.score));
      [x.a, x.b].forEach(function (id) {
        var pic = el('img', 'fid-scan-who');
        pic.src = imageStamp(lib.byId[id].image_path); pic.alt = ''; pic.loading = 'lazy';
        pic.title = 'The profile picture of ' + performerLabel(lib.byId[id]) + '.';
        row.appendChild(pic);
      });
      score.title = 'How alike the two most alike faces of these two performers are, as Face ID scores a face.';
      main.appendChild(score);
      main.appendChild(performerLink(lib.byId[x.a]));
      main.appendChild(el('span', '', ' and '));
      main.appendChild(performerLink(lib.byId[x.b]));
      main.appendChild(el('span', 'fid-rev-count', ' - ' + [x.ra, x.rb].map(function (r) { return r.kind === 'image' ? 'profile picture' : 'a sample'; }).join(' and ')));
      var same = sharedUrls(lib.byId[x.a], lib.byId[x.b]);
      if (same.length) {
        var match = el('span', 'fid-look-urls', ' - ' + (same.length === 1 ? 'Matching URL' : 'Matching URLs'));
        match.title = '# ' + (same.length === 1 ? 'A web address both performers hold' : same.length + ' web addresses both performers hold') + '\n' + same.join('\n') +
          '\n---\nCompared without http or https, a leading www., a last slash or the case of the letters.';
        main.appendChild(match);
      }
      var born = sharedBirth(lib.byId[x.a], lib.byId[x.b]);
      if (born) {
        var birth = el('span', 'fid-look-urls fid-look-birth', ' - Matching ' + born.what);
        birth.title = '# ' + (born.a === born.b ? 'Both performers hold the same ' + born.what.toLowerCase() : 'The same ' + born.what.toLowerCase() + ', as far as both are written') + '\n' +
          (born.a === born.b ? born.a : performerLabel(lib.byId[x.a]) + ': ' + born.a + '\n' + performerLabel(lib.byId[x.b]) + ': ' + born.b);
        main.appendChild(birth);
      }
      row.appendChild(main);
      var mergeBtn = button('Merge...', 'fid-look-merge'), busy = self.comparing || self.building;
      mergeBtn.className = mergeBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
      // COMPAT: a Core with no `mergeRecorded`, where a merge would not reach Undo History (since GTTxCore 6.71.0); remove when the Core floor is 6.71.0.
      mergeBtn.disabled = busy || !C.mergeRecorded || !C.wholeInput;
      mergeBtn.title = !C.mergeRecorded || !C.wholeInput ? 'Merge needs ᝯㄝₓ Core 6.71.0 or later: update Core, then reload the page.' : busy ? 'Wait for the scan or the gallery build to end.'
        : '# Merge these two performers\nFor two who are one person. Opens the plan of the merge: who is kept, what the kept one takes from the other, and what is lost.\n---\nNothing is written before Merge is pressed there, twice.';
      mergeBtn.addEventListener('click', function () { if (!mergeBtn.disabled && !_merge && !self.comparing && !self.building) new MergeRun(self, x.a, x.b); });
      row.appendChild(mergeBtn);
      list.appendChild(row);
    });
    moreButton(list, shown.length, this.shown, function () { self.shown += LIST; self.render(); }, LIST);
  };
  keepPlace(LookRun.prototype, 'render');
  LookRun.prototype.close = function () {
    if (this.closed) return;
    this.closed = true;
    stopLift(this);
    this.stop = this.stopBuild = true;
    unwireEscape(this);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (_look === this) _look = null;
  };
  // ===== Merge...: two look-alikes who are one performer =================================================================
  // On a pair of Find Look-Alike (the user, 2026-12-05: "Could we offer to merge directly in the Find Look-Alike dialog? The
  // merge could be assisted to resolve conflicts, and avoid loosing info."; "FID's own merge with pickers (B), with which of
  // the two is kept: a dropdown, starting stash-box links, then if none or more than 1: the one with more scenes, then the
  // lower id"). Stash's own merge moves the other's scenes, images, galleries and tags and deletes them; everything else of
  // theirs lives on only in the `values` sent with it, which the plan here builds: lists joined, a value the kept one lacks
  // filled, a pick where two differ, the face samples of both. Sent through Core's `mergeRecorded`, so Undo History holds
  // the one deleted whole and can split them again. Then the lines and scan hits that named them are moved to the kept id.
  var _merge = null;
  var MERGE_LABELS = { alias_list: 'Aliases', urls: 'URLs', stash_ids: 'Stash-box links', image: 'Profile picture', height_cm: 'Height', rating100: 'Rating' };
  function mergeLabel(k) { return MERGE_LABELS[k] || (k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' ')); }
  function mergeEmpty(v) { return v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length); }
  // Who is kept as the dialog opens. `a`, `b`: { id, links, scenes }.
  function mergeKeeper(a, b) {
    if ((a.links > 0) !== (b.links > 0)) return a.links > 0 ? a.id : b.id;
    if (!a.db !== !b.db) return a.db ? a.id : b.id;   // both linked: the one stashdb.org knows (the user, 2026-12-06)
    if (a.scenes !== b.scenes) return a.scenes > b.scenes ? a.id : b.id;
    return Number(a.id) <= Number(b.id) ? a.id : b.id;
  }
  // The plan of a merge: `keep` and `other` read whole (Core's `wholeInput`), `picks[key] === 'other'` where the other's
  // value was chosen. { lines: [{ key, label, kind: 'joined' | 'filled' | 'pick' | 'kept', text, options, picked }], values }
  // - `values` what `performerMerge` sets on the kept one. The name and the disambiguation are the kept one's always: Stash
  // sets `values` while the other still exists, and refuses two performers of one name.
  function mergePlan(keep, other, picks) {
    var lines = [], values = { id: String(keep.id) }, cf = {}, done = { id: true, name: true, disambiguation: true, alias_list: true, urls: true, stash_ids: true, tag_ids: true, custom_fields: true,
      url: true, twitter: true, instagram: true, aliases: true };   // the last four: older spellings of the lists, where a Stash still answers them
    var lower = function (s) { return String(s).toLowerCase(); }, same = function (x, y) { return JSON.stringify(x) === JSON.stringify(y); };
    picks = picks || {};
    // Of two values that differ, the one that says more is the pick as the plan opens (the user, 2026-12-06: "pick the most accurate
    // of the data when possible by default. For example if #1 as birthdate 1990 and #2 has 1991-01, pick #2"): a date with more
    // of its parts, or a text that holds the other whole. A pick made by hand stands, either way.
    var date = /^\d{4}(-\d{2}){0,2}$/;
    var finer = function (b, a) {
      if (typeof a !== 'string' || typeof b !== 'string' || b.length <= a.length) return false;
      return date.test(a) && date.test(b) ? true : lower(b).indexOf(lower(a)) !== -1;
    };
    function single(key, label, a, b, set, show) {
      if (mergeEmpty(b) || same(a, b)) return;
      if (mergeEmpty(a)) { set(b); lines.push({ key: key, label: label, kind: 'filled', text: show(b, 1) }); return; }
      var take = picks[key] ? picks[key] === 'other' : finer(b, a);
      if (take) set(b);
      lines.push({ key: key, label: label, kind: 'pick', options: [show(a, 0), show(b, 1)], picked: take ? 1 : 0 });
    }
    var text = function (v) { return typeof v === 'string' ? v : JSON.stringify(v); };
    var seen = {}, aliases = [], more = [];
    seen[lower(keep.name)] = true;
    (keep.alias_list || []).forEach(function (x) { var t = String(x || '').trim(); if (t && !seen[lower(t)]) { seen[lower(t)] = true; aliases.push(t); } });
    var had = aliases.length;
    [other.name].concat(other.alias_list || []).forEach(function (x) { var t = String(x || '').trim(); if (t && !seen[lower(t)]) { seen[lower(t)] = true; aliases.push(t); more.push(t); } });
    if (aliases.length !== had) { values.alias_list = aliases; lines.push({ key: 'alias_list', label: 'Aliases', kind: 'joined', text: more.length + ' more: ' + more.join(', ') }); }
    var urls = (keep.urls || []).slice(), ukeys = {}, umore = [];
    urls.forEach(function (u) { ukeys[urlKey(u)] = true; });
    (other.urls || []).forEach(function (u) { if (!ukeys[urlKey(u)]) { ukeys[urlKey(u)] = true; urls.push(u); umore.push(u); } });
    if (umore.length) { values.urls = urls; lines.push({ key: 'urls', label: 'URLs', kind: 'joined', text: umore.length + ' more: ' + umore.join(', ') }); }
    var links = (keep.stash_ids || []).slice(), lkeys = {}, boxes = {}, lmore = 0, twice = 0;
    links.forEach(function (x) { lkeys[x.endpoint + '|' + x.stash_id] = true; boxes[x.endpoint] = (boxes[x.endpoint] || 0) + 1; });
    (other.stash_ids || []).forEach(function (x) {
      if (lkeys[x.endpoint + '|' + x.stash_id]) return;
      lkeys[x.endpoint + '|' + x.stash_id] = true; links.push(x); lmore++;
      boxes[x.endpoint] = (boxes[x.endpoint] || 0) + 1;
    });
    Object.keys(boxes).forEach(function (k) { if (boxes[k] > 1) twice++; });
    if (lmore) {
      values.stash_ids = links;
      lines.push({ key: 'stash_ids', label: 'Stash-box links', kind: 'joined', text: lmore + ' more' + (twice ? ': the kept performer then holds two links to one stash-box, which is how a duplicate there shows. Nothing is sent to a stash-box.' : '.') });
    }
    var tags = (other.tag_ids || []).filter(function (t) { return (keep.tag_ids || []).indexOf(t) < 0; }).length;
    if (tags) lines.push({ key: 'tag_ids', label: 'Tags', kind: 'joined', text: tags + ' more, as Stash\'s merge moves them.' });
    single('image', 'Profile picture', keep.image, other.image, function (v) { values.image = v; }, function (v, who) { return who ? 'the other\'s' : 'the kept one\'s'; });
    done.image = true;
    var all = {};
    Object.keys(keep).concat(Object.keys(other)).forEach(function (k) { if (!done[k]) all[k] = true; });
    Object.keys(all).forEach(function (k) { single(k, mergeLabel(k), keep[k], other[k], function (v) { values[k] = v; }, text); });
    var ka = keep.custom_fields || {}, kb = other.custom_fields || {}, names = {};
    Object.keys(ka).concat(Object.keys(kb)).forEach(function (k) { names[k] = true; });
    Object.keys(names).forEach(function (k) {
      if (k === LOOK_FIELD) return;   // derived: worked out again from the faces
      if (k === FIELD) {
        var pa = parseSamples(ka[k]), pb = parseSamples(kb[k]);
        if (pa.ok && pb.ok && pa.model === MODEL_ID && pb.model === MODEL_ID) {
          var out = pa.samples.slice(), dup = 0, over = 0;
          pb.samples.forEach(function (x) {
            if (out.some(function (y) { return dot(y.vec, x.vec) >= DUPLICATE_AT; })) dup++;
            else if (out.length >= SAMPLE_CAP) over++;
            else out.push(x);
          });
          var gain = out.length - pa.samples.length;
          if (gain) cf[k] = formatSamples(out, pa.off);
          if (pb.samples.length) lines.push({ key: 'cf:' + k, label: 'Face samples', kind: gain ? 'joined' : 'kept', text: gain + ' more' +
            (dup ? ', ' + dup + ' the same as one kept' : '') + (over ? ', ' + over + ' left out: a performer keeps at most ' + SAMPLE_CAP : '') + '.' });
          return;
        }
      }
      single('cf:' + k, 'Custom field "' + k + '"', ka[k], kb[k], function (v) { cf[k] = v; }, text);
    });
    if (Object.keys(cf).length) values.custom_fields = { partial: cf };
    return { lines: lines, values: values };
  }
  function mergeFacts(id) {
    return gqlRequest('query FIDMergeFacts($id: ID!) { findPerformer(id: $id) { id name disambiguation image_path scene_count image_count gallery_count } }', { id: String(id) })
      .then(function (d) { return (d && d.findPerformer) || null; });
  }
  // The three lists Review Face Samples shows of a performer, by what a scene or image holds of them.
  var MARK_KINDS = [
    ['not', 'FID Exceptions', 'The scenes and images this performer is recorded as not in: ' + PLUGIN_NAME + ' does not suggest them there again. ' +
      NOT_LABEL + ', on the scene\'s or image\'s page, takes one off.'],
    ['yes', 'Confirmations', 'The scenes and images this performer is recorded as in without being added to them: Confirm Performer, in ' + TASK_SCAN_TITLE + '..., records one, ' +
      'and Remove Confirmation there takes it off.'],
    ['hits', 'Scan Hits', 'The scenes and images where ' + TASK_SCAN_TITLE + '... found a face that looks like this performer, from ' + SCAN_FROM + '%, the most alike first, ' +
      'as the scan kept them. ' + TASK_SCAN_TITLE + '... is where a hit is settled.']];
  // { performer id: { not: [{ it, at }], yes: [{ it, at }], hits: [{ it, score }] } } of every scene and image holding one of
  // the three fields - or, `only` given, of those whose fields name that performer (searched as `mergeRefs` searches).
  function markIndex(only, stopped) {
    var seen = {}, out = {}, todo = [];
    var of = function (id) { return out[id] || (out[id] = { not: [], yes: [], hits: [] }); };
    var asked = only == null ? [[NOT_FIELD], [YES_FIELD], [SCAN_FIELD]] : [[NOT_FIELD, '[' + only + ']'], [YES_FIELD, '[' + only + ']'], [SCAN_FIELD, '["' + only + '",']];
    ['scene', 'image'].forEach(function (type) { asked.forEach(function (a) { todo.push([type, a]); }); });
    return todo.reduce(function (p, t) {
      return p.then(function () {
        return scanList(t[0], { custom_fields: [t[1].length > 1 ? { field: t[1][0], value: [t[1][1]], modifier: 'INCLUDES' } : { field: t[1][0], modifier: 'NOT_NULL' }] }, stopped);
      }).then(function (list) {
        list.forEach(function (it) {
          if (seen[it.key]) return;
          seen[it.key] = true;
          var item = { type: it.type, id: it.id, title: it.title, file: it.file, performers: it.performers }, best = {};
          it.not.forEach(function (x) { if (x.id) of(x.id).not.push({ it: item, at: x.at }); });
          it.yes.forEach(function (x) { if (x.id) of(x.id).yes.push({ it: item, at: x.at }); });
          // A performer once a picture, by their most alike face in it; performer 0 is nobody.
          ((it.scan || {}).hits || []).forEach(function (x) { var id = String(x[0]); if (id !== '0' && x[1] * 100 >= SCAN_FROM && !(best[id] >= x[1])) best[id] = x[1]; });
          Object.keys(best).forEach(function (id) { of(id).hits.push({ it: item, score: best[id] }); });
        });
      });
    }, Promise.resolve()).then(function () {
      Object.keys(out).forEach(function (id) { out[id].hits.sort(function (a, b) { return b.score - a.score; }); });
      return out;
    });
  }
  // Every scene and image whose exception or silent-addition lines, or scan hits, name performer `id`:
  // [{ item, not, yes, scan }]. Searched by the id each time, so a rewrite that stopped half way is found again.
  function mergeRefs(id, stopped) {
    var seen = {}, out = [], byId = function (x) { return x.id === id; };
    var asked = [[NOT_FIELD, '[' + id + ']'], [YES_FIELD, '[' + id + ']'], [SCAN_FIELD, '["' + id + '",']], todo = [];
    ['scene', 'image'].forEach(function (type) { asked.forEach(function (a) { todo.push([type, a]); }); });
    return todo.reduce(function (p, t) {
      return p.then(function () { return scanList(t[0], { custom_fields: [{ field: t[1][0], value: [t[1][1]], modifier: 'INCLUDES' }] }, stopped); }).then(function (list) {
        list.forEach(function (it) {
          if (seen[it.key]) return;
          var r = { item: it, not: it.not.some(byId), yes: it.yes.some(byId), scan: !!it.scan && it.scan.hits.some(function (x) { return String(x[0]) === id; }),
            strong: !!it.scan && it.scan.hits.some(function (x) { return String(x[0]) === id && x[1] * 100 >= SCAN_FROM; }) };
          if (r.not || r.yes || r.scan) { seen[it.key] = true; out.push(r); }
        });
      });
    }, Promise.resolve()).then(function () { return out; });
  }
  // What `mergeRefs` found, said by what it is (the user, 2026-12-06: "Why do I get '... 4 scenes and images ...' when the source only
  // has one scene and nothing else?"): a scan keeps each face's three nearest performers at any score, so most pictures naming
  // a performer are ones they are not on and that no list shows - counted apart from the exceptions and confirmations.
  function mergeRefsText(c) {
    if (!c.n) return 'no scene or image names the one deleted in an exception, a confirmation or a scan hit.';
    var marks = c.marks ? plural(c.marks, 'scene or image names', 'scenes and images name') + ' the one deleted in an exception or a confirmation.' : 'no exception or confirmation names the one deleted.';
    if (!c.scan) return marks + ' Rewritten to the kept one after the merge.';
    return marks + ' ' + TASK_SCAN_TITLE + ' kept them among a face\'s three nearest in ' + plural(c.scan, 'scene or image', 'scenes and images') + ' (' + c.strong + ' from ' + SCAN_FROM + '%): ' +
      (c.marks ? 'all ' : '') + 'rewritten to the kept one after the merge.';
  }
  // Those lines and hits moved to the kept performer, one scene or image at a time. The lines are one Undo History run; a
  // scan's field is not in it, as a scan's own write is not. { done, failed, left, said }.
  function mergeRewrite(src, keep, ctl) {
    var pass = openPass('Face Identifier lines moved to a merged performer'), done = 0, failed = 0;
    var swap = function (list) {
      var has = {}, changed = false, out = [];
      list.forEach(function (x) { if (x.id && x.id !== src) has[x.id + '@' + x.at] = true; });
      list.forEach(function (x) {
        if (x.id !== src) { out.push(x); return; }
        changed = true;
        if (has[keep.id + '@' + x.at]) return;   // the kept one is listed there already
        has[keep.id + '@' + x.at] = true;
        out.push({ id: keep.id, name: keep.name, at: x.at });
      });
      return changed ? out : null;
    };
    return mergeRefs(src, ctl.stopped).then(function (refs) {
      return refs.reduce(function (p, r) {
        return p.then(function () {
          if (ctl.stopped()) return null;
          var it = r.item, steps = [];
          if (r.not) steps.push(function () { return writeNot(it.type, it.id, swap, pass, NOT_FIELD); });
          if (r.yes) steps.push(function () { return writeNot(it.type, it.id, swap, pass, YES_FIELD); });
          if (r.scan) steps.push(function () {
            var best = {}, hits = [];
            it.scan.hits.forEach(function (x) {
              var h = String(x[0]) === src ? [keep.id].concat(x.slice(1)) : x, k = h[0] + '|' + h.slice(2).join(',');
              if (!best[k]) { best[k] = h; hits.push(h); } else if (h[1] > best[k][1]) { hits[hits.indexOf(best[k])] = h; best[k] = h; }
            });
            return scanWrite(it, scanPart(it.scan.at, it.scan.faces, hits, it.scan.vecs));
          });
          return steps.reduce(function (q, s) { return q.then(s); }, Promise.resolve()).then(function () { done++; }, function () { failed++; }).then(function () { ctl.step(done + failed, refs.length); });
        });
      }, Promise.resolve()).then(function () { return pass.finish(); }).then(function (said) { return { done: done, failed: failed, left: refs.length - done - failed, said: said }; });
    });
  }
  function MergeRun(look, a, b) {
    var self = this;
    injectStyle();   // a sibling opens this on a page where nothing of this plugin's has drawn yet (unstyled, it sat below the page: seen live)
    this.look = look;
    this.ids = [String(a), String(b)];
    this.picks = {};
    this.notes = [];
    this.facts = null;      // id -> what Stash counts of them
    this.whole = null;      // id -> read whole
    this.refs = {};         // id -> how many scenes and images name them, once counted
    this.keepId = null;
    this.merging = this.merged = this.closed = this.stopAsked = false;
    this.backdrop = el('div', 'fid-backdrop');
    this.modal = el('div', 'fid-modal fid-merge');
    var head = el('div', 'fid-head');
    head.appendChild(el('div', 'fid-title', PLUGIN_SHORT_NAME + ' - Merge Performers'));
    head.appendChild(el('div', 'fid-note', 'For two performers who are one person. One is kept; the other\'s scenes, images, galleries and tags move to them, and the other is deleted. ' +
      'What else the other holds is kept only as the lines below say: read them before Merge. A likeness is not proof: look at both pictures.'));
    this.notesEl = el('div', 'fid-notes');
    head.appendChild(this.notesEl);
    this.modal.appendChild(head);
    this.body = el('div', 'fid-planbody fid-merge-body');
    this.modal.appendChild(this.body);
    var foot = el('div', 'fid-foot');
    this.statusEl = el('span', 'fid-status');
    foot.appendChild(this.statusEl);
    // Shown once the merge is written, in Merge's place (the user, 2026-12-05: "Display details of the result of the merge and offer [Undo] button").
    this.undoBtn = button('Undo', 'fid-merge-undo');
    this.undoBtn.className = this.undoBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.undoBtn.style.display = 'none';
    this.undoBtn.addEventListener('click', function () { self.undo(); });
    foot.appendChild(this.undoBtn);
    this.goBtn = button('Merge', 'fid-merge-go');
    this.goBtn.className = this.goBtn.className.replace('btn-secondary', 'btn-danger');
    this.goBtn.addEventListener('click', function () { self.merge(); });
    foot.appendChild(this.goBtn);
    this.closeBtn = button('Cancel', 'fid-close');
    this.closeBtn.addEventListener('click', function () { if (self.merging || self.undoing) { self.stopAsked = true; self.render(); } else self.close(); });
    foot.appendChild(this.closeBtn);
    this.modal.appendChild(foot);
    this.backdrop.appendChild(this.modal);
    document.body.appendChild(this.backdrop);
    wireEscape(this, 'fid');
    _merge = this;
    this.render();
    this.read();
  }
  MergeRun.prototype.say = WhoRun.prototype.say;
  MergeRun.prototype.renderNotes = function () {
    var box = this.notesEl;
    while (box.firstChild) box.removeChild(box.firstChild);
    this.notes.forEach(function (n) { box.appendChild(idMarks(el('div', 'fid-line fid-' + n[0], n[1]))); });
  };
  // What a plan was made from, for telling a change behind it. The look-alike list is no part of a plan, and a scan's end
  // writes it on these very two while the plan is open (seen live, 2026-12-05: Merge refused as "changed"); that write
  // moves Updated At, which Stash stamps into the picture's address - the picture itself is in `whole`.
  function mergeSig(whole, facts) { return JSON.stringify([whole, facts], function (k, v) { return k === LOOK_FIELD || k === 'image_path' ? undefined : v; }); }
  function mergeLine(list, cls, name, text) {
    var l = el('div', 'fid-merge-line ' + cls);
    l.appendChild(el('span', 'fid-merge-label', name + ': '));
    if (text !== undefined) l.appendChild(el('span', 'fid-merge-text', text));
    list.appendChild(l);
    return l;
  }
  // One of the two: their profile picture, ringed green where they are kept and red where they are deleted, and their link.
  MergeRun.prototype.whoEl = function (id, role) {
    var w = this.whole[id], one = el('span', 'fid-merge-one fid-merge-' + role), pic = el('img', 'fid-scan-who fid-merge-' + role + '-pic');
    pic.src = imageStamp(this.facts[id].image_path); pic.alt = ''; pic.loading = 'lazy';
    pic.title = 'The profile picture of ' + performerLabel(w) + (role === 'keep' ? ', who is kept.' : ', who is deleted.');
    one.appendChild(pic);
    one.appendChild(performerLink(w));
    return one;
  };
  MergeRun.prototype.otherId = function () { return this.ids[0] === this.keepId ? this.ids[1] : this.ids[0]; };
  // Both read whole, with their pictures, and what Stash counts of each. `again`: before the merge itself - resolves to
  // whether they read as the plan was made from.
  MergeRun.prototype.read = function (again) {
    var self = this, ids = this.ids;
    return Promise.all(ids.map(function (id) { return C.wholeInput('performers', id, true); }).concat(ids.map(mergeFacts))).then(function (r) {
      if (self.closed) return false;
      if (!r[0] || !r[1] || !r[2] || !r[3]) throw new Error('one of the two is gone');
      var whole = {}, facts = {};
      ids.forEach(function (id, i) { r[i].id = id; whole[id] = r[i]; facts[id] = r[i + 2]; });
      var unchanged = !!self.whole && mergeSig(whole, facts) === mergeSig(self.whole, self.facts);
      self.whole = whole;
      self.facts = facts;
      if (!self.keepId) {
        var f = ids.map(function (id) { return { id: id, links: (whole[id].stash_ids || []).length, db: (whole[id].stash_ids || []).some(function (x) { return /^https?:\/\/stashdb\.org\//i.test(x.endpoint || ''); }), scenes: facts[id].scene_count || 0 }; });
        self.keepId = mergeKeeper(f[0], f[1]);
      }
      if (!again) { self.render(); self.count(); }
      return unchanged;
    }).then(null, function (e) {
      if (self.closed) return false;
      self.failed = true;
      self.say('ERROR', 'The two performers could not be read (' + ((e && e.message) || e) + '). Close and try again.');
      self.render();
      return false;
    });
  };
  // How many scenes and images name the one to be deleted: read once for each of the two, as the keeper is chosen.
  MergeRun.prototype.count = function () {
    var self = this, id = this.otherId();
    if (this.refs[id] !== undefined) return;
    this.refs[id] = null;
    mergeRefs(id, function () { return self.closed; }).then(function (list) {
      if (self.closed) return;
      var n = function (f) { return list.filter(f).length; };
      self.refs[id] = { n: list.length, marks: n(function (r) { return r.not || r.yes; }), scan: n(function (r) { return r.scan; }), strong: n(function (r) { return r.strong; }) };
      self.render();
    }, function () { if (!self.closed) { self.refs[id] = -1; self.render(); } });
  };
  MergeRun.prototype.plan = function () { return mergePlan(this.whole[this.keepId], this.whole[this.otherId()], this.picks); };
  MergeRun.prototype.render = function () {
    var self = this, body = this.body, go = this.goBtn, busy = this.merging || this.undoing, ready = !!this.whole && !this.failed;
    this.renderNotes();
    while (body.firstChild) body.removeChild(body.firstChild);
    setText(this.closeBtn, busy ? (this.stopAsked ? 'Stopping…' : 'Stop') : this.merged ? 'Close' : 'Cancel');
    this.closeBtn.disabled = busy && this.stopAsked;
    this.closeBtn.title = busy ? this.undoing ? 'Stop the undo after the write being made. What it put back so far stays, and Undo History holds the rest.' : 'Stop after the scene or image being written. The merge itself is done: what is left names a performer who is gone, and Merge on any pair finds nothing of it - Scan for Face ID lists such a line as it is.'
      : this.merged ? (this.undoTried ? 'Close this dialog. The list of look-alikes is read again: a performer put back is a new one.'
        : 'Close this dialog. The pairs of the performer deleted leave the list of look-alikes; nothing is read or scanned again.') : 'Close this dialog. Nothing is written.';
    go.disabled = !ready || busy || this.merged;
    go.title = this.merged ? 'These two are merged.' : !ready ? 'The two performers are not read yet.' : busy ? 'The merge is being written.'
      : '# Merge\nDeletes one performer, as the first line says, after moving what is theirs to the other; then moves the Face Identifier lines that named them.\n---\n' +
        'Asks for a second press. Both are read again first: a change made meanwhile stops it, and the plan is shown anew. Undo History records the merge and can put the deleted performer back, under a new id.';
    setText(this.statusEl, this.status || '');
    var u = this.undoBtn, runId = this.result && this.result.run, J = coop().journal;
    u.style.display = this.merged ? '' : 'none';
    go.style.display = this.merged ? 'none' : '';
    u.disabled = busy || !!this.undone || !runId || !J;
    u.title = this.undone ? 'This merge is taken back.' : !runId || !J ? 'Undo History did not record this merge, so it cannot be taken back here.' : busy ? 'Wait for what is being written.'
      : '# Take this merge back, from Undo History\nPuts back what Undo History recorded of it: the performer deleted, under a new id, and what moved from them. Each thing it does is listed here.\n\n' +
        'The Face Identifier lines moved to the kept performer stay with them.\n---\nAsks for a second press where Ask Twice says so. Undo History holds the merge either way.';
    if (!ready) { if (!this.failed) body.appendChild(el('div', 'fid-quiet', 'Reading the two performers…')); return; }
    if (this.merged) { this.renderDone(body); return; }
    var keep = this.whole[this.keepId], otherId = this.otherId(), other = this.whole[otherId], kf = this.facts[this.keepId], gone = this.facts[otherId];
    var label = function (w, id) { return (w.name || 'unnamed') + (w.disambiguation ? ' (' + w.disambiguation + ')' : '') + idTag(id, w.name); };
    var who = el('div', 'fid-merge-who');
    this.ids.forEach(function (id) { who.appendChild(self.whoEl(id, id === self.keepId ? 'keep' : 'gone')); });
    var pickLab = el('label', 'fid-scan-opt fid-merge-keep'), pick = el('select', 'input-control form-control fid-merge-keeper');
    this.ids.forEach(function (id) {
      var o = el('option', '', label(self.whole[id], id) + ' - ' + plural(self.facts[id].scene_count || 0, 'scene') + ', ' + plural((self.whole[id].stash_ids || []).length, 'stash-box link'));
      o.value = id;
      pick.appendChild(o);
    });
    pick.value = this.keepId;
    pick.disabled = busy || this.merged;
    pickLab.title = '# The performer kept\nThe other is deleted once what is theirs has moved. As it opens: the one of the two who holds stash-box links; where both do, the one linked to stashdb.org; then the one on more scenes; then the lower id.\n---\n' +
      'The kept one\'s name stays as it is, and the other\'s joins the aliases.';
    pick.addEventListener('change', function () { self.keepId = pick.value; self.picks = {}; self.render(); self.count(); });
    pickLab.appendChild(el('span', '', 'Keep '));
    pickLab.appendChild(pick);
    who.appendChild(pickLab);
    body.appendChild(who);
    var list = el('div', 'fid-merge-lines'), line = function (cls, name, text) { return mergeLine(list, cls, name, text); };
    line('fid-merge-gone', 'To delete', label(other, otherId) + ', after ' + plural(gone.scene_count || 0, 'scene') + ', ' + plural(gone.image_count || 0, 'image') + ' and ' +
      plural(gone.gallery_count || 0, 'gallery', 'galleries') + ' move to ' + label(keep, this.keepId) + ' (now on ' + plural(kf.scene_count || 0, 'scene') + ').');
    var plan = this.plan();
    plan.lines.forEach(function (x) {
      if (x.kind !== 'pick') {
        var fl = line('fid-merge-' + x.kind, x.label);
        if (x.kind === 'filled') fl.appendChild(el('span', 'fid-merge-from', 'taken from the other: '));
        fl.appendChild(el('span', 'fid-merge-text', x.text));
        return;
      }
      var l = line('fid-merge-pick', x.label), sel = el('select', 'input-control form-control fid-merge-choice');
      x.options.forEach(function (t, i) {
        var o = el('option', '', (i ? 'The other\'s: ' : 'The kept one\'s: ') + (t.length > 80 ? t.slice(0, 77) + '…' : t));
        o.value = String(i);
        sel.appendChild(o);
      });
      sel.value = String(x.picked);
      sel.disabled = busy || self.merged;
      sel.title = '# ' + x.label + '\nThe two hold different values, and one performer holds one: choose which.\n\nThe kept one\'s :: ' + x.options[0] + '\nThe other\'s :: ' + x.options[1] + '\n\nAs it opens: the kept one\'s, unless the other\'s says more - a date with its month or day, a text that holds the kept one\'s whole.\n---\nThe value not chosen is lost with the merge; Undo History holds it.';
      sel.addEventListener('change', function () { self.picks[x.key] = sel.value === '1' ? 'other' : 'keep'; self.render(); });
      l.appendChild(sel);
    });
    if (!plan.lines.length) line('fid-merge-kept fid-quiet', 'Fields', 'the other holds nothing the kept one lacks.');
    var n = this.refs[otherId];
    line('fid-merge-refs', 'Face Identifier', n == null ? 'counting the scenes and images whose exceptions, confirmations or scan hits name the one deleted…'
      : n === -1 ? 'the scenes and images naming the one deleted could not be counted; they are searched again after the merge.' : mergeRefsText(n));
    if (!coop().journal) line('fid-merge-nohistory fid-WARN', 'Undo History', 'is not running: this merge cannot be taken back.');
    body.appendChild(list);
  };
  // The merge as it was written (the user, 2026-12-05: "Display details of the result of the merge"): who is kept and what
  // they are on now, who was deleted, each field as the plan wrote it, the Face Identifier lines, and what an Undo did.
  MergeRun.prototype.renderDone = function (body) {
    var res = this.result, list = el('div', 'fid-merge-lines'), line = function (cls, name, text) { return mergeLine(list, cls, name, text); };
    if (!res) { body.appendChild(el('div', 'fid-quiet', 'Reading the merge back…')); return; }
    var who = el('div', 'fid-merge-who'), other = this.whole[res.src], gone = res.gone, now = res.after, w = res.lines;
    var counts = function (f) { return plural(f.scene_count || 0, 'scene') + ', ' + plural(f.image_count || 0, 'image') + ' and ' + plural(f.gallery_count || 0, 'gallery', 'galleries'); };
    who.appendChild(this.whoEl(res.keepId, 'keep'));
    body.appendChild(who);
    line('fid-merge-kept-now', 'Kept', performerLabel(this.whole[res.keepId]) + (now ? (this.undone ? ', after the merge on ' : ', now on ') + counts(now) + '.' : '.'));
    line('fid-merge-gone', 'Deleted', performerLabel(other) + ': their ' + counts(gone) + ' moved to the kept one.');
    res.plan.lines.forEach(function (x) {
      var l = line('fid-merge-' + x.kind, x.label);
      if (x.kind === 'filled' || (x.kind === 'pick' && x.picked)) l.appendChild(el('span', x.kind === 'filled' ? 'fid-merge-from' : 'fid-merge-took', 'taken from the other: '));
      l.appendChild(el('span', 'fid-merge-text', x.kind === 'pick' ? x.options[x.picked] : x.text));
      if (res.off.indexOf(x.key) !== -1) l.appendChild(el('span', 'fid-WARN', ' - not as planned when read back'));
    });
    line('fid-merge-refs', 'Face Identifier', !w ? (this.merging ? 'moving the lines that named the one deleted…' : 'the lines that named the one deleted were not moved.')
      : w.done || w.failed || w.left ? 'lines moved on ' + plural(w.done, 'scene or image', 'scenes and images') + (w.failed ? ', ' + w.failed + ' not written' : '') + (w.left ? ', ' + w.left + ' left at Stop' : '') + '.'
        : 'no scene or image named the one deleted.');
    line('fid-merge-history' + (res.run ? '' : ' fid-WARN'), 'Undo History', res.run ? 'holds this merge' + (this.undone ? '.' : ': Undo, below, takes it back.') : 'did not record this merge: it cannot be taken back.');
    (this.undoLines || []).forEach(function (t) { line('fid-merge-undone fid-' + t[0], 'Undo', t[1]); });
    body.appendChild(list);
  };
  // The merge taken back by Undo History's own undo, each thing it does a line of the result.
  MergeRun.prototype.undo = function () {
    var self = this, u = this.undoBtn, J = coop().journal, run = this.result && this.result.run;
    if (u.disabled || this.merging || this.undoing || this.undone || !run || !J || !pressTwice(this, u, 'write', 'undo')) return;
    this.undoing = this.undoTried = true;
    this.stopAsked = false;
    this.status = 'Undoing the merge…';
    this.undoLines = [];
    this.render();
    var say = function (kind, text) { self.undoLines.push([kind === 'ERROR' ? 'ERROR' : kind === 'UNDO' ? 'INFO' : 'WARN', text]); if (!self.closed) self.render(); };
    J.entries(run).then(J.plan).then(function (plan) {
      plan.items.forEach(function (x) { if (x.status !== 'ok') say('WARN', 'not undone - ' + x.reason + '.'); });
      return J.undo(plan, function (kind, text, w) { say(kind, (w && w.name ? '"' + w.name + '" [' + w.id + ']: ' : '') + text + '.'); }, { stop: function () { return self.stopAsked; } });
    }).then(function (res) {
      self.undone = !!res && !res.failed && !res.stopped && !!res.written;
      say(self.undone ? 'UNDO' : 'WARN', self.undone ? 'the merge is taken back: ' + plural(res.written, 'write') + '.'
        : 'the merge is not all taken back' + (res && res.stopped ? ', stopped' : '') + ': Undo History holds what is left.');
    }, function (e) { say('ERROR', 'the undo failed: ' + ((e && e.message) || e) + '.'); }).then(function () {
      self.undoing = false;
      self.status = '';
      if (!self.closed) self.render();
    });
  };
  MergeRun.prototype.merge = function () {
    var self = this, go = this.goBtn;
    if (go.disabled || this.merging || this.merged || !pressTwice(this, go, 'danger')) return;
    var keepId = this.keepId, src = this.otherId(), lease = C.lease(PLUGIN_ID, 'Face Identifier (merge)', LEASE_TTL_MS);
    this.merging = true;
    this.status = 'Reading both again…';
    this.render();
    var end = function () { lease.release(); self.merging = false; self.status = ''; if (!self.closed) self.render(); };
    this.read(true).then(function (unchanged) {
      if (self.closed || self.failed) return null;
      if (!unchanged) { self.say('WARN', 'One of the two changed since the plan was shown. Nothing was written: read the plan again, then press Merge.'); return null; }
      var plan = self.plan(), keep = self.whole[keepId], input = { source: [src], destination: keepId };
      if (Object.keys(plan.values).length > 1) input.values = plan.values;
      self.status = 'Merging…';
      self.render();
      var sent = C.mergeRecorded('performers', input, { plugin: PLUGIN_SHORT_NAME, label: 'Performers merged' });
      return sent.sent.then(function () {
        self.merged = true;
        return Promise.all([sent.recorded, C.wholeInput('performers', keepId, false), readPerformer(src), galleryDrop([src]).then(null, function () {}),
          mergeFacts(keepId).then(null, function () { return null; })]);
      }).then(function (r) {
        // A list reads back in Stash's order, not the order sent (aliases, seen live 2026-12-05): compared as what it holds.
        var held = function (v) {
          return JSON.stringify(Array.isArray(v) ? v.map(function (x) { return x && typeof x === 'object' ? x.endpoint + '|' + x.stash_id : String(x); }).sort() : v);
        };
        var after = r[1] || {}, off = Object.keys(plan.values).filter(function (k) {
          if (k === 'id' || k === 'image') return false;
          if (k !== 'custom_fields') return held(after[k]) !== held(plan.values[k]);
          return Object.keys(plan.values.custom_fields.partial).some(function (c) { return (after.custom_fields || {})[c] !== plan.values.custom_fields.partial[c]; });
        });
        self.say(r[2] ? 'ERROR' : 'INFO', r[2] ? 'Stash accepted the merge, but the performer to delete is still there.' : 'Merged into ' + performerLabel({ id: keepId, name: keep.name, disambiguation: keep.disambiguation }) + '.' +
          (r[0] ? ' Undo History can take it back.' : ' Undo History did not record it.'));
        if (off.length) self.say('WARN', 'Not as planned when read back: ' + off.map(mergeLabel).join(', ') + '.');
        self.result = { keepId: keepId, src: src, gone: self.facts[src], after: r[4], plan: plan, run: r[0] || null, off: off, lines: null };
        self.status = 'Moving the Face Identifier lines…';
        self.render();
        return mergeRewrite(src, { id: keepId, name: performerName(keep) }, { stopped: function () { return self.stopAsked || self.closed; },
          step: function (at, total) { lease.renew(); self.status = 'Moving the Face Identifier lines… ' + at + ' of ' + total; setText(self.statusEl, self.status); } });
      }).then(function (w) {
        if (self.result) self.result.lines = w;
        if (w.done || w.failed || w.left) self.say(w.failed || w.left ? 'WARN' : 'INFO', 'Face Identifier lines moved on ' + plural(w.done, 'scene or image', 'scenes and images') + '.' + w.said +
          (w.failed ? ' ' + w.failed + ' could not be written.' : '') + (w.left ? ' ' + w.left + ' left when it was stopped.' : '') +
          (w.failed || w.left ? ' Those still name a performer who is gone.' : ''));
      });
    }).then(end, function (e) {
      self.say('ERROR', (self.merged ? 'After the merge: ' : 'Nothing was merged: ') + ((e && e.message) || e));
      end();
    });
  };
  MergeRun.prototype.close = function () {
    if (this.closed || this.merging || this.undoing) return;
    this.closed = true;
    pressDisarm(this);
    unwireEscape(this);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (_merge === this) _merge = null;
    if (!this.merged || this.look.closed) return;
    // A merge left as written takes one performer out of the list; one undone, or half undone, changed more than that.
    if (this.undoTried || !this.result) this.look.reread(); else this.look.drop(this.result.src);
  };
  // ===== Advanced Merge...: Merge Performers from a performer's own page ==================================================
  // Beside Stash's own Merge... (the user, 2026-12-05: "a button 'Advanced Merge...' next to the standard [Merge...]"). The other
  // performer is found by name; the plan, the merge and its Undo are Merge Performers' own. Stash's button is known by its English
  // caption: under another language there is none to stand beside, and no button.
  var ADV_BTN_ID = 'fid-adv-merge', PICK_MAX = 25, _pick = null;
  function stashMergeButton() {
    var all = document.querySelectorAll('.details-edit button');
    for (var i = 0; i < all.length; i++) if (all[i].id !== ADV_BTN_ID && /^Merge(\.\.\.|…)$/.test(String(all[i].textContent || '').trim())) return all[i];
    return null;
  }
  function advTick() {
    var m = /^\/performers\/(\d+)(\/|$)/.exec(String((window.location || {}).pathname || '')), btn = document.getElementById(ADV_BTN_ID), anchor = m ? stashMergeButton() : null;
    if (btn && (!anchor || btn.parentNode !== anchor.parentNode || btn._fidEntity !== m[1])) { btn.parentNode.removeChild(btn); btn = null; }
    if (!anchor || btn) return;
    var id = m[1];
    btn = el('button', 'btn ' + PLUGIN_BTN_VARIANT + ' fid-btn', 'Advanced Merge...');
    btn.type = 'button';
    btn.id = ADV_BTN_ID;
    btn._coopOwner = PLUGIN_ID;
    btn._fidEntity = id;
    btn.title = '# Advanced Merge...\n' + PLUGIN_NAME + '\'s merge of this performer with another, found by name: a plan says who is kept, what moves and what would be lost, ' +
      'with a pick where the two differ, and its dialog can undo the merge.\n\nIt only reads until you press Merge in the plan.';
    btn.addEventListener('click', function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (!_pick && !_merge && !_active) new PickRun(id);
    });
    anchor.parentNode.insertBefore(btn, anchor.nextSibling);
  }
  function PickRun(id) {
    var self = this;
    this.id = String(id); this.rows = null; this.said = 'Type a name.'; this.seq = 0; this.closed = false;
    injectStyle();
    this.backdrop = el('div', 'fid-backdrop');
    this.modal = el('div', 'fid-modal fid-rebuild');
    var head = el('div', 'fid-head');
    head.appendChild(el('div', 'fid-title', PLUGIN_SHORT_NAME + ' - Advanced Merge'));
    head.appendChild(el('div', 'fid-note', 'Find the other performer by their name or an alias, then press Merge With... on their line: the plan opens for the two. ' +
      'Nothing is written before the plan\'s own Merge.'));
    this.modal.appendChild(head);
    var body = el('div', 'fid-planbody fid-review-body'), box = el('input', 'text-input form-control fid-pick-q');
    box.type = 'text';
    box.placeholder = 'Name or alias';
    box.title = 'The other performer\'s name or an alias, or a part of one. The first ' + PICK_MAX + ' Stash finds are listed as you type.';
    box.addEventListener('input', function () { self.find(box.value); });
    body.appendChild(box);
    this.listEl = el('div', 'fid-pick-list');
    body.appendChild(this.listEl);
    this.modal.appendChild(body);
    var foot = el('div', 'fid-foot');
    this.closeBtn = button('Close', 'fid-close');
    this.closeBtn.title = 'Close this dialog.';
    this.closeBtn.addEventListener('click', function () { self.close(); });
    foot.appendChild(this.closeBtn);
    this.modal.appendChild(foot);
    this.backdrop.appendChild(this.modal);
    document.body.appendChild(this.backdrop);
    wireEscape(this, 'fid');
    _pick = this;
    this.render();
    if (box.focus) box.focus();
  }
  // The search, a quarter second after the last key; an answer to an older text is dropped.
  PickRun.prototype.find = function (text) {
    var self = this, q = String(text || '').trim(), seq = ++this.seq;
    if (!q) { this.rows = null; this.said = 'Type a name.'; this.render(); return; }
    setTimeout(function () {
      if (self.closed || seq !== self.seq) return;
      gqlRequest('query FIDMergePick($q: String!, $n: Int!) { findPerformers(filter: { q: $q, per_page: $n, sort: "name", direction: ASC }) { count performers { id name disambiguation alias_list stash_ids { endpoint stash_id } } } }',
        { q: q, n: PICK_MAX }).then(function (d) {
        if (self.closed || seq !== self.seq) return;
        var f = (d || {}).findPerformers || {}, all = f.performers || [];
        self.rows = all.filter(function (p) { return String(p.id) !== self.id; });
        self.said = !self.rows.length ? 'No other performer matches.'
          : (Number(f.count) || 0) > all.length ? 'The first ' + all.length + ' of ' + f.count + ' performers Stash finds: type more of the name for fewer.' : plural(self.rows.length, 'performer') + ' found.';
        self.render();
      }, function (e) {
        if (self.closed || seq !== self.seq) return;
        self.rows = null;
        self.said = 'The performers could not be searched (' + ((e && e.message) || e) + ').';
        self.render();
      });
    }, 250);
  };
  PickRun.prototype.render = function () {
    var self = this, list = this.listEl;
    while (list.firstChild) list.removeChild(list.firstChild);
    list.appendChild(el('div', 'fid-progress', this.said));
    (this.rows || []).forEach(function (p) {
      var row = el('div', 'fid-mergepick-row'), go = button('Merge With...', 'fid-pick-go');
      go.className = go.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
      go.title = '# Merge With...\nOpens the merge plan for the performer of this page and ' + performerLabel(p) + ': who is kept, what moves and what would be lost. ' +
        'Nothing is written before the plan\'s own Merge.';
      go.addEventListener('click', function () { self.open(p.id); });
      row.appendChild(go);
      row.appendChild(performerLink(p));
      if ((p.alias_list || []).length) row.appendChild(el('span', 'fid-rev-count', ' - also ' + p.alias_list.join(', ')));
      list.appendChild(row);
    });
  };
  // The plan for the two. Behind it stands the page, not a look-alike list: after a merge left as written the kept performer's
  // page opens where this one was deleted, and this one is read again otherwise - and after an Undo.
  PickRun.prototype.open = function (other) {
    var id = this.id;
    if (_merge || String(other) === id) return;
    this.close();
    var run, behind = { closed: false, reread: refreshPage, drop: function (src) {
      if (String(src) === id && run.result) window.location.assign('/performers/' + run.result.keepId); else refreshPage();
    } };
    run = new MergeRun(behind, id, other);
  };
  PickRun.prototype.close = function () {
    if (this.closed) return;
    this.closed = true;
    unwireEscape(this);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (_pick === this) _pick = null;
  };
  if (document.addEventListener) {
    document.addEventListener('click', function (event) {
      var target = event.target, btn = target && target.closest ? target.closest('button') : null;
      // Core's check also asks the button's own SettingGroup for this plugin's heading: another plugin may name a task alike.
      var task = btn ? ownTaskName(btn, PLUGIN_NAME, TASK_NAMES) : null;
      if (!task) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      if (_gallery || _active || _review || _scan || _look || _notRun) return;
      if (task === TASK_SCAN) new ScanRun(); else if (task === TASK_LOOK) new LookRun(); else if (task === TASK_REVIEW) new ReviewRun(); else new GalleryRun();
    }, true);
  }

  // ===== The page: the button, the keys, a performer's samples ==========================================================
  var WHO_BTN_ID = 'fid-who-btn', SRC_ROW_CLASS = 'fid-src-row', WHO_LABEL = 'Face ID';
  // The button says what it will search (the user, 2026-12-03: "Face ID <Cover/Frame/Image>..."): the image, the frame the
  // player shows, or the scene's cover while the player has shown none. The dots: it opens a dialog.
  function whoWhat(type) { return type === 'image' ? 'Image' : sceneVideo() ? 'Frame' : 'Cover'; }
  function whoCaption(type) { return WHO_LABEL + ' ' + whoWhat(type) + '...'; }
  // A setting as keys: [] for off, null for something that is not one or two single keys.
  function keysOf(v) {
    var t = String(v == null ? '' : v).trim().toLowerCase();
    if (!t) return [];
    var ks = t.split(/\s+/);
    return ks.length <= 2 && ks.every(function (k) { return k.length === 1; }) ? ks : null;
  }
  function shortcut() {
    var ks = keysOf(settings().a1ShortcutKey);
    return ks === null ? keysOf(DEFAULTS.a1ShortcutKey) : ks;
  }
  function whoTitle(type) {
    var ks = shortcut(), what = whoWhat(type);
    return '# ' + WHO_LABEL + ' ' + what + '\nFinds the faces in ' + (what === 'Image' ? 'this image' : what === 'Frame' ? 'the frame the player shows' : 'the scene\'s cover - the player has shown no frame yet') +
      ' and lists the performers who look most like the one you pick.\n\n' +
      'It only reads until you press an orange button there.' + lookWrites() + '\n---\n' +
      (ks.length ? 'Keys: ' + ks.join(' ').toUpperCase() + ' - press ' + ks.map(function (k) { return k.toUpperCase(); }).join(', then ') + ', outside a text box.'
        : 'No keyboard shortcut: set one in this plugin\'s settings.');
  }
  function openWho() {
    var rt = currentRoute();
    if (!rt || _active || _gallery || _review || _scan || _look || _notRun) return;
    new WhoRun(rt.type, rt.id);
  }
  function buttonTick() {
    var rt = currentRoute(), btn = document.getElementById(WHO_BTN_ID);
    if (!rt) {
      gate.once('route', 'not on a Scene or Image page');
      if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
      return;
    }
    injectStyle();
    var box = C.detailButtonContainer(SRC_ROW_CLASS), here = rt.type + ':' + rt.id;
    if (!box) {
      gate.once('route', 'no detail button row or tab strip on ' + ENTITIES[rt.type].label + ' [' + rt.id + '] - "' + WHO_LABEL + '" not shown');
      if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
      return;
    }
    if (btn && (btn.parentNode !== box || btn._fidEntity !== here)) { btn.parentNode.removeChild(btn); btn = null; }
    if (btn && btn._fidTitle !== whoTitle(rt.type)) { btn.title = btn._fidTitle = whoTitle(rt.type); setText(btn, whoCaption(rt.type)); }   // the keys, or what is on screen, changed
    if (!btn) {
      // Not Core's `button()`: that carries `btn-sm`, sized for a dialog's footer, and this one stands beside Stash's own.
      // Orange: its dialog's buttons write (the user, 2026-12-06: "should actually be orange since can modify things").
      btn = el('button', 'btn ' + PLUGIN_BTN_VARIANT + ' fid-btn', whoCaption(rt.type));
      btn.type = 'button';
      btn.id = WHO_BTN_ID;
      btn._coopOwner = PLUGIN_ID;
      btn._fidEntity = here;
      btn.title = btn._fidTitle = whoTitle(rt.type);
      btn.style = 'align-self:flex-start;';
      btn.addEventListener('click', function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); openWho(); });
      ensureRowSpacing(box);
      insertBeforeImportantAction(box, btn);
    }
    gate.once('route', '"' + WHO_LABEL + '" shown on ' + ENTITIES[rt.type].label + ' [' + rt.id + ']');
  }
  // The performers marked as not in the scene or image on screen: counted once on arriving and again after a write here, and
  // the button drawn while there is one (the user, 2026-12-03: "Offer a remove FID exception... button on scenes if any").
  var NOT_BTN_ID = 'fid-not-btn', _not = { key: null, n: 0 };
  function notTick() {
    var rt = currentRoute(), here = rt ? rt.type + ':' + rt.id : '', btn = document.getElementById(NOT_BTN_ID), box = rt ? C.detailButtonContainer(SRC_ROW_CLASS) : null;
    if (rt && _not.key !== here) {
      _not = { key: here, n: 0 };
      readNot(rt.type, rt.id).then(function (ent) { if (_not.key === here) { _not.n = ent ? ent.list.length + ent.yes.length : 0; if (_not.n) notTick(); } }, function () {});
    }
    var want = !!(rt && box && _not.key === here && _not.n);
    if (btn && (!want || btn.parentNode !== box || btn._fidEntity !== here)) { btn.parentNode.removeChild(btn); btn = null; }
    if (!want || btn) return;
    btn = el('button', 'btn ' + PLUGIN_BTN_VARIANT + ' fid-btn', NOT_LABEL);
    btn.type = 'button';
    btn.id = NOT_BTN_ID;
    btn._coopOwner = PLUGIN_ID;
    btn._fidEntity = here;
    btn.title = '# Remove FID Exception\nLists the performers marked as not in this ' + ENTITIES[rt.type].label.toLowerCase() + ' - ' + PLUGIN_NAME + ' does not suggest them for it - ' +
      'and takes the ones you tick off that list.\n\nIt only reads until you tick one there and press Remove.';
    btn.style = 'align-self:flex-start;';
    btn.addEventListener('click', function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (!_active && !_notRun) new NotRun(rt.type, rt.id);
    });
    insertBeforeImportantAction(box, btn);
  }
  var KEY_SEQUENCE_MS = 1000, _keyT = 0, _keyPrev = '';
  function typing(t) {
    var tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    return tag === 'textarea' || tag === 'select' || !!(t && t.isContentEditable) ||
      (tag === 'input' && !/^(checkbox|radio|button|submit|reset)$/i.test(t.type || ''));
  }
  // True where the key was ours and must go no further.
  function onKey(ev) {
    if (ev.ctrlKey || ev.altKey || ev.metaKey || typing(ev.target) || _active || _notRun) { _keyT = 0; return false; }
    var key = String(ev.key || '').toLowerCase(), ks = shortcut();
    if (/^(shift|capslock|control|alt|meta|os|altgraph)$/.test(key) || !ks.length) return false;
    var armed = _keyT && Date.now() - _keyT <= KEY_SEQUENCE_MS ? _keyPrev : '';
    var hit = ks.length === 1 ? key === ks[0] : armed === ks[0] && key === ks[1];
    _keyT = !hit && ks.length === 2 && key === ks[0] ? Date.now() : 0;
    _keyPrev = key;
    if (!hit) return false;
    var btn = document.getElementById(WHO_BTN_ID);
    if (!btn || btn.disabled || btn.offsetParent === null) return false;
    btn.click();
    return true;
  }
  // One listener for the life of the page, under `__GTTx__`, handing each key to the newest evaluation's handler: Stash's
  // Reload plugins evaluates this script again.
  function watchKeys() {
    var ns = window.__GTTx__;
    ns.fidKeySeen = onKey;
    if (ns.fidKeyWrap || !window.addEventListener) return;
    ns.fidKeyWrap = true;
    var swallow = false;
    window.addEventListener('keydown', function (ev) {
      swallow = typeof ns.fidKeySeen === 'function' && ns.fidKeySeen(ev) === true;
      if (swallow) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('keypress', function (ev) {
      if (swallow) { swallow = false; ev.preventDefault(); ev.stopImmediatePropagation(); }
    }, true);
  }

  // A performer's confirmed samples, listed on their page as Stash lists a detail: where each came from, when, and Remove.
  // Read once on arriving at the page and again after a write of ours; the raw field's own row is hidden while the setting says so.
  var SAMPLES_ID = 'fid-samples', _samples = { id: null, state: '', parsed: null }, _samplesOpen = null;
  // Stash's own chevron, as its `CollapseButton` draws it.
  var CHEVRON = '<svg class="svg-inline--fa fa-icon fa-fw fid-chev" viewBox="0 0 512 512" aria-hidden="true" focusable="false" ' +
    'style="height:1em;"><path fill="currentColor" d="M233.4 406.6c12.5 12.5 32.8 12.5 45.3 0l192-192c12.5-12.5 ' +
    '12.5-32.8 0-45.3s-32.8-12.5-45.3 0L256 338.7 86.6 169.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l192 192z"/></svg>';
  function readSamples(id) {
    if (_samples.id !== id) _samplesOpen = null;   // shut again at each performer
    _samples = { id: id, state: 'reading', parsed: null, name: '' };
    readPerformer(id).then(function (p) {
      if (_samples.id !== id) return null;
      // The face the gallery holds for their profile picture: none with no image, `unread` where it holds none for this image.
      var has = !!p && hasOwnImage(p.image_path);
      return (has ? galleryRow(id).then(null, function () { return null; }) : Promise.resolve(null)).then(function (row) {
        if (_samples.id !== id) return;
        _samples.state = 'read';
        _samples.performer = p;
        var tag = String(settings().a5ExcludeTag || '').trim().toLowerCase();
        _samples.out = !p ? null : { field: fieldExcludes(p), tag: tag ? ((p.tags || []).filter(function (t) { return String(t.name).toLowerCase() === tag; })[0] || {}).name || '' : '' };
        _samples.parsed = p ? parseSamples((p.custom_fields || {})[FIELD]) : null;
        _samples.own = !has ? null : row && row.stamp === imageStamp(p.image_path) && row.model === MODEL_ID ? { vec: row.vec || null, box: row.box || null, n: row.n } : { unread: true };
        samplesTick();
      });
    }).then(null, function () { if (_samples.id === id) _samples.state = 'failed'; });
  }
  // The faces Face ID compares with for this performer, on one line - the profile picture's, then each sample (the user,
  // 2026-12-03: "only show all the faces used on one line if any (9 max including profile picture) and a button to open FID
  // review dialog"). Each read once, and only for a fold that is open; a face's place is there shut too, a `detail-item` as
  // Stash's own, so Core's count beside the heading is the faces': the profile picture's where it is used, and each sample
  // (the user, 2026-12-05: "It should include the profile picture if used. If only profile picture, it should say 1").
  function facesLine(p, parsed, own, open) {
    var line = el('div', 'fid-sample-faces'), rows = [], kept = _samples.pics || (_samples.pics = {});
    if (own && own.vec && !own.aside) rows.push({ key: 'own', row: { kind: 'image', box: own.box, n: own.n }, tip: 'The face found in their profile picture.' });
    parsed.samples.forEach(function (x, at) {
      var src = parseSource(x.src), day = x.at ? ', kept ' + x.at : '';
      // `tip` alone where the source cannot be read; `note` under the card of the scene or image it came from.
      rows.push({ key: at + x.e.slice(0, 16), row: { kind: 'sample', src: x.src }, src: src, tip: 'Sample ' + (at + 1) + (src ? ', from ' + sourceLabel(src) : '') + day + '.',
        note: src ? 'Face ID sample ' + (at + 1) + sourceLabel(src).replace(/^[^\]]*\]/, '') + day + '.' : '' });
    });
    rows.forEach(function (r) {
      // A sample is a link to where it came from, the scene at its time, with Core's card naming it on hover (the user, 2026-12-10:
      // "showing 'Sample 3, from Scene [29192] at 8:50, kept 2026-12-05' instead of giving link to scene with name").
      var pic = el(r.src ? 'a' : 'span', 'fid-rev-pic detail-item' + (r.row.kind === 'sample' ? ' fid-sample' : ' fid-sample-profile'), '…');
      pic.title = r.tip;
      if (r.src) {
        pic.href = '/' + r.src.type + 's/' + r.src.id + (r.src.seconds === null ? '' : '?t=' + Math.floor(r.src.seconds));
        if (linkTarget()) pic.target = linkTarget();
        // COMPAT: a Core whose `entityTip` takes no note, where the card says nothing of the sample (since GTTxCore 6.81.1); remove when the Core floor is 6.81.1.
        entityTip(pic, ENTITIES[r.src.type].journal, r.src.id, r.note);
      }
      line.appendChild(pic);
      if (open) (kept[r.key] = kept[r.key] || rowPicture(p, r.row)).then(function (c) { pic.textContent = ''; pic.appendChild(c); },
        function (e) { pic.textContent = 'No picture: ' + ((e && e.message) || e) + '.'; });
    });
    return line;
  }
  function hideFieldRows(on) {
    var names = document.querySelectorAll('.custom-fields .detail-item-title, .custom-fields-row .custom-fields-field label'), i, n, row;
    for (i = 0; i < names.length; i++) {
      n = names[i];
      // The name as Stash draws it (`Shared/CustomFields.tsx`): a colon after it on the page, none in the Edit tab's label.
      var named = String(n.textContent || '').replace(/:\s*$/, '').trim();
      if (named !== FIELD && named !== LOOK_FIELD) continue;
      row = n.parentNode;
      while (row && !/(^|\s)(detail-item|custom-fields-row)(\s|$)/.test(row.className || '')) row = row.parentNode;
      if (!row) continue;
      var has = /(^|\s)fid-hidden(\s|$)/.test(row.className || '');
      if (on && !has) row.className = (row.className ? row.className + ' ' : '') + 'fid-hidden';
      if (!on && has) row.className = row.className.replace(/(^|\s)fid-hidden(?=\s|$)/, '').trim();
    }
  }
  function samplesTick() {
    var id = performerRoute(), panel = document.getElementById(SAMPLES_ID);
    if (!id) { if (panel && panel.parentNode) panel.parentNode.removeChild(panel); _samples = { id: null, state: '', parsed: null }; return; }
    injectStyle();
    hideFieldRows(settings().a2HideSamplesField !== false);
    if (_samples.id !== id) readSamples(id);
    var parsed = _samples.parsed, group = document.querySelector('.detail-group'), own = _samples.own || null, out = _samples.out || { field: false, tag: '' };
    var isOut = out.field || !!out.tag;
    var want = _samples.state === 'read' && parsed && (!parsed.absent || own || isOut || excludeField()) && group ? _samples.id + '|out' + (out.field ? 'f' : '') + out.tag + '|' + excludeField() + '|' + (parsed.ok ? parsed.model + '|' + parsed.samples.map(function (x) { return x.e.slice(0, 16) + x.src + x.at; }).join('|') + (parsed.off ? '|x' + (parsed.off.all ? 'a' : '') + parsed.off.at : '') : 'unreadable') + '|own' + (!own ? '-' : own.unread ? 'u' : own.vec ? 'f' : 'n') : '';
    // What cannot be used is said without a click: the fold opens on it until the user folds it (`_samplesOpen` null till then).
    var open = !!want && (_samplesOpen !== null ? _samplesOpen : !parsed.ok || parsed.model !== MODEL_ID || isOut);
    if (want) want += open ? '|open' : '|shut';
    if (panel && (panel._fidKey !== want || panel.parentNode !== group)) { panel.parentNode.removeChild(panel); panel = null; }
    // Whatever mounted after this one stands under it - ᝯㄝₓ Annotator's section, Stash's own Custom Fields once they are read: back
    // to the end, so this is always last (the user, 2026-12-09, of the two swapping: "7. Yes builds it"; 2026-12-10, of Face ID
    // Samples above Custom Fields and Annotations until a refresh: "Shouldn't Face ID Samples be last?").
    if (panel && panel.nextElementSibling) group.appendChild(panel);
    if (!want || panel) return;
    // Drawn as Stash draws a detail there (`Shared/DetailItem.tsx`, in `PerformerDetailsPanel.tsx`'s `detail-group`): a
    // `detail-item` with its title and value.
    panel = el('div', 'custom-fields fid-samples' + (open ? '' : ' fid-shut'));
    panel.id = SAMPLES_ID;
    panel._fidKey = want;
    var head = el('div', 'collapse-header'), fold = el('button', 'minimal collapse-button btn btn-primary');
    fold.type = 'button';
    fold.innerHTML = CHEVRON;
    var word = fold.appendChild(el('span', 'fid-samples-title'));   // its count Core's, as Custom Fields' beside it
    // COMPAT: a Core with no `headGlyph`, where the heading has no mark before its word (since GTTxCore 6.68.0); remove when the Core floor is 6.68.0.
    if (C.headGlyph) word.appendChild(C.headGlyph('samples'));
    word.appendChild(document.createTextNode('Face ID Samples'));
    fold.setAttribute('aria-expanded', open ? 'true' : 'false');
    fold.title = '# ' + (open ? 'Fold the Face ID samples away' : 'Show the Face ID samples') + '\nThe faces Face ID compares with for this performer: the one found in their profile picture, ' +
      'and each face you confirmed as theirs - a sample, kept as ' + DIM + ' numbers in the "' + FIELD + '" custom field, not as a picture.\n\n' +
      'Review Face ID Samples..., under them, is where one is removed.\n---\nShut again each time the page opens.';
    fold.addEventListener('click', function () { _samplesOpen = !open; samplesTick(); });
    head.appendChild(fold);
    head.appendChild(el('span', 'fid-by', PLUGIN_NAME));
    panel.appendChild(head);
    var value = el('div', 'fid-samples-items'), key = excludeField(), p = _samples.performer, good = parsed.ok && parsed.model === MODEL_ID;
    var say = function (cls, text) { value.appendChild(el('div', cls + ' fid-sample-off', text)); };
    if (out.tag) say('fid-WARN fid-sample-out', 'Left out of ' + PLUGIN_NAME + ' by the tag "' + out.tag + '": take the tag off to bring them back.');
    if (out.field) say('fid-WARN fid-sample-out', 'Left out of ' + PLUGIN_NAME + ' by the "' + key + '" custom field.');
    if (!parsed.ok) say('fid-WARN', 'The "' + FIELD + '" field cannot be read (' + parsed.why + ').');
    else if (parsed.model !== MODEL_ID) say('fid-WARN', plural(parsed.samples.length, 'sample') + ' of another model ("' + parsed.model + '"), not used.');
    if (own) own.aside = !!(good && parsed.off && (parsed.off.all || (own.vec && parsed.off.vec && dot(parsed.off.vec, own.vec) >= DUPLICATE_AT)));
    if (own && !isOut && (!own.vec || own.aside)) {
      say('fid-quiet fid-sample-own', own.aside ? (parsed.off.all ? 'Their profile picture is never used.' : 'The face of their profile picture is not used.') : own.unread ? 'Their profile picture is not read yet: Face ID or Rebuild Gallery... reads it.'
        : 'No face found in their profile picture.');
    }
    if (good && !isOut) value.appendChild(facesLine(p, parsed, own, open));
    var alike = isOut ? null : lookLine(p);
    if (alike) value.appendChild(alike);
    var review = button(TASK_REVIEW, 'fid-sample-review');
    review.className = review.className.replace('btn-secondary', 'btn-primary');
    review.title = '# Review Face ID Samples\nOpens the review on this performer alone: each face with its score, and the ticks that remove a sample, set the profile ' +
      'picture\'s face aside, or leave the performer out.\n\nIt only reads until you tick a change there and press Apply.' + lookWrites();
    review.addEventListener('click', function () { if (!(_gallery || _active || _review || _scan || _look || _notRun)) new ReviewRun(id); });
    value.appendChild(review);
    panel.appendChild(value);
    group.appendChild(panel);
  }

  // ── Wiring ────────────────────────────────────────────────────────────────
  //
  // One tick for everything on the page, on Core's page tick and its page changes (`mutations`).
  var _onSettings = false;
  function tick() {
    // Leaving Stash's settings: what was just set there is read again now, not when the timer next allows (a switch turned
    // off left its row hidden for ten seconds more, seen 2026-12-02).
    var onSettings = /^\/settings\b/.test(String((window.location || {}).pathname || ''));
    if (_onSettings && !onSettings) settingsRead.drop();
    _onSettings = onSettings;
    try { page.decorate(page.group()); } catch (e) { console.error('[fid] settings tick:', e); }
    try { var group = page.group(); if (group) { UX_ROW.tick(group); SCAN_ROW.tick(group); } } catch (e) { console.error('[fid] settings rows:', e); }
    try { describeFields(); } catch (e) { console.error('[fid] describing the custom fields:', e); }
    try { buttonTick(); } catch (e) { console.error('[fid] button tick:', e); }
    try { notTick(); } catch (e) { console.error('[fid] exception button tick:', e); }
    try { advTick(); } catch (e) { console.error('[fid] advanced merge button tick:', e); }
    try { samplesTick(); } catch (e) { console.error('[fid] samples tick:', e); }
    try { paintTaskButtons(PLUGIN_NAME, TASK_NAMES, function () { return PLUGIN_BTN_VARIANT; }); } catch (e) { console.error('[fid] task paint:', e); }
  }

  // The page watched through Core's shared page tick (`C.pageTick`): on its one-second timer, and on the frame after Stash's page
  // changes.
  C.pageTick(tick, { mutations: true });
  settings();   // warm the settings cache so the first press knows them
  // For ᝯㄝₓ Find Duplicate URLs: Merge Performers opened for two performers from a list of its own. `behind` is that list as the plan
  // sees it: `closed`, `drop(id)` once one is merged away, `reread()` after an Undo. False where it cannot open.
  // COMPAT: a Core with no `mergeRecorded`, where a merge would not reach Undo History (since GTTxCore 6.71.0); remove when the Core floor is 6.71.0.
  coop().api[PLUGIN_ID] = { version: PLUGIN_VERSION, mergePerformers: function (a, b, behind) {
    if (_merge || _pick || String(a) === String(b) || !C.mergeRecorded || !C.wholeInput) return false;
    new MergeRun(behind, a, b);
    return true;
  } };
  hooks.logic = { sharedBirth: sharedBirth, transcodeAt: transcodeAt, frameWhy: frameWhy, leftText: leftText, scanReadingText: scanReadingText, toHalf: toHalf, fromHalf: fromHalf, unit: unit, dot: dot, encodeVec: encodeVec, decodeVec: decodeVec, parseSamples: parseSamples,
    formatSamples: formatSamples, sourceText: sourceText, parseSource: parseSource, rank: rank, continentOf: continentOf, hintFacts: hintFacts,
    hintKeeps: hintKeeps, hintsSet: hintsSet, hintChoices: hintChoices, decodeFaces: decodeFaces, alignment: alignment, selfTestInput: selfTestInput,
    keysOf: keysOf, markState: markState, gifPicks: gifPicks, parseNot: parseNot, formatNot: formatNot, notIds: notIds, parseScan: parseScan, scanCap: scanCap, scanHits: scanHits, scanAgain: scanAgain, sharedUrls: sharedUrls, lookLists: lookLists, lookParse: lookParse, mergePlan: mergePlan, mergeKeeper: mergeKeeper, lookStep: lookStep, reviewPeople: reviewPeople, reviewFilter: reviewFilter, reviewSort: reviewSort, reviewDefaults: reviewDefaults, UNSET: UNSET, CONTINENT_CODES: CONTINENT_CODES, FACE_TEMPLATE: FACE_TEMPLATE, FIELD: FIELD };
  hooks.RealEngine = RealEngine;
  hooks.realFrames = RealFrames;
  hooks.models = { zipEntries: zipEntries, take: takeModels, kept: modelKept, files: MODEL_FILES };
  watchKeys();
  tick();
}());
