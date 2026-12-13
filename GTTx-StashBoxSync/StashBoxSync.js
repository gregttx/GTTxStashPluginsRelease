// Stash-Box Sync
//
// Requires Stash 0.31.0 or newer.
//
// Compares every performer, tag, studio and scene linked to a stash-box - StashDB or another - with the stash-box's
// own entry, field by field, and lists what is missing here, what differs and what only this
// library holds; and which links the stash-box has merged, deleted or never had. It writes only what a line's
// button is pressed for - a value taken, or this library's kept with a dated review - each through Undo History.
//
// The stash-box is asked directly from the page, with the API key Stash's own settings hold, since
// Stash's GraphQL hides a merge (`deleted`, `merged_into_id`). The argument, and why each field is
// mapped as it is, are in AGENTS.md next to this file and in NOTES.md.
(function gttxStart(gttxNamed) {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.61.6 or newer, told by the newest export it binds (`pressTwice`, a button that asks twice).
  // Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.pressTwice !== 'function') {
    var NAME = 'ᝯㄝₓ Stash-Box Sync', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[sbs] ' + NO_CORE);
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
  var tagQuoted = C.tagQuoted;
  var trim = C.trim, button = C.button, plural = C.plural, linkTarget = C.linkTarget, copyToClipboard = C.copyToClipboard,
    saveLogFile = C.saveLogFile, keepLog = C.keepLog, droppedLine = C.droppedLine, holdWidth = C.holdWidth,
    entityTip = C.entityTip, staleReloadButton = C.staleReloadButton, gqlRequest = C.gqlRequest, el = C.el,
    paintButton = C.paintButton, hasOwn = C.hasOwn, coop = C.coop;

  var PLUGIN_ID = 'StashBoxSync';
  var PLUGIN_NAME = 'ᝯㄝₓ Stash-Box Sync';
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Stash-Box Sync';
  // The one version that proves anything: the settings page reads the manifest, which can be
  // newer than the script the browser has cached.
  var PLUGIN_VERSION = '1.0.0';

  function sbs(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }
  sbs('[sbs] StashBoxSync.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-StashBoxSync/README.md';
  var STYLE_ID = 'sbs-style';
  var PLUGIN_BTN_VARIANT = 'btn-warning';   // Keep Name writes
  var LEASE_TTL_MS = 60000;
  // The stash-box names kept for an entity named otherwise here: `StashDB:"Jane Doe [Brazilian]"`.
  var FIELD = NAMES.officialNames;
  // A linked scene's stash-box entry as recorded, every field the scan reads, by box (the user, 2026-11-05: "Record every field",
  // "storage a.: one JSON field"): `{"StashDB": {"recorded": "2026-11-05", "title": ..., "tags": [...], "duration": {"official": 1800}}}` -
  // ᝯㄝₓ Scene Variants shows the duration on its Variants tab. What the next compare names as changed on the box since, and what the
  // rings on the scene's page are read from, never the box. Never what ticks a line: it is the box's entry whatever the scene held,
  // so a tag never added would read as one taken off (the user, 2026-11-05).
  var OFFICIAL_ENTRY = NAMES.officialEntry;
  // ᝯㄝₓ Alternate Titles & Studios' alternate titles, one per line (the user, 2026-11-08: "inferred and offered via SBS").
  var ALT_TITLES = NAMES.altTitles;
  // The heading of a details' alternate titles block, as Core's setting names it.
  // COMPAT: a Core with no `akaName`, where the heading is always "Also Known As" (since GTTxCore 6.78.0); remove when the Core floor is 6.78.0.
  function akaName() { return C.akaName ? C.akaName() : 'Also Known As'; }
  // The titles kept off a scene in ᝯㄝₓ Alternate Titles & Studios' Collect Alternate Titles, one a line: never offered as an alternate title here.
  var ALT_TITLES_OFF = NAMES.altTitlesOff;
  // ᝯㄝₓ Alternate Titles & Studios' alternate studios, one per line as "Name [id]" (the user, 2026-11-09: alternate studios, phase 2 - SBS).
  var ALT_STUDIOS = NAMES.altStudios;
  function altStudioId(line) { var m = /\[(\d+)\]$/.exec(trim(line)); return m ? m[1] : ''; }
  function altStudioName(line) { return trim(String(line).replace(/\s*\[\d+\]$/, '')); }
  function altStudioLine(name, id) { return trim(name) + ' [' + id + ']'; }
  // A field's lines, one studio once by its id, a line with no id kept as written.
  function altStudiosOf(v) {
    var out = [];
    altTitlesOf(v).forEach(function (l) {
      var id = altStudioId(l);
      if (!out.some(function (x) { return id ? altStudioId(x) === id : x === l; })) out.push(l);
    });
    return out;
  }
  // A reason's kind, by its review's sign: one list of the reasons used for each (the user, 2026-11-09: "Yes, one per kind"; URLs'
  // and aliases' since every review takes one, 2026-11-11).
  function reasonKind(sign) {
    var g = String(sign || '');
    if (g === 'title+') return 'aliases';   // an alternate title, a scene's alias
    return /^tag[+-]$/.test(g) ? 'tags' : /^perf[+-]$/.test(g) ? 'performers' : g === 'img' ? 'images' : /^f\+?:/.test(g) ? 'fields'
      : /^[+-]$/.test(g) ? 'urls' : /^a[+~-]$/.test(g) ? 'aliases' : '';
  }
  function altTitlesOf(v) { return String(v == null ? '' : v).split('\n').map(trim).filter(Boolean); }
  // 0.43's two lists, one dated line per box (`officialListsOf`): read for a box the entry has none for, and that box's lines
  // taken off when it is recorded.
  var OFFICIAL_TAGS = NAMES.officialTags, OFFICIAL_PERFS = NAMES.officialPerformers;
  // A tag of the user's namespace levels: never given to a scene, so never ticked to start (THM's and NPT's field).
  var NAMESPACE = NAMES.nptNamespace;
  // The line actions, in the order their "All" buttons stand in the footer. Record Official Entry first: the step to take first,
  // the entry every ring and the next scan read (the user, 2026-11-24: "It's one that should be executed first, by pressing the button").
  var ACTIONS = [{ k: 'recordtags', label: 'Record Official Entry' }, { k: 'usename', label: 'Take Name' }, { k: 'usedisamb', label: 'Take Disambiguation' }, { k: 'dropdisamb', label: 'Remove Disambiguation' },
    { k: 'record', label: 'Keep Name' }, { k: 'update', label: 'Update Official' },
    { k: 'addalias', label: 'Take Name as Alias' }, { k: 'addmissing', label: 'Add Alias' }, { k: 'takefield', label: 'Take Field' }, { k: 'addalt', label: 'Add Alternate Title' }, { k: 'createstudio', label: 'Create Studio' }, { k: 'addaltstudio', label: 'Add Alternate Studio' }, { k: 'yearfield', label: 'Year Only' },
    { k: 'addurl', label: 'Add URL' }, { k: 'takeimage', label: 'Take Image' }, { k: 'keepimage', label: 'Keep Image' }, { k: 'keepdesc', label: 'Keep Description' },
    { k: 'takedesc', label: 'Take Description' }, { k: 'takeurl', label: 'Take Their URL' }, { k: 'validate', label: 'Validate URL' },
    { k: 'dismiss', label: 'Dismiss URL' }, { k: 'erase', label: 'Erase URL' }, { k: 'unpin', label: 'Drop Stale Review' }, { k: 'dropreview', label: 'Drop Review' }, { k: 'updatereview', label: 'Update Review' },
    { k: 'split', label: 'Split Alias' }, { k: 'mark', label: 'Append " !"' }, { k: 'unmark', label: 'Unmark Alias' }, { k: 'drop', label: 'Remove Alias' },
    { k: 'keepfield', label: 'Keep Field' }, { k: 'erasefield', label: 'Erase Field' }, { k: 'unofficial', label: 'Drop Stale Name' }, { k: 'rejectalias', label: 'Reject Alias' }, { k: 'takealias', label: 'Take Alias' }, { k: 'keepalias', label: 'Keep Alias' }, { k: 'dismissalias', label: 'Dismiss Alias' },
    { k: 'droptitle', label: 'Remove Alternate Title' }, { k: 'keeptitle', label: 'Keep Alternate Title' },
    { k: 'addtag', label: 'Add Tag' }, { k: 'createtag', label: 'Create Tag' }, { k: 'dismisstag', label: 'Dismiss Tag' }, { k: 'removetag', label: 'Remove Tag' }, { k: 'keeptag', label: 'Keep Tag' },
    { k: 'addperf', label: 'Add Performer' }, { k: 'linkperf', label: 'Link Performer' }, { k: 'createperf', label: 'Create Performer' }, { k: 'dismissperf', label: 'Dismiss Performer' }, { k: 'removeperf', label: 'Remove Performer' },
    { k: 'keepperf', label: 'Keep Performer' }];
  // A line's right column keeps this library's value and remembers the stash-box's; the left one changes this library.
  // A Shift-click range takes one action, by its button's words: Core's ranges join boxes of one class.
  // The lines written as reviews in "ᱜ╦╦🞮_StashBox_Reviewed"; with the URL and field ones, an entity's run of them in one
  // read and one write (`batchOne`).
  var REVIEW_KINDS = { validate: 1, dismiss: 1, unpin: 1, dropreview: 1, updatereview: 1, keepimage: 1, keepdesc: 1, keepalias: 1, dismissalias: 1, keepfield: 1,
    dismisstag: 1, keeptag: 1, dismissperf: 1, keepperf: 1, keeptitle: 1 };
  var ONE_WRITE = { droptitle: 1, addalt: 1, addaltstudio: 1, takefield: 1, yearfield: 1, addurl: 1, takeurl: 1, erase: 1, erasefield: 1, takedesc: 1, addtag: 1, createtag: 1, removetag: 1, addperf: 1, linkperf: 1, createperf: 1, removeperf: 1, createstudio: 1, recordtags: 1 };
  Object.keys(REVIEW_KINDS).forEach(function (k) { ONE_WRITE[k] = 1; });
  var KEEP_KINDS = { record: 1, update: 1, updatereview: 1, keepimage: 1, keepdesc: 1, validate: 1, dismiss: 1, keepalias: 1, dismissalias: 1, mark: 1, keepfield: 1,
    dismisstag: 1, keeptag: 1, dismissperf: 1, keepperf: 1, keeptitle: 1 };
  // Two changes that cannot both be done: ticking one unticks the other - on its line, but Keep Name against the
  // entity's Take Name and Take Disambiguation, as Keep Name stands on both lines.
  var RIVALS = { takeimage: ['keepimage', 'dropreview', 'updatereview'], keepimage: ['takeimage'], takedesc: ['keepdesc', 'dropreview', 'updatereview'], keepdesc: ['takedesc', 'takefield'],
    addurl: ['dismiss'], dismiss: ['addurl'], erase: ['validate'], validate: ['erase'],
    rejectalias: ['keepalias', 'mark'], keepalias: ['rejectalias', 'takealias', 'split', 'drop'], drop: ['keepalias'], takealias: ['keepalias'], split: ['keepalias'],
    takefield: ['keepfield', 'yearfield', 'keepdesc', 'dropreview', 'updatereview', 'addalt', 'addaltstudio'], addalt: ['takefield'],
    addaltstudio: ['takefield', 'createstudio'], createstudio: ['addaltstudio', 'keepfield'], dropreview: ['takefield', 'takedesc', 'takeimage', 'updatereview'], updatereview: ['takefield', 'takedesc', 'takeimage', 'dropreview', 'usename', 'usedisamb', 'dropdisamb'], keepfield: ['takefield', 'yearfield', 'createstudio', 'erasefield'], erasefield: ['keepfield'], yearfield: ['takefield', 'keepfield', 'yearfield'], mark: ['rejectalias'], addmissing: ['dismissalias'], dismissalias: ['addmissing'],
    record: ['usename', 'usedisamb', 'dropdisamb'], usename: ['record', 'updatereview'], usedisamb: ['record', 'updatereview'], dropdisamb: ['record', 'updatereview'],
    addtag: ['dismisstag'], createtag: ['dismisstag'], dismisstag: ['addtag', 'createtag'], removetag: ['keeptag'], keeptag: ['removetag'],
    addperf: ['dismissperf'], linkperf: ['createperf', 'dismissperf'], createperf: ['dismissperf', 'linkperf'], dismissperf: ['addperf', 'createperf', 'linkperf'], removeperf: ['keepperf'], keepperf: ['removeperf'],
    droptitle: ['keeptitle'], keeptitle: ['droptitle'] };
  // Looked for among the entity's own actions (`entry.recs`), never the whole list: the whole list, once per box,
  // held a page of 55,000 lines for half a minute. `pool`, when given, is a stamp the actions to count carry.
  // Link Performer and the same performer's Only here line are two lines about one performer (the user, 2026-12-10: "If selected,
  // It should deselect anything on 'Only Here' matching name", and the other way): rivals by the performer's id, for a tick set by
  // hand - never counted for Select All, which ticks neither Link Performer nor Remove Performer.
  var ONLY_PERF = { removeperf: 1, keepperf: 1 };
  function sameNameRival(m, o) {
    return !!m.refId && String(m.refId) === String(o.refId) && ((m.kind === 'linkperf' && !!ONLY_PERF[o.kind]) || (!!ONLY_PERF[m.kind] && o.kind === 'linkperf'));
  }
  function rivalsOf(m, pool) {
    var want = RIVALS[m.kind] || [];
    return m.entry.recs.filter(function (o) {
      if (o === m) return false;
      if (!pool && sameNameRival(m, o)) return true;
      return (!pool || o._pool === pool) && want.indexOf(o.kind) !== -1 &&
        (o.line === m.line || o.kind === 'record' || m.kind === 'record');
    });
  }
  // The All buttons by what they change, each rival beside its rival - every URL action side by side, not in the order
  // found (the user, 2026-10-18: all options graspable at once, so the wrong one is not pressed by mistake).
  var ACTION_GROUPS = [
    // A group of its own, so turning a list's Tags off never unticks it (the user, 2026-11-16: "move Record Official Entry out
    // of the Entity-Type group, so turning off Tags doesn't untick it"); first, as in `ACTIONS`.
    ['Official Entry', ['recordtags']],
    ['Name', ['usename', 'usedisamb', 'dropdisamb', 'record', 'update', 'unofficial', 'addalias']],
    ['Aliases', ['addmissing', 'dismissalias', 'takealias', 'keepalias', 'rejectalias', 'mark', 'unmark', 'split', 'drop']],
    ['Fields', ['takefield', 'addalt', 'droptitle', 'keeptitle', 'createstudio', 'addaltstudio', 'yearfield', 'keepfield', 'erasefield']],
    ['Description', ['takedesc', 'keepdesc']],
    ['Image', ['takeimage', 'keepimage']],
    ['URLs', ['addurl', 'dismiss', 'takeurl', 'validate', 'erase']],
    ['Tags', ['addtag', 'createtag', 'dismisstag', 'removetag', 'keeptag']],
    ['Performers', ['addperf', 'linkperf', 'createperf', 'dismissperf', 'removeperf', 'keepperf']],
    ['Reviews', ['unpin', 'dropreview', 'updatereview']],
  ];
  var MARKED = /\s*!+\s*$/;   // an alias marked as this library's own: "Name !"
  // A value's tidy form: no space at either end, a run of them one (the user, 2026-10-23: "multiple consecutive space").
  function spaceKey(s) { return trim(String(s == null ? '' : s).replace(/\s+/g, ' ')); }
  function looseKey(s) { return spaceKey(String(s).replace(MARKED, '')).toLowerCase(); }
  // An alias holding several, pasted as one from a stash-box's list: "Anna, Ann B ,Annie". Its parts,
  // any spacing around the commas, a repeat (by case or " !") once.
  // A part of nothing but marks - the "!" of "Alias, !" - is no alias (the user, 2026-10-23: "it should remove the '!'").
  function aliasParts(s) {
    var seen = {}, out = [];
    String(s).split(',').forEach(function (p) {
      p = trim(p);
      if (looseKey(p) && !hasOwn(seen, looseKey(p))) { seen[looseKey(p)] = true; out.push(p); }
    });
    return out;
  }
  function strayMark(s) { return String(s).split(',').some(function (p) { return trim(p) && !looseKey(p); }); }
  // A tag's marked copy (" !") of the stash-box's own comma alias reads as that alias: no split, Remove Alias.
  function commaKey(s) { return String(s).replace(/\s*!\s*$/, '').split(',').map(function (p) { return trim(p).toLowerCase(); }).join(','); }
  // An alias only here with a comma in it, two different parts or more, and that the stash-box does
  // not have with its comma ("Doe, Jane"): flagged `split`. The stash-box's own aliases among its parts
  // are no aliases missing here then - splitting it adds them.
  function splitAliases(out, f, there) {
    var box = (f.there(there) || []).map(str).filter(Boolean).concat([str(there.name)]);
    var boxComma = box.map(commaKey), boxLoose = box.map(looseKey), covered = {};
    out.forEach(function (d) {
      if (d.label !== 'Alias' || d.kind !== 'only' || d.here.indexOf(',') === -1) return;
      // Two parts or more - or one, a stray mark beside it: "Alias, !" is one alias written wrong.
      var parts = aliasParts(d.here);
      if (!parts.length || (parts.length < 2 && !strayMark(d.here)) || boxComma.indexOf(commaKey(d.here)) !== -1) return;
      d.split = { parts: parts, onBox: parts.filter(function (p) { return boxLoose.indexOf(looseKey(p)) !== -1; }) };
      parts.forEach(function (p) { covered[looseKey(p)] = true; });
    });
    for (var i = out.length - 1; i >= 0; i--) {
      if (out[i].label === 'Alias' && out[i].kind === 'missing' && covered[looseKey(out[i].there)]) out.splice(i, 1);
    }
  }
  var CFBE_ID = 'CustomFieldsBulkEditor', CFBE_NAME = 'ᝯㄝₓ Custom Fields Bulk Editor';
  var ENM_ID = 'EntityNameMaintainer';
  // Asked, never read around: Normalize Parent Tags' planner (`prepare`), Scene Variants' variant stash-id field (`stashIds`).
  var NPT_ID = 'NormalizeParentTags', NPT_NAME = 'ᝯㄝₓ Normalize Parent Tags', SVR_ID = 'SceneVariants', SVR_NAME = 'ᝯㄝₓ Scene Variants';
  var PTP_ID = 'PropagateTagsAndPerformers', PTP_NAME = 'ᝯㄝₓ Propagate Tags & Performers';
  // The assist's own reason (`inheritReason`), never offered in a Reason box's list: one per performer and studio would crowd out
  // the reasons typed there.
  var INHERIT_HEAD = 'Inherited from ', INHERIT_RE = /^Inherited from /;
  // The same for a tag a ᝯㄝₓ plugin works by (`ownedOf`).
  var OWNED_HEAD = 'Worked by ', OWNED_RE = /^Worked by ᝯㄝₓ /;
  var BATCH = 25;         // stash-box lookups per request, as GraphQL aliases
  var RETRIES = 3;         // a request refused as too many (429) is tried again this often
  var RETRY_MS = 30000;    // ... after this long, when the stash-box names no wait
  var MERGE_HOPS = 3;      // a merge into a merged entry is followed this far
  var DEFAULT_RPM = 240;   // Stash's own default for a stash-box's Max Requests Per Minute
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  // ── The fields, mapped as Stash's own scrape maps a stash-box entry ───────
  //
  // `pkg/stashbox/performer.go` `performerFragmentToScrapedPerformer`: so "different" here is what
  // Stash's tagger would change. Lists compare per item; `fold` compares ignoring case.
  function str(v) { return v == null ? '' : trim(String(v)); }
  // Go's `enumToStringPtr(e, true)`: `_` to a space, then each word capitalized.
  function titleCase(v) {
    return v ? String(v).replace(/_/g, ' ').toLowerCase().replace(/(^|\s)(\S)/g, function (m, s, c) { return s + c.toUpperCase(); }) : '';
  }
  // Only with all four parts known, as Stash writes it: `34D-24-36`.
  function measurements(m) {
    return m && m.band_size != null && m.cup_size != null && m.waist != null && m.hip != null
      ? m.band_size + m.cup_size + '-' + m.waist + '-' + m.hip : '';
  }
  function bodyMods(list) {
    return (list || []).map(function (b) { return b.description == null ? b.location : b.location + ', ' + b.description; }).join('; ');
  }
  // Aliases equal to the name, and repeats, dropped as Stash drops them (its #4437, #4596).
  function aliasesOf(list, name) {
    var seen = {}, lower = String(name || '').toLowerCase();
    return (list || []).filter(function (a) {
      var k = String(a).toLowerCase();
      if (k === lower || hasOwn(seen, k)) return false;
      seen[k] = true;
      return true;
    });
  }
  // The official-names field: `Box:"value", Other:"value"`, a `"` in a value doubled - read by Core,
  // whose tag-name settings read it too, and written back here in the order read (`officialText`).
  var officialOf = C.officialNames;
  // The stash-box an entry names: the box itself, never the name its endpoint has in Stash's settings,
  // so renaming an endpoint or changing its key never orphans an entry. A box not listed is its host.
  var PROVIDERS = { 'stashdb.org': 'StashDB', 'fansdb.cc': 'FansDB', 'pmvstash.org': 'PMVStash', 'javstash.org': 'JAVStash',
    'theporndb.net': 'ThePornDB' };
  // A lookup by ids through Core's `readByIds`: one gone since is only missing from the answer, never the whole lookup refused (the
  // user, 2026-11-09). `q` takes them as `$ids`.
  function readIds(q, ids) { return C.readByIds(ids, function (some) { return gqlRequest(q, { ids: some }); }); }
  function providerOf(box) {
    var host = String((box && box.endpoint) || '').replace(/^[a-z]+:\/\//i, '').replace(/[/:].*$/, '').toLowerCase().replace(/^www\./, '');
    return PROVIDERS[host] || host || String((box && box.name) || '');
  }
  // Each entry may carry the date it was recorded after it - `StashDB:"Jane Doe" 2026-10-16` - for revisiting
  // the decision; Core's reader passes over it, and a rewrite keeps every entry's own.
  function officialDatesOf(v) {
    var out = {}, re = /([^:,"]+?)\s*:\s*"(?:[^"]|"")*"(?:\s+(\d{4}-\d\d-\d\d))?/g, m, s = v == null ? '' : String(v);
    while ((m = re.exec(s))) if (m[2]) out[trim(m[1])] = m[2];
    return out;
  }
  // SBS's own two fields, written tidy where a value holds extra spaces: `{field: text}` for each that does, every entry,
  // date and reason kept (the user, 2026-10-23: "Are you also fixing the ending space in the saved CF?" - "ending and beginning").
  function cfTidy(cf) {
    var out = {};
    if (hasOwn(cf, REVIEWED)) {
      var list = reviewedOf(cf[REVIEWED]);
      if (list.some(function (r) { return r.url !== spaceKey(r.url) || (r.reason && r.reason !== spaceKey(r.reason)); })) out[REVIEWED] = reviewedText(list, reviewedRest(cf[REVIEWED]));
    }
    if (hasOwn(cf, FIELD)) {
      var map = officialOf(cf[FIELD]);
      if (Object.keys(map).some(function (k) { return map[k] !== spaceKey(map[k]); })) out[FIELD] = officialText(map, officialDatesOf(cf[FIELD]));
    }
    return out;
  }
  // This stash-box's entry taken off the official-names field: its custom_fields input, the undo of it, and the value it
  // held - or null when it has none.
  function officialPatch(cf, provider) {
    var map = officialOf(cf[FIELD]), dates = officialDatesOf(cf[FIELD]), was = map[provider], part = {}, old = {};
    if (was === undefined) return null;
    delete map[provider];
    delete dates[provider];
    if (Object.keys(map).length) part[FIELD] = officialText(map, dates);
    old[FIELD] = cf[FIELD];
    return { value: was, input: Object.keys(map).length ? { partial: part } : { remove: [FIELD] }, back: { partial: old } };
  }
  function officialText(map, dates) {
    return Object.keys(map).map(function (k) {
      return k + ':"' + spaceKey(map[k]).replace(/"/g, '""') + '"' + (dates && dates[k] ? ' ' + dates[k] : '');   // always tidy
    }).join(', ');
  }
  // A scene's record of a stash-box's tags or performers: one line per box, `StashDB 2026-11-04: "Blonde", "Outdoors"`, a `"`
  // in a name doubled; another box's line kept as read, and a line it cannot read kept after the entries.
  var LIST_LINE = /^\s*([^:"\n]+?)\s+(\d{4}-\d\d-\d\d)\s*:(.*)$/;
  function officialListsOf(v) {
    var map = {}, rest = [];
    String(v == null ? '' : v).split('\n').forEach(function (line) {
      var m = LIST_LINE.exec(line), names = [], r, re = /"((?:[^"]|"")*)"/g;
      if (!m) { if (trim(line)) rest.push(trim(line)); return; }
      while ((r = re.exec(m[3]))) names.push(r[1].replace(/""/g, '"'));
      map[trim(m[1])] = { date: m[2], names: names };
    });
    return { map: map, rest: rest.join('\n') };
  }
  function officialListsText(map, rest) {
    return Object.keys(map).map(function (b) {
      return b + ' ' + map[b].date + ': ' + map[b].names.map(function (n) { return '"' + spaceKey(n).replace(/"/g, '""') + '"'; }).join(', ');
    }).concat(rest ? [rest] : []).join('\n');
  }
  // The entry record by box - or `bad` when the field holds text that is no JSON object, which is never written over.
  function officialEntryOf(v) {
    if (v == null || v === '') return { map: {} };
    try {
      var o = JSON.parse(String(v));
      if (o && typeof o === 'object' && !Array.isArray(o)) return { map: o };
    } catch (e) { /* not a record: below */ }
    return { map: {}, bad: true };
  }
  // One box's record of a scene: its entry, or what 0.43's lists hold for it - its tags and performers alone.
  function sceneRecordOf(cf, prov) {
    var rec = officialEntryOf(cf[OFFICIAL_ENTRY]).map[prov];
    if (rec && typeof rec === 'object') return rec;
    var tg = officialListsOf(cf[OFFICIAL_TAGS]).map[prov], pf = officialListsOf(cf[OFFICIAL_PERFS]).map[prov];
    return tg || pf ? { recorded: (tg || pf).date, tags: tg ? tg.names : [], performers: pf ? pf.names : [] } : null;
  }
  // Every box's recorded tags and performers, `{tags: {box: {date, names}}, perfs: ...}`: the entry first, 0.43's lists for a box it lacks.
  function sceneListsOf(cf) {
    var out = { tags: {}, perfs: {} }, map = officialEntryOf(cf[OFFICIAL_ENTRY]).map;
    Object.keys(map).forEach(function (b) {
      var x = map[b] || {};
      if (Array.isArray(x.tags)) out.tags[b] = { date: x.recorded || '', names: x.tags };
      if (Array.isArray(x.performers)) out.perfs[b] = { date: x.recorded || '', names: x.performers };
    });
    [[OFFICIAL_TAGS, 'tags'], [OFFICIAL_PERFS, 'perfs']].forEach(function (f) {
      var o = officialListsOf(cf[f[0]]).map;
      Object.keys(o).forEach(function (b) { if (!map[b]) out[f[1]][b] = o[b]; });
    });
    return out;
  }
  // The duration a stash-box gives a scene, in seconds, read with the entry by its stash-id: its own, `{official}`, or null. Its
  // fingerprints' durations go to the Duration Diagnostic section alone (the user, 2026-11-05: "let's drop the bracket durations and only keep the
  // official one" - a fingerprint off a 3:59 cut of a 33:57 scene made a bracket misleading; `lengthFilter`).
  function durationsOf(r) {
    return typeof r.duration === 'number' && r.duration > 0 ? { official: r.duration } : null;
  }
  // A file matches the stash-box's duration under `DRIFT_OK` percent of drift, the green of the colors (the user, 2026-11-30, asked
  // whether the Duration line and the pages' ring keep 5 s: "Use the same treashold as the colors themselves (30%-10%)").
  function lengthMatches(n, d) { var p = d.official != null ? drift(n, d.official) : null; return p != null && p < DRIFT_OK; }
  function clock(s) {
    s = Math.round(s);
    var two = function (n) { return (n < 10 ? '0' : '') + n; }, h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return (h ? h + ':' + two(m) : String(m)) + ':' + two(s % 60);
  }
  function lengthText(d) { return d && d.official != null ? clock(d.official) : ''; }
  // A partial-duration scene's Duration line is listed for running close to the full scene, never for differing (the user,
  // 2026-12-01, of 'Different - Duration: "23:12" here, "23:12" on ...': "the text is not making sense"): its words by its color,
  // yellow then red, and the Fingerprint Median said - it may be the one matched.
  var CUT_LEAD = [null, 'Partial-duration, but close to the full scene\'s', 'Partial-duration, but runs as the full scene does'];
  function durationLead(d) { return d.cut != null && CUT_LEAD[d.cut] ? CUT_LEAD[d.cut] : 'Different'; }
  function durationPlain(d, boxName) {
    return durationLead(d) + ' - Duration: "' + d.here + '" here, ' + (d.medOnly ? 'no Duration field on ' + boxName : '"' + d.there + '" on ' + boxName) +
      (d.cut != null && d.median != null ? ', Fingerprint Median ' + clock(d.median) : '');
  }
  // The fingerprint durations' filter (the user, 2026-11-06: "option 2 with 4 (median by submissions, at least N) with keep within
  // (X seconds, Y% - default 5 sec and 1%) and at least N default 2"), from the Fingerprint Durations dialog's settings.
  var LENGTH_KEYS = ['a8LengthMinSubmissions', 'a9LengthWithinSeconds', 'b0LengthWithinPercent'], LENGTH_DFLT = [1, 20, 10];
  function lengthLimitsOf(raw) {
    var v = LENGTH_KEYS.map(function (k, i) {
      var x = raw ? raw[k] : null, n = x == null || String(x).trim() === '' ? NaN : Number(x);
      return isFinite(n) && n >= 0 ? n : LENGTH_DFLT[i];
    });
    var d = DRIFT_KEYS.map(function (k, i) {
      var x = raw ? raw[k] : null, n = x == null || String(x).trim() === '' ? NaN : Number(x);
      return isFinite(n) && n >= 0 ? n : DRIFT_DFLT[i];
    });
    // A red no higher than the green is no pair of colors: both their defaults.
    if (d[2] <= d[1]) { d[1] = DRIFT_DFLT[1]; d[2] = DRIFT_DFLT[2]; }
    return { min: Math.round(v[0]), secs: v[1], pct: v[2], factor: d[0], ok: d[1], bad: d[2] };
  }
  // The numbers the durations are judged by, settings since 2026-12-01 (the user: "What are all the magic numbers we currently use for
  // duration coloring? We should make them default modifiable settings"): how many times the submissions around the Duration field
  // the most-submitted cluster needs to win over it, and the drift a match and a mismatch start from. `DRIFT_OK` and `DRIFT_BAD` hold
  // the last two as last read (`useDrift`), their defaults until then.
  var DRIFT_KEYS = ['b4LengthMostSubmissionsFactor', 'b5DriftMatchPercent', 'b6DriftMismatchPercent'], DRIFT_DFLT = [3, 10, 30];
  function useDrift(L) { DRIFT_OK = L.ok; DRIFT_BAD = L.bad; return L; }
  // All six, in the order the Duration Diagnostic section's boxes hold them.
  var LIMIT_KEYS = LENGTH_KEYS.concat(DRIFT_KEYS), LIMIT_DFLT = LENGTH_DFLT.concat(DRIFT_DFLT);
  function limitValues(L) { return [L.min, L.secs, L.pct, L.factor, L.ok, L.bad].map(String); }
  function limitsText(L) {
    return 'at least ' + plural(L.min, 'submission') + ', within ' + L.secs + ' s or ' + L.pct + '% of the median; the most submissions win from ' + L.factor +
      ' times; a match under ' + L.ok + '% of drift, a mismatch from ' + L.bad + '%';
  }
  // A scene's fingerprints filtered: those with fewer than `min` submissions dropped ('few'), the rest's median weighted by their
  // submissions, those further from it than the larger of `secs` and `pct`% dropped ('off'); `min`/`max` of the kept, or null.
  // Read only: the Duration Diagnostic section shows it, nothing is recorded from it (the user: "Nothing recorded until you OK the log").
  // `anchor`, the box's own duration where it states one (the user, 2026-11-30, of two scenes whose most-submitted cluster was another
  // cut than their file and the box's duration: "A: the one around the Duration field, when a counted fingerprint agrees with it: yes
  // ... C: The most submissions, when no Duration field"): the counted fingerprints within the tolerance of it are the cluster, and
  // the median is theirs; none there, or no anchor, the median of all the counted, as before. `anchored`: the anchor decided against
  // the most submissions - the plain median is outside what was kept.
  function lengthFilter(fps, L, anchor) {
    var all = (fps || []).filter(function (f) { return f && typeof f.duration === 'number' && f.duration > 0; })
      .map(function (f) { return { d: f.duration, n: Math.max(0, Number(f.submissions) || 0), why: '' }; });
    var enough = all.filter(function (f) { return f.n >= L.min; }).sort(function (a, b) { return a.d - b.d; });
    var medianOf = function (list) {
      var total = list.reduce(function (s, f) { return s + f.n; }, 0), acc = 0;
      for (var i = 0; i < list.length; i++) { acc += list[i].n; if (acc * 2 >= total) return list[i].d; }
      return null;
    };
    var tol = function (c) { return Math.max(L.secs, c * L.pct / 100); };
    var plain = medianOf(enough), near = anchor > 0 ? enough.filter(function (f) { return Math.abs(f.d - anchor) <= tol(anchor); }) : [];
    // Unless the most-submitted cluster holds `L.factor` times its submissions or more (the user, 2026-12-01, of 15 fingerprints and
    // 103 submissions dropped for 15 and 31 at the Duration field: "Maybe this rule should be dropped beyond a certain treashold
    // factor (like twice as many submissions)"). 3 by default, not 2: at 2 the scene the rule was made for - 42 submissions against
    // 16 at its Duration field, 2.6 times - would go back to the cut it is not. A limits object with no factor never outvotes.
    var sum = function (list) { return list.reduce(function (s, f) { return s + f.n; }, 0); };
    var rival = plain == null ? [] : enough.filter(function (f) { return Math.abs(f.d - plain) <= tol(plain); });
    var outvoted = near.length > 0 && near.indexOf(rival[0]) === -1 && sum(rival) >= L.factor * sum(near);
    if (outvoted) near = [];
    var median = near.length ? medianOf(near) : plain, slack = median == null ? 0 : tol(median);
    all.forEach(function (f) { f.why = f.n < L.min ? 'few' : Math.abs(f.d - median) > slack ? 'off' : ''; });
    var kept = all.filter(function (f) { return !f.why; }).map(function (f) { return f.d; });
    return { all: all, median: median, slack: slack, min: kept.length ? Math.min.apply(null, kept) : null, max: kept.length ? Math.max.apply(null, kept) : null,
      anchored: near.length > 0 && Math.abs(median - plain) > slack, outvoted: outvoted };
  }
  // A scene's fingerprint durations in groups - a duration kept, a duration dropped and why - most submissions first.
  function lengthParts(f) {
    var groups = [], by = {};
    f.all.forEach(function (g) {
      var k = g.d + g.why;
      if (!by[k]) groups.push(by[k] = { d: g.d, why: g.why, fps: 0, subs: 0 });
      by[k].fps++; by[k].subs += g.n;
    });
    groups.sort(function (a, b) { return b.subs - a.subs || a.d - b.d; });
    return { kept: groups.filter(function (g) { return !g.why; }), dropped: groups.filter(function (g) { return g.why; }) };
  }
  // What follows such a duration: how many fingerprints and submissions hold it and, dropped, why.
  function lengthPartTail(g, f, L) {
    return ' (' + plural(g.fps, 'fingerprint') + ', ' + plural(g.subs, 'submission') +
      (g.why === 'few' ? ', each under ' + L.min : g.why === 'off' ? ', ' + clock(Math.abs(g.d - f.median)) + ' off' : '') + ')';
  }
  // The Duration Diagnostic section's groups, in the order shown (the user, 2026-11-30: "separate each category with collapse/expand buttons for
  // each result type"); eleven since 2026-12-01, the matching ones first, the main file's mismatch split by its color, the partial-duration scenes last.
  // Drift between two durations, in percent of the shorter (the user, 2026-11-30: "5s vs 10s gives 100% wichever duration is compared").
  // Two durations match under `DRIFT_OK`, here as on the Duration line and the ring (the user, 2026-12-01, of this section's own 4%:
  // "Move it to 10% like the line and the ring"); the main file's drift is green under it, yellow from it, red from `DRIFT_BAD`
  // ("Above or equal 30% Red ... Between 30% and 10% included Yellow ... Bellow 10% Green").
  var DRIFT_OK = DRIFT_DFLT[1], DRIFT_BAD = DRIFT_DFLT[2];
  function drift(a, b) { return a > 0 && b > 0 ? Math.abs(a - b) / Math.min(a, b) * 100 : null; }
  function driftLevel(p) { return p == null ? -1 : p >= DRIFT_BAD ? 2 : p >= DRIFT_OK ? 1 : 0; }
  // A partial-duration scene's main file, the other way around (the user, 2026-11-30: "if it differs from both median or field (by
  // more than 30%), it a positive sign. Could be displayed green. if it agrees with one of them by less than 30%, it's a warning
  // case (yellow). If it agrees with both by less than 10%, that's a red case"): `known` its drifts from each duration known. Red
  // from one matched (the user, 2026-12-01, of a main file 0.0% off the Duration field and 232.5% off the median, shown yellow:
  // "Should be red, since it matches closely the field").
  function cutLevel(known) {
    if (!known.length) return -1;
    return known.some(function (p) { return p < DRIFT_OK; }) ? 2 : known.every(function (p) { return p >= DRIFT_BAD; }) ? 0 : 1;
  }
  function cutTip() {
    return 'On a partial-duration scene the colors turn around: a cut should run shorter.\n((green)) ' + DRIFT_BAD + '% or more off every duration known, ' +
      '((red)) under ' + DRIFT_OK + '% off one of them - it runs as the full scene does - ((yellow)) between.';
  }
  // The verdict on a main file against the durations a stash-box gives (the user, 2026-11-30: "Make sure the Main File Duration has a
  // tooltip indicating the verdict about it coherence with the stored stashDB duration data"): `known` its drifts, `what` the
  // durations they are from, in words. `{ level, text }`, level -1 with none known.
  function lengthVerdict(known, cut, what) {
    var lv = cut ? cutLevel(known) : driftLevel(known.length ? Math.min.apply(null, known) : null), all = known.length > 1;
    if (lv < 0) return { level: -1, text: 'No verdict: no duration to compare the main file with' };
    return { level: lv, text: cut
      ? ['As a cut should run: ' + DRIFT_BAD + '% or more off ' + what, 'A warning for a cut: within ' + DRIFT_BAD + '% of ' + (all ? 'one of ' : '') + what,
        'Runs as the full scene does: within ' + DRIFT_OK + '% of ' + (all ? 'one of ' : '') + what + ' - is it a partial-duration scene?'][lv]
      : ['Coherent: within ' + DRIFT_OK + '% of ' + (all ? 'one of ' : '') + what, 'Doubtful: ' + DRIFT_OK + '% to under ' + DRIFT_BAD + '% off ' + what,
        'Most likely another cut: ' + DRIFT_BAD + '% or more off ' + what][lv] };
  }
  // A duration kept by a review (**Keep Duration**): the review of `box`'s Duration field as it is now, among a scene's `pins`, or
  // null - and its line in a tooltip (the user, 2026-12-01: "If a duration is kept, the tooltip should say so with reason if present").
  // Of an entry stating no Duration field, the review of its Fingerprint Median (`medianPin`): that one moves with each fingerprint
  // submitted, so it holds while the median is under `DRIFT_OK` off the one kept (`medianHeld`), never by its text.
  function medianPin(median) { return 'median ' + clock(median); }
  function medianHeld(url, median) {
    var m = /^median (?:(\d+):)?(\d+):(\d\d)$/.exec(spaceKey(url)), p = m ? drift((Number(m[1]) || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]), median) : null;
    return p != null && p < DRIFT_OK;
  }
  function keptDuration(pins, box, official, median) {
    return (pins || []).filter(function (p) { return p.box === box && p.sign === 'f:duration' && (official > 0 ? spaceKey(p.url) === clock(official) : medianHeld(p.url, median)); })[0] || null;
  }
  // For ᝯㄝₓ Scene Variants' duration buttons: the Keep Duration review holding a scene's duration against an entry it has recorded, or
  // null - read from the scene's own custom fields, nothing asked.
  function keptDurationOf(scene) {
    var cf = (scene && scene.custom_fields) || {}, map = officialEntryOf(cf[OFFICIAL_ENTRY]).map, pins = reviewsOf(cf, scene), hit = null;
    Object.keys(map).some(function (b) {
      var d = map[b] && typeof map[b] === 'object' ? map[b].duration : null;
      return !!(d && typeof d === 'object' && (hit = keptDuration(pins, b, d.official, d.median)));
    });
    return hit;
  }
  function keptDurationTip(p) { return '**KEPT**' + (p.date ? ' on ' + p.date : '') + (p.reason && !isMark(p.reason) ? ': "' + C.tipEsc(p.reason) + '"' : '') + ' - by **Keep Duration**, so the compare lists no Duration line.'; }
  // Another file of the scene matching where the main file does not: said, and no more.
  function otherFileTip(n) { return '((yellow))Another file of the scene runs ' + clock(n) + ', which matches - the main file alone is judged.'; }
  // A scene read's verdict (`lengthRow`'s `w`), a tooltip: the verdict, each of the main file's drifts, the colors.
  function lengthTip(w) {
    var known = [w.fileBoxPct, w.fileMedPct].filter(function (p) { return p != null; });
    var what = w.fileBoxPct != null && w.fileMedPct != null ? 'the Duration field and the Fingerprint Median' : w.fileBoxPct != null ? 'the Duration field' : 'the Fingerprint Median';
    return '# ' + lengthVerdict(known, w.cut, what).text + (w.file != null ? '\nMain file :: ' + clock(w.file) : '') + (w.other != null ? '\n' + otherFileTip(w.other) : '') + (w.kept ? '\n' + keptDurationTip(w.kept) : '') +
      lengthOffs(w).filter(function (o) { return o.level >= 0; }).map(function (o) { return '\n' + C.tipEsc(o.text); }).join('') + '\n---\n' + (w.cut ? cutTip() : driftTip());
  }
  function driftTip() {
    return '((green)) under ' + DRIFT_OK + '%, ((yellow)) from ' + DRIFT_OK + '% to under ' + DRIFT_BAD + '%, ((red)) ' + DRIFT_BAD + '% or more.\n' +
      'Drift is the difference between two durations, in percent of the shorter: 5 s against 10 s is 100% whichever is compared.';
  }
  // Their words are the user's (2026-12-01: "Rename, reorder and color green", "keep color white", "Split in 3 and reorder"), two
  // misspellings mended. `tone`: the color of the heading and of its scenes' first lines (`sbs-len-d<tone>`), null for none; `short`:
  // the group in the summary. The Duration field is the duration the stash-box's entry states.
  var LENGTH_GROUPS = [
    { k: 'rest', tone: 0, short: 'all matching', label: 'All Matching Durations - Perfectly Reliable reading',
      tip: function () { return 'The main file, the Duration field - the duration the stash-box\'s entry states - and every fingerprint with enough submissions agree, under ' +
        DRIFT_OK + '% of drift.\nFurthest off the median first.'; } },
    { k: 'narrowed', tone: 0, short: 'matching after filtering', label: 'Matching Durations - Reliable reading after filtering odd fingerprints, possible cut scenes',
      tip: function () { return 'As the group before it, once the filter dropped a fingerprint shorter or longer than every one it kept.\nFurthest off the median first.'; } },
    { k: 'box', tone: 0, short: 'with the Duration field mismatching its fingerprints', label: 'Matching Durations - Duration field mismatches filtered fingerprints',
      tip: function () { return 'The main file matches the Duration field, which is outside the range the counted fingerprints give by ' + DRIFT_OK +
        '% of drift or more.\nFurthest off the median first.'; } },
    { k: 'nofp', tone: 0, short: 'with no fingerprint duration', label: 'Matching Duration - No fingerprint duration yet submitted - Submit yours',
      tip: function () { return 'The main file matches the Duration field; the stash-box has no fingerprint for the scene, or none with enough submissions.\n' +
        'This plugin never submits one; that is done in Stash\'s own Tagger.'; } },
    { k: 'none', tone: null, short: 'unverified', label: 'Unverified - No Durations on StashDB to compare with - Submit Fingerprint only if full-duration scene',
      tip: function () { return 'The stash-box\'s entry states no duration and has no fingerprint, or none with enough submissions: nothing to compare with.\n' +
        'This plugin never submits one; that is done in Stash\'s own Tagger.'; } },
    { k: 'fp', tone: 0, short: 'matching the fingerprints only', label: 'Partially Matching Durations - Fingerprints Only (after possible filtering) - Check StashDB Duration field mismatch',
      tip: function () { return 'The main file does not match the Duration field, and the main file is under ' + DRIFT_OK + '% off the Fingerprint Median.\n' +
        'Furthest off first, by the main file\'s drift from the Duration field.'; } },
    { k: 'vague', tone: 1, short: 'vaguely matching', label: 'Vaguely Matching Durations - Check all potential Duration mismatches',
      tip: function () { return 'The main file does not match the Duration field - where the entry states none, the range its counted fingerprints give - and the main file is ' +
        DRIFT_OK + '% to under ' + DRIFT_BAD + '% off the nearer of the Duration field and the Fingerprint Median.\nFurthest off first, by the main file\'s drift from the Duration field.'; } },
    { k: 'far', tone: 2, short: 'mismatching', label: 'Mismatching Durations - Duration field mismatches Main File - Check all potential Duration mismatches and duration variant type',
      tip: function () { return 'The main file does not match the Duration field - where the entry states none, the range its counted fingerprints give - and the main file is ' +
        DRIFT_BAD + '% or more off both it and the Fingerprint Median: most likely another cut.\nFurthest off first, by the main file\'s drift from the Duration field.'; } },
    // A partial-duration scene, in a group of its own by its turned-around color (the user, 2026-12-01: "Give them a group of their
    // own. Last, named 'Partial Durations'. Maybe split in 3 with different colors"); one with nothing to compare is placed as any other.
    { k: 'cut0', tone: 0, short: 'partial-duration running as a cut should', label: 'Partial-Durations - As a cut should run - Far off every StashDB duration',
      tip: function () { return 'A partial-duration scene whose main file is ' + DRIFT_BAD + '% or more off every duration known - the Duration field and the Fingerprint Median.\nFurthest off the median first.'; } },
    { k: 'cut1', tone: 1, short: 'partial-duration to check', label: 'Partial-Durations - Close to a StashDB duration - Check duration variant type',
      tip: function () { return 'A partial-duration scene whose main file is under ' + DRIFT_BAD + '% off the Duration field or the Fingerprint Median, and under ' + DRIFT_OK + '% off neither.\nFurthest off the median first.'; } },
    { k: 'cut2', tone: 2, short: 'partial-duration running as the full scene does', label: 'Partial-Durations - Runs as the full-duration scene does - Check duration variant type',
      tip: function () { return 'A partial-duration scene whose main file is under ' + DRIFT_OK + '% off the Duration field or the Fingerprint Median: is it a partial-duration scene?\nFurthest off the median first.'; } },
  ];
  var LENGTH_PAGE = 200;   // the blocks an opened group draws at a time
  function percentText(p) { return p.toFixed(1) + '%'; }
  // One scene read - `e` here, `r` its entry there - filtered by `L`: its group, the first that applies, and its drifts, each where
  // both durations are known: its main file from the box's duration, its main file from the median, the box's duration from the
  // median. `off`: no file of it matches, which puts it in one of the last three groups, by `level`. `pct` is the one its group
  // is sorted by: the first where `off` (the second where the box states none), the third in the others. `level`: the color of the smaller of the main file's two drifts (`driftLevel`), -1 with neither known.
  // The main file is the one the compare's Duration line shows. A partial-duration scene's (`e.promo`) is shown and never compared:
  // a cut runs shorter than its entry by design (the user, 2026-11-30: "Promo should not have their main file duration compared in
  // SBS. Mismatch is expected. Only compare Full duration or unflagged (neither promo nor full)").
  // Linked by Scene Variants' field alone, as a cut is - but one wearing the full-duration tag (`fullTag`, `markPromos`) is a
  // full-duration scene that lost its stash-id, and is compared as one (the user, 2026-12-01: "Why is this scene showing up as
  // Partial Duration? It is tag with Whole only.").
  var MISSING_SID_NOTE = 'no stash-id on this scene - its entry\'s id is only in ' + SVR_NAME + '\' field, though it wears the full-duration tag: compared as a full-duration scene';
  function cutByField(e) { return !!(e.partialSids || []).length && !e.fullTag; }
  function lengthRow(e, r, L, asCut) {
    var box = r.duration > 0 ? r.duration : null, f = lengthFilter(r.fingerprints, L, box), cut = !!e.promo || !!asCut || cutByField(e), lens = fileLengths(e), file = lens.length ? lens[0] : null;
    var raw = f.all.map(function (g) { return g.d; });
    var near = function (n) { return box != null ? drift(n, box) < DRIFT_OK : (n >= f.min && n <= f.max) || drift(n, f.min) < DRIFT_OK || drift(n, f.max) < DRIFT_OK; };
    // The main file alone decides (the user, 2026-12-01: "Should not lookup anything but main file. If multiple files, then it can
    // warn than another file seem to match partial or full duration, but that's it"): `other`, another file that matches where it does not.
    var can = lens.length > 0 && (box != null || f.min != null), fileOff = !cut && can && !near(file);
    var other = can && !near(file) ? lens.slice(1).filter(near)[0] : null;
    var boxOff = box != null && f.min != null && ((box < f.min && drift(box, f.min) >= DRIFT_OK) || (box > f.max && drift(box, f.max) >= DRIFT_OK));
    var narrowed = f.min != null && (Math.min.apply(null, raw) !== f.min || Math.max.apply(null, raw) !== f.max);
    var fileBoxPct = drift(file, box), fileMedPct = drift(file, f.median), boxPct = drift(box, f.median);
    var known = [fileBoxPct, fileMedPct].filter(function (p) { return p != null; }), level = lengthVerdict(known, cut, '').level;
    var k = cut && level >= 0 ? 'cut' + level : fileOff ? ['fp', 'vague', 'far'][level] || 'far' : boxOff ? 'box' : narrowed ? 'narrowed' : f.min != null ? 'rest' : box != null ? 'nofp' : 'none';
    return { e: e, r: r, f: f, k: k, off: fileOff, cut: cut, file: file, other: other == null ? null : other, box: box, boxOff: boxOff, fileBoxPct: fileBoxPct, fileMedPct: fileMedPct, boxPct: boxPct,
      pct: fileOff ? (fileBoxPct != null ? fileBoxPct : fileMedPct) : boxPct, level: level };
  }
  // Every scene read (`items`: { t, e, sid, r }) in its group, each group furthest off first, then as read.
  // `hideKept` (Show Kept unticked): a scene whose duration a review keeps is left out, counted in `hidden` - here, where `kept` is
  // known, never on the items (the user, 2026-12-01: "Show Kept does not seem to do anything different").
  function lengthGroups(items, L, hideKept) {
    var out = { read: 0, hidden: 0, fps: 0, by: {} };
    LENGTH_GROUPS.forEach(function (g) { out.by[g.k] = []; });
    items.forEach(function (x, i) {
      var w = lengthRow(x.e, x.r, L, x.cut);
      w.kept = x.kept || keptDuration(x.pins, x.box, w.box, w.f.median);
      if (hideKept && w.kept) { out.hidden++; return; }
      out.read++;
      w.t = x.t; w.sid = x.sid; w.i = i;
      if (w.f.all.length) out.fps++;
      out.by[w.k].push(w);
    });
    var far = function (w) { return w.pct == null ? -1 : w.pct; };
    LENGTH_GROUPS.forEach(function (g) { out.by[g.k].sort(function (a, b) { return far(b) - far(a) || a.i - b.i; }); });
    return out;
  }
  // A scene's drifts, in words - each of the three that is known (the user, 2026-11-30: "show both main file duration % off Stash
  // Duration and off median ... when available", then "Renamed 'X% Drift between Main file and Duration field'" and "... and
  // Fingerprint Median'"); `key` the one its group is sorted by, `level` the color of a main file's (`driftLevel`), -1 for the third.
  function lengthOffs(w) {
    var key = !w.off ? 'bm' : w.fileBoxPct != null ? 'fb' : 'fm';
    return [['fb', w.fileBoxPct, 'Main file and Duration field', true], ['fm', w.fileMedPct, 'Main file and Fingerprint Median', true], ['bm', w.boxPct, 'Duration field and Fingerprint Median', false]]
      .filter(function (x) { return x[1] != null; })
      .map(function (x) { return { text: percentText(x[1]) + ' Drift between ' + x[2], key: x[0] === key, level: !x[3] ? -1 : w.cut ? cutLevel([x[1]]) : driftLevel(x[1]) }; });
  }
  // The section's summary, and a scene's line in a copied log.
  function lengthsSummary(G, L, boxName) {
    var n = function (k) { return G.by[k].length; };
    return 'Duration Diagnostic, read only - nothing recorded: of ' + plural(G.read, 'scene') + ' read on ' + boxName + ', ' +
      LENGTH_GROUPS.map(function (g) { return n(g.k) + ' ' + g.short; }).join(', ') + '. Two durations match under ' + DRIFT_OK + '% of drift. Counted: a fingerprint with ' +
      plural(L.min, 'submission') + ' or more, within ' + L.secs + ' s or ' + L.pct + '% of the median - of those agreeing with the Duration field where any does, otherwise of all by submissions. ' +
      'Each scene is in the Duration Diagnostic section, after the list.';
  }
  var CUT_TAIL = ' (partial-duration, not compared)';
  function lengthRowText(w, L, boxName) {
    var f = w.f, P = lengthParts(f), offs = lengthOffs(w).map(function (o) { return o.text; }).join(', ');
    var say = function (gs) { return gs.map(function (g) { return clock(g.d) + lengthPartTail(g, f, L); }).join(', '); };
    return typed(w.t, w.e) + ' [' + w.e.id + ']: main file ' + (w.file != null ? clock(w.file) + (w.cut ? CUT_TAIL : '') : 'none') + ', Duration field ' + (w.box != null ? clock(w.box) : 'none') +
      (f.min != null ? ', range ' + clock(f.min) + (f.max !== f.min ? '-' + clock(f.max) : '') + ', median ' + clock(f.median) + ' within ' + Math.round(f.slack) + ' s' +
        (f.anchored ? ' (around the Duration field, not the most submissions)' : f.outvoted ? ' (the most submissions, ' + L.factor + ' times or more those around the Duration field)' : '') : '') +
      (offs ? '; ' + offs : '') + (f.min != null ? '; kept ' + say(P.kept) : '; no fingerprint counted') + (P.dropped.length ? '; dropped ' + say(P.dropped) : '') + '.';
  }
  // Scenes holding one stash-id, side by side: each fact that differs, a column a scene, then what they share (the user,
  // 2026-11-07: "Show all the differences (duration, resolution, filesize, delta tag / performers, cover, ...)"). Shown only.
  function bytesText(n) {   // as Stash writes a file's size (`ui/v2.5/src/utils/text.ts`, `fileSize`): base 2, a decimal from GiB up
    var u = 0, units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
    while (n >= 1024 && u < units.length - 1) { n /= 1024; u++; }
    return (u >= 3 ? n.toFixed(1) : String(Math.round(n))) + ' ' + units[u];
  }
  var TWIN_ROWS = [
    { label: 'File', file: function (f) { return str(f.basename); } },
    { label: 'Duration', file: function (f) { return f.duration > 0 ? clock(f.duration) : ''; } },
    { label: 'Resolution', file: function (f) { return f.width && f.height ? f.width + 'x' + f.height : ''; } },
    { label: 'File size', file: function (f) { return f.size > 0 ? bytesText(f.size) : ''; } },
    { label: 'Video codec', file: function (f) { return str(f.video_codec); } },
    { label: 'Frame rate', file: function (f) { return f.frame_rate > 0 ? Math.round(f.frame_rate * 100) / 100 + ' fps' : ''; } },
    { label: 'Bit rate', file: function (f) { return f.bit_rate > 0 ? (f.bit_rate / 1e6).toFixed(1) + ' Mb/s' : ''; } },
    { label: 'Files', of: function (e) { return String((e.files || []).length); } },
    { label: 'Title', of: function (e) { return str(e.title); } },
    { label: 'Code', of: function (e) { return str(e.code); } },
    { label: 'Date', of: function (e) { return str(e.date); } },
    { label: 'Production Date', prod: true, of: function (e) { return str(e.production_date); } },
    { label: 'Studio', of: function (e) { return e.studio ? str(e.studio.name) : ''; } },
    { label: 'Director', of: function (e) { return str(e.director); } },
    { label: 'Details', of: function (e) { return str(e.details); }, text: true },
    { label: 'URLs', list: function (e) { return e.urls || []; } },
    { label: 'Tags', list: function (e) { return (e.tags || []).map(function (x) { return x.name; }); } },
    { label: 'Performers', list: function (e) { return (e.performers || []).map(function (x) { return x.name; }); } },
    { label: 'Groups', list: function (e) { return (e.groups || []).map(function (x) { return x.group ? x.group.name : ''; }); } },
    { label: 'Rating', of: function (e) { return e.rating100 == null ? '' : e.rating100 + '/100'; } },
    { label: 'Organized', of: function (e) { return e.organized ? 'yes' : 'no'; } },
    { label: 'Play count', of: function (e) { return String(e.play_count || 0); } },
    { label: 'O count', of: function (e) { return String(e.o_counter || 0); } },
  ];
  // Its rows as data: [{ label, cells: [here, twin...] }] for each that differs, a cell text or parts; and the labels that agree.
  function twinRows(e, twins, covers) {
    var all = [e].concat(twins.map(function (o) { return o.e; })), rows = [], same = [];
    var names = function (x, R) { return R.list(x).map(str).filter(Boolean); };
    TWIN_ROWS.forEach(function (R) {
      if (R.prod && !_prodHere) return;   // a field this Stash has none of is no fact two scenes agree on
      if (R.list) {
        var sets = all.map(function (x) { return names(x, R); }), mine = sets[0];
        var lacks = function (a, b) { return a.filter(function (v) { return b.indexOf(v) === -1; }).sort(); };
        var hereOnly = mine.filter(function (v) { return sets.slice(1).some(function (b) { return b.indexOf(v) === -1; }); }).sort();
        var cells = [hereOnly.length ? 'only here: ' + hereOnly.join(', ') : '-'].concat(sets.slice(1).map(function (b) {
          var x = lacks(b, mine); return x.length ? 'only there: ' + x.join(', ') : '-';
        }));
        if (hereOnly.length || cells.slice(1).some(function (c) { return c !== '-'; })) rows.push({ label: R.label, cells: cells }); else same.push(R.label);
        return;
      }
      var vals = all.map(function (x) { return R.file ? R.file((x.files || [])[0] || {}) : R.of(x); });
      if (vals.every(function (v) { return v === vals[0]; })) { same.push(R.label); return; }
      var ops = R.text && all.length === 2 ? valueDiffOps(vals[0], vals[1]) : null;
      rows.push({ label: R.label, cells: ops ? [sideParts(ops, -1), sideParts(ops, 1)] : vals.map(function (v) { return v || '-'; }) });
    });
    var coverOf = function (c, x) { return !hasImageHere(x) ? 'none' : !c ? 'not compared' : c.verdict === 'same' ? 'same' : c.verdict === 'different' ?
      'unlike' + (c.dist != null ? ' (' + c.dist + ' of 64 differ, over ' + IMAGE_BITS + ')' : '') : 'not compared'; };
    var cov = twins.map(function (o, i) { return coverOf(covers[i], o.e); });
    if (hasImageHere(e) && cov.every(function (c) { return c === 'same'; })) same.push('Cover');
    else rows.push({ label: 'Cover', cover: true, cells: [hasImageHere(e) ? '' : 'none'].concat(cov) });
    return { rows: rows, same: same };
  }
  function twinTable(t, e, twins, covers) {
    var data = twinRows(e, twins, covers), wrap = el('div', 'sbs-twins'), table = wrap.appendChild(el('table'));
    var head = table.appendChild(el('tr'));
    head.appendChild(el('th'));
    head.appendChild(el('th', null, 'here [' + e.id + ']'));
    twins.forEach(function (o) {
      var th = head.appendChild(el('th'));
      th.appendChild(document.createTextNode('"'));
      th.appendChild(entLink(t, o.e, o.e.name));
      th.appendChild(document.createTextNode('"' + idTag(o.e.id, o.e.name)));
    });
    var all = [e].concat(twins.map(function (o) { return o.e; }));
    data.rows.forEach(function (r) {
      var tr = table.appendChild(el('tr'));
      tr.appendChild(el('th', 'sbs-twinlabel', r.label));
      r.cells.forEach(function (c, i) {
        var td = tr.appendChild(el('td'));
        if (r.cover && hasImageHere(all[i])) {
          var im = td.appendChild(el('img', 'sbs-pic'));
          im.src = all[i].image_path;
          im.alt = 'The cover of "' + all[i].name + '"';
          im.title = im.alt + '.';
          im.loading = 'lazy';
        }
        if (typeof c === 'string') { if (c) td.appendChild(el('div', null, c)); }
        else c.forEach(function (p) { td.appendChild(el('span', p[1], p[0])); });
      });
    });
    if (data.same.length) wrap.appendChild(el('div', 'sbs-twinsame', 'Same: ' + data.same.join(', ')));
    return wrap;
  }
  function fileLengths(e) { return (e.files || []).map(function (x) { return x && x.duration; }).filter(function (n) { return typeof n === 'number' && n > 0; }); }
  // Stash's scene list in Tagger view, filtered to one stash-id on one box: where Stash's own merge is done (the user,
  // 2026-11-04: "offer to do a scene tagger merge with that stashbox"). Written as Stash's list writes its address
  // (`ui/v2.5/src/models/list-filter/filter.ts`, `getEncodedParams`): the criterion's JSON with its braces as brackets - none
  // inside its strings, a URL and a UUID - then the reserved characters encoded; `disp=3` is `DisplayMode.Tagger`.
  function taggerUrl(box, sid) {
    var c = JSON.stringify({ type: 'stash_id_endpoint', modifier: 'EQUALS', value: { endpoint: box.endpoint, stashID: sid } })
      .replace(/[{}]/g, function (b) { return b === '{' ? '(' : ')'; });
    return '/scenes?c=' + encodeURI(c).replace(/[?#&;=+]/g, function (x) { return encodeURIComponent(x); }) + '&disp=3';
  }
  // The Tagger opens on the stash-box its saved settings name (`ui.taggerConfig.selectedEndpoint`, written by the Tagger
  // when its source is changed: `Tagger/context.tsx`), never one in its address - so that one value is set to this box
  // first, as picking it there would. Stash sets a dotted key alone (`utils.NestedMap.Set`).
  // shortcut: no saved settings yet (the Tagger never opened) leaves its first box, since a part-written taggerConfig
  // would lose Stash's defaults; seed them if that is ever seen.
  function pointTagger(box) {
    return gqlRequest('query SBSTaggerBox { configuration { ui } }').then(function (d) {
      var t = d && d.configuration && d.configuration.ui && d.configuration.ui.taggerConfig;
      if (!t || t.selectedEndpoint === box.endpoint) return;
      return gqlRequest('mutation SBSTaggerBox($v: Any) { configureUISetting(key: "taggerConfig.selectedEndpoint", value: $v) }', { v: box.endpoint });
    });
  }
  function sidsOn(e, box) {
    return (e.stash_ids || []).filter(function (x) { return x.endpoint === box.endpoint; }).map(function (x) { return String(x.stash_id).toLowerCase(); });
  }
  // Every tag above one, by its parents, each once: a loop in the tree ends where it closes.
  function ancestorsOf(id, parentsOf) {
    var out = [], seen = {}, next = (parentsOf[id] || []).slice();
    seen[id] = true;
    while (next.length) {
      var p = next.shift();
      if (seen[p]) continue;
      seen[p] = true;
      out.push(p);
      (parentsOf[p] || []).forEach(function (q) { next.push(q); });
    }
    return out;
  }
  // This library's tags and performers by id and by their links to `box`, a tag also by its name, aliases and recorded
  // official name (any case, as Stash's tagger matches a scraped tag; an alias marked " !" as its plain form - the user,
  // 2026-11-07: no Create Tag for a name another tag holds as an alias), each tag's parents; studios' links from `tree`.
  // `remote`: the entries read (`readBox`), whose merges a scene's performers are matched through.
  function sceneContext(local, box, tree, remote) {
    var c = { box: box, tagsById: {}, tagBySid: {}, tagByKey: Object.create(null), parentsOf: {}, perfById: {}, perfBySid: {}, studioSids: (tree && tree.sidsOf) || {},
      studioBySid: {} };
    Object.keys(c.studioSids).forEach(function (id) {
      c.studioSids[id].forEach(function (x) { (c.studioBySid[x] = c.studioBySid[x] || []).push({ id: id, name: ((tree && tree.nameOf) || {})[id] || '' }); });
    });
    var prov = providerOf(box);
    ((((local || {}).tags || {}).tags) || []).forEach(function (tg) {
      var id = String(tg.id), off = officialOf((tg.custom_fields || {})[FIELD])[prov];
      c.tagsById[id] = tg;
      c.parentsOf[id] = (tg.parents || []).map(function (p) { return String(p.id); });
      [tg.name].concat(tg.aliases || [], off !== undefined ? [off] : []).forEach(function (v) {
        if (!str(v)) return;
        var k = looseKey(v), list = c.tagByKey[k] = c.tagByKey[k] || [];
        if (list.indexOf(tg) === -1) list.push(tg);
      });
      sidsOn(tg, box).forEach(function (x) { (c.tagBySid[x] = c.tagBySid[x] || []).push(tg); });
    });
    // Where a merge on the stash-box took a performer, `MERGE_HOPS` far: a scene's entry can name the entry merged away - read before
    // the merge, or kept - and a performer here can hold it (the user, 2026-11-11: credited on StashDB by the name of an entry merged
    // into the one linked here, listed Only here and missing). Each matched by where it went.
    var perfs = (remote && remote.performers) || {};
    c.perfNow = function (sid) {
      var x = sid;
      for (var hop = 0; hop < MERGE_HOPS && perfs[x] && perfs[x].merged_into_id; hop++) x = String(perfs[x].merged_into_id).toLowerCase();
      return x;
    };
    ((((local || {}).performers || {}).performers) || []).forEach(function (p) {
      c.perfById[String(p.id)] = p;
      sidsOn(p, box).forEach(function (x) {
        [x, c.perfNow(x)].forEach(function (y) { var l = c.perfBySid[y] = c.perfBySid[y] || []; if (l.indexOf(p) === -1) l.push(p); });
      });
    });
    return c;
  }
  // What box `b`'s recorded name of a tag or performer may be here: its name, aliases or official name for `b`, any case.
  function recordKeysOf(x, aliases, b) {
    var off = officialOf((x.custom_fields || {})[FIELD])[b];
    return [x.name].concat(x[aliases] || [], off !== undefined ? [String(off).replace(/ \[[^\]]*\]$/, '')] : []).filter(function (v) { return str(v); }).map(looseKey);
  }
  // The other stash-box whose recorded entry for this scene names `x`, or '': a line only here on this box is then no reason
  // to take it off (the user, 2026-11-09: two boxes, a tag or performer on one's entry alone).
  function otherBoxNaming(cf, x, kind, aliases, mine) {
    var rec = sceneListsOf(cf)[kind];
    return Object.keys(rec).filter(function (b) {
      if (b === mine) return false;
      var want = rec[b].names.map(looseKey);
      return recordKeysOf(x, aliases, b).some(function (k) { return want.indexOf(k) !== -1; });
    })[0] || '';
  }
  // A linked scene against its stash-box entry (the user, 2026-11-04: "Do (a)"): a tag or performer the entry names and the
  // scene lacks - missing; one linked to this box on the scene the entry lacks - only here (a tag linked to no box, this
  // library's own, never); each other field a line (the user, 2026-11-05), never one only this scene sets but a URL; and the
  // record when it is not as the box is now. A missing tag a tag below it on the scene covers is listed, but left out where
  // Normalize Parent Tags' Prune would take it off again (`c.prune`, its planner; counted in `c.prunedOut`; the user,
  // 2026-11-07: "Do not offer to add tags that are pruned by existing tag"; 2026-11-10, its scene auto-mode Off: "Go ahead with A",
  // whatever that mode but Roll-Up). A tag only here that a tag below it on the scene implies is no line either, counted in
  // `c.parentOnly`: an entry names the tag, not its parents (the user, 2026-11-10: "SBS offers Only Here Tags for tags containing ✨
  // that have descendant in the scene"; "Go ahead with A" - every such parent, protected from Prune or not). A partial-duration scene (`partialSids`) differs from the entry it was cut
  // from by its duration and cover: recorded, never listed. Its title is listed as the box's with Scene Variants' postfix for this
  // cut (`c.titleParts`, " - Promo 1"; the user, 2026-11-06: "3. b) Go ahead"), not at all where Scene Variants names none.
  function sceneDiffs(e, r, c) {
    var out = [], box = c.box, on = {}, below = {}, matched = {}, seen = {}, nearBy = {}, partial = cutByField(e);
    var rec = sceneRecordOf(e.custom_fields || {}, providerOf(box));
    (e.tags || []).forEach(function (tg) { on[String(tg.id)] = true; });
    Object.keys(on).forEach(function (id) { ancestorsOf(id, c.parentsOf).forEach(function (a) { below[a] = true; }); });
    var tagNames = [], perfNames = [];
    (r.tags || []).forEach(function (bt) {
      var name = str(bt && bt.name), bid = String((bt && bt.id) || '').toLowerCase();
      if (!name || seen[bid]) return;
      seen[bid] = true;
      tagNames.push(name);
      var linked = c.tagBySid[bid] || [], named = c.tagByKey[looseKey(name)] || [];
      var all = linked.concat(named.filter(function (x) { return linked.indexOf(x) === -1; }));
      var here = all.filter(function (x) { return on[String(x.id)]; })[0];
      if (here) { matched[String(here.id)] = true; return; }
      var under = all.filter(function (x) { return below[String(x.id)]; })[0], local = under || all[0] || null;
      if (under) nearBy[String(under.id)] = name;
      if (under && c.prune) {
        var plan = c.prune.plan({ mode: 'prune', tagIds: Object.keys(on).concat([String(under.id)]) });
        if (plan && plan.remove.map(String).indexOf(String(under.id)) !== -1) { c.prunedOut = (c.prunedOut || 0) + 1; return; }
      }
      out.push({ label: 'Tag', kind: 'missing', there: name, sid: bid, local: local, by: !local ? '' : linked.indexOf(local) !== -1 ? 'link' : 'name',
        several: all.length > 1, namespace: !!(local && (local.custom_fields || {})[NAMESPACE]) });
    });
    // A tag linked to another stash-box or to none, only with List Tags and Performers Not Linked to the Stash-Box as Only Here on (`c.unlinked`; the
    // user, 2026-11-11: "Tags that are linked to a different Stashbox, or not linked to any, don't get to be asked for Only-Here
    // Remove/Keep. I would like an option to add them to the list, Off by default"), by the same rules.
    (e.tags || []).forEach(function (tg) {
      var id = String(tg.id), full = c.tagsById[id], linked = !!full && !!sidsOn(full, box).length;
      // Below a tag the entry names and the scene does not carry - the yellow ring - listed whatever it is linked to, so it can be kept
      // with a reason (the user, 2026-11-20: "add annotations on the yellow ring tags ... Currently that's not offered").
      var nearName = '';
      if (full && !matched[id]) ancestorsOf(id, c.parentsOf).some(function (a) { return !!(nearName = nearBy[a] || ''); });
      if (matched[id] || !full || (!linked && !c.unlinked && !nearName)) return;
      if (below[id]) { c.parentOnly = (c.parentOnly || 0) + 1; return; }
      out.push({ label: 'Tag', kind: 'only', here: str(full.name), ent: full, refId: id, below: nearName, unlinked: linked ? '' : (full.stash_ids || []).length ? 'other' : 'none',
        owned: ownedOf(id, c), otherBox:otherBoxNaming(e.custom_fields || {}, full, 'tags', 'aliases', providerOf(box)) });
    });
    var pOn = {}, pMatched = {}, pSeen = {};
    (e.performers || []).forEach(function (p) { pOn[String(p.id)] = true; });
    (r.performers || []).forEach(function (pa) {
      var bp = pa && pa.performer, bid = bp ? String(bp.id).toLowerCase() : '';
      if (!bp || pSeen[bid]) return;
      pSeen[bid] = true;
      if (str(bp.name)) perfNames.push(str(bp.name));
      var locals = c.perfBySid[bid] || (c.perfNow && c.perfBySid[c.perfNow(bid)]) || [], here = locals.filter(function (p) { return pOn[String(p.id)]; })[0];
      if (here) { pMatched[String(here.id)] = true; return; }
      out.push({ label: 'Performer', kind: 'missing', there: str(bp.name), as: str(pa.as), local: locals[0] || null, several: locals.length > 1, sid: bid });
    });
    // A performer linked to another stash-box or to none, only with List Tags and Performers Not Linked to the Stash-Box as Only Here on
    // (`c.unlinkedPerfs`; the user, 2026-11-11: "I also want to review/source performer with no stashlink", "A. Go ahead"), as a tag's.
    (e.performers || []).forEach(function (p) {
      var id = String(p.id), full = c.perfById[id], linked = !!full && !!sidsOn(full, box).length;
      if (pMatched[id] || !full || (!linked && !c.unlinkedPerfs)) return;
      out.push({ label: 'Performer', kind: 'only', here: str(full.name), ent: full, refId: id, unlinked: linked ? '' : (full.stash_ids || []).length ? 'other' : 'none',
        otherBox: otherBoxNaming(e.custom_fields || {}, full, 'perfs', 'alias_list', providerOf(box)) });
    });
    // A performer the entry names that none here links to, and one on this scene of that very name linked to another stash-box or to
    // none: likely the same person, so the line offers to link the one here (the user, 2026-12-10: "offer to add stash-id link to
    // existing performer on missing endpoint"). Only where one performer of the scene has the name, and whatever the lists show.
    var free = (e.performers || []).map(function (p) { return c.perfById[String(p.id)]; }).filter(function (full) { return !!full && !pMatched[String(full.id)] && !sidsOn(full, box).length; });
    out.forEach(function (d) {
      if (d.label !== 'Performer' || d.kind !== 'missing' || d.local || !d.sid) return;
      var k = spaceKey(d.there).toLowerCase(), same = free.filter(function (full) { return spaceKey(str(full.name)).toLowerCase() === k; });
      if (same.length === 1) d.same = same[0];
    });
    // The other fields, a line each: what the stash-box has and this scene lacks or holds otherwise, and what only this scene has - a
    // field to keep with its source, as a performer's (the user, 2026-11-17: "I want to be able to justify the source of any scene field
    // only your library fills"), a URL validated or erased.
    // A URL only here carries its field too (`compare` leaves it off), for its Validate and Dismiss.
    var tp = partial && str(r.title) && (c.titleParts || {})[String(e.id)], cut = tp && tp.postfix ? Object.assign({}, r, { title: str(r.title) + tp.postfix }) : r;
    compare(SCENE_FIELDS, e, cut).forEach(function (d) {
      if (d.kind === 'only' && d.label === 'URL') d.field = SCENE_URL;
      if (d.label === 'Title' && cut !== r) d.note = ' - ' + box.name + '\'s title with ' + SVR_NAME + '\' "' + tp.postfix + '" for this cut';
      if (d.label === 'Title') {
        d.boxTitle = str(r.title);
        d.postfix = cut !== r ? tp.postfix : '';
        d.altHas = altTitlesOf((e.custom_fields || {})[ALT_TITLES]).indexOf(d.boxTitle) !== -1;
        if (d.altHas) d.note = (d.note || '') + ' - an alternate title here already';
        // Kept off this scene, in any letter case: no Add Alternate Title, and the line says why (the user, 2026-11-22: "(b)").
        d.altOff = altTitlesOf((e.custom_fields || {})[ALT_TITLES_OFF]).some(function (x) { return x.toLowerCase() === d.boxTitle.toLowerCase(); });
        if (d.altOff) d.note = (d.note || '') + ' - kept off its alternate titles';
      }
      if (!(partial && d.label === 'Title' && cut === r)) out.push(d);
    });
    // The alternate titles (Alternate Titles & Studios' field): the stash-box keeps none, so each is only here, to keep with its source
    // or take off - but the scene's own title and the box's, in any case or with the cut's postfix (the user, 2026-11-11: "I want to be
    // able to manually review and provide a source", "Go ahead").
    var ownTitles = [e.title, r.title, cut.title].map(function (v) { return spaceKey(str(v)).toLowerCase(); }), altSeen = {};
    altTitlesOf((e.custom_fields || {})[ALT_TITLES]).forEach(function (a) {
      var k = spaceKey(a).toLowerCase();
      if (!k || ownTitles.indexOf(k) !== -1 || altSeen[k]) return;
      altSeen[k] = true;
      out.push({ label: 'Alternate Title', kind: 'only', here: a });
    });
    // The studio: none when the scene's is linked to the box's, or named so; taken only as the studio here linked to it.
    if (r.studio && str(r.studio.name)) {
      var bsid = String(r.studio.id).toLowerCase(), hs = e.studio ? str(e.studio.name) : '', ts = str(r.studio.name);
      var linkedSt = !!e.studio && (c.studioSids[String(e.studio.id)] || []).indexOf(bsid) !== -1, mineSt = (c.studioBySid[bsid] || [])[0] || null;
      // One of the scene's alternate studios: the studio here linked to the box's, or of its name - no difference (the user, 2026-11-09).
      var altHeld = altStudiosOf((e.custom_fields || {})[ALT_STUDIOS]).some(function (line) {
        var aid = altStudioId(line);
        return (!!aid && (c.studioSids[aid] || []).indexOf(bsid) !== -1) || altStudioName(line).toLowerCase() === ts.toLowerCase();
      });
      if (!linkedSt && hs.toLowerCase() !== ts.toLowerCase() && !altHeld) {
        out.push({ label: 'Studio', kind: hs ? 'different' : 'missing', here: hs, there: ts, field: SCENE_STUDIO, studioId: mineSt ? mineSt.id : null,
          note: mineSt ? (spaceKey(mineSt.name).toLowerCase() === ts.toLowerCase() ? '' : ' - here "' + mineSt.name + '" [' + mineSt.id + '], linked to it') : ' - no studio here links to it',
          tagger: !mineSt && !partial, sid: bsid, mine: mineSt, hereSt: e.studio || null });
      }
    } else if (e.studio && str(e.studio.name)) out.push({ label: 'Studio', kind: 'only', here: str(e.studio.name), field: SCENE_STUDIO });
    // The duration: listed where the scene's first line in the Duration Diagnostic section is yellow or red (`lengthRow`'s level) and the main file is
    // not under `DRIFT_OK` off the box's - the main file alone is judged; a partial's, never - one read by Scene Variants' field, or one
    // wearing its partial-duration tag with its stash-id still on (`e.promo`, `markPromos`).
    var length = durationsOf(r), lens = fileLengths(e);
    // A partial-duration scene's the other way around (the user, 2026-12-01: "'[Keep Duration]' on a mismatching promo (meaning it
    // matches the stash duration field or median by 10%): It should display red or yellow and should be validated/kept to avoid
    // recuring reviews"): listed where its turned-around color is yellow or red, kept as any field is.
    // Where the entry states no Duration field, by its Fingerprint Median alone (the user, 2026-12-01, of a partial-duration scene
    // 4.1% off the median of such an entry, red with no way to settle it: "Go ahead"): `medOnly`, kept by `medianPin`.
    var lenRow = lens.length ? lengthRow(e, r, (c || {}).lenL || lengthLimitsOf(null)) : null;
    var medOnly = !!lenRow && !length && lenRow.cut && lenRow.f.median != null;
    if (lenRow && lenRow.level >= 1 && (length ? lenRow.cut || !lengthMatches(lens[0], length) : medOnly)) {
      out.push({ label: 'Duration', kind: 'different', here: clock(lens[0]), there: length ? lengthText(length) : medianPin(lenRow.f.median), field: SCENE_DURATION,
        cut: lenRow.cut ? lenRow.level : null, median: lenRow.f.median, medOnly: medOnly });
    }
    var now = { title: str(r.title), date: str(r.date), code: str(r.code), director: str(r.director), details: str(r.details),
      studio: r.studio ? str(r.studio.name) : '', urls: SCENE_URL.there(r).map(str).filter(Boolean), tags: tagNames, performers: perfNames };
    // With the Fingerprint Median the stored filter gives, in whole seconds, so a page judges a main file by both as the Durations
    // section does (the user, 2026-12-01: "Record the median with the entry so they always agree") - never by Filter Here's values.
    // An entry stating no Duration field keeps its median alone (the user, 2026-12-01, of a promo 566.8% off the median of an entry
    // with "Duration field none": "Remain white everywhere with no tooltip" - nothing was recorded to judge it by).
    var med = lengthFilter(r.fingerprints, (c || {}).lenStored || lengthLimitsOf(null), length ? length.official : null).median;
    if (length) now.duration = med != null ? { official: length.official, median: Math.round(med) } : { official: length.official };
    else if (med != null) now.duration = { median: Math.round(med) };
    // Kept, empty too, where the box was asked for it: a record with the key is one that knows whether the entry had one.
    if (hasOwn(r, PROD)) now[PROD] = str(r[PROD]);
    // The entry's own id, so a record says which entry it came from (`recordFrom`).
    if (r.id) now.id = String(r.id).toLowerCase();
    // The box studio's own id: a studio here linked to it is found by it, whatever either calls it.
    if (r.studio && r.studio.id) now.studioSid = String(r.studio.id).toLowerCase();
    // The box cover's fingerprint, where the compare read it (the user, 2026-11-09: a matching cover) - a partial's too, so its Edit tab
    // rings a cover that is the box's, and none where its cut has a frame of its own (the user, 2026-11-12: "only the full has green
    // ouline for the cover. None of the 2 partials"). Never a Cover line on a partial: its cover is its own to choose.
    var cov = (c.bits || {})[imageThere(r)];
    if (cov) now.cover = bitsHex(cov);
    var changes = rec ? recordChanges(rec, now) : null, from = recordFrom(rec, now);
    if (!rec || changes.length || from) out.push({ label: 'Official entry', kind: rec ? 'different' : 'missing', record: now, was: rec, changes: changes, from: from });
    if (c.inherit) out.forEach(function (d) { if ((d.label === 'Tag' || d.label === 'Performer') && d.kind === 'only') d.inherit = inheritOf(e, d.refId, c, d.label === 'Performer'); });
    return out;
  }
  // Where a tag only here came by a path ᝯㄝₓ Propagate Tags & Performers has on (the user, 2026-11-11: "an assist (pretick + reason
  // filled) for Tags that are inherited from another entity if the propagation path is enabled by PTP2RE"): each of the scene's
  // sources carrying it - a performer, its studio, a group, a marker - where that plugin would carry the tag (`carries`) to this
  // scene (`excludes`), by its kind and name alone. Whether the stash-box's entry names the source is not said: each ended on
  // "(matched)", "(kept)" or "(not)" once, and "(not)" read badly at the end of nearly every reason (the user, 2026-11-29: "drop
  // all of the (matched), (kept) and (not). Not necessary."). `[]` for none.
  // A scene's sources as `inheritRead` read them, `{ kind, id, name, has(id) }` each: those a tag comes from - its performers,
  // studio, groups and markers - or, `perf`, the galleries a performer does (the user, 2026-12-01, of the reasons: "on all path").
  function inheritSources(src, perf) {
    var out = [], tagOn = function (x) { return function (id) { return (x.tags || []).some(function (t) { return String(t.id) === id; }); }; };
    if (perf) {
      (src.galleries || []).forEach(function (g) {
        out.push({ kind: 'Gallery', id: g.id, name: str(g.title), has: function (id) { return (g.performers || []).some(function (p) { return String(p.id) === id; }); } });
      });
      return out;
    }
    (src.performers || []).forEach(function (p) { out.push({ kind: 'Performer', id: p.id, name: str(p.name), has: tagOn(p) }); });
    if (src.studio) out.push({ kind: 'Studio', id: src.studio.id, name: str(src.studio.name), has: tagOn(src.studio) });
    (src.groups || []).forEach(function (g) { if (g && g.group) out.push({ kind: 'Group', id: g.group.id, name: str(g.group.name), has: tagOn(g.group) }); });
    (src.scene_markers || []).forEach(function (m) {
      out.push({ kind: 'Marker', id: m.id, name: str(m.title) || str((m.primary_tag || {}).name) || String(m.id),
        has: function (id) { return tagOn(m)(id) || (!!m.primary_tag && String(m.primary_tag.id) === id); } });
    });
    return out;
  }
  // `Performer "Name" [12]` (the user, 2026-12-01: "Use 'Inherited from Performer "Name" [12]' everywhere").
  function inheritOf(e, id, c, perf) {
    var I = c.inherit, src = I && I.scenes[String(e.id)];
    if (!src || (!perf && !I.carries(String(id))) || I.excludes(e)) return [];
    return inheritSources(src, perf).filter(function (s) { return s.has(String(id)); }).map(function (s) { return s.kind + ' "' + s.name + '" [' + s.id + ']'; });
  }
  // The assist's reason, a few sources named and the rest counted - never in a Reason box's list (`INHERIT_RE`).
  function inheritReason(list) {
    return INHERIT_HEAD + list.slice(0, 3).join(', ') + (list.length > 3 ? ' and ' + (list.length - 3) + ' more' : '');
  }
  // The sources a Keep Tag review's assist reason names that are no longer on the scene (the user, 2026-11-13: "if a reason provided
  // is 'Inherited from '... and the entity named is not part of the scene anymore"), as the reason names them; a kind whose path was
  // not read is never judged. `[]` for none, or without the read.
  // shortcut: a name may still be followed by " (matched)", " (kept)" or " (not)", as reasons written before those words were
  // dropped hold them; take ` \(` out of the pattern once no library holds such a reason.
  // Gone too: a source still on the scene that no longer carries the value `id` (the user, 2026-12-01: "if the source later loses
  // the tag, the note still says 'Inherited from'. It needs a cleanup rule in SBS when no longer inherited"). A source is found by
  // its id where the reason has one, by its name in a reason written before ids were kept.
  function inheritGone(reason, e, I, id) {
    var src = I && I.scenes[String(e.id)], out = [], re = /\b(performer|studio|group|marker|gallery) "(.*?)"(?: \[(\d+)\])?(?= \(|, | and \d+ more|$)/gi, m;
    if (!src || !INHERIT_RE.test(reason || '')) return out;
    var read = { performer: hasOwn(src, 'performers'), studio: hasOwn(src, 'studio'), group: hasOwn(src, 'groups'), marker: hasOwn(src, 'scene_markers'), gallery: hasOwn(src, 'galleries') };
    var all = inheritSources(src, false).concat(inheritSources(src, true));
    while ((m = re.exec(reason))) {
      var kind = m[1].toLowerCase(), n = spaceKey(m[2]), sid = m[3];
      if (!read[kind]) continue;
      var hit = all.filter(function (s) { return s.kind.toLowerCase() === kind && (sid ? String(s.id) === sid : spaceKey(s.name) === n); })[0];
      if (!hit || (id != null && !hit.has(String(id)))) out.push(m[0]);
    }
    return out;
  }
  // The scenes' sources for the paths onto a scene that ᝯㄝₓ Propagate Tags & Performers has on, read once for the compare: each
  // scene's performers, studio, groups and markers with their tags, only those whose path is on, and that plugin's answers. Null
  // without it, with none on, or with no answer - the log says why; the list goes on without the assist.
  function inheritRead(scenes) {
    var api = (coop().api || {})[PTP_ID];
    if (!api || typeof api.prepare !== 'function' || !scenes.length) return Promise.resolve(null);
    return Promise.resolve().then(function () { return api.prepare(); }).then(function (p) {
      var on = {};
      ((p && p.paths) || []).forEach(function (x) { on[x] = true; });
      var sel = (on['tags:performer>scene'] ? ' performers { id name tags { id } }' : '') + (on['tags:studio>scene'] ? ' studio { id name tags { id } }' : '') +
        (on['tags:group>scene'] ? ' groups { group { id name tags { id } } }' : '') +
        (on['tags:marker>scene'] ? ' scene_markers { id title primary_tag { id name } tags { id } }' : '') +
        (on['performers:gallery>scene'] ? ' galleries { id title performers { id } }' : '');
      if (!sel || typeof p.carries !== 'function' || typeof p.excludes !== 'function') return null;
      // A scene gone since the compare read it is only missing from the answer (`readIds`).
      return readIds('query SBSInherit($ids: [ID!]) { findScenes(ids: $ids, filter: { per_page: -1 }) { scenes { id' + sel + ' } } }',
        scenes.map(function (x) { return String(x.id); })).then(function (d) {
        var by = {};
        ((((d || {}).findScenes) || {}).scenes || []).forEach(function (x) { by[String(x.id)] = x; });
        return { scenes: by, carries: function (id) { try { return !!p.carries(id); } catch (err) { return false; } },
          excludes: function (e) { try { return !!p.excludes('scene', e); } catch (err) { return true; } } };
      });
    }).catch(function (e) {
      console.warn('[sbs] ' + PTP_NAME + ' could not say which tags came by its paths, so no Keep Tag is ticked for one: ' + (e && e.message ? e.message : e));
      return null;
    });
  }
  // A tag only here that a ᝯㄝₓ plugin works by (the user, 2026-11-13: "Multivariants Tag and other GTTx SP system that are
  // supported by other means should have pretick and reason provided"): a setting names it as a tag an entity carries for the
  // plugin to read, or names a tag above it and reads the tags below - Scene Variants' duration tags. Never one naming tags a plugin
  // leaves alone, as Propagate's subtree it never copies (the user, 2026-11-13: "since specifics don't propagate"). The assist's
  // reason, else ''.
  function ownedOf(id, c) {
    var O = c.owned, ids = O ? [id].concat(ancestorsOf(id, c.parentsOf)) : [];
    for (var i = 0; i < ids.length; i++) {
      var t = c.tagsById[ids[i]], p = t && (i ? O.below : O.owner)(t);
      if (p) return OWNED_HEAD + (O.names[p] || p) + ' (its settings name ' + (i ? '"' + str(t.name) + '", above this tag)' : 'it)');
    }
    return '';
  }
  // Which tags the ᝯㄝₓ plugins' settings name (Core's `ownedTags`, De-Spicer's read apart) and each plugin's name, read once for
  // the compare; null without an answer, the list going on without the assist.
  function ownedRead() {
    return Promise.all([C.pluginConfig(true, ['DeSpicer']), gqlRequest('query SBSPluginNames { plugins { id name } }', null)]).then(function (a) {
      var names = {};
      (((a[1] || {}).plugins) || []).forEach(function (p) { names[p.id] = p.name; });
      var cfg = (((a[0] || {}).configuration) || {}).plugins || {};
      return { owner: C.ownedTags(cfg, 'mark'), below: C.ownedTags(cfg, 'below'), names: names };
    }).catch(function (e) {
      console.warn('[sbs] the ᝯㄝₓ plugins\' settings could not be read, so no Keep Tag is ticked for a tag one works by: ' + (e && e.message ? e.message : e));
      return null;
    });
  }
  // What the box's entry says now that the record does not: each field by name, a list's names added and dropped, a few of each.
  var RECORD_KEYS = ['title', 'date', 'production_date', 'code', 'director', 'details', 'studio', 'urls', 'tags', 'performers', 'duration', 'cover'];
  // A fingerprint as the record keeps it, 16 hex digits, and back - null for anything else.
  function bitsHex(b) {
    var out = '';
    for (var i = 0; i < 64; i += 4) out += (b[i] * 8 + b[i + 1] * 4 + b[i + 2] * 2 + b[i + 3]).toString(16);
    return out;
  }
  function hexBits(x) {
    if (!/^[0-9a-f]{16}$/.test(String(x))) return null;
    var out = [];
    String(x).split('').forEach(function (ch) { var n = parseInt(ch, 16); out.push(n >> 3 & 1, n >> 2 & 1, n >> 1 & 1, n & 1); });
    return out;
  }
  // `keys` and `names` a performer's, studio's or tag's (`entryKeys`), a scene's when left out.
  function recordChanges(rec, now, keys, names) {
    var key = function (v) { return spaceKey(v).toLowerCase(); }, parts = [];
    var q = function (l) { return l.slice(0, 5).map(function (n) { return '"' + n + '"'; }).join(', ') + (l.length > 5 ? ' and ' + (l.length - 5) + ' more' : ''); };
    (keys || RECORD_KEYS).forEach(function (k) {
      var was = rec[k], is = now[k], name = (names || {})[k] || k;
      // A duration: the Duration field's own; its median only where the entry has one and the record none, or the two drift
      // `DRIFT_OK` or more - a median moves with every submission, and would make a record read as changed for good.
      if (k === 'duration') {
        var wd = was && typeof was === 'object' ? was : {}, nd = is || {}, moved = drift(wd.median, nd.median);
        if ((wd.official || null) !== (nd.official || null) || (nd.median != null && wd.median == null) || (moved != null && moved >= DRIFT_OK)) parts.push('duration');
        return;
      }
      // A production date: only between a record and a read that both hold the key - a record from before it was kept, or a box
      // not asked for it now, is no change.
      if (k === 'production_date') { if (hasOwn(rec, k) && hasOwn(now, k) && spaceKey(was) !== spaceKey(is)) parts.push('production date'); return; }
      // A cover: another picture only, read on both sides - a record from before covers were kept, or one not read now, is no change.
      if (k === 'cover') { if (hexBits(was) && hexBits(is) && hamming(hexBits(was), hexBits(is)) > IMAGE_BITS) parts.push(name); return; }
      // A studio's image: every record kept one from the start, so one read now that the record lacks is a change too - the studio
      // here had none to compare with when it was recorded.
      if (k === 'image') { if (hexBits(is) && (!hexBits(was) || hamming(hexBits(was), hexBits(is)) > IMAGE_BITS)) parts.push(name); return; }
      if (k === 'tags' || k === 'performers' || k === 'urls' || k === 'aliases') {
        var kf = k === 'urls' ? urlKey : key, w = Array.isArray(was) ? was : [], n = is || [];
        var add = n.filter(function (x) { return w.map(kf).indexOf(kf(x)) === -1; }), drop = w.filter(function (x) { return n.map(kf).indexOf(kf(x)) === -1; });
        if (add.length || drop.length) parts.push(k === 'urls' ? 'URLs' : name + ': ' + [add.length ? 'adds ' + q(add) : '', drop.length ? 'drops ' + q(drop) : ''].filter(Boolean).join(', '));
        return;
      }
      if (spaceKey(was == null ? '' : was) !== spaceKey(is)) parts.push(name);
    });
    return parts;
  }
  // The id a record came from, where it is another than the entry compared now - the link changed, or the box merged that entry
  // since - so a relink to an entry holding the same values is still a change (the user, 2026-11-16: "Go ahead"); null if not, or
  // for a record holding no id, compared on its values alone. A merged link's record holds the entry it was merged into, so
  // relinking to that one is no change.
  function recordFrom(rec, now) {
    return rec && typeof rec === 'object' && rec.id && now.id && String(rec.id).toLowerCase() !== now.id ? String(rec.id) : null;
  }
  // A performer's, studio's or tag's entry as recorded (the user, 2026-11-10: "bring the same visual to Performers, Studios and Tags, in
  // Edit mode"; "C: it's robust and already proven to work"): each field the compare compares, as its `there` gives it - what Take
  // Field would write - under the Edit tab's own name for it; a studio's image by its fingerprint, where the compare read it, and the
  // box parent's own id, so a parent here linked to it rings whatever either calls it. Read by the rings, never the box.
  var ENTRY_KEYS = { Name: 'name', Disambiguation: 'disambiguation', Alias: 'aliases', Description: 'description', Parent: 'parent', URL: 'urls' };
  function entryKey(f) { return ENTRY_KEYS[f.label] || f.input; }
  function entryOf(t, r, bits) {
    var now = {};
    t.fields.forEach(function (f) { var v = f.there(r); now[entryKey(f)] = f.list ? (v || []).map(str).filter(Boolean) : str(v); });
    if (r.id) now.id = String(r.id).toLowerCase();
    if (t.key === 'studios' && r.parent && r.parent.id) now.parentSid = String(r.parent.id).toLowerCase();
    var img = t.images && (bits || {})[imageThere(r)];
    if (img) now.image = bitsHex(img);
    return now;
  }
  // Its keys in the order the compare lists its fields, each named as its line is, for the Changed line.
  function entryKeys(t) { return t.fields.map(entryKey).concat(t.images ? ['image'] : []); }
  function entryNames(t) {
    var out = { image: 'image' };
    t.fields.forEach(function (f) { out[entryKey(f)] = f.label === 'Alias' ? 'aliases' : f.label.toLowerCase(); });
    return out;
  }
  // A scene's line (`sceneDiffs`): its words, the tag or performer here a link to its page.
  function sceneLine(d, box, row) {
    var line = { kind: d.kind, d: d }, isTag = d.label === 'Tag';
    if (d.record) {
      line.text = d.kind === 'missing' ? 'Not recorded - Official entry: ' + box.name + '\'s entry' + (d.record.tags ? ', ' + plural(d.record.tags.length, 'tag') + ' and ' +
        plural(d.record.performers.length, 'performer') + ' with its other fields' : '')
        : 'Changed - Official entry: recorded ' + (d.was.recorded || 'with no date') + (d.from ? ' from ' + box.name + '\'s entry ' + d.from +
          ', compared now with ' + d.record.id + (d.changes.length ? ', which differs in ' : '') : '; ' + box.name + '\'s entry differs in ') +
          [d.changes.filter(function (c) { return c.indexOf(':') === -1; }).join(', ')].concat(d.changes.filter(function (c) { return c.indexOf(':') !== -1; })).filter(Boolean).join('; ');
      return line;
    }
    var head = (d.kind === 'missing' ? 'Missing here - ' : 'Only here - ') + d.label + ': ', ent = d.kind === 'missing' ? d.local : d.ent;
    // The name the scene credits a performer by, where it is not the performer's own (the user, 2026-11-11: "Sure, go ahead").
    var credited = d.as && spaceKey(d.as).toLowerCase() !== spaceKey(d.there).toLowerCase() ? ', credited as "' + d.as + '"' : '';
    line.refType = TYPE_BY[isTag ? 'tags' : 'performers'];
    if (d.kind === 'only') {
      line.ref = [head, ent, ' [' + ent.id + '] - ' + (d.unlinked === 'other' ? 'linked to another stash-box' : d.unlinked === 'none' ? 'linked to no stash-box' : 'linked to ' + box.name) +
        ', not on ' + (d.unlinked ? box.name + '\'s' : 'its') + ' entry for this scene' + (d.below ? ', below "' + d.below + '" on it' : '') + (d.otherBox ? '; on ' + d.otherBox + '\'s' : '')];
    } else if (!ent) {
      line.text = head + '"' + d.there + '"' + credited + ' - ' + (isTag ? 'no tag here has this name or a link to it' : 'no performer here links to it') +
        (d.same ? ', though "' + d.same.name + '" [' + d.same.id + '] on this scene has that name' : '');
      if (!isTag && !row.x.partial) line.tagger = row.x.sid;
      return line;
    } else {
      var extra = credited + (d.namespace ? ' - a namespace tag here' : '') + (d.several ? ', one of several that match' : '');
      line.ref = spaceKey(ent.name).toLowerCase() === spaceKey(d.there).toLowerCase() ? [head, ent, ' [' + ent.id + ']' + extra]
        : [head + '"' + d.there + '" - here ', ent, ' [' + ent.id + ']' + (isTag ? ', by ' + d.by : '') + extra];
    }
    line.text = line.ref[0] + '"' + ent.name + '"' + line.ref[2];
    return line;
  }
  // A scene review's words: `tag-`/`perf-` dismissed, `tag+`/`perf+` kept only here, its reason after.
  function sceneReviewText(p, on, held, boxName, gone) {
    var kept = /\+$/.test(p.sign);
    return pinLabel(p) + ': "' + p.url + '", ' + (kept ? 'kept' + on + ' as only here' + (held || gone ? '' : ', is not only here any more')
      : 'dismissed' + on + ' as only on ' + boxName + (held ? '' : ', is not missing here any more')) + (p.reason ? ' - Reason: "' + p.reason + '"' : '') +
      (gone ? ' - ' + gone.join(', ') + (gone.length > 1 ? ' are' : ' is') + ' no longer a source of it on this scene, and no other source carries it' : '');
  }
  // Why a scene's line is left alone, read again first: its tag or performer already there, or gone.
  function sceneWhy(m, tagIds, perfIds) {
    var tg = /tag$/.test(m.kind), has = !!m.refId && (tg ? tagIds : perfIds).indexOf(m.refId) !== -1, what = (tg ? 'the tag "' : 'the performer "') + m.value + '"';
    if (m.kind === 'addtag' || m.kind === 'addperf' || m.kind === 'createtag' || m.kind === 'createperf') return has ? 'it has ' + what + ' already' : '';
    if (m.kind === 'removetag' || m.kind === 'removeperf') return has ? '' : what + ' is gone from it already';
    if (m.kind === 'dismisstag' || m.kind === 'dismissperf') return has ? 'it has ' + what + ' by now' : '';
    if (m.kind === 'keeptag' || m.kind === 'keepperf') return has ? '' : what + ' is gone from it';
    return '';
  }
  // The actions that make an entity before the scene's write, and what each makes.
  // Link Performer makes nothing: its write is the performer's, before the scene's, and the scene is left as it is.
  var MAKES = { createtag: 'tag', createstudio: 'studio', createperf: 'performer', linkperf: 'link' };
  var SCENE_SAID = { addtag: 1, createtag: 1, createperf: 1, removetag: 1, dismisstag: 1, keeptag: 1, addperf: 1, removeperf: 1, dismissperf: 1, keepperf: 1, recordtags: 1 };
  function reasonOf(m) { return m.reasonEl ? spaceKey(m.reasonEl.value) : m.reason || ''; }
  // Every Reason box alike (the user, 2026-11-11: "a source/reason for each 'only here' attributes", "optional note edit, view,
  // review"): one line saying why a review stands or where its value comes from; its links and times drawn as links where it is shown.
  var REASON_PLACEHOLDER = 'Reason or source (optional)', REASON_MAX = 500, REASON_SAID = ' - Reason: "';
  // `fullscene` with them (the user, 2026-11-19: "I don't see any mention of fullscene keyword on the annotation tooltip").
  var REASON_HOW = '\n---\nA web address in it becomes a link on its Reviewed line, and so does a time: `@12:34` on a scene\'s line opens that scene there, ' +
    '`fullscene @12:34`, in any letter case, its full-duration variant - the first in Scene Variants\' order - and `scene 4711 @12:34` scene 4711. ' +
    'A reason with a time of its own scene is never carried to another line, nor offered in the list; Scene Variants carries it to a variant with ' +
    'the scene\'s id before the time. At most `' + REASON_MAX + '` characters.';
  // The actions a URL's or an alias's line boxes a reason for.
  var REVIEW_BOXED = { validate: 1, dismiss: 1, keepalias: 1, dismissalias: 1 };
  // A time in a reason (the user, 2026-11-11: "2. Yes as suggested"): `@12:34`, `@1:02:03`, `@12:34.5`; `scene 4711 @12:34` names its scene.
  // A reason holding a time of its own line's scene: true there alone, so never carried to another line nor learned (H4). Core's copy,
  // the one ᝯㄝₓ Annotator's notes use too (the user, 2026-11-13: "4. Go ahead.").
  var ownTime = C.noteOwnTime;
  // The marks a review keeps in its reason - `kept empty` decides which line a field's review holds, `placeholder?` its words -
  // refused as typed: a box holding one writes nothing, unless it is the review's own, prefilled (H2).
  function badReason(v, was) { var r = spaceKey(v); return (r === KEPT_EMPTY || r === 'placeholder?') && r !== spaceKey(was || ''); }
  function sceneSaid(m, boxName, provider) {
    var what = (/tag$/.test(m.kind) ? 'the tag "' : 'the performer "') + m.value + '"', why = reasonOf(m) ? ' - Reason: "' + reasonOf(m) + '"' : '';
    return m.kind === 'recordtags' ? provider + '\'s entry recorded, dated today, in "' + OFFICIAL_ENTRY + '"' + (m.record.tags ? ': ' + plural(m.record.tags.length, 'tag') + ', ' +
      plural(m.record.performers.length, 'performer') + ' and its other fields.' : '.')
      : /^add/.test(m.kind) ? what + ' added.' : /^create/.test(m.kind) ? what + ' added' + (m.made ? ', made now.' : ', made by then.') : /^remove/.test(m.kind) ? what + ' taken off.'
      : /^dismiss/.test(m.kind) ? what + ' dismissed as only on ' + boxName + why + '.' : what + ' kept as only here' + why + '.';
  }
  // The URL reviews kept on an entity: `StashDB:url+"https://..." 2026-10-16` - a URL only here, checked and
  // kept - or `url-` for one only the stash-box has, dismissed; a reason in quotes may follow the date, a `"`
  // in a value doubled. Read tolerantly, an entry it cannot read passed over, and written back in the order read.
  var REVIEWED = NAMES.reviewed;
  // A studio picture kept as it is, unlike the stash-box's: `StashDB:image="<the box's picture>" 2026-10-16` (sign `img`).
  // A tag's description kept unlike the stash-box's: `StashDB:description="<fingerprint of the box's text>" 2026-10-16`
  // (sign `desc`) - the text itself would double the field's size for nothing but a comparison.
  // An alias kept only here, or one only the stash-box has dismissed: `StashDB:alias+"Name" 2026-10-17`, `alias-` (signs `a+`, `a-`);
  // `alias~"<the stash-box's spelling>"`, one kept in this library's own capitals (`a~`). A field's value kept unlike the
  // stash-box's: `StashDB:field:hair_color="Brown" 2026-10-17` (sign `f:hair_color`) - Tattoos and Piercings by fingerprint. A
  // performer's field kept only here, the stash-box having none: `StashDB:field:hair_color+"Brown" 2026-11-11` (sign `f+:hair_color`),
  // its value here. A scene's alternate title kept, the stash-box keeping none: `StashDB:alttitle+"Other Title" 2026-11-11` (sign `title+`).
  var REVIEW_RE = /([^:,"]+?)\s*:\s*(url[+-]|alttitle\+|alias[+~-]|tag[+-]|perf[+-]|field:[a-z_]+(?:\s*=|\+)|image\s*=|description\s*=)\s*"((?:[^"]|"")*)"(?:\s+(\d{4}-\d\d-\d\d))?(?:\s+"((?:[^"]|"")*)")?/g;
  function reviewedOf(v) {
    var out = [], m, re = new RegExp(REVIEW_RE.source, 'g'), s = v == null ? '' : String(v);
    while ((m = re.exec(s))) {
      out.push({ box: trim(m[1]), sign: /^(tag|perf)[+-]$/.test(m[2]) ? m[2] : m[2] === 'alttitle+' ? 'title+' : /^image/.test(m[2]) ? 'img' : /^description/.test(m[2]) ? 'desc' : /^alias/.test(m[2]) ? 'a' + m[2].slice(5)
        : /^field:.*\+$/.test(m[2]) ? 'f+:' + m[2].slice(6, -1) : /^field:/.test(m[2]) ? 'f:' + m[2].slice(6).replace(/\s*=$/, '') : m[2].slice(3), url: m[3].replace(/""/g, '"'), date: m[4] || '',
        reason: m[5] == null ? '' : m[5].replace(/""/g, '"') });
    }
    return out;
  }
  // `rest`: what the field held that `reviewedOf` could not read - a note typed in by hand - kept after the entries.
  function reviewedText(list, rest) {
    var q = function (v) { return '"' + spaceKey(v).replace(/"/g, '""') + '"'; };   // always tidy
    return list.map(function (r) { return r.box + (/^(tag|perf)[+-]$/.test(r.sign) ? ':' + r.sign : r.sign === 'title+' ? ':alttitle+' : r.sign === 'img' ? ':image=' : r.sign === 'desc' ? ':description=' : r.sign.charAt(0) === 'a' ? ':alias' + r.sign.slice(1) : r.sign.slice(0, 2) === 'f:' ? ':field:' + r.sign.slice(2) + '='
      : r.sign.slice(0, 3) === 'f+:' ? ':field:' + r.sign.slice(3) + '+' : ':url' + r.sign) + q(r.url) + (r.date ? ' ' + r.date : '') + (r.reason ? ' ' + q(r.reason) : ''); })
      .concat(rest ? [rest] : []).join(', ');
  }
  // ── The reasons, in ᝯㄝₓ Annotator's notes field ──────────────────────────
  //
  // A review keeps its sign and date here; its reason is a note on the value it is about, in the one field every note is in (the
  // user, 2026-11-13, Annotator's design: "One field for every note; SBS writes its reasons there too"), so Annotator shows and
  // edits it on the Edit page and this plugin shows the note Annotator wrote. Keyed as Annotator keys the value: `tag:<id>` for a
  // Keep Tag, `-tag:"<box name>"` for a Dismiss Tag, `title` for a Keep Title.
  var NOTES = NAMES.notes;
  // A field's input where Annotator's key for it differs.
  var NOTE_KEYS = { studio_id: 'studio', height_cm: 'height' };
  // A review's key, or '' where the entity no longer names its value - a kept tag gone from it. `ent`: its tags and performers with
  // ids, and its aliases.
  function reviewKey(r, ent) {
    var s = r.sign, v = r.url, low = spaceKey(v).toLowerCase(), f = /^f\+?:(.+)$/.exec(s);
    var idOf = function (l) { var x = (l || []).filter(function (y) { return y && spaceKey(y.name).toLowerCase() === low; })[0]; return x ? String(x.id) : ''; };
    if (s === 'tag+') return (v = idOf(ent && ent.tags)) ? 'tag:' + v : '';
    if (s === 'perf+') return (v = idOf(ent && ent.performers)) ? 'performer:' + v : '';
    if (s === 'a~') {
      var own = ((ent && (ent.alias_list || ent.aliases)) || []).filter(function (a) { return spaceKey(a).toLowerCase() === low; })[0];
      return own ? C.noteKey('alias', own) : '';
    }
    if (f) return NOTE_KEYS[f[1]] || f[1];
    var K = { 'tag-': '-tag', 'perf-': '-performer', '+': 'url', '-': '-url', 'a+': 'alias', 'a-': '-alias', 'title+': 'alttitle' }[s];
    return K ? C.noteKey(K, v) : s === 'img' ? 'image' : s === 'desc' ? 'description' : '';
  }
  // The marks a review keeps in its reason slot, never a note: `kept empty`, `placeholder?`.
  function isMark(v) { var r = spaceKey(v); return r === KEPT_EMPTY || r === 'placeholder?'; }
  // The reviews on an entity, each with its reason: its note where its key has one, else the review's own - a mark, a value the
  // entity no longer names, or a reason written before the reasons moved.
  // A reason edited since its review - its note written later - dates the review then (the user, 2026-11-17: "Manual Synchronize
  // Variants: Editing a reason should update the review date to now"): Scene Variants' sync, which keeps the newer of two, takes it.
  function reviewsOf(cf, ent) {
    var list = reviewedOf((cf || {})[REVIEWED]), byKey = {};
    C.notesOf((cf || {})[NOTES]).list.forEach(function (n) { byKey[n.key] = n; });
    list.forEach(function (r) {
      var k = isMark(r.reason) ? '' : reviewKey(r, ent);
      if (!k || !hasOwn(byKey, k)) return;
      r.reason = byKey[k].note;
      if (byKey[k].date && byKey[k].date > (r.date || '')) r.date = byKey[k].date;
    });
    return list;
  }
  // A note alone keeps a list value only here as a Keep does (the user, 2026-11-18: "Should a note alone keep a tag?" - "Yes"; "The
  // main issue is the disctinction between reviews and notes. Do we really need to make that disctinction"): a note is a Keep's reason
  // already. A tag, a performer, an alias, a URL - a field's Keep stays a review: it holds the box's value it was kept against.
  var NOTE_KEEPS = { 'tag+': 1, 'perf+': 1, 'a+': 1, '+': 1 };
  // `ent`'s keeps against `box` by a note alone, where no review in `list` keeps the value: `{ box, sign, url, date, reason, note: true }`
  // each, read only - never written to the review field. A value the box has too is matched first wherever one is read.
  function noteKeeps(cf, ent, box, list) {
    var notes = {}, have = {}, out = [];
    C.notesOf((cf || {})[NOTES]).list.forEach(function (n) { notes[n.key] = n; });
    (list || []).forEach(function (r) { if (r.box === box) have[r.sign + '|' + spaceKey(r.url).toLowerCase()] = true; });
    var add = function (sign, v) {
      var k = reviewKey({ sign: sign, url: v }, ent), n = k && notes[k];
      if (!n || !spaceKey(n.note) || isMark(n.note) || have[sign + '|' + spaceKey(v).toLowerCase()]) return;
      out.push({ box: box, sign: sign, url: v, date: n.date || '', reason: n.note, note: true });
    };
    ((ent && ent.tags) || []).forEach(function (x) { if (x && x.name) add('tag+', x.name); });
    ((ent && ent.performers) || []).forEach(function (x) { if (x && x.name) add('perf+', x.name); });
    ((ent && (ent.alias_list || ent.aliases)) || []).forEach(function (a) { if (typeof a === 'string') add('a+', a); });
    ((ent && ent.urls) || []).forEach(function (u) { add('+', u); });
    return out;
  }
  // Every keep to read on an entity: its reviews, then the notes' keeps against each stash-box it records an entry from.
  function keepsOf(cf, ent) {
    var list = reviewsOf(cf, ent);
    Object.keys(officialEntryOf((cf || {})[OFFICIAL_ENTRY]).map).forEach(function (b) { list = list.concat(noteKeeps(cf, ent, b, list)); });
    return list;
  }
  // The review field written with `list` - `reviewsOf`'s, changed - and the notes field with it: each reason into its note, dated as
  // its review is - today when typed, the review's own day when one written before is moved - and out of the review; one emptied in
  // its box (`cleared`) takes the note off; one `gone` - a Drop Review of a list value's Keep, which its note alone would keep - its note
  // taken off and nothing written. A review dropped otherwise: a Dismiss takes
  // its note with it, nothing being kept off any more; a Keep's stays, its value still here and the note still saying why (Q6). Its
  // custom_fields input and the undo of it.
  function reviewPatch(cf, list, ent) {
    var had = hasOwn(cf, REVIEWED), rest = reviewedRest(had ? cf[REVIEWED] : ''), input = {}, back = {};
    var parsed = C.notesOf(cf[NOTES]), notes = parsed.list, keys = [], touched = false;
    var noteOn = function (k) { return notes.filter(function (n) { return n.key === k; })[0]; };
    var set = function (k, t, day) { notes = C.noteSet(notes, k, t, day || today()); touched = true; };
    var same = function (a, b) { return a.box === b.box && a.sign === b.sign && spaceKey(a.url) === spaceKey(b.url); };
    // A Keep of a list value dropped (`gone`): its note taken off too - a note alone keeps it (`NOTE_KEEPS`) - and nothing written.
    var out = list.map(function (r) {
      var k = isMark(r.reason) ? '' : reviewKey(r, ent), t = spaceKey(r.reason), n = k && noteOn(k);
      if (!k) return r.gone ? null : r;
      keys.push(k);
      if (t && (!n || n.note !== t)) set(k, t, r.date);
      else if (!t && r.cleared && n) set(k, '');
      return r.gone ? null : { box: r.box, sign: r.sign, url: r.url, date: r.date, reason: '' };
    }).filter(Boolean);
    reviewsOf(cf, ent).forEach(function (b) {
      if (!/-$/.test(b.sign) || list.some(function (r) { return same(r, b); })) return;
      var k = reviewKey(b, ent);
      if (k && keys.indexOf(k) === -1 && noteOn(k)) set(k, '');
    });
    var add = function (o, f, v) { if (v === undefined) (o.remove = o.remove || []).push(f); else (o.partial = o.partial || {})[f] = v; };
    add(input, REVIEWED, out.length || rest ? reviewedText(out, rest) : undefined);
    add(back, REVIEWED, had ? cf[REVIEWED] : undefined);
    if (touched) {
      var txt = C.notesText(notes, parsed.rest), hadN = hasOwn(cf, NOTES);
      if (txt || hadN) add(input, NOTES, txt || undefined);
      add(back, NOTES, hadN ? cf[NOTES] : undefined);
    }
    return { input: input, back: back };
  }
  // What a Drop Review does with the review's reason, said in its tooltip.
  function reasonFate(pin) {
    if (!pin.reason || isMark(pin.reason)) return '';
    var why = ' Its reason or source, "' + C.tipEsc(pin.reason) + '", ';
    return why + (/-$/.test(pin.sign) || NOTE_KEEPS[pin.sign] ? 'goes with it' + (NOTE_KEEPS[pin.sign] ? ', an annotation keeping the value as the review does' : '') +
      '; Undo History keeps it.' : 'stays, an annotation on the value in `' + NOTES + '` still saying why it is here.');
  }
  // A Take on a Reviewed line takes its review off with the value: `list` without it, or null when it is gone already.
  function withoutPin(list, provider, pin) {
    // By `spaceKey`, as `batchOne` matches: a review tidied since the scan still matches (review 2026-10-24).
    var left = list.filter(function (r) { return !(r.box === provider && r.sign === pin.sign && spaceKey(r.url) === spaceKey(pin.value)); });
    return left.length === list.length ? null : left;
  }
  // Whether a scene's review would hold a line on scene `sc` as it stands: a Keep on what it has, a Dismiss on what it lacks, a
  // field's - which holds the stash-box's value - where the scene's own differs from it, or is empty for one kept empty (the user,
  // 2026-11-13: "The drift score is now 0, but I still cannot sync the reviewed info from one scene to its promo variant": it held on
  // the same value as the stash-box's, where there is no line) - lent to Scene Variants, which carries a review to a variant it applies
  // to (the user, 2026-11-12: "Could SVR synchronize the reasons that match?", "Go ahead"). `sc`: tags and performers with names, urls,
  // custom_fields, fields; a field it was not read with, never.
  // The stash-box's value a Keep Field pins: a cut's title by the stash-box's own, as its full scene's, so Scene Variants carries one
  // review that holds both (the user, 2026-11-13: "creating a flip-flop after running Sync SVR then Compare SBS").
  function pinThere(d) { return d.label === 'Title' && d.postfix ? d.boxTitle : d.there; }
  function reviewApplies(r, sc) {
    var has = function (list, v) { var k = spaceKey(v).toLowerCase(); return (list || []).some(function (x) { return spaceKey(x).toLowerCase() === k; }); };
    var names = function (l) { return (l || []).map(function (x) { return x && x.name; }); };
    if (!r || !sc) return false;
    if (r.sign === 'tag+' || r.sign === 'tag-') return has(names(sc.tags), r.url) === (r.sign === 'tag+');
    if (r.sign === 'perf+' || r.sign === 'perf-') return has(names(sc.performers), r.url) === (r.sign === 'perf+');
    if (r.sign === '+' || r.sign === '-') return has(sc.urls, r.url) === (r.sign === '+');
    // The stash-box's title as recorded on the scene, where it is: a review only one of its forms holds (the user, 2026-11-13: a
    // Synchronize then a Compare "creating a flip-flop ... I get back to the same point over and over").
    var rec = sceneRecordOf(sc.custom_fields || {}, r.box), boxTitle = rec && str(rec.title) ? spaceKey(str(rec.title)).toLowerCase() : '';
    if (r.sign === 'title+') {
      // Never the scene's own title nor the stash-box's: the compare lists neither as only here.
      var k = spaceKey(r.url).toLowerCase();
      if (k === spaceKey(str(sc.title)).toLowerCase() || (boxTitle && k === boxTitle)) return false;
      return has(altTitlesOf((sc.custom_fields || {})[ALT_TITLES]), r.url);
    }
    if (r.sign.slice(0, 2) === 'f:') {
      var input = r.sign.slice(2);
      if (!hasOwn(sc, input)) return false;
      var empty = sc[input] == null || String(sc[input]).trim() === '';
      // A title's holds the stash-box's own title, a cut's too (`vRaw`): never one with Scene Variants' postfix.
      if (input === 'title' && boxTitle && spaceKey(r.url).toLowerCase() !== boxTitle) return false;
      return r.reason === KEPT_EMPTY ? empty : !empty && spaceKey(fieldPin(input, sc[input])) !== spaceKey(r.url);
    }
    return false;
  }
  function reviewedRest(v) {
    return trim(String(v == null ? '' : v).replace(new RegExp(REVIEW_RE.source, 'g'), '').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s*,[\s,]*/g, ', '));
  }
  // A short fingerprint of a text (FNV-1a, 32 bits, hex): a kept description holds while the stash-box's text keeps it.
  var PRINTED_FIELDS = { tattoos: 1, piercings: 1, details: 1 };   // kept by fingerprint: their text can run long
  function fieldPin(input, there) { return PRINTED_FIELDS[input] ? textPrint(there) : str(there); }
  // The reason of a review kept on a field empty here: it holds that Missing here line alone, never a Different one.
  var KEPT_EMPTY = 'kept empty';
  // The field a review is of, by its sign.
  function pinLabel(p) {
    var fin = /^f\+?:/.test(p.sign) ? p.sign.slice(p.sign.indexOf(':') + 1) : '', f = fin ? fieldByInput(fin) : null;
    return /^tag[+-]$/.test(p.sign) ? 'Tag' : /^perf[+-]$/.test(p.sign) ? 'Performer' : p.sign === 'title+' ? 'Alternate Title' : p.sign === 'img' ? 'Image' : p.sign === 'desc' ? 'Description' : p.sign.charAt(0) === 'a' ? 'Alias'
      : fin ? (f ? f.label : fin) : 'URL';
  }
  function textPrint(v) {
    var hsh = 0x811c9dc5, s = String(v == null ? '' : v);
    for (var i = 0; i < s.length; i++) { hsh ^= s.charCodeAt(i); hsh = Math.imul(hsh, 0x01000193) >>> 0; }
    return ('0000000' + hsh.toString(16)).slice(-8);
  }
  function today() {
    var d = new Date(), two = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }
  // How old a review is (the user, 2026-11-01), by three limits in days from the settings: the color of its words, the Age row's boxes.
  // A review only says it was looked at then; a value that changed since is a stale review whatever its age.
  var AGE_LEVELS = [{ key: 'recent', label: 'Recent' }, { key: 'mild', label: 'Mildly old' }, { key: 'old', label: 'Old' },
    { key: 'obsolete', label: 'Likely obsolete' }, { key: 'undated', label: 'No date' }];
  var AGE_KEYS = ['a3ReviewRecentDays', 'a4ReviewMildlyOldDays', 'a5ReviewOldDays'], AGE_DAYS = [90, 180, 365], AGE_MAX_DAYS = 36500;
  // Only an empty box, or text that is no number, means the default; limits out of order are read in order.
  function ageLimitsOf(raw) {
    return AGE_KEYS.map(function (k, i) {
      var v = raw ? raw[k] : null, n = v == null || String(v).trim() === '' ? NaN : Math.round(Number(v));
      return isFinite(n) ? Math.max(0, Math.min(AGE_MAX_DAYS, n)) : AGE_DAYS[i];
    }).sort(function (a, b) { return a - b; });
  }
  // Whole days from `date` to today, by the calendar; null for no date or one no calendar has. A date ahead of today counts as today's.
  function ageDays(date) {
    var day = function (v) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; }, t = day(date);
    if (!isFinite(t) || new Date(t).toISOString().slice(0, 10) !== date) return null;
    return Math.max(0, Math.round((day(today()) - t) / 86400000));
  }
  function ageLevel(date, limits) {
    var d = ageDays(date);
    return d === null ? 4 : d <= limits[0] ? 0 : d <= limits[1] ? 1 : d <= limits[2] ? 2 : 3;
  }
  function ageRange(i, limits) {
    return i === 0 ? 'up to ' + plural(limits[0], 'day') + ' old' : i < 3 ? (limits[i - 1] + 1) + ' to ' + limits[i] + ' days old'
      : i === 3 ? 'over ' + plural(limits[2], 'day') + ' old' : 'with no date';
  }
  // A review's dated words in three, `say` putting the date where its sentence wants it: the verdict in a result color - dismissed
  // Bad; kept, validated or recorded Good; a possible placeholder neither - the date's words, which alone wear the color of the
  // review's age, and the rest plain (the user, 2026-11-23: "dismissed on" and "kept on" both read green, the age's).
  function ageWords(p) {
    var whole = p.say(p.date ? ' on ' + p.date : ''), cut = p.say('\u0001').split('\u0001');
    return { whole: whole, verdict: cut[0], cls: /^dismissed/.test(cut[0]) ? 'sbs-v-bad' : /^reviewed/.test(cut[0]) ? null : 'sbs-v-good',
      when: whole.slice(cut[0].length, whole.length - cut[1].length), rest: cut[1] };
  }
  // Puts the parts `marked` where the words `phrase` of a line stand: the one part they are in split around them. Parts already marked are left alone.
  function agePart(l, phrase, marked) {
    var out = [], hit = false;
    (l.parts || [[l.text, null]]).forEach(function (x) {
      var at = hit || x[1] ? -1 : x[0].indexOf(phrase);
      if (at === -1) { out.push(x); return; }
      hit = true;
      if (at) out.push([x[0].slice(0, at), null]);
      marked.forEach(function (m) { out.push(m); });
      if (at + phrase.length < x[0].length) out.push([x[0].slice(at + phrase.length), null]);
    });
    if (hit) l.parts = out;
  }
  // ── A difference shown once (SVR's diff, its units finer) ───────────────────
  // Two values both sides hold, shown once: what only this library has on red, what only the
  // stash-box has on green, the text both share in the accent blue, cut to its context - the hover box holds the
  // whole. A unit is a word or one punctuation mark, with the spaces after it, so a comma changed is marked alone.
  var DIFF_TOKEN_CAP = 400;   // beyond this the middle is one replacement, not a diff
  var DIFF_EDGE = 30;         // characters of shared text kept at either end
  var DIFF_GAP = 60;          // a shared run longer than this is cut in the middle
  // A letter or digit: Latin, Greek, Cyrillic, Hebrew, Arabic, Devanagari, Thai, kana, Han and Hangul (TagHarmonizer's
  // ranges: the lint's ES2017 has no \p{L}). A unit is a run of them, or one other mark, with the spaces after it.
  var DIFF_LETTERS = 'A-Za-z0-9\\u0300-\\u036f\\u1e00-\\u1eff\\u00c0-\\u024f\\u0370-\\u03ff\\u0400-\\u04ff\\u0590-\\u05ff\\u0600-\\u06ff\\u0900-\\u097f\\u0e00-\\u0e7f\\u3040-\\u30ff\\u3400-\\u9fff\\uac00-\\ud7af';
  var DIFF_UNIT = new RegExp('[' + DIFF_LETTERS + ']+\\s*|[^' + DIFF_LETTERS + '\\s]\\s*', 'gu'), DIFF_WORD = new RegExp('[' + DIFF_LETTERS + ']', 'u');
  function diffTokens(t) { return String(t == null ? '' : t).match(DIFF_UNIT) || []; }
  // Two units are the same when they differ only in the spaces after them: the last word has none.
  function diffKey(t) { return String(t).replace(/\s+$/, ''); }
  // The longest common subsequence of what is left once the shared head and tail are off: `[op, text]`, op -1
  // only here, 0 both - with this library's own spelling of it third - 1 only there.
  function diffMiddle(a, b) {
    var n = a.length, m = b.length, i, j, len = [], rev = [], out = [];
    if (!n && !m) return [];
    if (!n) return [[1, b.join('')]];
    if (!m) return [[-1, a.join('')]];
    if (n > DIFF_TOKEN_CAP || m > DIFF_TOKEN_CAP) return [[-1, a.join('')], [1, b.join('')]];
    // Each unit's key once, not per cell: a long description is up to DIFF_TOKEN_CAP squared cells (review 2026-10-24).
    var ka = a.map(diffKey), kb = b.map(diffKey);
    for (i = 0; i <= n; i++) {
      len[i] = [];
      for (j = 0; j <= m; j++) {
        len[i][j] = !i || !j ? 0 : ka[i - 1] === kb[j - 1] ? len[i - 1][j - 1] + 1 : Math.max(len[i - 1][j], len[i][j - 1]);
      }
    }
    i = n; j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && ka[i - 1] === kb[j - 1]) { rev.push([0, b[j - 1], a[i - 1]]); i--; j--; }
      else if (j > 0 && (i === 0 || len[i][j - 1] >= len[i - 1][j])) { rev.push([1, b[j - 1]]); j--; }
      else { rev.push([-1, a[i - 1]]); i--; }
    }
    for (i = rev.length - 1; i >= 0; i--) {
      var last = out[out.length - 1];
      if (last && last[0] === rev[i][0]) { last[1] += rev[i][1]; if (last[0] === 0) last[2] += rev[i][2]; }
      else out.push(rev[i].slice());
    }
    return out;
  }
  // Shared text is context: enough to place a change, the rest an ellipsis.
  function diffContext(text, first, last) {
    if (first && last) return text;
    if (first) return text.length > DIFF_EDGE ? '…' + text.slice(text.length - DIFF_EDGE) : text;
    if (last) return text.length > DIFF_EDGE ? text.slice(0, DIFF_EDGE) + '…' : text;
    return text.length <= DIFF_GAP ? text : text.slice(0, DIFF_EDGE) + ' … ' + text.slice(text.length - DIFF_EDGE);
  }
  // The diff, here to there - or null: a side empty, nothing shared to anchor on, or nothing apart but spaces.
  function valueDiffOps(here, there) {
    var A = diffTokens(here), B = diffTokens(there), p = 0, q = 0, ops = [];
    if (!A.length || !B.length) return null;
    while (p < A.length && p < B.length && diffKey(A[p]) === diffKey(B[p])) p++;
    while (q < A.length - p && q < B.length - p && diffKey(A[A.length - 1 - q]) === diffKey(B[B.length - 1 - q])) q++;
    if (p) ops.push([0, B.slice(0, p).join(''), A.slice(0, p).join('')]);
    diffMiddle(A.slice(p, A.length - q), B.slice(p, B.length - q)).forEach(function (o) { ops.push(o); });
    if (q) ops.push([0, B.slice(B.length - q).join(''), A.slice(A.length - q).join('')]);
    if (!ops.some(function (o) { return o[0] === 0 && DIFF_WORD.test(o[1]); }) || !ops.some(function (o) { return o[0] !== 0; })) return null;
    return ops;
  }
  // Every piece of a value diffed on the black ground (`sbs-diffval`), its changed runs in ink.
  var DIFF_CLASS = { '-1': 'sbs-del sbs-diffrun sbs-diffval', 0: 'sbs-same sbs-diffval', 1: 'sbs-add sbs-diffrun sbs-diffval' };
  // The shared run before a deletion ends in this library's own spaces, so a comma gone stands where it stood:
  // `outdoors, in`, never `outdoors , in`.
  function sharedText(ops, i) {
    return ops[i + 1] && ops[i + 1][0] === -1 ? ops[i][1].replace(/\s*$/, /\s*$/.exec(ops[i][2])[0]) : ops[i][1];
  }
  // A changed run's spaces after it left outside its mark: a marked `, ` reads as a dash.
  function runParts(text, cls) {
    var m = /^([\s\S]*?)(\s*)$/.exec(text);
    return m[1] && m[2] ? [[m[1], cls], [m[2], 'sbs-diffval']] : [[text, cls]];
  }
  // The line's view: shared runs cut to context; a removal and the insertion replacing it apart by an arrow.
  function valueDiffParts(ops) {
    var parts = [];
    ops.forEach(function (o, i) {
      var text = o[0] === 0 ? diffContext(sharedText(ops, i), i === 0, i === ops.length - 1) : o[1];
      if (o[0] === -1 && ops[i + 1] && ops[i + 1][0] === 1) {
        parts.push([text.replace(/\s+$/, ''), DIFF_CLASS[-1]], [' \u2192 ', 'sbs-arrow sbs-diffval']);
        return;
      }
      runParts(text, DIFF_CLASS[o[0]]).forEach(function (x) { parts.push(x); });
    });
    return parts;
  }
  // One side whole, in its own spelling, what only it has marked: a value short enough to show both of.
  function sideParts(ops, side) {
    return ops.filter(function (o) { return o[0] === 0 || o[0] === side; })
      .reduce(function (all, o) { return all.concat(o[0] === 0 ? [[side < 0 ? o[2] : o[1], 'sbs-diffval']] : runParts(o[1], DIFF_CLASS[o[0]])); }, []);
  }
  // The hover box's view: the whole text, the changes marked in it, shared text plain.
  function valueDiffFullParts(ops) {
    return ops.reduce(function (all, o, i) { return all.concat(o[0] === 0 ? [[sharedText(ops, i), 'sbs-diffval']] : runParts(o[1], DIFF_CLASS[o[0]])); }, []);
  }
  // Both sides of a value on its line: short enough, both whole, what only one has marked; longer, one diff from this library's
  // to the stash-box's, the hover box (`full`) holding it whole.
  function sidesView(ops, head, label, here, there, boxName, tail) {
    if (Math.max(here.length, there.length) <= DIFF_GAP) {
      return { parts: [[head + ': "', null]].concat(sideParts(ops, -1), [['" ', null], ['here', 'sbs-key-here'], [', "', null]],
        sideParts(ops, 1), [['" ', null], ['on ' + boxName, 'sbs-key-there'], [tail, null]]),
        tip: '# In ((red)): only this library\'s ' + label.toLowerCase() + ' has it\nIn ((green)): only **' + C.tipEsc(boxName) + '**\'s; the rest both share.' };
    }
    return { parts: [[head + ' (', null], ['here', 'sbs-key-here'], [' → ', null], [boxName, 'sbs-key-there'], ['): ', null]]
      .concat(valueDiffParts(ops), tail ? [[tail, null]] : []),
      full: [[label + ', this library\'s to ' + boxName + '\'s - ', 'sbs-difflegend'], ['only here', DIFF_CLASS[-1]], [', ', 'sbs-difflegend'],
        ['only on ' + boxName, DIFF_CLASS[1]], ['; the rest both share.\n', 'sbs-difflegend']].concat(valueDiffFullParts(ops)) };
  }
  // One box for the page, fixed, above the dialog; the line's own `title` cannot color anything.
  var DIFF_TIP_ID = 'sbs-difftip';
  function diffTipOpen(node, parts) {
    var box = document.getElementById(DIFF_TIP_ID), host = document.body || document.documentElement;
    if (!box) { box = el('div', 'sbs-difftip'); box.id = DIFF_TIP_ID; }
    box.textContent = '';
    parts.forEach(function (x) { box.appendChild(x.node || el('span', x[1] || null, x[0])); });
    if (host.lastChild !== box) host.appendChild(box);   // last, so a dialog opened after it does not paint over it
    box.className = 'sbs-difftip sbs-difftip-open';
    if (!node.getBoundingClientRect || !box.getBoundingClientRect) return;
    var a = node.getBoundingClientRect(), b = box.getBoundingClientRect(), vw = window.innerWidth || 1024, vh = window.innerHeight || 768;
    var top = a.bottom + 6;
    if (top + b.height > vh - 8) top = Math.max(8, a.top - b.height - 6);
    box.style.top = top + 'px';
    box.style.left = Math.min(Math.max(8, a.left), Math.max(8, vw - b.width - 8)) + 'px';
  }
  function diffTipClose() {
    var box = document.getElementById(DIFF_TIP_ID);
    if (box) box.className = 'sbs-difftip';
  }
  function diffTip(node, parts) {
    function open() { diffTipOpen(node, typeof parts === 'function' ? parts() : parts); }
    node.addEventListener('mouseenter', open);
    node.addEventListener('mouseleave', diffTipClose);
    node.addEventListener('focus', open);
    node.addEventListener('blur', diffTipClose);
  }
  // A date only more precise on one side - `1985` or `1985-09` against `1985-09-12` - is which side has more,
  // the part both share and what the fuller adds. Stash keeps a date's precision, so `1985-09` reads back so.
  var DATE_FORM = /^\d{4}(-\d\d){0,2}$/;
  // A date known only to its year is often written as its 1 January or 1 July (the user, 2026-10-23): which side's
  // may be a placeholder - 'here', 'there', 'both' or ''.
  var PLACEHOLDER_DATE = /^\d{4}-0[17]-01$/;
  function placeholderOf(here, there) {
    var h = PLACEHOLDER_DATE.test(here), t = PLACEHOLDER_DATE.test(there);
    return h && t ? 'both' : h ? 'here' : t ? 'there' : '';
  }
  function placeholderTip(side, here, there, boxName) {
    return '# Placeholder?\n' + (side === 'both' ? 'Both dates' : side === 'here' ? 'This library\'s "' + C.tipEsc(here) + '"' : '**' + C.tipEsc(boxName) + '**\'s "' + C.tipEsc(there) + '"') +
      ' may be a placeholder: a date known only to its year is often written as its 1 January or 1 July.';
  }
  // Only this library's date may be a placeholder, the box's of the same year: Take <Field> ticked (the user, 2026-11-06: "If same
  // year alone on stashbox: pretick [Take Date]" - any date of that year, as agreed).
  function sameYear(d) { return d.kind === 'different' && d.placeholder === 'here' && d.here.slice(0, 4) === d.there.slice(0, 4); }
  var PLACEHOLDER_PARTS = [[' - ', null], ['Placeholder?', 'sbs-placeholder']];
  function precisionTip(label, here, there, pr, boxName) {
    var Q = C.tipEsc, whose = pr.side === 'there' ? '**' + Q(boxName) + '**\'s' : 'this library\'s';
    return '# This library\'s ' + label.toLowerCase() + ' is "' + Q(here) + '", **' + Q(boxName) + '**\'s "' + Q(there) + '"\nThe same as far as both go, ' + whose +
      ' adding the ' + (pr.added.length > 3 ? 'month and day' : pr.common.length + pr.added.length === 10 ? 'day' : 'month') +
      '.\n\nBlue: the part both share; ((' + (pr.side === 'there' ? 'green' : 'red') + ')): what ' + whose + ' adds.';
  }
  function morePrecise(here, there) {
    if (!DATE_FORM.test(here) || !DATE_FORM.test(there) || here.length === there.length) return null;
    var short = here.length < there.length ? here : there, long = short === here ? there : here;
    return long.slice(0, short.length + 1) !== short + '-' ? null
      : { side: long === there ? 'there' : 'here', common: short, added: long.slice(short.length) };
  }
  // A URL's form set aside: http or https, a leading `www.`, the host's case and a trailing `/` - so
  // "http://www.Site.com/x/" here and "https://site.com/x" there are one URL, written two ways.
  var URL_PARTS = /^\s*(?:(?:https?:)?\/\/)?([^/?#]*)(.*?)\/*\s*$/i;
  function urlKey(u) {
    var m = URL_PARTS.exec(String(u));
    return m[1].toLowerCase().replace(/^www\./, '') + m[2];
  }
  function hostOf(u) { return URL_PARTS.exec(String(u))[1].toLowerCase().replace(/^www\./, ''); }
  // A performer's entry carries its disambiguation in square brackets; a tag's is its name alone.
  function officialValue(t, r) {
    return str(r.name) + (t.key === 'performers' && str(r.disambiguation) ? ' [' + str(r.disambiguation) + ']' : '');
  }
  function officialParts(t, v) {
    var m = t.key === 'performers' ? /^(.*?) \[([^\]]*)\]$/.exec(v) : null;
    return m ? { name: m[1], disambiguation: m[2] } : { name: v, disambiguation: '' };
  }
  var PERFORMER_FIELDS = [
    { label: 'Name', here: function (e) { return e.name; }, there: function (r) { return r.name; } },
    { label: 'Disambiguation', here: function (e) { return e.disambiguation; }, there: function (r) { return r.disambiguation; } },
    { label: 'Alias', list: true, fold: true, here: function (e) { return e.alias_list; }, there: function (r) { return aliasesOf(r.aliases, r.name); } },
    { label: 'Gender', input: 'gender', fold: true, here: function (e) { return e.gender; }, there: function (r) { return r.gender; } },
    { label: 'Birthdate', input: 'birthdate', date: true, here: function (e) { return e.birthdate; }, there: function (r) { return r.birth_date; } },
    { label: 'Death Date', input: 'death_date', date: true, here: function (e) { return e.death_date; }, there: function (r) { return r.death_date; } },
    { label: 'Ethnicity', input: 'ethnicity', fold: true, here: function (e) { return e.ethnicity; }, there: function (r) { return titleCase(r.ethnicity); } },
    { label: 'Country', input: 'country', here: function (e) { return e.country; }, there: function (r) { return r.country; } },
    { label: 'Eye Color', input: 'eye_color', fold: true, here: function (e) { return e.eye_color; }, there: function (r) { return titleCase(r.eye_color); } },
    { label: 'Hair Color', input: 'hair_color', fold: true, here: function (e) { return e.hair_color; }, there: function (r) { return titleCase(r.hair_color); } },
    { label: 'Height', input: 'height_cm', here: function (e) { return e.height_cm; }, there: function (r) { return r.height > 0 ? r.height : ''; } },
    { label: 'Measurements', input: 'measurements', here: function (e) { return e.measurements; }, there: function (r) { return measurements(r.measurements); } },
    { label: 'Fake Tits', input: 'fake_tits', fold: true, here: function (e) { return e.fake_tits; }, there: function (r) { return titleCase(r.breast_type); } },
    { label: 'Career Start', input: 'career_start', here: function (e) { return e.career_start; }, there: function (r) { return r.career_start_year; } },
    { label: 'Career End', input: 'career_end', here: function (e) { return e.career_end; }, there: function (r) { return r.career_end_year; } },
    { label: 'Tattoos', input: 'tattoos', here: function (e) { return e.tattoos; }, there: function (r) { return bodyMods(r.tattoos); } },
    { label: 'Piercings', input: 'piercings', here: function (e) { return e.piercings; }, there: function (r) { return bodyMods(r.piercings); } },
    { label: 'URL', list: true, input: 'urls', here: function (e) { return e.urls; }, there: function (r) { return (r.urls || []).map(function (u) { return u.url; }); } },
  ];
  // Never the parent: a stash-box category is not this library's hierarchy.
  var TAG_FIELDS = [
    { label: 'Name', here: function (e) { return e.name; }, there: function (r) { return r.name; } },
    { label: 'Description', input: 'description', here: function (e) { return e.description; }, there: function (r) { return r.description; } },
    { label: 'Alias', list: true, fold: true, here: function (e) { return e.aliases; }, there: function (r) { return aliasesOf(r.aliases, r.name); } },
  ];

  // A studio's parent is compared by name, as the tagger shows it - one linked to the box's parent is the same (`sidsOf`); the
  // image apart (`compareImages`).
  var STUDIO_FIELDS = [
    { label: 'Name', here: function (e) { return e.name; }, there: function (r) { return r.name; } },
    { label: 'Alias', list: true, fold: true, here: function (e) { return e.aliases; }, there: function (r) { return aliasesOf(r.aliases, r.name); } },
    { label: 'Parent', fold: true, here: function (e) { return e.parent_studio ? e.parent_studio.name : ''; },
      there: function (r) { return r.parent ? r.parent.name : ''; } },
    { label: 'URL', list: true, input: 'urls', here: function (e) { return e.urls; }, there: function (r) { return (r.urls || []).map(function (u) { return u.url; }); } },
  ];
  // A scene's fields as Stash's scene scrape maps them; its studio, duration, tags, performers and cover apart (`sceneDiffs`).
  var SCENE_FIELDS = [
    { label: 'Title', input: 'title', here: function (e) { return e.title; }, there: function (r) { return r.title; } },
    { label: 'Date', input: 'date', date: true, here: function (e) { return e.date; }, there: function (r) { return r.date; } },
    // Compared only where both sides were asked for it (`both`): each names the field to a side that has it (`prodReady`).
    { label: 'Production Date', input: 'production_date', date: true, both: true, here: function (e) { return e.production_date; }, there: function (r) { return r.production_date; } },
    { label: 'Code', input: 'code', here: function (e) { return e.code; }, there: function (r) { return r.code; } },
    { label: 'Director', input: 'director', here: function (e) { return e.director; }, there: function (r) { return r.director; } },
    { label: 'Details', input: 'details', here: function (e) { return e.details; }, there: function (r) { return r.details; } },
    { label: 'URL', list: true, input: 'urls', here: function (e) { return e.urls; }, there: function (r) { return (r.urls || []).map(function (u) { return u.url; }); } },
  ];
  var SCENE_URL = SCENE_FIELDS.filter(function (f) { return f.label === 'URL'; })[0];
  // Taken as the studio here linked to the box's (the line's `studioId`); kept by the box's name.
  var SCENE_STUDIO = { label: 'Studio', input: 'studio_id', fold: true, here: function (e) { return e.studio ? e.studio.name : ''; },
    there: function (r) { return r.studio ? r.studio.name : ''; } };
  // Never taken - a duration is the file's own - only kept: the first file's against the box's.
  var SCENE_DURATION = { label: 'Duration', input: 'duration', noTake: true, here: function (e) { var l = fileLengths(e); return l.length ? clock(l[0]) : ''; },
    there: function (r) { return lengthText(durationsOf(r)); } };
  // A review's field by its input: a performer's or a scene's.
  var INPUT_FIELDS = PERFORMER_FIELDS.concat(SCENE_FIELDS, [SCENE_STUDIO, SCENE_DURATION]).filter(function (f) { return f.input && !f.list; });
  function fieldByInput(input) { return INPUT_FIELDS.filter(function (f) { return f.input === input; })[0] || null; }
  // By Field's fields: one value each - a performer's or scene's, a tag's description, a studio's or scene's image; a line on none is on "none".
  var BY_FIELD = INPUT_FIELDS.map(function (f) { return f.label; }).concat(['Description', 'Image']);
  function fieldOf(l) { return l.d && BY_FIELD.indexOf(l.d.label) !== -1 ? l.d.label : 'none'; }

  var TYPES = [
    { key: 'performers', label: 'Performer', plural: 'Performers', route: '/performers/', fields: PERFORMER_FIELDS,
      find: 'findPerformers', list: 'performers', remote: 'findPerformer', merges: true, aliases: 'alias_list',
      filter: 'performer_filter', update: 'performerUpdate', input: 'PerformerUpdateInput',
      sel: 'id name disambiguation alias_list gender birthdate death_date ethnicity country eye_color hair_color height_cm ' +
        'measurements fake_tits career_start career_end tattoos piercings urls custom_fields stash_ids { endpoint stash_id } updated_at',
      // What a scene's lines take of a performer (`sceneContext`, `recordKeysOf`), read alone while Performers is not compared.
      narrow: 'id name disambiguation alias_list custom_fields stash_ids { endpoint stash_id } updated_at',
      remoteSel: 'id name disambiguation aliases gender birth_date death_date ethnicity country eye_color hair_color height ' +
        'measurements { band_size cup_size waist hip } breast_type career_start_year career_end_year ' +
        'tattoos { location description } piercings { location description } urls { url } deleted merged_into_id' },
    // A stash-box tag has no merge pointer: a merged one reads as deleted.
    { key: 'tags', label: 'Tag', plural: 'Tags', route: '/tags/', fields: TAG_FIELDS, find: 'findTags', list: 'tags',
      remote: 'findTag', merges: false, aliases: 'aliases', filter: 'tag_filter', update: 'tagUpdate', input: 'TagUpdateInput',
      sel: 'id name description aliases custom_fields parents { id } stash_ids { endpoint stash_id } updated_at',
      remoteSel: 'id name description aliases deleted' },
    // A stash-box studio has no merge pointer either; its first image is the one Stash's tagger takes.
    { key: 'studios', label: 'Studio', plural: 'Studios', route: '/studios/', fields: STUDIO_FIELDS, find: 'findStudios',
      list: 'studios', remote: 'findStudio', merges: false, aliases: 'aliases', filter: 'studio_filter', update: 'studioUpdate',
      input: 'StudioUpdateInput', images: true,
      sel: 'id name aliases urls image_path custom_fields parent_studio { id name } stash_ids { endpoint stash_id } updated_at',
      remoteSel: 'id name aliases urls { url } parent { id name } images { url width height } deleted' },
    // A linked scene (the user, 2026-11-04, 2026-11-05): every field compared (`sceneDiffs`), its cover as a studio's image is. Only
    // the scenes linked to the chosen box are read - by a stash-id, or a partial by Scene Variants' field (`partialSids`) - its title
    // under `name` too; a stash-box scene has no merge pointer. Read by its stash-id, never by a fingerprint; its fingerprints'
    // durations and submissions are read for the Duration Diagnostic section alone (`lengthsReview`), never a hash.
    { key: 'scenes', label: 'Scene', plural: 'Scenes', route: '/scenes/', fields: SCENE_FIELDS, find: 'findScenes', list: 'scenes', scenes: true,
      remote: 'findScene', merges: false, filter: 'scene_filter', update: 'sceneUpdate', input: 'SceneUpdateInput', images: true,
      sel: 'id name: title title code date details director urls files { basename duration width height size video_codec frame_rate bit_rate } ' +
        'paths { screenshot } studio { id name } tags { id name } performers { id name } groups { group { name } } rating100 organized play_count o_counter ' +
        'custom_fields stash_ids { endpoint stash_id } updated_at',
      remoteSel: 'id title code date details director urls { url } studio { id name } tags { id name } performers { as performer { id name } } duration ' +
        'fingerprints { duration submissions } images { url width height } deleted' },
  ];
  var TYPE_BY = {};
  TYPES.forEach(function (t) { TYPE_BY[t.key] = t; });

  // ── A scene's Production Date, where both sides have it ───────────────────
  //
  // A newer Stash keeps a scene's production date beside its release date, and a stash-box of late does too (the user,
  // 2026-11-28: "Can we add production date to SBS", then "go ahead with your four picks"). A side that does not know the field
  // refuses any request naming it, so each is asked first - this Stash through Core's `hasField`, a box by its own schema, once
  // a page - and the field is named only to a side that has it, and to a box only where this Stash has it too: a date nothing
  // here could take is not read. Where either lacks it there is no line, no ring and nothing said.
  var PROD = 'production_date';
  var _prodHere = false, _boxProd = {}, _boxHas = {};
  function prodReady(box) {
    // COMPAT: a Core with no `hasField`, where no Stash is taken to have the field (since GTTxCore 6.62.0); remove when the Core floor is 6.62.0.
    var here = typeof C.hasField === 'function' ? C.hasField('Scene', PROD) : Promise.resolve(false);
    return here.then(function (yes) {
      _prodHere = !!yes;
      var sc = TYPE_BY.scenes;
      if (_prodHere && sc.sel.indexOf(' ' + PROD) === -1) sc.sel += ' ' + PROD;
      if (!_prodHere || !box || !box.endpoint) return false;
      if (!hasOwn(_boxProd, box.endpoint)) {
        _boxProd[box.endpoint] = boxRequest(box, 'query SBSBoxFields { __type(name: "Scene") { fields { name } } }').then(function (d) {
          return ((((d || {}).__type) || {}).fields || []).some(function (f) { return f.name === PROD; });
        }, function () { delete _boxProd[box.endpoint]; return false; });   // not answered: the next run asks again
      }
      return _boxProd[box.endpoint];
    }).then(function (yes) {
      if (box && box.endpoint) _boxHas[box.endpoint] = !!yes;
      return !!yes;
    });
  }
  // What a box is asked of an entry: the type's own selection, and a scene's production date where that box has one.
  function remoteSelOf(t, box) { return t.remoteSel + (t.scenes && box && _boxHas[box.endpoint] ? ' ' + PROD : ''); }

  // What differs, field by field: `missing` (empty here, set there), `different`, `only` (set here,
  // empty there - never something a sync would clear). An alias the entity here is named by is no
  // alias it lacks: the stash-box's old name for a renamed entry, most often. A URL on both sides
  // written two ways (`urlKey`) is a "URL form" line for each form here not the stash-box's - `dup` when
  // the stash-box's form is here too.
  function compare(fields, here, there) {
    var out = [];
    fields.forEach(function (f) {
      if (f.both && !(hasOwn(here, f.input) && hasOwn(there, f.input))) return;
      if (f.list) {
        var url = f.label === 'URL';
        var key = function (v) { return url ? urlKey(v) : f.fold ? spaceKey(v).toLowerCase() : v; };
        var mine = {}, theirs = {}, forms = {};
        if (f.fold) mine[key(str(here.name))] = str(here.name);
        (f.here(here) || []).map(str).filter(Boolean).forEach(function (v) { mine[key(v)] = v; (forms[key(v)] = forms[key(v)] || []).push(v); });
        (f.there(there) || []).map(str).filter(Boolean).forEach(function (v) { if (!hasOwn(theirs, key(v))) theirs[key(v)] = v; });
        Object.keys(theirs).forEach(function (k) {
          if (!hasOwn(mine, k)) out.push({ label: f.label, kind: 'missing', there: theirs[k], field: f });
          // An alias on both sides, its capitals otherwise: one line, never the entity's name.
          // Apart in spacing alone it is no line: the tidy without asking writes it so.
          else if (f.label === 'Alias' && spaceKey(mine[k]) !== spaceKey(theirs[k]) && k !== key(str(here.name))) {
            out.push({ label: 'Alias', kind: 'different', here: mine[k], there: theirs[k], caseOnly: true });
          }
          else if (url) {
            forms[k].forEach(function (v) {
              if (v !== theirs[k]) out.push({ label: 'URL form', kind: 'different', here: v, there: theirs[k], field: f, dup: forms[k].indexOf(theirs[k]) !== -1 });
            });
          }
        });
        Object.keys(mine).forEach(function (k) {
          // Their name is no alias this entity has only here: Keep Name puts it there.
          if (!hasOwn(theirs, k) && !(f.fold && (k === key(str(here.name)) || k === key(str(there.name))))) {
            out.push({ label: f.label, kind: 'only', here: mine[k] });
          }
        });
        if (f.label === 'Alias') splitAliases(out, f, there);
        return;
      }
      var h = str(f.here(here)), t = str(f.there(there));
      if (!h && !t) return;
      if (!h) out.push({ label: f.label, kind: 'missing', there: t, field: f, raw: f.there(there) });
      else if (!t) out.push({ label: f.label, kind: 'only', here: h, field: f });
      else if (f.fold ? h.toLowerCase() !== t.toLowerCase() : h !== t) {
        out.push({ label: f.label, kind: 'different', here: h, there: t, field: f, raw: f.there(there), precise: f.date ? morePrecise(h, t) : null,
          placeholder: f.date ? placeholderOf(h, t) : '' });
      }
    });
    return out;
  }

  // The entry a link stands for now: itself, or where a merge took it, followed `MERGE_HOPS` far.
  // `status` says what the stash-box did with it; `target` is what to compare against, if anything.
  // `remote` holds one type's entries by lower-case id: undefined unread, null not found.
  function resolveEntry(t, sid, remote) {
    var r = remote[sid];
    if (r === undefined) return { status: 'unread' };
    if (r === null) return { status: 'missing' };
    if (t.merges && r.merged_into_id) {
      var cur = r, last = r.merged_into_id;
      for (var hop = 0; hop < MERGE_HOPS && cur && cur.merged_into_id; hop++) { last = cur.merged_into_id; cur = remote[String(last).toLowerCase()]; }
      // `unreadId`: the hop that was not read, which need not be the first (review 2026-11-03).
      return { status: 'merged', target: cur && !cur.deleted && !cur.merged_into_id ? cur : null, into: cur || null,
        intoId: r.merged_into_id, unread: cur === undefined, unreadId: cur === undefined ? last : null, onward: !!(cur && cur.merged_into_id) };
    }
    if (r.deleted) return { status: 'deleted' };
    return { status: 'ok', target: r };
  }

  // A merge's note: where it went, and why nothing is compared where there is no target - never read, gone there too, or
  // merged on past `MERGE_HOPS` (review 2026-11-02: an unread target was said to be gone).
  function mergeNote(at, boxName) {
    return 'merged on ' + boxName + ' into ' + (at.into ? '"' + at.into.name + '" ' : '') + at.intoId +
      (at.target ? ' - compared with that one' : at.unread ? (String(at.unreadId) === String(at.intoId) ? ' - which was not read, so nothing is compared'
        : ' - merged on into ' + at.unreadId + ', which was not read, so nothing is compared')
        : at.onward ? ' - merged on again past ' + MERGE_HOPS + ' hops, so nothing is compared' : ' - which is gone too');
  }

  // ── The stash-box itself ──────────────────────────────────────────────────
  //
  // Asked from the page, with the key from Stash's own settings, sent only to the endpoint it
  // belongs to. The page may reach it because this plugin's .yml lists it under `csp: connect-src`.
  function boxBase(box) { return String(box.endpoint || '').replace(/\/graphql\/?$/, ''); }
  function boxQuery(t, ids, box) {
    return 'query SBSRead { ' + ids.map(function (id, i) {
      return 'e' + i + ': ' + t.remote + '(id: ' + JSON.stringify(id) + ') { ' + remoteSelOf(t, box) + ' }';
    }).join(' ') + ' }';
  }
  function BoxError(message, kind, wait) {
    this.message = message;
    this.kind = kind;     // 'reach', 'refused', 'busy', 'answer'
    this.wait = wait;
  }
  // **Reads only, ever**: a stash-box is never sent a mutation - no edit, draft, vote or fingerprint is
  // submitted from here. Anything but one `query` is refused before it leaves the page - and any `#`: stripped as a
  // comment, one inside a string hid the rest of its line from the check, and none of ours holds one (review 2026-11-02).
  function readOnlyQuery(query) {
    var q = String(query || '');
    return q.indexOf('#') === -1 && /^\s*query\b/.test(q) && !/\b(mutation|subscription)\b/.test(q);
  }
  function boxRequest(box, query) {
    var sent;
    if (!readOnlyQuery(query)) return Promise.reject(new BoxError('refused: only reads are ever sent to a stash-box', 'answer'));
    try {
      sent = fetch(box.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ApiKey: box.api_key },
        body: JSON.stringify({ query: query }) });
    } catch (e) { sent = Promise.reject(e); }
    return sent.then(function (resp) {
      if (resp.status === 429) {
        var after = parseInt(resp.headers && resp.headers.get ? resp.headers.get('Retry-After') : '', 10);
        throw new BoxError('too many requests', 'busy', after > 0 ? after * 1000 : RETRY_MS);
      }
      if (resp.status === 401 || resp.status === 403) throw new BoxError('refused the API key (HTTP ' + resp.status + ')', 'refused');
      if (!resp.ok) throw new BoxError('answered HTTP ' + resp.status, 'answer');
      return resp.json();
    }, function (e) {
      throw new BoxError(e && e.message ? e.message : String(e), 'reach');
    }).then(function (json) {
      // An id the stash-box does not have comes back null, not as an error: an error is the request's.
      if (json && json.errors && json.errors.length && !json.data) {
        throw new BoxError(json.errors.map(function (x) { return x.message; }).join('; '), 'answer');
      }
      // Some entries answered, some failed: a null among them is a failure, not "the box has none" (`_errors`).
      var data = (json && json.data) || {};
      if (json && json.errors && json.errors.length) data._errors = json.errors.map(function (x) { return x.message; }).join('; ');
      return data;
    });
  }

  // ── The cache: each stash-box entry kept in this browser for Cache Duration in Days ─
  //
  // A Rescan reads again only what the cache does not hold fresh, so the stash-box is asked once a
  // fortnight, not on every press; Refresh Cache Now reads one box's entries again at once. Kept by endpoint, type and id;
  // an entry the box does not have is kept too (as null). Never the key. Where the browser keeps
  // no IndexedDB (a private window), every entry is read from the box, as before.
  var CACHE_DB = 'gttx-sbs-cache', CACHE_STORE = 'entries', CACHE_DAYS = 14, DAY_MS = 86400000;
  // The setting Cache Duration in Days, 7 to 365, clamped (the user, 2026-11-25: "Make the default SBS cache duration 14 days instad
  // of 7. Make 7 the minimum."); a number under 7 stored before reads as 7.
  // Declared STRING, as Tag Bundle Clipboard's count is: a NUMBER box shows 0 when nothing is stored.
  // Only an empty box, or text that is no number, means the default.
  var CACHE_KEY = 'a1CacheDays', CACHE_MIN_DAYS = 7, CACHE_MAX_DAYS = 365;
  // The rings' colors in an Edit tab (the user, 2026-11-08: "#00ff7b for a match"; 2026-11-10: "Ring on What Nearly Matches or Supports
  // the Stash-Box ... Default #ffff00, a yellow", the kept ring "Default #ff6c52, a vivid orange"); anything but `#rrggbb` is the default.
  // `b1RingCaseColor` is the near ring's key, named for the first ring it held, so a color stored there stays; the kept ring's key is its
  // own, so no color stored for another ring stands in for its orange.
  // The ring on what is only here (the user, 2026-11-16: "another color (blue or violet) for only here" - "Go ahead" to a violet): blue is
  // Stash's focus glow on the box being typed in, and links. A light mauve since (the user, 2026-11-17: "Violet to #b3a9fe: No need to
  // auto-upgrade" - a color saved in the dialog stays). White since (the user, 2026-11-18: "I think the mauve should be defaulted to #FFFF
  // instead. Looks less distracting and is more visible on the pills ring"): on the page, a value only here reads as Stash's own text.
  var RING_BOX_DEFAULT = '#00ff7b', RING_NEAR_DEFAULT = '#ffff00', RING_KEPT_DEFAULT = '#ff6c52', RING_ONLY_DEFAULT = '#ffffff';
  var FIX_FORMS_KEY = 'a2FixUrlForms';
  var DEFAULTS = {
    a1CacheDays: String(CACHE_DAYS),
    a2FixUrlForms: true,
    a2bListUnlinked: true,
    a2cShowEntityButton: true,
    a2dMarkDetails: false,
    a2eEditColors: true,
    a2fKeptMarkFields: true,
    a2gKeptMarkPills: true,
    a3ReviewRecentDays: String(AGE_DAYS[0]),
    a4ReviewMildlyOldDays: String(AGE_DAYS[1]),
    a5ReviewOldDays: String(AGE_DAYS[2]),
    a6RingBoxColor: RING_BOX_DEFAULT,
    a8LengthMinSubmissions: '1',
    a9LengthWithinSeconds: '20',
    b0LengthWithinPercent: '10',
    b4LengthMostSubmissionsFactor: '3',
    b5DriftMatchPercent: '10',
    b6DriftMismatchPercent: '30',
    b1RingCaseColor: RING_NEAR_DEFAULT,
    b2RingKeptColor: RING_KEPT_DEFAULT,
    b3RingOnlyColor: RING_ONLY_DEFAULT,
  };
  // Every setting's default, for Core's Reset to Default Settings.
  C.settingDefaults(PLUGIN_ID, function () { return DEFAULTS; });
  function cacheDaysOf(raw) {
    var n = raw == null || String(raw).trim() === '' ? NaN : Math.round(Number(raw));
    return isFinite(n) ? Math.max(CACHE_MIN_DAYS, Math.min(CACHE_MAX_DAYS, n)) : CACHE_DAYS;
  }
  function cacheDays() {
    return C.pluginConfig(true).then(function (d) {
      return cacheDaysOf(((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {})[CACHE_KEY]);
    }, function () { return CACHE_DAYS; });
  }
  // Fix URL Forms Without Asking: on unless turned off - never set reads as on, its default.
  function fixFormsOf(raw) { return raw == null ? DEFAULTS.a2FixUrlForms : raw === true || raw === 'true'; }
  function fixForms() {
    return C.pluginConfig(true).then(function (d) {
      return fixFormsOf(((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {})[FIX_FORMS_KEY]);
    }, function () { return DEFAULTS.a2FixUrlForms; });
  }
  // List Tags and Performers Not Linked to the Stash-Box as Only Here: on unless turned off - one setting for both (the user,
  // 2026-11-12: "Make both ... The same setting. On by default"), a key of its own, so the off its two before were seeded with
  // does not carry over.
  function unlinkedTags() {
    return C.pluginConfig(true).then(function (d) {
      var raw = ((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {}).a2bListUnlinked;
      return raw == null ? DEFAULTS.a2bListUnlinked : raw === true || raw === 'true';
    }, function () { return DEFAULTS.a2bListUnlinked; });
  }
  var unlinkedPerfs = unlinkedTags;
  // Show the Compare With Stash-Box... Button on Entity Pages: on unless turned off. Asked each tick, so from Core's shared answer: a page at rest asks nothing.
  function entityButtonOn() {
    return C.pluginConfig().then(function (d) {
      var raw = ((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {}).a2cShowEntityButton;
      return raw == null ? DEFAULTS.a2cShowEntityButton : raw === true || raw === 'true';
    }, function () { return DEFAULTS.a2cShowEntityButton; });
  }
  // Show Colors in Edit Forms: on unless turned off; from Core's shared answer, as `entityButtonOn`.
  function editColorsOn() {
    return C.pluginConfig().then(function (d) {
      var raw = ((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {}).a2eEditColors;
      return raw == null ? DEFAULTS.a2eEditColors : raw === true || raw === 'true';
    }, function () { return DEFAULTS.a2eEditColors; });
  }
  // Show Colors in Detail Pages (and File Info Tab): off unless turned on (the user, 2026-11-17: "OFF by default"); as `entityButtonOn`.
  function detailMarksOn() {
    return C.pluginConfig().then(function (d) {
      var raw = ((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {}).a2dMarkDetails;
      return raw == null ? DEFAULTS.a2dMarkDetails : raw === true || raw === 'true';
    }, function () { return DEFAULTS.a2dMarkDetails; });
  }
  function lengthLimits() {
    return C.pluginConfig(true).then(function (d) {
      return useDrift(lengthLimitsOf(((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {})));
    }, function () { return lengthLimitsOf(null); });
  }
  function reviewLimits() {
    return C.pluginConfig(true).then(function (d) {
      return ageLimitsOf(((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {}));
    }, function () { return ageLimitsOf(null); });
  }
  C.showDefaults(PLUGIN_ID, function () { return DEFAULTS; });
  var _cacheDb = null;
  function cacheDb() {
    if (_cacheDb) return _cacheDb;
    _cacheDb = new Promise(function (ok, no) {
      var idb = window.indexedDB;
      if (!idb) { no(new Error('no IndexedDB')); return; }
      var r = idb.open(CACHE_DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(CACHE_STORE, { keyPath: 'k' }); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { no(r.error); };
    });
    _cacheDb.then(null, function () { _cacheDb = null; });
    return _cacheDb;
  }
  // An entry is kept under the query that read it (`selSig` of `remoteSel`): a field added to a query reads every entry again, never
  // serves one read without it (the user, 2026-11-05: 0.43's scene entries, kept four days, held no duration or image under 0.44).
  function cacheKey(box, t, sid) { return box.endpoint + '|' + t.key + (t.remoteSel ? '@' + selSig(remoteSelOf(t, box)) : '') + '|' + sid; }
  function selSig(q) { var h = 0; for (var i = 0; i < q.length; i++) h = (h * 31 + q.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function idbAsk(req) {
    return new Promise(function (ok, no) {
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { no(req.error); };
    });
  }
  // `{ key: { at, v } }` for this box's entries younger than `days`; a failure rejects, and the
  // run reads every entry from the box.
  function cacheRead(box, days) {
    var head = box.endpoint + '|', fresh = Date.now() - days * DAY_MS;
    return cacheDb().then(function (db) {
      return idbAsk(db.transaction(CACHE_STORE, 'readonly').objectStore(CACHE_STORE).getAll());
    }).then(function (rows) {
      var out = {};
      (rows || []).forEach(function (r) { if (r && String(r.k).indexOf(head) === 0 && r.at > fresh) out[r.k] = r; });
      return out;
    });
  }
  // Settled when the transaction is: a put refused fails it.
  function txDone(tx) {
    return new Promise(function (ok, no) {
      tx.oncomplete = function () { ok(); };
      tx.onerror = tx.onabort = function () { no(tx.error || new Error('the cache write was aborted')); };
    });
  }
  function cachePut(box, t, entries) {
    var at = Date.now();
    return cacheDb().then(function (db) {
      var tx = db.transaction(CACHE_STORE, 'readwrite'), st = tx.objectStore(CACHE_STORE);
      Object.keys(entries).forEach(function (sid) { st.put({ k: cacheKey(box, t, sid), at: at, v: entries[sid] }); });
      return txDone(tx);
    });
  }
  // One type's entries forgotten by id, so the next scan asks the box for them alone.
  function cacheForget(box, t, sids) {
    return cacheDb().then(function (db) {
      var tx = db.transaction(CACHE_STORE, 'readwrite'), st = tx.objectStore(CACHE_STORE), done = txDone(tx);
      sids.forEach(function (sid) { st.delete(cacheKey(box, t, sid)); });
      return done;
    });
  }

  // ── Studio images: a fingerprint of each side ─────────────────────────────
  //
  // Stash's image is the page's own; the stash-box's is read only where its host lets a page read its
  // pixels (CORS), else it is not compared and the summary says so. Each drawn at 8 x 8 and laid on
  // mid-gray in grays - a logo's transparent part is gray, so white lettering and black lettering both
  // keep their shape (on white, a white logo was blank and its bits were noise) - a bit per pixel above
  // the mean: two images whose 64 bits differ in more than `IMAGE_BITS` are different. Each is first drawn
  // at its own shape, `IMAGE_DRAW` px on its long side, and trimmed to what is not its background - an
  // empty margin, or a frame of the corners' color - so a margin or a padded copy is no difference, and an
  // SVG drawn straight at 8 px no longer samples otherwise than a large PNG (StashDB's 18videoz logo, the
  // user's own as a PNG: 10 of 64 that way, 3 trimmed; 120 of the user's logos with a 10% margin added:
  // 86 called different before, 11 after; 7,140 pairs of different logos called the same: 30 before, 14
  // after - measured 2026-10-16). A new logo still shows; a re-encode, a resize or a margin does not.
  var IMAGE_BITS = 12;
  var IMAGE_DRAW = 128;
  // The image line's numbers in words (the user, 2026-11-07: "What means '30 of 64 differ, over 12'").
  function fingerprintNote(dist) {
    return 'Their fingerprints differ in ' + dist + ' of 64 bits: each picture trimmed of its background and shrunk to 8 x 8 grays, ' +
      'a bit for each square brighter than the picture\'s average. More than ' + IMAGE_BITS + ' is a different picture; ' + IMAGE_BITS +
      ' or fewer, the same one resized or saved again.';
  }
  var IMAGE_MS = 20000;   // how long one picture may take to be read before it counts as not compared
  var IMAGE_LANES = 4;
  var RECORD_LANES = 4;   // entities written at once by a record or an Apply (`record`)
  function averageHash(rgba) {
    var g = [], sum = 0;
    for (var i = 0; i < 64; i++) {
      var a = rgba[i * 4 + 3] / 255;
      var v = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) * a + 128 * (1 - a);
      g.push(v);
      sum += v;
    }
    return g.map(function (gray) { return gray > sum / 64 ? 1 : 0; });
  }
  function capitals(s) {
    var n = 0, x = String(s);
    for (var i = 0; i < x.length; i++) if (x.charAt(i) !== x.charAt(i).toLowerCase()) n++;
    return n;
  }
  function inSecs(ms) { return (ms / 1000).toFixed(1) + ' s'; }
  function hamming(a, b) {
    var n = 0;
    for (var i = 0; i < 64; i++) if (a[i] !== b[i]) n++;
    return n;
  }
  // IMAGE_DRAW on a picture's long side, its shape kept.
  function drawSize(nw, nh) {
    var k = IMAGE_DRAW / Math.max(nw || IMAGE_DRAW, nh || IMAGE_DRAW);
    return [Math.max(1, Math.round((nw || IMAGE_DRAW) * k)), Math.max(1, Math.round((nh || IMAGE_DRAW) * k))];
  }
  // A picture's fingerprint from what is drawn of it at w x h, on canvases read back on the CPU (`willReadFrequently`):
  // its part that is not background, shrunk to 8 x 8.
  function hashOf(source, w, h) {
    var big = document.createElement('canvas');
    big.width = w;
    big.height = h;
    var bx = big.getContext('2d', { willReadFrequently: true });
    bx.drawImage(source, 0, 0, w, h);
    var r = trimBox(bx.getImageData(0, 0, w, h).data, w, h);
    var c = document.createElement('canvas');
    c.width = 8;
    c.height = 8;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(big, r.x, r.y, r.w, r.h, 0, 0, 8, 8);
    return averageHash(x.getImageData(0, 0, 8, 8).data);
  }
  // A raster decoded and shrunk off the page's thread (`createImageBitmap` - once whole for its size, once to it, at
  // high quality), so only IMAGE_DRAW pixels are drawn on it. Drawing the full picture there, decoded or not, held a page
  // with a GPU for a minute over some 650 studios (the user, 2026-10-17); and a picture against a 37% copy of itself
  // came out different 19 times in 585 this way, 50 drawn on the page. An SVG has no bitmap of its own: it is drawn.
  function bitmapBits(url, seen) {
    var blob, size;
    return fetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.blob();
    }).then(function (b) {
      if (seen) seen(b.type || '');
      if (/svg/i.test(b.type)) throw new Error('an SVG');
      blob = b;
      return window.createImageBitmap(blob);
    }).then(function (whole) {
      size = drawSize(whole.width, whole.height);
      if (whole.close) whole.close();
      return window.createImageBitmap(blob, { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: 'high' });
    }).then(function (bmp) {
      try { return hashOf(bmp, size[0], size[1]); } finally { if (bmp.close) bmp.close(); }
    });
  }
  function drawBits(url) {
    return new Promise(function (res, rej) {
      var img = new window.Image();
      img.crossOrigin = 'anonymous';
      // Decoded before it is drawn: off the page's thread, where a draw would decode it on it.
      img.onload = function () {
        (typeof img.decode === 'function' ? img.decode().then(null, function () { /* drawn as it is */ }) : Promise.resolve()).then(function () {
          try { var size = drawSize(img.naturalWidth, img.naturalHeight); res(hashOf(img, size[0], size[1])); } catch (e) { rej(e); }
        });
      };
      img.onerror = function () { rej(new Error('the image could not be read here')); };
      img.src = url;
    });
  }
  // The part of a picture that is not its background: on a transparent picture (a corner mostly clear) what
  // is not clear, else what is not the corners' color. The whole picture when nothing stands out.
  function trimBox(d, w, h) {
    var at = function (i, j) { return (j * w + i) * 4; };
    var cs = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
    var clear = cs.some(function (k) { return d[k + 3] < 128; });
    var bg = [0, 1, 2].map(function (ch) { return cs.reduce(function (t, k) { return t + (d[k + ch] || 0); }, 0) / 4; });
    var x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (var j = 0; j < h; j++) {
      for (var i = 0; i < w; i++) {
        var k = at(i, j);
        var on = d[k + 3] >= 32 && (clear || Math.abs(d[k] - bg[0]) + Math.abs(d[k + 1] - bg[1]) + Math.abs(d[k + 2] - bg[2]) > 48);
        if (on) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
      }
    }
    return x1 < 0 ? { x: 0, y: 0, w: w, h: h } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  // An SVG the browser will not let the page read back once drawn - one holding a <foreignObject>, as
  // Adobe Illustrator writes for its own reopening - is read as text and drawn again without it: the
  // drawing itself is in the paths beside it.
  function withoutForeignObject(svg) {
    return String(svg).replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '').replace(/<foreignObject\b[^>]*\/>/gi, '');
  }
  // One that will not load as a picture at all - StashDB's own "White Ghetto" logo did not, 2026-10-16 -
  // is fetched once and drawn from that copy, an SVG without its <foreignObject>.
  function imageBits(url, seen) {
    var bitmap = typeof window.createImageBitmap === 'function' && typeof fetch === 'function'
      ? bitmapBits(url, seen) : Promise.reject(new Error('no bitmaps here'));
    return bitmap.then(null, function () { return pictureBits(url); });
  }
  function pictureBits(url) {
    return drawBits(url).then(null, function (e) {
      if (!e || typeof fetch !== 'function') throw e;
      var svg = false;
      return fetch(url).then(function (r) {
        if (!r.ok) throw e;
        svg = /svg/i.test((r.headers && r.headers.get && r.headers.get('content-type')) || '') || /\.svg(\?|$)/i.test(url);
        return svg ? r.text() : r.blob();
      }, function () { throw e; }).then(function (body) {
        if (!svg && e.name === 'SecurityError') throw e;   // a raster the browser would not read back: no copy reads better
        // The copy as a data: address - Stash's page allows `img-src data: *`, never blob:, so a blob: copy was refused.
        if (svg) return drawBits('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(withoutForeignObject(body)));
        if (!window.FileReader) throw e;
        return new Promise(function (res, rej) {
          var fr = new window.FileReader();
          fr.onload = function () { res(fr.result); };
          fr.onerror = function () { rej(e); };
          fr.readAsDataURL(body);
        }).then(drawBits);
      });
    });
  }
  // Stash draws a default picture for a studio with none, and says so in the address.
  function hasImageHere(e) { return !!e.image_path && !/[?&]default=true/.test(e.image_path); }
  function imageThere(r) { return r && r.images && r.images[0] ? r.images[0].url : ''; }
  // A review no longer holding its line: what each side has now - a field's two values, quoted where short - so the line
  // says which moved (the user, 2026-10-23: the review's "Black", "Mixed Black" here, "Mixed" on StashDB).
  function staleNow(p, e, target, imgVerdict) {
    if (p.sign.slice(0, 3) === 'f+:') {
      var o = fieldByInput(p.sign.slice(3));
      return o && { only: true, quote: !PRINTED_FIELDS[o.input], here: str(o.here(e)), there: str(o.there(target)) };
    }
    if (p.sign.slice(0, 2) === 'f:') {
      var f = fieldByInput(p.sign.slice(2));
      if (!f) return null;
      var h = str(f.here(e)), th = str(f.there(target));
      // A kept median that moved, the entry still stating no Duration field: no two values to set side by side.
      if (f === SCENE_DURATION && !th && /^median /.test(spaceKey(p.url))) return null;
      // `asKept`: the stash-box's still as the review kept it - the line it held is gone for another reason (the user, 2026-12-01, of a
      // title kept and unchanged: "Why is it stale?").
      return { quote: !PRINTED_FIELDS[f.input], here: h, there: th, same: f.fold ? h.toLowerCase() === th.toLowerCase() : h === th, what: 'text', empty: p.reason === KEPT_EMPTY,
        asKept: !!th && spaceKey(p.url) === spaceKey(fieldPin(f.input, th)) };
    }
    if (p.sign === 'desc') return { here: str(e.description), there: str(target.description), same: str(e.description) === str(target.description), what: 'text', empty: p.reason === KEPT_EMPTY };
    if (p.sign === 'img') return { there: imageThere(target), same: imgVerdict === 'same', what: 'picture' };
    return null;
  }
  function staleTail(n, boxName) {
    var q = function (v) { return v ? '"' + v + '"' : 'none'; };
    if (n.only) return (n.quote ? '; now ' + q(n.here) + ' here, ' + q(n.there) + ' on ' + boxName : '') + ' - ' +
      (n.there ? boxName + ' has one now' : n.here ? 'changed here since' : 'taken off here since');
    if (n.empty && n.here && !n.same) return n.quote ? '; now ' + q(n.here) + ' here, set since it was kept empty' : ' - set here since it was kept empty';
    var kept = !n.asKept ? '' : !n.here ? 'emptied here since' : boxName + '\'s is as kept; its line is no longer listed';
    if (n.quote) {
      return '; now ' + (n.same ? q(n.here) + ' here and on ' + boxName + ' - the same now'
        : q(n.here) + ' here, ' + q(n.there) + ' on ' + boxName + ' - ' + (kept || boxName + (n.there ? '\'s has changed' : '\'s has been removed')));
    }
    return ' - ' + (n.same ? 'the same now' : !n.there ? boxName + ' has none now' : kept || boxName + '\'s ' + n.what + ' has changed');
  }

  // ── Styles ────────────────────────────────────────────────────────────────

  // A breathing ring on Core's keyframes, as Core's own (`breatheCss` there): the green ring's opacity alone moves, on a `::after`,
  // which the compositor runs with no repaint - an animated box-shadow repainted the whole dialog each frame (the user, 2026-11-13:
  // "SBS - Compare feels noticeably more slugguish to react and Apply"). `inset`: the element's border widths, negated.
  function breatheCss(sel, inset) {
    return sel + '{position:relative;box-shadow:0 0 0 2px var(--gttx-fg,#f5f8fa);}' + sel + '::after{content:"";position:absolute;inset:' + (inset || '0') +
      ';border-radius:inherit;box-shadow:0 0 0 3px #28a745;pointer-events:none;animation:gttx-breathe 1s ease-in-out infinite;}';
  }
  var CSS =
    // The row under a scene's tab strip, as its siblings' (Tag Bundle Clipboard's `.tbc-src-row`): with a Core that shares one row
    // among the plugins, this class is on that row too.
    '.sbs-src-row{display:flex;flex-wrap:wrap;column-gap:.5rem;row-gap:.25rem;margin:.5rem 0;}' +
    // The shared dialog chrome, identical to the siblings' (`.tests/style.test.js` pins it).
    '.sbs-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.sbs-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.sbs-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.sbs-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.sbs-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.sbs-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.sbs-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    // The summary in the filter rows' size, its whole text on hover (the user, 2026-11-11: "shrink the font of the header ... with a
    // tooltip it could be read with a regular font size"; "don't do a cut").
    '.sbs-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.sbs-progress.sbs-progress-sum{font-size:var(--gttx-fs-body,.8rem);}' +
    '.sbs-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    '.sbs-line{white-space:pre-wrap;word-break:break-word;}' +
    // The old entries' question breathes until answered, as a stale Rescan does (the user, 2026-11-13: "Question to Reread Cache should
    // have an attention grabing Glow effect"), Core's keyframes.
    '.sbs-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    '.sbs-ERROR{color:var(--gttx-error,#ff7373);} .sbs-WARN{color:var(--gttx-highlight,#ffc107);} .sbs-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.sbs-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.sbs-foot button{margin-right:.5rem;}' +
    // A line two columns - the entity, then its stash-boxes, each apart - with a rule under it (the user, 2026-12-08: "The lines should be
    // more readable with some better spacing").
    '.sbs-log.sbs-sevrows{font-family:inherit;}.sbs-sevsame{color:var(--gttx-highlight,#ffc107);}' +
    '.sbs-sevrow{display:grid;grid-template-columns:minmax(14rem,36%) minmax(0,1fr);column-gap:1.25rem;padding:6px .25rem 6px 1.6rem;line-height:21px;' +
    'overflow-wrap:anywhere;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.sbs-sevrow.sbs-sevnone{display:block;}.sbs-sevbox{display:inline-block;margin-right:1.75rem;}.sbs-sevgroup{padding:.35rem 0;}.sbs-sevmin{margin:0 .1rem;}' +
    '.sbs-sevbar{display:flex;gap:.5rem;align-items:center;}.sbs-sevpick{margin:0;display:flex;gap:.5rem;align-items:center;}.sbs-sevmore{margin:.4rem 0 .4rem 1.6rem;}.sbs-recordbox.sbs-sevtick{margin:0 8px 0 0;vertical-align:-2px;}.sbs-sevtag{width:16rem;max-width:100%;}.sbs-foot .sbs-sevnonebtn{margin-left:auto;}' +
    '.sbs-hidden{display:none !important;}' +
    // The list laid out on its own in the dialog's fixed height, so a count changed above or below it lays out no line - 35 to
    // 12 ms a tick at 200,000 lines (the user, 2026-11-13: "Sure. Do it.").
    '.sbs-modal.sbs-tall{height:88vh;}.sbs-modal.sbs-tall .sbs-log{contain:strict;}' +
    '.sbs-modal.sbs-narrow{width:min(58rem,94vw);}' +
    '.sbs-pickbody{padding:.75rem 1rem;display:flex;flex-direction:column;gap:.5rem;}' +
    '.gttx-tipbox{display:none;position:fixed;left:0;top:0;z-index:2010;' +
    'width:20rem;max-width:90vw;padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);' +
    'border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;' +
    'white-space:pre-wrap;pointer-events:none;text-align:left;font-family:inherit;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-tipbox.gttx-tip-open{display:block;}' +
    '.gttx-tipbox img{display:block;width:100%;max-height:14rem;object-fit:contain;' +
    'margin-bottom:.4rem;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    // ── This dialog's own: one heading per type, one block per entity, one line per field ──
    '.sbs-modal .sbs-log{line-height:18px;}' +
    '.sbs-typehead{font-weight:600;margin:8px 0 2px;color:var(--gttx-fg2,#d6dee4);}' +
    '.sbs-enthead{margin:6px 0 0;overflow-wrap:anywhere;}' +
    '.sbs-enthead>*{margin-right:8px;}' +
    '.sbs-twinwarn{color:var(--gttx-highlight,#ffc107);}' +
    '.sbs-twinnote{margin-left:8px;font-size:var(--gttx-fs-strong,.85rem);}' +
    // A difference: the value diffed on a black ground (`diffval`, SVR's and DSP's), its changed runs (`diffrun`) in ink -
    // red only here, green only there - as the words naming each side, the key; a shared date part in the accent. Nothing
    // struck through, nothing on a tinted ground (the user, 2026-10-24: "bringing the colors on the ink ... make the
    // background black on the entire diff'ed string"): 8.3:1 red, 12:1 green. The hover box holds the whole text.
    '.sbs-del,.sbs-key-here{color:var(--gttx-bad,#ff7b72);}' +
    '.sbs-add,.sbs-key-there{color:var(--gttx-good,#84d68a);}' +
    '.sbs-diffrun{border-radius:2px;}' +
    '.sbs-diffval{background:#000;}' +
    // Plain text on that fixed ground keeps fixed ink, whatever a light theme makes the dialog's text.
    '.sbs-diffval:not(.sbs-del):not(.sbs-add):not(.sbs-same):not(.sbs-arrow){color:#f5f8fa;}' +
    '.sbs-same{color:var(--gttx-accent,#7cc4ff);}' +
    // The arrow between a removal and its replacement, in the Highlighted Text Color (the user, 2026-10-24: "Make the arrow orange").
    '.sbs-arrow{color:var(--gttx-highlight,#ffc107);}' +
    '.sbs-difflegend{color:var(--gttx-muted,#a7b6c2);}' +
    // "Placeholder?" on a date: bold on a faint ground of the Highlighted Text Color, as a Different line is that color already.
    '.sbs-placeholder{color:var(--gttx-highlight,#ffc107);font-weight:600;border-radius:2px;padding:0 2px;' +
    'background:color-mix(in srgb,var(--gttx-highlight,#ffc107) 18%,transparent);}' +
    '.sbs-difftip{display:none;position:fixed;left:0;top:0;z-index:1700;width:min(60rem,90vw);max-height:70vh;overflow:hidden;' +
    'padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border-strong,#425a6b);' +
    'border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;text-align:left;box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.sbs-difftip.sbs-difftip-open{display:block;}' +
    // Sized before they load, so the box is placed by its final size.
    '.sbs-bigpics{display:flex;gap:1rem;white-space:normal;} .sbs-bigpic{flex:1 1 0;min-width:0;}' +
    '.sbs-bigpic img{display:block;width:100%;height:min(22rem,50vh);object-fit:contain;' +
    'background:repeating-conic-gradient(#555 0 25%,#777 0 50%) 0 0/16px 16px;}' +
    '.sbs-bigcap{color:var(--gttx-muted,#a7b6c2);margin-top:.25rem;}' +
    // A line: its actions first, in two columns as wide as each one's widest button over the list (`fitColumns`; until
    // then as wide as what they hold) - a third, on a tag's name or a date that may be a placeholder, under the second - then the text, any pictures under it.
    '.sbs-diff{display:grid;grid-template-columns:var(--sbs-c0,auto) var(--sbs-c1,auto) minmax(12em,1fr);' +
    'align-items:start;padding:0 4px 0 20px;margin:0;}' +
    '.sbs-linetext{grid-column:3;grid-row:1;padding:2px 0;overflow-wrap:anywhere;white-space:pre-wrap;}' +
    '.sbs-diff .sbs-pics{grid-column:3;grid-row:2;}' +
    // Under the covers where a line has them (the user, 2026-11-07: "the Reason Box is overlapping the covers").
    '.sbs-diff .sbs-pics ~ .sbs-reason{grid-row:3;}' +
    '.sbs-slot{display:flex;align-items:center;gap:5px;min-height:22px;padding-right:10px;}' +
    // A scene tag's review reason, under the line's words; Stash's text-input class draws it and Reasons kept dark (the user, 2026-11-09).
    // As wide as its reason, from 22em up to the line's width (the user, 2026-11-11: "The "Inherited from" line is cut too short in
    // the Reason box"): `field-sizing` where the browser has it, else its `size` set by script (`reasonFit`).
    '.sbs-reason{grid-column:3;grid-row:2;justify-self:start;width:auto;min-width:22em;max-width:100%;field-sizing:content;font-size:var(--gttx-fs-small,.75rem);line-height:18px;' +
    'padding:0 4px;margin:1px 0 4px;}' +
    '.sbs-toplog:not(:empty){margin-bottom:.5rem;}' +
    '.sbs-reason:disabled{opacity:.3;cursor:not-allowed;}' +
    // Darker than Stash's text-input fill, a 30% tint the dialog shows through (the user, 2026-11-13: "its contrast with the dialog
    // background color is very poor"): the Reason box and its two siblings, the site note and Reasons Kept.
    'input.sbs-reason.text-input,input.sbs-reason.text-input:focus,input.sbs-sitenote.text-input,input.sbs-sitenote.text-input:focus,' +
    'input.sbs-reasonskept-input.text-input,input.sbs-reasonskept-input.text-input:focus{background-color:var(--gttx-bg,#202b33);}' +
    // A reason - an annotation - in Core's highlight as it is typed, as in a tooltip (the user, 2026-11-19: "In SBS Compare dialogs: Show
    // the annotation text in editbox in highlighted orange"); the hint before it as Stash draws one.
    'input.sbs-reason.text-input,input.sbs-reason.text-input:focus,input.sbs-sitenote.text-input,input.sbs-sitenote.text-input:focus{color:var(--gttx-highlight,#ffc107);}' +
    '.sbs-sitenote{font-size:var(--gttx-fs-small,.75rem);line-height:18px;padding:0 4px;cursor:text;}' +
    '.sbs-badreason{border-color:var(--gttx-bad,#ff7b72) !important;}' +
    '.sbs-keepold{padding-left:18px;font-size:.85em;white-space:nowrap;cursor:pointer;}' +
    '.sbs-keepold.sbs-off{opacity:.3;cursor:not-allowed;}' +
    '.sbs-akadel{color:var(--gttx-bad,#ff7b72);white-space:normal;}' +
    '.sbs-covers{margin:0 0 .5rem;display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;}' +
    // In an Edit tab (the user, 2026-11-04: "the pill outline, solid line for both"; 2026-11-05: "inside the pill"; 2026-11-09: "only
    // in Scene Edit mode"): what matches the stash-box's recorded entry; what nearly matches or supports it; what is kept here unlike
    // it - each color set in UI / UX Customizations (`RING_FIELDS`, put on the page root by `ringColors` once the settings are read, so no
    // default shows first: an unset color draws nothing - the user, 2026-11-17: "The static text in Detail pages are displayed first with
    // default and immediately after with the actual color"). Kept while the box has the focus,
    // inside Stash's blue glow, over Bootstrap's `.form-control:focus{outline:0}` (the user, 2026-11-17: "The Title or Name in Edit
    // Mode should keep the color when it is active").
    '.sbs-ring-box,.sbs-ring-box:focus{outline:2px solid var(--sbs-ring-box);outline-offset:-2px;}' +
    '.sbs-ring-near,.sbs-ring-near:focus{outline:2px solid var(--sbs-ring-near);outline-offset:-2px;}' +
    '.sbs-ring-kept,.sbs-ring-kept:focus{outline:2px solid var(--sbs-ring-kept);outline-offset:-2px;}' +
    '.sbs-ring-only,.sbs-ring-only:focus{outline:2px solid var(--sbs-ring-only);outline-offset:-2px;}' +
    // A value on its own page that a stash-box's recorded entry has otherwise (`detailMarks`): in the color of the ring on what is kept here;
    // one no entry has, in the only-here ring's; a name an entry has as an alias, or an alias its name, in the near ring's.
    '.sbs-dmark,.sbs-dmark a{color:var(--sbs-ring-kept) !important;}' +
    '.sbs-dmark.sbs-dmark-only,.sbs-dmark.sbs-dmark-only a{color:var(--sbs-ring-only) !important;}' +
    '.sbs-dmark.sbs-dmark-near,.sbs-dmark.sbs-dmark-near a{color:var(--sbs-ring-near) !important;}' +
    '.sbs-dmark.sbs-dmark-box,.sbs-dmark.sbs-dmark-box a{color:var(--sbs-ring-box) !important;}' +
    // The sign beside a title or name whose box value is kept here in another field (`heldSign`): a pill in the near ring's color, its
    // words drawn by the style. A scene's above its title, placed where its title is; an entity's after its name, two lines in its line.
    // Stash's line of aliases hidden while its copy shows each one in its color (`aliasCopy`); the copy the line's width, its sections'
    // tooltip on what no alias covers.
    '.sbs-alias-orig{display:none !important;}' +
    '.sbs-alias-line{display:block;}' +
    '.sbs-held{display:inline-block;border:1px solid var(--sbs-ring-near);border-radius:.55em;color:var(--sbs-ring-near);font-weight:600;' +
    'font-style:normal;line-height:1.1;white-space:pre;text-align:center;cursor:default;}' +
    '.scene-header-container{position:relative;}' +
    '.sbs-held-title{position:absolute;z-index:1;font-size:var(--gttx-fs-small,.75rem);padding:.05em .5em;}' +
    '.sbs-held-title::before{content:"Alt=SB";}' +
    '.sbs-held-name{font-size:.3em;padding:.12em .5em;margin-left:1.2em;vertical-align:middle;}' +
    '.sbs-held-name::before{content:"Alias\\A=SB";}' +
    // The studio picker's box: react-select forbids an outline on it (`outline: 0 !important`), so the ring is an inset edge there.
    // A performer's country and a studio's parent likewise.
    '#performer-edit .react-select__control.sbs-ring-box,#studio-edit .react-select__control.sbs-ring-box,' +
    '#scene-edit-details .react-select__control.sbs-ring-box{box-shadow:inset 0 0 0 2px var(--sbs-ring-box);}' +
    '#performer-edit .react-select__control.sbs-ring-kept,#studio-edit .react-select__control.sbs-ring-kept,' +
    '#scene-edit-details .react-select__control.sbs-ring-kept{box-shadow:inset 0 0 0 2px var(--sbs-ring-kept);}' +
    '#performer-edit .react-select__control.sbs-ring-only,#studio-edit .react-select__control.sbs-ring-only{box-shadow:inset 0 0 0 2px var(--sbs-ring-only);}' +
    // A performer card on a scene's Details tab: its ring an edge over the whole card, above its picture, inside its own corners (the
    // user, 2026-11-17: "The ring around performer cards should be above the image z-depth. Also the rectangle don't show the outer
    // horizontal edge"): an outline sits under the card's positioned picture, and the row cuts what lies outside the card.
    '.performer-card.sbs-ring-box,.performer-card.sbs-ring-near,.performer-card.sbs-ring-kept,.performer-card.sbs-ring-only{outline:none;}' +
    '.performer-card.sbs-ring-box::after{content:"";position:absolute;inset:0;border:3px solid var(--sbs-ring-box);border-radius:inherit;pointer-events:none;z-index:5;}' +
    '.performer-card.sbs-ring-near::after{content:"";position:absolute;inset:0;border:3px solid var(--sbs-ring-near);border-radius:inherit;pointer-events:none;z-index:5;}' +
    '.performer-card.sbs-ring-kept::after{content:"";position:absolute;inset:0;border:3px solid var(--sbs-ring-kept);border-radius:inherit;pointer-events:none;z-index:5;}' +
    '.performer-card.sbs-ring-only::after{content:"";position:absolute;inset:0;border:3px solid var(--sbs-ring-only);border-radius:inherit;pointer-events:none;z-index:5;}' +
    // What a review dismissed, a line under its list on a scene's Details tab (`dismissedDraw`): Stash's tag pills, dimmed - never struck
    // through, as no difference here is.
    '.sbs-dismissed{margin:.15rem 0 .6rem;font-size:var(--gttx-fs-strong,.85rem);}' +
    // A scene's studio only here: its logo, a picture, ringed in the only-here color.
    '.studio-logo.sbs-dmark-only:not(.sbs-dmark-bare) img{outline:2px solid var(--sbs-ring-only);outline-offset:2px;}' +
    // In the Highlighted Text Color, this plugin's own words on Stash's page (the user, 2026-11-18: "Make the '<Entity-Type> dismissed
    // from <Stashbox-name>' text hightlighted orange").
    '.sbs-dismissed-label{color:var(--gttx-highlight,#ffc107);margin-right:.35rem;}' +
    '.sbs-dismissed .tag-item{opacity:.65;}' +
    // Alternate Titles & Studios' list in the Edit tab, a row each: ringed around the title's text alone.
    'span.ats-alt-text.sbs-ring-box,span.ats-alt-text.sbs-ring-near{display:inline-block;padding:0 3px;}' +
    // The Duration box reads as read-only (the user, 2026-11-09: "Why it does not look like a readonly field?"): Stash gives a read-only
    // box the editable one's look and its blue focus ring (`.text-input[readonly]`, `.text-input:focus`); here no fill, a dashed edge,
    // muted text, no focus ring - only the match ring, an outline, stays.
    '#scene-edit-details input.sbs-readonly,#scene-edit-details input.sbs-readonly:focus{background-color:transparent;border:1px dashed ' +
    'var(--gttx-border,#394b59);box-shadow:none;color:var(--gttx-muted,#a7b6c2);cursor:default;}' +
    '.sbs-k-missing{color:var(--gttx-good,#84d68a);} .sbs-k-different{color:var(--gttx-highlight,#ffc107);}' +
    '.sbs-k-only{color:var(--gttx-muted,#a7b6c2);} .sbs-k-status{color:var(--gttx-bad,#ff7b72);}' +
    // Wrapped lines .3rem apart (the user, 2026-11-11: "The line spacing of the actions and fields could be smaller" - "as long as the
    // [Hide All] [Show All] buttons don't overlap or touch too close with line above").
    '.sbs-filter{padding:.25rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;gap:.35rem 1rem;' +
    'flex-wrap:wrap;align-items:center;font-size:var(--gttx-fs-body,.8rem);}' +
    '.sbs-filter-label{color:var(--gttx-muted,#a7b6c2);}' +
    '.sbs-filter-type{display:inline-flex;gap:.25rem;align-items:center;margin:0;cursor:pointer;}' +
    // A filter's numbers smaller than its name, the first in the highlight while it is not 0 (`countNode`).
    '.sbs-count{font-size:.78em;opacity:.85;}' +
    '.sbs-count-on{color:var(--gttx-highlight,#ffc107);font-weight:600;}' +
    // Record Official Entry in the Actions filter breathes as a stale Rescan does while its count is not 0: a record is what every
    // ring reads (the user, 2026-11-12: "should be grabbing a special attention ... like the glow buttons"), Core's keyframes: they
    // are on every page, put there by its tick (`brandTick`).
    '.sbs-act-recordtags{border-radius:4px;padding:0 .3rem;}' +
    '.sbs-act-recordtags:has(.sbs-count-on){font-weight:700;}' + breatheCss('.sbs-act-recordtags:has(.sbs-count-on)') +
    '.sbs-filter-type input{width:13px;height:13px;margin:0;}' +
    '.sbs-reasonskept{display:inline-flex;align-items:center;gap:.25rem;margin:0;white-space:nowrap;}' +
    '.sbs-reasonskept-input{direction:rtl;text-align:right;width:3.6rem;font-size:var(--gttx-fs-small,.75rem);line-height:18px;padding:0 4px;}' +
    '.sbs-filter-gap,label.gttx-ftick.btn.sbs-filter-gap{margin-left:1.25rem;}' +
    // All On, All Off and Remember Choices wrap as one (the user, 2026-10-31).
    '.sbs-filter-btns{display:inline-flex;flex-wrap:wrap;max-width:100%;gap:.35rem 1rem;align-items:center;white-space:nowrap;}' +
    '.sbs-actfilter .sbs-actbtn{padding:0 .5rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.sbs-boxrow{margin-top:.35rem;display:flex;gap:.5rem;align-items:center;font-size:var(--gttx-fs-strong,.85rem);}' +
    '.sbs-box-pick{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);' +
    'border-radius:3px;padding:1px 6px;font-size:var(--gttx-fs-strong,.85rem);}' +
    '.sbs-box-pick option{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);}' +
    // While reading or writing, Core's busy cursor turns at the end of the progress line, after the time
    // left (`sync`) - the pointer stays as it is (the user, 2026-10-16: a busy pointer for the minutes a
    // scan takes is in the way).
    '.sbs-spin{margin-left:.5em;}' +
    '.sbs-spacer{flex:1 1 auto;}' +
    '.sbs-allrow{padding:.5rem 1rem 0;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem 1.25rem;flex-wrap:wrap;}' +
    '.sbs-allgroup{display:inline-flex;gap:.5rem;flex-wrap:wrap;align-items:center;}' +
    // An entity out of view is not laid out until it scrolls near: a list of tens of thousands of lines lays out what
    // shows (`content-visibility`), each block sized from its last layout once seen.
    '.sbs-lazy{content-visibility:auto;contain-intrinsic-size:auto 64px;}' +
    '.sbs-chunk{content-visibility:auto;}' +
    '.sbs-recordbox{width:13px;height:13px;margin:0;flex:0 0 auto;}' +
    '.sbs-recordbtn{padding:0 6px;font-family:var(--font-family-sans-serif,var(--bs-font-sans-serif,sans-serif));font-size:var(--gttx-fs-small,.75rem);line-height:18px;white-space:nowrap;}' +
    '.sbs-k-review{color:var(--gttx-highlight,#ffc107);}' +
    // Core's Good, Average and Bad colors, which a theme may set; yellow is between the first two, and the highlight color already means "look here".
    '.sbs-ring-d0,.sbs-ring-d0:focus{outline:2px solid var(--gttx-good,#84d68a);outline-offset:-2px;}.sbs-ring-d1,.sbs-ring-d1:focus{outline:2px solid #f0e05a;outline-offset:-2px;}' +
    '.sbs-ring-d2,.sbs-ring-d2:focus{outline:2px solid var(--gttx-bad,#ff7b72);outline-offset:-2px;}' +
    '.sbs-dmark.sbs-dmark-d0{color:var(--gttx-good,#84d68a) !important;}.sbs-dmark.sbs-dmark-d1{color:#f0e05a !important;}.sbs-dmark.sbs-dmark-d2{color:var(--gttx-bad,#ff7b72) !important;}' +
    '.sbs-age-0,.sbs-len-d0{color:var(--gttx-good,#84d68a);}.sbs-age-1,.sbs-len-d1{color:#f0e05a;}.sbs-age-2{color:var(--gttx-average,#ffb648);}.sbs-age-3,.sbs-len-d2{color:var(--gttx-bad,#ff7b72);}.sbs-age-4{color:var(--gttx-muted,#a7b6c2);}' +
    // A review's verdict beside its date (`ageWords`): Core's result colors, what was kept Good and what was dismissed Bad.
    '.sbs-v-good{color:var(--gttx-good,#84d68a);} .sbs-v-bad{color:var(--gttx-bad,#ff7b72);}' +
    '.sbs-sites{margin:4px 0 8px;} .sbs-sites summary{cursor:pointer;color:var(--gttx-fg2,#d6dee4);}' +
    '.sbs-site{padding-left:16px;}' +
    '.sbs-sitehead{display:grid;grid-template-columns:1.4em 22rem 5rem minmax(12rem,20rem) max-content max-content;align-items:center;gap:8px;cursor:pointer;list-style:none;}' +
    '.sbs-sitehead::-webkit-details-marker{display:none;}' +
    // A grid summary loses the browser's own open/closed arrow, so it is drawn here.
    '.sbs-sitehead::before{content:"\\25B8";} .sbs-site[open]>.sbs-sitehead::before{content:"\\25BE";}' +
    '.sbs-sitename{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;} .sbs-sitecount{text-align:right;}' +
    '.sbs-siteurl{padding:1px 0 1px 24px;display:flex;gap:6px;align-items:baseline;} .sbs-url{overflow-wrap:anywhere;}' +
    '.sbs-RECORD,.sbs-ALIAS,.sbs-FIELD,.sbs-REVIEW,.sbs-CREATE{color:var(--gttx-highlight,#ffc107);} .sbs-UNDO{color:var(--gttx-good,#84d68a);} .sbs-SKIP{color:var(--gttx-muted,#a7b6c2);}' +
    '.sbs-id{color:var(--gttx-dim,#a0b0bc);}' +
    '.sbs-twins{margin:2px 0 6px;font-size:var(--gttx-fs-body,.8rem);overflow-x:auto;color:var(--gttx-fg2,#d6dee4);} .sbs-twins table{border-collapse:collapse;}' +
    '.sbs-diff > .sbs-twinfold{grid-column:3;grid-row:2;} .sbs-twinfold > summary{font-size:var(--gttx-fs-body,.8rem);color:var(--gttx-muted,#a7b6c2);}' +   // under the Link line's words, never in an action column
    '.sbs-twins th,.sbs-twins td{vertical-align:top;text-align:left;padding:1px 10px 1px 0;max-width:32rem;overflow-wrap:anywhere;}' +
    '.sbs-twinlabel,.sbs-twinsame{color:var(--gttx-muted,#a7b6c2);font-weight:normal;}' +
    '.sbs-len-kept{color:var(--gttx-good,#84d68a);} .sbs-len-dropped,.sbs-len-miss{color:var(--gttx-bad,#ff7b72);}' +
    // The Duration Diagnostic section: its first line, a fold heading a group, a block a scene - a label column, then what it holds.
    '.sbs-lengths{margin-top:.75rem;padding-top:.5rem;border-top:1px solid var(--gttx-border,#394b59);}' +
    '.sbs-len-box{direction:rtl;text-align:right;}' +
    // The K of what a review keeps (the user, 2026-12-01: "Make it just (K) with rounded edges and black fill, shrink by 25%"): in a
    // Duration Diagnostic block, and in an Edit form after a kept field's name and before a kept tag's or performer's - there a
    // pseudo-element, so a chip's text stays what React wrote.
    '.sbs-kept-glyph,html.sbs-k-pills .sbs-k-pill::before{display:inline-block;border:1px solid var(--gttx-highlight,#ffc107);border-radius:.35rem;' +
    'background:var(--gttx-ink,black);color:var(--gttx-highlight,#ffc107);padding:0 .25rem;font-size:.64em;font-weight:600;line-height:1.4;vertical-align:middle;}' +
    '.sbs-kept-glyph{margin-right:.35rem;}.sbs-k-mark{margin:0 0 0 .35rem;cursor:help;}.input-group>.sbs-k-mark{margin:0 .35rem 0 0;align-self:center;}' +
    'html:not(.sbs-k-fields) .sbs-k-mark{display:none;}html.sbs-k-pills .sbs-k-pill::before{content:"K";margin-right:.25rem;align-self:center;}' +
    '.sbs-len-top{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem .35rem;margin-bottom:.35rem;}' +
    '.sbs-len-title{font-weight:600;margin-right:1rem;}' +
    '.sbs-len-live{display:inline-flex;align-items:center;gap:.35rem;margin:0;cursor:pointer;}' +
    'input.sbs-len-box.text-input{width:4.5ch;padding:0 .25rem;height:1.6rem;}' +
    '.sbs-len-group{cursor:pointer;font-weight:600;}' +
    '.sbs-len-group[aria-disabled="true"]{cursor:default;font-weight:normal;color:var(--gttx-muted,#a7b6c2);}' +
    '.sbs-len-count{font-variant-numeric:tabular-nums;}.sbs-len-group[aria-disabled="true"] .sbs-len-glabel{color:inherit;}' +
    '.sbs-len-group:not([aria-disabled="true"]) .sbs-len-count{color:var(--gttx-highlight,#ffc107);}' +
    '.sbs-len-block{margin:.3rem 0 .7rem 1.7rem;}' +
    '.sbs-len-pct{font-weight:600;}' +
    '.sbs-len-facts,.sbs-len-row{margin-left:1.2rem;}' +
    '.sbs-len-fact{display:inline-block;margin-right:1.6rem;white-space:nowrap;}' +
    '.sbs-len-row{display:grid;grid-template-columns:4.8rem 1fr;}' +
    '.sbs-len-label{color:var(--gttx-muted,#a7b6c2);}' +
    '.sbs-len-part,.sbs-len-off{display:inline-block;margin-right:1.1rem;}' +
    '.sbs-len-more{margin:.2rem 0 .6rem 1.7rem;}' +
    '.sbs-old{color:var(--gttx-highlight,#ffc107);}' +
    '.sbs-busy .sbs-reread{pointer-events:none;opacity:.3;}' +
    // Every line's button and box off at once while the dialog works, as each one's own `disabled` looks (`sync`).
    '.sbs-busy .sbs-entry .sbs-recordbtn,.sbs-busy .sbs-entry .sbs-recordbox{pointer-events:none;opacity:.3;}' +
    '.sbs-ent{text-decoration:none;}' +
    '.sbs-pics{display:flex;gap:.5rem;margin:.25rem 0 .25rem 1rem;}' +
    '.sbs-pic{height:48px;max-width:180px;object-fit:contain;border:1px solid var(--gttx-border,#394b59);' +
    'background:repeating-conic-gradient(#555 0 25%,#777 0 50%) 0 0/12px 12px;}' +
    '.sbs-ent:hover{text-decoration:underline;}' +
    // ── The settings page: the per-setting tooltip, shared with the siblings ─
    '.sbs-tipped{position:relative;}' +
    '.sbs-tip{margin-left:.35rem;cursor:pointer;opacity:.65;font-style:normal;' +
    'font-size:1.05em;}' +
    '.sbs-tip:hover,.sbs-tip:focus{opacity:1;outline:none;}' +
    '.sbs-tipbox{display:none;position:absolute;left:0;bottom:calc(100% + .35rem);' +
    'z-index:1500;width:max-content;max-width:100%;padding:.5rem .65rem;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;' +
    'font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.sbs-tipped.sbs-tip-open .sbs-tipbox{display:block;}' +
    // ── The settings page: the shared description rules ───────────────────
    '.sbs-own-group .sub-heading{white-space:pre-wrap;}' +
    '.sbs-own-group .sub-heading .sbs-p{margin:0 0 .35em;}' +
    '.sbs-own-group .sub-heading .sbs-p:last-child{margin-bottom:0;}' +
    '.sbs-desc-collapsed .sbs-p:not(:first-child){display:none;}' +
    '.sbs-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── The task ──────────────────────────────────────────────────────────────
  //
  // Handled here, never by the server: a capture-phase click on our own task button opens the
  // dialog and stops Stash queueing a job that has no `exec` behind it.
  var TASK_NAME = 'Compare With Stash-Box...';
  var FIND_TASK = 'Find Entities With Multiple Stash-IDs...';
  var TASKS = [TASK_NAME, FIND_TASK];

  if (document.addEventListener) {
    document.addEventListener('click', function (event) {
      var target = event.target;
      var btn = target && target.closest ? target.closest('button') : null;
      var task = btn ? C.ownTaskName(btn, PLUGIN_NAME, TASKS) : null;
      if (!task) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      if (task === FIND_TASK) openSeveral(); else startRun();
    }, true);
  }

  // ── Find Entities With Multiple Stash-IDs (the user, 2026-12-08: "How can I find entities that have more than one stash-id? And
  // more specifically on the same stashbox? There does not seem to be a way to do that." - Stash filters by a count of stash-ids on
  // scenes alone, and by none on one stash-box) ──
  // It only reads: every performer, tag, studio and scene holding a stash-id, a thousand a request, those holding more than one
  // listed - or more than one on the same stash-box - under its type, each a link to its page with Core's hover card, each stash-id a
  // link to its entry there. Nothing is kept: the choices start as they were each time (the user, 2026-12-08:
  // "'...Multiple Stash-IDs' sounds better", "Give hoverboxes for entities", "separate by entity types, using collapsible entries for
  // each", "a treshold for minimum stash-id counts, default 2").
  // Its one write (the user, 2026-12-10: "Offer to Tag Entities with multiple stash-ids. That's an action, with thicks and staging and
  // an [Apply], [Select All] [Unselect All]"; "only specific stashbox (name all that are not count of 0)"): a tick a line stages it,
  // and Apply adds the tag named over the list to every ticked entity listed - each read again first, one that carries the tag or is
  // gone left alone - as one Undo History run. A tag cannot carry a tag, so a tag's line has no tick to set.
  var SEVERAL_PAGE = 1000, SEVERAL_SLICE = 100, SEVERAL_MIN = 2;
  var _several = null;
  // An entity's stash-ids by stash-box, in the stash-boxes' name order; null where it holds one or none. `most`: on its fullest stash-box.
  function severalOf(t, e) {
    var ids = (e.stash_ids || []).filter(function (x) { return x && x.endpoint && x.stash_id; }), by = {}, groups = [];
    if (ids.length < SEVERAL_MIN) return null;
    ids.forEach(function (x) {
      if (!by[x.endpoint]) groups.push(by[x.endpoint] = { endpoint: x.endpoint, box: providerOf(x), ids: [] });
      by[x.endpoint].ids.push(String(x.stash_id));
    });
    groups.sort(function (a, b) { return a.box < b.box ? -1 : a.box > b.box ? 1 : 0; });
    return { t: t, id: String(e.id), name: str(e.name), file: str(((e.files || [])[0] || {}).basename), groups: groups, total: ids.length,
      tags: (e.tags || []).map(function (x) { return String(x.id); }),
      most: groups.reduce(function (a, g) { return Math.max(a, g.ids.length); }, 0) };
  }
  function openSeveral() {
    if (_several) return _several;
    injectStyle();
    // 'ticks': the lines ticked for the tag, by type and id; 'tag': the tag the box names, once found.
    var D = _several = { alive: true, rows: [], mode: 'any', min: SEVERAL_MIN, open: {}, failed: '', gen: 0, drawGen: 0, reading: false,
      ticks: {}, tag: null, tagFailed: '', tagAsked: false, applying: false, stop: false };
    D.backdrop = el('div', 'sbs-backdrop');
    var modal = D.backdrop.appendChild(el('div', 'sbs-modal sbs-tall'));
    var head = modal.appendChild(el('div', 'sbs-head'));
    var title = head.appendChild(el('div', 'sbs-title', PLUGIN_NAME + ' - Find Entities With Multiple Stash-IDs'));
    var legend = head.appendChild(el('div', 'sbs-legend', 'Every performer, tag, studio and scene that holds more than one stash-id - or more than one on the ' +
      'same stash-box, where one entity here stands for two entries there - under its type, which folds away. Read from Stash alone, never from a ' +
      'stash-box. An entity\'s link opens its page, a stash-id\'s its entry on the stash-box. Only Apply writes: it adds the tag named over the list ' +
      'to the entities ticked, and nothing is ever sent to a stash-box.'));
    C.foldDesc(title, [legend], 'sbs');
    var progressRow = modal.appendChild(el('div', 'sbs-progress')), progressEl = progressRow.appendChild(el('span', null, 'Reading…')), spin = null;
    var bar = modal.appendChild(el('div', 'sbs-progress sbs-sevbar')), pick = bar.appendChild(el('label', 'sbs-sevpick'));
    pick.appendChild(el('span', null, 'Show Entities With at Least'));
    var minEl = pick.appendChild(el('input', 'sbs-reasonskept-input text-input sbs-sevmin'));
    minEl.type = 'number';
    minEl.min = '2';   // SEVERAL_MIN, written out: the style suite reads a number box's floor as a literal
    minEl.step = '1';
    minEl.value = String(D.min);
    pick.appendChild(el('span', null, 'Stash-IDs'));
    pick.title = minEl.title = '# The fewest stash-ids an entity holds to be listed ((' + SEVERAL_MIN + ' by default))\nCounted as the box after it says: on ' +
      'all its stash-boxes together, or on one stash-box alone. No lower than ' + SEVERAL_MIN + '.\n---\nIt changes the list alone, and starts at ' +
      SEVERAL_MIN + ' each time.';
    var modeSel = bar.appendChild(C.dropdown('sbs-box-pick sbs-sevmode'));
    modeSel.title = '# Where the stash-ids are counted\nOn Any Stash-Boxes :: every stash-id the entity holds, whichever stash-box it is on\n' +
      'On the Same Stash-Box :: only those on one stash-box - one entity here standing for several entries there\n' +
      'On a stash-box by its name :: only those on that stash-box - named here while it lists at least one\n---\nEach with the count it lists. ' +
      'It changes the list alone, and starts on the first each time.';
    // The tag Apply adds, named in a box over the list, its mark beside it.
    var tagBar = modal.appendChild(el('div', 'sbs-progress sbs-sevbar sbs-sevtagbar')), tagLab = tagBar.appendChild(el('label', 'sbs-sevpick'));
    tagLab.appendChild(el('span', null, 'Tag the Ticked Entities With'));
    var tagEl = tagLab.appendChild(el('input', 'text-input sbs-sevtag')), tagMarkEl = tagBar.appendChild(el('span', 'sbs-sevtagmark'));
    tagEl.type = 'text';
    tagEl.placeholder = 'Tag name or alias';
    // Core's tag pull-down (the user, 2026-12-10: "should show list of tag when empty (all) or prefilled (matching)"): a press on
    // the empty box lists the tags by name, typing lists those holding the text, and a pick is typed for you.
    C.tagSuggest(tagEl);
    tagLab.title = tagEl.title = '# The tag Apply adds to every ticked entity\nA tag there is, by its name or an alias, any case - press the box for the list, or type a part of the name: its mark after the box links to it, ' +
      'and a red ? says no tag has that name.\n\nPerformers, studios and scenes can carry it. A tag cannot carry a tag, so a tag\'s line has no tick to set.\n---\n' +
      'Nothing is written until you press Apply. Empty each time the dialog opens.';
    var listEl = modal.appendChild(el('div', 'sbs-log sbs-sevrows'));
    var foot = modal.appendChild(el('div', 'sbs-foot'));
    var copyBtn = foot.appendChild(button('Copy Results', 'sbs-sevcopy')), saveBtn = foot.appendChild(button('Save Results', 'sbs-sevsave'));
    var applyBtn = foot.appendChild(button('Apply' + C.pressDots('write'), 'sbs-sevapply'));
    applyBtn.className = applyBtn.className.replace('btn-secondary', 'btn-warning');   // orange: it writes
    var closeBtn = foot.appendChild(button('Close', 'sbs-close sbs-sevclose'));
    closeBtn.className = closeBtn.className.replace('btn-secondary', 'btn-success');   // green: leaving loses nothing
    var rescanBtn = foot.appendChild(button('Rescan', 'sbs-sevrescan'));
    rescanBtn.className = rescanBtn.className.replace('btn-secondary', 'btn-primary');   // blue: it only reads
    // The selection pair closes the footer, at its right end.
    var noneBtn = foot.appendChild(button('Unselect All', 'sbs-sevnonebtn')), allBtn = foot.appendChild(button('Select All', 'sbs-sevallbtn'));
    var say = function (text) { if (progressEl.textContent !== text) progressEl.textContent = text; };
    // How many stash-ids of an entity a way of counting counts: all, those on its fullest stash-box, or those on one stash-box.
    var heldOn = function (r, mode) {
      if (mode === 'any') return r.total;
      if (mode === 'same') return r.most;
      return r.groups.reduce(function (n, g) { return 'box:' + g.endpoint === mode ? g.ids.length : n; }, 0);
    };
    var counts = function (r) { return heldOn(r, D.mode) >= D.min; };
    D.listed = function () { return D.rows.filter(counts); };
    var tickKey = function (r) { return r.t.key + ':' + r.id; };
    // A line that can take the tag: never a tag's, and not one carrying the tag named already.
    var can = function (r) { return r.t.key !== 'tags' && !(D.tag && r.tags.indexOf(D.tag.id) !== -1); };
    // What Apply would write: the ticked lines the filters list, folded away or not drawn yet too. What is not listed is not written.
    D.ticked = function () { return D.listed().filter(function (r) { return !!D.ticks[tickKey(r)] && can(r); }); };
    // Why nothing can be ticked yet: no tag named that Stash has (the user, 2026-12-10: "Unless a valide tag is selected ... the tick
    // list should be disabled, like the [Apply N Change<s>] button").
    var tagWhy = function () {
      var text = trim(tagEl.value);
      return !text ? 'Name the tag to add first, in the box over the list.'
        : D.tagFailed ? 'The tag could not be looked up (' + D.tagFailed + '): type its name again.' : !D.tagAsked ? 'The tag is being looked up.'
          : !D.tag ? 'No tag is named "' + text + '", by its name or an alias.' : '';
    };
    var sync = function () {
      var none = D.reading ? 'Not while the library is read.' : D.listed().length ? '' : 'Nothing is listed.';
      var n = D.ticked().length, open = D.listed().filter(can), busy = D.applying ? 'The tag is being added.' : '', noTag = tagWhy();
      var off = busy || (D.reading ? 'Not while the library is read.' : noTag || (!n ? 'Tick an entity first.' : ''));
      if (!/^Press again/.test(applyBtn.textContent) || off) setText(applyBtn, (n ? 'Apply ' + plural(n, 'Change') : 'Apply') + C.pressDots('write'));
      applyBtn.disabled = !!off;
      applyBtn.title = off || '# Add the tag "' + D.tag.name + '" to the ' + plural(n, 'ticked entity', 'ticked entities') + '\nEach is read again first: one that carries the tag already, ' +
        'or is no longer there, is left alone. Stop ends it between two lots of ' + SEVERAL_SLICE + '.\n---\n' + (C.asks('write') ? 'Asks for a second press · one' : 'One') +
        ' Undo History run, which takes the tag off again.';
      noneBtn.disabled = !!busy || !Object.keys(D.ticks).length;
      noneBtn.title = busy || (noneBtn.disabled ? 'Nothing is ticked.' : '# Untick every line\nEvery tick of this dialog, those the filters hide too.\n---\nNothing is written.');
      allBtn.disabled = !!busy || !!noTag || !open.some(function (r) { return !D.ticks[tickKey(r)]; });
      allBtn.title = busy || noTag || (!open.length ? 'No line listed can take the tag.' : allBtn.disabled ? 'Every line that can take the tag is ticked.'
        : '# Tick every line listed that can take the tag\nFolded away or not drawn yet too: ' + plural(open.length, 'line') + ' now. Never a tag\'s line, ' +
          'nor one that carries the tag named already.\n---\nNothing is written until you press Apply.');
      tagEl.disabled = minEl.disabled = modeSel.disabled = D.applying;
      setText(closeBtn, D.applying ? 'Stop' : 'Close');
      closeBtn.disabled = D.applying && D.stop;
      closeBtn.title = !D.applying ? 'Close the dialog. What is ticked is dropped; what Apply wrote stays, and is in Undo History.'
        : D.stop ? 'Stopping after the lot under way.' : 'Stop after the lot under way. What is written stays written, and is in Undo History.';
      rescanBtn.disabled = D.reading || D.applying;
      rescanBtn.title = busy || (D.reading ? 'Not while the library is read.' : '# Read the library again\nEvery entity holding a stash-id, from Stash. Nothing is written; the ticks stay.');
      copyBtn.disabled = saveBtn.disabled = !!none;
      copyBtn.title = none || '# Copy every stash-id listed - folded away or not drawn yet too - as tab-separated text\nA header line first, then a line ' +
        'a stash-id: the entity, its stash-box and its entry\'s address. It pastes into a spreadsheet as it is.\n---\nWhere the read stopped short, a line saying so comes before the header.';
      saveBtn.title = none || '# Download what **Copy Results** copies, as a text file named by the date and time';
      if (D.reading && !spin) spin = progressRow.appendChild(C.busyCursor('span', 'sbs-spin'));
      if (!D.reading && spin) { if (spin.parentNode) spin.parentNode.removeChild(spin); spin = null; }
    };
    // What is listed, a line a stash-id: tab-separated, a tab or a line break inside a name a space; a cell holding a double quote
    // in quotes with each of its own doubled, as a spreadsheet reads a paste - bare, one at a name's start swallowed the cells after it.
    // shortcut: a name beginning with = + - or @ is a formula to a spreadsheet, prefix it with ' if one ever turns up.
    var cell = function (v) { v = String(v).replace(/[\t\r\n]+/g, ' '); return v.indexOf('"') === -1 ? v : '"' + v.replace(/"/g, '""') + '"'; };
    D.tsv = function () {
      var out = [['Type', 'Id', 'Name', 'Stash-Box', 'Stash-IDs on It', 'Stash-ID', 'Entry'].join('\t')];
      D.listed().forEach(function (r) {
        r.groups.forEach(function (g) {
          g.ids.forEach(function (sid) {
            out.push([r.t.label, r.id, r.name || (r.file ? r.file + ' ' : '') + '(no title)', g.box, g.ids.length, sid, boxBase(g) + '/' + r.t.key + '/' + sid].map(cell).join('\t'));
          });
        });
      });
      return (D.failed ? cell('Incomplete: ' + D.failed) + '\n' : '') + out.join('\n') + '\n';
    };
    // Two columns down the list: the entity, its name a link with Core's hover card; then each stash-box it is on, apart.
    var line = function (into, r) {
      var row = into.appendChild(el('div', 'sbs-sevrow')), who = row.appendChild(el('span', 'sbs-sevwho')), own = r.name || r.file;
      var chk = who.appendChild(el('input', 'sbs-recordbox sbs-sevtick')), k = tickKey(r), ok = can(r), one = r.t.label.toLowerCase();
      chk.type = 'checkbox';
      chk.checked = ok && !!D.ticks[k];
      chk.disabled = D.applying || !ok || !D.tag;
      chk.setAttribute('aria-label', 'Tag this ' + one);
      chk.title = r.t.key === 'tags' ? 'A tag cannot carry a tag, so there is nothing to tick here.'
        : !ok ? 'This ' + one + ' carries the tag "' + D.tag.name + '" already.' : !D.tag ? tagWhy()
          : '# Ticked, Apply adds the tag to this ' + one + '\nThe tag "' + D.tag.name + '".\n---\nNothing is written until you press Apply.';
      chk.addEventListener('change', function () { if (chk.checked) D.ticks[k] = true; else delete D.ticks[k]; sync(); });
      who.appendChild(document.createTextNode((r.name ? '' : 'Untitled ') + r.t.label + ' '));   // as Core's `entityText` words it
      var a = who.appendChild(entLink(r.t, { id: r.id, file: !r.name && r.file }, r.name ? '"' + r.name + '"' : r.file || '(no title)'));
      a.draggable = false;
      a.title = 'Opens this ' + r.t.label.toLowerCase() + '\'s page.';   // shown where its hover card cannot be read
      who.appendChild(document.createTextNode(idTag(r.id, own)));
      var boxes = row.appendChild(el('span', 'sbs-sevboxes'));
      r.groups.forEach(function (g) {
        var held = g.ids.length, part = boxes.appendChild(el('span', 'sbs-sevbox'));
        var name = part.appendChild(el('span', held > 1 ? 'sbs-sevsame' : null, g.box + ' (' + held + '): '));   // a count, so in parentheses
        if (held > 1) name.title = plural(held, 'stash-id') + ' on ' + g.box + ': this ' + r.t.label.toLowerCase() + ' stands for ' + plural(held, 'entry', 'entries') + ' there.';
        g.ids.forEach(function (sid, j) {
          var b = part.appendChild(el('a', 'sbs-link', sid.slice(0, 8)));
          b.href = boxBase(g) + '/' + r.t.key + '/' + sid;
          b.target = linkTarget();
          b.rel = 'noopener noreferrer';
          b.draggable = false;
          b.title = 'Opens this ' + r.t.label.toLowerCase() + '\'s entry on ' + g.box + ' - stash-id ' + sid + '.';
          if (j + 1 < g.ids.length) part.appendChild(document.createTextNode(', '));
        });
      });
    };
    D.draw = function () {
      var per = Math.max(1, Number(C.linesDrawn()) || 1000), gen = ++D.drawGen;
      var count = function (mode) { return D.rows.filter(function (r) { return heldOn(r, mode) >= D.min; }).length; };
      // Each stash-box an entity listed is on, by name - while it lists one, or is the one chosen.
      var boxes = {}, opts = [['any', 'On Any Stash-Boxes (' + count('any') + ')'], ['same', 'On the Same Stash-Box (' + count('same') + ')']];
      D.rows.forEach(function (r) { r.groups.forEach(function (g) { boxes[g.endpoint] = g.box; }); });
      Object.keys(boxes).sort(function (a, b) { return boxes[a] < boxes[b] ? -1 : boxes[a] > boxes[b] ? 1 : 0; }).forEach(function (ep) {
        var n = count('box:' + ep);
        if (n || D.mode === 'box:' + ep) opts.push(['box:' + ep, 'On ' + boxes[ep] + ' (' + n + ')']);
      });
      if (!opts.some(function (o) { return o[0] === D.mode; })) D.mode = 'any';   // a stash-box nothing read is on any more
      while (modeSel.firstChild) modeSel.removeChild(modeSel.firstChild);
      opts.forEach(function (o) { modeSel.appendChild(el('option', null, o[1])).value = o[0]; });
      modeSel.value = D.mode;
      var rows = D.listed();
      while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
      sync();
      if (!rows.length) {
        listEl.appendChild(el('div', 'sbs-sevrow sbs-sevnone', D.reading ? 'Reading…' : 'No entity holds ' + D.min + ' stash-ids or more' +
          (D.mode === 'same' ? ' on the same stash-box.' : D.mode === 'any' ? '.' : ' on ' + boxes[D.mode.slice(4)] + '.')));
        return;
      }
      // A type a fold, open until it is folded away; folded, it holds no line. Open, a hundred lines a turn up to Core's Lines Drawn
      // at Once - for each type, as each is a list of its own to fold away; past it, a button draws as many again.
      TYPES.forEach(function (t) {
        var g = { rows: rows.filter(function (r) { return r.t === t; }), gen: 0 }, many = t.plural.toLowerCase();
        g.open = g.rows.length > 0 && D.open[t.key] !== false;
        g.head = listEl.appendChild(el('div', 'sbs-len-group gttx-fold sbs-sevgroup'));
        g.twisty = g.head.appendChild(el('span', 'gttx-twisty', '▸'));
        g.head.appendChild(el('span', 'sbs-len-glabel', t.plural));
        g.head.appendChild(el('span', 'sbs-len-count', ' (' + g.rows.length + ')'));
        if (!g.rows.length) g.head.setAttribute('aria-disabled', 'true');
        g.body = listEl.appendChild(el('div', 'sbs-sevbody'));
        var fill = function () {
          var i = 0, stop = Math.min(g.rows.length, per), mine = ++g.gen;
          g.twisty.textContent = g.open ? '▾' : '▸';
          C.foldable(g.head, g.open, '# ' + t.plural + ' listed: ' + g.rows.length + '\n' +
            (!g.rows.length ? 'None of the ' + many + ' holds that many.' : g.open ? 'Click to fold the ' + many + ' away.' : 'Click to list the ' + many + '.') +
            '\n---\nOpen again each time the dialog opens.');
          while (g.body.firstChild) g.body.removeChild(g.body.firstChild);
          if (!g.open) return;
          (function slice() {
            if (!D.alive || D.drawGen !== gen || g.gen !== mine) return;
            var end = Math.min(stop, i + SEVERAL_SLICE);
            while (i < end) line(g.body, g.rows[i++]);
            if (i < stop) { setTimeout(slice, 0); return; }
            if (i >= g.rows.length) return;
            var more = g.body.appendChild(button('Show ' + Math.min(per, g.rows.length - i) + ' More', 'sbs-sevmore'));
            more.className = more.className.replace('btn-secondary', 'btn-primary');
            more.title = '# Draw the next lines\n' + (g.rows.length - i) + ' of the ' + g.rows.length + ' ' + many + ' listed are not drawn yet: Core\'s Lines Drawn at Once is ' + per + ', for each type.';
            more.addEventListener('click', function () { g.body.removeChild(more); stop = Math.min(g.rows.length, stop + per); slice(); });
          })();
        };
        g.head.addEventListener('click', function () {
          if (!g.rows.length) return;
          D.open[t.key] = g.open = !g.open;
          fill();
        });
        fill();
      });
    };
    D.read = function () {
      var gen = ++D.gen, rows = [], n = 0, t0 = Date.now(), alive = function () { return D.alive && D.gen === gen; };
      D.reading = true;
      sync();
      var page = function (t, p) {
        if (!alive()) return Promise.resolve();
        say('Reading the ' + t.plural.toLowerCase() + ' holding a stash-id…' + (p > 1 ? ' (' + (p - 1) * SEVERAL_PAGE + ' read)' : ''));
        return gqlRequest('query SBSSeveral { o: ' + t.find + '(' + t.filter + ': { stash_ids_endpoint: { modifier: NOT_NULL } }, filter: { per_page: ' + SEVERAL_PAGE +
          ', page: ' + p + ', sort: "id", direction: ASC }) { count ' + t.list + ' { id ' + (t.scenes ? 'name: title files { basename }' : 'name') +
          (t.key === 'tags' ? '' : ' tags { id }') + ' stash_ids { endpoint stash_id } } } }', null).then(function (d) {
          var o = (d || {}).o || {}, list = o[t.list] || [];
          n += list.length;
          list.forEach(function (e) { var r = severalOf(t, e); if (r) rows.push(r); });
          return list.length && p * SEVERAL_PAGE < (o.count || 0) ? page(t, p + 1) : null;
        });
      };
      var done = function (failed) {
        if (!alive()) return;
        // In the types' order, then by name: the order never varies.
        rows.sort(function (a, b) {
          var x = TYPES.indexOf(a.t) - TYPES.indexOf(b.t), an = (a.name || a.file).toLowerCase(), bn = (b.name || b.file).toLowerCase();
          return x || (an < bn ? -1 : an > bn ? 1 : Number(a.id) - Number(b.id));
        });
        D.rows = rows;
        D.failed = failed;
        D.reading = false;
        say((failed ? 'Incomplete: the read stopped - ' + failed + '. What was read is listed; Rescan reads everything again. ' : '') +
          'Read ' + plural(n, 'entity', 'entities') + ' holding a stash-id in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s: ' + plural(rows.length, 'holds', 'hold') +
          ' more than one. Nothing is written until you press Apply.');
        D.draw();
      };
      return TYPES.reduce(function (pr, t) { return pr.then(function () { return page(t, 1); }); }, Promise.resolve())
        .then(function () { done(''); }, function (err) { done(err && err.message ? err.message : String(err)); });
    };
    // The tag the box names, looked up as it is typed; an answer for text the box no longer holds is dropped.
    var findTag = function () {
      var text = trim(tagEl.value);
      while (tagMarkEl.firstChild) tagMarkEl.removeChild(tagMarkEl.firstChild);
      D.tag = null; D.tagFailed = ''; D.tagAsked = false;
      if (!text) { D.draw(); return Promise.resolve(); }
      sync();
      return Promise.all([C.tagNamed(text), C.tagMark(text, true)]).then(function (both) {
        if (!D.alive || trim(tagEl.value) !== text) return;
        D.tagAsked = true;
        D.tag = both[0] ? { id: String(both[0].id), name: both[0].name } : null;
        if (both[1]) tagMarkEl.appendChild(both[1]);
        D.draw();
      }, function (err) {
        if (!D.alive || trim(tagEl.value) !== text) return;
        D.tagFailed = err && err.message ? err.message : String(err);
        D.draw();
      });
    };
    // Apply: the ticked lines listed, a lot at a time - each read again for the tags it carries now, then one bulk ADD a type for
    // those still without the tag - under one lease, as one Undo History run whose undo takes the tag off the entities this
    // press put it on, and no other. A line written, or found carrying the tag or gone, loses its tick; one that failed keeps it.
    D.apply = function () {
      var list = D.ticked(), tag = D.tag, at = 0, added = 0, had = 0, gone = 0, failed = 0, why = '';
      if (D.applying || D.reading || !tag || !list.length) return;
      D.applying = true;
      D.stop = false;
      D.draw();
      var lease = C.lease(PLUGIN_ID, 'Stash-Box Sync (tag)', LEASE_TTL_MS);
      var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Tag "' + tag.name + '" added in Find Entities With Multiple Stash-IDs' });
      var said = function (e) { return e && e.message ? e.message : String(e); };
      var end = function () {
        var left = list.length - at;
        lease.release();
        D.applying = false;
        D.stop = false;
        var text = 'Tag "' + tag.name + '": added to ' + plural(added, 'entity', 'entities') + (had ? ', ' + had + ' carrying it already' : '') +
          (gone ? ', ' + gone + ' no longer there' : '') + (left ? '; stopped, ' + left + ' not reached and still ticked' : '') +
          (failed ? '; ' + failed + ' failed (' + why + ') and ' + (failed === 1 ? 'stays' : 'stay') + ' ticked' : '') + '.';
        say(text);
        pass.finish().then(function (rec) { if (rec && D.alive) say(text + ' ' + rec); });
        if (D.alive) D.draw();
      };
      (function lot() {
        if (at >= list.length || D.stop || !D.alive) { end(); return; }
        var part = list.slice(at, at + SEVERAL_SLICE);
        lease.renew();
        say('Adding the tag "' + tag.name + '": ' + at + ' of ' + list.length + '…');
        gqlRequest('query SBSSeveralTags { ' + part.map(function (r, i) {
          return 'r' + i + ': find' + r.t.label + '(id: ' + JSON.stringify(r.id) + ') { id tags { id } }';
        }).join(' ') + ' }', null).then(function (d) {
          var by = {};
          part.forEach(function (r, i) {
            var e = (d || {})['r' + i];
            if (!e) { gone++; delete D.ticks[tickKey(r)]; return; }
            r.tags = (e.tags || []).map(function (x) { return String(x.id); });
            if (r.tags.indexOf(tag.id) !== -1) { had++; delete D.ticks[tickKey(r)]; return; }
            (by[r.t.key] = by[r.t.key] || []).push(r);
          });
          return TYPES.filter(function (t) { return by[t.key]; }).reduce(function (p, t) {
            return p.then(function () {
              var rs = by[t.key];
              lease.renew();
              return gqlRequest('mutation SBSSeveralTag($input: Bulk' + t.label + 'UpdateInput!) { bulk' + t.label + 'Update(input: $input) { id } }',
                { input: { ids: rs.map(function (r) { return r.id; }), tag_ids: { ids: [tag.id], mode: 'ADD' } } }).then(function () {
                rs.forEach(function (r) {
                  var one = function (mode) { return { ids: [r.id], tag_ids: { ids: [tag.id], mode: mode } }; };
                  added++;
                  r.tags.push(tag.id);
                  delete D.ticks[tickKey(r)];
                  pass.add(t.key, r.id, r.name || r.file, one('ADD'), one('REMOVE'), r.name ? null : { file: true });
                });
              }, function (e) { failed += rs.length; why = said(e); });
            });
          }, Promise.resolve());
        }, function (e) { failed += part.length; why = said(e); }).then(null, function (e) { failed++; why = said(e); }).then(function () { at += part.length; lot(); });
      })();
    };
    D.close = function () {
      // A write holds the exit, and offers Stop: the lot under way ends first.
      if (D.applying) { D.stop = true; sync(); return; }
      D.alive = false;
      C.unwireEscape(D);
      if (D.backdrop.parentNode) D.backdrop.parentNode.removeChild(D.backdrop);
      if (_several === D) _several = null;
    };
    modeSel.addEventListener('change', function () { D.mode = modeSel.value; D.draw(); });
    // On `change` alone, as the compare's number box: a whole number, no lower than the least there is to list.
    minEl.addEventListener('change', function () {
      var n = Math.floor(Number(minEl.value));
      D.min = n >= SEVERAL_MIN ? n : SEVERAL_MIN;
      minEl.value = String(D.min);
      D.draw();
    });
    copyBtn.addEventListener('click', function () {
      if (copyBtn.disabled) return;
      copyToClipboard(D.tsv(), function (ok) {
        holdWidth(copyBtn);
        copyBtn.textContent = ok ? 'Copied' : 'Failed';
        setTimeout(function () { copyBtn.textContent = 'Copy Results'; }, 2000);
      });
    });
    saveBtn.addEventListener('click', function () { if (!saveBtn.disabled) saveLogFile('multiple-stash-ids', D.tsv()); });
    closeBtn.addEventListener('click', function () { D.close(); });
    rescanBtn.addEventListener('click', function () { if (!rescanBtn.disabled) D.read(); });
    tagEl.addEventListener('input', findTag);
    applyBtn.addEventListener('click', function () { if (!applyBtn.disabled && C.pressTwice(D, applyBtn, 'write', 'apply')) D.apply(); });
    noneBtn.addEventListener('click', function () { if (noneBtn.disabled) return; D.ticks = {}; D.draw(); });
    allBtn.addEventListener('click', function () { if (allBtn.disabled) return; D.listed().filter(can).forEach(function (r) { D.ticks[tickKey(r)] = true; }); D.draw(); });
    D.listEl = listEl; D.progressEl = progressEl; D.modeSel = modeSel; D.minEl = minEl; D.rescanBtn = rescanBtn; D.closeBtn = closeBtn;
    D.copyBtn = copyBtn; D.saveBtn = saveBtn; D.applyBtn = applyBtn; D.noneBtn = noneBtn; D.allBtn = allBtn; D.tagEl = tagEl; D.tagMarkEl = tagMarkEl;
    C.wireEscape(D, 'sbs');
    document.body.appendChild(D.backdrop);
    D.read();   // before the first draw, which then says Reading… and not that no entity holds two
    D.draw();
    return D;
  }

  // ── The dialog ────────────────────────────────────────────────────────────

  var KINDS = [
    { key: 'missing', label: 'Missing here', tip: '# Missing here\nFields empty here that the stash-box fills, aliases and URLs only it has, a scene\'s tags and performers its entry names, ' +
      'and a scene\'s lists not recorded yet.' },
    { key: 'different', label: 'Different', tip: '# Different\nFields set on both sides to different values.' },
    { key: 'only', label: 'Only here', tip: '# Only here\nFields, aliases and URLs set here that the stash-box leaves empty, and a scene\'s tags and performers linked to it ' +
      'that its entry does not name.\n\nA sync never clears them.' },
    { key: 'status', label: 'Links', tip: '# Links\nLinks the stash-box merged, deleted or does not have, and stash-ids two entities here share.' },
    // Laid out under its count (ᝯㄝₓ Core's `# `); the strip adds "Turn off to hide them." to its last line.
    { key: 'review', label: 'Stale reviews', tip: '# Stale reviews\nReviews kept in `' + REVIEWED + '` that no longer match:\n' +
      '- **URLs** - the URL left this library, or the stash-box has it now\n' +
      '- **Images** - a kept image no longer differs, or the stash-box\'s picture has changed\n' +
      '- **Official names** in `' + FIELD + '` whose names match now\n' +
      '- **Every entry** left on an entity whose link to this stash-box was removed\n' +
      'Each ((+ticked to start)), but a Keep Tag whose reason names a source no longer on the scene, the tag still on it and no other source carrying it.' },
    { key: 'pinned', label: 'Reviewed', tip: '# Reviewed\nLines left out because a review in `' + REVIEWED + '` holds them - URLs validated or dismissed, images kept - ' +
      'each with its date, in a color for its age, to revisit.\n\n**Update Review** dates one today.' },
  ];

  // The Show and Actions strips' choices, kept for the next open while Remember Choices is ticked - in this browser's
  // localStorage, as NPT keeps its selection: one browser's convenience, not a setting every user of the Stash shares
  // (the user, 2026-10-24: "persist the show and action setting"). Anything but the shape written reads as not kept.
  var FILTERS_KEY = '__GTTx__.sbsFilters';
  // The Reason boxes' lists (the user, 2026-11-09: "The Reason pulldown is misbehaving. It lags for several seconds. Change it to be
  // sorted on most recently used, with an adjustable buffer size, like other LRUs"): per kind, the reasons last used first - one
  // written here, kept in this browser with when, and one on a review the compare read, by that review's date - and at most
  // "Reasons kept" of them, 10 to start, 0 to 50, as NPT's and FRETC's boxes keep theirs. Every reason the library holds, offered at
  // once, is what lagged: the browser's own list opens slowly with hundreds, and was filled again on every reason learned.
  var REASONS_KEY = '__GTTx__.sbsReasons', REASONS_KEPT_KEY = '__GTTx__.sbsReasonsKept', REASONS_DEFAULT = 10, REASONS_MAX = 50;
  function reasonsKept() {
    var n;
    try { n = parseInt(window.localStorage.getItem(REASONS_KEPT_KEY), 10); } catch (e) { n = NaN; }
    return isNaN(n) ? REASONS_DEFAULT : Math.max(0, Math.min(REASONS_MAX, n));
  }
  // `{ kind: [[reason, ms], ...] }`, newest first; what another version or a hand edit left is read as nothing.
  function storedReasons() {
    var v = null, out = {};
    try { v = JSON.parse(window.localStorage.getItem(REASONS_KEY) || 'null'); } catch (e) { v = null; }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.keys(v).forEach(function (k) {
        if (Array.isArray(v[k])) out[k] = v[k].filter(function (x) { return Array.isArray(x) && typeof x[0] === 'string' && !!x[0] && typeof x[1] === 'number'; });
      });
    }
    return out;
  }
  function storeReasons(map) {
    try { window.localStorage.setItem(REASONS_KEY, JSON.stringify(map)); } catch (e) { /* quota, private mode: kept for this open only */ }
  }
  // A reason written here: first in its kind's kept list, once, the list cut to the size.
  function rememberReason(kind, reason, at) {
    var map = storedReasons(), list = (map[kind] || []).filter(function (x) { return x[0] !== reason; });
    list.unshift([reason, at]);
    map[kind] = list.slice(0, reasonsKept());
    storeReasons(map);
  }
  // A new size, every kind's kept list cut to it there and then: 0 is how they are cleared.
  function setReasonsKept(v) {
    var n = parseInt(v, 10);
    try { window.localStorage.setItem(REASONS_KEPT_KEY, String(isNaN(n) ? REASONS_DEFAULT : Math.max(0, Math.min(REASONS_MAX, n)))); } catch (e) { /* as above */ }
    var map = storedReasons(), kept = reasonsKept();
    Object.keys(map).forEach(function (k) { map[k] = map[k].slice(0, kept); });
    storeReasons(map);
  }
  // The reasons a box offers: last used first, ties by name, at most `kept`.
  function reasonsShown(at, kept) {
    return Object.keys(at || {}).sort(function (a, b) { return at[b] - at[a] || (a < b ? -1 : a > b ? 1 : 0); }).slice(0, kept);
  }
  function onKeys(o) {
    var out = {};
    for (var k in o) if (hasOwn(o, k) && o[k] === true) out[k] = true;
    return out;
  }
  function storedFilters() {
    try {
      var v = JSON.parse(window.localStorage.getItem(FILTERS_KEY) || 'null');
      return v && typeof v.off === 'object' && v.off && typeof v.actOff === 'object' && v.actOff ? { off: onKeys(v.off), actOff: onKeys(v.actOff),
        fieldOff: onKeys(v.fieldOff || {}), byField: v.byField === true, ageOff: onKeys(v.ageOff || {}), reasonOff: onKeys(v.reasonOff || {}),
        readOff: onKeys(v.readOff || {}) } : null;
    } catch (e) { return null; }   // storage disabled or the value mangled: the defaults
  }
  function saveFilters(run) {
    if (run.focus) return;
    try { window.localStorage.setItem(FILTERS_KEY, JSON.stringify({ off: run.off, actOff: run.actOff, fieldOff: run.fieldOff, byField: run.byField, ageOff: run.ageOff,
      reasonOff: run.reasonOff, readOff: run.readOff })); } catch (e) { /* quota, private mode */ }
  }
  function clearFilters() {
    try { window.localStorage.removeItem(FILTERS_KEY); } catch (e) { /* likewise */ }
  }

  var _active = null;
  // `focus`: one entity's dialog, from Compare With Stash-Box... on its Edit form - `{ type, id, label, endpoints }` (`focusRead`).
  function startRun(focus) {
    if (_active) return;
    _active = new Run(focus);
    _active.begin();
  }

  function Run(focus) {
    // One entity's: read and compared alone, the same Show each time, nothing remembered (the user, 2026-11-11: "it should ignore
    // the Remember setting of the global task and show everything by default everytime") - but Reviewed, hidden until ticked; a
    // stale review still shows (2026-11-12: "focus on what's not reviewed yet, unless it requires my attention (like a stale)").
    this.focus = focus || null;
    // A scene's own Compare: Scene Variants' snapshot of it before any write, so its propagate offer follows the dialog's close - its
    // save watch stands down while this plugin holds a lease (the user, 2026-11-18: "Propagate Changes to Variants does not come up
    // automatically after a Compare With Stashbox").
    var svr = (coop().api || {})[SVR_ID];
    this.svrBefore = focus && focus.type === 'scenes' && svr && typeof svr.snapshot === 'function' && typeof svr.changed === 'function'
      ? Promise.resolve().then(function () { return svr.snapshot(focus.id); }).then(null, function () { return null; }) : null;
    this.boxes = [];
    this.box = null;
    this.entries = [];        // { t, e, sid, diffs, status, node } per entity read
    this.logText = [];
    this.logDropped = 0;
    this.state = 'idle';      // 'reading', 'listing', 'recording', 'undoing'
    this.records = [];        // { entry, line, btn, label, done } per line action drawn
    this.reasonLines = [];    // each Reason box with its line's actions, for `sync`
    this.keepOlds = [];       // each Take with a Keep Old box, for `sync`
    this.akaOuts = [];        // each Take Out "Also Known As:" box with the title actions it rides, for `sync`
    this.recSeq = 0;          // each record's creation order, kept when a line is drawn late (`drawLazy`)
    this.renamed = [];        // { type, id, from, to } written by Use <box> Name, handed to ENM after the run
    this.runs = [];           // Undo History runs this dialog recorded, oldest first
    this.confirming = null;
    this.stopping = false;
    this.stale = false;
    this.alive = true;
    var kept = this.focus ? null : storedFilters();
    this.off = kept ? kept.off : this.focus ? { pinned: true } : { only: true, pinned: true };   // what the Show strip hides, kept across a Rescan - and opens, remembered
    this.counts = { types: {}, kinds: {}, acts: {}, fields: {}, ages: {} };   // each filter box's numbers, kept to redraw (`applyFilter`)
    this.countText = {};      // what each of them last read, so a redraw with the same numbers does not flash
    this.countNum = {};       // and its first number
    this.actOff = kept ? kept.actOff : {};   // the actions the Actions strip hides, likewise
    this.byField = kept ? kept.byField : false;   // its By Field, likewise
    this.readOff = kept ? kept.readOff : {};   // the types not read (`drawRead`), likewise
    this.readNow = null;      // the types the listing shown read, by key (`scan`)
    this.fieldOff = kept ? kept.fieldOff : {};   // the fields its Fields row hides, likewise - only while that row is drawn (`fieldsOn`)
    this.ageOff = kept ? kept.ageOff : {};   // the ages its Age row hides, likewise - only while Reviewed is ticked (`agesOn`)
    this.reasonOff = kept ? kept.reasonOff : {};   // and on that row, the reviews with a reason or without one (`with`, `without`)
    this.ageN = {};   // how many Reviewed lines of each age
    this.ageLimits = ageLimitsOf(null);   // read with the settings at each scan
    this.trimRefused = {};   // aliases whose trimmed form another entity holds: not queued again while open
    this.tickedOnly = false;   // its Ticked Only, likewise
    this.lenLive = { on: false, v: null };   // the Duration Diagnostic section's Filter Here and its six boxes: this dialog's alone, never kept
    this.lenOpen = {};   // its groups open, by key
    this.logPick = { ticked: true, unticked: true, filtered: false };   // the lines Copy Log and Save Log take, chosen in `pickLog`
    this.heads = {};
    this.siteBtns = [];          // { btn, label, host and kind | m } per site's or URL's button (`drawSites`)
    this.build();
  }

  Run.prototype.build = function () {
    injectStyle();
    var self = this;
    this.backdrop = el('div', 'sbs-backdrop');
    this.modal = el('div', 'sbs-modal sbs-tall');
    this.backdrop.appendChild(this.modal);

    var head = this.headEl = el('div', 'sbs-head');
    var titleEl = head.appendChild(el('div', 'sbs-title', PLUGIN_SHORT_NAME + ' - ' + TASK_NAME.replace(/\.\.\.$/, '') +
      (this.focus ? ' - ' + this.focus.label : '')));
    this.staleEl = el('div', 'sbs-stale sbs-hidden', '');
    head.appendChild(this.staleEl);
    var note = head.appendChild(el('div', 'sbs-note', 'Compares only, but for the buttons on a line: Keep Name keeps the ' +
      'stash-box\'s name in "' + FIELD + '" and adds it as an alias; Validate, Dismiss and the Keep buttons keep a dated review in "' + REVIEWED +
      '"; the others take a field, an alias, an image, a description or a URL. Each ' + (C.asks('tick') ? 'asks for a second press and ' : '') + 'is recorded in ᝯㄝₓ Core\'s Undo History.'));
    var legend = head.appendChild(el('div', 'sbs-legend', 'Every performer, tag, studio and scene linked to the stash-box, compared field by ' +
      'field with its entry there, mapped as Stash\'s own tagger maps it. Tag parents and performer images are not compared; ' +
      'a studio\'s image and a scene\'s cover are, by a small fingerprint, where the stash-box\'s image host lets the page read it. A name recorded ' +
      'as the stash-box\'s own is not listed.'));
    // Folded under the title, kept folded while Remember Choices is ticked (the user, 2026-11-11).
    C.foldDesc(titleEl, [note, legend], 'sbs', function () { return !!storedFilters(); });
    this.readEl = head.appendChild(el('div', 'sbs-boxrow sbs-readrow'));
    this.modal.appendChild(head);

    // The text in a span of its own, so the busy cursor after it (`sync`) outlives every rewrite of it.
    this.progressRow = this.modal.appendChild(el('div', 'sbs-progress sbs-progress-sum'));
    this.progressEl = this.progressRow.appendChild(el('span', null, 'Reading Stash\'s stash-boxes…'));
    // The row's whole text on hover, whatever wrote it, at Tooltip Text Size (the user, 2026-11-11).
    var row = this.progressRow, said = this.progressEl;
    // Disconnected in `close`: left observing, it kept the whole closed run alive (the memory report, 2026-11-12).
    if (typeof MutationObserver === 'function') {
      this.saidObs = new MutationObserver(function () { row.title = said.textContent; });
      this.saidObs.observe(said, { childList: true, characterData: true, subtree: true });
    }
    this.filterEl = el('div', 'sbs-filter sbs-hidden');
    this.modal.appendChild(this.filterEl);
    this.actEl = el('div', 'sbs-filter sbs-actfilter sbs-hidden');
    this.modal.appendChild(this.actEl);
    this.fieldEl = el('div', 'sbs-filter sbs-actfilter sbs-fieldfilter sbs-hidden');
    this.modal.appendChild(this.fieldEl);
    this.ageEl = el('div', 'sbs-filter sbs-actfilter sbs-agefilter sbs-hidden');
    this.modal.appendChild(this.ageEl);
    this.listEl = el('div', 'sbs-log');
    this.modal.appendChild(this.listEl);

    var foot = el('div', 'sbs-foot');
    this.stopBtn = button('Stop', 'sbs-stop sbs-hidden');
    this.stopBtn.title = '# Stop reading after the request in flight, and list what was read so far';
    this.copyBtn = button('Copy Log', 'sbs-copy');
    this.copyBtn.title = '# Copy the counters, the differences and every message as plain text\nThe differences: ticked, unticked, hidden by a filter, as you choose next.';
    this.saveLogBtn = button('Save Log', 'sbs-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies, as a text file\nThe lines chosen next, the file named by the date and time. A long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    this.rescanBtn = button('Rescan', 'sbs-rescan');
    // Glows when a sibling's settings this compare reads are saved in another tab (Core's `markReaders`), as when its own are.
    this.rescanBtn.setAttribute('data-gttx-reads', NPT_ID + ' ' + SVR_ID + ' ' + PTP_ID);
    this.closeBtn = button('Close', 'sbs-close');
    this.closeBtn.title = '# Close the dialog\nReading stops; Undo History keeps what was recorded.';
    this.undoBtn = button('Undo', 'sbs-undo sbs-hidden');
    paintButton(this.undoBtn, PLUGIN_BTN_VARIANT);
    this.undoBtn.title = '# Take back everything this dialog wrote, newest run first, from Undo History\nEach value goes back ' +
      'as it was, a locked field\'s too.';
    this.undoBtn.addEventListener('click', function () { if (C.pressTwice(self, self.undoBtn, 'write', 'undo')) self.undo(); });
    // One "All" button per kind of action listed: every open line of that kind shown.
    this.kindBtns = {};
    ACTIONS.forEach(function (A) {
      var b = self.kindBtns[A.k] = button(A.label + ' All', 'sbs-all-' + A.k + ' sbs-hidden');
      paintButton(b, PLUGIN_BTN_VARIANT);
      b.addEventListener('click', function () { self.pressKindAll(A); });
    });
    this.recordAllBtn = button('Apply²', 'sbs-recordall sbs-hidden');
    paintButton(this.recordAllBtn, PLUGIN_BTN_VARIANT);
    this.recordAllBtn.addEventListener('click', function () { self.pressRecordAll(); });
    this.unselAllBtn = button('Unselect All', 'sbs-unselall sbs-hidden');
    this.unselAllBtn.title = 'Untick every change shown.';
    this.unselAllBtn.addEventListener('click', function () { self.tickAll(false); });
    this.selAllBtn = button('Select All', 'sbs-selall sbs-hidden');
    this.selAllBtn.title = '# Tick every change shown\nOf two that cannot both be done, the **left** one, taking the stash-box\'s ' +
      'value - a type or kind the **Show** strip hides is left alone.\n---\nNothing is written until **Apply²** is pressed twice.';
    this.selAllBtn.addEventListener('click', function () { self.tickAll(true, false); });
    this.selKeepBtn = button('Select Keep All', 'sbs-selkeep sbs-hidden');
    this.selKeepBtn.title = '# Tick every change shown\nOf two that cannot both be done, the **right** one, keeping this ' +
      'library\'s value - a type or kind the **Show** strip hides is left alone.\n---\nNothing is written until **Apply²** is pressed twice.';
    this.selKeepBtn.addEventListener('click', function () { self.tickAll(true, true); });
    // Refresh Cache Now, where Clear Cache was (the user, 2026-11-25: "change the [Clear Cache] button in into a [Refesh Cache Now]? The
    // difference is that in case of outage, we don't use the old cache" - then, 2026-11-26: "Old is better than missing"): nothing is
    // forgotten first, so an entry the box does not answer is listed from its copy, as in any scan (`readBox`'s `fell`).
    this.refreshCacheBtn = button('Refresh Cache Now', 'sbs-refreshcache');
    paintButton(this.refreshCacheBtn, 'btn-primary');
    this.refreshCacheBtn.title = '# Read every entry from this stash-box again, now\nNothing is taken from this browser\'s cache in this scan, however ' +
      'fresh; each entry read replaces its cached copy.\n\nAn entry the stash-box does not answer - it is down - is listed from its old copy, its age in ' +
      'the highlight, and the log says how many.\n---\nOnly reads: nothing in Stash changes. Entries are kept as long as ' +
      '**Cache Duration in Days** says (`' + CACHE_DAYS + '` by default) otherwise.';
    this.refreshCacheBtn.addEventListener('click', function () { self.refreshCache(); });
    this.saveLenBtn = button('Save Durations Filter', 'sbs-savelen sbs-hidden');
    paintButton(this.saveLenBtn, PLUGIN_BTN_VARIANT);
    this.saveLenBtn.addEventListener('click', function () { self.saveLengths(); });

    this.stopBtn.addEventListener('click', function () {
      if ((self.state !== 'reading' && self.state !== 'recording') || self.stopping) return;
      self.stopping = true;
      if (self.halt) self.halt();
      self.msg('INFO', 'Stopping after the request in flight.');
      self.sync();
    });
    this.copyBtn.addEventListener('click', function () { self.pickLog(false); });
    this.saveLogBtn.addEventListener('click', function () { self.pickLog(true); });
    this.rescanBtn.addEventListener('click', function () { self.scan(); });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    var allRow = el('div', 'sbs-allrow');
    this.allGroups = ACTION_GROUPS.map(function (g) {
      var box = allRow.appendChild(el('span', 'sbs-allgroup'));
      box.appendChild(el('span', 'sbs-filter-label', g[0] + ':'));
      g[1].forEach(function (k) { box.appendChild(self.kindBtns[k]); });
      return { box: box, keys: g[1] };
    });
    this.modal.appendChild(allRow);
    this.allRow = allRow;
    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.recordAllBtn, this.closeBtn, this.stopBtn, this.undoBtn, this.rescanBtn, this.copyBtn, this.saveLogBtn, this.refreshCacheBtn, this.saveLenBtn]
      .forEach(function (b) { foot.appendChild(b); });
    foot.appendChild(el('div', 'sbs-spacer'));
    foot.appendChild(this.unselAllBtn);
    foot.appendChild(this.selKeepBtn);
    foot.appendChild(this.selAllBtn);
    this.modal.appendChild(foot);

    C.wireEscape(this, 'sbs');
    document.body.appendChild(this.backdrop);
  };

  // A text or a visibility set only when it differs (see `sync`).
  // A tag's name with its synthetic marks written in (Core's `tagText`), for a log line or a tooltip; any other entity's as it is.
  // In its quotes; a scene with no title is no title to quote - its file, or "Untitled Scene", bare.
  function nameOf(t, e) { return t.key === 'tags' ? tagQuoted(e.name, e.id) : e.untitled ? e.name : '"' + e.name + '"'; }
  // With its type's word before it, as Core names one: `Scene "Beach Day"`, `Untitled Scene beach.mp4`, `Untitled Scene`.
  function typed(t, e) { return e.untitled ? C.entityText(t.label, '', e.file || '') : [t.label, nameOf(t, e)].join(' '); }
  function setText(node, text) { if (node.textContent !== text) node.textContent = text; }
  // A URL as a link opening where Core's links open - http or https only: a "javascript:" value from the library or the
  // stash-box stays text, never something to click (Core's `urlLink`).
  // Whole, `https://` too: the lines compare addresses (the user, 2026-11-18: "don't trim the stashbox ones").
  function urlLink(u) { return C.urlLink(u, 'sbs-url', true); }
  // A reason's or a note's words in a tooltip, in the highlight (Core's `tipNote`; the user, 2026-11-18: "Display all annotation text in
  // tooltips in highlighted orange").
  var tipNote = C.tipNote;
  // A name as a link to its entry on the stash-box (`seg`: href, text, title).
  function boxLink(seg) {
    var a = el('a', 'sbs-ent', seg.text);
    a.href = seg.href;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    a.title = seg.title;
    return a;
  }
  // A scene's Studio line in parts, each name a link - the names alone, their quotes plain - whose text joined is the line's; null
  // when it is not (`text` said otherwise), and the line is drawn as text.
  function studioSegs(d, text, box) {
    var there = { href: boxBase(box) + '/studios/' + d.sid, text: d.there, title: 'Open this studio\'s entry on ' + box.name + '.' };
    var segs = d.kind === 'different' ? ['Different - Studio: "', d.hereSt ? { ent: d.hereSt } : d.here, '" here, "', there, '" on ' + box.name]
      : ['Missing here - Studio: ', there];
    if (d.mine && d.note) segs.push(' - here "', { ent: d.mine }, '" [' + d.mine.id + '], linked to it');
    var joined = segs.map(function (sg) { return typeof sg === 'string' ? sg : sg.ent ? sg.ent.name : sg.text; }).join('');
    if (text.indexOf(joined) !== 0) return null;
    if (text.length > joined.length) segs.push(text.slice(joined.length));
    return segs;
  }
  // An entity's name as a link to its page, with Core's hover card.
  function entLink(t, e, text) {
    var a = el('a', 'sbs-ent' + (e.file ? ' gttx-file' : ''), text);   // named by its file: in italics, as Core draws one
    a.href = t.route + e.id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    entityTip(a, t.key, String(e.id));
    return a;
  }
  // A line's text with every http or https URL in it a link (the user, 2026-10-23: "Add link on the URLs"); the text unchanged.
  // What a line names as recorded, after its text: drawn, and in Copy Log (review 2026-10-24).
  function recordedNote(l) {
    return l.d && l.d.recorded !== undefined ? ' (recorded: "' + l.d.recorded + '"' + (l.d.recordedOn ? ' ' + l.d.recordedOn : '') + ')' : '';
  }
  // A time in a line's reason too (the user, 2026-11-11): on a scene's line (`scene`: its id and longest file) its own scene's, within
  // that file - past it, text - and `scene <id> @<time>` on any line. Core's `linkText`, times from the reason on.
  function linkText(node, text, scene) {
    C.linkText(node, text, { scene: scene, timesFrom: text.indexOf(REASON_SAID), cls: 'sbs-url', full: true, never: 'A reason is your own words, never checked.' });
  }
  // `_sbsOff` mirrors it, this the one place a line's display is set: `sync` asks it of every line, and a style read each, 200,000
  // lines, was most of a tick's time.
  function setDisplay(node, on) { var v = on ? '' : 'none'; node._sbsOff = !on; if (node.style.display !== v) node.style.display = v; }
  function shownRec(m) { return !m.line.node._sbsOff && !m.entry.node._sbsOff; }
  // A line's box ticked or not, and `_on` with it: every write SBS makes goes through here, and a tick of yours sets `_on` in
  // `onTick`, so a tick's refresh reads no box but its own and its rivals'. Every other refresh reads them all (`tickStamp`).
  function setTick(m, on) { m.box.checked = !!on; m._on = !!on; }
  // The time left at the pace so far, worded as De-Spicer words it.
  function aboutLeft(ms) {
    if (!(ms >= 0) || !isFinite(ms)) return '';
    var s = Math.round(ms / 1000);
    return s >= 90 ? 'about ' + Math.round(s / 60) + ' min left' : s >= 10 ? 'about ' + Math.round(s / 10) * 10 + ' s left'
      : 'a few seconds left';
  }

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*sbs-hidden/g, '') + (visible ? '' : ' sbs-hidden');
  };

  Run.prototype.begin = function () {
    this.checkVersion();
    this.scan();
  };

  Run.prototype.checkVersion = function () {
    var self = this;
    C.installedVersion(PLUGIN_ID, 'SBSPluginVersion').then(function (installed) {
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

  // Stash's stash-boxes, then this library's linked performers and tags, then the stash-box's entries.
  Run.prototype.scan = function () {
    if (this.state !== 'idle' && this.state !== 'listing') return;
    var self = this;
    this.disarm();
    this.state = 'reading';
    this.stopping = false;
    // A Rescan keeps the entities it drew, each put back as it is where it reads the same (`addOrReuse`).
    this.reuse = this.focus ? null : this.keepForReuse();
    this.entries = [];
    this.clearList();
    this.drawFilter();
    this.progressEl.textContent = 'Reading Stash\'s stash-boxes…';
    var reads = this.readNow = {};
    TYPES.forEach(function (t) { if (!self.readOff[t.key]) reads[t.key] = true; });
    if (this.focus) { reads = this.readNow = {}; reads[this.focus.type] = true; }
    C.clearStale(this.rescanBtn);
    this.drawRead();
    this.sync();
    var started = Date.now();
    self.phases = { start: started };   // each phase's end, for the Timing line
    gqlRequest('query SBSBoxes { configuration { general { stashBoxes { endpoint api_key name max_requests_per_minute } } } }', null)
      .then(function (d) {
        if (!self.alive) return null;
        self.boxes = ((((d || {}).configuration || {}).general || {}).stashBoxes || []).filter(function (b) { return b && b.endpoint; });
        if (!self.boxes.length) {
          self.progressEl.textContent = 'No stash-box is set up in Stash. Add one - StashDB, say - in Settings → Metadata ' +
            'Providers → Stash-box Endpoints, then Rescan.';
          return null;
        }
        var still = self.box && self.boxes.filter(function (b) { return b.endpoint === self.box.endpoint; })[0];
        var linkedTo = self.focus && self.boxes.filter(function (b) { return self.focus.endpoints.indexOf(b.endpoint) !== -1; })[0];
        self.box = still || linkedTo || self.boxes[0];
        self.drawBoxPick();
        self.progressEl.textContent = 'Reading the performers, tags, studios and scenes linked to ' + self.box.name + '…';
        var partialField = '';
        // Before either read: which side has a scene's production date decides what each is asked.
        return prodReady(self.box).then(function () { return variantApi(); }).then(function (v) {
          var f = partialField = v.field;
          self.variantOf = v.of;
          var sc = TYPE_BY.scenes, order = 'filter: { per_page: -1, sort: "title", direction: ASC }';
          // One entity's dialog: that entity alone, by its id - a scene still under this box's link or as a partial of it, by an `id` in its
          // filter: Stash answers `ids:` without the filter (`FindScenes`), so a partial came back as linked too, and was listed twice -
          // once compared, once with its reviews stale (the user, 2026-11-11: "Note the 2 scenes for the same one twice").
          var one = self.focus && self.focus.type !== 'scenes' ? 'ids: ' + JSON.stringify([self.focus.id]) + ', ' : '';
          var sceneOne = self.focus && self.focus.type === 'scenes' ? 'id: { value: ' + Number(self.focus.id) + ', modifier: EQUALS }, ' : '';
          // Every type's read, built one way three times: `all`, the whole of it; `since`, only what changed after `since`; `ids`, each
          // entity's id alone, so what is gone since is known (`readLocal`).
          var query = function (mode, since) {
            var upd = mode === 'since' ? 'updated_at: { value: ' + JSON.stringify(since) + ', modifier: GREATER_THAN }, ' : '', suffix = mode === 'ids' ? '_ids' : '';
            return TYPES.filter(function (t) { return reads[t.key] || reads.scenes; }).map(function (t) {
              // Scenes: only those linked to this box - a library holds tens of thousands.
              return t.key + suffix + ': ' + t.find + '(' + (self.focus && self.focus.type === t.key ? one : '') + (t.scenes ? 'scene_filter: { ' + sceneOne + upd +
                'stash_ids_endpoint: { endpoint: ' + JSON.stringify(self.box.endpoint) + ', modifier: NOT_NULL } }, ' : upd ? t.filter + ': { ' + upd + '}, ' : '') +
                'filter: { per_page: -1, sort: "' + (t.scenes ? 'title' : 'name') + '", direction: ASC }) { ' + t.list + ' { ' +
                (mode === 'ids' ? 'id' : reads[t.key] ? t.sel : t.narrow || t.sel) + ' } }';
            }).join(' ') + (f && reads.scenes ? ' partials' + suffix + ': findScenes(scene_filter: { ' + sceneOne + upd + 'custom_fields: [{ field: $field, value: $line, ' +
              'modifier: MATCHES_REGEX }] }, ' + order + ') { scenes { ' + (mode === 'ids' ? 'id' : sc.sel) + ' } }' : '');
          };
          var head = 'query SBSLocal' + (f && reads.scenes ? '($field: String!, $line: [Any!])' : '') + ' { ';
          var vars = f && reads.scenes ? { field: f, line: ['(^|\n)' + reEscape(boxHost(self.box)) + ':'] } : null;
          // The selection in the key: scenes kept from a read without the production date are read whole again with it.
          return self.readLocal(JSON.stringify([self.box.endpoint, Object.keys(reads).sort(), f || '', _prodHere ? PROD : '']), function (since) {
            return gqlRequest(head + (since ? query('since', since) + ' ' + query('ids') : query('all')) + ' }', vars);
          });
        }).then(function (local) { self.phases.local = Date.now(); return self.readBox(withPartials(local, self.box, partialField)); })
          .then(function (o) { self.phases.box = Date.now(); return self.compareImages(o); })
          .then(function (o) { self.phases.images = Date.now(); return o; })
          // The rest at once: one after the other they were 4.4 s of the user's compare (2026-11-07).
          .then(function (o) {
            return Promise.all([
              (reads.scenes ? prunePlanner() : Promise.resolve(null)).then(function (p) { o.prune = p; }),
              titleParts((((o.local || {}).scenes || {}).scenes), function () {
                self.progressEl.textContent = 'Reading ' + SVR_NAME + '\' names for the partial-duration scenes…';
              }).then(function (p) { o.titleParts = p; }),
              markPromos((((o.local || {}).scenes || {}).scenes)),
              C.gifAllowed().then(function (on) { o.gifOn = on; }, function () {}),
              fixForms().then(function (on) { o.fixForms = on; }),
              unlinkedTags().then(function (on) { o.unlinked = on; }),
              unlinkedPerfs().then(function (on) { o.unlinkedPerfs = on; }),
              inheritRead((((o.local || {}).scenes || {}).scenes) || []).then(function (r) { o.inherit = r; }),
              (reads.scenes ? ownedRead() : Promise.resolve({})).then(function (r) {
                o.owned = r && r.owner ? r : null;
                // Said in the log, not the console alone (the fault sweep, 2026-12-09).
                if (!r && self.alive) self.msg('WARN', 'The ᝯㄝₓ plugins\' settings could not be read, so no Keep Tag is ticked for a tag one of them works by. Rescan reads them again.');
              }),
              reviewLimits().then(function (l) { self.ageLimits = l; }),
              lengthLimits().then(function (l) { self.lengthLimits = l; }),
            ]).then(function () { return o; });
          });
      })
      .then(function (o) {
        if (!o || !self.alive) return o;
        // Said before the list is drawn - one block of the page's time - and given a frame to show. A tab out of sight runs no frame
        // until it is shown again, so there the list goes on at once, as Core's own wait does, and a tab hidden while it waits for the
        // frame goes on as it is hidden (the user, 2026-11-16: "The SBS compare still stops before drawing the list when tab not in view").
        self.progressEl.textContent = 'Drawing the list…';
        return new Promise(function (res) {
          var done = false, go = function () {
            if (done) return;
            done = true;
            document.removeEventListener('visibilitychange', go);
            nextSlice(function () { res(o); });
          };
          if (window.requestAnimationFrame && !document.hidden) {
            document.addEventListener('visibilitychange', go);
            window.requestAnimationFrame(go);
          } else go();
        });
      })
      .then(function (outcome) {
        if (!self.alive) return null;
        var t2 = self.phases.ready = Date.now();
        return (outcome ? self.render(outcome, Date.now() - started) : Promise.resolve()).then(function () {
          self.reuse = null;   // what was not put back goes with it
          return { outcome: outcome, t2: t2 };
        });
      })
      .then(function (drawn) {
        if (!drawn || !self.alive) return;
        var outcome = drawn.outcome, t2 = drawn.t2;
        var tm = outcome && outcome.timing;
        if (tm) {
          self.msg('INFO', 'Images: ' + plural(tm.compared, 'pair') + ' compared in ' + inSecs(tm.images) + ', ' +
            plural(tm.gifsRead || 0, 'picture') + ' checked for animated GIFs in ' + inSecs(tm.gifs || 0) + '; the list drawn in ' +
            inSecs(Date.now() - t2) + '.');
        }
        // Where the time went, phase by phase (the user, 2026-11-07: "Can we make the SBS dialog loading faster?").
        var ph = self.phases;
        if (ph && ph.drawn && ph.compared && ph.images) {
          self.msg('INFO', 'Timing: read here in ' + inSecs(ph.local - ph.start) + (self.localChanged != null ? ' (only what changed since the last read: ' +
            plural(self.localChanged, 'entity', 'entities') + ')' : '') + ', from ' + self.box.name + ' in ' + inSecs(ph.box - ph.local) + ', images in ' +
            inSecs(ph.images - ph.box) + ', the rest read in ' + inSecs(ph.ready - ph.images) + ', compared in ' + inSecs(ph.compared - ph.ready) + ', the list drawn in ' +
            inSecs(ph.drawn - ph.compared) + ' (' + drawnCount(self) + '); ' + inSecs(ph.drawn - ph.start) + ' in all.');
        }
        if (outcome && self.lengthLimits) self.lengthsReview(outcome);
        self.state = 'listing';
        self.sync();
        if (self.silent && self.silent.length && !self.stale && !self.stopping) self.record(self.silent, true);
      }, function (e) {
        if (!self.alive) return;
        self.state = 'listing';
        // A draw that threw never reached its last slice: Stop is hidden while `drawing`.
        self.drawing = false;
        self.progressEl.textContent = 'The comparison could not be made.';
        self.msg('ERROR', e && e.message ? e.message : String(e));
        self.sync();
      });
  };

  // Scene Variants' variant stash-id field, by its name as it is set there, and the keys its sets join a scene by (`of`) - '' and null
  // where it is not installed.
  function variantApi() {
    var api = (coop().api || {})[SVR_ID], none = { field: '', of: null };
    if (!api || typeof api.stashIds !== 'function') return Promise.resolve(none);
    return Promise.resolve(api.stashIds()).then(function (x) {
      return { field: (x && typeof x.field === 'string' && x.field) || '', of: x && typeof x.of === 'function' ? x.of : null };
    }, function () { return none; });
  }
  // A variant set's scenes one after another (the user, 2026-11-11: "group the scene variant together. They typically require the same
  // actions"): a set as Scene Variants joins it - a stash-id of any box, a line in its field (`of`) - and by this box's stash-id, which
  // also joins a partial-duration cut to its scene; each set where its first scene falls, its scenes in the order read (by title).
  function variantOrder(list, of) {
    var up = list.map(function (x, i) { return i; }), at = {};
    var top = function (i) { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    list.forEach(function (x, i) {
      var keys = ['sid:' + x.sid];
      if (of) { try { keys = keys.concat(of(x.e) || []); } catch (e) { /* its stash-id alone */ } }
      keys.forEach(function (k) {
        if (!k) return;
        if (!hasOwn(at, k)) { at[k] = i; return; }
        var a = top(at[k]), b = top(i);
        if (a !== b) up[Math.max(a, b)] = Math.min(a, b);
      });
    });
    return list.map(function (x, i) { return { x: x, g: top(i), i: i }; })
      .sort(function (a, b) { return a.g - b.g || a.i - b.i; }).map(function (o) { return o.x; });
  }
  // Normalize Parent Tags' planner for scenes, else null: a missing tag its Prune would take off again is left out (`sceneDiffs`) -
  // its Prune run by hand as much as by its auto-mode (the user, 2026-11-10). Null where it rolls scenes up: a parent is put back there.
  function prunePlanner() {
    return nptPlanner().then(function (p) { return p && p.autoMode !== 'rollup' && typeof p.plan === 'function' ? p : null; });
  }
  // NPT's bound planner for scenes, in any mode, or null where it is not installed or fails to load.
  function nptPlanner() {
    var api = (coop().api || {})[NPT_ID];
    if (!api || typeof api.prepare !== 'function') return Promise.resolve(null);
    return Promise.resolve(api.prepare({ entityType: 'scene' })).then(function (p) { return p || null; }, function () { return null; });
  }
  // Scene Variants' title parts, { <scene id>: { base, postfix } }, where a partial-duration scene was read, else {}: once a scan
  // (`sceneDiffs`), asked for the partials' own sets - a Scene Variants that cannot narrow reads every set, 2.3 s of a compare on
  // the user's library copy (2026-11-07).
  // The scenes wearing Scene Variants' partial-duration tag, marked `promo`: their main file's duration is never compared.
  // Without Scene Variants, or where it cannot say, none is marked.
  function markPromos(scenes) {
    var api = (coop().api || {})[SVR_ID];
    if (!api || typeof api.roles !== 'function' || !(scenes || []).length) return Promise.resolve();
    return Promise.resolve(api.roles()).then(function (roleOf) {
      scenes.forEach(function (sc) {
        var role = roleOf(sc);
        if (role === 'pl') sc.promo = true;
        if (role === 'fl' && (sc.partialSids || []).length) sc.fullTag = true;
      });
    }, function () {});
  }
  function titleParts(scenes, reading) {
    var api = (coop().api || {})[SVR_ID], parts = (scenes || []).filter(function (sc) { return sc.partialSids; });
    if (!api || typeof api.titleParts !== 'function' || !parts.length) return Promise.resolve({});
    reading();
    return Promise.resolve(api.titleParts({ scenes: parts })).then(function (m) { return m || {}; }, function () { return {}; });
  }
  // A box's host, as Scene Variants writes it before an id: `stashdb.org:<id>`.
  function boxHost(box) { return String(box.endpoint || '').replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split('/')[0]; }
  function reEscape(v) { return String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // A partial-duration scene - no stash-id of this box, its entry's id in Scene Variants' field as `<host>:<id>` - listed with the
  // scenes linked to the box, its ids as `partialSids` (the user, 2026-11-05: "Sync'ing should also happen for partial scenes").
  // **A Rescan reads only what changed here** (the user, 2026-11-16: "go ahead with 4"): the performers, tags, studios and scenes
  // read once in full, then, on each Rescan of the same stash-box and types, only those changed since - by Stash's own `updated_at` -
  // with every id to drop what is gone: 9.6 s of the user's 125.7 s compare read the whole library each time. "Since": the latest
  // change a read saw, less how long that read took and 5 s - Stash's clock alone, never this browser's: an entity changed while
  // a read ran was changed after the read began, so no later than that latest change less the read's duration. Less 12 h too:
  // Stash compares `updated_at` as text, as its server wrote it in its own zone - `2026-11-16T04:04:35-08:00` - so a UTC "since"
  // missed what changed in the last hours west of Greenwich, an Apply's own writes listed again (the user, 2026-11-16: "Rescan does
  // not seem to work"); 12 h is as far as any zone lies behind UTC. What that reads again unchanged is no change (`dropSame`). A
  // read whose lists carry no `updated_at`, a focus run, another box or other types: the whole of it. `ask(since)` sends the read.
  Run.prototype.readLocal = function (key, ask) {
    var self = this, snap = !this.focus && this.localSnap && this.localSnap.key === key ? this.localSnap : null, t0 = Date.now();
    var bump = function (types) { var g = self.gens = self.gens || {}; types.forEach(function (k) { g[k] = (g[k] || 0) + 1; }); };
    var full = function () {
      return ask(null).then(function (d) { self.keepLocal(key, d, null, Date.now() - t0); bump(TYPES.map(function (t) { return t.key; })); return d; });
    };
    if (!snap) return full();
    return ask(snap.since).then(function (d) {
      var merged = mergeLocal(snap.local, d || {});
      if (!merged) return full();
      d = dropSame(snap.local, d);
      self.keepLocal(key, merged, snap, Date.now() - t0, d);
      self.localChanged = changedCount(d);
      bump(TYPES.map(function (t) { return t.key; }).filter(function (k) {
        var b = d[k] || {}, l = b[Object.keys(b)[0]] || [], gone = ((d[k + '_ids'] || {})[Object.keys(b)[0]] || []).length !== (((snap.local[k] || {})[Object.keys(b)[0]]) || []).length;
        return l.length > 0 || gone;
      }));
      return merged;
    }, function () { return full(); });
  };
  Run.prototype.keepLocal = function (key, local, prev, ms, got) {
    if (this.focus) return;
    var top = prev ? prev.top : -Infinity;
    Object.keys(got || local || {}).forEach(function (k) {
      if (/_ids$/.test(k)) return;
      var block = (got || local)[k] || {}, list = block[Object.keys(block)[0]] || [];
      list.forEach(function (x) { var at = Date.parse(x && x.updated_at); if (!isNaN(at) && at > top) top = at; });
    });
    if (!prev) this.localChanged = null;
    // No `updated_at` to go by: no snapshot, the next read whole. A copy of its own, taken before the compare adds to the read
    // (`withPartials` puts the partials among the scenes) or marks its entities.
    var copy = function (v) { return typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)); };
    this.localSnap = isFinite(top) ? { key: key, local: copy(local), top: top, since: new Date(top - ms - 5000 - 12 * 3600000).toISOString().replace(/\.\d+Z$/, 'Z') } : null;
  };
  // `got`'s lists less each entity reading exactly as `old` keeps it, so neither counted nor drawing its type's lines again (`gens`).
  function dropSame(old, got) {
    var out = {};
    Object.keys(got).forEach(function (k) {
      var block = got[k] || {}, listName = Object.keys(block)[0], fresh = {}, same = {};
      out[k] = block;
      if (/_ids$/.test(k) || !listName || !Array.isArray(block[listName])) return;
      block[listName].forEach(function (x) { fresh[String(x.id)] = JSON.stringify(x); });
      (((old || {})[k] || {})[listName] || []).forEach(function (x) { var id = String(x.id); if (id in fresh && fresh[id] === JSON.stringify(x)) same[id] = true; });
      out[k] = {};
      out[k][listName] = block[listName].filter(function (x) { return !same[String(x.id)]; });
    });
    return out;
  }
  // `old`'s lists with `got`'s changed entities in place of their earlier reads, a new one in its place by name, and those its ids no
  // longer hold taken out: each list as a whole read gives it. Null where a list's ids are missing, so it is read whole instead.
  function mergeLocal(old, got) {
    var out = {}, ok = true;
    Object.keys(old || {}).forEach(function (k) {
      var block = old[k] || {}, listName = Object.keys(block)[0];
      if (!listName) { out[k] = block; return; }
      var ids = (got[k + '_ids'] || {})[listName];
      if (!Array.isArray(ids)) { ok = false; return; }
      var keep = {}, fresh = {};
      ids.forEach(function (x) { keep[String(x.id)] = true; });
      // Every entity changed is one there is now: an id list without one is no answer to go by, and the whole is read instead.
      (((got[k] || {})[listName]) || []).forEach(function (x) { fresh[String(x.id)] = x; if (!keep[String(x.id)]) ok = false; });
      var list = block[listName].filter(function (x) { return keep[String(x.id)]; }).map(function (x) {
        var n = fresh[String(x.id)];
        if (n) delete fresh[String(x.id)];
        return n || x;
      });
      Object.keys(fresh).forEach(function (id) {
        if (!keep[id]) return;
        var x = fresh[id], name = String(x.name || x.title || '').toLowerCase(), at = 0;
        while (at < list.length && String(list[at].name || list[at].title || '').toLowerCase().localeCompare(name) <= 0) at++;
        list.splice(at, 0, x);
      });
      out[k] = {};
      out[k][listName] = list;
    });
    return ok ? out : null;
  }
  function changedCount(got) {
    var n = 0;
    Object.keys(got || {}).forEach(function (k) { if (/_ids$/.test(k)) return; var b = got[k] || {}; n += (b[Object.keys(b)[0]] || []).length; });
    return n;
  }

  function withPartials(local, box, field) {
    var parts = ((((local || {}).partials || {}).scenes) || []), scenes = ((local || {}).scenes || {}).scenes;
    if (!parts.length || !scenes) return local;
    var head = boxHost(box) + ':', prov = providerOf(box);
    // One with a stash-id of this stash-box, by this address or another (the stale loop's `elsewhere`), is a full scene: no partial.
    parts.forEach(function (sc) {
      if ((sc.stash_ids || []).some(function (x) { return providerOf({ endpoint: x.endpoint }) === prov; })) return;
      var ids = String((sc.custom_fields || {})[field] || '').split('\n').map(trim).filter(function (l) { return l.indexOf(head) === 0; })
        .map(function (l) { return l.slice(head.length).toLowerCase(); }).filter(function (x) { return UUID.test(x); });
      if (!ids.length) return;
      sc.partialSids = ids;
      scenes.push(sc);
    });
    return local;
  }

  // Every linked entity's entry, `BATCH` to a request, one request at a time under the box's own
  // rate; then the entries merges point to. Resolves with what was read, whatever stopped it.
  Run.prototype.readBox = function (local) {
    var self = this, box = this.box, remote = {}, linked = [], bad = 0, tree = { parentOf: {}, nameOf: {}, sidsOf: {} };
    TYPES.forEach(function (t) { remote[t.key] = {}; });
    // A scene is listed by its title - read under `name` - or its file's name where it has none; its cover is its image.
    ((((local || {}).scenes || {}).scenes) || []).forEach(function (e) {
      // With no title it goes by its file, as Core names one (`typed`): `untitled`, and `file` the file's name where one is read.
      e.untitled = !str(e.name);
      e.file = e.untitled ? str(((e.files || [])[0] || {}).basename) : '';
      e.name = str(e.name) || e.file || C.entityText('Scene', '', '');
      e.image_path = (e.paths || {}).screenshot || '';
    });
    // Every studio's parent, linked or not, and its links to this box, for telling a parent the stash-box names this
    // library's own - or higher up its tree.
    ((((local || {}).studios || {}).studios) || []).forEach(function (e) {
      tree.nameOf[String(e.id)] = str(e.name);
      tree.sidsOf[String(e.id)] = (e.stash_ids || []).filter(function (s) { return s.endpoint === box.endpoint; })
        .map(function (s) { return String(s.stash_id).toLowerCase(); });
      if (e.parent_studio && e.parent_studio.id != null) tree.parentOf[String(e.id)] = String(e.parent_studio.id);
    });
    var on = this.readNow;
    TYPES.forEach(function (t) {
      if (on && !on[t.key]) return;   // read for the scenes' lines alone (`drawRead`)
      ((((local || {})[t.key] || {})[t.list]) || []).forEach(function (e) {
        (e.stash_ids || []).forEach(function (s) {
          if (s.endpoint !== box.endpoint) return;
          if (UUID.test(String(s.stash_id))) linked.push({ t: t, e: e, sid: String(s.stash_id).toLowerCase() });
          else {
            bad++;
            self.msg('WARN', typed(t, e) + ' [' + e.id + '] holds "' + s.stash_id + '", which is not a stash-box id: not compared.');
          }
        });
        (e.partialSids || []).forEach(function (sid) { linked.push({ t: t, e: e, sid: sid, partial: true }); });
      });
    });
    var queue = [];
    TYPES.forEach(function (t) {
      var seen = {};
      linked.forEach(function (x) { if (x.t === t && !hasOwn(seen, x.sid)) { seen[x.sid] = true; queue.push({ t: t, sid: x.sid }); } });
    });
    var total = queue.length, read = 0, gap = 60000 / (box.max_requests_per_minute > 0 ? box.max_requests_per_minute : DEFAULT_RPM);
    var last = 0, failure = null, cached = {}, fromCache = 0, oldest = 0, keepFailed = false, since = 0, asked = 0;
    var every = {}, refused = 0, fell = {};   // every copy the cache holds, however old; entries the box refused; what was listed from an old copy
    // "Reading from StashDB: 250 of 7,944 - about 2 min left...": the requests still to make, at the pace of
    // those made so far - before the first answer, at the box's own rate.
    function readingText() {
      var per = asked ? (Date.now() - since) / asked : gap, more = Math.ceil((total - read) / BATCH);
      return 'Reading from ' + box.name + ': ' + read + ' of ' + total + (fromCache ? ' (' + fromCache + ' from the cache)' : '') +
        (total > read ? ' - ' + aboutLeft(more * Math.max(per, gap)) : '') + '…';
    }
    // An entry the cache holds fresh is taken from it, never asked again.
    function fromStore(list) {
      return list.filter(function (q) {
        var c = cached[cacheKey(box, q.t, q.sid)];
        if (!c) return true;
        remote[q.t.key][q.sid] = c.v;
        fromCache++;
        oldest = oldest ? Math.min(oldest, c.at) : c.at;
        return false;
      });
    }
    function wait(ms) { return new Promise(function (res) { setTimeout(res, Math.max(0, ms)); }); }
    function ask(t, ids, tries) {
      return wait(last + gap - Date.now()).then(function () {
        last = Date.now();
        return boxRequest(box, boxQuery(t, ids, box));
      }).then(null, function (e) {
        if (e && e.kind === 'busy' && tries < RETRIES && self.alive && !self.stopping) {
          self.msg('INFO', box.name + ' asks to slow down: waiting ' + Math.round(e.wait / 1000) + ' s.');
          return wait(e.wait).then(function () { return ask(t, ids, tries + 1); });
        }
        throw e;
      });
    }
    function batch(list) {
      // One type per request: its aliases share one selection.
      var t = list[0].t, ids = [];
      for (var i = 0; i < list.length && list[i].t === t && ids.length < BATCH; i++) ids.push(list[i].sid);
      return { t: t, ids: ids };
    }
    function step(list, count) {
      if (!list.length || self.stopping || !self.alive || failure) return Promise.resolve();
      var b = batch(list);
      return ask(b.t, b.ids, 0).then(function (data) {
        var got = {}, failed = 0;
        b.ids.forEach(function (id, i) {
          var v = data['e' + i] || null;
          if (!v && data._errors) { failed++; refused++; return; }
          got[id] = remote[b.t.key][id] = v;
        });
        if (failed) {
          self.msg('WARN', plural(failed, b.t.label.toLowerCase() + ' entry', b.t.label.toLowerCase() + ' entries') + ' not read: ' + box.name + ' answered ' +
            data._errors + ' - not compared, and not kept in the cache.');
        }
        cachePut(box, b.t, got).then(null, function (e) {
          if (keepFailed || !self.alive) return;
          keepFailed = true;
          self.msg('INFO', 'The cache could not keep what was read (' + (e && e.message ? e.message : String(e)) +
            '): the next Rescan reads it from ' + box.name + ' again.');
        });
        if (count) {
          read += b.ids.length;
          asked++;
          self.progressEl.textContent = readingText();
        }
        return step(list.slice(b.ids.length), count);
      }, function (e) { failure = e; });
    }
    this.progressEl.textContent = 'Reading from ' + box.name + ': 0 of ' + total + '…';
    this.sync();
    return cacheDays().then(function (days) {
      return cacheRead(box, Infinity).then(function (all) { every = all; return self.oldEntries(all, days, queue); });
    }).then(null, function (e) {
      self.msg('INFO', 'The cache could not be read (' + (e && e.message ? e.message : String(e)) + '): every entry is read from ' +
        box.name + '.');
      return {};
    }).then(function (c) {
      cached = c;
      var ask2 = fromStore(queue);
      total = ask2.length;
      since = Date.now();
      self.progressEl.textContent = readingText();
      return step(ask2, true);
    }).then(function () { return follow(0); }).then(function () {
      // What the stash-box did not answer, listed from whatever copy this browser holds, however old (the user, 2026-11-26: "In case
      // of an outage preventing cached data older than the refresh treashold from being refetched, SBS should work with whatever it
      // has however old it is. Old is better than missing, as long as the user is informed."): a failed or refused read, and a
      // stopped one ("Should a stopped scan fall back too? Yes."). Each such entry says when it was read, in the highlight (`fell`),
      // and the log says how many; the next scan asks again.
      var stopped = self.stopping && !failure && !refused;
      if (!(failure || refused || self.stopping)) return null;
      var lost = queue.filter(function (q) { return !hasOwn(remote[q.t.key], q.sid) && every[cacheKey(box, q.t, q.sid)]; });
      if (!lost.length) return null;
      var at = 0;
      lost.forEach(function (q) { var k = cacheKey(box, q.t, q.sid); fell[k] = true; at = at ? Math.min(at, every[k].at) : every[k].at; });
      cached = every;      // a merge an old copy points to is followed through the copies as well
      fromStore(lost);
      self.msg('WARN', (stopped ? 'Stopped before ' + plural(lost.length, 'entry was', 'entries were') + ' read from ' + box.name
        : box.name + ' did not answer for ' + plural(lost.length, 'entry', 'entries')) + ': listed from the ' + (lost.length === 1 ? 'copy' : 'copies') +
        ' this browser holds, read ' + ago(at) + ' at the oldest - each says when it was read, in the highlight. A Rescan asks ' + box.name + ' again.');
      return follow(0);
    }).then(function () {      if (failure) self.msg('ERROR', self.failureText(failure));
      return { linked: linked, local: local, tree: tree, remote: remote, total: total, read: read, bad: bad, failure: failure, fromCache: fromCache, oldest: oldest,
        cached: cached, fell: fell, fellBack: Object.keys(fell).length, fellStopped: self.stopping && !failure && !refused };
    });
    function follow(hop) {
      // The entries the merges point to, not read yet: a merge into a merge, `MERGE_HOPS` deep.
      hop = hop || 0;
      var more = [], want = {};
      // First, a scene's performer no performer here links: its entry, so a merge since is followed and the scene's line matched by
      // where it went (`sceneContext`'s `perfNow`).
      if (!hop) {
        var mineSids = {};
        ((((local || {}).performers || {}).performers) || []).forEach(function (p) { sidsOn(p, box).forEach(function (x) { mineSids[x] = true; }); });
        Object.keys(remote.scenes || {}).forEach(function (k) {
          ((remote.scenes[k] || {}).performers || []).forEach(function (pa) {
            var to = pa && pa.performer && pa.performer.id ? String(pa.performer.id).toLowerCase() : '';
            if (to && !mineSids[to] && !hasOwn(remote.performers, to) && !hasOwn(want, to)) { want[to] = true; more.push({ t: TYPE_BY.performers, sid: to }); }
          });
        });
      }
      TYPES.forEach(function (t) {
        if (!t.merges) return;
        Object.keys(remote[t.key]).forEach(function (k) {
          var r = remote[t.key][k], to = r && r.merged_into_id ? String(r.merged_into_id).toLowerCase() : '';
          if (to && !hasOwn(remote[t.key], to) && !hasOwn(want, to)) { want[to] = true; more.push({ t: t, sid: to }); }
        });
      });
      // All from the cache: their own merges are followed still.
      var wanted = more.length;
      more = fromStore(more);
      if (!wanted || hop >= MERGE_HOPS) return null;
      return (more.length ? step(more, false) : Promise.resolve()).then(function () { return follow(hop + 1); });
    }
  };

  // The cache to read from: what is younger than Cache Duration in Days. An older entry is read from the box again with the rest,
  // unasked (the user, 2026-11-25: "stop asking if a refresh should proceed when times is up. Just do it."), the log saying how many.
  Run.prototype.oldEntries = function (all, days, queue) {
    var box = this.box, edge = Date.now() - days * DAY_MS, fresh = {}, old = 0;
    Object.keys(all).forEach(function (k) { if (all[k].at > edge) fresh[k] = all[k]; });
    if (this.freshRead) {
      this.freshRead = false;
      this.msg('INFO', 'Refresh Cache Now: every entry is read from ' + box.name + ' again, none taken from the cache - but one it does not answer, which is listed from its copy and says so.');
      return Promise.resolve({});
    }
    queue.forEach(function (q) { var c = all[cacheKey(box, q.t, q.sid)]; if (c && !(c.at > edge)) old++; });
    if (old) {
      this.msg('INFO', plural(old, 'entry', 'entries') + ' read from ' + box.name + ' more than ' + plural(days, 'day') + ' ago ' + (old === 1 ? 'is' : 'are') +
        ' read again, longer ago than Cache Duration in Days.');
    }
    return Promise.resolve(fresh);
  };
  // Each linked studio and scene with an image on both sides, `IMAGE_LANES` at a time: `out.images[key]` is
  // 'same', 'different' or 'unread'; the first reason one could not be read is kept for the log.
  // A pair's key: its type, the entity and its link - one with two links to the box has two pairs.
  function imageKey(x) { return x.t.key + ':' + String(x.e.id) + '|' + x.sid; }
  // The lines in the page, and those kept off it until a filter shows them (`drawLazy`), for the Timing line.
  // The next slice of a long draw. In a tab out of sight, a message to itself: a browser slows a chain of timers there to one a
  // second, and after five minutes to one a minute, where it leaves messages be - a list of thousands of slices drawn at that pace
  // took minutes (the user, 2026-11-16: "Go ahead with making the drawing keep its pace in a background tab? Yes!"). In sight, a
  // timer as before, so the page is drawn between slices as it always was.
  var _slices = null;
  function nextSlice(fn) {
    if (!(typeof document !== 'undefined' && document.hidden) || typeof MessageChannel !== 'function') { setTimeout(fn, 0); return; }
    if (!_slices) {
      _slices = { ch: new MessageChannel(), q: [] };
      _slices.ch.port1.onmessage = function () { var f = _slices.q.shift(); if (f) f(); };
    }
    _slices.q.push(fn);
    _slices.ch.port2.postMessage(0);
  }
  function drawnCount(run) {
    var n = 0, wait = 0;
    run.entries.forEach(function (x) { x.lines.forEach(function (l) { if (l.lazy) wait++; else n++; }); });
    return plural(n, 'line') + ' in the page, ' + wait + ' kept off it until shown' +
      (run.reused ? '; ' + plural(run.reused, 'entity', 'entities') + ' put back as the last scan drew them' : '');
  }
  function twinKey(a, b) { return 'twin:' + [String(a), String(b)].sort().join('|'); }
  Run.prototype.compareImages = function (out) {
    var self = this, jobs = [];
    out.images = {};
    out.imageDist = {};
    out.imageWhy = '';
    out.bits = {};   // each picture's fingerprint by its address: a scene's record keeps its box cover's
    (out.linked || []).forEach(function (x) {
      if (!x.t.images) return;
      var at = resolveEntry(x.t, x.sid, out.remote[x.t.key]);
      // A partial's cover as a full scene's: the box holds none of a cut's own (the user, 2026-11-12: "same exact same. Go ahead").
      if (at.target && hasImageHere(x.e) && imageThere(at.target)) jobs.push({ id: imageKey(x), here: x.e.image_path, there: imageThere(at.target) });
    });
    // Two scenes holding one stash-id: their covers compared with each other, for the Link line's table (`twinTable`).
    var bySid = {}, paired = {};
    (out.linked || []).forEach(function (x) {
      if (!x.t.scenes || x.partial || !hasImageHere(x.e)) return;
      var seen = bySid[x.sid] = bySid[x.sid] || [];
      seen.forEach(function (o) {
        var tk = twinKey(o.e.id, x.e.id);
        if (o.e.id !== x.e.id && !paired[tk]) { paired[tk] = true; jobs.push({ id: tk, here: o.e.image_path, there: x.e.image_path }); }
      });
      seen.push(x);
    });
    var all = jobs.slice();
    if (!jobs.length) return Promise.resolve(out);
    // A fingerprint kept from an earlier scan, by the picture's address - Stash's carries a `?t=` stamp
    // that changes with the picture, a stash-box's names one file - is not drawn again; one drawn now is
    // kept for the next scan, under the cache's own duration.
    // `img3`: fingerprints of rasters shrunk off the page's thread (`bitmapBits`); those kept under `img` (untrimmed)
    // and `img2` (drawn on the page) are not read again.
    var box = this.box, learned = {}, IMG = { key: 'img3' };
    // Each picture's type, from the download its fingerprint was taken from - kept like the fingerprint (`imgtype`), so
    // only a picture that may be a GIF is read again for the animated-GIF check below.
    var IMGTYPE = { key: 'imgtype' }, types = {};
    var typeOf = function (url) {
      if (types[url] !== undefined) return types[url];
      var c = (out.cached || {})[cacheKey(box, IMGTYPE, url)];
      return c && typeof c.v === 'string' ? c.v : null;
    };
    var keptBits = function (url) { var c = (out.cached || {})[cacheKey(box, IMG, url)]; return c && c.v && c.v.length === 64 ? c.v : null; };
    // A picture not read within IMAGE_MS - a host that never answers - is not compared, and Stop ends the wait at once:
    // a lane otherwise held its picture for good, Stop with it.
    var halted = new Promise(function (res) { self.halt = res; });
    var bitsOf = function (url) {
      var kept = keptBits(url);
      if (kept) return Promise.resolve(kept);
      return Promise.race([imageBits(url, function (type) { types[url] = type; }),
        new Promise(function (res, rej) { setTimeout(function () { rej(new Error('not read within ' + IMAGE_MS / 1000 + ' s')); }, IMAGE_MS); }),
        halted.then(function () { throw new Error('stopped'); })]).then(function (b) { learned[url] = b; return b; });
    };
    // A page that cannot draw a picture compares only what the cache holds: the rest is counted as not compared.
    var canvas = document.createElement('canvas');
    if (!window.Image || !canvas || typeof canvas.getContext !== 'function') {
      jobs = jobs.filter(function (j) {
        if (keptBits(j.here) && keptBits(j.there)) return true;
        out.images[j.id] = 'unread';
        return false;
      });
      if (!out.imageWhy && Object.keys(out.images).length) out.imageWhy = 'this browser cannot draw a picture to compare';
      if (!jobs.length) return Promise.resolve(out);
    }
    var done = 0, t0 = Date.now();
    this.progressEl.textContent = 'Comparing images: 0 of ' + jobs.length + '…';
    function lane() {
      var j = jobs.shift();
      if (!j || self.stopping || !self.alive) return Promise.resolve();
      var side = function (name) { return function (e) { if (e && typeof e === 'object') e.side = name; throw e; }; };
      return Promise.all([bitsOf(j.here).then(null, side('this library\'s')), bitsOf(j.there).then(null, side('the stash-box\'s'))]).then(function (b) {
        out.bits[j.here] = b[0];
        out.bits[j.there] = b[1];
        out.imageDist[j.id] = hamming(b[0], b[1]);
        out.images[j.id] = out.imageDist[j.id] > IMAGE_BITS ? 'different' : 'same';
      }, function (e) {
        out.images[j.id] = 'unread';
        if (!out.imageWhy) out.imageWhy = (e && e.message ? e.message : String(e)) + (e && e.side ? ' (' + e.side + ')' : '');
      }).then(function () {
        done++;
        self.progressEl.textContent = 'Comparing images: ' + done + ' of ' + (done + jobs.length) + '…';
        return lane();
      });
    }
    var lanes = [];
    for (var i = 0; i < IMAGE_LANES; i++) lanes.push(lane());
    return Promise.all(lanes).then(function () {
      // Stopped: the pairs not reached are not compared - never "no longer different".
      all.forEach(function (j) { if (!out.images[j.id]) { out.images[j.id] = 'unread'; if (!out.imageWhy) out.imageWhy = 'stopped'; } });
      if (Object.keys(learned).length) cachePut(box, IMG, learned).then(null, function () { /* the next scan draws them again */ });
      if (Object.keys(types).length) cachePut(box, IMGTYPE, types).then(null, function () { /* read again next scan */ });
      out.timing = { images: Date.now() - t0, compared: all.length };
      // A picture here that differs and may be a GIF - its type a GIF's, or not known - is read once more, whole, IMAGE_LANES
      // at a time: an animated GIF is never offered for replacing (ᝯㄝₓ Core blocks every change of one). One that cannot
      // be read counts as one. Reading every differing picture at once held the list back a minute on the user's library.
      out.gifs = {};
      var here = {};
      (out.linked || []).forEach(function (x) { if (x.t.images) here[x.t.key + ':' + String(x.e.id)] = x.e.image_path; });
      var check = [];
      Object.keys(out.images).forEach(function (k) {
        var id = k.split('|')[0], ty = typeOf(here[id]);
        if (k.indexOf('twin:') === 0) return;
        if (out.images[k] === 'different' && check.indexOf(id) === -1 && (!ty || /gif/i.test(ty))) check.push(id);
      });
      var t1 = Date.now(), n = check.length, read = 0;
      var gifLane = function () {
        var k = check.shift();
        if (k === undefined) return Promise.resolve();
        if (self.stopping || !self.alive) {
          out.gifs[k] = 'a picture that could not be read to tell whether it is an animated GIF';
          return gifLane();
        }
        return C.animatedGifAt(here[k]).then(function (a) { if (a) out.gifs[k] = 'an animated GIF'; },
          function () { out.gifs[k] = 'a picture that could not be read to tell whether it is an animated GIF'; }).then(function () {
          read++;
          self.progressEl.textContent = 'Checking for animated GIFs: ' + read + ' of ' + n + '…';
          return gifLane();
        });
      };
      if (n) self.progressEl.textContent = 'Checking for animated GIFs: 0 of ' + n + '…';
      var gl = [];
      for (var g = 0; g < IMAGE_LANES; g++) gl.push(gifLane());
      return Promise.all(gl).then(function () { out.timing.gifs = Date.now() - t1; out.timing.gifsRead = n; return out; });
    });
  };

  Run.prototype.failureText = function (e) {
    var box = this.box;
    if (e.kind === 'reach') {
      return 'The page could not reach ' + box.endpoint + ' (' + e.message + '). Stash lets the page reach only the addresses ' +
        'its plugins list: StashDB, FansDB, PMVStash, JAVStash and ThePornDB are in GTTx-StashBoxSync/StashBoxSync.yml under ' +
        'csp: connect-src - another stash-box needs its address added there, then Reload Plugins. Otherwise the stash-box ' +
        'refused this page (CORS) or is down.';
    }
    if (e.kind === 'refused') return box.name + ' ' + e.message + ': check the key in Settings → Metadata Providers.';
    if (e.kind === 'busy') return box.name + ' kept asking to slow down; stopped. Rescan later.';
    return box.name + ' could not answer: ' + e.message;
  };

  function ago(at) {
    var m = Math.max(0, Math.round((Date.now() - at) / 60000));
    return m < 1 ? 'less than a minute ago' : m < 60 ? plural(m, 'minute') + ' ago' : m < 2880 ? plural(Math.round(m / 60), 'hour') + ' ago' : plural(Math.round(m / 1440), 'day') + ' ago';
  }

  // One block per entity with something to say: its links, then a line per difference.
  // **A Rescan puts back what reads the same** (the user, 2026-11-16: "For Rescans: keep the ticks and typed reasons on reused lines").
  // Each entity's block is drawn once and kept, keyed by what drew it - its row from the compare, the entity as read, the dialog's
  // settings (`rowSig`); a Rescan whose compare gives an entity the same key puts that block back, its ticks, its typed reasons and
  // its lines drawn late with it, and draws only the others. An entity with a line written by an Apply is drawn again. Drawing was
  // 104 of the user's 125.7 s (2026-11-16).
  Run.prototype.keepForReuse = function () {
    var map = {};
    this.entries.forEach(function (x) {
      if (!x.sig || (x.recs || []).some(function (m) { return m.done; })) return;
      x._sbsOwn = { reasonLines: [], keepOlds: [], akaOuts: [] };   // its share of the dialog's lists, put back with it
      map[x.sig] = x;
    });
    var file = function (list, ownerOf) {
      this[list].forEach(function (it) { var x = ownerOf(it); if (x && x._sbsOwn && map[x.sig] === x) x._sbsOwn[list].push(it); });
    }.bind(this);
    file('reasonLines', function (r) { return r.recs && r.recs[0] && r.recs[0].entry; });
    file('keepOlds', function (m) { return m.entry; });
    file('akaOuts', function (a) { return a.recs && a.recs[0] && a.recs[0].entry; });
    return { map: map };
  };
  // The key of an entity's block: what decides it, not the block itself - writing a scene's whole compare row down took three
  // quarters of a list's drawing and its keys ran the tab out of memory (the user, 2026-11-16: "it never completes. it crashes the
  // tab"). The entity as read here, the stash-box's entry as read - each written natively, no callback per value - the dialog's settings,
  // and the generation of each type its lines name besides itself (`gens`): a scene's tags, performers and studios, a studio's
  // parent, a tag's fellow tags holding its aliases - a change to any of those since the last read draws all of its type again. A
  // performer's lines are its own and its entry's. Hashed, so each entity keeps a few characters. Null where it cannot be written
  // down, so it is drawn again.
  var SIG_NAMES = { scenes: ['tags', 'performers', 'studios'], studios: ['studios'], tags: ['tags'], performers: [] };
  function hash53(text) {   // cyrb53, public domain: two 32-bit lanes, 53 bits out
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0, c; i < text.length; i++) {
      c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function rowSig(row, ctx, run) {
    try {
      var e = row.x.e, gens = run.gens || {};
      var text = JSON.stringify([ctx, row.t.key, row.x.sid, row.x.partial || null, row.link || null, !!row.readAt, !!row.old,
        row.target || null, e, (SIG_NAMES[row.t.key] || []).map(function (k) { return gens[k] || 0; })]);
      return hash53(text) + '.' + text.length;
    } catch (err) { return null; }
  }
  Run.prototype.addOrReuse = function (row) {
    var sig = rowSig(row, this.renderSig, this), old = sig && this.reuse && this.reuse.map[sig], self = this;
    if (!old) {
      this.addEntry(row);
      if (sig) this.entries[this.entries.length - 1].sig = sig;
      return;
    }
    delete this.reuse.map[sig];
    old.at = this.entries.length;
    if (old.ageEl && row.readAt) old.ageEl.textContent = 'read ' + ago(row.readAt);   // its age now
    (old.recs || []).forEach(function (m) { self.records.push(m); });
    ['reasonLines', 'keepOlds', 'akaOuts'].forEach(function (list) { (old._sbsOwn[list] || []).forEach(function (it) { self[list].push(it); }); });
    old.chunk = this.chunkFor();
    old.chunk.appendChild(old.node);
    old.chunk.style.containIntrinsicSize = 'auto ' + 64 * old.chunk.childNodes.length + 'px';
    if (!old.node._sbsOff) setDisplay(old.chunk, true);
    this.entries.push(old);
    this.reused = (this.reused || 0) + 1;
  };

  Run.prototype.render = function (out, ms) {
    var self = this, box = this.box, bySid = {}, queue = [];
    // What every block is drawn with besides its own row: what a Rescan's reuse must find the same (`rowSig`).
    this.reused = 0;
    try {
      // Hashed once here: whole, it held whole-library maps, written again into every entity's key.
      this.renderSig = hash53(JSON.stringify([box.endpoint, this.ageLimits || null, this.lengthLimits || null, !!out.fixForms, !!out.unlinked,
        !!out.unlinkedPerfs, !!out.gifOn, !!this.gifRelease, out.titleParts || null, out.inherit || null, out.owned || null]));
    } catch (e) { this.renderSig = String(Date.now()); }   // nothing reused
    // The compare's own log lines, above the list's first heading (`msg`).
    this.topLog = this.listEl.appendChild(el('div', 'sbs-toplog'));
    out.linked.forEach(function (x) { var k = x.t.key + ':' + x.sid; (bySid[k] = bySid[k] || []).push(x); });
    var fixUrlForms = !!out.fixForms;
    var counts = { same: 0, unread: 0, recorded: 0, reviewed: 0, aliasReviewed: 0, parentAbove: 0, kept: 0, pinned: 0, urlForm: 0, aliasTrim: 0, cfTidy: 0, recId: 0, imageUnread: 0 }, unreadImg = [], silent = this.silent = [], trimQueued = {}, covers = this.covers = [];
    var provider = providerOf(box);
    // COMPAT: a record holding no entry id, as every one written before (since Stash-Box Sync 0.63.15); remove when the first drop
    // with this plugin is cut - no drop shipped one. One whose values match the entry compared is given that entry's id without asking
    // (the user, 2026-11-16: "Go ahead"), once an entity, as the spaces are tidied (`recIdOne`).
    var queueRecId = function (t, e, target) {
      var k = t.key + ':' + e.id + ':recid';
      if (hasOwn(trimQueued, k)) return;
      trimQueued[k] = true;
      counts.recId++;
      silent.push({ entry: { t: t, e: e, target: target }, kind: 'recid', silent: true, id: String(target.id).toLowerCase() });
    };
    // Every tag's name and aliases by their form without " !": an alias a tag lacks, or marks, that another tag holds.
    var heldBy = this.heldBy = {};
    var sceneCtx = sceneContext(out.local, box, out.tree, out.remote);
    sceneCtx.lenL = this.lengthNow();   // the Durations filter, for the Duration line's level
    sceneCtx.lenStored = this.lengthLimits || lengthLimitsOf(null);   // the stored one, for the median a record keeps
    // A scene's review of a tag or performer on it not linked to this box, while its List ... Not Linked setting is off: no line holds
    // it, and it is not stale - left as it is.
    var unlistedOn = function (p, e) {
      if (p.sign !== 'tag+' && p.sign !== 'perf+') return false;
      var tag = p.sign === 'tag+';
      if (tag ? sceneCtx.unlinked : sceneCtx.unlinkedPerfs) return false;
      var full = ((tag ? e.tags : e.performers) || []).map(function (o) { return (tag ? sceneCtx.tagsById : sceneCtx.perfById)[String(o.id)]; })
        .filter(function (o) { return o && looseKey(o.name) === looseKey(p.url); })[0];
      return !!full && !sidsOn(full, box).length;
    };
    sceneCtx.bits = out.bits || {};
    // The reasons for the Reason boxes' lists, by kind, each with when it was last used: those written here before, kept in this
    // browser, and every review on what the compare read, any stash-box's, by its date.
    this.reasonAt = {};
    var keptReasons = storedReasons(), reasonSeen = {};
    Object.keys(keptReasons).forEach(function (kind) { keptReasons[kind].forEach(function (x) { self.learnReason(kind, x[0], x[1]); }); });
    out.linked.forEach(function (x) {
      var k = x.t.key + ':' + x.e.id;
      if (reasonSeen[k]) return;
      reasonSeen[k] = true;
      reviewsOf(x.e.custom_fields, x.e).forEach(function (p) { self.learnReason(reasonKind(p.sign), p.reason, Date.parse(p.date) || 0); });
    });
    sceneCtx.prune = out.prune || null;
    sceneCtx.unlinked = !!out.unlinked;
    sceneCtx.unlinkedPerfs = !!out.unlinkedPerfs;
    sceneCtx.inherit = out.inherit || null;
    sceneCtx.owned = out.owned || null;
    sceneCtx.titleParts = out.titleParts || {};
    ((((out.local || {}).tags || {}).tags) || []).forEach(function (e) {
      [e.name].concat(e.aliases || []).forEach(function (v, i) {
        if (str(v)) (heldBy[looseKey(v)] = heldBy[looseKey(v)] || []).push({ e: e, v: str(v), name: !i });
      });
    });
    // Animated GIFs here, with Core's Allow Changing an Animated GIF Image, Once on: this dialog holds it
    // until it closes, before the lines are drawn, so their Take Image is offered (`addEntry`).
    var heldNow = false;
    if (out.gifOn && Object.keys(out.gifs || {}).length && !this.gifRelease) { this.gifRelease = C.gifHold(); heldNow = true; }
    KINDS.forEach(function (k) { counts[k.key] = 0; });
    // Entities linked to this stash-box by another address than the one chosen (`gone` below), and those addresses: said by
    // `finishRender`.
    var elsewhere = counts.elsewhere = { n: 0, ends: [] }, work = [];
    TYPES.forEach(function (t) {
      if (self.readNow && !self.readNow[t.key]) return;
      var mine = out.linked.filter(function (x) { return x.t === t; });
      if (t.scenes) mine = variantOrder(mine, self.variantOf);
      // An entity no longer linked to this stash-box that still holds its official name or reviews: every entry stale.
      // The compare of one type, in steps for the slices below: `pre` its entities no longer linked, `each` one linked entity,
      // `post` its heading and rows queued to draw.
      var gone = [], listed = [], byId = {};
      work.push({ mine: mine, pre: function () {
        ((((out.local || {})[t.key] || {})[t.list]) || []).forEach(function (e) {
          if ((e.stash_ids || []).some(function (s) { return s.endpoint === box.endpoint; }) || (e.partialSids || []).length) return;
          // Linked to this stash-box by another address - an endpoint edited since its links were made, or the box set up twice -
          // is linked all the same: its reviews and recorded names, filed by stash-box (`providerOf`), are never listed as stale
          // (the user, 2026-11-05: "The stale-link fix: Go ahead"). Counted, and said once.
          var byOther = (e.stash_ids || []).filter(function (s) { return providerOf({ endpoint: s.endpoint }) === provider; });
          if (byOther.length) {
            elsewhere.n++;
            byOther.forEach(function (s) { if (elsewhere.ends.indexOf(s.endpoint) === -1) elsewhere.ends.push(s.endpoint); });
            return;
          }
          var cf = e.custom_fields || {}, rec2 = officialOf(cf[FIELD])[provider], ds = [], why = 'no link to ' + box.name + ' any more';
          if (rec2 !== undefined) ds.push({ label: 'Official name', kind: 'review', official: rec2, recordedOn: officialDatesOf(cf[FIELD])[provider] || '', why: why });
          reviewsOf(cf, e).forEach(function (p) {
            if (p.box !== provider) return;
            ds.push({ label: pinLabel(p), kind: 'review', pin: p, why: why });
          });
          ds.forEach(function (d) { counts.review++; });
          // A personal tag - no stash-id at all - holding an alias marked " !" beside the same one unmarked: the spare listed.
          var notes = [], own = t.key === 'tags' && !(e.stash_ids || []).length ? [e.name].concat(e.aliases || []).map(function (v) { return str(v).toLowerCase(); }) : [];
          (own.length ? e.aliases || [] : []).forEach(function (A) {
            if (MARKED.test(A) && own.indexOf(str(A).replace(MARKED, '').toLowerCase()) !== -1) { ds.push({ label: 'Alias', kind: 'only', here: A }); counts.spare = (counts.spare || 0) + 1; }
          });
          if (ds.some(function (d) { return d.kind === 'only'; })) notes.push('none - a personal tag, with no stash-id');
          if (!ds.length) return;
          gone.push({ t: t, x: { t: t, e: e, sid: '' }, notes: notes, diffs: ds, link: null, target: null });
        });
        mine.forEach(function (x) { (byId[x.e.id] = byId[x.e.id] || []).push(x); });
      }, each: function (x) {
        var k = t.key + ':' + x.sid, at = resolveEntry(t, x.sid, out.remote[t.key]), notes = [];
        if (at.status === 'unread') { counts.unread++; return; }
        if (x.partial && x.e.fullTag) notes.push(MISSING_SID_NOTE);
        if (at.status === 'missing') notes.push(box.name + ' has no ' + t.label.toLowerCase() + ' with this id');
        if (at.status === 'deleted') notes.push(t.merges ? 'deleted on ' + box.name : 'deleted or merged on ' + box.name + ' (a tag keeps no pointer to where it went)');
        if (at.status === 'merged') {
          notes.push(mergeNote(at, box.name));
        }
        // A scene and a partial-duration cut of it share their entry by design: no twins.
        var twins = bySid[k].filter(function (o) { return o.e.id !== x.e.id && !o.partial && !x.partial; });
        // Each one named as a link to its page, the text the same.
        if (twins.length) {
          notes.push({ text: 'this stash-id is also held by ' + twins.map(function (o) { return nameOf(x.t, o.e) + ' [' + o.e.id + ']'; }).join(', '),
            twins: twins, covers: twins.map(function (o) { var tk = twinKey(x.e.id, o.e.id); return { verdict: (out.images || {})[tk], dist: (out.imageDist || {})[tk] }; }) });
        }
        var diffs = at.target ? (t.scenes ? sceneDiffs(x.e, at.target, sceneCtx) : compare(t.fields, x.e, at.target)) : [];
        // A record of this box kept before covers were, the box's cover read now: one for Record Covers (the user, 2026-11-09) - a
        // partial's too (2026-11-12).
        if (t.scenes && at.target) {
          var entNow = officialEntryOf((x.e.custom_fields || {})[OFFICIAL_ENTRY]), recNow = entNow.map[provider], bitsNow = (out.bits || {})[imageThere(at.target)];
          if (!entNow.bad && recNow && typeof recNow === 'object' && !hexBits(recNow.cover) && bitsNow &&
            !covers.some(function (m) { return String(m.entry.e.id) === String(x.e.id); })) {
            covers.push({ entry: { t: t, e: x.e, target: at.target }, kind: 'reccover', silent: true, cover: bitsHex(bitsNow) });
          }
          if (!entNow.bad && recNow && typeof recNow === 'object' && !recNow.id && at.target.id &&
            !diffs.some(function (d) { return d.label === 'Official entry'; })) queueRecId(t, x.e, at.target);
        }
        // A tag linked to two or more of the box's entries handles each of them: its description theirs one after the other, a
        // line each, in the order of its stash-ids - compared once, on the first link with an entry, never while one is unread
        // (the user, 2026-10-25: "ⵥ Dom" holds Dominant's text, then Domination's).
        if (t.key === 'tags' && at.target && byId[x.e.id].length > 1) {
          diffs = diffs.filter(function (d) { return d.label !== 'Description'; });
          var links = byId[x.e.id].map(function (o) { return resolveEntry(t, o.sid, out.remote[t.key]); });
          if (byId[x.e.id][links.map(function (a) { return !!a.target; }).indexOf(true)] === x && !links.some(function (a) { return a.status === 'unread'; })) {
            var texts = [];
            links.forEach(function (a) { var v = a.target ? str(a.target.description) : ''; if (v && texts.indexOf(v) === -1) texts.push(v); });
            diffs = diffs.concat(compare(t.fields.filter(function (f) { return f.label === 'Description'; }), x.e, { description: texts.join('\n') }));
          }
        }
        // A parent the stash-box names that is this library's parent by its link, whatever each calls it (the user, 2026-10-26:
        // "ManyVids (network)" here is StashDB's "ManyVids"), is no difference; one already higher up this studio's own tree -
        // by name or by link, this library's parent the more specific - neither. The other way round is listed: taking it
        // refines this library.
        if (t.key === 'studios' && out.tree) {
          var theirs = at.target && at.target.parent ? String(at.target.parent.id).toLowerCase() : null;
          var linkedTo = function (sid) { return theirs !== null && (out.tree.sidsOf[sid] || []).indexOf(theirs) !== -1; };
          diffs = diffs.filter(function (d) {
            if (d.label !== 'Parent' || d.kind !== 'different' || !x.e.parent_studio) return true;
            if (linkedTo(String(x.e.parent_studio.id))) return false;
            var want = str(d.there).toLowerCase(), at2 = out.tree.parentOf[String(x.e.parent_studio.id)];
            for (var hop = 0; at2 !== undefined && hop < 20; hop++, at2 = out.tree.parentOf[at2]) {
              if (str(out.tree.nameOf[at2]).toLowerCase() === want || linkedTo(at2)) { counts.parentAbove++; return false; }
            }
            return true;
          });
        }
        if (t.images && at.target) {
          var mineImg = hasImageHere(x.e), theirImg = imageThere(at.target), img = (out.images || {})[imageKey(x)];
          if (!mineImg && theirImg) diffs.push({ label: 'Image', kind: 'missing', there: theirImg });
          // A scene always has a cover here: one the box lacks is nothing to do.
          else if (mineImg && !theirImg && !t.scenes) diffs.push({ label: 'Image', kind: 'only', here: 'an image', hereUrl: x.e.image_path });
          else if (img === 'different') {
            diffs.push({ label: 'Image', kind: 'different', here: 'this image', hereUrl: x.e.image_path, there: theirImg,
              gif: (out.gifs || {})[t.key + ':' + String(x.e.id)], dist: (out.imageDist || {})[imageKey(x)] });
          }
          else if (img === 'unread') { counts.imageUnread++; unreadImg.push(nameOf(x.t, x.e) + ' [' + x.e.id + ']'); }
        }
        // A name recorded as the stash-box's own is no difference; one recorded before the stash-box
        // renamed its entry is, shown beside.
        var rec = at.target ? officialOf((x.e.custom_fields || {})[FIELD])[providerOf(box)] : undefined;
        // The same entity's other links to this box: one official name, and one reviews field, for all of them.
        var ownTwins = byId[x.e.id].filter(function (o) { return o.sid !== x.sid; });
        var twinNames = ownTwins.map(function (o) { var a = resolveEntry(t, o.sid, out.remote[t.key]); return a.target ? str(a.target.name) : null; });
        // Every name and alias the stash-box gives this link's entry, and its other links' entries (the user, 2026-10-23: "ⵥ Dom",
        // linked to Dominant and Domination, listed "Domination" as only here - and Append " !" made it "Domination !").
        var aliasField = t.fields.filter(function (f) { return f.label === 'Alias'; })[0];
        var keysOf = function (r) {
          var ks = {};
          if (r) [[str(r.name), 'name']].concat((aliasField ? aliasField.there(r) : []).map(function (v) { return [str(v), 'alias']; }))
            .forEach(function (p) { if (p[0]) ks[looseKey(p[0])] = { v: p[0], what: p[1] }; });
          return ks;
        };
        var ownKeys = keysOf(at.target), twinKeys = {};
        ownTwins.forEach(function (o) { var tk = keysOf(resolveEntry(t, o.sid, out.remote[t.key]).target); for (var q in tk) if (hasOwn(tk, q)) twinKeys[q] = tk[q]; });
        var unmarking = {};
        // A split's part that is another link's name or alias is the stash-box's too: never marked " !".
        diffs.forEach(function (d) {
          if (d.split) d.split.onBox = d.split.parts.filter(function (pp) { return d.split.onBox.indexOf(pp) !== -1 || hasOwn(twinKeys, looseKey(pp)); });
        });
        diffs = diffs.filter(function (d) {
          if (d.label !== 'Alias' || d.kind !== 'only' || d.split) return true;
          var lk = looseKey(d.here);
          // On a tag, this link's own name or alias marked " !": a difference of form, the mark to take off.
          if (t.key === 'tags' && MARKED.test(d.here) && hasOwn(ownKeys, lk)) { d.kind = 'different'; d.markedOf = ownKeys[lk]; unmarking[lk] = true; return true; }
          // Another link's name or alias: that link's to list, never only here on this one.
          return !hasOwn(twinKeys, lk);
        });
        // The plain form of one being unmarked is no alias missing here: Unmark Alias puts it there.
        diffs = diffs.filter(function (d) { return !(d.label === 'Alias' && d.kind === 'missing' && hasOwn(unmarking, looseKey(d.there))); });
        // A URL another link's entry carries is that link's, never only here on this one - so never offered for erasing
        // (review 2026-11-02). In any form: `urlKey`.
        if (ownTwins.length) {
          var urlField = t.fields.filter(function (f) { return f.label === 'URL'; })[0], twinUrls = {}, twinUnread = false;
          if (urlField) ownTwins.forEach(function (o) {
            var at2 = resolveEntry(t, o.sid, out.remote[t.key]), tg = at2.target;
            // Not read: its URLs are unknown, so no URL is offered for erasing as only here (review 2026-11-03).
            if (at2.status === 'unread' || at2.unread) twinUnread = true;
            if (tg) (urlField.there(tg) || []).forEach(function (u) { twinUrls[urlKey(u)] = true; });
          });
          diffs = diffs.filter(function (d) { return !(d.label === 'URL' && d.kind === 'only' && (twinUnread || hasOwn(twinUrls, urlKey(d.here)))); });
        }
        // Never recorded, and the stash-box's name is one of this entity's aliases already: listed all the same, Keep Name
        // ticked to start - recorded without a line, it left no way to Take Name (the user, 2026-10-17).
        var lowThere = at.target ? str(at.target.name).toLowerCase() : '';
        if (rec === undefined && at.target && (x.e[t.aliases] || []).some(function (a) { return String(a).toLowerCase() === lowThere; })) {
          diffs.forEach(function (d) { if (d.label === 'Name' && d.kind === 'different') d.aliasHeld = true; });
        }
        // Linked twice: the other entry may have a disambiguation, so this one's having none is no reason to remove this library's.
        if (ownTwins.length) diffs.forEach(function (d) { if (d.label === 'Disambiguation') d.twin = true; });
        if (rec !== undefined) {
          var o = officialParts(t, rec), was = diffs.length;
          var held = [];
          diffs = diffs.filter(function (d) {
            // Recorded from another of its links: settled for this one too, not offered to update back and forth.
            if (d.label === 'Name' && d.kind === 'different') {
              var keep = spaceKey(d.there) !== spaceKey(o.name) && twinNames.indexOf(o.name) === -1;
              // Recorded as this stash-box's own: out of the list, but in the Reviewed view, where Take Name can still be chosen.
              if (!keep && spaceKey(d.there) === spaceKey(o.name) && !twinNames.length) held.push({ label: 'Name', kind: 'pinned', here: d.here, there: d.there, recordedName: true });
              return keep;
            }
            if (d.label === 'Disambiguation') {
              // Recorded as this stash-box's own: out of the list, but in the Reviewed view with Take Disambiguation, as the Name
              // line is - dropped without a line, the record hid it for good once Take Name kept it (the user, 2026-10-23).
              var dkeep = spaceKey(at.target.disambiguation) !== spaceKey(o.disambiguation);
              if (!dkeep && !twinNames.length) held.push({ label: 'Disambiguation', kind: 'pinned', here: d.here || '', there: d.there || '', recordedDisamb: true });
              return dkeep;
            }
            return true;
          });
          counts.recorded += was - diffs.length;
          var recOn = officialDatesOf((x.e.custom_fields || {})[FIELD])[providerOf(box)] || '';
          // The held lines after: they say the recorded name themselves.
          diffs.forEach(function (d) { if (d.label === 'Name' || d.label === 'Disambiguation') { d.recorded = rec; d.recordedOn = recOn; } });
          held.forEach(function (d) { d.recordedOn = recOn; diffs.push(d); });
          // The names match now - renamed here as the stash-box names it: the entry keeps nothing, and is listed stale.
          if (at.target && !ownTwins.length && officialValue(t, x.e) === officialValue(t, at.target)) {
            diffs.push({ label: 'Official name', kind: 'review', official: rec, recordedOn: recOn, why: 'the names match now' });
          }
        }
        // A URL reviewed before is no line while both sides stay as reviewed; a review that no longer matches
        // a line - the URL gone from here, or the stash-box has it now - is listed to drop.
        var pins = at.target ? reviewsOf(x.e.custom_fields, x.e).filter(function (p) { return p.box === provider; }) : [];
        // A note alone keeping a value only here holds its line as a review does (`noteKeeps`); one holding none is no stale review.
        if (at.target) pins = pins.concat(noteKeeps(x.e.custom_fields, x.e, provider, pins));
        if (pins.length) {
          var used = [], usedDiff = [], renewed = [], goneP = [], goneL = [];
          diffs = diffs.filter(function (d) {
            var sign = d.label === 'Tag' || d.label === 'Performer' ? (d.kind === 'only' || d.kind === 'missing' ? (d.label === 'Tag' ? 'tag' : 'perf') + (d.kind === 'only' ? '+' : '-') : '')
              : d.label === 'URL' ? (d.kind === 'only' ? '+' : d.kind === 'missing' ? '-' : '')
              : d.label === 'Alias' ? (d.kind === 'only' ? 'a+' : d.kind === 'missing' ? 'a-' : d.caseOnly ? 'a~' : '')
              : d.label === 'Alternate Title' ? (d.kind === 'only' ? 'title+' : '')
              : d.kind === 'only' ? ((t.key === 'performers' || t.scenes) && d.field && d.field.input && !d.field.list ? 'f+:' + d.field.input : '')
              : d.kind === 'missing' ? (d.label === 'Description' ? 'desc' : d.field && d.field.input && !d.field.list ? 'f:' + d.field.input : '') : d.kind !== 'different' ? ''
              : d.label === 'Image' ? 'img' : d.label === 'Description' ? 'desc' : d.field && d.field.input && !d.field.list ? 'f:' + d.field.input : '';
            var v = sign === '+' || sign === 'a+' || sign === 'tag+' || sign === 'perf+' || sign === 'title+' ? d.here : sign.slice(0, 3) === 'f+:' ? fieldPin(d.field.input, d.here) : sign === 'desc' ? textPrint(d.there) : sign.slice(0, 2) === 'f:' ? fieldPin(d.field.input, d.there) : d.there;
            // A field or description kept empty holds its Missing here line alone: set here since, the Different line is listed.
            var fd = sign === 'desc' || sign.slice(0, 2) === 'f:';
            // A cut's title line is held by a review of the stash-box's own title too, as its full scene's is: Scene Variants carries
            // that one to it (the user, 2026-11-13: "I still cannot sync the reviewed info from one scene to its promo variant").
            var vRaw = sign === 'f:title' && d.postfix ? spaceKey(fieldPin('title', d.boxTitle)) : null;
            var p = sign && pins.filter(function (q) { return q.sign === sign && (spaceKey(q.url) === spaceKey(v) || spaceKey(q.url) === vRaw || (!!d.medOnly && medianHeld(q.url, d.median))) && used.indexOf(q) === -1 && (!fd || (q.reason === KEPT_EMPTY) === (d.kind === 'missing')); })[0];
            // A Keep Tag whose reason names a source gone from the scene (`inheritGone`): another source carrying the tag, the line
            // listed again, its Keep Tag ticked with the new reason and writing over this review; none, the review listed stale.
            var left = p && (sign === 'tag+' || sign === 'perf+') ? inheritGone(p.reason, x.e, sceneCtx.inherit, d.refId) : [];
            if (left.length && (d.inherit || []).length) { d.renew = { pin: p, gone: left }; renewed.push(p); return true; }
            if (left.length) { goneP.push(p); goneL.push(left); }
            if (p) { used.push(p); usedDiff.push(d); if (left.length) { /* listed stale below */ } else if (sign === 'img' || sign === 'desc' || /^f\+?:/.test(sign)) counts.kept++; else if (sign.charAt(0) === 'a') counts.aliasReviewed++; else counts.reviewed++; }
            return !p;
          });
          // A kept image whose pair could not be compared this time is neither held nor stale: left as it is.
          var imgVerdict = (out.images || {})[imageKey(x)];
          pins.forEach(function (p) {
            var label = pinLabel(p), g = goneP.indexOf(p);
            if (renewed.indexOf(p) !== -1) return;
            if (p.note && used.indexOf(p) === -1 && g === -1) return;
            // Its tag still here, the source its reason names gone and no other carrying it: stale, never ticked to start (the user,
            // 2026-11-13: "Otherwize: Show Stale Review, nothing Preticked").
            if (g !== -1) diffs.push({ label: label, kind: 'review', pin: p, gone: goneL[g], why: 'its reason names ' + goneL[g].join(', ') + ', no longer a source of it on this scene, and ' +
              'no other source carries it' });
            // Held, the diff it holds kept with it (`orig`): the value here to show, and the stash-box's to take.
            else if (used.indexOf(p) !== -1) diffs.push({ label: label, kind: 'pinned', pin: p, here: usedDiff[used.indexOf(p)].here, orig: usedDiff[used.indexOf(p)] });
            // With two links to the box, a review unmatched here may be the other link's: never listed stale.
            else if (!(p.sign === 'img' && imgVerdict === 'unread') && !ownTwins.length && !unlistedOn(p, x.e)) diffs.push({ label: label, kind: 'review', pin: p, now: staleNow(p, x.e, at.target, imgVerdict) });
          });
        }
        // An alias stored with a space at an end, trimmed without asking (the user, 2026-10-23: "Just automatically remove extra
        // space at beginning and end"): written once the list is drawn, as URL forms are - once for an entity listed per link.
        (x.e[t.aliases] || []).forEach(function (a) {
          var v = String(a), tk = t.key + ':' + x.e.id + ':' + v;
          if (v === spaceKey(v) || hasOwn(trimQueued, tk) || hasOwn(self.trimRefused, tk)) return;
          trimQueued[tk] = true;
          counts.aliasTrim++;
          silent.push({ entry: { t: t, e: x.e, target: at.target }, kind: 'trimalias', silent: true, alias: v, to: spaceKey(v) });
        });
        // SBS's own fields holding a value with extra spaces - "ending and beginning", and a run inside: written tidy, likewise.
        if (Object.keys(cfTidy(x.e.custom_fields || {})).length && !hasOwn(trimQueued, t.key + ':' + x.e.id + ':cf')) {
          trimQueued[t.key + ':' + x.e.id + ':cf'] = true;
          counts.cfTidy++;
          silent.push({ entry: { t: t, e: x.e, target: at.target }, kind: 'tidycf', silent: true });
        }
        // A URL written otherwise than on the stash-box, fixed without asking (Fix URL Forms Without Asking):
        // counted and written once the list is drawn, not listed. Not for an entity linked twice to one stash-box: its two
        // entries can write one URL two ways, and it flipped on every scan (review 2026-11-02) - a line to choose, then.
        if (fixUrlForms && at.target && !ownTwins.length) {
          diffs = diffs.filter(function (d) {
            if (d.label !== 'URL form') return true;
            counts.urlForm++;
            silent.push({ entry: { t: t, e: x.e, target: at.target }, kind: 'takeurl', silent: true, value: d.there, from: d.here, input: 'urls' });
            return false;
          });
        }
        // The box's entry recorded on a performer, studio or tag, as on a scene (`entryOf`): a line while none is, or while the box's
        // differs from it - once for an entity linked twice to the box, on its first link with an entry.
        if (!t.scenes && at.target && byId[x.e.id].filter(function (lk) { return !!resolveEntry(t, lk.sid, out.remote[t.key]).target; })[0] === x) {
          var entE = officialEntryOf((x.e.custom_fields || {})[OFFICIAL_ENTRY]).map[provider], nowE = entryOf(t, at.target, out.bits);
          var chE = entE && typeof entE === 'object' ? recordChanges(entE, nowE, entryKeys(t), entryNames(t)) : null, fromE = recordFrom(entE, nowE);
          if (!chE || chE.length || fromE) diffs.push({ label: 'Official entry', kind: chE ? 'different' : 'missing', record: nowE, was: entE, changes: chE, from: fromE });
          else if (!entE.id && nowE.id) queueRecId(t, x.e, at.target);
        }
        notes.forEach(function () { counts.status++; });
        diffs.forEach(function (d) { counts[d.kind]++; });
        // Lines held by a review alone leave an entity the same; it is listed for the Reviewed view.
        if (!notes.length && !diffs.some(function (d) { return d.kind !== 'pinned'; })) {
          counts.same++;
          if (!diffs.length) return;
        }
        // An entry from the cache: when it was read, and the ids Reread forgets - the link's own and every merge it points through.
        var kept = (out.cached || {})[cacheKey(box, t, x.sid)], chain = [x.sid];
        for (var c = out.remote[t.key][x.sid]; c && c.merged_into_id && chain.length <= MERGE_HOPS; c = out.remote[t.key][chain[chain.length - 1]]) {
          chain.push(String(c.merged_into_id).toLowerCase());
        }
        listed.push({ t: t, x: x, notes: notes, diffs: diffs, link: at.target ? at.target.id : x.sid, target: at.target || null,
          readAt: kept ? kept.at : 0, old: !!(out.fell && out.fell[cacheKey(box, t, x.sid)]), forget: chain });
      }, post: function () {
        listed = listed.concat(gone);
        if (!listed.length) return;
        queue.push(function () {
          var head = self.heads[t.key] = self.listEl.appendChild(el('div', 'sbs-typehead', t.plural + ' (' + listed.length + ' of ' + mine.length + ')'));
          head._listed = listed.length;
          head._linked = mine.length;
          head._gone = gone.length;   // listed, but not linked: said apart, not as links
        });
        listed.forEach(function (row) { queue.push(function () { self.addOrReuse(row); }); });
      } });
    });
    // Compared, then drawn, a slice at a time - about 40 ms of it, then the page's turn - so a list of tens of thousands of lines
    // keeps the page and the busy cursor alive, its progress said; the rest once every entity is in.
    var at = 0, whole = -1, wi = 0, ei = -1, compared = 0;
    // Everything is read by now: no Stop while it is compared and drawn.
    this.drawing = true;
    this.sync();
    return new Promise(function (res, rej) {
      (function slice() {
        // A slice after the first runs from a timer, outside this promise: a throw there rejects it all the same.
        try {
          if (!self.alive) { res(); return; }
          var until = Date.now() + 40;
          // The compare first, a step at a time (the user, 2026-11-25: "a period of 5-6 seconds at the beginning of the Drawing the
          // list phase when the cursor appears frozen" - every entity was compared in one block before the first line was drawn).
          while (wi < work.length && Date.now() < until) {
            var w = work[wi];
            if (ei < 0) { w.pre(); ei = 0; }
            else if (ei < w.mine.length) { w.each(w.mine[ei++]); compared++; }
            else { w.post(); wi++; ei = -1; }
          }
          if (wi < work.length) {
            self.progressEl.textContent = 'Comparing: ' + compared + ' of ' + out.linked.length + '…';
            nextSlice(slice);
            return;
          }
          if (whole < 0) { whole = queue.length; if (self.phases) self.phases.compared = Date.now(); }
          while (at < whole && Date.now() < until) queue[at++]();
          if (at < whole) {
            self.progressEl.textContent = 'Drawing the list: ' + at + ' of ' + whole + '…';
            nextSlice(slice);
            return;
          }
          self.drawing = false;
          if (self.phases) self.phases.drawn = Date.now();
          counts.prunedOut = sceneCtx.prunedOut || 0;
          counts.parentOnly = sceneCtx.parentOnly || 0;
          self.finishRender(out, ms, counts, unreadImg, heldNow);
          res();
        } catch (e) { self.drawing = false; rej(e); }
      })();
    });
  };
  Run.prototype.finishRender = function (out, ms, counts, unreadImg, heldNow) {
    var box = this.box;
    var secs = Math.round(ms / 1000);
    var rn = this.readNow, read = TYPES.filter(function (t) { return !rn || rn[t.key]; });
    var summary = plural(out.linked.length - counts.unread, 'link') + ' to ' + box.name + ' compared in ' + secs + ' s' +
      (read.length < TYPES.length ? ', ' + read.map(function (t) { return t.plural.toLowerCase(); }).join(', ') + ' only' : '') + ': ' +
      plural(counts.same, 'entity', 'entities') + ' the same, ' + counts.missing + ' missing here, ' + counts.different +
      ' different, ' + counts.only + ' only here, ' + plural(counts.status, 'link note') +
      (counts.spare ? ', ' + plural(counts.spare, 'spare marked alias', 'spare marked aliases') + ' on personal tags' : '') +
      (counts.recorded ? ', ' + plural(counts.recorded, 'line') + ' left out as matching a recorded ' + providerOf(box) + ' name' : '') +
      (counts.parentAbove ? ', ' + plural(counts.parentAbove, 'parent studio') + ' left out as higher up this library\'s own tree' : '') +
      (counts.prunedOut ? ', ' + plural(counts.prunedOut, 'stash-box tag') + ' a scene lacks left out, as a tag below each is on it and ' + NPT_NAME + '\' Prune would take it off' : '') +
      (counts.parentOnly ? ', ' + plural(counts.parentOnly, 'tag') + ' only here left out, as a tag below each on the scene implies it' : '') +
      (counts.reviewed ? ', ' + plural(counts.reviewed, 'URL line') + ' left out as reviewed before' : '') +
      (counts.aliasReviewed ? ', ' + plural(counts.aliasReviewed, 'alias line') + ' left out as reviewed before' : '') +
      (counts.kept ? ', ' + plural(counts.kept, 'image, description or field', 'images, descriptions or fields') + ' kept as they are' : '') +
      (counts.urlForm ? ', ' + plural(counts.urlForm, 'URL') + ' written otherwise than on ' + box.name + ' to fix' : '') +
      (counts.aliasTrim ? ', ' + plural(counts.aliasTrim, 'alias', 'aliases') + ' with extra spaces to tidy' : '') +
      (counts.cfTidy ? ', ' + plural(counts.cfTidy, 'entity', 'entities') + ' whose fields hold extra spaces to tidy' : '') +
      (counts.recId ? ', ' + plural(counts.recId, 'recorded entry', 'recorded entries') + ' to give the id of ' + box.name + '\'s entry' : '') +
      (counts.review ? ', ' + plural(counts.review, 'stale entry', 'stale entries') : '') +
      (counts.unread ? '; ' + counts.unread + ' not read' + (out.failure ? ' - the log says why' : ' - stopped') : '') +
      (counts.imageUnread ? '; ' + plural(counts.imageUnread, 'image') + ' not compared' : '') +
      (out.fromCache ? '; ' + plural(out.fromCache, 'entry', 'entries') + ' from the cache, read ' + ago(out.oldest) +
        ' at the oldest - Refresh Cache Now reads them again' : '') +
      (out.fellBack ? '; ' + plural(out.fellBack, 'of them an old copy', 'of them old copies') + ', as ' + (out.fellStopped ? 'the read was stopped' : box.name + ' did not answer') : '') + '.';
    this.progressEl.textContent = summary;
    this.msg('INFO', summary);
    // Which fields the counts come from, most first: a mapping gone wrong shows as one field everywhere.
    var byField = {};
    this.entries.forEach(function (x) { x.lines.forEach(function (l) { if (!l.d) return; var k = l.kind + '|' + l.d.label; byField[k] = (byField[k] || 0) + 1; }); });
    var parts = KINDS.filter(function (k) { return k.key !== 'status'; }).map(function (k) {
      var f = Object.keys(byField).filter(function (x) { return x.indexOf(k.key + '|') === 0; })
        .sort(function (a, b) { return byField[b] - byField[a]; });
      return f.length ? k.label + ': ' + f.map(function (x) { return x.split('|')[1] + ' ' + byField[x]; }).join(', ') : '';
    }).filter(Boolean);
    if (parts.length) this.msg('INFO', 'By field - ' + parts.join('; ') + '.');
    var elsewhere = counts.elsewhere;
    if (elsewhere && elsewhere.n) {
      this.msg('WARN', plural(elsewhere.n, 'entity', 'entities') + ' link to ' + providerOf(box) + ' by another address than ' + box.endpoint + ' (' +
        elsewhere.ends.join(', ') + '): not compared here, and their reviews and recorded names are left alone - none is listed as stale. ' +
        'To compare them, pick that address in Compare With Stash-Box..., or move their links to this one.');
    }
    if (counts.imageUnread) {
      this.msg('INFO', plural(counts.imageUnread, 'image') + ' not compared (' + unreadImg.slice(0, 10).join(', ') +
        (unreadImg.length > 10 ? ' and ' + (unreadImg.length - 10) + ' more' : '') + '): ' + out.imageWhy + ' - ' +
        (/this library/.test(out.imageWhy) ? 'a picture the browser cannot read back, often an SVG drawing in outside content'
          : 'the stash-box\'s image host may not let a page read its pixels (CORS), or the picture is in a format the browser cannot draw') +
        '. Missing and extra images are still listed.');
    }
    // Animated GIFs here: kept, and said - unless Core's Allow Changing an Animated GIF Image, Once is on,
    // which this dialog then holds until it closes.
    var gifs = this.entries.filter(function (x) { return x.lines.some(function (l) { return l.d && l.d.gif; }); });
    if (gifs.length && heldNow) {
      this.msg('WARN', 'ᝯㄝₓ Core\'s Allow Changing an Animated GIF Image, Once is on: Take Image is offered on ' + plural(gifs.length, 'studio') +
        ' whose image is an animated GIF, and this dialog lets those changes through until it closes, which turns the setting off.');
    } else if (gifs.length && !this.gifRelease) {
      this.msg('WARN', plural(gifs.length, 'studio') + ' with an image unlike ' + box.name + '\'s kept as they are, no Take Image offered: ' +
        gifs.slice(0, 10).map(function (x) { return '"' + x.e.name + '" [' + x.e.id + ']'; }).join(', ') + (gifs.length > 10 ? ' and ' + (gifs.length - 10) + ' more' : '') +
        ' - each image an animated GIF, or unreadable, and ᝯㄝₓ Core blocks every change of one, by hand too. To replace them, turn on ' +
        'Allow Changing an Animated GIF Image, Once in ᝯㄝₓ Core\'s settings, then Rescan: this dialog holds it until it closes.');
    }
    this.drawSites();
    this.drawCovers();
    this.drawFilter();
    this.fitColumns();
  };
  // Each action column as wide as its widest label over the list, or "Press again", which a first press shows: one probe
  // button measured per label, not every button - in a line's slot of its own, so with every rule the buttons are drawn
  // with (their sans-serif inside the list's monospace). A page that measures nothing keeps the columns sized by what they hold.
  // Every label's probe put in at once and read after: one layout of the page, where a probe relabeled and read for
  // each label laid out a list of tens of thousands of lines once per label.
  Run.prototype.fitColumns = function () {
    if (!this.records.length) return;
    // In a line of its own, there only while measuring: a listed line's slot could be one the Show strip hides - an
    // Only here alias line, hidden to start - where every probe measured 0 and the columns were left unaligned.
    var line = this.listEl.appendChild(el('div', 'sbs-diff')), home = line.appendChild(el('span', 'sbs-slot'));
    var labels = [{}, {}], probes = [];
    this.records.forEach(function (m) { labels[m.col - 1][m.btn.textContent] = true; });
    labels.forEach(function (set, i) {
      Object.keys(set).concat('Press again').forEach(function (n) {
        if (n === 'Press again' && Object.keys(set).length === 0) return;
        var probe = button(n, 'sbs-recordbtn');
        paintButton(probe, PLUGIN_BTN_VARIANT);
        probe.style.position = 'absolute';
        probe.style.visibility = 'hidden';
        home.appendChild(probe);
        probes.push({ col: i, el: probe });
      });
    });
    var w = [0, 0], list = this.listEl;
    probes.forEach(function (p) { w[p.col] = Math.max(w[p.col], p.el.offsetWidth || 0); });
    this.listEl.removeChild(line);
    w.forEach(function (x, i) { if (x > 0 && list.style.setProperty) list.style.setProperty('--sbs-c' + i, (x + 13 + 5 + 10) + 'px'); });
  };

  // The URLs only here, by site, most first, above the list and in the log: a site with one or two is the
  // likely typo or stray paste; a site that is all by design is validated with one button, one that is all a mistake
  // erased with another, and each URL, the site opened, has both of its own (the user, 2026-11-08).
  Run.prototype.drawSites = function () {
    var self = this, n = {};
    this.records.forEach(function (m) { if (m.kind === 'validate') n[m.host] = (n[m.host] || 0) + 1; });
    var hosts = Object.keys(n).sort(function (a, b) { return n[b] - n[a] || (a < b ? -1 : 1); });
    if (!hosts.length) return;
    var total = hosts.reduce(function (s, x) { return s + n[x]; }, 0);
    this.msg('INFO', 'Only here - URL, by site, most first: ' + hosts.map(function (x) { return (x || '(no site)') + ' ' + n[x]; }).join(', ') + '.');
    // Shown with the Only here lines, as part of their Show switch (the user, 2026-10-19; `applyFilter`).
    // Open at first (the user, 2026-10-30), each site folded: its URLs are drawn when it opens. Core's fold arrow on both.
    var box = this.sitesEl = el('details', 'sbs-sites');
    box.open = true;
    var sum = box.appendChild(el('summary', 'gttx-fold', 'Only here - URL, by site: ' + plural(total, 'URL') + ' on ' + plural(hosts.length, 'site') +
      ' - a site with one or two is the likely mistake'));
    sum.title = '# Every URL this library holds that **' + C.tipEsc(this.box.name) + '** does not, counted by site\n**Validate** a site whose URLs are all ' +
      'here by design, or **erase** one whose URLs are all a mistake; open a site to see its URLs and what holds each, each with its own ' +
      '**Validate URL** and **Erase URL**.\n---\nShown while **Only here** is ticked in **Show**. ' +
      'Click to fold or open the list.';
    // A site per line in one grid - its link, its count, its button, each in a column - opening on its URLs, drawn when first opened.
    hosts.forEach(function (x) {
      var site = box.appendChild(el('details', 'sbs-site'));
      var head = site.appendChild(el('summary', 'sbs-sitehead gttx-fold'));
      var name = head.appendChild(el(x ? 'a' : 'span', 'sbs-sitename', x || '(no site)'));
      if (x) {
        name.href = 'https://' + x;
        name.target = linkTarget();
        name.rel = 'noopener noreferrer';
        name.title = 'Open ' + x + '.';
      }
      head.appendChild(el('span', 'sbs-sitecount', String(n[x]))).title = '# ' + plural(n[x], 'URL') + ' on ' + C.tipEsc(x || 'no site') + ' only here\nOpen the line to see them.';
      // One reason or source for the site's URLs (the user, 2026-11-11: "5. yes"), given to each whose own box is empty. In the row's
      // summary: a click or a key in it never folds the site.
      var note = head.appendChild(el('input', 'sbs-sitenote text-input'));
      note.type = 'text';
      note.placeholder = REASON_PLACEHOLDER;
      note.maxLength = REASON_MAX;
      note.title = '# Why the URLs on ' + C.tipEsc(x || 'no site') + ' are kept, or where they come from\n**Validate the Site** writes it with the review of every one whose ' +
        'own Reason box is empty - a URL\'s own wins - and each one\'s Reviewed line shows it.' + REASON_HOW + ' Optional.';
      ['click', 'keyup'].forEach(function (k) { note.addEventListener(k, function (ev) { ev.preventDefault(); }); });
      note.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') ev.preventDefault(); });
      self.reasonList(note, 'urls');
      site.addEventListener('toggle', function () {
        if (!site.open || site._drawn) return;
        site._drawn = true;
        self.records.filter(function (m) { return m.kind === 'validate' && m.host === x; }).forEach(function (m) {
          var line = site.appendChild(el('div', 'sbs-siteurl')), e = m.entry.e, t = m.entry.t;
          // The line's own two, pressed here: the same write as its buttons in the list.
          [m].concat(m.entry.recs.filter(function (o) { return o.kind === 'erase' && o.line === m.line; })).forEach(function (o) {
            var ub = line.appendChild(button(o.label + C.pressDots('tick'), 'sbs-recordbtn'));   // it asks twice: the squared sign
            paintButton(ub, PLUGIN_BTN_VARIANT);
            ub.title = o.btn.title;
            // Drawn when the site first opens: as `sync` would leave it.
            if (o.done || self.stale || self.state !== 'listing') ub.disabled = true;
            if (o.done) setText(ub, 'Done');
            ub.addEventListener('click', function () { self.pressNow(ub, 'tick', function () { return o.done ? [] : [o]; }); });
            self.siteBtns.push({ btn: ub, m: o, label: o.label });
          });
          line.appendChild(entLink(t, e, e.name + (e.disambiguation ? ' (' + e.disambiguation + ')' : '')));
          line.appendChild(el('span', 'sbs-id', '[' + e.id + ']'));
          line.appendChild(urlLink(m.value));
        });
      });
      [['validate', 'Validate the Site', '# Keep a review in `' + REVIEWED + '` for every URL on ' + C.tipEsc(x || 'no site') + ' only here - shown or not\n' +
        'So it is not listed again while it stays only here.'],
      ['erase', 'Erase the Site', '# Take every URL on ' + C.tipEsc(x || 'no site') + ' only here - shown or not - off what holds it']].forEach(function (k) {
        var b = head.appendChild(button(k[1] + C.pressDots('all'), 'sbs-recordbtn'));
        paintButton(b, PLUGIN_BTN_VARIANT);
        b.title = k[2] + '\n---\n' + (C.asks('all') ? 'Asks for a second press · each' : 'Each') + ' entity is read again first · one Undo History run.';
        b.addEventListener('click', function () { self.pressSite(b, x, k[0], k[0] === 'validate' ? note : null); });   // a site's every URL: an All button
        self.siteBtns.push({ btn: b, host: x, kind: k[0], label: k[1] });
      });
    });
    this.listEl.insertBefore(box, this.listEl.firstChild);
  };
  Run.prototype.pressSite = function (b, host, kind, note) {
    var self = this;
    this.pressNow(b, 'all', function () {
      var list = self.records.filter(function (m) { return m.kind === (kind || 'validate') && !m.done && m.host === host; }), why = note ? trim(note.value) : '';
      // The site's reason to each URL whose own box is empty: a URL's own wins.
      if (why) list.forEach(function (m) { if (m.reasonEl && !trim(m.reasonEl.value)) { m.reasonEl.value = why; reasonFit(m.reasonEl); } });
      return list;
    });
  };
  // A button outside the lines' own (`drawSites`), asked as its `kind` asks (Core's `pressTwice`: `tick` a URL's own, `all` a
  // site's or the covers'): then `pick()`'s records written.
  Run.prototype.pressNow = function (b, kind, pick) {
    if (b.disabled || this.state !== 'listing') return;
    if (!C.pressTwice(this, b, kind)) { this.sync(); return; }
    var list = pick();
    if (list.length) this.record(list); else this.sync();
  };

  Run.prototype.addEntry = function (row) {
    var t = row.t, e = row.x.e, box = this.box, heldBy = this.heldBy || {}, lenL = this.lengthNow();
    var node = el('div', 'sbs-entry sbs-lazy');
    var head = node.appendChild(el('div', 'sbs-enthead'));
    head.appendChild(entLink(t, e, e.name + (e.disambiguation ? ' (' + e.disambiguation + ')' : '')));
    head.appendChild(el('span', 'sbs-id', '[' + e.id + ']'));
    if (row.x.partial && e.fullTag) {
      var fn = head.appendChild(el('span', 'sbs-id sbs-linkid', 'no stash-id'));
      fn.title = '# A full-duration scene with no stash-id\nNo stash-id of **' + C.tipEsc(box.name) + '**, its entry\'s id in ' + SVR_NAME + '\' field - as a partial-duration scene\'s is, ' +
        'yet it wears the full-duration tag.\n- Compared as a full-duration scene: its duration and its title as any other\'s.\n- ' + SVR_NAME + '\' **Add Missing Stash-ID**, on the scene\'s page, puts it back.';
    } else if (row.x.partial) {
      var pn = head.appendChild(el('span', 'sbs-id sbs-linkid', 'partial'));
      pn.title = '# A partial-duration scene\nNo stash-id of **' + C.tipEsc(box.name) + '**, its entry\'s id in ' + SVR_NAME + '\' field.\n- Its duration differs ' +
        'from the entry by design: it is recorded with the entry, never listed.\n- Its cover is compared as a full scene\'s.\n- Its title is listed as **' +
        C.tipEsc(box.name) + '**\'s with ' + SVR_NAME + '\' postfix for this cut, where it names one.';
    }
    // Listed once per link: with two to this box, the head names which, by the id's first characters - and on a performer or
    // studio, where two are seldom meant, the others too, each a link to its entry (the user, 2026-10-26: a performer,
    // a Gender line from its second link). A tag's two links are often meant: Dominant and Domination.
    var sids = (e.stash_ids || []).filter(function (x) { return x.endpoint === box.endpoint; }).map(function (x) { return String(x.stash_id); });
    var links = sids.length, others = sids.filter(function (s) { return s !== String(row.x.sid); });
    if (links > 1) {
      var which = head.appendChild(el('span', 'sbs-id sbs-linkid', 'link ' + String(row.x.sid).slice(0, 8)));
      which.title = '# This ' + t.label.toLowerCase() + ' holds ' + links + ' links to **' + C.tipEsc(box.name) + '** and is listed once for ' +
        'each\nThis entry is the one for ' + C.tipEsc(row.x.sid) + '.';
    }
    if (links > 1 && others.length && t.key !== 'tags') {
      var also = head.appendChild(el('span', 'sbs-twinwarn', 'also linked to '));
      also.title = '# Two entries on **' + C.tipEsc(box.name) + '** for one ' + t.label.toLowerCase() + ' are often a wrong link\nAnother ' +
        t.label.toLowerCase() + '\'s - or the same one entered twice there. Open each to see; a wrong one is removed in Stash\'s edit page, under **Stash IDs**.';
      others.forEach(function (s, i) {
        if (i) also.appendChild(el('span', null, ', '));
        var to = also.appendChild(el('a', 'sbs-ent sbs-twinlink', s.slice(0, 8) + ' ↗'));
        to.href = boxBase(box) + t.route + s;
        to.target = linkTarget();
        to.rel = 'noopener noreferrer';
        to.title = 'Open the entry for ' + s + ' on ' + box.name + '.';
      });
      also.appendChild(el('span', null, ' - one may be wrong'));
    }
    if (row.link) {
      var there = head.appendChild(el('a', 'sbs-ent', box.name + ' ↗'));
      there.href = boxBase(box) + t.route + row.link;
      there.target = linkTarget();
      there.rel = 'noopener noreferrer';
      there.title = 'Open this ' + t.label.toLowerCase() + '\'s entry on ' + box.name + '.';
    }
    this.entAgeEl = null;   // this entry's "read ... ago": its own node, never the dialog's Age row (`ageEl`)
    if (row.readAt) {
      var age = this.entAgeEl = head.appendChild(el('span', 'sbs-id' + (row.old ? ' sbs-old' : ''), 'read ' + ago(row.readAt)));
      age.title = row.old ? '# This entry was not read from **' + C.tipEsc(box.name) + '** this time\nIt did not answer, or the read was stopped. Listed from the copy this browser holds, however old: what it says may have ' +
        'changed there since.\n---\n**Rescan**, or **Reread**, asks again.'
        : '# This entry came from the cache this browser keeps for **Cache Duration in Days**, not from **' + C.tipEsc(box.name) + '** now';
      var reread = head.appendChild(button('Reread \u21BB', 'sbs-recordbtn sbs-reread'));
      paintButton(reread, PLUGIN_BTN_VARIANT);
      reread.title = '# Ask **' + C.tipEsc(box.name) + '** for this entry again, then **Rescan**\nEvery other entry still comes from the cache, and ' +
        'every tick starts over.\n---\nNot while the dialog is working.';
      reread.addEventListener('click', this.reread.bind(this, row));
    }
    var lines = [];
    row.notes.forEach(function (n) { lines.push({ kind: 'status', text: 'Link: ' + (n.text || n), twins: n.twins, covers: n.covers }); });
    // The Official entry line first of an entity's own, under its Link lines, as its button is first (the user, 2026-11-25: "3. Go ahead.").
    var isEntry = function (d) { return d.label === 'Official entry'; };
    row.diffs.filter(isEntry).concat(row.diffs.filter(function (d) { return !isEntry(d); })).forEach(function (d) {
      if (d.official !== undefined) {
        lines.push({ kind: d.kind, d: d, text: 'Stale official name - "' + d.official + '" recorded' + (d.recordedOn ? ' ' + d.recordedOn : '') + ' as ' +
          box.name + '\'s name: ' + d.why });
        return;
      }
      if (d.kind === 'review' && d.why && d.pin.sign.slice(0, 3) === 'f+:') {
        lines.push({ kind: d.kind, d: d, text: 'Stale review - ' + d.label + ': ' + (PRINTED_FIELDS[d.pin.sign.slice(3)] ? '' : '"' + d.pin.url + '" ') + 'kept as only here' +
          (d.pin.date ? ', reviewed on ' + d.pin.date : '') + ': ' + d.why });
        return;
      }
      if (d.kind === 'review' && d.why && !d.gone) {
        var kf = d.pin.sign.slice(0, 2) === 'f:';
        lines.push({ kind: d.kind, d: d, text: 'Stale review - ' + d.label + ': ' + (d.pin.sign === 'desc' || kf ? (d.pin.reason === KEPT_EMPTY ? 'kept empty' : 'kept') + ' unlike ' + box.name + '\'s' +
          (kf && !PRINTED_FIELDS[d.pin.sign.slice(2)] ? ' "' + d.pin.url + '"' : '') : '"' + d.pin.url + '"') +
          (d.pin.date ? ', reviewed on ' + d.pin.date : '') + ': ' + d.why });
        return;
      }
      if (d.recordedName) {
        lines.push({ kind: d.kind, d: d, text: 'Reviewed - Name: "' + d.here + '" kept, "' + d.there + '" recorded' + (d.recordedOn ? ' ' + d.recordedOn : '') +
          ' as ' + box.name + '\'s official name',
          agePin: { date: d.recordedOn, say: function (on) { return 'recorded' + on.replace(' on ', ' ') + ' as ' + box.name + '\'s official name'; } } });
        return;
      }
      if (d.recordedDisamb) {
        var dq = function (v) { return v ? '"' + v + '"' : 'none'; };
        lines.push({ kind: d.kind, d: d, text: 'Reviewed - Disambiguation: ' + dq(d.here) + ' kept, ' + dq(d.there) + ' recorded' +
          (d.recordedOn ? ' ' + d.recordedOn : '') + ' as ' + box.name + '\'s',
          agePin: { date: d.recordedOn, say: function (on) { return 'recorded' + on.replace(' on ', ' ') + ' as ' + box.name + '\'s'; } } });
        return;
      }
      if (d.kind === 'review' || d.kind === 'pinned') {
        var on = d.pin.date ? ' on ' + d.pin.date : '', held = d.kind === 'pinned';
        var empty = d.pin.reason === KEPT_EMPTY;
        var keptAs = d.pin.reason === 'placeholder?' ? 'reviewed' + on + ' as a possible placeholder' : empty ? 'kept empty' + on : 'kept' + on;
        // A review's reason typed or prefilled (the user, 2026-11-06, 2026-11-07; a URL's and an alias's too, 2026-11-11), said after its
        // value - never a mark the slot keeps.
        var said = d.pin.reason && d.pin.reason !== 'placeholder?' && !empty ? REASON_SAID + d.pin.reason + '"' : '';
        // Stale: what each side has now, and from when, where the scan knows it.
        var staleWhy = function (generic) {
          return d.now ? staleTail(d.now, box.name) + (row.readAt ? ' (' + box.name + ' read ' + ago(row.readAt) + ')' : '') : generic;
        };
        lines.push({ kind: d.kind, d: d, text: (held ? 'Reviewed - ' : 'Stale review - ') + (/^(tag|perf)[+-]$/.test(d.pin.sign) ? sceneReviewText(d.pin, on, held, box.name, d.gone) : d.pin.sign === 'desc'
          ? 'Description: ' + keptAs + ' unlike ' + box.name + '\'s' + said + (held ? '' : staleWhy(' - is no longer listed as different (the same now, or ' +
            box.name + '\'s text has changed)'))
          : d.pin.sign === 'img'
          ? 'Image: kept' + on + ' unlike ' + box.name + '\'s - ' + d.pin.url + said + (held ? '' : staleWhy(' - is no longer listed as different (the same now, or ' +
            box.name + '\'s picture has changed)'))
          // Kept only here: held, the value as it is here; stale, the review's, but a fingerprint.
          : d.pin.sign.slice(0, 3) === 'f+:'
          ? d.label + ': ' + (held ? '"' + d.here + '" ' : PRINTED_FIELDS[d.pin.sign.slice(3)] ? '' : '"' + d.pin.url + '" ') + 'kept' + on + ' as only here' + said +
            (held ? '' : staleWhy(' - is not only here any more'))
          : d.pin.sign.slice(0, 2) === 'f:'
          // Held, the value kept here first: the date is the review's, never the field's.
          ? d.label + ': ' + (held && !empty && !PRINTED_FIELDS[d.pin.sign.slice(2)] ? '"' + d.here + '" ' : '') + keptAs + ' unlike ' + box.name + '\'s' +
            (PRINTED_FIELDS[d.pin.sign.slice(2)] ? '' : ' "' + d.pin.url + '"') + said +
            (held ? '' : staleWhy(' - is no longer listed as different (the same now, or ' + box.name + '\'s has changed)'))
          : d.pin.sign === 'title+'
          ? 'Alternate Title: "' + d.pin.url + '", kept' + on + ' as only here' + (held ? '' : ', is not only here any more') + said
          : d.pin.sign.charAt(0) === 'a'
          ? 'Alias: "' + d.pin.url + '", ' + (d.pin.sign === 'a~'
            ? 'kept' + on + ' as this library writes it' + (held ? '' : ', is no longer written otherwise here')
            : d.pin.sign === 'a+'
            ? 'kept' + on + ' as only here' + (held ? '' : ', is not only here any more')
            : 'dismissed' + on + ' as only on ' + box.name + (held ? '' : ', is not missing here any more')) + said
          : 'URL: "' + d.pin.url + '", ' + (d.pin.sign === '+'
            ? 'validated' + on + ' as only here' + (held ? '' : ', is not only here any more')
            : 'dismissed' + on + ' as only on ' + box.name + (held ? '' : ', is not missing here any more')) + said) });
        // A description, tattoos or piercings kept by fingerprint: what differs drawn as on its Different line, so Drop Review or
        // Take is decided at a glance (the user, 2026-10-25). The log keeps the line's words alone.
        var ko = held && !empty && d.orig && (d.pin.sign === 'desc' || (d.pin.sign.slice(0, 2) === 'f:' && PRINTED_FIELDS[d.pin.sign.slice(2)])) && d.orig;
        if (ko) {
          var kl = lines[lines.length - 1], kops = valueDiffOps(ko.here, ko.there);
          var kv = kops && sidesView(kops, kl.text, d.label, ko.here, ko.there, box.name, '');
          kl.parts = kv ? kv.parts : [[kl.text + ': "' + ko.here + '" here, "' + ko.there + '" on ' + box.name, null]];
          kl.tip = kv && kv.tip;
          kl.full = kv && kv.full;
        }
        // A date kept though only more precise on one side: both values marked as on its Different line (the user, 2026-10-23).
        var pf = held && !empty && d.pin.sign.slice(0, 2) === 'f:' && fieldByInput(d.pin.sign.slice(2));
        var kp = pf && pf.date && morePrecise(d.here, d.pin.url);
        if (kp) {
          var marked = function (v, side) { return v === kp.common ? [[v, DIFF_CLASS[0]]] : [[kp.common, DIFF_CLASS[0]], [kp.added, DIFF_CLASS[side]]]; };
          var kept = lines[lines.length - 1];
          kept.parts = [['Reviewed - ' + d.label + ': "', null]].concat(marked(d.here, -1), [['" ' + keptAs + ' unlike ', null], [box.name + '\'s', 'sbs-key-there'],
            [' "', null]], marked(d.pin.url, 1), [['"' + said, null]]);
          kept.tip = precisionTip(d.label, d.here, d.pin.url, kp, box.name) + '\n\n' + keptAs.charAt(0).toUpperCase() + keptAs.slice(1) +
            '; **Drop Review** takes the review off.';
        }
        var ph = pf && pf.date && placeholderOf(d.here || '', d.pin.url);
        if (ph) {
          var held2 = lines[lines.length - 1];
          held2.parts = (held2.parts || [[held2.text, null]]).concat(PLACEHOLDER_PARTS);
          held2.text += ' - Placeholder?';
          held2.tip = (held2.tip ? held2.tip + '\n#' : '') + placeholderTip(ph, d.here, d.pin.url, box.name);   // after a tip, its `# ` lead a `## ` heading
        }
        if (held) {
          var ps = d.pin.sign, pr = d.pin.reason;
          lines[lines.length - 1].agePin = { date: d.pin.date, say: function (w) {
            return ps === 'a~' ? 'kept' + w + ' as this library writes it' : ps === 'a+' || ps === 'tag+' || ps === 'perf+' || ps === 'title+' || ps.slice(0, 3) === 'f+:' ? 'kept' + w + ' as only here' : ps === 'a-' || ps === '-' || ps === 'tag-' || ps === 'perf-' ? 'dismissed' + w + ' as only on ' + box.name
              : ps === '+' ? 'validated' + w + ' as only here' : pr === 'placeholder?' ? 'reviewed' + w + ' as a possible placeholder' : pr === KEPT_EMPTY ? 'kept empty' + w : 'kept' + w;
          } };
        }
        return;
      }
      if (d.label === 'Image') {
        lines.push({ kind: d.kind, d: d, text: d.kind === 'missing' ? 'Missing here - Image: ' + d.there
          : d.kind === 'only' ? 'Only here - Image' : 'Different - Image: unlike the one on ' + box.name +
            (d.dist != null ? ' (' + d.dist + ' of 64 differ, over ' + IMAGE_BITS + ')' : '') + ' - ' + d.there + (d.gif ? ' (here: ' + d.gif + ')' : '') });
        return;
      }
      if (d.markedOf) {
        lines.push({ kind: d.kind, d: d, text: 'Marked - Alias: "' + d.here + '" is ' + box.name + '\'s ' + d.markedOf.what + ' "' + d.markedOf.v + '", marked' });
        return;
      }
      if (d.split) {
        var off = d.split.parts.filter(function (p) { return d.split.onBox.indexOf(p) === -1; });
        lines.push({ kind: d.kind, d: d, text: d.split.parts.length === 1
          ? 'Only here - Alias: "' + d.here + '" is one alias with a stray mark: ' + d.split.parts[0] + ' - ' + (off.length ? 'not' : 'an alias') + ' on ' + box.name
          : 'Only here - Alias: "' + d.here + '" looks like ' + d.split.parts.length + ' aliases in one: ' +
          d.split.parts.join(' · ') + ' - ' + (!off.length ? 'each one an alias on ' + box.name : off.length === d.split.parts.length
            ? 'none of them on ' + box.name : 'not on ' + box.name + ': ' + off.join(' · ')) });
        return;
      }
      // A scene's tag, performer or record (`sceneDiffs`); its other fields are lines as a performer's are.
      if (d.record || (t.scenes && (d.label === 'Tag' || d.label === 'Performer'))) { lines.push(sceneLine(d, box, row)); return; }
      // On a tag, an alias missing here that another tag holds, with or without " !" - or one marked here that another
      // holds unmarked: which tag says so, and the review beside it - Dismiss Alias or Keep Alias - is ticked to start.
      var elsewhere = null;
      if (t.key === 'tags' && d.label === 'Alias' && (d.kind === 'missing' || (d.kind === 'only' && MARKED.test(d.here)))) {
        elsewhere = d.heldBy = (heldBy[looseKey(d.kind === 'missing' ? d.there : d.here)] || []).filter(function (h) {
          return String(h.e.id) !== String(e.id) && (d.kind === 'missing' || !MARKED.test(h.v));
        })[0] || null;
      }
      var asHere = d.kind === 'missing' ? d.there : d.here, after = elsewhere ? ' [' + elsewhere.e.id + '] has ' +
        (elsewhere.v === asHere ? 'it' : '"' + elsewhere.v + '"') + ' as ' + (elsewhere.name ? 'its name' : 'an alias') : '';
      var tail = elsewhere ? ' - tag ' + tagQuoted(elsewhere.e.name, elsewhere.e.id) + after : d.note || '';
      var plain = d.kind === 'missing' ? 'Missing here - ' + d.label + ': ' + d.there : d.kind === 'only' ? 'Only here - ' + d.label + ': ' + d.here
        : d.field === SCENE_DURATION ? durationPlain(d, box.name) : 'Different - ' + d.label + ': "' + d.here + '" here, "' + d.there + '" on ' + box.name;
      // The tag that holds it drawn as a link (the user, 2026-10-23: "No tooltip or link on some tags"); the text, for Copy, unchanged.
      var line = { kind: d.kind, d: d, text: plain + tail, ref: elsewhere && [plain + ' - tag ', elsewhere.e, after] }, pr = d.precise, ops = d.kind === 'different' && !pr && d.label !== 'URL form' && d.field !== SCENE_STUDIO && valueDiffOps(d.here, d.there);
      // A scene's studio no studio here links to: the Scene Tagger, which can make it.
      if (d.tagger) line.tagger = row.x.sid;
      // A date only more precise on one side: the fuller alone, the part both share blue, what it adds green. The
      // log, with no colors, keeps the other side's too.
      if (pr) {
        var at = pr.side === 'there' ? 'on ' + box.name : 'here';
        line.text = 'Different - ' + d.label + ', more precise ' + at + ': ' + pr.common + pr.added + ' (' + (pr.side === 'there' ? 'here' : 'on ' + box.name) + ': ' + pr.common + ')';
        line.parts = [['Different - ' + d.label + ', more precise ', null], [at, pr.side === 'there' ? 'sbs-key-there' : 'sbs-key-here'], [': ', null],
          [pr.common, DIFF_CLASS[0]], [pr.added, DIFF_CLASS[pr.side === 'there' ? 1 : -1]]];
        line.tip = precisionTip(d.label, d.here, d.there, pr, box.name) + (d.placeholder ? '' : '\n\n**' + (pr.side === 'there' ? 'Take ' : 'Keep ') + d.label + '** is ticked to start.');
      } else if (d.field === SCENE_DURATION && row.target && lengthRow(e, row.target, lenL).level >= 0) {
        // "Duration" in the color the Duration Diagnostic section gives the scene's first line (the user, 2026-11-30, of this line and the pages'
        // rings: "They should use the same color as first-line color. That indicates the likelyhood of a matching duration").
        var lw = lengthRow(e, row.target, lenL);
        line.parts = [[durationLead(d) + ' - ', null], ['Duration', 'sbs-len-d' + lw.level], [plain.slice((durationLead(d) + ' - Duration').length) + tail, null]];
        line.tip = lengthTip(lw);
      } else if (ops) {
        var sv = sidesView(ops, 'Different - ' + d.label, d.label, d.here, d.there, box.name, tail);
        line.parts = sv.parts; line.tip = sv.tip; line.full = sv.full;
      } else if (d.kind === 'different' && d.here !== d.there && d.here.replace(/\s+/g, '') === d.there.replace(/\s+/g, '')) {
        line.text = plain + ' - differs only in spacing' + tail;
      }
      // A scene's studio drawn as links (the user, 2026-11-07: "Should have links and tooltip"): the one on the scene and the one linked
      // to the box's open here, with Core's card; the box's opens its entry there. The text, for Copy Log, unchanged.
      if (d.field === SCENE_STUDIO && d.sid) line.segs = studioSegs(d, line.text, box);
      // A date that may be a placeholder: said in the line and its tooltip; nothing on it ticked to start but Take, where only this
      // library's may be one and the box's is of the same year (`sameYear`).
      if (d.placeholder) {
        line.parts = (line.parts || [[line.text, null]]).concat(PLACEHOLDER_PARTS);
        line.text += ' - Placeholder?';
        line.tip = (line.tip ? line.tip + '\n#' : '') + placeholderTip(d.placeholder, d.here, d.there, box.name) +
          (sameYear(d) ? '\n\n**Take ' + d.label + '** is ticked to start: **' + C.tipEsc(box.name) + '**\'s is of the same year.' : '\n\nNothing is ticked to start.');
      }
      lines.push(line);
    });
    var self = this, entry = { t: t, e: e, lines: lines, node: node, target: row.target, at: this.entries.length, ageEl: row.readAt ? this.entAgeEl : null };
    // A line's action: a box to tick for Apply N Changes², and a button doing it alone.
    // Keep Old Title, Keep Old Studio: an option of its Take, on the next row of the left column right under it, usable while that Take
    // is ticked - its own button pressed keeps the old value as this box says (the user, 2026-11-09: moved here); ticked to start.
    var Q = C.tipEsc;
    function keepOldBox(l, tm, label, tip) {
      var slot = l.node.appendChild(el('label', 'sbs-slot sbs-keepold'));
      slot.style.gridColumn = '1';
      slot.style.gridRow = String(++l.rows[0]);
      tm.keepOld = slot.appendChild(el('input'));
      tm.keepOld.type = 'checkbox';
      tm.keepOld.checked = true;
      slot.appendChild(document.createTextNode(' ' + label));
      tm.keepOldSlot = slot;
      tm.keepOldTip = tip;
      slot.title = tip;
      self.keepOlds.push(tm);
    }
    function action(l, kind, label, tip, extra) {
      var m = { entry: entry, line: l, kind: kind, label: label, done: false, seq: ++self.recSeq };
      if ((l.acts = l.acts || []).indexOf(kind) === -1) l.acts.push(kind);   // the Actions strip's
      for (var k in extra || {}) if (hasOwn(extra, k)) m[k] = extra[k];
      m.btn = button(label + C.pressDots('tick'), 'sbs-recordbtn');   // it asks twice: the squared sign
      paintButton(m.btn, PLUGIN_BTN_VARIANT);
      // A laid-out tip (ᝯㄝₓ Core's `# `) ends on the same three facts as a footer under a rule - its own rule's, where it has one.
      m.btn.title = tip + (C.tipIsRich(tip) ? (tip.indexOf('\n---\n') === -1 ? '\n---\n' : '\n\n') + (C.asks('tick') ? 'Asks for a second press \u00b7 the ' : 'The ') + t.label.toLowerCase() + ' is read again first \u00b7 recorded in Undo History.'
        : (C.asks('tick') ? ' Asks for a second press; the ' : ' The ') + t.label.toLowerCase() + ' is read again first. Recorded in Undo History.');
      m.btn.addEventListener('click', function () { self.pressRecord(m); });
      m.box = el('input');
      m.box.type = 'checkbox';
      m.col = KEEP_KINDS[kind] ? 2 : 1;
      m.box.className = 'sbs-recordbox sbs-a-' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      m._on = false;
      // Its rivals named once the entity's every action is there - the ones on it, not every kind that could be.
      m.box.title = '# Tick to do this with **Apply N Changes²**\n---\nShift-click another **' + label + '** box to tick every one between.';
      // A rival unticked flashes, then fades: the change it made elsewhere on the line is seen.
      // `unrival` alone where many are ticked at once - a Reason range - and `sync` once after: a `sync` a line made a range over
      // 800 lines take 0.4 s and grow with the square (review 2026-11-10; the user: the Reason pick "stall the UI").
      m.unrival = function () {
        if (!m.box.checked) return;
        rivalsOf(m).forEach(function (o) {
          if (!o.box.checked) return;
          setTick(o, false);
          C.updated(o.slot);
        });
      };
      m.onTick = function () {
        if (self.boxesOff()) { setTick(m, m._on); return; }   // a key's tick while the dialog works, its boxes off by `sbs-busy` alone
        m._on = m.box.checked; m.unrival(); self.sync(true);
      };
      m.box.addEventListener('change', m.onTick);
      m.box.addEventListener('click', function (ev) { self.keepClick(m, ev); });
      l.rows = l.rows || [0, 0];
      var slot = m.slot = l.node.appendChild(el('span', 'sbs-slot'));
      slot.style.gridColumn = String(m.col);
      slot.style.gridRow = String(++l.rows[m.col - 1]);
      slot.appendChild(m.box);
      slot.appendChild(m.btn);
      self.records.push(m);
      (entry.recs = entry.recs || []).push(m);
      return m;
    }
    var known = [e.name].concat(e[t.aliases] || []).map(function (n) { return String(n).toLowerCase(); });
    // One line drawn, its actions with it. A line the filters hide is drawn off the page - `park`, `l.lazy` - and put in it when
    // one first shows it (`drawLazy`): most of a large library's lines are Only here, hidden to start, and putting them all in
    // the page was most of the dialog's load (the user, 2026-11-07: "Go ahead on both"). Drawn all the same, so every box's
    // number knows each line's actions and ticks (the user, 2026-11-07: Director "(0/536), then after selecting it (500/536)";
    // "Go ahead with A").
    var sc = t.scenes ? { id: String(e.id), len: Math.max.apply(null, [0].concat(fileLengths(e))) } : null;
    var drawLine = function (l, park) {
      l.lazy = !!park;
      l.node = el('div', 'sbs-diff sbs-k-' + l.kind);
      if (!park) node.appendChild(l.node);
      var rec = recordedNote(l);
      l.textEl = l.node.appendChild(el('span', 'sbs-linetext'));
      if (l.segs) {
        l.segs.forEach(function (sg) { if (typeof sg === 'string') linkText(l.textEl, sg, sc); else l.textEl.appendChild(sg.ent ? entLink(TYPE_BY.studios, sg.ent, sg.ent.name) : boxLink(sg)); });
        if (rec) l.textEl.appendChild(document.createTextNode(rec));
      } else if (l.ref) {
        linkText(l.textEl, l.ref[0]);
        // The name alone the link, its quotes plain (the user, 2026-10-24: not colored with the name).
        l.textEl.appendChild(document.createTextNode('"'));
        l.textEl.appendChild(entLink(l.refType || t, l.ref[1], l.ref[1].name));
        l.textEl.appendChild(document.createTextNode('"' + l.ref[2] + rec));   // one text, its ` [id]` after the quote: `idMarks` below
      } else if (!l.twins && !l.parts) linkText(l.textEl, l.text + rec, sc);
      // A plain part's web addresses links, as on a line drawn whole (review 2026-10-24); a marked run stays as it is.
      if (l.parts) l.parts.concat(rec ? [[rec, null]] : []).forEach(function (x) {
        var sp = l.textEl.appendChild(el('span', x[1] || null));
        if (/sbs-diffrun/.test(x[1] || '')) sp.textContent = x[0]; else linkText(sp, x[0], sc);
        if (/sbs-age-/.test(x[1] || '')) { l.ageEl = sp; sp.title = self.ageTip(l); }
      });
      if (l.full) diffTip(l.textEl, l.full);
      if (l.tip) l.textEl.title = l.tip;
      // The rest is Stash's Scene Tagger's: this scene there, by its stash-id.
      if (l.tagger) {
        l.textEl.appendChild(document.createTextNode(' - '));
        var tg = l.textEl.appendChild(el('a', 'sbs-ent sbs-tagger', 'Open in Scene Tagger ↗'));
        tg.href = taggerUrl(box, l.tagger);
        tg.target = linkTarget();
        tg.rel = 'noopener noreferrer';
        tg.title = '# Open this scene in Stash\'s Scene Tagger\nIts list filtered to this stash-id on **' + C.tipEsc(box.name) + '**: what this dialog does not ' +
          'take - title, date, details, studio, URLs, the cover - is merged there, by Stash.\n---\nThe Tagger opens on **' + C.tipEsc(box.name) + '**, which it ' +
          'then keeps as its stash-box, as picking it there would.';
        // The window opens inside the click, so no pop-up blocker stops it; the address follows once the box is set. A
        // middle or modified click still means a new tab: an empty window name is a new one (HTML's window open steps).
        var openTagger = function (ev) {
          if (ev.type === 'auxclick' && ev.button !== 1) return;
          ev.preventDefault();
          var newTab = !!tg.target || ev.type === 'auxclick' || ev.ctrlKey || ev.metaKey || ev.shiftKey;
          var w = newTab ? window.open('', tg.target) : window, href = tg.href;
          var go = function () {
            if (!w) { window.open(href, tg.target, 'noopener'); return; }
            if (w !== window) w.opener = null;
            w.location.href = href;
          };
          pointTagger(box).then(go, function (err) {
            self.msg('WARN', 'The Scene Tagger could not be set to ' + box.name + ' (' + ((err && err.message) || err) + '): it opens on its own stash-box.');
            go();
          });
        };
        tg.addEventListener('click', openTagger);
        tg.addEventListener('auxclick', openTagger);
      }
      // Both pictures beside an image line, small, on a checkerboard so a transparent part shows: the eye
      // settles what an 8 x 8 fingerprint cannot.
      if (l.d && l.d.label === 'Image') {
        var pics = l.node.appendChild(el('div', 'sbs-pics'));
        var sides = [[l.d.hereUrl, 'This library\'s image'], [l.d.kind !== 'only' ? l.d.there : '', box.name + '\'s image']].filter(function (pic) { return pic[0]; });
        sides.forEach(function (pic) {
          var im = pics.appendChild(el('img', 'sbs-pic'));
          im.src = pic[0];
          im.alt = pic[1];
          im.loading = 'lazy';
        });
        // Large, side by side, in the hover box, each with its size; the fingerprint's numbers in words (the user, 2026-11-07:
        // "can you make the image diff larger in a hoverbox?"). Built when it opens.
        var dist = l.d.dist;
        diffTip(pics, function () {
          var wrap = el('div', 'sbs-bigpics');
          sides.forEach(function (pic) {
            var fig = wrap.appendChild(el('div', 'sbs-bigpic')), im = fig.appendChild(el('img'));
            im.src = pic[0];
            im.alt = pic[1];
            var cap = fig.appendChild(el('div', 'sbs-bigcap', pic[1]));
            var size = function () { if (im.naturalWidth) cap.textContent = pic[1] + ' - ' + im.naturalWidth + ' x ' + im.naturalHeight + ' px'; };
            if (im.complete) size(); else if (im.addEventListener) im.addEventListener('load', size);
          });
          return [{ node: wrap }].concat(dist != null ? [['\n' + fingerprintNote(dist), 'sbs-difflegend']] : []);
        });
      }
      if (l.twins) {
        l.textEl.appendChild(document.createTextNode('Link: this stash-id is also held by '));
        l.twins.forEach(function (o, i) {
          if (i) l.textEl.appendChild(document.createTextNode(', '));
          l.textEl.appendChild(document.createTextNode('"'));
          l.textEl.appendChild(entLink(t, o.e, o.e.name));
          l.textEl.appendChild(document.createTextNode('" [' + o.e.id + ']'));
        });
        // Folded, the table drawn the first time it opens: one per scene sharing a stash-id was most of the dialog where many do -
        // 66 MB of 19 at a hundredth of the memory report's library (the user, 2026-11-12: "SBS: A").
        if (t.scenes) {
          var fold = l.node.appendChild(el('details', 'sbs-twinfold')), tw = l.twins, cv = l.covers || [];
          var sum = fold.appendChild(el('summary', 'gttx-fold', 'Compare side by side'));
          sum.title = '# Open to compare this scene with ' + (tw.length === 1 ? 'the other scene' : 'the other ' + tw.length + ' scenes') +
            ' holding this stash-id, field by field\nTheir files, what each lacks, their covers.\n---\nClick again to fold it.';
          fold.addEventListener('toggle', function () {
            if (!fold.open || fold._drawn) return;
            fold._drawn = true;
            fold.appendChild(twinTable(t, e, tw, cv));
          });
        }
      }
      // The stash-box's name kept, and added as an alias: on a name that differs, and on a
      // performer's disambiguation either way.
      // The stash-box's name taken: the entity renamed, its old name kept as an alias - or a performer's disambiguation taken.
      if (row.target && l.d && l.d.label === 'Name' && (l.d.kind === 'different' || l.d.recordedName)) {
        action(l, 'usename', 'Take Name', '# Take **' + Q(box.name) + '**\'s name\nRename this ' + t.label.toLowerCase() + ' "' + Q(str(row.target.name)) + '", as **' + Q(box.name) +
          '** names it, keeping "' + Q(e.name) + '" as an alias' + (t.key === 'performers' ? '' : ' - unless another ' + t.label.toLowerCase() + ' has that already, which the log warns of') +
          '. A recorded official name of ' + Q(providerOf(box)) + '\'s it then matches is taken off in the same write.' +
          (t.key === 'tags' ? '\n!! A tag\'s own marks in its name go with it, and a plugin setting naming the tag by its old name may no longer find ' +
            'it - the log names any.' : '') + '\n---\nMentions of the old name elsewhere are handed to ᝯㄝₓ Entity Name Maintainer when it is installed.',
          { value: str(row.target.name), from: e.name });
      }
      // On its Reviewed line only where the stash-box has one: never clearing this library's.
      if (row.target && l.d && l.d.label === 'Disambiguation' && (l.d.recordedDisamb ? !!str(row.target.disambiguation) : l.d.kind !== 'only')) {
        action(l, 'usedisamb', 'Take Disambiguation', '# Take **' + Q(box.name) + '**\'s disambiguation\nSet this performer\'s disambiguation to "' + Q(str(row.target.disambiguation)) +
          '", as **' + Q(box.name) + '** has it - unless it was changed here since the scan. A recorded official name of ' + Q(providerOf(box)) + '\'s it then matches is ' +
          'taken off in the same write.', { value: str(row.target.disambiguation), from: str(e.disambiguation) });
      }
      // Where the stash-box has none: this library's taken off to match - its own choice, never a bulk tick's (the user, 2026-11-02).
      if (row.target && l.d && l.d.label === 'Disambiguation' && !str(row.target.disambiguation) && str(e.disambiguation) && (l.d.kind === 'only' || l.d.recordedDisamb) && !l.d.twin) {
        action(l, 'dropdisamb', 'Remove Disambiguation', '# Remove this performer\'s disambiguation, as **' + Q(box.name) + '** has none\nClear "' + Q(str(e.disambiguation)) +
          '" - unless it was changed here since the scan. A recorded official name of ' + Q(providerOf(box)) + '\'s it then matches is taken off in the same write; ' +
          'Undo puts both back.\n!! Stash refuses it when another performer has this name and no disambiguation: the log says so.\n---\n**Select All** never ticks it.',
          { value: '', from: str(e.disambiguation) });
      }
      if (row.target && l.d && ((l.d.label === 'Name' && l.d.kind === 'different') || (l.d.label === 'Disambiguation' && !l.d.recordedDisamb))) {
        var value = officialValue(t, row.target), theirs = str(row.target.name);
        if (l.d.recorded === undefined) {
          action(l, 'record', 'Keep Name', '# Keep this library\'s name, and mark **' + Q(box.name) + '**\'s as official\nKeep this ' + t.label.toLowerCase() + '\'s own name, and mark "' + Q(value) + '" as ' +
            Q(providerOf(box)) + '\'s official name for it, dated today, in its custom field `' + FIELD + '` - so this line is not listed again ' +
            'until **' + Q(box.name) + '** renames it - and add "' + Q(theirs) + '" as an alias' + (t.key === 'performers' ? '.' : ', unless another ' + t.label.toLowerCase() + ' has it already, ' +
            'which the log warns of.'));
          // On a tag, its name kept without recording anything: the stash-box's name only added as an alias.
          if (t.key === 'tags' && l.d.label === 'Name' && known.indexOf(theirs.toLowerCase()) === -1) {
            action(l, 'addalias', 'Take Name as Alias', '# Take **' + Q(box.name) + '**\'s name as an alias\nAdd "' + Q(theirs) + '" as an alias of this tag, its name kept and nothing ' +
              'recorded in `' + FIELD + '` - so this line is listed again next scan - unless another tag has it already, which the log warns of.');
          }
        } else {
          // Recorded before, and the stash-box has renamed its entry since.
          action(l, 'update', 'Update Official', '# Update the official name to **' + Q(box.name) + '**\'s new one\nReplace the recorded "' + Q(l.d.recorded) + '" with "' + Q(value) + '", ' + Q(providerOf(box)) +
            '\'s name now, in `' + FIELD + '`. No alias is touched.');
          if (l.d.label === 'Name' && known.indexOf(theirs.toLowerCase()) === -1) {
            action(l, 'addalias', 'Take Name as Alias', '# Take **' + Q(box.name) + '**\'s name as an alias\nAdd "' + Q(theirs) + '" as an alias of this ' + t.label.toLowerCase() +
              (t.key === 'performers' ? '.' : ' - unless another ' + t.label.toLowerCase() + ' has it already, which the log warns of.'));
          }
        }
      }
      // A field empty here that the stash-box fills: taken as the stash-box gives it (the mapped value);
      // a URL only it has: added to the list. A field with no input here (a studio's parent) stays listed.
      if (row.target && l.d && l.d.kind === 'missing' && l.d.field && l.d.field.input && l.d.label !== 'Alias') {
        if (l.d.field.list) {
          action(l, 'addurl', 'Add URL', '# Add "' + Q(l.d.there) + '" to this ' + t.label.toLowerCase() + '\'s URLs', { value: l.d.there, input: l.d.field.input });
        } else {
          var v = l.d.field === SCENE_STUDIO ? l.d.studioId : l.d.field.input === 'height_cm' ? Number(l.d.raw) : l.d.field.input === 'gender' ? String(l.d.raw) : l.d.there;
          if (!l.d.field.noTake && (l.d.field !== SCENE_STUDIO || l.d.studioId)) {
            action(l, 'takefield', 'Take ' + l.d.label, '# Set this ' + t.label.toLowerCase() + '\'s ' + l.d.label.toLowerCase() + ', empty here, to "' +
              Q(l.d.there) + '"\nAs **' + Q(box.name) + '** has it - unless it was set here since.', { value: v, input: l.d.field.input, fieldLabel: l.d.label, field: l.d.field });
          }
          // Left empty on purpose: a review marked "kept empty" leaves the line out while the stash-box keeps its value -
          // never ticked by Select All, Select Keep All or a Keep All (the user, 2026-11-02).
          var emptyTip = ' empty\nLeave it empty here: a review dated today in `' + REVIEWED + '`, marked "' + KEPT_EMPTY + '", leaves this line out while **' +
            Q(box.name) + '**\'s stays as it is now; set here later, the review is listed stale.\n---\n**Select All**, **Select Keep All** and the **Keep All** buttons never tick it.';
          if (l.d.label === 'Description') {
            action(l, 'keepdesc', 'Keep Description', '# Keep this ' + t.label.toLowerCase() + '\'s description' + emptyTip,
              { value: textPrint(l.d.there), sign: 'desc', reason: KEPT_EMPTY, empty: true });
          } else if (t.key === 'performers' || t.scenes) {
            action(l, 'keepfield', 'Keep ' + l.d.label, '# Keep this ' + t.label.toLowerCase() + '\'s ' + l.d.label.toLowerCase() + emptyTip,
              { value: fieldPin(l.d.field.input, pinThere(l.d)), sign: 'f:' + l.d.field.input, reason: KEPT_EMPTY, empty: true, fieldLabel: l.d.label, from: '', field: l.d.field });
          }
        }
      }
      // A scene's studio no studio here links to (the user, 2026-11-07: "offer to create missing studios (with parent)"): Create Studio,
      // as Create Tag never ticked, nor by Select All; Keep Studio its rival. The Scene Tagger's link stays beside it on a full scene.
      if (t.scenes && row.target && l.d && l.d.field === SCENE_STUDIO && !l.d.studioId && l.d.sid) {
        action(l, 'createstudio', 'Create Studio', '# Make the studio "' + Q(l.d.there) + '" from **' + Q(box.name) + '**\'s entry\nIts name, aliases, URLs and first image - ' +
          'linked to it, under its parent there: the studio here linked to that or of its name, otherwise one made the same way. Then set it as this scene\'s studio' +
          (l.d.kind === 'different' ? ', "' + Q(l.d.here) + '" here,' : '') + ' - unless that changed here since.\n\nOne linked to it or of its name here by then is ' +
          'taken instead, and every scene ticked here gets the same one.\n---\nNever ticked to start, nor by **Select All**.',
          { value: l.d.there, sid: l.d.sid, input: 'studio_id', fieldLabel: 'Studio', field: SCENE_STUDIO, from: l.d.kind === 'different' ? l.d.here : undefined, noBulk: true });
        if (l.d.kind === 'different' && l.d.hereSt) {
          keepOldBox(l, entry.recs[entry.recs.length - 1], 'Keep Old Studio', '# Ticked, **Create Studio** puts "' + Q(l.d.here) + '"' + idTag(l.d.hereSt.id) + ' in `' + ALT_STUDIOS +
            '`\nThis scene\'s alternate studios, in the same write.');
        }
      }
      // A studio's image the stash-box has: taken - never over an animated GIF unless Core's setting allows it.
      // A field set on both sides, otherwise: Take <Field> writes the stash-box's, unless it changed here since; Keep <Field>
      // keeps this library's with a review that holds while the stash-box keeps its value.
      if (row.target && l.d && l.d.kind === 'different' && l.d.field && l.d.field.input && !l.d.field.list && l.d.label !== 'Description') {
        var fin = l.d.field.input, fv = l.d.field === SCENE_STUDIO ? l.d.studioId : fin === 'height_cm' ? Number(l.d.raw) : fin === 'gender' ? String(l.d.raw) : l.d.there;
        // A duration is never taken: the file's own. A studio, only as the studio here linked to the box's.
        if (!l.d.field.noTake && (l.d.field !== SCENE_STUDIO || l.d.studioId)) {
          var oldTitle = t.scenes && fin === 'title';
          var tm = action(l, 'takefield', 'Take ' + l.d.label, '# Take **' + Q(box.name) + '**\'s ' + l.d.label.toLowerCase() + '\nSet this ' + t.label.toLowerCase() + '\'s ' +
            l.d.label.toLowerCase() + ', "' + Q(l.d.here) + '" here, to "' + Q(l.d.there) + '" - unless it changed here since.' +
            (oldTitle ? ' With **Keep Old Title** ticked, the title it had goes in `' + ALT_TITLES + '` in the same write.' : '') +
            (t.scenes && fin === 'studio_id' && l.d.hereSt ? ' With **Keep Old Studio** ticked, the studio it had goes in `' + ALT_STUDIOS + '` in the same write.' : ''),
            { value: fv, input: fin, fieldLabel: l.d.label, from: l.d.here, field: l.d.field, postfix: l.d.postfix || '' });
          // A scene's title taken: the old one kept as an alternate title, ticked to start (the user, 2026-11-08: "whenever a title is
          // change (ask user)" - the tick is the asking).
          if (oldTitle) {
            keepOldBox(l, tm, 'Keep Old Title', '# Ticked, **Take Title** puts "' + Q(l.d.here) + '"' + (l.d.postfix ? ' without "' + Q(l.d.postfix) + '"' : '') + ' in `' + ALT_TITLES +
              '`\nThis scene\'s alternate titles, in the same write.');
          }
          // A scene's studio taken: the old one kept as an alternate studio, ticked to start (the user, 2026-11-09: phase 2).
          if (t.scenes && fin === 'studio_id' && l.d.hereSt) {
            keepOldBox(l, tm, 'Keep Old Studio', '# Ticked, **Take Studio** puts "' + Q(l.d.here) + '"' + idTag(l.d.hereSt.id) + ' in `' + ALT_STUDIOS +
              '`\nThis scene\'s alternate studios, in the same write.');
          }
        }
        // The stash-box's studio kept as an alternate one, the scene's own left as it is: the studio here linked to it.
        if (t.scenes && fin === 'studio_id' && l.d.studioId && l.d.mine) {
          action(l, 'addaltstudio', 'Add Alternate Studio', '# Keep this scene\'s studio, "' + Q(l.d.here) + '"\nAnd put **' + Q(box.name) + '**\'s, here "' + Q(l.d.mine.name) + '" [' +
            l.d.studioId + '], in `' + ALT_STUDIOS + '`, its alternate studios.', { value: altStudioLine(l.d.mine.name, l.d.studioId), studioId: String(l.d.studioId), fieldLabel: 'Studio' });
        }
        // The stash-box's title kept as an alternate one, the scene's own kept as Keep Title keeps it: a review with the reason typed, in the
        // same write (the user, 2026-11-09: "it does a keep ... I think it should").
        if (t.scenes && fin === 'title' && l.d.boxTitle && !l.d.altHas && !l.d.altOff) {
          action(l, 'addalt', 'Add Alternate Title', '# Keep this scene\'s title, "' + Q(l.d.here) + '"\nAnd put **' + Q(box.name) + '**\'s, "' + Q(l.d.boxTitle) + '", in `' +
            ALT_TITLES + '`, its alternate titles - with a review dated today in `' + REVIEWED + '`, the reason typed below if any, that leaves this line out while **' +
            Q(box.name) + '**\'s stays "' + Q(l.d.there) + '", as **Keep Title** does.', { value: l.d.boxTitle, fieldLabel: 'Title', addPin: { sign: 'f:' + fin, value: fieldPin(fin, l.d.there) } });
        }
        // A details "Also Known As:" block, taken out with the title's write (the user, 2026-11-09: "Go ahead: ticked"): a box under the
        // title actions, ticked to start, usable while Take Title or Add Alternate Title is; red what leaves the details.
        // `entry.recs` is made by the scene's first action: a line with none yet - a Duration, which offers no Take - has none to read
        // (the user, 2026-11-09: "The comparison could not be made ... Cannot read properties of undefined (reading 'filter')").
        var akaRide = t.scenes && fin === 'title' ? (entry.recs || []).filter(function (m) { return m.line === l && (m.kind === 'addalt' || (m.kind === 'takefield' && m.input === 'title')); }) : [];
        var aka = akaRide.length ? C.akaOf(e.details) : null;
        if (aka && aka.found) {
          var ak = l.node.appendChild(el('label', 'sbs-slot sbs-keepold sbs-akaout'));
          ak.style.gridColumn = '1';
          ak.style.gridRow = String(++l.rows[0]);
          var akBox = ak.appendChild(el('input'));
          akBox.type = 'checkbox';
          akBox.checked = true;
          var akName = akaName();
          ak.appendChild(document.createTextNode(' Take Out "' + akName + ':" '));
          ak.appendChild(el('span', 'sbs-akadel', akName + ': ' + aka.titles.join(', ')));
          var akTip = '# Take the "' + akName + ':" block out of this scene\'s details\nTicked, **Take Title** or **Add Alternate Title** also takes it ' +
            'out, the text before and after it kept - and puts its ' + plural(aka.titles.length, 'title') + ' in `' + ALT_TITLES + '`, in the same write.\n\n((Red)) is what leaves the details.';
          ak.title = akTip;
          akaRide.forEach(function (m) { m.akaOut = akBox; });
          self.akaOuts.push({ box: akBox, slot: ak, recs: akaRide, tip: akTip, key: '' });
        }
        action(l, 'keepfield', 'Keep ' + l.d.label, '# Keep this library\'s ' + l.d.label.toLowerCase() + '\nKeep "' + Q(l.d.here) + '": a review dated today in `' +
          REVIEWED + '` leaves this line out while **' + Q(box.name) + '**\'s ' + (l.d.medOnly ? 'Fingerprint Median stays under ' + DRIFT_OK + '% off ' + clock(l.d.median) +
            ' and its entry states no Duration field.' : 'stays "' + Q(l.d.there) + '".'),
          { value: fieldPin(fin, pinThere(l.d)), sign: 'f:' + fin, fieldLabel: l.d.label, from: l.d.here, field: l.d.field });
        // A date that may be a placeholder (the user, 2026-11-06): Keep Year Only where this library's may be one, Take Year Only where
        // the box's may be and the years differ - the date set to that year alone, with a review while the box's date still differs.
        // Never ticked by Select All: a date changed on a guess.
        if (l.d.placeholder) {
          var yearOnly = function (y, label, whose) {
            var pin = y === l.d.there ? null : { sign: 'f:' + fin, value: fieldPin(fin, l.d.there) };
            action(l, 'yearfield', label, '# Set this ' + t.label.toLowerCase() + '\'s ' + l.d.label.toLowerCase() + ', "' + Q(l.d.here) + '" here, to ' + y + ' alone, ' + whose +
              ' year' + (pin ? '\nA review dated today in `' + REVIEWED + '` leaves this line out while **' + Q(box.name) + '**\'s stays "' + Q(l.d.there) + '" - unless it changed here since.'
              : ' - unless it changed here since') + '\n---\n**Select All** never ticks it.', { value: y, input: fin, fieldLabel: l.d.label, from: l.d.here, field: l.d.field, addPin: pin, noBulk: true });
          };
          if (l.d.placeholder !== 'there') yearOnly(l.d.here.slice(0, 4), 'Keep Year Only', 'its own');
          if (l.d.placeholder !== 'here' && l.d.here.slice(0, 4) !== l.d.there.slice(0, 4)) yearOnly(l.d.there.slice(0, 4), 'Take Year Only', '**' + Q(box.name) + '**\'s');
        }
        // Why a value is kept, or a year alone set: optional, written with the review (the user, 2026-11-06: "one Keep <Field> with a
        // Reason"), prefilled where the box's date may be a placeholder.
        var reasonBox = self.reasonBox(l, entry, ['keepfield', 'yearfield', 'addalt'], 'fields', '# Why this ' + l.d.label.toLowerCase() + ' stays as it is here\n' +
          'Written with the review **Keep ' + l.d.label + '**' + (l.d.placeholder ? ' or a **Year Only**' : '') + (t.scenes && fin === 'title' ? ' or **Add Alternate Title**' : '') +
          ' writes, and shown on its Reviewed line.');
        if ((l.d.placeholder === 'there' || l.d.placeholder === 'both') && !reasonBox.value) reasonBox.value = 'Placeholder date on ' + box.name;
      }
      if (row.target && l.d && l.d.label === 'Image' && (l.d.kind === 'missing' || (l.d.kind === 'different' && (!l.d.gif || self.gifRelease)))) {
        action(l, 'takeimage', 'Take Image', '# Take **' + Q(box.name) + '**\'s image\n' + (l.d.kind === 'missing' ? 'Set this studio\'s image, empty here, to ' : 'Replace this ' + t.label.toLowerCase() + '\'s ' + (t.scenes ? 'cover' : 'image') + ' with ') +
          '**' + Q(box.name) + '**\'s, ' + Q(l.d.there) + ' - Stash fetches it.' + (l.d.gif ? '\n\nThe image here is ' + l.d.gif + ': ᝯㄝₓ Core lets this through while this dialog ' +
          'holds its **Allow Changing an Animated GIF Image, Once**.' : '') + '\n---\nThe old image is kept in Undo History when its **Record Pictures** is on.', { value: l.d.there });
      }
      // A URL on both sides written two ways: theirs put in its place - or, theirs here already, the other form taken off.
      if (row.target && l.d && l.d.label === 'URL form') {
        action(l, 'takeurl', 'Take Their URL', (l.d.dup ? '# Take "' + Q(l.d.here) + '" off this ' + t.label.toLowerCase() + '\'s URLs\n"' + Q(l.d.there) +
          '", as **' + Q(box.name) + '** writes it, is there too.' : '# Replace "' + Q(l.d.here) + '" with "' + Q(l.d.there) + '"\nAs **' + Q(box.name) + '** writes it, in its ' +
          'place in this ' + t.label.toLowerCase() + '\'s URLs.'), { value: l.d.there, from: l.d.here, input: 'urls' });
      }
      // A performer's or scene's field only here, the stash-box having none: kept with a review and its reason or source (the user,
      // 2026-11-11: step 2, "Go ahead"; a scene's, 2026-11-17) - held while the value stays here and the stash-box has none.
      if (row.target && (t.key === 'performers' || t.scenes) && l.d && l.d.kind === 'only' && l.d.field && l.d.field.input && !l.d.field.list) {
        var oin = l.d.field.input, olow = l.d.label.toLowerCase(), oone = t.label.toLowerCase();
        action(l, 'keepfield', 'Keep ' + l.d.label, '# Keep this ' + oone + '\'s ' + olow + ', "' + Q(l.d.here) + '", though **' + Q(box.name) + '** has none\nA review dated today in `' +
          REVIEWED + '`, with the reason typed below if any, leaves this line out while it stays as it is here and **' + Q(box.name) + '** has none.',
          { value: fieldPin(oin, l.d.here), sign: 'f+:' + oin, fieldLabel: l.d.label, from: l.d.here, field: l.d.field, only: true });
        // A scene's details the stash-box has none of may go instead (the user, 2026-11-29: "When Descritpion is empty on stashdb and not
        // locally, also offer a non-ticked button to Erase local (currently only offer Keep option)"): never ticked to start, nor by
        // Select All - it empties a text written here.
        if (t.scenes && oin === 'details') {
          action(l, 'erasefield', 'Erase ' + l.d.label, '# Empty this ' + oone + '\'s ' + olow + ', as **' + Q(box.name) + '** has none\nTake "' + Q(l.d.here) +
            '" off this ' + oone + ' - unless it has changed here since the scan. Ticking it unticks **Keep ' + l.d.label + '**.\n---\nThe text is kept in Undo History. Never ticked to start, nor by **Select All**.',
            { value: '', from: l.d.here, input: oin, fieldLabel: l.d.label, field: l.d.field, noBulk: true });
        }
        self.reasonBox(l, entry, ['keepfield'], 'fields', '# Why this ' + oone + '\'s ' + olow + ' stays though **' + C.tipEsc(box.name) + '** has none, or where it comes from\n' +
          'Written with the review **Keep ' + l.d.label + '** writes, and shown on its Reviewed line.');
      }
      // A scene's alternate title: kept with a review and its reason or source, or taken off its list - never ticked to start, nor by
      // Select All.
      if (t.scenes && row.target && l.d && l.d.label === 'Alternate Title' && l.d.kind === 'only') {
        action(l, 'droptitle', 'Remove Alternate Title', '# Take "' + Q(l.d.here) + '" off this scene\'s alternate titles, `' + ALT_TITLES + '`\nUnless it is gone ' +
          'from them by then.\n---\nNever ticked to start, nor by **Select All**.', { value: l.d.here, noBulk: true });
        action(l, 'keeptitle', 'Keep Alternate Title', '# Keep "' + Q(l.d.here) + '" as an alternate title of this scene\nA review dated today in `' + REVIEWED +
          '`, with the reason or source typed below if any, leaves this line out while it stays among them.', { value: l.d.here, sign: 'title+' });
        self.reasonBox(l, entry, ['keeptitle'], 'aliases', '# Why "' + C.tipEsc(l.d.here) + '" is an alternate title of this scene, or where it comes from\nWritten with ' +
          'the review **Keep Alternate Title** writes, and shown on its Reviewed line.');
      }
      // A URL only here: kept as checked (a review in the field), or erased. One only there: dismissed.
      if (row.target && l.d && l.d.label === 'URL' && l.d.kind === 'only') {
        action(l, 'validate', 'Validate URL', '# Keep "' + Q(l.d.here) + '" as checked\nA review in `' + REVIEWED + '` leaves it out of the list ' +
          'while it stays only here.', { value: l.d.here, sign: '+', host: hostOf(l.d.here) });
        action(l, 'erase', 'Erase URL', '# Take "' + Q(l.d.here) + '" off this ' + t.label.toLowerCase() + '\'s URLs', { value: l.d.here, input: 'urls', host: hostOf(l.d.here) });
      }
      if (row.target && l.d && l.d.label === 'URL' && l.d.kind === 'missing') {
        action(l, 'dismiss', 'Dismiss URL', '# Keep "' + Q(l.d.there) + '" as not wanted here\nA review in `' + REVIEWED + '` leaves it out of ' +
          'the list while **' + Q(box.name) + '** alone has it.', { value: l.d.there, sign: '-' });
      }
      if (l.d && l.d.kind === 'review' && l.d.official !== undefined) {
        action(l, 'unofficial', 'Drop Stale Name', '# Take **' + Q(box.name) + '**\'s entry, "' + Q(l.d.official) + '", off `' + FIELD + '`\n' +
          Q(l.d.why.charAt(0).toUpperCase() + l.d.why.slice(1)) + '.',
          { value: l.d.official });
      } else if (l.d && l.d.kind === 'review') {
        // Ticked to start (the user, 2026-11-12: "[Drop Stale Review] should be pre-ticked" - the 2026-11-11 rule, never ticked since a
        // review may hold a reason or source, reverted for this one): its reason goes with it on Apply, Undo History holding it.
        var uw = l.d.why || 'it no longer matches a line';
        var unpin = action(l, 'unpin', 'Drop Stale Review', '# Take this review off `' + REVIEWED + '`\n' + Q(uw.charAt(0).toUpperCase() + uw.slice(1)) + '.' +
          reasonFate(l.d.pin) + (l.d.gone ? '\n\n((-never ticked to start)): ' +
          'the tag is still on this scene, so the next scan lists it as only here again, to decide afresh.' : '\n\n((+ticked to start))'),
          { value: l.d.pin.url, sign: l.d.pin.sign, notePin: l.d.pin.note ? l.d.pin : null });
        if (unpin && unpin.box && !l.d.gone) setTick(unpin, true);
      }
      // A stale official name is never ticked to start (the user, 2026-11-11: "revert that old rule entirely"); a stale review is, above.
      // A review still holding its line, shown with Reviewed ticked: dropped, the line is listed again on the next scan.
      // A review held, the stash-box's value there to take: Take <Field>, Take Description or Take Image, the review taken off in
      // the same write (the user, 2026-10-23: "Should offer a [Take Birthdate]").
      var ho = row.target && l.d && l.d.kind === 'pinned' && l.d.pin && l.d.orig;
      var hp = ho && { sign: l.d.pin.sign, value: l.d.pin.url }, hwhen = ho && l.d.pin.date ? ', made ' + l.d.pin.date + ',' : '';
      if (ho && l.d.pin.sign.slice(0, 2) === 'f:' && ho.field && ho.field.input && !ho.field.noTake && (ho.field !== SCENE_STUDIO || ho.studioId)) {
        var hin = ho.field.input;
        action(l, 'takefield', 'Take ' + ho.label, '# Take **' + Q(box.name) + '**\'s ' + ho.label.toLowerCase() + '\nSet this ' + t.label.toLowerCase() + '\'s ' +
          ho.label.toLowerCase() + ', ' + (ho.here === undefined ? 'empty' : '"' + Q(ho.here) + '"') + ' here, to "' + Q(ho.there) + '" - unless it changed here since - and take its review' + hwhen + ' off `' +
          REVIEWED + '` in the same write.',
          { value: ho.field === SCENE_STUDIO ? ho.studioId : hin === 'height_cm' ? Number(ho.raw) : hin === 'gender' ? String(ho.raw) : ho.there, input: hin, fieldLabel: ho.label,
            from: ho.here, field: ho.field, dropPin: hp });
      }
      if (ho && l.d.pin.sign === 'desc') {
        action(l, 'takedesc', 'Take Description', '# Take **' + Q(box.name) + '**\'s description\nReplace this ' + t.label.toLowerCase() + '\'s description with **' + Q(box.name) +
          '**\'s - unless it has changed here since the scan - and take its review' + hwhen + ' off `' + REVIEWED + '` in the same write.\n---\nThe old text is kept in Undo History.',
          { value: ho.there, from: ho.here, input: 'description', fieldLabel: 'Description', dropPin: hp });
      }
      if (ho && l.d.pin.sign === 'img' && (!ho.gif || self.gifRelease)) {
        action(l, 'takeimage', 'Take Image', '# Take **' + Q(box.name) + '**\'s image\nReplace this ' + t.label.toLowerCase() + '\'s ' + (t.scenes ? 'cover' : 'image') + ' with **' + Q(box.name) + '**\'s, ' + Q(ho.there) +
          ' - Stash fetches it - and take its review' + hwhen + ' off `' + REVIEWED + '` in the same write.' + (ho.gif ? '\n\nThe image here is ' + ho.gif +
          ': ᝯㄝₓ Core lets this through while this dialog holds its **Allow Changing an Animated GIF Image, Once**.' : '') +
          '\n---\nThe old image is kept in Undo History when its **Record Pictures** is on.', { value: ho.there, dropPin: hp });
      }
      if (l.d && l.d.kind === 'pinned' && l.d.pin) {
        action(l, 'dropreview', 'Drop Review', '# Take this review, made ' + (l.d.pin.date || 'on a day not recorded') + ', off `' + REVIEWED +
          '`\nThe line it holds is listed again on the next scan, to decide afresh.' + reasonFate(l.d.pin), { value: l.d.pin.url, sign: l.d.pin.sign,
          notePin: l.d.pin.note ? l.d.pin : null });
        // Dated today already, there is nothing to update - but a review that takes a reason, whose reason may be changed.
        var rk = l.d.pin.reason === KEPT_EMPTY ? '' : reasonKind(l.d.pin.sign);   // kept empty: its reason slot is the mark (H3)
        if (l.d.pin.date !== today() || rk) {
          action(l, 'updatereview', 'Update Review', (l.d.pin.date !== today() ? '# Date this review today\nYou have looked again and it still stands. Its date in `' +
            REVIEWED + '`, now ' + (l.d.pin.date || 'none') + (rk ? ', and its reason as the box below says, are what change' : ', is all that changes')
            : '# Write this review\'s reason as the box below says\nAs it is dated today already') + ' - nothing is checked, and the line stays left out as before.',
            { value: l.d.pin.url, sign: l.d.pin.sign, notePin: l.d.pin.note ? l.d.pin : null });
          // Its reason, prefilled, to change with it (the user, 2026-11-09: "A ReasonBox should be prepopulated with the current one").
          if (rk) {
            var urBox = self.reasonBox(l, entry, ['updatereview'], rk, '# Why this review stands\n**Update Review** writes it as typed here, emptied taking the ' +
              'reason off, and dates the review today. Shown on its Reviewed line.');
            urBox.value = urBox._sbsWas = l.d.pin.reason || '';
          }
        }
      }
      // A recorded name looked at again: its entry dated today, the value as it is (the user, 2026-11-02: "In bulk too").
      if (l.d && (l.d.recordedName || l.d.recordedDisamb) && l.d.recordedOn !== today()) {
        action(l, 'updatereview', 'Update Review', '# Date this recorded name today\nYou have looked again and it still stands. Its date in ' + Q(providerOf(box)) +
          '\'s entry in `' + FIELD + '`, now ' + (l.d.recordedOn || 'none') + ', is all that changes - the name, and any other stash-box\'s entry, stay as they are.' +
          (t.key === 'performers' ? '\n---\nIts Name and Disambiguation lines share the entry: written once.' : ''),
          { value: officialOf((e.custom_fields || {})[FIELD])[providerOf(box)], official: true });
      }
      // A tag's description unlike the stash-box's: kept, dated, until the box's text changes - or taken.
      if (row.target && l.d && l.d.label === 'Description' && l.d.kind === 'different') {
        action(l, 'keepdesc', 'Keep Description', '# Keep this library\'s description\nKeep this ' + t.label.toLowerCase() + '\'s own description: a review dated today in `' +
          REVIEWED + '` leaves this line out while **' + Q(box.name) + '**\'s text stays as it is now - a change there lists it again.',
          { value: textPrint(l.d.there), sign: 'desc' });
        action(l, 'takedesc', 'Take Description', '# Take **' + Q(box.name) + '**\'s description\nReplace this ' + t.label.toLowerCase() + '\'s description with **' + Q(box.name) +
          '**\'s - unless it has changed here since the scan.\n---\nThe old text is kept in Undo History.',
          { value: l.d.there, from: l.d.here, input: 'description', fieldLabel: 'Description' });
      }
      // A studio picture unlike the stash-box's, kept as it is: a review dated today, until the box's picture changes.
      if (row.target && l.d && l.d.label === 'Image' && l.d.kind === 'different') {
        action(l, 'keepimage', 'Keep Image', '# Keep this library\'s image\nKeep this ' + t.label.toLowerCase() + '\'s own ' + (t.scenes ? 'cover' : 'image') + ', unlike **' + Q(box.name) + '**\'s: a review dated today in `' + REVIEWED +
          '` leaves this line out while **' + Q(box.name) + '** keeps this picture - a new one there lists it again.', { value: l.d.there, sign: 'img' });
        // Why the picture is kept: optional, written with the review (the user, 2026-11-07: "Add a reason box for keep image").
        self.reasonBox(l, entry, ['keepimage'], 'images', '# Why this ' + (t.scenes ? 'cover' : 'image') + ' stays as it is here\nWritten with the review **Keep Image** ' +
          'writes, and shown on its Reviewed line.');
      }
      // An alias the stash-box has and this entity lacks: added, unless another of its type has it, marked or not.
      if (row.target && l.d && l.d.kind === 'missing' && l.d.label === 'Alias') {
        // A performer's alias another performer holds is added all the same, as Stash allows (`namedElsewhere`); a tag's another tag
        // holds, with or without " !", never is, so it gets Dismiss Alias alone (the user, 2026-10-24).
        if (!l.d.heldBy) action(l, 'addmissing', 'Add Alias', '# Add "' + Q(l.d.there) + '" as an alias of this ' + t.label.toLowerCase() + (t.key === 'performers' ? '\nUnless it has it already.' :
          '\nUnless another ' + t.label.toLowerCase() + ' has it already, with or without " !", which the log says.'), { alias: l.d.there });
        action(l, 'dismissalias', 'Dismiss Alias', '# Keep "' + Q(l.d.there) + '" off this ' + t.label.toLowerCase() + '\nA review dated today in `' +
          REVIEWED + '` leaves this line out while only **' + Q(box.name) + '** has it.', { value: l.d.there, sign: 'a-' });
        if (l.d.heldBy) entry.recs.forEach(function (m) { if (m.line === l && m.kind === 'dismissalias') setTick(m, true); });
      }
      // A tag's alias the stash-box does not have is a personal one: marked " !" - or, marked already
      // while the same alias or name without the mark is on the tag too, the marked one is a spare.
      // Several aliases pasted as one: split, each part added where free - on a tag, one the stash-box
      // does not have marked " !", as any alias only this library gives.
      if (l.d && l.d.split) {
        action(l, 'keepalias', 'Keep Alias', '# Keep "' + Q(l.d.here) + '" as it is, one alias with its commas\nA review dated today in `' + REVIEWED +
          '` leaves this line out while **' + Q(box.name) + '** does not have it.', { value: l.d.here, sign: 'a+' });
      }
      if (row.target && l.d && l.d.split) {
        var adds = l.d.split.parts.map(function (p) {
          return t.key === 'tags' && !MARKED.test(p) && l.d.split.onBox.indexOf(p) === -1 ? p + ' !' : p;
        });
        action(l, 'split', 'Split Alias', '# Replace the alias "' + Q(l.d.here) + '" with ' + adds.map(function (p) { return '"' + Q(p) + '"'; }).join(', ') +
          '\nEach one unless this ' + t.label.toLowerCase() + ' has it already' + (t.key === 'performers' ? '.' : ', or another ' + t.label.toLowerCase() + ' has it, with or ' +
          'without " !", which the log says.'), { alias: l.d.here, parts: adds });
      }
      // A linked name or alias marked " !": the mark taken off - Unmark Alias, ticked to start; Remove Alias, ticked, where the plain form
      // is on the tag already; Reject Alias, offered, where another tag holds it and Stash would refuse the rename.
      if (t.key === 'tags' && l.d && l.d.markedOf) {
        var plainV = l.d.markedOf.v, onTag = known.indexOf(plainV.toLowerCase()) !== -1;
        var holder = !onTag && (heldBy[looseKey(plainV)] || []).filter(function (h) { return String(h.e.id) !== String(e.id); })[0];
        if (onTag) {
          action(l, 'drop', 'Remove Alias', '# Take the alias "' + Q(l.d.here) + '" off\n"' + Q(plainV) + '", **' + Q(box.name) + '**\'s ' + l.d.markedOf.what +
            ', is on this tag already, as its name or an alias.', { alias: l.d.here, base: plainV, marked: true });
        } else if (holder) {
          action(l, 'rejectalias', 'Reject Alias', '# Take the alias "' + Q(l.d.here) + '" off this tag\nTag ' + Q(tagQuoted(holder.e.name, holder.e.id)) + idTag(holder.e.id) + ' has "' +
            Q(holder.v) + '", so it cannot be renamed "' + Q(plainV) + '".', { alias: l.d.here, marked: true });
        } else {
          action(l, 'unmark', 'Unmark Alias', '# Rename the alias "' + Q(l.d.here) + '" to "' + Q(plainV) + '"\nIt is **' + Q(box.name) + '**\'s ' + l.d.markedOf.what +
            ', not an alias only this library gives - unless another tag has "' + Q(plainV) + '" by then, which the log says.', { alias: l.d.here, to: plainV });
        }
        if (!holder) entry.recs.forEach(function (m) { if (m.line === l && (m.kind === 'unmark' || m.kind === 'drop')) setTick(m, true); });
      }
      if (t.key === 'tags' && l.d && l.d.kind === 'only' && l.d.label === 'Alias' && !l.d.split) {
        var A = l.d.here, marked = MARKED.test(A), base = A.replace(MARKED, '');
        if (!marked && known.indexOf((A + ' !').toLowerCase()) === -1) {
          action(l, 'rejectalias', 'Reject Alias', '# Take the alias "' + Q(A) + '" off this tag\n**' + Q(box.name) + '** does not have it.', { alias: A });
          action(l, 'mark', 'Append " !"', '# Rename the alias "' + Q(A) + '" to "' + Q(A) + ' !"\nThe mark of an alias only this library ' +
            'gives - unless another tag has that, which the log says.', { alias: A, to: A + ' !' });
        } else if (marked && known.indexOf(base.toLowerCase()) !== -1) {
          action(l, 'drop', 'Remove Alias', '# Take the alias "' + Q(A) + '" off\n"' + Q(base) + '" is on this tag already, as its name or an alias.',
            { alias: A, base: base, marked: true });
          // Linked, the spare may be kept with a review - ticked to start; a personal tag's, with no stash-id, is removed.
          if (row.target) {
            action(l, 'keepalias', 'Keep Alias', '# Keep "' + Q(A) + '" beside "' + Q(base) + '"\nA review dated today in `' + REVIEWED + '` leaves this line out while **' +
              Q(box.name) + '** does not have it.', { value: A, sign: 'a+' });
          }
          entry.recs.forEach(function (m) { if (m.line === l && m.kind === (row.target ? 'keepalias' : 'drop')) setTick(m, true); });
        } else if (marked && l.d.heldBy) {
          var other = Q(tagQuoted(l.d.heldBy.e.name, l.d.heldBy.e.id)) + idTag(l.d.heldBy.e.id);
          action(l, 'rejectalias', 'Reject Alias', '# Take the alias "' + Q(A) + '" off this tag\nTag ' + other + ' has "' + Q(l.d.heldBy.v) + '" unmarked.',
            { alias: A, marked: true });
          action(l, 'keepalias', 'Keep Alias', '# Keep "' + Q(A) + '" here beside tag ' + other + '\'s "' + Q(l.d.heldBy.v) + '"\nA review dated today in `' + REVIEWED +
            '` leaves this line out while **' + Q(box.name) + '** does not have it.', { value: A, sign: 'a+' });
          entry.recs.forEach(function (m) { if (m.line === l && m.kind === 'keepalias') setTick(m, true); });
        }
      }
      // An alias written in other capitals there: Take Alias writes it so, Keep Alias keeps this library's with a review.
      if (l.d && l.d.caseOnly) {
        action(l, 'takealias', 'Take Alias', '# Take **' + Q(box.name) + '**\'s capitals\nWrite the alias "' + Q(l.d.here) + '" as "' + Q(l.d.there) + '".',
          { alias: l.d.here, to: l.d.there });
        action(l, 'keepalias', 'Keep Alias', '# Keep this library\'s capitals, "' + Q(l.d.here) + '"\nA review dated today in `' + REVIEWED +
          '` leaves this line out while **' + Q(box.name) + '** writes it "' + Q(l.d.there) + '".', { value: l.d.there, sign: 'a~' });
      }
      // The stash-box's name one of its aliases already: Keep Name ticked to start, as it was recorded without asking before.
      if (l.d && l.d.aliasHeld && l.d.here.toLowerCase() !== l.d.there.toLowerCase()) {
        (entry.recs || []).forEach(function (m) { if (m.line === l && m.kind === 'record') setTick(m, true); });
      }
      // Spacing the only difference on a name: Take Name ticked to start where the stash-box's is the tidy form (the user,
      // 2026-10-23: "Ticked for names").
      if (l.d && l.d.kind === 'different' && l.d.label === 'Name' && l.d.here !== l.d.there && spaceKey(l.d.here) === spaceKey(l.d.there) &&
        l.d.there === spaceKey(l.d.there)) {
        (entry.recs || []).forEach(function (m) { if (m.line === l && m.kind === 'usename') setTick(m, true); });
      }
      // Capitals the only difference, on a name or an alias: the side with more of them ticked to start.
      if (l.d && l.d.kind === 'different' && (l.d.label === 'Name' || l.d.caseOnly) && l.d.here !== l.d.there &&
        l.d.here.toLowerCase() === l.d.there.toLowerCase() && capitals(l.d.here) !== capitals(l.d.there)) {
        var theirsWins = capitals(l.d.there) > capitals(l.d.here);
        (entry.recs || []).filter(function (m) { return m.line === l; }).forEach(function (m) {   // the entity's own: never the whole list
          if (theirsWins ? m.kind === 'usename' || m.kind === 'takealias' : m.kind === 'record' || m.kind === 'keepalias') setTick(m, true);
        });
      }
      // A date only more precise on one side: the fuller ticked to start - Take <Field> the stash-box's, Keep <Field> this library's.
      // Never a scene's: a different scene field starts unticked.
      if (l.d && l.d.precise && !l.d.placeholder && !t.scenes) {
        (entry.recs || []).forEach(function (m) { if (m.line === l && m.kind === (l.d.precise.side === 'there' ? 'takefield' : 'keepfield')) setTick(m, true); });
      }
      if (l.d && sameYear(l.d)) (entry.recs || []).forEach(function (m) { if (m.line === l && m.kind === 'takefield') setTick(m, true); });
      // A performer's or studio's alias only here: Reject Alias takes it off; Keep Alias keeps it with a dated review. A tag's
      // gets Reject Alias beside Append " !" above, which keeps it the tag's way.
      // A scene's tags and performers (the user, 2026-11-04, 2026-11-05): Add or Dismiss what the entry names and the scene lacks -
      // Add ticked where a tag or performer here matches, never a namespace tag (one Normalize Parent Tags would prune off again is no line);
      // Create Tag where no tag here matches, never ticked, nor by Select All. Remove or Keep one linked to the box that the entry
      // lacks - neither ticked, Remove not by Select All either. Each review takes a reason or source (answer 5's "tags only" of 2026-11-04
      // widened by Dismiss Performer's, 2026-11-07, and Keep Performer's, 2026-11-11: "1. yes"). The record, ticked.
      if (t.scenes && row.target && l.d && (l.d.label === 'Tag' || l.d.label === 'Performer') && (l.d.kind === 'missing' || l.d.kind === 'only')) {
        var isTag = l.d.label === 'Tag', what = isTag ? 'tag' : 'performer', W = isTag ? 'Tag' : 'Performer', sg = isTag ? 'tag' : 'perf';
        var withReason = ', with the reason typed below if any,';
        if (l.d.kind === 'missing') {
          if (l.d.local) {
            action(l, 'add' + sg, 'Add ' + W, '# Add **' + Q(box.name) + '**\'s ' + what + ' to this scene\nGive it the ' + what + ' "' + Q(l.d.local.name) + '"' + idTag(l.d.local.id) +
              (l.d.by === 'name' ? ', named "' + Q(l.d.there) + '" here by its name or an alias' : ', linked to **' + Q(box.name) + '**\'s') + ' - unless it has it by then.' +
              (l.d.namespace ? '\n---\nA namespace tag here: never ticked to start, nor by **Select All**.' : ''),
              { refId: String(l.d.local.id), value: l.d.local.name, noBulk: !!l.d.namespace });
          } else if (isTag) {
            action(l, 'createtag', 'Create Tag', '# Make the tag "' + Q(l.d.there) + '", linked to **' + Q(box.name) + '**\'s\nAt the top of the tag tree with no parent, ' +
              'and add it to this scene - a tag of that name made by then is taken instead, and every scene ticked here gets the same one.\n---\n' +
              'Never ticked to start, nor by **Select All**.', { value: l.d.there, sid: l.d.sid, noBulk: true });
          } else if (l.d.sid) {
            if (l.d.same) {
              action(l, 'linkperf', 'Link Performer', '# Link the performer "' + Q(l.d.same.name) + '"' + idTag(l.d.same.id) + ' of this scene to **' + Q(box.name) + '**\'s "' + Q(l.d.there) + '"\n' +
                'Add **' + Q(box.name) + '**\'s stash-id to the performer here of the same name, already on this scene and linked to ' +
                ((l.d.same.stash_ids || []).length ? 'another stash-box' : 'no stash-box') + '. Nothing else of the performer changes, and the scene is not written.\n\n' +
                'Left alone where the performer is linked to **' + Q(box.name) + '** by then, or another performer here is linked to this entry.\n---\n' +
                'The same name is not proof of the same person: look at the entry first. Never ticked to start, nor by **Select All**.',
                { value: l.d.there, sid: l.d.sid, refId: String(l.d.same.id), noBulk: true });
            }
            // The user, 2026-11-07: "offer to create missing ... performers and add them to scene".
            action(l, 'createperf', 'Create Performer', '# Make the performer "' + Q(l.d.there) + '" from **' + Q(box.name) + '**\'s entry\nName, disambiguation, aliases, ' +
              'the fields Stash\'s Tagger takes, URLs and first image - linked to it, and add the performer to this scene.\n\nOne linked to it here by then is ' +
              'taken instead, and every scene ticked here gets the same one; one of the same name and disambiguation here, Stash refuses.\n---\nNever ticked to ' +
              'start, nor by **Select All**.', { value: l.d.there, sid: l.d.sid, noBulk: true });
          }
          action(l, 'dismiss' + sg, 'Dismiss ' + W, '# Keep "' + Q(l.d.there) + '" off this scene\nA review dated today in `' + REVIEWED + '`' + withReason +
            ' leaves this line out while **' + Q(box.name) + '**\'s entry names it.', { value: l.d.there, sign: sg + '-', refId: l.d.local ? String(l.d.local.id) : '' });
          if (l.d.local && !l.d.namespace) entry.recs.forEach(function (m) { if (m.line === l && m.kind === 'add' + sg) setTick(m, true); });
        } else {
          // Named by another box's recorded entry: no Remove, as that box has it on this scene (the user, 2026-11-09).
          if (!l.d.otherBox) {
            action(l, 'remove' + sg, 'Remove ' + W, '# Take the ' + what + ' "' + Q(l.d.here) + '" off this scene\n' + (l.d.unlinked ? '**' + Q(box.name) + '**\'s entry for this scene does not name ' +
              'it, and it is linked to ' + (l.d.unlinked === 'other' ? 'another stash-box' : 'no stash-box') : 'It is linked to **' + Q(box.name) + '**, whose entry for this scene does not name it') +
              '.\n---\nNever ticked to start, nor by **Select All**.', { refId: l.d.refId, value: l.d.here, noBulk: true });
          }
          var inherited = (l.d.inherit || []).length ? inheritReason(l.d.inherit) : '', owned = isTag && !inherited ? l.d.owned || '' : '';
          // Laid out (ᝯㄝₓ Core's `# `; the user, 2026-11-13: "make better use of the user attention"): what it writes, then why it is ticked.
          action(l, 'keep' + sg, 'Keep ' + W, '# Keep ' + W + ' "' + Q(l.d.here) + '" on this scene\n' +
            'Keep it as only here: a review dated today in `' + REVIEWED + '`' + withReason + ' leaves this line out while **' + Q(box.name) +
            '**\'s entry does not name it.' + (inherited ? '\n\n((+ticked to start)) the reason filled in: it came by a path ' + PTP_NAME +
            ' has on - ' + Q(inherited.slice(INHERIT_HEAD.length)) + '.' : owned ? '\n\n((+ticked to start)) the reason filled in: a ᝯㄝₓ plugin works by it - ' +
            Q(owned.slice(OWNED_HEAD.length)) + '.' : '') + (l.d.renew ? '\n!! Writes over: the review made ' + (l.d.renew.pin.date || 'on a day not recorded') +
            ', whose reason names ' + Q(l.d.renew.gone.join(', ')) + ', no longer a source of it on this scene.' : ''), { value: l.d.here, sign: sg + '+', refId: l.d.refId, renew: !!l.d.renew });
        }
        var rb = self.reasonBox(l, entry, ['dismiss' + sg, 'keep' + sg], isTag ? 'tags' : 'performers', '# Why this ' + what + ' stays ' +
          (l.d.kind === 'missing' ? 'off this scene' : 'on this scene, or where it comes from') + '\nKept with the review **' + (l.d.kind === 'missing' ? 'Dismiss ' : 'Keep ') + W +
          '** writes, and shown on its Reviewed line.');
        // The assist (`inheritOf`, `ownedOf`): Keep Tag ticked, the reason saying where the tag came from or which plugin works by it.
        if (l.d.kind === 'only' && (inherited || owned)) {
          entry.recs.forEach(function (m) { if (m.line === l && m.kind === 'keep' + sg) setTick(m, true); });
          if (!rb.value) rb.value = inherited || owned;
        }
      }
      if (t.scenes && row.target && l.d && l.d.record) {
        action(l, 'recordtags', 'Record Official Entry', '# Record **' + Q(box.name) + '**\'s entry for this scene\nIts title, date, code, director, details, studio, URLs, ' +
          plural(l.d.record.tags.length, 'tag') + ', ' + plural(l.d.record.performers.length, 'performer') + ', its duration and its cover\'s fingerprint - in `' + OFFICIAL_ENTRY + '`, dated today, ' +
          'another stash-box\'s entry kept.\n\nThe next scan names what the stash-box changed since; the rings on the scene\'s page and the duration in Scene Variants\' ' +
          '**Variants** tab are read from it.\n---\nIts lines in the older `' + OFFICIAL_TAGS + '` and `' + OFFICIAL_PERFS + '` are taken off.', { record: l.d.record });
        entry.recs.forEach(function (m) { if (m.line === l && m.kind === 'recordtags') setTick(m, true); });
      } else if (row.target && l.d && l.d.record) {
        var one = t.label.toLowerCase();
        action(l, 'recordtags', 'Record Official Entry', '# Record **' + Q(box.name) + '**\'s entry for this ' + one + '\nIts ' +
          t.fields.map(function (f) { return f.label === 'URL' ? 'URLs' : f.label === 'Alias' ? 'aliases' : f.label.toLowerCase(); }).join(', ') +
          (t.images ? ' and its image\'s fingerprint' : '') + ' - in `' + OFFICIAL_ENTRY + '`, dated today, another stash-box\'s entry kept.\n\nThe next scan ' +
          'names what the stash-box changed since; the rings in the ' + one + '\'s Edit tab are read from it.', { record: l.d.record });
        entry.recs.forEach(function (m) { if (m.line === l && m.kind === 'recordtags') setTick(m, true); });
      }
      // A scene's field (the user, 2026-11-05: "Missing here ... pre-tick Take", "If Different Here: do not pre-tick anything"): one
      // missing here ticked - Take <Field>, Add URL; a different one or one only here, nothing. A possible placeholder date, nothing.
      if (t.scenes && row.target && l.d && l.d.field && l.d.kind === 'missing' && !l.d.placeholder && (l.d.label === 'URL' || !l.d.field.list)) {
        var want = l.d.label === 'URL' ? 'addurl' : 'takefield';
        entry.recs.forEach(function (m) { if (m.line === l && m.kind === want) setTick(m, true); });
      }
      if (t.key !== 'tags' && l.d && l.d.kind === 'only' && l.d.label === 'Alias' && !l.d.split) {
        action(l, 'rejectalias', 'Reject Alias', '# Take the alias "' + Q(l.d.here) + '" off this ' + t.label.toLowerCase() + '\n**' + Q(box.name) + '** does not have it.',
          { alias: l.d.here });
        action(l, 'keepalias', 'Keep Alias', '# Keep "' + Q(l.d.here) + '" as an alias only this library gives\nA review dated today in `' + REVIEWED +
          '` leaves this line out while **' + Q(box.name) + '** does not have it.', { value: l.d.here, sign: 'a+' });
      }
      // A URL's and an alias's review take a reason or source too (the user, 2026-11-11: "1. yes", "4. yes"): one box for the line's
      // Validate URL, Dismiss URL, Keep Alias or Dismiss Alias.
      var rv = (entry.recs || []).filter(function (m) { return m.line === l && REVIEW_BOXED[m.kind]; })[0];
      if (rv) {
        var rq = '"' + C.tipEsc(l.d.here || l.d.there) + '"';
        self.reasonBox(l, entry, Object.keys(REVIEW_BOXED), rv.kind === 'validate' || rv.kind === 'dismiss' ? 'urls' : 'aliases',
          (/^dismiss/.test(rv.kind) ? '# Why ' + rq + ' is not wanted here' : '# Why ' + rq + ' stays as it is here, or where it comes from') + '\nWritten with the review **' +
          rv.label + '** writes, and shown on its Reviewed line.');
      }
      idMarks(l.textEl);
    };
    lines.forEach(function (l, i) {
      l.at = i;
      if (l.agePin) self.paintAge(l);   // its words alone: the Age row counts every line
      var f = self.lineFlags(l, null);
      drawLine(l, !(f.kindOn && f.fieldOn && f.ageOn));
    });
    // A line drawn off the page put in it, before the next line in it.
    entry.place = function (l) {
      var next = null;
      for (var k = l.at + 1; k < lines.length && !next; k++) if (!lines[k].lazy) next = lines[k].node;
      node.insertBefore(l.node, next);
      l.lazy = false;
    };
    // Each record's rivals named once the line's every action is there.
    (entry.recs || []).forEach(function (m) {
      var names = rivalsOf(m).map(function (o) { return o.label; }).filter(function (x, i, all) { return all.indexOf(x) === i; });
      if (names.length) m.box.title += ' Ticking it unticks **' + names.join('** and **') + '**.';
    });
    // Hidden from the first frame as the filters will hide it once the list is in (the user, 2026-11-07: "do not display anything
    // that ends up being filtered at the end. It's confusing"): `applyFilter` then settles the counts and the headings.
    var anyOn = false;
    lines.forEach(function (l) { if (l.lazy) return; var on = self.lineFlags(l, null).on; setDisplay(l.node, on); anyOn = anyOn || on; });
    setDisplay(node, anyOn && !this.off[t.key]);
    entry.chunk = this.chunkFor();
    entry.chunk.appendChild(node);
    entry.chunk.style.containIntrinsicSize = 'auto ' + 64 * entry.chunk.childNodes.length + 'px';
    if (anyOn && !this.off[t.key]) setDisplay(entry.chunk, true);
    this.entries.push(entry);
  };
  // The entries a hundred to a block the browser skips while off the screen, each entry skipping inside it as before: one block per
  // hundred for it to watch and lay out after a tick, not one per entry - a tick's next frame 145 to 49 ms at 12,000 entries,
  // 200,000 lines (the user, 2026-11-13: "Sure. Do it."). A block whose every entry is hidden is hidden too (`applyFilter`), so
  // it keeps no stale height while off the screen.
  var CHUNK = 100;
  Run.prototype.chunkFor = function () {
    var c = this.listEl.lastChild;
    if (c && c._sbsChunk && c.childNodes.length < CHUNK) return c;
    c = this.listEl.appendChild(el('div', 'sbs-chunk'));
    c._sbsChunk = true;
    setDisplay(c, false);
    return c;
  };

  // The stash-box picker, only when Stash has more than one: a change reads again.
  Run.prototype.drawBoxPick = function () {
    var self = this;
    if (this.pickRow && this.pickRow.parentNode) this.pickRow.parentNode.removeChild(this.pickRow);
    this.pick = null;
    this.pickRow = null;
    if (this.boxes.length < 2) return;
    var pick = C.dropdown('sbs-box-pick');
    pick.title = '# The stash-box to compare with\nEach link is compared with the stash-box it points to.';
    this.boxes.forEach(function (b, i) {
      var o = el('option', null, b.name);
      o.value = String(i);
      if (b.endpoint === self.box.endpoint) o.selected = true;
      pick.appendChild(o);
    });
    pick.addEventListener('change', function () {
      if (self.state === 'reading') return;
      self.box = self.boxes[Number(pick.value)] || self.box;
      self.scan();
    });
    this.pick = pick;
    var row = el('div', 'sbs-boxrow');
    row.appendChild(el('span', 'sbs-filter-label', 'Stash-box:'));
    row.appendChild(pick);
    this.pickRow = row;
    this.headEl.insertBefore(row, this.readEl);
  };

  // Read and compare: a box per type (the user, 2026-11-11: "Four tasks: the Compare row instead"), kept by Remember Choices, taking
  // effect at the next scan - Rescan glowing while the ticks differ from what the listing read. A type not ticked is not read from the
  // stash-box, compared or listed; scenes still read the performers, tags and studios here they name, a performer narrowly (`narrow`).
  Run.prototype.drawRead = function () {
    var self = this, row = this.readEl;
    while (row.firstChild) row.removeChild(row.firstChild);
    if (this.focus) { setDisplay(row, false); return; }
    row.appendChild(el('span', 'sbs-filter-label', 'Read and compare:'));
    var count = TYPES.filter(function (t) { return !self.readOff[t.key]; }).length;
    TYPES.forEach(function (t) {
      var lab = row.appendChild(el('label', 'sbs-filter-type sbs-readtype'));
      var box = lab.appendChild(el('input'));
      box.type = 'checkbox';
      box.checked = !self.readOff[t.key];
      box.disabled = box.checked && count === 1;
      lab.title = box.disabled ? '# The one type read\nTurn another on before turning this off.' : '# Read the ' + t.plural.toLowerCase() + ' linked to the ' +
        'stash-box and compare them, from the next **Rescan**\n((-off)) their entries are not read from the stash-box and their lines are not listed' +
        (t.scenes ? '.' : ' - a scene\'s lines still name them, read here for it.') + '\n---\n**Remember Choices** keeps this.';
      lab.appendChild(el('span', null, t.plural));
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(lab, box);
      box.addEventListener('change', function () {
        if (box.checked) delete self.readOff[t.key]; else self.readOff[t.key] = true;
        if (storedFilters()) saveFilters(self);
        self.drawRead();
        var now = self.readNow, same = !now || TYPES.every(function (x) { return !now[x.key] === !!self.readOff[x.key]; });
        if (same) C.clearStale(self.rescanBtn);
        else C.markStale(self.rescanBtn, '# The types to read and compare changed after this listing was read\nPress this to read them.');
      });
    });
  };

  // Each box's numbers, n/t (the user, 2026-10-31): t all there are, n what it lists with the other groups' ticks as they stand.
  var COUNT_TIP = '\n---\nThe numbers: what it lists with the other filters as they stand, of all there are.';
  // Show: a switch per type and per kind. A kind switched off hides its lines, and an entity
  // left with nothing shown is hidden. Only here starts off: a sync never touches it.
  // A filter box's number, drawn already holding what it last read: Core flashes a text that changes, so one filled in after it is
  // drawn rang on every draw, with the same numbers.
  // Its numbers in smaller type than its name, the first in the highlight while it is not 0, and again in large type at the head of
  // its tooltip, `data-gttx-lead` (the user, 2026-11-11: "make the numbers (count/total) in the filters smaller font ... give the
  // <count> a highlight color when not 0. And repeat the count/total in the hoverbox in larger font").
  Run.prototype.countNode = function (group, key, text, total) {
    var was = this.countNum[group + ' ' + key], s = el('span', null, text + ' ');
    var nums = s.appendChild(el('span', 'sbs-count', '('));
    s._sbsN = nums.appendChild(el('span', 'sbs-count-n'));
    nums.appendChild(document.createTextNode('/' + total + ')'));
    countShow(s, was == null ? total : was, total);
    return s;
  };
  function countShow(s, n, total) {
    setText(s._sbsN, String(n));
    s._sbsN.className = 'sbs-count-n' + (n ? ' sbs-count-on' : '');
    if (s.parentNode && s.parentNode.setAttribute) s.parentNode.setAttribute('data-gttx-lead', n + ' of ' + total);
  }
  Run.prototype.drawFilter = function () {
    var self = this, bar = this.filterEl;
    while (bar.firstChild) bar.removeChild(bar.firstChild);
    this.counts = { types: {}, kinds: {}, acts: {}, fields: {}, ages: {} };
    var types = TYPES.filter(function (t) { return self.entries.some(function (x) { return x.t === t; }); });
    this.show(bar, types.length > 0);
    if (!types.length) return;
    bar.appendChild(el('span', 'sbs-filter-label', 'Show:'));
    function toggle(key, text, total, group, tip) {
      var box = el('input');
      box.type = 'checkbox';
      box.checked = !self.off[key];
      box.addEventListener('change', function () {
        if (box.checked) delete self.off[key]; else self.off[key] = true;
        self.applyFilter();
      });
      var label = el('label', 'sbs-filter-type sbs-filter-' + key);
      label.title = tip + COUNT_TIP;
      label.appendChild(box);
      self.counts[group][key] = { node: label.appendChild(self.countNode(group, key, text, total)), text: text, total: total };
      label.setAttribute('data-gttx-lead', (self.countNum[group + ' ' + key] == null ? total : self.countNum[group + ' ' + key]) + ' of ' + total);
      bar.appendChild(label);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(label, box);
      return label;
    }
    types.forEach(function (t) {
      var n = self.entries.filter(function (x) { return x.t === t; }).length;
      toggle(t.key, t.plural, n, 'types', '# ' + t.plural + '\nTurn off to hide the ' + t.label.toLowerCase() + 's listed.');
    });
    // The reasons a space after the types (the user, 2026-10-18).
    var first = true;
    KINDS.forEach(function (k) {
      var n = 0;
      self.entries.forEach(function (x) { x.lines.forEach(function (l) { if (l.kind === k.key) n++; }); });
      if (!n) return;
      var label = toggle(k.key, k.label, n, 'kinds', k.tip + ' Turn off to hide them.');
      if (first) label.className += ' sbs-filter-gap';
      first = false;
    });
    this.drawActions();
    this.applyFilter();
  };

  // Actions: a box per action the list offers, in the footer's group order, every one ticked to start - and "(no action)" for
  // a line offering none. A line is shown while one of its actions is ticked: All Off, then one box, lists that action
  // alone (the user, 2026-10-23: "filter by Action ... Start All Filters Ticked, add [Filter All] [Unfilter All] buttons").
  Run.prototype.drawActions = function () {
    var self = this, bar = this.actEl, n = {}, fields = {}, nf = this.fieldN = {};
    while (bar.firstChild) bar.removeChild(bar.firstChild);
    this.counts.acts = {};
    this.entries.forEach(function (x) {
      x.lines.forEach(function (l) {
        (l.acts && l.acts.length ? l.acts : ['none']).forEach(function (k) { n[k] = (n[k] || 0) + 1; });
        nf[fieldOf(l)] = (nf[fieldOf(l)] || 0) + 1;
      });
    });
    this.drawFields();
    this.drawAges();
    this.records.forEach(function (m) { if (m.fieldLabel && (m.kind === 'takefield' || m.kind === 'keepfield' || m.kind === 'yearfield')) (fields[m.kind] = fields[m.kind] || {})[m.fieldLabel] = true; });
    var grouped = [].concat.apply([], ACTION_GROUPS.map(function (g) { return g[1]; }));
    var order = grouped.concat(ACTIONS.map(function (a) { return a.k; }).filter(function (k) { return grouped.indexOf(k) === -1; }), ['none'])
      .filter(function (k) { return n[k]; });
    this.show(bar, order.length > 0);
    if (!order.length) return;
    bar.appendChild(el('span', 'sbs-filter-label', 'Actions:'));
    var boxes = [];
    order.forEach(function (k) {
      var name = k === 'none' ? '(no action)' : (ACTIONS.filter(function (a) { return a.k === k; })[0] || { label: k }).label;
      var box = el('input');
      box.type = 'checkbox';
      box.checked = !self.actOff[k];
      box.addEventListener('change', function () {
        if (box.checked) delete self.actOff[k]; else self.actOff[k] = true;
        self.applyFilter();
      });
      boxes.push(box);
      var label = el('label', 'sbs-filter-type sbs-act-' + k);
      label.title = '# ' + name + '\n' + (k === 'none' ? 'The lines offering no action - a link note, a line only listed' : 'The lines offering **' + name + '**' +
        (fields[k] ? ' - ' + Object.keys(fields[k]).join(', ') : '')) + '. Turn off to hide them; a line stays while another of its actions is on.' + COUNT_TIP;
      label.appendChild(box);
      self.counts.acts[k] = { node: label.appendChild(self.countNode('acts', k, name, n[k])), text: name, total: n[k] };
      bar.appendChild(label);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(label, box);
    });
    // By Field: the Fields row under the strip (`drawFields`), where a line is on a field (the user, 2026-10-26).
    if (BY_FIELD.some(function (f) { return nf[f]; })) {
      var by = bar.appendChild(el('label', 'sbs-filter-type gttx-opt sbs-byfield sbs-filter-gap'));
      by.title = '# Add a Fields row\nA button per field the lines are on - Birthdate, Height, Description... - narrowing every action on it, ' +
        '**Drop Review** and **Drop Stale Review** too, and `(no field)` for the other lines.\n\nUntick to list every field again; the **Fields** choices are kept.';
      var byBox = by.appendChild(el('input'));
      byBox.type = 'checkbox';
      byBox.checked = this.byField;
      byBox.addEventListener('change', function () { self.byField = byBox.checked; self.drawFields(); self.applyFilter(); });
      by.appendChild(el('span', null, 'By Field'));
    }
    // Ticked Only: the lines with a change ticked, taken when the filter is drawn - a line unticked then stays, to tick
    // again (the user, 2026-10-24: 53 ticked of over 4,000 lines, to check before applying).
    var only = bar.appendChild(el('label', 'sbs-filter-type gttx-opt sbs-tickedonly sbs-filter-gap'));
    only.title = '# List only the lines with a change ticked\nWhat **Apply** would do - to check them first.\n!! Taken as you tick it: a line ' +
      'you untick then stays listed, to tick again, until a filter changes.\n---\n**Apply** does only what is ticked and listed, as ever.';
    var onlyBox = only.appendChild(el('input'));
    onlyBox.type = 'checkbox';
    onlyBox.checked = this.tickedOnly;
    onlyBox.addEventListener('change', function () { self.tickedOnly = onlyBox.checked; self.applyFilter(); });
    this.tickedOnlyText = only.appendChild(el('span', null, 'Ticked Only'));
    var btns = bar.appendChild(el('span', 'sbs-filter-btns sbs-filter-gap'));
    var all = btns.appendChild(button('All Off', 'sbs-actbtn'));
    all.title = '# Turn off every action\nNothing is listed until you turn on the ones to see.';
    all.addEventListener('click', function () { order.forEach(function (k) { self.actOff[k] = true; }); boxes.forEach(function (b) { b.checked = false; }); self.applyFilter(); });
    var none = btns.insertBefore(button('All On', 'sbs-actbtn'), all);
    none.title = '# Turn on every action again, every field under **By Field**, every age and both reasons, and untick **Ticked Only**\nEvery line **Show** allows is listed.';
    none.addEventListener('click', function () {
      self.actOff = {};
      self.fieldOff = {};
      self.ageOff = {};
      self.reasonOff = {};
      self.drawFields();
      self.drawAges();
      self.tickedOnly = onlyBox.checked = false;
      boxes.forEach(function (b) { b.checked = true; });
      self.applyFilter();
    });
    var keep = btns.appendChild(el('label', 'sbs-filter-type gttx-opt sbs-keepfilters sbs-filter-gap'));
    keep.title = '# Keep the choices for the next time this dialog opens, in this browser\n- **Show**, **Actions**, **Fields**, **Age** and **Reason**\n' +
      '- the types read and compared\n- whether the description is folded\nEach change kept as you make it.\n\n' +
      'Untick to open on the defaults again:\n- every type read\n- the description shown\n- **Only here** and **Reviewed** hidden\n- every action listed\n' +
      '---\n**Ticked Only** is never kept.';
    var keepBox = this.keepBox = keep.appendChild(el('input'));
    keepBox.type = 'checkbox';
    keepBox.checked = !!storedFilters();
    keepBox.addEventListener('change', function () { if (keepBox.checked) saveFilters(self); else clearFilters(); });
    if (this.focus) setDisplay(keep, false);
    keep.appendChild(el('span', null, 'Remember Choices'));
    var rk = btns.appendChild(el('label', 'sbs-reasonskept sbs-filter-gap'));
    rk.appendChild(el('span', null, 'Reasons kept'));
    var rn = this.reasonsKeptEl = rk.appendChild(el('input', 'sbs-reasonskept-input text-input'));
    rn.type = 'number';
    rn.min = '0';
    rn.max = String(REASONS_MAX);
    rn.value = String(reasonsKept());
    rk.title = rn.title = '# How many reasons each Reason box offers\nThe last used first - one written here, or on a review the compare read, ' +
      'by its date - in this browser (at most `' + REASONS_MAX + '`).\n!! Zero: offers none - and also throws away the ones kept here, which is how ' +
      'the list is cleared.';
    // On `change` alone: an `input` per keystroke would cut the kept lists to 1 on the way to typing 15.
    rn.addEventListener('change', function () {
      setReasonsKept(rn.value);
      rn.value = String(reasonsKept());
    });
  };

  // Fields, under By Field: a box per field the lines are on, in the order Stash shows them, and (no field) for every other line - a
  // name, an alias, a URL. A line is listed while its field is ticked too: every action on it, Drop Review and Drop Stale Review with
  // them (the user, 2026-10-26: "by field type ... applicable to all actions on fields, including Drop Reviews").
  Run.prototype.drawFields = function () {
    var self = this, bar = this.fieldEl, n = this.fieldN || {};
    while (bar.firstChild) bar.removeChild(bar.firstChild);
    this.counts.fields = {};
    this.fieldsOn = this.byField && BY_FIELD.some(function (f) { return n[f]; });
    this.show(bar, this.fieldsOn);
    if (!this.fieldsOn) return;
    bar.appendChild(el('span', 'sbs-filter-label', 'Fields:'));
    var order = BY_FIELD.concat(['none']).filter(function (f) { return n[f]; });
    var boxes = order.map(function (f) {
      var label = bar.appendChild(el('label', 'sbs-filter-type sbs-field-' + f.toLowerCase().replace(/ /g, '-')));
      label.title = '# ' + (f === 'none' ? '(no field)' : f) + '\n' + (f === 'none' ? 'The lines on no field here - a name, an alias, a URL, a studio\'s parent, a link note' : 'The ' + f.toLowerCase() +
        ' lines, whatever they offer - **Take**, **Keep**, **Reviewed**, **Drop Review**, **Drop Stale Review**') + '. Turn off to hide them.' + COUNT_TIP;
      var box = label.appendChild(el('input'));
      box.type = 'checkbox';
      box.checked = !self.fieldOff[f];
      box.addEventListener('change', function () {
        if (box.checked) delete self.fieldOff[f]; else self.fieldOff[f] = true;
        self.applyFilter();
      });
      self.counts.fields[f] = { node: label.appendChild(self.countNode('fields', f, f === 'none' ? '(no field)' : f, n[f])), text: f === 'none' ? '(no field)' : f, total: n[f] };
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(label, box);
      return box;
    });
    var btns = bar.appendChild(el('span', 'sbs-filter-btns sbs-filter-gap'));
    var hide = btns.appendChild(button('All Off', 'sbs-actbtn'));
    hide.title = '# Turn off every field\nNothing is listed until you turn on the ones to see.';
    hide.addEventListener('click', function () { order.forEach(function (f) { self.fieldOff[f] = true; }); boxes.forEach(function (b) { b.checked = false; }); self.applyFilter(); });
    var show = btns.insertBefore(button('All On', 'sbs-actbtn'), hide);
    show.title = '# Turn on every field again\nThe **Actions** strip alone decides what is listed.';
    show.addEventListener('click', function () { self.fieldOff = {}; boxes.forEach(function (b) { b.checked = true; }); self.applyFilter(); });
  };

  // Age, under the strips while Reviewed is ticked: a box per age the Reviewed lines have, in order, each in that age's color.
  Run.prototype.ageHides = function (l) { return !!(this.agesOn && l.age && this.ageOff[l.age]); };
  // Reason, on the Age row (the user, 2026-11-14: "Step 5: go ahead", a With/Without-reason filter row): a Reviewed line's review with
  // its reason or source written - in ᝯㄝₓ Annotator's notes field, where this plugin keeps it - or without one; a mark is none.
  function lineReason(l) { var p = l.d && l.d.pin; return p && p.reason && !isMark(p.reason) ? 'with' : 'without'; }
  Run.prototype.reasonHides = function (l) { return !!(this.agesOn && l.age && this.reasonOff[lineReason(l)]); };
  Run.prototype.ageCount = function () {
    var n = this.ageN = {};
    this.entries.forEach(function (x) { x.lines.forEach(function (l) { if (l.age) n[l.age] = (n[l.age] || 0) + 1; }); });
  };
  Run.prototype.drawAges = function () {
    var self = this, bar = this.ageEl;
    this.ageCount();
    var n = this.ageN, limits = this.ageLimits;
    while (bar.firstChild) bar.removeChild(bar.firstChild);
    this.counts.ages = {};
    var order = AGE_LEVELS.filter(function (A) { return n[A.key]; });
    if (!order.length) return;
    bar.appendChild(el('span', 'sbs-filter-label', 'Age:'));
    var boxes = order.map(function (A) {
      var at = AGE_LEVELS.indexOf(A), label = bar.appendChild(el('label', 'sbs-filter-type sbs-age-' + at));
      label.title = '# ' + A.label + '\nThe reviews ' + ageRange(at, limits) + (at < 4 ? ', by the limits in this plugin\'s settings' : '') + '. Turn off to hide them.' + COUNT_TIP;
      var box = label.appendChild(el('input'));
      box.type = 'checkbox';
      box.checked = !self.ageOff[A.key];
      box.addEventListener('change', function () {
        if (box.checked) delete self.ageOff[A.key]; else self.ageOff[A.key] = true;
        self.applyFilter();
      });
      self.counts.ages[A.key] = { node: label.appendChild(self.countNode('ages', A.key, A.label, n[A.key])), text: A.label, total: n[A.key] };
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(label, box);
      return box;
    });
    var btns = bar.appendChild(el('span', 'sbs-filter-btns sbs-filter-gap'));
    var hide = btns.appendChild(button('All Off', 'sbs-actbtn'));
    hide.title = '# Turn off every age\nNo Reviewed line is listed until you turn on the ones to see.';
    hide.addEventListener('click', function () { order.forEach(function (A) { self.ageOff[A.key] = true; }); boxes.forEach(function (b) { b.checked = false; }); self.applyFilter(); });
    var show = btns.insertBefore(button('All On', 'sbs-actbtn'), hide);
    show.title = 'Turn on every age again.';
    show.addEventListener('click', function () { self.ageOff = {}; boxes.forEach(function (b) { b.checked = true; }); self.applyFilter(); });
    var rn = { with: 0, without: 0 };
    this.entries.forEach(function (x) { x.lines.forEach(function (l) { if (l.age) rn[lineReason(l)]++; }); });
    this.counts.reasons = {};
    bar.appendChild(el('span', 'sbs-filter-label sbs-filter-gap', 'Reason:'));
    [['with', 'With One', 'The reviews whose reason or source is written - an annotation in `' + NOTES + '`, under the value it is about.'],
      ['without', 'Without One', 'The reviews and recorded names with no reason or source written; a mark such as "kept empty" counts as none.']].forEach(function (R) {
      if (!rn[R[0]]) return;
      var label = bar.appendChild(el('label', 'sbs-filter-type'));
      label.title = '# ' + (R[0] === 'with' ? 'With a reason' : 'Without a reason') + '\n' + R[2] + ' Turn off to hide them.' + COUNT_TIP;
      var box = label.appendChild(el('input'));
      box.type = 'checkbox';
      box.checked = !self.reasonOff[R[0]];
      box.addEventListener('change', function () {
        if (box.checked) delete self.reasonOff[R[0]]; else self.reasonOff[R[0]] = true;
        self.applyFilter();
      });
      self.counts.reasons[R[0]] = { node: label.appendChild(self.countNode('reasons', R[0], R[1], rn[R[0]])), text: 'Reason ' + R[1], total: rn[R[0]] };
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(label, box);
    });
  };
  // Takes a line's age and paints its words; `say(on)` is those words, `on` the " on <date>" they hold.
  Run.prototype.paintAge = function (l) {
    var p = l.agePin, at = ageLevel(p.date, this.ageLimits), w = ageWords(p);
    l.age = AGE_LEVELS[at].key;
    // The date's part is there with no date too, empty: it is what Update Review fills.
    agePart(l, w.whole, [[w.verdict, w.cls], [w.when, 'sbs-age-' + at]].concat(w.rest ? [[w.rest, null]] : []));
  };
  Run.prototype.ageTip = function (l) {
    var at = ageLevel(l.agePin.date, this.ageLimits), d = ageDays(l.agePin.date);
    return at === 4 ? 'No date, so how old this is is not known.' : '# ' + (d === 0 ? 'Made today' : 'Made ' + plural(d, 'day') + ' ago') + ': ' + AGE_LEVELS[at].label + ', ' +
      ageRange(at, this.ageLimits) + '\n---\nThe limits are in this plugin\'s settings.';
  };
  // An Update Review written: its line as a Rescan would draw it.
  Run.prototype.ageTouched = function (l) {
    var p = l.agePin, was = ageWords(p).whole;
    p.date = today();
    var now = ageWords(p), at = ageLevel(p.date, this.ageLimits);
    l.text = l.text.replace(was, now.whole);
    l.age = AGE_LEVELS[at].key;
    if (l.ageEl) {
      l.ageEl.className = 'sbs-age-' + at;
      l.ageEl.textContent = now.when;
      l.ageEl.title = this.ageTip(l);
      C.updated(l.ageEl);
    }
  };

  // The lines with a change ticked, each stamped (`l._tick === stamp`): one pass, however long the list; `n` counts them.
  // Each box read (`m._on`, what `sync` goes by after it) - or, `known`, taken as `setTick` and `onTick` left it - and the lines done
  // counted (`done`).
  Run.prototype.tickStamp = function (known) {
    var stamp = { n: 0, done: 0 };
    this.records.forEach(function (m) {
      if (!known) m._on = !!(m.box && m.box.checked);
      if (m.done) stamp.done++;
      else if (m._on && m.line._tick !== stamp) { m.line._tick = stamp; stamp.n++; }
    });
    return stamp;
  };

  // A line the Show and Actions strips let through: its kind on, and one of its actions ticked - or none offered, with
  // (no action) ticked - and, under By Field, its field ticked.
  Run.prototype.allowed = function (l) {
    var self = this;
    return !this.off[l.kind] && (l.acts && l.acts.length ? l.acts.some(function (k) { return !self.actOff[k]; }) : !this.actOff.none) &&
      !(this.fieldsOn && this.fieldOff[fieldOf(l)]) && !this.ageHides(l) && !this.reasonHides(l);
  };

  // Lines drawn off the page (`addEntry`) put in it now, each in its place in its entry. A few at once; many in slices, the
  // progress said, then `applyFilter` again - returns true then.
  var LAZY_AT_ONCE = 1500;
  Run.prototype.drawLazy = function (want) {
    var self = this;
    if (!want.length) return false;
    var drawOne = function (w) {
      if (!w[1].lazy) return;
      setDisplay(w[1].node, false);   // `applyFilter` shows it
      w[0].place(w[1]);
    };
    var finish = function () { self.fitColumns(); };   // a label first in the page now may be the widest
    if (want.length <= (this.lazyAtOnce || LAZY_AT_ONCE)) { want.forEach(drawOne); finish(); return false; }
    if (this.lazyDrawing) { this.lazyAgain = true; return true; }
    this.lazyDrawing = true;
    // Core's update flash kept off the list and its progress meanwhile: every line put in, and the progress said each slice,
    // was a change it read and flashed, each flash laying the page out again - 2.2 s of a 9.6 s late draw (measured 2026-11-07).
    var quiet = function (on) { [self.listEl, self.progressEl].forEach(function (n) { toggleQuiet(n, on); }); };
    quiet(true);
    var at = 0, kept = this.progressEl.textContent;
    (function slice() {
      if (!self.alive) return;
      var until = Date.now() + (self.lazySliceMs != null ? self.lazySliceMs : 40);
      do drawOne(want[at++]); while (at < want.length && Date.now() < until);   // one at least, whatever the clock
      if (at < want.length) {
        self.progressEl.textContent = 'Putting in the lines now shown: ' + at + ' of ' + want.length + '…';
        nextSlice(slice);
        return;
      }
      finish();
      self.progressEl.textContent = kept;
      self.lazyDrawing = false;
      self.lazyAgain = false;
      self.applyFilter();
      setTimeout(function () { quiet(false); }, 0);   // after the observer has read this last change
    })();
    return true;
  };
  function toggleQuiet(node, on) {
    var c = ' ' + (node.className || '') + ' ', has = c.indexOf(' gttx-noflash ') !== -1;
    if (on && !has) node.className = (node.className ? node.className + ' ' : '') + 'gttx-noflash';
    if (!on && has) node.className = c.replace(' gttx-noflash ', ' ').trim();
  }
  // Every line off the page some filter now shows, with its entry: [[entry, line], ...].
  Run.prototype.lazyShown = function () {
    var self = this, out = [];
    this.entries.forEach(function (x) {
      if (self.off[x.t.key]) return;
      x.lines.forEach(function (l) {
        if (!l.lazy) return;
        var f = self.lineFlags(l, null);
        if (f.kindOn && f.fieldOn && f.ageOn) out.push([x, l]);
      });
    });
    return out;
  };
  // What Show, Actions, Fields, Age and Ticked only say of one line.
  Run.prototype.lineFlags = function (l, stamp) {
    var self = this, acts = l.acts && l.acts.length ? l.acts : ['none'], field = fieldOf(l);
    var f = { acts: acts, field: field, ticked: !stamp || l._tick === stamp, kindOn: !this.off[l.kind], actOn: acts.some(function (k) { return !self.actOff[k]; }),
      fieldOn: !(this.fieldsOn && this.fieldOff[field]), ageOn: !this.ageHides(l), reasonOn: !this.reasonHides(l) };
    f.on = f.kindOn && f.actOn && f.fieldOn && f.ageOn && f.reasonOn && f.ticked;
    return f;
  };
  Run.prototype.applyFilter = function () {
    if (this.lazyDrawing) { this.lazyAgain = true; return; }
    if (this.drawLazy(this.lazyShown())) return;
    var self = this, stamp = this.tickedOnly ? this.tickStamp() : null;
    if (this.keepBox && this.keepBox.checked) saveFilters(this);
    this.agesOn = !this.off.pinned && AGE_LEVELS.some(function (A) { return self.ageN[A.key]; });
    this.show(this.ageEl, this.agesOn);
    var shown = {}, N = { types: {}, kinds: {}, acts: {}, fields: {}, ages: {}, reasons: {} }, pass = {}, blocks = [];
    var plus = function (o, k) { o[k] = (o[k] || 0) + 1; };
    this.entries.forEach(function (x) {
      var any = false, typeOn = !self.off[x.t.key];
      x.lines.forEach(function (l) {
        var f = self.lineFlags(l, stamp), acts = f.acts, field = f.field, ticked = f.ticked, kindOn = f.kindOn, actOn = f.actOn, fieldOn = f.fieldOn,
          ageOn = f.ageOn && f.reasonOn, ageOnly = f.ageOn, reasonOnly = f.reasonOn;
        var on = f.on && !l.lazy;
        if (l.node) setDisplay(l.node, on);
        any = any || on;
        // Each group's numbers leave its own ticks out, so a box says what ticking it lists, and its own tick moves only the others'.
        if (typeOn && ticked) {
          if (actOn && fieldOn && ageOn) plus(N.kinds, l.kind);
          if (kindOn && fieldOn && ageOn) acts.forEach(function (k) { plus(N.acts, k); });
          if (kindOn && actOn && ageOn) plus(N.fields, field);
          if (kindOn && actOn && fieldOn && reasonOnly && l.age) plus(N.ages, l.age);
          if (kindOn && actOn && fieldOn && ageOnly && l.age) plus(N.reasons, lineReason(l));
        }
      });
      if (any) plus(N.types, x.t.key);
      var on2 = any && typeOn;
      setDisplay(x.node, on2);
      if (on2) shown[x.t.key] = (shown[x.t.key] || 0) + 1;
      var b = x.chunk;
      if (b && b._sbsPass !== pass) { b._sbsPass = pass; b._sbsAny = false; blocks.push(b); }
      if (b) b._sbsAny = b._sbsAny || on2;
    });
    blocks.forEach(function (b) { setDisplay(b, b._sbsAny); });
    Object.keys(this.counts).forEach(function (group) {
      Object.keys(self.counts[group]).forEach(function (k) {
        var c = self.counts[group][k], n = N[group][k] || 0;
        countShow(c.node, n, c.total);
        self.countText[group + ' ' + k] = c.text + ' (' + n + '/' + c.total + ')';
        self.countNum[group + ' ' + k] = n;
      });
    });
    if (this.sitesEl) setDisplay(this.sitesEl, !this.off.only);
    // A heading counts what is shown under it: listed entities whose every line is of a kind switched
    // off are hidden, and "Studios (601 of 913)" over a list with none showing read as a list gone missing.
    TYPES.forEach(function (t) {
      var hd = self.heads[t.key];
      if (!hd) return;
      setDisplay(hd, !self.off[t.key]);
      var n = shown[t.key] || 0, hidden = hd._listed - n;
      setText(hd, t.plural + ' (' + (hidden ? n + ' shown of ' + hd._listed + ' listed' : hd._listed) + ', of ' + hd._linked + ' linked' +
        (hd._gone ? ' and ' + hd._gone + ' not' : '') + ')' +
        (!n && hd._listed ? ' - every line of theirs is of a kind switched off in Show' + (Object.keys(self.actOff).length ? ', or offers only actions unticked in Actions' : '') +
          (self.fieldsOn && Object.keys(self.fieldOff).length ? ', or is on a field unticked in Fields' : '') +
          (self.agesOn && Object.keys(self.ageOff).length ? ', or is of an age unticked in Age' : '') +
          (self.agesOn && Object.keys(self.reasonOff).length ? ', or has a reason, or none, unticked in Reason' : '') +
          (self.tickedOnly ? ', or has nothing ticked' : '') : ''));
      hd.title = '# ' + (hd._listed - hd._gone) + ' of the ' + hd._linked + ' ' + t.label.toLowerCase() + 's linked to **' + C.tipEsc(self.box.name) + '** have something to say' +
        (hd._gone ? '\n- and ' + hd._gone + ' not linked to it (a recorded name or review left, or a personal tag\'s spare marked alias)' : '') +
        (hidden ? '\n- ' + hidden + ' of them only in kinds switched off in **Show** (**Only here** starts off), so they are hidden' : '');
    });
    this.sync();
  };

  // A line's Reason box, followed by `sync`: off while the line's tick is on an action that writes no review.
  Run.prototype.reasonFor = function (l, box, entry) {
    var self = this, recs = (entry.recs || []).filter(function (m) { return m.line === l; });
    box.title = box.title.replace('\n---\n', '\n\nA reason entered ticks this line\'s **Keep**. The same reason entered in another Reason box with ' +
      'Shift held - Shift and a pick from its list, or `Shift+Enter` - gives every one between them it too, each line\'s **Keep** ticked; emptied at both ends, ' +
      'the reasons between are cleared.\n---\n');
    recs.forEach(function (m) { if (m.reasonEl === box && m.box) m.box.title += ' The first box\'s reason goes with the range.'; });
    var r = { box: box, tip: box.title, recs: recs, key: '' };
    box._sbsReason = r;
    this.reasonLines.push(r);
    box.addEventListener('change', function () { self.reasonPicked(box); });
  };
  // Shift on the press that put a reason in its box - a pick from its list, or Enter in it (the user, 2026-11-13: "Range-select
  // happens When selecting a reason even without pressing shift"): a Reason range takes it, nothing else - a Shift+Tab out of a
  // box, or a Shift-click elsewhere that leaves it, is no pick.
  var reasonShift = { on: false, at: 0 };
  function noteReasonShift(e) {
    var t = e.target, pick = e.type === 'mousedown' && !!(t && t.closest && t.closest('.gttx-suggest-row'));
    var enter = e.type === 'keydown' && e.key === 'Enter' && !!(t && t.classList && t.classList.contains('sbs-reason'));
    if (pick || enter) reasonShift = { on: !!e.shiftKey, at: Date.now() };
  }
  if (document.addEventListener) { document.addEventListener('mousedown', noteReasonShift, true); document.addEventListener('keydown', noteReasonShift, true); }
  // A reason entered (the user, 2026-11-13: "When selecting a reason on a keep, the keep is not always ticked automatically"): its
  // line's Keep - or Dismiss, or whichever review the box is for - ticked where none of them is; then a range, with Shift.
  Run.prototype.reasonPicked = function (box) {
    var r = box._sbsReason, shift = reasonShift.on && Date.now() - reasonShift.at < 1000;
    reasonShift = { on: false, at: 0 };
    var acts = r && trim(box.value) ? reasonActs(r).filter(function (m) { return !m.done && !m.box.disabled; }) : [], ticked = false;
    if (acts.length && !acts.some(function (m) { return m._on; })) {
      var m = acts.filter(function (x) { return /^(keep|dismiss)/.test(x.kind); })[0] || acts[0];
      setTick(m, true);
      m.unrival();
      ticked = true;
    }
    if (!this.reasonRange(box, shift) && ticked) this.sync(true);
  };
  // Reason ranges (the user, 2026-11-10: "range select on Reasons ... the same way it is done elsewhere" - as Tag Harmonizer's
  // Required Tag Missing - "by also range-ticking the Keep box at the same time, and vice-versa"). A reason entered in one Reason
  // box, then the same in another of its kind (`_sbsReasonKind`: fields, tags, ...): every one of that kind between gets it, each
  // line's Keep ticked - its own Keep, Dismiss or the anchor's kind, a line already on one of them left so; emptied at both ends,
  // the reasons between cleared, the ticks left. A line written or hidden by a filter is skipped.
  function reasonActs(r) { return r.recs.filter(function (m) { return m.reasonEl === r.box && m.box; }); }
  function hiddenIn(node, root) {
    for (var n = node; n && n !== root; n = n.parentNode) {
      if (/(^|\s)([a-z0-9]+-)?hidden(\s|$)/.test(String(n.className || '')) || (n.style && n.style.display === 'none')) return true;
    }
    return false;
  }
  Run.prototype.reasonRange = function (box, shift) {
    var kind = box._sbsReasonKind || '', marks = this.reasonMarks = this.reasonMarks || {}, from = marks[kind], v = trim(box.value);
    marks[kind] = box;
    if (!shift || !from || from === box || trim(from.value) !== v || ownTime(v)) return false;
    var all = this.reasonLines.filter(function (r) { return (r.box._sbsReasonKind || '') === kind; }).map(function (r) { return r.box; });
    var a = all.indexOf(from), b = all.indexOf(box);
    if (a < 0 || b < 0) return false;
    var on = (reasonActs(from._sbsReason).filter(function (m) { return m.box.checked; })[0] || {}).kind;
    for (var i = Math.min(a, b); i <= Math.max(a, b); i++) {
      var r = all[i]._sbsReason, acts = reasonActs(r).filter(function (m) { return !m.done && !m.box.disabled; });
      if (!acts.length || hiddenIn(all[i], this.listEl)) continue;
      all[i].value = v;
      reasonFit(all[i]);
      if (!v || acts.some(function (m) { return m.box.checked; })) continue;
      var m = acts.filter(function (x) { return x.kind === on; })[0] || acts.filter(function (x) { return /^(keep|dismiss)/.test(x.kind); })[0];
      if (m) { setTick(m, true); m.unrival(); }
    }
    this.sync();
    return true;
  };
  // The other way: a Shift-click range of ticks - ᝯㄝₓ Core's, which ticks the boxes of the clicked one's class between it and
  // the anchor, the last of that class or else of its group - carries the anchor line's reason to every line it leaves ticked.
  Run.prototype.keepClick = function (m, ev) {
    if (this.keepRanging) return;   // Core's own clicks along the range
    var cls = m.box.className, group = cls.split(' ')[0], marks = this.keepMarks = this.keepMarks || {};
    var from = marks[cls] || marks[' ' + group], why = from && from.reasonEl ? trim(from.reasonEl.value) : '';
    marks[cls] = marks[' ' + group] = m;
    if (!ev || !ev.shiftKey || !from || from === m || !why || ownTime(why)) return;
    var self = this;
    this.keepRanging = true;
    setTimeout(function () {
      self.keepRanging = false;
      var all = self.records.filter(function (x) { return x.box && x.box.className.split(' ')[0] === group; });
      var a = all.indexOf(from), b = all.indexOf(m);
      if (a < 0 || b < 0) return;
      for (var i = Math.min(a, b); i <= Math.max(a, b); i++) {
        var x = all[i];
        if (x !== from && x.box.className === cls && x.box.checked && !x.done && x.reasonEl) { x.reasonEl.value = why; reasonFit(x.reasonEl); }
      }
      self.sync();
    }, 0);
  };
  Run.prototype.clearList = function () {
    diffTipClose();   // a hover box open over a line a Rescan takes away (review 2026-10-24)
    this.heads = {};
    this.records = [];
    this.reasonLines = [];
    this.keepOlds = [];
    this.akaOuts = [];
    this.siteBtns = [];
    this.sitesEl = null;
    this.topLog = null;
    this.lenEl = this.lenInfo = this.lenG = null;
    while (this.listEl.firstChild) this.listEl.removeChild(this.listEl.firstChild);
  };

  // One place for the footer: what each control may do now, and why not.
  // `yours`: true from a tick of yours (`onTick`), which needs no box read again.
  // While the dialog works, its lines' boxes are off.
  Run.prototype.boxesOff = function () { return this.state !== 'listing' && this.state !== 'idle'; };
  Run.prototype.sync = function (yours) {
    var self = this, reading = this.state === 'reading', busy = this.state !== 'listing' && this.state !== 'idle';
    // Every box read here, once (`tickStamp`), unless a tick of yours: a tick re-read each four times over, 200,000 lines (the user,
    // 2026-11-13: "SBS - Compare feels noticeably more slugguish to react and Apply").
    // Nor while an Apply writes (the user, 2026-11-13: "Go ahead"): its boxes are off then and every write to one is `setTick`'s,
    // so `_on` is each box - an Apply read them all four times, a quarter-second's sync four times a second on a long one.
    var stamp = this.tickStamp(yours === true || this.state === 'recording');
    // A Reason box is off while its line's tick is on an action that writes no review - Add, Take, Create, Remove (the user,
    // 2026-11-07: "Make Reason box disabled when the Add/Take is selected"); its text kept for a tick back on Keep or Dismiss.
    // A Keep Old box is usable while its Take is ticked, its tooltip saying why when not.
    this.keepOlds.forEach(function (m) {
      var off = busy || m.done || !m._on, why = off && !busy && !m.done, key = off + '|' + why;
      if (m.keepOldKey === key) return;
      m.keepOldKey = key;
      m.keepOld.disabled = off;
      m.keepOldSlot.classList[off ? 'add' : 'remove']('sbs-off');
      m.keepOldSlot.title = why ? m.keepOldTip.replace('\n', '\n!! Off: while **' + m.label + '** is unticked: tick it to choose. Its own button, pressed, keeps ' +
        'the old value as this box says.\n') : m.keepOldTip;
    });
    // A Take Out "Also Known As:" box is usable while one of its title actions is ticked.
    this.akaOuts.forEach(function (a) {
      var off = busy || a.recs.every(function (m) { return m.done || !m._on; }), why = off && !busy && !a.recs.every(function (m) { return m.done; }), key = off + '|' + why;
      if (a.key === key) return;
      a.key = key;
      a.box.disabled = off;
      a.slot.classList[off ? 'add' : 'remove']('sbs-off');
      a.slot.title = why ? a.tip.replace('\n', '\n!! Off: while neither **Take Title** nor **Add Alternate Title** is ticked: tick one to choose. Either one\'s own button, ' +
        'pressed, takes the block out as this box says.\n') : a.tip;
    });
    this.reasonLines.forEach(function (r) {
      var other = r.recs.filter(function (m) { return m._on && m.reasonEl !== r.box; }).map(function (m) { return m.label; });
      var off = other.length > 0 && !r.recs.some(function (m) { return m._on && m.reasonEl === r.box; }), key = off ? other.join(' and ') : '';
      if (key === r.key) return;
      r.key = key;
      r.box.disabled = off;
      r.box.title = off ? r.tip.replace('\n', '\n!! Off: while **' + key + '** is ticked: it writes no review.\n') : r.tip;
    });
    this.show(this.stopBtn, (reading && !this.drawing) || this.state === 'recording');
    var open = this.records.filter(function (m) { return m.box && !m.done && shownRec(m); });
    var ticked = this.tickedRecords(open.filter(function (m) { return m._on; }));
    // Each kind's count in one pass over what is shown (`openActions` per kind was one pass each).
    var anyKind = false, perKind = {}, oneEach = {};
    open.forEach(function (m) {
      if (m.kind === 'record' || m.kind === 'update' || m.official) { if (oneEach[m.kind + m.entry.at]) return; oneEach[m.kind + m.entry.at] = true; }
      if (m.empty) return;                         // a field kept empty: its own line's choice, never a Keep All's
      perKind[m.kind] = (perKind[m.kind] || 0) + 1;
    });
    ACTIONS.forEach(function (A) {
      var b = self.kindBtns[A.k], n = perKind[A.k] || 0;
      self.show(b, n > 0);
      anyKind = anyKind || n > 0;
      b.disabled = busy || self.stale || !n;
      if (self.confirming !== b) {
        setText(b, A.label + ' All (' + n + ')' + C.pressDots('all'));
        b.title = busy ? 'Not while the dialog is working.' : '# Do **' + A.label + '** on every line of it shown - ' + plural(n, 'one') +
          '\nEach entity read again first.\n---\n' + (C.asks('all') ? 'Asks for a second press · one' : 'One') + ' Undo History run.';
      }
    });
    this.allGroups.forEach(function (g) { self.show(g.box, g.keys.some(function (k) { return perKind[k] > 0; })); });
    this.show(this.allRow, anyKind);
    this.show(this.recordAllBtn, this.records.length > 0);
    this.recordAllBtn.disabled = busy || this.stale || !ticked.length;
    // What Ticked Only lists: a ticked line the Show or Actions strip hides is neither listed nor applied (review 2026-10-24).
    if (this.tickedOnlyText) {
      var listable = 0;
      this.entries.forEach(function (x) {
        if (!self.off[x.t.key]) x.lines.forEach(function (l) { if (l._tick === stamp && self.allowed(l)) listable++; });
      });
      setText(this.tickedOnlyText, 'Ticked Only (' + listable + ')');
    }
    this.tickedN = ticked.length;   // what a first press of Apply was made on (`pressRecordAll`), counted here: no walk of its own
    if (this.confirming !== this.recordAllBtn) {
      this.recordAllBtn.textContent = (ticked.length ? 'Apply ' + plural(ticked.length, 'Change') : 'Apply') + C.pressDots('write');
      this.recordAllBtn.title = busy ? 'Not while the dialog is working.' : !ticked.length ? 'Tick a change first.'
        : '# Do the ' + plural(ticked.length, 'change') + ' ticked and shown\nEach entity read again first.\n---\n' + (C.asks('write') ? 'Asks for a second press \u00b7 one' : 'One') + ' Undo History run.';
    }
    this.show(this.selAllBtn, open.length > 0);
    this.show(this.selKeepBtn, open.length > 0);
    this.show(this.unselAllBtn, open.length > 0);
    [[this.selAllBtn, false], [this.selKeepBtn, true]].forEach(function (x) {
      if (busy) { x[0].disabled = true; return; }   // nothing to choose while the dialog works
      var want = self.allTicks(open, x[1]);
      x[0].disabled = open.every(function (m) { return m._on === (m._want === want); });
    });
    this.unselAllBtn.disabled = busy || !ticked.length;
    this.stopBtn.disabled = this.stopping;
    this.rescanBtn.disabled = busy;
    this.rescanBtn.title = busy ? 'Not while the dialog is working.' : '# Read and compare again, as the library and the stash-box are now';
    if (this.pick) this.pick.disabled = busy;
    this.show(this.undoBtn, this.runs.length > 0);
    setText(this.undoBtn, 'Undo' + C.pressDots('write'));
    this.undoBtn.disabled = busy;
    this.refreshCacheBtn.disabled = busy || !this.box;
    // Save Durations Filter: there while the Duration Diagnostic section is, live while Filter Here holds values other than the stored ones.
    var lenNow = this.lenG ? this.lengthNow() : null, lenSame = !lenNow || JSON.stringify(lenNow) === JSON.stringify(this.lengthLimits);
    this.show(this.saveLenBtn, !!this.lenG);
    setText(this.saveLenBtn, 'Save Durations Filter' + C.pressDots('write'));
    this.saveLenBtn.disabled = busy || !!this.lenSaving || !this.lenLive.on || lenSame;
    this.saveLenBtn.title = busy || this.lenSaving ? 'Not while the dialog is working.'
      : !this.lenLive.on ? '# Nothing to store\nTick **Filter Here**, on the Duration Diagnostic section\'s first line, and change a box: this stores what the boxes hold.'
        : lenSame ? '# Nothing to store\nThe boxes hold what is stored.'
          : '# Store the Duration Diagnostic section\'s six values as this plugin\'s settings\nAt least ' + plural(lenNow.min, 'submission') + ', within ' + lenNow.secs + ' s or ' + lenNow.pct +
            '% of the median - what **Fingerprint Durations...** in the settings holds, and what the next compare filters by.\n---\nUndo History keeps what they were.';
    this.backdrop.className = this.backdrop.className.replace(/\s*sbs-busy\b/g, '') + (busy ? ' sbs-busy' : '');
    if (busy && !this.spinEl) this.spinEl = this.progressRow.appendChild(C.busyCursor('span', 'sbs-spin'));
    else if (!busy && this.spinEl) { if (this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl); this.spinEl = null; }
    // A write cannot be walked away from halfway.
    this.closeBtn.disabled = this.state === 'recording' || this.state === 'undoing';
    // Every line's button and box, tens of thousands on a large library: only what changed is written,
    // since a text written again - even unchanged - is a page change the browser must lay out anew. Never while the dialog
    // works: the dialog's `sbs-busy` turns them all off at once (`boxesOff` refusing a key's tick), and a line done meanwhile
    // is marked by `markDone` - an Apply walked the list twice, a quarter of its second on 200,000 lines (the user, 2026-11-13:
    // "Faster still? Yes, both"). Nor while it waits, but when what they show moved: a tick changes none of it.
    // A second press asked or answered: the one button that asked gets its words back, no walk.
    var key = [this.stale, this.records.length].join('|'), was = this._walkConfirm, moved = !busy && this.confirming !== was;
    var walk = !busy && (key !== this._walkKey || this.records !== this._walkRecs);
    if (!busy) this._walkConfirm = this.confirming;
    if (walk) {
      this._walkKey = key;
      this._walkRecs = this.records;
      this.records.forEach(function (m) {
        var off = self.stale || m.done;
        if (m.btn.disabled !== off) m.btn.disabled = off;
        if (m.box && m.box.disabled !== m.done) m.box.disabled = m.done;
        if (self.confirming !== m.btn) setText(m.btn, m.done ? 'Done' : m.label + C.pressDots('tick'));
      });
    } else if (moved && was) {
      this.records.some(function (m) { if (m.btn !== was) return false; setText(m.btn, m.done ? 'Done' : m.label + C.pressDots('tick')); return true; });
    }
    if (!busy) this.flushLog();
    // The few site buttons off while the dialog works, and counted again after it.
    if (this.siteBtns.length && (walk || moved || busy !== this._siteBusy)) {
      this._siteBusy = busy;
      var left = {};
      if (!busy) this.records.forEach(function (m) { if ((m.kind === 'validate' || m.kind === 'erase') && !m.done) left[m.kind + ' ' + m.host] = (left[m.kind + ' ' + m.host] || 0) + 1; });
      this.siteBtns.forEach(function (x) {
        if (busy) { x.btn.disabled = true; return; }
        var n = x.covers ? self.covers.filter(function (m) { return !m.done; }).length : x.m ? (x.m.done ? 0 : 1) : left[x.kind + ' ' + x.host] || 0, off = busy || self.stale || !n;
        if (x.btn.disabled !== off) x.btn.disabled = off;
        if (self.confirming !== x.btn) setText(x.btn, !n ? 'Done' : x.m ? x.label + C.pressDots('tick') : x.label + ' (' + n + ')' + C.pressDots('all'));
      });
    }
    // One exit, two words (the UI audit's A3; the user, 2026-11-23: "Cancel"): Cancel while a press of the write button
    // would write, Close once there is nothing to decline.
    var exitWord = (this.recordAllBtn.disabled || /(^|\s)sbs-hidden(\s|$)/.test(this.recordAllBtn.className)) ? 'Close' : 'Cancel';
    if (this.closeBtn.textContent !== exitWord) this.closeBtn.textContent = exitWord;
    this.closeBtn.title = exitWord === 'Cancel' ? '# Close this dialog without writing what is ticked\nWhat is listed stays as it is in the library.' : '# Close the dialog\nReading stops; Undo History keeps what was recorded.';
    paintButton(this.closeBtn, busy || this.stale || exitWord === 'Cancel' ? 'btn-secondary' : 'btn-success');
    var stripsOff = busy;
    [this.filterEl, this.actEl, this.fieldEl, this.ageEl].forEach(function (bar) {
      ['input', 'button'].forEach(function (tag) {
        var boxes = bar.getElementsByTagName ? bar.getElementsByTagName(tag) : [];
        for (var i = 0; i < boxes.length; i++) boxes[i].disabled = stripsOff;
      });
    });
  };

  // A scan that takes nothing from the cache (`oldEntries`, `freshRead`), the cache itself left as it is until each entry is read.
  Run.prototype.refreshCache = function () {
    if (this.refreshCacheBtn.disabled) return;
    this.freshRead = true;
    this.scan();
  };

  // Reread: one entity's entry, and the merges it points through, forgotten - then a Rescan, which asks the
  // stash-box for those alone. A cache that cannot be written is said, and nothing rescanned.
  Run.prototype.reread = function (row) {
    if (this.rescanBtn.disabled) return;
    var self = this, box = this.box, what = (row.x.e.untitled ? typed(row.t, row.x.e) : row.t.label.toLowerCase() + ' ' + nameOf(row.t, row.x.e)) + ' [' + row.x.e.id + ']';
    cacheForget(box, row.t, row.forget).then(function () {
      if (!self.alive) return;
      self.msg('INFO', 'Reread: ' + what + ' asked of ' + box.name + ' again; every other entry still from the cache.');
      self.scan();
    }, function (e) {
      if (self.alive) self.msg('WARN', 'Reread: the cache could not be updated (' + (e && e.message ? e.message : String(e)) + '), so ' + what + ' was not read again.');
    });
  };

  // ── Keep Name (`record`) ──────────────────────────────────────────────────────────────────────────────
  //
  // Two presses; the entity read again; the field's entry for this stash-box set and the stash-box's
  // name added as an alias - unless another entity of the type has it, said and left out. One Undo
  // History run per record.
  Run.prototype.disarm = function () { C.pressDisarm(this); };
  Run.prototype.pressRecord = function (m) {
    // Not while the list is still drawn: its buttons are live before the dialog is listing.
    if (m.btn.disabled || this.state !== 'listing') return;
    if (!C.pressTwice(this, m.btn, 'tick')) { this.sync(); return; }   // a line's own button, beside its tick
    this.record([m]);
  };
  // Another entity of the type named `name`, as its name or an alias: EQUALS is a LIKE (any case, `_`
  // and `%` wildcards), so each hit is checked again exactly.
  // `loose`: the alias with or without its " !" mark (spaces optional) counts as the same - Stash's
  // MATCHES_REGEX (Go's RE2) finds the candidates, and each is checked again here.
  // Tags and studios only: Stash refuses an alias another of theirs holds, but checks a performer's against its own list
  // alone (`pkg/performer/validate.go` `ValidateAliases`; the user, 2026-10-23: "If I add 'Holly' by hand ... no issue").
  Run.prototype.namedElsewhere = function (t, id, name, loose) {
    if (t.key === 'performers') return Promise.resolve(null);
    var low = loose ? looseKey(name) : name.toLowerCase(), modifier = loose ? 'MATCHES_REGEX' : 'EQUALS';
    var crit = function (f) { return f + ': { value: $n, modifier: ' + modifier + ' }'; };
    var same = function (x) { return (loose ? looseKey(x) : String(x).toLowerCase()) === low; };
    var value = loose ? '(?i)^\\s*' + low.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') + '(\\s*!+)?\\s*$' : name;
    return gqlRequest('query SBSAliasCheck($n: String!) { byName: ' + t.find + '(' + t.filter + ': { ' + crit('name') + ' }, filter: { per_page: -1 }) ' +
      '{ ' + t.list + ' { id name ' + t.aliases + ' } } byAlias: ' + t.find + '(' + t.filter + ': { ' + crit('aliases') + ' }, filter: { per_page: -1 }) ' +
      '{ ' + t.list + ' { id name ' + t.aliases + ' } } }', { n: value }).then(function (d) {
      var all = (((d || {}).byName || {})[t.list] || []).concat((((d || {}).byAlias || {})[t.list]) || []);
      return all.filter(function (o) {
        return String(o.id) !== String(id) && (same(o.name) || (o[t.aliases] || []).some(same));
      })[0] || null;
    });
  };
  // One entity: read again, the entry set, the alias added where free. Resolves true when it wrote.
  Run.prototype.recordOne = function (m, pass) {
    var self = this, t = m.entry.t, e = m.entry.e, r = m.entry.target, box = this.box, id = String(e.id);
    var label = typed(t, e) + ' [' + id + ']', value = officialValue(t, r), alias = str(r.name);
    // One record settles the entity's other record lines: the entry holds name and disambiguation both.
    // An alias action on it stays open.
    var ENTRY_KINDS = { record: true, update: true };
    var settle = function () {
      (m.entry.recs || [m]).forEach(function (x) {
        // A record adds the stash-box's name as an alias too: a Take Name as Alias beside it is settled with it.
        var mates = (ENTRY_KINDS[x.kind] && ENTRY_KINDS[m.kind]) || (m.kind === 'record' && (x.kind === 'addalias' || x.kind === 'usename' || x.kind === 'usedisamb' || x.kind === 'dropdisamb'));
        if (x === m || mates) markDone(x);
      });
    };
    return readIds('query SBSRecordRead($ids: [ID!]) { ' + t.find + '(ids: $ids, filter: { per_page: -1 }) { ' + t.list +
      ' { id name ' + t.aliases + ' custom_fields } } }', [id]).then(function (res) {
      var now = ((((res || {})[t.find]) || {})[t.list] || [])[0];
      // The listed entity, not whatever holds its id now.
      var why = !now ? 'gone already' : now.name !== e.name ? 'renamed since to "' + now.name + '"' : '';
      if (why) { self.msg('SKIP', label + ': not recorded - ' + why + '.'); return false; }
      var cf = now.custom_fields || {}, had = hasOwn(cf, FIELD), map = officialOf(had ? cf[FIELD] : ''), before = (now[t.aliases] || []).slice();
      // `update` writes the entry alone, `addalias` the alias alone, `record` both.
      var provider = providerOf(box), needEntry = m.kind !== 'addalias' && map[provider] !== value;
      var low = alias.toLowerCase(), hasAlias = m.kind === 'update' || !alias || String(now.name).toLowerCase() === low ||
        before.some(function (a) { return String(a).toLowerCase() === low; });
      if (!needEntry && hasAlias) {
        settle();
        self.msg('SKIP', label + ': ' + (m.kind === 'addalias' ? '"' + alias + '" is on it already.' : '"' + value + '" recorded already.'));
        return false;
      }
      return (hasAlias ? Promise.resolve(null) : self.namedElsewhere(t, id, alias)).then(function (other) {
        var input = { id: id }, back = { id: id };
        if (needEntry) {
          map[provider] = value;
          var dates = officialDatesOf(had ? cf[FIELD] : ''), part = {}, old = {};
          dates[provider] = today();
          part[FIELD] = officialText(map, dates);
          input.custom_fields = { partial: part };
          old[FIELD] = cf[FIELD];
          back.custom_fields = had ? { partial: old } : { remove: [FIELD] };
        }
        if (!hasAlias && other) {
          self.msg('WARN', label + ': "' + alias + '" is already the name or an alias of ' + t.label.toLowerCase() + ' ' + nameOf(t, other) +
            ' [' + other.id + '], so it is not added as an alias here.');
        }
        if (!hasAlias && !other) {
          input[t.aliases] = before.concat([alias]);
          back[t.aliases] = before;
        }
        if (Object.keys(input).length === 1) { settle(); return false; }
        return gqlRequest('mutation SBSRecord($input: ' + t.input + '!) { ' + t.update + '(input: $input) { id } }', { input: input })
          .then(function () {
            settle();
            pass.add(t.key, id, e.name, input, back);
            self.msg('RECORD', label + ': ' + (needEntry ? '"' + value + '" kept as ' + provider + '\'s name in "' + FIELD + '"' : 'the entry as it was') +
              (input[t.aliases] ? '; "' + alias + '" added as an alias.' : '.'));
            return true;
          });
      });
    }).then(null, function (err) {
      self.msg('ERROR', label + ' could not be recorded: ' + (err && err.message ? err.message : String(err)));
      return false;
    });
  };
  // One alias on a tag: marked " !" or taken off, the tag read again first. Resolves true when it wrote.
  Run.prototype.aliasOne = function (m, pass) {
    var self = this, t = m.entry.t, e = m.entry.e, id = String(e.id), label = typed(t, e) + ' [' + id + ']';
    return readIds('query SBSRecordRead($ids: [ID!]) { ' + t.find + '(ids: $ids, filter: { per_page: -1 }) { ' + t.list +
      ' { id name ' + t.aliases + ' custom_fields } } }', [id]).then(function (res) {
      var now = ((((res || {})[t.find]) || {})[t.list] || [])[0];
      var why = !now ? 'gone already' : now.name !== e.name ? 'renamed since to "' + now.name + '"' : '';
      var before = now ? (now[t.aliases] || []).slice() : [], at = before.indexOf(m.alias);
      // Stored with a space at an end, it is listed trimmed: found by that form (the user, 2026-10-23: "Alias with an extra
      // space cannot be Kept").
      if (at === -1) at = before.map(spaceKey).indexOf(spaceKey(m.alias));
      var low = function (x) { return spaceKey(x).toLowerCase(); }, here = now ? [now.name].concat(before).map(low) : [];
      if (!why && m.kind === 'addmissing' && here.indexOf(low(m.alias)) !== -1) why = '"' + m.alias + '" is on it already';
      if (!why && m.kind !== 'addmissing' && at === -1) why = '"' + m.alias + '" is gone from its aliases already';
      if (!why && (m.kind === 'mark' || m.kind === 'unmark') && here.indexOf(low(m.to)) !== -1) why = '"' + m.to + '" is on it already';
      if (!why && m.kind === 'trimalias' && before[at] !== m.alias) why = '"' + m.alias + '" is no longer stored with its spaces';
      // Trimmed, a copy of its name or of another alias: the spaced one is taken off instead.
      if (m.kind === 'trimalias' && !why) m.dup = !m.to || here.filter(function (x, i) { return i !== at + 1; }).indexOf(low(m.to)) !== -1;
      if (!why && m.kind === 'drop' && here.filter(function (x, i) { return i !== at + 1; }).indexOf(low(m.base)) === -1) {
        why = '"' + m.base + '" is no longer on it';
      }
      if (why) { markDone(m); self.msg('SKIP', label + ': left alone - ' + why + '.'); return false; }
      if (m.kind === 'split') return self.splitOne(m, pass, now, before, at, label);
      var check = m.kind === 'mark' || m.kind === 'unmark' || (m.kind === 'trimalias' && !m.dup) ? self.namedElsewhere(t, id, m.to) : m.kind === 'addmissing' ? self.namedElsewhere(t, id, m.alias, true)
        : Promise.resolve(null);
      return check.then(function (other) {
        if (other) {
          self.msg('WARN', label + ': "' + (m.kind === 'mark' || m.kind === 'unmark' || m.kind === 'trimalias' ? m.to : m.alias) + '" is already the name or an alias of ' + t.label.toLowerCase() +
            ' ' + nameOf(t, other) + ' [' + other.id + ']' + (m.kind === 'addmissing' ? ', with or without " !", so it is not added here.'
            : ', so "' + m.alias + '" is left as it is.'));
          // Not tried again while the dialog is open: a Rescan would read, check and warn of it each time (review 2026-10-24).
          if (m.kind === 'trimalias') self.trimRefused[t.key + ':' + id + ':' + m.alias] = true;
          return false;
        }
        var after = before.slice();
        if (m.kind === 'mark' || m.kind === 'unmark' || m.kind === 'takealias' || (m.kind === 'trimalias' && !m.dup)) after[at] = m.to; else if (m.kind === 'addmissing') after.push(m.alias); else after.splice(at, 1);
        var input = { id: id };
        input[t.aliases] = after;
        var back = { id: id };
        back[t.aliases] = before;
        return gqlRequest('mutation SBSAlias($input: ' + t.input + '!) { ' + t.update + '(input: $input) { id } }', { input: input })
          .then(function () {
            self.doneLine(m);
            pass.add(t.key, id, e.name, input, back);
            self.msg('ALIAS', label + ': ' + (m.kind === 'trimalias' ? '"' + m.alias + '" ' + (m.dup ? 'taken off: ' + (m.to ? '"' + m.to + '" is on it already.' : 'nothing but spaces.')
              : (trim(m.alias) === m.to ? 'trimmed' : 'tidied') + ' to "' + m.to + '".') : m.kind === 'mark' || m.kind === 'unmark' ? '"' + m.alias + '" renamed "' + m.to + '".' : m.kind === 'takealias'
              ? '"' + m.alias + '" written "' + m.to + '", as ' + self.box.name + ' writes it.' : m.kind === 'addmissing'
              ? '"' + m.alias + '" added.' : '"' + m.alias + '" taken off.'));
            return true;
          });
      });
    }).then(null, function (err) {
      self.msg('ERROR', label + ': "' + m.alias + '" could not be changed: ' + (err && err.message ? err.message : String(err)));
      return false;
    });
  };
  // Split Alias, past `aliasOne`'s read: the parts in the joined alias's place, each one this entity
  // lacks and no other of its type has, with or without " !" - one after the other, so two parts
  // never pass the same check. Resolves true when it wrote.
  Run.prototype.splitOne = function (m, pass, now, before, at, label) {
    var self = this, t = m.entry.t, e = m.entry.e, id = String(e.id), add = [], already = [];
    var keep = [now.name].concat(before.filter(function (x, i) { return i !== at; })).map(looseKey);
    return m.parts.reduce(function (p, part) {
      return p.then(function () {
        if (keep.indexOf(looseKey(part)) !== -1) { already.push(part); return null; }
        return self.namedElsewhere(t, id, part, true).then(function (other) {
          if (other) {
            self.msg('WARN', label + ': "' + part + '" is already the name or an alias of ' + t.label.toLowerCase() + ' ' + nameOf(t, other) +
              ' [' + other.id + '], with or without " !", so it is not added here.');
            return;
          }
          add.push(part);
          keep.push(looseKey(part));
        });
      });
    }, Promise.resolve()).then(function () {
      if (!add.length && !already.length) {
        markDone(m);
        self.msg('SKIP', label + ': "' + m.alias + '" left as it is - every part of it is another ' + t.label.toLowerCase() + '\'s.');
        return false;
      }
      var after = before.slice();
      after.splice.apply(after, [at, 1].concat(add));
      var input = { id: id }, back = { id: id };
      input[t.aliases] = after;
      back[t.aliases] = before;
      return gqlRequest('mutation SBSAlias($input: ' + t.input + '!) { ' + t.update + '(input: $input) { id } }', { input: input })
        .then(function () {
          self.doneLine(m);
          pass.add(t.key, id, e.name, input, back);
          var q = function (x) { return '"' + x + '"'; };
          self.msg('ALIAS', label + ': "' + m.alias + '" split' + (add.length ? ' - ' + add.map(q).join(', ') + ' added' : ' and taken off') +
            (already.length ? '; ' + already.map(q).join(', ') + ' on it already' : '') + '.');
          return true;
        });
    });
  };
  // Take Name / Take Disambiguation / Remove Disambiguation (the value ''): the entity read again and left alone when that field changed since the
  // scan; renamed with its old name added as an alias (where no other of its type has it, loosely - Stash refuses a
  // tag alias another tag holds) and any alias equal to the new name dropped, as Stash drops it; the old values the
  // undo. A tag named in a plugin's settings by its old name is warned of. Resolves true when it wrote.
  Run.prototype.nameOne = function (m, pass) {
    var self = this, t = m.entry.t, e = m.entry.e, id = String(e.id), label = typed(t, e) + ' [' + id + ']';
    var field = m.kind === 'usename' ? 'name' : 'disambiguation';
    return readIds('query SBSFieldRead($ids: [ID!]) { ' + t.find + '(ids: $ids, filter: { per_page: -1 }) { ' + t.list + ' { ' + t.sel + ' } } }',
      [id]).then(function (res) {
      var now = ((((res || {})[t.find]) || {})[t.list] || [])[0];
      var why = !now ? 'gone already' : str(now[field]) === m.value ? (m.value ? 'its ' + field + ' is "' + m.value + '" already' : 'it has no ' + field + ' already')
        : str(now[field]) !== m.from ? 'its ' + field + ' has changed since the scan, to "' + str(now[field]) + '"' : '';
      if (why) {
        // Changed since the scan: only this action is settled - keeping the name here still may be wanted.
        if (now && str(now[field]) !== m.value) markDone(m); else self.doneLine(m);
        self.msg('SKIP', label + ': left alone - ' + why + '.');
        return false;
      }
      var before = (now[t.aliases] || []).slice(), input = { id: id }, back = { id: id };
      input[field] = m.value;
      back[field] = now[field] == null ? null : now[field];
      // Its official value the stash-box's after this write: this box's recorded official name is moot - taken off in the
      // same write (the user, 2026-10-23: "[Take Name] should remove the review CF"). One still holding a disambiguation
      // apart stays.
      var after = { name: field === 'name' ? m.value : now.name, disambiguation: field === 'disambiguation' ? m.value : now.disambiguation };
      var rec = m.entry.target && officialValue(t, after) === officialValue(t, m.entry.target) ? officialPatch(now.custom_fields || {}, providerOf(self.box)) : null;
      if (rec) { input.custom_fields = rec.input; back.custom_fields = rec.back; }
      var recNote = rec ? ', ' + providerOf(self.box) + '\'s recorded official name "' + rec.value + '" taken off' : '';
      if (field === 'disambiguation') return write(input, back, recNote);
      var low = m.value.toLowerCase(), oldLow = looseKey(m.from);
      var after = before.filter(function (a) { return String(a).toLowerCase() !== low; });
      // Capitals the only change - "jane doe" written "Jane Doe": the old spelling is no other name, never kept as an alias.
      var hasOld = spaceKey(m.from).toLowerCase() === spaceKey(low) || after.some(function (a) { return looseKey(a) === oldLow; });
      return (hasOld ? Promise.resolve(null) : self.namedElsewhere(t, id, m.from, true)).then(function (other) {
        var note = '';
        if (!hasOld && other) {
          self.msg('WARN', label + ': "' + m.from + '" is already the name or an alias of ' + t.label.toLowerCase() + ' ' + nameOf(t, other) + ' [' +
            other.id + '], with or without " !", so it is not kept as an alias here.');
        } else if (!hasOld) { after.push(m.from); note = ', "' + m.from + '" kept as an alias'; }
        if (after.length !== before.length || after.some(function (a, i) { return a !== before[i]; })) {
          input[t.aliases] = after;
          back[t.aliases] = before;
        }
        return write(input, back, note + recNote);
      });
      function write(inp, bk, note) {
        return gqlRequest('mutation SBSName($input: ' + t.input + '!) { ' + t.update + '(input: $input) { id } }', { input: inp }).then(function () {
          self.doneLine(m);
          // Renamed: what kept the old name on this entity is settled with it.
          if (field === 'name') {
            (m.entry.recs || []).forEach(function (x) {
              if (x.kind === 'record' || x.kind === 'update' || x.kind === 'addalias') markDone(x);
            });
            self.renamed.push({ type: t.label.toLowerCase(), id: id, from: m.from, to: m.value });
            if (t.key === 'tags') self.namedInSettings(m.from, label);
          }
          if (m.box) setTick(m, false);
          pass.add(t.key, id, e.name, inp, bk);
          // Its own rename is no "renamed since" for the entity's later lines in this Apply (review 2026-11-02).
          if (field === 'name') e.name = m.value;
          self.msg('FIELD', label + ': ' + field + (m.value ? ' set to "' + m.value + '"' : ' "' + m.from + '" removed') + note + '.');
          return true;
        });
      }
    }).then(null, function (err) {
      self.msg('ERROR', label + ': its ' + field + ' could not be ' + (m.value ? 'set to "' + m.value + '"' : 'removed') + ': ' + (err && err.message ? err.message : String(err)));
      return false;
    });
  };
  // A tag renamed: the plugin settings that name it by its old name - a whole value, or one item of a list - said, since
  // a setting that matches tags by name may no longer find it.
  Run.prototype.namedInSettings = function (old, label) {
    var self = this, low = String(old).trim().toLowerCase();
    C.pluginConfig(true).then(function (d) {
      var plugins = ((d || {}).configuration || {}).plugins || {}, hits = [];
      Object.keys(plugins).forEach(function (pid) {
        Object.keys(plugins[pid] || {}).forEach(function (key) {
          var v = plugins[pid][key];
          if (typeof v !== 'string') return;
          if (v.split(/[,\n]/).some(function (part) { return part.trim().toLowerCase() === low; })) hits.push(pid + ' ' + key);
        });
      });
      if (hits.length) {
        self.msg('WARN', label + ': its old name "' + old + '" is named in ' + plural(hits.length, 'plugin setting') + ' (' + hits.join(', ') +
          ') - check each still finds the tag: ᝯㄝₓ Core\'s tag-name settings follow a rename, a setting matched by name alone does not.');
      }
    }, function () {});
  };
  // The renames of a run, handed to ᝯㄝₓ Entity Name Maintainer once the run's lease is released - its own watch stands
  // down while another plugin holds one - by type, so it offers to update mentions of each old name: a dialog only for a
  // name mentioned somewhere.
  Run.prototype.handRenames = function () {
    var list = this.renamed.splice(0), api = (coop().api || {})[ENM_ID];
    if (!list.length) return;
    if (!api || typeof api.renamed !== 'function') {
      this.msg('INFO', plural(list.length, 'rename') + ' not handed over: ᝯㄝₓ Entity Name Maintainer is not on this page, so mentions of ' +
        'the old names elsewhere are left as they are.');
      return;
    }
    var types = {}, taken = 0;
    list.forEach(function (r) { (types[r.type] = types[r.type] || []).push({ id: r.id, from: r.from, to: r.to }); });
    Object.keys(types).forEach(function (type) {
      var n = api.renamed({ type: type, owner: PLUGIN_SHORT_NAME, renames: types[type] });
      taken += typeof n === 'number' ? n : 0;
    });
    if (taken) {
      this.msg('INFO', plural(taken, 'rename') + ' handed to ᝯㄝₓ Entity Name Maintainer, which offers to update mentions of the old ' +
        (taken === 1 ? 'name' : 'names') + ' - one dialog listing every mention, none if nothing mentions ' + (taken === 1 ? 'it' : 'them') + '.');
    }
  };
  // An entity's run of URL, field and review lines (`ONE_WRITE`): read again once, each line checked against the entity
  // as the lines before it leave it - a URL set where it is still not in the list, a field where it has not moved, a
  // review added (or a stale one taken off) while the URL or value is still as the line says - and written once, the old
  // values the undo: two round trips for the lot, not two a line. Resolves with how many lines it wrote.
  Run.prototype.batchOne = function (ms, pass) {
    var self = this, t = ms[0].entry.t, e = ms[0].entry.e, id = String(e.id), label = typed(t, e) + ' [' + id + ']', provider = providerOf(this.box);
    var wrote = [], late = [], linked = 0, making = ms.filter(function (m) { return MAKES[m.kind] && !m.done; });
    var readQ = 'query SBSFieldRead($ids: [ID!]) { ' + t.find + '(ids: $ids, filter: { per_page: -1 }) { ' + t.list + ' { ' + t.sel + ' } } }';
    var errText = function (err) { return err && err.message ? err.message : String(err); };
    // Create Tag's tag, Create Studio's studio, Create Performer's performer, made or found first; one that cannot be is that line's error
    // alone, the line left open. The entity read again before: one gone, or whose studio changed since, makes nothing (review 2026-11-08:
    // a studio made for a line then left alone stayed behind).
    if (making.length && !ms.made) {
      ms.made = true;
      return readIds(readQ, [id]).then(function (res) {
        var now = ((((res || {})[t.find]) || {})[t.list] || [])[0];
        return Promise.all(making.map(function (m) {
          var st = now && m.kind === 'createstudio' ? SCENE_STUDIO.here(now) : '', skip = !now ? 'gone already'
            : m.kind === 'createstudio' && str(st) !== str(m.from) ? 'its studio is ' + (str(st) ? '"' + str(st) + '"' : 'empty') + ' by now' : '';
          if (skip) { self.doneLine(m); self.msg('SKIP', label + ': left alone - ' + skip + '.'); return null; }
          if (m.kind === 'linkperf') {
            return self.linkFor(m, pass).then(function () { linked++; self.doneLine(m); }, function (err) {
              self.doneLine(m);
              self.msg('SKIP', label + ': the performer "' + m.value + '" [' + m.refId + '] left unlinked - ' + errText(err) + '.');
            });
          }
          var got = m.kind === 'createtag' ? self.tagFor(m, pass) : self.madeFor(m.kind === 'createstudio' ? 'studios' : 'performers', m.sid, m.value, pass, true);
          return got.then(function (r) { m.refId = r.id; m.made = r.made; }, function (err) {
            self.msg('ERROR', label + ': the ' + MAKES[m.kind] + ' "' + m.value + '" could not be made: ' + errText(err));
          });
        }));
      }, function (err) {
        self.msg('ERROR', label + ': not read again, so nothing was made for it: ' + errText(err));
      }).then(function () {
        var rest = ms.filter(function (m) { return m.kind !== 'linkperf' && (!MAKES[m.kind] || m.refId); });
        rest.made = true;
        return Promise.resolve(rest.length ? self.batchOne(rest, pass) : 0).then(function (n) { return n + linked; });
      });
    }
    return readIds(readQ, [id]).then(function (res) {
      var now = ((((res || {})[t.find]) || {})[t.list] || [])[0];
      var gone = !now ? 'gone already' : !t.scenes && now.name !== e.name ? 'renamed since to "' + now.name + '"' : '';
      var cur = {}, k;
      for (k in now || {}) if (hasOwn(now, k)) cur[k] = now[k];
      var cf = cur.custom_fields || {}, list = reviewsOf(cf, cur), urls = (cur.urls || []).slice();
      var aliases = (cur[t.aliases] || []).map(function (a) { return spaceKey(a).toLowerCase(); }), settled = [], said = [];
      var input = { id: id }, back = { id: id }, reviewed = false, alts = [], altOff = [], altSt = [], took = null;
      // A scene's tags and performers as read now, changed in place by its lines; the record a line writes.
      var ids = function (l) { return (l || []).map(function (x) { return String(x.id); }); }, tagIds = ids(cur.tags), perfIds = ids(cur.performers), recorded = null;
      // A recorded name's Update Review dates this box's entry in FIELD, in the same write as any review.
      var offMap = officialOf(cf[FIELD]), offDates = officialDatesOf(cf[FIELD]), dated = false, offSeen = false;
      // Its line-mate's Update Review (a performer's Name and Disambiguation share the entry): settled with it, never written twice -
      // its line Done as the written one is, until a Rescan.
      var mates = function (m, touched) {
        (m.entry.recs || []).forEach(function (x) { if (x !== m && x.official && !x.done) { self.doneLine(x); if (touched) self.ageTouched(x.line); } });
      };
      // The details' "Also Known As:" block taken out with a title action, its box ticked: once a write, read off the scene as it is now.
      var akaTaken = false;
      var akaTake = function (m) {
        if (akaTaken || !m.akaOut || !m.akaOut.checked || hasOwn(input, 'details')) return;
        var a = C.akaOf(cur.details);
        if (!a.found) return;
        akaTaken = true;
        back.details = now.details == null ? null : now.details;
        input.details = cur.details = a.rest;
        var own = [str(now.title), str(m.input === 'title' ? m.value : '')];
        a.titles.forEach(function (x) { if (own.indexOf(x) === -1) alts.push(x); });
        m.akaTook = a.titles.length;
      };
      ms.forEach(function (m) {
        // Settled by a line-mate in this run: counted, not written - as `record`'s lanes do across runs. A line written
        // without asking has none.
        if (m.done || (m.line && settled.indexOf(m.line) !== -1)) return;
        if (m.line) settled.push(m.line);
        if (m.official && offSeen) return;
        if (m.official) offSeen = true;
        var same = function (r) { return r.box === provider && r.sign === m.sign && spaceKey(r.url) === spaceKey(m.value); };
        // A note's keep (`noteKeeps`): in the list as a review, so a drop takes it off and an update writes it as one.
        if (m.notePin && !list.some(same)) list = list.concat([{ box: provider, sign: m.notePin.sign, url: m.notePin.url, date: m.notePin.date, reason: m.notePin.reason }]);
        var drop = m.kind === 'unpin' || m.kind === 'dropreview', touch = (m.kind === 'updatereview' && !m.official) || (!!m.renew && list.some(same)), at = urls.indexOf(m.kind === 'takeurl' ? m.from : m.value), lowV = spaceKey(m.value).toLowerCase();
        // The stash-box's form there already, read now: the other form is a copy, taken off.
        var dup = m.kind === 'takeurl' && urls.indexOf(m.value) !== -1, why = gone;
        if (!why && m.kind === 'addurl' && at !== -1) why = 'it has "' + m.value + '" already';
        if (!why && (m.kind === 'erase' || m.kind === 'takeurl') && at === -1) why = '"' + (m.from || m.value) + '" is gone from its URLs already';
        if (!why && m.kind === 'takedesc' && str(cur.description) !== str(m.from)) why = 'its description has changed since the scan';
        var takes = m.kind === 'takefield' || m.kind === 'erasefield' || m.kind === 'createstudio', curV = takes && (m.field ? str(m.field.here(cur)) : str(cur[m.input]));
        if (!why && takes && m.from === undefined && curV) why = 'its ' + m.fieldLabel.toLowerCase() + ' is "' + curV + '" by now';
        if (!why && (takes || m.kind === 'keepfield' || m.kind === 'yearfield') && m.from !== undefined && str(m.field.here(cur)) !== m.from) why = 'its ' + m.fieldLabel.toLowerCase() + ' is "' + str(m.field.here(cur)) + '" by now';
        if (!why && m.kind === 'validate' && at === -1) why = '"' + m.value + '" is gone from its URLs';
        if (!why && m.kind === 'dismiss' && at !== -1) why = 'it has "' + m.value + '" by now';
        if (!why && m.kind === 'keepalias' && aliases.indexOf(lowV) === -1) why = '"' + m.value + '" is gone from its aliases';
        if (!why && m.kind === 'dismissalias' && aliases.indexOf(lowV) !== -1) why = 'it has "' + m.value + '" as an alias by now';
        if (!why && (m.kind === 'keeptitle' || m.kind === 'droptitle') && !altTitlesOf(cf[ALT_TITLES]).some(function (a) { return spaceKey(a).toLowerCase() === lowV; })) {
          why = '"' + m.value + '" is gone from its alternate titles';
        }
        if (!why && t.scenes) why = sceneWhy(m, tagIds, perfIds);
        if (!why && m.kind === 'addaltstudio') {
          if (altStudiosOf(cf[ALT_STUDIOS]).some(function (x) { return altStudioId(x) === m.studioId; })) why = 'it has "' + altStudioName(m.value) + '" as an alternate studio already';
          else if (now.studio && String(now.studio.id) === m.studioId) why = 'its studio is "' + altStudioName(m.value) + '" by now';
        }
        if (!why && m.kind === 'recordtags' && officialEntryOf(cf[OFFICIAL_ENTRY]).bad) why = '"' + OFFICIAL_ENTRY + '" holds text that is no record, kept as it is';
        // The entry as the scan read it, or nothing.
        if (!why && m.official && offMap[provider] === undefined) why = 'its entry in "' + FIELD + '" is gone already';
        if (!why && m.official && spaceKey(offMap[provider]) !== spaceKey(m.value)) why = 'its entry in "' + FIELD + '" is "' + offMap[provider] + '" by now';
        if (!why && m.official && offDates[provider] === today()) why = 'its recorded name is dated today already';
        if (!why && REVIEW_KINDS[m.kind] && !m.official && !drop && !touch && list.some(same)) why = '"' + m.value + '" is reviewed already';
        if (!why && (drop || touch) && !list.some(same)) why = 'the review of "' + m.value + '" is gone already';
        if (!why && touch && list.filter(same).every(function (r) { return r.date === today() && (!m.reasonEl || spaceKey(r.reason) === reasonOf(m)); })) {
          why = 'its review is dated today already' + (m.reasonEl ? ', its reason as typed' : '');
        }
        if (!why && m.reasonEl && badReason(m.reasonEl.value, m.reasonEl._sbsWas)) why = 'its reason "' + reasonOf(m) + '" is a mark this plugin keeps for itself: type another';
        // A field an earlier line set in this write - the entity listed once for each of its links: the same value written with
        // it and said once; another left alone, said after the FIELD line it follows from, never a SKIP before it (the user,
        // 2026-10-25, "ⵥ Dom" linked twice).
        var setHere = m.input && m.input !== 'urls' && !REVIEW_KINDS[m.kind] && hasOwn(input, m.input), riding = setHere && str(input[m.input]) === str(m.value);
        if (setHere && !riding) { late.push(m); return; }
        if (riding) why = '';
        if (why) { self.doneLine(m); if (m.official) mates(m, false); self.msg('SKIP', label + ': left alone - ' + why + '.'); return; }
        if (m.official) {
          offDates[provider] = today();
          dated = true;
        } else if (REVIEW_KINDS[m.kind]) {
          list = drop ? (NOTE_KEEPS[m.sign] ? list.map(function (r) { return same(r) ? Object.assign({}, r, { reason: '', cleared: true, gone: true }) : r; })
            : list.filter(function (r) { return !same(r); }))
            : touch ? list.map(function (r) {
              if (!same(r)) return r;
              // Update Review's Reason box, prefilled with the reason it had (the user, 2026-11-09): as typed there, emptied taking it off.
              m.reasonWas = r.reason || '';
              return { box: r.box, sign: r.sign, url: r.url, date: today(), reason: m.reasonEl ? reasonOf(m) : r.reason, cleared: !!m.reasonEl && !reasonOf(m) };
            })
            : list.concat([{ box: provider, sign: m.sign, url: m.value, date: today(), reason: reasonOf(m) }]);
          if (!drop && (!touch || (m.reasonEl && spaceKey(m.reasonWas) !== reasonOf(m)))) self.learnReason(reasonKind(m.sign), reasonOf(m));
          reviewed = true;
        } else if (m.kind === 'addtag' || m.kind === 'createtag' || m.kind === 'removetag' || m.kind === 'addperf' || m.kind === 'createperf' || m.kind === 'removeperf') {
          var isTag = /tag$/.test(m.kind), list2 = isTag ? tagIds : perfIds, inKey = isTag ? 'tag_ids' : 'performer_ids';
          if (/^(add|create)/.test(m.kind)) list2.push(m.refId); else list2.splice(list2.indexOf(m.refId), 1);
          if (!hasOwn(back, inKey)) back[inKey] = ids(isTag ? now.tags : now.performers);
          input[inKey] = list2.slice();
        } else if (m.kind === 'recordtags') {
          recorded = m.record;
        } else if (m.kind === 'droptitle') {
          altOff.push(lowV);
        } else if (m.kind === 'addalt') {
          alts.push(m.value);
          akaTake(m);
        } else if (m.kind === 'addaltstudio') {
          altSt.push(m.value);
        } else if (m.input === 'urls') {
          if (m.kind === 'addurl') urls.push(m.value); else if (m.kind === 'erase' || dup) urls.splice(at, 1); else urls[at] = m.value;
          input.urls = urls;
          back.urls = now.urls || [];
        } else {
          // A scene's studio is read as an object: its id put back.
          if (!hasOwn(back, m.input)) back[m.input] = m.input === 'studio_id' ? (now.studio ? String(now.studio.id) : null) : now[m.input] == null ? null : now[m.input];
          // The title taken, and without Scene Variants' postfix for its cut: never left among the alternate titles below.
          if (m.input === 'title') {
            akaTake(m);
            var tv = str(m.value);
            took = [tv.toLowerCase(), (m.postfix && tv.slice(-m.postfix.length) === m.postfix ? str(tv.slice(0, -m.postfix.length)) : tv).toLowerCase()];
          }
          // Keep Old Title: the title it had, without Scene Variants' postfix for its cut - not where it is the one taken, in another letter case.
          if (m.keepOld && m.keepOld.checked && m.input === 'title') {
            var was = str(now.title);
            if (m.postfix && was.slice(-m.postfix.length) === m.postfix) was = str(was.slice(0, -m.postfix.length));
            if (was && took.indexOf(was.toLowerCase()) === -1) { alts.push(was); m.keptOld = was; }
          }
          // Keep Old Studio: the studio it had, as "Name [id]" in the alternate studios.
          var newSt = m.kind === 'createstudio' ? m.refId : m.value;
          if (m.keepOld && m.keepOld.checked && m.input === 'studio_id' && now.studio && String(now.studio.id) !== String(newSt)) {
            altSt.push(altStudioLine(now.studio.name, now.studio.id));
            m.keptOldStudio = now.studio.name;
          }
          input[m.input] = cur[m.input] = newSt;
        }
        if (m.dropPin) {
          var left = withoutPin(list, provider, m.dropPin);
          if (left) { list = left; reviewed = true; } else m.pinGone = true;
        }
        // A year alone set while the box's date still differs: the review that holds the line, with its reason.
        if (m.addPin) { list = list.concat([{ box: provider, sign: m.addPin.sign, url: m.addPin.value, date: today(), reason: reasonOf(m) }]); reviewed = true; self.learnReason('fields', reasonOf(m)); }
        wrote.push(m);
        // A studio taken is said by its name, its id after: the record's value is the id alone.
        var stTook = m.kind === 'takefield' && m.input === 'studio_id' ? (m.line.d.orig || m.line.d).mine : null;
        said.push(m.silent || riding ? '' : SCENE_SAID[m.kind] ? sceneSaid(m, self.box.name, provider) : m.official ? 'its recorded name, "' + m.value + '", dated today in "' + FIELD + '".' : REVIEW_KINDS[m.kind] ? (touch ? 'the review of ' + (m.sign === 'desc' || (/^f\+?:/.test(m.sign) && PRINTED_FIELDS[m.sign.slice(m.sign.indexOf(':') + 1)])
          ? 'its ' + pinLabel(m).toLowerCase() : '"' + m.value + '"') + ' dated today' + (m.reasonEl && spaceKey(m.reasonWas) !== reasonOf(m)
            ? (reasonOf(m) ? ', its reason now "' + reasonOf(m) + '"' : ', its reason taken off') : '') : m.kind === 'keepimage' ? 'its own image kept, unlike ' + self.box.name + '\'s "' + m.value + '"' :
          m.kind === 'keepdesc' ? 'its own description kept' + (m.empty ? ' empty' : '') + ', unlike ' + self.box.name + '\'s' :
          m.kind === 'keepalias' ? 'the alias "' + m.value + '" kept as only here' :
          m.kind === 'keepfield' && m.empty ? 'its ' + m.fieldLabel.toLowerCase() + ' kept empty, unlike ' + self.box.name + '\'s' :
          m.kind === 'keepfield' && m.only ? 'its own ' + m.fieldLabel.toLowerCase() + ', "' + m.from + '", kept as only here' :
          m.kind === 'keepfield' ? 'its own ' + m.fieldLabel.toLowerCase() + ', "' + m.from + '", kept unlike ' + self.box.name + '\'s' :
          m.kind === 'dismissalias' ? 'the alias "' + m.value + '" dismissed as only on ' + self.box.name :
          m.kind === 'keeptitle' ? 'the alternate title "' + m.value + '" kept as only here' :
          '"' + m.value + '" ' + (m.kind === 'validate' ? 'validated as only here' : m.kind === 'dismiss' ? 'dismissed as only on ' + self.box.name
            : 'review dropped')) + (!touch && !drop && reasonOf(m) && !badReason(reasonOf(m)) ? REASON_SAID + reasonOf(m) + '"' : '') + '.'
          : m.kind === 'addurl' ? '"' + m.value + '" added to its URLs.' : m.kind === 'erase' ? '"' + m.value + '" taken off its URLs.'
          : dup ? '"' + m.from + '" taken off its URLs: "' + m.value + '" is there too.' : m.kind === 'takeurl' ? '"' + m.from + '" replaced by "' + m.value + '".'
          : m.kind === 'createstudio' ? 'Studio set to "' + m.value + '" [' + m.refId + '], ' + (m.made ? 'made now.' : 'made by then.') +
            (m.keptOldStudio ? ' The old studio, "' + m.keptOldStudio + '", kept as an alternate studio.' : '')
          : m.kind === 'addalt' ? '"' + m.value + '" added to its alternate titles.' + (m.akaTook ? ' The "' + akaName() + ':" block taken out of its details, its ' + plural(m.akaTook, 'title') + ' in its alternate titles.' : '')
          : m.kind === 'addaltstudio' ? '"' + m.value + '" added to its alternate studios.'
          : m.kind === 'droptitle' ? '"' + m.value + '" taken off its alternate titles.'
          : m.kind === 'erasefield' ? m.fieldLabel + ' emptied: it was "' + m.from + '".'
          : m.fieldLabel + ' set to "' + str(stTook ? stTook.name : m.value) + '"' + (stTook ? ' [' + stTook.id + ']' : '') + '.' + (m.keptOld ? ' The old title, "' + m.keptOld + '", kept as an alternate title.' : '') +
            (m.akaTook ? ' The "' + akaName() + ':" block taken out of its details, its ' + plural(m.akaTook, 'title') + ' in its alternate titles.' : '') +
            (m.keptOldStudio ? ' The old studio, "' + m.keptOldStudio + '", kept as an alternate studio.' : ''));
        if (m.dropPin && said[said.length - 1]) said[said.length - 1] += m.pinGone ? ' Its review was gone already.' : ' Its review taken off.';
        if (m.addPin && said[said.length - 1]) said[said.length - 1] += ' Kept so with a review, ' + self.box.name + '\'s being "' + m.addPin.value + '".';
      });
      if (!wrote.length) return 0;
      var altNow = altTitlesOf(cf[ALT_TITLES]), altNew = altNow.slice();
      alts.forEach(function (a) { if (altNew.indexOf(a) === -1) altNew.push(a); });
      if (altOff.length) altNew = altNew.filter(function (a) { return altOff.indexOf(spaceKey(a).toLowerCase()) === -1; });
      // A Take of the title: the title it sets taken off the alternate titles in this one write, in any letter case, with or without
      // the postfix - as a Take of the studio swaps the two studios (the user, 2026-11-09: "a save that sets a title take it off the
      // list in the same write").
      if (took) altNew = altNew.filter(function (a) { return took.indexOf(a.toLowerCase()) === -1; });
      var altPut = altNew.join('\n') !== altNow.join('\n');
      // The alternate studios: those added, by id, and never the scene's own studio as this write leaves it - a Take of one held there
      // swaps the two in this one write.
      var stNow = altStudiosOf(cf[ALT_STUDIOS]), stNew = stNow.slice(), mainSt = hasOwn(input, 'studio_id') ? String(input.studio_id || '') : '';
      altSt.forEach(function (a) { if (!stNew.some(function (x) { return altStudioId(x) === altStudioId(a); })) stNew.push(a); });
      if (mainSt) stNew = stNew.filter(function (x) { return altStudioId(x) !== mainSt; });
      var stPut = stNew.join('\n') !== stNow.join('\n');
      if (reviewed || dated || recorded || altPut || stPut) {
        // Two fields in one custom_fields: Stash sets `partial` and then takes `remove` off, never one key in both
        // (`_StashApp/stash/pkg/sqlite/custom_fields.go:33-57`, `:77-82`).
        var patch = reviewed ? reviewPatch(cf, list, cur) : { input: {}, back: {} };
        if (dated) {
          (patch.input.partial = patch.input.partial || {})[FIELD] = officialText(offMap, offDates);
          (patch.back.partial = patch.back.partial || {})[FIELD] = cf[FIELD];
        }
        // The box's entry on a scene: this box's dated today, another box's kept as read; its lines in 0.43's lists taken off, a list
        // left empty removed.
        if (recorded) {
          var entryMap = officialEntryOf(cf[OFFICIAL_ENTRY]).map, put = { recorded: today() };
          Object.keys(recorded).forEach(function (rk) { put[rk] = recorded[rk]; });
          entryMap[provider] = put;
          (patch.input.partial = patch.input.partial || {})[OFFICIAL_ENTRY] = JSON.stringify(entryMap);
          if (hasOwn(cf, OFFICIAL_ENTRY)) (patch.back.partial = patch.back.partial || {})[OFFICIAL_ENTRY] = cf[OFFICIAL_ENTRY];
          else (patch.back.remove = patch.back.remove || []).push(OFFICIAL_ENTRY);
          [OFFICIAL_TAGS, OFFICIAL_PERFS].forEach(function (lk) {
            var o = officialListsOf(cf[lk]);
            if (!o.map[provider]) return;
            delete o.map[provider];
            var txt = officialListsText(o.map, o.rest);
            if (txt) patch.input.partial[lk] = txt; else (patch.input.remove = patch.input.remove || []).push(lk);
            (patch.back.partial = patch.back.partial || {})[lk] = cf[lk];
          });
        }
        if (altPut) {
          if (altNew.length) (patch.input.partial = patch.input.partial || {})[ALT_TITLES] = altNew.join('\n');
          else (patch.input.remove = patch.input.remove || []).push(ALT_TITLES);
          if (hasOwn(cf, ALT_TITLES)) (patch.back.partial = patch.back.partial || {})[ALT_TITLES] = cf[ALT_TITLES];
          else (patch.back.remove = patch.back.remove || []).push(ALT_TITLES);
        }
        if (stPut) {
          if (stNew.length) (patch.input.partial = patch.input.partial || {})[ALT_STUDIOS] = stNew.join('\n');
          else (patch.input.remove = patch.input.remove || []).push(ALT_STUDIOS);
          if (hasOwn(cf, ALT_STUDIOS)) (patch.back.partial = patch.back.partial || {})[ALT_STUDIOS] = cf[ALT_STUDIOS];
          else (patch.back.remove = patch.back.remove || []).push(ALT_STUDIOS);
        }
        input.custom_fields = patch.input;
        back.custom_fields = patch.back;
      }
      return gqlRequest('mutation SBSWrite($input: ' + t.input + '!) { ' + t.update + '(input: $input) { id } }', { input: input }).then(function () {
        pass.add(t.key, id, e.name, input, back);
        wrote.forEach(function (m, i) {
          self.doneLine(m);
          if (m.kind === 'updatereview') self.ageTouched(m.line);
          if (m.official) mates(m, true);
          if (said[i]) self.msg(REVIEW_KINDS[m.kind] ? 'REVIEW' : 'FIELD', label + ': ' + said[i]);
        });
        late.forEach(function (m) {
          self.doneLine(m);
          self.msg('SKIP', label + ': left alone - another of its lines set its ' + m.fieldLabel.toLowerCase() + ' in the same write.');
        });
        return wrote.length;
      });
    }).then(null, function (err) {
      self.msg('ERROR', label + ': ' + (wrote.length > 1 ? plural(wrote.length, 'change') + ' could not be written' : wrote.length && REVIEW_KINDS[wrote[0].kind]
        ? 'the review of "' + wrote[0].value + '" could not be written' : (ms[0].fieldLabel || (t.scenes ? 'the change' : 'the URL')) + ' could not be set') + ': ' + (err && err.message ? err.message : String(err)));
      return 0;
    });
  };
  // Create Tag's tag (the user, 2026-11-05: "If tag does not exist, offer to create a new one (unticked)"): made once an Apply, linked to
  // the box's, whichever scene asks first - another scene's line waits for it and takes it; one of that name there by then, made by
  // any hand, is taken, never made twice (Stash refuses a second tag of a name). Resolves `{ id, made }`.
  Run.prototype.tagFor = function (m, pass) {
    var self = this, k = spaceKey(m.value).toLowerCase(), made = this.madeTags = this.madeTags || {};
    if (made[k]) return made[k];
    made[k] = gqlRequest('query SBSTagByName($n: String!) { findTags(tag_filter: { name: { value: $n, modifier: EQUALS } }, filter: { per_page: -1 }) { tags { id name } } }',
      { n: m.value }).then(function (d) {
      var hit = (((d || {}).findTags || {}).tags || []).filter(function (x) { return spaceKey(x.name).toLowerCase() === k; })[0];
      if (hit) return { id: String(hit.id), made: false };
      return gqlRequest('mutation SBSTagCreate($input: TagCreateInput!) { tagCreate(input: $input) { id } }',
        { input: { name: m.value, stash_ids: [{ endpoint: self.box.endpoint, stash_id: m.sid }] } }).then(function (r) {
        var nid = String((((r || {}).tagCreate) || {}).id || '');
        if (!nid) throw new Error('Stash answered no id');
        pass.entries([{ type: 'tags', id: nid, name: m.value, action: 'create' }]);
        self.msg('CREATE', 'Tag "' + m.value + '" [' + nid + '] made, linked to ' + self.box.name + '\'s ' + m.sid + '.');
        return { id: nid, made: true };
      });
    });
    made[k].then(null, function () { delete made[k]; });
    return made[k];
  };
  // Create Studio's and Create Performer's entity (the user, 2026-11-07: "offer to create missing studios (with parent), or performers and
  // add them to scene"): made once an Apply from the box's entry, as Stash's Tagger makes one, linked to it - whichever scene asks first,
  // the others wait and take it. One linked to it here by then is taken, made by any hand; a studio of its name or alias too, as Stash
  // refuses a second (`pkg/studio/validate.go`) - never a performer by name, who may be another person. A studio's parent found or made
  // the same way, without a parent of its own, as the Tagger's (`StashSearchResult.tsx`). Resolves `{ id, made, name }`.
  // Link Performer's write: the box's stash-id added to the performer of the same name on the scene, read again first - once an
  // Apply, however many scenes ask. Rejects with why it is left: linked to the box by now, another performer linked to the entry,
  // gone, or renamed.
  Run.prototype.linkFor = function (m, pass) {
    var self = this, box = this.box, sid = String(m.sid).toLowerCase(), id = String(m.refId), key = 'link:' + id + ':' + sid;
    var made = this.madeEnts = this.madeEnts || {};
    if (made[key]) return made[key];
    made[key] = gqlRequest('query SBSLinkRead($e: String!, $s: String!, $id: ID!) { findPerformers(performer_filter: { stash_id_endpoint: { endpoint: $e, stash_id: $s, ' +
      'modifier: EQUALS } }, filter: { per_page: -1 }) { performers { id name } } findPerformer(id: $id) { id name stash_ids { endpoint stash_id updated_at } } }',
      { e: box.endpoint, s: sid, id: id }).then(function (d) {
      var held = ((d || {}).findPerformers || {}).performers || [], p = (d || {}).findPerformer;
      if (held.some(function (x) { return String(x.id) === id; })) throw new Error('linked to it already');
      if (held.length) throw new Error('performer "' + held[0].name + '" [' + held[0].id + '] here is linked to that entry by now');
      if (!p) throw new Error('gone already');
      if (spaceKey(str(p.name)).toLowerCase() !== spaceKey(m.value).toLowerCase()) throw new Error('renamed since to "' + p.name + '"');
      var was = (p.stash_ids || []).map(function (x) { return { endpoint: x.endpoint, stash_id: x.stash_id, updated_at: x.updated_at }; });
      if (was.some(function (x) { return providerOf({ endpoint: x.endpoint }) === providerOf(box); })) throw new Error('linked to another entry of ' + box.name + ' by now');
      var input = { id: id, stash_ids: was.concat([{ endpoint: box.endpoint, stash_id: sid }]) }, back = { id: id, stash_ids: was };
      return gqlRequest('mutation SBSLink($input: PerformerUpdateInput!) { performerUpdate(input: $input) { id } }', { input: input }).then(function () {
        pass.add('performers', id, p.name, input, back, { stashIds: true });
        self.msg('FIELD', 'Performer "' + p.name + '" [' + id + ']: linked to ' + box.name + '\'s entry ' + sid + ', of the same name.');
        return { id: id, linked: true };
      });
    });
    made[key].then(null, function () { delete made[key]; });
    return made[key];
  };
  Run.prototype.madeFor = function (type, sid, name, pass, withParent) {
    var self = this, t = TYPE_BY[type], box = this.box, studio = type === 'studios', key = type + ':' + String(sid).toLowerCase();
    var made = this.madeEnts = this.madeEnts || {};
    if (made[key]) return made[key];
    var hitOf = function (d, find, list, ok) {
      var h = (((d || {})[find] || {})[list] || []).filter(ok)[0];
      return h ? { id: String(h.id), made: false, name: h.name } : null;
    };
    made[key] = gqlRequest('query SBSMadeByLink($e: String!, $s: String!) { ' + t.find + '(' + t.filter + ': { stash_id_endpoint: { endpoint: $e, stash_id: $s, ' +
      'modifier: EQUALS } }, filter: { per_page: -1 }) { ' + t.list + ' { id name } } }', { e: box.endpoint, s: String(sid) }).then(function (d) {
      var hit = hitOf(d, t.find, t.list, function () { return true; }), k = spaceKey(name).toLowerCase();
      if (hit || !studio) return hit;
      return gqlRequest('query SBSStudioByName($n: String!) { findStudios(studio_filter: { name: { value: $n, modifier: EQUALS }, OR: { aliases: { value: $n, ' +
        'modifier: EQUALS } } }, filter: { per_page: -1 }) { studios { id name aliases } } }', { n: name }).then(function (d2) {
        return hitOf(d2, 'findStudios', 'studios', function (x) { return [x.name].concat(x.aliases || []).some(function (v) { return spaceKey(v).toLowerCase() === k; }); });
      });
    }).then(function (hit) {
      if (hit) return hit;
      return boxRequest(box, 'query SBSMake { e0: ' + t.remote + '(id: ' + JSON.stringify(String(sid)) + ') { ' + t.remoteSel + (studio ? '' : ' images { url }') + ' } }').then(function (data) {
        var r = data && data.e0;
        if (!r || r.deleted) throw new Error(box.name + (r ? ' has deleted its entry ' : ' has no entry ') + sid);
        var parent = studio && withParent && r.parent ? self.madeFor('studios', r.parent.id, str(r.parent.name), pass, false) : Promise.resolve(null);
        return parent.then(function (p) {
          var input = studio ? studioInput(r) : performerInput(r);
          input.stash_ids = [{ endpoint: box.endpoint, stash_id: String(sid) }];
          if (p) input.parent_id = p.id;
          var op = studio ? 'studioCreate' : 'performerCreate';
          return gqlRequest('mutation SBSMake($input: ' + (studio ? 'StudioCreateInput' : 'PerformerCreateInput') + '!) { ' + op + '(input: $input) { id } }', { input: input }).then(function (res) {
            var nid = String((((res || {})[op]) || {}).id || '');
            if (!nid) throw new Error('Stash answered no id');
            pass.entries([{ type: type, id: nid, name: input.name, action: 'create' }]);
            self.msg('CREATE', t.label + ' "' + input.name + '" [' + nid + '] made from ' + box.name + '\'s entry, linked to its ' + sid +
              (p ? ', under "' + p.name + '" [' + p.id + ']' : '') + '.');
            return { id: nid, made: true, name: input.name };
          });
        });
      });
    });
    made[key].then(null, function () { delete made[key]; });
    return made[key];
  };
  // A stash-box studio or performer as Stash's create takes it: what the compare maps (`STUDIO_FIELDS`, `PERFORMER_FIELDS`), its first image.
  function firstImage(r, input) {
    var img = (r.images || [])[0];
    if (img && img.url) input.image = img.url;
    return input;
  }
  function studioInput(r) {
    return firstImage(r, { name: str(r.name), aliases: aliasesOf(r.aliases, r.name), urls: (r.urls || []).map(function (u) { return u.url; }) });
  }
  function performerInput(r) {
    var input = { name: str(r.name), alias_list: aliasesOf(r.aliases, r.name), urls: (r.urls || []).map(function (u) { return u.url; }) };
    if (str(r.disambiguation)) input.disambiguation = str(r.disambiguation);
    PERFORMER_FIELDS.forEach(function (f) {
      var v = f.input && !f.list ? f.there(r) : null;
      if (v !== null && v !== undefined && v !== '') input[f.input] = f.input === 'height_cm' ? Number(v) : String(v);
    });
    return firstImage(r, input);
  }
  // An entity's own two fields written tidy, read again first. Resolves true when it wrote.
  Run.prototype.cfTidyOne = function (m, pass) {
    var self = this, t = m.entry.t, e = m.entry.e, id = String(e.id), label = typed(t, e) + ' [' + id + ']';
    return readIds('query SBSRecordRead($ids: [ID!]) { ' + t.find + '(ids: $ids, filter: { per_page: -1 }) { ' + t.list + ' { id ' + (t.scenes ? 'name: title' : 'name') + ' custom_fields } } }',
      [id]).then(function (res) {
      var now = ((((res || {})[t.find]) || {})[t.list] || [])[0];
      if (!now) { self.msg('SKIP', label + ': left alone - gone already.'); return false; }
      var cf = now.custom_fields || {}, part = cfTidy(cf), old = {};
      if (!Object.keys(part).length) return false;
      Object.keys(part).forEach(function (k) { old[k] = cf[k]; });
      var input = { id: id, custom_fields: { partial: part } }, back = { id: id, custom_fields: { partial: old } };
      return gqlRequest('mutation SBSTidy($input: ' + t.input + '!) { ' + t.update + '(input: $input) { id } }', { input: input }).then(function () {
        pass.add(t.key, id, e.name, input, back);
        self.msg('RECORD', label + ': ' + Object.keys(part).map(function (k) { return '"' + k + '"'; }).join(' and ') + ' written without extra spaces.');
        return true;
      });
    }).then(null, function (err) {
      self.msg('ERROR', label + ': its fields could not be tidied: ' + (err && err.message ? err.message : String(err)));
      return false;
    });
  };
  // COMPAT: a record holding no entry id (since Stash-Box Sync 0.63.15); remove when the first drop with this plugin is cut.
  // A record given the id of the entry its values matched, read again first: its values and date kept, another box's untouched; one
  // changed since the compare - rewritten, given an id, or gone - left alone. Resolves true when it wrote.
  Run.prototype.recIdOne = function (m, pass) {
    var self = this, t = m.entry.t, e = m.entry.e, id = String(e.id), label = typed(t, e) + ' [' + id + ']', provider = providerOf(this.box);
    var was = JSON.stringify(officialEntryOf((e.custom_fields || {})[OFFICIAL_ENTRY]).map[provider]);
    return readIds('query SBSRecordRead($ids: [ID!]) { ' + t.find + '(ids: $ids, filter: { per_page: -1 }) { ' + t.list + ' { id ' + (t.scenes ? 'name: title' : 'name') + ' custom_fields } } }',
      [id]).then(function (res) {
      var now = ((((res || {})[t.find]) || {})[t.list] || [])[0];
      if (!now) { self.msg('SKIP', label + ': left alone - gone already.'); return false; }
      var cf = now.custom_fields || {}, ent = officialEntryOf(cf[OFFICIAL_ENTRY]), rec = ent.map[provider];
      if (ent.bad || !rec || typeof rec !== 'object' || rec.id || JSON.stringify(rec) !== was) return false;
      rec.id = m.id;
      var input = { id: id, custom_fields: { partial: {} } }, back = { id: id, custom_fields: { partial: {} } };
      input.custom_fields.partial[OFFICIAL_ENTRY] = JSON.stringify(ent.map);
      back.custom_fields.partial[OFFICIAL_ENTRY] = cf[OFFICIAL_ENTRY];
      return gqlRequest('mutation SBSRecordId($input: ' + t.input + '!) { ' + t.update + '(input: $input) { id } }', { input: input }).then(function () {
        pass.add(t.key, id, e.name || e.title, input, back);
        self.msg('RECORD', label + ': its record of ' + self.box.name + '\'s entry given the entry\'s id, ' + m.id + '.');
        return true;
      });
    }).then(null, function (err) {
      self.msg('ERROR', label + ': its record could not be given its entry\'s id: ' + (err && err.message ? err.message : String(err)));
      return false;
    });
  };
  // One studio's image or scene's cover: read again, the old picture kept as a data URL for the undo (unreadable, nothing is
  // written), the stash-box's set by its address, the new one read back for the history. Resolves true when it wrote.
  Run.prototype.imageOne = function (m, pass) {
    var self = this, t = m.entry.t, e = m.entry.e, id = String(e.id), label = typed(t, e) + ' [' + id + ']', key = t.scenes ? 'cover_image' : 'image';
    var read = function () {
      return readIds('query SBSImageRead($ids: [ID!]) { ' + t.find + '(ids: $ids, filter: { per_page: -1 }) { ' + t.list + ' { id ' +
        (t.scenes ? 'name: title paths { screenshot }' : 'name image_path') + ' custom_fields } } }', [id]).then(function (res) {
        var x = ((((res || {})[t.find]) || {})[t.list] || [])[0];
        if (x && t.scenes) x.image_path = (x.paths || {}).screenshot || '';
        return x;
      });
    };
    return read().then(function (now) {
      var why = !now ? 'gone already' : !t.scenes && now.name !== e.name ? 'renamed since to "' + now.name + '"' : '';
      if (!why && m.line.d.kind === 'missing' && hasImageHere(now)) why = 'it has an image by now';
      if (why) { self.doneLine(m); self.msg('SKIP', label + ': left alone - ' + why + '.'); return false; }
      // On a Reviewed line, its review taken off in the same write.
      var input = { id: id }, patch = null, left = m.dropPin && withoutPin(reviewsOf(now.custom_fields, now), providerOf(self.box), m.dropPin);
      input[key] = m.value;
      if (left) { patch = reviewPatch(now.custom_fields || {}, left, now); input.custom_fields = patch.input; } else if (m.dropPin) m.pinGone = true;
      return C.pictureData(hasImageHere(now) ? now.image_path : null).then(function (before) {
        return gqlRequest('mutation SBSImage($input: ' + t.input + '!) { ' + t.update + '(input: $input) { id } }', { input: input })
          .then(function () {
            self.doneLine(m);
            // Read back for the history; unreadable, the entry holds none and its undo says the picture changed since.
            return read().then(function (after) { return C.pictureData(after && hasImageHere(after) ? after.image_path : null); })
              .then(null, function () { return null; }).then(function (after) {
                var did = { id: id }, undo = { id: id };
                did[key] = after;
                undo[key] = before;
                if (patch) { did.custom_fields = patch.input; undo.custom_fields = patch.back; }
                pass.add(t.key, id, e.name, did, undo, { pictures: true });
                self.msg('FIELD', label + ': image taken from ' + self.box.name + ' (' + m.value + ').' +
                  (m.dropPin ? m.pinGone ? ' Its review was gone already.' : ' Its review taken off.' : ''));
                return true;
              });
          });
      });
    }).then(null, function (err) {
      self.msg('ERROR', label + ': the image could not be taken: ' + (err && err.message ? err.message : String(err)));
      return false;
    });
  };
  // A line's actions settle together: a URL validated is not erased too, one dismissed is not added.
  // Drop Stale Name: this stash-box's entry taken off the official-names field, the others kept with their dates.
  Run.prototype.unofficialOne = function (m, pass) {
    var self = this, t = m.entry.t, e = m.entry.e, id = String(e.id), label = typed(t, e) + ' [' + id + ']', provider = providerOf(this.box);
    return readIds('query SBSRecordRead($ids: [ID!]) { ' + t.find + '(ids: $ids, filter: { per_page: -1 }) { ' + t.list + ' { id ' + (t.scenes ? 'name: title' : 'name') + ' custom_fields } } }',
      [id]).then(function (res) {
      var now = ((((res || {})[t.find]) || {})[t.list] || [])[0];
      var cf = (now && now.custom_fields) || {}, map = officialOf(cf[FIELD]);
      var why = !now ? 'gone already' : map[provider] === undefined ? 'its ' + provider + ' entry is gone already'
        : spaceKey(map[provider]) !== spaceKey(m.value) ? 'its ' + provider + ' entry is "' + map[provider] + '" by now' : '';
      if (why) { self.doneLine(m); self.msg('SKIP', label + ': left alone - ' + why + '.'); return false; }
      var patch = officialPatch(cf, provider), input = { id: id, custom_fields: patch.input }, back = { id: id, custom_fields: patch.back };
      return gqlRequest('mutation SBSOfficial($input: ' + t.input + '!) { ' + t.update + '(input: $input) { id } }', { input: input }).then(function () {
        self.doneLine(m);
        pass.add(t.key, id, e.name, input, back);
        self.msg('RECORD', label + ': the stale official name "' + m.value + '" dropped.');
        return true;
      });
    }).then(null, function (err) {
      self.msg('ERROR', label + ': the official name "' + m.value + '" could not be dropped: ' + (err && err.message ? err.message : String(err)));
      return false;
    });
  };
  // The line's own actions, from its entity's (`entry.recs`): over the whole list, once a write, it cost a run of
  // tens of thousands of writes minutes. Marked Done at once, as the footer's refresh leaves the lines alone in a run.
  // Record Covers (the user, 2026-11-09: "c. one bulk automatic 'Record Covers'"): every scene whose record of this box holds no
  // cover fingerprint, the compare having read the box's cover - one press covers them all, as Validate the Site does a site: two
  // presses, each scene read again, one Undo History run. Nothing else in a record changes.
  Run.prototype.drawCovers = function () {
    var self = this, n = (this.covers || []).length;
    if (!n) return;
    this.msg('INFO', plural(n, 'scene') + ' hold a record of ' + this.box.name + ' kept before covers were, so no cover outline in the Edit tab: Record ' +
      'Covers adds each cover\'s fingerprint, the compare having read it.');
    var wrap = el('div', 'sbs-covers');
    wrap.appendChild(el('span', 'sbs-coverstext', 'Covers not recorded: ' + plural(n, 'scene') + ' whose record of ' + this.box.name + ' holds no cover fingerprint '));
    var b = wrap.appendChild(button('Record Covers' + C.pressDots('all'), 'sbs-recordbtn'));
    paintButton(b, PLUGIN_BTN_VARIANT);
    b.title = '# Add the cover fingerprint the compare read to **' + C.tipEsc(this.box.name) + '**\'s record on every one of these scenes\n' +
      'So the Edit tab outlines a matching cover - its other fields, and another stash-box\'s record, kept as they are.\n---\n' +
      (C.asks('all') ? 'Asks for a second press \u00b7 each' : 'Each') + ' scene is read again first \u00b7 one Undo History run.';
    b.addEventListener('click', function () { self.pressNow(b, 'all', function () { return self.covers.filter(function (m) { return !m.done; }); }); });
    this.siteBtns.push({ btn: b, covers: true, label: 'Record Covers' });
    this.listEl.insertBefore(wrap, this.listEl.firstChild);
  };
  // One scene's cover fingerprint put in this box's record: read again, the record as it is now with `cover` added. A record gone,
  // unreadable or holding a cover by now is left alone, said; a write that fails leaves the scene open for the next press.
  Run.prototype.coverOne = function (m, pass) {
    var self = this, t = m.entry.t, e = m.entry.e, id = String(e.id), label = typed(t, e) + ' [' + id + ']', provider = providerOf(this.box);
    return readIds('query SBSCoverRead($ids: [ID!]) { findScenes(ids: $ids, filter: { per_page: -1 }) { scenes { id name: title custom_fields } } }',
      [id]).then(function (res) {
      var now = ((((res || {}).findScenes) || {}).scenes || [])[0], cf = now ? now.custom_fields || {} : {}, ent = officialEntryOf(cf[OFFICIAL_ENTRY]), rec = ent.map[provider];
      var why = !now ? 'gone already' : ent.bad ? '"' + OFFICIAL_ENTRY + '" holds text that is no record, kept as it is'
        : !rec || typeof rec !== 'object' ? 'its record of ' + self.box.name + ' is gone' : hexBits(rec.cover) ? 'its record holds a cover already' : '';
      if (why) { self.doneLine(m); self.msg('SKIP', label + ': left alone - ' + why + '.'); return false; }
      rec.cover = m.cover;
      var input = { id: id, custom_fields: { partial: {} } }, back = { id: id, custom_fields: { partial: {} } };
      input.custom_fields.partial[OFFICIAL_ENTRY] = JSON.stringify(ent.map);
      back.custom_fields.partial[OFFICIAL_ENTRY] = cf[OFFICIAL_ENTRY];
      return gqlRequest('mutation SBSCover($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }', { input: input }).then(function () {
        pass.add(t.key, id, e.name, input, back);
        self.doneLine(m);
        self.msg('RECORD', label + ': its cover\'s fingerprint added to ' + self.box.name + '\'s record in "' + OFFICIAL_ENTRY + '".');
        return true;
      });
    }).then(null, function (err) {
      self.msg('ERROR', label + ': its cover could not be recorded: ' + (err && err.message ? err.message : String(err)));
      return false;
    });
  };
  // A reason of a kind used, with when: `at` given for one read - a review's date, or the time it was kept here - and none for one
  // written now, which is kept in this browser too.
  // Words this plugin writes itself, never offered back as a reason - a placeholder date's prefill, and the markers a review keeps in
  // its reason, kept empty and the older Reviewed action's - as the assist's are not (`INHERIT_RE`; the user, 2026-11-11: "do the
  // synthecized Reasons add to the LRU? I would expect not since it's not a manual entry"; "Go ahead").
  var MADE_REASON = new RegExp('^(Placeholder date on |' + reEscape(KEPT_EMPTY) + '$|placeholder\\?$)');
  Run.prototype.learnReason = function (kind, reason, at) {
    var r = spaceKey(reason);
    if (!kind || !r || INHERIT_RE.test(r) || OWNED_RE.test(r) || MADE_REASON.test(r) || ownTime(r)) return;   // a time of its own scene: true there alone (H4)
    var now = at == null, when = now ? Date.now() : at;
    var all = this.reasonAt = this.reasonAt || {}, c = all[kind] = all[kind] || {};
    if (!hasOwn(c, r) || c[r] < when) c[r] = when;
    if (now) rememberReason(kind, r, when);
  };
  // A Reason box's list: its kind's reasons, the last used first, at most "Reasons kept", those holding what is typed.
  Run.prototype.reasonRows = function (kind, text) {
    var t = spaceKey(text).toLowerCase();
    return reasonsShown((this.reasonAt || {})[kind], reasonsKept()).filter(function (r) { return !t || r.toLowerCase().indexOf(t) !== -1; })
      .map(function (r) { return { value: r }; });
  };
  // Core's own list under the box, as the field and tag boxes have, never the browser's (the user, 2026-11-10: "1. Go ahead"): Chrome's
  // grew slow to answer after an Apply and a Rescan ("not related to the number of lines, but the content of the pulldown"), and typing
  // in a box with it open stalled the page twice as long as with none (`t-sbs-af-1110.js`). A pick goes in as typing would - `input`,
  // then `change`, which a Reason range reads.
  var SIZES_ITSELF = !!(window.CSS && typeof window.CSS.supports === 'function' && window.CSS.supports('field-sizing', 'content'));
  // A Reason box as wide as its reason where the browser has no `field-sizing` (the user, 2026-11-11: "I want to support users on
  // various platforms"): its `size`, from what it holds - after a write by script too (`reasonRange`, `keepClick`, a prefill).
  function reasonFit(box) {
    if (!SIZES_ITSELF && box) box.size = Math.max(20, String(box.value || '').length + 2);
  }
  Run.prototype.reasonList = function (box, kind) {
    // A mark typed: the box's border the Bad Result color, Apply leaving its line alone (`badReason`).
    box.addEventListener('input', function () { box.classList[badReason(box.value, box._sbsWas) ? 'add' : 'remove']('sbs-badreason'); });
    if (!SIZES_ITSELF) {
      box.addEventListener('input', function () { reasonFit(box); });
      setTimeout(function () { reasonFit(box); }, 0);   // after the prefill the line's drawing writes next
    }
    if (!kind) return;
    var self = this;
    C.suggestBox(box, function (text) { return self.reasonRows(kind, text); }, true, null, null, REASONS_MAX);
    box._sbsReasonKind = kind;
  };
  // A line's Reason box under it, for the actions `acts` names there: kept with the review they write, offered `kind`'s reasons.
  Run.prototype.reasonBox = function (l, entry, acts, kind, why) {
    var box = l.node.appendChild(el('input', 'sbs-reason text-input'));
    box.type = 'text';
    box.placeholder = REASON_PLACEHOLDER;
    box.maxLength = REASON_MAX;
    box.title = why + REASON_HOW + ' Optional.';
    (entry.recs || []).forEach(function (m) { if (m.line === l && acts.indexOf(m.kind) !== -1) m.reasonEl = box; });
    // The note already on the value its review would be about - one written in ᝯㄝₓ Annotator before any review - is that review's
    // reason: in the box to start (the user, 2026-11-16: "it nows offer to review the eye color but does not offer the existing note
    // as a reason"). A Keep keeps it as it is; edited, the note is the new text; emptied, the note is taken off.
    var note = lineNote(entry, l, acts);
    if (note) {
      box.value = note;
      box.title += '\n\nIts annotation now, in `' + NOTES + '`: "' + C.tipEsc(note) + '". A Keep keeps it; edited here, the annotation becomes the new text; emptied, it is taken off.';
    }
    this.reasonFor(l, box, entry);
    this.reasonList(box, kind);
    return box;
  };
  // The note on the value a line's review would be about (`reviewKey`), or ''.
  function lineNote(entry, l, acts) {
    var m = (entry.recs || []).filter(function (x) { return x.line === l && acts.indexOf(x.kind) !== -1 && x.sign; })[0], e = entry.e;
    var k = m && e ? reviewKey({ sign: m.sign, url: m.value }, e) : '';
    var n = k ? C.notesOf((e.custom_fields || {})[NOTES]).list.filter(function (x) { return x.key === k; })[0] : null;
    return n ? n.note : '';
  }
  Run.prototype.doneLine = function (m) {
    (m.entry.recs || [m]).forEach(function (x) { if (x === m || (m.line && x.line === m.line)) markDone(x); });
  };
  // Said at once: `sync` leaves the buttons alone while the dialog works.
  function markDone(x) {
    x.done = true;
    if (x.box) { setTick(x, false); x.box.disabled = true; }
    if (x.btn) { x.btn.disabled = true; setText(x.btn, 'Done'); }
    // Its line offers that action no more once every one of it there is written: the Actions strip counts what is left to do, and
    // Record Official Entry's stopped breathing (the user, 2026-11-16: "it was still showing up in the counters until I closed and
    // scanned again").
    var l = x.line;
    if (l && l.acts && !(x.entry.recs || []).some(function (y) { return y.line === l && y.kind === x.kind && !y.done; })) {
      l.acts = l.acts.filter(function (k) { return k !== x.kind; });
    }
  }
  // Every entity of `list` in turn, under one lease and one Undo History run; Stop after the one in flight.
  Run.prototype.record = function (list, quiet) {
    var self = this, box = this.box, written = 0, done = 0, since = Date.now(), summary = this.progressEl.textContent;
    this.state = 'recording';
    this.stopping = false;
    this.sync();
    var lease = C.lease(PLUGIN_ID, 'Stash-Box Sync (record)', LEASE_TTL_MS);
    var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Changes applied against ' + box.name });
    // Create Tag's tags, one a name this Apply, and Create Studio's and Create Performer's, one a box id: an Undo since may have
    // deleted one an earlier Apply made.
    this.madeTags = {};
    this.madeEnts = {};
    // Without asking: URL forms (Fix URL Forms Without Asking) and an alias's spaces at its ends.
    if (quiet) {
      var nUrl = list.filter(function (m) { return m.kind === 'takeurl'; }).length, nCf = list.filter(function (m) { return m.kind === 'tidycf'; }).length;
      var nId = list.filter(function (m) { return m.kind === 'recid'; }).length, nTrim = list.length - nUrl - nCf - nId;
      if (nUrl) {
        this.msg('INFO', 'Fixing ' + plural(nUrl, 'URL') + ' written otherwise than on ' + box.name + ' - http or https, a leading www., ' +
          'the site\'s case or a trailing / - to ' + box.name + '\'s form, in place, without asking: Fix URL Forms Without Asking is on in ' +
          'this plugin\'s settings. Undo takes them back.');
      }
      if (nTrim) this.msg('INFO', 'Tidying ' + plural(nTrim, 'alias', 'aliases') + ' stored with extra spaces - at an end, or several in a row - in place, without asking. ' +
        'Undo takes them back.');
      if (nCf) this.msg('INFO', 'Tidying the fields "' + REVIEWED + '" and "' + FIELD + '" of ' + plural(nCf, 'entity', 'entities') + ' holding values with extra spaces, ' +
        'without asking - every entry and date kept. Undo takes them back.');
      if (nId) this.msg('INFO', 'Giving the id of the entry compared to ' + plural(nId, 'record') + ' of ' + box.name + '\'s entry in "' + OFFICIAL_ENTRY +
        '" holding none, their values matching that entry, without asking - every value and date kept. Undo takes them back.');
    } else if (list.length > 1) this.msg('INFO', 'Applying ' + plural(list.length, 'change') + '.');
    // `RECORD_LANES` entities written at once - each one read again and written, two round trips to
    // Stash, so one after another 1,447 names took the user about 10 min (2026-10-16). An entity's own lines stay in one
    // lane, in order: two of them at once (two aliases) would each read the list before the other wrote.
    var groups = [], byEntity = {}, g = 0, lastDrawn = 0;
    // By entity, not by listed row: an entity with two links to the box is listed twice, and the lines written without
    // asking have no row.
    list.forEach(function (m) { var k = m.entry.t.key + ':' + m.entry.e.id; if (!byEntity[k]) groups.push(byEntity[k] = []); byEntity[k].push(m); });
    // The count after every write; the footer a few times a second, not once a write.
    // The count four times a second, not at every write: each new text lays the dialog out again.
    var trailing = null;
    function drawn(force) {
      // Skipped now, drawn at the quarter second: a write that stalls never leaves the count behind.
      if (!force && Date.now() - lastDrawn < 250) {
        if (!trailing) trailing = setTimeout(function () { trailing = null; if (self.state === 'recording') drawn(true); }, 250 - (Date.now() - lastDrawn));
        return;
      }
      // Changes to one entity alone - one scene's dialog - go out together, so a count would sit at 0 until the end: that entity
      // is named instead, and a single change says so too (the user, 2026-11-12: "for one scene only, there is not counting or
      // cursor during an apply, even though it takes a moment").
      if (groups.length === 1) {
        var e1 = list[0].entry;
        self.progressEl.textContent = (quiet ? 'Writing ' : 'Applying ') + plural(list.length, 'change') + ' to ' + e1.t.label.toLowerCase() + ' "' +
          (str(e1.e.name) || str(e1.e.title) || e1.e.id) + '"…';
      } else if (list.length > 1) {
        self.progressEl.textContent = (quiet ? 'Writing without asking' : 'Applying') + ': ' + done + ' of ' + list.length +
          (done ? ' - ' + aboutLeft((Date.now() - since) / done * (list.length - done)) : '') + '…';
      }
      lastDrawn = Date.now();
      self.sync();
    }
    // `ms`: one line, or an entity's run of `ONE_WRITE` lines, written together.
    function one(ms) {
      var m = ms[0];
      lease.renew();
      return (ONE_WRITE[m.kind] ? self.batchOne(ms, pass) : m.kind === 'usename' || m.kind === 'usedisamb' || m.kind === 'dropdisamb' ? self.nameOne(m, pass)
        : m.kind === 'mark' || m.kind === 'unmark' || m.kind === 'trimalias' || m.kind === 'drop' || m.kind === 'rejectalias' || m.kind === 'takealias' || m.kind === 'addmissing' || m.kind === 'split' ? self.aliasOne(m, pass)
        : m.kind === 'unofficial' ? self.unofficialOne(m, pass) : m.kind === 'takeimage' ? self.imageOne(m, pass) : m.kind === 'tidycf' ? self.cfTidyOne(m, pass)
        : m.kind === 'reccover' ? self.coverOne(m, pass) : m.kind === 'recid' ? self.recIdOne(m, pass)
        : self.recordOne(m, pass)).then(function (w) {
        written += w === true ? 1 : w || 0;
        done += ms.length;
        drawn(false);
      }, function (e) {
        // A writer's own error is logged by it; anything else ends only this line, never the run.
        done += ms.length;
        self.msg('ERROR', typed(m.entry.t, m.entry.e) + ' [' + m.entry.e.id + ']: ' + (e && e.message ? e.message : String(e)));
      });
    }
    function lane() {
      if (g >= groups.length || self.stopping || !self.alive) return Promise.resolve();
      var runs = [];
      groups[g++].forEach(function (m) {
        var last = runs[runs.length - 1];
        if (ONE_WRITE[m.kind] && last && ONE_WRITE[last[0].kind]) last.push(m); else runs.push([m]);
      });
      return runs.reduce(function (p, ms) {
        // Settled by a line-mate already (`doneLine`): counted, not written.
        return p.then(function () {
          var open = ms.filter(function (m) { if (m.done) done++; return !m.done; });
          return open.length && !self.stopping && self.alive ? one(open) : null;
        });
      }, Promise.resolve()).then(lane);
    }
    function next() {
      drawn(true);
      var lanes = [];
      for (var i = 0; i < Math.min(RECORD_LANES, groups.length); i++) lanes.push(lane());
      return Promise.all(lanes);
    }
    Promise.resolve().then(next).then(null, function (e) {
      self.msg('ERROR', 'The run stopped on an error: ' + (e && e.message ? e.message : String(e)));
    }).then(function () {
      lease.release();
      try { self.handRenames(); } catch (e) {
        self.msg('ERROR', 'The renames could not be handed to ᝯㄝₓ Entity Name Maintainer: ' + (e && e.message ? e.message : String(e)));
      }
      if (written) self.runs.push(pass.id);
      pass.finish().then(function (line) { if (line && self.alive) self.msg('INFO', line); });
      var left = list.length - done;
      if (list.length > 1 || quiet) {
        self.msg('INFO', (quiet ? 'Writing without asking ' : 'Apply ') + (left ? 'stopped: ' : 'finished: ') + plural(written, 'change') + ' written' +
          (left ? ', ' + left + ' not reached' : '') + '.');
      }
      self.progressEl.textContent = summary;
      self.state = 'listing';
      self.stopping = false;
      // What was written left its lines' actions (`markDone`), and a review dated today has changed age: the Actions strip, with its
      // Fields and Age rows, drawn again, its numbers and what it lists saying so.
      // `applyFilter` ends with `sync`, or its late draw does: one refresh either way.
      if (list.some(function (m) { return m.done; })) { self.drawActions(); self.applyFilter(); } else self.sync();
    });
  };
  // The open actions shown, of one kind or all - an entity's entry written once.
  Run.prototype.openActions = function (kind, onlyTicked) {
    var seen = {}, out = [];
    this.records.forEach(function (m) {
      if ((kind && m.kind !== kind) || m.done || (onlyTicked && !(m.box && m.box.checked))) return;
      if (m.line.node.style.display === 'none' || m.entry.node.style.display === 'none') return;
      if (m.kind === 'record' || m.kind === 'update' || m.official) {
        var k = (m.official ? 'o' : '') + m.entry.at;
        if (seen[k]) return;
        seen[k] = true;
      }
      out.push(m);
    });
    return out;
  };
  Run.prototype.pressKindAll = function (A) {
    var b = this.kindBtns[A.k];
    if (b.disabled) return;
    // An All button (Core's `pressTwice`), on the lines its first press counted.
    var open = this.openActions(A.k).filter(function (m) { return !m.empty; });
    if (!C.pressTwice(this, b, 'all', A.label.toLowerCase().replace(/ all$/, '') + ' all', String(open.length))) { this.sync(); return; }
    this.record(open);
  };
  // The ticked lines shown, one per entity. `live`: those lines, ticked, not done and shown, when the caller has them.
  Run.prototype.tickedRecords = function (live) {
    var seen = {}, out = [], recorded = {}, keptLine = [];
    live = live || this.records.filter(function (m) { return m.box && m.box.checked && !m.done && shownRec(m); });
    // An entity whose record is ticked: its Take Name as Alias is in the record already.
    // Ticking one of two rivals unticks the other; both ticked all the same, keeping wins: an entity whose record is ticked
    // keeps its name and disambiguation; a line whose Keep Image or Keep Description is ticked keeps it.
    live.forEach(function (m) {
      if (m.kind === 'record') recorded[m.entry.at] = true;
      if (m.kind === 'keepimage' || m.kind === 'keepdesc' || m.kind === 'dismiss') keptLine.push(m.line);
    });
    live.forEach(function (m) {
      if (m.kind === 'addalias' && recorded[m.entry.at]) return;
      if ((m.kind === 'usename' || m.kind === 'usedisamb' || m.kind === 'dropdisamb') && recorded[m.entry.at]) return;
      if ((m.kind === 'takeimage' || m.kind === 'takedesc' || m.kind === 'addurl') && keptLine.indexOf(m.line) !== -1) return;
      if (m.kind === 'record' || m.kind === 'update' || m.official) {
        var k = (m.official ? 'o' : '') + m.entry.at;
        if (seen[k]) return;
        seen[k] = true;
      }
      out.push(m);
    });
    return out;
  };
  // Select All and Select Keep All: every box shown, and of two rivals the one in the column asked for - neither Drop Review, whose
  // review a locked field never gets back, Keep All never a change of a kind that takes the box's value (Take Name on a Reviewed line, its rival not there). The
  // ones wanted carry the returned stamp (`_want`): an `indexOf` per box was 59,000 squared.
  Run.prototype.allTicks = function (open, keep) {
    var pool = {};
    open.forEach(function (m) { m._pool = pool; });
    open.forEach(function (m) {
      // A date says someone looked: never a bulk tick's to give.
      var ok = !m.noBulk && m.kind !== 'updatereview' && m.kind !== 'dropreview' && m.kind !== 'dropdisamb' && !m.empty && !m.dropPin && !(m.line.d && m.line.d.recordedDisamb) && (keep ? !!KEEP_KINDS[m.kind] || !RIVALS[m.kind] : !KEEP_KINDS[m.kind] || !rivalsOf(m, pool).length);
      if (ok) m._want = pool;
    });
    return pool;
  };
  Run.prototype.tickAll = function (on, keep) {
    if (this.state !== 'listing') return;
    var open = this.records.filter(function (m) {
      return m.box && !m.done && m.line.node.style.display !== 'none' && m.entry.node.style.display !== 'none';
    });
    var want = on ? this.allTicks(open, keep) : null;
    open.forEach(function (m) { setTick(m, !!want && m._want === want); });
    this.sync();
  };
  Run.prototype.pressRecordAll = function () {
    if (this.recordAllBtn.disabled) return;
    // Apply, an other write (Core's `pressTwice`), on as many lines as were ticked at its first press - the count the last
    // redraw made: a list of thousands is walked once a press and no more (the user, 2026-11-13).
    if (!C.pressTwice(this, this.recordAllBtn, 'write', 'apply', String(this.tickedN))) { this.sync(); return; }
    this.record(this.tickedRecords());
  };

  // Every run this dialog recorded, newest first, through Undo History's own undo.
  Run.prototype.undo = function () {
    if (this.undoBtn.disabled || !this.runs.length) return;
    var self = this, runs = this.runs.slice().reverse();
    this.runs = [];
    this.disarm();
    this.state = 'undoing';
    this.sync();
    this.msg('INFO', 'Undoing ' + plural(runs.length, 'run') + ' of this dialog from Undo History.');
    var made = 0, failed = 0, left = 0, J = coop().journal;
    var who = function (type, eid, name) { return (TYPE_BY[type] ? TYPE_BY[type].label : type) + ' "' + (name || '') + '" [' + eid + ']: '; };
    runs.reduce(function (p, id) {
      return p.then(function () {
        return J.entries(id).then(J.plan).then(function (plan) {
          plan.items.forEach(function (it) {
            if (it.status === 'ok') return;
            left++;
            self.msg('SKIP', who(it.entry.type, it.entry.eid, it.entry.name) + 'not undone - ' + it.reason + '.');
          });
          return J.undo(plan, function (kind, text, w) { self.msg(kind, (w ? who(w.type, w.id, w.name) : '') + text); }, {});
        }).then(function (res) {
          made += (res && res.written) || 0;
          failed += (res && res.failed) || 0;
          // Part of it failed: kept, so Undo here tries again what is not undone yet.
          if (res && res.failed) self.runs.unshift(id);
        }, function (err) {
          failed++;
          self.runs.unshift(id);
          self.msg('ERROR', 'An undo failed: ' + (err && err.message ? err.message : String(err)));
        });
      });
    }, Promise.resolve()).then(function () {
      self.state = 'listing';
      self.msg('INFO', 'Undo finished: ' + plural(made, 'entity', 'entities') + ' put back' + (left ? ', ' + left + ' not undone' : '') +
        (failed ? ', ' + plural(failed, 'failure') : '') + '. Rescan to compare again.');
      self.sync();
    });
  };

  // The field described in Custom Fields Bulk Editor's description store, as the siblings' are: only
  // where none is yet, and a failure says nothing.
  var FIELD_DESCRIPTION = 'The names a stash-box gives this performer, tag or studio, where this library names it otherwise: one ' +
    'entry per stash-box, as Box:"Name" 2026-10-16, a performer\'s disambiguation in square brackets after the name, a " in a name ' +
    'doubled, the day it was recorded after it. Read on performers, tags and studios only.\n\nRead and written by ' + PLUGIN_NAME +
    ' (SBS): its Keep Name sets an entry, and a name matching it is not listed as different.';
  var REVIEWED_DESCRIPTION = 'What of this performer, tag or studio was checked against a stash-box and kept as it is: one entry ' +
    'each, as Box:url+"https://..." 2026-10-16 for a URL only this library has, validated as wanted, Box:url-"https://..." for one only ' +
    'the stash-box has, dismissed, Box:image="<the stash-box\'s picture>" for a studio\'s image or a scene\'s cover kept unlike the stash-box\'s, or ' +
    'Box:description="<fingerprint>" for a tag description kept unlike its text; an optional reason in quotes after the date, a " in a ' +
    'value doubled; a scene\'s Box:tag-"Name" for a stash-box tag dismissed, tag+ for a linked tag kept only here, perf- and perf+ for its ' +
    'performers. Read on performers, tags, studios and scenes.\n\nRead and written by ' + PLUGIN_NAME + ' (SBS): Validate, Dismiss, Keep ' +
    'Image and Keep Description add an entry, and a line it matches is not listed while both sides stay as they were; ' +
    'one that no longer matches is listed as a stale review to drop.';
  var ENTRY_DESCRIPTION = 'Each stash-box\'s entry for this scene, performer, studio or tag as it was recorded, as JSON by stash-box: {"StashDB": {"recorded": "2026-11-05", ' +
    '"title": ..., "date", "code", "director", "details", "studio", "urls", "tags", "performers", "duration": {"official": its duration in seconds, where it has one}}. On a partial-duration scene, the entry of ' +
    'the scene it was cut from. On a performer, studio or tag, each field the compare compares under the name Stash\'s Edit tab gives it - "name", "aliases", "urls", ' +
    '"gender" and so on - and a studio\'s image as a fingerprint.\n\nWritten by ' + PLUGIN_NAME + ' (SBS): its Record Official Entry line, ticked whenever ' +
    'the stash-box\'s entry differs from the one recorded, which names what changed. The rings in the Edit tab are read from it, never ' +
    'from the stash-box, and Scene Variants shows a scene\'s duration in its Variants tab.';
  Run.prototype.describeField = function () {
    var self = this, api = (coop().api || {})[CFBE_ID];
    if (!api || typeof api.describeField !== 'function') return;
    [[FIELD, FIELD_DESCRIPTION], [REVIEWED, REVIEWED_DESCRIPTION], [OFFICIAL_ENTRY, ENTRY_DESCRIPTION]].forEach(function (f) {
      api.describeField(f[0], f[1]).then(function (outcome) {
        if (!self.alive) return;
        if (outcome === 'added') self.msg('INFO', 'Described the custom field "' + f[0] + '" in ' + CFBE_NAME + '\'s description store.');
        else if (outcome === 'queued') {
          self.msg('INFO', 'A description of the custom field "' + f[0] + '" is waiting for ' + CFBE_NAME + '\'s description store: ' +
            'open its "Manage Custom Field Descriptions and Locks..." and press Apply to file it.');
        }
      }, function () {});
    });
  };

  // While a run writes, its lines join the page once a second, together: one at every write laid the whole list out
  // again each time. Any other line goes in at once, after those waiting.
  // The Duration Diagnostic section, read only (the user, 2026-11-06: "Nothing recorded until you OK the log"; 2026-11-30: "How do I isolate
  // the mismatching durations?", "separate each category with collapse/expand buttons for each result type ... counts on each
  // expansion node", "Sort by decreasing percentage away", "the duration setting available live on the dialog directly (enabled by
  // tick on fist line)"): each linked scene's entry once, its fingerprints through `lengthFilter`, every scene read in one of
  // `LENGTH_GROUPS`. Drawn after the list; its summary above it with the compare's own lines; both in a copied log (`lengthsLog`).
  Run.prototype.lengthsReview = function (out) {
    var seen = {}, items = [], prov = providerOf(this.box);
    (out.linked || []).forEach(function (x) {
      // A block a scene, not an entry: two scenes of one entry each have a main file to judge. A partial-duration scene read by
      // Scene Variants' field is one too (the user, 2026-12-01: "I only see 2 Partial Duration in the green section ... Where is
      // teh rest?" - those still wearing their stash-id were the only ones listed).
      var key = x.e.id + ' ' + x.sid;
      if (!x.t.scenes || seen[key]) return;
      seen[key] = true;
      var r = resolveEntry(x.t, x.sid, out.remote[x.t.key]).target;
      if (r) items.push({ t: x.t, e: x.e, sid: String(r.id || x.sid), r: r, cut: !!x.partial && !x.e.fullTag, pins: reviewsOf(x.e.custom_fields, x.e), box: prov });
    });
    this.lenItems = items;
    this.lengthsDraw();
  };

  // The filter now: the six boxes' while Filter Here is ticked - an empty or unreadable one its default, as the settings dialog
  // reads it - else what is stored.
  Run.prototype.lengthNow = function () {
    var v = this.lenLive.on ? this.lenLive.v : null, raw = {};
    if (!v) return this.lengthLimits || lengthLimitsOf(null);
    LIMIT_KEYS.forEach(function (k, i) { raw[k] = v[i]; });
    return lengthLimitsOf(raw);
  };

  // The section drawn, or drawn again as the filter changes: the groups' counts set in place - Core flashes one that changed - and
  // the blocks of each open group put in anew. No scene read has a fingerprint: no section.
  Run.prototype.lengthsDraw = function () {
    var self = this, L = useDrift(this.lengthNow()), all = this.lenItems || [], name = this.box.name;   // the boxes' drifts color it
    var G = lengthGroups(all, L, !this.lenShowKept), hidden = G.hidden;
    if ((!G.fps && !(hidden && lengthGroups(all, L).fps)) || !this.listEl) { this.lenG = null; return; }
    this.lenG = G;
    this.lenL = L;
    if (!this.lenInfo || !this.lenInfo.parentNode) this.lenInfo = (this.topLog || this.listEl).appendChild(el('div', 'sbs-line sbs-INFO'));
    setText(this.lenInfo, '[INFO] ' + lengthsSummary(G, L, name));
    if (!this.lenEl || this.lenEl.parentNode !== this.listEl) this.lengthsFrame();
    setText(this.lenTitle, 'Duration Diagnostic - read only (' + plural(G.read, 'scene') + (hidden ? ', ' + hidden + ' kept hidden' : '') + ')');
    LENGTH_GROUPS.forEach(function (g) {
      var p = self.lenParts[g.k], rows = G.by[g.k];
      setText(p.count, ' (' + rows.length + ')');
      p.head.setAttribute('aria-disabled', rows.length ? 'false' : 'true');   // nothing to open: gray, and said so in its tooltip
      // One entity's compare: the group its scene is in alone, open (the user, 2026-12-01: "In the non-global SBS compare, do not
      // show all the Duration Diagnostic categories when only one needed").
      if (self.focus) {
        setDisplay(p.head, rows.length > 0);
        setDisplay(p.body, rows.length > 0);
        if (rows.length && self.lenOpen[g.k] === undefined) self.lenOpen[g.k] = true;
      }
      self.lengthsFold(g);
    });
  };

  // The section's frame, once a list: its first line - the title, Filter Here and its six boxes - and a fold heading a group.
  Run.prototype.lengthsFrame = function () {
    var self = this, name = this.box.name, top = el('div', 'sbs-len-top'), stored = this.lengthLimits || lengthLimitsOf(null);
    this.lenEl = el('div', 'sbs-lengths');
    this.lenTitle = top.appendChild(el('span', 'sbs-len-title'));
    var lab = top.appendChild(el('label', 'sbs-len-live')), live = lab.appendChild(el('input'));
    live.type = 'checkbox';
    live.checked = this.lenLive.on;
    lab.appendChild(el('span', null, 'Filter Here:'));
    lab.title = '# Try other filter values, in this dialog alone\n((+ticked)) the six boxes after it decide which fingerprints count and how far apart two durations match, at once and from what was already read: ' +
      'nothing is asked of ' + C.tipEsc(name) + ' again, and nothing is stored.\n((-unticked)) what is stored decides - **Fingerprint Durations...** in this plugin\'s settings.\n---\n' +
      '**Save Durations Filter**, on the bottom line, stores what the boxes hold. Not kept otherwise: the next opening starts from what is stored.';
    var boxes = this.lenBoxes = [], words = [' at least', 'submissions, within', 's or', '% of the median; most submissions win from', 'times; match under', '%, mismatch from', '%'];
    var tips = ['# At Least Submissions ((default ' + LENGTH_DFLT[0] + '))\nA fingerprint counts only with at least this many submissions.',
      '# Within Seconds of the Median ((default ' + LENGTH_DFLT[1] + '))\nA fingerprint counts only within this many seconds of the median of the counted ones, weighted by their ' +
        'submissions - or within the percent after it, whichever is more.',
      '# Within Percent of the Median ((default ' + LENGTH_DFLT[2] + '))\nAs the seconds before it, in percent of the median: 10% of a 33:57 scene is 3 minutes 24 seconds.',
      '# Most Submissions Win From (Times) ((default ' + DRIFT_DFLT[0] + '))\nThe fingerprints around the Duration field are the ones kept, unless another cluster has this many times their submissions or more.\n0 always keeps the most submissions.',
      '# Durations Match Under (Percent) ((default ' + DRIFT_DFLT[1] + '))\nTwo durations match under this much drift: green; from it, yellow.',
      '# Durations Mismatch From (Percent) ((default ' + DRIFT_DFLT[2] + '))\nFrom this much drift a duration is red. It must be more than the percent before it: where it is not, both are their defaults.'];
    var values = function () { return self.lenLive.on && self.lenLive.v ? self.lenLive.v : limitValues(stored); };
    // As wide as its number and the arrows before it, so the number reads on into the word after it (the user, 2026-12-01: "I want
    // them align right as much as possible to read properly like if it was regular text (20 s or 10% ... from 3 times)").
    var fit = function (b) { b.style.width = 'calc(' + Math.max(1, String(b.value || b.placeholder || '').length) + 'ch + 1.75rem)'; };   // the digits, the arrows, the padding
    var paint = function () {
      var v = values();
      boxes.forEach(function (b, i) {
        b.value = v[i];
        fit(b);
        b.disabled = !self.lenLive.on;
        b.title = tips[i] + '\n\nAn empty box means the default.' + (self.lenLive.on ? '' : '\n---\nTick **Filter Here** to change it.');
      });
    };
    var redraw = function () { clearTimeout(self.lenTimer); self.lenTimer = null; if (!self.alive) return; self.lengthsDraw(); self.sync(); };
    words.forEach(function (w, i) {
      top.appendChild(el('span', 'sbs-len-word', w));
      if (i === 6) return;
      var b = top.appendChild(el('input', 'sbs-len-box text-input'));
      b.type = 'number';
      b.min = '0';
      b.step = i ? 'any' : '1';
      b.placeholder = String(LIMIT_DFLT[i]);
      // As it is typed, a moment after the last key; at once as the box is left.
      b.addEventListener('input', function () {
        fit(b);
        self.lenLive.v = boxes.map(function (x) { return x.value; });
        clearTimeout(self.lenTimer);
        self.lenTimer = setTimeout(redraw, 300);
      });
      b.addEventListener('change', function () { self.lenLive.v = boxes.map(function (x) { return x.value; }); redraw(); });
      boxes.push(b);
    });
    live.addEventListener('change', function () {
      self.lenLive.on = live.checked;
      if (live.checked && !self.lenLive.v) self.lenLive.v = limitValues(stored);
      paint();
      redraw();
    });
    // Show Kept (the user, 2026-12-01, of a tick hiding the scenes whose duration a review keeps until it is ticked: "go ahead as
    // proposed"): this dialog's alone, never kept, and only the view - live whatever the dialog does.
    var kl = top.appendChild(el('label', 'sbs-len-live')), kb = kl.appendChild(el('input'));
    kb.type = 'checkbox';
    kb.checked = !!this.lenShowKept;
    kl.appendChild(el('span', null, 'Show Kept'));
    kl.title = '# List the scenes whose duration is kept\n((+ticked)) a scene whose duration a **Keep Duration** review keeps is listed in its group, marked **K**, and counted.\n' +
      '((-unticked)) those scenes are left out of the groups and their counts; the title says how many.\n---\nNot kept: the next opening starts unticked.';
    kb.addEventListener('change', function () { self.lenShowKept = kb.checked; redraw(); });
    this.lenPaint = function (now) { stored = now; paint(); };
    paint();
    this.lenEl.appendChild(top);
    this.lenParts = {};
    LENGTH_GROUPS.forEach(function (g) {
      var head = self.lenEl.appendChild(el('div', 'sbs-len-group gttx-fold')), p = self.lenParts[g.k] = { head: head };
      p.twisty = head.appendChild(el('span', 'gttx-twisty', '▸'));
      head.appendChild(el('span', g.tone == null ? 'sbs-len-glabel' : 'sbs-len-glabel sbs-len-d' + g.tone, g.label));
      p.count = head.appendChild(el('span', 'sbs-len-count'));
      p.body = self.lenEl.appendChild(el('div', 'sbs-len-body gttx-noflash'));   // a block put in is no change to flash
      head.addEventListener('click', function () {
        if (!self.lenG || !self.lenG.by[g.k].length) return;
        self.lenOpen[g.k] = !self.lenOpen[g.k];
        self.lengthsFold(g);
      });
    });
    // At the top, after the Only here URLs by site where that block is (the user, 2026-12-01: "Move the Duration Diagnostic to the
    // top, just after the 'Every URL this library holds that ... does not, counted by site'").
    this.listEl.insertBefore(this.lenEl, this.sitesEl && this.sitesEl.parentNode === this.listEl ? this.sitesEl.nextSibling : this.listEl.firstChild);
  };

  // One group as it is now: shut, it holds no block; open, its first `LENGTH_PAGE`, and a button for the next.
  Run.prototype.lengthsFold = function (g) {
    var self = this, p = this.lenParts[g.k], rows = this.lenG.by[g.k], open = !!this.lenOpen[g.k] && rows.length > 0, L = this.lenL;
    p.twisty.textContent = open ? '▾' : '▸';
    C.foldable(p.head, open, '# ' + g.label + '\n' + g.tip() + '\n---\n' +
      (!rows.length ? 'No scene is in it.' : open ? 'Click to fold it away.' : 'Click to list ' + (rows.length === 1 ? 'its scene.' : 'its ' + rows.length + ' scenes.')));
    while (p.body.firstChild) p.body.removeChild(p.body.firstChild);
    if (!open) return;
    var shown = 0, more = null;
    var page = function () {
      var frag = document.createDocumentFragment ? document.createDocumentFragment() : p.body, to = Math.min(rows.length, shown + LENGTH_PAGE);
      for (; shown < to; shown++) frag.appendChild(self.lengthBlock(rows[shown], L));
      if (more && more.parentNode) more.parentNode.removeChild(more);
      if (frag !== p.body) p.body.appendChild(frag);
      if (shown >= rows.length) return;
      var left = rows.length - shown;
      more = p.body.appendChild(button('Show ' + Math.min(LENGTH_PAGE, left) + ' More (' + left + ' Left)', 'sbs-len-more'));
      paintButton(more, 'btn-primary');
      more.title = '# List the next scenes of this group\nA group draws ' + LENGTH_PAGE + ' at a time; folded, it holds none.';
      more.addEventListener('click', page);
    };
    page();
  };

  // One scene's block: its name and how far off it is; its main file, the box's duration, the median and the range; what was kept;
  // what was dropped. The scene's name opens it here, the box's name its entry there; a duration kept is green, one dropped red, as
  // is the duration that is off - the main file's in the first group, the box's own where it misses the range. Its Off line holds
  // every percentage known (`lengthOffs`).
  Run.prototype.lengthBlock = function (w, L) {
    var f = w.f, P = lengthParts(f), name = this.box.name, b = el('div', 'sbs-len-block');
    var text = function (to, s) { to.appendChild(document.createTextNode(s)); };
    var head = b.appendChild(el('div', 'sbs-len-head')), who = head.appendChild(el('span', 'sbs-len-name')), offs = lengthOffs(w);
    // "Scene" and its id in the color of the main file's smaller drift (the user, 2026-11-30: "the same color scheme on the 'Scene' and
    // ' [<id>]' on first line").
    var tone = function (s) {
      var n = who.appendChild(el('span', w.level >= 0 ? 'sbs-len-d' + w.level : null, s));
      if (w.level >= 0) n.title = lengthTip(w);
    };
    // A kept duration, marked before all (the user, 2026-12-01: "an hightlighted/orange (KEPT) rectangular outlined gliph").
    if (w.kept) who.appendChild(el('span', 'sbs-kept-glyph', 'K')).title = keptDurationTip(w.kept);
    if (w.e.untitled) who.appendChild(entLink(w.t, w.e, typed(w.t, w.e)));
    else { tone(w.t.label); text(who, ' "'); who.appendChild(entLink(w.t, w.e, w.e.name)); text(who, '"'); }
    if (idTag(w.e.id, w.e.untitled ? '' : w.e.name)) tone(' [' + w.e.id + ']');
    var facts = b.appendChild(el('div', 'sbs-len-facts'));
    var fact = function (label, value, bad, tail, tip) {
      if (facts.firstChild) text(facts, ' ');   // a space a copy keeps: the gap drawn between two is a margin
      var s = facts.appendChild(el('span', 'sbs-len-fact'));
      if (typeof label === 'string') s.appendChild(el('span', 'sbs-len-label', label)); else s.appendChild(label);
      text(s, ' ');
      s.appendChild(el('span', bad ? 'sbs-len-miss' : 'sbs-len-value', value));
      if (tail) text(s, tail);
      if (tip) s.title = tip;
    };
    var there = el('a', 'sbs-ent', 'Duration field');
    there.href = boxBase(this.box) + w.t.route + w.sid;
    there.target = linkTarget();
    there.rel = 'noopener noreferrer';
    there.title = '# The duration this scene\'s entry states on ' + C.tipEsc(name) + '\nOpens the entry there.';
    fact('Main file', w.file != null ? clock(w.file) : 'none', w.off, w.cut && w.file != null ? CUT_TAIL : '', w.file != null ? lengthTip(w) : '');
    fact(there, w.box != null ? clock(w.box) : 'none', w.boxOff);
    if (f.min != null) {
      fact('Median', clock(f.median), false, ' within ' + Math.round(f.slack) + ' s' + (f.anchored ? ', around the Duration field' : f.outvoted ? ', by the most submissions over the Duration field\'s' : ''));
      fact('Range', clock(f.min) + (f.max !== f.min ? '-' + clock(f.max) : ''));
    }
    // Every drift known, the one this group is sorted by in bold, the main file's two in their color.
    if (offs.length) {
      var offRow = b.appendChild(el('div', 'sbs-len-row'));
      offRow.appendChild(el('span', 'sbs-len-label', 'Off'));
      var offList = offRow.appendChild(el('span', 'sbs-len-list'));
      offs.forEach(function (o, i) {
        if (i) text(offList, ' ');
        var n = offList.appendChild(el('span', 'sbs-len-off' + (o.key ? ' sbs-len-pct' : '') + (o.level >= 0 ? ' sbs-len-d' + o.level : ''), o.text));
        n.title = (o.key ? '# The drift this group is sorted by\n' : '') + (o.level >= 0 ? driftTip() : 'Drift is the difference between two durations, in percent of the shorter.');
      });
    }
    [['Kept', P.kept, 'sbs-len-kept'], ['Dropped', P.dropped, 'sbs-len-dropped']].forEach(function (x) {
      if (!x[1].length && !(x[0] === 'Kept' && f.all.length)) return;
      var row = b.appendChild(el('div', 'sbs-len-row'));
      row.appendChild(el('span', 'sbs-len-label', x[0]));
      var list = row.appendChild(el('span', 'sbs-len-list'));
      if (!x[1].length) text(list, 'none');
      x[1].forEach(function (g, i) {
        if (i) text(list, ' ');
        var part = list.appendChild(el('span', 'sbs-len-part'));
        part.appendChild(el('span', x[2], clock(g.d)));
        text(part, lengthPartTail(g, f, L));
      });
    });
    if (!f.all.length) b.appendChild(el('div', 'sbs-len-row')).appendChild(el('span', 'sbs-len-label', 'No fingerprint on ' + name));
    return b;
  };

  // The section in a copied log: its summary, then a heading a group with its count and a line a scene, all of them.
  Run.prototype.lengthsLog = function () {
    var G = this.lenG, L = this.lenL, name = this.box ? this.box.name : '', lines = [];
    if (!G) return lines;
    lines.push('[INFO] ' + lengthsSummary(G, L, name));
    LENGTH_GROUPS.forEach(function (g) {
      var rows = G.by[g.k];
      lines.push('[DURATIONS] ' + g.label + ' (' + rows.length + ')' + (rows.length ? ':' : ''));
      rows.forEach(function (w) { lines.push('[DURATIONS]   ' + lengthRowText(w, L, name)); });
    });
    return lines;
  };

  // Save Durations Filter: the six values the section filters by into this plugin's settings - the one write of the section.
  // The map is read fresh and sent whole (Core's `writePluginSettings`), as the Fingerprint Durations dialog saves; Undo History
  // records it as any settings save. Armed on the values: changed between the two presses, it asks again.
  Run.prototype.saveLengths = function () {
    var self = this, L = this.lengthNow(), patch = {};
    if (this.saveLenBtn.disabled || !this.lenG || !this.lenLive.on) return;
    if (!C.pressTwice(this, this.saveLenBtn, 'write', 'save the filter', JSON.stringify(L))) { this.sync(); return; }
    limitValues(L).forEach(function (n, i) { patch[LIMIT_KEYS[i]] = n; });
    this.lenSaving = true;
    this.sync();
    C.writePluginSettings(PLUGIN_ID, patch, 'SBSLengths').then(function () {
      var c = ageSettings();
      LIMIT_KEYS.forEach(function (k) { c[k] = patch[k]; });
      self.lengthLimits = L;
      self.lenLive.v = limitValues(L);
      if (self.lenPaint) self.lenPaint(L);
      if (self.alive) self.msg('INFO', 'Durations filter stored: ' + limitsText(L) + '. Undo History holds what it was.');
    }, function (err) {
      if (self.alive) self.msg('ERROR', 'The Durations filter could not be stored: ' + (err && err.message ? err.message : String(err)));
    }).then(function () { self.lenSaving = false; if (self.alive) self.sync(); });
  };

  Run.prototype.msg = function (kind, message) {
    var line = el('div', 'sbs-line sbs-' + kind), self = this;
    line.textContent = '[' + kind + '] ' + message;
    idMarks(line);
    // A compare's own lines above the list, seen without a scroll (the user, 2026-11-07: "Go ahead on the top of the list"); its
    // Apply's or Undo's lines at the end. Copy Log keeps the order they were written in.
    if (this.topLog && this.state === 'reading') {
      this.topLog.appendChild(line);
    } else if (this.state === 'recording' || this.state === 'undoing') {
      (this._logWait = this._logWait || []).push(line);
      if (!this._logTimer) this._logTimer = setTimeout(function () { self.flushLog(); }, 1000);
    } else {
      this.flushLog();
      this.listEl.appendChild(line);
    }
    this.logText.push('[' + kind + '] ' + message);
    this.logDropped += keepLog(this.logText);
    return line;
  };

  Run.prototype.flushLog = function () {
    if (this._logTimer) { clearTimeout(this._logTimer); this._logTimer = null; }
    var wait = this._logWait, list = this.listEl;
    this._logWait = null;
    if (!wait || !wait.length) return;
    var frag = document.createDocumentFragment ? document.createDocumentFragment() : null;
    wait.forEach(function (n) { (frag || list).appendChild(n); });
    if (frag) list.appendChild(frag);
  };

  // The lines `pick` takes (`logPick`): ticked, unticked or both, those listed or those a filter hides as well - each marked
  // [x] ticked or [ ] not, a hidden one ending (filtered) - then every message. Never the API key.
  Run.prototype.logLines = function (pick) {
    var self = this, p = pick || this.logPick, stamp = this.tickStamp(), lines = [this.progressEl.textContent, ''];
    this.entries.forEach(function (x) {
      var away = self.off[x.t.key] || (x.node && x.node.style.display === 'none');
      var hidden = function (l) { return away || self.off[l.kind] || l.lazy || l.node.style.display === 'none'; };
      var shown = x.lines.filter(function (l) { return (l._tick === stamp ? p.ticked : p.unticked) && (p.filtered || !hidden(l)); });
      if (!shown.length) return;
      lines.push(typed(x.t, x.e) + ' [' + x.e.id + ']');
      shown.forEach(function (l) {
        lines.push('  ' + (l._tick === stamp ? '[x] ' : l.acts && l.acts.length ? '[ ] ' : '    ') + l.text + recordedNote(l) + (hidden(l) ? ' (filtered)' : ''));
      });
    });
    lines.push('');
    if (this.logDropped) lines.push(droppedLine(this.logDropped));
    this.logText.forEach(function (l) { lines.push(l); });
    this.lengthsLog().forEach(function (l) { lines.push(l); });
    return lines.join('\n');
  };

  // Copy Log and Save Log ask first which lines to take (the user, 2026-10-24: "include [] Ticked [] Unticked [] filtered");
  // the choice is kept while the dialog stays open. Escape closes this alone: the dialog's own Escape waits while it is on top.
  Run.prototype.pickLog = function (save) {
    if (this.picker) return;
    var self = this, p = this.logPick;
    var pk = this.picker = { backdrop: el('div', 'sbs-backdrop') };
    var modal = pk.backdrop.appendChild(el('div', 'sbs-modal sbs-narrow'));
    var head = modal.appendChild(el('div', 'sbs-head'));
    head.appendChild(el('div', 'sbs-title', save ? 'Save Log' : 'Copy Log'));
    head.appendChild(el('div', 'sbs-note', 'The lines to take, after the counters and before every message. Each is marked [x] ticked or ' +
      '[ ] not; one a filter hides ends (filtered).'));
    var body = modal.appendChild(el('div', 'sbs-pickbody'));
    [['ticked', 'Ticked', '# The lines with a change ticked\nWhat **Apply** would do, where listed.'],
      ['unticked', 'Unticked', '# The lines with nothing ticked\nThose offering no action among them.'],
      ['filtered', 'Filtered', '# The lines the **Show** strip, the **Actions** strip or **Ticked Only** hides as well\nTicked or unticked as chosen ' +
        'above. **Apply** never does them.']].forEach(function (r) {
      var label = body.appendChild(el('label', 'sbs-filter-type gttx-opt sbs-pick-' + r[0]));
      label.title = r[2];
      var box = label.appendChild(el('input'));
      box.type = 'checkbox';
      box.checked = p[r[0]];
      box.addEventListener('change', function () { p[r[0]] = box.checked; });
      label.appendChild(el('span', null, r[1]));
    });
    var foot = modal.appendChild(el('div', 'sbs-foot'));
    var go = foot.appendChild(button(save ? 'Save' : 'Copy', 'sbs-pickgo'));
    paintButton(go, 'btn-primary');
    go.title = (save ? '# Download the lines chosen, the counters and every message as a text file named by the date and time'
      : '# Copy the lines chosen, the counters and every message as plain text') + '\nNothing in Stash changes.';
    pk.closeBtn = foot.appendChild(button('Cancel', 'sbs-pickcancel'));
    pk.closeBtn.title = '# Close this, ' + (save ? 'saving' : 'copying') + ' nothing\nThe boxes keep what you ticked.';
    var shut = function () {
      C.unwireEscape(pk);
      if (pk.backdrop.parentNode) pk.backdrop.parentNode.removeChild(pk.backdrop);
      self.picker = null;
    };
    pk.closeBtn.addEventListener('click', shut);
    go.addEventListener('click', function () {
      var text = self.logLines();
      shut();
      if (save) saveLogFile('stash-box-sync', text); else self.copyLog(text);
    });
    document.body.appendChild(pk.backdrop);
    C.wireEscape(pk, 'sbs');
  };

  Run.prototype.copyLog = function (text) {
    var self = this, was = this.copyBtn.textContent;
    copyToClipboard(text, function (ok) {
      holdWidth(self.copyBtn);
      self.copyBtn.textContent = ok ? 'Copied' : 'Failed';
      setTimeout(function () { self.copyBtn.textContent = was; }, 2000);
    });
  };

  // Allowed but while a record or an undo is writing: reading stops with the dialog.
  Run.prototype.close = function () {
    if (this.closeBtn.disabled) return;
    this.alive = false;
    diffTipClose();   // fixed over the page: closed with the dialog, Escape included (review 2026-10-24)
    // Core's Allow Changing an Animated GIF Image, Once, held while open: turned off now.
    if (this.gifRelease) { this.gifRelease(); this.gifRelease = null; }
    if (this.picker) this.picker.closeBtn.click();
    this.disarm();
    this.stopping = true;
    if (this.halt) this.halt();
    C.unwireEscape(this);
    if (this.saidObs) { this.saidObs.disconnect(); this.saidObs = null; }
    if (this.backdrop && this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (this.runs.length) { _rings.key = ''; _erings.key = ''; _dmarks.stale = true; }
    _active = null;
    // Written to: Scene Variants offers to carry it to the scene's variants, as after a save (`svrBefore`).
    if (this.runs.length && this.svrBefore) {
      var id = this.focus.id, svr = (coop().api || {})[SVR_ID];
      this.svrBefore.then(function (b) { if (b && svr && typeof svr.changed === 'function') return svr.changed(id, b); }).then(null, function () {});
    }
  };

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // The siblings' description treatment and stale-script banner from Core's `settingsPage`.
  var PAGE = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'sbs', keys: [CACHE_KEY, FIX_FORMS_KEY, 'a2bListUnlinked'], tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-StashBoxSync/README.md', injectStyle: injectStyle,
  });

  // ── A stash-id another entity holds, said on an entity's own page ─────────
  //
  // (the user, 2026-10-31: "know in the entity card (details or edit) that a stashid is also assigned to another" entity in this
  // library.) Stash draws a stash-id as a `.stash-id-pill` on a details page and an edit form alike; the type and the id are the
  // address's. One read per pill, when it appears or its id changes; it writes nothing and asks no stash-box.
  var TWIN_TYPES = {
    performers: { find: 'findPerformers', filter: 'performer_filter', list: 'performers', name: 'name', one: 'performer' },
    studios: { find: 'findStudios', filter: 'studio_filter', list: 'studios', name: 'name', one: 'studio' },
    tags: { find: 'findTags', filter: 'tag_filter', list: 'tags', name: 'name', one: 'tag' },
    scenes: { find: 'findScenes', filter: 'scene_filter', list: 'scenes', name: 'title', one: 'scene' },
  };
  var TWINS_NAMED = 5;
  // One note per pill, whichever of two reads answers last.
  function twinPlace(pill, note) {
    injectStyle();
    if (pill._sbsTwinNote && pill._sbsTwinNote.parentNode) pill._sbsTwinNote.parentNode.removeChild(pill._sbsTwinNote);
    pill.parentNode.insertBefore(note, pill.nextSibling);
    pill._sbsTwinNote = note;
    C.updated(note);
  }
  // `rows`: a line a holder, this page's own among them, with how many of its stash-id rows carry the id - Stash's table lets one
  // entry hold the same stash-id twice, and its edit form shows one (the user, 2026-12-09, of a note that outlived a reload: "Sure").
  function twinNote(pill, type, T, others, total, rows) {
    var note = el('span', 'sbs-twinnote sbs-twinwarn', 'Also held by ');
    note.title = '# Another ' + T.one + ' in this library holds this stash-id too, which usually means two entries for one\n' + (rows || []).join('\n') +
      '\n---\nRead when this page opened, and again each time its tab is shown again.';
    others.forEach(function (o, i) {
      if (i) note.appendChild(document.createTextNode(', '));
      var a = note.appendChild(el('a', 'sbs-twinlink', o[T.name] || (T.name === 'name' ? '(unnamed)' : C.entityText('Scene', '', ''))));
      a.href = '/' + type + '/' + o.id;
      a.target = linkTarget();
      a.rel = 'noopener noreferrer';
      entityTip(a, type, String(o.id));
      note.appendChild(document.createTextNode(idTag(o.id, o[T.name])));
    });
    if (total > others.length) note.appendChild(document.createTextNode(' and ' + (total - others.length) + ' more'));
    twinPlace(pill, note);
  }
  // Read again when the tab is shown again: the other holder may have been mended in a tab of its own (the user, 2026-12-09, of
  // a note that outlived the share: "8. Yes").
  if (document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden || !document.querySelectorAll) return;
      Array.prototype.forEach.call(document.querySelectorAll('.stash-id-pill'), function (pill) { pill._sbsTwinKey = ''; });
    });
  }
  function twinPills() {
    var at = /^\/(performers|studios|tags|scenes)\/(\d+)(?:\/|$)/.exec(window.location.pathname);
    if (!at) return;
    var type = at[1], me = at[2], T = TWIN_TYPES[type];
    // Not ᝯㄝₓ Scene Variants' full scene's stash-id on a partial (`svr-full-id`): the full scene holding it is no twin, but its source.
    Array.prototype.forEach.call(document.querySelectorAll('.stash-id-pill:not(.svr-full-id)'), function (pill) {
      var link = pill.querySelector('a'), sid = link ? trim(link.textContent) : '', key = me + ' ' + sid;
      // The page's own: a performer's Scenes tab in Tagger mode shows a pill per scene, and Stash's link names each one's type.
      if (!sid || pill._sbsTwinKey === key || String(link.href).indexOf('/' + type + '/') === -1) return;
      pill._sbsTwinKey = key;
      // The note stays while it is read again, and stays as it is where the answer is the same: no flash at each return to the tab.
      var drop = function (sig) {
        if (pill._sbsTwinNote && pill._sbsTwinNote.parentNode && pill._sbsTwinSig === sig) return false;
        if (pill._sbsTwinNote && pill._sbsTwinNote.parentNode) pill._sbsTwinNote.parentNode.removeChild(pill._sbsTwinNote);
        pill._sbsTwinNote = null;
        pill._sbsTwinSig = sig;
        return true;
      };
      gqlRequest('query SBSTwins($ids: [String!]) { ' + T.find + '(' + T.filter + ': { stash_ids_endpoint: { stash_ids: $ids, modifier: EQUALS } }, ' +
        'filter: { per_page: ' + (TWINS_NAMED + 1) + ' }) { count ' + T.list + ' { id ' + T.name + ' stash_ids { endpoint stash_id } } } }', { ids: [sid] }).then(function (d) {
        if (pill._sbsTwinKey !== key || !pill.parentNode) return;
        var r = (d || {})[T.find] || {}, others = (r[T.list] || []).filter(function (o) { return String(o.id) !== me; }).slice(0, TWINS_NAMED);
        var rows = (r[T.list] || []).map(function (o) {
          var holds = (o.stash_ids || []).filter(function (x) { return x && x.stash_id === sid; }), mine = String(o.id) === me;
          return (mine ? 'This ' + T.one : C.tipEsc(o[T.name] || 'Unnamed') + idTag(o.id, o[T.name])) + ' :: ' + holds.length + (holds.length === 1 ? ' stash-id row' : ' stash-id rows') + ' with this id' +
            (holds.length ? ' (' + holds.map(function (x) { return C.tipEsc(providerOf({ endpoint: x.endpoint }) || x.endpoint); }).join(', ') + ')' : '') + (holds.length > 1 ? ' - more than one on the same entry' : '');
        });
        if (drop(others.map(function (o) { return o.id; }).join() + '/' + (r.count || 0) + '/' + rows.join('|')) && others.length) twinNote(pill, type, T, others, Math.max(others.length, (r.count || 0) - 1), rows);
      }, function (e) {
        console.error('[sbs] could not read who else holds ' + sid, e);
        if (pill._sbsTwinKey !== key || !pill.parentNode || !drop('failed')) return;
        var note = el('span', 'sbs-twinnote', 'Could not check who else holds this stash-id');
        note.title = '# Stash did not answer\n' + C.tipEsc(e && e.message ? e.message : String(e)) + '.\n---\nIt is asked again when this tab is shown again, or this page opens next.';
        twinPlace(pill, note);
      });
    });
  }

  // ── Rings on a scene's page ────────────────────────────────────────────────
  // A tag or performer the stash-box's entry names, from the scene's record alone (`sceneListsOf`) - the box is
  // never asked on a page view. `scene` as `SBSRings` reads it; `above` every tag above its tags, each with its parents. A tag on
  // the record: `box`; a tag below one on the record the scene does not carry itself - pruned - `near` (the user, 2026-11-04: "shows
  // for a subtag of an stash-imported tag that is currently pruned only"), as is an Unprunable Parent Tag of one on the record, by NPT's
  // own test, `unprunes` (null without NPT: none). Matched as the tagger matches: name, alias or recorded official name, any case; an
  // alias marked " !" as its plain form, as the compare.
  function ringsOf(scene, above, unprunes) {
    var out = { tags: {}, perfs: {} }, cf = scene.custom_fields || {}, key = looseKey, keysOf = recordKeysOf, named = [];
    var parentsOf = {}, tagIds = (scene.tags || []).map(function (x) { return String(x.id); });
    (scene.tags || []).concat(above || []).forEach(function (x) { parentsOf[String(x.id)] = (x.parents || []).map(function (p) { return String(p.id); }); });
    var lists = sceneListsOf(cf);
    [['tags', 'tags', scene.tags, 'aliases'], ['perfs', 'perfs', scene.performers, 'alias_list']].forEach(function (f) {
      var rec = lists[f[0]];
      Object.keys(rec).forEach(function (b) {
        var want = Object.create(null), hit = {};
        rec[b].names.forEach(function (n) { want[key(n)] = n; });
        (f[2] || []).forEach(function (x) {
          var k = keysOf(x, f[3], b).filter(function (q) { return q in want; })[0];
          if (k === undefined) return;
          hit[k] = true;
          if (f[1] === 'tags') named.push([String(x.id), b, want[k], rec[b].date]);
          if (!out[f[1]][x.id]) out[f[1]][x.id] = { ring: 'box', tip: '# On **' + C.tipEsc(b) + '**\'s entry (recorded ' + rec[b].date + ')' };
        });
        if (f[1] !== 'tags') return;
        (above || []).forEach(function (a) {
          var k = keysOf(a, 'aliases', b).filter(function (q) { return q in want && !hit[q]; })[0];
          if (k === undefined) return;
          named.push([String(a.id), b, want[k], rec[b].date]);
          tagIds.forEach(function (id) {
            if (out.tags[id] || ancestorsOf(id, parentsOf).indexOf(String(a.id)) === -1) return;
            out.tags[id] = { ring: 'near', tip: '# Below **' + C.tipEsc(b) + '**\'s "' + C.tipEsc(want[k]) + '" (recorded ' + rec[b].date + '), which this scene does not carry itself' };
          });
        });
      });
    });
    // An Unprunable Parent Tag (the user, 2026-11-10: "a tag above (ancestor of and unprunable) one the stash-box names"): one the scene
    // carries above a named tag - on the scene, or pruned above one of its tags - that NPT's Prune leaves on.
    // shortcut: a named tag neither on the scene nor above one of its tags has no id here, so no tag above it rings; a query by name would.
    var keeps = function (id) { try { return typeof unprunes === 'function' && !!unprunes(id); } catch (e) { return false; } };
    tagIds.forEach(function (id) {
      if (out.tags[id] || !keeps(id)) return;
      var n = named.filter(function (x) { return ancestorsOf(x[0], parentsOf).indexOf(id) !== -1; })[0];
      if (n) out.tags[id] = { ring: 'near', tip: '# An Unprunable Parent Tag above **' + C.tipEsc(n[1]) + '**\'s "' + C.tipEsc(n[2]) + '" (recorded ' + n[3] + ')\n' + NPT_NAME + '\' **Prune** leaves it on.' };
    });
    // A tag no review keeps, held on purpose all the same - Unprunable, or below it on the scene a tag a review keeps, so the Compare lists
    // no line to review it by (the user, 2026-11-19: "the removal of white outline went further than I wanted. It should be kept on tags
    // that are unprunable and reviewed by descendant"): `held`, by id, what says so (`chipRing`).
    var kept = keepsOf(cf, scene), map = officialEntryOf(cf[OFFICIAL_ENTRY]).map;
    out.held = {};
    (scene.tags || []).forEach(function (x) {
      var id = String(x.id);
      if (out.tags[id]) return;
      if (keeps(id)) { out.held[id] = 'An Unprunable Tag: ' + NPT_NAME + '\' **Prune** leaves it on.'; return; }
      // That review's reason under it, as the kept tag's own tooltip says it.
      var by = null, why = '';
      (scene.tags || []).some(function (y) {
        var r = String(y.id) !== id && ancestorsOf(String(y.id), parentsOf).indexOf(id) !== -1 && keptRing(kept, map, 'tag', y.name);
        if (r) { by = y; why = (/\nReason :: [^\n]*/.exec(r.tip) || [''])[0]; }
        return !!r;
      });
      if (by) out.held[id] = '"' + C.tipEsc(by.name) + '" below it is kept by a review.' + why;
    });
    return out;
  }
  // The scene's own fields as the stash-box's recorded entry holds them (the user, 2026-11-08: "extend the orange highlight to any scene
  // attribute that matches the stashbox"), as the compare reads them - no line for it: a text field the same, the studio the same in
  // any case, a URL by `urlKey`, a file under `DRIFT_OK` off the box's duration; a partial's title with Scene Variants' postfix for
  // its cut (`tp`, as the compare's). The first box whose entry has `v` for field `k`, `{ ring, tip }`, or null. A title apart from a
  // box's in letter case alone, the `near` ring - only where no box has it exactly (the user, 2026-11-09: "If Title or Alt-Title only
  // differs from Stashbox title by capitalization, show a yellow outline").
  // A title as a near match reads it (the user, 2026-11-17: "make the title Yellow when it only differs from the stash-box record by only
  // some numbering formatting, space, punctuation and capitalization"): its letters and digits alone, in any case, a number without its
  // leading zeros, a Roman numeral from II to XX standing alone as its number ("Part II", "Part 2", "part 02." alike). Never a match: the
  // near ring, yellow.
  var ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16, xvii: 17,
    xviii: 18, xix: 19, xx: 20 };
  // Spaces and punctuation, ASCII, Latin-1, general and CJK and their full-width forms: what splits a title into words.
  var TITLE_SPLIT = /[\s!-/:-@[-`{-~¡-¿×÷‐-‧‰-⁞　-〿！-／：-＠]+/;
  function looseTitle(v) {
    return str(v).toLowerCase().split(TITLE_SPLIT).filter(Boolean).map(function (w) {
      return /^\d+$/.test(w) ? String(parseInt(w, 10)) : hasOwn(ROMAN, w) ? String(ROMAN[w]) : w;
    }).join(' ');
  }
  // Two loose titles one "1" apart - a series' first left unnumbered (the user, 2026-11-17: "Add the case of series #1 being ommited
  // (example: 'My Serie , scene #1' and 'My Serie 1 - scene 1')"): the one with it is the other with a single standalone 1 more, anywhere -
  // "Beach Day" for "Beach Day 1" too; two left out, never.
  function oneLeftOut(a, b) {
    var x = a.split(' '), y = b.split(' '), longer = x.length > y.length ? x : y, shorter = (longer === x ? y : x).join(' ');
    if (Math.abs(x.length - y.length) !== 1) return false;
    return longer.some(function (w, i) { return w === '1' && longer.slice(0, i).concat(longer.slice(i + 1)).join(' ') === shorter; });
  }
  // A scene's files against the recorded durations, on Stash's pages (the user, 2026-11-30: "They should use the same color as
  // first-line color. That indicates the likelyhood of a matching duration"): the match ring where the main file is under `DRIFT_OK` off a
  // box's Duration field; else its verdict by the Duration field and the recorded Fingerprint Median, as the Durations
  // section's (`lengthVerdict`) - `{ ring: 'box' | 'd0' | 'd1' | 'd2', tip }`, from the nearest box's. A partial-duration scene's
  // (`promo`) main file by `cutLevel`, green there the good sign - 30% or more off both ("use both to validate that none are
  // matching the promo to be green"), red from one matched - never the match ring. A record from before the median was kept is judged by the field alone.
  function durationRing(map, lens, promo, pins) {
    var best = null, d = lens[0];
    Object.keys(map || {}).forEach(function (b) {
      var r = map[b], rd = r && typeof r === 'object' && r.duration && typeof r.duration === 'object' ? r.duration : null;
      var pf = rd ? drift(d, rd.official) : null, pm = rd ? drift(d, rd.median) : null;
      var known = [pf, pm].filter(function (p) { return p != null; }), near = known.length ? Math.min.apply(null, known) : null;
      if (near != null && (!best || near < best.near)) best = { near: near, pf: pf, pm: pm, known: known, b: b, rd: rd, at: r.recorded || 'undated' };
    });
    if (!best) return null;
    var what = best.pf != null && best.pm != null ? 'the Duration field and the Fingerprint Median' : best.pf != null ? 'the Duration field' : 'the Fingerprint Median';
    var v = lengthVerdict(best.known, promo, what), name = '**' + C.tipEsc(best.b) + '**', hit = best.pf != null && best.pf < DRIFT_OK;
    // The main file alone is judged; another file matching where it does not is said in the tooltip.
    var other = hit ? null : lens.slice(1).filter(function (n) { return lengthMatches(n, best.rd); })[0], keptPin = keptDuration(pins, best.b, best.rd.official, best.rd.median);
    return { ring: !promo && hit ? 'box' : 'd' + v.level, kept: !!keptPin, box: best.b, at: best.at, tip: '# ' + v.text + '\n' +
      (best.pf != null ? percentText(best.pf) + ' Drift from ' + name + '\'s Duration field, ' + clock(best.rd.official) : '') +
      (best.pm != null ? (best.pf != null ? '\n' : '') + percentText(best.pm) + ' Drift from ' + name + '\'s Fingerprint Median, ' + clock(best.rd.median) : '') +
      ' (recorded ' + best.at + ')' + (other != null ? '\n' + otherFileTip(other) : '') + (keptPin ? '\n' + keptDurationTip(keptPin) : '') + '\n---\n' + (promo ? cutTip() : driftTip()) };
  }
  function fieldMatch(map, k, v, tp) {
    var hit = null, near = null;
    Object.keys(map || {}).some(function (b) {
      var r = map[b], t = str(v), ok;
      if (!r || typeof r !== 'object') return false;
      if (k === 'studio') ok = !!t && t.toLowerCase() === str(r.studio).toLowerCase();
      else if (k === 'url') ok = !!t && (r.urls || []).some(function (u) { return !!str(u) && urlKey(u) === urlKey(t); });
      else if (k === 'duration') ok = typeof v === 'number' && !!r.duration && lengthMatches(v, r.duration);
      else if (k === 'title') {
        var forms = str(r.title) ? [str(r.title)].concat(tp && tp.postfix ? [str(r.title) + tp.postfix] : [], tp && tp.worn ? [str(r.title) + tp.worn] : []) : [];
        ok = !!t && forms.indexOf(t) !== -1;
        if (!ok && !near && t && forms.some(function (f) { return looseTitle(f) === looseTitle(t) || oneLeftOut(looseTitle(f), looseTitle(t)); })) {
          var caseOnly = forms.some(function (f) { return f.toLowerCase() === t.toLowerCase(); });
          near = { ring: 'near', tip: '# Same as **' + C.tipEsc(b) + '**\'s but for ' + (caseOnly ? 'letter case' : 'case, spacing, punctuation or numbering') + ': "' +
            C.tipEsc(str(r.title)) + '" (recorded ' + (r.recorded || 'undated') + ')' };
        }
      } else ok = !!t && t === str(r[k]);
      // A URL named whole under it, as a kept one is: its box may cut it (the user, 2026-11-18: "Green URL that are truncated are not
      // repeated in full in the tooltip, unlike the Red URL").
      if (ok) hit = { ring: 'box', tip: '# Same as **' + C.tipEsc(b) + '**\'s entry (recorded ' + (r.recorded || 'undated') + ')' + (k === 'url' ? '\nURL :: "' + C.tipEsc(t) + '"' : ''),
        box: b, at: r.recorded || 'undated' };
      return ok;
    });
    return hit || near;
  }
  // A field kept unlike the stash-box's (the user, 2026-11-10: "see if a field is 'Kept'/accepted as different from stashbox using a
  // highlight/orange outline and a tooltip describing the reason"): a review in "ᱜ╦╦🞮_StashBox_Reviewed" (`kept`, `reviewedOf`) that
  // still holds - a field's kept against the box's recorded value as it stands, one kept empty on an empty box; a URL, tag or
  // performer kept only here by its value, and a performer's field (`f+:`) by its value while the box's record has none. `{ ring: 'kept', tip }` or null; a value as the box has it rings `box` before this.
  var KEPT_INPUT = { title: 'title', date: 'date', production_date: 'production_date', code: 'code', director: 'director', details: 'details', studio: 'studio_id' };
  // A performer's, by the record's key - its input (`entryKey`); a tag's description by its own sign, `desc`, its text by fingerprint.
  PERFORMER_FIELDS.forEach(function (f) { if (f.input && !f.list) KEPT_INPUT[f.input] = f.input; });
  KEPT_INPUT.description = 'description';
  function keptRing(kept, map, k, v, one) {
    var t = str(v), fin = KEPT_INPUT[k], hit = null, desc = k === 'description';
    (kept || []).some(function (p) {
      var r = map && map[p.box], ok, only = !!fin && p.sign === 'f+:' + fin, of = only && fieldByInput(fin);
      var fk = function (x) { return of && of.fold ? spaceKey(x).toLowerCase() : spaceKey(x); };
      if (only) ok = !!t && !(r && typeof r === 'object' && str(r[k])) && fk(p.url) === fk(fieldPin(fin, t));
      else if (fin) ok = p.sign === (desc ? 'desc' : 'f:' + fin) && !!r && typeof r === 'object' && spaceKey(p.url) === spaceKey(desc ? textPrint(r[k]) : fieldPin(fin, r[k])) &&
        (p.reason === KEPT_EMPTY ? !t : !!t);
      else if (k === 'url') ok = p.sign === '+' && !!t && urlKey(p.url) === urlKey(t);   // `url+` is read as `+`
      else ok = p.sign === k + '+' && !!t && looseKey(p.url) === looseKey(t);
      if (!ok) return false;
      // Each name before its value, a row of Core's (the user, 2026-11-18: "Could we make the 'Tag' and 'Reason:' a different font to
      // distinguish from the following values? Do same in other places with name value").
      var why = p.reason && p.reason !== KEPT_EMPTY ? '\nReason :: ' + tipNote(p.reason) : '', at = ' (reviewed ' + (p.date || 'undated') + ')', B = '**' + C.tipEsc(p.box) + '**';
      // The box's value where it can be shown: never a fingerprint (tattoos, piercings, a description).
      var theirs = fin && !(PRINTED_FIELDS[fin] || desc) && r && typeof r === 'object' && str(r[k]) ? ': "' + C.tipEsc(str(r[k])) + '"' : '';
      hit = { ring: 'kept', tip: '# ' + (only ? 'Kept; ' + B + '\'s entry has none' : fin ? (p.reason === KEPT_EMPTY ? 'Kept empty; ' + B + '\'s entry' + (theirs || ' has it')
        : 'Kept; differs from ' + B + '\'s entry' + theirs) : 'Kept; not on ' + B + '\'s entry') + at + (!fin ? '\n' + keptWhat(k) + ' :: "' + C.tipEsc(t) + '"' : '') + why };
      return true;
    });
    return hit;
  }
  // What a kept list value is, said in its tooltip: a reason alone ("IAFD") does not tell it.
  function keptWhat(k) { return { a: 'Alias', url: 'URL', tag: 'Tag', perf: 'Performer' }[k] || String(k).replace(/_/g, ' '); }
  // The studio's, by its name or an alias: the page shows the name alone.
  function studioRingOf(scene) {
    var map = officialEntryOf((scene.custom_fields || {})[OFFICIAL_ENTRY]).map, st = scene.studio, hit = null;
    if (st) [st.name].concat(st.aliases || []).some(function (n) { return !!(hit = fieldMatch(map, 'studio', n)); });
    return hit;
  }
  // Read once per scene and per set of tags and performers it shows - a page at rest asks nothing; an edit saved reads again.
  var _rings = { key: '', data: null };
  // `op` the request's name: the Details tab's own (`SBSPillRings`), so a server log tells it from the Edit tab's.
  function ringRead(id, op) {
    return gqlRequest('query ' + (op || 'SBSRings') + '($id: ID!) { findScene(id: $id) { id title custom_fields stash_ids { endpoint stash_id } files { duration } urls ' +
      'studio { id name aliases } tags { id name aliases custom_fields parents { id } stash_ids { endpoint } } ' +
      'performers { id name disambiguation alias_list custom_fields } } }', { id: id }).then(function (d) {
      var scene = (d || {}).findScene;
      if (!scene) return null;
      // Scene Variants' postfix for this cut, asked only where an entry's title is not the scene's as it is.
      var map = officialEntryOf((scene.custom_fields || {})[OFFICIAL_ENTRY]).map, api = (coop().api || {})[SVR_ID];
      var off = Object.keys(map).some(function (b) { return map[b] && str(map[b].title) && str(map[b].title) !== str(scene.title); });
      var parts = off && api && typeof api.titleParts === 'function'
        ? Promise.resolve(api.titleParts({ scenes: [scene] })).then(function (m) { return (m || {})[String(scene.id)] || null; }, function () { return null; })
        : Promise.resolve(null);
      var lists = sceneListsOf(scene.custom_fields || {}), ids = (scene.tags || []).map(function (x) { return String(x.id); });
      var some = ids.length && Object.keys(lists.tags).length;
      // NPT's own test for an Unprunable Tag, asked only where the record names tags.
      var unprunes = !some ? Promise.resolve(null) : nptPlanner().then(function (p) { return p && typeof p.unprunes === 'function' ? p.unprunes : null; });
      var above = !some ? Promise.resolve([]) :
        gqlRequest('query SBSRingsAbove($ids: [ID!]) { findTags(tag_filter: { children: { value: $ids, modifier: INCLUDES, depth: -1 } }, ' +
          'filter: { per_page: -1 }) { tags { id name aliases custom_fields parents { id } } } }', { ids: ids }).then(function (a) { return (((a || {}).findTags || {}).tags) || []; });
      return Promise.all([above, parts, unprunes, unlinkedTags(), markPromos([scene]), lengthLimits()]).then(function (r) { return { scene: scene, above: r[0], tp: r[1], unprunes: r[2], unlinked: r[3] }; });
    });
  }
  // `r.ring` '' - a tag's status alone (`tagStatus`): its tooltip and no ring, marked `sbs-ringtip` so Core draws the tooltip as its own.
  // What a review keeps, marked K in an Edit form alone (the user, 2026-12-01: "after the field name, next line if not enough space
  // ... For pills, put it in front of text. Only in edit mode"): a field's on its label, there while any of its inputs is kept; a
  // performer's chip on itself - a class, the letter the style's. Shown by Show K on Kept Fields / on Kept Performers. Never on a
  // tag's chip (the user, 2026-12-01: "remove the code that puts a K on kept tag entirely, since all kept already have distinct
  // rings and it would make the list less readable").
  var KEPT_MARK_FORMS = '#scene-edit-details,#performer-edit,#studio-edit,#tag-edit';
  function keptMark(node, r) {
    if (!node.classList || typeof node.closest !== 'function') return;
    var on = !!r && (r.ring === 'kept' || !!r.kept) && !!node.closest(KEPT_MARK_FORMS), put = function (n, c, yes) { if (n.classList.contains(c) !== yes) n.classList[yes ? 'add' : 'remove'](c); };
    // A chip's is the style's letter, as it was (the user, 2026-12-01, of the element with a tooltip: "Not on pill").
    if (!/^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName || '')) { put(node, 'sbs-k-pill', on && !node.closest('.form-group[data-field="tag_ids"]')); return; }
    if (on !== (node.getAttribute('data-sbs-k') === '1')) { if (on) node.setAttribute('data-sbs-k', '1'); else node.removeAttribute('data-sbs-k'); }
    // A link's or an alias's row: the K before its own box (the user, 2026-12-01: "In the case of links, put it at the front (not
    // after the delete button)"). Any other field: after its name, there while any of its inputs is kept.
    var row = node.closest('.string-list-input .input-group'), group = node.closest('.form-group[data-field]') || node.closest('.form-group');
    var host = row || (group && group.firstElementChild && !group.firstElementChild.contains(node) ? group.firstElementChild : null);
    if (!host) return;
    var want = row ? on : !!group.querySelector('[data-sbs-k]'), had = null;
    Array.prototype.forEach.call(host.children || host.childNodes || [], function (c) { if (c.classList && c.classList.contains('sbs-k-mark')) had = c; });
    if (want && !had) {
      var k = el('span', 'sbs-kept-glyph sbs-k-mark', 'K');
      k.title = 'Kept here';   // the user, 2026-12-01: "The (K) glyph should have a simple tooltip saying 'Kept here'"
      if (row) host.insertBefore(k, host.firstChild); else host.appendChild(k);
    } else if (!want && had) host.removeChild(had);
  }
  // Show K on Kept Fields in Edit Forms, Show K on Kept Performers in Edit Forms: on unless turned off.
  function keptMarksOf(s) { var on = function (k) { return (s || {})[k] == null ? DEFAULTS[k] : s[k] === true || s[k] === 'true'; }; return [on('a2fKeptMarkFields'), on('a2gKeptMarkPills')]; }
  function keptMarksSet(v) {
    var h = document.documentElement;
    if (!h || !h.classList) return;
    [['sbs-k-fields', v[0]], ['sbs-k-pills', v[1]]].forEach(function (x) { if (h.classList.contains(x[0]) !== x[1]) h.classList[x[1] ? 'add' : 'remove'](x[0]); });
  }
  function ringOn(node, r) {
    keptMark(node, r);
    var want = r ? (r.ring ? 'sbs-ring-' + r.ring : 'sbs-ringtip') : '';
    ['sbs-ring-box', 'sbs-ring-near', 'sbs-ring-kept', 'sbs-ring-only', 'sbs-ring-d0', 'sbs-ring-d1', 'sbs-ring-d2', 'sbs-ringtip'].forEach(function (c) { if (c !== want && node.classList.contains(c)) node.classList.remove(c); });
    if (!r) { if (node._sbsRingTip) { node.removeAttribute('title'); node._sbsRingTip = null; } return; }
    if (!node.classList.contains(want)) node.classList.add(want);
    // By what was last written, not the attribute: Core holds a shown tooltip's `title` empty (`plainTake`).
    if (node._sbsRingTip !== r.tip) { node.setAttribute('title', r.tip); node._sbsRingTip = r.tip; }
  }
  // A scene tag with no ring: what it is to the stash-boxes (the user, 2026-11-11: "a tooltip for unique (un-ring'ed) tags in edit
  // mode, to indicate the status (tag not reviewed, personal tag/not linked to stash-box, tag belonging to a different stashbox...)").
  // `lists` the scene's recorded entries (`sceneListsOf`), `parentsOf` its tags' and those above them, `unlinked` List Tags Not Linked
  // to the Stash-Box as Only Here. Whether Compare lists it is the compare's own rule: no line for a tag one below it implies, none
  // for one a review keeps (`kept`, `keptRing`'s) - its tooltip then says nothing of it (the user, 2026-11-18: "the 'Not Reviewed:
  // Compare Lists it under Only Here' is a bit confusing, especially when Reason provided").
  function tagStatus(tg, scene, lists, parentsOf, unlinked, kept) {
    var boxes = [];
    (tg.stash_ids || []).forEach(function (s) { var b = providerOf(s); if (b && boxes.indexOf(b) === -1) boxes.push(b); });
    var recorded = Object.keys(lists.tags), on = boxes.filter(function (b) { return recorded.indexOf(b) !== -1; })[0];
    var under = (scene.tags || []).filter(function (x) { return String(x.id) !== String(tg.id) && ancestorsOf(String(x.id), parentsOf).indexOf(String(tg.id)) !== -1; })[0];
    var Q = C.tipEsc, listed = under ? '\n\n"' + Q(under.name) + '" below it on this scene implies it, so **Compare** lists no line for it.'
      : kept ? '' : '\n\nNot kept yet: **Compare** lists it under **Only here**; **Keep Tag** there keeps it.';
    if (on) return '# Linked to **' + Q(on) + '**; not on its entry for this scene (recorded ' + lists.tags[on].date + ')' + listed;
    var said = boxes.length ? '# Linked to **' + boxes.map(Q).join('** and **') + '**' + (recorded.length ? ' only, not to **' + recorded.map(Q).join('** or **') + '**, whose entry this scene records'
      : ', and this scene records no entry from ' + (boxes.length > 1 ? 'them' : 'it')) : '# Linked to no stash-box\nOne of this library\'s own tags.';
    return said + (unlinked && recorded.length ? listed : '');
  }
  function sceneRings() {
    var at = /^\/scenes\/(\d+)(?:\/|$)/.exec(window.location.pathname);
    if (!at) { _rings = { key: '', data: null }; return; }
    // The Edit tab alone (the user, 2026-11-09: "show the matching attribute outline only in Scene Edit mode"): without it nothing is read.
    var form = document.getElementById('scene-edit-details');
    // Out of the Edit tab nothing is kept - the tab left, or Stash's spinner in its place while a Save writes: read again on return.
    if (!form) { if (_rings.key) _rings = { key: '', data: null }; return; }
    // A Save that stays in the tab: its button gray again once Stash has written - read again, so a review or reason edited by hand
    // shows at once (the user, 2026-11-11: "After a save, refresh the tooltip").
    var save = Array.prototype.filter.call(form.querySelectorAll('.btn-primary'), function (b) { return !!b.closest('.edit-buttons'); })[0];
    var dirty = !!save && !save.disabled;
    if (_rings.dirty && !dirty) _rings.key = '';
    _rings.dirty = dirty;
    var chips = form.querySelectorAll('.form-group[data-field="tag_ids"] .react-select__multi-value, .form-group[data-field="performer_ids"] .react-select__multi-value');
    var names = [];
    Array.prototype.forEach.call(chips, function (n) { names.push('c' + trim(n.textContent)); });
    var key = at[1] + '|' + names.sort().join('|');
    if (_rings.key !== key) {
      _rings = { key: key, data: null };
      ringRead(at[1]).then(function (d) {
        if (_rings.key !== key || !d) return;
        _rings.data = ringsOf(d.scene, d.above, d.unprunes);
        _rings.map = officialEntryOf((d.scene.custom_fields || {})[OFFICIAL_ENTRY]).map;
        _rings.kept = keepsOf(d.scene.custom_fields, d.scene);
        _rings.dismissed = dismissedOf(d.scene);
        // Your tag or performer each names, as the Details tab shows them (the user, 2026-11-18: "The dismissed tags and performer should
        // use the local name when link it exist"): the lines wait for it.
        var dkey = key;
        dismissedLocal(_rings.dismissed).then(function (m) { if (_rings.key === dkey) _rings.dhere = m || {}; });
        _rings.scene = d.scene;
        _rings.tp = d.tp;
        _rings.studio = studioRingOf(d.scene);
        _rings.studioName = d.scene.studio ? str(d.scene.studio.name) : '';
        _rings.files = d.scene.files || [];
        _rings.names = {};
        _rings.who = {};
        _rings.only = {};
        var lists = sceneListsOf(d.scene.custom_fields || {}), parentsOf = {};
        (d.scene.tags || []).forEach(function (x) { if (tagOnlyHere(x, lists.tags)) _rings.only[x.name] = true; });
        (d.scene.tags || []).concat(d.above || []).forEach(function (x) { parentsOf[String(x.id)] = (x.parents || []).map(function (p) { return String(p.id); }); });
        (d.scene.tags || []).forEach(function (x) {
          _rings.names['t' + x.name] = _rings.data.tags[x.id] || { ring: '', tip: tagStatus(x, d.scene, lists, parentsOf, d.unlinked, keptRing(_rings.kept, _rings.map, 'tag', x.name)),
            held: _rings.data.held[String(x.id)] || '' };
        });
        (d.scene.performers || []).forEach(function (x) {
          var r = _rings.data.perfs[x.id] || null;
          _rings.names['n' + x.name] = r;
          _rings.who[x.name] = x.name;
          if (x.disambiguation) { _rings.names['n' + x.name + ' (' + x.disambiguation + ')'] = r; _rings.who[x.name + ' (' + x.disambiguation + ')'] = x.name; }
        });
        sceneRings();
      }, function (e) { console.error('[sbs] could not read the scene for its rings', e); });
      return;
    }
    if (!_rings.data) return;
    injectStyle();
    var N = _rings.names, kinds = _rings.kinds = {};
    Array.prototype.forEach.call(chips, function (n) {
      // A performer's chip shows its disambiguation after its name: read as one, as `n` keeps both forms; its review holds the name alone.
      var tagChip = !!(n.closest && n.closest('.form-group[data-field="tag_ids"]')), label = trim(n.textContent);
      var r = tagChip ? N['t' + label] : N['n' + label];
      // Its ring by id, for ᝯㄝₓ Annotator's pill in the Edit tab (`ringOf`); its note in its tooltip, whatever its ring (`withNote`).
      var one = tagChip ? label : _rings.who[label] || label, x = (((_rings.scene || {})[tagChip ? 'tags' : 'performers']) || []).filter(function (y) { return y.name === one; })[0];
      var NB = _rings.notes || (_rings.notes = notesBy((_rings.scene || {}).custom_fields)), nk = x ? (tagChip ? 'tag:' : 'performer:') + x.id : '';
      var cr = withNote(chipRing(r, keptRing(_rings.kept, _rings.map, tagChip ? 'tag' : 'perf', tagChip ? label : _rings.who[label] || label), tagChip && !!_rings.only[label]),
        nk && NB[nk], (tagChip ? '# Tag "' : '# Performer "') + C.tipEsc(one) + '"');
      ringOn(n, cr);
      if (x) kinds[nk] = (cr && cr.ring) || '';
    });
    fieldRings(form, _rings);
    editDismissed(form, _rings);
  }
  // Show Colors in Edit Forms off: each ring in an Edit form taken off, the Duration row with them, a studio's image's; nothing kept, so
  // turned on again it reads afresh.
  var EDIT_RING_CLASSES = '.sbs-ring-box,.sbs-ring-near,.sbs-ring-kept,.sbs-ring-only,.sbs-ring-d0,.sbs-ring-d1,.sbs-ring-d2,.sbs-ringtip';
  // A scene's dismissals in its Edit tab too, under the Tags and Performers boxes, read only - a reminder (the user, 2026-11-18: "Can we
  // [have] them (non-editable, but reminder) as well in the edit tab?"): each line in the box's form group, after its picker
  // (`Scenes/SceneDetails/SceneEditPanel.tsx`, a `Form.Group` with `data-field` per field), drawn as on the Details tab (`dismissedLine`),
  // once per read, put back where Stash's render took it out.
  function editDismissed(form, R) {
    var D = R.dismissed || { tags: [], perfs: [] }, nodes = R.dnodes || (R.dnodes = {});
    if (!R.dhere) return;
    Array.prototype.forEach.call(form.querySelectorAll('.sbs-dismissed'), function (n) { if (n !== nodes.tags && n !== nodes.perfs && n.parentNode) n.parentNode.removeChild(n); });
    [['tags', 'tag_ids', true], ['perfs', 'performer_ids', false]].forEach(function (k) {
      var list = D[k[0]] || [], g = form.querySelector('.form-group[data-field="' + k[1] + '"]'), c = g && g.querySelector('.react-select__control');
      var sel = c && c.parentNode, par = sel && sel.parentNode;   // the picker's root, and what holds it
      if (!list.length || !par) return;
      var n = nodes[k[0]] || (nodes[k[0]] = dismissedLine(list, k[2], R.dhere));
      if (n.parentNode !== par || n.previousSibling !== sel) par.insertBefore(n, sel.nextSibling);
    });
  }
  function editRingsOff() {
    ['scene-edit-details', 'performer-edit', 'studio-edit', 'tag-edit'].forEach(function (id) {
      var form = document.getElementById(id);
      if (!form) return;
      Array.prototype.forEach.call(form.querySelectorAll('.sbs-dismissed'), function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
      Array.prototype.forEach.call(form.querySelectorAll(EDIT_RING_CLASSES), function (n) { ringOn(n, null); });
      var row = form.querySelector('.form-group[data-field="sbs-duration"]'), logo = id === 'studio-edit' ? document.querySelector('.detail-container img.logo') : null;
      if (row && row.parentNode) row.parentNode.removeChild(row);
      if (logo) ringOn(logo, null);
    });
    if (_rings.key) _rings = { key: '', data: null };
    if (_erings.key) _erings = { key: '', data: null };
  }
  // The scene's other fields, read off the Edit tab as it shows them now - its boxes as typed, so a ring comes and goes with the text;
  // nothing is asked for them. The studio as saved rings by its name or an alias, one picked since by its name.
  // An alternate title against the recorded entries, as the Edit tab rings it: a box's title - the year after it set aside - in the near
  // ring, being in the box's other field; one apart in letter case, spacing or numbering near too. A match either way beats one apart
  // either way. Published to ᝯㄝₓ Alternate Titles & Studios (`altTitleNear`), whose hover box says the same in yellow.
  function altTitleRing(map, t, tp) {
    var as = fieldMatch(map, 'title', t, tp), bare = fieldMatch(map, 'title', String(t).replace(/ \(\d{4}\)$/, ''), tp);
    var hit = as && as.ring === 'box' ? as : bare && bare.ring === 'box' ? bare : null;
    return hit ? { ring: 'near', tip: '# **' + C.tipEsc(hit.box) + '**\'s title, an alternate title here (recorded ' + hit.at + ')' } : as || bare;
  }
  function fieldRings(form, R) {
    var map = R.map, tp = R.tp;
    // Scene Variants' base title, its custom field's box in Stash's editor, as the title: the match ring where a recorded entry's title
    // is it (the user, 2026-11-18: "a base title for a partial scene matching the stashbox does not display in Green").
    // A row's field by its value box's placeholder - Stash's `CustomFieldsInput` writes the field there, a saved row's name being a label
    // and a new row's a box (`Shared/CustomFields.tsx`).
    Array.prototype.forEach.call(form.querySelectorAll('.custom-fields-row'), function (row) {
      var vi = row.querySelector('.custom-fields-value input');
      if (!vi) return;
      var m = tp && tp.field && vi.getAttribute('placeholder') === tp.field && str(vi.value) ? fieldMatch(map, 'title', str(vi.value), null) : null;
      ringOn(vi, m ? withValue(m, 'Base title', vi.value) : null);
    });
    // A match first, then the rest as the page ranks them (`ringOrder`).
    var kept = function (k, f) {
      var sf = k === 'studio' ? SCENE_STUDIO : SCENE_MARKED.indexOf(k) !== -1 ? SCENE_FIELDS.filter(function (x) { return x.input === k; })[0] : null;
      return function (n, v) {
        var m = f(n), off = !m && sf ? offRing('scenes', R.scene, map, sf, k, v(n), tp) : null;
        // The studio only here alone: one an entry names otherwise is the Compare's to judge, as on the page.
        if (off && k === 'studio' && off.ring !== 'only') off = null;
        return m && m.ring === 'box' ? m : ringOrder(m, keptRing(R.kept, map, k, v(n)), off);
      };
    };
    // `say` the value's label, named in the tooltip (`withValue`).
    // A field's ring by its note key, for ᝯㄝₓ Annotator's pill (`ringOf`).
    var each = function (sel, f, k, v, say) {
      Array.prototype.forEach.call(form.querySelectorAll(sel), function (n) {
        var nk = !k ? '' : k === 'url' ? C.noteKey('url', (v || val)(n)) : k, NB = R.notes || (R.notes = notesBy((R.scene || {}).custom_fields));
        var r = withNote(withValue(k ? kept(k, f)(n, v) : f(n), say, (v || val)(n)), nk && NB[nk], say ? '# ' + say : '');
        ringOn(n, r);
        if (k && R.kinds) R.kinds[nk] = (r && r.ring) || '';
      });
    };
    var val = function (n) { return n.value; };
    var labelOf = function (k) { return (SCENE_FIELDS.filter(function (x) { return x.input === (k === 'url' ? 'urls' : k); })[0] || {}).label; };
    var field = function (k) { return '.form-group[data-field="' + k + '"] '; };
    ['title', 'date', PROD, 'code', 'director'].forEach(function (k) { each(field(k) + 'input', function (n) { return fieldMatch(map, k, n.value, tp); }, k, val, labelOf(k)); });
    each(field('details') + 'textarea', function (n) { return fieldMatch(map, 'details', n.value); }, 'details', val, labelOf('details'));
    each(field('urls') + 'input', function (n) { return fieldMatch(map, 'url', n.value); }, 'url', val, labelOf('url'));
    // The studio's whole box, as every other field's (the user, 2026-11-09: "Make it outline of the box instead"), read off its text.
    each(field('studio_id') + '.react-select__control', function (n) {
      var v = n.querySelector('.react-select__single-value'), t = v ? trim(v.textContent) : '';
      return t && t === R.studioName ? R.studio : fieldMatch(map, 'studio', t);
    }, 'studio', function (n) { var v = n.querySelector('.react-select__single-value'); return v ? trim(v.textContent) : ''; });
    // Alternate Titles & Studios' list (the user, 2026-11-09): one that is a box's recorded title, with or without the year after it.
    // A row is a box, read by its value - its ring kept while it has the focus, as the title's - or a span, by its text. One that is a box's
    // title rings as a name that is a box's alias (the user, 2026-11-17: "We should get the same for an Alt-Title that is a title on
    // stashbox"): the near ring - in the box's other field.
    var altText = function (n) { return trim(n.tagName === 'INPUT' ? n.value : n.textContent); };
    // One a review keeps as only here (Keep Title, `title+`): the only-here ring, its reason under it, as a kept tag's (the user,
    // 2026-11-20: "the new alt-title remains uncircled, even after a page refresh - should be white circled"); its note in any case.
    each(field('ats-alternate-titles') + '.ats-alt-text', function (n) {
      var v = altText(n), hit = null;
      (R.kept || []).some(function (p) {
        if (p.sign !== 'title+' || spaceKey(p.url).toLowerCase() !== spaceKey(v).toLowerCase()) return false;
        hit = { ring: 'only', tip: '# Kept; not on **' + C.tipEsc(p.box) + '**\'s entry (reviewed ' + (p.date || 'undated') + ')' +
          (p.reason && !isMark(p.reason) ? '\nReason :: ' + tipNote(p.reason) : '') };
        return true;
      });
      return withNote(altTitleRing(map, v, tp) || hit, (R.notes || (R.notes = notesBy((R.scene || {}).custom_fields)))[C.noteKey('alttitle', v)], '# Alternate title');
    }, null, altText, 'Alternate title');
    durationRow(form, map, R.files, !!(R.scene || {}).promo, R.kept);
    coverRing(form.querySelector('img.scene-cover'), map, 'cover', 'scene');
  }
  // The cover (the user, 2026-11-09: "is there a way to show a matching Cover image?"; "the same color as the pruned tag outline for a lesser
  // score"): the Edit tab's picture fingerprinted here, against the one each record keeps (`cover`, taken at Record Official Entry) - the
  // match ring within IMAGE_BITS, the pruned tag's within COVER_NEAR_BITS, nothing past it. `bits` the picture's, `map` the records.
  // 20 of 64: two unrelated pictures differ in about 32, so 20 or fewer happens by chance about 2 times in 1,000 (binomial, 0.0018), while the
  // same frame cropped, recolored or retouched lands from 13 to 20.
  var COVER_NEAR_BITS = 20;
  // `k` the record's key, `cover` or a studio's `image`; `one` the entity.
  function coverVerdict(bits, map, k, one) {
    var best = null, what = k === 'cover' ? 'cover' : 'image';
    Object.keys(map || {}).forEach(function (b) {
      var theirs = map[b] && hexBits(map[b][k]);
      if (!theirs) return;
      var d = hamming(bits, theirs);
      if (!best || d < best.d) best = { b: b, d: d, at: map[b].recorded || 'undated' };
    });
    if (!best || best.d > COVER_NEAR_BITS) return null;
    return best.d <= IMAGE_BITS
      ? { ring: 'box', tip: '# Same picture as **' + C.tipEsc(best.b) + '**\'s ' + what + ' (recorded ' + best.at + ')\n' + best.d + ' of 64 fingerprint bits differ - ' + IMAGE_BITS +
        ' or fewer is the same picture, resized or saved again.' }
      : { ring: 'near', tip: '# Close to **' + C.tipEsc(best.b) + '**\'s ' + what + ' (recorded ' + best.at + ')\n' + best.d + ' of 64 fingerprint bits differ - over ' +
        IMAGE_BITS + ', so not the same picture saved again, but ' + COVER_NEAR_BITS + ' or fewer: most likely the same frame cropped, recolored or retouched.' };
  }
  // Read once per picture shown - a cover picked or reset in the form is read again; one that cannot be read gets no ring.
  var _cover = { src: '', bits: null };
  function coverRing(img, map, k, one) {
    var src = img ? img.getAttribute('src') || '' : '';
    if (!img || !src) return;
    if (!Object.keys(map || {}).some(function (b) { return map[b] && hexBits(map[b][k]); })) { ringOn(img, null); return; }
    if (_cover.src !== src) {
      _cover = { src: src, bits: null };
      imageBits(src).then(function (bits) { if (_cover.src === src) { _cover.bits = bits; ringOn(img, coverVerdict(bits, map, k, one)); } }, function () { /* not read: no ring */ });
      return;
    }
    if (_cover.bits) ringOn(img, coverVerdict(_cover.bits, map, k, one));
  }
  // The file's duration, read only, under Director (the user, 2026-11-09: "Bring the duration as a read-only in the Edit view and apply
  // outline there"): Stash's form has no box for it. Built once from Director's markup; its text set only when it differs, so a page at
  // rest writes nothing. Each file's duration, ringed where one matches a box's recorded duration.
  function durationRow(form, map, files, promo, pins) {
    var donor = form.querySelector('.form-group[data-field="director"]'), row = form.querySelector('.form-group[data-field="sbs-duration"]');
    var lens = (files || []).map(function (x) { return x && x.duration; }).filter(function (d) { return typeof d === 'number' && d > 0; });
    if (!donor || !lens.length) { if (row && row.parentNode) row.parentNode.removeChild(row); return; }
    if (!row) {
      var dl = donor.firstElementChild, dv = donor.lastElementChild, di = donor.querySelector('input');
      row = el('div', donor.className);
      row.setAttribute('data-field', 'sbs-duration');
      var label = row.appendChild(el(dl && dl.tagName === 'LABEL' ? 'label' : 'div', dl ? dl.className : '', 'Duration'));
      label.title = 'How long the scene\'s files run, read only - Stash takes it from the file. Outlined where one matches the duration a stash-box\'s ' +
        'recorded entry for this scene gives, by under ' + DRIFT_OK + '% of drift; otherwise in the color of the main file\'s drift from it. Shown by ' + PLUGIN_NAME + '.';
      var col = row.appendChild(el('div', dv && dv !== dl ? dv.className : ''));
      var box = col.appendChild(el('input', (di ? di.className : 'form-control') + ' sbs-readonly'));
      box.type = 'text';
      box.readOnly = true;
      box.tabIndex = -1;
      box.addEventListener('mousedown', function (ev) { ev.preventDefault(); });   // no caret in a box nothing can be typed into
      donor.parentNode.insertBefore(row, donor.nextSibling);
    }
    var input = row.querySelector('input'), text = lens.map(function (d) { return lengthText({ official: Math.round(d) }); }).join(', ');
    if (input.value !== text) input.value = text;
    ringOn(input, durationRing(map, lens, promo, pins));
  }

  // ── Rings on a performer's, studio's or tag's Edit tab ─────────────────────
  // (the user, 2026-11-10: "bring the same visual to Performers, Studios and Tags, in Edit mode where outlines indicate matching with
  // Stashbox"; "C: it's robust and already proven to work"): as a scene's, read off the entity's record of each box (`entryOf`), never
  // the box - once each time the Edit tab opens, so a record or a save made since is read. Each field the compare compares, by Stash's
  // `data-field`, a list's every row; a picker by what it shows; a studio's image by its fingerprint, as a scene's cover.
  var EDIT_FORMS = { performers: 'performer-edit', studios: 'studio-edit', tags: 'tag-edit' };
  var ONE_FIND = { performers: 'findPerformer', studios: 'findStudio', tags: 'findTag' };
  var _erings = { key: '', data: null };
  function entityRead(type, id) {
    var sel = type === 'performers' ? 'country ' : type === 'studios' ? 'parent_studio { id name aliases stash_ids { stash_id } } ' : '';
    return gqlRequest('query SBSEntityRings($id: ID!) { ' + ONE_FIND[type] + '(id: $id) { id name ' + sel + 'custom_fields } }', { id: id }).then(function (d) {
      return (d || {})[ONE_FIND[type]] || null;
    });
  }
  // The first box whose record has `v` for field `f` (record key `k`), as the compare matches it - any case where it folds, a URL by
  // `urlKey`; a name apart in letter case alone the `case` ring, where no box has it exactly.
  function entryMatch(map, f, k, v, one) {
    var t = spaceKey(v), hit = null, near = null;
    if (!t) return null;
    Object.keys(map || {}).some(function (b) {
      var r = map[b];
      if (!r || typeof r !== 'object') return false;
      var theirs = (Array.isArray(r[k]) ? r[k] : [r[k]]).map(str).filter(Boolean), at = ' (recorded ' + (r.recorded || 'undated') + ')';
      var ok = theirs.some(function (x) { return k === 'urls' ? urlKey(x) === urlKey(t) : f.fold ? spaceKey(x).toLowerCase() === t.toLowerCase() : spaceKey(x) === t; });
      if (!ok && !near && k === 'name' && theirs.some(function (x) { return spaceKey(x).toLowerCase() === t.toLowerCase(); })) {
        near = { ring: 'near', tip: '# Same as **' + C.tipEsc(b) + '**\'s but for letter case: "' + C.tipEsc(theirs[0]) + '"' + at };
      }
      var sw = !ok && !near ? swapOf(r, k, t) : '';
      if (sw) near = { ring: 'near', swap: true, tip: '# ' + swapHead(b, k, one) + '\n' + swapLine(r, k) + at + '.' };
      if (ok) hit = { ring: 'box', tip: '# Same as **' + C.tipEsc(b) + '**\'s entry' + at, box: b, at: r.recorded || 'undated' };
      return ok;
    });
    return hit || near;
  }
  // The name one of a box's recorded aliases, or an alias its recorded name, in any letter case (the user, 2026-11-16: "If a name exist
  // as an alias and vice versa, shouldn't they be displayed in Yellow?" - "Go ahead"): the box's form of it, or ''.
  function swapOf(r, k, t) {
    var other = k === 'name' ? r.aliases : k === 'aliases' ? r.name : null, hit = '';
    (Array.isArray(other) ? other : other ? [other] : []).some(function (x) { return spaceKey(str(x)).toLowerCase() === spaceKey(t).toLowerCase() && !!(hit = str(x)); });
    return hit;
  }
  function swapHead(b, k, one) {
    return (k === 'name' ? 'An alias on **' : 'The name on **') + C.tipEsc(b) + '**\'s entry';
  }
  function swapLine(r, k) { return k === 'name' ? 'Its name there: "' + C.tipEsc(str(r.name)) + '"' : 'Its name there, an alias here'; }
  // Only here: no recorded entry has it - on none of their lists; a single value, each entry leaving that field empty (the user,
  // 2026-11-16: "I think we would benefit from having another color (blue or violet) for only here" - "Go ahead").
  function onlyHere(map, f, k, v) {
    var boxes = Object.keys(map || {}).filter(function (b) { var r = map[b]; return !!r && typeof r === 'object' && hasOwn(r, k); });
    return !!spaceKey(v) && boxes.length > 0 && (f.list ? entryDiffers(map, f, k, v).length === boxes.length : boxes.every(function (b) { return !str(map[b][k]); }));
  }
  // A name or disambiguation kept unlike the box's by Keep Name: the box's, recorded in "ᱜ╦╦🞮_StashBox_Official_Names", is the record's.
  function namedRing(R, t, k, v, one) {
    var hit = null;
    if (!spaceKey(v)) return null;
    Object.keys(R.named || {}).some(function (b) {
      var r = R.map[b], o = officialParts(t, R.named[b]);
      if (!r || typeof r !== 'object' || !str(r[k]) || spaceKey(o[k]) !== spaceKey(r[k])) return false;
      hit = { ring: 'kept', tip: '# Kept; differs from **' + C.tipEsc(b) + '**\'s ' + k + ': "' + C.tipEsc(str(r[k])) + '"\nIts official name recorded by **Keep Name**' +
        (R.namedOn[b] ? ' (' + R.namedOn[b] + ')' : '') + '.' };
      return true;
    });
    return hit;
  }
  // A match first, then the rest ranked as the entity's own page marks them (the user, 2026-11-17: "Why is the only here on the edit
  // tab different than on the details tab / main view? It should be the same"; a field kept with a reason rang kept): a name in the
  // box's other field or apart in letter case, then only here, then kept - as a scene's fields (`ringOrder`).
  function entryRing(R, t, f, k, v, one) {
    var m = entryMatch(R.map, f, k, v, one), note = noteFor(R.data, f, k, str(v));
    if (m && m.ring === 'box') return withNote(m, note);
    var kept = k === 'name' || k === 'disambiguation' ? namedRing(R, t, k, v, one) : keptRing(R.kept, R.map, k === 'aliases' ? 'a' : k === 'urls' ? 'url' : k, v, one);
    return withNote(ringOrder(m, kept, m ? null : offRing(t.key, R.data, R.map, f, k, v)), note);
  }
  // `m` a near ring or null, `kept` a review's or Keep Name's, `off` what the page marks: a name in the box's other field (the page's
  // near), only here, kept, one apart in letter case alone (kept on the page, Keep Name's still beating it), the page's kept - a
  // review's tooltip, reason and all, a part of its own after another's.
  function ringOrder(m, kept, off) {
    var r = (m && m.swap ? m : null) || (off && off.ring === 'only' ? off : null) || kept || m || off;
    // Only here with no review or note: the tooltip alone (`chipRing`).
    if (r && r === off && off.ring === 'only' && !kept) return { ring: '', tip: off.tip };
    if (!r || !kept || r === kept) return r;
    return { ring: r.ring, tip: joinTips(sansNote(r.tip, kept.tip), kept.tip) };
  }
  // `tip` without an Annotation row whose words `keptTip`'s Reason row says: the same words once.
  function sansNote(tip, keptTip) {
    return tip.split('\n').filter(function (l) { return l.indexOf('Annotation :: ') !== 0 || ('\n' + keptTip + '\n').indexOf('\nReason :: ' + l.slice(14) + '\n') === -1; }).join('\n');
  }
  // Two tooltips as one, the second a part of its own under its heading: a line it repeats from the first left out - an alias or a URL
  // named once (the user, 2026-11-17: "the URL is displayed twice in the tooltip. Check if similar issues in SBS tooltips").
  // An Edit form's ring names the value it is on, under its heading, as a URL's does - green, yellow and red alike: its box may cut it (the
  // user, 2026-11-18: a green alias's tooltip not repeating the alias; "Green and Yellow alternate titles. The Red Circled title tooltip in
  // the edit tab should allign with the URL style format"). Said once: not where the tooltip has the line already (`offRing`'s, a URL's).
  function withValue(r, label, v) {
    var line = label + ' :: "' + C.tipEsc(str(v)) + '"';
    if (!r || !r.tip || !label || !str(v) || ('\n' + r.tip + '\n').indexOf('\n' + line + '\n') !== -1) return r;
    var at = r.tip.indexOf('\n');
    return Object.assign({}, r, { tip: at === -1 ? r.tip + '\n' + line : r.tip.slice(0, at) + '\n' + line + r.tip.slice(at) });
  }
  function joinTips(a, b) {
    var have = String(a).split('\n');
    return a + '\n\n#' + String(b).split('\n').filter(function (l, i) { return i === 0 || !l || have.indexOf(l) === -1; }).join('\n');
  }
  // A note on the value, said in whatever tooltip it has - a green or a yellow ring's as a kept one's reason (the user, 2026-11-20: "A
  // matching attribute or entity (green) with an annotation: the tooltip does not show annotation. Anything with annotation should show
  // it in the tooltip"): a row under it, not where the tooltip has the note already; `head`, the tooltip of a noted value with no other.
  function withNote(r, note, head) {
    var row = note && !isMark(note) ? tipNote(note) : '';
    if (!row) return r;
    if (!r || !r.tip) return head ? { ring: (r && r.ring) || '', tip: head + '\nAnnotation :: ' + row } : r;
    return r.tip.indexOf(row) !== -1 ? r : Object.assign({}, r, { tip: r.tip + '\nAnnotation :: ' + row });
  }
  // An entity's notes by key (`ᱜ╦╦🞮_Annotations`, as ᝯㄝₓ Annotator keys them).
  function notesBy(cf) {
    var out = {};
    C.notesOf((cf || {})[NOTES]).list.forEach(function (n) { out[n.key] = n.note; });
    return out;
  }
  // A scene's tag chip: its own ring where it has one, its tooltip with a review's; one without, ringed as the page marks it - only
  // here where no recorded entry names it (`tagOnlyHere`), kept by a review - its status said after the review.
  function chipRing(r, kept, only) {
    if (r && r.ring === 'box') return r;
    // Below a box's tag, or an Unprunable Parent Tag above one: yellow still once a review or a note keeps it, the review's lines
    // under its own (the user, 2026-11-20: "Even after a review, it should remain Yellow ringed").
    if (r && r.ring) return kept ? { ring: r.ring, tip: joinTips(r.tip, kept.tip) } : r;
    // Only here and kept by nothing - no review, no note: its tooltip and no ring (the user, 2026-11-18: "I think we should remove the
    // white circles on only here no review/note"); kept, the only-here ring before the kept one, as the page ranks them. Held on purpose
    // though no review keeps it (`r.held`, `ringsOf`'s): the only-here ring, its tooltip saying why.
    if (!kept) return r ? (only && r.held ? { ring: 'only', tip: r.tip + '\n\n' + r.held } : r) : null;
    var ring = only ? 'only' : 'kept';
    return { ring: ring, tip: r && r.tip ? joinTips(kept.tip, r.tip) : kept.tip };
  }
  // A scene's tag no recorded entry names - by its name, an alias or its official name - where the scene records the boxes' tag lists.
  function tagOnlyHere(tg, lists) {
    var boxes = Object.keys(lists || {});
    return boxes.length > 0 && boxes.every(function (b) {
      var want = lists[b].names.map(looseKey);
      return !recordKeysOf(tg, 'aliases', b).some(function (q) { return want.indexOf(q) !== -1; });
    });
  }
  // A picker shows a name, not what is stored - a country's code, a parent's id: the saved value rings while the picker still shows what
  // it showed first; a parent picked since, by the name it shows. The parent as saved by its name, an alias or its link to the box's.
  function pickerRing(g, R, t, f, k, one) {
    var c = g.querySelector('.react-select__control');
    if (!c) return;
    var sv = c.querySelector('.react-select__single-value'), shown = sv ? trim(sv.textContent) : '', e = R.data, r = null;
    if (shown && R.shown[k] === undefined) R.shown[k] = shown;
    if (shown && shown === R.shown[k]) {
      if (k === 'country') r = entryRing(R, t, f, k, e.country, one);
      else if (e.parent_studio) {
        var p = e.parent_studio, sids = (p.stash_ids || []).map(function (x) { return String(x.stash_id).toLowerCase(); });
        [p.name].concat(p.aliases || []).some(function (n) { return !!(r = entryMatch(R.map, f, k, n, one)); });
        if (!r) Object.keys(R.map).some(function (b) {
          var x = R.map[b];
          if (!x || typeof x !== 'object' || !x.parentSid || sids.indexOf(x.parentSid) === -1) return false;
          r = { ring: 'box', tip: '# Same parent as **' + C.tipEsc(b) + '**\'s entry: "' + C.tipEsc(str(x.parent)) + '" (recorded ' + (x.recorded || 'undated') + ')' };
          return true;
        });
      }
    } else if (k === 'parent' && shown) r = entryMatch(R.map, f, k, shown, one);
    ringOn(c, r);
  }
  function entityRings() {
    var at = /^\/(performers|studios|tags)\/(\d+)(?:\/|$)/.exec(window.location.pathname), form = at && document.getElementById(EDIT_FORMS[at[1]]);
    // Out of the Edit tab nothing is kept: the next one opened reads again.
    if (!form) { _erings = { key: '', data: null }; return; }
    var key = at[1] + '/' + at[2];
    if (_erings.key !== key) {
      _erings = { key: key, data: null };
      entityRead(at[1], at[2]).then(function (e) {
        if (_erings.key !== key || !e) return;
        var cf = e.custom_fields || {};
        _erings = { key: key, data: e, map: officialEntryOf(cf[OFFICIAL_ENTRY]).map, kept: keepsOf(cf, e), named: officialOf(cf[FIELD]) || {},
          namedOn: officialDatesOf(cf[FIELD]), shown: {} };
        entityRings();
      }, function (err) { console.error('[sbs] could not read the ' + at[1].replace(/s$/, '') + ' for its rings', err); });
      return;
    }
    if (!_erings.data) return;
    injectStyle();
    var t = TYPE_BY[at[1]], R = _erings, one = t.label.toLowerCase();
    t.fields.forEach(function (f) {
      var k = entryKey(f), sel = '.form-group[data-field="' + (k === 'aliases' && t.key === 'performers' ? 'alias_list' : k === 'parent' ? 'parent_id' : k) + '"]';
      if (k === 'country' || k === 'parent') { var g = form.querySelector(sel); if (g) pickerRing(g, R, t, f, k, one); return; }
      Array.prototype.forEach.call(form.querySelectorAll(sel + ' input,' + sel + ' textarea,' + sel + ' select'), function (n) { ringOn(n, withValue(entryRing(R, t, f, k, n.value, one), f.label, n.value)); });
    });
    if (t.images) coverRing(document.querySelector('.detail-container img.logo'), R.map, 'image', one);
  }

  // ── What differs on an entity's own page ──────────────────────────────────
  //
  // The user, 2026-11-16: "an option to mark an attribute value (hithlighted orange) in the detail page when its value differs from
  // some of the stashboxes it has recorded. In that case, display the note associated if one exists too. This should be a setting ON
  // by default", then "Go ahead with the note shows on hover only". A value on a performer's, studio's, tag's or scene's own page
  // that a stash-box's recorded entry (`OFFICIAL_ENTRY`) has otherwise: its text in the color of the ring on what is kept here
  // unlike the stash-box, its tooltip each such box's recorded value and the note on it - the review's reason or the field's note
  // (`ᱜ╦╦🞮_Annotations`). Read from the record alone, once the page opens and again on return from its Edit form; the stash-box is never
  // asked. Where Stash draws a list as one line - the aliases - the line is marked, its tooltip naming the values. Not marked: a
  // performer's URLs (site buttons), a scene's date, studio, URLs and performers, and a scene's field its entry has none of.
  // Where each field's value is drawn: a selector, or a finder handed the page and the value.
  // A scene's Details tab: its details, tags and performers in a row of their own after `.scene-details` (read: Stash's
  // `SceneDetailPanel.tsx`, in the release and in development alike) - its tab's pane holds them all (the user, 2026-11-17: "Scenes don't show Mauve
  // in the Details tab": a tag was looked for inside `.scene-details` and never found).
  function scenePane(root) {
    var d = root.querySelector('.scene-details');
    return (d && d.closest && d.closest('.tab-pane')) || (d && d.parentNode && d.parentNode.parentNode) || root;
  }
  var sceneH6 = function (root, v) {   // "Studio Code: X", "Director: X" - by the value after its label, whatever the language
    return Array.prototype.filter.call(root.querySelectorAll('.scene-details h6'), function (h) {
      var t = h.textContent, at = t.indexOf(':');
      return at !== -1 && spaceKey(t.slice(at + 1)) === spaceKey(v);
    })[0] || null;
  };
  // "Production Date: January 5, 2023" - Stash writes the date in the reader's language (`formatFuzzyDate`), so it is found by its
  // numbers: the first line under the details, in the page's order, that holds the year, no clock, and no number the date has
  // not. The Created and Updated lines carry a time; the code and the director come after it.
  var sceneDateH6 = function (root, v) {
    var parts = String(v || '').split('-').map(Number).filter(function (n) { return n > 0; });
    if (!parts.length) return null;
    return Array.prototype.filter.call(root.querySelectorAll('.scene-details h6'), function (h) {
      var t = h.textContent, at = t.indexOf(':'), rest = at === -1 ? '' : t.slice(at + 1), nums = (rest.match(/\d+/g) || []).map(Number);
      return rest.indexOf(':') === -1 && nums.indexOf(parts[0]) !== -1 && nums.every(function (n) { return parts.indexOf(n) !== -1; });
    })[0] || null;
  };
  // A `DetailItem`'s value by its field's class (read: `Shared/DetailItem.tsx`, `detail-item-value <id with hyphens>`); `key` puts two
  // fields drawn in one - a career's start and end - on one mark.
  var dv = function (cls) {
    var find = function (root) {
      return Array.prototype.filter.call(root.querySelectorAll('.detail-item-value'), function (n) { return n.classList.contains(cls); })[0] || null;
    };
    find.key = 'dv:' + cls;
    return find;
  };
  var DETAIL_AT = {
    performers: { Name: '.performer-name', Disambiguation: '.performer-disambiguation', Alias: '.alias-head', Gender: dv('gender'),
      Birthdate: dv('age'), 'Death Date': dv('death-date'), Ethnicity: dv('ethnicity'),
      Country: dv('country'), 'Eye Color': dv('eye-color'), 'Hair Color': dv('hair-color'),
      Height: dv('height'), Measurements: dv('measurements'), 'Fake Tits': dv('fake-tits'),
      'Career Start': dv('career-length'), 'Career End': dv('career-length'), Tattoos: dv('tattoos'),
      Piercings: dv('piercings') },
    studios: { Name: '.studio-name', Alias: '.alias-head', URL: dv('urls'), Parent: dv('parent-studios') },
    tags: { Name: '.tag-name', Description: dv('description'), Alias: '.alias-head' },
    scenes: { Title: 'h3.scene-header > *', Date: '.scene-subheader .date', 'Production Date': sceneDateH6, Code: sceneH6, Director: sceneH6,
      Details: function (root) { return scenePane(root).querySelector('p.pre'); } },
  };
  // A scene's fields its page marks, and its Edit tab rings alike where no other ring is.
  var SCENE_MARKED = ['title', 'date', 'production_date', 'code', 'director', 'details'];
  var DETAIL_EDIT = { performers: 'performer-edit', studios: 'studio-edit', tags: 'tag-edit', scenes: 'scene-edit-details' };
  var _dmarks = { key: '', plan: null, on: [], ringed: [] };
  // The boxes whose record has field `k` otherwise than `v` - one of a list's values, missing from its list: `[{ box, theirs, at }]`.
  function entryDiffers(map, f, k, v) {
    var t = spaceKey(v), out = [];
    if (!t) return out;
    Object.keys(map || {}).forEach(function (b) {
      var r = map[b];
      if (!r || typeof r !== 'object' || !hasOwn(r, k)) return;
      var theirs = (Array.isArray(r[k]) ? r[k] : [r[k]]).map(str).filter(Boolean);
      var same = theirs.some(function (x) { return k === 'urls' ? urlKey(x) === urlKey(t) : f.fold ? spaceKey(x).toLowerCase() === t.toLowerCase() : spaceKey(x) === t; });
      if (!same) out.push({ box: b, theirs: theirs, at: r.recorded || 'undated' });
    });
    return out;
  }
  // The boxes whose record has field `k` of entity `e` otherwise than `v`, as a page marks it and an Edit form rings it. On a scene, a
  // field the box's entry has none of is no difference, as the Compare reads it (`sceneDiffs`: never what only this scene has) - the
  // user, 2026-11-16: the Director "turns red" - until the Compare listed it, a field only here in the only-here color since (the user,
  // 2026-11-17: "The page should color them"). A partial-duration scene's record is the entry of the scene it was cut from, its own
  // title that one's with a postfix (Scene Variants', `tp`): its title against the entry's with that postfix, as the Compare lists it -
  // the entry's own title in the tooltip - so a cut is marked as its full scene is (the user, 2026-11-18: "Full: Title is Red and shows
  // StashDB title ... Partial: Title is White and shows no StashDB title"); never marked where Scene Variants names no postfix (the
  // user, 2026-11-16: "it's the Title line").
  function markOff(type, e, map, f, k, v, tp) { map = recsWith(map, k); return heldHere(type, e, map, k, markOffOf(type, e, map, f, k, v, tp), tp); }
  // The records that can speak of field `k`: for a production date, those kept since the box was asked for one - a record from
  // before holds no word on it, so a date here is neither unlike it nor only here.
  function recsWith(map, k) {
    if (k !== PROD) return map;
    var out = {};
    Object.keys(map || {}).forEach(function (b) { if (map[b] && typeof map[b] === 'object' && hasOwn(map[b], PROD)) out[b] = map[b]; });
    return out;
  }
  function markOffOf(type, e, map, f, k, v, tp) {
    if (type !== 'scenes' || f.label !== 'Title') return entryDiffers(map, f, k, v);
    // The postfix the title wears before the rule's: a "Song - Promo" the rule would call "Song - Promo 1" is still "Song"'s cut.
    var cut = tp ? tp.worn || tp.postfix || '' : '', held = {}, asCut = {};
    Object.keys(map || {}).forEach(function (b) {
      var r = map[b];
      held[b] = heldLink(e, b);
      asCut[b] = !held[b] && cut && r && typeof r === 'object' && str(r.title) ? Object.assign({}, r, { title: str(r.title) + cut }) : r;
    });
    return entryDiffers(asCut, f, k, v).filter(function (o) { return held[o.box] || !!cut; }).map(function (o) {
      return held[o.box] ? o : Object.assign({}, o, { theirs: [str(map[o.box].title)].filter(Boolean) });
    });
  }
  // The note on value `v` of field `f` (`ᱜ╦╦🞮_Annotations`, keyed as ᝯㄝₓ Annotator keys it), or ''.
  function noteKeyOf(f, k, v) { return f.list ? C.noteKey(k === 'urls' ? 'url' : 'alias', v) : (NOTE_KEYS[f.input] || f.input || k); }
  function noteFor(e, f, k, v) {
    var key = noteKeyOf(f, k, v);
    var n = C.notesOf(((e && e.custom_fields) || {})[NOTES]).list.filter(function (x) { return x.key === key; })[0];
    return n ? n.note : '';
  }
  // The stash-boxes named as a reader says them (the user, 2026-11-17: "AS A STASH-BOX'S RECORDED ENTRY HAS IT -> Same as stash-box's
  // entry. (and no need to repeat the value after that)"; "NOT AS A STASH-BOX'S RECORDED ENTRY HAS IT -> Differs from stash-box's entry:
  // <SB_value>" - "Go ahead"): "**StashDB**'s entry", "**StashDB**'s and **FansDB**'s entries".
  function entriesOf(boxes) {
    var B = boxes.filter(function (b, i) { return boxes.indexOf(b) === i; }).map(function (b) { return '**' + C.tipEsc(b) + '**\'s'; });
    return !B.length ? 'the stash-box\'s entry' : B.length === 1 ? B[0] + ' entry' : B.slice(0, -1).join(', ') + ' and ' + B[B.length - 1] + ' entries';
  }
  // A marked value's tooltip, `x` = { off, list, note, label }: its heading - one box's value and date in it - then each box's value where
  // there are several, then the note on it.
  function boxesOf(x) { return x.off.map(function (o) { return o.box; }); }
  function recordedAt(x) { return x.off.length === 1 ? ' (recorded ' + x.off[0].at + ')' : ''; }
  // A box's title or name this entity keeps in another field - a scene's alternate title the Edit tab rings yellow (`altTitleRing`), an
  // alias in any letter case - marked `held`: said in the near ring's yellow wherever the box's value is shown (the user, 2026-11-18: "If
  // they match (yellow alt-title in edit tab), they should be displayed yellow in the tooltip. Same thing with Name and Alias").
  function heldHere(type, e, map, k, offs, tp) {
    var mine = type === 'scenes' && k === 'title' ? String(((e && e.custom_fields) || {})[ALT_TITLES] || '').split('\n').map(trim).filter(Boolean)
      : type !== 'scenes' && k === 'name' ? ((e && (e.alias_list || e.aliases)) || []).map(str).filter(Boolean) : [];
    if (!mine.length) return offs;
    return offs.map(function (o) {
      var one = {}, t = o.theirs.length === 1 ? o.theirs[0] : '';
      one[o.box] = map[o.box];
      var held = !!t && mine.some(function (a) { return type === 'scenes' ? !!altTitleRing(one, a, tp) : spaceKey(a).toLowerCase() === spaceKey(t).toLowerCase(); });
      return held ? Object.assign({}, o, { held: true }) : o;
    });
  }
  // A box's value as a tooltip says it: in quotes - `bare`, without - or, kept here in another field (`held`), in a pill in the near ring's color.
  function theirsText(o, bare) {
    var t = o.theirs.join(', ');
    return !o.theirs.length ? 'none' : o.held ? C.tipPill(t, '~') : bare ? C.tipEsc(t) : '"' + C.tipEsc(t) + '"';
  }
  // The tooltip of the sign beside a title or name whose box value is kept here in another field: which box, its value in the near pill,
  // and the sign's words.
  function heldTip(type, held) {
    var scene = type === 'scenes', boxes = held.map(function (o) { return o.box; });
    return '# ' + (scene ? 'The title' : 'The name') + ' on ' + entriesOf(boxes) + ', kept here as ' + (scene ? 'an alternate title' : 'an alias') + '\n' +
      held.map(function (o) { return C.tipEsc(o.box) + (scene ? ' Title' : ' Name') + ' :: ' + theirsText(o, true) + ' (recorded ' + o.at + ')'; }).join('\n') +
      '\n---\n' + (scene ? '**Alt=SB**: an alternate title (Alt) that is the stash-box\'s (SB) title.' : '**Alias =SB**: an alias that is the stash-box\'s (SB) name.');
  }
  function offHead(x) {
    var one = x.off.length === 1 ? x.off[0] : null;
    return '# ' + (x.list ? 'Not on ' + entriesOf(boxesOf(x)) : 'Differs from ' + entriesOf(boxesOf(x)) +
      (one ? ': ' + theirsText(one) : '')) + recordedAt(x);
  }
  function onlyHead(x) {
    return '# Only here: ' + (x.list ? 'not on ' + entriesOf(boxesOf(x)) : entriesOf(boxesOf(x)) + (x.off.length > 1 ? ' have none' : ' has none')) + recordedAt(x);
  }
  function nearHead(x) {
    var sw = x.off.filter(function (o) { return o.swap; }).map(function (o) { return o.box; });
    return '# ' + (x.label === 'Name' ? 'An alias on ' : 'The name on ') + entriesOf(sw.length ? sw : boxesOf(x)) + recordedAt(x);
  }
  function offLines(x) {
    return (x.off.length > 1 ? x.off.map(function (o) {
      return C.tipEsc(o.box) + ' (recorded ' + o.at + ') :: ' + (o.swap ? (x.list ? 'its name' : 'one of its aliases') : x.list ? 'not in its list' :
        theirsText(o));
    }) : []).concat(x.note ? ['Annotation :: ' + tipNote(x.note)] : []).join('\n');
  }
  // Several values on one element - an entity's aliases, a studio's URLs - in four sections: the box's name kept here as one (a near
  // match), what the box has too, what only this library has, then what a review dismissed from the box and this library still leaves
  // off (`dismissedVals`) (the user, 2026-11-18: "make it 4 sections ... 1. Matching StashDB Name - 2. Matching StashDB - 3. Only Here -
  // 4. Dismissed from StashDB"). Each section's values in as many columns as fit (Core's `~ ` lines), what they are to the box said once
  // on its heading, a note or a reason under them (the user, 2026-11-18: "spread the alias names on 2 (or even 3 or 4) columns ... No
  // need to put 'The name here', 'The same', 'Not on StashDB's Entry'... on each line. Put those on the 4 sections header lines").
  function sectionsTip(parts, dismissed) {
    var boxes = [], at = '', Q = C.tipEsc, gone = dismissed || [];
    var see = function (b, d) { if (boxes.indexOf(b) === -1) { boxes.push(b); at = at || d; } };
    parts.forEach(function (x) { (x.kind === 'box' ? [{ box: x.box, at: x.at }] : x.off || []).forEach(function (o) { see(o.box, o.at); }); });
    gone.forEach(function (r) { see(r.box, r.at); });
    var names = boxes.map(function (b) { return '**' + Q(b) + '**'; }).join(' / ');
    var sec = function (head, what, list, under) {
      if (!list.length) return '';
      // A value with a note or reason on its row alone, after the columns - never twice.
      var notes = list.filter(under).map(function (x) { return Q(x.v) + ' :: ' + under(x); });
      return '\n## ' + head + ' :: ' + what + list.filter(function (x) { return !under(x); }).map(function (x) { return '\n~ ' + Q(x.v); }).join('') +
        (notes.length ? '\n' + notes.join('\n') : '');
    };
    var note = function (x) { return x.note ? tipNote(x.note) : ''; };   // a note's or reason's words in the highlight, as in every tooltip
    var of = function (k) { return parts.filter(function (x) { return k ? x.kind === k : x.kind !== 'box' && x.kind !== 'near'; }); };
    var only = of(''), lacking = [];
    only.forEach(function (x) { (x.off || []).forEach(function (o) { lacking.push(o.box); }); });
    var days = gone.map(function (r) { return r.date; }).filter(Boolean).sort();
    var reviewed = days.length ? 'reviewed ' + days[0] + (days[days.length - 1] !== days[0] ? ' to ' + days[days.length - 1] : '') : 'undated review';
    var one = (parts[0] || gone[0] || {}).label, label = one === 'Alias' ? 'Aliases' : one + 's';
    return '# ' + label + ' against ' + entriesOf(boxes) + (boxes.length === 1 && at ? ' (recorded ' + at + ')' : '') +
      sec('Matching ' + names + ' Name', 'the name there', of('near'), note) + sec('Matching ' + names, 'the same', of('box'), note) +
      sec('Only Here', 'not on ' + entriesOf(lacking.length ? lacking : boxes), only, note) +
      sec('Dismissed from ' + names, reviewed, gone.map(function (r) { return Object.assign({}, r, { v: r.url }); }), function (r) {
        return r.reason && !isMark(r.reason) ? tipNote(r.reason) : '';
      });
  }
  // What a review dismissed - a recorded box's alias or URL left off on purpose (signs `a-`, `-`) - that the entity still leaves off, its
  // values `here`: `[{ box, url, date, reason, at, label }]`, `at` the record's date.
  function dismissedVals(e, map, label, here) {
    var sign = label === 'Alias' ? 'a-' : label === 'URL' ? '-' : '', key = label === 'URL' ? urlKey : function (v) { return spaceKey(v).toLowerCase(); };
    if (!sign) return [];
    var have = (here || []).map(key);
    return reviewsOf(e.custom_fields || {}, e).filter(function (r) {
      return r.sign === sign && map[r.box] && typeof map[r.box] === 'object' && have.indexOf(key(r.url)) === -1;
    }).map(function (r) { return Object.assign({}, r, { at: map[r.box].recorded || 'undated', label: label }); });
  }
  // In an Edit form, what the entity's own page marks (the user, 2026-11-16: "The eye color field is display in Red in details, but
  // no red circle in edit mode"): the ring on what is kept here unlike the stash-box, with the same tooltip - where no other ring is.
  function offRing(type, e, map, f, k, v, tp) {
    map = recsWith(map, k);
    var off = str(v) ? markOff(type, e, map, f, k, str(v), tp) : [];
    if (!off.length) return null;
    var only = onlyHere(map, f, k, str(v));
    var x = { off: off, list: !!f.list, note: noteFor(e, f, k, str(v)), label: f.label }, lines = offLines(x);
    return { ring: only ? 'only' : 'kept', tip: (only ? onlyHead(x) : offHead(x)) + '\n' + f.label + ' :: "' + C.tipEsc(str(v)) + '"' + (lines ? '\n' + lines : '') };
  }
  // The tooltip of an element's values in color `kind`: headed by the first value of that kind; under it each value.
  function valuesTip(kind, parts) {
    var x0 = parts.filter(function (x) { return x.kind === kind; })[0];
    return (kind === 'only' ? onlyHead(x0) : kind === 'near' ? x0.nearTip || nearHead(x0) : kind === 'box' ? '# Same as ' + entriesOf([x0.box]) + ' (recorded ' + x0.at + ')'
      : offHead(x0)) + '\n' + parts.map(function (x) {
      var lines = x.kind === 'box' ? (x.note ? 'Annotation :: ' + tipNote(x.note) : '') : offLines(x);
      return x.label + ' :: "' + C.tipEsc(x.v) + '"' + (lines ? '\n' + lines : '');
    }).join('\n');
  }
  // `[{ at, find, v, tip }]`: each value of entity `e` that differs, with where it is drawn and what its tooltip says. `tp`: a partial-
  // duration scene's title parts (Scene Variants'), its title read with its postfix.
  function detailPlan(type, e, tp) {
    var t = TYPE_BY[type], cf = e.custom_fields || {}, map = officialEntryOf(cf[OFFICIAL_ENTRY]).map, at = DETAIL_AT[type], out = [], by = {};
    var notes = {}, keeps = keepsOf(cf, e);
    C.notesOf(cf[NOTES]).list.forEach(function (n) { notes[n.key] = n.note; });
    if (Object.keys(map).length) t.fields.forEach(function (f) {
      var where = at[f.label];
      if (!where) return;
      var k = entryKey(f), v = f.here(e), vals = f.list ? (v || []).map(str).filter(Boolean) : [str(v)];
      var whole = typeof where === 'string' ? where : where.key;
      vals.forEach(function (x) {
        // A value one recorded entry has, as the Edit tab rings it green, is no mark, though another entry lacks it (the user,
        // 2026-11-17: "SBS with two stash-boxes ... Make it match").
        var has = type === 'scenes' ? fieldMatch(map, k, x, tp) : entryMatch(map, f, k, x, t.label.toLowerCase());
        var key = typeof where === 'string' ? where : where.key || f.label + '|' + x;
        var put = function (part) { (by[key] || (by[key] = out[out.push({ where: where, v: x, parts: [] }) - 1])).parts.push(part); };
        // As it is on a recorded entry: in the match ring's color (the user, 2026-11-17: "Details tab and Page / Main view should also
        // show green color on everything that deserves it").
        if (has && has.ring === 'box') { put({ label: f.label, v: x, list: !!f.list, kind: 'box', box: has.box, at: has.at, note: noteFor(e, f, k, x), nk: noteKeyOf(f, k, x) }); return; }
        var off = markOff(type, e, map, f, k, x, tp);
        if (!off.length) return;
        off.forEach(function (o) { if (swapOf(map[o.box], k, x)) o.swap = true; });
        // A scene's title near the box's - case, spacing, punctuation, numbering - in the near color, as its Edit tab rings it (the user,
        // 2026-11-17: "Why the Top line title is not colored in the edit tab the same way it is in the details tab?").
        var nearTitle = type === 'scenes' && has && has.ring === 'near' ? has.tip : '';
        put({ label: f.label, k: k, v: x, list: !!f.list, off: off, note: noteFor(e, f, k, x), nk: noteKeyOf(f, k, x), nearTip: nearTitle,
          kind: off.some(function (o) { return o.swap; }) || nearTitle ? 'near' : onlyHere(map, f, k, x) ? 'only' : 'kept' });
      });
      if (f.list && whole && by[whole]) {
        by[whole].dismissed = dismissedVals(e, map, f.label, vals);
        // An entity's aliases drawn one by one (`aliasCopy`): every one of them, in their order.
        if (f.label === 'Alias') by[whole].vals = vals;
      }
    });
    // A scene's studio only here - every recorded entry naming none: its logo marked, as its Edit tab rings it. One an entry names
    // otherwise is the Compare's to judge, alternate studios and all: not marked.
    // Scene Variants' base title (its custom field, `tp.field`) a recorded entry's title: in the match color, as the title is (the user,
    // 2026-11-18: "a base title for a partial scene matching the stashbox does not display in Green").
    var bf = type === 'scenes' && tp && tp.field, bv = bf ? str(cf[bf]) : '', bh = bv && Object.keys(map).length ? fieldMatch(map, 'title', bv, null) : null;
    if (bh) {
      out.push({ where: dv('custom-field-' + bf.toLowerCase().replace(/ /g, '-').replace(/_/g, '-')), v: bv,
        parts: [bh.ring === 'box' ? { label: 'Base title', v: bv, list: false, kind: 'box', box: bh.box, at: bh.at, note: '' }
          : { label: 'Base title', v: bv, list: false, off: [], note: '', nearTip: bh.tip, kind: 'near' }] });
    }
    var stName = type === 'scenes' && e.studio ? str(e.studio.name) : '';
    if (stName && Object.keys(map).length && onlyHere(map, SCENE_STUDIO, 'studio', stName)) {
      var stOff = markOff(type, e, map, SCENE_STUDIO, 'studio', stName);
      if (stOff.length) out.push({ where: '.scene-header-container .studio-logo', v: stName, bare: !keptRing(keepsOf(cf, e), map, 'studio', stName),
        parts: [{ label: 'Studio', v: stName, list: false, off: stOff, note: noteFor(e, SCENE_STUDIO, 'studio', stName), nk: 'studio', kind: 'only' }] });
    }
    // A scene's tags and performers are ringed on their pills, as in the Edit tab (`pillRings`).
    // An element holding several values - a performer's aliases - in the color of the most telling: kept, then near, then only here,
    // then a match.
    out.forEach(function (item) {
      var kinds = item.parts.map(function (x) { return x.kind; });
      item.kind = ['kept', 'near', 'only', 'box'].filter(function (k) { return kinds.indexOf(k) !== -1; })[0];
      // A box's title or name this entity keeps in another field (`heldHere`): the sign beside it (`heldSign`).
      var held = [];
      item.parts.forEach(function (x) { (x.off || []).forEach(function (o) { if (o.held) held.push(o); }); });
      item.held = held.length ? heldTip(type, held) : '';
      // Each alias its own tooltip, as a value alone has (`aliasCopy`).
      if (item.vals) item.parts.forEach(function (x) { x.tip = valuesTip(x.kind, [x]); });
      if (item.parts.length > 1 || (item.dismissed || []).length) { item.tip = sectionsTip(item.parts, item.dismissed); return; }
      item.tip = valuesTip(item.kind, item.parts);
      // A field a review keeps says so as its Edit ring does: the review, its date and its reason (`ringOrder`).
      var x1 = item.parts[0], kr = x1.k && !x1.list && (item.kind === 'kept' || item.kind === 'only') ? keptRing(keeps, map, x1.k, x1.v) : null;
      if (kr) item.tip = ringOrder(null, withValue(kr, x1.label, x1.v), { ring: item.kind, tip: item.tip }).tip;
    });
    if (type === 'scenes') {
      // The title's part in another's box - Alternate Titles & Studios' list of the scene's titles (Core's `data-gttx-part`): nothing
      // where it is as an entry has it, else each box's title and the note on it, small under a line (the user, 2026-11-17: "Remove the
      // 'AS A STASH-BOX'S RECORDED ENTRY HAS IT' case. Unnecessary"; "Just show '<LineSpaceBar><StashDB-Exact-Name> Title: ... Note:
      // ...' in a smaller font, italic before the ':', bold regular after the ':'").
      out.forEach(function (item) {
        var x = item.parts[0];
        if (item.where !== at.Title) return;
        var noteRow = x.note ? 'Annotation :: ' + tipNote(x.note) : '';
        var titles = function (dated) {
          return '---\n' + x.off.map(function (o) { return C.tipEsc(o.box) + ' Title :: ' + theirsText(o, true) + (dated ? ' (recorded ' + o.at + ')' : ''); }).join('\n') + (noteRow ? '\n' + noteRow : '');
        };
        item.part = item.kind === 'box' || !x.off ? (noteRow ? '---\n' + noteRow : '') : titles(false);
        // Its own tooltip the same, under the title, where no box opens on it - a scene with no alternate titles - each entry's record
        // date after its title, as an Edit ring says it; a match's, the entry it is as, alone (the user, 2026-11-18: "Green Titles have
        // no tooltips") - still nothing in that box - under the title in full, as every other title's opens (the user, 2026-12-01:
        // "What happened to the Scene title hooverbox that repeats the full title").
        item.tip = item.kind === 'box' ? '# ' + C.tipEsc(x.v) + '\n---\nSame as ' + entriesOf([x.box]) + ' (recorded ' + x.at + ')' + (noteRow ? '\n' + noteRow : '')
          : item.part ? '# ' + C.tipEsc(x.v) + '\n' + (x.off ? titles(true) : item.part) : '';
        // A title a review keeps: the review under it, a part of its own as under an Edit ring - its date and its reason, the annotation said once.
        var kr = item.tip && item.kind !== 'box' && x.off ? keptRing(keeps, map, 'title', x.v) : null;
        if (kr) item.tip = joinTips(sansNote(item.tip, kr.tip), kr.tip);
      });
      if (Object.keys(map).length) fileInfoPlan(e, map).forEach(function (x) { out.push(x); });
    }
    return out;
  }
  // A scene's File Info tab (read: Stash's `SceneFileInfoPanel.tsx`, `URLsField` and each file's `TextField id="duration"`): each URL as
  // its Edit form rings it - a match, or kept by a review - and each file's duration where it matches an entry's, as its Edit form's
  // Duration row (the user, 2026-11-17: "color the links and duration in File Info tab").
  function fileInfoPlan(e, map) {
    var out = [], kept = keepsOf(e.custom_fields || {}, e);
    (e.urls || []).forEach(function (u) {
      var r = fieldMatch(map, 'url', u) || keptRing(kept, map, 'url', u);
      if (r) out.push({ where: infoLink, v: u, kind: r.ring === 'box' ? 'box' : 'kept', tip: r.tip, nk: C.noteKey('url', u) });
    });
    // The main file's alone: another file's duration is never marked.
    (e.files || []).slice(0, 1).forEach(function (f) {
      var r = typeof f.duration === 'number' && f.duration > 0 ? durationRing(map, fileLengths(e), !!e.promo, kept) : null;
      if (r) out.push({ where: infoDuration, v: f.duration, kind: r.ring, tip: r.tip + '\nDuration :: ' + clock(Math.trunc(f.duration)) });
    });
    return out;
  }
  function infoLink(root, u) {
    var box = root.querySelector('.scene-file-info');
    return box ? Array.prototype.filter.call(box.querySelectorAll('a'), function (a) { return urlKey(a.getAttribute('href') || '') === urlKey(u); })[0] || null : null;
  }
  // A file's duration as Stash writes it (`secondsToTimestamp`, its seconds cut), in the File Info tab's pane.
  function infoDuration(root, d) {
    var box = root.querySelector('.scene-file-info'), pane = box && ((box.closest && box.closest('.tab-pane')) || box.parentNode), t = clock(Math.trunc(d));
    return pane ? Array.prototype.filter.call(pane.querySelectorAll('dd'), function (n) { return trim(n.textContent) === t; })[0] || null : null;
  }
  // What a review dismissed - a tag or performer a stash-box's entry names, left off this scene on purpose - while the scene still leaves
  // it off: `{ tags, perfs }`, each `[{ box, url, date, reason }]`, `url` its name on the entry.
  function dismissedOf(e) {
    var out = { tags: [], perfs: [] };
    reviewsOf(e.custom_fields || {}, e).forEach(function (p) {
      if (p.sign !== 'tag-' && p.sign !== 'perf-') return;
      var tag = p.sign === 'tag-', low = spaceKey(p.url).toLowerCase();
      var here = ((tag ? e.tags : e.performers) || []).some(function (x) {
        return [x.name].concat((tag ? x.aliases : x.alias_list) || []).some(function (n) { return spaceKey(n).toLowerCase() === low; });
      });
      if (!here) (tag ? out.tags : out.perfs).push(p);
    });
    return out;
  }
  // What an entity's own page marks and no review keeps yet: each value a recorded entry has otherwise, a row per box - for ᝯㄝₓ
  // Annotator's Find and Edit Annotations, read from the record alone, as `detailPlan` reads it, so the two never disagree (the user, 2026-11-17:
  // "I want to find all the corrections where entity differs from stashbox"). `[{ label, here, box, theirs, recorded, kind, note }]`.
  function differences(type, e) {
    var t = TYPE_BY[type];
    if (!t || !e) return [];
    var cf = e.custom_fields || {}, map = officialEntryOf(cf[OFFICIAL_ENTRY]).map, kept = keepsOf(cf, e), one = t.label.toLowerCase(), out = [];
    var R = { named: officialOf(cf[FIELD]) || {}, map: map, namedOn: officialDatesOf(cf[FIELD]) };
    detailPlan(type, e).forEach(function (item) {
      (item.parts || []).forEach(function (x) {
        if (x.kind === 'box') return;
        var f = x.label === 'Studio' ? SCENE_STUDIO : t.fields.filter(function (y) { return y.label === x.label; })[0], k = f ? entryKey(f) : '';
        if (f && (keptRing(kept, map, k === 'aliases' ? 'a' : k === 'urls' ? 'url' : k, x.v, one) || ((k === 'name' || k === 'disambiguation') && namedRing(R, t, k, x.v, one)))) return;
        (x.off || []).forEach(function (o) {
          out.push({ label: x.label, here: x.v, box: o.box, theirs: o.theirs.join(', '), recorded: o.at, kind: x.kind, note: x.note || '' });
        });
      });
    });
    return out;
  }
  // A review's value as it can be shown, or null where it is a fingerprint - a picture, a description, tattoos, piercings, details.
  function reviewValue(r) {
    var fin = /^f\+?:(.+)$/.exec(r.sign);
    return r.sign === 'img' || r.sign === 'desc' || (fin && PRINTED_FIELDS[fin[1]]) ? null : r.url;
  }
  // The names Keep Name keeps unlike a stash-box's: `[{ box, name, date }]`, the box's name as recorded.
  function keptNames(cf) {
    var o = officialOf((cf || {})[FIELD]) || {}, d = officialDatesOf((cf || {})[FIELD]) || {};
    return Object.keys(o).map(function (b) { return { box: b, name: String(o[b]), date: d[b] || '' }; });
  }
  // Whether the entity holds a stash-id of the box its record is kept under (`providerOf`): a scene recorded without one is a partial.
  function heldLink(e, boxName) {
    return (e.stash_ids || []).some(function (x) { return providerOf({ endpoint: x.endpoint }) === boxName; });
  }
  // What `detailPlan` reads of an entity - ᝯㄝₓ Annotator's Find and Edit Annotations reads it too (`differenceSelection`).
  function detailSelection(type) {
    return type === 'scenes' ? 'id title code date ' + (_prodHere ? PROD + ' ' : '') + 'details director urls custom_fields stash_ids { endpoint } files { duration } studio { id name } ' +
      'tags { id name aliases custom_fields } performers { id name alias_list }' : TYPE_BY[type] ? TYPE_BY[type].sel : '';
  }
  function detailRead(type, id) {
    return (type === 'scenes' ? prodReady(null) : Promise.resolve()).then(function () {
      return gqlRequest('query SBSDetailMarks($id: ID!) { o: ' + (type === 'scenes' ? 'findScene' : ONE_FIND[type]) + '(id: $id) { ' + detailSelection(type) + ' } }', { id: id });
    }).then(function (d) {
      var o = (d || {}).o || null;
      // A scene's duration is never colored by its drift where it is a partial-duration one.
      return type === 'scenes' && o ? Promise.all([markPromos([o]), lengthLimits()]).then(function () { return o; }) : o;
    });
  }
  // The sign beside a title or name whose box value this entity keeps in another field (`heldTip`; the user, 2026-11-18: "Make a
  // yellow-ring color pill with text 'Alt=SB' inside fitted just above the title in the space available bellow the studio image or name,
  // right-aligned. Same for Tags, Performers and Studio, but with 'Alias<NewLine>=SB' ... positioned at the end of the name on same
  // line"). A scene's in its header, outside the title - Alternate Titles & Studios' list opens on the title - placed each draw over the
  // title's right end, Stash's header being a column or, wide, a row; an entity's after its name. `n` the marked element. Its words
  // drawn by its style, so the title's and name's text - what `detailSig` reads, and a copy - stay their own.
  function heldSign(n, tip, title) {
    var h3 = title && n.closest ? n.closest('h3.scene-header') : null, par = title ? h3 && h3.parentNode : n.parentNode;
    if (!par) return null;
    var sign = par.querySelector(':scope > .sbs-held');
    if (!tip) { if (sign) par.removeChild(sign); return null; }
    if (!sign) sign = el('span', 'sbs-held ' + (title ? 'sbs-held-title' : 'sbs-held-name'));
    if (title) {
      if (sign.parentNode !== par) par.appendChild(sign);
      var top = (h3.offsetTop - sign.offsetHeight - 3) + 'px', left = (h3.offsetLeft + h3.offsetWidth - sign.offsetWidth) + 'px';
      if (sign.style.top !== top) sign.style.top = top;
      if (sign.style.left !== left) sign.style.left = left;
    } else if (sign.previousSibling !== n) par.insertBefore(sign, n.nextSibling);
    if (sign._sbsTip !== tip) { sign.setAttribute('title', tip); sign._sbsTip = tip; }
    return sign;
  }
  // An entity's aliases one by one (the user, 2026-11-18: "is it possible to color each alias individually in the detail page? ... The
  // global tooltip could remain"; "go ahead as described"): Stash writes them as one text (`Shared/DetailsPage/AliasList.tsx`,
  // `span.alias-head`), so its span is hidden and a copy drawn after it with Stash's class, each alias in its color with its own tooltip,
  // the sections' tooltip on the rest of the line. Redrawn only when what it shows changes; taken off (`signsOff`), Stash's shows again.
  function aliasCopy(n, item, kept) {
    var par = n.parentNode, next = n.nextSibling;
    if (!par) return null;
    var copy = next && next.classList && next.classList.contains('sbs-alias-line') ? next : null;
    if (!copy) { copy = el('span', 'alias-head sbs-alias-line'); par.insertBefore(copy, next); }
    copy._sbsOrig = n;
    if (!n.classList.contains('sbs-alias-orig')) n.classList.add('sbs-alias-orig');
    var by = {};
    item.parts.forEach(function (x) { by[x.v] = x; });
    var want = item.vals.join('\u0001');
    if (copy._sbsVals !== want) {
      while (copy.firstChild) copy.removeChild(copy.firstChild);
      item.vals.forEach(function (v, i) {
        if (i) copy.appendChild(document.createTextNode(', '));
        copy.appendChild(el('span', 'sbs-alias', v));
      });
      copy._sbsVals = want;
    }
    var spans = copy.querySelectorAll('.sbs-alias');
    item.vals.forEach(function (v, i) {
      var x = by[v];
      if (x && spans[i]) { detailMark(spans[i], x.tip, x.kind); kept.push(spans[i]); }
    });
    if (copy.getAttribute('title') !== item.tip) copy.setAttribute('title', item.tip);
    return copy;
  }
  function signsOff(keep) {
    _dmarks.signs = (_dmarks.signs || []).filter(function (g) {
      if (keep && keep.indexOf(g) !== -1) return true;
      if (g._sbsOrig) g._sbsOrig.classList.remove('sbs-alias-orig');
      if (g.parentNode) g.parentNode.removeChild(g);
      return false;
    });
  }
  // The element's own title kept before the mark's lines - Stash's (a performer's birthdate on the age) or ᝯㄝₓ Annotator's note on
  // a name - and given back with the mark taken off; one written again since by its owner is taken as its own.
  var DMARK_KINDS = ['near', 'only', 'box', 'd0', 'd1', 'd2'];
  function detailMark(n, tip, kind, part) {
    if (!n) return;
    if (part != null) { if (n.getAttribute('data-gttx-part') !== part) n.setAttribute('data-gttx-part', part); }
    else if (n.getAttribute('data-gttx-part') != null) n.removeAttribute('data-gttx-part');
    if (!n.classList.contains('sbs-dmark')) n.classList.add('sbs-dmark');
    DMARK_KINDS.forEach(function (k) { var c = 'sbs-dmark-' + k; if (k === kind) { if (!n.classList.contains(c)) n.classList.add(c); } else if (n.classList.contains(c)) n.classList.remove(c); });
    var now = n.getAttribute('title');
    if (now !== n._sbsTitle) n._sbsBase = now || '';
    // An empty `tip` adds nothing: the element's own title, or none.
    var want = tip ? (n._sbsBase ? n._sbsBase + '\n\n' : '') + tip : n._sbsBase;
    if (now !== want) { if (want) n.setAttribute('title', want); else n.removeAttribute('title'); }
    n._sbsTitle = want;
    if (_dmarks.on.indexOf(n) === -1) _dmarks.on.push(n);
  }
  function detailUnmark(keep) {
    if (!keep) signsOff();
    _dmarks.on = _dmarks.on.filter(function (n) {
      if (keep && keep.indexOf(n) !== -1) return true;
      n.classList.remove('sbs-dmark');
      DMARK_KINDS.forEach(function (k) { n.classList.remove('sbs-dmark-' + k); });
      n.classList.remove('sbs-dmark-bare');
      if (n.getAttribute('data-gttx-part') != null) n.removeAttribute('data-gttx-part');
      if (n.getAttribute('title') === n._sbsTitle) { if (n._sbsBase) n.setAttribute('title', n._sbsBase); else n.removeAttribute('title'); }
      n._sbsTitle = n._sbsBase = undefined;
      return false;
    });
  }
  function detailMarks(on) {
    var at = /^\/(performers|studios|tags|scenes)\/(\d+)(?:\/|$)/.exec(window.location.pathname);
    // Off, or on another page: nothing marked, nothing kept. The Edit form in sight, not merely there - a scene's Edit pane stays in the
    // page, hidden, once it has been opened (Stash's `Scene.tsx`, `mountOnEnter` and no `unmountOnExit`; the user, 2026-11-16: "it goes
    // away when navigating to Edit tab and back").
    // In sight, the marks stay on - a scene's top line, its title and date, shows on every tab (the user, 2026-11-17: "Why the Top line
    // title is not colored in the edit tab the same way it is in the details tab?") - and the page is read again on leaving it.
    var ed = at && document.getElementById(DETAIL_EDIT[at[1]]), editing = !!(ed && ed.offsetParent !== null);
    if (!on || !at) { if (_dmarks.key) { detailUnmark(); pillUnring(); dismissedOff(); _dmarks = { key: '', plan: null, on: [], ringed: [] }; } return; }
    if (_dmarks.editing && !editing) _dmarks.stale = true;
    _dmarks.editing = editing;
    var key = at[1] + '/' + at[2];
    if (_dmarks.key !== key) {
      detailUnmark();
      pillUnring();
      dismissedOff();
      _dmarks = { key: key, plan: null, on: [], ringed: [] };
      detailFetch(at[1], at[2], key);
      return;
    }
    // A write since the read - Stash's own, a dialog's, another plugin's - shows in what the page draws: read again, the marks kept until
    // the new read lands (the user, 2026-11-17: "After a stash [Auto tag...] on a performer, the colors are not refreshed in the Detail
    // Page ... The color remained red until I refreshed the page"). A run of this plugin's that wrote marks the read stale (`stale`).
    if (!_dmarks.reading && (_dmarks.stale || (_dmarks.sig != null && detailSig(at[1]) !== _dmarks.sig))) { _dmarks.stale = false; detailFetch(at[1], at[2], key); }
    if (_dmarks.plan || _dmarks.rings) detailDraw();
  }
  // The values the page draws, as one text: what a write changes. The custom fields - a note, a count - and the lines drawn here left out.
  function detailSig(type) {
    var root = document, sel = type === 'scenes' ? 'h3.scene-header, .scene-details, .scene-file-info, p.pre, .tag-item, .performer-card a[href]'
      : '.performer-name, .studio-name, .tag-name, .alias-head, .detail-item-value';
    return Array.prototype.filter.call(root.querySelectorAll(sel), function (n) {
      return !(n.closest && (n.closest('.custom-fields') || n.closest('.sbs-dismissed') || n.closest('.sbs-alias-line')));
    }).map(function (n) { return n.tagName === 'A' ? n.getAttribute('href') : n.textContent; }).join('\u0001');
  }
  // The entity's record read, and on a scene the Edit tab's own read for its pills (the user, 2026-11-17: "as well as rings around the
  // pills for tags and performers"); drawn once both land, over what the last read drew.
  // A scene's marks once both land: its title read with Scene Variants' postfix where it is a cut (`tp`, the Edit tab's read).
  function detailFetch(type, id, key) {
    _dmarks.reading = true;
    var got = {};
    var reads = [detailRead(type, id).then(function (e) {
      if (_dmarks.key !== key || !e) return;
      if (type === 'scenes') got.e = e;
      else _dmarks.plan = detailPlan(type, e);
      var D = type === 'scenes' ? dismissedOf(e) : null;
      // Lines drawn from the last read go where this one differs.
      if (JSON.stringify(D) !== JSON.stringify(_dmarks.dismissed || null)) { dismissedOff(); _dmarks.dismissed = D; }
      return D ? dismissedLocal(D).then(function (here) {
        if (_dmarks.key === key && JSON.stringify(here) !== JSON.stringify(_dmarks.dhere || {})) { dismissedOff(); _dmarks.dhere = here; }
      }) : null;
    }, function (err) { console.error('[sbs] could not read the ' + type.replace(/s$/, '') + ' for its marks', err); })];
    if (type === 'scenes') reads.push(ringRead(id, 'SBSPillRings').then(function (d) {
      if (_dmarks.key !== key || !d) return;
      var cf = d.scene.custom_fields || {}, lists = sceneListsOf(cf), parentsOf = {}, byName = {}, perfById = {};
      (d.scene.tags || []).concat(d.above || []).forEach(function (x) { parentsOf[String(x.id)] = (x.parents || []).map(function (q) { return String(q.id); }); });
      (d.scene.tags || []).forEach(function (x) { byName[spaceKey(x.name)] = x; });
      (d.scene.performers || []).forEach(function (x) { perfById[String(x.id)] = x; });
      got.tp = d.tp;
      _dmarks.rings = { data: ringsOf(d.scene, d.above, d.unprunes), kept: keepsOf(cf, d.scene), map: officialEntryOf(cf[OFFICIAL_ENTRY]).map, lists: lists,
        scene: d.scene, parentsOf: parentsOf, unlinked: d.unlinked, byName: byName, perfById: perfById };
    }, function (err) { console.error('[sbs] could not read the scene for its pills\' rings', err); }));
    Promise.all(reads).then(function () {
      if (_dmarks.key !== key) return;
      if (got.e) _dmarks.plan = detailPlan(type, got.e, got.tp || null);
      _dmarks.reading = false;
      _dmarks.sig = detailSig(type);
      detailDraw();
    });
  }
  // The dismissed tags and performers, a line each under its list (`dismissedOf`; the user, 2026-11-17: "Tag or Performers that are
  // dismissed should be listed immediately under their list in Detail Page when detail page show colors"): after the last tag pill,
  // after the performers' row - or, the scene having none, where its list would start. Put back where Stash's redraw moved it.
  function dismissedDraw(root) {
    var D = _dmarks.dismissed, pane = scenePane(root), nodes = _dmarks.dnodes || (_dmarks.dnodes = {});
    var pills = Array.prototype.filter.call(pane.querySelectorAll('.tag-item'), function (b) { return !(b.closest && b.closest('.sbs-dismissed')); });
    var perfRow = pane.querySelector('.scene-performers'), lastPill = pills[pills.length - 1] || null;
    var place = function (k, list, tag, after, before) {
      if (!list.length) return;
      var n = nodes[k] || (nodes[k] = dismissedLine(list, tag)), par = after ? after.parentNode : before ? before.parentNode : null;
      if (!par) return;
      var next = after ? after.nextSibling : before;
      if (n.parentNode !== par || (next !== n && n.nextSibling !== next)) par.insertBefore(n, next);
    };
    place('tags', D.tags, true, lastPill, lastPill ? null : perfRow && perfRow.previousSibling);
    place('perfs', D.perfs, false, perfRow || nodes.tags || lastPill, null);
  }
  // The tag or performer here each dismissal names - by its name or an alias, any letter case - so its pill shows and links to yours
  // (the user, 2026-11-17: "Dismissed Tag and Performers: Would be nice to show and link to the local tag or performer when it exist"):
  // `{ 'tags|<name>': { id, name } }`, one request for them all; none where the read fails.
  function dismissedLocal(D) {
    var parts = [], keys = [];
    [['tags', 'findTags', 'tag_filter', 'tags'], ['perfs', 'findPerformers', 'performer_filter', 'performers']].forEach(function (k) {
      (D[k[0]] || []).forEach(function (p) {
        var n = keys.length, v = JSON.stringify(str(p.url)), find = function (by) { return k[1] + '(' + k[2] + ': { ' + by + ': { value: ' + v + ', modifier: EQUALS } }, filter: { per_page: 1 }) { ' + k[3] + ' { id name } }'; };
        keys.push([k[0] + '|' + spaceKey(p.url).toLowerCase(), k[3]]);
        parts.push('n' + n + ': ' + find('name') + ' a' + n + ': ' + find('aliases'));
      });
    });
    if (!parts.length) return Promise.resolve({});
    return gqlRequest('query SBSDismissedHere { ' + parts.join(' ') + ' }', null).then(function (d) {
      var out = {};
      keys.forEach(function (k, n) {
        var hit = ((((d || {})['n' + n]) || {})[k[1]] || [])[0] || ((((d || {})['a' + n]) || {})[k[1]] || [])[0];
        if (hit) out[k[0]] = { id: String(hit.id), name: str(hit.name) };
      });
      return out;
    }, function () { return {}; });
  }
  // Your tag (`kind` 'tag') or performer each of `names` - a stash-box's names - is, by your name or an alias, as the dismissed lines
  // read them: `{ name: { id, name } }`, none where you have none. ᝯㄝₓ Annotator's kept-off notes (the user, 2026-11-18: "the Kept-off
  // ones are still displaying SB's name. Show local name when exists. And tooltip should show both").
  function localNames(kind, names) {
    var k = kind === 'tag' ? 'tags' : 'perfs', D = { tags: [], perfs: [] };
    D[k] = (names || []).map(function (n) { return { url: n }; });
    return dismissedLocal(D).then(function (m) {
      var out = {};
      (names || []).forEach(function (n) { var h = m[k + '|' + spaceKey(n).toLowerCase()]; if (h) out[n] = h; });
      return out;
    });
  }
  // `dhere`: yours by name, as `dismissedLocal` reads them - the Details tab's read where none is given.
  function dismissedLine(list, tag, dhere) {
    var line = el('div', 'sbs-dismissed'), boxes = [];
    list.forEach(function (p) { if (boxes.indexOf(p.box) === -1) boxes.push(p.box); });
    line.appendChild(el('span', 'sbs-dismissed-label', (tag ? 'Tags' : 'Performers') + ' dismissed from ' + boxes.join(' and ') + ':'));
    list.forEach(function (p) {
      var here = (dhere || _dmarks.dhere || {})[(tag ? 'tags|' : 'perfs|') + spaceKey(p.url).toLowerCase()], b;
      if (here) {
        b = line.appendChild(el('a', 'tag-item badge badge-secondary', here.name));
        b.href = (tag ? '/tags/' : '/performers/') + here.id;
        b.target = C.linkTarget();
      } else b = line.appendChild(el('span', 'tag-item badge badge-secondary', p.url));
      var why = p.reason && !isMark(p.reason) ? '\nReason :: ' + tipNote(p.reason) : '';
      ringOn(b, { ring: 'kept', tip: '# Dismissed: on **' + C.tipEsc(p.box) + '**\'s entry, not here\n' + (tag ? 'Tag' : 'Performer') + ' :: "' + C.tipEsc(p.url) + '"\nReviewed :: ' +
        (p.date || 'undated') + why + (here ? '\nYours :: "' + C.tipEsc(here.name) + '"' + idTag(here.id, here.name) + ' - a click opens its page' + (C.linkTarget() ? ' in a new tab' : ' in this tab') : '') });
    });
    return line;
  }
  function dismissedOff() {
    var nodes = _dmarks.dnodes || {};
    Object.keys(nodes).forEach(function (k) { if (nodes[k].parentNode) nodes[k].parentNode.removeChild(nodes[k]); });
    _dmarks.dnodes = {};
  }
  // The scene's tag pills and performer cards on its Details tab, each with its chip's ring and tooltip (`chipRing`), the rest unringed.
  function pillRings(root) {
    var R = _dmarks.rings, pane = scenePane(root), on = [], kinds = _dmarks.pillKinds = {};
    Array.prototype.forEach.call(pane.querySelectorAll('.tag-item'), function (b) {
      var tg = R.byName[spaceKey(b.textContent)];
      if (!tg) return;
      var kept = keptRing(R.kept, R.map, 'tag', tg.name), r = R.data.tags[tg.id] || { ring: '', tip: tagStatus(tg, R.scene, R.lists, R.parentsOf, R.unlinked, kept),
        held: R.data.held[String(tg.id)] || '' };
      var NB = R.notes || (R.notes = notesBy(R.scene.custom_fields));
      var cr = withNote(chipRing(r, kept, tagOnlyHere(tg, R.lists.tags)), NB['tag:' + tg.id], '# Tag "' + C.tipEsc(tg.name) + '"');
      ringOn(b, cr);
      kinds['tag:' + tg.id] = (cr && cr.ring) || '';
      on.push(b);
    });
    Array.prototype.forEach.call(pane.querySelectorAll('.performer-card'), function (c) {
      var m = null;
      Array.prototype.some.call(c.querySelectorAll('a'), function (a) { return !!(m = /^\/performers\/(\d+)/.exec(a.getAttribute('href') || '')); });
      var pf = m && R.perfById[m[1]];
      if (!pf) return;
      var pr = withNote(chipRing(R.data.perfs[pf.id] || null, keptRing(R.kept, R.map, 'perf', pf.name), false),
        (R.notes || (R.notes = notesBy(R.scene.custom_fields)))['performer:' + pf.id], '# Performer "' + C.tipEsc(pf.name) + '"');
      ringOn(c, pr);
      kinds['performer:' + pf.id] = (pr && pr.ring) || '';
      on.push(c);
    });
    _dmarks.ringed.filter(function (n) { return on.indexOf(n) === -1; }).forEach(function (n) { ringOn(n, null); });
    _dmarks.ringed = on;
  }
  function pillUnring() { (_dmarks.ringed || []).forEach(function (n) { ringOn(n, null); }); _dmarks.ringed = []; }
  // Each tick: Stash draws its page afresh as it likes, so the marks are put back where they went missing.
  function detailDraw() {
    var root = document, kept = [];
    injectStyle();
    if (_dmarks.rings) pillRings(root);
    if (_dmarks.dismissed) dismissedDraw(root);
    var signs = [];
    (_dmarks.plan || []).forEach(function (item) {
      var n = typeof item.where === 'string' ? root.querySelector(item.where) : item.where(root, item.v);
      if (!n) return;
      var copy = item.vals ? aliasCopy(n, item, kept) : null;
      if (copy) { signs.push(copy); if ((_dmarks.signs || (_dmarks.signs = [])).indexOf(copy) === -1) _dmarks.signs.push(copy); return; }
      detailMark(n, item.tip, item.kind, item.part);
      // A studio's logo only here, kept by nothing: no ring around it (`chipRing`'s rule).
      if (n.classList.contains('sbs-dmark-bare') !== !!item.bare) n.classList[item.bare ? 'add' : 'remove']('sbs-dmark-bare');
      kept.push(n);
      var label = item.parts && item.parts[0] && item.parts[0].label, g = item.held && (label === 'Title' || label === 'Name') ? heldSign(n, item.held, label === 'Title') : null;
      if (g) { signs.push(g); if ((_dmarks.signs || (_dmarks.signs = [])).indexOf(g) === -1) _dmarks.signs.push(g); }
    });
    // What the last read marked and this one does not, unmarked - a value matching now - and its sign taken off.
    signsOff(signs);
    detailUnmark(kept);
  }

  // Review Ages: the three limits, a section of the UI / UX Customizations dialog (the user, 2026-11-02: "under a common dialog
  // instead of 3 separate ones"). Out of the .yml, under the same keys: what is stored does not move.
  var AGE_FIELDS = [
    { key: AGE_KEYS[0], label: 'Reviews Are Recent for Days', text: true, dflt: DEFAULTS[AGE_KEYS[0]],
      tip: '# Reviews Are Recent for Days ((default 90))\n' +
        'A line in the Reviewed view shows its date in ((+green)) while the review is up to this many days old, and it counts as **Recent** in the **Age** row.' +
        '\n\nThe three limits are read in order, whichever box holds which. An empty box, or text that is no number, means the default.' },
    { key: AGE_KEYS[1], label: 'Reviews Are Mildly Old Until Days', text: true, dflt: DEFAULTS[AGE_KEYS[1]],
      tip: '# Reviews Are Mildly Old Until Days ((default 180))\nPast the limit above, a review shows in ((yellow)), as **Mildly old**, up to this many days old.' },
    { key: AGE_KEYS[2], label: 'Reviews Are Old Until Days', text: true, dflt: DEFAULTS[AGE_KEYS[2]],
      tip: '# Reviews Are Old Until Days ((default 365))\n' +
        'Past the limit above, a review shows in ((orange)), as **Old**, up to this many days old; past this one, in ((-red)), as **Likely obsolete**.\n\n' +
        'A review\'s age only says when someone last looked: a value that has changed since is listed as a stale review whatever its age. **Update Review** dates a review today.' },
  ];
  var _ageRaw = null, _ageRead = false;
  function ageSettings() {
    if (!_ageRaw) _ageRaw = {};
    C.pluginConfig(false).then(function (d) { _ageRaw = ((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {}); _ageRead = true; ringColors(); },
      function () { _ageRead = true; ringColors(); });
    return _ageRaw;
  }

  // Ring Colors: the four rings in an Edit tab, one row and a dialog of Core's, as Review Ages (the user, 2026-11-05: "Make both pill
  // border colors configurable in the settings"; 2026-11-10, their order and wording: "Note the new default orange, and the order").
  // The two switches first, then the four rings' colors (`RING_FIELDS`: the colors alone, for `ringColors`).
  var PAGES_FIELDS = [
    // The button's caption drawn as the button (Core's `btnWords`; the user, 2026-11-17: "a button like frame/text").
    { key: 'a2cShowEntityButton', label: 'Show the Compare With Stash-Box... Button on Entity Pages', btn: TASK_NAME, dflt: true,
      tip: '# Show the Compare With Stash-Box... Button on Entity Pages ((on by default))\n' +
        'A **Compare With Stash-Box...** button on the page of each performer, studio, tag and scene linked to a stash-box: under a scene\'s tabs, ' +
        'whichever is open, and beside **Delete** on the others.\n\n' +
        'It opens this plugin\'s dialog for that one entity, every kind of line shown, and is grayed out while the Edit form holds unsaved edits.\n' +
        'Off :: no such button; **Settings → Tasks → Compare With Stash-Box...** compares the whole library as before' },
    // The user, 2026-11-17: "Create a new setting for 'Show colors in Edit Forms'"; the one below renamed, "OFF by default".
    { key: 'a2eEditColors', label: 'Show Colors in Edit Forms', dflt: true,
      tip: '# Show Colors in Edit Forms ((on by default))\n' +
        'In the Edit form of a performer, studio, tag or scene with a recorded stash-box entry, each field, alias, URL, tag and performer ' +
        'ringed in one of the four colors below: what matches the entry, what nearly matches or supports it, what is kept here unlike it, ' +
        'what is only here. Its tooltip says which entry and why.\n\n' +
        'Read from the record alone - no stash-box is asked.\nOff :: the forms as Stash draws them' },
    // The user, 2026-12-01, of the K: "Make it 2 setting options, On by default."
    { key: 'a2fKeptMarkFields', label: 'Show K on Kept Fields in Edit Forms', dflt: true,
      tip: '# Show K on Kept Fields in Edit Forms ((on by default))\nIn an Edit form, a small **K** after the name of a field whose value a review keeps unlike the stash-box\'s - ' +
        'a scene\'s kept duration too. It needs **Show Colors in Edit Forms**.\nOff :: no K there; the ring and its tooltip still say it' },
    { key: 'a2gKeptMarkPills', label: 'Show K on Kept Performers in Edit Forms', dflt: true,
      tip: '# Show K on Kept Performers in Edit Forms ((on by default))\nIn a scene\'s Edit form, a small **K** before the name of each performer a review keeps - never on a tag, whose ring says it. ' +
        'It needs **Show Colors in Edit Forms**.\nOff :: no K there; the ring and its tooltip still say it' },
    { key: 'a2dMarkDetails', label: 'Show Colors in Detail Pages (and File Info Tab)', dflt: false,
      tip: '# Show Colors in Detail Pages (and File Info Tab) ((off by default))\n' +
        'On a performer\'s, studio\'s, tag\'s or scene\'s own page, a value as a recorded entry has it in the color of **Ring on What Matches ' +
        'the Stash-Box**, a scene\'s tag and performer pills ringed as in its Edit tab; a value a stash-box\'s recorded entry has otherwise in the color of ' +
        '**Ring on What\'s Kept Here Unlike the Stash-Box**, one no recorded entry has in the color of **Ring on What\'s Only Here**, and a ' +
        'name an entry has as an alias, or an alias that is its name, in the color of **Ring on What Nearly Matches or Supports the Stash-Box**; ' +
        'its tooltip each such stash-box\'s value and the annotation on it.\n\n' +
        'On a scene\'s **File Info** tab, its URLs and each file\'s duration colored as its Edit form rings them; under its tags and ' +
        'performers, those a review dismissed.\n\n' +
        'Read from the record alone - no stash-box is asked.\nOff :: the page as Stash draws it' },
    { key: 'a6RingBoxColor', label: 'Ring on What Matches the Stash-Box', color: true, dflt: RING_BOX_DEFAULT,
      tip: '# Ring on What Matches the Stash-Box\n' +
        'The outline in an Edit tab around what the stash-box\'s recorded entry holds as it is.\n' +
        'On a scene :: a tag or performer it names, and the title, an alternate title, the date, studio, studio code, director, details, each URL, ' +
        'the duration and the cover\n' +
        'On a performer, studio or tag :: each field **Compare With Stash-Box** compares, and a studio\'s image\n' +
        '((default)) ((' + RING_BOX_DEFAULT + ')) a green.' },
    { key: 'b1RingCaseColor', label: 'Ring on What Nearly Matches or Supports the Stash-Box', color: true, dflt: RING_NEAR_DEFAULT,
      tip: '# Ring on What Nearly Matches or Supports the Stash-Box\n' +
        'The outline in an Edit tab around what is close to the stash-box\'s recorded entry, or backs it:\n' +
        '- **Names** - a scene\'s title or alternate title, or a performer\'s, studio\'s or tag\'s name, that is the recorded one but for letter case, ' +
        'where no stash-box has it exactly\n' +
        '- **Names and aliases swapped** - a performer\'s, studio\'s or tag\'s name that is one of the recorded aliases, or an alias that is the ' +
        'recorded name\n' +
        '- **Pictures** - a scene\'s cover or a studio\'s image close to the recorded one: not the same picture, but most likely the same frame ' +
        'cropped or retouched\n' +
        '- **Tags above** - on a scene, an Unprunable Parent Tag above a tag the stash-box names\n' +
        '- **Tags below** - a tag below one it names, where the scene does not carry the named tag itself (pruned, as ' + NPT_NAME + ' prunes)\n' +
        '((default)) ((' + RING_NEAR_DEFAULT + ')) a yellow.' },
    { key: 'b2RingKeptColor', label: 'Ring on What\'s Kept Here Unlike the Stash-Box', color: true, dflt: RING_KEPT_DEFAULT,
      tip: '# Ring on What\'s Kept Here Unlike the Stash-Box\n' +
        'The outline in an Edit tab around what you chose to keep though the stash-box\'s entry lacks it or has it otherwise:\n' +
        '- a field, URL, tag or performer kept by review, with its reason in the tip when one was given\n' +
        '- a name kept by **Keep Name**\n' +
        '- a value the entry has otherwise and no review keeps yet, as the entity\'s own page marks it\n' +
        '((default)) ((' + RING_KEPT_DEFAULT + ')) a vivid orange.' },
    { key: 'b3RingOnlyColor', label: 'Ring on What\'s Only Here', color: true, dflt: RING_ONLY_DEFAULT,
      tip: '# Ring on What\'s Only Here\n' +
        'The outline in an Edit tab around what no stash-box\'s recorded entry has, where no review keeps it:\n' +
        '- an alias or URL on none of the recorded lists\n' +
        '- a performer\'s, studio\'s or tag\'s field filled here that every recorded entry leaves empty\n' +
        'On the entity\'s own page, such a value is marked in this color.\n' +
        '((default)) ((' + RING_ONLY_DEFAULT + ')) white.' },
  ];
  var RING_FIELDS = PAGES_FIELDS.filter(function (f) { return f.color; });
  function ringColorOf(v, dflt) { v = trim(v == null ? '' : String(v)); return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : dflt; }
  // Put on the page root when they differ from what is there, from the settings as last read - a page at rest writes nothing.
  function ringColors() {
    var st = document.documentElement && document.documentElement.style, s = _ageRaw || {};
    // Not before the settings are read: the defaults put on first showed before the colors chosen.
    if (!_ageRead || !st || typeof st.setProperty !== 'function') return;
    [['--sbs-ring-box', RING_FIELDS[0]], ['--sbs-ring-near', RING_FIELDS[1]], ['--sbs-ring-kept', RING_FIELDS[2]], ['--sbs-ring-only', RING_FIELDS[3]]].forEach(function (r) {
      var v = ringColorOf(s[r[1].key], r[1].dflt);
      if (typeof st.getPropertyValue !== 'function' || st.getPropertyValue(r[0]) !== v) st.setProperty(r[0], v);
    });
  }
  // Each color after a square of it, as Core's own colors (the user, 2026-11-08).
  function ringSummary(s) {
    return ['A match ', { swatch: ringColorOf(s.a6RingBoxColor, RING_BOX_DEFAULT) }, ', a near match or support ', { swatch: ringColorOf(s.b1RingCaseColor, RING_NEAR_DEFAULT) },
      ', kept here unlike the stash-box ', { swatch: ringColorOf(s.b2RingKeptColor, RING_KEPT_DEFAULT) }, ', only here ', { swatch: ringColorOf(s.b3RingOnlyColor, RING_ONLY_DEFAULT) }, '.'];
  }
  // On Stash's Pages: what this plugin shows on Stash's own pages - the entity pages' button, the detail pages' marks and the Edit tabs'
  // rings - a section of the UI / UX Customizations dialog (the user, 2026-11-16: "Regroup the UI/UX related settings together under a dialog. Go ahead if no
  // questions"). The two switches were rows of the .yml; their keys stay as stored.
  function pagesSummary(s) {
    var on = function (k) { return s[k] == null ? DEFAULTS[k] : s[k] === true || s[k] === 'true'; };
    return [{ btn: TASK_NAME }, ' on entity pages ' + (on('a2cShowEntityButton') ? 'On' : 'Off') + ', Edit forms\' colors ' +
      (on('a2eEditColors') ? 'On' : 'Off') + ', K on kept fields ' + (on('a2fKeptMarkFields') ? 'On' : 'Off') + ', on kept performers ' + (on('a2gKeptMarkPills') ? 'On' : 'Off') + ', detail pages\' colors ' + (on('a2dMarkDetails') ? 'On' : 'Off') + '. Rings: ']
      .concat(ringSummary(s));
  }
  // UI / UX Customizations: what this plugin shows on Stash's own pages and when a review's date changes color - one row, first in the
  // group, and one dialog in two sections (the user, 2026-11-29: "'On Stash's Pages' and 'Review Ages' should go under a unique dialog,
  // renamed 'UI / UX Customizations', and should be moved to top of SBS settings, before 'Cache duration in Days'"). The keys stay as stored.
  var UI_FIELDS = [C.fieldHeading('On Stash\'s Pages', 'What this plugin shows on Stash\'s own pages: its button, and its colors.')]
    .concat(PAGES_FIELDS, [C.fieldHeading('Review Ages', 'How old a review is when its date turns from green to yellow, orange and red.')], AGE_FIELDS);
  var UI_DIALOG = C.settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'sbs', key: 'ui', title: 'UI / UX Customizations', at: 'start',
    line: 'What this plugin shows on Stash\'s own pages - the Compare With Stash-Box... button, the colors in Edit forms, the colors on detail pages, and the four colors - ' +
      'and how old a review is when its date turns from green to yellow, orange and red. Twelve settings, in a dialog.',
    fields: UI_FIELDS, settings: ageSettings,
    summary: function (s) {
      var L = ageLimitsOf(s);
      return pagesSummary(s).concat([' Reviews recent up to ' + plural(L[0], 'day') + ', mildly old to ' + L[1] + ', old to ' + L[2] + '.']);
    },
    load: function () { return C.pluginConfig(true).then(function (d) { return _ageRaw = ((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {}); }); },
    saved: function (patch) { var c = ageSettings(); for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; ringColors(); keptMarksSet(keptMarksOf(c)); },
  });

  // Fingerprint Durations: the Duration Diagnostic section's filter, three settings in a dialog, as Review Ages (the user, 2026-11-06).
  var LENGTH_FIELDS = [
    { key: LENGTH_KEYS[0], label: 'At Least Submissions', text: true, dflt: DEFAULTS[LENGTH_KEYS[0]],
      tip: '# At Least Submissions ((default 1))\n' +
        'A fingerprint of a scene on the stash-box counts toward its duration range only with at least this many submissions.\n\n' +
        'Read only for now: the **Duration Diagnostic** section in **Compare With Stash-Box** shows what the filter keeps and drops, and nothing is recorded from it. **Filter Here**, on its first line, filters by other values there.' },
    { key: LENGTH_KEYS[1], label: 'Within Seconds of the Median', text: true, dflt: DEFAULTS[LENGTH_KEYS[1]],
      tip: '# Within Seconds of the Median ((default 20))\nA fingerprint counts only within this many seconds of the median of the scene\'s fingerprints, weighted by their submissions - or within ' +
        'the percent below, whichever is more.' },
    { key: LENGTH_KEYS[2], label: 'Within Percent of the Median', text: true, dflt: DEFAULTS[LENGTH_KEYS[2]],
      tip: '# Within Percent of the Median ((default 10))\nAs above, in percent of the median: 10% of a 33:57 scene is 3 minutes 24 seconds.\n\nAn empty box, or text that is no number, means the default.' },
    { key: DRIFT_KEYS[0], label: 'Most Submissions Win From (Times)', text: true, dflt: DEFAULTS[DRIFT_KEYS[0]],
      tip: '# Most Submissions Win From (Times) ((default 3))\nWhere a counted fingerprint agrees with the Duration field - the duration the stash-box\'s entry states - the fingerprints around it ' +
        'are the ones kept, even against a cluster with more submissions: that one is often another cut.\nNot when the other cluster has this many times their submissions, or more: then it is kept, ' +
        'and the Duration Diagnostic section says so.\n\n0 always keeps the most submissions.' },
    { key: DRIFT_KEYS[1], label: 'Durations Match Under (Percent)', text: true, dflt: DEFAULTS[DRIFT_KEYS[1]],
      tip: '# Durations Match Under (Percent) ((default 10))\nTwo durations match under this much drift - their difference in percent of the shorter. The ((green)) of the Duration Diagnostic section, ' +
        'of the compare\'s Duration line and of the duration on a scene\'s page; from it, ((yellow)).\nA recorded entry reads as changed where its Fingerprint Median moved by this much.' },
    { key: DRIFT_KEYS[2], label: 'Durations Mismatch From (Percent)', text: true, dflt: DEFAULTS[DRIFT_KEYS[2]],
      tip: '# Durations Mismatch From (Percent) ((default 30))\nFrom this much drift a duration is ((red)): most likely another cut. On a partial-duration scene the colors turn around.\n\n' +
        'It must be more than the percent above: where it is not, both are their defaults.' },
  ];
  var LENGTH_DIALOG = C.settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'sbs', key: 'lengths', title: 'Fingerprint Durations',
    line: 'Which of a stash-box scene\'s fingerprint durations count, for the Duration Diagnostic section, and how far apart two durations match. Six settings, in a dialog.',
    fields: LENGTH_FIELDS, settings: ageSettings,
    summary: function (s) { var L = lengthLimitsOf(s); return 'At least ' + plural(L.min, 'submission') + ', within ' + L.secs + ' s or ' + L.pct + '% of the median; the most submissions win from ' +
      L.factor + ' times; a match under ' + L.ok + '% of drift, a mismatch from ' + L.bad + '%.'; },
    load: function () { return C.pluginConfig(true).then(function (d) { return _ageRaw = ((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {}); }); },
    saved: function (patch) { var c = ageSettings(); for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; useDrift(lengthLimitsOf(c)); },
  });

  // ── Compare With Stash-Box... on an entity's page ─────────────────────────
  //
  // (the user, 2026-11-11: "a [Stash-Box Synch...] button on entities in Edit Mode, that focuses only on this entity"; the task's
  // caption, hidden where the entity is linked to no stash-box, a setting On by default, all four types, gray while Save is live; "Go
  // ahead on all 3"): orange as every page button whose dialog can write. Out of the Edit form since 2026-11-20 - its dialog writes
  // at once, where everything in that form waits for Save (the user: "it saves directly instead of staging, as everything else does in
  // Edit mode ... the button should not go on the [Save]...[Delete] line but on the one above with the [Tags] and show up also in
  // other tabs"): in the row under a scene's tab strip, on every tab, and on the others' detail navbar (Core's
  // `detailButtonContainer`). Not staged instead: the dialog writes review records, notes and other entities, each through Undo
  // History, which Stash's own Save cannot carry. Gray while the Edit form holds unsaved edits (Core's `formUnsaved`) - a Save
  // after the dialog's writes would put them back - checked in the click too. One read per entity and visit: its links, and Stash's
  // stash-boxes; a scene's partial by Scene Variants' field.
  var SRC_ROW_CLASS = 'sbs-src-row';
  var FOCUS_BTN_CLASS = 'sbs-focus-btn';
  // Its find, its name's field, and what else names it: a scene with no title goes by its file.
  var FOCUS_ONE = { scenes: ['findScene', 'title', ' files { basename }'], performers: ['findPerformer', 'name'], studios: ['findStudio', 'name'], tags: ['findTag', 'name'] };
  var _focus = { key: '', ent: null };
  function focusRead(type, id) {
    var one = FOCUS_ONE[type];
    return Promise.all([gqlRequest('query SBSFocusRead($id: ID!) { o: ' + one[0] + '(id: $id) { id ' + one[1] + (one[2] || '') + ' stash_ids { endpoint } custom_fields } ' +
      'configuration { general { stashBoxes { endpoint name } } } }', { id: id }), type === 'scenes' ? variantApi() : Promise.resolve({ field: '' })]).then(function (r) {
      var o = r[0] && r[0].o;
      if (!o) return null;
      var boxes = ((((r[0] || {}).configuration || {}).general || {}).stashBoxes || []).filter(function (b) { return b && b.endpoint; });
      var lines = r[1] && r[1].field ? String((o.custom_fields || {})[r[1].field] || '').split('\n').map(trim) : [];
      var linked = boxes.filter(function (b) {
        return (o.stash_ids || []).some(function (x) { return providerOf({ endpoint: x.endpoint }) === providerOf(b); }) ||
          lines.some(function (l) { return l.indexOf(boxHost(b) + ':') === 0; });
      });
      if (!linked.length) return null;
      // As Core names one: `Scene "Beach Day"`, `Untitled Scene beach.mp4`.
      return { type: type, id: String(id), label: C.entityText(TYPE_BY[type].label, str(o[one[1]]), str(o[one[1]]) ? '' : C.entityFile(o)),
        endpoints: linked.map(function (b) { return b.endpoint; }) };
    });
  }
  function focusTip(f) {
    return '# Compare this ' + TYPE_BY[f.type].label.toLowerCase() + ' alone with its entry on the stash-box\nThe dialog of **Settings → Tasks → ' +
      TASK_NAME + '**, every kind of line shown.\n---\nNothing is written until you press for it there, and each change is recorded in ᝯㄝₓ Core\'s ' +
      'Undo History; this page shows what was written once the dialog closes.';
  }
  function focusButton(on) {
    var at = /^\/(scenes|performers|studios|tags)\/(\d+)(?:\/|$)/.exec(window.location.pathname);
    var row = at && on ? C.detailButtonContainer(SRC_ROW_CLASS) : null, mine = document.querySelector('.' + FOCUS_BTN_CLASS);
    var drop = function () { if (mine && mine.parentNode) mine.parentNode.removeChild(mine); mine = null; };
    if (!at) _focus = { key: '', ent: null };
    if (!row) { drop(); return; }
    var key = at[1] + '/' + at[2];
    if (_focus.key !== key) {
      drop();
      var f = _focus = { key: key, ent: null };
      focusRead(at[1], at[2]).then(function (x) { if (_focus === f) f.ent = x; }, function (e) {
        if (_focus === f) f.ent = false;
        console.error('[sbs] could not read ' + key + ' for its Compare With Stash-Box button', e);
      });
      return;
    }
    // Unread, unreadable, or linked to no stash-box: no button (the user, 2026-11-11: "hide it").
    if (!_focus.ent) { drop(); return; }
    if (mine && mine.parentNode !== row) drop();
    if (!mine) {
      mine = el('button', 'btn ' + PLUGIN_BTN_VARIANT + ' ' + FOCUS_BTN_CLASS, TASK_NAME);
      mine.type = 'button';
      mine._coopOwner = PLUGIN_ID;   // read by `insertOrdered`'s cross-plugin priority scan
      injectStyle();
      mine.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        if (_active || C.formUnsaved() || !_focus.ent) return;
        startRun(_focus.ent);
      });
      C.insertBeforeImportantAction(row, mine);
      C.applyButtonSpacing(row, mine);
    }
    var off = C.formUnsaved(), tip = off ? C.UNSAVED_TIP : focusTip(_focus.ent);
    if (mine.disabled !== off) mine.disabled = off;
    if (mine.title !== tip) mine.title = tip;
  }

  // A write to the entity of the page in view - a plugin's here, anyone's in another tab (Core's `onWritten`): its rings and marks
  // read again. A review recorded elsewhere changes no chip, so nothing else would ask (the user, 2026-11-20: "auto-refresh a page
  // with no edits").
  C.onWritten(function (w) {
    var at = /^\/(scenes|performers|studios|tags)\/(\d+)(?:\/|$)/.exec(window.location.pathname);
    if (!at || w.ids.indexOf(at[2]) === -1) return;
    _rings.key = ''; _erings.key = ''; _dmarks.stale = true;
    _focus = { key: '', ent: null };   // and the Compare button: a link added or taken off (audit ui-audit-2026-11-19.md, F3)
  }, true);   // Stash's own Save too: a stash-id added in the Edit form

  // A field's default description - and its default lock - is filed as the plugin loads, as a default setting is seeded (the
  // user, 2026-11-23: "This is a default setting", initialized when default settings are), not as a dialog opens: once the
  // settings are read and Custom Fields Bulk Editor answers, once a page load. Quietly: there is no log to say it in.
  var _describeAsked = false, QUIET_RUN = { alive: false, msg: function () {} };
  function describeAtLoad() {
    if (_describeAsked) return;
    var api = (coop().api || {})[CFBE_ID];
    if (!api || typeof api.describeField !== 'function') return;
    _describeAsked = true;
    Run.prototype.describeField.call(QUIET_RUN);
  }

  function tick() {
    try { describeAtLoad(); } catch (e) { console.error('[sbs] describing the custom fields failed', e); }
    try { var group = PAGE.group(); PAGE.decorate(group); if (group) { UI_DIALOG.tick(group); LENGTH_DIALOG.tick(group); } } catch (e) { console.error('[sbs] settings tick failed', e); }
    // Read once a page load - a page at rest asks nothing; Save in UI / UX Customizations puts its colors on at once.
    try { if (/^\/(scenes|performers|studios|tags)\/\d+/.test(window.location.pathname)) { if (!_ageRaw) ageSettings(); ringColors(); } } catch (e) { console.error('[sbs] ring colors failed', e); }
    try { twinPills(); } catch (e) { console.error('[sbs] stash-id note failed', e); }
    // Show Colors in Edit Forms, from Core's shared answer: off, every ring taken off and nothing read for them.
    editColorsOn().then(function (on) {
      C.pluginConfig().then(function (d) { keptMarksSet(keptMarksOf(((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID] || {}))); }, function () {});
      if (!on) { try { editRingsOff(); } catch (e) { console.error('[sbs] edit rings off failed', e); } return; }
      try { sceneRings(); } catch (e) { console.error('[sbs] scene rings failed', e); }
      try { entityRings(); } catch (e) { console.error('[sbs] edit rings failed', e); }
    });
    // Fix URL Forms Without Asking writes on its own: its name highlighted, as every such setting's is.
    try {
      var formsRow = PAGE.group() && C.settingRow(PLUGIN_ID, FIX_FORMS_KEY);
      if (formsRow) C.markLevel(formsRow.querySelector('h3'), true);
    } catch (e) { console.error('[sbs] settings level failed', e); }
    try {
      C.paintTaskButtons(PLUGIN_NAME, TASKS, function () { return PLUGIN_BTN_VARIANT; });
    } catch (e) { console.error('[sbs] task paint failed', e); }
  }

  // What lands on an entity's page as Stash draws it, on the frame after its page changes as well as each second (the user,
  // 2026-11-16: "It starts normal and after about 0.5-1 seconds, it turns red"): the marks and the entity page's button.
  function pageMarks() {
    detailMarksOn().then(function (on) {
      try { detailMarks(on); } catch (e) { console.error('[sbs] detail marks failed', e); }
    });
    entityButtonOn().then(function (on) { try { focusButton(on); } catch (e) { console.error('[sbs] Compare With Stash-Box button failed', e); } });
  }

  if (window.addEventListener) {
    window.addEventListener('load', function () { tick(); pageMarks(); });
    window.addEventListener('popstate', function () { setTimeout(tick, 300); });
  }
  C.pageTick(tick);
  C.pageTick(pageMarks, { mutations: true });
  tick();
  pageMarks();

  C.coop();
  // What Scene Variants borrows to carry this plugin's reviews between a set's variants: the field, its reader and writer, and
  // whether a review applies to a scene - the format kept here alone; the reviews with their reasons from the notes field, and the
  // write of both fields (`reviewsWithNotes`, `reviewPatch`).
  // The ring a scene's tag or performer pill wears on its Details tab - 'box', 'near', 'kept', 'only', '' for none - by Annotator's key
  // (`tag:<id>`, `performer:<id>`); null where this page draws no such pill. ᝯㄝₓ Annotator draws its pill in the same color (the user,
  // 2026-11-18: "make then color circled pills ... dark circle when none on pills").
  // In the Edit tab, the ring its chip there wears (`sceneRings`).
  // A field by its note key (`director`), as the page marks it (`detailPlan`) or its Edit tab rings its box (the user, 2026-11-19: "a
  // different Director locally than on stashbox, with a note. I appear Red circled in the details tab, but not in the annotations").
  function ringOf(key) {
    var e = (_rings.key && _rings.kinds) || {}, k = (_dmarks && _dmarks.pillKinds) || {};
    if (hasOwn(e, key)) return e[key];
    if (hasOwn(k, key)) return k[key];
    // A list's value - an alias, a URL - its own, not its line's.
    var kind = null;
    ((_dmarks && _dmarks.plan) || []).some(function (x) {
      if (x.nk === key) { kind = x.kind || ''; return true; }
      return (x.parts || []).some(function (p) { if (p.nk !== key) return false; kind = p.kind || x.kind || ''; return true; });
    });
    return kind;
  }
  coop().api[PLUGIN_ID] = { version: PLUGIN_VERSION, durationLimits: lengthLimits, keptDuration: keptDurationOf, ringOf: ringOf, localNames: localNames, reviewsField: REVIEWED, reviewsOf: reviewedOf, reviewsText: reviewedText,
    reviewsRest: reviewedRest, reviewApplies: reviewApplies, reviewsWithNotes: reviewsOf, reviewPatch: reviewPatch,
    // ᝯㄝₓ Annotator's Find and Edit Annotations: a review's note key, field and value as shown, the names Keep Name keeps, what differs.
    // `boxOf`: the name a stash-box's reviews and records go by here, from its endpoint - for a link to an entity's entry there.
    reviewKey: reviewKey, reviewLabel: pinLabel, reviewValue: reviewValue, keptNames: keptNames, differences: differences, differenceSelection: detailSelection,
    boxOf: function (endpoint) { return providerOf({ endpoint: endpoint }); },
    // ᝯㄝₓ Alternate Titles & Studios' hover box: an alternate title the Edit tab rings yellow, from the scene's custom fields.
    altTitleNear: function (cf, t) { return !!str(t) && !!altTitleRing(officialEntryOf((cf || {})[OFFICIAL_ENTRY]).map, str(t), null); } };
  window.__GTTx__.sbs = {
    severalOf: severalOf, openSeveral: openSeveral, several: function () { return _several; },
    reviewApplies: reviewApplies,
    reasonsShown: reasonsShown, reasonsKept: reasonsKept, setReasonsKept: setReasonsKept,
    twinPills: twinPills, variantOrder: variantOrder, linkText: linkText, ownTime: ownTime, badReason: badReason,
    compare: compare,
    officialOf: officialOf,
    officialText: officialText,
    officialValue: officialValue,
    reviewedOf: reviewedOf,
    reviewedText: reviewedText,
    reviewsOf: reviewsOf, reviewPatch: reviewPatch, reviewKey: reviewKey,
    urlKey: urlKey,
    resolveEntry: resolveEntry,
    mergeNote: mergeNote,
    fields: { performers: PERFORMER_FIELDS, tags: TAG_FIELDS, studios: STUDIO_FIELDS },
    sceneContext: sceneContext,
    sceneDiffs: sceneDiffs,
    bitsHex: bitsHex,
    hexBits: hexBits,
    coverVerdict: coverVerdict,
    imageBits: imageBits,
    altStudiosOf: altStudiosOf,
    reasonKind: reasonKind,
    officialListsOf: officialListsOf,
    officialListsText: officialListsText,
    taggerUrl: taggerUrl,
    pointTagger: pointTagger,
    officialEntryOf: officialEntryOf,
    sceneRecordOf: sceneRecordOf,
    sceneListsOf: sceneListsOf,
    durationsOf: durationsOf,
    lengthText: lengthText,
    lengthFilter: lengthFilter,
    drift: drift, driftLevel: driftLevel, lengthRow: lengthRow, lengthGroups: lengthGroups, lengthRowText: lengthRowText, lengthsSummary: lengthsSummary, lengthOffs: lengthOffs, markPromos: markPromos, staleNow: staleNow, staleTail: staleTail, MISSING_SID_NOTE: MISSING_SID_NOTE, durationRing: durationRing, cutLevel: cutLevel, medianPin: medianPin, medianHeld: medianHeld, durationPlain: durationPlain, lengthTip: lengthTip,
    twinRows: twinRows,
    bytesText: bytesText,
    sameYear: sameYear,
    inheritGone: inheritGone,
    lengthLimitsOf: lengthLimitsOf, useDrift: useDrift, keptDuration: keptDuration, keptMark: keptMark, keptMarksOf: keptMarksOf,
    ringColorOf: ringColorOf,
    ringColors: ringColors,
    selSig: selSig,
    recordChanges: recordChanges,
    ringsOf: ringsOf,
    tagStatus: tagStatus, chipRing: chipRing, withNote: withNote, ringOrder: ringOrder, noteKeeps: noteKeeps, keepsOf: keepsOf, keptRing: keptRing,
    inheritOf: inheritOf,
    fieldMatch: fieldMatch,
    withValue: withValue,
    sectionsTip: sectionsTip,
    dismissedVals: dismissedVals,
    heldTip: heldTip,
    heldSign: heldSign,
    heldHere: heldHere,
    offHead: offHead,
    ringSummary: ringSummary,
    studioRingOf: studioRingOf,
    sceneRings: sceneRings,
    entityRings: entityRings, editRingsOff: editRingsOff, dismissedOf: dismissedOf, joinTips: joinTips, dismissedLocal: dismissedLocal, differences: differences, reviewValue: reviewValue, keptNames: keptNames, detailMarks: detailMarks, detailPlan: detailPlan, nextSlice: nextSlice, entryMatch: entryMatch, entryRing: entryRing, offRing: offRing, tagOnlyHere: tagOnlyHere, notesBy: notesBy,
    averageHash: averageHash,
    trimBox: trimBox,
    withoutForeignObject: withoutForeignObject,
    readOnlyQuery: readOnlyQuery,
    providerOf: providerOf,
    cacheDaysOf: cacheDaysOf,
    ageLimitsOf: ageLimitsOf,
    ageDays: ageDays,
    ageLevel: ageLevel,
    hamming: hamming,
    open: startRun,
    dialog: function () { return _active; },
  };
}());
