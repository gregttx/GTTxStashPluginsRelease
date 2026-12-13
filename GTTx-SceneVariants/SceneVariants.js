// Scene Variants
//
// Requires Stash 0.31.0 or newer, the floor ᝯㄝₓ Core sets. The scene page's
// `ScenePage.Tabs` and `ScenePage.TabContent` patch points are what this plugin is built on.
//
// A scene is often in the library twice: the whole thing, and a cut out of it. Stash
// has no first-class relation for "these two files are the same work", so the Variants
// tab this plugin adds to the scene page is that relation, derived rather than stored:
// the scenes sharing this one's stash-id, with whichever of them is the full-duration one
// named as such.
//
// **One word for one idea: variant.** The plan this came from says "sibling set" for the
// relation and "variant" for a member of it, which is a distinction that reads as one in
// prose and as two synonyms in a UI. The plugin is called Scene Variants and the id is the
// contract, so `variant` is the word that survives everywhere - tab, copy, log, CSS.
//
// **The tab itself never writes.** It reads two queries - the variants and the tag tree
// they are classified against - and draws a list of links. What writes is a dialog with
// the whole plan listed first: the four tasks in Settings - Tasks (the stash-id migration,
// the flag, the library-wide review and the renaming), the tab's own Synchronize Variants
// button, the offer that follows a save in the scene's edit form, and the question a save
// that drops a stash-id asks. Each of those writes takes a lease and is undoable while its
// dialog stays open. The Make Full-Duration and Make Partial-Duration buttons at the end of
// the tab strip write their one scene after a second press, undone in Core's Undo History.
//
// The rules this file follows are in AGENTS.md next to it; the reasoning behind the
// parts that look arbitrary is in NOTES.md.
(function gttxStart(gttxNamed) {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  //
  // These used to be copies in this file, pinned byte-identical by a test that could
  // prove the copies agreed and never that this plugin could run one. They are bound
  // here instead: `ui: requires:` in the .yml is topologically sorted by Stash and
  // `useScript` sets `async = false`, so Core has finished running before this line.
  // Binding rather than looking up per call is what keeps every call site below
  // reading exactly as it did when the block was local.
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.61.6 or newer, told by the newest export it binds (`pressTwice`, a button that asks twice).
  // Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.pressTwice !== 'function') {
    var NAME = 'ᝯㄝₓ Scene Variants', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[svr] ' + NO_CORE);
    // Said where it shows, too. Stash still draws this plugin's settings and task buttons from
    // its .yml, and a task pressed now is only queued, to fail in the server log - so a red line
    // goes under each of its headings, on Settings → Plugins and Settings → Tasks, and back
    // whenever Stash redraws them. Plain DOM: no shared code is here to draw it with.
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
  var idTag = C.idTag || function (id) { return ' [' + id + ']'; }, idCut = C.idCut || function (t) { return t; }, idMarks = C.idMarks || function (n) { return n; };
  // The custom fields' names are settings (ᝯㄝₓ Core's Custom Field Names): this plugin starts once Core has read them and
  // keeps them for the page - Core says so across the page where one changes, until it is reloaded.
  var NAMES = C.fieldNamesNow();
  if (!NAMES) { if (!gttxNamed) C.whenFieldNames(function () { gttxStart(true); }); return; }
  // Every plugin's settings through Core's one shared read.
  // Shared with every ᝯㄝₓ plugin, from Core.
  var trim = C.trim, nptApi = C.nptApi, escapeRe = C.escapeRe;
  var pluginConfig = C.pluginConfig;
  var tagText = C.tagText, tagQuoted = C.tagQuoted;
  var showDefaults = C.showDefaults, coop = C.coop, fieldLocks = C.fieldLocks, settled = C.settled, plural = C.plural, linkTarget = C.linkTarget,
    copyToClipboard = C.copyToClipboard, saveLogFile = C.saveLogFile, foldable = C.foldable, dontShowAgain = C.dontShowAgain, keepLog = C.keepLog, droppedLine = C.droppedLine, holdWidth = C.holdWidth, tipRatingBadge = C.tipRatingBadge,
    tagTip = C.tagTip, tagLinkTitle = C.tagLinkTitle, mutationSucceeded = C.mutationSucceeded,
    entityTip = C.entityTip, entityTipName = C.entityTipName, cfTipMark = C.cfTipMark, settingsDialog = C.settingsDialog, logsToConsole = C.logsToConsole,
    staleReloadButton = C.staleReloadButton, splitTerms = C.splitTerms, tipText = C.tipText,
    hasOwn = C.hasOwn, el = C.el, hasClass = C.hasClass,
    foreignLease = C.foreignLease, paintButton = C.paintButton,
    wireEscape = C.wireEscape, unwireEscape = C.unwireEscape, writePluginSettings = C.writePluginSettings;

  // How many lines a dialog draws at once: Core's Lines Drawn at Once, read where it is used.
  var linesDrawn = C.linesDrawn;
  var PLUGIN_ID   = 'SceneVariants';
  // The settings that name tags, which a tag rename made by a sibling plugin follows, and nothing else of ours (Core's
  // `tagSettings`; the user, 2026-11-03, review 2026-11-02 #57).
  C.tagSettings(PLUGIN_ID, { names: function (key) { return ['a1FullLengthTag', 'a2PartialLengthTag', 'a4VariantFlagTag', 'e5NoRenameTag'].indexOf(key) !== -1; } });
  var PLUGIN_NAME = 'ᝯㄝₓ Scene Variants';
  // The name a head wears. `PLUGIN_NAME` is the manifest's and has to stay
  // byte-identical to the `.yml`, because Core's `settingsPage` falls back to finding
  // this plugin's block on the settings page by that heading, and `ownTaskName` finds
  // its task buttons by it. This one is free to be short; here it already fits.
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Scene Variants';

  // The one version that proves anything. The settings page reads the manifest over
  // GraphQL and goes current the moment plugins are reloaded, while the browser can
  // still be running a script it cached before the edit - so a heading reading one
  // version over the previous one's behaviour is the normal look of a stale script,
  // not a contradiction.
  //
  // The number the .yml and the manifest carry; a dialog compares it with what Stash
  // reports installed and refuses to write from a script that is not the one installed.
  var PLUGIN_VERSION = '5.0.0';

  // Printed before anything else runs, so a script that loads and then throws is told
  // apart from one that never loaded at all.
  console.info('[svr] SceneVariants.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-SceneVariants/README.md';
  var STYLE_ID       = 'svr-style';

  // The tab's own key, in the namespace Stash's own nine sit in - `scene-details-panel`,
  // `scene-edit-panel` and the rest. `svr` in the middle of it because the key is a
  // string in a space Stash owns and any plugin can write into: it is not a class we
  // prefix by convention, it is the value `activeTabKey` holds while our tab is open.
  var TAB_KEY = 'scene-svr-variants-panel';
  var TAB_LABEL = 'Variants';
  var SLOW_CAPTION_MS = 300;   // the tab's lookup still out this long shows it as `? Variants`
  // The tab this one goes in front of. Edit is last in Stash's strip and is the one tab
  // that is an action rather than a view, so it wants to stay at the end.
  var BEFORE_TAB_KEY = 'scene-edit-panel';

  var SETTINGS_TTL_MS = 10000;   // settings are re-read at most this often

  // The migration task writes, so it takes a lease for the duration - see the repo-root
  // AGENTS.md. Sized to the work: a library-wide pass over every tagged scene is minutes,
  // and the lease is renewed per batch rather than taken once for all of it.
  var LEASE_TTL_MS = 120000;
  var READ_PAGE  = 500;          // scenes per scan query
  var WRITE_CHUNK = 10;          // scenes written in parallel

  // Stash's own button variant for a control that writes, and the one every plugin here
  // paints its task button with.
  var PLUGIN_BTN_VARIANT = 'btn-warning';

  // What a listing calls a scene: its title, else its file's name the way Stash's own
  // lists do - a long one cut to the start of its stem and its extension. Only a query that asks
  // for `files { basename }` can answer with the file: every read that names a scene does, the save snapshot aside.
  var STEM_MAX = 32;
  // A scene with no title, as Core names one (the user, 2026-11-20: "Every plugin, through Core"): by its file where one was read,
  // else "Untitled Scene" - never `Scene 12`. `nameOr` where a title stands bare, `quotedOr` where it is quoted.
  function untitledName(sc) { return C.entityText('Scene', '', C.entityFile(sc)); }
  function nameOr(sc) { return sc.title || untitledName(sc); }
  function quotedOr(sc) { return sc.title ? '"' + sc.title + '"' : untitledName(sc); }
  function sceneName(sc, whole) {
    var name = entityTipName(sc);
    if (!name) return C.entityText('Scene', '', '');
    if (whole || sc.title || name.length <= STEM_MAX + 8) return name;
    var dot = name.lastIndexOf('.');
    var ext = dot > 0 && name.length - dot <= 6 ? name.slice(dot + 1) : '';
    return (ext ? name.slice(0, dot) : name).slice(0, STEM_MAX) + '…' + (ext ? '.' + ext : '');
  }

  // ── Settings ──────────────────────────────────────────────────────────────
  //
  // A key is the storage key: renaming one silently resets it for every install and
  // strands the old value in the config.
  //
  // The two tag names are the user's, not this plugin's, and they are deliberately
  // empty by default. A library that has not adopted the convention still gets the
  // tab - the variants are found from the stash-id, which owes nothing to a tag -
  // and every row simply reads as unclassified. Inventing a default like "Full Duration"
  // would name a tag most libraries do not have and then quietly classify nothing,
  // which looks exactly like a broken plugin.
  var DEFAULTS = {
    a1FullLengthTag: '',
    a2PartialLengthTag: '',
    a3VariantStashIdField: '',
    a4VariantFlagTag: '',
    c0ShowCardCount: false,
    c0bShowCardDuration: false,
    c1PropagateOnSave: false,
    c3SkipRedundantTags: false,
    c4CheckCoverMismatch: false,
    // `c5` was `c2` before it moved beside the title settings; `loadSettings` reads the old key where the new one is unanswered.
    c5PropagateTitleOnSave: false,
    f1AlwaysOpenFullDuration: false,
    e1PartialPostfix: '',
    e2FirstIndex: '',
    e3BaseNameField: '',
    e4NoRenameField: '',
    e5NoRenameTag: '',
    e2bIndexLonePartial: false,
    e2cRenumberByDuration: false,
    // The set-review weights. Dialog-only - they are edited in the review dialog's own
    // strip, and a `.yml` row would be a second editor for one value. Absent means
    // "not remembered", which is why they are read as numbers-or-null rather than
    // through the boolean/string coercion above.
    d1WeightAttribute: null,
    d2WeightTag: null,
    d3WeightPerformer: null,
    d4WeightGroup: null,
    d5WeightCover: null,
    d6WeightTitle: null,
    d8WeightBothForms: null,
    // The review's Exclude Organized box, kept with the weights under Remember.
    d7ExcludeOrganized: false,
  };
  // Every setting's default, for Core's Reset to Default Settings.
  C.settingDefaults(PLUGIN_ID, function () { return DEFAULTS; });

  // What an unremembered dialog starts with: an attribute difference is worth five of
  // a missing tag, which is the ratio the feature was asked for.
  // Title is priced on its own and cheaply: variants are *named* apart on purpose, so
  // a title difference is the one that says least about whether a set has drifted -
  // but it is not nothing, and pricing it at zero would be this plugin deciding that
  // rather than the user. One point, where an attribute is five.
  // An alternate title held in both forms, with the postfix and without, is a cleanup Synchronize has waiting even where every
  // variant agrees: priced high, so such a set sorts near the top (the user, 2026-11-13: "Make its weight 20 by default, so it
  // gets proper attention").
  var WEIGHT_DEFAULTS = { title: 1, cover: 5, attr: 5, tag: 1, performer: 1, group: 1, forms: 20 };
  var WEIGHT_KEYS = { attr: 'd1WeightAttribute', tag: 'd2WeightTag',
    performer: 'd3WeightPerformer', group: 'd4WeightGroup', cover: 'd5WeightCover',
    title: 'd6WeightTitle', forms: 'd8WeightBothForms' };
  var WEIGHT_MAX = 100;

  // ── The variant stash-id custom field ─────────────────────────────────────
  //
  // A stash-id is meant to name the *work*, and a stash-box has one entry for the full
  // scene - so a partial-duration cut carrying the same stash-id is claiming to be the
  // thing it was cut out of. The migration task moves that claim into a custom field of
  // this plugin's own and takes the stash-id off, which leaves the identity where the
  // variant lookup can still read it and out of everywhere Stash treats a stash-id as an
  // assertion about the file: scraping, Submit to Stash-box, and duplicate detection.
  //
  // Prefixed like every other name this repo writes into a namespace it shares with the
  // user - a custom field key is flat and unowned, exactly like the description store's
  // marker field. Stash has no default for a plugin setting, so an empty box means this.
  var FIELD_DEFAULT = 'ᱜ╦╦🞮_Variant_Stash_ID';

  function fieldName(s) {
    return trim((s || settings()).a3VariantStashIdField) || FIELD_DEFAULT;
  }

  // The tag the flag task keeps in step with the library: on every scene that shares a
  // variant stash-id line with at least one other scene, and off everything else. A tag
  // rather than a second custom field because the whole point is Stash's own tag filter -
  // one click on the tag's page lists every scene offering a choice of variants. Prefixed
  // like the field above and for the same reason: a tag name is flat and unowned. The tag
  // is machine-kept and not a source of truth - it says what the last run of the task
  // found, nothing fresher.
  var FLAG_DEFAULT = 'ᱜ╦╦🞮⸎✱MultiVariants✅∙';

  // Rename Variants: what a partial-duration scene is called after its set. The postfix
  // carries its own separator; the first index's spelling is the counting rule (see
  // `indexAlphabet`); the two fields are a remembered base-title for a set and a mark
  // that keeps a scene out of the renaming.
  // The postfix ends in the space the index follows: nothing is put between them, so
  // " - cut #" with a first index of "00" reads " - cut #00". An empty first index means
  // no index at all - the postfix alone, however many partials a set has; a set's only
  // partial wears the postfix alone too unless `e2bIndexLonePartial` gives it the first; an empty
  // postfix means none - the index straight after the base, or the base alone. Both
  // are seeded, so the boxes show them, and an emptied box is an answer.
  var POSTFIX_DEFAULT = ' - Promo ';
  var FIRST_INDEX_DEFAULT = '1';
  var BASE_FIELD_DEFAULT = 'ᱜ╦╦🞮_Variant_Base_Name';
  var SKIP_FIELD_DEFAULT = 'ᱜ╦╦🞮_Do_Not_Auto_Rename';
  function naming(s) {
    return {
      postfix: s.e1PartialPostfix,
      first: trim(s.e2FirstIndex),
      baseField: trim(s.e3BaseNameField) || BASE_FIELD_DEFAULT,
      skipField: trim(s.e4NoRenameField) || SKIP_FIELD_DEFAULT,
      skipTag: trim(s.e5NoRenameTag),
      loneIndex: !!s.e2bIndexLonePartial,
      renumber: !!s.e2cRenumberByDuration,
    };
  }
  // The names this shipped under before, only ever written by the seed - treated as
  // unanswered so a rename reaches a box nobody chose deliberately, the same trade
  // CustomFieldsBulkEditor's legacy hide-field name makes.
  // COMPAT: a flag tag setting still holding a default this shipped under before - the
  // underscore spelling (since Scene Variants 0.18.0), then the ❌ one (since Scene Variants
  // 1.4.4); remove when never on its own: an install may skip releases.
  var LEGACY_FLAG_DEFAULTS = ['ᱜ╦╦🞮_Multiple_Variants', 'ᱜ╦╦🞮⸎✱MultiVariants❌∙'];
  function isLegacyFlag(v) { return LEGACY_FLAG_DEFAULTS.indexOf(v) !== -1; }

  function flagTagName(s) {
    var v = trim((s || settings()).a4VariantFlagTag);
    return !v || isLegacyFlag(v) ? FLAG_DEFAULT : v;
  }

  // `stashdb.org:9f3c1e2a-...`: the provider, then the id. The endpoint is a GraphQL URL
  // and its host is the half a reader recognises - keeping the whole of it would put an
  // `https://` and a `/graphql` in front of every value in Stash's own custom-field
  // panel, which is where this is read by eye.
  function hostOf(endpoint) {
    var t = trim(endpoint).replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
    return t.split('/')[0] || t;
  }

  function variantValue(entry) {
    var id = trim(entry && entry.stash_id);
    if (!id) return '';
    var host = hostOf(entry && entry.endpoint);
    return host ? host + ':' + id : id;
  }

  // One line per stash-id, in the order the scene carries them. A scene with ids from two
  // providers is one work with two names for it, and both belong in the field; a value
  // holding one line is the ordinary case and the one the filter matches on exactly.
  function variantValues(stashIds) {
    var out = [], seen = {};
    (stashIds || []).forEach(function (e) {
      var v = variantValue(e);
      if (v && !hasOwn(seen, v)) { seen[v] = true; out.push(v); }
    });
    return out;
  }

  // A variant stash-id for a set no stash-box knows about: `pseudo` where a real line
  // carries the provider's host, so a reader of Stash's custom-field panel can tell at
  // a glance that nothing upstream was consulted. Written identically into every scene
  // of the set the user grouped by hand, it is a line like any other from there on -
  // the tab's lookup, the flag task's matching and the field regex all read it with no
  // special case.
  // `Math.random` only where the page has no `crypto.getRandomValues` - never in a browser
  // Stash supports; it is there for a test context that provides none.
  function pseudoStashId() {
    var hex = '', bytes = null, i, b;
    var c = window.crypto || window.msCrypto;
    if (c && c.getRandomValues && typeof Uint8Array !== 'undefined') {
      bytes = new Uint8Array(16);
      c.getRandomValues(bytes);
    }
    for (i = 0; i < 16; i++) {
      b = bytes ? bytes[i] : Math.floor(Math.random() * 256);
      hex += (b < 16 ? '0' : '') + b.toString(16);
    }
    return 'pseudo:' + hex;
  }

  // A field line back into the stash-id it holds - the part after the host, or the whole of a
  // bare id - so a scene carrying only the field also finds the scenes carrying only the
  // stash-id. A `pseudo:` line names no stash-id.
  function lineStashId(v) {
    v = trim(v);
    if (!v || v.indexOf('pseudo:') === 0) return '';
    return v.slice(v.lastIndexOf(':') + 1);
  }

  // A field line back into the page it names: `stashdb.org:9f3c…` is this work's entry
  // at that stash-box, and a stashdb-style box serves it at `/scenes/<id>`. A line whose
  // head is not a host - `pseudo:`, or a bare id - names nothing upstream and gets no
  // link.
  function boxLink(v) {
    var i = String(v).indexOf(':');
    if (i < 1) return null;
    var host = v.slice(0, i), id = v.slice(i + 1);
    if (!id || host.indexOf('.') === -1) return null;
    return { value: v, url: 'https://' + host + '/scenes/' + id };
  }

  // The field lookup, as one regex: any of these values as a whole line of the stored
  // string. EQUALS compared the whole value, so two migrated partials whose id sets
  // overlap without being equal never found each other - a value holding two lines is
  // not equal to either of them. One regex rather than one value per line because the
  // criterion ANDs its values under every modifier (read off custom_fields.go): the OR
  // has to be inside a single pattern, and the line anchors are what keep one id from
  // matching inside a longer one.
  function fieldRegex(values) {
    return '(^|\n)(' + values.map(escapeRe).join('|') + ')(\n|$)';
  }

  function customField(scene, field) {
    var cf = scene && scene.custom_fields;
    return cf && typeof cf === 'object' && hasOwn(cf, field) ? cf[field] : null;
  }

  // The duration a stash-box gives a scene, as ᝯㄝₓ Stash-Box Sync's Record Official Entry keeps it in its field - JSON by
  // stash-box, `duration.official` (the user, 2026-11-05: "Display those values in variants Tab as info"). One sentence per
  // stash-box that has one; read from the field alone, so
  // nothing is asked of a stash-box. Text in the field that is no record is no sentence.
  var SBS_ENTRY_FIELD = NAMES.officialEntry;
  // The alternate titles (`altTitlesOf`), here with the other field names: read by strings built at load further up than its section.
  var ALT_FIELD = NAMES.altTitles;
  var ALTS_FIELD = NAMES.altStudios;
  // The titles kept off a scene in ᝯㄝₓ Alternate Titles & Studios' Collect Alternate Titles, one a line: never a title a variant is given, and
  // carried between variants as the titles are.
  var ALT_OFF_FIELD = NAMES.altTitlesOff;
  function boxLengths(scene) {
    return boxSeconds(scene).map(function (b) {
      return b.box + '\'s ' + (b.median ? 'fingerprint median' : 'duration') + ' for this scene' + (b.recorded ? ', recorded ' + b.recorded : '') + ': ' + hhmmss(b.seconds) + '.';
    });
  }
  // `{ box, recorded, seconds }` per stash-box with a duration: its entry's Duration field, or - `median` - where the entry states
  // none, the median of its fingerprints that ᝯㄝₓ Stash-Box Sync records then (the user, 2026-12-01, of a scene 4.1% off the median
  // of an entry with "Duration field none": "I don't [see] any button to make this scene a Full-Duration one. Why?").
  function boxSeconds(scene) {
    var raw = customField(scene, SBS_ENTRY_FIELD), map = null;
    try { map = raw ? JSON.parse(String(raw)) : null; } catch (e) { map = null; }
    if (!map || typeof map !== 'object' || Array.isArray(map)) return [];
    return Object.keys(map).map(function (box) {
      // Its own length alone: a bracket of its fingerprints' an older record holds is not shown (the user, 2026-11-05: "drop the
      // bracket durations and only keep the official one").
      var rec = map[box] || {}, d = rec.duration;
      if (!d || typeof d !== 'object' || !(hhmmss(d.official) || hhmmss(d.median))) return null;
      return hhmmss(d.official) ? { box: box, recorded: rec.recorded || '', seconds: Number(d.official) }
        : { box: box, recorded: rec.recorded || '', seconds: Number(d.median), median: true };
    }).filter(Boolean);
  }

  // Compared case-insensitively and with the surrounding space trimmed, because these
  // are typed into a settings box by hand rather than picked from a list.
  function tagKey(name) {
    return trim(name).toLowerCase();
  }

  // **Three of the shared mechanisms are correctly left alone, and each absence is a
  // rule rather than an omission:**
  //
  //   no `declares`      - the registry is for two plugins performing the *identical*
  //                        relationship copy, keyed by a path id. Nothing here copies a
  //                        relationship, so any path id would be a lie.
  //   no `order`         - the ordering protocol is for buttons sharing one of Stash's
  //                        own action rows. This plugin's only button is the one Stash
  //                        renders for its task.
  //   no `domBus`        - the shared MutationObserver is for a control that has to be
  //                        put back into Stash's DOM after every re-render. This plugin
  //                        hands React a component and React renders it, so there is
  //                        nothing to reconcile and nothing to watch for. The settings
  //                        page is decoration, which the one-second timer covers - the
  //                        same position `NormalizeParentTags` is in.
  //
  // The two it does take: the tasks and the propagate dialog rewrite many scenes on
  // purpose, which is exactly what a **lease** announces; and `respecters`, since the
  // save watch made the plugin reactive - it answers a scene save with a dialog, and a
  // library-wide bulk edit must not raise one per scene, so the watch samples the
  // lease *before* the save goes through and stands down while one is held. It reads
  // `logButtonVisInfo` too - the tab is a control drawn into Stash's chrome and "why is it
  // not there" is the same question that flag answers for every sibling.

  // A bulk run holds Core's `lease` for the duration of its writes, so a reactive plugin
  // in the same tab stands down rather than reacting to every entity we touch; the save
  // watch stands down for anyone else's (`foreignLease`). Advisory, always expiring, per
  // tab - see the repo-root AGENTS.md.

  // ── Tab gating diagnostics ───────────────────────────────────────────────
  //
  // Core's `[svr gate]` console channel, off unless Dev Mods' Log Button Visibility switch (or
  // `__GTTx__.StashPluginCoop.logButtonVisInfo = true`) is on - read at call time, so it takes
  // effect on the next tick. Deduplicated per channel, because a React re-render can ask
  // the same question many times a second.
  var GATE = C.gate('svr');

  // ── GraphQL ───────────────────────────────────────────────────────────────

  // **A scene's production date rides with its date wherever this plugin reads a scene** - listed, scored and carried between
  // variants as the date is (the user, 2026-11-28: "Scene Variants carrying it too") - on a Stash that has the field. One without
  // it refuses any request naming it, so the scene selections hold a place for it (`PROD_SLOT`, which is no GraphQL as written):
  // every request passes `gqlRequest`, where the place is filled once Core has said this Stash has the field, and emptied
  // where it has not. A request sent past here with the place still in it is refused whole, which a suite would see.
  var PROD = 'production_date', PROD_SLOT = ' %production_date%';
  var _prodHere = false, _prodAsked = null;
  function prodReady() {
    // COMPAT: a Core with no `hasField`, where no Stash is taken to have the field (since GTTxCore 6.62.0); remove when the Core floor is 6.62.0.
    if (!_prodAsked) {
      _prodAsked = (typeof C.hasField === 'function' ? C.hasField('Scene', PROD) : Promise.resolve(false))
        .then(function (yes) { _prodHere = !!yes; }, function () { _prodHere = false; });
    }
    return _prodAsked;
  }

  function gqlRequest(query, variables) {
    // `__svr` marks the request as this plugin's own, so the save watch lets it
    // straight through - on a live page the bare `fetch` here *is* the wrapper.
    // `fetch` ignores a property it does not know.
    var send = function (q) {
      return fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, variables: variables }),
        __svr: true,
      }).then(C.gqlAnswer);
    };
    if (String(query).indexOf(PROD_SLOT) === -1) return send(query);
    return prodReady().then(function () { return send(String(query).split(PROD_SLOT).join(_prodHere ? ' ' + PROD : '')); });
  }

  // `fresh`: past the answer every plugin shares - a task or dialog opening, which must
  // see a change another tab saved a moment ago.
  function loadSettings(fresh) {
    return pluginConfig(fresh).then(function (data) {
      var raw = ((data.configuration || {}).plugins || {})[PLUGIN_ID] || {};
      // COMPAT: `c2PropagateTitleOnSave`, the key before it moved beside the title settings
      // as `c5` (since Scene Variants 1.11.0); remove when never on its own: an install may skip releases.
      if (raw.c5PropagateTitleOnSave == null && raw.c2PropagateTitleOnSave != null) {
        raw.c5PropagateTitleOnSave = raw.c2PropagateTitleOnSave;
      }
      var s = {};
      for (var k in DEFAULTS) {
        if (!hasOwn(DEFAULTS, k)) continue;
        s[k] = DEFAULTS[k] === null
          // A weight is a number or nothing at all; an absent one is what says the
          // user has not asked for these to be remembered.
          ? (raw[k] == null || raw[k] === '' ? null : Number(raw[k]))
          : typeof DEFAULTS[k] === 'boolean' ? !!raw[k]
            : (raw[k] == null ? '' : String(raw[k]));
      }
      seedFieldDefault(raw, s);
      return s;
    });
  }

  // ── The one default that has to be written in ─────────────────────────────
  //
  // **Stash has no `default:` for a plugin setting.** The settings page renders whatever
  // is in `config.yml`, which on a fresh install is nothing at all - so a plugin using a
  // default shows an empty box, and the one name a user needs in order to find the field
  // in Stash's own Custom Fields panel is the one thing the page does not say. Reported
  // live as exactly that: the field has a default and the setting reads empty.
  //
  // `CustomFieldsBulkEditor` found this first and `PropagateTagsAndPerformers` followed;
  // this is the same seed as theirs, for the one string setting here that has a default.
  //
  // **Absent, never merely empty.** An empty box still means the default - `fieldName`
  // has always read it that way and the description says so - so re-seeding a cleared box
  // would change nothing about what the plugin does and would undo a deliberate edit on
  // the next page load. The key's *presence* is what says the question has been answered,
  // the same rule the siblings' exclusion-filter adoption reads.
  //
  // **The whole stored map goes back** (Core's `writePluginSettings`). `configurePlugin`
  // replaces `plugins.<id>` rather than merging into it, so a mutation naming one key
  // deletes every other setting the plugin has - which is what cost this repo two users'
  // configurations before the rule was written down in the root `AGENTS.md`.
  //
  // **Its own operation name**, so a plugin watching for its own settings change can tell
  // this apart from one: what it writes is what `loadSettings` has already returned.
  // Nothing here watches yet, and the next thing that does would have to know.
  var _seededField = false;

  // The defaulted settings, in one write: a key that is *absent* gets its default
  // written in; a key that is present - even holding '' or false - has been answered.
  // The propagate offer is on by default, and Stash has no default for a plugin
  // setting, so the seed is what makes a fresh install's switch show the state the
  // plugin is actually in.
  var SEED_DEFAULTS = {
    a3VariantStashIdField: FIELD_DEFAULT,
    a4VariantFlagTag: FLAG_DEFAULT,
    c0ShowCardCount: true,
    c0bShowCardDuration: true,
    c1PropagateOnSave: true,
    c3SkipRedundantTags: true,
    e1PartialPostfix: POSTFIX_DEFAULT,
    e2FirstIndex: FIRST_INDEX_DEFAULT,
    e3BaseNameField: BASE_FIELD_DEFAULT,
    e4NoRenameField: SKIP_FIELD_DEFAULT,
    f1AlwaysOpenFullDuration: false,
  };

  // Shown on Stash's settings page from its first paint, by the same rule (Core's
  // `showDefaults`); `seedFieldDefault` below is what writes them.
  showDefaults(PLUGIN_ID, function () { return SEED_DEFAULTS; });

  function seedFieldDefault(raw, s) {
    var missing = [], k;
    for (k in SEED_DEFAULTS) {
      if (!hasOwn(SEED_DEFAULTS, k)) continue;
      // A legacy default was only ever written by the seed, so it is an unanswered
      // box wearing an old spelling, not an answer.
      // COMPAT: the flag tag setting holding a legacy default (since Scene Variants 0.18.0);
      // remove when `LEGACY_FLAG_DEFAULTS` goes.
      if (!hasOwn(raw, k) ||
        (k === 'a4VariantFlagTag' && isLegacyFlag(raw[k]))) missing.push(k);
    }
    // An unanswered box is its default on every read, not only the one that writes the
    // seed: a later read before the seed is stored - or where it was lost - read an empty
    // postfix and first index, which is the answer "none", and planned bare titles.
    missing.forEach(function (key) { s[key] = SEED_DEFAULTS[key]; });
    if (_seededField || !missing.length) return;
    _seededField = true;
    var patch = {};
    missing.forEach(function (key) { patch[key] = SEED_DEFAULTS[key]; });
    writePluginSettings(PLUGIN_ID, patch, 'SVRSeedSettings').then(null, function () {
      // Left in force for this page either way: the values are what `fieldName` and
      // `flagTagName` already use. Only the boxes stay empty, and the next load tries
      // again.
      _seededField = false;
      console.info('[svr] the default names could not be written into the settings; ' +
        'they are in force all the same.');
    });
  }

  // Read synchronously by the settings tick and refreshed on a timer, the shape every
  // sibling plugin uses.
  // `_settingsError`: the last read failed, so what `settings()` holds is the defaults, or older.
  var _settings = null, _settingsAt = 0, _settingsWait = null, _settingsError = null;

  function settings() {
    if (!_settings) {
      _settings = {};
      for (var k in DEFAULTS) if (hasOwn(DEFAULTS, k)) _settings[k] = DEFAULTS[k];
      // Until the settings are read - or where they cannot be - the naming is the default
      // the settings page shows and the seed writes: an empty postfix or first index is an
      // answer ("none"), not "not read yet", and a rename planned on it wrote bare titles.
      _settings.e1PartialPostfix = POSTFIX_DEFAULT;
      _settings.e2FirstIndex = FIRST_INDEX_DEFAULT;
    }
    if (!_settingsWait && Date.now() - _settingsAt > SETTINGS_TTL_MS) {
      _settingsWait = loadSettings().then(function (s) {
        _settings = s; _settingsAt = Date.now(); _settingsWait = null; _settingsError = null;
      }, function (e) {
        _settingsAt = Date.now(); _settingsWait = null;
        _settingsError = new Error('this plugin\'s settings could not be read (' + (e && e.message ? e.message : e) +
          '), so nothing runs on the defaults in their place - close and open again');
      });
    }
    return _settings;
  }

  function logToConsole(msg) {
    if (logsToConsole(PLUGIN_ID)) console.info('[svr] ' + msg);
  }
  // ── The tag tree ───────────────────────────────────────────────────────
  //
  // A configured name is matched against every tag's name *and* its aliases, and a scene
  // counts as classified when it carries the matched tag or any descendant of it. Both of
  // those are questions about the whole tag graph rather than about one string, so the
  // graph is what is fetched: one unfiltered `findTags`, cached, rather than a filter
  // query per name whose field spellings would be one more guess about Stash's schema -
  // the kind that cost this plugin two releases already.
  //
  // It also answers the question nothing else could: whether the two names are the same
  // tag, or one an ancestor of the other. That is a contradiction to report rather than
  // resolve - see `conflictNote`.
  var TAGS_QUERY =
    'query SVRTags { findTags(filter: { per_page: -1 }) ' +
    '{ tags { id name aliases parents { id } } } }';

  var TAGS_TTL_MS = 60000;   // the tag tree is re-read at most this often
  var _tagsWait = null, _tagsAt = 0;

  // A task's scan says so when the tag list could not be read, rather than listing every
  // scene as unclassified without a word.
  function tagsUnreadNote(run, tags) {
    if (tags && tags.unread) {
      run.msg('WARN', 'The tag list could not be read (' + tags.unread + '), so no scene is ' +
        'classified full- or partial-duration in this scan. Rescan to try again.');
    }
  }

  function tagTree() {
    if (!_tagsWait || Date.now() - _tagsAt > TAGS_TTL_MS) {
      _tagsAt = Date.now();
      _tagsWait = gqlRequest(TAGS_QUERY, null).then(function (data) {
        return (((data || {}).findTags) || {}).tags || [];
      }, function (err) {
        // Loud, like the variant query and for the same reason: with no tag tree every
        // row lists unclassified, which is indistinguishable from two tag names that
        // match nothing. Not kept: the next ask reads again, rather than a blip reading
        // as a library with no tags for a minute. And marked, so a task that must know
        // whether a tag exists can refuse instead of creating a second one.
        console.warn('[svr] the tag list could not be read, so no row can be classified: ' +
          err.message);
        _tagsWait = null;
        _tagsAt = 0;
        var none = [];
        none.unread = err && err.message ? err.message : String(err);
        return none;
      });
    }
    return _tagsWait;
  }

  // The two configured names resolved against that tree: for each, the tags whose name or
  // any alias matches, and every descendant of those. Matching is by tag **id** from here
  // on - a name is only what starts the search, and a scene's tag is then that tag or it
  // is not.
  // **The one rule two callers match by**, hoisted out of `matchers` when the settings
  // rows grew a link: the classifier asks it which tags a configured name reaches, and
  // the row asks it which tag to link to. A second copy would be a link pointing at a
  // tag the classifier does not actually use.
  //
  // A **list**, not one tag: `tagKey` is case-insensitive and matches aliases as well as
  // names, so two different tags can answer to one configured name - and this plugin
  // means all of them, along with their descendants.
  function tagsMatchingName(tags, name) {
    var k = tagKey(name);
    if (!k) return [];
    return tags.filter(function (t) {
      if (tagKey(t.name) === k) return true;
      var aliases = t.aliases || [];
      for (var i = 0; i < aliases.length; i++) if (tagKey(aliases[i]) === k) return true;
      return false;
    });
  }

  function matchers(tags, s) {
    var byId = {}, kids = {};
    tags.forEach(function (t) {
      byId[t.id] = t;
      (t.parents || []).forEach(function (p) {
        (kids[p.id] = kids[p.id] || []).push(t.id);
      });
    });

    // Breadth-first with a visited set. A Stash tag hierarchy is a graph rather than a
    // tree - a tag can have several parents - so a diamond or a cycle is a shape to
    // survive rather than one to assume away.
    function withDescendants(roots) {
      var set = {}, queue = roots.map(function (t) { return t.id; }), id, next, i;
      while (queue.length) {
        id = queue.shift();
        if (set[id]) continue;
        set[id] = true;
        next = kids[id] || [];
        for (i = 0; i < next.length; i++) queue.push(next[i]);
      }
      return set;
    }

    var fl = tagsMatchingName(tags, s.a1FullLengthTag),
        pl = tagsMatchingName(tags, s.a2PartialLengthTag);
    return { byId: byId, flRoots: fl, plRoots: pl,
      // The tags a configured name reaches, descendants included - another plugin's setting too.
      under: function (name) { return withDescendants(tagsMatchingName(tags, name)); },
      fl: withDescendants(fl), pl: withDescendants(pl),
      // A scene wearing this tag, or a descendant of it, is left out of Rename Variants.
      noRename: withDescendants(tagsMatchingName(tags, s.e5NoRenameTag)) };
  }

  // ᝯㄝₓ Propagate Tags & Performers' Exclude This Tag and All Its Child Tags, read from its settings: the subtree of tags a scene
  // keeps for its own, never copied to another (the user, 2026-11-13: "Since TODO is under Specifics, why did we pretick the offer
  // to add tag of a TODO sub-tag? I am fine offering but should be preticked-off"). '' without it, or unread.
  function specificsName() {
    return pluginConfig(false).then(function (d) {
      var p = (((d || {}).configuration || {}).plugins || {}).PropagateTagsAndPerformers || {};
      return String(p.f8ExcludeTagSubtreeName || '').trim();
    }, function () { return ''; });
  }
  function specificsOf(run, m, name) {
    run.specificName = name;
    run.specific = name ? m.under(name) : {};
  }

  // The tag ids never pushed and never scored: both dimension sets, descendants
  // included, and whatever answers to the flag tag's name. A full-duration scene and its
  // partial cut differ by these *by definition*.
  function skipTagIds(tags, s, m) {
    var skip = {}, id;
    for (id in m.fl) if (hasOwn(m.fl, id)) skip[id] = true;
    for (id in m.pl) if (hasOwn(m.pl, id)) skip[id] = true;
    tagsMatchingName(tags, flagTagName(s)).forEach(function (t) {
      skip[String(t.id)] = true;
    });
    return skip;
  }

  // The two values are mutually exclusive by definition, so a configuration where one tag
  // can be both is a contradiction the plugin cannot resolve. Left unsaid it surfaces as
  // every scene under the overlap being flagged red - a scene-level error for a settings
  // mistake, which is the wrong place to go looking. One sentence at the head of the pane
  // instead, and nothing is refused: the rows are still listed.
  //
  // One test covers all three shapes - the same tag under both names, and an ancestor and
  // a descendant either way round - because if the two descendant sets meet at all, the
  // two tags are related.
  function conflictNote(m) {
    if (!m.flRoots.length || !m.plRoots.length) return '';
    var shared = [], id;
    for (id in m.fl) if (hasOwn(m.fl, id) && m.pl[id]) shared.push(id);
    if (!shared.length) return '';
    var name = function (i) { return (m.byId[i] || {}).name || ('tag ' + i); };
    var same = m.flRoots.some(function (a) {
      return m.plRoots.some(function (b) { return b.id === a.id; });
    });
    if (same) {
      return '⚠ Both tag settings name the same tag (' + name(m.flRoots[0].id) +
        '), so every scene carrying it is listed as a contradiction. The full-duration and ' +
        'partial-duration tags are meant to be mutually exclusive.';
    }
    return '⚠ The full-duration tag (' + name(m.flRoots[0].id) + ') and the ' +
      'partial-duration tag (' + name(m.plRoots[0].id) + ') are related in the tag ' +
      'hierarchy, so ' + plural(shared.length, 'tag') + ' counts as both: ' +
      shared.map(name).join(', ') + '. The two are meant to be mutually exclusive.';
  }

  // ── Finding the variants ──────────────────────────────────────────────────
  //
  // One query, which is what the plan sketched and what a DOM-injected panel could not
  // have: the tab is handed `props.scene`, a `SceneDataFragment`, and that fragment
  // already carries `stash_ids`. Reading them off the page instead of asking for them is
  // the whole saving - there is nothing to look up before the filter can be written.
  //
  // `stash_ids_endpoint` takes a *list*, so one call covers a scene carrying several
  // ids, and the endpoint is deliberately left out: a variant set that spans two
  // metadata providers is still one work, and naming an endpoint would hide half of it.
  // Omitting it leaves the endpoint out of the join condition entirely, which is what
  // makes that work rather than matching nothing.
  //
  // **The modifier is EQUALS, and it is the one that means "any of these".** The stash
  // IDs criterion accepts exactly four - IS_NULL, NOT_NULL, EQUALS, NOT_EQUALS - and
  // rejects everything else outright, INCLUDES among them; EQUALS over a list ORs the
  // ids, which is the semantics wanted here. INCLUDES is the natural guess for a list
  // criterion and every other list filter in Stash takes it, so this is the one place
  // reading like its neighbours is wrong.
  // Everything the hover delta compares, and nothing else. The list is the price of that
  // feature and is worth reading as one: a field named wrongly here does not lose the
  // delta, it loses the whole query and with it the tab's only answer. All of them are
  // ordinary `Scene` fields on the Stash this plugin already requires, and
  // `groups { group { ... } }` is the shape a sibling plugin runs against a live server.
  //
  // One string for both lookups below, because the two answers are merged into one list:
  // a row has to be the same shape whichever query found it, and two field lists that
  // drifted would show a delta against fields only half the rows carry.
  var SCENE_FIELDS =
    'id title tags { id name } ' +
    'paths { screenshot preview } files { basename duration width height size } ' +
    'code details director date' + PROD_SLOT + ' rating100 organized urls ' +
    'studio { id name } performers { id name } groups { group { id name } scene_index }';

  // With each scene's stash-ids and the time each was linked: what Migrate & Flag Variants plans a member's migration from.
  var PLAN_STASH_IDS = 'stash_ids { endpoint stash_id updated_at }';

  var VARIANTS_QUERY =
    'query SVRVariants($ids: [String!]) { findScenes(' +
    'scene_filter: { stash_ids_endpoint: { stash_ids: $ids, modifier: EQUALS } }, ' +
    'filter: { per_page: -1 }) { scenes { ' + SCENE_FIELDS + ' custom_fields ' + PLAN_STASH_IDS + ' } } }';

  // The other half of the same question, for the scenes whose stash-id has been moved
  // into the custom field - and for the full-duration ones carrying both, where either
  // query finds them. The one value is `fieldRegex`'s pattern: MATCHES_REGEX per line
  // rather than EQUALS on the whole value, because a scene with entries at two
  // providers stores two lines, and sharing any one of them is sharing the work.
  //
  // Its own failure is caught where it is asked rather than here: a Stash that spells
  // this criterion differently must lose the half of the answer it cannot give, not the
  // half it can.
  var BY_FIELD_QUERY =
    'query SVRFieldMatch($field: String!, $values: [Any!]) { findScenes(' +
    'scene_filter: { custom_fields: [{ field: $field, value: $values, modifier: MATCHES_REGEX }] }, ' +
    'filter: { per_page: -1 }) { scenes { ' + SCENE_FIELDS + ' custom_fields ' + PLAN_STASH_IDS + ' } } }';

  // The two fallbacks the user performs by hand where nothing above names a set, for the
  // scene tab alone (`findVariants`' `loose`): never what a write or a flag is decided on.
  // A title one, anchored: Stash's INCLUDES on a title matches any one of its words (live,
  // 2,063 scenes for a seven-word base), so it is `titleRegex`'s pattern - the base, then
  // the postfix and whatever follows it or nothing, any case - bounded all the same; a
  // performer one, every scene carrying all of this one's performers, asked only by the
  // tab's Widen button.
  var TITLE_MATCH_QUERY =
    'query SVRTitleMatch($title: String!) { findScenes(' +
    'scene_filter: { title: { value: $title, modifier: MATCHES_REGEX } }, ' +
    'filter: { per_page: 500, sort: "title", direction: ASC }) { count scenes { ' + SCENE_FIELDS + ' custom_fields stash_ids { endpoint stash_id } } } }';
  var PERFORMER_MATCH_QUERY =
    'query SVRPerformerMatch($ids: [ID!]) { findScenes(' +
    'scene_filter: { performers: { value: $ids, modifier: INCLUDES_ALL } }, ' +
    'filter: { per_page: 100, sort: "title", direction: ASC }) { count scenes { ' + SCENE_FIELDS + ' custom_fields stash_ids { endpoint stash_id } } } }';
  var WIDEN_LIMIT = 100;

  // What this scene's own custom field holds. `props.scene` is Stash's
  // `SceneDataFragment` and whether it carries `custom_fields` is Stash's to decide, so
  // the field is read off it when it is there and asked for by id when it is not - one
  // query, on the scenes that need it, which after a migration is every partial-duration
  // one. A failure reads as "no values", which is what a scene that never had any looks
  // like anyway.
  function ownFieldValues(scene, field, ids) {
    if (scene && scene.custom_fields && typeof scene.custom_fields === 'object') {
      return Promise.resolve(splitTerms(customField(scene, field), '\n'));
    }
    // Only where the scene has no stash-id of its own, which after a migration is every
    // partial-duration one: a scene that carries stash-ids is matched on those, and the
    // field a migration wrote holds exactly them. A query per scene page to re-read what
    // is already in hand is the two-round-trip version of a lookup this plugin
    // deliberately does in one. The one case the field would add something is a scene
    // grouped by Create Variant Group that later gained a real stash-id through a
    // scrape; the migration task's scan is where that drift is reported.
    if (ids && ids.length) return Promise.resolve([]);
    return gqlRequest('query SVRSceneFields($id: ID!) { findScene(id: $id) ' +
      '{ id custom_fields } }', { id: String(scene && scene.id) })
      .then(function (data) {
        return splitTerms(customField((data || {}).findScene, field), '\n');
      }, function () { return []; });
  }

  // What a lookup was matched on, in one phrase. Both halves are named where both were
  // used, because "no other scene shares this one's stash-id" is a different fact from
  // "...or its variant stash-id", and a user deciding whether to migrate a scene is
  // exactly the person who needs to know which was asked.
  function matchedOn(ids, own) {
    var parts = [];
    if (ids.length) parts.push(plural(ids.length, 'stash-id'));
    if (own.length) parts.push(plural(own.length, 'variant stash-id'));
    return parts.join(' and ');
  }

  // Resolves once the first settings read has landed, so the rows are classified against
  // the user's tag names rather than against the empty defaults. The pane reads settings
  // exactly once, when it mounts, and nothing re-renders it afterwards - so a
  // classification made half a second early would simply be wrong for as long as the tab
  // stayed open.
  function settingsReady() {
    settings();
    // `_settingsWait`'s own handlers return nothing - they assign `_settings` and are
    // done - so what resolves has to be read back rather than passed through.
    return _settingsWait ? _settingsWait.then(function () { return _settings; })
      : Promise.resolve(_settings);
  }

  // What a write reads its settings through: rejects while the last read failed, since the default
  // tag names, field and postfix would migrate, flag and rename against what the user never set. A
  // task's scan says so; a save goes through untouched. The tab, which only shows, keeps reading
  // `settingsReady`.
  function writeSettings() {
    return settingsReady().then(function (s) { if (_settingsError) throw _settingsError; return s; });
  }

  // Everything the tab shows, as one promise: the rows in the order they go on screen,
  // and the sentence explaining what they were matched on. The three empty answers are
  // values rather than failures - a scene with no stash-id is the ordinary case here,
  // not an error - and only the fourth, a query the server refused, is loud.
  // `loose`, the scene tab's own lookups alone: where the stash-ids and the field name no
  // other scene, the title convention is asked (`byTitle` on the answer); `widen` asks the
  // shared-performer one instead (`byPerformers`), the tab's Widen button. Both are looser than
  // the evidence, so their answers are said to be, and nothing writes from them.
  function findVariants(scene, loose) {
    var ids = ((scene && scene.stash_ids) || []).map(function (s) { return s.stash_id; })
      .filter(function (v) { return !!v; });
    return Promise.all([settingsReady(), tagTree()]).then(function (both) {
      var s = both[0], m = matchers(both[1], s);
      var field = fieldName(s);
      // The rows from what the lookups returned, the viewed scene among them as its own delta's
      // other side; `why` the summary's sentence where others were found, `none` where not.
      function answer(scenes, why, none, extra) {
        var others = scenes.filter(function (o) { return String(o.id) !== String(scene.id); });
        // The viewed scene as the query returned it - the same fields, selected the same
        // way, which is what the delta compares against. A server that does not agree this
        // scene carries the stash-id leaves it null, and every row then reports no
        // difference rather than reporting a wrong one.
        var self = scenes.filter(function (o) { return String(o.id) === String(scene.id); })[0];
        var nm = naming(s);
        return Object.assign({
          rows: ordered(others, self, m, self ? expectedMap([self].concat(others), m, nm) : null,
            nm.baseField),
          // The viewed scene as the query returned it - the delta's other side, and
          // what the synchronize task pushes from: the same fields, selected the same
          // way, for both readers.
          self: self,
          conflict: conflictNote(m),
          why: others.length ? why : none,
          // What the pane's drift-score is priced and filtered by: the review
          // task's own weights and its own tag exclusions, read here so the number
          // on the tab is the number the listing would give this set.
          skip: skipTagIds(both[1], s, m),
          matchers: m, naming: nm,
          weights: weightsFrom(s),
          remembered: anyRemembered(s),
          excludeOrganized: !!s.d7ExcludeOrganized,
          coverCheck: !!s.c4CheckCoverMismatch,
          // What Migrate & Flag Variants plans from (`setupJobs`): the field, and the flag tag - null while the tag list is unread.
          field: field, flag: both[1].unread ? null : flagTagIn(both[1], flagTagName(s)),
        }, extra || {});
      }
      function unique(data) {
        var scenes = [], seen = {};
        [].concat(data).forEach(function (d) {
          ((((d || {}).findScenes) || {}).scenes || []).forEach(function (o) {
            if (hasOwn(seen, String(o.id))) return;
            seen[String(o.id)] = true;
            scenes.push(o);
          });
        });
        return scenes;
      }
      // Every scene carrying all of this one's performers - the user's last resort, and the
      // loosest: a performer's other works share them too.
      function byPerformers(evidence) {
        var perfs = ((scene && scene.performers) || []).map(function (p) { return String(p.id); });
        if (!perfs.length) {
          return Promise.resolve(answer([], '', 'This scene has no performers, so there are none to widen to.',
            { byPerformers: true, values: evidence }));
        }
        return gqlRequest(PERFORMER_MATCH_QUERY, { ids: perfs }).then(function (data) {
          var count = (((data || {}).findScenes) || {}).count || 0;
          var shown = Math.min(count, WIDEN_LIMIT);
          return answer(unique(data), 'Matched on sharing ' + (perfs.length === 1 ? 'its performer' :
            'all ' + perfs.length + ' of its performers') + ' - the loosest match there is: a performer\'s ' +
            'other works share them too, so check each one.' + (count > WIDEN_LIMIT ? ' The first ' + shown +
            ' of ' + count + ' scenes, by title.' : ''),
            'No other scene carries ' + (perfs.length === 1 ? 'its performer.' : 'all ' + perfs.length + ' of its performers.'),
            { byPerformers: true, values: evidence });
        });
      }
      // From a partial's title, its base: this plugin's own postfix taken off, so "Song - Promo
      // 2" asks for "Song". Every scene whose title is that base, or that base with the postfix,
      // is the same work by the user's own naming.
      function byTitle(evidence, none) {
        var nm = naming(s), alpha = indexAlphabet(nm.first);
        var title = trim(scene && scene.title), base = trim(stripPostfix(title, nm.postfix, alpha));
        if (base.replace(/\s/g, '').length < 3) return Promise.resolve(answer([], '', none, { values: evidence }));
        // Any case: "Mouth And Ass" and its promos' "Mouth and Ass" are one work by the naming.
        var low = base.toLowerCase();
        var pattern = '(?i)^\\s*' + looseRe(base) + (trim(nm.postfix) ? '(' + looseRe(bareTitle('', nm.postfix)) + '.*)?' : '') + '\\s*$';
        return gqlRequest(TITLE_MATCH_QUERY, { title: pattern }).then(function (data) {
          var same = unique(data).filter(function (o) {
            var t = trim(o.title);
            return t.toLowerCase() === low || trim(stripPostfix(t, nm.postfix, alpha)).toLowerCase() === low;
          });
          return answer(same, 'Matched on the title "' + base + '"' + (nm.postfix ? ', and that title with "' +
            trim(nm.postfix) + '" after it' : '') + ' - no stash-id names this set, so check each one.', none,
            { byTitle: true, values: evidence });
        }, function (err) {
          console.warn('[svr] the title lookup failed for scene ' + scene.id + ': ' + err.message);
          return answer([], '', none, { values: evidence });
        });
      }
      return ownFieldValues(scene, field, ids).then(function (own) {
        // The scene's own stash-ids expressed the way the field stores them, plus
        // whatever the field already holds. A migrated partial has only the second; a
        // full-duration scene that has been through the task has both, and they agree.
        var values = variantValues(scene && scene.stash_ids).concat(own)
          .filter(function (v, i, all) { return all.indexOf(v) === i; });
        if (loose === 'widen') return byPerformers(values);
        if (!ids.length && !values.length) {
          var noEvidence = 'This scene carries no stash-id and no "' + field + '" custom field, ' +
            'and no other scene\'s title names it as its own.';
          return loose ? byTitle(values, noEvidence)
            : { rows: [], conflict: conflictNote(m),
              why: 'This scene carries no stash-id and no "' + field + '" custom field, ' +
                'which are the only evidence this plugin uses so far.' };
        }
        var halfFailed = false;
        var lookup = ids.concat(own.map(lineStashId)).filter(function (v, i, all) {
          return !!v && all.indexOf(v) === i;
        });
        return Promise.all([
          lookup.length ? gqlRequest(VARIANTS_QUERY, { ids: lookup }) : Promise.resolve(null),
          values.length ? gqlRequest(BY_FIELD_QUERY, { field: field, values: [fieldRegex(values)] })
            .then(null, function (err) {
              halfFailed = true;
              // Half an answer beats none: the stash-id half is still valid, and a
              // criterion this server spells differently is worth one line rather than
              // an empty tab.
              console.warn('[svr] the "' + field + '" custom-field lookup failed for scene ' +
                scene.id + ', so only stash-id matches are listed: ' + err.message);
              return null;
            }) : Promise.resolve(null),
        ]).then(function (answers) {
          var scenes = unique(answers);
          var found = answer(scenes, 'Matched on ' + matchedOn(ids, own) + '.',
            'No other scene shares this one\'s ' + matchedOn(ids, own) + '.', {
              // The custom-field half did not answer: fine for the tab, which says so, but no
              // ground for deciding a scene has no variants left.
              partial: halfFailed,
              // The merged evidence, for the pane's stash-box links: the same lines the
              // lookup was matched on, so a link can never name an entry the tab did not ask.
              values: values,
            });
          logToConsole('scene ' + scene.id + ': ' + plural(found.rows.length, 'variant') +
            ' from ' + matchedOn(ids, own));
          // Evidence naming no other scene: the title may still, for the tab.
          // A title naming none either: the answer by the evidence, which holds the scene itself (`setupJobs` plans from it).
          return loose && !found.rows.length && !halfFailed ? byTitle(values, found.why).then(function (t) { return t.rows.length ? t : found; }) : found;
        });
      });
    }).then(null, function (err) {
      // Loud rather than silent: a pane that stays empty because a filter field is
      // named differently on this Stash looks exactly like a scene with no variants,
      // and only one of those is worth reporting.
      console.warn('[svr] variant lookup failed for scene ' + scene.id + ': ' + err.message);
      return { rows: [], failed: true, why: 'The variant query failed: ' + err.message };
    });
  }
  // ── Classifying a variant ─────────────────────────────────────────────────
  //
  // The dimension is read off a tag, which is the whole of what makes it cheap: the
  // hard half of the problem is "which scenes are the same work", and it is already
  // answered by the time this runs.
  //
  // A scene carrying *both* tags is a real error rather than a tie - the two values are
  // mutually exclusive by definition - so it is shown as one instead of being resolved
  // by whichever test ran first.
  // **The label is the dimension's value, never the tag that carried it.** These shipped
  // echoing the configured tag name back, which is noise twice over: every row in a value
  // shows the same string, and the user picked it, so it says nothing they do not know. It
  // is also whatever they typed - a taxonomy of Unicode-marked namespaces renders as
  // `✨🎥Promo⚠∙` in a column meant to be scanned. The tag is *how* the value was read; the
  // value is what the tab is about. The tag name goes on the row's hover text, where a
  // reader who does want to confirm the match can find it and nobody else has to look at it.
  var ROLES = {
    fl: { label: 'Full-duration' },
    pl: { label: 'Partial-duration' },
    bad: { label: '⚠ both' },
  };

  // The tag named on the hover text is the one the scene actually carries, which is the
  // whole of what alias and descendant matching cost here: a row matched through a child
  // tag or an alias has to say which, or the hover text is answering "did it match the
  // right tag" with the string the reader typed into the settings.
  function classify(scene, m) {
    var full = null, partial = null;
    (scene.tags || []).forEach(function (t) {
      if (!full && m.fl[t.id]) full = t;
      if (!partial && m.pl[t.id]) partial = t;
    });
    if (full && partial) {
      return { role: 'bad', label: ROLES.bad.label, tags: full.name + ' and ' + partial.name };
    }
    if (full) return { role: 'fl', label: ROLES.fl.label, tags: full.name };
    if (partial) return { role: 'pl', label: ROLES.pl.label, tags: partial.name };
    return { role: 'none', label: '', tags: '' };
  }

  // ── The delta against the scene being viewed ──────────────────────────────
  //
  // What the hover text on a row answers: *how is this one different from the scene I am
  // looking at*. Two halves, and they are deliberately not symmetrical in what they show:
  //
  //   the tags, **by name** - a tag is a short string and the names are the answer;
  //   the attributes, **by name only** - which fields disagree, never how. A title and a
  //     details block are paragraphs, and a tooltip that quoted both sides would be a
  //     diff view nobody asked for. Knowing *that* the dates differ is what sends the
  //     reader to the two pages; which of them is right is a question for those pages.
  //
  // The scene being compared against comes out of the same `findScenes` answer rather than
  // off `props.scene`: the query returns every scene sharing the stash-id, this one
  // included, so both sides of every comparison are the same fields selected by the same
  // query. Reading one side off the props fragment instead would compare Stash's
  // `SceneDataFragment` - whose shape is Stash's to change - against ours, and any field
  // that fragment happens not to carry would read as a difference on every row.
  var ATTRS = [
    { key: 'title', label: 'Title' },
    { key: 'date', label: 'Date' },
    { key: 'production_date', label: 'Production date' },   // read only where this Stash has one (`PROD_SLOT`): empty everywhere else, so no difference
    { key: 'studio', label: 'Studio', of: function (v) { return v ? v.name : ''; } },
    { key: 'performers', label: 'Performers', of: joinNames },
    { key: 'groups', label: 'Groups', of: joinNames },
    { key: 'rating100', label: 'Rating' },
    { key: 'code', label: 'Studio code' },
    { key: 'director', label: 'Director' },
    { key: 'details', label: 'Details' },
    { key: 'urls', label: 'URLs', of: joinNames },
    { key: 'organized', label: 'Organized' },
    { key: 'custom_fields', label: 'Alternate titles', of: function (cf) { return altTitlesOf((cf || {})[ALT_FIELD]).join('\n'); } },
  ];

  // One comparable string for a list of names, whatever the list holds: performers and
  // studios carry a `name`, a scene's groups wrap theirs a level in, and urls are bare
  // strings. **Sorted**, because two scenes holding the same three performers in a
  // different order are not two scenes that disagree about their performers.
  function joinNames(list) {
    return (list || []).map(function (x) {
      if (x && x.name) return String(x.name);
      if (x && x.group && x.group.name) return String(x.group.name);
      return String(x == null ? '' : x);
    }).sort().join(' · ');
  }

  function attrValue(scene, a) {
    var v = scene ? scene[a.key] : null;
    if (a.of) return a.of(v);
    return String(v == null ? '' : v);
  }

  function tagNames(tags) {
    return (tags || []).map(function (t) { return t.name || ('tag ' + t.id); }).sort();
  }

  // Tags are compared by **id** and reported by name - the same split the classification
  // makes, and for the same reason: an id is what identifies a tag and a name is what a
  // reader can act on.
  function tagDelta(self, other) {
    var have = {}, theirs = {};
    (self.tags || []).forEach(function (t) { have[t.id] = true; });
    (other.tags || []).forEach(function (t) { theirs[t.id] = true; });
    return {
      extra: tagNames((other.tags || []).filter(function (t) { return !have[t.id]; })),
      missing: tagNames((self.tags || []).filter(function (t) { return !theirs[t.id]; })),
    };
  }

  // The hover content itself, as sections rather than one string: each has a header the
  // box renders bold and highlighted, because three runs of comma-separated names in one gray
  // paragraph were the reported readability problem. "Same tags and attributes as this
  // scene." rather than an empty box: a row with nothing to report is an answer - the two
  // are duplicates of each other in everything this plugin can see - and a box that
  // failed to open would read as one that had never been built.
  // Sections for the hover box, counts for the row's badges - one computation, so the
  // badge and the box it opens can never disagree about a number. Null where there is
  // nothing to compare against, which is a different fact from "no differences".
  // `expected`, the set's titles under the naming rule where it has any: a title is then
  // a difference only where a side that has an expected title is not wearing it - a
  // partial named after its set does not differ from the scene it is named after, and
  // the review's title count says the same. A side carrying the base-title field
  // (`baseField`) is left out the way the review leaves it out. A title that differs
  // but is not counted - pinned, following the rule, or on a scene the rule skips -
  // is listed as "Title (ignored)" rather than dropped, "(ignored)" in gray, so the box still says it differs.
  function deltaOf(self, other, expected, baseField) {
    if (!self || String(self.id) === String(other.id)) return null;
    var d = tagDelta(self, other), out = [];
    var pinned = function (sc) {
      var v = baseField && sc.custom_fields && sc.custom_fields[baseField];
      return typeof v === 'string' && !!trim(v);
    };
    var titleDiffers = function () {
      if (!expected) return !pinned(self) && !pinned(other) &&
        attrValue(self, ATTRS[0]) !== attrValue(other, ATTRS[0]);
      return [self, other].some(function (sc) {
        return !pinned(sc) && hasOwn(expected, String(sc.id)) &&
          (sc.title || '') !== expected[String(sc.id)];
      });
    };
    var titleIgnored = false;
    if (d.extra.length) {
      out.push({ head: 'Extra ' + plural(d.extra.length, 'tag') + ':',
        body: d.extra.join(', '), kind: 'extra' });
    }
    if (d.missing.length) {
      out.push({ head: 'Missing ' + plural(d.missing.length, 'tag') + ':',
        body: d.missing.join(', '), kind: 'missing' });
    }
    var differ = ATTRS.filter(function (a) {
      if (a.key !== 'title') return attrValue(self, a) !== attrValue(other, a);
      if (titleDiffers()) return true;
      titleIgnored = attrValue(self, a) !== attrValue(other, a);
      return false;
    }).map(function (a) { return a.label; });
    if (differ.length || titleIgnored) {
      out.push({ head: 'Differing attributes:', body: differ.join(', '), kind: 'attrs',
        ignored: titleIgnored ? ATTRS[0].label : '' });
    }
    if (!out.length) out.push({ head: '', body: 'Same tags and attributes as this scene.' });
    return { sections: out, extra: d.extra.length, missing: d.missing.length,
      attrs: differ.length };
  }

  function bestFile(scene) {
    var files = scene.files || [];
    var best = null;
    for (var i = 0; i < files.length; i++) {
      if (!best || (files[i].duration || 0) > (best.duration || 0)) best = files[i];
    }
    return best;
  }

  function hhmmss(seconds) {
    var n = Math.round(Number(seconds) || 0);
    if (!n) return '';
    var h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), sec = n % 60;
    var pad = function (v) { return (v < 10 ? '0' : '') + v; };
    return (h ? h + ':' + pad(m) : String(m)) + ':' + pad(sec);
  }

  function metaOf(scene) {
    var f = bestFile(scene), parts = [];
    if (f && f.width && f.height) parts.push(f.width + 'x' + f.height);
    var d = hhmmss(f && f.duration);
    if (d) parts.push(d);
    return parts.join(' · ');
  }

  // Full-duration first, then longest. The order is the answer to "which of these did I
  // mean", and the ranking the plan sketches is only worth building once there is more
  // than one candidate at the top - which the user says is rare.
  var ROLE_RANK = { fl: 0, none: 1, bad: 1, pl: 2 };

  function ordered(variants, self, m, expected, baseField) {
    return variants.map(function (scene) {
      return { scene: scene, cls: classify(scene, m), delta: deltaOf(self, scene, expected, baseField) };
    }).sort(function (a, b) {
      var ra = ROLE_RANK[a.cls.role], rb = ROLE_RANK[b.cls.role];
      if (ra !== rb) return ra - rb;
      return ((bestFile(b.scene) || {}).duration || 0) - ((bestFile(a.scene) || {}).duration || 0);
    });
  }
  // ── The migration task ────────────────────────────────────────────────────
  //
  // A stash-id belongs to the *work*, and a stash-box holds one entry for the whole
  // scene - so a partial-duration cut wearing the same stash-id is claiming to be the
  // thing it was cut out of, and every part of Stash that treats a stash-id as an
  // assertion about the file believes it. The task moves that claim into this plugin's
  // own custom field and takes the stash-id off the cut.
  //
  // Full-duration scenes are written too, and keep their stash-ids. That is not symmetry
  // for its own sake: with the field on both sides the variant lookup is one query over
  // one criterion, where a library half-migrated needs the union of two. Their stash-id
  // is untouched, because on the full-duration scene it is true.
  var TASK_NAME = 'Migrate Variant Stash-IDs...';
  var FLAG_TASK_NAME = 'Flag Variants...';

  // The scan reads only what a plan needs - the tags to classify by, the stash-ids to
  // move, and the field as it stands so an entry already in place is not written again.
  var MIGRATE_QUERY =
    'query SVRMigrateScan($f: FindFilterType, $tags: [ID!]) { findScenes(' +
    'scene_filter: { tags: { value: $tags, modifier: INCLUDES, depth: 0 } }, filter: $f) ' +
    '{ count scenes { id title files { basename } tags { id } custom_fields ' +
    'stash_ids { endpoint stash_id updated_at } } } }';

  // Depth 0 with the descendants already expanded, rather than `depth: -1` over the two
  // configured roots: `matchers` has resolved the names through aliases and the whole
  // hierarchy by the time this runs, and reusing that answer keeps the task classifying
  // scenes by exactly the rule the tab classifies rows by. One filter semantics fewer to
  // be right about, and the two can never disagree.
  function tagIdsFor(m) {
    var out = [], id;
    for (id in m.fl) if (hasOwn(m.fl, id)) out.push(String(id));
    for (id in m.pl) if (hasOwn(m.pl, id) && !m.fl[id]) out.push(String(id));
    return out;
  }

  // What one scene needs doing to it, or null. Three shapes of "nothing to do" and they
  // are deliberately not one: a scene with no stash-id has nothing to move, a scene
  // whose field already says the right thing has nothing to write, and a scene that is
  // neither full nor partial is not this task's business at all.
  function planScene(scene, m, field) {
    var cls = classify(scene, m);
    if (cls.role !== 'fl' && cls.role !== 'pl') return null;
    var values = variantValues(scene.stash_ids);
    if (!values.length) return null;
    var had = customField(scene, field);
    // Merged, never replaced (the user, 2026-11-03; review 2026-11-02 #33): every line the field holds stays - one typed
    // by hand, or one for a stash-id since taken off, which `warnDrift` names - and the scene's own lines go after it.
    var kept = splitTerms(had, '\n'), adds = values.filter(function (v) { return kept.indexOf(v) === -1; });
    var clear = cls.role === 'pl';
    if (!adds.length && !clear) return null;
    return {
      id: String(scene.id),
      title: nameOr(scene),
      role: cls.role,
      field: field,
      value: kept.concat(adds).join('\n'),
      kept: kept,
      adds: adds,
      had: had == null ? null : String(had),
      clear: clear,
      stashIds: (scene.stash_ids || []).map(stashIdIn),
    };
  }

  // A stash-id as it goes back to Stash: with the time it was linked, where it was read, as Stash's own Tagger sends one -
  // one sent without is stamped now (`pkg/models/stash_ids.go:59-72`; the user, 2026-11-03).
  function stashIdIn(e) {
    var o = { endpoint: e.endpoint, stash_id: e.stash_id };
    if (e.updated_at) o.updated_at = e.updated_at;
    return o;
  }

  function writeInput(job) {
    var input = { id: job.id };
    // `partial` is what leaves every other custom field the scene carries alone, which is the whole reason it exists; the
    // field is not written where it already holds every line. `stash_ids: []` on the partial only.
    if (job.adds.length) {
      input.custom_fields = { partial: {} };
      input.custom_fields.partial[job.field] = job.value;
    }
    if (job.clear) input.stash_ids = [];
    return input;
  }

  // The exact inverse, built at plan time from what the scene held: the field back to the
  // string it had - or removed, where it had none - and the stash-ids back on the ones
  // they were taken off. `remove` rather than an empty string, because a field set to ""
  // is a field the scene carries, and it did not carry one.
  function undoInput(job) {
    var input = { id: job.id };
    // `laterAdds`: a newer Apply N Changes on the same field, folded into this oldest one by the Undo, added lines (review 2026-11-03).
    var adds = job.adds.length || job.laterAdds;
    if (adds && job.had == null) {
      input.custom_fields = { remove: [job.field] };
    } else if (adds) {
      input.custom_fields = { partial: {} };
      input.custom_fields.partial[job.field] = job.had;
    }
    if (job.clear) input.stash_ids = job.stashIds;
    return input;
  }

  // **Locked custom fields** - Custom Fields Bulk Editor's list, asked through Core's `fieldLocks()`. A lock stops edits by hand:
  // this plugin writes its own field all the same - lines added, taken out, the field off a scene (the user, 2026-11-22: "any GTTx
  // plugin should be allowed to change them"). The list is read only so an Undo can say it went through one.

  // An undo goes through a lock, as Undo History's does: a lock stops edits by hand, and an undo takes back only what
  // its own write added (the user, 2026-11-09). Said once an Undo, per field, as INFO (the user, 2026-11-10: a WARN a scene
  // read as a refusal): `lockedUndo` notes the scene, `lockedUndoSaid` says how many.
  function lockedUndo(run, job, field) {
    if (!(run.locks && run.locks.isLocked(field))) return;
    var m = run.lockedUndone = run.lockedUndone || {};
    (m[field] = m[field] || {})[String(job.id)] = true;
  }
  function lockedUndoSaid(run) {
    var m = run.lockedUndone || {};
    run.lockedUndone = null;
    Object.keys(m).forEach(function (f) {
      run.msg('INFO', '"' + f + '" is locked: put back all the same on ' + plural(Object.keys(m[f]).length, 'scene') + ', as a lock stops edits by hand.');
    });
  }

  // The lock list read fresh at a press, so a lock added since the scan still holds.
  function refreshLocks(run) {
    return fieldLocks().then(function (l) { run.locks = l; });
  }

  var SCENE_UPDATE =
    'mutation SVR_Write($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }';

  // ── The dialog ────────────────────────────────────────────────────────────
  //
  // The shared chrome every plugin here puts up, and the first one in this plugin: a
  // head with the backup sentence and a legend, a monospace log, and a footer whose
  // write button leads. Nothing is written until Apply N Changes, which is the standing rule -
  // the scan is a read, and what it found is on screen before anything moves.
  var _active = null;

  // `scope` is what the synchronize button adds: the scene whose values are pushed.
  // On the run rather than in the call that started it, so anything re-entering
  // `begin()` stays scoped - the same reasoning the siblings' scoped dialogs record.
  function startRun(task, scope, extra) {
    // An automatic run never steals an open dialog; a pressed button focuses it.
    if (_active) { if (!extra || !extra.auto) _active.focus(); return; }
    _active = new Run(task, extra);
    _active.scope = scope || null;
    if (_paneLock) _paneLock(true);
    _active.begin();
  }

  // One dialog, five tasks. The chrome, the log, the counters, the write batching and the
  // undo bookkeeping are the same machinery; what differs per task - the title, the
  // legend, the scan, the input builders, the verbs - lives on a task object rather than
  // in a second three-hundred-line copy of this one.
  function Run(task, extra) {
    this.task = task;
    // `auto` (opened by a save rather than a press) and `only` (the attribute set the
    // save changed) ride on the run itself, the way `scope` does, because Rescan
    // re-enters `begin()` and a rescan of a scoped run has to stay scoped.
    if (extra) { for (var xk in extra) if (hasOwn(extra, xk)) this[xk] = extra[xk]; }
    this.logText = [];      // every line as plain text, for Copy Log and for the count
    this.jobs = [];         // what the scan found to do
    this.candidates = [];   // { job, box }: flagged scenes with no evidence, user-decided
    this.changes = [];      // what Apply N Changes wrote, newest last, for Undo
    this.scanned = 0;
    this.total = 0;
    this.sets = [];          // the review task's variant sets, scored
    this.srcRadios = [];     // every source radio on screen, for exclusivity
    this.weightInputs = {};
    this.source = null;      // the scene a set will be synchronized from
    this.sourceSet = null;
    this.plannedFrom = null; // the id of the source whose set is already listed below
    this.openKey = null;     // the key of the one set shown open
    this.picked = {};        // set key -> the scene id last picked in it, while the dialog is open
    this.written = 0;
    this.failed = 0;
    this.state = 'scanning';
    this.stopped = false;
    this.scanFailed = false;
    this.build();
  }

  Run.prototype.build = function () {
    injectStyle();
    var self = this;

    // An automatic run stays invisible until its plan holds something to offer: a
    // dialog that flashed open and shut on every unremarkable save would be worse
    // than no feature. Not a `.svr-backdrop` until `reveal` makes it one: Escape answers
    // only the topmost of those, and one nobody can see must not take the key from a
    // dialog that is on screen.
    this.backdrop = el('div', this.auto ? 'svr-hidden' : 'svr-backdrop');
    // Tall, as its siblings' run dialogs are: the log takes the height the listing leaves,
    // rather than the dialog shrinking to what has been written so far.
    this.modal = el('div', 'svr-modal svr-tall');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'svr-head');
    // A plain block, so a title too long for one line wraps rather than being clipped.
    var foldTitle = head.appendChild(el('div', 'svr-title', PLUGIN_SHORT_NAME + ' - ' + this.task.title));
    this.staleEl = el('div', 'svr-stale svr-hidden', '');
    head.appendChild(this.staleEl);
    head.appendChild(el('div', 'svr-warn',
      'Backing up your database before proceeding is strongly recommended. Undo only reverses what this ' +
      'dialog wrote, while it stays open, and cannot account for changes made elsewhere in the ' +
      'meantime.'));
    this.noteEl = el('div', 'svr-note svr-hidden', '');
    head.appendChild(this.noteEl);
    var foldPart1 = head.appendChild(el('div', 'svr-legend', this.task.legend));
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(foldTitle, [foldPart1], 'svr ' + this.task.title);
    this.modal.appendChild(head);

    this.progressEl = el('div', 'svr-progress', 'Starting…');
    this.modal.appendChild(this.progressEl);

    // One "All <attribute>" box per attribute the listing holds, filled by a task
    // that lists per-attribute lines (`buildAllBar`); hidden for the tasks that do
    // not.
    this.allBar = el('div', 'svr-allbar svr-hidden');
    this.modal.appendChild(this.allBar);

    // The review task's own two blocks: the weights strip, and the set listing above
    // the log rather than in it, because it is re-rendered and a log is append-only.
    this.weightBar = el('div', 'svr-allbar svr-hidden');
    this.modal.appendChild(this.weightBar);
    // Hidden until a task fills it, like the weights strip beside it. It carries a
    // height of its own so it can be dragged, which is exactly what made an empty one
    // visible: every dialog but the review task's had 22vh of nothing above its log.
    this.setsEl = el('div', 'svr-sets svr-hidden');
    this.modal.appendChild(this.setsEl);
    // The full-width drag bar under the listing. The divider was `resize:vertical` -
    // one declaration, no listeners - and live use found its corner grip tedious to
    // keep re-finding as the log grows. A bar the pointer can take anywhere along the
    // row is the fix; the CSS min/max-height still clamp whatever the drag sets, so
    // the arithmetic the declaration was chosen to avoid is still avoided.
    this.splitEl = el('div', 'svr-splitbar svr-hidden');
    this.splitEl.title = 'Drag to resize the set listing';
    (function (run) {
      run.splitEl.addEventListener('mousedown', function (e) {
        // The height is clamped here, to the listing's own min/max-height and to what
        // the log can give up above its minimum, so the bar stays under the pointer:
        // a height the CSS clamps or the flexbox shrinks leaves the pointer running
        // ahead of the bar, and a dead stretch to drag back through.
        var startY = e.clientY || 0;
        var rect = function (n) { return n.getBoundingClientRect ? n.getBoundingClientRect().height : 0; };
        var css = function (n, key) {
          var v = window.getComputedStyle ? parseFloat(window.getComputedStyle(n)[key]) : NaN;
          return isNaN(v) ? null : v;
        };
        var startH = rect(run.setsEl);
        var lo = css(run.setsEl, 'minHeight') || 0;
        var hi = css(run.setsEl, 'maxHeight');
        var logMin = css(run.logEl, 'minHeight');
        if (hi === null) hi = Infinity;
        if (logMin !== null) hi = Math.min(hi, startH + Math.max(0, rect(run.logEl) - logMin));
        function move(ev) {
          var h = startH + ((ev.clientY || 0) - startY);
          run.setsEl.style.height = Math.max(lo, Math.min(Math.max(hi, lo), h)) + 'px';
        }
        function up() {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
        }
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
        if (e.preventDefault) e.preventDefault();   // a drag must not select the log's text
      });
    })(this);
    this.modal.appendChild(this.splitEl);

    // Show: one box per kind of line a task lists (`task.kinds`), with its count - unticked, its lines are hidden
    // and left out of Apply N Changes (the user, 2026-10-18).
    this.kindsEl = this.modal.appendChild(el('div', 'svr-kinds svr-hidden'));
    this.kindOff = {};
    this.kindCount = {};
    this.kindLabels = {};
    this.logEl = el('div', 'svr-log');
    this.modal.appendChild(this.logEl);

    var foot = el('div', 'svr-foot');
    // Two buttons, as every sibling's footer has: one that writes and one that takes
    // it back. They were one button on the reasoning that the two never overlap -
    // after a write, the listing describes a library this dialog has already changed.
    // **Rescan is what makes that false**: it reads the library again and produces a
    // fresh plan while what the last pass wrote is still undoable, and a single button
    // can only offer one of them. Live, that was an Apply N Changes nobody could find.
    this.goBtn = button('Apply', 'svr-go', PLUGIN_BTN_VARIANT);
    this.goBtn.disabled = true;
    this.undoBtn = button('Undo', 'svr-undo svr-hidden', PLUGIN_BTN_VARIANT);
    // Offered while a write runs and never during the scan, which is the split the
    // siblings make too. A scan is a read: Close abandons it outright, so a second
    // control that ends it slowly - after the page in flight, which is hundreds of
    // scenes - would be the worse of the two exits and the one nearer the pointer.
    this.stopBtn = button('Stop', 'svr-stop svr-hidden');
    // The two candidate actions, hidden until a scan lists a [GROUP?] line. Both write,
    // so both are orange; no "..." because the listing they act on is already on screen.
    this.groupBtn = button('Create Variant Group', 'svr-group svr-hidden', PLUGIN_BTN_VARIANT);
    this.untagBtn = button('Remove Tag', 'svr-untag svr-hidden', PLUGIN_BTN_VARIANT);
    // Orange and dotted: it lists a plan rather than writing one, and the listing is
    // what Apply N Changes then acts on.
    this.syncSetBtn = button('Synchronize Set from Selected...', 'svr-syncset svr-hidden', PLUGIN_BTN_VARIANT);
    this.closeBtn = button('Close', 'svr-close');
    // Reads nothing and writes nothing: it opens the set below the open one.
    this.nextSetBtn = button('Next Set', 'svr-nextset svr-hidden', 'btn-primary');
    this.copyBtn = button('Copy Log', 'svr-copy');
    // Gray: it reads the library again and writes nothing. Hidden while anything is
    // in flight, like Stop's mirror image - a second scan started over a running one
    // would have two passes writing into one listing.
    this.rescanBtn = button('Rescan', 'svr-rescan svr-hidden');
    this.rescanBtn.title = '# Scan the library again and replace the plan with whatever ' +
      'is left to do\nThe log starts afresh; what **Undo** can still reverse is kept.';
    this.copyBtn.title = '# Copy the counters, the messages and every line of the listing as ' +
      'plain text';
    this.saveLogBtn = button('Save Log', 'svr-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    // Other writes (Core's `pressTwice`): where those ask, each asks first.
    this.goBtn.addEventListener('click', function () { if (C.pressTwice(self, self.goBtn, 'write', 'apply')) self.go(); });
    this.undoBtn.addEventListener('click', function () { if (C.pressTwice(self, self.undoBtn, 'write', 'undo')) self.undo(); });
    this.stopBtn.addEventListener('click', function () { self.stop(); });
    this.groupBtn.addEventListener('click', function () { if (C.pressTwice(self, self.groupBtn, 'write', 'create it')) self.actCandidates(true); });
    this.untagBtn.addEventListener('click', function () { if (C.pressTwice(self, self.untagBtn, 'write', 'remove it')) self.actCandidates(false); });
    this.syncSetBtn.addEventListener('click', function () { self.planSet(); });
    this.nextSetBtn.addEventListener('click', function () { self.nextSet(); });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('scene-variants', self.logLines()); });
    this.rescanBtn.addEventListener('click', function () { self.rescan(); });
    // The task a caller offers once this run wrote (`follow`, `apiJoin`): on a button of its own, blue as it only opens a plan.
    // Never on Close, which closes and nothing else (the user, 2026-12-08: "[Close] does not close dialog but actually Rescans" -
    // it had opened the next task's dialog, which scans).
    this.followBtn = button(this.follow ? this.follow.label : '', 'svr-follow svr-hidden', 'btn-primary');
    this.followBtn.title = this.follow ? this.follow.tip : '';
    this.followBtn.addEventListener('click', function () { var f = self.follow; if (!f || self.followBtn.disabled) return; self.close(); f.open(); });
    // A task may caption Apply N Changes with what it writes; the candidate pair is captioned
    // as what it acts on and walled off from the rest of the row, both shown with it.
    if (this.task.goLabel) foot.appendChild(el('span', 'svr-foot-label', this.task.goLabel));
    this.candLabel = el('span', 'svr-foot-label svr-hidden', 'Selected [Group?]: ');
    this.candSep = el('span', 'svr-foot-sep svr-hidden', '-');
    // At the row's right end, shown with the candidate pair: the [GROUP?] boxes are the
    // only ones this listing has, and the two set them all at once. Gray: they write
    // nothing, and the pair reads the boxes only when pressed.
    this.selAllBtn = button('Select All', 'svr-selall svr-hidden');
    this.unselAllBtn = button('Unselect All', 'svr-unselall svr-hidden');
    this.selAllBtn.title = 'Tick every [GROUP?] line still open.';
    this.unselAllBtn.title = 'Untick every [GROUP?] line still open.';
    this.selAllBtn.addEventListener('click', function () { self.tickCandidates(true); });
    this.unselAllBtn.addEventListener('click', function () { self.tickCandidates(false); });
    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.syncSetBtn, this.goBtn, this.closeBtn, this.stopBtn, this.undoBtn, this.rescanBtn, this.copyBtn, this.saveLogBtn, this.followBtn,
      this.candSep, this.nextSetBtn, this.candLabel, this.groupBtn, this.untagBtn,
      this.unselAllBtn, this.selAllBtn]
      .forEach(function (b) { foot.appendChild(b); });
    // Only on the offer a save opened by itself; the button's run was asked for.
    if (this.auto && this.task === PROPAGATE_TASK) {
      this.dsa = dontShowAgain({ pluginId: PLUGIN_ID, key: 'c1PropagateOnSave', op: 'SVRDontShow',
        what: 'this dialog after you save a scene that has variants', setting: 'Offer to Propagate Edits to Variants',
        where: PLUGIN_NAME + ' \u2192 Scene Page Behavior \u2192 Offer to Propagate Edits to Variants',
        saved: function (patch) { dialogSaved(patch); } });
      foot.appendChild(this.dsa.el);
    }
    this.modal.appendChild(foot);

    wireEscape(this, 'svr');
    document.body.appendChild(this.backdrop);
  };

  Run.prototype.focus = function () {
    if (this.modal && this.modal.scrollIntoView) this.modal.scrollIntoView();
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*svr-hidden/g, '') + (visible ? '' : ' svr-hidden');
  };

  Run.prototype.note = function (text) {
    this.noteEl.textContent = text || '';
    this.show(this.noteEl, !!text);
  };

  Run.prototype.setState = function (state) {
    this.state = state;
    var busy = state !== 'listing';
    var writing = state === 'writing' || state === 'undoing';
    this.show(this.stopBtn, writing);
    this.show(this.rescanBtn, !busy);
    // Closing mid-scan is safe and instant: nothing has been written, so there is
    // nothing to leave half-done, and the paging stops on the next answer. Closing
    // mid-write is the one thing this dialog must not let happen - what it wrote is
    // only undoable while it is open - so there Stop is the only way out.
    this.closeBtn.disabled = writing;
    this.show(this.followBtn, !!this.follow && !!this.dirty && !busy);
    if (this.follow && this.dirty && !busy && !this.followSaid) { this.followSaid = true; this.msg('INFO', this.follow.say); }
    this.syncFooter();
    this.spin(busy);
  };

  // Apply N Changes until a write has landed, Undo afterwards, and the reason it is disabled said
  // out loud rather than left to be guessed at.
  // The jobs Apply N Changes will write: every job whose line carries no checkbox, and the
  // ticked live ones where it does. A disabled box is either mid-write or settled by an
  // earlier write, and neither is a selection.
  // The items of an additive line the user has left ticked - every item, where the
  // line has no picker.
  function pickedItems(job) {
    return (job.items || []).filter(function (it) { return !hasBox(it) || isTicked(it); });
  }

  // A line's box while it is drawn, and what it held once the line went past the drawn ones (`shedLine`): its tick
  // and its lock, as data. A job holding its box holds the whole line - a box holds its parent - so a library-wide
  // list held every line it ever drew: 450 MB at 100,000 scenes (the memory run, 2026-10-20).
  function hasBox(o) { return !!(o.box || o.boxed); }
  function isTicked(o) { return o.box ? o.box.checked : !!o.tick; }
  function isLocked(o) { return o.box ? o.box.disabled : !!o.lock; }
  function tickBox(o, v) { if (o.box) o.box.checked = v; else o.tick = v; }
  function lockBox(o, v) { if (o.box) o.box.disabled = v; else o.lock = v; }
  function shedBox(o) {
    if (!o.box) return;
    o.boxed = true;
    o.tick = o.box.checked;
    o.lock = o.box.disabled;
    o.box = null;
  }
  // The line gone from the dialog: the job keeps its state, no element of it.
  function shedLine(o) {
    shedBox(o);
    o.now = null;
    o.line = null;
    o.repaint = null;
  }

  Run.prototype.tickedJobs = function () {
    var out = [], self = this;
    this.jobs.forEach(function (j) {
      // A written job is settled whether or not its line has a box: a task without
      // boxes has nothing to lock, so the check is on `changes` itself.
      if (j.inChanges) return;
      if (j.show && self.kindOff[j.show]) return;
      if (hasBox(j) && (!isTicked(j) || isLocked(j))) return;
      // An additive line with every individual item unticked adds nothing, so it is
      // not a change however its master box stands.
      if (j.items && !pickedItems(j).length) return;
      out.push(j);
    });
    return out;
  };

  Run.prototype.syncFooter = function () {
    this.syncCandidates();
    this.syncSets();
    var busy = this.state !== 'listing', self = this;
    // Jobs with a checkbox lock while anything is in flight - the selection is read at
    // press time, so a live box mid-write would steer nothing - and stay settled once
    // written, until an Undo takes them back out of `changes`.
    // `whole` counts the open lines ticked with every item under them, which is what
    // Select All leaves behind.
    var open = 0, selected = 0, whole = 0, picks = false;
    this.jobs.forEach(function (j) {
      var lock = busy || !!j.inChanges;
      if (hasBox(j)) lockBox(j, lock);
      if (j.now) j.now.disabled = lock || !!self.stale;
      if (hasBox(j) && !lock) {
        open++;
        if (isTicked(j)) selected++;
        if (isTicked(j) && pickedItems(j).length === (j.items || []).length) whole++;
        // A picker line's items, drawn or shed: `shedLine` drops its `repaint`, its items stay to tick (review 2026-10-24).
        if (j.items && j.items.length) picks = true;
      }
      // The individual item boxes steer the write exactly like the line's own box, so
      // they lock with it. The expander stays live: opening a list changes only what
      // the screen shows.
      if (j.items) j.items.forEach(function (it) { if (hasBox(it)) lockBox(it, lock); });
    });
    // The same pair the [GROUP?] candidates get, over the ticked lines of a task that
    // asks for it; held back where pressing one would change nothing.
    if (this.task.selectAll && !this.candidates.length) {
      this.show(this.selAllBtn, open > 0);
      this.show(this.unselAllBtn, open > 0);
      this.selAllBtn.title = '# Tick every line still open' +
        (picks ? ', and every tag and performer under it' : '');
      this.unselAllBtn.title = '# Untick every line still open' +
        (picks ? ', and every tag and performer under it' : '');
      this.selAllBtn.disabled = busy || whole === open;
      this.unselAllBtn.disabled = busy || !selected;
    }
    // Undo stands beside Apply N Changes rather than replacing it: a rescan leaves a fresh
    // plan and a written pass in the same dialog, and both need a button.
    this.show(this.undoBtn, this.changes.length > 0);
    this.undoBtn.textContent = 'Undo' + C.pressDots('write');
    this.undoBtn.disabled = busy;
    this.undoBtn.title = this.task.undoTip;
    // `Apply N Changes`, the count what a press writes (the UI audit's B9, 2026-11-23); `Apply` while a press would write nothing.
    var ticked = this.tickedJobs().length;
    var caption = (ticked && !busy ? 'Apply ' + plural(ticked, 'Change') : 'Apply') + C.pressDots('write');
    if (this.goBtn.textContent !== caption) this.goBtn.textContent = caption;
    var why = busy ? 'Still working.'
      : this.stale ? 'Reload the page first: this tab is running an older script.'
        : !this.jobs.length ? this.task.nothing
          : !ticked ? (this.jobs.every(function (j) { return !!j.inChanges; })
            ? 'Everything listed is written.' : 'Nothing is ticked.')
            : '';
    this.goBtn.disabled = !!why;
    this.goBtn.title = why || ('Write ' + plural(ticked, this.task.planUnit || 'scene') + '.');
    // Green when nothing is left to write: every listed job written or none listed, no
    // candidate pair or set still offered. Undo does not take the green away - it is an
    // offer, not something waiting on the user. A failed scan and a stale script stay
    // gray: those say "something is wrong", not "nothing to do".
    var left = this.sets.length;
    this.jobs.forEach(function (j) { if (!j.inChanges) left++; });
    this.candidates.forEach(function (c) { if (!c.job.inChanges) left++; });
    // Gray beside a caller's next step (the user, 2026-12-09: "make the green [Close] button not green, but grey in that state"):
    // the blue button is what is left to do.
    paintButton(this.closeBtn, !busy && !this.stale && !this.scanFailed && !left && !(this.follow && this.dirty)
      ? 'btn-success' : 'btn-secondary');
    // One exit, two words (the UI audit's A3; the user, 2026-11-23: "Cancel"): Cancel while a press of the write button
    // would write, Close once there is nothing to decline.
    var exitWord = this.goBtn.disabled ? 'Close' : 'Cancel';
    if (this.closeBtn.textContent !== exitWord) this.closeBtn.textContent = exitWord;
    this.closeBtn.title = exitWord === 'Cancel' ? '# Close this dialog without writing\nWhat is listed stays as it is in the library.' : 'Close this dialog.';
    this.refreshAllBar();
  };

  // The listing is derived from `allSets`, every set whole as the scan found it: with
  // Exclude Organized on, an organized scene is left out of its set - listed, scored
  // and synchronized as if absent - and a set left with one scene is not a set. The
  // picked source survives where it is still listed.
  Run.prototype.deriveSets = function () {
    var self = this, m = this.matchers, hidden = 0;
    this.sets = [];
    (this.allSets || []).forEach(function (b) {
      var scenes = b.scenes.filter(function (sc) {
        if (self.excludeOrganized && sc.organized) { hidden++; return false; }
        return true;
      });
      if (scenes.length < 2) return;
      self.sets.push({ key: b.key, base: b, scenes: scenes,
        delta: setDelta(scenes, self.skip, self.coverBy,
          m ? expectedMap(scenes, m, self.naming) : null, self.naming && self.naming.baseField) });
    });
    this.setCount = this.sets.length;
    this.organizedHidden = hidden;
    var src = this.source, keep = null;
    if (src) {
      this.sets.forEach(function (set) {
        if (set.scenes.some(function (sc) { return String(sc.id) === String(src.id); })) keep = set;
      });
    }
    if (!keep) { this.source = null; this.plannedFrom = null; }
    this.sourceSet = keep;
  };

  // The weights strip: what a difference of each kind is worth, 0 to 100, and whether
  // to keep the numbers for next time. Above the listing rather than in the settings
  // page because they are read *while* looking at the scores they produce - a number
  // whose effect you cannot see is a number nobody tunes.
  Run.prototype.buildWeightBar = function () {
    var self = this;
    this.weightBar.className = 'svr-allbar';
    this.weightBar.textContent = '';
    this.weightBar.appendChild(el('span', 'svr-all-label', 'Drift-score weights:'));
    [['title', 'title'], ['cover', 'cover'], ['attr', 'other attribute'],
      ['tag', 'tag'], ['performer', 'performer'], ['group', 'group'], ['forms', 'alternate title in both forms']]
      .forEach(function (w) {
        var wrap = el('label', 'svr-weight');
        wrap.appendChild(el('span', null, w[1]));
        var input = el('input', 'svr-weight-box');
        input.type = 'number';
        input.min = '0';
        input.max = String(WEIGHT_MAX);
        input.value = String(self.weights[w[0]]);
        input.title = '# What one ' + w[1] + ' difference adds to a set\'s drift-score, ' +
          '`0` to `' + WEIGHT_MAX + '`';
        input.addEventListener('change', function () {
          self.weights[w[0]] = clampWeight(input.value);
          input.value = String(self.weights[w[0]]);
          self.renderSets(false);
          self.syncSaveWeights();
          self.msg('INFO', 'Re-sorted: a title difference is worth ' +
            self.weights.title + ', a cover ' + self.weights.cover + ', another attribute ' +
            self.weights.attr + ', a tag ' + self.weights.tag + ', a performer ' +
            self.weights.performer + ', a group ' + self.weights.group + ', an alternate title in both forms ' + self.weights.forms + '.');
        });
        self.weightInputs[w[0]] = input;
        wrap.appendChild(input);
        self.weightBar.appendChild(wrap);
      });
    // Not a weight: it decides which scenes are in the listing at all. Remembered with
    // the weights.
    var org = el('label', 'svr-weight svr-remember gttx-opt');
    var orgBox = el('input', 'svr-organized-box');
    orgBox.type = 'checkbox';
    orgBox.checked = !!this.excludeOrganized;
    orgBox.title = '# Leave organized scenes out of the listing\n' +
      '- out of every set\'s drift-score\n- out of the scenes you can pick\n' +
      '- out of what **Synchronize Set from Selected** pushes to\n' +
      'A set left with one scene is not listed.';
    orgBox.addEventListener('click', function () {
      self.excludeOrganized = !!orgBox.checked;
      self.deriveSets();
      self.renderSets(false);
      self.syncSaveWeights();
      self.msg('INFO', self.excludeOrganized
        ? 'Organized scenes left out: ' + plural(self.organizedHidden, 'scene') + ', ' +
          plural(self.sets.length, 'variant set') + ' still listed.'
        : 'Organized scenes included again: ' + plural(self.sets.length, 'variant set') +
          ' listed.');
      // A plan already listed stops pushing to what is now left out: its lines to an
      // organized scene are withdrawn, their boxes unticked and locked.
      if (self.excludeOrganized) self.dropOrganizedJobs();
      self.syncFooter();
    });
    this.organizedBox = orgBox;
    org.appendChild(orgBox);
    org.appendChild(el('span', null, 'Exclude Organized'));
    this.weightBar.appendChild(org);
    // A button, as De-Spicer's goals and rules have: the numbers apply to this dialog as they are typed, and a setting
    // is written only at a press (the UI audit's F20; the user, 2026-11-23: "Go ahead as Suggested"). It was a Remember
    // Choices box that, ticked, wrote the settings each time a box was left.
    this.saveWeightsBtn = button('Save as Defaults', 'svr-saveweights', PLUGIN_BTN_VARIANT);
    this.saveWeightsBtn.addEventListener('click', function () { if (!self.saveWeightsBtn.disabled) self.saveWeights(); });
    this.weightBar.appendChild(this.saveWeightsBtn);
    this.syncSaveWeights();
  };

  Run.prototype.dropOrganizedJobs = function () {
    var org = {};
    (this.allSets || []).forEach(function (b) {
      b.scenes.forEach(function (sc) { if (sc.organized) org[String(sc.id)] = true; });
    });
    var kept = this.jobs.filter(function (j) {
      if (!org[String(j.id)] || j.inChanges) return true;
      if (hasBox(j)) { tickBox(j, false); lockBox(j, true); }
      if (j.items) j.items.forEach(function (it) { if (hasBox(it)) { tickBox(it, false); lockBox(it, true); } });
      return false;
    });
    if (kept.length === this.jobs.length) return;
    this.msg('INFO', plural(this.jobs.length - kept.length, 'line') + ' to an organized scene withdrawn.');
    this.jobs = kept;
    this.buildAllBar();
  };

  // Written whole, per the rule `configurePlugin` forces (Core's `writePluginSettings`):
  // it replaces the plugin's stored map rather than merging into it, so a mutation naming
  // four keys would delete every other setting this plugin has. Read per write rather
  // than off the cache, since another tab may have changed something in the meantime.
  // Off while the strip holds what the settings hold, and while the dialog works: each says why.
  Run.prototype.syncSaveWeights = function () {
    var b = this.saveWeightsBtn, s = this.settings || {}, stored = weightsFrom(s), self = this;
    if (!b) return;
    var same = !!s.d7ExcludeOrganized === !!this.excludeOrganized &&
      Object.keys(WEIGHT_KEYS).every(function (k) { return stored[k] === self.weights[k]; });
    var busy = this.state !== 'listing';
    b.disabled = busy || same;
    b.title = busy ? '# Not while this dialog is working\nIt comes back when the listing is done.'
      : same ? '# These are the numbers this plugin\'s settings hold already\nChange one, or **Exclude Organized**, and this stores them.'
        : '# Store these seven numbers and **Exclude Organized** in this plugin\'s settings\nSo the next review opens with them, and the ' +
          'Variants tab prices its drift-score by them. Nothing in the library changes.';
  };

  Run.prototype.saveWeights = function () {
    var self = this, patch = {}, k;
    // The pane behind this dialog prices its drift-score by these, so closing after
    // a change re-reads it the way a write does.
    self.dirty = true;
    for (k in WEIGHT_KEYS) {
      if (!hasOwn(WEIGHT_KEYS, k)) continue;
      patch[WEIGHT_KEYS[k]] = self.weights[k];
    }
    patch.d7ExcludeOrganized = !!self.excludeOrganized;
    this.saveWeightsBtn.disabled = true;
    return writePluginSettings(PLUGIN_ID, patch, 'SVRSaveWeights').then(function () {
      [_settings, self.settings].forEach(function (s) { if (s) for (var key in patch) if (hasOwn(patch, key)) s[key] = patch[key]; });
      self.msg('INFO', 'Saved as defaults: ' + weightsText(self.weights) + '; Exclude Organized ' + (self.excludeOrganized ? 'on' : 'off') + '.');
      self.syncSaveWeights();
    }, function (err) {
      self.syncSaveWeights();
      self.msg('WARN', 'The weights could not be saved: ' +
        (err && err.message ? err.message : String(err)) + '. They still apply here.');
    });
  };

  // One line per set, worst first, each opening on its arrow to a radio per member.
  // Picking a member picks the set and the source in one control, because they are one
  // decision: the scene whose values are right.
  //
  // Rebuilt in place whenever a weight moves - it is a listing, not a log line, and a
  // re-sorted copy appended below the old one would be two answers to one question.
  // The log keeps a line saying the weights moved, so Copy Log still explains the
  // order on screen.
  //
  // Only the first `linesDrawn()` sets of that order are drawn, with a line counting the
  // rest, and the open set besides wherever it sorts - Next Set walks the whole order, so
  // it reaches every set: drawing all of a large library's froze the dialog and held
  // gigabytes. A set's hover table is built when it is hovered, not when it is drawn.
  Run.prototype.renderSets = function (first) {
    var self = this;
    var w = this.weights;
    // The radios of the last render are detached with their rows; only this render's
    // are worth clearing later.
    this.srcRadios = [];
    this.show(this.setsEl, true);
    this.show(this.splitEl, true);
    // The first time the listing shows, it and the log share the height half and half;
    // after that the bar stays where it was dragged, across rescans.
    if (!this.splitSized && this.setsEl.getBoundingClientRect) {
      var both = this.setsEl.getBoundingClientRect().height + this.logEl.getBoundingClientRect().height;
      if (both > 0) {
        this.splitSized = true;
        this.setsEl.style.height = Math.floor(both / 2) + 'px';
      }
    }
    this.sets.forEach(function (set) { set.score = scoreOf(set.delta, w); });
    var order = this.sets.slice().sort(function (a, b) {
      return b.score - a.score || String(a.key).localeCompare(String(b.key));
    });
    // One set open at a time. Opening one whose source is not the scene picked puts back
    // the scene last picked in it while this dialog has been open, or, the first time it
    // opens, picks its first scene.
    var opened = null;
    this.sets.forEach(function (set) { if (set.key === self.openKey) opened = set; });
    if (opened && this.sourceSet !== opened) {
      var was = this.picked[opened.key], back = null;
      opened.scenes.forEach(function (sc) { if (String(sc.id) === was) back = sc; });
      if (was === undefined && opened.scenes.length) {
        back = opened.scenes[0];
        this.picked[opened.key] = String(back.id);
      }
      this.source = back;
      this.sourceSet = back ? opened : null;
    }
    this.setsEl.textContent = '';
    this.setOrder = order;
    // A set left out of this render keeps no line of the last one to rescore.
    this.sets.forEach(function (set) { set.scoreEl = set.headEl = null; set.radios = {}; });
    var cap = linesDrawn();
    var drawn = order.slice(0, cap);
    if (opened && drawn.indexOf(opened) === -1) drawn.push(opened);
    if (first) {
      order.forEach(function (set) {
        self.logText.push('[SET]     ' + set.score + '  ' +
          set.scenes.map(function (sc) {
            return nameOr(sc) + ' [' + sc.id + ']';
          }).join(', ') + '  (' + deltaText(set.delta) + ')');
      });
    }
    drawn.forEach(function (set) {
      var head = el('div', 'svr-line svr-set');
      var isOpen = set === opened;
      var toggle = el('span', 'svr-expand gttx-twisty', isOpen ? '▾' : '▸');
      var openTip = 'Open to pick the scene whose values are right. The other sets close, and the ' +
        'list is sorted again by score. Not while the dialog is working.';
      foldable(toggle, isOpen, isOpen ? 'Close this set.' : openTip);
      set.toggleEl = toggle;
      var sub = el('div', 'svr-sub' + (isOpen ? '' : ' svr-hidden'));
      set.radios = {};
      toggle.addEventListener('click', function () {
        if (self.openKey === set.key) {
          self.openKey = null;
          self.show(sub, false);
          toggle.textContent = '▸';
          foldable(toggle, false, openTip);
          return;
        }
        // Opening a set moves the source a plan in hand is reading.
        if (self.state !== 'listing') return;
        self.openKey = set.key;
        self.renderSets(false);
        self.syncFooter();
        // The list was drawn anew: the keyboard stays on this set's arrow.
        if (set.toggleEl) set.toggleEl.focus({ preventScroll: true });
      });
      head.appendChild(toggle);
      set.scoreEl = el('span', 'svr-score ' + scoreClass(set.score, w),
        ' ' + set.score + ' ');
      // What the number is: a sorting value, priced by the weights strip - the one
      // question a bare number beside a title cannot answer - and what disagrees, by
      // name (`scoreTip`), which a rescore writes again.
      set.scoreEl.title = scoreTip(set);
      head.appendChild(set.scoreEl);
      var headText = el('span', null, plural(set.scenes.length, 'scene') + ': ' +
        nameOr(set.scenes[0]) +
        (set.scenes.length > 1 ? ' + ' + (set.scenes.length - 1) + ' more' : '') +
        '  (' + deltaText(set.delta) + ')');
      // The names are in the table's own column headers, so the hover answers "how is
      // this set split" rather than repeating the line it hangs off. Built on each hover,
      // from the set as it is then - a write's re-read changes it under the line.
      diffTip(headText, function () { return [{ node: setTable(set, self.skip, self.coverBy) }]; });
      set.headEl = headText;
      head.appendChild(headText);
      self.setsEl.appendChild(head);
      set.scenes.forEach(function (sc) {
        var row = el('div', 'svr-item');
        var radio = el('input', 'svr-src-box');
        radio.type = 'radio';
        radio.checked = !!self.source && String(self.source.id) === String(sc.id);
        radio.title = 'Push this scene\'s values to the rest of its set.';
        radio.addEventListener('click', function () {
          // The exclusivity is ours rather than the browser's: these radios are
          // rebuilt on every re-sort, and a `name` group spanning a rebuilt subtree
          // is one the browser has no reason to keep consistent.
          self.clearSourceRadios();
          radio.checked = true;
          self.source = sc;
          self.sourceSet = set;
          self.picked[set.key] = String(sc.id);
          self.syncFooter();
        });
        set.radios[String(sc.id)] = radio;
        self.srcRadios.push(radio);
        row.appendChild(radio);
        row.appendChild(entityLink('scenes', sc.id, nameOr(sc) + ' [' + sc.id + ']'));
        row.appendChild(el('span', 'svr-meta', '  ' + (metaOf(sc) || '')));
        sub.appendChild(row);
      });
      self.setsEl.appendChild(sub);
    });
    // The open set is drawn even past the cap, so what is not shown is counted off `drawn`.
    if (order.length > drawn.length) {
      var more = el('div', 'svr-note', '+' + plural(order.length - drawn.length, 'more set') +
        ', not shown - the lowest-scoring. Next Set reaches each of them; Copy Log lists them all.');
      more.title = '# ᝯㄝₓ Core\'s **Lines Drawn at Once**, in its **UI / UX Customizations**, sets how many ' +
        'sets are drawn';
      this.setsEl.appendChild(more);
    }
    if (first) this.capLog();
  };

  // Pressing Synchronize Set from Selected: the same `planSyncScene` both other doors use, over the
  // members of one set against the picked source. Add-only, like the tab's button and
  // for the same reason - nothing here knows what the source deliberately dropped, so
  // a value only the target holds is its own.
  //
  // `changes` is not trimmed here: Undo reaches every set written while this dialog
  // has been open, in reverse order, so moving on to the next set takes nothing away.
  Run.prototype.planSet = function () {
    if (this.state !== 'listing' || !this.source ||
      String(this.source.id) === this.plannedFrom) return;
    var self = this;
    // The jobs of a set already listed are done with - their boxes stay on screen as
    // the record of what was decided, and a fresh listing follows below.
    this.jobs.forEach(function (j) { if (hasBox(j)) lockBox(j, true); });
    this.jobs = [];
    this.msg('INFO', ['--- Synchronizing from ', ref('scenes', this.source.id,
      nameOr(this.source) + ' [' + this.source.id + ']'), ' ---']);
    var others = this.sourceSet.scenes.filter(function (sc) {
      return String(sc.id) !== String(self.source.id);
    });
    this.plannedFrom = String(this.source.id);
    this.pruned = 0;
    // The covers are the one part of a plan that has to be read before it can be
    // built, so the listing is a state of its own while they land - Synchronize Set from Selected
    // is a scan like any other, and the footer already knows what to do with one.
    this.setState('scanning');
    this.progress('Reading the set as it stands now…');
    var set = this.sourceSet;
    // Read before planning, every time: the listing was built before whatever this
    // dialog has already written, and the second source out of one set is exactly the
    // press that would otherwise offer changes that have already been made.
    this.rereadSet(set).then(function (r) {
      others = r.others;
      self.covers = r.covers;
      var nmg = self.matchers ? namingOf(set.scenes, self.matchers, self.naming, self.source.id)
        : { base: { base: '', from: null }, expected: null };
      self.expected = nmg.expected;
      self.titleSkipped = nmg.skipped || null;
      self.base = nmg.base;
      self.altBase = self.matchers ? altBaseOf(set.scenes, self.matchers, self.naming, self.source.id, nmg) : null;
      self.ruledTitles = 0;
      planSyncSet(self, self.source, others, self.skip);
      linkAltBase(self);
      titleRuleNotes(self);
      if (!self.jobs.length) {
        self.msg('INFO', 'Nothing to synchronize: this set already agrees on every ' +
          'attribute this dialog pushes.');
      }
      reportPruneFilter(self, self.settings || {});
      self.buildAllBar();
      self.pickNext(set);
      self.setState('listing');
      self.progress(self.progressText());
    }, function (err) {
      self.plannedFrom = null;
      self.setState('listing');
      self.msg('ERROR', 'The set could not be planned: ' +
        (err && err.message ? err.message : String(err)));
    });
  };

  // The set read again, its covers with it, and its score put back on the line it is
  // already drawn on. **Not a re-render**: the score changes after a write and the
  // sort would carry the set away from the pointer that is working on it. Before a
  // plan, and after every write or undo, so the score says what the set is now.
  Run.prototype.rereadSet = function (set) {
    var self = this;
    // A read that fails leaves the scan's own copies, and says so: a plan built on them may
    // offer what a write since has already made, or put back what it held then.
    return refreshScenes(set.scenes).then(null, function (e) {
      self.msg('WARN', 'The set could not be read again (' + (e && e.message ? e.message : String(e)) + '), so ' +
        'this works from the scan\'s copy of it, which may be out of date. Rescan if it looks wrong.');
      return {};
    }).then(function (fresh) {
      set.scenes.forEach(function (sc, i) {
        var got = fresh[String(sc.id)];
        if (!got) return;
        set.scenes[i] = got;
        if (set.base) {
          set.base.scenes.forEach(function (b, j) {
            if (String(b.id) === String(got.id)) set.base.scenes[j] = got;
          });
        }
        // The covers cached by the scan are as old as the scene objects were.
        if (self.coverBy) delete self.coverBy[String(sc.id)];
      });
      if (self.source) self.source = fresh[String(self.source.id)] || self.source;
      var others = set.scenes.filter(function (sc) {
        return !self.source || String(sc.id) !== String(self.source.id);
      });
      // The covers again, for the set alone: cheap where the comparison is on, and
      // `null` where it is off, exactly as it was for the scan.
      return Promise.resolve(self.source ? gatherCovers(self, self.settings, self.source, others) : null)
        .then(function (covers) {
          if (covers) {
            self.coverBy = self.coverBy || {};
            self.coverBy[String(self.source.id)] = coverPrint(covers.src);
            others.forEach(function (sc) {
              self.coverBy[String(sc.id)] = coverPrint(covers.had[String(sc.id)]);
            });
          }
          self.rescoreSet(set);
          return { covers: covers, others: others };
        });
    });
  };

  // One set's score and counts, recomputed and written back onto the line it is
  // already drawn on. Deliberately not a re-render: a write makes a set agree more,
  // so its score drops, and re-sorting would move the set out from under the pointer
  // of whoever is working on it. The order is the order the listing was drawn in, and
  // it changes when the user asks for that - a weight, or a rescan.
  Run.prototype.rescoreSet = function (set) {
    if (!set) return;
    set.delta = setDelta(set.scenes, this.skip, this.coverBy,
      this.matchers ? expectedMap(set.scenes, this.matchers, this.naming) : null,
      this.naming && this.naming.baseField);
    set.score = scoreOf(set.delta, this.weights);
    // A set past the Lines Drawn cap has no line, but its score still sorts it.
    if (!set.scoreEl) return;
    set.scoreEl.textContent = ' ' + set.score + ' ';
    set.scoreEl.className = 'svr-score ' + scoreClass(set.score, this.weights);
    set.scoreEl.title = scoreTip(set);
    if (set.headEl) {
      set.headEl.textContent = plural(set.scenes.length, 'scene') + ': ' +
        nameOr(set.scenes[0]) +
        (set.scenes.length > 1 ? ' + ' + (set.scenes.length - 1) + ' more' : '') +
        '  (' + deltaText(set.delta) + ')';
    }
  };

  // After a set is listed, the pick moves on to the next scene in it, the first after
  // the last, so pressing again synchronizes from the next one.
  Run.prototype.pickNext = function (set) {
    var n = set.scenes.length, i = 0, src = this.source;
    set.scenes.forEach(function (sc, j) { if (String(sc.id) === String(src.id)) i = j; });
    var next = set.scenes[(i + 1) % n];
    this.source = next;
    this.picked[set.key] = String(next.id);
    this.clearSourceRadios();
    if (set.radios && set.radios[String(next.id)]) set.radios[String(next.id)].checked = true;
  };

  Run.prototype.clearSourceRadios = function () {
    this.srcRadios.forEach(function (r) { r.checked = false; });
  };

  // The "All <attribute>" boxes above the listing: one per distinct `job.group`,
  // ticking or unticking every line of that attribute across all the variants at
  // once. Built after a plan lands; a task whose jobs carry no groups never shows
  // the bar.
  Run.prototype.buildAllBar = function () {
    var self = this, groups = [], seen = {};
    this.jobs.forEach(function (j) {
      if (!hasBox(j) || !j.group || hasOwn(seen, j.group)) return;
      seen[j.group] = true;
      groups.push(j.group);
    });
    // Rebuilt from nothing: a second plan, or a rescan, would otherwise draw a second
    // row of boxes under the first, and the old row would go on steering the jobs.
    this.allBar.textContent = '';
    this.allBoxes = [];
    if (!groups.length) { this.show(this.allBar, false); return; }
    groups.forEach(function (g) {
      var lab = el('label', 'svr-all');
      var b = el('input', 'svr-all-box');
      b.type = 'checkbox';
      b._group = g;
      b.addEventListener('click', function () {
        self.jobs.forEach(function (j) {
          if (j.group === g && hasBox(j) && !isLocked(j)) tickBox(j, b.checked);
        });
        self.syncFooter();
      });
      lab.appendChild(b);
      lab.appendChild(el('span', null, 'All ' + g));
      self.allBar.appendChild(lab);
      self.allBoxes.push(b);
    });
    this.show(this.allBar, true);
    this.refreshAllBar();
  };

  // Each All box restates its group - checked while every live line of it is - so a
  // line ticked by hand is reflected upward, and the boxes lock with everything else
  // while a write is in flight.
  Run.prototype.refreshAllBar = function () {
    if (!this.allBoxes) return;
    var self = this, busy = this.state !== 'listing';
    this.allBoxes.forEach(function (b) {
      var live = [];
      self.jobs.forEach(function (j) {
        if (j.group === b._group && hasBox(j) && !isLocked(j)) live.push(j);
      });
      b.disabled = busy || !live.length;
      b.checked = !!live.length && live.every(function (j) { return isTicked(j); });
    });
  };

  // The candidate buttons and their checkboxes, kept in step with the run the same way
  // syncFooter keeps Apply N Changes: disabled while anything is in flight - the selection is
  // read at the moment a button is pressed, so a box left live mid-write would be a
  // control that looks like it steers the run and does not - and a candidate already
  // written stays disabled until an Undo takes it back out of `changes`.
  // The review task's own controls. A source radio and a weight steer what the next
  // press plans, so both are unavailable while anything is in flight - the rule that
  // a control steering a run is locked while the run is running, with a scan counting.
  Run.prototype.syncSets = function () {
    if (!this.sets.length) return;
    var busy = this.state !== 'listing';
    this.srcRadios.forEach(function (r) { r.disabled = busy; });
    var k;
    for (k in this.weightInputs) {
      if (hasOwn(this.weightInputs, k)) this.weightInputs[k].disabled = busy;
    }
    this.syncSaveWeights();
    if (this.organizedBox) this.organizedBox.disabled = busy;
    this.show(this.syncSetBtn, true);
    // Pressing it a second time on the set already listed would only disable the
    // boxes in front of you and list the same jobs again below. Nothing about the
    // listing says the button has already been used on this source, so the button says it.
    var why = busy ? '# Let the pass finish, or stop it, before changing what it covers'
      : this.stale ? 'Reload the page first: this tab is running an older script.'
        : !this.source ? 'Open a set and pick the scene whose values are right.'
          : String(this.source.id) === this.plannedFrom
            ? 'This set is already listed below.'
            : '';
    this.syncSetBtn.disabled = !!why;
    this.show(this.nextSetBtn, true);
    var nextWhy = busy ? 'Let the pass finish, or stop it, before moving on.'
      : this.sets.length < 2 && this.openKey ? 'This is the only set.' : '';
    this.nextSetBtn.disabled = !!nextWhy;
    this.nextSetBtn.title = nextWhy || (this.openKey
      ? '# Close this set and open the one below it in the list, the first after the last'
      : 'Open the first set in the list.');
    this.syncSetBtn.title = why || ('# List what would be pushed from the selected scene, ' +
      C.tipEsc(quotedOr(this.source)) + ', to the ' +
      plural(this.sourceSet.scenes.length - 1, 'other scene') + ' in its set\nThe selection ' +
      'then moves to the next scene in the set.');
  };

  // The set below the open one in the list as it is drawn, the first after the last, or
  // the first where none is open - opened as its ▸ would, with its scene picked.
  Run.prototype.nextSet = function () {
    if (this.state !== 'listing' || !this.setOrder || !this.setOrder.length) return;
    var order = this.setOrder, at = -1, self = this;
    order.forEach(function (set, i) { if (set.key === self.openKey) at = i; });
    var next = order[(at + 1) % order.length];
    this.openKey = next.key;
    this.renderSets(false);
    this.syncFooter();
    if (next.headEl && next.headEl.scrollIntoView) next.headEl.scrollIntoView({ block: 'nearest' });
  };

  Run.prototype.syncCandidates = function () {
    if (!this.candidates.length) return;
    var busy = this.state !== 'listing', selected = 0, open = 0, self = this;
    this.candidates.forEach(function (c) {
      var done = !!c.job.inChanges;
      lockBox(c, busy || done);
      // Its own button writes too: held back as the footer's are, on a stale script as well.
      if (c.now) c.now.disabled = busy || done || !!self.stale;
      // A kind the Show strip hides is not counted: the footer's buttons leave it out.
      if (done || (c.show && self.kindOff[c.show])) return;
      open++;
      if (isTicked(c)) selected++;
    });
    this.show(this.candLabel, true);
    this.show(this.groupBtn, true);
    this.show(this.untagBtn, true);
    this.show(this.candSep, true);
    this.show(this.selAllBtn, true);
    this.show(this.unselAllBtn, true);
    // Said again here: the footer's own pair wrote its words over them while the listing had no [GROUP?] line yet.
    this.selAllBtn.title = 'Tick every [GROUP?] line still open.';
    this.unselAllBtn.title = 'Untick every [GROUP?] line still open.';
    // Each is held back when it would change nothing: every open box already ticked,
    // or none.
    this.selAllBtn.disabled = busy || selected === open;
    this.unselAllBtn.disabled = busy || !selected;
    var why = busy ? 'Still working.'
      : this.stale ? 'Reload the page first: this tab is running an older script.' : '';
    this.groupBtn.disabled = !!why || selected < 2;
    this.groupBtn.title = why || (selected < 2
      ? '# Tick at least two candidate scenes\nOne scene cannot be a variant set.'
      : '# Write one shared variant set ID into "' + C.tipEsc(this.field) + '" of the ' +
        plural(selected, 'ticked scene') + ', making them one variant set\nThey keep ' +
        'the flag tag, which is now true of them.');
    this.untagBtn.disabled = !!why || selected < 1;
    this.untagBtn.title = why || (selected < 1
      ? 'Tick at least one candidate scene.'
      : '# Take the flag tag off the ' + plural(selected, 'ticked scene') +
        '\nTheir flag is left over rather than deliberate.');
  };

  // A [GROUP?] line: a flagged scene with no stash-id and no field value. The task
  // cannot tell a flag that outlived its evidence from one the user just put on by hand
  // to say "group these", so the line carries a checkbox and the decision is the
  // user's - Create Variant Group for a deliberate set, Remove Tag for a leftover.
  Run.prototype.candLine = function (job) {
    var self = this;
    var name = job.title + ' [' + job.id + ']';
    var tail = '  carries the flag with no stash-id and no variant stash-id value';
    var line = el('div', 'svr-line svr-job svr-op-cand');
    var box = el('input', 'svr-cand-box');
    box.type = 'checkbox';
    box.checked = true;
    // The browser toggles `checked` before click handlers run, so reading it from here
    // sees the new state.
    box.addEventListener('click', function () { self.syncFooter(); });
    line.appendChild(box);
    // Its one action alone, now: grouping takes two or more, so it stays the footer's, over the ticked lines.
    var c = { job: job, box: box, line: line };
    line._shed = c;
    C.tickLine(line, box, function () { box.checked = !box.checked; self.syncFooter(); });
    c.now = button('Remove Tag' + C.pressDots('tick'), 'svr-now', PLUGIN_BTN_VARIANT);
    c.now.title = '# Take the flag tag off this scene now\nIts flag is left over rather than deliberate. **Create Variant Group**, ' +
      'below, groups the ticked lines instead.';
    c.now.addEventListener('click', function () { if (C.pressTwice(self, c.now, 'tick')) self.actCandidates(false, c); });   // a line's own button
    line.appendChild(c.now);
    line.appendChild(el('span', null, '[GROUP?]  '));
    var nameEl = line.appendChild(entityLink('scenes', job.id, name, job.file));
    if (job.whole && job.whole !== job.title) nameEl.setAttribute('data-gttx-whole', job.whole + ' [' + job.id + ']');   // a copy takes the file's name whole (Core's `copyWhole`)
    line.appendChild(el('span', null, tail));
    this.countKind(c, line);
    this.appendLine(line, '[GROUP?]  ' + name + tail);
    this.candidates.push(c);
  };

  // A *job* line with a checkbox - unlike a candidate, it is written by Apply N Changes, and
  // only while its box is ticked. The box hangs off the job itself, so the footer's
  // count, the write's selection and the settled state all read one thing.
  Run.prototype.tickLine = function (job, cls, head, tail, ticked, full) {
    var self = this;
    var name = job.title + ' [' + job.id + ']';
    var line = el('div', 'svr-line svr-job ' + cls);
    var box = el('input', 'svr-cand-box');
    box.type = 'checkbox';
    box.checked = ticked !== false;
    box.addEventListener('click', function () { self.syncFooter(); });
    job.box = box;
    line._shed = job;
    line.appendChild(box);
    // Its words tick it too - not a line with a picker of names, whose arrow opens the list.
    if (!job.items) C.tickLine(line, box, function () { box.checked = !box.checked; self.syncFooter(); });
    line.appendChild(el('span', null, head));
    var nameEl = line.appendChild(entityLink('scenes', job.id, name, job.file));
    if (job.whole && job.whole !== job.title) nameEl.setAttribute('data-gttx-whole', job.whole + ' [' + job.id + ']');   // a copy takes the file's name whole (Core's `copyWhole`)
    // A tail is either a plain string or `[[text, className], ...]` - the parts a
    // line wants colored, in the one vocabulary the head's legend explains: what a
    // variant loses is red, what it gains green, the text a replaced value keeps blue, and every
    // label, name and count around them the modal's own white. Its text is what the
    // log keeps, for a line with a picker too - that one used to hand the parts array
    // to the log, which Copy Log wrote as ",,a, b,svr-add".
    var parts = typeof tail === 'string' ? [[tail, null]] : tail;
    var text = parts.map(function (part) { return part[0]; }).join('');
    var sub = null;
    if (job.items) sub = this.itemPicker(job, line);
    // Its item boxes go with it, past the drawn lines, as the line's box goes with the line.
    if (sub) sub._shedItems = job;
    else {
      var tailEl = el('span', null);
      parts.forEach(function (part) {
        // A part naming entities (`part[2]`) draws each name with its hover card.
        var pn = tailEl.appendChild(part[2] ? entityNames(part[2], part[1]) : el('span', part[1] || null, part[0]));
        if (part[3] != null && part[3] !== part[0]) pn.setAttribute('data-gttx-whole', part[3]);
      });
      // On the tail rather than on the line: the name beside it is a link with a hover
      // card of its own, and a `title` on their common parent would be what the
      // browser showed while the pointer was over the link's own text.
      //
      // Only where the two strings differ. A value that fits and holds no newline is
      // shown whole already, and a tooltip repeating it is one more box opening over
      // a log for no reason.
      if (full && typeof full !== 'string') diffTip(tailEl, full);
      else if (full && full !== text) tailEl.title = full;
      line.appendChild(tailEl);
    }
    // The sub-list is a sibling of the line rather than a child, so the line's own text
    // stays exactly what the listing says and the sub-list travels under it.
    this.appendLine(line, head + name + text, sub);
    this.jobs.push(job);
  };

  // A name in a line's parts (`Run.msg`, `confirmDialog`): drawn by `entityLink`, or by `boxLink`'s url where `url` is set.
  // `keepId`: the text names nothing - "Scene [12]" - so its id stays on screen whatever Core's switch says.
  function ref(type, id, text, url, keepId) {
    var r = { type: type, id: String(id), text: text, url: url };
    if (keepId) r.keepId = true;
    return r;
  }

  // Parts joined by ", ", as a list of names reads in text.
  function listParts(list) {
    return list.reduce(function (out, x, i) { return out.concat(i ? [', ', x] : [x]); }, []);
  }

  // A line's parts as nodes: a string as text, a name as its link.
  function partNodes(node, parts) {
    parts.forEach(function (p) {
      node.appendChild(typeof p === 'string' ? el('span', null, p) : p.url ? boxAnchor(p.url, p.text) : entityLink(p.type, p.id, p.text, false, p.keepId));
    });
    return node;
  }

  // A stash-box page, as the field's own links open it.
  function boxAnchor(url, text) {
    var a = el('a', 'svr-elink', text);
    a.href = url;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    a.title = 'Open ' + url + (linkTarget() ? ' in a new tab' : '');
    return a;
  }

  // A field line as a part: a link to the stash-box page it names, or its text where it names none (`pseudo:`).
  function fieldLinePart(v) {
    var b = boxLink(v);
    return b ? ref(null, null, v, b.url) : v;
  }

  function msgText(parts) {
    return [].concat(parts).map(function (p) { return typeof p === 'string' ? p : p.text; }).join('');
  }

  // A name linking to its entity's page, with the hover card every name in these dialogs
  // carries.
  // `file`: the text is the file a scene with no title goes by, standing alone - in italics, as Core draws one (`gttx-file`).
  // The ` [id]` a text ends with is drawn as Core's switch says (`idCut`); the text a log keeps is the caller's, whole.
  function entityLink(type, id, text, file, keepId) {
    var a = el('a', 'svr-elink' + (file ? ' gttx-file' : ''), idCut(text, id, keepId));
    a.href = '/' + type + '/' + id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    entityTip(a, type, id);
    return a;
  }

  // `[{ type, id, name }]` as one span of names, each with the hover card every name in
  // these dialogs carries.
  function entityNames(list, cls) {
    var span = el('span', cls || null);
    list.forEach(function (x, i) {
      if (i) span.appendChild(el('span', null, ', '));
      var n = el('span', 'svr-ename', x.name);
      if (x.id != null) entityTip(n, x.type, String(x.id));
      span.appendChild(n);
    });
    return span;
  }
  // A part of a line's tail that names entities: the text Copy Log keeps, and the list.
  function namesPart(list, cls) {
    var sorted = list.slice().sort(function (a, b) { return String(a.name) < String(b.name) ? -1 : String(a.name) > String(b.name) ? 1 : 0; });
    return [sorted.map(function (x) { return x.type === 'tags' && x.id != null ? tagText(x.name, x.id) : x.name; }).join(', '), cls, sorted];
  }

  // The click-open sub-list on an additive line: one checkbox per tag or performer,
  // so a press can push some of what a variant is missing without pushing all of it.
  // The summary re-says what is picked as boxes move, and a line with nothing picked is
  // not a change at all.
  // The line's own box and its picks tick like a tree, as a run and its changes do in Core's
  // Undo History: the line's box ticks or unticks every pick, every pick ticked is the line
  // ticked, some of them the line partly ticked - written with those - and none the line
  // unticked (the user, 2026-11-24). A line with a pick unticked to start opens with its
  // list showing, so what is left out is seen without a click.
  Run.prototype.itemPicker = function (job, line) {
    var self = this;
    var open0 = job.items.some(function (it) { return it.off; });
    var toggle = foldable(el('span', 'svr-expand gttx-twisty', open0 ? '▾' : '▸'), open0, 'Open to pick individual ' + job.noun + 's.');
    var tailEl = el('span', null, '');
    var sub = el('div', 'svr-sub' + (open0 ? '' : ' svr-hidden'));

    // The line's box from its picks. `partial` is kept beside the box: a click on a box partly
    // ticked has unticked it by the time its listener runs.
    function master() {
      var n = pickedItems(job).length;
      job.partial = n > 0 && n < job.items.length;
      tickBox(job, n > 0);
      if (job.box) job.box.indeterminate = job.partial;
    }

    function tailText() {
      var picked = pickedItems(job);
      var count = picked.length === job.items.length
        ? plural(job.items.length, job.noun)
        : picked.length + ' of ' + plural(job.items.length, job.noun);
      return '  ' + (job.verb || 'Add') + ' ' + count + (picked.length ? ': ' +
        picked.map(function (it) { return it.name; }).sort().join(', ') : '');
    }

    // The names in it carry the line's own color: an item picker only ever appears on
    // an add line or a remove line, so which one is the job's verb.
    function tailPaint() {
      master();
      var t = tailText(), at = t.indexOf(': ');
      while (tailEl.firstChild) tailEl.removeChild(tailEl.firstChild);
      if (at === -1) { tailEl.appendChild(el('span', null, t)); return; }
      tailEl.appendChild(el('span', null, t.slice(0, at + 2)));
      var names = namesPart(pickedItems(job).map(function (it) {
        return { type: job.tipType, id: it.id, name: it.name };
      }))[2];
      tailEl.appendChild(entityNames(names, job.verb === 'Remove' ? 'svr-del' : 'svr-add'));
    }

    toggle.addEventListener('click', function () {
      var open = hasClass(sub, 'svr-hidden');
      self.show(sub, open);
      toggle.textContent = open ? '▾' : '▸';
      foldable(toggle, open);
    });

    job.items.forEach(function (it) {
      var row = el('div', 'svr-item');
      var b = el('input', 'svr-item-box');
      b.type = 'checkbox';
      b.checked = !it.off;
      if (it.off) {
        b.title = '# Unticked to start\nUnder "' + C.tipEsc(self.specificName) + '", which the **Exclude This Tag and All Its Child Tags** ' +
          'setting of ᝯㄝₓ Propagate Tags & Performers names - a tag a scene keeps for its own, never copied.\n\nTick it to add it all the same.';
      }
      b.addEventListener('click', function () {
        tailPaint();
        self.syncFooter();
      });
      it.box = b;
      row.appendChild(b);
      // A link with the shared hover card, like every name these dialogs draw: which
      // tag or performer this is, is exactly what a pick is decided from.
      row.appendChild(entityLink(job.tipType, it.id, it.name));
      sub.appendChild(row);
    });

    job.box.title = '# Tick or untick every ' + job.noun + ' of this line\nPartly ticked while only some are picked: the line is written with those, and a click ticks them all.';
    job.box.addEventListener('click', function () {
      // Partly ticked before the click: every pick is ticked, as a tree's parent does.
      var on = job.partial || job.box.checked;
      job.items.forEach(function (it) { if (hasBox(it) && !isLocked(it)) tickBox(it, on); });
      tailPaint();
      self.syncFooter();
    });
    tailPaint();
    job.repaint = tailPaint;
    line.appendChild(toggle);
    line.appendChild(tailEl);
    return sub;
  };

  // What the two candidate buttons do: the ticked, not-yet-written candidates through
  // the same batching, lease and undo bookkeeping as Apply N Changes. A group press mints one
  // variant set ID and writes it into every selected scene, which is what makes them a
  // set; a fresh id per press, so two presses are two sets.
  // ponytail: after a partial failure a retry press mints a new id, so the retried
  // scenes form a set of their own rather than joining the ones that succeeded - Undo
  // and one clean press is the way back.
  // A box already settled by a write stays as it is, like the hand leaves it.
  Run.prototype.tickCandidates = function (on) {
    var self = this, boxes = this.candidates.length ? this.candidates : this.jobs;
    boxes.forEach(function (c) {
      if (!hasBox(c) || isLocked(c) || (c.show && self.kindOff[c.show])) return;
      tickBox(c, on);
      // A line's picker goes with it, so Select All means every name, not the few
      // left ticked the last time the arrow was opened - a line no longer drawn too.
      if (c.items) c.items.forEach(function (it) { if (hasBox(it)) tickBox(it, on); });
      if (c.repaint) c.repaint();
    });
    this.syncFooter();
  };

  Run.prototype.actCandidates = function (group, only) {
    if (this.state !== 'listing' || this.stale) return;
    var self = this, task = this.task, jobs = [];
    (only ? [only] : this.candidates).forEach(function (c) {
      if ((only || (isTicked(c) && !(c.show && self.kindOff[c.show]))) && !isLocked(c)) jobs.push(c.job);
    });
    if (group ? jobs.length < 2 : !jobs.length) return;
    var value = group ? pseudoStashId() : null;
    jobs.forEach(function (job) {
      job.kind = group ? 'group' : 'untag';
      job.field = self.field;
      if (group) job.value = value;
    });
    this.setState('writing');
    this.stopped = false;
    this.msg('INFO', group
      ? 'Writing "' + this.field + ' = ' + value + '" into ' +
        plural(jobs.length, 'scene') + ' - one new variant set.'
      : 'Taking the flag tag off ' + plural(jobs.length, 'scene') + '.');
    this.writeThen(null, jobs, task.writeInput, task.verb, task.leaseLabel, function () {
      self.msg('INFO', 'Done: ' + plural(self.written, 'scene') + ' ' + task.verb +
        (self.failed ? ', ' + plural(self.failed, 'failure') : '') +
        (self.stopped ? ' (stopped early; what was written stays written, and Undo takes ' +
          'back exactly that)' : '') + '.');
    });
  };

  // Every line the log gains goes through here: rendered node, plain text for Copy
  // log, the DOM cap, the spinner back at the end, and the scroll. `sub` is an optional
  // sibling drawn under the line.
  Run.prototype.appendLine = function (line, text, sub) {
    this.logEl.appendChild(line);
    if (sub) this.logEl.appendChild(sub);
    this.logged = (this.logged || 0) + 1;
    this.logText.push(text);
    // Bounded, because the copy buffer is what a library-wide run grows without limit.
    this.logDropped = (this.logDropped || 0) + keepLog(this.logText);
    this.capLog();
    if (this.spinEl) this.logEl.appendChild(this.spinEl);
    this.scrollLog();
  };

  // `message` is the text, or its parts: strings, and `{ type, id, text }` drawn as a link with the hover card
  // every name in these dialogs carries. Copy Log keeps the text alone.
  Run.prototype.msg = function (kind, message) {
    var text = msgText(message);
    var line = idMarks(partNodes(el('div', 'svr-line svr-' + kind), ['[' + kind + '] '].concat(message)));
    this.appendLine(line, '[' + kind + '] ' + text);
    if (logsToConsole(PLUGIN_ID)) console.info('[svr] ' + kind + ': ' + text);
  };

  // The scene is a link and a card, like every name the siblings' dialogs draw: this is
  // the list an Apply N Changes is decided from, and a title with an id beside it is exactly what
  // cannot be recognised. `logText` keeps the plain line, so Copy Log is unchanged - a
  // link and a card are not text.
  Run.prototype.jobLine = function (job) {
    var p = this.task.jobParts(job);
    // `tailParts` is the rendered tail where one piece wants a color of its own;
    // `tail` stays the whole thing as text, so `logText` and Copy Log never depend on
    // how the line was drawn.
    var tailParts = p.tailParts || [{ text: p.tail }];
    var name = job.title + ' [' + job.id + ']';
    var text = p.head + name + p.tail;
    var line = el('div', 'svr-line svr-job ' + p.cls), self = this;
    // A task with an action per line (`nowLabel`): its box - Apply N Changes writes the ticked ones - and a button
    // writing this one line alone, now; the same write either way.
    if (this.task.nowLabel) {
      var box = el('input', 'svr-cand-box');
      box.type = 'checkbox';
      box.checked = true;
      box.title = '# Ticked, this line is written\n**Apply N Changes** writes it with the others ticked.';
      box.addEventListener('click', function () { self.syncFooter(); });
      job.box = box;
      line._shed = job;
      line.appendChild(box);
      // A click on the line's words ticks it too, a Shift-click there a range (Core's `tickLine`; the user, 2026-11-12).
      C.tickLine(line, box, function () { box.checked = !box.checked; self.syncFooter(); });
      job.now = button(this.task.nowLabel(job) + C.pressDots('tick'), 'svr-now', PLUGIN_BTN_VARIANT);   // it asks twice: the squared sign
      job.now.title = this.task.nowTip(job);
      // A line's own button, beside its tick: asked as Core's Ask Twice: Buttons Beside Ticks says (`pressTwice`).
      job.now.addEventListener('click', function () { if (C.pressTwice(self, job.now, 'tick')) self.writeOne(job); });
      line.appendChild(job.now);
    }
    line.appendChild(el('span', null, p.head));
    var nameEl = line.appendChild(entityLink('scenes', job.id, name, job.file));
    if (job.whole && job.whole !== job.title) nameEl.setAttribute('data-gttx-whole', job.whole + ' [' + job.id + ']');   // a copy takes the file's name whole (Core's `copyWhole`)
    tailParts.forEach(function (part) {
      line.appendChild(el('span', part.cls || null, part.text));
    });
    job.line = line;
    this.countKind(job, line);
    this.appendLine(line, text);
  };

  // The Show strip: a line counted under its kind, and hidden if that kind is switched off.
  Run.prototype.countKind = function (item, line) {
    var task = this.task, self = this;
    if (!task.kinds) return;
    var k = item.show = task.kindOf(item);
    this.kindCount[k] = (this.kindCount[k] || 0) + 1;
    if (this.kindOff[k]) line.style.display = 'none';
    if (!this.kindLabels[k]) {
      var K = task.kinds.filter(function (x) { return x.key === k; })[0] || { key: k, label: k, tip: '' };
      if (!this.kindsEl.firstChild) this.kindsEl.appendChild(el('span', 'svr-kinds-label', 'Show:'));
      var lab = el('label', 'svr-kind'), b = el('input');
      b.type = 'checkbox';
      b.checked = !this.kindOff[k];
      b.addEventListener('change', function () {
        if (b.checked) delete self.kindOff[k]; else self.kindOff[k] = true;
        self.jobs.concat(self.candidates).forEach(function (j) { if (j.show === k && j.line) j.line.style.display = b.checked ? '' : 'none'; });
        self.syncFooter();
      });
      lab.title = '# ' + K.label + '\n' + K.tip + '\n---\nTurn off to hide these: **Apply N Changes** and **Select All** then leave them alone.';
      lab.appendChild(b);
      this.kindLabels[k] = lab.appendChild(el('span', null, ''));
      this.kindsEl.appendChild(lab);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(lab, b);
      this.show(this.kindsEl, true);
    }
    this.kindLabels[k].textContent = (task.kinds.filter(function (x) { return x.key === k; })[0] || { label: k }).label + ' (' + this.kindCount[k] + ')';
  };

  // One line's action, now: the same write Apply N Changes makes, for that line alone.
  Run.prototype.writeOne = function (job) {
    if (this.state !== 'listing' || job.inChanges) return;
    // This write's failures, not the dialog's: an earlier Apply N Changes's would say this one failed.
    var self = this, task = this.task, failed0 = this.failed;
    this.setState('writing');
    this.stopped = false;
    this.writeThen(function () {
      return refreshLocks(self).then(function () { return task.prepare ? task.prepare(self, [job]) : null; });
    }, [job], task.writeInput, task.verb, task.leaseLabel, function () {
      self.msg('INFO', self.failed > failed0 ? 'Not written: the line above says why.'
        : ['Done: ', ref('scenes', job.id, '"' + job.title + '" [' + job.id + ']'), ' ' + task.verb + '.']);
    });
  };

  // The oldest rendered lines are dropped past the cap, as in every sibling dialog: a
  // migration plans one line per scene, and a library-sized one is exactly the
  // six-figure-nodes page that stops responding. `logText` keeps all of them, so Copy Log
  // and the count in the header are unaffected - the cap is about the DOM, not the log.
  // Coalescing the scroll fixed the layout thrash; it never touched the node count.
  Run.prototype.capLog = function () {
    while (this.logEl.childNodes && this.logEl.childNodes.length > linesDrawn()) {
      var gone = this.logEl.firstChild;
      this.logEl.removeChild(gone);
      if (gone._shed) shedLine(gone._shed);
      if (gone._shedItems) (gone._shedItems.items || []).forEach(shedBox);
    }
  };

  // Coalesced: a scan page appends up to `READ_PAGE` lines in one go, and reading
  // `scrollHeight` after each of them forces a layout per line. That is what a stuttering
  // cursor and a Stop that takes a moment to answer both are - the main thread, not the
  // request. One read per burst says the same thing.
  Run.prototype.scrollLog = function () {
    var self = this;
    if (this.scrollQueued) return;
    this.scrollQueued = true;
    setTimeout(function () {
      self.scrollQueued = false;
      if (self.logEl && typeof self.logEl.scrollTop === 'number') {
        self.logEl.scrollTop = self.logEl.scrollHeight || 0;
      }
    }, 0);
  };

  Run.prototype.progress = function (text) {
    this.progressEl.textContent = text;
  };

  Run.prototype.progressText = function () {
    var parts = ['Scanned ' + (this.total
      ? this.scanned + ' of ' + plural(this.total, this.task.scanNoun)
      : plural(this.scanned, this.task.scanNoun))];
    // Right after the scanned count, where the review task's own denominator belongs:
    // sets are what that scan is for, and scenes are only how it found them.
    if (this.setCount) parts.push(plural(this.setCount, 'variant set') + ' found');
    parts.push(plural(this.jobs.length, this.task.planUnit || 'scene') + ' ' + this.task.planNoun);
    if (this.candidates.length) {
      parts.push(plural(this.candidates.length, 'candidate') + ' to group or untag');
    }
    if (this.written) parts.push(plural(this.written, this.task.planUnit || 'scene') + ' written');
    if (this.failed) parts.push(plural(this.failed, 'failure'));
    if ((this.logged || 0) > linesDrawn()) {
      parts.push('showing the last ' + linesDrawn() + ' of ' + this.logged + ' lines');
    }
    return parts.join('. ') + '.';
  };

  // A cursor cycling under the last line of the log for as long as work is in flight, and
  // gone the moment it is not. It carries no `-line` class, since it is not a message and
  // must not be read back as one.
  Run.prototype.spin = function (on) {
    if (!on) {
      if (this.spinEl && this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl);
      this.spinEl = null;
      return;
    }
    if (this.spinEl) return;
    this.spinEl = this.logEl.appendChild(C.busyCursor('div', 'svr-spin'));
  };

  Run.prototype.logLines = function () {
    return [this.progressEl.textContent, droppedLine(this.logDropped)].filter(Boolean)
      .concat(this.logText).join('\n');
  };
  Run.prototype.copyLog = function () {
    var self = this, was = this.copyBtn.textContent;
    copyToClipboard(this.logLines(), function (ok) {
      holdWidth(self.copyBtn);
      self.copyBtn.textContent = ok ? 'Copied' : 'Failed';
      setTimeout(function () { self.copyBtn.textContent = was; }, 2000);
    });
  };

  Run.prototype.reveal = function () {
    this.backdrop.className = 'svr-backdrop';
  };

  Run.prototype.stop = function () {
    if (this.state !== 'writing' && this.state !== 'undoing') return;
    if (this.stopped) return;
    this.stopped = true;
    this.msg('WARN', 'Stopping after the request in flight…');
  };

  // A rescan starts a *pass*, not a session: `changes` is what Undo can still reverse -
  // converging on an empty plan must not cost it. Everything a pass builds goes: the
  // jobs, the candidates, the sets and the source picked among them, the counters, and
  // the log, which starts afresh as the siblings' do. The old plan's boxes are locked
  // first, the same thing `planSet` does when it moves to a new set.
  Run.prototype.rescan = function () {
    if (this.state !== 'listing') return;
    var self = this;
    this.jobs.forEach(function (j) {
      if (hasBox(j)) lockBox(j, true);
      if (j.items) j.items.forEach(function (it) { if (hasBox(it)) lockBox(it, true); });
    });
    this.jobs = [];
    this.candidates.forEach(function (c) { lockBox(c, true); });
    this.candidates = [];
    this.sets = [];
    this.allSets = [];
    // The Show strip counted again from the new lines; what is switched off stays off.
    this.kindCount = {};
    this.kindLabels = {};
    while (this.kindsEl.firstChild) this.kindsEl.removeChild(this.kindsEl.firstChild);
    this.show(this.kindsEl, false);
    // A re-plan from the last scan (`replanOnly`, the renumber box) lists what that scan
    // read, so its counts stand: zeroed, the head said "Scanned 0 scenes".
    var relist = this.replanOnly && this.scannedSets;
    if (!relist) this.setCount = 0;
    this.srcRadios = [];
    this.source = null;
    this.sourceSet = null;
    this.plannedFrom = null;
    this.pruned = 0;
    this.setsEl.textContent = '';
    [this.setsEl, this.splitEl, this.weightBar, this.allBar, this.syncSetBtn, this.nextSetBtn,
      this.candLabel, this.groupBtn, this.untagBtn, this.candSep, this.selAllBtn, this.unselAllBtn]
      .forEach(function (node) { self.show(node, false); });
    if (!relist) { this.scanned = 0; this.total = 0; }
    this.written = 0;
    this.failed = 0;
    this.scanFailed = false;
    this.ruledTitles = 0;
    // A rescan starts a fresh log, as the siblings' do: what it lists is all that holds.
    while (this.logEl.firstChild) this.logEl.removeChild(this.logEl.firstChild);
    this.logText = [];
    this.logged = this.logDropped = 0;
    this.begin();
  };

  Run.prototype.close = function () {
    // However it closes. A failed write leaves the switch on, so the offer comes back next save.
    if (this.dsa) this.dsa.apply().then(null, function (e) {
      logToConsole('Don\'t show this again was not saved: ' + (e && e.message ? e.message : e));
    });
    // What ends a scan: the paging checks this before asking for the next page, so a
    // closed dialog stops reading rather than filling a log nobody can see.
    this.stopped = true;
    unwireEscape(this);
    this.spin(false);
    diffTipClose();
    if (this.backdrop && this.backdrop.parentNode) {
      this.backdrop.parentNode.removeChild(this.backdrop);
    }
    _active = null;
    if (_paneLock) _paneLock(false);
    // A run that wrote - or put back - changed the very scenes the pane behind this
    // dialog is listing, and that list was read before the dialog opened. Closing is
    // when the user comes back to it, so closing is when it re-reads. An undo counts:
    // a stopped one leaves part of the writes standing, and a completed one is one
    // wasted read rather than a stale list. No pane mounted (the settings-page tasks)
    // is a no-op.
    if (this.dirty && _paneRefresh) _paneRefresh();
    if (this.dirty && _tabRefresh) _tabRefresh();
    if (this.dirty && this.task.page) refetchPage();
    // What a caller asked to hear once the dialog is gone (`apiJoin`): whether it wrote, or put back.
    if (this.afterClose) { var after = this.afterClose; this.afterClose = null; after(!!this.dirty); }
  };

  // Stash's own queries on this page, asked again through Apollo: the page and its Edit form then hold what was written,
  // where a form started from the scene as it was would post that back with its next Save.
  function refetchPage() {
    var client = window.__APOLLO_CLIENT__;
    var p = client && client.refetchQueries ? client.refetchQueries({ include: 'active' }) : null;
    if (p && typeof p.then === 'function') p.then(null, function () {});
  }

  // Escape (Core's `wireEscape`) acts through Close when it is showing and enabled, never
  // by calling `close()` itself. The footer is the dialog's own statement of what it will
  // let you do right now, so the key can never reach a button that is hidden or disabled -
  // and in particular does nothing mid-write. One press closes one dialog: the topmost
  // `.svr-backdrop`, which a hidden run (a save's, still deciding) is not.

  // ── The scan ──────────────────────────────────────────────────────────────

  // The shared half of every scan: the stale check, the foreign-lease note, and the
  // transition back to a listing whatever the task's own `begin` did. A task's `begin`
  // resolves to an optional progress override for the runs that never scanned anything.
  Run.prototype.begin = function () {
    var self = this;
    this.setState('scanning');
    this.stopped = false;
    this.progress('Reading your settings and the tag hierarchy…');
    checkStale(this);
    var lease = foreignLease(PLUGIN_ID);
    if (lease) {
      // Noted, never stood down for: this run was started by hand, and §7's rule is that
      // a manual action is not suppressed. What it buys the reader is an explanation for
      // a scene that looks a moment out of date.
      this.note('Another plugin is running a bulk edit here (' + lease.label + '), so a ' +
        'scene may be read a moment behind what it holds.');
    }
    Promise.resolve().then(function () { return self.task.begin(self); })
      .then(function (finalProgress) {
        self.setState('listing');
        self.progress(finalProgress || self.progressText());
      }, function (err) {
        self.scanFailed = true;
        self.setState('listing');
        self.msg('ERROR', 'The scan failed: ' + (err && err.message ? err.message : String(err)));
        self.progress(self.progressText());
        // A save's run is built hidden; left hidden, it would hold `_active` with nothing
        // on screen to close.
        if (self.auto) self.reveal();
      });
  };

  function migrateBegin(run) {
    return Promise.all([writeSettings(), tagTree(), fieldLocks()]).then(function (both) {
      var s = both[0];
      tagsUnreadNote(run, both[1]);
      var m = matchers(both[1], s);
      var field = fieldName(s);
      run.field = field;
      run.locks = both[2];
      var conflict = conflictNote(m);
      if (conflict) run.msg('WARN', conflict);
      var tags = tagIdsFor(m);
      if (!tags.length) {
        run.msg('WARN', 'Neither the full-duration nor the partial-duration tag setting names ' +
          'a tag in your library, so there is nothing to classify. Name them in this ' +
          'plugin\'s settings first.');
        return 'Nothing to scan.';
      }
      run.msg('INFO', 'Looking through every scene tagged full-duration or partial-duration ' +
        'for a stash-id to move into "' + field + '".');
      return run.scanPage(1, m, field, tags).then(function () {
        if (!run.jobs.length) {
          run.msg('INFO', 'Nothing to migrate: every tagged scene either carries no ' +
            'stash-id or has been through this already.');
        }
        return null;
      });
    });
  }

  // A scene holding a pseudo line *and* a real stash-id is making two different claims
  // about what names the work - a hand-made grouping and a provider entry - and this
  // task's merge keeps both, so the scene is in both sets. Flagged, never resolved: which
  // claim wins is the user's call, and the line says what an Apply N Changes would do so the call
  // is an informed one. A full scene carrying only its real stash-id is the ordinary case,
  // not this. So is the other line the merge keeps: a provider line for a stash-id the
  // scene no longer carries - re-scraped, or the id taken off - which names a set too (review 2026-11-02 #33, H2).
  function warnDrift(run, scene, field) {
    if (!(scene.stash_ids || []).length) return;
    var lines = splitTerms(customField(scene, field), '\n'), now = variantValues(scene.stash_ids);
    var pseudos = lines.filter(function (v) { return v.indexOf('pseudo:') === 0; });
    var stale = lines.filter(function (v) { return v.indexOf('pseudo:') !== 0 && now.indexOf(v) === -1; });
    var who = ref('scenes', scene.id, quotedOr(scene) + ' [' + scene.id + ']');
    if (pseudos.length) {
      run.msg('WARN', ['Potential drift: ', who, ' carries ' + plural(pseudos.length, 'pseudo line') + ' (' +
        pseudos.join(', ') + ') and a real stash-id at once - an inconsistent state this ' +
        'task does not resolve. Proceeding keeps the pseudo line and adds the real stash-id\'s, so the scene stays in ' +
        'its hand-made set and is in the one the stash-id names as well; take the pseudo line out by hand if it is wrong.']);
    }
    if (stale.length) {
      run.msg('WARN', ['Potential drift: ', who, '\'s "' + field + '" holds ' +
        plural(stale.length, 'line') + ' ('].concat(listParts(stale.map(fieldLinePart)), [') for a stash-id the scene no ' +
        'longer carries. Proceeding keeps ' + (stale.length === 1 ? 'that line' : 'those lines') + ', so the scene stays in ' +
        'the set ' + (stale.length === 1 ? 'it names' : 'they name') + ' - take ' + (stale.length === 1 ? 'it' : 'them') +
        ' out of the field by hand if the link was wrong.']));
    }
  }

  // Paged rather than `per_page: -1`, which is what the rest of this plugin uses: a
  // library-wide scan is the one query here whose answer grows with the library, and the
  // counters are only worth having if they move while it runs.
  Run.prototype.scanPage = function (page, m, field, tags) {
    var self = this;
    return gqlRequest(MIGRATE_QUERY, {
      f: { page: page, per_page: READ_PAGE, sort: 'id', direction: 'ASC' }, tags: tags,
    }).then(function (data) {
      var answer = ((data || {}).findScenes) || {};
      var scenes = answer.scenes || [];
      self.total = answer.count || self.total;
      scenes.forEach(function (scene) {
        self.scanned++;
        warnDrift(self, scene, field);
        var job = planScene(scene, m, field);
        if (!job) return;
        // A merge only adds, which a locked field allows: every job is written.
        self.jobs.push(job);
        self.jobLine(job);
      });
      self.progress(self.progressText());
      // `stopped` here means the dialog was closed: stop reading.
      if (self.stopped || scenes.length < READ_PAGE) return null;
      return self.scanPage(page + 1, m, field, tags);
    });
  };

  // ── Writing, and taking it back ───────────────────────────────────────────

  // The one road every write takes, forward or back: the lease is taken here and given
  // back whatever happens, the dialog returns to its listing, and only then is the
  // outcome said. `before` is the write-phase step a task may need before its first
  // scene - the flag task creates its tag there when the library has none, because a
  // tag must not be created by a scan, and a failure has to leave a listing nobody has
  // acted on.
  // Undo History, which ᝯㄝₓ Core keeps: each write recorded from the input it sent
  // and the one that puts it back, a pass per press.
  function journalPass(label) {
    return coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: label, libraryWide: true });
  }

  Run.prototype.writeThen = function (before, jobs, build, verb, leaseLabel, say) {
    var self = this;
    var lease = C.lease(PLUGIN_ID, leaseLabel, LEASE_TTL_MS);
    self.renamed = [];
    var pass = self.journalRun = journalPass(/\(undo\)$/.test(leaseLabel)
      ? leaseLabel.replace(/\s*\(undo\)$/, ', undone') : leaseLabel);
    function settle(err) {
      self.journalRun = null;
      pass.finish().then(function (line) { if (line) self.msg('INFO', line); });
      lease.release();
      self.setState('listing');
      self.progress(self.progressText());
      if (err) {
        self.msg('ERROR', 'Nothing was written: ' +
          (err && err.message ? err.message : String(err)));
      } else say();
      handRenames(self);
      if (self.sourceSet) {
        self.rereadSet(self.sourceSet).then(null, function (e) {
          self.msg('WARN', 'The set could not be read again, so its score is as it was: ' +
            (e && e.message ? e.message : String(e)));
        });
      }
    }
    Promise.resolve().then(function () { return before ? before() : null; })
      .then(function () { return self.writeAll(jobs, build, verb, lease); })
      .then(function () { settle(null); },
        function (err) { settle(err || new Error('unknown failure')); });
  };

  Run.prototype.go = function () {
    if (this.state !== 'listing') return;
    var self = this, task = this.task;
    // Read before the state change: mid-write every box is disabled, and a selection
    // has to be what the user saw at the moment of the press.
    var jobs = this.tickedJobs();
    this.setState('writing');
    this.stopped = false;
    this.msg('INFO', 'Writing ' + plural(jobs.length, task.planUnit || 'scene') + '.');
    this.writeThen(function () {
      return refreshLocks(self).then(function () { return task.prepare ? task.prepare(self, jobs) : null; });
    }, jobs, task.writeInput, task.verb, task.leaseLabel, function () {
        self.msg('INFO', 'Done: ' + plural(self.written, task.planUnit || 'scene') + ' ' + task.verb +
          (self.failed ? ', ' + plural(self.failed, 'failure') : '') +
          (self.stopped ? ' (stopped early; what was written stays written, and Undo takes ' +
            'back exactly that)' : '') + '.');
      });
  };

  Run.prototype.undo = function () {
    if (this.state !== 'listing') return;
    var self = this, task = this.task;
    // One put-back per scene and field: where two Proceeds wrote the same field, the oldest
    // `had` is what it held before either, and sending both - ten at a time - let the server
    // apply them in either order. The newer ones leave `changes` here: once the oldest is put
    // back they have nothing left to undo, and while it is not, they are no way back. The
    // kept one remembers the newest (`newer`): what the field holds now, which Undo History
    // and a rename's hand-off name as the value put back from. A relation job (`tag_ids`,
    // `*_remove`) undoes by its own delta, so each one stays.
    var seen = {};
    this.changes = this.changes.filter(function (job) {
      if (!hasOwn(job, 'had') || /_ids$|_remove$/.test(job.kind || '')) return true;
      var k = job.id + '|' + (job.kind || '') + '|' + (job.input || job.field || '');
      if (seen[k]) { seen[k].newer = job; if (job.adds && job.adds.length) seen[k].laterAdds = true; job.inChanges = false; return false; }
      seen[k] = job;
      return true;
    });
    var jobs = this.changes.slice().reverse();
    this.setState('undoing');
    this.stopped = false;
    this.msg('INFO', 'Putting back what ' + plural(jobs.length, this.task.planUnit || 'scene') +
      ' held before.');
    this.written = 0;
    this.failed = 0;
    // `changes` is emptied a scene at a time by the write itself rather than upfront, so
    // a stopped or failed reversal still knows what it did not reach. Empty at the end
    // means back to a listing nobody has used, and Apply N Changes offers the same jobs again.
    this.writeThen(function () { return refreshLocks(self); }, jobs, task.undoInput, 'put back',
      task.leaseLabel + ' (undo)',
      function () {
        lockedUndoSaid(self);
        self.msg('INFO', 'Undone: ' + plural(self.written, task.planUnit || 'scene') + ' put back' +
          (self.failed ? ', ' + plural(self.failed, 'failure') : '') +
          (self.stopped ? ' (stopped early; what was put back stays put back)' : '') + '.');
        self.written = 0;
      });
  };

  // Batched so the log and the counters stay live on a long run, and so a failure is one
  // scene rather than the whole plan. The lease is renewed per batch rather than taken
  // once for the lot: what a crashed tab leaves behind is one batch, not the run.
  Run.prototype.writeAll = function (jobs, build, verb, lease) {
    var self = this;

    function batch(i) {
      if (i >= jobs.length || self.stopped) return Promise.resolve();
      lease.renew();
      var slice = jobs.slice(i, i + WRITE_CHUNK);
      return Promise.all(slice.map(function (job) {
        // The builder runs inside the promise so a throw in it is this job's failure,
        // logged like a refused write, rather than an exception out of the click.
        var req = null;
        return Promise.resolve().then(function () {
          req = build(job, self);
          return gqlRequest(req.query, req.variables);
        }).then(function () {
          self.written++;
          self.dirty = true;
          var forward = verb === self.task.verb, last = forward ? job : job.newer || job;
          // The forward input is kept on the job, so its undo is recorded against it
          // without calling a builder a second time.
          if (self.journalRun && req && req.variables && req.variables.input) {
            var sent = req.variables.input, back = null;
            if (forward) {
              job.journalSent = sent;
              try { back = self.task.undoInput(job, self, true); } catch (e) { back = null; }
              back = back && back.variables ? back.variables.input : null;
            } else {
              back = last.journalSent || null;
            }
            // A cover goes both ways as the bytes read from Stash (`readCover`), which Core records
            // while Record Pictures is on; stash-ids taken off or put back (a partial migrated) are recorded too.
            self.journalRun.add('scenes', job.id, job.title || '', sent, back || {}, { pictures: job.kind === 'cover_image',
              stashIds: !!(sent.stash_ids || (back && back.stash_ids)) });
          }
          // `inChanges` says it is in `changes` without searching it: the footer asked once per line, per click
          // (review 2026-11-02: seconds a click at 100,000 lines).
          if (forward) { self.changes.push(job); job.inChanges = true; } else {
            delete job.newer;
            var ix = self.changes.indexOf(job);
            if (ix >= 0) self.changes.splice(ix, 1);
            job.inChanges = false;
          }
          // A title written is a rename, and so is one put back - see `handRenames`.
          if (job.kind === 'set' && job.input === 'title') {
            var was = job.had == null ? '' : String(job.had), now = last.value == null ? '' : String(last.value);
            (self.renamed = self.renamed || []).push({ id: job.id, from: forward ? was : now, to: forward ? now : was });
            // The renumber box re-plans from the last scan: it has to start from the
            // title this write left, not the one the scan read. By id through an index
            // built once per scan: a search of every set per write was quadratic, 18
            // minutes for Rename Variants on the memory tool's library.
            if (self.scannedSets) {
              if (self.scannedIndexOf !== self.scannedSets) {
                self.scannedIndexOf = self.scannedSets;
                self.scannedIndex = {};
                self.scannedSets.forEach(function (set) {
                  set.scenes.forEach(function (sc) {
                    (self.scannedIndex[String(sc.id)] = self.scannedIndex[String(sc.id)] || []).push(sc);
                  });
                });
              }
              (self.scannedIndex[String(job.id)] || []).forEach(function (sc) { sc.title = forward ? now : was; });
            }
          }
          self.msg('INFO', [ref('scenes', job.id, job.title + ' [' + job.id + ']'), ': ' + verb + '.']);
        }, function (e) {
          self.failed++;
          self.msg('ERROR', [ref('scenes', job.id, job.title + ' [' + job.id + ']'), ': ' +
            (e && e.message ? e.message : String(e))]);
        });
      })).then(function () {
        self.progress(self.progressText());
        return batch(i + WRITE_CHUNK);
      });
    }

    return batch(0);
  };

  // ── Is this script the one Stash has installed? ───────────────────────────
  //
  // Stash serves plugin JS with caching on, so "Reload plugins" cannot replace a script
  // this page already executed. The settings page has this in its heading; a dialog does
  // not, so it asks - and a stale script is refused the write rather than merely warned
  // about, because what it would write is last release's idea of the plan.
  function checkStale(run) {
    C.installedVersion(PLUGIN_ID, 'SVRPluginVersion')
      .then(function (installed) {
        if (!installed || installed === PLUGIN_VERSION) return;
        run.stale = true;
        run.staleEl.textContent = '⚠ This page is still running ' + PLUGIN_SHORT_NAME + ' ' +
          PLUGIN_VERSION + ', but ' + installed + ' is installed. Press Ctrl+Shift+R ' +
          '(⌘+Shift+R on a Mac) and open this again: nothing will be written until you do.';
        staleReloadButton(run.staleEl);
        run.show(run.staleEl, true);
        run.syncFooter();
      });
  }

  // ── The two tasks ─────────────────────────────────────────────────────────

  var MIGRATE_TASK = {
    title: 'Migrate Variant Stash-IDs',
    legend: 'One line per scene: whether it is full-duration or partial-duration, the scene ' +
      'with its id in brackets, and the value its custom field will hold. A ' +
      'partial-duration scene also has its stash-ids removed, which is what the migration ' +
      'is for; a full-duration one keeps them.',
    nothing: 'Nothing found to migrate.',
    scanNoun: 'tagged scene',
    planNoun: 'to migrate',
    leaseLabel: 'Variant stash-id migration',
    undoTip: '# Put back the custom field and the stash-ids of every scene this dialog wrote\n' +
      'Only what it wrote, and only while it stays open.',
    verb: 'migrated',
    begin: migrateBegin,
    nowLabel: function () { return 'Migrate Now'; },
    selectAll: true,
    nowTip: function (job) {
      return job.role === 'pl' ? '# Write the field and take the stash-ids off this partial-duration scene now\nThe same as **Apply N Changes**, for ' +
        'this line alone.' : '# Write the field on this full-duration scene now, its stash-ids kept\nThe same as **Apply N Changes**, for this line alone.';
    },
    kinds: [{ key: 'pl', label: 'Partial: stash-ids to move', tip: 'Partial-duration scenes whose stash-ids go into the field and come off.' },
      { key: 'fl', label: 'Full: field to write', tip: 'Full-duration scenes that get the field and keep their stash-ids.' }],
    kindOf: function (job) { return job.role; },
    jobParts: function (job) {
      return {
        head: (job.role === 'fl' ? ROLES.fl.label : ROLES.pl.label) + '  ',
        cls: 'svr-role-' + job.role,
        tail: '  ' + job.field + ' = ' + job.value.split('\n').join(' + ') +
          (job.kept.length ? '  (' + job.kept.join(', ') + ' kept)' : '') + (job.clear ? '  (stash-ids removed)' : ''),
      };
    },
    writeInput: function (job) {
      return { query: SCENE_UPDATE, variables: { input: writeInput(job) } };
    },
    // Putting back takes the lines the write added off the field again, or the field off, locked or not.
    // `record`: the inverse Undo History keeps, built at Apply N Changes - no undo yet, so nothing to say.
    undoInput: function (job, run, record) {
      if (!record && (job.adds.length || job.laterAdds)) lockedUndo(run, job, job.field);
      return { query: SCENE_UPDATE, variables: { input: undoInput(job) } };
    },
  };

  // ── The flag task ─────────────────────────────────────────────────────────
  //
  // Keeps one tag - configurable, `FLAG_DEFAULT` by default - in step with the library:
  // on every scene that shares a variant stash-id line with at least one other scene,
  // and off every scene it marks that no longer does. The tag is what makes "show me
  // the scenes offering a choice of variants" one click on Stash's own tag filter; it
  // is not a source of truth, only what the last run of this task found.
  //
  // The matching is the tab's own, deliberately: a scene's lines are its stash-ids as
  // `variantValue` spells them plus whatever its field holds, and two scenes sharing
  // any one line are variants of one work - the same line-level rule the tab's
  // MATCHES_REGEX lookup applies.
  //
  // Three paged passes rather than one query, because there is no OR across criteria:
  // scenes carrying a stash-id, scenes carrying the field, and - so a scene that has
  // lost both is still unflagged - scenes carrying the flag tag itself.
  var FLAG_SCENE_SEL =
    '{ count scenes { id title files { basename } tags { id } custom_fields ' +
    'stash_ids { endpoint stash_id } } }';

  var FLAG_BY_STASHID_QUERY =
    'query SVRFlagScanIds($f: FindFilterType) { findScenes(' +
    'scene_filter: { stash_ids_endpoint: { modifier: NOT_NULL } }, filter: $f) ' +
    FLAG_SCENE_SEL + ' }';
  var FLAG_BY_FIELD_QUERY =
    'query SVRFlagScanField($f: FindFilterType, $field: String!) { findScenes(' +
    'scene_filter: { custom_fields: [{ field: $field, value: [], modifier: NOT_NULL }] }, ' +
    'filter: $f) ' + FLAG_SCENE_SEL + ' }';
  var FLAG_BY_TAG_QUERY =
    'query SVRFlagScanTag($f: FindFilterType, $tags: [ID!]) { findScenes(' +
    'scene_filter: { tags: { value: $tags, modifier: INCLUDES, depth: 0 } }, filter: $f) ' +
    FLAG_SCENE_SEL + ' }';

  function sceneKeys(scene, field) {
    var out = variantValues(scene.stash_ids), seen = {}, i;
    for (i = 0; i < out.length; i++) seen[out[i]] = true;
    splitTerms(customField(scene, field), '\n').forEach(function (v) {
      if (!hasOwn(seen, v)) { seen[v] = true; out.push(v); }
    });
    return out;
  }

  // What the flag task matches a scene on: `sceneKeys`, and each stash-id by itself, whatever box - in a stash-id or a
  // field line, bare or after its host - as the tab's stash-id query matches it (review 2026-11-02: a bare-id line linked a
  // scene in the tab and not in the task). Its own list: `sceneKeys` is what other plugins render a scene's stash-ids from.
  function flagKeys(scene, field) {
    var out = sceneKeys(scene, field);
    uniq((scene.stash_ids || []).map(function (e) { return e && e.stash_id; })
      .concat(splitTerms(customField(scene, field), '\n').map(lineStashId))
      .filter(function (v) { return !!v; })).forEach(function (id) { out.push('id:' + id); });
    return out;
  }

  // One pass of the scan: pages through one query, collecting scenes not already seen
  // by an earlier pass. `total` is left alone - the three counts overlap, so there is
  // no honest denominator and the progress line counts scenes rather than promising one.
  function flagScanPass(run, query, vars, seen, scenes, keep) {
    function page(p) {
      var v = { f: { page: p, per_page: READ_PAGE, sort: 'id', direction: 'ASC' } }, k;
      for (k in vars) if (hasOwn(vars, k)) v[k] = vars[k];
      return gqlRequest(query, v).then(function (data) {
        var got = ((((data || {}).findScenes) || {}).scenes) || [];
        got.forEach(function (sc) {
          if (hasOwn(seen, String(sc.id))) return;
          seen[String(sc.id)] = true;
          scenes.push(keep ? keep(sc) : sc);
          run.scanned++;
        });
        // A task that can say more about what it has read so far says it here, before
        // the counters are drawn - the review task counts the sets in what has landed,
        // which is the number its whole listing is about.
        if (run.afterPage) run.afterPage(scenes);
        run.progress(run.progressText());
        if (run.stopped || got.length < READ_PAGE) return null;
        return page(p + 1);
      });
    }
    return page(1);
  }

  // The flag tag as the library holds it, by the configured name or an alias of it - exact, never descendants: the flag is
  // one machine-kept tag, and a scene wearing a child of it is not wearing it.
  // None under the configured name: the tag may be wearing a default this shipped
  // with before, or be known only by the alias this plugin gives it - either way it
  // is this plugin's own tag, and a twin could not carry that alias. Apply N Changes renames
  // it rather than creating one. Live: the default's respelling reached the setting
  // and not the tag, and every Apply N Changes failed on the alias.
  // COMPAT: the flag tag still under a legacy default name (since Scene Variants 1.17.1);
  // remove when `LEGACY_FLAG_DEFAULTS` goes, keeping the alias lookup.
  function flagTagIn(tags, name) {
    var hits = tagsMatchingName(tags, name), legacy = null;
    if (!hits.length) LEGACY_FLAG_DEFAULTS.concat([FLAG_TAG_ALIAS]).forEach(function (old) {
      if (!legacy) legacy = tagsMatchingName(tags, old)[0] || null;
    });
    return { id: hits.length ? String(hits[0].id) : legacy ? String(legacy.id) : null, rename: legacy ? legacy.name : null, hits: hits };
  }

  // The same on a run, said in its log: what `flagPrepare` creates or renames at Apply N Changes.
  function flagTagFor(run, tags, name) {
    // Unread is not "none": planning a create here is how a blip makes a second flag tag.
    if (tags.unread) {
      throw new Error('the tag list could not be read (' + tags.unread + '), so whether "' +
        name + '" exists is unknown, and nothing is planned rather than a second one created. ' +
        'Rescan to try again');
    }
    var t = flagTagIn(tags, name), hits = t.hits;
    run.flagTagId = t.id;
    run.flagRename = t.rename;
    run.flagTagName = name;
    if (hits.length > 1) {
      run.msg('WARN', [plural(hits.length, 'tag') + ' answer to "' + name + '"; using ',
        ref('tags', hits[0].id, '"' + hits[0].name + '" [' + hits[0].id + ']'), '.']);
    }
    if (!run.flagTagId) {
      run.msg('INFO', 'No tag named "' + name + '" exists yet; Apply N Changes will create it.');
    } else if (run.flagRename) {
      run.msg('INFO', ['No tag named "' + name + '" exists yet, but ', ref('tags', run.flagTagId, '"' + run.flagRename + '" [' +
        run.flagTagId + ']'), ' is this plugin\'s flag tag under an earlier name; Apply N Changes will ' +
        'rename it, and every scene wearing it keeps it.']);
    }
  }

  // What the flag's plan reads of a scene: a few strings, so a library-wide scan keeps those rather than each scene's tags
  // and every custom field.
  function flagFacts(sc, field, flagId) {
    return { id: sc.id, name: sceneName(sc), whole: sceneName(sc, true), file: !sc.title && !!C.entityFile(sc), keys: flagKeys(sc, field),
      flagged: !!flagId && (sc.tags || []).some(function (t) { return String(t.id) === flagId; }) };
  }

  // What the flag tag should change over `scenes` (`flagFacts`), in their order: a job where a scene's flag disagrees with
  // whether another of them shares one of its lines, and `{ cand }` for the flagged one with no line at all.
  function flagPlan(scenes) {
    // Which scenes share a line: ids per line, then each scene's partners are the
    // union over its lines minus itself.
    var byKey = {}, out = [];
    scenes.forEach(function (sc) {
      sc.keys.forEach(function (k) { (byKey[k] = byKey[k] || []).push(String(sc.id)); });
    });
    scenes.forEach(function (sc) {
      var id = String(sc.id), partners = {}, n = 0;
      sc.keys.forEach(function (k) {
        byKey[k].forEach(function (other) {
          if (other !== id && !hasOwn(partners, other)) { partners[other] = true; n++; }
        });
      });
      // A flagged scene with no evidence at all is not unflagged by machine: the
      // flag is either left over or the user's own "group these" mark, and the
      // two are indistinguishable from here. Listed as a [GROUP?] candidate and
      // decided by the buttons instead.
      if (sc.flagged && !sc.keys.length) { out.push({ cand: { id: id, title: sc.name, whole: sc.whole, file: sc.file } }); return; }
      if (!!sc.flagged === (n > 0)) return;
      out.push({ id: id, title: sc.name, whole: sc.whole, file: sc.file, flag: n > 0, others: n });
    });
    return out;
  }

  function flagBegin(run) {
    return Promise.all([writeSettings(), tagTree()]).then(function (both) {
      var s = both[0];
      var field = fieldName(s), name = flagTagName(s);
      run.field = field;
      flagTagFor(run, both[1], name);
      run.msg('INFO', 'Looking for every scene that shares a stash-id or a "' + field +
        '" line with another scene, to put "' + name + '" on exactly those.');
      var seen = {}, scenes = [];
      // What the plan reads of a scene, taken as its page lands: the scene as read is
      // not kept, so the scan holds a few strings per scene rather than its tags and
      // every custom field.
      var keep = function (sc) { return flagFacts(sc, field, run.flagTagId); };
      return flagScanPass(run, FLAG_BY_STASHID_QUERY, {}, seen, scenes, keep)
        .then(function () {
          return run.stopped ? null
            : flagScanPass(run, FLAG_BY_FIELD_QUERY, { field: field }, seen, scenes, keep);
        })
        .then(function () {
          return (run.stopped || !run.flagTagId) ? null
            : flagScanPass(run, FLAG_BY_TAG_QUERY, { tags: [run.flagTagId] }, seen, scenes, keep);
        })
        .then(function () {
          if (run.stopped) return null;
          // How many sets, not only how many scenes: connected components over shared
          // lines, counted where they hold two or more - `variantSetsOf`, over the lines
          // the scan kept. The count goes in the log - the tag cannot carry it, and the
          // listing is where a number is worth a glance.
          var setCount = variantSetsOf(scenes, null, function (sc) { return sc.keys; }).length;
          flagPlan(scenes).forEach(function (job) {
            if (job.cand) { run.candLine(job.cand); return; }
            run.jobs.push(job);
            run.jobLine(job);
          });
          // After the listing, not before it: this is the summary, and the log scrolls
          // to its newest line - a count printed first is off the top of a long plan
          // the moment the plan lands, and past the render cap it is not even in the
          // DOM any more. Last is the one position a summary is guaranteed to be read
          // in.
          run.msg('INFO', plural(setCount, 'multi-variant set') + ' detected in the library.');
          if (run.candidates.length) {
            run.msg('INFO', plural(run.candidates.length, 'scene carries', 'scenes carry') +
              ' the flag with no stash-id and no "' + field + '" value - tagged by hand ' +
              'to make a set, or left over from evidence since removed. Tick the ones ' +
              'that belong together and press Create Variant Group, or Remove Tag for ' +
              'the leftovers.');
          }
          if (!run.jobs.length && !run.candidates.length) {
            run.msg('INFO', 'Nothing to change: the flag tag already marks exactly the ' +
              'scenes that have another variant.');
          }
          return null;
        });
    });
  }

  // What the created tag carries, beyond its name. The whole input shape is the one
  // CustomFieldsBulkEditor's store tag already creates live - description, aliases,
  // ignore_auto_tag and a plain custom-fields map are all TagCreateInput fields there.
  //
  // The two marks are other plugins' vocabularies, written the way each reads them:
  // CFBE's hide-from-add-lists mark is value-read (`isMarked`, where 0 is present but
  // off - the key is there for the user to flip on without retyping the name), and the
  // do-not-propagate mark is presence-read in MPTTS (the value is never inspected), so
  // 1 simply says what it means. No parents: the tag is an orphan by design - a
  // machine-kept flag filed under anything would put the hierarchy plugins in play.
  var FLAG_TAG_ALIAS = 'GTTx Multiple Variants';
  var FLAG_TAG_DESCRIPTION = '[Personal∙Tag] ᝯㄝₓ Scene Variants - This scene was ' +
    'associated with at least another variant during the last Flag Variants task run. ' +
    'Re-Run Flag Variants task to update entire library.';

  function flagTagCreateInput(name) {
    var marks = {};
    if (NAMES.cfbeHide) marks[NAMES.cfbeHide] = 0;
    if (NAMES.ptpExclude) marks[NAMES.ptpExclude] = 1;
    return { name: name, description: FLAG_TAG_DESCRIPTION, aliases: [FLAG_TAG_ALIAS],
      ignore_auto_tag: true, custom_fields: marks };
  }

  // The tag is created on Apply N Changes, never by the scan - a scan is a read - and a failure
  // here rejects the whole write, leaving a listing nobody has acted on.
  function flagPrepare(run) {
    if (run.flagTagId && !run.flagRename) return null;
    if (run.flagRename) {
      return gqlRequest('mutation SVRRenameTag($input: TagUpdateInput!) ' +
        '{ tagUpdate(input: $input) { id } }', { input: { id: run.flagTagId, name: run.flagTagName } })
        .then(function (data) {
          if (!data || !data.tagUpdate) {
            throw new Error('the tag "' + run.flagRename + '" could not be renamed to "' +
              run.flagTagName + '"');
          }
          run.msg('INFO', ['Renamed the tag ', ref('tags', run.flagTagId, '"' + run.flagRename + '" [' + run.flagTagId + ']'), ' to ' +
            tagQuoted(run.flagTagName, run.flagTagId) + '. Undo leaves the name.']);
          run.flagRename = null;
          _tagsAt = 0;   // the cached tree still says the old name
        });
    }
    return gqlRequest('mutation SVRCreateTag($input: TagCreateInput!) ' +
      '{ tagCreate(input: $input) { id } }', { input: flagTagCreateInput(run.flagTagName) })
      .then(function (data) {
        var t = (data || {}).tagCreate;
        if (!t || !t.id) throw new Error('the tag "' + run.flagTagName + '" could not be created');
        run.flagTagId = String(t.id);
        _tagsAt = 0;   // the cached tree has no such tag: a Rescan planned a second create
        run.msg('INFO', ['Created the tag ', ref('tags', t.id, '"' + run.flagTagName + '" [' + t.id + ']'), ' - an ' +
          'orphan, ignored by auto-tagging, marked never-propagate, with the alias "' +
          FLAG_TAG_ALIAS + '". Undo takes it off the scenes and leaves the tag itself ' +
          'in place.']);
      });
  }

  var BULK_TAG_MUTATION =
    'mutation SVRFlagWrite($input: BulkSceneUpdateInput!) { bulkSceneUpdate(input: $input) { id } }';

  // ADD / REMOVE rather than a full tag_ids replace, so a tag somebody put on the scene
  // between the scan and the press is not clobbered - the mutation names only the flag.
  // The inverse is the opposite mode, and both are idempotent on the server, which is
  // what lets a stopped undo be pressed again.
  function flagInput(job, run, add) {
    return { query: BULK_TAG_MUTATION, variables: { input: {
      ids: [job.id], tag_ids: { ids: [run.flagTagId], mode: add ? 'ADD' : 'REMOVE' },
    } } };
  }

  var FLAG_TASK = {
    title: 'Flag Variants',
    goLabel: '[Flag]/[Unflag]: ',
    legend: 'One line per scene: FLAG where the tag goes on, because at least one other ' +
      'scene shares one of its variant stash-id lines, and UNFLAG where it comes off, ' +
      'because none does any more. Only the flag tag moves; nothing else on the scene ' +
      'is touched. A scene carrying the flag with no stash-id and no field value is a ' +
      'GROUP? line with a checkbox instead - either you tagged it yourself to say ' +
      '"these are variants", or its flag outlived the evidence. Tick the ones that ' +
      'belong together and Create Variant Group writes one shared variant set ID ' +
      'into their field; Remove Tag takes the flag off the ticked leftovers.',
    nothing: 'Nothing to flag or unflag.',
    scanNoun: 'scene',
    planNoun: 'to flag or unflag',
    leaseLabel: 'Variant flagging',
    undoTip: '# Put the flag tag back the way it was on every scene this dialog wrote\n' +
      'Only what it wrote, and only while it stays open.',
    verb: 'updated',
    begin: flagBegin,
    prepare: flagPrepare,
    nowLabel: function (job) { return job.flag ? 'Flag' : 'Unflag'; },
    selectAll: true,
    nowTip: function (job) {
      return '# ' + (job.flag ? 'Put the flag tag on this scene now' : 'Take the flag tag off this scene now') + '\nThe same as **Apply N Changes**, for this ' +
        'line alone.';
    },
    kinds: [{ key: 'flag', label: 'Flag', tip: 'Scenes sharing a variant stash-id line with another scene, the flag to go on.' },
      { key: 'unflag', label: 'Unflag', tip: 'Flagged scenes no other scene shares a line with any more, the flag to come off.' },
      { key: 'cand', label: 'Group?', tip: 'Flagged scenes with no stash-id and no field value: your own "group these", or a leftover.' }],
    kindOf: function (item) { return item.job ? 'cand' : item.flag ? 'flag' : 'unflag'; },
    jobParts: function (job) {
      if (!job.flag) {
        return { head: '[UNFLAG]  ', cls: 'svr-op-unflag',
          tail: '  no other scene shares its ids' };
      }
      // The count in its own color - blue for exactly one partner, the highlight for a real
      // choice - so a listing of hundreds scans by number. `tail` carries the same
      // words as text for the log.
      var word = '  shares its ids with ';
      var rest = plural(job.others, 'other scene').replace(/^\d+/, '');
      return { head: '[FLAG]    ', cls: 'svr-op-flag',
        tail: word + job.others + rest,
        tailParts: [{ text: word },
          { text: String(job.others), cls: job.others > 1 ? 'svr-num-many' : 'svr-num-one' },
          { text: rest }] };
    },
    // Three job shapes through one pair of builders: the scan's FLAG/UNFLAG, and the
    // two things a candidate button can do to a scene. A group write is a sceneUpdate
    // on the custom field - the candidates carry no value by definition, so the exact
    // inverse is removing the field, not restoring one.
    writeInput: function (job, run) {
      if (job.kind === 'group') {
        var input = { id: job.id, custom_fields: { partial: {} } };
        input.custom_fields.partial[job.field] = job.value;
        return { query: SCENE_UPDATE, variables: { input: input } };
      }
      if (job.kind === 'untag') return flagInput(job, run, false);
      return flagInput(job, run, job.flag);
    },
    // `record`: the inverse Undo History keeps, built at Apply N Changes - no undo yet, so nothing to say (review 2026-11-10).
    undoInput: function (job, run, record) {
      if (job.kind === 'group') {
        if (!record) lockedUndo(run, job, job.field);
        return { query: SCENE_UPDATE, variables: { input:
          { id: job.id, custom_fields: { remove: [job.field] } } } };
      }
      if (job.kind === 'untag') return flagInput(job, run, true);
      return flagInput(job, run, !job.flag);
    },
  };

  // ── Migrate & Flag Variants: the two tasks, for one set ───────────────────
  //
  // What the two tasks above do for the library, for the set of the scene the user is on: opened from the Variants tab,
  // which shows its button only while the set needs it, and from the Variant Set Joined notice. One listing - the
  // migrations, then the flag's changes - one Apply N Changes and one Undo; each job is planned, written and put back by the
  // task it comes from, so the two can never disagree with it.
  var SETUP_TASK_NAME = 'Migrate & Flag Variants...';

  // What one set still needs written, from a strict lookup of it (`findVariants`): each member's migration, as `planScene`
  // plans it, then the flag's changes over the members alone. The flag only ever goes on: in a set every member shares a
  // line with the viewed scene, and a scene left alone wearing the flag stays the Flag task's to unflag, from the whole
  // library. A scene with no variant is planned too, its own migration alone (the user, 2026-11-30: "Why I cannot do a
  // Micgrate and Flag Variant on single file? I think it should be offerred if the Full Duration or Partial flagged").
  // Nothing where the answer is not whole - a lookup or its field half failed, the tag list unread - or is a looser
  // match: unknown is not "nothing to do".
  function setupJobs(found) {
    if (!found || !found.self || found.failed || found.partial || found.byTitle || found.byPerformers || !found.flag) return [];
    var members = [found.self].concat(found.rows.map(function (r) { return r.scene; }));
    return members.map(function (sc) { return planScene(sc, found.matchers, found.field); })
      .concat(flagPlan(members.map(function (sc) { return flagFacts(sc, found.field, found.flag.id); })))
      .filter(function (j) { return !!j && !j.cand && j.flag !== false; });
  }

  function setupBegin(run) {
    return Promise.all([writeSettings(), tagTree(), fieldLocks()]).then(function (r) {
      var s = r[0], field = run.field = fieldName(s);
      run.locks = r[2];
      flagTagFor(run, r[1], flagTagName(s));
      // Read again rather than taken off the tab: this is the read a write is planned from.
      return findVariants(run.scope || {}).then(function (found) {
        if (found.failed || found.partial) {
          throw new Error('this scene\'s variants could not be read in full, so nothing is planned from half a set. ' +
            'Rescan to try again');
        }
        if (found.conflict) run.msg('WARN', found.conflict);
        var members = found.self ? [found.self].concat(found.rows.map(function (x) { return x.scene; })) : [];
        run.scanned = run.total = members.length;
        members.forEach(function (sc) { warnDrift(run, sc, field); });
        setupJobs(found).forEach(function (job) {
          run.jobs.push(job);
          run.jobLine(job);
        });
        if (!run.jobs.length) {
          run.msg('INFO', found.self && found.rows.length ? 'Nothing to migrate or flag: the "' + field + '" custom field and the "' +
            run.flagTagName + '" tag already record this set.' : found.self ? 'Nothing to migrate: this scene has no variant here, and the "' +
            field + '" custom field already records it.' : found.why || 'This scene has no variants.');
        }
        return null;
      });
    });
  }

  function setupOf(job) { return hasOwn(job, 'role') ? MIGRATE_TASK : FLAG_TASK; }

  var SETUP_TASK = {
    title: 'Migrate & Flag Variants',
    legend: 'For this scene\'s variant set alone - or this scene alone, where it has no variant here - what Migrate Variant Stash-IDs and Flag Variants list for the whole ' +
      'library. First one line per scene to migrate: whether it is full-duration or partial-duration, the scene with its ' +
      'id in brackets, and the value its custom field will hold - a partial-duration scene also has its stash-ids ' +
      'removed, a full-duration one keeps them. Then FLAG where the flag tag goes on a scene of the set that lacks it. ' +
      'Nothing else on a scene is touched, and no flag comes off: that stays Flag Variants\' own, from the whole library.',
    nothing: 'Nothing to migrate or flag.',
    scanNoun: 'scene',
    planNoun: 'to write',
    planUnit: 'change',
    leaseLabel: 'Variant set migration and flagging',
    undoTip: '# Put back the custom field, the stash-ids and the flag tag of every scene this dialog wrote\n' +
      'Only what it wrote, and only while it stays open.',
    verb: 'updated',
    begin: setupBegin,
    // The page's own queries are asked again when a run that wrote closes (`refetchPage`): it writes the scene the page shows.
    page: true,
    // Asked at the write too, not only where the button is drawn: the notice opens over the Edit form.
    prepare: function (run, jobs) {
      if (C.formUnsaved()) {
        throw new Error('this page\'s Edit form holds unsaved edits. Save or Cancel them first: a Save after this write ' +
          'would put the form\'s values back over it');
      }
      return jobs.some(function (j) { return j.flag; }) ? flagPrepare(run) : null;
    },
    nowLabel: function (job) { return setupOf(job).nowLabel(job); },
    selectAll: true,
    nowTip: function (job) { return setupOf(job).nowTip(job); },
    kinds: MIGRATE_TASK.kinds.concat(FLAG_TASK.kinds.slice(0, 1)),
    kindOf: function (job) { return setupOf(job).kindOf(job); },
    jobParts: function (job) { return setupOf(job).jobParts(job); },
    writeInput: function (job, run) { return setupOf(job).writeInput(job, run); },
    undoInput: function (job, run, record) { return setupOf(job).undoInput(job, run, record); },
  };

  // ── Join as Variant ───────────────────────────────────────────────────────
  //
  // The follow-up to the pane's Widen list (the user, 2026-11-30, of it: "There is no possible follow up action"): the row's scene
  // and the viewed one made to name the same work by a shared line in the variant field, so the strict lookup finds them from
  // then on. Both are read again by id, here: the row is as old as the tab. The line: the viewed scene's (its stash-ids, its
  // field) onto the row's scene; where it has none, the row's scene's onto it - a promo joining its full scene; where neither
  // has one, a new pseudo line on both, as Create Variant Group writes one. Lines are only added - the migration's job with
  // nothing cleared, so the write and its exact inverse are that task's.
  var JOIN_TASK_NAME = 'Join as Variant...';
  var JOIN_READ = 'query SVRJoinRead($ids: [ID!]) { findScenes(ids: $ids, filter: { per_page: -1 }) ' +
    '{ scenes { id title files { basename } custom_fields stash_ids { endpoint stash_id } } } }';
  function joinJob(sc, field, lines) {
    var had = customField(sc, field), kept = splitTerms(had, '\n'), adds = lines.filter(function (v) { return kept.indexOf(v) === -1; });
    return !adds.length ? null : { id: String(sc.id), title: nameOr(sc), role: 'join', field: field, value: kept.concat(adds).join('\n'),
      kept: kept, adds: adds, had: had == null ? null : String(had), clear: false, stashIds: [] };
  }
  // Whether two scenes are variants already, as the lookups match them (`flagKeys`).
  function sharesKey(a, b) { return a.some(function (k) { return b.indexOf(k) !== -1; }); }
  function joinBegin(run) {
    var ids = [String((run.scope || {}).id), String((run.scope || {}).target)];
    return Promise.all([writeSettings(), fieldLocks()]).then(function (r) {
      var field = run.field = fieldName(r[0]);
      run.locks = r[1];
      return gqlRequest(JOIN_READ, { ids: ids }).then(function (data) {
        var by = {};
        ((((data || {}).findScenes) || {}).scenes || []).forEach(function (o) { by[String(o.id)] = o; });
        var self = by[ids[0]], other = by[ids[1]];
        // Unknown is not "no line": a pseudo line is never written over a scene that could not be read.
        if (!self || !other || ids[0] === ids[1]) throw new Error('the two scenes could not both be read, so nothing is planned. Rescan to try again');
        run.scanned = run.total = 2;
        var who = function (sc) { return ref('scenes', sc.id, quotedOr(sc) + ' [' + sc.id + ']'); };
        if (sharesKey(flagKeys(self, field), flagKeys(other, field))) {
          run.msg('INFO', ['Nothing to join: ', who(other), ' already shares a stash-id or a "' + field + '" line with this scene.']);
          return null;
        }
        var mine = sceneKeys(self, field), theirs = sceneKeys(other, field), jobs;
        if (mine.length) {
          jobs = [joinJob(other, field, mine)];
          if (theirs.length) {
            run.msg('WARN', [who(other), ' already names a work of its own ('].concat(listParts(theirs.map(fieldLinePart)), ['). Proceeding keeps ' +
              'that and adds this scene\'s, so it is in both sets and the two read as one; leave it if they are not the same work.']));
          }
        } else if (theirs.length) {
          jobs = [joinJob(self, field, theirs)];
        } else {
          var line = pseudoStashId();
          run.msg('INFO', 'Neither scene carries a stash-id or a "' + field + '" line, so a new line names the set: ' + line + ', on both.');
          jobs = [joinJob(self, field, [line]), joinJob(other, field, [line])];
        }
        jobs.forEach(function (job) { if (job) { run.jobs.push(job); run.jobLine(job); } });
        return null;
      });
    });
  }
  var JOIN_TASK = {
    title: 'Join as Variant',
    legend: 'Makes this scene and the one you picked variants of one work. One line per scene written: the scene with its id in ' +
      'brackets, and the value its variant custom field will hold - the other scene\'s line added to it, and every line it holds ' +
      'kept. No stash-id and no tag is touched: Migrate & Flag Variants lists what the set needs after it.',
    nothing: 'Nothing to join.',
    scanNoun: 'scene',
    planNoun: 'to write',
    planUnit: 'change',
    leaseLabel: 'Variant join',
    undoTip: '# Put back the custom field of every scene this dialog wrote\nOnly what it wrote, and only while it stays open.',
    verb: 'joined',
    begin: joinBegin,
    page: true,
    prepare: function () {
      if (C.formUnsaved()) {
        throw new Error('this page\'s Edit form holds unsaved edits. Save or Cancel them first: a Save after this write ' +
          'would put the form\'s values back over it');
      }
      return null;
    },
    nowLabel: function () { return 'Join Now'; },
    selectAll: true,
    nowTip: function () { return '# Add the line to this scene\'s field now\nThe same as **Apply N Changes**, for this line alone.'; },
    kinds: [{ key: 'join', label: 'Join: field line to add', tip: 'Scenes whose variant custom field gains the line the two then share.' }],
    kindOf: function () { return 'join'; },
    jobParts: function (job) {
      return { head: 'Join  ', cls: 'svr-role-none',
        tail: '  ' + job.field + ' = ' + job.value.split('\n').join(' + ') + (job.kept.length ? '  (' + job.kept.join(', ') + ' kept)' : '') };
    },
    writeInput: function (job) { return MIGRATE_TASK.writeInput(job); },
    undoInput: function (job, run, record) { return MIGRATE_TASK.undoInput(job, run, record); },
  };

  // ── The synchronize task ──────────────────────────────────────────────────
  //
  // Opened from the Variants pane, never from Settings - Tasks: it pushes *this*
  // scene's values to its variants, and only the scene page knows which scene that is.
  // The direction is the whole design - the scene the user is standing on is the
  // source, so there is no "which of the selected wins" question to invent an answer
  // to.
  //
  // One job per attribute per variant, each a checkbox line, ticked by default except
  // titles. Scalars are replaces, listed old -> new; tags and performers are ADDs and
  // never removes, so whatever makes a variant deliberately different survives a
  // Apply N Changes with everything ticked. The dimension tags (full-duration, partial-duration
  // and everything under them) and the flag tag are never pushed at all: they are what
  // makes a variant a variant, and the flag is the flag task's to keep.
  //
  // Groups ride at the source's own `scene_index`: variants are the same work, so a
  // variant added to a group belongs at the same position in it. Membership is what is
  // compared - a shared group whose index differs is not listed. The write is the
  // whole `groups` list through `sceneUpdate`, like URLs (`SceneUpdateInput.groups`
  // has no ADD mode), so a save that removed a group folds into the same line as the
  // adds rather than a second write clobbering the first.
  var SYNC_TASK_NAME = 'Synchronize Variants...';

  // The writable half of the delta's attribute list: how each field is compared for
  // the listing (same shape as `ATTRS`) and which `SceneUpdateInput` field carries it.
  var ALT_INPUT = 'alt_titles', ALTS_INPUT = 'alt_studios', ALT_OFF_INPUT = 'alt_titles_off', CF_INPUT_FIELD = {};
  CF_INPUT_FIELD[ALT_INPUT] = ALT_FIELD;
  CF_INPUT_FIELD[ALT_OFF_INPUT] = ALT_OFF_FIELD;
  CF_INPUT_FIELD[ALTS_INPUT] = ALTS_FIELD;
  // ᝯㄝₓ Stash-Box Sync's reviews, through what that plugin lends (`coop().api.StashBoxSync`): its field, reader and writer, and whether
  // a review applies to a scene. Without it, no line.
  var SBS_ID = 'StashBoxSync', REV_FIELD = NAMES.reviewed, REV_INPUT = 'sbs_reviews';
  CF_INPUT_FIELD[REV_INPUT] = REV_FIELD;
  function sbsReviews() { var a = coop().api && coop().api[SBS_ID]; return a && typeof a.reviewApplies === 'function' ? a : null; }
  // A scene's reviews, each with its reason: kept by Stash-Box Sync as a note under the review's value in ᝯㄝₓ Annotator's notes field
  // (`reviewsWithNotes`), else - a Stash-Box Sync from before - in the review itself.
  var NOTES_FIELD = NAMES.notes;
  function reviewsHeld(api, sc) {
    var cf = (sc && sc.custom_fields) || {};
    return typeof api.reviewsWithNotes === 'function' ? api.reviewsWithNotes(cf, sc) : api.reviewsOf(cf[REV_FIELD]);
  }
  // The reviews line as it compares and shows: every review with its reason. Null where the scene holds none.
  function reviewsLine(sc) {
    var api = sbsReviews(), cf = (sc && sc.custom_fields) || {}, v = cf[REV_FIELD];
    if (!api || typeof api.reviewsWithNotes !== 'function') return v == null || v === '' ? null : String(v);
    var t = api.reviewsText(reviewsHeld(api, sc), api.reviewsRest(v));
    return t === '' && (v == null || v === '') ? null : t;
  }
  // An alternate title held with this plugin's postfix beside its form without it - left by versions that carried both - is the
  // wrong one, as an alternate title is recorded without the postfix: taken off (the user, 2026-11-13: "I ended up with both version
  // of the alt-titles on both side ... What it should do is the remove the wrong variant alt-titles from both side in that situation").
  function dropPostfixed(list) {
    var s = settings(), held = {};
    list.forEach(function (t) { held[t.toLowerCase()] = true; });
    return list.filter(function (t) { var b = altBase(t, s).toLowerCase(); return b === t.toLowerCase() || !held[b]; });
  }
  // The spelling a review of an alternate title ends on: the title the variant holds `now` by that spelling, any case, else with or
  // without the postfix; then the one of it the run leaves (`after`), the same way. Null where the variant holds none.
  function titleOn(url, now, after) {
    var s = settings();
    var pick = function (l, u) {
      var lc = String(u).toLowerCase(), b = altBase(u, s).toLowerCase();
      return l.filter(function (t) { return t.toLowerCase() === lc; })[0] || l.filter(function (t) { return altBase(t, s).toLowerCase() === b; })[0] || null;
    };
    var t0 = pick(now, url);
    return t0 ? pick(after, t0) || t0 : null;
  }
  // A review as it goes to `tgt`: as it is where it applies; a Keep of an alternate title on the spelling the variant keeps of it -
  // by its spelling, else with or without this plugin's postfix, any case (`titleOn`; the user, 2026-11-13: "Did you allow the transfer
  // of Keep/Reason between Alt-Titles with '- Promo' difference?", then "Go ahead"); else null. `alts`: the variant's alternate
  // titles now and as the run leaves them.
  // A field's review (`f:`) only where the variant's value is the one of the scene the review is on (`from`) - the same difference from
  // the stash-box, a title by its base - never one the user has not looked at (the user, 2026-11-13: "I still cannot sync the reviewed
  // info from one scene to its promo variant").
  // A Title review on a partial pinned with this plugin's postfix - as an earlier Stash-Box Sync wrote one - on the stash-box's own
  // title, which holds the line on every variant (the user, 2026-11-13: "creating a flip-flop after running Sync SVR then Compare SBS").
  function plainTitleReview(r, on) {
    if (r.sign !== 'f:title' || !on) return r;
    var s = settings(), own = trim(String(on.title || '')), pin = altBase(r.url, s);
    return altBase(own, s) !== own && pin !== trim(r.url) ? Object.assign({}, r, { url: pin }) : r;
  }
  function reviewFor(api, r, tgt, from, alts) {
    if (r.sign === 'title+') {
      // Where it holds on the variant as the run leaves it: never its own title nor the stash-box's (Stash-Box Sync's rule).
      var t = titleOn(r.url, alts.now, alts.after), out = t ? (t === r.url ? r : Object.assign({}, r, { url: t })) : null;
      return out && api.reviewApplies(out, alts.tgtAfter) ? out : null;
    }
    r = plainTitleReview(r, from);
    if (r.sign.slice(0, 2) === 'f:') {
      var input = r.sign.slice(2), s0 = settings(), val = function (sc) {
        var v = sc && sc[input];
        v = v == null ? '' : String(v).trim();
        return input === 'title' ? altBase(v, s0).toLowerCase() : v;
      };
      return val(from) === val(tgt) && api.reviewApplies(r, tgt) ? r : null;
    }
    return api.reviewApplies(r, tgt) ? r : null;
  }
  var SYNC_ATTRS = [
    { key: 'title', label: 'Title', input: 'title' },
    { key: 'date', label: 'Date', input: 'date' },
    // Carried as the date is, where this Stash has one; unread elsewhere, so nothing differs and nothing is written.
    { key: 'production_date', label: 'Production date', input: 'production_date', prod: true },
    { key: 'studio', label: 'Studio', input: 'studio_id',
      raw: function (sc) { return sc.studio ? String(sc.studio.id) : null; },
      show: function (sc) { return sc.studio ? sc.studio.name : ''; } },
    { key: 'rating100', label: 'Rating', input: 'rating100' },
    { key: 'code', label: 'Studio code', input: 'code' },
    { key: 'director', label: 'Director', input: 'director' },
    { key: 'details', label: 'Details', input: 'details' },
    { key: 'organized', label: 'Organized', input: 'organized' },
    // A custom field, locked by default: a variant gets the titles it lacks (`merge`) - the source's, or with a manual run's
    // `altPool` every title the set holds - and loses one only where a save took it off its source (`run.removed`, a save's run). Each spelling is a title of its own (the user, 2026-11-10: "both capitalization
    // remain but on separate variants instead of on all of them"); its own title - any letter case, with or without the postfix - a
    // variant is never given, ᝯㄝₓ Alternate Titles & Studios' rule.
    { key: 'altTitles', label: 'Alternate titles', input: ALT_INPUT, cf: true, field: ALT_FIELD,
      merge: function (src, tgt, run) {
        var l = altTitlesOf(((tgt && tgt.custom_fields) || {})[ALT_FIELD]), mine = {}, own = trim(String(titleAfter(run, src, tgt) || ''));
        if (own) { mine[own.toLowerCase()] = true; mine[altBase(own, settings()).toLowerCase()] = true; }
        // Nor a title kept off the variant - or off the source, whose titles kept off it is given in the same run (the user, 2026-11-22).
        [src, tgt].forEach(function (sc) { altTitlesOf(((sc && sc.custom_fields) || {})[ALT_OFF_FIELD]).forEach(function (t) { mine[t.toLowerCase()] = true; }); });
        (run && run.altPool ? run.altPool : altTitlesOf(((src && src.custom_fields) || {})[ALT_FIELD])).forEach(function (t) {
          if (l.indexOf(t) === -1 && !mine[t.toLowerCase()]) l.push(t);
        });
        var gone = (run && run.removed && run.removed.altTitles) || [];
        return dropPostfixed(l.filter(function (t) { return gone.indexOf(t) === -1; })).join('\n');
      },
      raw: function (sc) { var l = altTitlesOf(((sc && sc.custom_fields) || {})[ALT_FIELD]); return l.length ? l.join('\n') : null; },
      show: function (sc) { return altTitlesOf(((sc && sc.custom_fields) || {})[ALT_FIELD]).join('\n'); },
      // As the drift compares them (`attrValues`): a title `merge` never gives a variant - its own, any case, with or without the postfix.
      lines: function (sc) { return altTitlesOf(((sc && sc.custom_fields) || {})[ALT_FIELD]); },
      has: function (l, t) { return l.indexOf(t) !== -1; },
      can: function (sc) {
        var own = trim(String((sc && sc.title) || '')), no = {};
        if (own) { no[own.toLowerCase()] = true; no[altBase(own, settings()).toLowerCase()] = true; }
        altTitlesOf(((sc && sc.custom_fields) || {})[ALT_OFF_FIELD]).forEach(function (t) { no[t.toLowerCase()] = true; });
        return function (t) { return !no[t.toLowerCase()]; };
      } },
    // The titles kept off a scene, carried as its titles are: a variant gets the ones it lacks - a title wrong for one variant is wrong
    // for the work (the user, 2026-11-22: "(a)"). One taken off a variant by a Drop Review there comes back from a sibling still holding it, as
    // a title taken off in ᝯㄝₓ Alternate Titles & Studios' task does.
    { key: 'altOff', label: 'Alternate titles kept off', input: ALT_OFF_INPUT, cf: true, field: ALT_OFF_FIELD,
      merge: function (src, tgt) {
        var l = altTitlesOf(((tgt && tgt.custom_fields) || {})[ALT_OFF_FIELD]), low = l.map(function (t) { return t.toLowerCase(); });
        altTitlesOf(((src && src.custom_fields) || {})[ALT_OFF_FIELD]).forEach(function (t) { if (low.indexOf(t.toLowerCase()) === -1) { l.push(t); low.push(t.toLowerCase()); } });
        return l.join('\n');
      },
      raw: function (sc) { var l = altTitlesOf(((sc && sc.custom_fields) || {})[ALT_OFF_FIELD]); return l.length ? l.join('\n') : null; },
      show: function (sc) { return altTitlesOf(((sc && sc.custom_fields) || {})[ALT_OFF_FIELD]).join('\n'); },
      lines: function (sc) { return altTitlesOf(((sc && sc.custom_fields) || {})[ALT_OFF_FIELD]); },
      has: function (l, t) { return l.some(function (x) { return x.toLowerCase() === t.toLowerCase(); }); },
      // Every variant can hold every one of them.
      can: function () { return function () { return true; }; } },
    // The alternate studios the same way, by id: a variant gets the studios it lacks - never its own studio - and loses one a save
    // took off its source.
    { key: 'altStudios', label: 'Alternate studios', input: ALTS_INPUT, cf: true, field: ALTS_FIELD,
      merge: function (src, tgt, run) {
        var l = altsOf(((tgt && tgt.custom_fields) || {})[ALTS_FIELD]), own = tgt && tgt.studio ? String(tgt.studio.id) : '';
        altsOf(((src && src.custom_fields) || {})[ALTS_FIELD]).forEach(function (x) {
          var id = altsId(x);
          if (!altsHas(l, x) && !(id && id === own)) l.push(x);
        });
        var gone = (run && run.removed && run.removed.altStudios) || [];
        return l.filter(function (x) { return !altsHas(gone, x); }).join('\n');
      },
      raw: function (sc) { var l = altsOf(((sc && sc.custom_fields) || {})[ALTS_FIELD]); return l.length ? l.join('\n') : null; },
      show: function (sc) { return altsOf(((sc && sc.custom_fields) || {})[ALTS_FIELD]).join('\n'); },
      // As the drift compares them: never the variant's own studio.
      lines: function (sc) { return altsOf(((sc && sc.custom_fields) || {})[ALTS_FIELD]); },
      has: function (l, x) { return altsHas(l, x); },
      can: function (sc) {
        var own = sc && sc.studio ? String(sc.studio.id) : '';
        return function (x) { var id = altsId(x); return !(id && id === own); };
      } },
    // Stash-Box Sync's reviews (the user, 2026-11-12: "Could SVR synchronize the reasons that match?", "Go ahead"): a variant gets each
    // review it lacks that applies to it - a Keep on what it has, a Dismiss on what it lacks, as that plugin reads them - and, where it
    // holds the same review (box, kind and subject), a reason it lacks, or the newer one's where the two differ. Nothing taken off.
    // Each reason with its review, read from the notes field where Stash-Box Sync keeps it, and written back there (`syncInput`): a
    // review carried takes its note along (the user, 2026-11-14: "4. go ahead" to Annotator's step 4).
    { key: 'reviews', label: 'Stash-box reviews', input: REV_INPUT, cf: true, field: REV_FIELD,
      merge: function (src, tgt, run) {
        var api = sbsReviews(), had = ((tgt && tgt.custom_fields) || {})[REV_FIELD], same = reviewsLine(tgt) || '';
        if (!api) return same;
        var c = reviewsCarry(api, src, tgt, run);
        // Unchanged, the line as it is: the writer tidies, and a tidied copy alone is no change.
        return c.changed ? api.reviewsText(c.mine, api.reviewsRest(had)) : same;
      },
      raw: function (sc) { return reviewsLine(sc); },
      show: function (sc) { return reviewsLine(sc) || ''; } },
  ];

  // What a run leaves a variant's reviews (`mine`), whether that is a change, and how many of them the pool or the source gave it or
  // gave a reason (`n`) - the Stash-box reviews line's merge and the drift-score's count of the same thing.
  function reviewsCarry(api, src, tgt, run) {
    var mine = [], at = {}, changed = false, n = 0;
    var key = function (r) { return r.box + '|' + r.sign + '|' + String(r.url).toLowerCase(); };
    // One review per box, kind and subject: one it lacks added; for one it holds, a reason it lacks or the newer one taken - or one the
    // save that opened this run wrote (`fresh`, `run.freshReasons`): editing a reason leaves its review's date as it was (the user,
    // 2026-11-17: "I changed an annotation in a scene on a tag only here from 'Observed @0:03' to 'Observed @0:00:03' and that does not
    // propagate to its variant. Why?").
    var put = function (r, fresh) {
      var k = key(r);
      if (!hasOwn(at, k)) { at[k] = mine.length; mine.push(r); return true; }
      var t = mine[at[k]];
      if (!r.reason || r.reason === t.reason || (t.reason && !(r.date > t.date) && !fresh)) return false;
      mine[at[k]] = Object.assign({}, t, { reason: r.reason, date: r.date > t.date ? r.date : t.date });
      return true;
    };
    // The alternate titles as the variant holds them and as this run leaves them (`dropPostfixed`): its own review of one the run
    // takes off moves onto the one it keeps, the two reasons folded as any two are.
    var now = altTitlesOf(((tgt && tgt.custom_fields) || {})[ALT_FIELD]);
    var AT = SYNC_ATTRS.filter(function (x) { return x.key === 'altTitles'; })[0];
    var alts = { now: now, after: run && run.only && !run.only.altTitles ? now : altTitlesOf(AT.merge(src, tgt, run)) };
    var cfAfter = Object.assign({}, (tgt && tgt.custom_fields) || {});
    cfAfter[ALT_FIELD] = alts.after.join('\n');
    alts.tgtAfter = Object.assign({}, tgt, { custom_fields: cfAfter });
    reviewsHeld(api, tgt).forEach(function (r) {
      var t = r.sign === 'title+' ? titleOn(r.url, alts.now, alts.after) : null;
      // Its own moved only onto a title the review still holds there; one it would not stays, for Stash-Box Sync to list stale.
      if (t && t !== r.url && api.reviewApplies(Object.assign({}, r, { url: t }), alts.tgtAfter)) { r = Object.assign({}, r, { url: t }); changed = true; }
      var plain = plainTitleReview(r, tgt);
      if (plain !== r) { r = plain; changed = true; }
      put(r);
    });
    (run && run.reviewPool ? run.reviewPool : reviewsHeld(api, src)).forEach(function (r) {
      var from = r.of || src;
      r = reviewFor(api, r, tgt, from, alts);
      if (!r) return;
      // Fresh by the words the save wrote. A time of the scene it came from named by that scene's id on another variant (the user,
      // 2026-11-19: "when copying an annotation with only @... (no scene id or fullscene) to a variant, automatically add the scene id
      // of the source variant").
      var fresh = !!(run && run.freshReasons && hasOwn(run.freshReasons, r.reason));
      if (r.reason && from && from.id != null && tgt && String(from.id) !== String(tgt.id)) {
        r = Object.assign({}, r, { reason: C.noteSceneTimes(r.reason, from.id) });
      }
      if (put(r, fresh)) { changed = true; n++; }
    });
    return { mine: mine, changed: changed, n: n };
  }

  // The title a variant ends a run with: the one its Title line offers, where the run offers one (`planSyncScene`'s rule), else
  // its own. Its own alternate titles are judged by it: a title and an alternate title swapped on the source left the variant
  // its old title, by then an alternate one, withheld as its own (the user, 2026-11-12: "(empty) ... That's wrong").
  function titleAfter(run, src, tgt) {
    var id = String((tgt && tgt.id) || ''), now = tgt && tgt.title;
    if (!run || !src || src === tgt || run.titleOff || (run.only && !run.only.title) || (run.titleSkipped && run.titleSkipped[id])) return now;
    if (run.expected) {
      if (hasOwn(run.expected, id)) return run.expected[id];
      if (hasOwn(run.expected, String(src.id))) return now;
    }
    return src.title || now;
  }

  // A value as a listing shows it: one line, quoted, cut at sixty characters - the
  // details block is a paragraph and the log line is a glance. The job keeps the whole
  // value; only the display is cut.
  function syncValShow(v) {
    var t = tipText(v == null ? '' : String(v));
    if (t.length > 60) t = t.slice(0, 57) + '…';
    return t === '' ? '(empty)' : '"' + t + '"';
  }
  // The part a value is drawn as: `[shown, cls, null, whole]`, the whole for a copy (Core's `copyWhole`).
  function syncValPart(v, cls) {
    var whole = v == null ? '' : String(v);
    return [syncValShow(v), cls, null, whole === '' ? '(empty)' : '"' + whole + '"'];
  }

  // ── Seeing what changed inside a paragraph ────────────────────────────────
  //
  // `Details: "Porcelain-skinned, blonde princess flirting..." -> "Porcelain-skinned,
  // blonde princess flirting..."` is two cuts of the same opening sentence and says
  // nothing at all: the change is somewhere past the sixtieth character, which is
  // exactly where both strings stop being shown. So a long value is not shown twice
  // and cut - it is shown **once, as a diff**: the words only the old value has in
  // red, the words only the new one has in green, and the text they share in white.
  //
  // Word-level rather than character-level, because a paragraph diffed by character
  // produces shards of words that are harder to read than the sentence was - but each
  // punctuation mark is a unit of its own, so a comma that went is marked alone rather
  // than taking its word with it, and a changed run sits on a faint ground of its color
  // so one lone mark still shows (the user, 2026-10-23).
  var DIFF_TOKEN_CAP = 400;   // beyond this the middle is one replacement, not a diff
  var DIFF_EDGE = 30;         // characters of unchanged text kept at either end
  var DIFF_GAP = 60;          // an unchanged run longer than this is elided in the middle

  // A token is a word **and the space after it**, never a space of its own. Split the
  // other way and the spaces match each other everywhere, so `second half` against
  // `closing act` comes back as `second closing half act` - the words interleaved
  // around the blanks between them, which is nonsense to read. Carrying the space
  // means a word can only match a word, and the text still rebuilds exactly.
  // A letter or digit: Latin, Greek, Cyrillic, Hebrew, Arabic, Devanagari, Thai, kana, Han and Hangul (TagHarmonizer's
  // ranges: the lint's ES2017 has no \p{L}), combining accents and Vietnamese letters kept in their word. A unit is a run of
  // them, or one other character - a whole emoji, the `u` flag reading code points, never half of one (review
  // 2026-10-24) - with the spaces after it.
  var DIFF_LETTERS = 'A-Za-z0-9\\u0300-\\u036f\\u1e00-\\u1eff\\u00c0-\\u024f\\u0370-\\u03ff\\u0400-\\u04ff\\u0590-\\u05ff\\u0600-\\u06ff\\u0900-\\u097f\\u0e00-\\u0e7f\\u3040-\\u30ff\\u3400-\\u9fff\\uac00-\\ud7af';
  var DIFF_UNIT = new RegExp('[' + DIFF_LETTERS + ']+\\s*|[^' + DIFF_LETTERS + '\\s]\\s*', 'gu'), DIFF_WORD = new RegExp('[' + DIFF_LETTERS + ']', 'u');
  function diffTokens(t) {
    return String(t == null ? '' : t).match(DIFF_UNIT) || [];
  }

  // Two tokens are the same word when they differ only in the space they carry. The
  // last word of a value has none and the same word mid-sentence has one, so without
  // this a sentence with something appended to it matches nothing at the join.
  function diffKey(t) { return String(t).replace(/\s+$/, ''); }

  // The longest common subsequence of two short token lists, as a list of
  // `[op, text]` with op -1 removed, 0 kept, 1 added. Only ever called on what is left
  // after the shared head and tail are taken off, which for an edited paragraph is a
  // handful of words.
  function diffMiddle(a, b) {
    var n = a.length, m = b.length, i, j;
    if (!n && !m) return [];
    if (!n) return [[1, b.join('')]];
    if (!m) return [[-1, a.join('')]];
    if (n > DIFF_TOKEN_CAP || m > DIFF_TOKEN_CAP) {
      return [[-1, a.join('')], [1, b.join('')]];
    }
    // Each unit's key once, not per cell: a long description is up to DIFF_TOKEN_CAP squared cells (review 2026-10-24).
    var len = [], ka = a.map(diffKey), kb = b.map(diffKey);
    for (i = 0; i <= n; i++) {
      len[i] = [];
      for (j = 0; j <= m; j++) {
        len[i][j] = (!i || !j) ? 0
          : ka[i - 1] === kb[j - 1] ? len[i - 1][j - 1] + 1
            : Math.max(len[i - 1][j], len[i][j - 1]);
      }
    }
    var out = [];
    function push(op, text, own) {
      if (!text) return;
      var last = out[out.length - 1];
      if (last && last[0] === op) { last[1] += text; if (op === 0) last[2] += own; }
      else out.push(op === 0 ? [op, text, own] : [op, text]);
    }
    i = n; j = m;
    var rev = [];
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && ka[i - 1] === kb[j - 1]) {
        rev.push([0, b[j - 1], a[i - 1]]); i--; j--;
      }
      else if (j > 0 && (i === 0 || len[i][j - 1] >= len[i - 1][j])) { rev.push([1, b[j - 1]]); j--; }
      else { rev.push([-1, a[i - 1]]); i--; }
    }
    for (i = rev.length - 1; i >= 0; i--) push(rev[i][0], rev[i][1], rev[i][2]);
    return out;
  }

  // Unchanged text is context, not content: enough of it to place a change and no
  // more. The ends are cut towards the change and the middle from both sides, with a
  // one-character ellipsis standing in for what is left out - the tooltip still has
  // the whole of both values.
  function diffContext(text, first, last) {
    if (first && last) return text;                       // the values share everything shown
    if (first) {
      return text.length > DIFF_EDGE ? '\u2026' + text.slice(text.length - DIFF_EDGE) : text;
    }
    if (last) return text.length > DIFF_EDGE ? text.slice(0, DIFF_EDGE) + '\u2026' : text;
    if (text.length <= DIFF_GAP) return text;
    return text.slice(0, DIFF_EDGE) + ' \u2026 ' + text.slice(text.length - DIFF_EDGE);
  }

  // The diff itself: `[[op, text], ...]`, or null where one would say less than the
  // plain old -> new - a value short enough to show whole, one side empty, or two
  // values with no word in common to anchor on.
  function valueDiffOps(oldV, newV) {
    var a = tipText(oldV == null ? '' : String(oldV));
    var b = tipText(newV == null ? '' : String(newV));
    if (!a || !b) return null;
    var A = diffTokens(a), B = diffTokens(b);
    var p = 0;
    while (p < A.length && p < B.length && diffKey(A[p]) === diffKey(B[p])) p++;
    var q = 0;
    while (q < A.length - p && q < B.length - p &&
      diffKey(A[A.length - 1 - q]) === diffKey(B[B.length - 1 - q])) q++;
    var ops = [];
    // From `B` throughout: the new value is the one that would be written, so where
    // the two differ only in spacing it is its spacing that belongs on screen.
    if (p) ops.push([0, B.slice(0, p).join(''), A.slice(0, p).join('')]);
    diffMiddle(A.slice(p, A.length - q), B.slice(p, B.length - q))
      .forEach(function (o) { ops.push(o); });
    if (q) ops.push([0, B.slice(B.length - q).join(''), A.slice(A.length - q).join('')]);
    // Nothing in common to anchor on - two unrelated paragraphs - so the diff would be
    // one red block and one green one, which is what old -> new already says.
    if (!ops.some(function (o) { return o[0] === 0 && DIFF_WORD.test(o[1]); })) return null;
    if (!ops.some(function (o) { return o[0] !== 0; })) return null;
    return ops;
  }

  // An unchanged run is the new value's text, but before a removal it ends in the old
  // value's own spaces: a comma that went stands where it stood - `outdoors, in`, never
  // `outdoors , in` - and `Adira` never runs straight into a `- Promo` that went. Each
  // op 0 carries the old value's spelling of its run third.
  function sharedText(ops, i) {
    return ops[i + 1] && ops[i + 1][0] === -1 ? ops[i][1].replace(/\s*$/, /\s*$/.exec(ops[i][2])[0]) : ops[i][1];
  }

  // A changed run's spaces after it are left outside its color: on its ground, `, `
  // reads as a dash.
  function runParts(text, cls) {
    var m = /^([\s\S]*?)(\s*)$/.exec(text);
    return m[1] && m[2] ? [[m[1], cls], [m[2], 'svr-diffval']] : [[text, cls]];
  }

  // The line's view of a diff: colored, with the unchanged runs elided to context.
  function valueDiffParts(ops) {
    var parts = [];
    ops.forEach(function (o, i) {
      var text = o[0] === 0
        ? diffContext(sharedText(ops, i), i === 0, i === ops.length - 1)
        : o[1];
      if (!text) return;
      // A removal running straight into the insertion that replaced it reads as one
      // made-up word - `sunlitcandlelit` - so the two are separated by an arrow.
      // Orange, the Highlighted Text Color, and spaced, because it is punctuation of
      // ours rather than either value's text; a removal or an insertion on its own gets none.
      if (o[0] === -1 && ops[i + 1] && ops[i + 1][0] === 1) {
        parts.push([text.replace(/\s+$/, ''), 'svr-del svr-diffrun svr-diffval']);
        parts.push([' \u2192 ', 'svr-arrow svr-diffval']);
        return;
      }
      if (o[0] === 0) parts.push([text, 'svr-mod svr-diffval']);
      else runParts(text, o[0] < 0 ? 'svr-del svr-diffrun svr-diffval' : 'svr-add svr-diffrun svr-diffval').forEach(function (x) { parts.push(x); });
    });
    return parts;
  }

  // The tooltip's view of the same diff: **the whole text, with the changes colored
  // in it** - nothing elided, and no second copy of the paragraph to compare by eye.
  //
  // Unchanged text is white here and light blue in the line, which is not an
  // inconsistency: the line is one row among many and the blue says "this row's value
  // is what changed", while the box holds nothing but the value, where the same blue
  // would only be dimming the text you opened it to read.
  function valueDiffFullParts(ops) {
    var out = [];
    ops.forEach(function (o, i) {
      if (!o[1]) return;
      if (o[0] === 0) out.push([sharedText(ops, i), 'svr-diffval']);
      else runParts(o[1], o[0] < 0 ? 'svr-del svr-diffrun svr-diffval' : 'svr-add svr-diffrun svr-diffval').forEach(function (x) { out.push(x); });
    });
    return out;
  }

  // ── The box a diff opens ──────────────────────────────────────────────────
  //
  // A native `title` cannot color anything, which is why the full diff shipped in it
  // as `[-went-]` and `{+arrived+}` - a notation standing in for the colors the line
  // already had. This is the thing itself: one box for the page, `position:fixed` so a
  // scrolling log cannot clip it, above the backdrop so it is not painted over, and
  // `pointer-events:none` for the reason every box here has it - one that took the
  // pointer would close under it and reopen for ever.
  var DIFF_TIP_ID = 'svr-difftip';

  function diffTipBox() {
    var box = document.getElementById(DIFF_TIP_ID);
    if (!box) {
      box = el('div', 'svr-difftip');
      box.id = DIFF_TIP_ID;
      (document.body || document.documentElement).appendChild(box);
    }
    return box;
  }

  function diffTipOpen(node, parts) {
    var box = diffTipBox();
    box.textContent = '';
    parts.forEach(function (part) {
      // A picture rather than a run of text: `{ img: <data url>, label: ... }`. The
      // cover line's tooltip is the only thing that uses it, and it is the one place
      // here where the change *is* an image - two of them side by side is the whole
      // question ("is that the right cover?") answered at a glance, where any amount
      // of text about them is not.
      if (part && part.node) { box.appendChild(part.node); return; }
      if (part && part.img) {
        var fig = el('div', 'svr-coverfig' + (part.cls ? ' ' + part.cls : ''));
        var im = el('img');
        im.src = part.img;
        im.alt = '';
        fig.appendChild(im);
        fig.appendChild(el('div', 'svr-covercap', part.label || ''));
        box.appendChild(fig);
        return;
      }
      box.appendChild(el('span', part[1] || null, part[0]));
    });
    // Last child of the body every time: a dialog opened after the box would otherwise
    // paint over it wherever the two carry the same z-index, which is the bug the
    // shared tooltip in Core had and fixed the same way.
    var host = document.body || document.documentElement;
    if (host && host.lastChild !== box) host.appendChild(box);
    // A box holding built content (the set table) shrinks to it; the fixed 60rem is
    // for the text diffs, whose paragraphs need somewhere to wrap.
    var fit = parts.length && parts.every(function (p) { return p && p.node; });
    box.className = 'svr-difftip svr-difftip-open' + (fit ? ' svr-difftip-fit' : '');
    if (!node.getBoundingClientRect || !box.getBoundingClientRect) return;
    var a = node.getBoundingClientRect(), b = box.getBoundingClientRect();
    var vw = window.innerWidth || 1024, vh = window.innerHeight || 768;
    var top = a.bottom + 6;
    if (top + b.height > vh - 8) top = Math.max(8, a.top - b.height - 6);
    box.style.top = top + 'px';
    box.style.left = Math.min(Math.max(8, a.left), Math.max(8, vw - b.width - 8)) + 'px';
  }

  function diffTipClose() {
    var box = document.getElementById(DIFF_TIP_ID);
    if (box) box.className = 'svr-difftip';
  }

  // `parts` may be a function returning them, called on each open: content that costs
  // something to build is then built only for a line someone hovers.
  function diffTip(node, parts) {
    if (!node || !node.addEventListener) return;
    function open() { diffTipOpen(node, typeof parts === 'function' ? parts() : parts); }
    node.addEventListener('mouseenter', open);
    node.addEventListener('mouseleave', diffTipClose);
    node.addEventListener('focus', open);
    node.addEventListener('blur', diffTipClose);
  }

  // The same value with nothing taken out of it - the tooltip's half. A details block
  // is cut at sixty characters *and* flattened onto one line, so a value can be
  // abbreviated well under the cut; comparing the two strings is what decides whether
  // there is anything a tooltip could add.
  function syncValFull(v) {
    var t = v == null ? '' : String(v);
    return t === '' ? '(empty)' : '"' + t + '"';
  }

  // ── The cover ─────────────────────────────────────────────────────────────
  //
  // The one attribute here that is not a value the scene record carries. `paths`
  // gives a URL per scene - `/scene/<id>/screenshot`, different for every scene
  // whatever the pictures are - and `SceneUpdateInput.cover_image` takes base64 image
  // data. So both halves of "does this differ" and "write it across" mean reading the
  // bytes, and the read is what makes the comparison honest as well as the write
  // possible: the same fetch answers both, and the target's own bytes are what Undo
  // needs. Nothing is fetched twice.
  //
  // **Only where a person picked the source.** A save never changes a cover, so the
  // save dialog never lists one and never fetches; and the review task scores whole
  // libraries, where a fetch per scene would be thousands of images for a number.
  // Covers are compared inside a set a user has chosen, and nowhere else.
  function coverUrl(scene) {
    return (scene && scene.paths && scene.paths.screenshot) || null;
  }

  // Bytes to base64, in chunks: `String.fromCharCode.apply` over a whole image is an
  // argument list long enough to overflow the call stack.
  function base64Of(buf) {
    var bytes = new Uint8Array(buf), step = 0x8000, parts = [], i;
    for (i = 0; i < bytes.length; i += step) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + step)));
    }
    return btoa(parts.join(''));
  }

  // A scene's cover as the data URL `cover_image` wants, or null. `__svr` marks it as
  // ours so the save watch lets it straight past.
  function readCover(scene) {
    var url = coverUrl(scene);
    if (!url) return Promise.resolve(null);
    return fetch(url, { __svr: true }).then(function (r) {
      if (!r || !r.ok) return null;
      var type = (r.headers && r.headers.get && r.headers.get('content-type')) || 'image/jpeg';
      return r.arrayBuffer().then(function (buf) {
        var b64 = base64Of(buf);
        return b64 ? 'data:' + type + ';base64,' + b64 : null;
      });
    }).then(null, function () { return null; });   // a cover we cannot read is one we do not offer
  }

  // Every cover in every set, so the listing can score a mismatch rather than only
  // report one after a set has been picked. Sequential on purpose: this is the one
  // read here that is an image per scene, and firing hundreds at once is how a page
  // stops responding. The progress line counts them, and Close stops it.
  //
  // What it buys is the whole point of the review dialog for covers: a variant that
  // was rescanned into losing the cover a stash-box gave it is *findable*, at the top
  // of the listing, rather than something you have to open every set to notice.
  function readSetCovers(run, s, sets) {
    run.coverBy = null;
    if (!s.c4CheckCoverMismatch) return Promise.resolve(null);
    var scenes = [];
    sets.forEach(function (set) {
      set.scenes.forEach(function (sc) { scenes.push(sc); });
    });
    if (!scenes.length) return Promise.resolve(null);
    var by = {}, done = 0;
    run.coverRead = 0;
    run.coverFailed = 0;
    run.msg('INFO', 'Reading the cover of ' + plural(scenes.length, 'scene in a set', 'scenes in sets') +
      ', to say which sets disagree about one.');
    function next(i) {
      if (i >= scenes.length || run.stopped) return Promise.resolve(null);
      return readCover(scenes[i]).then(function (data) {
        by[String(scenes[i].id)] = coverPrint(data);
        if (data) run.coverRead++; else run.coverFailed++;
        done++;
        if (done % 10 === 0 || done === scenes.length) {
          run.progress(run.progressText() + ' Covers ' + done + ' of ' + scenes.length + '…');
        }
        return next(i + 1);
      });
    }
    return next(0).then(function () {
      run.coverBy = by;
      return null;
    });
  }

  // What the cover comparison did, said once after the listing. **A setting that is
  // off and a feature that is broken look identical from the outside**, which is how
  // "still not seeing a cover mismatch flagged" stayed unanswerable across two
  // releases: the dialog said nothing about covers in either case. The tag filter has
  // had this line since it shipped; this is the same rule, applied where it was
  // missed.
  //
  // The failure count is the half that earns its keep. `readCover` answers null for
  // anything it cannot read and carries on - which is right, since a picture is not
  // worth failing a scan for - so a Stash whose `paths.screenshot` points at another
  // origin, or behind a proxy that refuses the fetch, would otherwise compare nothing
  // and report nothing, for ever.
  function reportCoverCheck(run, s) {
    if (!s.c4CheckCoverMismatch) {
      run.msg('INFO', 'Cover images are not compared: switch on "Compare Cover Images" ' +
        'in this plugin\'s settings to have a set\'s drift-score count a cover ' +
        'its members disagree about.');
      return;
    }
    var sets = 0;
    run.sets.forEach(function (set) { if (set.delta.cover) sets++; });
    if (run.coverFailed) {
      run.msg(run.coverRead ? 'WARN' : 'ERROR',
        plural(run.coverFailed, 'cover') + ' could not be read' +
        (run.coverRead ? '' : ' - none of them could') + ', so ' +
        (run.coverRead ? 'those scenes are' : 'no set is') + ' not compared. This is ' +
        'what a Stash serving its images from another origin, or from behind a proxy ' +
        'that refuses the request, looks like from here.');
    }
    run.msg('INFO', run.coverRead
      ? plural(run.coverRead, 'cover') + ' read; ' + (sets
        ? plural(sets, 'set disagrees', 'sets disagree') + ' about one.'
        : 'every set agrees on its cover.')
      : 'No cover was read, so no set could be compared.');
  }

  // The source's cover and every target's, read once before the plan is built - the
  // planner is synchronous, and this is the one thing in it that is not.
  // A cover as its length and an FNV-1a hash of its text, which is all a comparison needs: a review of 3,000 scenes kept
  // every picture whole otherwise (review 2026-11-02). The planning reads the pictures themselves again.
  function coverPrint(data) {
    if (!data) return data;
    var hsh = 0x811c9dc5, s = String(data);
    for (var i = 0; i < s.length; i++) { hsh ^= s.charCodeAt(i); hsh = Math.imul(hsh, 0x01000193) >>> 0; }
    return s.length + ':' + hsh.toString(16);
  }
  function gatherCovers(run, s, source, targets) {
    // Opt-in, because it is the one comparison here that costs a download per scene.
    if (!s || !s.c4CheckCoverMismatch) return Promise.resolve(null);
    // An automatic run reads covers only when the save it is answering actually set
    // one. Every other save would otherwise pay for an image per variant to find out
    // that nothing about the cover moved.
    if (run.auto && !(run.only && run.only.cover)) return Promise.resolve(null);
    return readCover(source).then(function (src) {
      if (!src) return null;
      var out = { src: src, had: {} };
      var chain = Promise.resolve();
      targets.forEach(function (t) {
        chain = chain.then(function () {
          return readCover(t).then(function (b) { out.had[String(t.id)] = b; });
        });
      });
      return chain.then(function () { return out; });
    });
  }

  // A scene's `groups` as `SceneUpdateInput.groups` spells them - the index kept,
  // because it is the half the whole feature is about.
  function groupInput(list) {
    return (list || []).map(function (g) {
      return { group_id: String(g.group.id),
        scene_index: g.scene_index == null ? null : g.scene_index };
    });
  }

  // One variant against the source: a [SYNC] line per difference. `skip` is the set of
  // tag ids never pushed.
  function planSyncScene(run, source, target, skip) {
    var title = nameOr(target);

    var only = run.only || null;
    SYNC_ATTRS.forEach(function (a) {
      // `only` is the set of attributes the triggering save changed; without one
      // (the manual button) every attribute is compared. Titles are dropped from an
      // automatic run unless the setting opts them in - a title is the one value a
      // variant most deliberately owns.
      if (only && !only[a.key]) return;
      if (a.key === 'title' && run.titleOff) return;
      var sv = a.show ? a.show(source) : source[a.key];
      var tv = a.show ? a.show(target) : target[a.key];
      var val = a.raw ? a.raw(source) : (source[a.key] == null ? null : source[a.key]);
      // A title goes by the naming rule where the set has one: a partial-duration
      // variant is offered its expected title under the base, never this scene's title
      // verbatim, and a partial's own title is never pushed onto a full-duration one.
      // A partial the rule leaves alone is offered no title at all - the pane marks the
      // same pair "Title (ignored)".
      // A partial's own base offered (`altBaseOf`): each title of its group in place of the rule's.
      var alt = a.key === 'title' && !!run.altBase;
      if (alt) {
        if (!hasOwn(run.altBase.titles, String(target.id))) return;
        sv = val = run.altBase.titles[String(target.id)];
      }
      if (!alt && a.key === 'title' && run.titleSkipped && run.titleSkipped[String(target.id)]) return;
      if (!alt && a.key === 'title' && run.expected) {
        if (hasOwn(run.expected, String(target.id))) sv = val = run.expected[String(target.id)];
        else if (hasOwn(run.expected, String(source.id))) return;
      }
      if (a.merge) sv = val = a.merge(source, target, run);
      if (String(sv == null ? '' : sv) === String(tv == null ? '' : tv)) return;
      if (!alt && a.key === 'title' && run.expected && hasOwn(run.expected, String(target.id))) run.ruledTitles = (run.ruledTitles || 0) + 1;
      // A studio is a name with a card, never a diff of two names.
      var studioOf = function (sc) { return sc.studio ? [{ type: 'studios', id: String(sc.studio.id), name: sc.studio.name || ('id ' + sc.studio.id) }] : null; };
      var ops = a.key === 'studio' ? null : valueDiffOps(tv, sv);
      var studioParts = a.key === 'studio'
        ? [studioOf(target) ? namesPart(studioOf(target), 'svr-del') : syncValPart(tv, 'svr-del'), [' \u2192 ', 'svr-arrow'],
          studioOf(source) ? namesPart(studioOf(source), 'svr-add') : syncValPart(sv, 'svr-add')]
        : null;
      // Unticked, every one of them: an add only ever adds, while a replace
      // overwrites the variant's own value, so a replace is opted into rather than
      // out of. The All boxes are what keep that from costing a click per line.
      run.tickLine({
        id: String(target.id), title: title, kind: 'set', input: a.input,
        group: a.label, altBase: alt, rev: a.key === 'reviews' ? target : undefined,
        value: val,
        had: a.raw ? a.raw(target) : (target[a.key] == null ? null : target[a.key]),
      }, 'svr-op-set', '[SYNC]    ',
      // The save dialog preselects its replaces: they are the edit the user just made
      // by hand, which is stronger evidence of intent than a long-standing diff the
      // manual button lists. A title copied as it is stays the exception - the one value a
      // variant most deliberately owns - while one the naming rule gives a partial is
      // preselected: the rule, not the variant, owns it (the user, 2026-11-12: "why the Title
      // change is unticked by default, while the Alt-title change is ticked", "Go ahead").
      // A long value is shown once as a diff rather than twice and cut: two cuts of
      // one opening sentence are identical and say nothing about the edit. The
      // tooltip is the same diff unelided, so hovering says what changed rather than
      // handing back two paragraphs to compare.
      [['  ' + a.label + ': ', null]].concat(studioParts || (ops ? valueDiffParts(ops)
        : [syncValPart(tv, 'svr-del'), [' \u2192 ', 'svr-arrow'],
          syncValPart(sv, 'svr-add')])),
      // Stash-box reviews ticked in the manual dialog too: the line merges, the newer of two kept (the user, 2026-11-18: "SB-reviews are
      // unticked by default: it seems to me that they are usually correct. So shouldn't they be ticked by default?" - "Go ahead").
      run.auto ? a.key !== 'title' || !!(run.expected && hasOwn(run.expected, String(target.id))) : a.key === 'reviews',
      ops ? [['  ' + a.label + ': ', null]].concat(valueDiffFullParts(ops))
        // The same arrow the line uses, so a value short enough to be shown whole
        // matches its own tooltip exactly and no box opens to repeat it.
        : '  ' + a.label + ': ' + syncValFull(tv) + ' \u2192 ' + syncValFull(sv));
    });

    // The additive lists: what the source carries and the target lacks, by id. The
    // target's own extras are never listed and never touched - they are the variant's
    // deliberate uniqueness.
    // URLs are a list of bare strings with no ADD mode on the input, so the additive
    // write is the union sent whole - and the undo is the old list, not a removal.
    // Then what this save *removed*, offered as removals on the variants that still carry
    // it. Only the save-triggered run has `run.removed`: the manual button cannot tell
    // a value the source dropped from a value the variant deliberately owns, which is
    // why its lists stay add-only. The dimension and flag tags are protected here the
    // same way they are from the adds.
    // [list, job kind, noun, verb]: the two adds, then the two removals.
    var rem = run.removed || {};
    [['tags', 'tag_ids', 'tag', 'Add'], ['performers', 'performer_ids', 'performer', 'Add'],
      ['tags', 'tag_ids_remove', 'tag', 'Remove'], ['performers', 'performer_ids_remove', 'performer', 'Remove']]
      .forEach(function (list) {
        if (only && !only[list[0]]) return;
        var remove = list[3] === 'Remove', found;
        if (remove) {
          var gone = rem[list[0]] || [];
          found = (target[list[0]] || []).filter(function (x) {
            return gone.indexOf(String(x.id)) !== -1 && !skip[String(x.id)];
          });
        } else {
          var have = {};
          (target[list[0]] || []).forEach(function (x) { have[String(x.id)] = true; });
          found = (source[list[0]] || []).filter(function (x) {
            return !have[String(x.id)] && !skip[String(x.id)];
          });
          // A tag the hierarchy already implies through another the target carries is
          // not copied - the sibling decides which those are. Only the additions are
          // filtered: what the target already holds is its own, and this dialog does
          // not prune.
          if (list[0] === 'tags' && run.pruner && found.length) {
            var drop = redundantOf(run.pruner, target,
              found.map(function (x) { return String(x.id); }));
            var kept = found.filter(function (x) { return !drop[String(x.id)]; });
            run.pruned = (run.pruned || 0) + (found.length - kept.length);
            found = kept;
          }
        }
        if (!found.length) return;
        // `items` is what makes the line a picker: one checkbox per tag or performer,
        // behind the line's expander. `tipType` is the URL half of the item links.
        // A tag under Propagate's never-copied subtree, offered unticked: a scene's own (`specificsOf`).
        var spec = !remove && list[0] === 'tags' ? run.specific || {} : {};
        var items = found.map(function (x) {
          return { id: String(x.id), name: x.name || ('id ' + x.id), off: !!spec[String(x.id)] };
        });
        var job = {
          id: String(target.id), title: title, kind: list[1],
          items: items, noun: list[2], tipType: list[0],
          group: list[0] === 'tags' ? 'Tags' : 'Performers',
        };
        if (remove) job.verb = 'Remove';
        run.tickLine(job, remove ? 'svr-op-set' : 'svr-op-add', '[SYNC]    ',
          [['  ' + list[3] + ' ' + plural(items.length, list[2]) + ': ', null],
            // Through `namesPart`, so Copy Log's text names a tag with its marks, as the line draws it (review 2026-10-24).
            namesPart(items.map(function (x) { return { type: list[0], id: x.id, name: x.name }; }), remove ? 'svr-del' : 'svr-add')],
          items.some(function (it) { return !it.off; }));
      });

    // Compared by the bytes, so a set already sharing a cover lists nothing. A target
    // whose own cover could not be read is not offered: writing one without having
    // captured what it replaced would leave an Undo that cannot put it back.
    var cov = run.covers;
    if (cov && hasOwn(cov.had, String(target.id)) && cov.had[String(target.id)] &&
        cov.had[String(target.id)] !== cov.src) {
      run.tickLine({
        id: String(target.id), title: title, kind: 'cover_image', group: 'Cover',
        value: cov.src, had: cov.had[String(target.id)],
      }, 'svr-op-set', '[SYNC]    ',
      [['  Cover: ', null], ['replace with this scene\'s', 'svr-mod']], !!run.auto,
      // Both covers, side by side, in the colors the rest of the vocabulary uses:
      // the one that goes and the one that arrives.
      [{ img: cov.had[String(target.id)], label: 'this variant now', cls: 'svr-cover-old' },
        { img: cov.src, label: 'would become', cls: 'svr-cover-new' }]);
    }

    if (!only || only.groups) {
      var tg = target.groups || [];
      var tgIds = {};
      tg.forEach(function (g) { tgIds[String(g.group.id)] = true; });
      var goneGroups = (rem.groups || []).filter(function (id) { return tgIds[id]; });
      var missingGroups = (source.groups || []).filter(function (g) {
        return !tgIds[String(g.group.id)];
      });
      if (goneGroups.length || missingGroups.length) {
        var keptG = tg.filter(function (g) {
          return goneGroups.indexOf(String(g.group.id)) === -1;
        });
        var named = function (g) { return { type: 'groups', id: String(g.group.id), name: g.group.name || ('id ' + g.group.id) }; };
        var goneNames = tg.filter(function (g) {
          return goneGroups.indexOf(String(g.group.id)) !== -1;
        }).map(named);
        var addNames = missingGroups.map(named);
        run.tickLine({
          id: String(target.id), title: title, kind: 'groups', group: 'Groups',
          value: groupInput(keptG).concat(groupInput(missingGroups)),
          had: groupInput(tg),
        }, goneGroups.length ? 'svr-op-set' : 'svr-op-add', '[SYNC]    ',
        goneGroups.length
          ? [['  Update groups: remove ', null], namesPart(goneNames, 'svr-del')]
            .concat(addNames.length
              ? [['; add ', null], namesPart(addNames, 'svr-add')] : [])
          : [['  Add ' + plural(addNames.length, 'group') + ': ', null],
            namesPart(addNames, 'svr-add')],
        // Unticked to start, in both dialogs: a variant is put in a group by choice (the user, 2026-11-18: "copying a group is sometimes the
        // right thing to do but not most of the time. So should be unticked by default").
        false);
      }
    }

    if (only && !only.urls) return;
    var tu = target.urls || [];
    var missingUrls = (source.urls || []).filter(function (u) { return tu.indexOf(u) === -1; });
    var goneUrls = (rem.urls || []).filter(function (u) { return tu.indexOf(u) !== -1; });
    if (goneUrls.length) {
      // One line, not an add line and a remove line: both would write the whole `urls`
      // list and the second would clobber the first. The combined value is the
      // variant's list with the removed URLs out and the missing ones in, and the one
      // box starts unticked because part of what it does is take a value away.
      run.tickLine({
        id: String(target.id), title: title, kind: 'urls', group: 'URLs',
        value: tu.filter(function (u) { return goneUrls.indexOf(u) === -1; })
          .concat(missingUrls),
        had: tu.slice(),
      }, 'svr-op-set', '[SYNC]    ',
      [['  Update URLs: remove ', null], [goneUrls.join(', '), 'svr-del']]
        .concat(missingUrls.length
          ? [['; add ', null], [missingUrls.join(', '), 'svr-add']] : []), true);
    } else if (missingUrls.length) {
      run.tickLine({
        id: String(target.id), title: title, kind: 'urls', group: 'URLs',
        value: tu.concat(missingUrls), had: tu.slice(),
      }, 'svr-op-add', '[SYNC]    ',
      [['  Add ' + plural(missingUrls.length, 'URL') + ': ', null],
        [missingUrls.join(', '), 'svr-add']], true);
    }
  }

  // A set's plan: each variant against the source, then - a manual run alone - the source against the set's alternate titles, so every
  // variant ends with every title any of them holds (the user, 2026-11-10). A save's offer pushes the saved scene's alone: a title it
  // just took off is never offered back to it.
  function planSyncSet(run, source, others, skip) {
    run.altPool = run.auto ? null : altTitlesOf([source].concat(others).map(function (sc) { return ((sc && sc.custom_fields) || {})[ALT_FIELD] || ''; }).join('\n'));
    // Stash-Box Sync's reviews the same way: by hand, every review any variant holds, each given where it applies.
    var rv = sbsReviews();
    // Each with the scene it is on (`of`), which a field's review is judged by (`reviewFor`).
    run.reviewPool = run.auto || !rv ? null : [source].concat(others).reduce(function (l, sc) {
      return l.concat(reviewsHeld(rv, sc).map(function (r) { return Object.assign({}, r, { of: sc }); }));
    }, []);
    others.forEach(function (sc) { planSyncScene(run, source, sc, skip); });
    if (!run.altPool && !run.reviewPool) return;
    var only = run.only;
    run.only = { altTitles: !!run.altPool, reviews: !!run.reviewPool };
    planSyncScene(run, source, source, skip);
    run.only = only;
  }

  function syncBegin(run) {
    var scene = run.scope || {};
    return Promise.all([writeSettings(), tagTree(), fieldLocks(), specificsName()]).then(function (both) {
      var s = both[0], m = matchers(both[1], s);
      run.locks = both[2];
      specificsOf(run, m, both[3]);
      // Unread is not "none", as for the Flag task: without the list, this plugin's own role
      // and flag tags cannot be told from the scene's, and would be offered for pushing.
      if (both[1].unread) {
        throw new Error('the tag list could not be read (' + both[1].unread + '), so this plugin\'s own ' +
          'tags cannot be told apart and nothing is planned. Rescan to try again');
      }
      if (run.auto && !s.c5PropagateTitleOnSave) run.titleOff = true;
      run.settings = s;
      var skip = skipTagIds(both[1], s, m);
      // Re-queried rather than taken off the pane: the pane's answer is as old as the
      // tab, and this is the read a write is planned from. The sibling is asked in the
      // same breath - one `prepare`, answered from its own caches.
      return Promise.all([findVariants(scene), nptPruner(s)]).then(function (two) {
        var found = two[0];
        run.pruner = two[1];
        run.scanned = found.rows.length;
        if (!found.rows.length) {
          if (run.auto) { run.close(); return null; }
          run.msg('WARN', found.why || 'This scene has no variants to synchronize with.');
          return 'Nothing to synchronize.';
        }
        if (!found.self) {
          if (run.auto) { run.close(); return null; }
          run.msg('WARN', 'The server did not return the viewed scene among its own ' +
            'variants, so there is nothing to push from.');
          return 'Nothing to synchronize.';
        }
        var others = found.rows.map(function (r) { return r.scene; });
        var nmg = namingOf([found.self].concat(others), m, naming(s), found.self.id);
        run.expected = nmg.expected;
        run.titleSkipped = nmg.skipped;
        run.base = nmg.base;
        run.altBase = run.auto || run.titleOff ? null : altBaseOf([found.self].concat(others), m, naming(s), found.self.id, nmg);
        return gatherCovers(run, s, found.self, others)
          .then(function (covers) {
            run.covers = covers;
            planSyncSet(run, found.self, others, skip);
            linkAltBase(run);
            return finishSyncPlan(run, s);
          });
      });
    });
  }

  // What the naming rule did to the title lines, said in the listing: the base the
  // partials were named after, or the pinned base that kept them as they are.
  function titleRuleNotes(run) {
    if (run.titleOff || !run.base || !run.base.base) return;
    if (run.ruledTitles) {
      run.msg('INFO', plural(run.ruledTitles, 'partial-duration title follows', 'partial-duration titles follow') +
        ' the naming rule under the base "' + run.base.base + '"' +
        (run.base.from === 'field' ? ', pinned by the base-title field' : '') +
        ', not this scene\'s title verbatim.');
    } else if (run.base.from === 'field' && run.only && run.only.title) {
      run.msg('INFO', 'The base-title of this set is pinned to "' + run.base.base +
        '" by the base-title field, so its partial-duration scenes keep their titles.');
    }
  }

  // The tail of a sync listing, shared by the run that reaches it through `syncBegin`
  // and the one the review dialog's Synchronize Set from Selected builds.
  function finishSyncPlan(run, s) {
    titleRuleNotes(run);
    // What starts unticked, by why: groups in both dialogs; else a title copied as it is in the save's, a replace in the manual one.
    var off = { groups: 0, rest: 0 };
    run.jobs.forEach(function (j) { if (hasBox(j) && !isTicked(j)) off[j.kind === 'groups' ? 'groups' : 'rest']++; });
    if (off.rest && run.auto) {
      run.msg('INFO', plural(off.rest, 'title line starts', 'title lines start') +
        ' unticked: a title copied as it is is the one value a variant most deliberately owns.');
    } else if (off.rest) {
      run.msg('INFO', plural(off.rest, 'replace line starts', 'replace lines start') +
        ' unticked: an add only ever adds, while a replace overwrites the ' +
        'variant\'s own value - Stash-box reviews excepted, which merge. Tick them one by one, or a whole attribute at ' +
        'once with the All boxes above the listing.');
    }
    if (off.groups) {
      run.msg('INFO', plural(off.groups, 'group line starts', 'group lines start') +
        ' unticked: a variant is put in a group by choice, most often not its scene\'s. Tick the ones it belongs in.');
    }
    // The state the title policy left things in, said in the listing: a change the
    // save made that this dialog is deliberately not offering.
    if (run.titleOff && run.only && run.only.title) {
      run.msg('INFO', 'The title changed too, but title lines are not offered here: ' +
        'the "Rename Variants After a Title Change" setting is off.');
    }
    if (!run.jobs.length) {
      if (run.auto) { run.close(); return null; }
      run.msg('INFO', 'Nothing to synchronize: the variants already agree on every ' +
        'attribute this dialog pushes.');
    }
    reportPruneFilter(run, s);
    run.buildAllBar();
    if (run.auto) run.reveal();
    return null;
  }

  // One synchronize line's write (`fwd`) or its undo. A tag or performer line goes through
  // `bulkSceneUpdate`, adding what a remove took or removing what an add gave; the rest
  // write the value, or put back the one they replaced.
  function syncInput(job, fwd) {
    var remove = /_remove$/.test(job.kind);
    if (remove || job.kind === 'tag_ids' || job.kind === 'performer_ids') {
      // The picked items, read at write time - the boxes lock the moment the state
      // leaves `listing`, so this is the selection the user saw at the press. What
      // was actually written is kept on the job, because the undo must reverse
      // exactly that, whatever the boxes say by then.
      if (fwd) job.written = pickedItems(job).map(function (it) { return it.id; });
      var input = { ids: [job.id] };
      input[job.kind.replace('_remove', '')] = { ids: job.written || [], mode: remove === fwd ? 'REMOVE' : 'ADD' };
      return { query: BULK_TAG_MUTATION, variables: { input: input } };
    }
    var one = { id: job.id };
    // The reviews through Stash-Box Sync's own write (`reviewPatch`): each reason into its note in the notes field, the reviews
    // without them, and back to both as the scene held them.
    var api = job.input === REV_INPUT && job.rev ? sbsReviews() : null;
    if (api && typeof api.reviewPatch === 'function') {
      var p = api.reviewPatch((job.rev.custom_fields || {}), api.reviewsOf(job.value || ''), job.rev);
      one.custom_fields = fwd ? p.input : p.back;
      job.notesTouched = !!(p.back.partial && hasOwn(p.back.partial, NOTES_FIELD)) || (p.back.remove || []).indexOf(NOTES_FIELD) !== -1;
      return { query: SCENE_UPDATE, variables: { input: one } };
    }
    // The reviews are one line, never split as a list of titles is.
    var cfv = fwd ? job.value : job.had;
    if (hasOwn(CF_INPUT_FIELD, job.input)) return { query: SCENE_UPDATE, variables: { input: altInto(one, job.input === REV_INPUT ? (cfv ? [String(cfv)] : []) : altTitlesOf(cfv), CF_INPUT_FIELD[job.input]) } };
    one[job.kind === 'urls' || job.kind === 'groups' || job.kind === 'cover_image'
      ? job.kind : job.input] = fwd ? job.value : job.had;
    return { query: SCENE_UPDATE, variables: { input: one } };
  }

  var SYNC_TASK = {
    title: 'Synchronize Variants',
    legend: 'One line per attribute per variant, pushing this scene\'s values ' +
      'outward: old -> new where a value would be replaced, and the tags, performers, ' +
      'groups or URLs that would be added - added only, never removed, so whatever ' +
      'makes a variant deliberately different stays. A group is joined at this ' +
      'scene\'s own position in it, since a variant is the same work. The full-duration, partial-duration and flag ' +
      'tags are never pushed: they are what makes a variant a variant. Adds start ' +
      'ticked and replaces start unticked - overwriting is opted into, not out of - but for Stash-box reviews, ' +
      'which merge and start ticked, and groups, which start unticked. ' +
      'Green is what a variant gains, red what it loses, blue the text a replaced value keeps. ' +
      'Apply N Changes writes only the ticked lines; the All boxes above the listing tick a ' +
      'whole attribute at once, and a tag or performer line opens on its arrow to ' +
      'pick individual ones.',
    nothing: '# Nothing to write\nThe variants already agree on every attribute this dialog pushes.',
    scanNoun: 'variant',
    planNoun: 'listed',
    planUnit: 'change',
    leaseLabel: 'Variant synchronization',
    undoTip: '# Put back what every written line replaced or added\n' +
      'Only what this dialog wrote, and only while it stays open.',
    verb: 'synchronized',
    selectAll: true,
    begin: syncBegin,
    writeInput: function (job) { return syncInput(job, true); },
    // Undo takes the titles it added off again, the field locked or not; `record`, the inverse built at Apply N Changes, says nothing.
    undoInput: function (job, run, record) {
      var back = syncInput(job, false);
      if (!record && hasOwn(CF_INPUT_FIELD, job.input)) lockedUndo(run, job, CF_INPUT_FIELD[job.input]);
      if (!record && job.notesTouched) lockedUndo(run, job, NOTES_FIELD);
      return back;
    },
  };

  // The save-triggered shape of the same task: identical planner, writers and undo,
  // scoped by `run.only` to the attributes the save changed. A separate object only
  // because its head has a different story to tell.
  var PROPAGATE_TASK = (function () {
    var t = {}, k;
    for (k in SYNC_TASK) if (hasOwn(SYNC_TASK, k)) t[k] = SYNC_TASK[k];
    t.title = 'Propagate Changes to Variants';
    t.legend = 'This scene was just saved with changes, and these are its variants: ' +
      'one checkbox line per changed attribute per variant, old -> new where a value ' +
      'would be replaced, adds for the tags, performers, groups or URLs this save ' +
      'added - a group joined at this scene\'s own position in it - and ' +
      'removes for the ones it took off, on variants still carrying them - a ' +
      'variant\'s own extras are never touched. The full-duration, partial-duration ' +
      'and flag tags are never pushed or removed. Green is what a variant gains, red ' +
      'what it loses, blue the text a replaced value keeps. Every line starts ticked - it is ' +
      'the edit you just made - except a title copied as it is, which starts unticked: ' +
      'such a title is the one value a variant most deliberately owns. A partial\'s title ' +
      'under the naming rule starts ticked: the rule gives it. ' +
      'Apply N Changes writes only the ticked lines; Close leaves the variants as they are. ' +
      'The offer can be switched off in this plugin\'s settings.';
    t.leaseLabel = 'Variant propagation';
    return t;
  }());

  // ── Propagating a save to the variants ────────────────────────────────────
  //
  // Stash's scene edit form submits its whole input on Save, so which attributes
  // *changed* is the input against the scene as it stood - and after the write there
  // is no "stood" left to ask for. The save is therefore held for one by-id read
  // (nothing else: settings answer from their cache), then forwarded untouched.
  //
  // Two of the repo's fetch-wrapper rules are load-bearing here:
  //   - the response body is read only off a clone, by Core's `mutationSucceeded`: a save
  //     that came back 200-with-errors left the scene as it was, so no survivor is
  //     unflagged and no join announced. The dialog's own scan re-reads every value
  //     from the server, so its listing is truthful either way;
  //   - the lease is sampled *before* the write goes through, so a sibling reacting
  //     to this same save cannot make the watch stand down for a reaction rather
  //     than for a bulk run.

  var SAVE_SNAPSHOT_QUERY = 'query SVRSaveSnapshot($id: ID!) { findScene(id: $id) { ' +
    'id title date' + PROD_SLOT + ' code director details rating100 organized urls ' +
    'studio { id } tags { id } performers { id } groups { group { id } scene_index } ' +
    'custom_fields stash_ids { endpoint stash_id updated_at } } }';

  // The single-scene save mutation's input, or null for anything else - our own
  // requests (`__svr`), bulk updates, and everything that is not a scene save.
  function sceneSaveOf(init) {
    if (!init || init.__svr || typeof init.body !== 'string') return null;
    var body;
    try { body = JSON.parse(init.body); } catch (e) { return null; }
    var q = body && body.query;
    if (!q || typeof q !== 'string') return null;
    if (!/\bsceneUpdate\s*\(/.test(q) || q.indexOf('bulkSceneUpdate') !== -1) return null;
    var input = body.variables && body.variables.input;
    if (!input || input.id == null) return null;
    return input;
  }

  // The save's group list, whichever field the form spelled it in - `groups` is the
  // current name, `movies` the compatibility one - normalised to group_id entries.
  function saveGroups(input) {
    if (hasOwn(input, 'groups')) return input.groups || [];
    // COMPAT: a form that sends `movies`, Stash's deprecated spelling of `groups` (since
    // Scene Variants 0.28.0); remove when Stash drops `movies` from `SceneUpdateInput`.
    if (hasOwn(input, 'movies')) {
      return (input.movies || []).map(function (m) {
        return { group_id: m.movie_id, scene_index: m.scene_index };
      });
    }
    return null;
  }

  function idSet(arr) {
    return (arr || []).map(function (x) {
      return String(x && typeof x === 'object' ? x.id : x);
    }).sort().join(',');
  }

  // Which of the writable attributes this save changed: input against the snapshot,
  // keyed the way `planSyncScene` reads `run.only`. Null when nothing it pushes moved.
  function changedAttrs(before, input) {
    var out = {}, any = false;
    function norm(v) { return v == null ? '' : String(v); }
    SYNC_ATTRS.forEach(function (a) {
      if (a.cf) {
        var v = altIn(input, a.field);
        if (v !== undefined && altTitlesOf(v).join('\n') !== altTitlesOf((before.custom_fields || {})[a.field]).join('\n')) { out[a.key] = true; any = true; }
        // A reason changed in the notes field is a change to the reviews line.
        var n = a.key === 'reviews' ? altIn(input, NOTES_FIELD) : undefined;
        if (n !== undefined && String(n == null ? '' : n) !== String((before.custom_fields || {})[NOTES_FIELD] || '')) { out[a.key] = true; any = true; }
        return;
      }
      if (!hasOwn(input, a.input)) return;
      var was = a.raw ? a.raw(before) : before[a.key];
      if (norm(input[a.input]) !== norm(was)) { out[a.key] = true; any = true; }
    });
    [['tags', 'tag_ids'], ['performers', 'performer_ids'], ['urls', 'urls']]
      .forEach(function (l) {
        if (hasOwn(input, l[1]) && idSet(input[l[1]]) !== idSet(before[l[0]])) {
          out[l[0]] = true; any = true;
        }
      });
    // A cover the save carried. Stash sends `cover_image` only when the form has one
    // to set, and there is nothing on the snapshot to compare it against - the
    // snapshot holds fields, not image bytes. So this says "a cover was set", and the
    // dialog's own byte comparison is what decides whether any variant differs from
    // it. A save that re-sent an unchanged cover therefore lists nothing and closes
    // unseen, which is the same answer as not having noticed.
    if (hasOwn(input, 'cover_image') && input.cover_image) { out.cover = true; any = true; }
    // Membership, not index: a reorder inside a group is not variant metadata.
    var gIn = saveGroups(input);
    if (gIn) {
      var was = (before.groups || []).map(function (g) { return String(g.group.id); })
        .sort().join(',');
      var now = gIn.map(function (g) { return String(g.group_id); }).sort().join(',');
      if (was !== now) { out.groups = true; any = true; }
    }
    return any ? out : null;
  }

  // What the save took off the scene, per list - the half of an edit the manual
  // dialog can never see, and what lets a replaced URL or a dropped tag be offered
  // for removal from the variants too.
  function removedIn(before, input) {
    var out = {};
    [['tags', 'tag_ids'], ['performers', 'performer_ids'], ['urls', 'urls']]
      .forEach(function (l) {
        if (!hasOwn(input, l[1])) return;
        var kept = {};
        (input[l[1]] || []).forEach(function (x) {
          kept[String(x && typeof x === 'object' ? x.id : x)] = true;
        });
        out[l[0]] = (before[l[0]] || []).map(function (x) {
          return String(x && typeof x === 'object' ? x.id : x);
        }).filter(function (id) { return !kept[id]; });
      });
    var gIn = saveGroups(input);
    if (gIn) {
      var kept = {};
      gIn.forEach(function (g) { kept[String(g.group_id)] = true; });
      out.groups = (before.groups || []).map(function (g) { return String(g.group.id); })
        .filter(function (id) { return !kept[id]; });
    }
    // The alternate titles and studios the save took off - a title by its spelling, a studio by its id - where it names the field
    // (the user, 2026-11-10: "1. (b)"): the merges take them off the variants too, in a save's run alone.
    [['altTitles', ALT_FIELD], ['altStudios', ALTS_FIELD]].forEach(function (l) {
      var v = altIn(input, l[1]);
      if (v === undefined) return;
      var of = l[0] === 'altStudios' ? altsOf : altTitlesOf, now = of(v), had = of(((before || {}).custom_fields || {})[l[1]]);
      out[l[0]] = had.filter(function (x) { return l[0] === 'altStudios' ? !altsHas(now, x) : now.indexOf(x) === -1; });
    });
    return out;
  }

  // The offer waits for the save to settle. A sibling reacting to this same save -
  // PropagateTagsAndPerformers adding a new performer's tags - writes after it lands,
  // under a lease, as a bulk mutation this watch cannot see, so an offer built from
  // the save's input alone listed the performer and never the tags. Every reaction
  // registers itself on Core's `settling` the moment it sees the save; this waits for
  // those releases (a bounded wait - a stuck reaction is not a lost offer), reads the
  // scene again, and offers the diff of the two snapshots on the two lists a
  // reaction can move. The cover and the stash-ids still come from the input, which
  // is the only place they are. The removals come from the input too: what the user
  // took off is theirs to offer, but a reaction's removal is that sibling's own rule
  // about this scene - NormalizeParentTags' auto-prune taking off parents the scene's
  // other tags imply - and on a variant the same tag may be implied by nothing.
  var SETTLE_MS = 120000;

  function offerSettled(input, before) {
    settled('scene', [String(input.id)], SETTLE_MS, PLUGIN_SHORT_NAME).then(function () {
      return gqlRequest(SAVE_SNAPSHOT_QUERY, { id: String(input.id) }).then(function (d) {
        return (d || {}).findScene || null;
      }, function () { return null; });
    }).then(function (after) {
      var seen = input;
      if (after) {
        seen = {};
        for (var k in input) if (hasOwn(input, k)) seen[k] = input[k];
        seen.tag_ids = idsOfList(after, 'tags');
        seen.performer_ids = idsOfList(after, 'performers');
      }
      offerPropagate(seen, before, input);
    });
  }

  // Another ᝯㄝₓ plugin's writes to one scene, made under its lease, which the save watch stands down for (`foreignLease`) - Stash-Box
  // Sync's Compare from the scene's page: `snapshot(id)` before them, `changed(id, before)` once its dialog closes, and the propagate
  // offer a save would have had follows, behind the same switch (the user, 2026-11-18: "Propagate Changes to Variants does not come
  // up automatically after a Compare With Stashbox"). `changed` resolves true where it offered.
  function apiSnapshot(id) {
    return gqlRequest(SAVE_SNAPSHOT_QUERY, { id: String(id) }).then(function (d) { return (d || {}).findScene || null; });
  }
  function apiChanged(id, before) {
    if (!before) return Promise.resolve(false);
    return writeSettings().then(function (s) {
      if (!s.c1PropagateOnSave) return false;
      return apiSnapshot(id).then(function (after) {
        if (!after) return false;
        offerPropagate(snapshotInput(after), before);
        return true;
      });
    }).then(null, function () { return false; });
  }
  // A scene as a save's input naming everything (`SAVE_SNAPSHOT_QUERY`'s fields), so `changedAttrs` and `removedIn` read what differs.
  // No cover: the snapshot holds no picture.
  function snapshotInput(s) {
    var inp = { id: String(s.id), stash_ids: s.stash_ids || [] };
    SYNC_ATTRS.forEach(function (a) { if (!a.cf) inp[a.input] = a.raw ? a.raw(s) : s[a.key]; });
    inp.tag_ids = idsOfList(s, 'tags');
    inp.performer_ids = idsOfList(s, 'performers');
    inp.urls = (s.urls || []).slice();
    inp.groups = (s.groups || []).map(function (g) { return { group_id: String(g.group.id), scene_index: g.scene_index }; });
    inp.custom_fields = { full: s.custom_fields || {} };
    return inp;
  }

  // The notes a save wrote anew or changed, by their text: `{ text: true }` (`reviewsCarry`). None where it left the field alone.
  function freshNotes(before, input) {
    var now = altIn(input, NOTES_FIELD), was = {}, out = {};
    if (now === undefined) return out;
    C.notesOf(((before && before.custom_fields) || {})[NOTES_FIELD] || '').list.forEach(function (n) { was[n.key] = n.note; });
    C.notesOf(now || '').list.forEach(function (n) { if (was[n.key] !== n.note) out[n.note] = true; });
    return out;
  }

  // `own` is the save's input, where it differs from the settled `input`: removals are read from it.
  function offerPropagate(input, before, own) {
    var changed = changedAttrs(before, input);
    if (!changed) return;
    // An open dialog is never stolen; it is told instead, so an offer that did not
    // come is explained rather than missing.
    if (_active) {
      _active.msg('INFO', [ref('scenes', input.id, 'Scene [' + input.id + ']'), ' was saved with changes to ' +
        Object.keys(changed).join(', ') + '; no propagate offer while this dialog is open.']);
      return;
    }
    // Enough scene for `findVariants`: the id, and the stash-ids as the save left
    // them. The dialog's scan reads everything else fresh.
    var scene = { id: String(input.id),
      stash_ids: hasOwn(input, 'stash_ids') ? (input.stash_ids || []) : (before.stash_ids || []) };
    startRun(PROPAGATE_TASK, scene, { auto: true, only: changed,
      removed: removedIn(before, own || input), freshReasons: freshNotes(before, input) });
  }

  // ── Taking a stash-id off a scene that has variants ───────────────────────
  //
  // The bin beside a stash-id in the edit form only edits the form: the id leaves the
  // scene when Save posts `stash_ids` without it, and Save posts the *whole* scene -
  // `tag_ids` and the custom-field map (`custom_fields: { full }`) with it. So the
  // save is both the moment to ask and the only place to write the answer: a tag or
  // field line taken off separately while the form was open would be put straight
  // back by the form's own map. OK folds the cleanup into the save being held; Cancel
  // puts the id back into it, so the scene keeps the id and every other edit lands.
  // The one write the save cannot carry - the flag coming off the *other* scene when
  // it is the last one left in the set - follows the save, under a lease.

  var CLEANUP_TITLE = 'Remove Stash-id';

  function sameStashId(a, b) { return a.endpoint === b.endpoint && a.stash_id === b.stash_id; }

  // The scenes sharing any of `ids`, or any of `vals` (the ids' own lines unless given)
  // through the field. Enough scene for `findVariants`: it reads `custom_fields` off the
  // scene when the scene carries the map, so no query goes out for the field itself.
  function probeSet(sceneId, field, ids, vals) {
    var cf = {}; cf[field] = (vals || variantValues(ids)).join('\n');
    return findVariants({ id: String(sceneId), stash_ids: ids, custom_fields: cf });
  }

  // What removing the save's missing stash-ids leaves to tidy, or null when nothing:
  // the field line, the flag on this scene (only if nothing still ties it to a set),
  // and the flag on a lone survivor. Read from the save's own values where it carries
  // them, since those are what will land: a whole map without the field is the field
  // deleted, never "read it from the scene" - that wrote the deleted field back.
  function planStashIdCleanup(before, input, s) {
    var gone = (before.stash_ids || []).filter(function (e) {
      return !(input.stash_ids || []).some(function (k) { return sameStashId(k, e); });
    });
    if (!gone.length) return Promise.resolve(null);
    var field = fieldName(s), goneVals = variantValues(gone);
    var full = (input.custom_fields || {}).full;
    var lines = splitTerms(full ? (hasOwn(full, field) ? full[field] : '') : customField(before, field), '\n');
    var keep = lines.filter(function (l) { return goneVals.indexOf(l) === -1; });
    return tagTree().then(function (tags) {
      var hit = tagsMatchingName(tags, flagTagName(s))[0];
      var flagId = hit ? String(hit.id) : null;
      var tagIds = hasOwn(input, 'tag_ids') ? (input.tag_ids || []).map(String) : idsOfList(before, 'tags');
      var flagged = !!flagId && tagIds.indexOf(flagId) !== -1;
      // One probe per dropped id: each names its own set, and a scene that is the only
      // one left in one set may sit in another with company.
      var probes = gone.map(function (e) { return probeSet(input.id, field, [e]); });
      probes.push(flagged ? probeSet(input.id, field, input.stash_ids || [], keep) : { rows: [] });   // what still binds this scene
      return Promise.all(probes).then(function (r) {
        // A failed lookup is "not alone", as for the survivor: the flag stays on.
        var own = r.pop(), still = own.rows.length, stillUnknown = !!(own.failed || own.partial);
        var sets = r.map(function (ans, i) {
          var left = ans.rows;
          var survivor = left.length === 1 && flagId &&
            idsOfList(left[0].scene, 'tags').indexOf(flagId) !== -1 ? left[0].scene : null;
          return { value: variantValue(gone[i]), others: left.length, survivor: survivor, lone: false };
        });
        var mine = variantValues(input.stash_ids).concat(keep);
        // Each survivor looked up once, whichever sets it is left in.
        var seen = {}, checks = [];
        sets.forEach(function (st) {
          if (!st.survivor || hasOwn(seen, String(st.survivor.id))) return;
          seen[String(st.survivor.id)] = true;
          checks.push(survivorAlone(st.survivor, input, mine, field).then(function (alone) {
            sets.forEach(function (o) {
              if (o.survivor && String(o.survivor.id) === String(st.survivor.id)) o.lone = alone;
            });
          }));
        });
        return Promise.all(checks).then(function () {
          var lone = [], ids = {};
          sets.forEach(function (st) {
            if (st.lone && !hasOwn(ids, String(st.survivor.id))) {
              ids[String(st.survivor.id)] = true;
              lone.push(st.survivor);
            }
          });
          var plan = { gone: gone, field: field, keep: keep, flagId: flagId,
            flagName: flagTagName(s), cfChanged: keep.length !== lines.length,
            unflagSelf: flagged && !still && !stillUnknown, still: flagged ? still : 0,
            stillUnknown: flagged && stillUnknown,
            sets: sets, lone: lone };
          return plan.cfChanged || plan.unflagSelf || plan.lone.length ? plan : null;
        });
      });
    });
  }

  // Whether the one scene left in the dropped id's set has no variant anywhere else:
  // its own ids and lines are read and matched, since the dropped id never named the
  // other sets it may sit in. The edited scene counts only through what it still
  // carries after the save. A lookup that fails answers "not alone" - a flag left on
  // is the flag task's to take off, a flag taken off wrongly is a lost mark.
  function survivorAlone(sc, input, mine, field) {
    return gqlRequest('query SVRSurvivor($id: ID!) { findScene(id: $id) ' +
      '{ id custom_fields stash_ids { endpoint stash_id } } }', { id: String(sc.id) })
      .then(function (d) {
        var full = (d || {}).findScene || {};
        var vals = variantValues(full.stash_ids).concat(splitTerms(customField(full, field), '\n'));
        return findVariants({ id: String(sc.id), stash_ids: full.stash_ids || [],
          custom_fields: full.custom_fields || {} }).then(function (r) {
          if (r.failed || r.partial) return false;
          var others = r.rows.filter(function (row) { return String(row.scene.id) !== String(input.id); });
          var withMe = mine.some(function (v) { return vals.indexOf(v) !== -1; });
          return !others.length && !withMe;
        });
      }).then(null, function () { return false; });
  }

  function cleanupLines(p) {
    var out = p.gone.map(function (e) {
      return ['The stash-id ', fieldLinePart(variantValue(e)), ' comes off this scene.'];
    });
    if (p.cfChanged) {
      out.push('Remove ' + (p.gone.length === 1 ? 'its line' : 'their lines') + ' from the "' +
        p.field + '" custom field' + (p.keep.length
          ? ', keeping ' + plural(p.keep.length, 'other line') + '.'
          : ' - the field comes off the scene.'));
    }
    if (p.unflagSelf) {
      out.push('Remove the tag ' + tagQuoted(p.flagName) + ' from this scene: no other scene shares ' +
        'what it still carries.');
    } else if (p.still) {
      out.push('Keep the tag ' + tagQuoted(p.flagName) + ' on this scene: it still shares a variant ' +
        'stash-id with ' + plural(p.still, 'other scene') + '.');
    } else if (p.stillUnknown) {
      out.push('Keep the tag ' + tagQuoted(p.flagName) + ' on this scene: whether another scene still ' +
        'shares what it carries could not be read.');
    }
    var named = {};
    p.sets.forEach(function (st) {
      var which = p.gone.length > 1 ? ' in ' + st.value + '\'s set' : ' in the set';
      if (st.survivor && st.lone) {
        if (hasOwn(named, String(st.survivor.id))) return;
        named[String(st.survivor.id)] = true;
        out.push(['Remove the tag ' + tagQuoted(p.flagName) + ' from ', ref('scenes', st.survivor.id, (st.survivor.title || 'scene') + ' [' +
          st.survivor.id + ']'), ' too: it is the only variant left' + which + '.']);
      } else if (st.survivor) {
        if (hasOwn(named, String(st.survivor.id))) return;
        named[String(st.survivor.id)] = true;
        out.push([ref('scenes', st.survivor.id, (st.survivor.title || 'Scene') + ' [' + st.survivor.id + ']', null, !st.survivor.title), ' keeps its tag: it still ' +
          'shares a variant stash-id with another scene.']);
      } else if (st.others > 1) {
        out.push(plural(st.others, 'other scene') + ' stay' + which + ' and keep their tag.');
      }
    });
    return out;
  }

  // Folds the plan into the save's own input; returns the scene ids whose flag the
  // save cannot carry and a bulk write must take off afterwards.
  function applyStashIdCleanup(p, input) {
    var after = [];
    if (p.cfChanged) {
      var cf = input.custom_fields || (input.custom_fields = {});
      var v = p.keep.join('\n');
      if (cf.full) { if (v) cf.full[p.field] = v; else delete cf.full[p.field]; }
      else if (v) { (cf.partial || (cf.partial = {}))[p.field] = v; }
      else cf.remove = (cf.remove || []).concat([p.field]);
    }
    if (p.unflagSelf) {
      if (hasOwn(input, 'tag_ids')) {
        input.tag_ids = (input.tag_ids || []).filter(function (t) { return String(t) !== p.flagId; });
      } else after.push(String(input.id));
    }
    p.lone.forEach(function (sc) { after.push(String(sc.id)); });
    return after;
  }

  // Recorded in Undo History like any other write here: the one bulk input, which Core
  // turns into a delta per scene.
  function unflagAfterSave(ids, flagId) {
    if (!ids.length) return;
    var lease = C.lease(PLUGIN_ID, 'Variant cleanup', LEASE_TTL_MS);
    var input = { ids: ids, tag_ids: { ids: [flagId], mode: 'REMOVE' } };
    gqlRequest(BULK_TAG_MUTATION, { input: input })
      .then(function () {
        lease.release();
        var pass = journalPass('Variant cleanup');
        pass.add('scenes', ids[0], '', input, { ids: ids, tag_ids: { ids: [flagId], mode: 'ADD' } });
        pass.finish();
      }, function (err) {
        lease.release();
        console.warn('[svr] the flag tag could not be removed from scene ' + ids.join(', ') +
          ': ' + err.message);
      });
  }

  // One question, two answers. Built from the same chrome as `Run` so the two dialogs
  // read as one plugin; Escape is Cancel, through the footer like everywhere else.
  // `info` makes it a message box: one Close, and no backup line, since it writes nothing.
  // `labels` ({ ok, cancel }): a question named by its answers - no backup warning, as it writes nothing on its own.
  function confirmDialog(title, lines, info, labels) {
    injectStyle();
    return new Promise(function (resolve) {
      var backdrop = el('div', 'svr-backdrop'), modal = el('div', 'svr-modal svr-confirm');
      backdrop.appendChild(modal);
      var head = el('div', 'svr-head');
      head.appendChild(el('div', 'svr-title', PLUGIN_SHORT_NAME + ' - ' + title));
      if (!info && !labels) {
        head.appendChild(el('div', 'svr-warn', 'Backing up your database before proceeding is strongly recommended.'));
      }
      modal.appendChild(head);
      var body = el('div', 'svr-confirm-body');
      lines.forEach(function (t) { body.appendChild(partNodes(el('div', 'svr-line'), [].concat(t))); });
      modal.appendChild(body);
      var foot = el('div', 'svr-foot');
      var ok = button(labels ? labels.ok : 'Apply', null, PLUGIN_BTN_VARIANT), cancel = button(labels ? labels.cancel : info ? 'Close' : 'Cancel');
      if (info) ok.className += ' svr-hidden';
      if (labels && labels.okTip) ok.title = labels.okTip;
      var stub = { closeBtn: cancel, backdrop: backdrop };
      function done(v) {
        unwireEscape(stub);
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        resolve(v);
      }
      ok.addEventListener('click', function () { done(true); });
      cancel.addEventListener('click', function () { done(false); });
      foot.appendChild(ok);
      foot.appendChild(cancel);
      modal.appendChild(foot);
      document.body.appendChild(backdrop);
      wireEscape(stub, 'svr');
      var first = info ? cancel : ok;
      if (first.focus) first.focus();
    });
  }

  // ── A stash-id put on: the set it joins ───────────────────────────────────
  //
  // The mirror of the question above, as a notice rather than a write: a save that
  // adds a stash-id other scenes carry has made or grown a variant set, and the field
  // line and the flag tag that record that are the two tasks' to write. Nothing is
  // held - the save is through - and nothing is written; the box says what happened
  // and which tasks catch up. An id nobody else carries is not a set, and is not news.
  var JOINED_TITLE = 'Variant Set Joined';

  function noteJoinedSets(before, input, s) {
    var added = (input.stash_ids || []).filter(function (e) {
      return !(before.stash_ids || []).some(function (k) { return sameStashId(k, e); });
    });
    if (!added.length) return;
    var field = fieldName(s);
    Promise.all([tagTree()].concat(added.map(function (e) { return probeSet(input.id, field, [e]); })))
      .then(function (r) {
        var flagName = flagTagName(s);
        var hit = tagsMatchingName(r[0], flagName)[0];
        var flagId = hit ? String(hit.id) : null;
        var lines = [];
        r.slice(1).forEach(function (ans, i) {
          var others = ans.rows.map(function (row) { return row.scene; });
          if (!others.length) return;
          var flagged = others.some(function (sc) {
            return flagId && idsOfList(sc, 'tags').indexOf(flagId) !== -1;
          });
          lines.push(['The stash-id ', fieldLinePart(variantValue(added[i])), ' is shared with ' +
            plural(others.length, 'other scene') + ': '].concat(listParts(others.map(function (sc) {
              return ref('scenes', sc.id, (sc.title || 'scene') + ' [' + sc.id + ']', null, !sc.title);
            })), ['. This ' + (flagged ? 'extends' : 'creates') + ' a multi-variant set.']));
        });
        if (!lines.length) return null;
        // What the set still needs, by the plan the offered dialog would list: offered while there is any, said where there
        // is none, and where that could not be read the two tasks are named instead - unknown is not "nothing to do".
        var scene = { id: String(input.id), stash_ids: input.stash_ids || [] };
        return findVariants(scene).then(function (found) {
          // Not whole without the saved scene among its own variants either: the plan is made around it.
          var whole = !found.failed && !found.partial && !!found.flag && !!found.self, need = setupJobs(found).length;
          var name = SETUP_TASK_NAME.replace(/\.\.\.$/, '');
          if (!whole) {
            lines.push('Running ' + TASK_NAME.replace(/\.\.\.$/, '') + ' and ' +
              FLAG_TASK_NAME.replace(/\.\.\.$/, '') + ' is recommended, so the "' + field +
              '" custom field and the "' + flagName + '" tag catch up with it.');
          } else if (need) {
            lines.push(name + ' lists what the "' + field + '" custom field and the "' + flagName +
              '" tag need to catch up with it, for this set alone. Nothing is written until you approve there.');
          } else {
            lines.push('The "' + field + '" custom field and the "' + flagName + '" tag already record it.');
          }
          if (!whole || !need) return confirmDialog(JOINED_TITLE, lines, true);
          return confirmDialog(JOINED_TITLE, lines, false, { ok: SETUP_TASK_NAME, cancel: 'Close',
            okTip: '# List what this set\'s field and flag tag need\nWhat **' + TASK_NAME.replace(/\.\.\.$/, '') + '** and **' +
              FLAG_TASK_NAME.replace(/\.\.\.$/, '') + '** do for the whole library, for this set alone.\n---\nEverything is ' +
              'listed first \u00b7 nothing is written until you approve.' })
            .then(function (ok) { if (ok) startRun(SETUP_TASK, scene); });
        });
      }, function (err) {
        console.warn('[svr] could not look up the set a stash-id on scene ' + input.id +
          ' joins: ' + err.message);
      });
  }

  // The pass the cleanup's change to the variant field carries past Custom Fields Bulk Editor's lock (`__GTTx__.lockPass`, as Alternate
  // Titles & Studios hands its lists over): a lock stops edits by hand, never a plugin's own write. Its guard sees the change - and
  // refused it - wherever it sits inside this plugin's save watch, which is whenever this plugin started after it (`whenFieldNames`:
  // the settings read landing after the scripts loaded). The one value for the one scene; `null` where the field goes with its last line.
  function cleanupPass(p, id) {
    return p.cfChanged ? { key: 'Scene:' + id + '|' + p.field, pass: { field: p.field, value: p.keep.join('\n') || null } } : null;
  }

  // The held save, with the answer folded in. Resolves to the ids to unflag after it,
  // or null when the save goes through as posted.
  function askStashIdCleanup(before, input, args, s) {
    return planStashIdCleanup(before, input, s).then(null, function (err) {
      console.warn('[svr] could not plan the stash-id cleanup for scene ' + input.id +
        ', so the save goes through as posted: ' + err.message);
      return null;
    }).then(function (p) {
      if (!p) return null;
      return confirmDialog(CLEANUP_TITLE, cleanupLines(p)).then(function (ok) {
        var body = JSON.parse(args[1].body), inp = body.variables.input;
        var after = ok ? applyStashIdCleanup(p, inp) : [], pass = ok ? cleanupPass(p, inp.id) : null;
        var ns = window.__GTTx__ = window.__GTTx__ || {};
        if (pass) (ns.lockPass = ns.lockPass || {})[pass.key] = pass.pass;
        if (!ok) inp.stash_ids = (inp.stash_ids || []).concat(p.gone);
        var init = {}, k;
        for (k in args[1]) if (hasOwn(args[1], k)) init[k] = args[1][k];
        init.body = JSON.stringify(body);
        args[1] = init;
        return { input: inp, after: after, flagId: p.flagId, pass: pass && pass.key };
      });
    });
  }

  function watchSave(orig, self, args, input) {
    args = Array.prototype.slice.call(args);
    var settingsNow = null, own = ownSave(args[1]);
    return writeSettings().then(function (s) {
      settingsNow = s;
      // The snapshot serves two readers: the propagate offer, behind its switch, and the
      // stash-id question, which has no switch and needs only saves carrying ids.
      if (!s.c1PropagateOnSave && !hasOwn(input, 'stash_ids')) return null;
      return gqlRequest(SAVE_SNAPSHOT_QUERY, { id: String(input.id) }).then(function (d) {
        return (d || {}).findScene || null;
      }, function () { return null; });   // a lost snapshot must not lose the save
    }).then(function (before) {
      var asked = before && hasOwn(input, 'stash_ids')
        ? askStashIdCleanup(before, input, args, settingsNow) : Promise.resolve(null);
      return asked.then(function (a) {
        if (a) input = a.input;
        return a;
      }).then(function (a) {
        var resp = orig.apply(self, args);
        if (a && a.pass) { var spent = function () { delete ((window.__GTTx__ || {}).lockPass || {})[a.pass]; }; resp.then(spent, spent); }   // the pass, as the save settles
        // A side listener, never a link in the save's own chain: nothing this plugin
        // does can delay or fail the response Stash is waiting for.
        mutationSucceeded(resp).then(function (ok) {
          if (!ok) return;
          if (a) unflagAfterSave(a.after, a.flagId);
          // A mounted pane's rows and deltas describe the scene this save just changed,
          // so it re-reads - whatever the propagate switch says, since the staleness
          // does not depend on it. The same door the dialogs' dirty close uses.
          if (_paneRefresh) _paneRefresh();
          if (_tabRefresh) _tabRefresh();
          if (before && settingsNow.c1PropagateOnSave) {
            (own ? altsLanded(input, before) : Promise.resolve(input)).then(function (inp) { offerSettled(inp, before); });
          }
          if (before && hasOwn(input, 'stash_ids')) noteJoinedSets(before, input, settingsNow);
        }, function () {});
        return resp;
      });
    }, function () { return orig.apply(self, args); });
  }

  function installSaveWatch() {
    if (typeof window.fetch !== 'function') return;
    var orig = window.fetch;
    window.fetch = function (url) {
      try {
        if (!/\/graphql([?#]|$)/.test(String(url))) return orig.apply(this, arguments);
        var input = sceneSaveOf(arguments[1]);
        if (!input) return orig.apply(this, arguments);
        if (foreignLease(PLUGIN_ID)) return orig.apply(this, arguments);
        return watchSave(orig, this, arguments, input);
      } catch (e) {
        return orig.apply(this, arguments);
      }
    };
  }

  // ── Not pushing a tag the hierarchy makes redundant ───────────────────────
  //
  // A scene tagged both `Blonde` and its parent `Hair Colour` carries one tag that
  // says nothing the other does not, and pushing that redundancy onto every variant
  // spreads it. `NormalizeParentTags` is the plugin that decides what "redundant"
  // means - it owns the hierarchy walk *and* the exclusion filters a user configures
  // over there - so this asks it rather than copying the rules, which is the drift its
  // API exists to end.
  //
  // **It asks a different question from `PropagateTagsAndPerformers`, deliberately.**
  // That plugin gates on `autoMode === 'prune'`, because its question is "will the
  // sibling take this tag off again in a moment" - a type nobody prunes automatically
  // is a type where adding it is harmless. This plugin's question is "is this tag
  // redundant *as data* before I copy it to three more scenes", and the answer does
  // not depend on whether anyone tidies up afterwards. `plan` answers without the
  // mode, so nothing is being worked around: the two callers ask what each needs. It is found by
  // Core's `nptApi`.
  // Named as the user will see it: the whole point of the line is to send them to that
  // plugin's own settings group, which they then have to find.
  var NPT_NAME = 'ᝯㄝₓ Normalize Parent Tags';
  var NPT_API_MIN = '3.2.0';   // the release that publishes `prepare`, for the log line

  // ── Handing a renamed title to Entity Name Maintainer ─────────────────────
  //
  // Every title this plugin writes is a rename that sibling would offer to carry into
  // the library's text - except that it stands down for the lease the writes go out
  // under, and rightly: a bulk run must not raise a dialog per scene. So the titles
  // are handed to it by name instead, once the lease is given back, and it offers
  // them in one dialog. A sibling too old to take them is named in the log; no
  // sibling at all is silence, since there is nobody to send the reader to.
  var ENM_ID = 'EntityNameMaintainer';
  var ENM_NAME = 'ᝯㄝₓ Entity Name Maintainer';
  var ENM_API_MIN = '2.2.0';   // the release that publishes `renamed`, for the log line

  function enmApi() {
    var api = coop().api && coop().api[ENM_ID];
    return api && typeof api.renamed === 'function' ? api : null;
  }

  function handRenames(run) {
    var list = run.renamed || [];
    run.renamed = [];
    if (!list.length) return;
    var api = enmApi();
    if (!api) {
      // COMPAT: an Entity Name Maintainer older than 2.2.0, which publishes no `renamed`
      // (since Scene Variants 1.14.0); remove when never on its own: a sibling may lag.
      if (coop().respecters[ENM_ID]) {
        run.msg('INFO', plural(list.length, 'renamed title was', 'renamed titles were') +
          ' not handed to ' + ENM_NAME + ': the one on this page is older than ' + ENM_API_MIN + '.');
      }
      return;
    }
    // One call for the lot, so the sibling knows the batch: two partials whose indexes
    // were swapped must not be offered as mentions of each other's old title. A sibling
    // from before the batch shape answers with no count, and is handed them one by one.
    var taken = api.renamed({ type: 'scene', owner: PLUGIN_SHORT_NAME, renames: list });
    // COMPAT: an Entity Name Maintainer older than 2.3.0, which takes one rename per call
    // (since Scene Variants 1.16.1); remove when never on its own: a sibling may lag.
    if (typeof taken !== 'number') {
      taken = list.filter(function (r) {
        return api.renamed({ type: 'scene', id: r.id, from: r.from, to: r.to,
          owner: PLUGIN_SHORT_NAME }) === true;
      }).length;
    }
    if (!taken) return;
    run.msg('INFO', plural(taken, 'renamed title was', 'renamed titles were') + ' handed to ' +
      ENM_NAME + ', which offers to update mentions of the old ' +
      (taken === 1 ? 'title' : 'titles') + ' - one dialog listing every mention, none if nothing mentions ' + (taken === 1 ? 'it' : 'them') + '.');
  }

  // A bound pruner, or null. Resolved once per run and read synchronously from the
  // planner, which is the whole reason the sibling's `plan` is not a promise.
  function nptPruner(s) {
    if (!s.c3SkipRedundantTags) return Promise.resolve(null);
    var api = nptApi();
    if (!api) return Promise.resolve(null);
    return api.prepare({ entityType: 'scenes' }).then(function (w) {
      // Feature-detected rather than version-gated: the number is for a log line.
      return w && typeof w.plan === 'function' ? w : null;
    }, function () { return null; });   // a sibling that cannot answer is not asked
  }

  // Which of `ids` the sibling would prune off this target. Asked against the tags the
  // target would actually be carrying - its own plus the ones under consideration -
  // because a tag is redundant for being implied by *any* of them, most often by one
  // that was already there.
  function redundantOf(pruner, target, ids) {
    var all = {}, out = {};
    idsOfList(target, 'tags').forEach(function (id) { all[id] = true; });
    ids.forEach(function (id) { all[String(id)] = true; });
    var list = Object.keys(all);
    var res = null;
    // A sibling that throws is one that is not asked again here; this decides what to
    // skip and never what to write, so failing open is right.
    try { res = pruner.plan({ mode: 'prune', tagIds: list }); } catch (e) { return out; }
    if (!res || !res.remove) return out;
    res.remove.forEach(function (id) { out[String(id)] = true; });
    return out;
  }

  // What a run says about the filter once, after its listing: what it dropped, or why
  // it dropped nothing. A setting that is on and silently doing nothing is the failure
  // this line exists to prevent.
  function reportPruneFilter(run, s) {
    if (!s.c3SkipRedundantTags) return;
    if (run.pruner) {
      if (run.pruned) {
        run.msg('INFO', plural(run.pruned, 'tag was', 'tags were') + ' not listed: ' +
          'the tag hierarchy already implies ' +
          (run.pruned === 1 ? 'it' : 'them') + ' through another tag the scene carries.');
      }
      return;
    }
    // COMPAT: the first branch is a Normalize Parent Tags older than 3.2.0, which publishes no
    // `prepare` (since Scene Variants 0.33.0); remove when never on its own: a sibling may lag.
    run.msg('INFO', 'Redundant tags are not being filtered: ' +
      (nptApi() ? 'the copy of ' + NPT_NAME + ' running here is older than ' +
        NPT_API_MIN + '.'
        : NPT_NAME + ' is not installed, or is disabled, so nothing here can say ' +
          'which tags the hierarchy makes redundant.'));
  }

  // ── Reviewing every variant set in the library ────────────────────────────
  //
  // The two per-scene doors into synchronization - the tab's button and the save
  // dialog - both start from a scene the user is already looking at. This one starts
  // from the library: every multi-variant set, scored by how far apart its members
  // have drifted, worst first, so the sets worth a minute are the ones at the top.
  //
  // It is a *listing*, not a plan: nothing is written until a set and a source are
  // picked and Synchronize Set from Selected is pressed, at which point the same `planSyncScene`
  // that both other doors use lists the changes below, with the same boxes, the same
  // All bar, the same Apply N Changes and the same Undo.

  // With a naming rule and a base, a title counts against a set only where it is not
  // the expected one - a partial named after its set is not drift, and a full-duration
  // scene's title is what the base is read from. Without a base, the plurality count.
  // Either way a scene carrying the base-title field is left out of the title count:
  // its name was pinned by hand, so its title differing is a decision, not drift.
  function setDelta(scenes, skip, coverBy, expectedBy, baseField) {
    var out = setDeltaRaw(scenes, skip, coverBy);
    var counted = baseField ? scenes.filter(function (sc) {
      var v = sc.custom_fields && sc.custom_fields[baseField];
      return !(typeof v === 'string' && trim(v));
    }) : scenes;
    if (expectedBy) {
      out.title = counted.filter(function (sc) {
        return hasOwn(expectedBy, String(sc.id)) && (sc.title || '') !== expectedBy[String(sc.id)];
      }).length;
    } else if (counted.length !== scenes.length) {
      out.title = setDeltaRaw(counted, skip, null).title;
    }
    return out;
  }

  // ── Rename Variants: naming a partial after its set ────────────────────────
  //
  // A partial-duration scene is expected to be called "<base><postfix>", or with an
  // index after the postfix where the set has more than one partial. The base is
  // what the set's titles share once the plugin's own postfix is taken off, a
  // remembered base on any member first; the full-duration members are never renamed,
  // since the base is read from them. Everything here is pure: the task and the
  // review's title count both call it.

  // ── The index counter ─────────────────────────────────────────────────────
  //
  // The first index is a string, and its spelling is the whole rule: "1" counts 1, 2,
  // 3; "01" counts 01, 02 ... 99, 100; "A" counts A ... Z, AA, AB; "AA" starts at AA
  // and runs to ZZ, then AAA. Digits count in base ten, letters in the bijective base
  // twenty-six a spreadsheet names its columns in, padded to the first index's length
  // and growing past it rather than stopping. Anything else - "#1", "A1", "Aa" - counts
  // as "1": `start` is where such a spelling counts from, since it has no value of its own.
  // So does one too long for a number to hold exactly, where n + 1 is n and counting on
  // from it never ends.
  function indexAlphabet(first) {
    if (!first) return null;   // no index at all
    var a = /^[0-9]+$/.test(first) ? { kind: 'digits', width: first.length }
      : /^[A-Z]+$/.test(first) ? { kind: 'upper', width: first.length }
      : /^[a-z]+$/.test(first) ? { kind: 'lower', width: first.length } : null;
    return a && indexValue(first, a) <= 9007199254740991 ? a : { kind: 'digits', width: 1, start: 1 };
  }
  function indexValue(str, alpha) {
    if (alpha.kind === 'digits') return parseInt(str, 10);
    var n = 0, s = str.toUpperCase();
    for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
    return n;
  }
  function indexString(n, alpha) {
    if (alpha.kind === 'digits') {
      var d = String(n);
      while (d.length < alpha.width) d = '0' + d;
      return d;
    }
    var out = '';
    while (n > 0) {
      var r = (n - 1) % 26;
      out = String.fromCharCode(65 + r) + out;
      n = Math.floor((n - 1) / 26);
    }
    while (out.length < alpha.width) out = 'A' + out;
    return alpha.kind === 'lower' ? out.toLowerCase() : out;
  }
  // The pattern one index of this alphabet wears, for reading an index off a title.
  function indexPattern(alpha) {
    return alpha.kind === 'digits' ? '[0-9]+' : alpha.kind === 'upper' ? '[A-Z]+' : '[a-z]+';
  }

  // The same, with every run of spaces matching any run of whitespace: a title typed with
  // two spaces, or a non-breaking one, before its index is still in the expected shape,
  // so it keeps its index and is only respaced rather than renumbered.
  function looseRe(s) { return escapeRe(s).replace(/\s+/g, '\\s+'); }
  // Whitespace a log line cannot show: doubled, leading or trailing, or not a plain space.
  function oddSpacing(t) { return /\s\s|[^\S ]|^\s|\s$/.test(String(t || '')); }

  // ── The base-title ─────────────────────────────────────────────────────────
  //
  // Titles with this plugin's own postfix taken off, then the longest prefix they
  // share, cut back to a word boundary in every longer title and stripped of trailing
  // separators. "Song - Remastered" and "Song - Promo 2" give "Song"; "Songbird" and
  // "Song" give nothing, since the shared letters end inside a word.
  // What a partial wears when it has no index: the postfix without its trailing space.
  function bareTitle(base, postfix) { return (base + postfix).replace(/\s+$/, ''); }
  function stripPostfix(title, postfix, alpha) {
    // With no postfix there is nothing to tell an index from a number in the name, so
    // every title votes whole: "Episode 12" must not vote "Episode".
    if (!postfix) return title;
    var re = new RegExp('(' + looseRe(postfix) + (alpha ? indexPattern(alpha) : '') + '|' +
      looseRe(bareTitle('', postfix)) + ')\\s*$');
    return title.replace(re, '');
  }
  function commonPrefix(titles) {
    if (!titles.length) return '';
    var p = titles[0];
    titles.forEach(function (t) {
      var i = 0;
      while (i < p.length && i < t.length && p.charAt(i) === t.charAt(i)) i++;
      p = p.slice(0, i);
    });
    var insideWord = function () {
      return titles.some(function (t) { return t.length > p.length && /[0-9A-Za-zÀ-￿]/.test(t.charAt(p.length)); });
    };
    while (p.length && insideWord()) p = p.slice(0, -1);
    return p.replace(/[\s\-–—_:|,.;(\[]+$/, '');
  }

  // `members`: [{ id, title, role ('fl'|'pl'|other), duration, size, custom_fields }].
  // `naming`: { postfix, first, baseField, skipField }.
  // Returns { base, from: 'field'|'prefix'|'full'|null, voters }. `leadId`, for a sync
  // planned from one scene: that scene alone votes where it is full-duration, else the
  // full-duration members do - the save that just renamed a scene is the base now, and
  // the partials still wearing the old one would vote the new one down to nothing.
  function baseOf(members, naming, leadId) {
    var alpha = indexAlphabet(naming.first);
    var pinned = null;
    // A remembered base on any member wins, the full-duration member's first.
    members.slice().sort(function (a, b) { return (a.role === 'fl' ? 0 : 1) - (b.role === 'fl' ? 0 : 1); })
      .forEach(function (m) {
        var v = m.custom_fields && m.custom_fields[naming.baseField];
        if (pinned === null && typeof v === 'string' && trim(v)) pinned = trim(v);
      });
    if (pinned !== null) return { base: pinned, from: 'field' };
    var titled = members.filter(function (m) { return typeof m.title === 'string' && m.title; });
    // Who votes on the prefix: the full-duration members alone, where the set has any -
    // the base is read from them, and a partial still wearing an old base would vote a
    // new one down to what the two share ("Adventures #04, Scene #04" against "Adventures
    // #04 - Scene 4 - Promo 1" is "Adventures #04"). With none, the partials already
    // named in the expected shape; a partial titled any old way is what the rename is
    // for. With no such member either, every titled member votes.
    var lead = leadId != null ? titled.filter(function (m) { return m.id === String(leadId); })[0] : null;
    var full = titled.filter(function (m) { return m.role === 'fl'; });
    var voters = lead && lead.role === 'fl' ? [lead] : full.length ? full : titled.filter(function (m) {
      return !lead && stripPostfix(m.title, naming.postfix, alpha) !== m.title;
    });
    if (!voters.length) voters = titled;
    var prefix = commonPrefix(voters.map(function (m) { return stripPostfix(m.title, naming.postfix, alpha); }));
    if (!prefix) return { base: '', from: null, voters: [] };
    return { base: prefix, from: voters.length === 1 && voters[0].role === 'fl' ? 'full' : 'prefix', voters: voters };
  }

  // Partials in the order the tab shows them - longest first, then the bigger file,
  // then the lower id - which is the order their indexes count in.
  function partialOrder(a, b) {
    return (b.duration || 0) - (a.duration || 0) || (b.size || 0) - (a.size || 0) ||
      (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0);
  }

  // The expected title of every partial-duration member, against the base. One partial
  // wears the postfix alone, or the first index where the setting says so; several wear
  // it with an index. An index a title already
  // carries in the expected shape is kept unless `renumber`, so a run does not renumber
  // a set that was numbered by hand; the rest take the next free index in order.
  // Full-duration members are never renamed: their titles are what the base is read from.
  // Returns [{ member, expected, kept, skipped }] for every partial, expected === title
  // where nothing would change.
  function expectedTitles(members, naming, base, renumber) {
    var alpha = indexAlphabet(naming.first);
    var partials = members.filter(function (m) { return m.role === 'pl'; }).sort(partialOrder);
    var out = partials.map(function (m) {
      return { member: m, expected: m.title, kept: false, skipped: renameSkipped(m, naming) };
    });
    var live = out.filter(function (o) { return !o.skipped; });
    if (!base) return out;
    // A lone partial wears the postfix alone, unless one left alone wears it already.
    var bare = bareTitle(base, naming.postfix);
    // Spacing read loosely, as the shape is (`looseRe`): "Base  - Promo" wears it too.
    var bareTaken = out.some(function (o) { return o.skipped && tipText(o.member.title) === tipText(bare); });
    if (!alpha || (live.length === 1 && !naming.loneIndex && !bareTaken)) {
      live.forEach(function (o) { o.expected = bare; });
      return out;
    }
    var shape = new RegExp('^\\s*' + looseRe(base + naming.postfix) + '(' + indexPattern(alpha) + ')\\s*$');
    var taken = {};
    // A partial left alone keeps the index it wears, so no other is given it - read off the
    // end of its title after the postfix, whatever base it wears before that: it is left
    // alone precisely because its title is not the rule's ("Adventures #04 - Scene 4 -
    // Promo 1" in a set now based "Adventures #04, Scene #04"). With no postfix, only a
    // title in the expected shape says which number is an index.
    var worn = naming.postfix && /\S/.test(naming.postfix)
      ? new RegExp(looseRe(naming.postfix) + '(' + indexPattern(alpha) + ')\\s*$') : shape;
    out.forEach(function (o) {
      var m = o.skipped && worn.exec(o.member.title || '');
      if (m) taken[indexValue(m[1], alpha)] = true;
    });
    if (!renumber) {
      live.forEach(function (o) {
        var m = shape.exec(o.member.title || '');
        if (!m || taken[indexValue(m[1], alpha)]) return;
        taken[indexValue(m[1], alpha)] = true;
        o.kept = true;
        o.expected = base + naming.postfix + m[1];
      });
    }
    var n = alpha.start || indexValue(naming.first, alpha);
    live.forEach(function (o) {
      if (o.kept) return;
      while (taken[n]) n++;
      taken[n] = true;
      o.expected = base + naming.postfix + indexString(n, alpha);
    });
    return out;
  }

  // A member the naming rule leaves alone: the no-rename field, or the no-rename tag.
  function renameSkipped(m, naming) {
    return !!(m.custom_fields && m.custom_fields[naming.skipField]) || !!m.excluded;
  }

  // One member per scene, in the shape the naming functions read.
  function memberOf(sc, m) {
    var f = bestFile(sc) || {};
    return { id: String(sc.id), title: sc.title || '', role: classify(sc, m).role,
      duration: f.duration || 0, size: f.size || 0, custom_fields: sc.custom_fields || {},
      excluded: (sc.tags || []).some(function (t) { return !!m.noRename[String(t.id)]; }),
      scene: sc };
  }

  // { base, expected }: the set's base as `baseOf` read it, and { id: expected title }
  // over its partials, or null where the set has no base or no partial to rule on -
  // the tags unset, or a set of full-duration scenes - and the title is scored the way
  // it always was. `expectedMap` is what the review scores a title against.
  // `skipped`: { id: true } for every partial the rule leaves alone, which a sync never
  // offers a title, base or none.
  function namingOf(scenes, m, nm, leadId) {
    var members = scenes.map(function (sc) { return memberOf(sc, m); });
    var skipped = {};
    members.forEach(function (x) { if (x.role === 'pl' && renameSkipped(x, nm)) skipped[x.id] = true; });
    var b = baseOf(members, nm, leadId);
    if (!b.base) return { base: b, expected: null, skipped: skipped };
    var out = {}, any = false;
    expectedTitles(members, nm, b.base, nm.renumber).forEach(function (p) {
      if (p.skipped) return;
      out[p.member.id] = p.expected;
      any = true;
    });
    return { base: b, expected: any ? out : null, skipped: skipped };
  }
  function expectedMap(scenes, m, nm) { return namingOf(scenes, m, nm).expected; }

  // A partial's own base offered back to its set (the user, 2026-11-13: "What if I want to pick up the Promo version and replace
  // the Full?", "Yes, want it. Make sure everything is resync'ed properly so that the base name is consistant across variants"): a
  // Synchronize from a partial wearing the set's postfix over a base other than the one read from the full-duration titles -
  // never a base pinned in the field, which the titles do not decide - offers its base whole: each full-duration scene's title
  // and every partial's under it, the rule's own names (`expectedTitles`). Null where it does not apply.
  function altBaseOf(scenes, m, nm, sourceId, nmg) {
    if (!nmg || !nmg.base || !nmg.base.base || nmg.base.from === 'field') return null;
    var members = scenes.map(function (sc) { return memberOf(sc, m); });
    var src = members.filter(function (x) { return x.id === String(sourceId); })[0];
    if (!src || src.role !== 'pl' || renameSkipped(src, nm) || !src.title || !members.some(function (x) { return x.role === 'fl'; })) return null;
    var own = stripPostfix(src.title, nm.postfix, indexAlphabet(nm.first));
    if (!own || own === src.title || own === nmg.base.base) return null;
    var titles = {};
    expectedTitles(members, nm, own, nm.renumber).forEach(function (x) { if (!x.skipped) titles[x.member.id] = x.expected; });
    members.forEach(function (x) { if (x.role === 'fl') titles[x.id] = own; });
    return { base: own, was: nmg.base.base, titles: titles };
  }
  // Its title lines ticked and unticked together, so the set is never left half renamed; and said once.
  function linkAltBase(run) {
    if (!run.altBase) return;
    var grp = (run.jobs || []).filter(function (j) { return j.altBase && j.box; });
    if (!grp.length) return;
    grp.forEach(function (j) {
      j.box.addEventListener('click', function () {
        grp.forEach(function (o) { if (o !== j && !isLocked(o)) tickBox(o, j.box.checked); });
        run.syncFooter();
      });
    });
    run.msg('INFO', 'This scene carries "' + run.altBase.base + '" where its set\'s base is "' + run.altBase.was + '": its title lines offer "' +
      run.altBase.base + '" as the base instead - the full-duration scene\'s title and every partial\'s under it, ' + plural(grp.length, 'line') +
      ', unticked. Ticking one ticks them all, so the set is never half renamed. Left unticked, no title changes; a Synchronize from the ' +
      'full-duration scene keeps "' + run.altBase.was + '".');
  }

  // ── The title rules, in one dialog ────────────────────────────────────────
  //
  // Eight settings about one thing - how a partial-duration scene is titled - had
  // eight rows on Stash's settings page, beside the tags and the switches the tab
  // itself runs on, and the page read as a wall. They are one dialog now, opened from
  // one row of the group: stored under the same keys, so nothing already set moves,
  // and written whole the way every settings write here is.
  var TITLE_TASK_NAME = 'Variants Title...';

  var TITLE_FIELDS = [
    { key: 'c5PropagateTitleOnSave', bool: true, label: 'Rename Variants After a Title Change', warn: true,
      tip: '# Rename Variants After a Title Change ((off by default))\n' +
        'Also list the title in the propagate dialog when a save changed it, each partial named under the new base.\n\n' +
        'Off by default: a title is the one value a variant most deliberately owns, so pushing one as it is is opted into twice - ' +
        'here and then per line in the dialog, where such a line starts ((unticked)). A partial\'s title under the naming rule ' +
        'starts ((ticked)): the rule gives it.\n' +
        '---\n' +
        'While this is off, a dialog raised by a save that changed the title says so in its listing rather than silently dropping ' +
        'the change. Only the save-triggered dialog reads this: the **Synchronize Variants** button on the tab always lists titles, ' +
        'unticked.' },
    { key: 'e1PartialPostfix', label: 'Partial-duration Title Postfix', warn: 'semi',
      tip: '# Partial-duration Title Postfix\n' +
        'What goes after the set\'s base-title to title a partial-duration scene, separators included: nothing is added between ' +
        'the base and the postfix, or between the postfix and the index.\n\n' +
        '((default)) `" - Promo "`, so:\n' +
        'A cut of `Song` :: `Song - Promo` - a trailing space is dropped when no index follows\n' +
        'Two cuts :: `Song - Promo 1` and `Song - Promo 2`\n' +
        '`\' - cut #\'` with a first index of `00` :: gives `Song - cut #00`\n' +
        'Empty :: means no postfix: `Song1` and `Song2`, or `Song` alone with no first index either.' },
    { key: 'e2FirstIndex', label: 'First Partial Index', warn: 'semi',
      tip: '# First Partial Index\n' +
        'The index the first partial of a set gets when a set has more than one - or always, with the switch below - and how ' +
        'the rest are counted: its spelling is the rule.\n\n' +
        '`1` :: counts 1, 2, 3\n' +
        '`01` :: counts 01, 02 and on past 99\n' +
        '`A` :: counts A to Z then AA\n' +
        '`AA` :: runs to ZZ then AAA\n' +
        'Empty :: means no index at all: every partial wears the postfix alone.\n' +
        '---\n' +
        'It follows the postfix with nothing between them. Indexes are handed out longest scene first, and an index a title ' +
        'already carries in the expected shape is kept.' },
    { key: 'e2bIndexLonePartial', bool: true, label: 'Index a Set\'s Only Partial', warn: 'semi',
      tip: '# Index a Set\'s Only Partial\nOn: a set with a single partial-duration scene gets the first index too: ' +
        '\'Song - Promo 1\'. Off: it wears the postfix alone: \'Song - Promo\'.\n\nNothing ' +
        'changes without a first index.' },
    { key: 'e2cRenumberByDuration', bool: true, label: 'Renumber by Duration', warn: 'semi',
      tip: '# Renumber by Duration\n' +
        'On: every partial of a set is expected to carry the index its duration gives it, longest first, so a set numbered the ' +
        'other way round is title drift and each dialog offers the swap.\n\n' +
        'Off: a partial already carrying an index in the expected shape keeps it wherever it falls, and only unnumbered partials ' +
        'take the next free one.\n' +
        '---\n' +
        'The box in the **Rename Variants** dialog starts from this and overrides it for that dialog only. A scene marked in the ' +
        'no-rename field or wearing the no-rename tag keeps its title either way.' },
    { key: 'e3BaseNameField', cfDefault: BASE_FIELD_DEFAULT, label: 'Variant Base-Title Custom Field', warn: 'semi',
      tip: '# Variant Base-Title Custom Field\n' +
        'The custom field whose value names a variant set: whatever is written in it on any scene of the set is the **base** every ' +
        'partial is titled from, before the postfix and the index. Empty means the default name, `' + BASE_FIELD_DEFAULT + '`.\n\n' +
        '## Which value counts\n' +
        '- Read off every scene of the set, the full-duration one first: where several carry a value, the full-duration scene\'s ' +
        'wins, then the first partial found.\n' +
        '- A value on a partial alone still names the set.\n' +
        '- Spaces around it are dropped, and a blank value counts as not set.\n' +
        'Value found :: the titles are not read at all - no shared prefix, no falling back to the full-duration title.\n' +
        'None :: the base is what the set\'s titles share once the postfix is taken off, or the full-duration scene\'s title when ' +
        'they share nothing.\n' +
        '!! Partials only: either way the base titles the partials alone - a full-duration scene is never renamed, so the field on ' +
        'it changes nothing but its partials\' titles.\n' +
        '---\n' +
        'Read everywhere the rule applies - **Rename Variants**, **Synchronize Variants** and **Synchronize Set from Selected**, the ' +
        'offer after a save, and the title drift the review and the tab count. Never written by this plugin, and never checked ' +
        'against the titles: a value left on a partial from a set it used to belong to names the whole set. A scene marked in the ' +
        'no-rename field or wearing the no-rename tag keeps its title whatever the base is.' },
    { key: 'e4NoRenameField', cfDefault: SKIP_FIELD_DEFAULT, label: 'Variant No-Rename Custom Field', warn: 'semi',
      tip: '# Variant No-Rename Custom Field\n' +
        'A custom field that, set to anything on a scene, keeps every title rule from proposing a title for it. Empty means the ' +
        'default name, `' + SKIP_FIELD_DEFAULT + '`.\n\n' +
        'For the partial that falls outside the rule. The scene is still counted as a member of its set - its title is simply ' +
        'never the one the set would give it, and never counted as drift.' },
    { key: 'e5NoRenameTag', label: 'Exclude Scenes Carrying This Tag From Renaming', warn: 'semi', tag: true,
      tip: '# Exclude Scenes Carrying This Tag From Renaming\n' +
        'The name of a tag: a scene carrying it, or any tag filed under it, is left alone by every title rule, the same way the ' +
        'no-rename field leaves one alone.\n' +
        '---\n' +
        'Matched by name or alias, without regard to case, like the tags on the settings page. Empty excludes nothing.' },
  ];

  var _title = null;

  function TitleDialog() {
    this.boxes = {};
    this.remarks = [];
    this.stored = null;
    this.saving = false;
  }

  TitleDialog.prototype.build = function () {
    injectStyle();
    var self = this;
    this.backdrop = el('div', 'svr-backdrop');
    this.modal = el('div', 'svr-modal svr-narrow');
    this.backdrop.appendChild(this.modal);
    var head = el('div', 'svr-head');
    head.appendChild(el('div', 'svr-title', PLUGIN_SHORT_NAME + ' - ' + TITLE_TASK_NAME.replace(/\.\.\.$/, '')));
    head.appendChild(el('div', 'svr-legend', 'How a partial-duration scene is titled after ' +
      'its set, everywhere the rule is applied: Rename Variants, the Synchronize dialogs, ' +
      'the offer after a save, and the title drift the review and the tab count. Hover a ' +
      'line for what it does. Nothing is written until you press Save.'));
    this.noteEl = el('div', 'svr-note', 'Reading the current settings…');
    head.appendChild(this.noteEl);
    this.modal.appendChild(head);
    this.body = el('div', 'svr-form');
    TITLE_FIELDS.forEach(function (f) {
      var row = C.markLevel(el('label', 'svr-field'), f.warn);
      row.title = f.tip;
      var box = el('input', 'svr-field-box');
      box.type = f.bool ? 'checkbox' : 'text';
      box.disabled = true;
      box.addEventListener(f.bool ? 'click' : 'input', function () { self.refreshSave(); });
      var cap = el('span', 'svr-field-label', f.label);
      // The switch sits before its caption, as Stash's own do; a text box sits under it.
      if (f.bool) { row.appendChild(box); row.appendChild(cap); }
      else { row.appendChild(cap); row.appendChild(box); }
      // The library's tags, or the custom field names it uses, listed under the box as you type.
      if (!f.bool && f.tag) C.tagSuggest(box);
      else if (!f.bool && f.cfDefault) C.fieldSuggest(box);
      if (f.cfDefault) {
        // The field in force - the box, else the default - marked after the caption.
        var remark = function () {
          var field = trim(box.value) || f.cfDefault;
          if (cap._cf === field) return;
          var old = cap.nextSibling;
          if (old && old !== box && /\bgttx-cftipped\b/.test(String(old.className || ''))) row.removeChild(old);
          cap._cf = field;
          markField(cap, field);
        };
        box.addEventListener('change', remark);
        self.remarks.push(remark);
      }
      if (f.tag) {
        // A tag's 🔗 after the box, or a red ? where no tag has the name (Core's `tagMark`).
        var slot = el('span', 'svr-tagmark-slot');
        row.appendChild(slot);
        var retag = function () {
          var asked = (slot._asked = (slot._asked || 0) + 1);
          C.tagMark(box.value, true).then(function (node) {
            if (asked !== slot._asked) return;
            while (slot.firstChild) slot.removeChild(slot.firstChild);
            if (node) slot.appendChild(node);
          });
        };
        box.addEventListener('change', retag);
        self.remarks.push(retag);
      }
      // A laid-out tip (Core's `# `) leads with the caption: the note is the paragraph after it, marks off.
      row.appendChild(el('span', 'svr-field-note', tipText((C.tipIsRich(f.tip) ? C.tipPlain(f.tip).replace(/^.*\n/, '') : f.tip).split('\n\n')[0])));
      self.boxes[f.key] = box;
      self.body.appendChild(row);
    });
    this.modal.appendChild(this.body);
    var foot = el('div', 'svr-foot');
    this.saveBtn = button('Save' + C.pressDots('write'), 'svr-save', PLUGIN_BTN_VARIANT);
    this.saveBtn.disabled = true;
    this.saveBtn.title = 'Nothing has changed.';
    this.closeBtn = button('Cancel', 'svr-cancel');
    this.saveBtn.addEventListener('click', function () { if (C.pressTwice(self, self.saveBtn, 'write', 'save')) self.save(); });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    foot.appendChild(this.saveBtn);
    foot.appendChild(this.closeBtn);
    this.modal.appendChild(foot);
    wireEscape(this, 'svr');
    document.body.appendChild(this.backdrop);
    loadSettings(true).then(function (s) {
      if (_title !== self) return;
      self.stored = s;
      TITLE_FIELDS.forEach(function (f) {
        if (f.bool) self.boxes[f.key].checked = !!s[f.key];
        else self.boxes[f.key].value = s[f.key] == null ? '' : String(s[f.key]);
        self.boxes[f.key].disabled = false;
      });
      self.remarks.forEach(function (r) { r(); });
      self.noteEl.textContent = '';
      self.refreshSave();
    }, function (e) {
      if (_title !== self) return;
      self.noteEl.textContent = 'The current settings could not be read (' +
        (e && e.message ? e.message : e) + '). Saving from here would replace them with ' +
        'whatever the boxes hold, so Save stays disabled - close this and try again.';
    });
  };

  TitleDialog.prototype.values = function () {
    var out = {}, self = this;
    TITLE_FIELDS.forEach(function (f) {
      out[f.key] = f.bool ? !!self.boxes[f.key].checked : self.boxes[f.key].value;
    });
    return out;
  };

  TitleDialog.prototype.refreshSave = function () {
    var changed = false, v = this.values(), s = this.stored;
    if (s) TITLE_FIELDS.forEach(function (f) { if (v[f.key] !== s[f.key]) changed = true; });
    this.saveBtn.textContent = 'Save' + C.pressDots('write');   // its dots while it asks, as Core's settings stand now
    this.saveBtn.disabled = this.saving || !s || !changed;
    this.saveBtn.title = !s ? 'Still reading the current settings.'
      : !changed ? 'Nothing has changed.' : 'Write these settings.';
  };

  // The whole stored map goes back, per the rule `configurePlugin` forces (Core's
  // `writePluginSettings`). The cache
  // takes the new values at once: the next dialog that names a partial reads them
  // through `settingsReady`, which would otherwise serve the old ones for ten seconds.
  TitleDialog.prototype.save = function () {
    if (this.saving || this.saveBtn.disabled) return;
    var self = this, v = this.values();
    this.saving = true;
    this.refreshSave();
    this.noteEl.textContent = 'Saving…';
    writePluginSettings(PLUGIN_ID, v, 'SVRSaveTitleSettings').then(function () {
      if (_settings) for (var k in v) if (hasOwn(v, k)) _settings[k] = v[k];
      if (_title === self) self.close();
    }, function (e) {
      self.saving = false;
      if (_title !== self) return;
      self.refreshSave();
      self.noteEl.textContent = 'The settings could not be saved: ' +
        (e && e.message ? e.message : e);
    });
  };

  TitleDialog.prototype.focus = Run.prototype.focus;

  TitleDialog.prototype.close = function () {
    unwireEscape(this);
    if (this.backdrop && this.backdrop.parentNode) {
      this.backdrop.parentNode.removeChild(this.backdrop);
    }
    if (_title === this) _title = null;
  };

  function openTitleDialog() {
    if (_title) { _title.focus(); return; }
    _title = new TitleDialog();
    _title.build();
  }

  // The dialog's row on Settings → Plugins, in the shape of Stash's own rows so it reads
  // as one setting among them: a heading, a line, and the button where Edit would be.
  //
  // Beside the last of Stash's own rows, never on the group itself: on a Stash whose
  // plugin groups fold (develop's collapsible list), the rows sit in a <Collapse> under
  // the header, and a row appended to the group stayed on screen with the group folded.
  // Live, on a preview of 0.32. The group is the fallback where no row can be found.
  var TITLE_ROW_ID = 'svr-title-row';

  // What the eight settings say now, in one line under the row's description, the way
  // Stash shows a setting's value under its own.
  // Text, with each custom field's name as `{ cf }` so the row can mark it.
  // The title rules, always in force, in the semi level; the renaming offer in the highlight
  // while it is on, as the dialog names them.
  function titleSummaryParts(s) {
    var nm = naming(s);
    var rules = C.atLevel(['Postfix "' + (nm.postfix || '') + '"' + (nm.postfix ? '' : ' (none)') +
      (nm.first ? ', indexes from "' + nm.first + '"' + (nm.loneIndex ? ', a lone partial indexed too' : '') +
        (nm.renumber ? ', renumbered by duration' : ', indexes kept') : ', no index') +
      '; base-title in ', { cf: nm.baseField }, ', no-rename in ', { cf: nm.skipField },
      nm.skipTag ? ' or tagged ' : '',
      nm.skipTag ? { text: '"' + nm.skipTag + '"', tag: true, mark: function () { return tagLinkMark('e5NoRenameTag', nm.skipTag, '-sum'); } } : '']
      .filter(function (p) { return p !== ''; }), 'semi');
    return rules.concat(s.c5PropagateTitleOnSave
      ? ['; ', { text: 'a title change after a save is offered to the variants.', hl: true }]
      : ['; a title change after a save is not offered to the variants.']);
  }
  function titleSummary(s) {
    return titleSummaryParts(s).map(function (p) {
      return typeof p === 'string' ? p : p.cf != null ? '"' + p.cf + '"' : p.text;
    }).join('');
  }
  // A custom field's ⓕ after its name, where Custom Fields Bulk Editor describes it.
  function markField(nameNode, field) {
    cfTipMark(field).then(function (mark) {
      if (!mark || !nameNode.parentNode || nameNode._cf !== field) return;
      nameNode.parentNode.insertBefore(mark, nameNode.nextSibling);
    });
  }
  // Drawn as Core draws every row's summary: the values in the row's font, the words around
  // them in sans-serif, each custom field quoted with its ⓕ inside the quotes.
  function drawTitleSummary(node, s) {
    node._summary = titleSummary(s);
    C.drawSummary(node, titleSummaryParts(s));
  }

  function ensureTitleRow(group) {
    var had = document.getElementById(TITLE_ROW_ID);
    if (had) {
      if (had._sum && had._sum._summary !== titleSummary(settings())) drawTitleSummary(had._sum, settings());
      return;
    }
    // Stash's `.collapsible-section`, where its rows and Core's dialog rows are, empty or not: with
    // every setting in a dialog no row of Stash's own is left to stand beside, and the group is
    // the fallback only where a Stash has no such section.
    var host = null, kids = group.childNodes || [];
    for (var i = 0; i < kids.length && !host; i++) if (hasClass(kids[i], 'collapsible-section')) host = kids[i];
    var row = el('div', 'setting svr-title-row');
    row.id = TITLE_ROW_ID;
    var left = el('div');
    left.appendChild(el('h3', null, 'Variants Title'));
    left.appendChild(el('div', 'sub-heading', 'How a partial-duration scene is titled after ' +
      'its set: the postfix, the index, the base-title and no-rename marks, and whether a ' +
      'title change after a save is offered to the variants. Eight settings, in a dialog.'));
    row._sum = left.appendChild(el('div', 'value svr-title-sum'));
    drawTitleSummary(row._sum, settings());
    row.appendChild(left);
    var right = el('div');
    var btn = C.settingButton(TITLE_TASK_NAME, 'svr-title-btn', PLUGIN_ID);
    btn.title = '# Open the title rules\n---\nNothing is written until you press **Save** there.';
    btn.addEventListener('click', function (e) {
      if (e && e.preventDefault) e.preventDefault();
      if (e && e.stopPropagation) e.stopPropagation();
      openTitleDialog();
    });
    right.appendChild(btn);
    row.appendChild(right);
    C.levelRow(row, C.parentLevel(TITLE_FIELDS.map(function (f) { return f.warn; })), btn);
    (host || group).appendChild(row);
  }

  var RENAME_TASK_NAME = 'Rename Variants...';

  function renameBegin(run) {
    return Promise.all([writeSettings(), tagTree()]).then(function (both) {
      var s = both[0], m = matchers(both[1], s), field = fieldName(s), nm = naming(s);
      tagsUnreadNote(run, both[1]);
      run.settings = s;
      // The box starts from the setting and is this run's override of it.
      if (run.renumber == null) run.renumber = nm.renumber;
      run.buildRenameBar();
      // The renumber box re-lists what the last scan found rather than reading the
      // library again: the sets have not changed, only how their indexes are handed out.
      if (run.replanOnly && run.scannedSets) {
        run.replanOnly = false;
        return planRenames(run, m, nm);
      }
      run.msg('INFO', 'Looking for every variant set, to name each partial-duration scene ' +
        'after its set: "<base>' + bareTitle('', nm.postfix) + '"' + (nm.first
          ? ', with an index counted from "' + nm.first + '"' + (nm.loneIndex ? '.' : ' where a set has more than one.')
          : ', with no index.'));
      run.afterPage = function (got) { run.setCount = variantSetsOf(got, field).length; };
      return setMembersScan(run, field)
        .then(function (scenes) {
          if (run.stopped) return null;
          run.scannedSets = variantSetsOf(scenes, field);
          run.setCount = run.scannedSets.length;
          return planRenames(run, m, nm);
        });
    });
  }

  var FROM_TEXT = { field: 'the "%s" field', prefix: 'what these titles share',
    full: 'the full-duration scene\'s title' };

  function planRenames(run, m, nm) {
    if (!run.scannedSets.length) {
      run.msg('INFO', 'No scene in the library shares a stash-id or a "' + fieldName(run.settings) +
        '" line with another, so there is no variant set to name.');
      return null;
    }
    var changes = 0, skipped = 0, unbased = 0;
    run.scannedSets.forEach(function (set) {
      var members = set.scenes.map(function (sc) { return memberOf(sc, m); });
      var b = baseOf(members, nm);
      if (!b.base) {
        unbased++;
        run.msg('WARN', ['Set of ' + plural(members.length, 'scene') + ' ('].concat(listParts(members.map(function (x) {
          return ref('scenes', x.id, nameOr(x.scene) + ' [' + x.id + ']', null, !x.title);   // an untitled one by its file, read with it
        })), ['): the titles ' +
          'share nothing and no single full-duration scene names it, so nothing is proposed. ' +
          'Put the base-title in "' + nm.baseField + '" on one of them to name this set.']));
        return;
      }
      // Which scenes the base was read from, so a base that looks wrong says why.
      var from = FROM_TEXT[b.from].replace('%s', nm.baseField) + (b.voters && b.voters.length
        ? ': ' + b.voters.map(function (v) { return '"' + v.title + '" [' + v.id + ']' + (v.role === 'fl' ? ' (full-duration)' : ''); }).join(', ')
        : '');
      expectedTitles(members, nm, b.base, !!run.renumber).forEach(function (p) {
        if (p.skipped) { skipped++; return; }
        if (p.expected === p.member.title) return;
        changes++;
        var ops = valueDiffOps(p.member.title, p.expected);
        // The line collapses whitespace, so a change in spacing alone would read as none.
        var respaced = oddSpacing(p.member.title) && !oddSpacing(p.expected);
        // A title's own state, so "(no title)", not a file standing in for it (the user, 2026-11-16: "Go ahead as suggested").
        run.tickLine({ id: p.member.id, title: p.member.title || '(no title)', kind: 'set',
          input: 'title', group: 'Title', value: p.expected, had: p.member.title || '' },
        'svr-op-set', '[RENAME]  ',
        // The same word diff a sync line wears: two long titles differing in their last
        // character were shown cut at the sixtieth, identical on screen. Both whole
        // titles are in the hover text below.
        [['  Title: ', null]].concat(ops ? valueDiffParts(ops)
          : [syncValPart(p.member.title || '', 'svr-del'), [' \u2192 ', 'svr-arrow'],
            syncValPart(p.expected, 'svr-add')]).concat(respaced ? [['  (spacing fixed)', 'svr-mod']] : []),
        false,
        'Rename "' + (p.member.title || '') + '" to "' + p.expected + '".' + (respaced
          ? ' The title has doubled, leading, trailing or non-breaking spaces, which the line cannot ' +
            'show; the new one has single plain spaces.' : '') + ' The base "' + b.base +
          '" is ' + from + '.');
      });
    });
    if (skipped) {
      run.msg('INFO', plural(skipped, 'partial-duration scene') + ' left alone: marked with "' +
        nm.skipField + '"' + (nm.skipTag ? ' or tagged "' + nm.skipTag + '"' : '') + '.');
    }
    if (unbased) run.msg('INFO', plural(unbased, 'set') + ' without a base-title, listed above.');
    run.msg('INFO', changes
      ? plural(changes, 'rename') + ' proposed, none ticked: tick the ones to write, then press Apply N Changes.'
      : 'Every partial-duration scene in a set is already named after it.');
    return null;
  }

  // The one option the listing has: hand the indexes out again in the tab's order
  // - longest first - instead of keeping the index a title already carries.
  Run.prototype.buildRenameBar = function () {
    var self = this;
    this.weightBar.className = 'svr-allbar';
    this.weightBar.textContent = '';
    var wrap = el('label', 'svr-renumber gttx-opt');
    var box = el('input', 'svr-renumber-box');
    box.type = 'checkbox';
    box.checked = !!this.renumber;
    // On the label, so the caption explains itself as well as the box.
    wrap.title = '# Force renumber by duration, longest first\n' +
      '((+On)) :: every partial in a set is numbered afresh in order of duration, longest first, whatever index its title carries now.\n' +
      '((-Off)) :: a partial already numbered in the expected shape keeps its index, and only the rest take the next free ones, in ' +
      'that same order.\n' +
      'Either way the listing re-plans at once, without reading the library again.\n' +
      '---\n' +
      'It starts as the **Renumber by Duration** setting says and overrides it for this dialog only.';
    box.addEventListener('click', function () {
      if (self.state !== 'listing') { box.checked = !!self.renumber; return; }
      self.renumber = box.checked;
      self.replanOnly = true;
      self.rescan();
    });
    wrap.appendChild(box);
    wrap.appendChild(el('span', null, ' Force renumber by duration, longest first'));
    this.weightBar.appendChild(wrap);
    this.show(this.weightBar, true);
  };

  var RENAME_TASK = {
    title: 'Rename Variants',
    legend: 'Every partial-duration scene in a variant set, named after its set: the ' +
      'base-title the set\'s titles share, then the postfix from your settings, then an ' +
      'index where the set has more than one partial - counted longest first, and kept ' +
      'where a title already carries one. Full-duration scenes are never renamed: the ' +
      'base is read from them. A base remembered in the base-title field wins over the ' +
      'titles, and a scene marked in the no-rename field or wearing the no-rename tag is ' +
      'left alone. Nothing starts ' +
      'ticked and nothing is written until you press Apply N Changes; Undo puts every written ' +
      'title back while the dialog stays open.',
    nothing: 'Nothing is ticked.',
    scanNoun: 'scene',
    planNoun: 'proposed',
    planUnit: 'rename',
    leaseLabel: 'Variant renaming',
    undoTip: '# Put back every title this dialog wrote\n' +
      'Only what it wrote, and only while it stays open.',
    verb: 'renamed',
    selectAll: true,
    begin: renameBegin,
    writeInput: SYNC_TASK.writeInput,
    undoInput: SYNC_TASK.undoInput,
  };

  var REVIEW_TASK_NAME = 'Review Variant Sets...';

  var REVIEW_SCENE_SEL = '{ count scenes { ' + SCENE_FIELDS +
    ' custom_fields stash_ids { endpoint stash_id } } }';
  var REVIEW_BY_STASHID_QUERY =
    'query SVRReviewScanIds($f: FindFilterType) { findScenes(' +
    'scene_filter: { stash_ids_endpoint: { modifier: NOT_NULL } }, filter: $f) ' +
    REVIEW_SCENE_SEL + ' }';
  var REVIEW_BY_FIELD_QUERY =
    'query SVRReviewScanField($f: FindFilterType, $field: String!) { findScenes(' +
    'scene_filter: { custom_fields: [{ field: $field, value: [], modifier: NOT_NULL }] }, ' +
    'filter: $f) ' + REVIEW_SCENE_SEL + ' }';

  // The same two scans reading a scene's keys alone, and the full fields read back by id.
  var KEYS_SEL = '{ count scenes { id custom_fields stash_ids { endpoint stash_id } } }';
  var KEYS_BY_STASHID_QUERY = REVIEW_BY_STASHID_QUERY.replace('SVRReviewScanIds', 'SVRReviewScanIdsKeys')
    .replace(REVIEW_SCENE_SEL, KEYS_SEL);
  var KEYS_BY_FIELD_QUERY = REVIEW_BY_FIELD_QUERY.replace('SVRReviewScanField', 'SVRReviewScanFieldKeys')
    .replace(REVIEW_SCENE_SEL, KEYS_SEL);
  // A lookup by ids through Core's `readByIds`: one gone since is only missing from the answer, never the whole lookup refused
  // (the user, 2026-11-09). `q` takes them as `$ids`; null when none is left.
  function readIds(q, ids) { return C.readByIds(ids, function (some) { return gqlRequest(q, { ids: some }); }); }
  var SET_SCENES_QUERY = 'query SVRSetScenes($ids: [ID!]) { findScenes(ids: $ids, ' +
    'filter: { per_page: -1 }) ' + REVIEW_SCENE_SEL + ' }';

  // Every member of a variant set, in full, in id order. Two passes: every scene's keys
  // alone, paged, to find the sets - `run.afterPage` counts them as pages land - then the
  // full fields of the members only, `READ_PAGE` at a time. A library where most scenes
  // carry a stash-id and few share one is never held in full.
  function setMembersScan(run, field) {
    var seen = {}, keys = [], full = [];
    return flagScanPass(run, KEYS_BY_STASHID_QUERY, {}, seen, keys).then(function () {
      return run.stopped ? null : flagScanPass(run, KEYS_BY_FIELD_QUERY, { field: field }, seen, keys);
    }).then(function () {
      var ids = [];
      if (!run.stopped) {
        variantSetsOf(keys, field).forEach(function (set) {
          set.scenes.forEach(function (sc) { ids.push(Number(sc.id)); });
        });
      }
      keys = null;
      ids.sort(function (a, b) { return a - b; });
      var next = function (i) {
        if (i >= ids.length || run.stopped) return Promise.resolve(full);
        return readIds(SET_SCENES_QUERY, ids.slice(i, i + READ_PAGE).map(String))
          .then(function (data) {
            full = full.concat((((data || {}).findScenes) || {}).scenes || []);
            return next(i + READ_PAGE);
          });
      };
      return next(0);
    });
  }

  // The sets of some scenes only (ᝯㄝₓ Stash-Box Sync's partials; the user, 2026-11-07: the library-wide scan was 2.3 s of
  // its compare): found from the scenes' own lines with the stash-id and field lookups the Variants tab makes, asked again
  // for every line a member adds, so a set is whole however its lines chain; in id order, as `setMembersScan` reads them.
  var PARTS_SEL = '{ scenes { ' + SCENE_FIELDS + ' custom_fields stash_ids { endpoint stash_id } } }';
  var PARTS_BY_ID_QUERY = 'query SVRPartsById($ids: [String!]) { findScenes(' +
    'scene_filter: { stash_ids_endpoint: { stash_ids: $ids, modifier: EQUALS } }, filter: { per_page: -1 }) ' + PARTS_SEL + ' }';
  var PARTS_BY_FIELD_QUERY = 'query SVRPartsByField($field: String!, $values: [Any!]) { findScenes(' +
    'scene_filter: { custom_fields: [{ field: $field, value: $values, modifier: MATCHES_REGEX }] }, filter: { per_page: -1 }) ' + PARTS_SEL + ' }';
  var PARTS_ROUNDS = 8;   // a chain of sets longer than this is cut there
  var PARTS_CHUNK = 250;  // ids or lines per request
  function setsOfScenes(scenes, field) {
    var keys = {}, found = {}, members = [];
    var fresh = function (list, keep) {
      var out = [];
      list.forEach(function (sc) {
        if (!sc || (keep && hasOwn(found, String(sc.id)))) return;
        if (keep) { found[String(sc.id)] = true; members.push(sc); }
        sceneKeys(sc, field).forEach(function (k) { if (!hasOwn(keys, k)) { keys[k] = true; out.push(k); } });
      });
      return out;
    };
    var round = function (lines, n) {
      if (!lines.length || n >= PARTS_ROUNDS) {
        return Promise.resolve(members.sort(function (a, b) { return Number(a.id) - Number(b.id); }));
      }
      // In chunks: Stash asks SQLite with one OR per id, and SQLite refuses a chain of a thousand (seen on the user's library
      // copy, 2026-11-07: "error finding IDs" for every partial's line at once).
      var ids = uniq(lines.map(lineStashId).filter(Boolean)), asks = [], i;
      for (i = 0; i < ids.length; i += PARTS_CHUNK) asks.push(gqlRequest(PARTS_BY_ID_QUERY, { ids: ids.slice(i, i + PARTS_CHUNK) }));
      for (i = 0; i < lines.length; i += PARTS_CHUNK) asks.push(gqlRequest(PARTS_BY_FIELD_QUERY, { field: field, values: [fieldRegex(lines.slice(i, i + PARTS_CHUNK))] }));
      return Promise.all(asks).then(function (answers) {
        var got = [];
        answers.forEach(function (d) { ((((d || {}).findScenes) || {}).scenes || []).forEach(function (sc) { got.push(sc); }); });
        return round(fresh(got, true), n + 1);
      });
    };
    return round(fresh(scenes, false), 0);
  }

  // The weights in force: what the dialog's strip holds, seeded from the settings when
  // they have been remembered and from the defaults when they have not.
  function weightsFrom(s) {   // also what Save as Defaults compares the strip with
    var w = {}, k;
    for (k in WEIGHT_DEFAULTS) {
      if (!hasOwn(WEIGHT_DEFAULTS, k)) continue;
      var v = s ? s[WEIGHT_KEYS[k]] : null;
      w[k] = v == null || isNaN(v) ? WEIGHT_DEFAULTS[k] : clampWeight(v);
    }
    return w;
  }

  // The seven in force, in the order the strip shows them.
  function weightsText(w) {
    return 'title ' + w.title + ', cover ' + w.cover + ', attribute ' + w.attr +
      ', tag ' + w.tag + ', performer ' + w.performer + ', group ' + w.group + ', both forms ' + w.forms;
  }

  function clampWeight(v) {
    var n = Math.round(Number(v));
    if (isNaN(n) || n < 0) return 0;
    return n > WEIGHT_MAX ? WEIGHT_MAX : n;
  }

  function anyRemembered(s) {
    var k;
    for (k in WEIGHT_KEYS) {
      if (hasOwn(WEIGHT_KEYS, k) && s && s[WEIGHT_KEYS[k]] != null) return true;
    }
    return false;
  }

  // ── What a set disagrees about, laid out per variant ──────────────────────
  //
  // The set line's tooltip was the member names, which is the one thing the line
  // already says. This is the question actually being asked of a listing sorted by
  // drift: *how* is this set split? A column per variant and a row per dimension they
  // do not all agree on, with a tick where a variant has company on that value and a
  // cross where something else disagrees.
  //
  // Both marks in one cell is the interesting case and the reason for marks rather
  // than a value: with three variants holding A, A, B, the two A's each have company
  // *and* a disagreement, so a 2-1 split reads at a glance and a 1-1-1 split - crosses
  // all the way across - reads as "these need looking at side by side" without the
  // table pretending to say more than it can.
  var SET_TABLE_COLS = 4;    // beyond this the marks stop being scannable

  // One comparable string per member for a dimension, or null where the dimension has
  // nothing to say about this set.
  function setRowValues(set, dim, skip, coverBy) {
    if (dim.attr) return attrValues(set.scenes, dim.attr);
    return set.scenes.map(function (sc) {
      if (dim.list) {
        return idsOfList(sc, dim.list).filter(function (id) {
          return !(dim.list === 'tags' && skip[id]);
        }).sort().join(',');
      }
      if (dim.cover) return coverBy ? (coverBy[String(sc.id)] || null) : null;
      var v = dim.attr.show ? dim.attr.show(sc) : sc[dim.attr.key];
      return v == null ? '' : String(v);
    });
  }

  function setTableRows(set, skip, coverBy) {
    var dims = SYNC_ATTRS.filter(function (a) { return a.key !== 'reviews' && !(a.prod && !_prodHere); }).map(function (a) { return { label: a.label, attr: a }; })
      .concat([{ label: 'Tags', list: 'tags' }, { label: 'Performers', list: 'performers' },
        { label: 'Groups', list: 'groups' }, { label: 'Cover', cover: true }]);
    var out = [];
    dims.forEach(function (dim) {
      var vals = setRowValues(set, dim, skip, coverBy);
      // A dimension nobody can answer for - a cover nobody read - says nothing rather
      // than reporting agreement it has not checked.
      if (vals.some(function (v) { return v === null; })) return;
      var cells = vals.map(function (v, i) {
        var ok = false, bad = false;
        vals.forEach(function (other, j) {
          if (i === j) return;
          if (other === v) ok = true; else bad = true;
        });
        return { ok: ok, bad: bad };
      });
      if (!cells.some(function (c) { return c.bad; })) return;
      out.push({ label: dim.label, cells: cells });
    });
    return out;
  }

  // The table itself. Built each time a set line is hovered and handed to the shared box,
  // which is what lets it be a table at all - a native `title` is text.
  function setTable(set, skip, coverBy) {
    var rows = setTableRows(set, skip, coverBy);
    var wrap = el('div', 'svr-settable');
    if (!rows.length) {
      wrap.appendChild(el('div', null,
        'These variants agree on everything this dialog compares.'));
      return wrap;
    }
    var shown = Math.min(set.scenes.length, SET_TABLE_COLS);
    var table = el('table');
    var head = el('tr');
    head.appendChild(el('th', null, ''));
    for (var c = 0; c < shown; c++) {
      var sc = set.scenes[c];
      var whole = tipText(nameOr(sc)), name = whole;
      if (name.length > 18) name = name.slice(0, 17) + '\u2026';
      var th = el('th', null, name + idTag(sc.id, name));
      // Cut at 18 in the head, whole on hover (the user, 2026-11-10: "a hooverbox showing the eluded text").
      if (name !== whole) { th.title = whole + ' [' + sc.id + ']'; th.setAttribute('data-gttx-whole', th.title); }
      // A second line under the name: the duration and resolution are how a reader
      // tells the variants apart when the names do not - the same facts, formatted by
      // the same helper, as the pane's own rows.
      var meta = metaOf(sc);
      if (meta) th.appendChild(el('div', 'svr-settable-meta', meta));
      head.appendChild(th);
    }
    table.appendChild(head);
    rows.forEach(function (row) {
      var tr = el('tr');
      tr.appendChild(el('th', 'svr-settable-label', row.label));
      for (var i = 0; i < shown; i++) {
        var cell = el('td');
        if (row.cells[i].ok) cell.appendChild(el('span', 'svr-mark-ok', '\u2714'));
        if (row.cells[i].bad) cell.appendChild(el('span', 'svr-mark-bad', '\u2718'));
        tr.appendChild(cell);
      }
      table.appendChild(tr);
    });
    wrap.appendChild(table);
    if (set.scenes.length > shown) {
      wrap.appendChild(el('div', 'svr-settable-note',
        plural(set.scenes.length - shown, 'more variant is', 'more variants are') +
        ' in this set and not shown: past ' + SET_TABLE_COLS +
        ' columns the marks stop being scannable.'));
    }
    return wrap;
  }

  // How far apart a set has drifted, in the four counts the weights price.
  //
  // For each scalar attribute: the members that disagree with the set's most common
  // value. For each list: the union of what the set carries between them, and every
  // membership a scene is missing from it. Both reduce to the obvious thing for a pair
  // - one differing attribute, one tag on one side only - and stay meaningful above
  // two, which pairwise counting does not.
  //
  // The dimension and flag tags are left out: a full-duration scene and its partial cut
  // differ by them *by definition*, and counting that would give every set in the
  // library the same baseline score and rank nothing.
  // Each member's value of an attribute as the drift and the set table compare it. A merged list (the alternate titles and studios,
  // `lines`) as a set, each member's with the lines a synchronize never gives it - its own title with or without the postfix, its own
  // studio - where another member holds them: a difference no synchronize settles is none (the user, 2026-11-13: "It considers
  // Alt-Title different with ' - Promo' post-fix, while (as expected) no synchronization is done in that case. Which makes it an
  // unfixable drift."). In any order, as a synchronize adds a line at the end.
  function attrValues(scenes, a) {
    if (!a.lines) return scenes.map(function (sc) { var v = a.show ? a.show(sc) : sc[a.key]; return v == null ? '' : String(v); });
    var pool = [];
    scenes.forEach(function (sc) { a.lines(sc).forEach(function (x) { if (!a.has(pool, x)) pool.push(x); }); });
    return scenes.map(function (sc) {
      var l = a.lines(sc), can = a.can(sc);
      return pool.filter(function (x) { return a.has(l, x) || !can(x); }).sort().join('\n');
    });
  }

  // `which` names the attributes in `attr`, each with its count; `names` the tags, performers and groups not on every member.
  function setDeltaRaw(scenes, skip, coverBy) {
    var out = { title: 0, attr: 0, tag: 0, performer: 0, group: 0, cover: 0, forms: 0, n: scenes.length, which: {}, names: { tag: {}, performer: {}, group: {} } };
    var n = scenes.length;
    // Per variant, the alternate titles held with the postfix beside the same title without it: what Synchronize takes off
    // (`dropPostfixed`), counted even where the variants agree.
    scenes.forEach(function (sc) {
      var l = altTitlesOf(((sc && sc.custom_fields) || {})[ALT_FIELD]);
      out.forms += l.length - dropPostfixed(l).length;
    });
    // The same shape as an attribute: the members that disagree with the set's most
    // common cover. Only where the covers have actually been read - the comparison is
    // opt-in, and an unread cover is not a matching one.
    if (coverBy) {
      var seen = {}, best = 0, known = 0;
      scenes.forEach(function (sc) {
        var c = coverBy[String(sc.id)];
        if (!c) return;
        known++;
        seen[c] = (seen[c] || 0) + 1;
        if (seen[c] > best) best = seen[c];
      });
      if (known > 1) out.cover = known - best;
    }
    SYNC_ATTRS.forEach(function (a) {
      // Stash-Box Sync's reviews are not compared as text: each variant keeps its own (the user, 2026-11-12: "Synchronize Variant
      // has nothing to offer. And the drift is 5"). Counted below as Synchronize gives them.
      if (a.key === 'reviews') return;
      // Titles are counted into a bucket of their own rather than in with the rest.
      // They were counted nowhere at all, because variants are *named* apart on
      // purpose and pricing that with the other attributes put the same baseline
      // under every set in the library. A weight of its own is the better answer to
      // the same problem: the difference stays visible, and what it is worth is the
      // user's to say rather than this plugin's.
      var bucket = a.key === 'title' ? 'title' : 'attr';
      var counts = {}, best = 0;
      attrValues(scenes, a).forEach(function (v) {
        counts[v] = (counts[v] || 0) + 1;
        if (counts[v] > best) best = counts[v];
      });
      out[bucket] += n - best;
      if (bucket === 'attr' && n - best) out.which[a.label] = n - best;
    });
    // The variants a Synchronize by hand would give a review or a reason, its pool as its plan builds it (`planSyncSet`), so a set it
    // has something to offer for never scores 0 (the user, 2026-11-13: "SVR drift: yes. Go ahead.", to counting the reviews it would
    // carry). One per variant, as an attribute.
    var rv = sbsReviews();
    if (rv && n > 1) {
      var pool = scenes.reduce(function (l, sc) {
        return l.concat(reviewsHeld(rv, sc).map(function (r) { return Object.assign({}, r, { of: sc }); }));
      }, []);
      var given = pool.length ? scenes.filter(function (sc) { return reviewsCarry(rv, null, sc, { reviewPool: pool, only: { reviews: true } }).n > 0; }).length : 0;
      if (given) { out.attr += given; out.which['Stash-box reviews'] = given; }
    }
    [['tags', 'tag'], ['performers', 'performer'], ['groups', 'group']]
      .forEach(function (l) {
        var union = {};
        scenes.forEach(function (sc) {
          (sc[l[0]] || []).forEach(function (x) {
            var it = l[0] === 'groups' ? x.group : x, id = String(it.id);
            if (l[0] === 'tags' && skip[id]) return;
            union[id] = it.name || id;
          });
        });
        scenes.forEach(function (sc) {
          var have = {};
          idsOfList(sc, l[0]).forEach(function (id) { have[id] = true; });
          for (var id in union) {
            if (hasOwn(union, id) && !have[id]) { out[l[1]]++; out.names[l[1]][union[id]] = true; }
          }
        });
      });
    return out;
  }

  // What disagrees in a set, by name, each with its count - the variants off the set's most common value for an attribute, the
  // memberships a variant lacks and another has for a list - in the order of the listing's counts (the user, 2026-11-13: "can you
  // indicate the list of attributes involved in a drift score in the variant tab?").
  function driftParts(delta) {
    var out = [];
    if (delta.title) out.push({ label: 'Title', n: delta.title });
    Object.keys(delta.which || {}).forEach(function (k) { out.push({ label: k, n: delta.which[k] }); });
    [['tag', 'Tags'], ['performer', 'Performers'], ['group', 'Groups']].forEach(function (l) {
      if (delta[l[0]]) out.push({ label: l[1], n: delta[l[0]], names: Object.keys((delta.names || {})[l[0]] || {}) });
    });
    if (delta.cover) out.push({ label: 'Cover', n: delta.cover });
    if (delta.forms) out.push({ label: 'Alternate titles in both forms', n: delta.forms });
    return out;
  }
  var DRIFT_COUNTS = 'Each count: for an attribute, the variants that differ from the set\'s most common value; for tags, ' +
    'performers and groups, the memberships a variant lacks that another has; for alternate titles in both forms, the ones a ' +
    'variant holds with the postfix beside the same title without it, which Synchronize takes off; for Stash-box reviews, the variants ' +
    'Synchronize would give a review or a reason.';
  function driftText(delta) {
    var parts = driftParts(delta);
    return parts.length ? parts.map(function (p) { return p.label + ' (' + p.n + ')'; }).join(', ') : 'nothing';
  }
  // The listing's score tooltip: what the number is, then what disagrees.
  // Laid out by Core, each name before its value a row (the user, 2026-11-18: "make the 'Tag' and 'Reason:' a different font to distinguish from the following values? Do same in
  // other places with name value"; "do scope (b)").
  function scoreTip(set) {
    return '# The set\'s drift-score\nA sorting value, not a count: every disagreement in the counts to the right is worth the ' +
      'points its weight above assigns, and this is their sum per variant - divided by the number of other scenes in the set, ' +
      'rounded up - so a pair and a set of five are scored alike. The further apart the set has drifted, the higher it sorts.\n' +
      'What disagrees :: ' + C.tipEsc(driftText(set.delta)) + (driftParts(set.delta).length ? '\n\n' + DRIFT_COUNTS : '');
  }
  // A list's names on hover, the first 20 and the rest counted.
  function namesTip(names) {
    return 'Not on every variant :: ' + C.tipEsc(names.slice(0, 20).join(', ')) + (names.length > 20 ? ' and ' + (names.length - 20) + ' more' : '');
  }

  // A scene's members of one list, by id. Groups wrap theirs a level in.
  function idsOfList(scene, key) {
    return (scene[key] || []).map(function (x) {
      return String(key === 'groups' ? x.group.id : x.id);
    });
  }

  // Per variant, not per set: every count above is bounded by (members - 1) per item,
  // so the raw sum grows with the set and a five-scene set outranked a pair that was
  // just as far apart. Dividing by the other members reads as "how far one variant
  // typically stands from the rest", the same number for the pair and the five, and
  // the bands - priced in units of one difference - hold unchanged. Rounded up so a
  // set with anything to do never shows 0.
  function scoreOf(delta, w) {
    var sum = (delta.title || 0) * w.title + delta.attr * w.attr + delta.tag * w.tag +
      delta.performer * w.performer + delta.group * w.group +
      (delta.cover || 0) * w.cover + (delta.forms || 0) * w.forms;
    return Math.ceil(sum / Math.max(1, (delta.n || 2) - 1));
  }

  // What a score's color says: nothing to do, a little, a lot, or look at this one.
  //
  // The bands are read off the weights rather than fixed, because the weights are the
  // user's to change and a threshold in absolute points would mean something different
  // after every edit to the strip. `unit` is the cheapest difference the strip can
  // price - one point where a weight has been set to zero, since a band of width zero
  // sorts nothing - and the top band starts at whichever is the larger of three
  // attribute differences and ten of the cheapest ones.
  function scoreBands(w) {
    var unit = Math.max(1,
      Math.min(w.title, w.cover, w.attr, w.tag, w.performer, w.group, w.forms));
    return { mid: 5 * unit, high: Math.max(3 * w.attr, 10 * unit) };
  }

  // Green reaches 1: one cheap difference per variant - a title, most often, which
  // variants carry apart on purpose - is not a set worth a look.
  function scoreClass(score, w) {
    if (score <= 1) return 'svr-score-none';
    var b = scoreBands(w);
    if (score >= b.high) return 'svr-score-high';
    if (score >= b.mid) return 'svr-score-mid';
    return 'svr-score-low';
  }

  // The drift-score's tooltip, laid out (ᝯㄝₓ Core's `# ` tooltips; the user, 2026-11-13: "Some tooltips are quite verbose, like the
  // drift score"): what the score is, each kind of difference that counts with its weight and points, their sum, the colors, and
  // where the weights come from.
  function driftTip(delta, w, score, remembered, covers) {
    var rows = [['Titles', delta.title || 0, w.title], ['Attributes', delta.attr, w.attr], ['Tags', delta.tag, w.tag],
      ['Performers', delta.performer, w.performer], ['Groups', delta.group, w.group], ['Cover', delta.cover || 0, w.cover],
      ['Both forms', delta.forms || 0, w.forms]];
    var on = rows.filter(function (r) { return r[1]; }), none = rows.filter(function (r) { return !r[1]; }).map(function (r) { return r[0].toLowerCase(); });
    var sum = on.reduce(function (t, r) { return t + r[1] * r[2]; }, 0), n = Math.max(1, (delta.n || 2) - 1);
    return '# Drift-score ' + score + '\n' +
      'A sorting value, not a count: each disagreement between this scene and its variants is worth its weight, and this is their ' +
      'sum per variant - divided by the number of variants, rounded up.\n' +
      on.map(function (r) { return r[0] + ' :: ' + r[1] + ' \u00d7 ' + r[2] + ' = ' + r[1] * r[2]; }).join('\n') + (on.length ? '\n' : '') +
      (none.length ? 'No difference :: ' + none.join(', ') + '\n' : '') +
      'Sum :: ' + sum + ' \u00f7 ' + plural(n, 'variant') + ' \u2192 **' + score + '**\n\n' +
      '((+green)) nothing to do, or one point of it \u00b7 ((yellow)) ((orange)) ((-red)) as the set drifts further apart' +
      (covers ? '' : '\n\nCovers are not compared while **Compare Cover Images** is off.') + '\n---\n' +
      'Weights :: ' + weightsText(w) + ' (' + (remembered ? 'remembered from' : 'the defaults of') + ' the ' + REVIEW_TASK_NAME.replace(/\.\.\.$/, '') +
      ' dialog). Change them in Settings \u2192 Tasks \u2192 ' + PLUGIN_SHORT_NAME + ' \u2192 ' + REVIEW_TASK_NAME + ', on the strip above the listing; ' +
      'tick **Remember Choices** there and this score follows.';
  }

  function deltaText(delta) {
    return (delta.title || 0) + ' title, ' + delta.attr + ' attr, ' +
      delta.tag + ' tag, ' + delta.performer + ' perf, ' + delta.group + ' group' +
      (delta.cover ? ', ' + delta.cover + ' cover' : '') + (delta.forms ? ', ' + delta.forms + ' both forms' : '');
  }

  // The scenes of one set as they stand *now*, in one request - `findScene(id:)` per
  // member, aliased, which is a spelling this plugin already sends rather than a new
  // by-ids filter to be wrong about.
  //
  // It exists because an Apply N Changes makes the scan's own copies stale: the listing was
  // built before the write, and planning a second source out of the same set from
  // those objects offers changes that have already been made. A rescan would fix it
  // and is the wrong tool - it re-scores every set in the library and moves the one
  // being worked on out from under the pointer.
  function refreshScenes(scenes) {
    if (!scenes.length) return Promise.resolve({});
    var decl = [], parts = [], vars = {};
    scenes.forEach(function (sc, i) {
      decl.push('$id' + i + ': ID!');
      parts.push('s' + i + ': findScene(id: $id' + i + ') { ' + SCENE_FIELDS +
        ' custom_fields }');
      vars['id' + i] = String(sc.id);
    });
    return gqlRequest('query SVRSetRefresh(' + decl.join(', ') + ') { ' +
      parts.join(' ') + ' }', vars).then(function (d) {
      var out = {};
      scenes.forEach(function (sc, i) {
        var got = (d || {})['s' + i];
        if (got) out[String(sc.id)] = got;
      });
      return out;
    });
  }

  // Connected components over the lines the scenes share: two scenes can be one set
  // through a chain of overlapping lines without sharing one, which is what makes this
  // union-find rather than a group-by. A scene's lines are `sceneKeys` under `field`, or
  // whatever `keysOf(scene)` says where the caller already holds them.
  function variantSetsOf(scenes, field, keysOf) {
    var byKey = {}, parent = {}, k, i;
    scenes.forEach(function (sc) {
      parent[String(sc.id)] = String(sc.id);
      (keysOf ? keysOf(sc) : sceneKeys(sc, field)).forEach(function (key) {
        (byKey[key] = byKey[key] || []).push(String(sc.id));
      });
    });
    function findRoot(x) {
      while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
      return x;
    }
    for (k in byKey) {
      if (!hasOwn(byKey, k)) continue;
      for (i = 1; i < byKey[k].length; i++) {
        parent[findRoot(byKey[k][i])] = findRoot(byKey[k][0]);
      }
    }
    var groups = {}, out = [];
    scenes.forEach(function (sc) {
      var r = findRoot(String(sc.id));
      (groups[r] = groups[r] || []).push(sc);
    });
    for (k in groups) {
      if (hasOwn(groups, k) && groups[k].length > 1) out.push({ key: k, scenes: groups[k] });
    }
    return out;
  }

  // Every scene carrying evidence, gathered into connected components over the lines
  // they share - the union-find the flag task counts with, over the same two queries, in
  // a scan of its own because this one needs every field a plan is built from rather
  // than the four the flag needs.
  function reviewBegin(run) {
    return Promise.all([writeSettings(), tagTree(), specificsName()]).then(function (both) {
      var s = both[0], m = matchers(both[1], s);
      tagsUnreadNote(run, both[1]);
      specificsOf(run, m, both[2]);
      var field = fieldName(s);
      run.settings = s;
      run.matchers = m;
      run.naming = naming(s);
      run.weights = weightsFrom(s);
      run.excludeOrganized = !!s.d7ExcludeOrganized;
      run.skip = skipTagIds(both[1], s, m);
      run.buildWeightBar();
      // Bound before the scan, so the first Synchronize Set from Selected can read it synchronously.
      var pruning = nptPruner(s).then(function (w) { run.pruner = w; });
      run.msg('INFO', 'Looking for every scene that shares a stash-id or a "' + field +
        '" line with another, to give each set its drift-score.');
      // The count the listing is about, updated as pages land rather than only at the
      // end: a library-wide scan is the one place here that runs for minutes, and
      // "scenes read" alone says nothing about whether it is finding anything.
      run.afterPage = function (got) { run.setCount = variantSetsOf(got, field).length; };
      return pruning
        .then(function () { return setMembersScan(run, field); })
        .then(function (scenes) {
          if (run.stopped) return null;
          var raw = variantSetsOf(scenes, field);
          // The covers, once the sets are known - and only for scenes that are *in*
          // one. A scene sharing evidence with nobody can have no cover mismatch, so
          // the read is bounded by the variants in the library rather than by the
          // library, which is the difference between a few hundred images and all of
          // them.
          return readSetCovers(run, s, raw).then(function () {
            run.allSets = raw.map(function (set) {
            // Longest first inside a set, the order the tab lists variants in.
              return { key: set.key, scenes: set.scenes.slice().sort(function (a, b) {
                return ((bestFile(b) || {}).duration || 0) - ((bestFile(a) || {}).duration || 0);
              }) };
            });
            run.deriveSets();
          if (!raw.length) {
            run.msg('INFO', 'No scene in the library shares a stash-id or a "' + field +
              '" line with another, so there are no variant sets to review.');
            return null;
          }
            run.renderSets(true);
            reportCoverCheck(run, s);
            run.msg('INFO', plural(run.sets.length, 'variant set') + ' found. Pick the ' +
              'scene whose values are right - that is both the set and the source - then ' +
              'press Synchronize Set from Selected to list what would be pushed to the others.');
            return null;
          });
        });
    });
  }

  var REVIEW_TASK = {
    title: 'Review Variant Sets',
    legend: 'Every multi-variant set in your library, worst first: the drift-score ' +
      'beside each is how far its members have drifted apart, counting the attributes they ' +
      'disagree on and the tags, performers and groups one carries and another does ' +
      'not. What each of those is worth is the strip above the listing, and Save as Defaults ' +
      'keeps your numbers for next time. Open a set and pick the scene whose values ' +
      'are right; Synchronize Set from Selected then lists exactly what would be pushed to the ' +
      'others, one checkbox line each - green for what a variant gains, red for what ' +
      'it loses, blue for the text a replaced value keeps - and nothing is written until you press ' +
      'Apply N Changes. The full-duration, partial-duration and flag tags are never pushed, and ' +
      'never counted against a set.',
    nothing: '# Nothing to write yet\nPick a source scene and press **Synchronize Set from Selected** first.',
    scanNoun: 'scene',
    planNoun: 'listed',
    planUnit: 'change',
    leaseLabel: 'Variant set synchronization',
    undoTip: '# Put back what every written line replaced or added\n' +
      'Only what this dialog wrote, and only while it stays open.',
    verb: 'synchronized',
    selectAll: true,
    begin: reviewBegin,
    writeInput: SYNC_TASK.writeInput,
    undoInput: SYNC_TASK.undoInput,
  };

  // ── The task buttons ──────────────────────────────────────────────────────
  //
  // Declared in the yml so Stash renders a button for each in Settings → Tasks, and handled
  // entirely here: the click never reaches the server, because there is no `exec` behind
  // it and nothing server-side to run. A capture-phase listener on `document` runs before
  // React's own handler and stops the propagation, which is what keeps PluginTasks'
  // "added job to queue" toast from appearing over a dialog that is already open.
  //
  // Ours only if the caption is one of these *and* the enclosing SettingGroup is headed
  // with our name (Core's `ownTaskName`) - another plugin may declare a task called the
  // same thing. Painted orange on every tick (`paintTaskButtons`), because they write -
  // the tab and its links are the reading half of this plugin and take no color from
  // this rule.
  var TASK_BY_NAME = {};
  TASK_BY_NAME[TASK_NAME] = MIGRATE_TASK;
  TASK_BY_NAME[FLAG_TASK_NAME] = FLAG_TASK;
  TASK_BY_NAME[REVIEW_TASK_NAME] = REVIEW_TASK;
  TASK_BY_NAME[RENAME_TASK_NAME] = RENAME_TASK;
  var TASKS = Object.keys(TASK_BY_NAME);

  // ── Style ─────────────────────────────────────────────────────────────────

  var CSS =
    // ── The shared dialog chrome ────────────────────────────────────────────
    //
    // Kept literally identical to the sibling plugins' stylesheets wherever the dialogs
    // overlap, down to the hex values. They are separate strings because the plugins
    // share no module, not because they are meant to look different - and two of them
    // did drift, from #202b33 to #30404d, because nothing compared them.
    // `.tests/style.test.js` pins the overlap. #202b33 is Blueprint's dark-gray2, the
    // step Stash's own page uses; every dim gray in these dialogs was chosen against it.
    '.svr-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.svr-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.svr-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.svr-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.svr-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.svr-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.svr-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.svr-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.svr-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    // This dialog's log holds a checkbox per line, and a box drawn at a fractional offset
    // snaps a pixel taller: 1.35 of .8rem is 17.28px, so the lines here are a whole 18.
    '.svr-modal .svr-log{line-height:18px;}' +
    '.svr-line{white-space:pre-wrap;word-break:break-word;}' +
    // An entity named in the log is a link to it. The same blue the siblings' result
    // lines use, underlined only on hover so a log full of them does not read as a
    // page of underlines.
    '.svr-elink{text-decoration:none;}' +
    '.svr-elink:hover{text-decoration:underline;}' +
    '.svr-ERROR{color:var(--gttx-error,#ff7373);} .svr-WARN{color:var(--gttx-highlight,#ffc107);} .svr-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.svr-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.svr-foot button{margin-right:.5rem;}' +
    '.svr-foot-label{color:var(--gttx-dim,#a0b0bc);}' +
    '.svr-foot-sep{color:var(--gttx-dim,#a0b0bc);padding:0 .75rem;}' +
    '.svr-unselall{margin-left:auto;}' +
    // **`!important`, because a hidden utility that loses a cascade is not one.** Every
    // one of these rules is a single class, so the last one written wins - and this one
    // is written before the strips and rows that set their own `display`. A `-hidden` on
    // one of those did nothing at all, which is how Find & Replace shipped a row that
    // stayed on screen with the checkbox that reveals it switched off.
    '.svr-hidden{display:none !important;}' +
    // The stash-id question: the same chrome, narrower, with a plain list for a body.
    '.svr-confirm{width:min(60rem,94vw);}' +
    // The Edit tab's list of alternate titles.
    '.svr-alt-row{display:flex;align-items:center;gap:.35rem;margin-bottom:.25rem;}' +
    '.svr-alt-text{flex:1 1 auto;overflow-wrap:anywhere;}' +
    '.svr-alt-add .svr-alt-input{flex:1 1 auto;}' +
    '.svr-alt-note{color:var(--gttx-highlight,#ffc107);font-size:.85em;}' +
    '.svr-alts-gone{color:var(--gttx-bad,#ff7b72);font-style:italic;}' +
    '.svr-alt-num{color:var(--gttx-highlight,#ffc107);}' +
    '.svr-confirm-body{padding:.75rem 1rem;line-height:1.5;}' +
    // ── This dialog's own ───────────────────────────────────────────────────
    //
    // A planned scene is not a message, so it does not wear one of the three message
    // colors; it wears the row color the tab already gives that value, which is what
    // makes a listing of two hundred lines scannable by role.
    '.svr-job{margin-left:.5rem;}' +
    // The flag task's two line kinds, in the greens and highlights the migration lines
    // already borrow from the tab's roles: green where the tag goes on, highlighted where it
    // comes off.
    '.svr-op-flag{color:var(--gttx-good,#84d68a);}' +
    '.svr-op-unflag{color:var(--gttx-highlight,#ffc107);}' +
    // A [GROUP?] candidate is a question rather than a plan, so it wears the log's own
    // link blue - neither the green of a write going on nor the highlight of one coming off.
    '.svr-op-cand{color:var(--gttx-accent,#7cc4ff);}' +
    '.svr-cand-box{width:13px;height:13px;margin:3px 8px 2px 0;vertical-align:top;}' +
    // A line's own action, beside its box: the same write as Apply N Changes, for that line alone.
    '.svr-now{padding:0 6px;margin:0 8px 0 0;font-size:var(--gttx-fs-small,.75rem);line-height:16px;vertical-align:top;white-space:nowrap;}' +
    // Show: a box per kind of line, with its count.
    '.svr-kinds{padding:.35rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;gap:1rem;flex-wrap:wrap;' +
    'align-items:center;font-size:var(--gttx-fs-body,.8rem);}' +
    '.svr-kinds-label{color:var(--gttx-muted,#a7b6c2);}' +
    '.svr-kind{display:inline-flex;gap:.25rem;align-items:center;margin:0;cursor:pointer;}' +
    // The synchronize listing colors the *change*, not the line. One vocabulary
    // across every dialog here, explained in each head's legend: what a variant loses
    // is red, what it gains green, the text a replaced value keeps blue, and everything around them -
    // the label, the scene's name, the counts - stays the modal's own white, so a
    // glance down the listing reads the kinds rather than the sentences.
    //
    // The line classes stay for what they are, a name for the kind of line; coloring
    // the whole of one was what made a listing of adds and removes uniformly highlighted.
    // The box a diffed value opens: the modal's own panel color, above the backdrop,
    // and fixed so a scrolling log cannot clip it. `pre-wrap` because the value it
    // holds is a paragraph and the whole point is to show all of it.
    '.svr-difftip{display:none;position:fixed;left:0;top:0;z-index:1700;' +
    'width:min(60rem,90vw);max-height:70vh;overflow:hidden;padding:.5rem .65rem;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;' +
    'font-size:var(--gttx-fs-body,.8rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;' +
    'text-align:left;box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.svr-difftip.svr-difftip-open{display:block;}' +
    // Sized to the table it holds rather than to a paragraph's wrap width.
    '.svr-difftip.svr-difftip-fit{width:max-content;max-width:90vw;}' +
    // Two covers side by side: the question a cover line asks is "is that the right
    // picture", and no amount of text answers it.
    // The set table: a column per variant, a row per dimension they disagree about.
    // Left-aligned labels, centred marks, and the log's own borders so it reads as
    // part of the dialog rather than as a web page's table.
    '.svr-settable table{border-collapse:collapse;}' +
    '.svr-settable th,.svr-settable td{border:1px solid var(--gttx-border,#394b59);padding:.15rem .5rem;' +
    'text-align:center;white-space:nowrap;}' +
    '.svr-settable th{color:var(--gttx-muted,#a7b6c2);font-weight:600;}' +
    '.svr-settable-meta{font-weight:400;font-size:.9em;color:var(--gttx-dim,#a0b0bc);}' +
    '.svr-settable-label{text-align:left !important;color:var(--gttx-fg,#f5f8fa) !important;}' +
    // `width:0;min-width:100%` is the caption trick: the note contributes nothing to
    // the box's shrink-to-fit width and then wraps at the table's, so a long sentence
    // cannot widen a box sized to its table.
    '.svr-settable-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;white-space:normal;' +
    'width:0;min-width:100%;}' +
    '.svr-mark-ok{color:var(--gttx-good,#84d68a);}' +
    '.svr-mark-bad{color:var(--gttx-bad,#ff7b72);margin-left:.15rem;}' +
    '.svr-coverfig{display:inline-block;vertical-align:top;margin:0 .4rem 0 0;' +
    'border:2px solid transparent;border-radius:3px;}' +
    '.svr-coverfig img{display:block;width:24rem;max-width:40vw;aspect-ratio:16/9;' +
    'object-fit:contain;background:var(--gttx-sunken,#111a20);}' +
    '.svr-covercap{font-size:var(--gttx-fs-small,.75rem);text-align:center;padding:.15rem 0;}' +
    '.svr-cover-old{border-color:var(--gttx-bad,#ff7b72);}' +
    '.svr-cover-old .svr-covercap{color:var(--gttx-bad,#ff7b72);}' +
    '.svr-cover-new{border-color:var(--gttx-good,#84d68a);}' +
    '.svr-cover-new .svr-covercap{color:var(--gttx-good,#84d68a);}' +
    '.svr-del{color:var(--gttx-bad,#ff7b72);}' +
    '.svr-add{color:var(--gttx-good,#84d68a);}' +
    '.svr-mod{color:var(--gttx-accent,#7cc4ff);}' +
    // The arrow of `old → new`, in the Highlighted Text Color (the user, 2026-10-24: "Make the arrow orange").
    '.svr-arrow{color:var(--gttx-highlight,#ffc107);}' +
    // A word diff: the value on a black ground (`diffval`), its changed runs in ink - red what went, green what arrives -
    // never struck through nor on a tinted ground (the user, 2026-10-24: "bringing the colors on the ink ... make the
    // background black on the entire diff'ed string"). A whole name or URL keeps its plain red or green.
    '.svr-diffrun{border-radius:2px;}' +
    '.svr-diffval{background:#000;}' +
    // Plain text on that fixed ground keeps fixed ink, whatever a light theme makes the dialog's text.
    '.svr-diffval:not(.svr-del):not(.svr-add):not(.svr-mod):not(.svr-arrow){color:#f5f8fa;}' +
    // The pane's one button, spaced off the summary above and the rows below.
    '.svr-sync-btn{margin:.25rem 0 .75rem;}' +
    '.svr-sync-btn + .svr-sync-btn{margin-left:.5rem;}' +
    '.svr-join-btn{margin-top:.25rem;align-self:flex-start;}' +
    // The All boxes' own strip, between the counters and the log: one label per
    // attribute, wrapping on a narrow window. The log's INFO gray - it is a control
    // strip, not a message.
    '.svr-allbar{padding:.4rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;' +
    'gap:1rem;flex-wrap:wrap;color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-strong,.85rem);}' +
    '.svr-all{display:inline-flex;align-items:center;gap:.35rem;margin:0;' +
    'cursor:pointer;}' +
    '.svr-all-box{margin:0;}' +
    // An additive line's expander and its sub-list. The arrow is Core's fold arrow (`.gttx-twisty`, the user
    // 2026-10-30: one look in every plugin), larger than the log's .8rem monospace, since it is the click target;
    // the padding widens that target a little without moving the text beside it. The sub rows indent under the
    // line they belong to. The expander stays live mid-write (it only shows and hides); the item boxes lock with
    // the line's own.
    '.svr-expand{cursor:pointer;line-height:18px;vertical-align:top;padding:0 2px;}' +
    '.svr-expand:hover{text-decoration:underline;}' +
    '.svr-sub{margin-left:3.5rem;}' +
    // The review listing: the set lines scroll on their own above the log, so a
    // library with hundreds of sets does not push the messages off the dialog.
    // The same monospace the log uses - the two are read as one column.
    // The divider under this block is `.svr-splitbar`, a full-width drag bar of our
    // own - `resize:vertical`'s corner grip was tedious to keep re-finding as the log
    // grew, per live use. The min/max-height here still clamp whatever the drag sets.
    // The minimum is six of its 19px lines: a log that grows through a
    // long pass takes the listing's height first, and below six lines a set list
    // reads as a scrollbar with a caption.
    //
    // `flex:0 1 auto` rather than `0 0 auto`: the dragged height is kept while there
    // is room for it, and given up before the log's own minimum pushes the footer off
    // the bottom of a short window. The log's shrink factor is what keeps it: flex
    // shrinks in proportion to size, so with equal factors a log growing through a pass
    // took an ever larger share of the listing's height. The log's factor makes it give
    // up everything above its own minimum first. `color-scheme:dark` keeps the box's own scrollbar
    // in the dialog's colors - CustomFieldsBulkEditor's lesson.
    '.svr-sets{flex:0 1 auto;overflow:auto;height:22vh;min-height:114px;' +
    'max-height:46vh;color-scheme:dark;padding:0 1rem;font-family:ui-monospace,' +
    'SFMono-Regular,Menlo,Consolas,monospace;font-size:var(--gttx-fs-body,.8rem);line-height:19px;}' +
    '.svr-splitbar{flex:0 0 auto;height:8px;margin:.15rem 1rem .35rem;' +
    'cursor:ns-resize;background:var(--gttx-border-faint,#2b3a45);border-radius:4px;}' +
    '.svr-splitbar:hover{background:var(--gttx-raised,#3c4f5d);}' +
    // The log after the bar - the shared `.log` rule stays as every sibling has it.
    '.svr-splitbar+.svr-log{flex-shrink:100000;}' +
    '.svr-set{white-space:pre-wrap;}' +
    // The score, banded: green at one or nothing to do, then yellow, orange and
    // red as a set drifts further apart. The weights decide where the bands fall, so
    // a user who reprices a difference reprices the colors with it.
    '.svr-score{font-weight:600;}' +
    '.svr-score-none{color:var(--gttx-good,#84d68a);}' +
    '.svr-score-low{color:#ffe066;}' +
    '.svr-score-mid{color:var(--gttx-average,#ffb648);}' +
    '.svr-score-high{color:var(--gttx-bad,#ff7b72);}' +
    '.svr-src-box{width:13px;height:13px;margin:3px 6px 3px 0;vertical-align:top;}' +
    // The weights: a number box narrow enough that four of them and the label fit one
    // line, and wide enough for three digits.
    '.svr-weight{display:inline-flex;align-items:center;gap:.35rem;margin:0;' +
    'cursor:pointer;}' +
    '.svr-weight-box{direction:rtl;text-align:right;width:4rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid ' +
    'var(--gttx-border,#394b59);border-radius:3px;padding:0 .25rem;}' +
    // Two steps of the strip's own gap, so Remember reads as the thing beside the
    // numbers rather than the last of them.
    '.svr-remember{margin-left:2rem;}' +
    // The title-rules dialog: a narrow modal of labelled boxes, one per setting, each
    // with its first sentence under it and the rest on hover. The row it opens from
    // borrows Stash's own `.setting` classes, so it is laid out as the rows above it.
    '.svr-modal.svr-narrow{width:min(58rem,94vw);}' +
    '.svr-modal.svr-tall{height:88vh;}' +
    '.svr-form{padding:.5rem 1rem;overflow:auto;}' +
    '.svr-field{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;' +
    'margin:.6rem 0;color:var(--gttx-fg2,#d6dee4);font-size:var(--gttx-fs-strong,.85rem);cursor:pointer;}' +
    '.svr-field-label{font-weight:600;}' +
    '.svr-field-box[type=text]{flex:1 1 14rem;background-color:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);' +
    'border:1px solid var(--gttx-border,#394b59);border-radius:3px;padding:.1rem .35rem;}' +
    // A switch's tick takes its label's level from Core's `.gttx-lv-*`.
    '.svr-field-box[type=checkbox]{margin:0;}' +
    '.svr-field-note{flex:1 0 100%;color:var(--gttx-dim,#a0b0bc);font-size:var(--gttx-fs-body,.8rem);}' +
    '.svr-all-label{color:var(--gttx-dim,#a0b0bc);}' +
    '.svr-item-box{width:13px;height:13px;margin:3px 6px 2px 0;vertical-align:top;}' +
    // A box that is settled by a write, or locked while one runs, is dimmed well past the
    // browser's own disabled gray, which on this dark modal reads almost as live.
    '.svr-modal input:disabled{opacity:.3;}' +
    // The partner count inside a [FLAG] line: blue where there is exactly one other
    // scene, the highlight where there is a real choice. The blue is the log's own link blue,
    // so nothing new is introduced.
    '.svr-num-one{color:var(--gttx-accent,#7cc4ff);font-weight:600;}' +
    '.svr-num-many{color:var(--gttx-highlight,#ffc107);font-weight:600;}' +
    // ── The tab itself ──────────────────────────────────────────────────────
    //
    // Highlighted, so the one tab in the strip that Stash did not put there says so. This is the
    // repo's "a plugin wrote this" color reaching a surface it had not covered: the rule
    // is written for *buttons*, where orange means the control writes and blue means it
    // only reads, and this plugin only reads. The distinction the split exists to draw
    // has no second member here - there is no other plugin tab to be told apart from this
    // one - while the distinction it is standing in for, Stash's tabs against ours, has
    // nothing else to carry it. See AGENTS.md for why that is the reading rather than a
    // contradiction of the rule.
    //
    // A color, not a Bootstrap variant, because a `Nav.Link` has none to borrow - the
    // same position the settings toggles are in. Scoped under `.nav-tabs` (Stash's own
    // class, only ever read here) so it outranks `.nav-tabs .nav-link`, which is where
    // Bootstrap sets the color this replaces; equal specificity, and this sheet is
    // appended after Stash's, so source order settles it without an `!important`. Hover,
    // focus and the active tab are named because Bootstrap sets each of them separately.
    '.nav-tabs .svr-tab-link,.nav-tabs .svr-tab-link:hover,' +
    '.nav-tabs .svr-tab-link:focus,.nav-tabs .svr-tab-link.active{color:var(--gttx-highlight,#ffc107);}' +
    '.svr-tab-off{margin-left:.4em;background:var(--gttx-highlight,#ffc107);color:#000;vertical-align:text-top;}' +
    // The full-duration button: centred in the tab row, and bold so it reads as the way out.
    '.svr-full-item{display:flex;align-items:center;margin-left:.5rem;}' +
    '.svr-full-btn{font-weight:600;white-space:nowrap;}' +
    // ── The tab's pane ──────────────────────────────────────────────────────
    //
    // Not the shared dialog chrome: the pane is not a dialog, so a backdrop, a log
    // and a footer would be a stylesheet for markup that never exists here. It is not a card
    // either - the pane sits inside Stash's own tab content, beside Details and File
    // Info, so it takes no background and no border of its own and lets the page's
    // showing through. The grays are the dialogs' grays all the same - #a7b6c2 and
    // #a0b0bc, the two dim steps - because a sixth palette would read as a sixth author.
    // `.svr-tabpane`, not `.svr-pane`: TagBundleClipboard already has a `.pane` and it
    // is a different thing - a scrolling column inside a two-column dialog. A class two
    // plugins share has to mean the same thing in both, and a *tab* pane is not that.
    // A scene card's variant count, highlighted - mark and number - and the mark spaced like
    // Stash's own icons beside theirs. The selector outranks Stash's `.btn.minimal`.
    '.card-popovers .svr-vcount .btn.minimal{color:var(--gttx-highlight,#ffc107);}' +
    // As ᝯㄝₓ Core draws ⓕ and 🖬 beside it - monospace, then Core's GTTx Symbols where the
    // machine has no ⸎ - but larger: a punctuation mark, ⸎ read smaller than the two at their
    // 1.25em. 1.5em at `line-height:1` is the button's own line, so the row keeps its height.
    // Full and Cut, a word in a pill and no number: highlighted as the count is, and held on its line (the user, 2026-12-05: "No
    // count, both highlighted" - "next to the Variant-count glyph when present and keep those on same line").
    '.card-popovers .svr-vrole .btn.minimal{color:var(--gttx-highlight,#ffc107);cursor:default;}' +
    '.svr-vrole-mark{display:inline-block;border:1px solid currentColor;border-radius:.9em;padding:0 .45em;font-size:.78em;font-weight:700;line-height:1.3;letter-spacing:.02em;}' +
    '.svr-vpair{display:inline-flex;flex-wrap:nowrap;align-items:center;}' +
    '.svr-vcount-mark{margin-right:7px;font-family:monospace,monospace,"GTTx Symbols";font-size:1.5em;line-height:1;}' +
    '.svr-tabpane{padding:1rem;}' +
    '.svr-summary{color:var(--gttx-dim,#a0b0bc);margin-bottom:.5rem;}' +
    '.svr-drift{color:var(--gttx-dim,#a0b0bc);margin-bottom:.5rem;}' +
    '.svr-boxlinks{color:var(--gttx-dim,#a0b0bc);margin:-.25rem 0 .5rem;}' +
    '.svr-boxlengths{color:var(--gttx-dim,#a0b0bc);margin:-.25rem 0 .5rem;}' +
    '.svr-boxlink{margin-right:.75rem;}' +
    '.svr-cflinks{margin-left:.5rem;}' +
    '.svr-cflink{margin-right:.5rem;}' +
    // The settings contradiction, in the same red the row-level one wears - it is the same
    // fact reported one level up, before it can be mistaken for a fault in the scenes.
    '.svr-conflict{color:var(--gttx-error,#ff7373);margin-bottom:.5rem;}' +
    // `position:relative` anchors the hover delta box; the pane scrolls with the page
    // rather than inside an overflow container, so absolute positioning has nothing to
    // clip against here.
    '.svr-variant{display:flex;align-items:center;gap:1rem;padding:.35rem .5rem;' +
    'border-radius:3px;position:relative;}' +
    '.svr-variant:hover{background:var(--gttx-raised,#3c4f5d);}' +
    // The delta box the row opens on hover, in place of a native title, which cannot be
    // styled. z-index 1700, the shared tipbox's own lesson: level with the backdrops is a
    // stacking race decided by document order. The colors are the dialogs' - #202b33
    // panel, headers in the Highlighted Text Color every warning here wears.
    '.svr-delta{display:none;position:absolute;left:.5rem;top:100%;z-index:1700;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'padding:.5rem .75rem;max-width:min(56rem,90vw);font-size:var(--gttx-fs-strong,.85rem);line-height:1.4;' +
    'pointer-events:none;box-shadow:0 4px 16px rgba(0,0,0,.5);}' +
    '.svr-variant:hover .svr-delta{display:block;}' +
    '.svr-delta-hdr{color:var(--gttx-highlight,#ffc107);font-weight:600;}' +
    // The hover delta's three sections, in the listing's own colors: what this
    // variant carries and the viewed scene does not is a gain, what it lacks is a
    // loss, and an attribute they disagree on is a modification. The headers stay
    // highlighted - they label a section rather than name a change.
    '.svr-delta-extra{color:var(--gttx-good,#84d68a);}' +
    '.svr-delta-missing{color:var(--gttx-bad,#ff7b72);}' +
    '.svr-delta-attrs{color:var(--gttx-accent,#7cc4ff);}' +
    '.svr-delta-ignored{color:var(--gttx-dim,#a0b0bc);}' +
    // The asked-for half-line of air between sections, and only between them.
    '.svr-delta-sec+.svr-delta-sec{margin-top:.5em;}' +
    // A fixed 16:9 box, so a row is the same height whatever the cover's aspect is and the
    // list does not step in and out as it scrolls. `object-fit:cover` is what fills it
    // without distorting; a portrait scene is cropped rather than letterboxed, which is
    // what Stash's own cards do with the same content.
    '.svr-thumb-link{flex:0 0 auto;display:block;line-height:0;position:relative;}' +
    '.svr-rating{position:absolute;top:.2rem;left:.2rem;background:#ffb648;' +
    'color:#1b2429;font-weight:600;font-size:var(--gttx-fs-small,.75rem);line-height:1.4;padding:0 .35rem;' +
    'border-radius:3px;}' +
    '.svr-organized{position:absolute;top:.2rem;right:.2rem;font-size:var(--gttx-fs-strong,.85rem);' +
    'line-height:1;filter:drop-shadow(0 1px 2px rgba(0,0,0,.8));}' +
    '.svr-thumb{width:10rem;aspect-ratio:16/9;object-fit:cover;background:var(--gttx-sunken,#111a20);' +
    'border-radius:3px;display:block;}' +
    // A column: the title, then the facts line under it.
    '.svr-variant-body{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;' +
    'gap:.15rem;}' +
    '.svr-facts{display:flex;align-items:baseline;gap:.5rem;flex-wrap:wrap;}' +
    // The floor a flex item keeps by default is the width of its longest word, which a
    // filename-shaped title blows straight through; releasing it is what lets the title
    // wrap instead of pushing the meta column off the row.
    '.svr-variant-title{overflow-wrap:anywhere;}' +
    // One rule for both, so the two things sitting after the title cannot end up at
    // different sizes: they are read together, at a glance, and a half-step between them
    // reads as one of them being an afterthought.
    '.svr-role,.svr-meta{font-size:var(--gttx-fs-strong,.85rem);white-space:nowrap;}' +
    '.svr-meta{color:var(--gttx-muted,#a7b6c2);}' +
    // The delta badges: an icon and a count per kind, absent at zero. The metadata gray,
    // because the icon is the distinguisher and three colors here would out-shout the
    // role column. The group is one inline-flex item in the wrapping facts row, so the
    // badges break onto the next line together rather than between each other.
    '.svr-dbadges{display:inline-flex;gap:.5rem;white-space:nowrap;}' +
    '.svr-dbadge{font-size:var(--gttx-fs-strong,.85rem);color:var(--gttx-muted,#a7b6c2);}' +
    // The cover badge is the one that arrives a moment after the row, so it is also
    // the one that has to be noticed once it does - highlighted rather than the metadata
    // gray the counts wear.
    '.svr-dbadge-cover{color:var(--gttx-highlight,#ffc107);}' +
    // Green for the full-duration one, because it is the answer the tab exists to give;
    // highlighted for a partial; red for the scene wearing both tags, which is a contradiction.
    // An untagged scene has no label at all, which is the only quiet state left.
    //
    // The partial was gray to begin with, on the reasoning that it is context rather than
    // an answer. Live use said otherwise, and the reasoning was wrong in a way worth
    // keeping written down: a reader is not looking up one row, they are scanning a short
    // list to see *which is which*, and a value rendered as the same gray as the metadata
    // beside it does not answer that at a glance. Both values are the answer; only the
    // absence of one is context.
    '.svr-role-fl{color:var(--gttx-good,#84d68a);}' +
    '.svr-role-pl{color:var(--gttx-highlight,#ffc107);}' +
    '.svr-role-bad{color:var(--gttx-bad,#ff7b72);}' +
    // Byte-identical to TagBundleClipboard's, because a class two plugins share has to
    // mean the same thing in both and here it does: the line standing in for a list
    // that has nothing in it.
    '.svr-empty{padding:.5rem 1rem;color:var(--gttx-dim,#a0b0bc);}' +
    // Stash's own .sub-heading is white-space: normal, so this plugin's description
    // would collapse into one paragraph. Scoped to the group we marked, never to
    // .sub-heading at large: another plugin's description is not ours to reflow.
    '.svr-own-group .sub-heading{white-space:pre-wrap;}' +
    '.svr-own-group .sub-heading .svr-p{margin:0 0 .35em;}' +
    '.svr-own-group .sub-heading .svr-p:last-child{margin-bottom:0;}' +
    // The group description sits in the group header, outside the <Collapse>, so it is
    // on screen at whatever size whether the group is expanded or not. Hiding all but
    // the first paragraph is the only thing that shortens it.
    '.svr-desc-collapsed .svr-p:not(:first-child){display:none;}' +
    '.svr-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    '.svr-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    // The box a tag's tooltip opens instead of the browser's own, which cannot hold a
    // picture. Fixed to the viewport and placed from the node, because the logs these
    // open over are `overflow:auto` boxes that would clip a positioned child against
    // their own top edge. `pointer-events:none` is load-bearing: a box that took the
    // pointer would fire mouseleave on the node, close, hand the pointer back and
    // reopen. Unprefixed, like the Reload UI button's id - six plugins draw this one
    // box and it belongs to none of them.
    '.gttx-tipbox{display:none;position:fixed;left:0;top:0;z-index:2010;' +
    'width:20rem;max-width:90vw;padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);' +
    'border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;' +
    'white-space:pre-wrap;pointer-events:none;text-align:left;font-family:inherit;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-tipbox.gttx-tip-open{display:block;}' +
    '.gttx-tipbox img{display:block;width:100%;max-height:14rem;object-fit:contain;' +
    'margin-bottom:.4rem;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    // Each tag name's own row, when the name in it names something. A link, so the tag
    // is one click away and the name beside it can be selected; the same blue every
    // other link this plugin draws uses.
    // The mark beside a setting that names a custom field. Gray and `cursor:help`,
    // not the tag links' blue: it opens a tooltip and goes nowhere. The one shared,
    // unprefixed class in this repo besides the Reload UI button's id, and for the
    // same reason - five plugins draw the identical mark.
    '.gttx-cftip{margin-left:.2em;font-family:monospace,monospace;font-size:1.25em;line-height:1;' +
    'color:var(--gttx-highlight,#ffc107);cursor:help;}' +
    // **A box of ours, not a native `title`, and the cursor is why.** A `title` opens
    // below-right of the pointer, which is exactly where `cursor:help` draws its `?` -
    // so the first line arrived half covered, and nothing in CSS can move a tooltip the
    // browser owns.
    //
    // **`position:fixed`, placed from the mark's own rect** - which is the second answer,
    // not the first. It was `position:absolute` against the wrapper, and that failed in
    // both of the ways an absolutely positioned box can: an inline `<span>` is a poor
    // containing block, and Stash's settings card clips what overflows it, so the box
    // landed in the corner of the page and was cut off by the section edge. Fixed to the
    // viewport is the one position nothing on the page can clip, and it is the same
    // conclusion - and the same `tipPlace` arithmetic - the shared entity card reached
    // about a scrolling log.
    //
    // `pointer-events:none` is load-bearing, not tidiness: a box that took the pointer
    // would fire mouseleave on the mark, close, hand the pointer back and reopen.
    '.gttx-cftipbox{display:none;position:fixed;left:0;top:0;' +
    'z-index:1600;width:max-content;max-width:min(48rem,60vw);padding:.5rem .65rem;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;' +
    'font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;' +
    'text-align:left;box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-cftipped.gttx-cftip-open .gttx-cftipbox{display:block;}' +
    // The full scene's stash-id: Stash's pill, dashed and in italics, so it is not taken for one of the scene's own.
    '.stash-id-pill.svr-full-id{font-style:italic;}' +
    '.stash-id-pill.svr-full-id>span,.stash-id-pill.svr-full-id>a{background-color:transparent;border:1px dashed currentColor;}' +
    '.stash-id-pill.svr-full-id>a{border-left:none;}' +
    '.svr-full-id-from{align-self:center;margin-left:.5em;font-size:85%;font-weight:normal;font-style:normal;opacity:.75;}' +
    '.svr-tagicon{margin-left:.9rem;text-decoration:none;}' +
    '.svr-tagicon:hover{text-decoration:underline;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // Gray unless `variant` names another of Bootstrap's: orange for one that writes.
  function button(label, className, variant) {
    var b = el('button', 'btn ' + (variant || 'btn-secondary') + ' btn-sm' + (className ? ' ' + className : ''), label);
    b.type = 'button';
    return b;
  }

  // ── The tab ───────────────────────────────────────────────────────────────
  //
  // A real tab beside Details, Queue, Markers, Group, Filter, File Info, History and
  // Edit - not a block injected under the strip. Stash renders its tab strip and its tab
  // content each wrapped in a `PatchContainerComponent`, which exists for exactly this:
  //
  //   const ScenePageTabs      = PatchContainerComponent<IProps>("ScenePage.Tabs");
  //   const ScenePageTabContent = PatchContainerComponent<IProps>("ScenePage.TabContent");
  //
  // Each renders `props.children` and nothing else, so an `after` patch is handed the
  // rendered children and returns whatever should be there instead. Appending is the
  // whole of what this plugin does to them.
  //
  // Three facts this is built on, read off `stashapp/stash` and worth not re-deriving:
  //
  //   * The after-patch is invoked as `afterFn.apply(ctx, args.concat(result))` and must
  //     return the new result. **`args` is what React passed the component, which is not
  //     one argument.** React calls a function component as `Component(props, secondArg)`
  //     where `secondArg` is the legacy context - `emptyContextObject`, `{}`, for any
  //     component that declares no `contextTypes`, which is all of them here. So the
  //     callback is handed `(props, {}, result)`, and a signature reading the result out
  //     of the second position renders that `{}` as a child: React error #31, "Objects
  //     are not valid as a React child (found: object with keys {})". The result is last
  //     by construction, so `safeAppend` searches backwards for the first *element*
  //     rather than indexing at all - being wrong here kills the whole scene page rather
  //     than losing a tab, and neither props nor a context object is ever an element.
  //     The patch list is read when the component *renders*, not when it is defined, so
  //     registering at script load is early enough however late Scene.tsx is imported.
  //   * `props.scene` is a `SceneDataFragment`, which already carries `stash_ids`. That
  //     is what makes the variant lookup one query rather than two: there is nothing to
  //     look up before the filter can be written.
  //   * `activeTabKey` is a plain `useState("scene-details-panel")` with no whitelist, so
  //     a key of our own is selectable exactly like Stash's nine.
  //
  // There is deliberately **no DOM fallback** for a Stash without these patch points. A
  // second implementation of the same tab, injected into the strip by hand, is the kind
  // of duplicate this repo has already decided against paying for elsewhere: it would
  // have to reproduce tab activation, pane switching and every re-render React does for
  // free. A Stash too old gets one console line and no tab.

  // Appending to what a patched component rendered, without being able to break the page
  // it is appending to.
  //
  // The result is the last argument by construction, whatever React put in front of it -
  // but "by construction" is what the two arguments in front of it were also thought to
  // be, and a wrong answer here does not degrade to a missing tab. It takes the whole
  // scene view down with a React error, for a plugin that only reads. So: the result is
  // checked for being an element before anything is appended to it, and building the
  // addition is wrapped, and either way out returns Stash's own render untouched.
  //
  // Untouched is the *only* safe answer. There is nothing else to fall back to - the
  // result is what the container component produced, so passing it through unchanged is
  // exactly the page as it would have been without this plugin.
  // Does this element, or anything inside it, carry `eventKey`? Stash's strip is a list
  // of `Nav.Item`s each wrapping a `Nav.Link`, and the key is on the link - so finding the
  // Edit tab means looking one level in. The same shape the deleted DOM version needed to
  // tell one `.nav-tabs` from another, for the same reason: the key is the only
  // unambiguous mark on that page, and the caption "Edit" is not unique.
  function carriesEventKey(React, node, key) {
    if (!React.isValidElement(node)) return false;
    if (node.props && node.props.eventKey === key) return true;
    var kids = node.props && node.props.children;
    if (kids == null) return false;
    var arr = React.Children.toArray(kids);
    for (var i = 0; i < arr.length; i++) {
      if (carriesEventKey(React, arr[i], key)) return true;
    }
    return false;
  }

  // Rebuilds a container's children with `extra` spliced in ahead of the one carrying
  // `key`. Returns null when there is nothing to splice into or no such child, which is
  // what makes this an *attempt*: the caller appends instead, and a Stash that renames or
  // drops its Edit tab loses the placement rather than the tab.
  //
  // `React.Children.toArray` rather than the raw value, because the raw value is not a
  // list: `props.children` is a single element when there is one child, an array when
  // there are several, and may hold nested arrays, `null`s and the empty strings Stash's
  // conditional tabs render. `toArray` normalises all of that.
  //
  // It also assigns keys, which turns out *not* to matter here and is worth writing down
  // so nobody re-derives it as a reason: React marks a child passed directly to
  // `createElement` as validated, so Stash's key-less static tabs do not start warning
  // when they are moved into an array. `toArray` is the right API for the shape, not a
  // fix for a warning.
  function insertBefore(React, container, extra, key) {
    var kids = container.props && container.props.children;
    if (kids == null) return null;
    var arr = React.Children.toArray(kids);
    for (var i = 0; i < arr.length; i++) {
      if (carriesEventKey(React, arr[i], key)) {
        arr.splice(i, 0, extra);
        return React.createElement(React.Fragment, null, arr);
      }
    }
    return null;
  }

  function safeAppend(React, args, build, beforeKey) {
    var last = args.length ? args[args.length - 1] : null;
    try {
      // Backwards for the first *element*, rather than an index. The result is last
      // today, and the two arguments in front of it were also "obviously" one argument
      // until React's legacy-context object turned up between them. Neither props nor a
      // context object is ever an element, so the search cannot pick the wrong one, and
      // it survives anything else arriving on either side.
      for (var i = args.length - 1; i >= 0; i--) {
        if (React.isValidElement(args[i])) {
          var extra = build();
          var placed = beforeKey ? insertBefore(React, args[i], extra, beforeKey) : null;
          return placed || React.createElement(React.Fragment, null, args[i], extra);
        }
      }
      // Nothing element-shaped at all. There is nothing to append to and nothing better
      // to return than what we were handed, so the page is whatever it would have been.
      GATE.once('shape', 'a patched component was called with ' +
        plural(args.length, 'argument') + ' and none of them an element - ' +
        'the Variants tab is not being added.');
      return last;
    } catch (e) {
      console.warn('[svr] the Variants tab could not be built, so it is not being added: ' +
        e.message);
      return last;
    }
  }

  // ── The full scene's stash-id on a partial's File Info tab ─────────────────
  //
  // Where Stash lists a scene's stash-ids (`SceneFileInfoPanel`, after the URLs), a partial,
  // whose own were taken off, shows none (the user, 2026-11-18: "It would be nice to see the
  // pseudo stash id displayed there instead, with a clear description that it is coming from
  // the CF, not a real stash id link"; "add '(from GTTx Scene Variants' field)'"). Each line
  // of the field that names an entry - `host:id` - of a stash-box the scene holds no stash-id
  // of, drawn as Stash's pill, dashed: the box's name from Stash's own cached configuration
  // (no request), the id linked to its page there. A `pseudo:` line names nothing upstream and
  // gets no row; a scene holding that box's stash-id, a full, gets none either.
  function fullIdLines(scene) {
    var have = variantValues(scene && scene.stash_ids).map(function (v) { return v.slice(0, v.indexOf(':')); });
    return splitTerms(customField(scene, fieldName()) || '', '\n').map(function (v) {
      var l = boxLink(v), host = l ? v.slice(0, v.indexOf(':')) : '';
      return l && have.indexOf(host) === -1 ? { value: v, url: l.url, host: host, id: v.slice(host.length + 1) } : null;
    }).filter(Boolean);
  }
  // The stash-box's name as Stash knows it, else the host the field names.
  function boxNameOf(boxes, host) {
    var box = (boxes || []).filter(function (b) { return b && hostOf(b.endpoint) === host; })[0];
    return (box && trim(box.name)) || host;
  }
  // The field's line under its own heading, in the tooltip's ordinary size (the user, 2026-11-18: "a slightly bigger font for the ID text").
  function fullIdTip(l, name) {
    return '# Not a stash-id of this scene\nA partial-duration scene holds none: this is its full scene\'s, kept by **' + PLUGIN_NAME +
      '** in `' + fieldName() + '`. The link opens that entry on ' + C.tipEsc(name) + '.\nIn the field :: ' + C.tipEsc(l.value);
  }
  // The label on two lines, as narrow as Stash's own: the list's first column is as wide as its widest label (the user, 2026-11-18: "the
  // length of the static field 'Full Scene's Stash-ID' is pushing the alignment of the entire section ... make the field on 2 lines").
  function fullIdLabel(n) { return ['Full Scene\'s', n > 1 ? 'Stash-IDs' : 'Stash-ID']; }
  function FullIdRowOf(React, api) {
    var svc = api.utils && api.utils.StashService;
    // A hook, so taken once here: every render calls it, or none does.
    var useConf = svc && typeof svc.useConfiguration === 'function' ? svc.useConfiguration : null;
    var h = React.createElement;
    return function SvrFullIdRow(p) {
      var conf = useConf ? useConf() : null;
      var boxes = ((((conf && conf.data) || {}).configuration || {}).general || {}).stashBoxes || [];
      var lines = fullIdLines(p.scene), label = fullIdLabel(lines.length);
      if (!lines.length) return null;
      return h(React.Fragment, null,
        h('dt', null, label[0], h('br'), label[1]),
        h('dd', null, h('dl', null, lines.map(function (l) {
          var name = boxNameOf(boxes, l.host);
          return h('dd', { key: l.value, className: 'row no-gutters svr-full-id-row', title: fullIdTip(l, name) },
            h('span', { className: 'stash-id-pill svr-full-id', 'data-endpoint': name },
              h('span', null, name), h('a', { href: l.url, target: linkTarget(), rel: 'noopener noreferrer' }, l.id)),
            h('span', { className: 'svr-full-id-from' }, '(from ' + PLUGIN_NAME + '\' field)'));
        }))));
    };
  }
  // The same row in the Edit tab, under Stash's Stash IDs (the user, 2026-11-18: "can you add it after the Stash ID edit area to? Typical
  // place to look for it"): a link and a note, nothing the form saves. The scene read once - its saved stash-ids and field, the stash-boxes'
  // names - and the row put back where React's render dropped it.
  // shortcut: read once per scene, so a stash-id saved in the form shows the row until the page is opened again; re-read on the save watch if it matters.
  var _fullEdit = { id: '', lines: null, boxes: [] };
  function fullIdEditTick() {
    var at = /^\/scenes\/(\d+)(?:\/|$)/.exec(window.location.pathname);
    var group = at && document.querySelector('#scene-edit-details .form-group[data-field="stash_ids"]');
    if (!group) return;
    if (_fullEdit.id !== at[1]) {
      var mine = _fullEdit = { id: at[1], lines: null, boxes: [] };
      gqlRequest('query SVRFullId($id: ID!) { findScene(id: $id) { id stash_ids { endpoint stash_id } custom_fields } ' +
        'configuration { general { stashBoxes { name endpoint } } } }', { id: at[1] }).then(function (d) {
        if (_fullEdit !== mine) return;
        mine.lines = fullIdLines((d || {}).findScene);
        mine.boxes = (((d || {}).configuration || {}).general || {}).stashBoxes || [];
      }, function (e) { console.error('[svr] could not read scene ' + mine.id + ' for its full scene\'s stash-id', e); });
      return;
    }
    if (!_fullEdit.lines || !_fullEdit.lines.length) return;
    var next = group.nextElementSibling;
    if (next && next.getAttribute('data-field') === 'svr-full-stash-id') return;
    var old = document.querySelector('#scene-edit-details .form-group[data-field="svr-full-stash-id"]');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    group.parentNode.insertBefore(fullIdEditRow(group, _fullEdit), group.nextSibling);
  }
  // Stash's own row shape - its label's and its column's classes - so it lines up with the rows round it.
  function fullIdEditRow(group, f) {
    var row = el('div', group.className), lab = group.children[0], ctl = group.children[1], label = fullIdLabel(f.lines.length);
    row.setAttribute('data-field', 'svr-full-stash-id');
    var head = row.appendChild(el(lab ? lab.tagName.toLowerCase() : 'label', lab ? lab.className : 'form-label'));
    head.appendChild(document.createTextNode(label[0]));
    head.appendChild(el('br'));
    head.appendChild(document.createTextNode(label[1]));
    var ul = row.appendChild(el('div', ctl ? ctl.className : '')).appendChild(el('ul', 'pl-0 mb-2'));
    f.lines.forEach(function (l) {
      var name = boxNameOf(f.boxes, l.host), li = ul.appendChild(el('li', 'row no-gutters svr-full-id-row'));
      li.title = fullIdTip(l, name);
      var pill = li.appendChild(el('span', 'stash-id-pill svr-full-id'));
      pill.setAttribute('data-endpoint', name);
      pill.appendChild(el('span', null, name));
      var a = pill.appendChild(el('a', null, l.id));
      a.href = l.url;
      a.target = linkTarget();
      a.rel = 'noopener noreferrer';
      li.appendChild(el('span', 'svr-full-id-from', '(from ' + PLUGIN_NAME + '\' field)'));
    });
    return row;
  }
  // The row into Stash's own list, `dl.scene-file-info` - the first `dl` of the panel's
  // fragment - after its last row, where Stash's stash-ids go. Any other shape: the panel
  // as Stash drew it.
  function fileInfoAppend(React, args, build) {
    var last = args.length ? args[args.length - 1] : null;
    try {
      for (var i = args.length - 1; i >= 0; i--) {
        if (!React.isValidElement(args[i])) continue;
        var res = args[i], done = false;
        var kids = React.Children.toArray(res.props && res.props.children).map(function (c) {
          if (done || !React.isValidElement(c) || c.type !== 'dl') return c;
          done = true;
          return React.cloneElement.apply(null, [c, null].concat(React.Children.toArray(c.props.children), [build()]));
        });
        if (!done) GATE.once('fileinfo', 'the File Info panel has no list of its own - no full scene\'s stash-id row.');
        return done ? React.cloneElement(res, null, kids) : res;
      }
      return last;
    } catch (e) {
      console.warn('[svr] the full scene\'s stash-id row could not be built, so it is not being added: ' + e.message);
      return last;
    }
  }

  function pluginApi() {
    var api = window.PluginApi;
    return api && api.patch && typeof api.patch.after === 'function' ? api : null;
  }

  // The tab is there only when there is something in it: at least one other variant,
  // captioned with the count - `N Variants`, `1 Variant` - or a lookup that failed, as the
  // bare word, so the failure in the pane stays reachable; or, as the bare word too, a scene
  // nothing names a variant of that has performers, so the pane's Widen button is. While the
  // lookup runs, and on a scene with no other variant and no performer, nothing is rendered,
  // not even an empty `Nav.Item` - unless the lookup is still out after `SLOW_CAPTION_MS`,
  // when the tab shows as `? Variants` until it lands, so a slow server or a very large
  // library is not a tab that turns up late. Most lookups land well inside that (about 25 ms
  // on 17,000 scenes), so most pages never flash it. The count comes from the same
  // `variantsOnce` the pane and the full-duration button read, so the three ask once.
  //
  // Stash's `activeTabKey` is a plain `useState`: a tab that goes while it is the open one
  // (its last variant detached by a save) leaves its pane open, which says why it is empty,
  // until another tab is picked.
  // A scene the variant system knows, with no variant found: one carrying a stash-id, a line in the variant field or a duration
  // tag. Its tab is there to say why nothing is listed (the user, 2026-12-01, of a scene made full-duration that lost its tab: "I
  // did not know about that rule about performers. Maybe it should still be displayed and have a note about no performer").
  function inVariantSystem(scene, found) {
    return !!((scene.stash_ids || []).length || trim(customField(scene, (found && found.field) || fieldName())) ||
      (found && found.matchers && classify(scene, found.matchers).role !== 'none'));
  }
  function VariantsTab(React, Nav) {
    return function (props) {
      var scene = (props && props.scene) || {};
      var st = React.useState(null);
      var caption = st[0], setCaption = st[1];
      var ot = React.useState(null);
      var off = ot[0], setOff = ot[1];
      // Asked again when a run of this plugin wrote (`_tabRefresh`): a Synchronize or a Rename that gives a variant the title the rule
      // expects takes the badge off at once (the user, 2026-11-20: "the Variant tab still dislays the [1] at the end. It goes away after
      // a refresh"). The caption stays while it does, so the tab does not blink.
      var gt = React.useState(0), gen = gt[0], setGen = gt[1], last = React.useState({ gen: 0 })[0];
      // Registered every render, as the pane's, so it closes over the count as it is.
      React.useEffect(function () {
        _tabRefresh = function () { setGen(gen + 1); };
        return function () { _tabRefresh = null; };
      });
      React.useEffect(function () {
        var live = true, again = last.gen !== gen;
        last.gen = gen;
        if (!again) { setCaption(null); setOff(null); }
        var slow = again ? 0 : setTimeout(function () { setCaption('? ' + TAB_LABEL); }, SLOW_CAPTION_MS);
        variantsOnce(scene, gen ? 'tab' + gen : 0).then(function (found) {
          clearTimeout(slow);
          if (!live) return;
          if (!found) return setCaption(null);
          var n = found.rows.length;
          setOff(found.failed ? null : titlesOff(found));
          setCaption(found.failed ? TAB_LABEL
            : n ? n + ' ' + (n === 1 ? 'Variant' : 'Variants')
            : (scene.performers || []).length || inVariantSystem(scene, found) ? TAB_LABEL : null);
        });
        return function () { live = false; clearTimeout(slow); };
      }, [scene.id, lookupKey(scene, true), scene.title, gen]);
      if (!caption) return null;
      return React.createElement(Nav.Item, null,
        React.createElement(Nav.Link, { eventKey: TAB_KEY, className: 'svr-tab-link' }, caption,
          off && off.length ? React.createElement('span', { key: 'off', className: 'badge svr-tab-off',
            title: '# ' + plural(off.length, 'partial-duration title is', 'partial-duration titles are') +
              ' not the one the naming rule expects\n**Rename Variants** would give ' +
              (off.length === 1 ? 'it' : 'them') + ':\n' + off.map(function (o) {
                return '- ' + C.nameText(C.tipEsc(o.title), '') + idTag(o.id, o.title) + ' \u2192 "' + C.tipEsc(o.expected) + '"';
              }).join('\n') }, String(off.length)) : null));
    };
  }

  // The set's partials whose title the naming rule would change, as Rename Variants plans it
  // for the set the tab lists: [{ id, title, expected }], empty where none is off or the set has
  // no base. A partial the rule leaves alone is never off, and a set matched loosely - by title or by
  // shared performers - is none Rename Variants acts on, so nothing in it is.
  function titlesOff(found) {
    if (!found || !found.self || !found.matchers || !found.naming || !found.rows.length) return [];
    if (found.byTitle || found.byPerformers) return [];
    var scenes = [found.self].concat(found.rows.map(function (r) { return r.scene; }));
    var exp = expectedMap(scenes, found.matchers, found.naming) || {};
    return scenes.filter(function (sc) { return hasOwn(exp, String(sc.id)) && exp[String(sc.id)] !== (sc.title || ''); })
      .map(function (sc) { return { id: String(sc.id), title: sc.title || '', expected: exp[String(sc.id)] }; });
  }

  // One row. `row.cls.label` is empty for an unclassified scene and the span is then not
  // rendered at all, rather than rendered blank - an untagged variant is listed as
  // context, and a column of empty marks would read as something missing.
  // The cover, and the preview loop the scene cards play on hover.
  //
  // **A `<video poster>` rather than an image with a video over it.** Stash's own card
  // stacks the two and slides the video in, because a card is a fixed frame it can
  // position inside; one element that shows the cover until it is asked to play needs no
  // stacking context, no transition and no second URL fetched up front - `preload="none"`
  // is what keeps three previews on a page from being three downloads nobody asked for.
  //
  // **And not Stash's `SceneCard`, though `PluginApi.loadableComponents` offers it.** It
  // would bring the cover, the preview, the scrubber and the whole card look for free, and
  // it wants a `SlimSceneDataFragment` to do it - forty-odd fields across five nested
  // fragments, hand-copied into a query here and silently wrong the day Stash's card reads
  // one more. Two path fields against that is not a close call, and a row keeps the
  // dimension column a card has nowhere to put.
  function VariantThumb(React, scene) {
    var paths = scene.paths || {};
    if (!paths.screenshot && !paths.preview) return null;
    if (!paths.preview) {
      return React.createElement('img',
        { key: 'thumb', className: 'svr-thumb', src: paths.screenshot, alt: '', loading: 'lazy' });
    }
    return React.createElement('video', {
      key: 'thumb', className: 'svr-thumb', src: paths.preview, poster: paths.screenshot,
      muted: true, loop: true, playsInline: true, preload: 'none', disableRemotePlayback: true,
      // The promise is caught because a browser rejects `play()` when the pointer crosses
      // a row before the page has been interacted with, and an uncaught rejection in a
      // mouse handler is a console error on every hover.
      onMouseEnter: function (e) {
        var v = e.currentTarget, p = v.play();
        if (p && p.catch) p.catch(function () {});
      },
      // `load()`, not pause-and-rewind. A paused video keeps showing the frame it
      // stopped on, and rewinding it only moves that to frame zero of the *preview* - the
      // poster is painted while the element has no frame at all, and `load()` is what
      // returns it to that state. With `preload="none"` it fetches nothing on the way.
      onMouseLeave: function (e) { e.currentTarget.load(); },
    });
  }

  // Two lines: the title, then everything that describes the file. The value sits at the
  // head of the second line rather than after the title, which is what keeps a column of
  // them scannable - titles vary in length, so a value trailing one starts at a different
  // place on every row, and the eye has to hunt for it.
  // `fromId`, the scene the pane belongs to: a link to a partial carries it as `svrFrom`,
  // so Always Open the Full-Duration Variant can tell the partial was reached from its
  // variant even in a new tab, or after the full reload a same-tab plain link is.
  // `join`, on a row of a looser list - the Widen one, or a title match's (the user, 2026-11-30: "Yes, Add Join as Variant there too"): `{ off, go }` - why its Join as Variant... is off, or null, and its press.
  function VariantRow(React, row, coverDiffers, fromId, join) {
    var href = '/scenes/' + row.scene.id +
      (row.cls.role === 'pl' && fromId != null ? '?svrFrom=' + fromId : '');
    var facts = [];
    if (row.cls.label) {
      facts.push(React.createElement('span', {
        key: 'role', className: 'svr-role svr-role-' + row.cls.role,
        // The tag that decided it, for whoever wants to confirm the match.
        title: row.cls.tags ? 'Tagged ' + row.cls.tags : null,
      }, row.cls.label));
    }
    var meta = metaOf(row.scene);
    if (meta) facts.push(React.createElement('span', { key: 'meta', className: 'svr-meta' }, meta));
    // The delta at a glance, before the hover: a badge per kind, only where the count
    // is not zero. The numbers come from the same computation the hover box renders,
    // so the two cannot disagree. One wrapper for the group, because the facts line
    // wraps between its children - three loose badges could break onto two lines
    // mid-group, and they read as one annotation, so they move as one.
    if (row.delta) {
      var badges = [];
      [['extra', '🏷️+', 'extra tag'], ['missing', '🏷️−', 'missing tag'],
        ['attrs', '📋⚙', 'differing attribute']].forEach(function (b) {
        var n = row.delta[b[0]];
        if (!n) return;
        badges.push(React.createElement('span', {
          key: 'badge-' + b[0], className: 'svr-dbadge svr-dbadge-' + b[0],
          title: plural(n, b[2]),
        }, b[1] + n));
      });
      if (badges.length) {
        facts.push(React.createElement('span',
          { key: 'badges', className: 'svr-dbadges' }, badges));
      }
    }
    // The cover is not part of `row.delta`: every other count comes off fields the
    // one query already returned, and this one is two pictures compared by their
    // bytes, which lands after the list is drawn. Its own badge, in the same row.
    if (coverDiffers) {
      facts.push(React.createElement('span',
        { key: 'coverbadge', className: 'svr-dbadges' },
        React.createElement('span', { key: 'c', className: 'svr-dbadge svr-dbadge-cover',
          title: '# This variant\'s cover is not the same picture as this scene\'s' },
        '\ud83d\uddbc\u2260')));
    }
    var line = [React.createElement('a', {
      key: 'title', className: 'svr-variant-title', href: href,
      // A new tab by default, like every other link these plugins draw - the scene
      // being read is the one the pane belongs to, and following a variant out of it
      // is what loses the comparison. ᝯㄝₓ Core's own setting is what moves both of
      // these to the same tab.
      target: linkTarget(),
    }, nameOr(row.scene))];
    if (facts.length) {
      line.push(React.createElement('div', { key: 'facts', className: 'svr-facts' }, facts));
    }
    // Orange and dotted: its dialog lists the write and waits.
    if (join) {
      line.push(React.createElement('button', {
        key: 'join', type: 'button', className: 'btn btn-sm ' + PLUGIN_BTN_VARIANT + ' svr-join-btn', disabled: !!join.off,
        title: join.off || '# Make this scene a variant of the one you are on\n' +
          'A line of the variant custom field is ((+added)) so the two name the same work - this scene\'s onto that one, or that ' +
          'one\'s onto this where this has none.\n' +
          '- no stash-id and no tag is touched\n' +
          '- **' + SETUP_TASK_NAME.replace(/\.\.\.$/, '') + '** and **' + SYNC_TASK_NAME.replace(/\.\.\.$/, '') + '** are offered once joined\n' +
          '---\nEverything is listed first \u00b7 nothing is written until you approve.',
        onClick: join.go,
      }, JOIN_TASK_NAME));
    }
    var thumb = VariantThumb(React, row.scene);
    var kids = [React.createElement('div', { key: 'body', className: 'svr-variant-body' }, line)];
    if (thumb) {
      // The cover links too, and it is its own anchor rather than the whole row being one:
      // the title inside is already a link, and an anchor inside an anchor is invalid
      // markup that browsers resolve by closing the outer one early.
      // The rating banner and the organized mark, over the cover's top corners - the
      // same pair the hover card wears, from the same fields the query already fetches.
      var over = [thumb];
      var rate = tipRatingBadge(row.scene.rating100);
      if (rate) over.push(React.createElement('span',
        { key: 'rate', className: 'svr-rating' }, rate));
      if (row.scene.organized) over.push(React.createElement('span',
        { key: 'org', className: 'svr-organized', title: 'Organized' }, '\ud83d\udce6'));
      kids.unshift(React.createElement('a',
        { key: 'thumblink', className: 'svr-thumb-link', href: href,
          target: linkTarget() }, over));
    }
    // On the row rather than on any one thing in it, so anywhere in the row answers it -
    // and the value span keeps its own title, which is a narrower answer about that span.
    // A styled box shown by the row's own :hover rather than a native `title`, because a
    // `title` cannot make the section headers bold and highlighted or space the sections, and
    // that formatting is the whole point - three runs of names in one gray paragraph was
    // the readability complaint. `pointer-events:none` in its rule, for the reason every
    // box here has it: one that took the pointer would close and reopen under it.
    if (row.delta) {
      var sections = row.delta.sections;
      if (coverDiffers) {
        sections = sections.filter(function (sec) { return sec.head; })
          .concat([{ head: 'Cover:', body: 'a different picture from this scene\'s',
            kind: 'attrs' }]);
      }
      kids.push(React.createElement('div', { key: 'delta', className: 'svr-delta' },
        sections.map(function (sec, i) {
          var bits = [];
          if (sec.head) {
            bits.push(React.createElement('span',
              { key: 'h', className: 'svr-delta-hdr' }, sec.head));
            bits.push(' ');
          }
          bits.push(sec.kind
            ? React.createElement('span',
              { key: 'b', className: 'svr-delta-' + sec.kind }, sec.ignored
                ? [sec.ignored, React.createElement('span',
                  { key: 'i', className: 'svr-delta-ignored' }, ' (ignored)'),
                  sec.body ? ', ' + sec.body : '']
                : sec.body)
            : sec.body);
          return React.createElement('div', { key: 's' + i, className: 'svr-delta-sec' }, bits);
        })));
    }
    return React.createElement('div',
      { key: row.scene.id, className: 'svr-variant' }, kids);
  }

  // `found` is null until the query lands, which is the loading state; after that it is
  // `{ rows, why }` and `why` is a whole sentence, because every one of the empty answers
  // needs one. The effect is keyed on the scene id so that walking the queue re-runs it,
  // and its cleanup drops the answer to a scene the user has already left.
  // The dialog's way back into the mounted pane's hooks: plain DOM code cannot reach a
  // `useState`, so the pane leaves two callbacks here for as long as it is mounted -
  // one to re-read after a dialog that wrote closes, one to lock the Synchronize button
  // while any dialog is open.
  var _paneRefresh = null;
  // The pane and its badge are read again after any write to a scene, another plugin's or another tab's (audit ui-audit-2026-11-19.md, F2): once
  // a run's writes have gone quiet, not once per write.
  var _paneTold = null;
  if (typeof C.onWritten === 'function') C.onWritten(function (w) {
    if (!_paneRefresh || w.types.indexOf('Scene') === -1) return;
    if (_paneTold) clearTimeout(_paneTold);
    _paneTold = setTimeout(function () { _paneTold = null; if (_paneRefresh) _paneRefresh(); }, 400);
  });
  // The tab's own, beside the pane's: its caption and badge count another scene's title too, which no prop of this one's follows.
  var _tabRefresh = null;
  var _paneLock = null;

  function VariantsPane(React) {
    return function (props) {
      var scene = (props && props.scene) || {};
      var state = React.useState(null);
      var found = state[0], setFound = state[1];
      var bump = React.useState(0);
      var stamp = bump[0], setStamp = bump[1];
      // `{ <scene id>: <data url> }` for every cover read, the viewed scene's
      // included, or null while nobody has asked or nothing has answered. A variant's
      // badge is its entry differing from the viewed scene's; the drift-score counts
      // the same map the way the review task does.
      var cov = React.useState(null);
      var coverBy = cov[0], setCoverBy = cov[1];
      // Whether one of this plugin's dialogs is open: the Synchronize button is a
      // control that starts a run, so it is unavailable, with the reason on it, while
      // one runs. Read at mount so a pane mounted under an open dialog starts locked.
      var lk = React.useState(!!_active);
      var locked = lk[0], setLocked = lk[1];
      // Widened to the scenes sharing this one's performers (the Widen button), for this scene.
      var wd = React.useState(false);
      var widened = wd[0], setWidened = wd[1];

      // Re-registered every render so the callback always closes over the current
      // stamp; unregistered on unmount so a task run from the settings page pokes
      // nothing.
      React.useEffect(function () {
        _paneRefresh = function () { setStamp(stamp + 1); };
        _paneLock = function (on) { setLocked(!!on); };
        return function () { _paneRefresh = null; _paneLock = null; };
      });

      // Keyed on the scene's *evidence* as well as its id. A save that took a stash-id
      // off reaches the page in two steps: the response, which fires `_paneRefresh`
      // while Stash's cache still holds the old scene, and then the re-render with the
      // new one. A key of the id alone re-read on the first step with the old ids -
      // finding the same variants - and did nothing on the second, so the rows it
      // showed were the ones the save had just detached.
      React.useEffect(function () {
        var live = true;
        setFound(null);
        setCoverBy(null);
        variantsOnce(scene, stamp, widened ? 'widen' : 'title').then(function (result) { if (live) setFound(result); });
        return function () { live = false; };
      }, [scene.id, lookupKey(scene), scene.title, stamp, widened]);
      // Another scene, another question: the Widen asked of one is not asked of the next.
      React.useEffect(function () { setWidened(false); }, [scene.id]);
      // What the set still needs migrated or flagged, by the plan its dialog would list: its button shows while there is any.
      // Gray while the Edit form holds unsaved edits, as the duration buttons are, looked at each second while it shows.
      var need = setupJobs(found).length, loose = widened || !!(found && found.byTitle);
      var uns = React.useState(false), unsaved = uns[0], setUnsaved = uns[1];
      React.useEffect(function () {
        if (!need && !loose) return undefined;
        var look = function () { setUnsaved(!!C.formUnsaved()); };
        look();
        var t = setInterval(look, 1000);
        return function () { clearInterval(t); };
      }, [!need && !loose]);

      // **After the list, never before it.** Comparing covers means reading the
      // pictures, and a tab that waited for them would show nothing while it did -
      // for an answer that is a badge on a row the user can already see. The browser
      // is fetching these same images to draw the thumbnails, so the read is a cache
      // hit in the ordinary case.
      React.useEffect(function () {
        if (!found || !found.self || !found.rows.length) return undefined;
        var live = true;
        settingsReady().then(function (s) {
          if (!live || !s.c4CheckCoverMismatch) return null;
          return readCover(found.self).then(function (mine) {
            if (!live || !mine) return null;
            var out = {}, chain = Promise.resolve();
            out[String(found.self.id)] = coverPrint(mine);
            found.rows.forEach(function (row) {
              chain = chain.then(function () {
                return readCover(row.scene).then(function (theirs) {
                  if (theirs) out[String(row.scene.id)] = coverPrint(theirs);
                });
              });
            });
            return chain.then(function () { if (live) setCoverBy(out); });
          });
        }, function () { return null; });
        return function () { live = false; };
      }, [found, stamp]);

      if (!found) {
        return React.createElement('div', { className: 'svr-tabpane' },
          React.createElement('div', { className: 'svr-empty' }, 'Looking for variants…'));
      }
      var kids = [];
      // Above the summary rather than below it: it is about the settings the whole list
      // was classified with, not about the list.
      if (found.conflict) {
        kids.push(React.createElement('div',
          { key: 'conflict', className: 'svr-conflict' }, found.conflict));
      }
      kids.push(React.createElement('div', { key: 'why', className: 'svr-summary' },
        found.rows.length
          ? plural(found.rows.length, 'other variant') + ' of this scene. ' + found.why
          : found.why));
      // The set's drift-score, the number the review task's listing would sort this
      // set by: the same counts, the same exclusions and the same weights, so a set
      // synchronized from here reads as the listing would show it afterwards. Priced
      // by the weights the review dialog remembered, or its defaults. The cover count
      // lands with the pictures, after the rows, like the badge.
      // With Exclude Organized remembered, the listing scores the set without its
      // organized scenes, and a set left with one scene is not listed at all.
      var members = found.self && found.rows.length
        ? [found.self].concat(found.rows.map(function (r) { return r.scene; })) : [];
      if (found.excludeOrganized) {
        var before = members.length;
        members = members.filter(function (sc) { return !sc.organized; });
        if (before && members.length < 2) {
          kids.push(React.createElement('div', { key: 'drift', className: 'svr-drift' },
            'No drift-score: Exclude Organized is on in ' +
            REVIEW_TASK_NAME.replace(/\.\.\.$/, '') + ', and fewer than two scenes of this ' +
            'set are not organized, so the listing leaves it out.'));
        }
      }
      if (members.length > 1) {
        var delta = setDelta(members, found.skip || {}, coverBy,
          found.matchers ? expectedMap(members, found.matchers, found.naming) : null,
          found.naming && found.naming.baseField);
        var score = scoreOf(delta, found.weights);
        // The tooltip hangs on the whole phrase, not the digit: a one-character hover
        // target is hard to hit, and the words are part of the thing being explained.
        // Beside it, what disagrees by name (`driftParts`), a list's names on hover.
        var driftLine = function (d) {
          var parts = driftParts(d), out = parts.length ? [' · '] : [];
          parts.forEach(function (p, i) {
            if (i) out.push(', ');
            out.push(React.createElement('span', { key: 'p' + i, className: 'svr-drift-part' + (p.names ? ' svr-drift-tip' : ''),
              title: '# ' + C.tipEsc(p.label + ' (' + p.n + ')') + '\n' + (p.names ? namesTip(p.names) + '\n\n' : '') + DRIFT_COUNTS }, p.label + ' (' + p.n + ')'));
          });
          return out;
        };
        kids.push(React.createElement('div', { key: 'drift', className: 'svr-drift' },
          [React.createElement('span', {
            key: 'tip', className: 'svr-drift-tip',
            title: driftTip(delta, found.weights, score, found.remembered, found.coverCheck),
          }, ['Drift-score: ', React.createElement('span', {
            key: 's', className: 'svr-score ' + scoreClass(score, found.weights),
          }, String(score))])].concat(driftLine(delta))));
      }
      // The evidence lines back into the pages they name: one link per stash-box
      // entry, opening `https://<host>/scenes/<id>`. A pseudo line names nothing
      // upstream, so it gets none - and a scene with only one is a line with no links,
      // which is nothing at all.
      var boxes = (found.values || []).map(boxLink).filter(function (l) { return !!l; });
      if (boxes.length) {
        kids.push(React.createElement('div', { key: 'boxes', className: 'svr-boxlinks' },
          [plural(boxes.length, 'stash-box entry', 'stash-box entries') + ': ']
            .concat(boxes.map(function (l, i) {
              return React.createElement('a', {
                key: 'box' + i, href: l.url, target: linkTarget(), rel: 'noopener noreferrer',
                className: 'svr-boxlink',
                title: 'Open ' + l.url + (linkTarget() ? ' in a new tab' : ''),
              }, l.value);
            }))));
      }
      // What each stash-box says this scene runs, as information beside the rows' own durations.
      boxLengths(found.self || scene).forEach(function (text, i) {
        kids.push(React.createElement('div', { key: 'len' + i, className: 'svr-boxlengths',
          title: '# Recorded by ᝯㄝₓ Stash-Box Sync\'s **Record Official Entry** from the stash-box\'s entry for this scene\nOn a ' +
            'partial-duration scene, the entry of the scene it was cut from.\n---\nOnly information - nothing here compares or writes it.' }, text));
      });
      // The one control in the pane, and the reading half's only door into a write:
      // it opens the synchronize dialog, which re-reads and lists everything before
      // anything moves. Orange because pressing through leads to writes, dots because
      // the click itself only asks. The caption counts - "Synchronize Variant..." under
      // a summary that says "1 other variant" - while the tooltip and the dialog's title
      // stay generic: they describe what the task does, not this scene's set.
      // Not under a looser match: the synchronize task reads the set by its stash-ids and its
      // field, and a set the title or the performers only suggest is the user's to confirm.
      if (found.rows.length && !found.byTitle && !found.byPerformers) {
        kids.push(React.createElement('button', {
          key: 'sync', type: 'button',
          className: 'btn btn-sm ' + PLUGIN_BTN_VARIANT + ' svr-sync-btn',
          disabled: locked,
          title: locked
            ? '# A ' + PLUGIN_SHORT_NAME + ' dialog is already open\nFinish or close it ' +
              'before starting another.'
            : '# Push this scene\'s attribute values to its variants\n' +
              'Everything that differs is listed first with a checkbox per line:\n' +
              '- tags, performers and URLs are only ever ((+added))\n' +
              '- a group is joined at this scene\'s own position\n' +
              '- nothing is written until you approve',
          onClick: function () { startRun(SYNC_TASK, scene); },
        }, found.rows.length === 1 ? SYNC_TASK_NAME.replace('Variants', 'Variant') : SYNC_TASK_NAME));
      }
      // The set's catch-up, beside it: hidden once the field and the flag record the set (the user, 2026-11-24: it happens
      // "typically once for initializing the variant set properly and then should never be shown unless the set is undone").
      // A full-duration or partial-duration scene with no variant here has its own migration (the user, 2026-11-30).
      var lone = !found.rows.length;
      if (need) {
        kids.push(React.createElement('button', {
          key: 'setup', type: 'button',
          className: 'btn btn-sm ' + PLUGIN_BTN_VARIANT + ' svr-sync-btn',
          disabled: locked || unsaved,
          title: locked
            ? '# A ' + PLUGIN_SHORT_NAME + ' dialog is already open\nFinish or close it ' +
              'before starting another.'
            : unsaved ? C.UNSAVED_TIP
            : lone ? '# Bring this scene\'s field up to date\n' +
              'What **' + TASK_NAME.replace(/\.\.\.$/, '') + '** does for the whole library, for this scene alone - it has no variant here:\n' +
              '- a partial-duration scene\'s stash-ids ((+moved)) into the variant field and ((-off)) the scene\n' +
              '- a full-duration scene\'s ((+written)) to the field, and kept\n' +
              '- no flag tag: that marks a scene with another variant here\n' +
              '---\nShown only while some of it is left to do \u00b7 everything is listed first \u00b7 nothing is written until you approve.'
            : '# Bring this set\'s field and flag tag up to date\n' +
              'What **' + TASK_NAME.replace(/\.\.\.$/, '') + '** and **' + FLAG_TASK_NAME.replace(/\.\.\.$/, '') +
              '** do for the whole library, for this scene\'s set alone:\n' +
              '- a partial-duration scene\'s stash-ids ((+moved)) into the variant field and ((-off)) the scene\n' +
              '- a full-duration scene\'s ((+written)) to the field, and kept\n' +
              '- the flag tag ((+on)) every scene of the set\n' +
              '---\nShown only while some of it is left to do \u00b7 everything is listed first \u00b7 nothing is written until you approve.',
          onClick: function () { if (!C.formUnsaved()) startRun(SETUP_TASK, scene); },
        }, found.rows.length <= 1 ? SETUP_TASK_NAME.replace('Variants', 'Variant') : SETUP_TASK_NAME));
      }
      // The user's step before giving up: the scenes sharing this one's performers, asked only
      // when pressed. Stash's blue: it only reads.
      if (!found.failed && (widened || !found.rows.length)) {
        // Gray, with the reason, on a scene with no performer: there is none to widen to.
        var noPerf = !widened && !(scene.performers || []).length;
        kids.push(React.createElement('button', {
          key: 'widen', type: 'button', className: 'btn btn-sm btn-primary svr-widen-btn', disabled: noPerf,
          title: widened ? '# Back to the variants this scene\'s stash-ids, its field and its title name'
            : noPerf ? '# This scene has no performer\n**Widen** lists the scenes carrying all of this scene\'s performers, and it carries none. Add one in the Edit tab to use it.'
            : '# List every scene carrying all of this scene\'s performers\nThe loosest match there is, ' +
              'since a performer\'s other works share them too.\nEach one listed gets a **' + JOIN_TASK_NAME + '** button, ' +
              'for the one that is the same work.\n---\nOnly reads; nothing is written.',
          onClick: function () { if (!noPerf) setWidened(!widened); },
        }, widened ? 'Narrow' : 'Widen to Shared Performers'));
      }
      var mine = coverBy && found.self ? coverBy[String(found.self.id)] : null;
      // The Widen list's follow-up, a row at a time: off, with the reason, where the two are variants already.
      var keys = (found.byPerformers || found.byTitle) && found.field ? (found.values || []).concat((found.values || []).map(lineStashId)
        .filter(function (v) { return !!v; }).map(function (v) { return 'id:' + v; })) : null;
      found.rows.forEach(function (row) {
        var theirs = coverBy ? coverBy[String(row.scene.id)] : null;
        kids.push(VariantRow(React, row, !!(mine && theirs && theirs !== mine), scene.id, !keys ? null : {
          off: locked ? '# A ' + PLUGIN_SHORT_NAME + ' dialog is already open\nFinish or close it before starting another.'
            : unsaved ? C.UNSAVED_TIP
            : sharesKey(keys, flagKeys(row.scene, found.field)) ? '# Already a variant of this scene\nThe two share a stash-id or a "' +
              C.tipEsc(found.field) + '" line; **Narrow** lists it.' : null,
          go: function () { if (!C.formUnsaved()) startRun(JOIN_TASK, { id: scene.id, target: row.scene.id }); },
        }));
      });
      return React.createElement('div', { className: 'svr-tabpane' }, kids);
    };
  }

  // ── The full-duration button ──────────────────────────────────────────────
  //
  // A partial-duration scene's way to the whole work, drawn at the end of the tab strip
  // so it moves nothing when it lands. The strip and the pane both mount on the same
  // render and ask the same question, so they share one lookup; a few seconds of reuse is
  // that and no more - a later visit to the scene asks again.
  var LOOKUP_SHARE_MS = 5000;
  var _lookup = { key: null, at: 0, p: null };

  // What a lookup of this scene depends on: its evidence - the stash-ids and the field -
  // and, `withTags`, the tags its rows are classified by.
  function lookupKey(scene, withTags) {
    return variantValues(scene.stash_ids).join('\n') + '|' + (customField(scene, fieldName()) || '') +
      (withTags ? '|' + (scene.tags || []).map(function (t) { return t.id; }).join(',') : '');
  }

  // The tab's lookups are `loose` - `mode` 'title', or 'widen' for its Widen button - so its
  // title, which the title fallback reads, is part of the key.
  function variantsOnce(scene, stamp, mode) {
    mode = mode || 'title';
    var key = scene.id + '|' + lookupKey(scene, true) + '|' + (stamp || 0) + '|' + mode + '|' + (scene.title || '');
    if (_lookup.key !== key || Date.now() - _lookup.at > LOOKUP_SHARE_MS) {
      _lookup = { key: key, at: Date.now(), p: findVariants(scene, mode) };
    }
    return _lookup.p;
  }

  function editDistance(a, b) {
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1,
          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  function looseTitle(t) { return trim(String(t || '').toLowerCase().replace(/\s+/g, ' ')); }

  // Which full-duration variant a partial-duration scene opens, or null where the scene is
  // not a partial or the set has no full-duration member. Several are ranked: the title
  // closest to the set's base-title (the base-title field, read off this scene first, then
  // the full-duration members, then any), then the shortest title, the highest
  // resolution, the shortest running time, and the lowest scene id.
  function fullDurationOf(scene, found) {
    if (!found || !found.matchers || !found.naming) return null;
    var self = found.self || scene;
    if (classify(self, found.matchers).role !== 'pl') return null;
    var others = found.rows.map(function (r) { return r.scene; });
    var fulls = found.rows.filter(function (r) { return r.cls.role === 'fl'; })
      .map(function (r) { return r.scene; });
    if (!fulls.length) return null;
    var field = found.naming.baseField;
    var base = [self].concat(fulls, others).map(function (sc) {
      var v = sc.custom_fields && sc.custom_fields[field];
      return typeof v === 'string' ? trim(v) : '';
    }).filter(function (v) { return !!v; })[0] || '';
    var rank = function (sc) {
      var f = bestFile(sc) || {};
      return [base ? editDistance(looseTitle(sc.title), looseTitle(base)) : 0,
        (sc.title || '').length, -((f.width || 0) * (f.height || 0)), f.duration || 0,
        Number(sc.id) || 0];
    };
    var best = fulls.map(function (sc) { return { sc: sc, r: rank(sc) }; })
      .sort(function (a, b) {
        for (var i = 0; i < a.r.length; i++) if (a.r[i] !== b.r[i]) return a.r[i] - b.r[i];
        return 0;
      })[0].sc;
    return { scene: best, of: fulls.length, base: base };
  }

  // The scene a note's `fullscene @1:02` opens, for Core's `linkText` (the user, 2026-11-18: "a shortcut keyword to designate the
  // full-duration scene (1st one when more than 1) in an annotation" - "go ahead with Scene Variants' order for 'the first one'"): of a
  // partial, the full-duration variant its button opens (`fullDurationOf`, a set by stash-id or the field alone); a scene that is no
  // partial, itself; a partial with none, null. Each id once a page.
  var _fullOf = {};
  function apiFullSceneOf(id) {
    id = String(id);
    if (_fullOf[id]) return _fullOf[id];
    _fullOf[id] = gqlRequest('query SVRFullScene($id: ID!) { findScene(id: $id) { ' + SCENE_FIELDS + ' stash_ids { endpoint stash_id } custom_fields } }', { id: id })
      .then(function (d) {
        var scene = (d || {}).findScene;
        if (!scene) return null;
        return variantsOnce(scene, 0).then(function (found) {
          if (!found || found.byTitle || found.byPerformers || !found.matchers) return id;
          var p = fullDurationOf(scene, found);
          if (p) return String(p.scene.id);
          return classify(found.self || scene, found.matchers).role === 'pl' ? null : id;
        });
      }).then(null, function () { delete _fullOf[id]; return null; });
    return _fullOf[id];
  }

  var ALWAYS_FULL_LABEL = 'Always Open the Full-Duration Variant';
  var TOAST_MS = 10000;
  // The scene the strip showed last, so a partial reached *from* its own full-duration
  // variant in the app - the notice's link back, a same-tab router move - is not bounced
  // straight back to it. A Variants-tab row is a plain link, a new tab or a full reload
  // where this is lost, so it names its origin in the URL instead (`svrFrom`).
  var _lastSceneId = null;
  function cameFromUrl() {
    var m = /[?&]svrFrom=(\d+)/.exec(String((window.location || {}).search || ''));
    return m ? m[1] : null;
  }

  function sceneLabel(sc) { return quotedOr(sc) + ' [' + sc.id + ']'; }

  function FullDurationButton(React, Nav, api) {
    var router = (api.libraries || {}).ReactRouterDOM;
    var useHistory = router && router.useHistory;
    var useToast = api.hooks && api.hooks.useToast;
    return function (props) {
      var scene = (props && props.scene) || {};
      // Both hooks exist or not for the whole session, so the hook order is fixed.
      var history = useHistory ? useHistory() : null;
      var toast = useToast ? useToast() : null;
      var st = React.useState(null);
      var pick = st[0], setPick = st[1];
      // The scene this mounted strip last looked at, a box that never re-renders.
      var seen = React.useState({})[0];

      React.useEffect(function () {
        // The same scene again - its tags or evidence moved, a save after "Back to the
        // partial" - is never redirected: only arriving on a scene is.
        var live = true, arrived = seen.id !== String(scene.id);
        var cameFrom = cameFromUrl() || _lastSceneId;
        seen.id = _lastSceneId = String(scene.id);
        setPick(null);
        Promise.all([variantsOnce(scene, 0), settingsReady()]).then(function (both) {
          if (!live) return;
          // Only a set by stash-id or the field: a title or performers matched by the tab's loose
          // fallback is a guess the user checks there, never one to be sent to.
          var found = both[0], loose = found && (found.byTitle || found.byPerformers);
          var p = loose ? null : fullDurationOf(scene, found);
          setPick(p);
          // Not while a queue plays: the full-duration scene is not in it.
          // Reached from any full-duration variant of its set, not only the one ranked first: that
          // one too is where the user chose to come from.
          var fromFull = (both[0].rows || []).some(function (r) { return r.cls.role === 'fl' && String(r.scene.id) === cameFrom; });
          if (!p || !arrived || !both[1].f1AlwaysOpenFullDuration || !history ||
              String(p.scene.id) === cameFrom || fromFull ||
              (props.queueScenes && props.queueScenes.length)) return;
          var partial = both[0].self || scene;
          history.replace('/scenes/' + p.scene.id);
          logToConsole('scene ' + scene.id + ' is partial-duration; opened ' + p.scene.id + ' instead');
          if (!toast) return;
          toast.toast({ delay: TOAST_MS, content: React.createElement('span', null,
            'Opened the full-duration variant ' + sceneLabel(p.scene) +
              ' in place of the partial ' + sceneLabel(partial) + '. This is the ',
            React.createElement('b', { key: 'b' }, ALWAYS_FULL_LABEL),
            ' setting of ' + PLUGIN_SHORT_NAME + '. ',
            React.createElement('a', {
              key: 'stay', href: '/scenes/' + partial.id,
              title: 'Go back to the partial-duration scene. Coming from its ' +
                'full-duration variant, it is not replaced again.',
              // The toast opens its text in a dialog when clicked; the link is not that.
              onClick: function (e) {
                e.preventDefault();
                e.stopPropagation();
                history.replace('/scenes/' + partial.id);
              },
            }, 'Back to the partial')) });
        });
        return function () { live = false; };
      }, [scene.id, lookupKey(scene, true)]);

      if (!pick) return null;
      var href = '/scenes/' + pick.scene.id;
      return React.createElement(Nav.Item, { className: 'svr-full-item' },
        React.createElement('a', {
          className: 'btn btn-sm btn-primary svr-full-btn', role: 'button',
          href: href, target: linkTarget(),
          title: '# Open ' + C.tipEsc(sceneLabel(pick.scene)) + '\nThe full-duration variant of this partial-duration scene.' +
            (pick.of > 1
              ? '\n\nPicked from ' + pick.of + ' full-duration variants:\n' +
                (pick.base ? '- the title closest to the base-title "' + C.tipEsc(pick.base) + '", then\n' : '') +
                '- the shortest title\n- the highest resolution\n- the shortest running time\n- the lowest scene id'
              : '') +
            '\n---\n**' + ALWAYS_FULL_LABEL + '** in this plugin\'s settings opens it by itself.',
          // In the same tab, the router moves the page rather than reloading Stash.
          onClick: function (e) {
            if (!history || linkTarget() || e.button || e.ctrlKey || e.metaKey ||
                e.shiftKey || e.altKey) return;
            e.preventDefault();
            history.push(href);
          },
        }, '▶ Open Full-Duration'));
    };
  }

  // ── Making a scene full- or partial-duration ──────────────────────────────
  //
  // The user, 2026-10-18: a scene tagged partial (or both) that is the whole work, and the reverse. Two
  // buttons at the end of the tab strip, each two presses; the scene read again, one `sceneUpdate`, one
  // Undo History run ("Make Full-Duration...").
  // **Full**: the partial-duration tags off, the full-duration tag on where none is; each line of the variant
  // field put back as a stash-id where a configured stash-box has its host - `stash_ids` replaces the list in
  // Stash (`changesetTranslator.updateStashIDs`, `RelationshipUpdateModeSet`), so the ones the scene has are
  // sent too; a `pseudo:` line or a host no box has stays in the field only, said; the field kept, as a
  // full-duration scene keeps it; the title's partial postfix and index off.
  // **Partial**: the full-duration tags off, the partial-duration tag on where none is; the stash-ids moved
  // into the field, as the migration task moves them, and taken off; the title given the partial postfix alone where it
  // wears none (the user, 2026-12-01: "Why does [Make Partial-Duration] does not append ' - Promo{ n}' at the end of the title?",
  // "Yes go ahead") - the index is the set's to give, so it stays Rename Variants'.
  // `scene` is the scene read again; `boxes` the configured stash-boxes' endpoints. `{ input, back, said }`,
  // or `{ skip }`.
  // `to` 'sid': Add Missing Stash-ID - the put-back of Make Full-Duration alone, no tag and no title touched, for a full-duration
  // scene whose stash-id is only in the field (the user, 2026-12-01: "It should offer a fix by adding the missing stashID").
  function durationPlan(scene, to, m, s, boxes) {
    var idOnly = to === 'sid', full = to === 'fl' || idOnly, own = full ? m.fl : m.pl, other = full ? m.pl : m.fl, roots = full ? m.flRoots : m.plRoots;
    var label = full ? 'Full-duration Tag' : 'Partial-duration Tag';
    if (!idOnly && !roots.length) return { skip: 'no tag answers to the ' + label + ' setting' };
    var had = (scene.tags || []).map(function (t) { return String(t.id); });
    var tags = had.filter(function (id) { return !other[id]; });
    if (!idOnly && !tags.some(function (id) { return own[id]; })) tags.push(String(roots[0].id));
    var input = { id: String(scene.id) }, back = { id: String(scene.id) }, said = [];
    var sameTags = tags.length === had.length && tags.every(function (id) { return had.indexOf(id) !== -1; });
    if (!idOnly && !sameTags) { input.tag_ids = tags; back.tag_ids = had; said.push(full ? 'tagged full-duration' : 'tagged partial-duration'); }
    var ids = (scene.stash_ids || []).map(stashIdIn);
    var field = fieldName(s), lines = String(customField(scene, field) || '').split('\n').map(trim).filter(Boolean);
    if (full) {
      var add = [], left = [], taken = [];
      lines.forEach(function (v) {
        var id = lineStashId(v), host = v.slice(0, Math.max(0, v.lastIndexOf(':')));
        if (!id) { left.push(v); return; }
        var box = (boxes || []).filter(function (b) { return hostOf(b) === host; })[0];
        if (!box) { left.push(v); return; }
        // Stash keeps one stash-id a stash-box on a scene (a UNIQUE constraint on the scene and the endpoint): a line of a
        // stash-box the scene holds another id of stays in the field, said, never sent to be refused.
        var at = ids.concat(add).filter(function (e) { return hostOf(e.endpoint) === host; })[0];
        if (!at) add.push({ endpoint: box, stash_id: id });
        else if (at.stash_id !== id) taken.push(v);
      });
      if (add.length) { input.stash_ids = ids.concat(add); back.stash_ids = ids; said.push(plural(add.length, 'stash-id') + ' put back from the field'); }
      var held = taken.length ? taken.join(', ') + ' left in the field only: the scene holds another stash-id of ' + (taken.length > 1 ? 'those stash-boxes' : 'that stash-box') : '';
      if (held) said.push(held);
      if (left.length) said.push(left.join(', ') + ' left in the field only: no configured stash-box has ' + (left.length > 1 ? 'those' : 'that') + ' host');
      // Nothing put back, and why: the offer is drawn without the stash-boxes' list.
      // A `pseudo:` line is no stash-id: never the reason.
      var lost = left.filter(lineStashId);
      if (idOnly && !add.length) return { skip: lost.length ? lost.join(', ') + ' left in the field only: no configured stash-box has ' + (lost.length > 1 ? 'those hosts' : 'that host') : held || 'nothing to change' };
      // The postfix and its index as Rename Variants writes and reads them.
      var title = String(scene.title || ''), cut = stripPostfix(title, s.e1PartialPostfix || '', indexAlphabet(trim(s.e2FirstIndex || '')));
      if (!idOnly && cut !== title && trim(cut)) { input.title = cut; back.title = title; said.push('titled "' + cut + '"'); }
    } else {
      var values = variantValues(ids), merged = lines.slice();
      values.forEach(function (v) { if (merged.indexOf(v) === -1) merged.push(v); });
      var value = merged.join('\n'), was = customField(scene, field);
      // Only lines added, which a locked field allows (the user, 2026-11-03).
      if (values.some(function (v) { return lines.indexOf(v) === -1; })) {
        input.custom_fields = { partial: {} };
        input.custom_fields.partial[field] = value;
        if (was == null) back.custom_fields = { remove: [field] };
        else { back.custom_fields = { partial: {} }; back.custom_fields.partial[field] = String(was); }
      }
      if (ids.length) { input.stash_ids = []; back.stash_ids = ids; said.push(plural(ids.length, 'stash-id') + ' moved into "' + field + '"'); }
      // A scene with no title shows its file's name: none is made up for it. An empty postfix setting means none.
      var was0 = String(scene.title || ''), post = s.e1PartialPostfix || '';
      if (trim(was0) && trim(post) && stripPostfix(was0, post, indexAlphabet(trim(s.e2FirstIndex || ''))) === was0) {
        input.title = bareTitle(was0.replace(/\s+$/, ''), post); back.title = was0; said.push('titled "' + input.title + '"');
      }
    }
    if (Object.keys(input).length === 1) return { skip: 'nothing to change' };
    return { input: input, back: back, said: said };
  }

  var DURATION_READ = 'query SVRDuration($id: ID!) { findScene(id: $id) { id title files { basename } tags { id } custom_fields ' +
    'stash_ids { endpoint stash_id updated_at } } configuration { general { stashBoxes { endpoint } } } }';
  var DURATION_WORDS = { fl: { button: 'Make Full-Duration', label: 'Made full-duration' },
    pl: { button: 'Make Partial-Duration', label: 'Made partial-duration' }, sid: { button: 'Add Missing Stash-ID', label: 'Added the missing stash-id' } };
  // The write: the scene and the stash-boxes read again, the plan made from them, one `sceneUpdate`
  // under the lease, one Undo History run (`stashIds`: both sides are the list read). What it says, or why not.
  function makeDuration(id, to) {
    var lease = C.lease(PLUGIN_ID, DURATION_WORDS[to].label, LEASE_TTL_MS);
    return Promise.all([writeSettings(), tagTree(), gqlRequest(DURATION_READ, { id: String(id) })]).then(function (all) {
      var scene = (all[2] || {}).findScene;
      if (!scene) return { done: false, text: 'Scene [' + id + '] is gone.' };
      var boxes = ((((all[2] || {}).configuration || {}).general || {}).stashBoxes || []).map(function (b) { return b.endpoint; });
      var plan = durationPlan(scene, to, matchers(all[1], all[0]), all[0], boxes);
      if (plan.skip) return { done: false, text: sceneLabel(scene) + ' left alone: ' + plan.skip.replace(/\.$/, '') + '.' };
      return gqlRequest(SCENE_UPDATE, { input: plan.input }).then(function () {
        var pass = journalPass(DURATION_WORDS[to].label);
        pass.add('scenes', String(scene.id), scene.title || '', plan.input, plan.back, { stashIds: true });
        // What the pass says when it could not record the change, in place of a promise of an undo (review 2026-11-02).
        return pass.finish().then(function (line) {
          var undo = line && /^Not recorded/.test(line) ? ' ' + line : ' Undo History\'s \u21b6 takes it back.';
          return { done: true, text: sceneLabel(scene) + ': ' + plan.said.join('; ') + '.' + undo };
        });
      });
    }).then(function (r) { lease.release(); return r; }, function (e) { lease.release(); throw e; });
  }

  // Which button the scene's duration asks for, against each duration a stash-box gives it (`boxSeconds`): the main file under
  // `DURATION_DRIFT` percent off one is the whole work - Make Full-Duration where a partial-duration tag says otherwise - and none
  // near any, one of them shorter, is a cut - Make Partial-Duration where a full-duration tag says otherwise. No duration on either side, no button (the
  // user, 2026-11-13: "make Full/Partial-Duration should not show up unless there is a match or a mismatch of the duration") -
  // but both on a scene tagged both, the mistake they mend (the user, 2026-11-13: "show both there").
  // `role` is `classify`'s. `{ offer: ['fl' or 'pl'], why }`, `why` the durations compared.
  // In percent of the shorter of the two, as ᝯㄝₓ Stash-Box Sync matches a duration (the user, 2026-12-01, of the 5 s it was: "Move it
  // to 10% drift too").
  var DURATION_DRIFT = 10;
  // With ᝯㄝₓ Stash-Box Sync installed, its Durations Match Under setting (the user, 2026-12-01, asked whether the buttons follow
  // it: "Yes. Go ahead."); without it, or where it cannot say, 10.
  function followDrift() {
    var a = coop().api && coop().api[SBS_ID];
    if (!a || typeof a.durationLimits !== 'function') return Promise.resolve();
    return Promise.resolve(a.durationLimits()).then(function (L) { if (L && L.ok > 0) DURATION_DRIFT = L.ok; }, function () {});
  }
  function durationDrift(a, b) { return Math.abs(a - b) / Math.min(a, b) * 100; }
  function entryRuns(b) { return b.median ? 'median of ' + b.box + '\'s fingerprints for it' : b.box + '\'s entry for it runs'; }
  // A duration kept in ᝯㄝₓ Stash-Box Sync (Keep Duration) is the user's word that the scene's tag is right: neither button then (the
  // user, 2026-12-01: "A kept duration on a promo should turn off the [Make Full Duration] and vice versa"; "Go ahead, hidden"). A
  // scene tagged both keeps its two. Without that plugin, or where it cannot say, nothing is kept.
  function durationKept(scene) {
    var a = coop().api && coop().api[SBS_ID];
    try { return !!(a && typeof a.keptDuration === 'function' && a.keptDuration(scene)); } catch (e) { return false; }
  }
  function durationOffer(role, scene) {
    if ((role === 'pl' || role === 'fl') && durationKept(scene)) return { offer: [], why: '' };
    var lens = boxSeconds(scene), runs = ((scene && scene.files) || []).map(function (f) { return Number(f && f.duration) || 0; })
      .filter(function (d) { return d > 0; });
    if (role === 'none') return { offer: [], why: '' };
    if (!lens.length || !runs.length) {
      return role === 'bad' ? { offer: ['fl', 'pl'], why: 'It carries both duration tags, and has no duration to compare with a stash-box entry\'s.' } : { offer: [], why: '' };
    }
    // The main file alone decides (the user, 2026-12-01: "Should not lookup anything but main file. If multiple files, then it can
    // warn than another file seem to match partial or full duration, but that's it"); `warn` is that warning.
    var main = runs[0], near = function (d) { return lens.filter(function (b) { return durationDrift(d, b.seconds) < DURATION_DRIFT; })[0]; };
    var hit = near(main), odd = runs.slice(1).filter(function (d) { return hit ? !near(d) && lens.some(function (b) { return d < b.seconds; }) : !!near(d); })[0];
    var warn = odd == null ? '' : ' Another file of it runs ' + hhmmss(odd) + ', as a ' + (hit ? 'partial' : 'full') + '-duration scene would: the main file alone is judged.';
    if (hit) return { offer: role === 'fl' ? [] : ['fl'], why: 'This scene runs ' + hhmmss(main) + ', under ' + DURATION_DRIFT + '% off the ' + hhmmss(hit.seconds) + ' ' + entryRuns(hit) + '.' + warn };
    var why = 'This scene runs ' + hhmmss(main) + '; ' +
      lens.map(function (b) { return b.median ? 'the median of ' + b.box + '\'s fingerprints for it is ' + hhmmss(b.seconds) : b.box + '\'s entry for it runs ' + hhmmss(b.seconds); }).join(', ') + '.' + warn;
    // A cut is shorter than its work: a scene longer than every entry - an intro, an outro, a longer master - is offered no Make
    // Partial-Duration, and one tagged both Make Full-Duration (the user, 2026-11-13: "I still see a [Make Partial-Duration...] on
    // a Full duration scene (duration is longer by ~1 min than official on stashbox). Should not be shown.").
    var cut = lens.some(function (b) { return main < b.seconds; });
    if (!cut) return { offer: role === 'bad' ? ['fl'] : [], why: why };
    return { offer: role === 'pl' ? [] : ['pl'], why: why };
  }

  // The field's lines a full-duration scene's own stash-ids lack - what Add Missing Stash-ID is offered for; a `pseudo:` line is none.
  // Matched as `durationPlan` matches them: a line of a stash-box the scene holds an id of is none, the same id or another
  // (Stash keeps one a stash-box). `field` is the variant field's name; '' while the settings are not read: none.
  // shortcut: drawn without the stash-boxes' list, so a line of a host no stash-box has is offered and the press says why not;
  // read the list for the offer if such lines turn up.
  function missingSids(role, scene, field) {
    if (role !== 'fl' || !field) return [];
    var ids = (scene && scene.stash_ids) || [];
    return String(customField(scene, field) || '').split('\n').map(trim).filter(function (v) {
      var id = lineStashId(v), host = v.slice(0, Math.max(0, v.lastIndexOf(':')));
      return !!id && !ids.some(function (e) { return hostOf(e.endpoint) === host; });
    });
  }

  // The two buttons, last in the tab strip after Open Full-Duration, by `durationOffer`: Make Full-Duration on a scene whose
  // duration matches its stash-box entry's, Make Partial-Duration on one whose duration does not. An other write, asked as Core's
  // Ask Twice: Other Writes says (`C.asks('write')`) - its own arming, in React's state, where a caption React draws cannot be held; then the
  // page's own queries are asked again, so the scene shows what was written.
  var DURATION_CONFIRM_MS = 4000;   // as Core's `pressTwice` waits
  function DurationButtons(React, Nav, api) {
    var useToast = api.hooks && api.hooks.useToast;
    return function (props) {
      var scene = (props && props.scene) || {};
      var toast = useToast ? useToast() : null;
      var st = React.useState(null), role = st[0], setRole = st[1];
      var fl = React.useState(''), field = fl[0], setField = fl[1];
      var arm = React.useState(null), armed = arm[0], setArmed = arm[1];
      var busy = React.useState(false), working = busy[0], setWorking = busy[1];
      // Gray while the scene's Edit form holds unsaved edits (Core's `formUnsaved`): a Save after this write would put them back over
      // it (the user, 2026-11-11: "same thing should happen to buttons which save immediately like [Make Partial/Full Duration...]").
      // Looked at each second: React leaves the strip as it is while the value stays.
      var uns = React.useState(false), unsaved = uns[0], setUnsaved = uns[1];
      React.useEffect(function () {
        var look = function () { setUnsaved(!!C.formUnsaved()); };
        look();
        var t = setInterval(look, 1000);
        return function () { clearInterval(t); };
      }, []);
      React.useEffect(function () {
        var live = true;
        Promise.all([settingsReady(), tagTree(), followDrift()]).then(function (both) {
          if (live) { setRole(classify(scene, matchers(both[1], both[0])).role); setField(fieldName(both[0])); }
        }, function () {});
        return function () { live = false; };
      }, [scene.id, (scene.tags || []).map(function (t) { return t.id; }).join(',')]);
      var told = durationOffer(role || 'none', scene), lost = missingSids(role || 'none', scene, field), offer = told.offer.concat(lost.length ? ['sid'] : []);
      if (!offer.length) return null;
      function press(to) {
        if (working || C.formUnsaved()) return;
        if (armed !== to && C.asks('write')) {
          setArmed(to);
          setTimeout(function () { setArmed(function (a) { return a === to ? null : a; }); }, DURATION_CONFIRM_MS);
          return;
        }
        setArmed(null);
        setWorking(true);
        makeDuration(scene.id, to).then(function (r) {
          setWorking(false);
          if (toast) toast.toast({ content: r.text });
          logToConsole(r.text);
          if (r.done) refetchPage();
        }, function (e) {
          setWorking(false);
          if (toast) toast.toast({ content: DURATION_WORDS[to].button.replace('...', '') + ' failed: ' + (e && e.message ? e.message : String(e)) });
        });
      }
      return offer.map(function (to) {
        var full = to === 'fl';
        return React.createElement(Nav.Item, { key: 'svr-dur-' + to, className: 'svr-dur-item' },
          React.createElement('button', {
            type: 'button', className: 'btn btn-sm ' + PLUGIN_BTN_VARIANT + ' svr-dur-btn', disabled: working || unsaved,
            title: unsaved ? C.UNSAVED_TIP : (to === 'sid'
              ? '# Put this scene\'s stash-id back\nIt wears the full-duration tag, yet the variant field holds ' + plural(lost.length, 'stash-id') + ' the scene itself lacks.\n' +
                '- ((+back)) each of them on the scene, where a stash-box of yours has its host\n' +
                'Its tags, its title and the variant field stay.'
              : full
              ? '# Make this scene the whole work\n' + told.why + '\n' +
                '- ((-off)) the partial-duration tag\n- ((+on)) the full-duration tag\n' +
                '- ((+back)) each stash-id the variant field holds, where a stash-box of yours has its host\n' +
                '- ((-off)) the title\'s partial postfix and index\n' +
                'The variant field stays, as on every full-duration scene.'
              : '# Make this scene a cut of the work\n' + told.why + '\n' +
                '- ((-off)) the full-duration tag\n- ((+on)) the partial-duration tag\n' +
                '- its stash-ids ((+moved)) into the variant field and ((-off)) the scene, as **Migrate Variant Stash-IDs** does\n' +
                '- ((+on)) the title\'s partial postfix, where it wears none\n' +
                '**Rename Variants** gives it its index where its set has several cuts.') +
              '\n---\n' + (C.asks('write') ? 'Asks for a second press \u00b7 the' : 'The') + ' scene is read again first \u00b7 one write, recorded in Undo History.',
            onClick: function () { press(to); },
          }, working ? 'Working…' : armed === to ? 'Press again to confirm' : DURATION_WORDS[to].button + C.pressDots('write')));
      });
    };
  }

  // ── The variant count on a scene card ─────────────────────────────────────
  //
  // Beside the tag, performer and group counters on every scene card: ⸎ and the number of
  // other variants, where there is at least one. The same evidence the Variants tab
  // matches on - a shared stash-id, or a shared line of the variant stash-id field - but
  // asked for a whole page of cards at once: the cards mounting together join one batch,
  // and a batch is three queries whatever its size, where a lookup per card would be two
  // queries a card. An answer is kept a short while, so paging back and forth asks again
  // only once it is stale.
  var CARD_FIELDS = 'id title files { basename } stash_ids { endpoint stash_id } custom_fields';
  var CARD_SCENES_QUERY = 'query SVRCardScenes($ids: [ID!]) { findScenes(ids: $ids, ' +
    'filter: { per_page: -1 }) { scenes { ' + CARD_FIELDS + ' } } }';
  var CARD_BY_IDS_QUERY = 'query SVRCardVariants($ids: [String!]) { findScenes(' +
    'scene_filter: { stash_ids_endpoint: { stash_ids: $ids, modifier: EQUALS } }, ' +
    'filter: { per_page: -1 }) { scenes { ' + CARD_FIELDS + ' } } }';
  var CARD_BY_FIELD_QUERY = 'query SVRCardFieldMatch($field: String!, $values: [Any!]) { findScenes(' +
    'scene_filter: { custom_fields: [{ field: $field, value: $values, modifier: MATCHES_REGEX }] }, ' +
    'filter: { per_page: -1 }) { scenes { ' + CARD_FIELDS + ' } } }';
  var COUNT_SHARE_MS = 30000;
  var COUNT_BATCH_MS = 50;
  var COUNT_TIP_NAMES = 10;
  var _vcount = {};
  var _vbatch = null;

  function uniq(list) { return list.filter(function (v, i) { return list.indexOf(v) === i; }); }

  // One scene's evidence: its raw stash-ids, and those its field lines hold, and every line
  // it can be matched on - its stash-ids as the field stores them, and whatever the field holds.
  function cardEvidence(sc, field) {
    return {
      id: String(sc.id), title: sc.title || '', name: nameOr(sc),   // `name`: an untitled one by its file, for the count's tooltip
      raw: uniq((sc.stash_ids || []).map(function (e) { return e && e.stash_id; })
        .concat(splitTerms(customField(sc, field), '\n').map(lineStashId))
        .filter(function (v) { return !!v; })),
      values: uniq(variantValues(sc.stash_ids).concat(splitTerms(customField(sc, field), '\n'))),
      lines: splitTerms(customField(sc, field), '\n'),
    };
  }

  // What the tab's two queries would find, for every card in `ids` at once: another scene
  // is a variant of a card when it carries one of the card's stash-ids, or its field holds
  // one of the card's lines. `{ id: { count, titles } }`; a failure is an empty map.
  function countVariants(ids) {
    return settingsReady().then(function (s) {
      var field = fieldName(s);
      return readIds(CARD_SCENES_QUERY, ids).then(function (data) {
        var cards = ((((data || {}).findScenes) || {}).scenes || []).map(function (sc) {
          return cardEvidence(sc, field);
        });
        var raw = uniq([].concat.apply([], cards.map(function (c) { return c.raw; })));
        var values = uniq([].concat.apply([], cards.map(function (c) { return c.values; })));
        return Promise.all([
          raw.length ? gqlRequest(CARD_BY_IDS_QUERY, { ids: raw }) : null,
          values.length ? gqlRequest(CARD_BY_FIELD_QUERY, { field: field, values: [fieldRegex(values)] })
            .then(null, function (err) {
              console.warn('[svr] the "' + field + '" custom-field lookup failed for the scene ' +
                'cards, so only stash-id matches are counted: ' + err.message);
              return null;
            }) : null,
        ]).then(function (answers) {
          var pool = [], seen = {};
          answers.forEach(function (d) {
            ((((d || {}).findScenes) || {}).scenes || []).forEach(function (sc) {
              if (hasOwn(seen, String(sc.id))) return;
              seen[String(sc.id)] = true;
              pool.push(cardEvidence(sc, field));
            });
          });
          var out = {};
          cards.forEach(function (c) {
            var others = pool.filter(function (o) {
              return o.id !== c.id && (o.raw.some(function (v) { return c.raw.indexOf(v) !== -1; }) ||
                o.lines.some(function (v) { return c.values.indexOf(v) !== -1; }));
            });
            out[c.id] = { count: others.length, titles: others.map(function (o) { return o.name; }) };
          });
          return out;
        });
      });
    }).then(null, function (err) {
      console.warn('[svr] the variant counts on the scene cards could not be read: ' + err.message);
      return {};
    });
  }

  // One card's answer, from the batch it joined.
  function variantCount(id) {
    var hit = _vcount[id];
    if (hit && Date.now() - hit.at < COUNT_SHARE_MS) return hit.p;
    if (!_vbatch) {
      // Answers past their time go as each batch starts, so the map holds the cards of the last half minute, not every
      // scene seen since the page loaded (review 2026-11-02 S7).
      Object.keys(_vcount).forEach(function (k) { if (Date.now() - _vcount[k].at >= COUNT_SHARE_MS) delete _vcount[k]; });
      var batch = _vbatch = { ids: [] };
      batch.p = new Promise(function (done) { setTimeout(done, COUNT_BATCH_MS); })
        .then(function () { _vbatch = null; return countVariants(batch.ids); });
    }
    _vbatch.ids.push(id);
    var p = _vbatch.p.then(function (map) { return map[id] || null; });
    _vcount[id] = { at: Date.now(), p: p };
    return p;
  }

  function countTip(found) {
    var names = found.titles.map(function (t) { return t || C.entityText('Scene', '', ''); }).sort();
    var more = names.length - COUNT_TIP_NAMES;
    return plural(found.count, 'other variant') + ' of this scene:\n' +
      names.slice(0, COUNT_TIP_NAMES).join('\n') + (more > 0 ? '\n...and ' + more + ' more' : '') +
      '\n\nOpen the scene\'s Variants tab to compare them.';
  }

  // Full or Cut for a card: the scene's own tags against the two duration tags and every tag under them, as the Variants tab
  // classifies a row; null for neither, and for both. The matchers are built once for a tag list and a pair of names, not per card.
  var _cardM = null;
  function cardRole(scene, s) {
    return tagTree().then(function (tags) {
      if (!_cardM || _cardM.tags !== tags || _cardM.fl !== s.a1FullLengthTag || _cardM.pl !== s.a2PartialLengthTag) {
        _cardM = { tags: tags, fl: s.a1FullLengthTag, pl: s.a2PartialLengthTag, m: matchers(tags, s) };
      }
      var c = classify(scene, _cardM.m);
      return c.role === 'fl' || c.role === 'pl' ? c : null;
    }).then(null, function () { return null; });
  }
  function roleTip(c) {
    return (c.role === 'fl' ? '# Full duration' : '# Cut: partial duration') + '\nThis scene carries the tag "' + c.tags + '": ' + PLUGIN_NAME +
      ' reads it as ' + (c.role === 'fl' ? 'the whole scene.' : 'a part of a longer scene.');
  }

  // The counter, drawn like Stash's own: a minimal button in a wrapper div, the mark
  // where their icon is. `own` draws the rule and the group too, for a card Stash drew
  // none on - one with no tags, performers, groups or anything else to count.
  function VariantCount(React, Bootstrap) {
    return function (props) {
      var st = React.useState(null);
      var found = st[0], setFound = st[1];
      var rs = React.useState(null), role = rs[0], setRole = rs[1];
      var tagged = ((props.scene || {}).tags || []).map(function (t) { return t.id; }).join();
      React.useEffect(function () {
        var live = true;
        // Display Variant Count on Scene Cards off: nothing drawn, and nothing asked. The marks have their own switch.
        settingsReady().then(function (s) {
          if (s && s.c0bShowCardDuration && tagged) cardRole(props.scene, s).then(function (r) { if (live) setRole(r); });
          else if (live) setRole(null);
          return s && s.c0ShowCardCount ? variantCount(props.id) : null;
        }).then(function (f) { if (live) setFound(f); });
        return function () { live = false; };
      }, [props.id, tagged]);
      var has = found && found.count;
      if (!has && !role) return null;
      var roleEl = role ? React.createElement('div', { key: 'svr-vrole', className: 'svr-vrole', title: roleTip(role) },
        React.createElement(Bootstrap.Button, { className: 'minimal' },
          React.createElement('span', { className: 'svr-vrole-mark' }, role.role === 'fl' ? 'Full' : 'Cut'))) : null;
      var countEl = has ? React.createElement('div', { key: 'svr-vcount', className: 'svr-vcount', title: countTip(found) },
        React.createElement(Bootstrap.Button, { className: 'minimal' },
          React.createElement('span', { className: 'svr-vcount-mark' }, '⸎'),
          React.createElement('span', null, String(found.count)))) : null;
      var counter = roleEl && countEl ? React.createElement('div', { key: 'svr-vcount', className: 'svr-vpair' }, roleEl, countEl) : roleEl || countEl;
      if (!props.own) return counter;
      return React.createElement(React.Fragment, null, React.createElement('hr', { key: 'svr-vcount-hr' }),
        React.createElement(Bootstrap.ButtonGroup, { key: 'svr-vcount-group', className: 'card-popovers' }, counter));
    };
  }

  // The card's `card-popovers` group, found in what Stash rendered and rebuilt with
  // `extra` as its last child; null where the card has no such group.
  function intoPopovers(React, el, extra) {
    if (!React.isValidElement(el)) return null;
    var kids = el.props && el.props.children;
    if (/(^|\s)card-popovers(\s|$)/.test(String((el.props && el.props.className) || ''))) {
      return React.cloneElement(el, null, React.Children.toArray(kids).concat([extra]));
    }
    if (kids == null) return null;
    var arr = React.Children.toArray(kids);
    for (var i = 0; i < arr.length; i++) {
      var placed = intoPopovers(React, arr[i], extra);
      if (placed) { arr[i] = placed; return React.cloneElement(el, null, arr); }
    }
    return null;
  }

  function installCardCount(api, React, Bootstrap) {
    if (!Bootstrap.Button || !Bootstrap.ButtonGroup || !React.cloneElement) {
      GATE.once('card', 'react-bootstrap has no Button or ButtonGroup here - no variant ' +
        'count on the scene cards.');
      return;
    }
    var Count = VariantCount(React, Bootstrap);
    // ᝯㄝₓ Core's counters (ⓕ, 🖬) patch the card first and go after ⸎: in the card's group, or
    // in the row Core drew itself where the card has none - there ⸎ gets a row of its own above.
    function beforeCore(el, id, scene) {
      if (!React.isValidElement(el) || !el.props || el.props.children == null) return null;
      var arr = React.Children.toArray(el.props.children);
      for (var i = 0; i < arr.length; i++) {
        if (React.isValidElement(arr[i]) && /gttx-card-counts$/.test(String(arr[i].key))) {
          var inGroup = /(^|\s)card-popovers(\s|$)/.test(String(el.props.className || ''));
          arr.splice(i, 0, React.createElement(Count, { key: 'svr-vcount', id: id, scene: scene, own: !inGroup }));
          return React.cloneElement(el, null, arr);
        }
        var placed = beforeCore(arr[i], id, scene);
        if (placed) { arr[i] = placed; return React.cloneElement(el, null, arr); }
      }
      return null;
    }
    api.patch.after('SceneCard.Popovers', function (props) {
      var result = arguments[arguments.length - 1];
      try {
        // A compact card draws no counters of its own, so it gets none of ours either.
        if (!props || !props.scene || props.compact) return result;
        var id = String(props.scene.id);
        var placed = beforeCore(result, id, props.scene) || intoPopovers(React, result, React.createElement(Count, { key: 'svr-vcount', id: id, scene: props.scene }));
        return placed || React.createElement(React.Fragment, null, result,
          React.createElement(Count, { key: 'svr-vcount', id: id, scene: props.scene, own: true }));
      } catch (e) {
        console.warn('[svr] the variant count could not be put on a scene card: ' + e.message);
        return result;
      }
    });
  }

  var _patched = false;

  function installTabs() {
    if (_patched) return true;
    var api = pluginApi();
    if (!api) {
      GATE.once('patch', 'PluginApi component patching is unavailable - no Variants tab. ' +
        'This plugin needs Stash 0.31.0 or newer.');
      return false;
    }
    var React = api.React;
    var Bootstrap = (api.libraries || {}).Bootstrap;
    var Nav = Bootstrap && Bootstrap.Nav, Tab = Bootstrap && Bootstrap.Tab;
    if (!React || !Nav || !Tab) {
      GATE.once('patch', 'PluginApi is present but React or react-bootstrap is not - ' +
        'no Variants tab.');
      return false;
    }
    var Pane = VariantsPane(React);
    var FullBtn = FullDurationButton(React, Nav, api);
    var DurBtns = DurationButtons(React, Nav, api);
    var VTab = VariantsTab(React, Nav);
    api.patch.after('ScenePage.Tabs', function (props) {
      return safeAppend(React, arguments,
        function () { return React.createElement(VTab, { key: TAB_KEY, scene: props.scene }); }, BEFORE_TAB_KEY);
    });
    // Last in the strip, so nothing moves when it lands.
    api.patch.after('ScenePage.Tabs', function (props) {
      return safeAppend(React, arguments, function () {
        return React.createElement(FullBtn, { key: 'svr-full', scene: props.scene,
          queueScenes: props.queueScenes });
      });
    });
    api.patch.after('ScenePage.Tabs', function (props) {
      return safeAppend(React, arguments, function () {
        return React.createElement(DurBtns, { key: 'svr-dur', scene: props.scene });
      });
    });
    api.patch.after('ScenePage.TabContent', function (props) {
      return safeAppend(React, arguments, function () {
        return React.createElement(Tab.Pane, { key: TAB_KEY, eventKey: TAB_KEY },
          React.createElement(Pane, { scene: props.scene }));
      });
    });
    var FullIdRow = FullIdRowOf(React, api);
    api.patch.after('SceneFileInfoPanel', function (props) {
      return fileInfoAppend(React, arguments, function () { return React.createElement(FullIdRow, { key: 'svr-full-id', scene: props.scene }); });
    });
    installCardCount(api, React, Bootstrap);
    _patched = true;
    GATE.once('patch', 'the Variants tab is registered on the scene page');
    // The pane's own CSS has to be on the page before React first renders it, and there
    // is no tick watching the scene page any more to put it there.
    injectStyle();
    return true;
  }
  // ── The settings page ─────────────────────────────────────────────────────
  //
  // Core's `settingsPage`: the group found from any of this plugin's setting ids - Stash
  // builds them from the plugin id and the key, so they are ours by construction - with
  // the heading only as the fallback, and never Settings → Tasks' group of the same name;
  // the description split into paragraphs with the rest behind Show more; each
  // multi-paragraph setting reduced to its summary with the rest behind ⓘ; the
  // stale-script banner; and the README link. What is this plugin's own follows: the ⸎ in
  // a setting's name, the Variants Title row, and the tag links.
  var PAGE = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'svr', keys: Object.keys(DEFAULTS), tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-SceneVariants/README.md', injectStyle: injectStyle,
  });

  var TAG_LINK_MARK = '🔗';      // link symbol
  function tagLinkId(key) { return 'svr-taglink-' + key; }

  // **The tree the classifier reads cannot answer the tooltip**, and deliberately: it is
  // every tag in the library, so it carries ids for parents and nothing at all for
  // children or descriptions - a paragraph per tag across a library is the payload
  // `tagQuery` in the siblings is careful to avoid. The tooltip wants all three for
  // exactly **one** tag, so it asks for that one by id.
  //
  // Cached for the page and never expired, unlike `tagTree`: what a tag is called and
  // what it says about itself does not move under a settings page, and a stale tooltip is
  // the cheapest thing in this plugin to be wrong.
  var _tagDetail = {};

  function tagLinkDetail(id) {
    if (hasOwn(_tagDetail, id)) return _tagDetail[id];
    _tagDetail[id] = gqlRequest(
      'query SVRTagDetail($id: ID!) { findTag(id: $id) ' +
      '{ id name aliases description parents { name } children { name } } }', { id: id })
      .then(function (d) { return (d && d.findTag) || null; }, function () {
        delete _tagDetail[id];   // a failed read is not kept: the next drawing of the link asks again
        return null;
      });
    return _tagDetail[id];
  }

  // The link to the tag `name` resolves to, or null: what the Tags and Fields dialog draws
  // beside the box naming it. Resolved through `tagsMatchingName`, the classifier's own rule,
  // so a link here is the tag the tab actually classifies by. Nothing, rather than a warning,
  // for a name that resolves to nothing: a box being typed into is empty, then wrong, then right.
  // `idSuffix`: the row's summary draws a second link of its own beside the dialog's.
  function tagLinkMark(key, name, idSuffix) {
    if (!name) return null;
    return tagTree().then(function (tags) {
      var hits = tagsMatchingName(tags, name);
      if (!hits.length) return null;
      var tag = hits[0];
      var node = el('a', 'svr-tagicon', TAG_LINK_MARK);
      node.id = tagLinkId(key) + (idSuffix || '');
      node.target = linkTarget();
      node.rel = 'noopener noreferrer';
      node.href = '/tags/' + tag.id;
      var note = [];
      if (tag.name !== name) {
        note.push('Matched on "' + name + '", without regard to case or by one of its aliases.');
      }
      if (hits.length > 1) {
        note.push(plural(hits.length, 'tag') + ' match this name and this plugin uses all ' +
          'of them; this is the first.');
      }
      // The detail lands a moment after the link does, which is invisible - and where it
      // cannot be read the tree's own entry still names the tag and its aliases, so the
      // tooltip degrades rather than disappearing. It goes through `tagTip`, which draws it
      // as a `title` and reopens it as a box with the tag's picture above it where it has one.
      tagTip(node, tag.id, tagLinkTitle(tag, note.join(' ') || null));
      tagLinkDetail(tag.id).then(function (full) {
        if (full) tagTip(node, tag.id, tagLinkTitle(full, note.join(' ') || null));
      });
      return node;
    }, function () { return null; });   // a link is not worth an error
  }

  // ── Tags and Fields, and Scene Page Behavior: two rows and two dialogs ────
  //
  // Nine settings - four names and five switches - were nine rows of the group beside the
  // Variants Title row, and the page read as a wall. They are two rows now, each opening a
  // dialog of Core's (`settingsDialog`): stored under the same keys, so nothing already set
  // moves and config.yml still edits them; each keeps its whole description on hover. The
  // tag names get their links and the field its ⓕ beside their boxes, where the rows carried
  // them; an empty field or flag tag box shows the default it means.
  var TAG_FIELDS = [
    { key: 'a1FullLengthTag', label: 'Full-duration Tag', tag: true,
      text: true, wide: true,
      mark: function (v) { return tagLinkMark('a1FullLengthTag', v); },
      tip: '# Full-duration Tag\n' +
        'The tag you put on a scene that is the whole work.\n\n' +
        '- Typed rather than picked, and compared without regard to case or surrounding spaces.\n' +
        '- Any of the tag\'s aliases finds it as well as its name, and a scene wearing any descendant of it counts as wearing it.\n' +
        '- A link to the tag appears beside the box once the name resolves; no link means it matches nothing, and every scene ' +
        'will list as unclassified.\n\n' +
        'Leave it empty and the tab still lists the variants - it simply says nothing about which of them is the full one, which ' +
        'is the honest answer when nothing has been tagged.\n' +
        '---\n' +
        'This is the discriminator for the one dimension the plugin knows about. It reads the tag and never writes it: a scene ' +
        'missing the tag is listed unclassified rather than corrected.' },
    { key: 'a2PartialLengthTag', label: 'Partial-duration Tag', tag: true,
      text: true, wide: true,
      mark: function (v) { return tagLinkMark('a2PartialLengthTag', v); },
      tip: '# Partial-duration Tag\n' +
        'The tag you put on a scene that is a cut out of a longer one.\n\n' +
        '- Same rules as the full-duration tag above: typed, case-insensitive, aliases and descendants included, optional, and ' +
        'linked beside the box once it resolves.\n' +
        '- Scenes wearing it sort below the full-duration ones, since the tab\'s usual question is which variant is the whole ' +
        'work.\n\n' +
        'A scene carrying this tag and the full-duration one at the same time is shown in ((-red)). The two values are mutually ' +
        'exclusive by definition, so the plugin reports the contradiction rather than picking a winner.\n' +
        '---\n' +
        'If the two settings name the same tag, or two tags one of which is inside the other, the tab warns above the list ' +
        'instead: every scene under the overlap would otherwise be reported as a contradiction of its own.' },
    { key: 'a3VariantStashIdField', label: 'Variant Stash-ID Custom Field',
      text: true, wide: true, dflt: FIELD_DEFAULT,
      cf: true, mark: function (v) { return cfTipMark(v || FIELD_DEFAULT); },
      tip: '# Variant Stash-ID Custom Field\n' +
        'The custom field the migration task writes a variant\'s stash-id into.\n\n' +
        '## ((default)) `ᱜ╦╦🞮_Variant_Stash_ID`\n' +
        '- Written into this box the first time the plugin loads, so what you see here is the name it is actually using - ' +
        'Stash has no default for a plugin setting, and an empty box would leave you nothing to search for in Stash\'s own ' +
        'custom fields panel.\n' +
        '- Clearing it goes back to that same default rather than switching anything off, and a box you have cleared is left ' +
        'cleared.\n\n' +
        'The value is one line per stash-id, written as `<provider>:<stash-id>` - `stashdb.org:9f3c1e2a-…` - so it stays ' +
        'readable in Stash\'s own custom fields panel.\n' +
        '!! Renaming: change it only if that name collides with a field you already use. Renaming it here does not move ' +
        'anything already written: the tab will stop finding scenes migrated under the old name, and the task will write the ' +
        'new one beside it.' },
    { key: 'a4VariantFlagTag', label: 'Variant Flag Tag', tag: true,
      text: true, wide: true, dflt: FLAG_DEFAULT,
      mark: function (v) { return tagLinkMark('a4VariantFlagTag', v || FLAG_DEFAULT); },
      tip: '# Variant Flag Tag\n' +
        'The tag the **Flag Variants** task keeps on every scene that has at least one other variant in your library - filter or ' +
        'click that tag and you have every scene offering a choice of variants.\n\n' +
        '## ((default)) `ᱜ╦╦🞮⸎✱MultiVariants✅∙`\n' +
        'Written into this box the first time the plugin loads, the same way the custom field\'s name is; clearing it goes ' +
        'back to that same default.\n\n' +
        'The tag is created by the task\'s **Apply N Changes** if it does not exist yet:\n' +
        '- as an orphan\n- ignored by auto-tagging\n- with the alias `GTTx Multiple Variants`\n- a description saying what it means\n' +
        '- the never-propagate mark ((+set)) for the merge plugins\n- the hide-from-add-lists mark present but ((-off))\n\n' +
        'The name is matched without regard to case, and any of the tag\'s aliases finds it; a link appears beside the box once ' +
        'it resolves.\n' +
        '---\n' +
        'The tag is machine-kept and not a source of truth: it says what the last run of the task found, nothing fresher. The ' +
        'task both adds it and removes it, so a scene whose variants have since been merged away loses the flag on the next run.' },
  ];

  var BEHAVIOUR_FIELDS = [
    { key: 'c0ShowCardCount', label: 'Display Variant Count ⸎ on Scene Cards',
      tip: '# Display Variant Count ⸎ on Scene Cards ((on by default))\nShow ⸎ and the number of other variants on every scene card that has any, last among the ' +
        'card\'s counters.\n\nHover the count for the other variants\' titles. Off: the ' +
        'cards are as Stash draws them, and nothing is asked for them.' },
    { key: 'c0bShowCardDuration', label: 'Display Full and Cut Marks on Scene Cards',
      tip: '# Display Full and Cut Marks on Scene Cards ((on by default))\nShow **Full** on the card of a scene tagged as full-duration and **Cut** on one tagged as ' +
        'partial-duration, among the card\'s counters and before ⸎ where the scene has variants.\n\nThe two tags are the ones named above, with every tag under them. ' +
        'Hover the mark for the tag the scene carries. Off: no mark, and the tags are not read for the cards.' },
    { key: 'c1PropagateOnSave', label: 'Offer to Propagate Edits to Variants', warn: true,
      tip: '# Offer to Propagate Edits to Variants ((on by default))\n' +
        'When you save a scene that has variants, open a dialog offering to push the changed attributes to them.\n\n' +
        '- The dialog lists one checkbox line per changed attribute per variant, old value to new - ((+adds)) for what the save ' +
        'added, and ((-removals)) for the tags, performers or URLs it took off, on variants still carrying them, so a replaced URL ' +
        'can be replaced on the variants too.\n' +
        '- A variant\'s own extras are never touched, and nothing is written until you approve, and **Undo** puts it back while ' +
        'the dialog stays open.\n' +
        '- It only appears when the save changed something the variants do not have - an unremarkable save shows nothing.\n' +
        '---\n' +
        'On by default - the switch is set the first time the plugin loads, so what you see here is the state it is actually ' +
        'in. Title changes are only offered when **Rename Variants After a Title Change** is on, in the **Variants Title** ' +
        'dialog. The dialog stays away entirely while another plugin is running a bulk edit in this tab, so a library-wide ' +
        'rewrite cannot raise one dialog per scene.' },
    { key: 'c3SkipRedundantTags', label: 'Skip Tags the Hierarchy Makes Redundant', warn: 'semi',
      tip: '# Skip Tags the Hierarchy Makes Redundant ((on by default))\n' +
        'Do not push a tag that another tag on the same scene already implies.\n\n' +
        'A scene tagged both Blonde and its parent Hair Color carries one tag that says nothing the other does not; copying ' +
        'that onto every variant spreads the redundancy, so it is left out of the listing and a line says how many were ' +
        'dropped.\n\n' +
        '## What counts as redundant is not decided here\n' +
        'ᝯㄝₓ Normalize Parent Tags is asked, so its own hierarchy and its own tag exclusions are what answer - a tag you have ' +
        'told that plugin to leave alone is never dropped here either.\n' +
        '!! It needs that plugin at 3.2.0 or newer - absent, disabled or older, nothing can answer, and every dialog says so ' +
        'in its listing rather than filtering silently.\n' +
        '---\n' +
        'On by default - the switch is set the first time the plugin loads. It affects only what is offered: nothing is ever ' +
        'pruned from a scene by this plugin.' },
    { key: 'c4CheckCoverMismatch', label: 'Compare Cover Images', warn: 'semi',
      tip: '# Compare Cover Images ((off by default))\n' +
        'Also compare the variants\' cover images, and offer to push this scene\'s where they differ.\n\n' +
        'Off by default, because it is the one comparison here that costs a picture downloaded per scene rather than a field ' +
        'already read. Turn it on if your covers come from a stash-box and a rescan occasionally replaces one with a frame ' +
        'from the file: pick the variant that still has the right cover as the source, and every variant that differs is ' +
        'offered it.\n\n' +
        '- Compared by the image itself, not by its address - every scene has a cover URL of its own whatever the pictures ' +
        'are - so variants already sharing a cover list nothing.\n' +
        '- A variant whose own cover cannot be read is not offered one, since **Undo** would then have nothing to put back.\n' +
        '- With this on, setting a cover on a scene that has variants also raises the propagate dialog for it; a rescan does ' +
        'not, because nothing about it reaches your browser.\n' +
        '---\n' +
        '**Undo** restores the picture, which for a cover Stash generated means those same pixels come back as a stored cover.' },
    { key: 'f1AlwaysOpenFullDuration', label: 'Always Open the Full-Duration Variant', warn: true,
      tip: '# Always Open the Full-Duration Variant ((off by default))\n' +
        'Open a partial-duration scene\'s full-duration variant in its place, whenever it has one.\n\n' +
        'Off by default, so a partial-duration scene opens as itself and shows an **Open Full-Duration** button at the end of ' +
        'its tab strip instead.\n\n' +
        'With this on, the full-duration variant is opened straight away - the same one the button would open - and a notice ' +
        'at the top right says which scene replaced which for 10 seconds, with a link back to the partial.\n' +
        '---\n' +
        'A partial reached from its own full-duration variant is not replaced again, and nothing is replaced while a queue is ' +
        'playing.' },
  ];

  // Each tag with its 🔗 and the field with its ⓕ after them, as the dialog draws them.
  function tagsSummary(cfg) {
    var q = function (k) { return trim(cfg[k]); };
    // A box left empty keeps its piece, with a mark that draws nothing: the same pieces in the
    // same shape either way, so setting one redraws only its own words.
    var tag = function (key, name) {
      return { text: name ? '"' + name + '"' : 'not set', tag: !!name, mark: function () { return name ? tagLinkMark(key, name, '-sum') : null; } };
    };
    var field = fieldName(cfg), flag = flagTagName(cfg);
    return ['Full-duration ', tag('a1FullLengthTag', q('a1FullLengthTag')),
      ', partial-duration ', tag('a2PartialLengthTag', q('a2PartialLengthTag')),
      '; stash-ids in the custom field ', { cf: field },
      '; variants flagged ', tag('a4VariantFlagTag', flag), '.'];
  }

  // Each switch that is on in its level, as the dialog names it.
  function behaviourSummary(s) {
    var on = BEHAVIOUR_FIELDS.filter(function (f) { return !!s[f.key]; });
    if (!on.length) return 'Every switch off.';
    var parts = ['On: '];
    on.forEach(function (f, i) { parts.push(i ? ', ' : '', { text: f.label, hl: f.warn }); });
    return parts.concat('.');
  }

  // Read the way the title dialog reads them, and taken into the cache at once as its Save
  // does: the next thing that reads them through `settingsReady` would otherwise serve the old
  // ones for ten seconds.
  function dialogLoad() { return loadSettings(true); }
  function dialogSaved(patch) { var c = settings(); for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; }

  var tagsDialog = settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'svr', key: 'tags', title: 'Tags and Fields',
    line: 'The tags that mark a scene full-duration or partial-duration, the custom field the migration writes ' +
      'stash-ids into, and the tag Flag Variants keeps on every scene with variants. Four settings, in a dialog.',
    fields: TAG_FIELDS, summary: tagsSummary, settings: settings, load: dialogLoad, saved: dialogSaved,
  });
  var behaviourDialog = settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'svr', key: 'behaviour', title: 'Scene Page Behavior',
    line: 'The ⸎ count on scene cards, the offer to propagate a save to the variants and what it leaves out, ' +
      'comparing covers, and opening the full-duration variant in a partial\'s place. Five switches, in a dialog.',
    fields: BEHAVIOUR_FIELDS, summary: behaviourSummary, settings: settings, load: dialogLoad, saved: dialogSaved,
  });

  // Every tick: React re-renders this panel whenever a setting changes and drops
  // anything we put in it, so the tick puts it back.
  function settingsTick() {
    var group = PAGE.group();
    PAGE.decorate(group);
    if (group) {
      tagsDialog.tick(group);
      behaviourDialog.tick(group);
      ensureTitleRow(group);
    }
    C.paintTaskButtons(PLUGIN_NAME, TASKS, function () { return PLUGIN_BTN_VARIANT; });
  }

  // The field's own display, wherever Stash shows it. `CustomFields.tsx` renders each
  // field as a DetailItem whose value span is classed `detail-item-value
  // custom-field-<name, lowercased, spaces and underscores to hyphens>` - Stash's own
  // class, by construction, the same kind of anchor as the settings ids. Each `host:id`
  // line gains a link opening the work's page at that stash-box, through the same
  // `boxLink` the pane draws; a pseudo line names nothing upstream and gets none.
  //
  // Appended after Stash's text rather than replacing it: the span is React's, so a
  // re-render drops the links and the next tick puts them back - the settings-page
  // rule, applied to a second page that is also decoration rather than a control.
  function cfValueLinkTick() {
    if (!document.getElementsByClassName && !document.querySelectorAll) return;
    var cls = ('custom-field-' + fieldName().toLowerCase().replace(/ /g, '-'))
      .replace(/_/g, '-');
    // By its class, with no selector built: a field named "Variant ID (SVR)" makes a class no selector can name, and
    // querySelectorAll threw on it every tick (review 2026-11-02).
    var nodes = document.getElementsByClassName ? document.getElementsByClassName(cls) : document.querySelectorAll('.' + cls);
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!hasClass(node, 'detail-item-value')) continue;
      if (node.querySelector && node.querySelector('.svr-cflinks')) continue;
      var links = splitTerms(node.textContent, '\n').map(boxLink)
        .filter(function (l) { return !!l; });
      if (!links.length) continue;
      var wrap = el('span', 'svr-cflinks');
      for (var j = 0; j < links.length; j++) {
        var a = el('a', 'svr-cflink', '↗' + links[j].url.split('/')[2]);
        a.href = links[j].url;
        a.target = linkTarget();
        a.rel = 'noopener noreferrer';
        a.title = 'Open ' + links[j].url + (linkTarget() ? ' in a new tab' : '');
        wrap.appendChild(a);
      }
      node.appendChild(wrap);
    }
  }

  if (document.addEventListener) {
    document.addEventListener('click', function (event) {
      var target = event.target;
      var btn = target && target.closest ? target.closest('button') : null;
      var name = btn ? C.ownTaskName(btn, PLUGIN_NAME, TASKS) : null;
      if (!name) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      startRun(TASK_BY_NAME[name]);
    }, true);
  }

  // The one sentence that documents this plugin's custom field, filed in
  // `CustomFieldsBulkEditor`'s description store so it shows up wherever that plugin
  // shows a field. Feature-detected, never version-checked, and it never overwrites:
  // a description already filed under this name is somebody's writing.
  var FIELD_DESCRIPTION = 'The stash-id of the work this scene is a variant of, as ' +
    '<provider>:<stash-id>, one per line.\n\n' +
    'Written by ' + PLUGIN_NAME + '. A partial-duration scene carries this instead of a ' +
    'real stash-id, because a stash-id names the whole work and a cut is not it; a ' +
    'full-duration scene carries it as well as one. The Variants tab matches on this ' +
    'field and on stash-ids together, so a scene is found by either.';

  var BASE_FIELD_DESCRIPTION = 'The base-title of the variant set this scene belongs to: ' +
    'what Rename Variants titles the set\'s partial-duration scenes after, before the ' +
    'postfix and the index.\n\n' +
    'Read by ' + PLUGIN_NAME + ', never written by it. Set it on any scene of a set whose ' +
    'titles share the wrong thing, or nothing at all; it wins over the titles.';
  var SKIP_FIELD_DESCRIPTION = 'Set to anything, keeps Rename Variants from proposing a ' +
    'title for this scene.\n\n' +
    'Read by ' + PLUGIN_NAME + ', never written by it. For the partial-duration scene that ' +
    'falls outside the naming rule.';

  // ── The alternate titles and studios ──────────────────────────────────────
  //
  // ᝯㄝₓ Alternate Titles & Studios' since 2026-11-09 (the user: "1. b - Name: Alternative Titles & Studios (ATS)"): its lists, hover
  // boxes, Save and tasks. This plugin carries both fields between variants (`SYNC_ATTRS`), and lends it the base title and the
  // variant sets (`apiBaseTitler`, `apiVariantSets`). One title per line; one studio per line as "Name [id]".
  function altTitlesOf(v) {
    var seen = {};
    return String(v == null ? '' : v).split('\n').map(trim).filter(function (t) {
      if (!t || hasOwn(seen, t)) return false;
      seen[t] = true;
      return true;
    });
  }
  function altsId(line) { var m = /\[(\d+)\]$/.exec(trim(line)); return m ? m[1] : ''; }
  function altsHas(list, line) {
    var id = altsId(line);
    return list.some(function (x) { return id ? altsId(x) === id : x === line; });
  }
  // A field's lines, blank ones left out and one studio once, by its id.
  function altsOf(v) {
    var out = [];
    altTitlesOf(v).forEach(function (l) { if (!altsHas(out, l)) out.push(l); });
    return out;
  }
  // What a save would leave in the field: its value, null where it takes it off, undefined where it does not touch it.
  // `field`: the alternate titles' unless named - the alternate studios go the same way.
  function altIn(input, field) {
    var cf = input && input.custom_fields, F = field || ALT_FIELD;
    if (!cf || typeof cf !== 'object') return undefined;
    if (cf.full) return hasOwn(cf.full, F) ? cf.full[F] : null;
    if (cf.partial && hasOwn(cf.partial, F)) return cf.partial[F];
    return (cf.remove || []).indexOf(F) !== -1 ? null : undefined;
  }
  // The save's input with `list` in the field - taken off where empty - in whichever form the save sends its map.
  function altInto(input, list, field) {
    var v = list.length ? list.join('\n') : null, cf = input.custom_fields, F = field || ALT_FIELD;
    if (cf && cf.full) {
      if (v == null) delete cf.full[F]; else cf.full[F] = v;
      return input;
    }
    cf = input.custom_fields = cf && typeof cf === 'object' ? cf : {};
    if (v == null) {
      if (cf.partial) delete cf.partial[F];
      if ((cf.remove = cf.remove || []).indexOf(F) === -1) cf.remove.push(F);
    } else {
      (cf.partial = cf.partial || {})[F] = v;
      if (cf.remove) cf.remove = cf.remove.filter(function (n) { return n !== F; });
    }
    return input;
  }
  // A save from Stash's own page: Apollo names its operation; no ᝯㄝₓ plugin does.
  function ownSave(init) {
    try { return !!JSON.parse(init.body).operationName; } catch (e) { return false; }
  }

  // Stash's save of a scene folded the alternates in, ᝯㄝₓ Alternate Titles & Studios' fetch wrapper inside this one or outside
  // it: what the save left in the two fields read back into `input` where it does not name them, so the offer carries them
  // whichever wrapped first. A failed read leaves `input` as posted.
  function altsLanded(input, before) {
    return gqlRequest('query SVRAltsLanded($id: ID!) { findScene(id: $id) { custom_fields } }', { id: String(input.id) }).then(function (d) {
      var now = (((d || {}).findScene || {}).custom_fields) || {}, had = (before && before.custom_fields) || {};
      [ALT_FIELD, ALTS_FIELD].forEach(function (f) {
        var list = altTitlesOf(now[f]);
        if (altIn(input, f) === undefined && list.join('\n') !== altTitlesOf(had[f]).join('\n')) altInto(input, list, f);
      });
      return input;
    }, function () { return input; });
  }

  // A title as an alternate records it: this plugin's postfix and index taken off.
  function altBase(title, s) {
    var nm = naming(s);
    return trim(stripPostfix(trim(String(title == null ? '' : title)), nm.postfix, indexAlphabet(nm.first)));
  }

  function describeVariantFields() {
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    if (!api || typeof api.describeField !== 'function') return;
    var nm = naming(settings());
    [[fieldName(), FIELD_DESCRIPTION], [nm.baseField, BASE_FIELD_DESCRIPTION],
      [nm.skipField, SKIP_FIELD_DESCRIPTION]].forEach(function (pair) {
      api.describeField(pair[0], pair[1]).then(function (outcome) {
        if (outcome === 'added') {
          console.info('[svr] described the custom field "' + pair[0] + '" in ' +
            'CustomFieldsBulkEditor\'s description store.');
        } else if (outcome === 'queued') {
          console.info('[svr] a description for "' + pair[0] + '" is waiting for ' +
            'CustomFieldsBulkEditor\'s description store - open "Manage Custom Field ' +
            'Descriptions..." and press Apply to file it.');
        }
      }, function () { /* a sentence is not worth an error */ });
    });
  }
  // ── Wiring ────────────────────────────────────────────────────────────────
  //
  // Patches have to be registered before the components they target first render, so
  // this runs at script load; the `load` retry only covers Stash setting
  // window.PluginApi later than usual.
  //
  // The timer is for decoration alone - the settings page, and the custom field's own
  // display on a detail panel. There is no MutationObserver and no click or popstate
  // handler, because nothing a click needs is put back into the DOM: React renders the
  // tab and the pane, and re-renders them itself. That is the same position
  // `NormalizeParentTags` is in, and the reason this plugin subscribes to no `domBus`.

  // The fields described and the alternate titles locked once Custom Fields Bulk Editor's API is there - it may load after this script.
  var _settingsOk = false, _described = false;
  function describeTick() {
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    if (_described || !_settingsOk || !api || typeof api.describeField !== 'function') return;
    _described = true;
    describeVariantFields();
  }
  function tick() {
    try { settingsTick(); } catch (e) { console.error('[svr] settings tick:', e); }
    try { describeTick(); } catch (e) { console.error('[svr] describe tick:', e); }
    try { cfValueLinkTick(); } catch (e) { console.error('[svr] cf link tick:', e); }
    try { fullIdEditTick(); } catch (e) { console.error('[svr] full stash-id tick:', e); }
  }

  installTabs();
  // The respecter flag says "I react to saves and will stand down for a lease" - true
  // since the save watch, and what lets a sibling's bulk dialog tell "will stand
  // down" from "too old to know".
  coop().respecters[PLUGIN_ID] = true;
  installSaveWatch();

  // For ᝯㄝₓ Scene Filename Manager's rename template: the base title and partial
  // postfix of every scene in a variant set whose base the naming rule reads, as
  // { sceneId: { base, postfix } }. A read call, library-wide - the two scans Review
  // Variant Sets runs - so its caller asks once per run. A full-duration scene, or a
  // partial the rule skips, has the base and an empty postfix.
  // `opts.scenes` (each with its `id`, `custom_fields` and `stash_ids`): their sets alone (`setsOfScenes`); none, every set.
  function apiTitleParts(opts) {
    var only = opts && opts.scenes && opts.scenes.length ? opts.scenes : null;
    return Promise.all([settingsReady(), tagTree()]).then(function (both) {
      var s = both[0], m = matchers(both[1], s), nm = naming(s), field = fieldName(s);
      var quiet = { scanned: 0, progress: function () {}, progressText: function () { return ''; } };
      return (only ? setsOfScenes(only, field) : setMembersScan(quiet, field)).then(function (scenes) {
        var out = {}, asked = {};
        // `worn`: the postfix and index the scene's own title wears, as the rule reads one ("Song - Promo" of "Song"), '' for none - what
        // Stash-Box Sync reads its title against the box's by, the rule's own name or not.
        var wornOf = function (t) { var w = trim(String(t || '')), b = altBase(w, s); return b && b !== w && w.indexOf(b) === 0 ? w.slice(b.length) : ''; };
        (only || []).forEach(function (sc) { asked[String(sc.id)] = true; });
        variantSetsOf(scenes, field).forEach(function (set) {
          if (only && !set.scenes.some(function (sc) { return hasOwn(asked, String(sc.id)); })) return;
          var n = namingOf(set.scenes, m, nm), base = n.base.base;
          if (!base) return;
          set.scenes.forEach(function (sc) {
            var id = String(sc.id);
            var want = n.expected && hasOwn(n.expected, id) ? n.expected[id] : '';
            // `field`: the base-title field, where Stash-Box Sync marks it as the title (the user, 2026-11-18: "a base title for a partial
            // scene matching the stashbox does not display in Green").
            out[id] = { base: base, field: nm.baseField,
              postfix: want.indexOf(base) === 0 ? want.slice(base.length) : '', worn: wornOf(sc.title) };
          });
        });
        // A scene asked for in no set - a cut whose full-duration scene is not here - by its own title alone, no rule's name to give
        // (the user, 2026-11-19: "the promo title is still white, with no tooltip").
        (only || []).forEach(function (sc) {
          var id = String(sc.id), w = hasOwn(out, id) ? '' : wornOf(sc.title);
          if (w) out[id] = { base: altBase(sc.title, s), field: nm.baseField, postfix: '', worn: w };
        });
        return out;
      });
    });
  }

  // For its `stashid` token: every name a scene is known by as a work - its own
  // stash-ids spelled the way the field stores them, then what the field holds - as
  // `sceneKeys` reads them. The worker reads the scene it is handed, which must carry
  // `stash_ids` and `custom_fields`.
  function apiStashIds() {
    return settingsReady().then(function (s) {
      var field = fieldName(s);
      // `field` for ᝯㄝₓ Stash-Box Sync, which reads a partial-duration scene by it.
      return { of: function (scene) { return sceneKeys(scene, field); }, field: field };
    });
  }

  // For ᝯㄝₓ Alternate Titles & Studios: `baseTitler()` resolves to `fn(title)`, the title without this plugin's postfix and index -
  // what its alternate titles record; `variantSets(run)` to every variant set, each its scenes as the set scan reads them, `run`
  // the dialog whose progress line the scan writes (none, a quiet one).
  function apiBaseTitler() {
    return settingsReady().then(function (s) { return function (t) { return altBase(t, s); }; });
  }
  function apiVariantSets(run) {
    return settingsReady().then(function (s) {
      var field = fieldName(s), r = run || { scanned: 0, progress: function () {}, progressText: function () { return ''; } };
      return setMembersScan(r, field).then(function (members) {
        return variantSetsOf(members || [], field).map(function (set) { return set.scenes; });
      });
    });
  }

  // For ᝯㄝₓ Stash-Box Sync: resolves to `fn(scene)`, the scene's duration by its tags (`classify`'s role: 'fl', 'pl', 'bad', 'none').
  function apiRoles() {
    return Promise.all([settingsReady(), tagTree()]).then(function (both) {
      var m = matchers(both[1], both[0]);
      return function (scene) { return classify(scene, m).role; };
    });
  }

  // For ᝯㄝₓ Find Duplicate URLs: two scenes made a variant set from a list of its own (the user, 2026-12-06: "Add another button
  // [Create Variant Set]"). Join as Variant's plan opens for the two - a line of the variant field shared, a new `pseudo:` one where
  // neither names a work. Once it wrote, a button of its own closes it and opens Migrate & Flag Variants' plan for the set, read
  // again: the stash-ids a partial-duration scene gives up and the flag tag are that task's. Close only closes. Nothing is written but by those two dialogs' own Apply.
  // `behind`: { closed, reread() }, the list behind, told when either wrote. False where a dialog of this plugin is open already.
  function apiJoin(a, b, behind) {
    if (_active) { _active.focus(); return false; }
    var told = function () { if (behind && !behind.closed && typeof behind.reread === 'function') behind.reread(); };
    startRun(JOIN_TASK, { id: String(a), target: String(b) }, { afterClose: function (wrote) { if (wrote) told(); },
      follow: { label: SETUP_TASK_NAME,
        tip: '# Close this dialog and open Migrate & Flag Variants for the set\nIts plan lists the flag tag where a scene of the set lacks it, and the stash-ids a ' +
          'partial-duration scene gives up. Nothing is written before its own Apply.',
        say: 'The two scenes are one variant set now. Their flag tag, and the stash-ids a partial-duration scene gives up, are Migrate & Flag Variants\' to write: ' +
          'press ' + SETUP_TASK_NAME + ' below for its plan, or Close to leave the set as it is.',
        open: function () {
          gqlRequest(JOIN_READ, { ids: [String(a)] }).then(function (data) {
            var sc = ((((data || {}).findScenes) || {}).scenes || [])[0];
            if (sc && !_active) startRun(SETUP_TASK, sc, { afterClose: function (w2) { if (w2) told(); } });
          }, function (e) { logToConsole('The joined scene could not be read again, so Migrate & Flag Variants was not opened: ' + (e && e.message ? e.message : e)); });
        } } });
    return true;
  }

  coop().api[PLUGIN_ID] = { version: PLUGIN_VERSION, titleParts: apiTitleParts, roles: apiRoles, join: apiJoin,
    stashIds: apiStashIds, baseTitler: apiBaseTitler, variantSets: apiVariantSets, snapshot: apiSnapshot, changed: apiChanged, fullSceneOf: apiFullSceneOf };
  // For the suites: the duration plan, and the matchers it reads.
  window.__GTTx__.svr = { durationPlan: durationPlan, durationOffer: durationOffer, missingSids: missingSids, followDrift: followDrift, matchers: matchers, makeDuration: makeDuration, boxLengths: boxLengths,
    altsOf: altsOf, altTitlesOf: altTitlesOf, altBase: altBase, SYNC_ATTRS: SYNC_ATTRS, planSyncSet: planSyncSet, altIn: altIn, altInto: altInto, changedAttrs: changedAttrs, syncInput: syncInput,
    altsLanded: altsLanded, snapshotInput: snapshotInput, baseTitler: apiBaseTitler, variantSets: apiVariantSets, FLAG_TASK: FLAG_TASK, SYNC_TASK: SYNC_TASK, SETUP_TASK: SETUP_TASK, setupJobs: setupJobs, lockedUndoSaid: lockedUndoSaid, removedIn: removedIn, freshNotes: freshNotes, setDelta: setDelta, scoreOf: scoreOf, driftText: driftText, cleanupPass: cleanupPass, cardEvidence: cardEvidence };

  if (window.addEventListener) {
    window.addEventListener('load', function () {
      installTabs();
      tick();
    });
  }
  C.pageTick(tick);
  // Warms the settings cache so the first pane knows the two tag names, and documents
  // the custom field once the configured name is known - the sibling may not have loaded
  // yet at script bottom, and `describeField` is read off the shared object at call time.
  settingsReady().then(function () { _settingsOk = true; describeTick(); }, function () {});
  tick();
}());
