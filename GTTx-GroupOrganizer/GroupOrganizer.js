// Group Organizer
//
// Requires Stash 0.31.0 or newer.
//
// Keeps group collections in one shape. A collection - a group whose name starts with one "." - holds one group
// per feature release, named "<Series> NN", and each scene sits in its feature release's group at its number there and in the collection at
// feature release x 1000 + disk x 100 + scene. This reads every collection, lists what is missing or disagrees - a feature release group to
// make, a scene to place or number again, a name to pad - and writes what is ticked, each write recorded in ᝯㄝₓ
// Core's Undo History under this plugin's name. A scene saved with a new title or new groups gets the same offer for
// itself, asked before anything is written.
//
// The model, the reading of a title and the rules are in AGENTS.md next to this file, and the argument for them in
// NOTES.md.
(function gttxStart(gttxNamed) {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.61.6 or newer, told by the newest export it binds (`pressTwice`, a button that asks twice).
  // Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.pressTwice !== 'function') {
    var NAME = 'ᝯㄝₓ Group Organizer', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[gro] ' + NO_CORE);
    // Said where it shows, too: Stash still draws this plugin's task button from its .yml, and a
    // task pressed now is only queued, to fail in the server log. Plain DOM: no shared code is here.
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
  // The custom fields' names are settings (ᝯㄝₓ Core's Custom Field Names): this plugin starts once Core has read them and
  // keeps them for the page - Core says so across the page where one changes, until it is reloaded.
  var NAMES = C.fieldNamesNow();
  if (!NAMES) { if (!gttxNamed) C.whenFieldNames(function () { gttxStart(true); }); return; }
  // Shared with every ᝯㄝₓ plugin, from Core.
  var trim = C.trim, truthy = C.truthy, button = C.button, foldable = C.foldable;
  var coop = C.coop, plural = C.plural, linkTarget = C.linkTarget, copyToClipboard = C.copyToClipboard,
    saveLogFile = C.saveLogFile, keepLog = C.keepLog, droppedLine = C.droppedLine, holdWidth = C.holdWidth,
    entityTip = C.entityTip, staleReloadButton = C.staleReloadButton, el = C.el, paintButton = C.paintButton,
    hasOwn = C.hasOwn, foreignLease = C.foreignLease, dontShowAgain = C.dontShowAgain;

  var PLUGIN_ID = 'GroupOrganizer';
  var PLUGIN_NAME = 'ᝯㄝₓ Group Organizer';
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Group Organizer';
  // The one version that proves anything: the settings page reads the manifest, which can be
  // newer than the script the browser has cached.
  var PLUGIN_VERSION = '1.0.0';

  function gro(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }
  gro('[gro] GroupOrganizer.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-GroupOrganizer/README.md';
  var STYLE_ID = 'gro-style';
  var PLUGIN_BTN_VARIANT = 'btn-warning';
  var LEASE_TTL_MS = 60000;
  var LEASE_CAP_MS = 3600000;   // how long one Apply may keep renewing the lease
  var WRITE_CHUNK = 25;         // scenes read again and written per batch

  // Reacts to a scene save (the offer), so it stands down while a sibling's bulk run holds a lease;
  // and writes in bulk, under a lease of its own. Its page button takes its place among the siblings' by `order`, 8.
  coop().respecters[PLUGIN_ID] = true;
  coop().order[PLUGIN_ID] = 8;

  // ── Settings ──────────────────────────────────────────────────────────────
  //
  // The offer's switch on Stash's page; the rest in Collection Rules, a Core settings dialog, none of them in
  // the .yml. Each shown from the page's first paint (`showDefaults`).
  var DEFAULTS = {
    a1OfferOnSave: true,
    b1CollectionMark: '.',
    b2DirectorSuffix: ' - by ',
    c1DvdMultiplier: '1000',
    c2DiskMultiplier: '100',
    c3SceneMultiplier: '1',
    d1SceneWords: 'Scene, Chapter',
    d2DiskWords: 'Disk, Disc',
    d3ExtraWords: 'Extra, Extras, Bonus',
    d4PromoWords: 'Promo, Trailer',
    e1RetitleFormat: '{dvd} - Scene {scene}',
  };
  // Every setting's default, for Core's Reset to Default Settings.
  C.settingDefaults(PLUGIN_ID, function () { return DEFAULTS; });
  function settingsOf(raw) {
    var s = {};
    for (var k in DEFAULTS) {
      if (!hasOwn(DEFAULTS, k)) continue;
      var has = !!raw && hasOwn(raw, k) && raw[k] != null;
      // A text setting keeps its spaces: the suffix is " - by ".
      s[k] = typeof DEFAULTS[k] === 'boolean' ? (has ? truthy(raw[k]) : DEFAULTS[k]) : has ? String(raw[k]) : DEFAULTS[k];
    }
    return s;
  }
  function loadSettings(fresh) {
    return C.pluginConfig(fresh).then(function (d) {
      var all = ((d || {}).configuration || {}).plugins || {};
      return settingsOf(all[PLUGIN_ID]);
    });
  }
  C.showDefaults(PLUGIN_ID, function () {
    var out = {};
    for (var k in DEFAULTS) if (hasOwn(DEFAULTS, k)) out[k] = DEFAULTS[k];
    return out;
  });
  var _stored = null;
  function storedSettings() {
    if (!_stored) _stored = settingsOf(null);
    loadSettings(false).then(function (st) { _stored = st; }, function () {});
    return _stored;
  }

  // ── The model ─────────────────────────────────────────────────────────────
  //
  // The rules a scan goes by, from the settings: the collection mark, the suffix that ends a series, the three
  // multipliers, and the words each part of a title is spelled with.
  function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function wordsRe(list) {
    var w = String(list || '').split(',').map(function (x) { return trim(x); }).filter(Boolean)
      .sort(function (a, b) { return b.length - a.length; }).map(esc);
    return w.length ? '(?:' + w.join('|') + ')' : '(?!)';
  }
  function intOf(v, d) { var n = parseInt(trim(String(v == null ? '' : v)), 10); return n > 0 ? n : d; }
  function rulesOf(st) {
    st = st || settingsOf(null);
    var r = { mark: trim(st.b1CollectionMark) || '.', by: String(st.b2DirectorSuffix == null ? '' : st.b2DirectorSuffix),
      D: intOf(st.c1DvdMultiplier, 1000), K: intOf(st.c2DiskMultiplier, 100), S: intOf(st.c3SceneMultiplier, 1),
      scene: wordsRe(st.d1SceneWords), disk: wordsRe(st.d2DiskWords), extra: wordsRe(st.d3ExtraWords),
      promo: wordsRe(st.d4PromoWords), retitle: trim(st.e1RetitleFormat) || DEFAULTS.e1RetitleFormat };
    // An extra is 91-99 of the scene numbers, and a feature release holds nine disks: each range must stay under the next.
    r.overlap = 99 * r.S >= r.K ? 'an extra, 99 x ' + r.S + ', reaches one disk, ' + r.K
      : 9 * r.K + 99 * r.S >= r.D ? 'nine disks and their extras, ' + (9 * r.K + 99 * r.S) + ', reach one feature release, ' + r.D : '';
    return r;
  }

  // A collection: one mark, then not another. Two or more: a top-level group, or a collection of collections.
  function isCollection(name, r) {
    var n = String(name || '');
    return n.indexOf(r.mark) === 0 && n.indexOf(r.mark + r.mark) !== 0;
  }
  function isCategory(name, r) { return String(name || '').indexOf(r.mark + r.mark) === 0; }
  // The collection's name without its marks and its " - by ..." suffix: ".Night Train - by X" is "Night Train".
  function seriesOf(name, r) {
    var n = String(name || '');
    while (r.mark && n.indexOf(r.mark) === 0) n = n.slice(r.mark.length);
    var by = trim(r.by);
    if (by) {
      var m = new RegExp('\\s+' + esc(by).replace(/\s+/g, '\\s+') + '(?:\\s|$)', 'i').exec(n);
      if (m) n = n.slice(0, m.index);
    }
    return n.replace(/\s+/g, ' ').trim();
  }

  // Not a letter or a digit, in any script.
  var NA = '[^\\p{L}\\p{N}]';
  // The series matched loosely: any punctuation or none between its words, a plural s optional, any case.
  function loose(S) {
    return S.split(new RegExp(NA + '+', 'u')).filter(Boolean).map(function (w) {
      return esc(w.replace(/(..)s$/i, '$1')) + 's?';
    }).join(NA + '*');
  }
  function squash(x) { return String(x).toLowerCase().replace(new RegExp(NA + '+', 'gu'), ''); }

  // The parts of a title after its feature release number, wherever they stand: a disk, an extra disk, a scene (or its letter,
  // "Scene A?"), a second scene in the same file ("& 5"), an extra, a promo; and before the first of them, the subtitle.
  function partsOf(text, r) {
    var t = String(text || ''), first = t.length;
    var p = { disk: null, extraDisk: false, scene: null, letter: null, also: null, extra: null, extraBare: false, promo: null, sub: '' };
    function find(src) {
      var hit = new RegExp('(?:^|' + NA + ')' + src, 'iu').exec(t);
      if (hit) first = Math.min(first, hit.index);
      return hit;
    }
    if (find(r.extra + NA + '*' + r.disk + '(?![\\p{L}\\p{N}])')) p.extraDisk = true;
    var m = find(r.disk + '(?!\\p{L})' + NA + '*#?\\s*0*(\\d+)(?!\\d)');
    if (m) p.disk = +m[1];
    m = find(r.scene + '(?!\\p{L})\\s*#?\\s*(?:0*(\\d+)(?!\\d)|([A-Z])(?![\\p{L}\\p{N}]))(\\?)?(?:\\s*&\\s*0*(\\d+))?');
    if (m) {
      if (m[1] != null) p.scene = +m[1];
      else p.letter = m[2] + (m[3] || '');
      if (m[4] != null) p.also = +m[4];
    }
    m = find(r.extra + '(?!\\p{L})(?!' + NA + '*' + r.disk + ')\\s*#?\\s*(?:0*(\\d+)(?!\\d))?');
    if (m) { if (m[1] != null) p.extra = +m[1]; else p.extraBare = true; }
    m = find(r.promo + '(?!\\p{L})\\s*#?\\s*(?:0*(\\d+)(?!\\d))?');
    if (m) p.promo = m[1] != null ? +m[1] : 0;
    p.sub = t.slice(0, first).replace(new RegExp('^' + NA + '+|' + NA + '+$', 'gu'), '');
    p.at = first;
    return p;
  }

  // A title the series starts, then its feature release number: "<S> #13, Scene #04", "<S> 22 - Scene 4 - Promo 2", "<S> 8 (Disk 1)".
  // Null for any other - a title named for the scene. `spelled`: the series as this title spells it, where that differs.
  function parse(S, title, r) {
    var t = String(title || '').trim();
    if (!S || !t) return null;
    // The series' own closing punctuation ("What Now?!") is part of how the title spells it: `loose` matches its words alone,
    // and an end left outside was taken for another spelling and written a second time by RESPELL and in `head`.
    var end = (new RegExp(NA + '+$', 'u').exec(S) || [''])[0];
    var m = new RegExp('^(' + loose(S) + (end ? '(?:' + esc(end) + ')?' : '') + ')' + NA + '*(?:vol\\.?\\s*)?#?\\s*0*(\\d+)(?!\\d)', 'iu').exec(t);
    if (!m) return null;
    var p = partsOf(t.slice(m[0].length), r);
    p.dvd = +m[2];
    // The feature release's own title, "<S> 15: Subtitle": the series as the collection spells it, the rest as this title does.
    p.head = (S + t.slice(m[1].length, m[0].length + p.at)).replace(new RegExp(NA + '+$', 'u'), '');
    p.spelled = squash(m[1]) === squash(S) && m[1].replace(/\s+/g, ' ') === S ? null : m[1];
    return p;
  }

  // A whole feature release in one file: no scene, disk, extra or promo. A whole disk: a disk and nothing smaller.
  function isWhole(p) {
    return p.scene == null && !p.letter && p.disk == null && !p.extraDisk && p.extra == null && !p.extraBare && p.promo == null;
  }
  // A part below the disk: a scene, its letter, an extra or a promo.
  function hasPart(p) { return p.scene != null || !!p.letter || p.extra != null || p.extraBare || p.promo != null; }
  // A title giving no part - unread, or the feature release's or a disk's name alone, or named for the scene in its group - takes
  // its numbers from the first of its alternate titles that the series starts and that gives one, of the same feature release
  // and disk where the title names them (the user, 2026-11-12: "pick up the scene numbers by looking for matches in the
  // Alt-Titles ... That should prevent some erroneous renumber attempt"). The title, where it gives a part, wins.
  function fromAlt(S, s, p, r) {
    var al = String(((s.custom_fields || {})[ALT_TITLES]) || '').split('\n');
    for (var i = 0; i < al.length; i++) {
      var q = parse(S, trim(al[i]), r);
      if (!q || !hasPart(q) || (p && (q.dvd !== p.dvd || (p.disk != null && q.disk !== p.disk)))) continue;
      q.fromAlt = trim(al[i]);
      q.spelled = null;
      return q;
    }
    return null;
  }
  function isWholeDisk(p) {
    return (p.disk != null || p.extraDisk) && p.scene == null && !p.letter && p.extra == null && !p.extraBare;
  }

  function aliasList(a) { return String(a || '').split(',').map(function (x) { return trim(x); }).filter(Boolean); }
  // A feature release group's number: from its name, "<S> N" or "<S> N: Subtitle", else from an alias of that shape. `rest`: the
  // subtitle as the name writes it, kept in the name (the user, 2026-11-04: a feature release group may be named for its real title).
  function groupNumber(S, d) {
    var re = new RegExp('^' + loose(S) + NA + '*#?\\s*(\\d+)(?!\\d)((?:' + NA + '.*)?)$', 'iu');
    var m = re.exec(trim(d.name));
    if (m) return { n: +m[1], from: 'name', rest: m[2] };
    var al = aliasList(d.aliases);
    for (var i = 0; i < al.length; i++) {
      m = re.exec(al[i]);
      if (m) return { n: +m[1], from: 'alias', alias: al[i] };
    }
    return null;
  }

  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function entryOf(s, gid) {
    for (var i = 0; i < (s.groups || []).length; i++) if (String(s.groups[i].group.id) === gid) return s.groups[i];
    return null;
  }
  function byNumber(a, b) { return +a - +b; }
  function byIdOrder(a, b) { return +a.id - +b.id; }
  function isDefaultPicture(p) { return !p || /default=true/.test(p); }

  // A scene with no title goes by its file name, shown in italics (the user, 2026-11-04: "use filename instead").
  // In plain text "Untitled Scene beach.mp4 [12]" (Core's `entityText`; (the user, 2026-11-20: "Every plugin, through Core")). `led`: the words
  // before it say so already (`sceneParts`), so the file and the id alone.
  function refText(x) {
    var none = x.type === 'scenes' && (x.file || !x.name);
    return ((!none ? C.nameText(x.name, '') : x.led ? x.name : C.entityText('Scene', '', x.name)) + ' [' + x.id + ']').replace(/^ /, '');
  }
  // A scene in a sentence, its type's word before it: `Scene "A" [1]`, `Untitled Scene beach.mp4 [12]` - the words, then the link.
  function sceneParts(s) { var x = ref('scenes', s); x.led = true; return [C.nameLead('Scene', x.file ? '' : x.name), x]; }
  function ref(type, x) {
    if (type !== 'scenes') return { type: type, id: String(x.id), name: x.name };
    var t = trim(x.title);
    return { type: type, id: String(x.id), name: t || x.file || '', file: !t && !!x.file };
  }
  // A LISTED line: its words, the groups and scenes it names linked in place (`parts`), and the scenes a count stands for,
  // opened under it (`list`). `text`: the same as plain text, for the log.
  // A part is words, an entity (`type`), or words in a diff color (`c`).
  function noteOf(parts, list) {
    var text = parts.map(function (x) { return typeof x === 'string' ? x : x.type ? refText(x) : x.t; }).join('');
    return { parts: parts, list: list && list.length ? list : null, text: text };
  }
  // Two spellings of a series, word by word: the shared words on both sides, what differs gone on one and come on the other.
  function wordDiff(a, b) {
    var A = a.split(new RegExp('(' + NA + '+)', 'u')), B = b.split(new RegExp('(' + NA + '+)', 'u')), h = 0, t = 0;
    while (h < A.length && h < B.length && A[h] === B[h]) h++;
    while (t < A.length - h && t < B.length - h && A[A.length - 1 - t] === B[B.length - 1 - t]) t++;
    var side = function (X, c) {
      return [{ t: X.slice(0, h).join(''), c: 'same' }, { t: X.slice(h, X.length - t).join(''), c: c }, { t: X.slice(X.length - t).join(''), c: 'same' }]
        .filter(function (x) { return x.t; });
    };
    return { a: side(A, 'del'), b: side(B, 'add') };
  }
  // The lines that write a title alone, after a collection's scenes are placed.
  var TITLED = { title: true, retitle: true, respell: true };

  // One collection against the model: `lines` to offer, each with its default tick, and `notes` listed only. `byId`
  // is every group read, `scenes` every scene in the collection or one of its sub-groups; `also` the id of one more,
  // in none of them yet - the scene the offer is for.
  function planCollection(c, byId, scenes, r, also) {
    var cid = String(c.id), S = seriesOf(c.name, r), lines = [], notes = [];
    var out = { c: c, series: S, lines: lines, notes: notes, numOf: {}, width: 1, nameOf: null, subIds: [] };
    var subs = (c.sub_groups || []).map(function (x) { return byId[String(x.group.id)]; }).filter(Boolean);
    out.subIds = subs.map(function (d) { return String(d.id); });
    var numOf = out.numOf, groupOf = {}, family = {}, dvdFamily = {};
    family[cid] = true;
    subs.forEach(function (d) {
      family[String(d.id)] = true;
      var k = groupNumber(S, d);
      if (!k) return;
      if (hasOwn(groupOf, k.n)) {
        notes.push(noteOf(['Feature release groups ', ref('groups', groupOf[k.n]), ' and ', ref('groups', d), ' are both feature release ' + k.n + '; the first is used.']));
        return;
      }
      groupOf[k.n] = d;
      numOf[String(d.id)] = k;
      dvdFamily[String(d.id)] = true;
    });
    var mine = scenes.filter(function (s) {
      return s.id === also || (s.groups || []).some(function (g) { return hasOwn(family, String(g.group.id)); });
    });
    var pOf = {}, byDvd = {}, untitled = [], unread = [], spelled = {}, both = [];
    mine.forEach(function (s) {
      var title = trim(s.title);
      if (!title) { untitled.push(s); return; }
      var p = parse(S, title, r);
      // A title named for the scene, in a feature release group with a number: the feature release from the group, its parts from the title.
      var inNum = s.groups.filter(function (g) { return hasOwn(dvdFamily, String(g.group.id)); });
      if (!p && inNum.length === 1) {
        p = partsOf(title, r);
        p.dvd = numOf[String(inNum[0].group.id)].n;
        p.fromGroup = true;
      }
      if (!p || !hasPart(p)) p = fromAlt(S, s, p, r) || p;
      if (!p) { unread.push(ref('scenes', s)); return; }
      if (p.spelled) (spelled[p.spelled] = spelled[p.spelled] || []).push(ref('scenes', s));
      if (p.also != null) both.push(ref('scenes', s));
      pOf[s.id] = p;
      (byDvd[p.dvd] = byDvd[p.dvd] || []).push(s);
    });
    // A sub-group with no number holding the series' titles is a feature release group whose number is to be typed.
    var unnumbered = subs.filter(function (d) {
      if (hasOwn(numOf, String(d.id))) return false;
      return mine.some(function (s) { return pOf[s.id] && !pOf[s.id].fromGroup && entryOf(s, String(d.id)); });
    });
    unnumbered.forEach(function (d) { dvdFamily[String(d.id)] = true; });
    var width = 1;
    Object.keys(byDvd).concat(Object.keys(groupOf)).forEach(function (n) { width = Math.max(width, String(+n).length); });
    out.width = width;
    var nameOf = out.nameOf = function (n) { return S + ' ' + pad(n, width); };

    // The feature release groups' names: padded where only that differs (ticked); a name of another shape, numbered by an alias,
    // offered unticked, the name kept as an alias.
    Object.keys(groupOf).sort(byNumber).forEach(function (k) {
      var d = groupOf[k], n = +k, how = numOf[String(d.id)], want = nameOf(n) + (how.rest || '');
      if (d.name === want) return;
      // The alias that gave the number goes: the name says it now.
      var keep = aliasList(d.aliases).filter(function (a) { return a !== want && a !== how.alias; });
      lines.push({ kind: 'rename', type: 'groups', eid: String(d.id), what: d.name, gid: String(d.id), dvd: n, from: d.name, to: want,
        oldAliases: d.aliases == null ? '' : d.aliases, aliases: how.from === 'alias' ? keep.concat([d.name]).join(', ') : null,
        tick: how.from === 'name', tail: how.from === 'alias' ? ', "' + d.name + '" kept as an alias: its number comes from the alias "' +
          how.alias + '"' : '',
        text: 'to "' + want + '"' + (how.from === 'alias' ? ', "' + d.name + '" kept as an alias: its number comes from the alias "' +
          how.alias + '"' : '') });
    });
    unnumbered.forEach(function (d) {
      var guess = {};
      mine.forEach(function (s) { if (pOf[s.id] && entryOf(s, String(d.id))) guess[pOf[s.id].dvd] = (guess[pOf[s.id].dvd] || 0) + 1; });
      var hint = Object.keys(guess).sort(function (a, b) { return guess[b] - guess[a]; })[0];
      lines.push({ kind: 'dvdnum', type: 'groups', eid: String(d.id), what: d.name, gid: String(d.id), tick: false, hint: hint || '',
        from: d.name, oldAliases: d.aliases == null ? '' : d.aliases,
        text: 'has no feature release number in its name or aliases: type it to rename it "' + S + ' N", its name kept as an alias' +
          (hint ? ' (its titles say ' + hint + ')' : '') + '. Rescan afterwards to number its scenes.' });
    });

    // Every scene of each feature release, against the model.
    var touch = {};
    touch[cid] = true;
    Object.keys(dvdFamily).forEach(function (id) { touch[id] = true; });
    var creates = [];
    Object.keys(byDvd).map(Number).sort(byNumber).forEach(function (n) {
      var files = byDvd[n].slice().sort(byIdOrder), group = groupOf[n] || null, gid = group ? String(group.id) : 'new:' + n;
      // A title named for the scene, its feature release from its group, is never the whole feature release: it gets a box like
      // any title giving no part, its numbers kept (the user, 2026-11-12: a scene "with a completely different name than the
      // feature release name" offered "at 2903 -> 29000", ticked - "Dangerous").
      var only = files.length === 1 && isWhole(pOf[files[0].id]) && !pOf[files[0].id].fromGroup;
      var disks = files.every(function (f) { return isWholeDisk(pOf[f.id]); });
      // A whole feature release, or a feature release of whole disks, in no feature release group: the collection only (the user, 2026-11-04).
      var grouped = !!group || (!only && !disks);
      if (grouped && !group) {
        var subtitle = '';
        files.forEach(function (f) { if (!subtitle && pOf[f.id].sub && !pOf[f.id].fromGroup && !pOf[f.id].fromAlt) subtitle = pOf[f.id].head; });
        creates.push(n);
        lines.push({ kind: 'create', type: 'groups', eid: null, what: nameOf(n), dvd: n, name: nameOf(n), alias: subtitle, tick: true,
          studio: (c.studio && c.studio.id && c.studio.name) || '', director: c.director || '' });
      }
      var maxDisk = 0, extraDisks = 0, taken = {}, seen = {};
      files.forEach(function (f) { var p = pOf[f.id]; if (p.disk != null && !p.extraDisk) maxDisk = Math.max(maxDisk, p.disk); });
      // Each file's disk and part: an extra disk after the regular ones, an extra at 90 + N; a bare extra takes the first
      // of 91-99 left on its disk, once the numbered ones have theirs.
      var at = {};
      files.forEach(function (f) {
        var p = pOf[f.id], disk = p.extraDisk ? maxDisk + (++extraDisks) : (p.disk || 0), part = null, why = '';
        if (p.scene != null) part = p.scene;
        else if (p.extra != null) part = 90 + p.extra;
        if (disk > 9) why = 'disk ' + disk + ' is past the 9 a feature release holds';
        else if (p.scene != null && (p.scene < 1 || p.scene > 90)) why = 'scene ' + p.scene + ' is past the 1 to 90 a feature release or disk holds';
        else if (p.extra != null && (p.extra < 1 || p.extra > 9)) why = 'extra ' + p.extra + ' is past the 9 a feature release or disk holds';
        if (part != null && !why && p.promo == null) taken[disk + ':' + part] = true;
        at[f.id] = { disk: disk, part: why ? null : part, why: why };
      });
      files.forEach(function (f) {
        var a = at[f.id];
        if (!pOf[f.id].extraBare || a.why) return;
        for (var x = 91; x <= 99; x++) if (!taken[a.disk + ':' + x]) { taken[a.disk + ':' + x] = true; a.part = x; return; }
        a.why = 'no extra number is left on its disk';
      });
      files.forEach(function (f) {
        var p = pOf[f.id], a = at[f.id];
        if (a.why) { notes.push(noteOf(sceneParts(f).concat([': ' + a.why + '; not numbered.']))); return; }
        // A whole feature release, its title the feature release's alone: scene 0, its only file too (the user, 2026-11-12: "should typically get
        // the Scene 0"; "Make it scene 0 as well ... that way it can handle a manual addition implicitly"). One named for the
        // scene, its feature release from its group, stays boxed among others and as it is alone.
        var whole = !p.fromGroup && isWhole(p);
        var gIx = a.part != null ? a.disk * r.K + a.part * r.S : isWholeDisk(p) || whole ? a.disk * r.K : null;
        var cIx = only ? n * r.D : gIx != null ? n * r.D + gIx : null;
        if (gIx != null && p.promo == null && !only) {
          var k2 = a.disk + ':' + gIx;
          if (seen[k2]) notes.push(noteOf(sceneParts(seen[k2]).concat([' and '], sceneParts(f), [' are both ' + gIx + ' of feature release ' + n + ', neither a promo.'])));
          else seen[k2] = f;
        }
        var cur = f.groups.filter(function (g) { return hasOwn(touch, String(g.group.id)); })
          .map(function (g) { return { gid: String(g.group.id), ix: g.scene_index == null ? null : g.scene_index }; });
        var cNow = null, dNow = [];
        cur.forEach(function (g) { if (g.gid === cid) cNow = g; else dNow.push(g); });
        // No number from the title: placed with none, and a box for it; the collection's own number, if any, kept.
        var box = !only && gIx == null;
        if (box) cIx = cNow ? cNow.ix : null;
        var want = [{ gid: cid, ix: cIx }];
        // A box keeps the number its feature release group gives it, never wiped, and has it typed in where it reads as a scene of
        // this disk (the user, 2026-11-04: a title "if scene # available").
        var here = box ? dNow.filter(function (g) { return g.gid === gid; })[0] : null, typed = '';
        if (here && here.ix != null) {
          var rest = here.ix - a.disk * r.K;
          if (rest > 0 && rest < r.K && rest % r.S === 0 && rest / r.S <= 90) typed = String(rest / r.S);
        }
        // A whole feature release alone in its feature release group is its scene 0 there; one named for the scene stays as it is.
        if (only && group && !whole) dNow.forEach(function (g) { want.push(g); });
        else if (grouped) want.push({ gid: gid, ix: here ? here.ix : gIx });
        var same = want.length === cur.length && want.every(function (w) {
          return cur.some(function (g) { return g.gid === w.gid && g.ix === w.ix; });
        });
        if (same && !box) return;
        var kind = !cNow && !dNow.length ? 'place' : !cNow ? 'add' : grouped && !dNow.length ? 'place'
          : grouped && !dNow.some(function (g) { return g.gid === gid; }) ? 'move' : 'renumber';
        // Only the collection's number moves, from the x 100 model's: the first run's bulk, folded under one line.
        if (kind === 'renumber' && cNow && cNow.ix !== cIx && cIx != null && gIx != null && gIx < 100 && cNow.ix === n * 100 + gIx &&
          want.every(function (w) { return w.gid === cid || cur.some(function (g) { return g.gid === w.gid && g.ix === w.ix; }); })) kind = 'x1000';
        if (box) kind = 'number';
        lines.push({ kind: kind, type: 'scenes', eid: String(f.id), what: f.title, sid: String(f.id), title: f.title, dvd: n, disk: a.disk,
          gid: grouped ? gid : null, from: cur, to: want, touch: touch, tick: typed ? false : !box || !same, promo: p.promo, file: f.file || '',
          hint: box ? hintOf(S, f.file, r) : '', typed: typed, alt: p.fromAlt || '' });
      });
    });

    // Titles (the user, 2026-11-04), as the retitle format has them: a scene with none, numbered in its one feature release group,
    // titled (ticked); a title read but in another form retitled, the old one kept as an alternate title (unticked); the
    // series spelled another way, respelled (ticked). A feature release's name is the one its group has, or is renamed to.
    var titleOf = out.titleOf = function (n, scene) {
      var g = groupOf[n], dvd = g ? nameOf(n) + (numOf[String(g.id)].rest || '') : nameOf(n);
      return r.retitle.replace(/\{dvd\}/g, function () { return dvd; }).replace(/\{scene\}/g, pad(scene, 2));
    };
    untitled = untitled.filter(function (s) {
      var e = s.groups.filter(function (g) { return hasOwn(numOf, String(g.group.id)) && g.scene_index != null; });
      var ix = e.length === 1 ? e[0].scene_index : 0, part = ix > 0 && ix < r.K && ix % r.S === 0 ? ix / r.S : 0;
      if (part < 1 || part > 90) return true;
      var gid = String(e[0].group.id), x = ref('scenes', s);
      lines.push({ kind: 'title', type: 'scenes', eid: x.id, what: x.name, whatFile: true, sid: x.id, title: s.title, to: titleOf(numOf[gid].n, part),
        tick: true, tail: ', its number in "' + byId[gid].name + '"' });
      return false;
    }).map(function (s) { return ref('scenes', s); });
    mine.forEach(function (s) {
      var p = pOf[s.id], t = trim(s.title);
      if (!p || p.fromGroup || p.fromAlt) return;
      if (p.spelled) {
        lines.push({ kind: 'respell', type: 'scenes', eid: String(s.id), what: s.title, sid: String(s.id), title: s.title, to: S + t.slice(p.spelled.length), tick: true });
        return;
      }
      var plain = p.scene != null && p.scene >= 1 && p.scene <= 90 && p.disk == null && !p.extraDisk && p.extra == null && !p.extraBare &&
        p.promo == null && !p.sub && !p.letter && p.also == null;
      var want = plain ? titleOf(p.dvd, p.scene) : t;
      if (want !== t) {
        lines.push({ kind: 'retitle', type: 'scenes', eid: String(s.id), what: s.title, sid: String(s.id), title: s.title, to: want, tick: false,
          tail: ', the old title kept as an alternate title' });
      }
    });

    // The order: feature release groups by number, then whatever else, as it stands. A group made now lands last until put back.
    // Listed wherever a line could leave it out of number order - every group made, or a number typed - and ticked by the
    // dialog alone while one would (`orderOff`; the user, 2026-11-12: "a disabled self-selecting action").
    var present = out.subIds.concat(creates.map(function (n) { return 'new:' + n; }));
    var num = function (id) { return hasOwn(numOf, id) ? numOf[id].n : id.indexOf('new:') === 0 ? +id.slice(4) : null; };
    if (numberOrder(present, num).join() !== present.join() || unnumbered.length) {
      lines.push({ kind: 'order', auto: true, type: 'groups', eid: cid, what: c.name,
        text: 'its feature release groups put in number order' + (creates.length ? ', the new ones among them' : '') });
    }

    // Listed only.
    if (unread.length) notes.push(noteOf([plural(unread.length, 'title') + ' not read as "' + S + ' N - Scene M" (named for the scene, or another series).'], unread));
    if (untitled.length) notes.push(noteOf([plural(untitled.length, 'scene') + ' with no title.'], untitled));
    Object.keys(spelled).forEach(function (w) {
      var d = wordDiff(w, S);
      notes.push(noteOf([plural(spelled[w].length, 'title spells', 'titles spell') + ' the series "'].concat(d.a, ['", not "'], d.b,
        ['". Each has its RESPELL line.'])));
    });
    if (both.length) notes.push(noteOf([plural(both.length, 'file holds', 'files hold') + ' two scenes, each numbered by its first.'], both));
    if (/\s{2}|\s$/.test(String(c.name).replace(/^\.+/, ''))) notes.push(noteOf(['The collection\'s name has a double or a trailing space.']));
    var inside = (c.containing_groups || []).map(function (x) { return byId[String(x.group.id)]; }).filter(Boolean);
    if (!inside.length) notes.push(noteOf(['Not inside a "' + r.mark + r.mark + '" group, as a collection is.']));
    inside.forEach(function (g) {
      if (!isCategory(g.name, r)) notes.push(noteOf(['Inside ', ref('groups', g), ', whose name does not start with "' + r.mark + r.mark + '".']));
    });
    var dvdGroups = Object.keys(groupOf).map(function (k) { return groupOf[k]; });
    [['date', 'date'], ['director', 'director'], ['studio', 'studio']].forEach(function (f) {
      var have = dvdGroups.filter(function (d) { return !!d[f[0]]; }).length;
      if (have * 2 <= dvdGroups.length) return;
      dvdGroups.forEach(function (d) { if (!d[f[0]]) notes.push(noteOf(['Feature release group ', ref('groups', d), ' has no ' + f[1] + ', as most of its siblings have.'])); });
    });
    var covered = dvdGroups.filter(function (d) { return !isDefaultPicture(d.front_image_path); }).length;
    if (covered * 2 > dvdGroups.length) {
      dvdGroups.forEach(function (d) {
        if (isDefaultPicture(d.front_image_path)) notes.push(noteOf(['Feature release group ', ref('groups', d), ' has no front cover, as most of its siblings have.']));
      });
    }
    return out;
  }

  // Sub-group ids in number order: those `num` numbers by number, then the rest as they stand.
  function numberOrder(present, num) {
    var dvds = present.filter(function (id) { return num(id) != null; }).sort(function (a, b) { return num(a) - num(b); });
    return dvds.concat(present.filter(function (id) { return num(id) == null; }));
  }

  // The scene number a file name gives, wherever the series stands in it: a hint beside the box, never placed by.
  function hintOf(S, base, r) {
    var b = String(base || ''), m = new RegExp(loose(S), 'iu').exec(b);
    var p = m ? parse(S, b.slice(m.index).replace(/\.[a-z0-9]{2,4}$/i, ''), r) : null;
    return p && p.scene != null ? String(p.scene) : '';
  }

  // ── Reading and writing ───────────────────────────────────────────────────
  //
  // Through the fetch this script captured at load, marked `__gro`: the save watch below is watching the page's
  // scene saves, and this plugin's own writes must not be ones it reacts to.
  var ORIG_FETCH = window.fetch && window.fetch.bind(window);
  function gqlRequest(query, variables) {
    return ORIG_FETCH('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: query, variables: variables }),
      __gro: true,
    }).then(C.gqlAnswer);
  }

  var GROUP_SEL = 'id name aliases date director studio { id name } front_image_path containing_groups { group { id } } ' +
    'sub_groups { group { id } description }';
  var SCENE_SEL = 'id title files { basename } groups { group { id } scene_index } custom_fields';
  function readGroups() {
    return gqlRequest('query GROGroups { findGroups(filter: { per_page: -1 }) { groups { ' + GROUP_SEL + ' } } }', null)
      .then(function (d) { return ((d || {}).findGroups || {}).groups || []; });
  }
  // Every scene in the groups named, one read.
  function readScenes(ids) {
    if (!ids.length) return Promise.resolve([]);
    return gqlRequest('query GROScenes($ids: [ID!]) { findScenes(scene_filter: { groups: { value: $ids, modifier: INCLUDES } }, ' +
      'filter: { per_page: -1 }) { scenes { ' + SCENE_SEL + ' } } }', { ids: ids })
      .then(function (d) { return (((d || {}).findScenes || {}).scenes || []).map(function (s) { return sceneOf(s, false); }); });
  }
  function readScenesById(ids) {
    // Through Core's `readByIds`: each id once, a scene deleted since only missing from the answer (the user, 2026-11-09).
    return C.readByIds(ids, function (some) {
      return gqlRequest('query GROSceneCheck($ids: [ID!]) { findScenes(ids: $ids, filter: { per_page: -1 }) { scenes { ' + SCENE_SEL + ' details } } }',
        { ids: some });
    }).then(function (d) { return (((d || {}).findScenes || {}).scenes || []).map(function (s) { return sceneOf(s, true); }); });
  }
  // `all`: every custom field, for a write's re-read; else the alternate titles alone, which the plan reads numbers from.
  function sceneOf(s, all) {
    var cf = s.custom_fields || {}, keep = all ? cf : {};
    if (!all && cf[ALT_TITLES] != null) keep[ALT_TITLES] = cf[ALT_TITLES];
    return { id: String(s.id), title: s.title || '', file: ((s.files || [])[0] || {}).basename || '', groups: s.groups || [],
      details: s.details == null ? null : s.details, custom_fields: keep };
  }
  function readCollection(id) {
    return gqlRequest('query GROCollection($id: ID!) { findGroup(id: $id) { id name sub_groups { group { id name } description } } }',
      { id: id }).then(function (d) { return (d || {}).findGroup || null; });
  }
  function readGroup(id) {
    return gqlRequest('query GROGroupCheck($id: ID!) { findGroup(id: $id) { id name aliases } }', { id: id })
      .then(function (d) { return (d || {}).findGroup || null; });
  }

  // ── Styles ────────────────────────────────────────────────────────────────

  var CSS =
    // The shared dialog chrome, identical to the siblings' (`.tests/style.test.js` pins it).
    '.gro-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.gro-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.gro-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.gro-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.gro-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.gro-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.gro-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.gro-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.gro-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    '.gro-line{white-space:pre-wrap;word-break:break-word;}' +
    '.gro-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    '.gro-ERROR{color:var(--gttx-error,#ff7373);} .gro-WARN{color:var(--gttx-highlight,#ffc107);} .gro-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.gro-DONE{color:var(--gttx-good,#84d68a);} .gro-SKIP{color:var(--gttx-muted,#a7b6c2);}' +
    '.gro-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.gro-foot button{margin-right:.5rem;}' +
    '.gro-hidden{display:none !important;}' +
    '.gro-modal.gro-tall{height:88vh;}' +
    '.gro-spacer{flex:1 1 auto;}' +
    '.gro-spin{margin-left:.5em;}' +
    '.gttx-tipbox{display:none;position:fixed;left:0;top:0;z-index:2010;' +
    'width:20rem;max-width:90vw;padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);' +
    'border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;' +
    'white-space:pre-wrap;pointer-events:none;text-align:left;font-family:inherit;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-tipbox.gttx-tip-open{display:block;}' +
    '.gttx-tipbox img{display:block;width:100%;max-height:14rem;object-fit:contain;' +
    'margin-bottom:.4rem;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    // ── This dialog's own: a heading per collection, a line per change ─────
    // A line flows as text with a hanging indent, laid out in whole pixels (the `style` suite).
    '.gro-modal .gro-log{line-height:18px;}' +
    '.gro-colhead{font-weight:600;margin:8px 0 2px;color:var(--gttx-fg2,#d6dee4);cursor:pointer;}' +
    '.gro-subhead{font-weight:500;margin:2px 0;padding-left:1.2em;cursor:pointer;}' +
    '.gro-subhead input{width:13px;height:13px;margin:0 3px 0 0;vertical-align:top;}' +
    '.gro-item{display:block;padding:1px 4px 1px 20px;text-indent:-16px;overflow-wrap:anywhere;margin:0;cursor:pointer;}' +
    '.gro-item:hover{background:var(--gttx-raised,#3c4f5d);}' +
    '.gro-item input[type=checkbox]{width:13px;height:13px;margin:0 3px 0 0;vertical-align:top;}' +
    '.gro-deep{padding-left:40px;}' +
    '.gro-auto,.gro-listed{cursor:default;}' +
    '.gro-listed{color:var(--gttx-muted,#a7b6c2);}' +
    '.gro-verb{color:var(--gttx-highlight,#ffc107);}' +
    // A line's Now, as small as the line it sits in: SVR's line button.
    '.gro-now{padding:0 6px;margin:0 8px 0 0;font-size:var(--gttx-fs-small,.75rem);line-height:16px;vertical-align:top;white-space:nowrap;}' +
    // What a line changes: SVR's and SBS's colors - unchanged words, what goes, what comes, the arrow between.
    '.gro-same{color:var(--gttx-accent,#7cc4ff);}' +
    '.gro-del{color:var(--gttx-bad,#ff7b72);}' +
    '.gro-add{color:var(--gttx-good,#84d68a);}' +
    '.gro-arrow{color:var(--gttx-highlight,#ffc107);}' +
    '.gro-numbox{width:3.5em;height:18px;padding:0 .25rem;font-size:var(--gttx-fs-body,.8rem);vertical-align:top;background:var(--gttx-bg,#202b33);' +
    'color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:3px;}' +
    '.gro-ent{text-decoration:none;}' +
    '.gro-file{font-style:italic;}' +
    '.gro-ent:hover{text-decoration:underline;}' +
    '.gro-id{color:var(--gttx-dim,#a0b0bc);}' +
    // ── The settings page: the shared description rules ───────────────────
    '.gro-own-group .sub-heading{white-space:pre-wrap;}' +
    '.gro-own-group .sub-heading .gro-p{margin:0 0 .35em;}' +
    '.gro-own-group .sub-heading .gro-p:last-child{margin-bottom:0;}' +
    '.gro-desc-collapsed .gro-p:not(:first-child){display:none;}' +
    '.gro-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    '.gro-tipped{position:relative;}' +
    '.gro-tip{margin-left:.35rem;cursor:pointer;opacity:.65;font-style:normal;' +
    'font-size:1.05em;}' +
    '.gro-tip:hover,.gro-tip:focus{opacity:1;outline:none;}' +
    '.gro-tipbox{display:none;position:absolute;left:0;bottom:calc(100% + .35rem);' +
    'z-index:1500;width:max-content;max-width:100%;padding:.5rem .65rem;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;' +
    'font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gro-tipped.gro-tip-open .gro-tipbox{display:block;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── The task, and the button on a collection's page ───────────────────────
  //
  // Handled here, never by the server: a capture-phase click on our own task button opens the
  // dialog and stops Stash queueing a job that has no `exec` behind it.
  var TASK_NAME = 'Organize Collections...';
  var TASKS = [TASK_NAME];
  var PAGE_BTN = 'Organize This Collection...';
  var PAGE_BTN_CLASS = 'gro-pagebtn';

  if (document.addEventListener) {
    document.addEventListener('click', function (event) {
      var target = event.target;
      var btn = target && target.closest ? target.closest('button') : null;
      if (!btn || !C.ownTaskName(btn, PLUGIN_NAME, TASKS)) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      startRun(null);
    }, true);
  }

  // The group shown now, read once per id: a collection gets the button, anything else none.
  var _page = { id: null, name: null };
  function pageRead(id) {
    gqlRequest('query GROPageGroup($id: ID!) { findGroup(id: $id) { id name } }', { id: id }).then(function (d) {
      if (_page.id === id) _page.name = d && d.findGroup ? d.findGroup.name : '';
    }, function () { if (_page.id === id && _page.name == null) _page.name = ''; });
  }
  // The group's name is read again after a write to it, here or in another tab: a rename can make it a collection or not (audit ui-audit-2026-11-19.md, F5).
  if (typeof C.onWritten === 'function') C.onWritten(function (w) {
    if (_page.id && w.types.indexOf('Group') !== -1 && w.ids.indexOf(String(_page.id)) !== -1) pageRead(_page.id);
  });
  function pageTick() {
    var m = /^\/groups\/(\d+)(?:\/|$)/.exec((window.location && window.location.pathname) || '');
    var mine = document.querySelectorAll ? document.querySelectorAll('.' + PAGE_BTN_CLASS) : [];
    var drop = function () { for (var i = 0; i < mine.length; i++) if (mine[i].parentNode) mine[i].parentNode.removeChild(mine[i]); };
    if (!m) { drop(); _page = { id: null, name: null }; return; }
    var id = m[1];
    if (_page.id !== id) {
      drop();
      _page = { id: id, name: null };
      pageRead(id);
      return;
    }
    if (_page.name == null) return;
    if (!isCollection(_page.name, rulesOf(storedSettings()))) { drop(); return; }
    if (mine.length) return;
    var row = C.detailButtonContainer('gro-src-row');
    if (!row) return;
    var b = el('button', 'btn ' + PLUGIN_BTN_VARIANT + ' ' + PAGE_BTN_CLASS, PAGE_BTN);
    b.type = 'button';
    b._coopOwner = PLUGIN_ID;
    b.title = '# List what this collection needs to match the model - and write what you tick\n' +
      '- feature release groups to make\n- scenes to place or number again\n- names to pad\n---\nNothing is written before **Apply**.';
    b.addEventListener('click', function (event) {
      if (event && event.preventDefault) event.preventDefault();
      startRun({ collection: id });
    });
    C.insertBeforeImportantAction(row, b);
  }

  // ── The dialog ────────────────────────────────────────────────────────────

  var KIND = { create: 'NEW', place: 'PLACE', move: 'MOVE', add: 'ADD', renumber: 'RENUMBER', x1000: 'RENUMBER',
    rename: 'RENAME', dvdnum: 'FEATURE RELEASE NUMBER', number: 'NUMBER', order: 'ORDER', title: 'TITLE', retitle: 'RETITLE',
    respell: 'FIX SERIES SPELLING' };
  // A line's own button, writing it alone (the user, 2026-11-04: "[ACTION Now]", two presses).
  var NOW = { create: 'Create Now', place: 'Place Now', move: 'Move Now', add: 'Add Now', renumber: 'Renumber Now', x1000: 'Renumber Now',
    rename: 'Rename Now', dvdnum: 'Rename Now', number: 'Number Now', order: 'Order Now', title: 'Title Now', retitle: 'Retitle Now',
    respell: 'Fix Series Spelling Now' };
  // The offer, waiting for another dialog to close, looks again this often.
  var OFFER_WAIT_MS = 500;
  var STALE_WHY = '# This page is running an older script than Stash has installed\nReload first.';

  var _active = null;
  // `scope`: null for every collection; `{ collection: id }` from a collection's page; `{ scene: id, release }` for the
  // offer after a save, `release` ending the save's settle once the offer is done with.
  function startRun(scope) {
    if (_active) {
      if (scope && scope.release) scope.release();
      if (_active.focus) _active.focus();
      return;
    }
    _active = new Run(scope);
    _active.begin();
  }

  function Run(scope) {
    this.scope = scope || null;
    this.offer = !!(scope && scope.scene);
    this.sections = [];       // per collection: { plan, items }
    this.items = [];          // every row: { sec, line, row, box, num, key, done }
    this.heads = [];
    this.runs = [];           // Undo History runs this dialog recorded, oldest first
    this.logText = [];
    this.logDropped = 0;
    this.state = 'idle';      // 'scanning', 'listing', 'writing', 'undoing'
    this.stopping = false;
    this.stale = false;
    this.alive = true;
    this.fold = {};           // the headings folded, by key; a renumbering fold starts folded
    this.titled = {};         // the titles this dialog wrote, by scene id: a placement line still matches its scene
    this.build();
  }

  Run.prototype.build = function () {
    injectStyle();
    var self = this;
    this.backdrop = el('div', 'gro-backdrop' + (this.offer ? ' gro-hidden' : ''));
    this.modal = el('div', 'gro-modal gro-tall');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'gro-head');
    var foldTitle = head.appendChild(el('div', 'gro-title', PLUGIN_SHORT_NAME + (this.offer ? ' - Scene [' + this.scope.scene + '] saved'
      : this.scope ? ' - one collection' : '')));
    this.staleEl = el('div', 'gro-stale gro-hidden', '');
    head.appendChild(this.staleEl);
    head.appendChild(el('div', 'gro-warn', 'Backing up your database before proceeding is strongly recommended. Every write is ' +
      'recorded in ᝯㄝₓ Core\'s Undo History, where it can be undone.'));
    var foldPart1 = head.appendChild(el('div', 'gro-legend', this.offer
      ? 'The scene you saved, as its collection\'s model would number it: tick what to write and press Apply twice. Nothing ' +
        'is written before that.'
      : 'Per collection, what the model would change: a feature release group to make, a scene to place or number again, a name, a ' +
        'title - a RETITLE keeps the old one in the scene\'s alternate titles, "' + ALT_TITLES + '". A ' +
        'collection\'s numbers moving from feature release x 100 to x 1000 are one line that opens to list them. A box takes a ' +
        'number the title does not give. A line\'s own Now button writes it alone. Folding a heading ' +
        'only hides its lines: what is ticked is written. An ORDER line\'s box is the dialog\'s: ticked while the feature ' +
        'release groups would otherwise end out of number order. LISTED ' +
        'lines are for you to look at; nothing writes them.'));
    this.noteEl = el('div', 'gro-note', '');
    head.appendChild(this.noteEl);
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(foldTitle, [foldPart1], 'gro');
    this.modal.appendChild(head);

    this.progressRow = this.modal.appendChild(el('div', 'gro-progress'));
    this.progressEl = this.progressRow.appendChild(el('span', null, 'Reading the collections…'));
    this.listEl = el('div', 'gro-log');
    this.modal.appendChild(this.listEl);

    var foot = el('div', 'gro-foot');
    this.applyBtn = button('Apply²', 'gro-apply');
    paintButton(this.applyBtn, PLUGIN_BTN_VARIANT);
    this.undoBtn = button('Undo', 'gro-undo gro-hidden');
    paintButton(this.undoBtn, PLUGIN_BTN_VARIANT);
    this.undoBtn.title = '# Put back everything this dialog wrote, newest first, from Undo History\n' +
      '- a scene\'s groups and numbers\n' +
      '- a group\'s name\n' +
      '- an order\n' +
      'A feature release group it made is deleted once the scenes put in it are back.\n' +
      '---\n' +
      'The undo is recorded there too.';
    this.stopBtn = button('Stop', 'gro-stop gro-hidden');
    this.stopBtn.title = '# Stop after the write in flight\nWhat is written so far stays, and **Undo** still reaches it.';
    this.copyBtn = button('Copy Log', 'gro-copy');
    this.copyBtn.title = '# Copy the counters, every line and every message as plain text';
    this.saveLogBtn = button('Save Log', 'gro-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    this.rescanBtn = button('Rescan', 'gro-rescan');
    this.closeBtn = button('Close', 'gro-close');
    this.closeBtn.title = 'Close the dialog. Undo History keeps what was written.';
    this.unselAllBtn = button('Unselect All', 'gro-unselall');
    this.unselAllBtn.title = 'Untick every line.';
    this.expandBtn = button('Expand All', 'gro-expand');
    this.expandBtn.title = '# Open every collection, its renumbering and each list of scenes a LISTED line counts\n---\nOnly the view changes.';
    this.collapseBtn = button('Collapse All', 'gro-collapse');
    this.collapseBtn.title = '# Fold every collection to its heading\n---\nOnly the view changes: folded lines are still written as they are ticked.';
    this.selAllBtn = button('Select All', 'gro-selall');
    this.selAllBtn.title = '# Tick every line that can be written\nA box still empty is left as it is.\n---\nNothing is written ' +
      'until **Apply²** is pressed twice.';

    this.applyBtn.addEventListener('click', function () { self.pressApply(); });
    this.undoBtn.addEventListener('click', function () { if (C.pressTwice(self, self.undoBtn, 'write', 'undo')) self.undo(); });
    this.stopBtn.addEventListener('click', function () {
      if (self.state !== 'writing' || self.stopping) return;
      self.stopping = true;
      self.msg('INFO', 'Stopping after the write in flight.');
      self.sync();
    });
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('group-organizer', self.logLines()); });
    this.rescanBtn.addEventListener('click', function () { self.scan(); });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    this.unselAllBtn.addEventListener('click', function () { self.tickAll(false); });
    this.selAllBtn.addEventListener('click', function () { self.tickAll(true); });
    this.expandBtn.addEventListener('click', function () { self.foldAll(false); });
    this.collapseBtn.addEventListener('click', function () { self.foldAll(true); });
    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.applyBtn, this.closeBtn, this.stopBtn, this.undoBtn, this.rescanBtn, this.copyBtn, this.saveLogBtn]
      .forEach(function (b) { foot.appendChild(b); });
    // Only on the dialog a save of yours opened.
    if (this.offer) {
      this.dsa = dontShowAgain({ pluginId: PLUGIN_ID, key: 'a1OfferOnSave', op: 'GRODontShow',
        what: 'this dialog after you save a scene', setting: 'Offer to Place a Scene After a Save',
        where: PLUGIN_NAME + ' → Offer to Place a Scene After a Save' });
      foot.appendChild(this.dsa.el);
    }
    foot.appendChild(el('div', 'gro-spacer'));
    foot.appendChild(this.expandBtn);
    foot.appendChild(this.collapseBtn);
    foot.appendChild(this.unselAllBtn);
    foot.appendChild(this.selAllBtn);
    this.modal.appendChild(foot);

    C.wireEscape(this, 'gro', function (r) { return r.hidden() || r.closeBtn.disabled ? null : r.closeBtn; });
    document.body.appendChild(this.backdrop);
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*gro-hidden/g, '') + (visible ? '' : ' gro-hidden');
  };
  Run.prototype.focus = function () { if (this.modal && this.modal.scrollIntoView) this.modal.scrollIntoView(); };
  Run.prototype.hidden = function () { return this.backdrop.className.indexOf('gro-hidden') !== -1; };
  // The offer waits, unseen, while another ᝯㄝₓ dialog is open, and shows once it closes (the user, 2026-11-04). One
  // opened over it once shown stays on top.
  Run.prototype.showOffer = function () {
    var self = this;
    if (!this.alive || !this.hidden()) return;
    if (C.dialogOpen()) { this.waitTimer = setTimeout(function () { self.showOffer(); }, OFFER_WAIT_MS); return; }
    this.show(this.backdrop, true);
  };

  Run.prototype.begin = function () {
    this.checkVersion();
    this.scan();
  };

  Run.prototype.checkVersion = function () {
    var self = this;
    C.installedVersion(PLUGIN_ID, 'GROPluginVersion').then(function (installed) {
      if (!installed || installed === PLUGIN_VERSION || !self.alive) return;
      self.stale = true;
      var msg = '⚠ This page is running ' + PLUGIN_SHORT_NAME + ' ' + PLUGIN_VERSION +
        ', but Stash has ' + installed + ' installed. Reload the page (F5); if this warning ' +
        'comes back, hard-refresh with Ctrl+Shift+R (⌘+Shift+R on a Mac).';
      self.staleEl.textContent = msg;
      staleReloadButton(self.staleEl);
      self.show(self.staleEl, true);
      self.msg('WARN', msg);
      self.sync();
    });
  };

  Run.prototype.busy = function () { return this.state === 'scanning' || this.state === 'writing' || this.state === 'undoing'; };

  // The collections in scope, read with every group, then the scenes in them and their sub-groups.
  Run.prototype.scan = function () {
    if (this.busy()) return;
    var self = this;
    this.disarm();
    this.state = 'scanning';
    this.titled = {};
    this.sections = [];
    this.items = [];
    this.clearList();
    this.progressEl.textContent = 'Reading the collections…';
    this.sync();
    var sceneRead = this.offer ? readScenesById([String(this.scope.scene)]) : Promise.resolve(null);
    loadSettings(true).then(function (st) {
      self.r = rulesOf(st);
      if (self.r.overlap) throw new Error('the multipliers in Collection Rules overlap: ' + self.r.overlap + '. Change them there first');
      return Promise.all([readGroups(), sceneRead]);
    }).then(function (both) {
      var groups = both[0], byId = {};
      groups.forEach(function (g) { byId[String(g.id)] = g; });
      var cols = self.pick(groups, byId, both[1] && both[1][0]);
      var ids = [];
      cols.forEach(function (c) {
        ids.push(String(c.id));
        (c.sub_groups || []).forEach(function (x) { ids.push(String(x.group.id)); });
      });
      return readScenes(ids).then(function (scenes) {
        // The scene saved, in no group yet, is planned with its collection all the same.
        if (both[1] && both[1][0] && !scenes.some(function (s) { return s.id === both[1][0].id; })) scenes.push(both[1][0]);
        return { byId: byId, cols: cols, scenes: scenes };
      });
    }).then(function (lib) {
      if (!self.alive) return;
      self.byId = lib.byId;
      lib.cols.forEach(function (c) {
        var plan = planCollection(c, lib.byId, lib.scenes, self.r, self.offer ? String(self.scope.scene) : null);
        if (self.offer) offerOnly(plan, String(self.scope.scene));
        self.sections.push({ plan: plan, items: [] });
      });
      self.draw();
      self.state = 'listing';
      var n = self.items.filter(function (it) { return !it.line.note; }).length;
      var listed = self.items.length - n;
      var changed = self.sections.filter(function (sec) { return sec.items.some(function (it) { return !it.line.note; }); }).length;
      self.progressEl.textContent = lib.cols.length
        ? (n ? plural(n, 'change') + ' in ' + changed + ' of ' + plural(lib.cols.length, 'collection') : 'No change in ' +
          plural(lib.cols.length, 'collection')) + (listed ? '; ' + plural(listed, 'line') + ' listed for you to look at' : '') + '.' +
          (n ? ' Tick what to write and press Apply twice.' : ' Nothing to write.')
        : (self.offer ? 'The scene is in no collection, and its title names none.' : 'No collection: no group\'s name starts with "' +
          self.r.mark + '" alone.');
      self.sync();
      if (self.offer) {
        if (!n) { self.closeQuietly(); return; }
        self.showOffer();
      }
    }, function (e) {
      if (!self.alive) return;
      self.state = 'listing';
      self.progressEl.textContent = 'The collections could not be read.';
      self.msg('ERROR', 'Reading the collections failed: ' + (e && e.message ? e.message : String(e)) + '.');
      self.sync();
      if (self.offer) self.showOffer();
    });
  };

  // Every collection, by name; one from its page; for the offer, the scene's - the one it is in, else the one whose
  // series its title starts with, the longest.
  Run.prototype.pick = function (groups, byId, scene) {
    var r = this.r, cols = groups.filter(function (g) { return isCollection(g.name, r); });
    cols.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
    var only = this.scope && this.scope.collection ? String(this.scope.collection) : null;
    if (only) return cols.filter(function (c) { return String(c.id) === only; });
    if (!this.offer) return cols;
    if (!scene) return [];
    var inside = cols.filter(function (c) {
      var fam = [String(c.id)].concat((c.sub_groups || []).map(function (x) { return String(x.group.id); }));
      return scene.groups.some(function (g) { return fam.indexOf(String(g.group.id)) !== -1; });
    });
    if (inside.length) return inside.slice(0, 1);
    var best = null;
    cols.forEach(function (c) {
      var S = seriesOf(c.name, r);
      if (parse(S, scene.title, r) && (!best || S.length > seriesOf(best.name, r).length)) best = c;
    });
    return best ? [best] : [];
  };

  // The offer's plan: the saved scene's line, the feature release group it goes in if that is new, and the order that follows.
  function offerOnly(plan, sid) {
    var mine = plan.lines.filter(function (l) { return l.sid === sid; });
    var made = mine.length && mine[0].gid && mine[0].gid.indexOf('new:') === 0 ? +mine[0].gid.slice(4) : null;
    plan.lines = plan.lines.filter(function (l) {
      return (l.sid === sid && !TITLED[l.kind]) || (l.kind === 'create' && l.dvd === made) || (l.kind === 'order' && made != null);
    });
    plan.notes = [];
  }

  Run.prototype.clearList = function () {
    this.heads = [];
    while (this.listEl.firstChild) this.listEl.removeChild(this.listEl.firstChild);
  };

  // A collection's heading, then its lines: groups first, scenes, the renumbering fold, the order, then what is listed.
  Run.prototype.draw = function () {
    var self = this, quiet = 0;
    this.clearList();
    this.items = [];
    this.sections.forEach(function (sec) {
      var p = sec.plan, key = 'c' + p.c.id;
      sec.items = [];
      if (!p.lines.length && !p.notes.length) { quiet++; return; }
      var n = p.lines.length;
      self.head(key, p.c, n, p.notes.length);
      var rank = { create: 0, rename: 1, dvdnum: 2, place: 3, move: 4, add: 5, renumber: 6, number: 7, title: 8, retitle: 8, respell: 8, order: 9 };
      var plain = p.lines.filter(function (l) { return l.kind !== 'x1000'; })
        .sort(function (a, b) { return rank[a.kind] - rank[b.kind]; });
      var big = p.lines.filter(function (l) { return l.kind === 'x1000'; });
      plain.filter(function (l) { return l.kind !== 'order'; }).forEach(function (l) { self.addItem(sec, l, key, false); });
      if (big.length) {
        if (!hasOwn(self.fold, key + ':x')) self.fold[key + ':x'] = true;
        self.subHead(sec, key + ':x', big.length);
        big.forEach(function (l) { self.addItem(sec, l, key + ':x', true); });
      }
      plain.filter(function (l) { return l.kind === 'order'; }).forEach(function (l) { self.addItem(sec, l, key, false); });
      p.notes.forEach(function (nt, i) { self.addNote(sec, nt, key, i); });
    });
    if (quiet && !this.offer) this.msg('INFO', plural(quiet, 'collection is', 'collections are') + ' as the model has ' + (quiet === 1 ? 'it' : 'them') + '.');
    this.applyFold();
  };

  Run.prototype.head = function (key, c, n, notes) {
    var self = this;
    var node = this.listEl.appendChild(el('div', 'gro-colhead gttx-fold'));
    var arrow = node.appendChild(el('span', 'gttx-twisty'));
    var a = el('a', 'gro-ent', c.name);
    a.href = '/groups/' + c.id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    entityTip(a, 'groups', String(c.id));
    node.appendChild(a);
    node.appendChild(el('span', 'gro-id', idTag(c.id, c.name) + ' ' + plural(n, 'change') + (notes ? ', ' + notes + ' listed' : '')));
    node.addEventListener('click', function (ev) {
      if (ev && ev.target && ev.target.tagName === 'A') return;
      if (self.fold[key]) delete self.fold[key]; else self.fold[key] = true;
      self.applyFold();
    });
    this.heads.push({ key: key, node: node, arrow: arrow, tip: '# The changes the model makes to this collection' });
  };

  // The renumbering of a collection already split by feature release, x 100 to x 1000: one tick for them all.
  Run.prototype.subHead = function (sec, key, n) {
    var self = this;
    var node = this.listEl.appendChild(el('div', 'gro-subhead gttx-fold'));
    var arrow = node.appendChild(el('span', 'gttx-twisty'));
    var box = el('input', 'gro-subtick');
    box.type = 'checkbox';
    box.checked = true;
    box.addEventListener('click', function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); });
    box.addEventListener('change', function () {
      if (self.busy()) { box.checked = !box.checked; return; }
      self.items.forEach(function (it) { if (it.key === key && it.box && !it.done) it.box.checked = box.checked; });
      self.disarm();
      self.sync();
    });
    node.appendChild(box);
    node.appendChild(el('span', null, 'Renumber ' + plural(n, 'scene') + ' for feature release x ' + this.r.D));
    node.addEventListener('click', function (ev) {
      if (ev && ev.target === box) return;
      if (self.fold[key]) delete self.fold[key]; else self.fold[key] = true;
      self.applyFold();
    });
    sec.subBox = box;
    sec.subKey = key;
    this.heads.push({ key: key, node: node, arrow: arrow, box: box, tip: '# Numbered in the collection from the feature release x 100 model ' +
      'to feature release x ' + this.r.D + '\nEach still in its feature release group at its number. The tick here is every line under it.' });
  };

  function keysOf(key) { return key.split(':').map(function (k, i, all) { return all.slice(0, i + 1).join(':'); }); }
  Run.prototype.applyFold = function () {
    var self = this;
    this.heads.forEach(function (H) {
      var above = keysOf(H.key).slice(0, -1), open = !self.fold[H.key];
      H.node.style.display = above.some(function (k) { return self.fold[k]; }) ? 'none' : '';
      H.arrow.textContent = open ? '▾' : '▸';
      foldable(H.node, open, H.tip + '\n---\n' + (open ? 'Click to fold it. Folded lines are still written as they are ticked.' : 'Click to open it.'));
    });
    this.items.forEach(function (it) { it.row.style.display = keysOf(it.key).some(function (k) { return self.fold[k]; }) ? 'none' : ''; });
  };
  Run.prototype.foldAll = function (fold) {
    var self = this;
    this.heads.forEach(function (H) { if (fold) self.fold[H.key] = true; else delete self.fold[H.key]; });
    this.applyFold();
  };

  // How a line's numbers read: "in "X 02" at 3, in the collection at 2003".
  Run.prototype.where = function (sec, list) {
    var p = sec.plan, self = this, cid = String(p.c.id);
    return list.map(function (t) {
      var at = t.ix == null ? ' with no number' : ' at ' + t.ix;
      if (t.gid === cid) return 'in the collection' + at;
      var name = t.gid.indexOf('new:') === 0 ? p.nameOf(+t.gid.slice(4)) : (self.byId[t.gid] || {}).name || t.gid;
      return 'in "' + name + '"' + at;
    }).join(', ');
  };

  // A scene's places, only where they differ (the user, 2026-11-04: "in the collection at 700 → 7000"): a number moved, a
  // group left for another, a group joined. `c`: unchanged words, what goes, the arrow, what comes - SVR's and SBS's colors.
  Run.prototype.diffParts = function (sec, from, to) {
    var self = this, p = sec.plan, cid = String(p.c.id), out = [], was = {}, now = {};
    var name = function (gid) {
      if (gid === cid) return 'the collection';
      return '"' + (gid.indexOf('new:') === 0 ? p.nameOf(+gid.slice(4)) : (self.byId[gid] || {}).name || gid) + '"';
    };
    var at = function (ix) { return ix == null ? 'with no number' : 'at ' + ix; };
    from.forEach(function (g) { was[g.gid] = g; });
    to.forEach(function (g) { now[g.gid] = g; });
    var sep = function () { if (out.length) out.push({ t: ', ' }); };
    to.forEach(function (g) {
      if (!hasOwn(was, g.gid) || was[g.gid].ix === g.ix) return;
      var a = was[g.gid].ix, b = g.ix;
      sep();
      if (a != null && b != null) out.push({ t: 'in ' + name(g.gid) + ' at ', c: 'same' }, { t: String(a), c: 'del' }, { t: ' → ', c: 'arrow' }, { t: String(b), c: 'add' });
      else out.push({ t: 'in ' + name(g.gid) + ' ', c: 'same' }, { t: at(a), c: 'del' }, { t: ' → ', c: 'arrow' }, { t: at(b), c: 'add' });
    });
    var gone = from.filter(function (g) { return !hasOwn(now, g.gid); }), came = to.filter(function (g) { return !hasOwn(was, g.gid); });
    var list = function (gs, c, words) {
      gs.forEach(function (g, i) { out.push({ t: (i ? ', ' : '') + words(g), c: c }); });
    };
    if (gone.length) { sep(); list(gone, 'del', came.length ? function (g) { return 'in ' + name(g.gid) + ' ' + at(g.ix); }
      : function (g) { return 'out of ' + name(g.gid) + ' (' + at(g.ix) + ')'; }); }
    if (came.length) { if (gone.length) out.push({ t: ' → ', c: 'arrow' }); else sep(); list(came, 'add', function (g) { return 'in ' + name(g.gid) + ' ' + at(g.ix); }); }
    return out;
  };

  Run.prototype.lineParts = function (sec, L, typed) {
    if (L.kind === 'rename' || L.kind === 'title' || L.kind === 'retitle') return [{ t: 'to ' }, { t: '"' + L.to + '"', c: 'add' }, { t: L.tail || '' }];
    if (L.kind === 'respell') { var S = sec.plan.series; return [{ t: 'to "' }, { t: S, c: 'add' }, { t: L.to.slice(S.length) + '"' }]; }
    // A new feature release group, and what it copies from the collection (the user, 2026-11-04: "Indicate which studio and director").
    if (L.kind === 'create') {
      var o = [{ t: 'in the collection' }];
      [['studio', L.studio], ['director', L.director], ['the alias', L.alias]].forEach(function (x) {
        if (x[1]) o.push({ t: ', ' + x[0] + ' ' }, { t: '"' + x[1] + '"', c: 'add' });
      });
      return o;
    }
    if (L.type !== 'scenes') return [{ t: L.text }];
    if (L.kind === 'number') {
      var to = this.numbered(sec, L, typed);
      if (to) return this.diffParts(sec, L.from, to.groups).concat([{ t: ', retitled ' }, { t: '"' + to.title + '"', c: 'add' }]);
      var d = this.diffParts(sec, L.from, L.to);
      return [{ t: 'scene number not in its title: ' }].concat(d, [{ t: (d.length ? '; ' : '') + 'type its number to number it and retitle it' +
        (L.hint ? ' - its file name says ' + L.hint : '') }]);
    }
    return this.diffParts(sec, L.from, L.to).concat(L.alt ? [{ t: ', its numbers from its alternate title "' + L.alt + '"' }] : []);
  };
  Run.prototype.lineText = function (sec, L, typed) {
    if (L.note) return L.text;
    return this.lineParts(sec, L, typed).map(function (x) { return x.t; }).join('');
  };
  Run.prototype.fillText = function (node, sec, L, typed) {
    while (node.firstChild) node.removeChild(node.firstChild);
    this.lineParts(sec, L, typed).forEach(function (x) { if (x.t) node.appendChild(el('span', x.c ? 'gro-' + x.c : null, x.t)); });
  };

  // A number line with its box filled: the groups at that number, and the title the format gives.
  Run.prototype.numbered = function (sec, L, typed) {
    var v = trim(String(typed == null ? '' : typed));
    if (!/^\d{1,2}$/.test(v) || +v < 1 || +v > 90) return null;
    var r = this.r, n = +v, gIx = L.disk * r.K + n * r.S, p = sec.plan, cid = String(p.c.id);
    var title = p.titleOf(L.dvd, n) + (L.promo != null ? ' - Promo' + (L.promo ? ' ' + L.promo : '') : '');
    var groups = [{ gid: cid, ix: L.dvd * r.D + gIx }];
    if (L.gid) groups.push({ gid: L.gid, ix: gIx });
    return { groups: groups, title: title };
  };

  // A group or scene, linked, with the tooltip every line's entity has.
  // `led`: "Untitled Scene " stands before it already, so a scene with neither title nor file is its id alone.
  function entLink(type, id, name, file, led) {
    var a = el('a', 'gro-ent' + (file ? ' gro-file' : ''), ((name || (led ? '' : C.entityText('Scene', '', ''))) + idTag(id, name)).replace(/^ /, ''));
    a.href = (type === 'scenes' ? '/scenes/' : '/groups/') + id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    entityTip(a, type, String(id));
    if (file && name) C.fileLink(a, type, id, name);   // two of one file name shown: each its path (Core's `fileLink`)
    return a;
  }
  // The words of a line are apart by real spaces, not margins, so a copied line reads as it shows.
  function gap() { return el('span', null, ' '); }

  // A LISTED line: what it names linked in place; a count of scenes folds open, one linked line each (folded at first).
  Run.prototype.addNote = function (sec, nt, key, i) {
    var self = this, sub = key + ':n' + i;
    var row = el('div', 'gro-item gro-listed');
    var it = { sec: sec, line: { note: true, kind: 'note', text: nt.text }, row: row, key: key, box: null, num: null, now: null, done: false };
    if (nt.list) {
      if (!hasOwn(this.fold, sub)) this.fold[sub] = true;
      row.className += ' gttx-fold';
      var arrow = row.appendChild(el('span', 'gttx-twisty'));
      row.addEventListener('click', function (ev) {
        if (ev && ev.target && ev.target.tagName === 'A') return;
        if (self.fold[sub]) delete self.fold[sub]; else self.fold[sub] = true;
        self.applyFold();
      });
      this.heads.push({ key: sub, node: row, arrow: arrow, tip: '# The ' + plural(nt.list.length, 'scene') + ' this line counts, each linked' });
    }
    row.appendChild(el('span', 'gro-verb', 'LISTED'));
    row.appendChild(gap());
    nt.parts.forEach(function (x) {
      row.appendChild(typeof x === 'string' ? el('span', null, x) : x.type ? entLink(x.type, x.id, x.name, x.file, x.led) : el('span', 'gro-' + x.c, x.t));
    });
    this.listEl.appendChild(row);
    this.items.push(it);
    sec.items.push(it);
    (nt.list || []).forEach(function (x) {
      var one = el('div', 'gro-item gro-listed gro-deep');
      one.appendChild(entLink(x.type, x.id, x.name, x.file));
      self.listEl.appendChild(one);
      var o = { sec: sec, line: { note: true, sub: true, kind: 'note', text: refText(x) }, row: one, key: sub, box: null, num: null, now: null, done: false };
      self.items.push(o);
      sec.items.push(o);
    });
  };

  Run.prototype.addItem = function (sec, L, key, deep) {
    var self = this;
    var row = el('div', 'gro-item' + (deep ? ' gro-deep' : '') + (L.auto ? ' gro-auto' : ''));
    var it = { sec: sec, line: L, row: row, key: key, box: null, num: null, now: null, done: false };
    // An ORDER line's box is the dialog's, set in `sync`; a class of its own keeps it out of a Shift-click range.
    var box = it.box = el('input', L.auto ? 'gro-orderbox' : 'gro-tick');
    box.type = 'checkbox';
    box.checked = !!L.tick;
    box.disabled = !!L.auto;
    if (!L.auto) box.title = '# Ticked, **Apply** writes this line with the others ticked\nUnticked, it is left alone.';
    if (!L.auto) box.addEventListener('change', function () { self.disarm(); self.sync(); });
    row.appendChild(box);
    var now = it.now = row.appendChild(button(NOW[L.kind], 'gro-now'));
    paintButton(now, PLUGIN_BTN_VARIANT);
    now.addEventListener('click', function () { self.pressNow(it); });
    row.appendChild(L.eid ? entLink(L.type, L.eid, L.what, L.whatFile) : el('span', 'gro-ent gro-add', '"' + L.what + '"'));
    row.appendChild(gap());
    var text = row.appendChild(el('span'));
    this.fillText(text, sec, L, L.typed);
    if (L.kind === 'number' || L.kind === 'dvdnum') {
      var num = it.num = el('input', 'gro-numbox');
      num.type = 'text';
      num.placeholder = L.hint || '#';
      if (L.typed) num.value = L.typed;
      num.title = L.kind === 'number' ? 'The scene\'s number on its feature release or disk, 1 to 90.' : 'The feature release\'s number in the series.';
      num.addEventListener('input', function () {
        var ok = self.typedOk(it);
        if (L.kind === 'number') self.fillText(text, sec, L, num.value);
        it.box.checked = ok || (L.kind === 'number' && !trim(num.value) && !!L.tick);
        self.disarm();
        self.sync();
      });
      row.appendChild(gap());
      row.appendChild(num);
    }
    if (!L.auto) C.tickLine(row, box, function () { box.checked = !box.checked; self.disarm(); self.sync(); });
    this.listEl.appendChild(row);
    this.items.push(it);
    sec.items.push(it);
  };

  // Whether the collection's feature release groups would end out of number order: as they stand, with the groups made and
  // numbers typed so far, and with `ticked`, those the ticked lines make or number too. `writeOrder` sorts the same way.
  Run.prototype.orderOff = function (sec, ticked) {
    var self = this, p = sec.plan, present = p.subIds.slice(), num = {};
    Object.keys(p.numOf).forEach(function (id) { num[id] = p.numOf[id].n; });
    sec.items.forEach(function (it) {
      var L = it.line;
      if (!it.done && !(ticked && it.box && it.box.checked)) return;
      if (L.kind === 'create') { present.push('new:' + L.dvd); num['new:' + L.dvd] = L.dvd; }
      if (L.kind === 'dvdnum' && self.typedOk(it)) num[L.gid] = +trim(it.num.value);
    });
    return numberOrder(present, function (id) { return hasOwn(num, id) ? num[id] : null; }).join() !== present.join();
  };

  // Whether a box holds what its line can be written with; an empty number box, a placement with no number.
  Run.prototype.typedOk = function (it) {
    var v = trim(it.num ? it.num.value : '');
    if (it.line.kind === 'dvdnum') return /^\d{1,4}$/.test(v) && +v > 0;
    if (it.line.kind === 'number') return !v ? !!it.line.tick : !!this.numbered(it.sec, it.line, v);
    return true;
  };

  Run.prototype.pending = function () {
    return this.items.filter(function (it) { return !it.done && !it.line.note && it.box && it.box.checked; });
  };

  Run.prototype.tickAll = function (on) {
    if (this.state !== 'listing') return;
    var self = this;
    this.items.forEach(function (it) { if (it.box && !it.done && !it.line.auto && (!on || self.typedOk(it))) it.box.checked = on; });
    this.disarm();
    this.sync();
  };

  // One place for the footer: what each control may do now, and why not.
  Run.prototype.sync = function () {
    var self = this;
    this.items.forEach(function (it) {
      if (!it.line.auto || it.done) return;
      var on = self.orderOff(it.sec, true);
      // A box that turns by itself flashes, once the dialog is up (the user, 2026-10-30).
      if (it.box.checked !== on && it.shown) C.updated(it.row);
      it.shown = true;
      it.box.checked = on;
      it.box.title = '# Set by the dialog, never by hand\n' + (on ? '((ticked)), since the feature release groups - with what the ' +
        'ticked lines make or number - would otherwise end out of number order. **Apply** puts them in order last.'
        : '((unticked)), since the feature release groups - with what the ticked lines make or number - end in number order as it ' +
        'is. **Apply** leaves the order alone.');
    });
    var busy = this.busy(), n = this.pending().length;
    if (busy && !this.spinEl) this.spinEl = this.progressRow.appendChild(C.busyCursor('span', 'gro-spin'));
    else if (!busy && this.spinEl) { if (this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl); this.spinEl = null; }
    this.items.forEach(function (it) {
      if (!it.box || it.line.auto) return;
      it.box.disabled = busy || it.done || !self.typedOk(it);
      if (it.num) it.num.disabled = busy || it.done;
    });
    this.sections.forEach(function (sec) {
      if (!sec.subBox) return;
      var mine = sec.items.filter(function (it) { return it.key === sec.subKey && it.box && !it.done; });
      var on = mine.filter(function (it) { return it.box.checked; }).length;
      sec.subBox.checked = !!mine.length && on === mine.length;
      sec.subBox.indeterminate = on > 0 && on < mine.length;
      sec.subBox.disabled = busy || !mine.length;
    });
    this.items.forEach(function (it) {
      if (!it.now) return;
      var no = self.nowWhy(it, busy);
      it.now.disabled = !!no;
      if (self.confirming === it.now) return;
      it.now.textContent = self.nowCaption(it) + C.pressDots('tick');   // it asks twice: the squared sign
      it.now.title = no || self.nowTip(it);
    });
    this.expandBtn.disabled = this.collapseBtn.disabled = !this.heads.length;
    var why = this.stale ? STALE_WHY : busy ? 'Not while the dialog is working.' : !n ? 'Nothing is ticked.' : '';
    this.applyBtn.disabled = !!why;
    if (this.confirming !== this.applyBtn) {
      this.applyBtn.textContent = (n ? 'Apply ' + plural(n, 'Change') : 'Apply') + C.pressDots('write');
      this.applyBtn.title = why || '# Write the ' + plural(n, 'line') + ' ticked, an ORDER line where the dialog ticked it\n---\n' +
        (C.asks('write') ? 'Asks for a second press; each' : 'Each') + ' scene and group is read again first, and one changed since the scan is left alone.';
    }
    this.show(this.stopBtn, this.state === 'writing');
    this.stopBtn.disabled = this.stopping;
    this.show(this.undoBtn, this.runs.length > 0);
    this.undoBtn.textContent = 'Undo' + C.pressDots('write');
    this.undoBtn.disabled = busy;
    this.rescanBtn.disabled = busy;
    this.rescanBtn.title = busy ? 'Not while the dialog is working.'
      : '# Read the collections again, as the library is now\n**Undo** for what this dialog wrote is kept.';
    // A scan can always be left; a write or an undo cannot be walked away from halfway.
    this.closeBtn.disabled = this.state === 'writing' || this.state === 'undoing';
    paintButton(this.closeBtn, !busy && !n && !this.stale ? 'btn-success' : 'btn-secondary');
    // One exit, two words (the UI audit's A3; the user, 2026-11-23: "Cancel"): Cancel while a press of the write button
    // would write, Close once there is nothing to decline.
    var exitWord = this.applyBtn.disabled ? 'Close' : 'Cancel';
    if (this.closeBtn.textContent !== exitWord) this.closeBtn.textContent = exitWord;
    this.closeBtn.title = exitWord === 'Cancel' ? '# Close this dialog without writing what is ticked\nWhat is listed stays as it is in the library.' : 'Close the dialog. Undo History keeps what was written.';
    var open = this.items.filter(function (it) { return it.box && !it.done && !it.line.auto; });
    this.selAllBtn.disabled = busy || open.every(function (it) { return it.box.checked || !self.typedOk(it); });
    this.unselAllBtn.disabled = busy || !open.some(function (it) { return it.box.checked; });
  };

  // Apply, an other write (Core's `pressTwice`): where those ask, the first press asks and the second writes, on the lines the
  // first was made on.
  Run.prototype.pressApply = function () {
    var btn = this.applyBtn;
    if (btn.disabled) return null;
    if (!C.pressTwice(this, btn, 'write', 'apply', this.pendingKey())) { this.sync(); return null; }
    return this.apply();
  };
  function lineKey(it) { return it.line.kind + ':' + (it.line.eid || it.line.name) + ':' + (it.num ? trim(it.num.value) : ''); }
  Run.prototype.pendingKey = function () { return this.pending().map(lineKey).join(); };

  // A line's Now: two presses, as Apply (the user, 2026-11-04), on the line as the first press found it. A scene going
  // into a feature release group not made yet takes that group's line with it.
  Run.prototype.createFor = function (it) {
    var L = it.line, g = L.type === 'scenes' && L.gid && L.gid.indexOf('new:') === 0 ? +L.gid.slice(4) : null;
    if (g == null) return null;
    return it.sec.items.filter(function (x) { return x.line.kind === 'create' && x.line.dvd === g && !x.done; })[0] || null;
  };
  Run.prototype.nowCaption = function (it) {
    return it.line.kind === 'number' && !(it.num && this.numbered(it.sec, it.line, it.num.value)) ? 'Place Now' : NOW[it.line.kind];
  };
  Run.prototype.nowWhy = function (it, busy) {
    if (it.done) return 'Written.';
    if (this.stale) return STALE_WHY;
    if (busy) return 'Not while the dialog is working.';
    if (!this.typedOk(it)) return it.line.kind === 'dvdnum' ? 'Type the feature release\'s number first.' : 'Type its scene number, 1 to 90, first.';
    if (it.line.auto && !this.orderOff(it.sec, false)) return '# The feature release groups are in number order as they stand\n**Apply** puts ' +
      'a group it makes in place.';
    return '';
  };
  // What a line's Now writes, in words (the user, 2026-11-12: "What is the difference between [Respell Now], [Rename Now] and
  // [Retitle Now]? Just don't want to inferre by accident the wrong thing", "Go for it").
  Run.prototype.nowWhat = function (it) {
    // Laid out (ᝯㄝₓ Core's `# `): what it writes the lead, names through `tipEsc`.
    var L = it.line, sec = it.sec, q = C.tipEsc, alt = '\nThe new title is taken off its alternate titles where it is one.';
    if (L.kind === 'create') return '# Makes the feature release group "' + q(L.name) + '" in the collection, with its studio and director';
    if (L.kind === 'rename') return '# Renames the feature release group "' + q(L.from) + '" to "' + q(L.to) + '"' + (L.aliases != null ? ', its old name kept as an alias' : '') + '\nA group\'s name, never a scene\'s title.';
    if (L.kind === 'dvdnum') return '# Renames the feature release group "' + q(L.from) + '" "' + q(sec.plan.series) + ' N" with the number typed\nIts old name kept as an alias. A group\'s name, never a scene\'s title.';
    if (L.kind === 'title') return '# Gives the scene, which has no title, the title "' + q(L.to) + '"' + alt;
    if (L.kind === 'retitle') return '# Retitles the scene "' + q(L.to) + '" - the format\'s form of what its title already says\nThe old title kept last in its alternate titles.' + alt;
    if (L.kind === 'respell') return '# Retitles the scene "' + q(L.to) + '"\nOnly the series is written as the collection writes it, the rest as it is. The old title is not kept: it is the same title, spelled another way.' + alt;
    if (L.kind === 'order') return '# Puts the collection\'s feature release groups in number order';
    if (L.kind === 'number') {
      var to = it.num && this.numbered(sec, L, it.num.value);
      return to ? '# Places the scene as the line says and retitles it "' + q(to.title) + '"\nThe old title kept last in its alternate titles.' + alt
        : '# Places the scene in its feature release group with no number, as the line says\nType its scene number to number it and retitle it.';
    }
    return '# Places the scene as the line says\n' + q(this.lineText(sec, L)) + '. Its title is left as it is.';
  };
  Run.prototype.nowTip = function (it) {
    var first = this.createFor(it);
    return this.nowWhat(it) + '\n---\nWrites this line alone, now, as **Apply²** would: read again first, and recorded in Undo History as a run of its own' +
      (first ? '. It makes "' + C.tipEsc(first.line.name) + '" first, as its line says' : '') + '. ' + (C.asks('tick') ? 'Asks for a second press; ticked' : 'Ticked') + ' or not ' +
      'makes no difference here.';
  };
  Run.prototype.pressNow = function (it) {
    var btn = it.now;
    if (!btn || this.nowWhy(it, this.busy())) return null;
    if (!C.pressTwice(this, btn, 'tick', '', 'now:' + lineKey(it))) { this.sync(); return null; }
    var first = this.createFor(it);
    return this.apply(first ? [first, it] : [it], it);
  };
  Run.prototype.disarm = function () { C.pressDisarm(this); };

  function said(e) { return e && e.message ? e.message : String(e); }
  function inOrder(list, fn) {
    return list.reduce(function (p, x) { return p.then(function () { return fn(x); }); }, Promise.resolve());
  }

  // Every collection with something ticked, one after another: its new feature release groups, its names, its scenes, its order.
  // `only`, `from`: a line's Now - its lines alone, and the line pressed.
  Run.prototype.apply = function (only, from) {
    var self = this, pending = only || this.pending();
    var todo = this.sections.map(function (sec) {
      return { sec: sec, items: sec.items.filter(function (it) { return pending.indexOf(it) !== -1; }) };
    }).filter(function (x) { return x.items.length; });
    if (!todo.length) return Promise.resolve();
    this.state = 'writing';
    this.stopping = false;
    this.sync();
    var other = foreignLease(PLUGIN_ID);
    if (other) {
      this.msg('WARN', 'Another plugin is writing in bulk right now (' + other.owner + ' - ' + other.label + '). Running both at ' +
        'once means each may undo part of the other.');
    }
    var lease = C.lease(PLUGIN_ID, 'Group Organizer', LEASE_TTL_MS), since = Date.now();
    var renewing = setInterval(function () { if (Date.now() - since < LEASE_CAP_MS) lease.renew(); else clearInterval(renewing); }, LEASE_TTL_MS / 3);
    var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: from ? KIND[from.line.kind] + ' "' + from.line.what + '", one line'
      : this.offer ? 'Scene [' + this.scope.scene + '] placed'
      : this.scope ? 'Collection "' + todo[0].sec.plan.c.name + '" organized' : 'Collections organized', libraryWide: !this.scope });
    var n = { done: 0, left: 0, failed: 0 };
    this.msg('INFO', 'Writing ' + plural(pending.length, 'line') + ' in ' + plural(todo.length, 'collection') + '.');
    return inOrder(todo, function (x) {
      if (self.stopping) return null;
      lease.renew();
      return self.applySection(x.sec, x.items, pass, n, lease).then(null, function (e) {
        n.failed++;
        self.msg('ERROR', '"' + x.sec.plan.c.name + '": ' + said(e) + '.');
      });
    }).then(function () {
      clearInterval(renewing);
      lease.release();
      return pass.finish().then(function (line) { if (line) self.msg('INFO', line); }, function () {});
    }).then(function () {
      if (n.done) self.runs.push(pass.id);
      var notReached = self.stopping && !only ? self.pending().length : 0;
      self.state = 'listing';
      self.stopping = false;
      self.msg('INFO', (from ? 'Written now: ' : 'Apply ' + (notReached ? 'stopped: ' : 'finished: ')) + plural(n.done, 'write') +
        (n.left ? ', ' + n.left + ' left alone' : '') + (n.failed ? ', ' + plural(n.failed, 'failure') : '') +
        (notReached ? ', ' + notReached + ' not reached' : '') + '.');
      self.progressEl.textContent = plural(n.done, 'write') + ' made.' + (self.runs.length ? ' Undo puts them back from Undo History.' : '');
      self.sync();
    });
  };

  // A line written: crossed off, said, and counted.
  Run.prototype.done = function (it, kind, text) {
    it.done = true;
    if (it.box) it.box.checked = false;
    it.row.style.opacity = '0.6';
    C.updated(it.row);
    this.msg(kind, text);
  };

  Run.prototype.applySection = function (sec, items, pass, n, lease) {
    var self = this, p = sec.plan, c = p.c, cid = String(c.id), made = {};
    var of = function (kind) { return items.filter(function (it) { return it.line.kind === kind; }); };
    var creates = of('create'), names = of('rename').concat(of('dvdnum')), order = of('order');
    var scenes = items.filter(function (it) { return it.line.type === 'scenes' && !TITLED[it.line.kind]; })
      .concat(items.filter(function (it) { return TITLED[it.line.kind]; }));
    return readCollection(cid).then(function (fresh) {
      if (!fresh) throw new Error('the collection is gone');
      var taken = {};
      (fresh.sub_groups || []).forEach(function (x) { taken[String(x.group.name).toLowerCase()] = String(x.group.id); });
      // A feature release group made since the scan - by a Now, an earlier Apply, or by hand - is found by its name.
      sec.items.forEach(function (x) {
        if (x.line.kind === 'create' && hasOwn(taken, x.line.name.toLowerCase())) made[x.line.dvd] = taken[x.line.name.toLowerCase()];
      });
      // A feature release group is made only where no sub-group has its name now.
      return inOrder(creates, function (it) {
        if (self.stopping) return null;
        var L = it.line;
        if (hasOwn(taken, L.name.toLowerCase())) {
          made[L.dvd] = taken[L.name.toLowerCase()];
          n.left++;
          self.done(it, 'SKIP', '"' + L.name + '": the collection has a group of that name already; it is used as it is.');
          return null;
        }
        var input = { name: L.name, containing_groups: [{ group_id: cid }] };
        if (c.studio && c.studio.id) input.studio_id = String(c.studio.id);
        if (c.director) input.director = c.director;
        if (L.alias) input.aliases = L.alias;
        return gqlRequest('mutation GROMake($input: GroupCreateInput!) { groupCreate(input: $input) { id } }', { input: input })
          .then(function (d) {
            var id = String(((d || {}).groupCreate || {}).id || '');
            if (!id) throw new Error('Stash named no new group');
            made[L.dvd] = id;
            self.byId[id] = { id: id, name: L.name };
            pass.entries([{ type: 'groups', id: id, name: L.name, action: 'create' }]);
            n.done++;
            self.done(it, 'DONE', 'Made feature release group "' + L.name + '" [' + id + '] in "' + c.name + '".');
          }, function (e) { n.failed++; self.msg('ERROR', 'Feature release group "' + L.name + '" was not made: ' + said(e) + '.'); });
      });
    }).then(function () {
      return inOrder(names, function (it) {
        if (self.stopping) return null;
        lease.renew();
        return self.writeName(it, p, pass, n);
      });
    }).then(function () {
      var chunks = [];
      for (var i = 0; i < scenes.length; i += WRITE_CHUNK) chunks.push(scenes.slice(i, i + WRITE_CHUNK));
      return inOrder(chunks, function (chunk) {
        if (self.stopping) return null;
        lease.renew();
        return self.writeScenes(sec, chunk, made, pass, n);
      });
    }).then(function () {
      if (!order.length || self.stopping) return null;
      return self.writeOrder(sec, order[0], made, pass, n);
    });
  };

  // A feature release group's name, read again first: one renamed since the scan is left alone.
  Run.prototype.writeName = function (it, p, pass, n) {
    var self = this, L = it.line, to = L.to, aliases = L.aliases;
    if (L.kind === 'dvdnum') {
      to = p.series + ' ' + pad(+trim(it.num.value), p.width);
      aliases = aliasList(L.oldAliases).filter(function (a) { return a !== to; }).concat([L.from]).join(', ');
    }
    return readGroup(L.gid).then(function (now) {
      if (!now) { n.left++; self.done(it, 'SKIP', 'Group [' + L.gid + '] is gone.'); return null; }
      if (now.name !== L.from) {
        n.left++;
        self.done(it, 'SKIP', 'Group "' + L.from + '" [' + L.gid + '] is named "' + now.name + '" now; left alone.');
        return null;
      }
      var input = { id: L.gid, name: to }, back = { id: L.gid, name: now.name };
      if (aliases != null) { input.aliases = aliases; back.aliases = now.aliases == null ? '' : now.aliases; }
      return gqlRequest('mutation GROName($input: GroupUpdateInput!) { groupUpdate(input: $input) { id } }', { input: input }).then(function () {
        pass.add('groups', L.gid, now.name, input, back);
        self.byId[L.gid] = Object.assign({}, self.byId[L.gid] || {}, { name: to });
        n.done++;
        self.done(it, 'DONE', 'Renamed "' + now.name + '" [' + L.gid + '] to "' + to + '"' + (aliases ? ', aliases "' + aliases + '"' : '') +
          (L.kind === 'dvdnum' ? '. Rescan to number its scenes.' : '.'));
      }, function (e) { n.failed++; self.msg('ERROR', 'Group "' + L.from + '" [' + L.gid + '] was not renamed: ' + said(e) + '.'); });
    });
  };

  // A batch of scenes, read again first: one retitled since the scan, or gone, is left alone. Each scene's groups
  // outside this collection are kept as read now; its entries for the collection and its feature release groups become the line's.
  Run.prototype.writeScenes = function (sec, chunk, made, pass, n) {
    var self = this;
    // A scene with two lines - its numbers and its title - is read once: `readScenesById` asks each id once (the user, 2026-11-09:
    // "validating ids: duplicate id found").
    return readScenesById(chunk.map(function (it) { return it.line.sid; })).then(function (list) {
      var now = {};
      list.forEach(function (s) { now[s.id] = s; });
      return inOrder(chunk, function (it) {
        if (self.stopping) return null;
        var L = it.line, s = now[L.sid];
        // A TITLE line's scene has no title: "Untitled Scene beach.mp4 [12]" (Core's `entityText`).
        var label = C.entityText('Scene', L.whatFile ? '' : L.what, L.whatFile ? L.what : '') + ' [' + L.sid + ']';
        if (!s) { n.left++; self.done(it, 'SKIP', label + ': gone.'); return null; }
        if (s.title !== L.title && s.title !== self.titled[L.sid]) {
          n.left++;
          self.done(it, 'SKIP', label + ': retitled "' + s.title + '" since the scan; left alone.');
          return null;
        }
        if (TITLED[L.kind]) return self.writeTitle(it, s, label, pass, n);
        var typed = L.kind === 'number' && it.num ? self.numbered(sec, L, it.num.value) : null;
        var to = typed ? typed.groups : L.to;
        var missing = null;
        to = to.map(function (t) {
          if (t.gid.indexOf('new:') !== 0) return t;
          var id = made[+t.gid.slice(4)];
          if (!id) missing = sec.plan.nameOf(+t.gid.slice(4));
          return { gid: id, ix: t.ix };
        });
        if (missing) { n.left++; self.done(it, 'SKIP', label + ': its feature release group "' + missing + '" was not made.'); return null; }
        var touch = Object.assign({}, L.touch);
        Object.keys(made).forEach(function (k) { touch[made[k]] = true; });
        var was = s.groups.map(function (g) { return { group_id: String(g.group.id), scene_index: g.scene_index == null ? null : g.scene_index }; });
        var left = to.slice(), groups = [];
        was.forEach(function (g) {
          if (!hasOwn(touch, g.group_id)) { groups.push(g); return; }
          for (var i = 0; i < left.length; i++) {
            if (left[i].gid === g.group_id) { groups.push({ group_id: g.group_id, scene_index: left[i].ix }); left.splice(i, 1); return; }
          }
        });
        left.forEach(function (t) { groups.push({ group_id: t.gid, scene_index: t.ix }); });
        var input = { id: L.sid, groups: groups }, back = { id: L.sid, groups: was };
        if (typed && typed.title !== s.title) {
          input.title = typed.title;
          back.title = s.title;
          var alt = altTitlesFor(input, back, s, input.title, !!s.title);
        }
        return gqlRequest('mutation GROScene($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }', { input: input }).then(function () {
          pass.add('scenes', L.sid, s.title, input, back);
          if (input.title) self.titled[L.sid] = input.title;
          n.done++;
          self.done(it, 'DONE', label + ': ' + self.where(sec, to) + (input.title ? ', retitled "' + input.title + '"' : '') + altSaid(alt) + '.');
        }, function (e) { n.failed++; self.msg('ERROR', label + ' was not written: ' + said(e) + '.'); });
      });
    });
  };

  // A title written: the old one kept last in ᝯㄝₓ Alternate Titles & Studios' alternate titles, one per line, where `keep` and
  // not there already (the user, 2026-11-08: "a dedicated CF");
  // and the new one taken off them, any case - a scene's own title is never one of its alternate titles, as that plugin and
  // Scene Variants have it (the user, 2026-11-12: "What happens if the cannonical title was already present as an Alt-Title?",
  // "Go ahead"). The field before goes in `back`, so Undo puts both. Returns what it did, for the log.
  var ALT_TITLES = NAMES.altTitles;
  function altTitlesFor(input, back, s, now, keep) {
    var cf = s.custom_fields || {}, old = String(s.title || '').trim(), key = String(now || '').trim().toLowerCase();
    var had = String(cf[ALT_TITLES] == null ? '' : cf[ALT_TITLES]).split('\n').map(function (t) { return t.trim(); }).filter(Boolean);
    var list = had.filter(function (t) { return t.toLowerCase() !== key; });
    var out = { kept: false, dropped: had.length - list.length };
    if (keep && old && old.toLowerCase() !== key && list.indexOf(old) === -1) { list.push(old); out.kept = true; }
    if (!out.kept && !out.dropped) return out;
    // Emptied, the field goes: an empty value would read as a field set to nothing.
    if (list.length) { input.custom_fields = { partial: {} }; input.custom_fields.partial[ALT_TITLES] = list.join('\n'); }
    else input.custom_fields = { remove: [ALT_TITLES] };
    if (Object.prototype.hasOwnProperty.call(cf, ALT_TITLES)) { back.custom_fields = { partial: {} }; back.custom_fields.partial[ALT_TITLES] = cf[ALT_TITLES]; }
    else back.custom_fields = { remove: [ALT_TITLES] };
    return out;
  }
  function altSaid(a) {
    return (a && a.kept ? ', the old title kept as an alternate title' : '') + (a && a.dropped ? ', the new title taken off its alternate titles' : '');
  }
  var TITLE_DONE = { title: 'titled', retitle: 'retitled', respell: 'the series spelling fixed:' };
  // A title line: the title, the old one kept as an alternate title for a RETITLE alone, the new one taken off them for every one.
  Run.prototype.writeTitle = function (it, s, label, pass, n) {
    var self = this, L = it.line, input = { id: L.sid, title: L.to }, back = { id: L.sid, title: s.title };
    var alt = altTitlesFor(input, back, s, L.to, L.kind === 'retitle');
    return gqlRequest('mutation GROTitle($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }', { input: input }).then(function () {
      pass.add('scenes', L.sid, s.title || L.what, input, back);
      self.titled[L.sid] = L.to;
      n.done++;
      self.done(it, 'DONE', label + ': ' + TITLE_DONE[L.kind] + ' "' + L.to + '"' + altSaid(alt) + '.');
    }, function (e) { n.failed++; self.msg('ERROR', label + ' was not written: ' + said(e) + '.'); });
  };

  // The collection's sub-groups put in number order, read again first. Stash's `reorderSubGroups` moves each id named,
  // in turn, to just before `insert_at_id`, so ids sent in order keep it.
  Run.prototype.writeOrder = function (sec, it, made, pass, n) {
    var self = this, p = sec.plan, cid = String(p.c.id);
    var num = {};
    Object.keys(p.numOf).forEach(function (id) { num[id] = p.numOf[id].n; });
    Object.keys(made).forEach(function (k) { num[made[k]] = +k; });
    this.items.forEach(function (x) {
      if (x.sec === sec && x.done && x.line.kind === 'dvdnum' && x.num) num[x.line.gid] = +trim(x.num.value);
    });
    return readCollection(cid).then(function (fresh) {
      if (!fresh) throw new Error('the collection is gone');
      var present = (fresh.sub_groups || []).map(function (x) { return String(x.group.id); });
      var want = numberOrder(present, function (id) { return hasOwn(num, id) ? num[id] : null; });
      var dvds = want.filter(function (id) { return hasOwn(num, id); });
      if (want.join() === present.join()) { self.done(it, 'SKIP', '"' + p.c.name + '": its feature release groups are in number order already.'); return null; }
      var others = want.slice(dvds.length);
      var input = others.length ? { group_id: cid, sub_group_ids: dvds, insert_at_id: others[0] }
        : { group_id: cid, sub_group_ids: want.slice(0, -1), insert_at_id: want[want.length - 1] };
      var desc = {};
      (fresh.sub_groups || []).forEach(function (x) { desc[String(x.group.id)] = x.description == null ? null : x.description; });
      var shape = function (ids) { return ids.map(function (id) { return { group_id: id, description: desc[id] }; }); };
      return gqlRequest('mutation GROOrder($input: ReorderSubGroupsInput!) { reorderSubGroups(input: $input) }', { input: input }).then(function () {
        pass.entries([{ type: 'groups', id: cid, name: fresh.name, field: 'sub_groups', before: shape(present), after: shape(want) }]);
        n.done++;
        self.done(it, 'DONE', '"' + p.c.name + '": ' + plural(dvds.length, 'feature release group') + ' put in number order.');
      }, function (e) { n.failed++; self.msg('ERROR', '"' + p.c.name + '": the order was not written: ' + said(e) + '.'); });
    });
  };

  // Every run this dialog recorded, newest first, through Undo History's own undo.
  Run.prototype.undo = function () {
    if (this.undoBtn.disabled || !this.runs.length) return Promise.resolve();
    var self = this, runs = this.runs.slice().reverse();
    this.runs = [];
    this.disarm();
    this.state = 'undoing';
    this.sync();
    this.msg('INFO', 'Undoing ' + plural(runs.length, 'run') + ' from Undo History.');
    var made = 0, failed = 0, left = 0, J = coop().journal;
    return runs.reduce(function (p, id) {
      return p.then(function () {
        return J.entries(id).then(J.plan).then(function (plan) {
          plan.items.forEach(function (x) {
            if (x.status === 'ok') return;
            left++;
            self.msg('SKIP', (x.entry.name ? '"' + x.entry.name + '" [' + x.entry.eid + ']: ' : '') + 'not undone - ' + x.reason + '.');
          });
          return J.undo(plan, function (kind, text, w) { self.msg(kind, (w && w.name ? '"' + w.name + '" [' + w.id + ']: ' : '') + text); }, {});
        }).then(function (res) {
          made += (res && res.written) || 0;
          failed += (res && res.failed) || 0;
          if (res && res.failed) self.runs.unshift(id);
        }, function (e) {
          failed++;
          self.runs.unshift(id);
          self.msg('ERROR', 'An undo failed: ' + said(e) + '.');
        });
      });
    }, Promise.resolve()).then(function () {
      self.state = 'listing';
      self.msg('INFO', 'Undo finished: ' + plural(made, 'change') + ' put back' + (left ? ', ' + left + ' not undone' : '') +
        (failed ? ', ' + plural(failed, 'failure') : '') + '. Rescan to see the collections as they are now.');
      self.progressEl.textContent = 'Undone: ' + plural(made, 'change') + ' put back' + (left ? '; ' + left + ' not undone, the log says why' : '') + '.';
      self.sync();
    });
  };

  Run.prototype.msg = function (kind, message) {
    var line = el('div', 'gro-line gro-' + kind);
    line.textContent = '[' + kind + '] ' + message;
    idMarks(line);
    this.listEl.appendChild(line);
    this.logText.push('[' + kind + '] ' + message);
    this.logDropped += keepLog(this.logText);
    if (this.listEl.scrollTop != null) this.listEl.scrollTop = this.listEl.scrollHeight;
    return line;
  };

  Run.prototype.logLines = function () {
    var self = this, lines = [this.progressEl.textContent, ''];
    this.sections.forEach(function (sec) {
      if (!sec.items.length) return;
      lines.push(sec.plan.c.name + ' [' + sec.plan.c.id + ']');
      sec.items.forEach(function (it) {
        if (it.line.sub) { lines.push('      ' + it.line.text); return; }
        var L = it.line, state = it.done ? '[done] ' : L.note ? '[listed] ' : it.box.checked ? '[x] ' : '[ ] ';
        lines.push('  ' + state + (L.note ? '' : KIND[L.kind] + ' ' + (L.eid ? (L.whatFile ? C.entityText('Scene', '', L.what) : '"' + L.what + '"') + ' [' + L.eid + '] ' : '"' + L.what + '" ')) +
          self.lineText(sec, L, it.num ? it.num.value : null));
      });
    });
    lines.push('');
    if (this.logDropped) lines.push(droppedLine(this.logDropped));
    this.logText.forEach(function (l) { lines.push(l); });
    return lines.join('\n');
  };

  Run.prototype.copyLog = function () {
    var self = this, was = this.copyBtn.textContent;
    copyToClipboard(this.logLines(), function (ok) {
      holdWidth(self.copyBtn);
      self.copyBtn.textContent = ok ? 'Copied' : 'Failed';
      setTimeout(function () { self.copyBtn.textContent = was; }, 2000);
    });
  };

  // The offer that found nothing to offer: gone unseen, its Don't show this again never shown.
  Run.prototype.closeQuietly = function () {
    this.dsa = null;
    this.closeBtn.disabled = false;
    this.close();
  };

  Run.prototype.close = function () {
    if (this.closeBtn.disabled) return;
    // However it closes. A failed write leaves the switch on, so the offer comes back next time.
    if (this.dsa) this.dsa.apply().then(null, function (e) { gro('[gro] Don\'t show this again was not saved: ' + said(e)); });
    this.alive = false;
    C.pressDisarm(this);
    clearTimeout(this.waitTimer);
    C.unwireEscape(this);
    if (this.backdrop && this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    _active = null;
    if (this.scope && this.scope.release) this.scope.release();
  };

  // ── The offer after a scene save ──────────────────────────────────────────
  //
  // A scene saved in its edit panel whose title or groups changed in that save, while Offer to Place a Scene After a
  // Save is on: the scene's own line, asked before anything is written. Stash's page posts the whole form as one
  // `sceneUpdate`, so the scene is read before the save goes through and again once it has landed; the answer is never
  // read (the repo-root AGENTS.md, "Do not read a response body you did not request").
  //
  // One wrapper ever, delegating to the newest evaluation's handler (Entity Name Maintainer's reasoning, beside its own).
  var _ourFetch = null;
  var _trace = [];
  function trace(line) {
    _trace.push(new Date().toTimeString().slice(0, 8) + '  ' + line);
    if (_trace.length > 25) _trace.shift();
  }
  function installSaveWatch() {
    var ns = window.__GTTx__;
    ns.groHandle = handle;
    if (ns.groFetchWrap || !ORIG_FETCH || !window.fetch) return;
    ns.groFetchWrap = true;
    var orig = window.fetch.bind(window);
    _ourFetch = window.fetch = function (input, init) {
      var fn = ns.groHandle;
      return fn ? fn(orig, input, init) : orig(input, init);
    };
  }
  // A single scene's save from Stash's page, `{ id }`; never a bulk edit.
  function sceneSaveOf(init) {
    if (!init || typeof init.body !== 'string') return null;
    var body;
    try { body = JSON.parse(init.body); } catch (e) { return null; }
    var q = body && body.query;
    if (!q || typeof q !== 'string' || !/\bsceneUpdate\s*\(/.test(q) || q.indexOf('bulkSceneUpdate') !== -1) return null;
    var input = body.variables && body.variables.input;
    return input && input.id != null ? { id: String(input.id) } : null;
  }
  function sameScene(a, b) {
    var key = function (s) {
      return s.title + '\n' + s.groups.map(function (g) { return g.group.id + '@' + g.scene_index; }).sort().join();
    };
    return key(a) === key(b);
  }
  function handle(orig, input, init) {
    if (init && init.__gro) return orig(input, init);
    var save = sceneSaveOf(init);
    if (!save) return orig(input, init);
    var on = _stored ? _stored.a1OfferOnSave : DEFAULTS.a1OfferOnSave;
    if (!on) return orig(input, init);
    // Sampled before the write goes out: a bulk run already holding its lease is one this plugin stands down for.
    var held = foreignLease(PLUGIN_ID);
    if (held) { trace('Scene [' + save.id + '] saved while ' + held.owner + ' holds a lease; standing down.'); return orig(input, init); }
    var release = C.settle('scene', save.id, PLUGIN_SHORT_NAME);
    return readScenesById([save.id]).then(function (b) { return b[0] || null; }, function () { return null; }).then(function (before) {
      return orig(input, init).then(function (resp) {
        if (!resp || !resp.ok || !before) { release(); return resp; }
        readScenesById([save.id]).then(function (a) {
          var after = a[0];
          if (!after || sameScene(before, after)) { trace('Scene [' + save.id + '] saved, its title and groups as they were; no offer.'); release(); return; }
          return loadSettings(true).then(function (st) {
            if (!st.a1OfferOnSave) { release(); return; }
            trace('Scene [' + save.id + '] saved with a new title or groups; offering.');
            startRun({ scene: save.id, release: release });
          });
        }).then(null, function () { release(); });
        return resp;
      }, function (e) { release(); throw e; });
    });
  }

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // The siblings' description treatment and stale-script banner from Core's `settingsPage`, the offer's switch on
  // Stash's page, and one row of its own opening Collection Rules (Core's `settingsDialog`).
  var PAGE = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'gro', keys: ['a1OfferOnSave'], tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-GroupOrganizer/README.md', injectStyle: injectStyle,
  });

  var MULTIPLIERS = function (list) { return list.map(function (v) { return [v, v]; }); };
  var RULE_FIELDS = [
    { key: 'b1CollectionMark', label: 'Collection Mark', warn: 'semi', text: true,
      tip: '# Collection Mark\n' +
        'A group whose name starts with this once is a collection of one series\' feature releases; twice or more, a top-level group or ' +
        'a collection of collections, which the scan leaves alone. "`.`" ((by default)).' },
    { key: 'b2DirectorSuffix', label: 'Series Ends Before', warn: 'semi', text: true,
      tip: '# Series Ends Before\n' +
        'Where a collection\'s name stops being its series: "`.Night Train - by Someone`" is the series "Night Train". ' +
        '"` - by `" ((by default)), in any case; empty, the whole name after the mark is the series.' },
    { key: 'c1DvdMultiplier', label: 'Feature Release Multiplier', warn: 'semi', choices: MULTIPLIERS(['100', '1000', '10000']),
      tip: '# Feature Release Multiplier\n' +
        'A scene\'s number in its collection is its feature release\'s number times this, plus its disk\'s and its own. `1000` ((by ' +
        'default)), which leaves room for nine disks.' },
    { key: 'c2DiskMultiplier', label: 'Disk Multiplier', warn: 'semi', choices: MULTIPLIERS(['10', '100', '1000']),
      tip: '# Disk Multiplier\n' +
        'A disk\'s share of the number: Disk 2 of feature release 8 starts at `8200` with the defaults. `100` ((by default)).' },
    { key: 'c3SceneMultiplier', label: 'Scene Multiplier', warn: 'semi', choices: MULTIPLIERS(['1', '10']),
      tip: '# Scene Multiplier\n' +
        'A scene\'s share of the number. Scenes are `1` to `90`, extras `91` to `99`. `1` ((by default)).\n' +
        '!! The three must not overlap: a scan refuses multipliers where an extra reaches a disk, or nine disks reach a feature ' +
        'release.' },
    { key: 'd1SceneWords', label: 'Words for a Scene', warn: 'semi', text: true, wide: true,
      tip: '# Words for a Scene\n' +
        'What a title calls a scene, separated by commas: "`Scene 4`", "`Chapter 4`". Any case.' },
    { key: 'd2DiskWords', label: 'Words for a Disk', warn: 'semi', text: true, wide: true,
      tip: '# Words for a Disk\n' +
        'What a title calls a disk, separated by commas: "`Disk 2`", "`(Disc 2)`".' },
    { key: 'd3ExtraWords', label: 'Words for an Extra', warn: 'semi', text: true, wide: true,
      tip: '# Words for an Extra\n' +
        'What a title calls an extra, separated by commas.\n' +
        '- `Extra 2` is `92`; one with no number takes the first of `91` to `99` left.\n' +
        '- Before a disk word - `Bonus Disc` - it is an extra disk, after the regular ones.' },
    { key: 'd4PromoWords', label: 'Words for a Promo', warn: 'semi', text: true, wide: true,
      tip: '# Words for a Promo\n' +
        'What a title calls a promo of a scene, separated by commas. A promo takes its scene\'s number.' },
    { key: 'e1RetitleFormat', label: 'Title Given to a Scene', warn: 'semi', text: true, wide: true,
      tip: '# Title Given to a Scene\n' +
        'The title the dialog gives a scene - one you type the number of, one with no title numbered in its feature release group, and ' +
        'one read but written another way.\n' +
        '`{dvd}` :: its feature release group\'s name\n' +
        '`{scene}` :: its number, two digits\n' +
        'A promo keeps ` - Promo N` after it.' },
  ];
  function rulesSummary(st) {
    var q = function (v) { return { text: '"' + v + '"', hl: 'semi' }; };
    return ['Collections start with ', q(trim(st.b1CollectionMark) || '.'), '; a scene is numbered feature release x ', q(st.c1DvdMultiplier),
      ' + disk x ', q(st.c2DiskMultiplier), ' + scene x ', q(st.c3SceneMultiplier), '.'];
  }
  var RULES = C.settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'gro', key: 'rules', title: 'Collection Rules',
    line: 'How a collection is told from other groups, how a scene is numbered, and the words a title spells its parts ' +
      'with. Ten settings, in a dialog.',
    fields: RULE_FIELDS, summary: rulesSummary, settings: storedSettings,
    load: function () { return loadSettings(true); },
    saved: function (patch) { var c = storedSettings(); for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; },
  });

  function tick() {
    try {
      var group = PAGE.group();
      PAGE.decorate(group);
      if (group) {
        RULES.tick(group);
        // The offer opens a dialog by itself on a save: its heading in Core's highlight level.
        C.levelRow(C.settingRow(PLUGIN_ID, 'a1OfferOnSave'), true);
      }
    } catch (e) { console.error('[gro] settings tick failed', e); }
    try {
      C.paintTaskButtons(PLUGIN_NAME, TASKS, function () { return PLUGIN_BTN_VARIANT; });
    } catch (e) { console.error('[gro] task paint failed', e); }
    try { pageTick(); } catch (e) { console.error('[gro] page tick failed', e); }
  }

  if (window.addEventListener) {
    window.addEventListener('load', function () { tick(); });
    window.addEventListener('popstate', function () { setTimeout(tick, 300); });
  }
  C.pageTick(tick);
  tick();
  installSaveWatch();
  storedSettings();

  // Everything a "why did nothing happen" report needs: `__GTTx__.gro.status()`.
  function status() {
    var lines = [PLUGIN_NAME + ' ' + PLUGIN_VERSION, 'fetch hook: ' + (window.__GTTx__.groFetchWrap ? 'installed' : 'NOT INSTALLED') +
      (_ourFetch && window.fetch !== _ourFetch ? ', another plugin has wrapped since (normal)' : ''),
    'dialog open: ' + (_active ? 'yes' : 'no'), _trace.length ? 'last ' + plural(_trace.length, 'decision') + ', oldest first:' : 'no scene save seen yet.'];
    _trace.forEach(function (t) { lines.push('  ' + t); });
    var text = lines.join('\n');
    if (typeof console !== 'undefined' && console.log) console.log(text);
    return text;
  }

  window.__GTTx__.gro = {
    rulesOf: rulesOf,
    seriesOf: seriesOf,
    parse: parse,
    partsOf: partsOf,
    groupNumber: groupNumber,
    plan: planCollection,
    altTitlesFor: altTitlesFor,
    refText: refText,
    sceneParts: sceneParts,
    open: startRun,
    dialog: function () { return _active; },
    status: status,
  };
}());
