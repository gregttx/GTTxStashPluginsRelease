// Tag Bundle Clipboard
//
// Requires Stash 0.31.0 or newer: PluginApi component patching (putting tags into an
// edit form) depends on it.
//
// Copies a set of tags off one entity onto a clipboard, and pastes a chosen part of
// it into another entity's edit form. The two entities need no relationship of any
// kind - that is the whole point, and it is what separates this from the two sibling
// plugins here that copy tags along Stash's own relationships.
//
// **Nothing in this file writes to the library.** A paste puts tags into the form in
// front of you and Stash's own Save is what commits them. There is no mutation to
// undo, no lease to take and nothing to stand a reactive plugin down for.
//
// The design notes, and the reasoning behind the parts that look arbitrary, are in
// AGENTS.md next to this file.
(function () {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  //
  // Bound at load: `ui: requires:` in the .yml is topologically sorted by Stash and
  // `useScript` sets `async = false`, so Core has finished running before this line.
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.61.6 or newer, told by the newest export it binds (`pressTwice`, a button that asks twice).
  // Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.pressTwice !== 'function') {
    var NAME = 'ᝯㄝₓ Tag Bundle Clipboard', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[tbc] ' + NO_CORE);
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
  var idMarks = C.idMarks || function (n) { return n; };
  // Shared with every ᝯㄝₓ plugin, from Core.
  var nptApi = C.nptApi, button = C.button;
  var tagText = C.tagText, tagDecor = C.tagDecor;
  var hasOwn = C.hasOwn, el = C.el, gqlRequest = C.gqlRequest,
    tipText = C.tipText, tagTipNames = C.tagTipNames, pickControl = C.pickControl,
    findEditContainer = C.findEditContainer, coop = C.coop, plural = C.plural,
    copyToClipboard = C.copyToClipboard, saveLogFile = C.saveLogFile, holdWidth = C.holdWidth, tagTip = C.tagTip,
    staleReloadButton = C.staleReloadButton, ensureRowSpacing = C.ensureRowSpacing,
    insertBeforeImportantAction = C.insertBeforeImportantAction,
    wireEscape = C.wireEscape, unwireEscape = C.unwireEscape, showDefaults = C.showDefaults;
  // Every plugin's settings through Core's one shared read.
  var pluginConfig = C.pluginConfig, logsToConsole = C.logsToConsole;

  // How many lines a dialog draws at once: Core's Lines Drawn at Once, read where it is used.
  var linesDrawn = C.linesDrawn;
  var PLUGIN_ID   = 'TagBundleClipboard';
  var PLUGIN_NAME = 'ᝯㄝₓ Tag Bundle Clipboard';
  // The name the dialog wears. `PLUGIN_NAME` is the manifest's, and it has to stay
  // byte-identical to the `.yml` because Core's `settingsPage` falls back to finding
  // this plugin's block on the settings page by matching that heading. This one is free
  // to be short; here it already fits, which is fine - the constant is what makes every
  // head read from one expression.
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Tag Bundle Clipboard';

  // The one version that proves anything. The settings page reads the manifest over
  // GraphQL and goes current the moment plugins are reloaded, while the browser can
  // still be running a script it cached before the edit - so a heading reading one
  // version over the previous one's behavior is the normal look of a stale script,
  // not a contradiction.
  // This constant travels inside the file. Bump it with the manifest and the yml;
  // the `version` suite fails if the three disagree.
  var PLUGIN_VERSION = '5.0.0';

  // Printed before anything else runs, so a script that loads and then throws is told
  // apart from one that never loaded at all: banner plus error means the new code is
  // running and broken, no banner means the browser is still on the old one. Through
  // whatever the console offers rather than console.info directly: this is the first
  // statement in the file, so a console without it would take the whole plugin down
  // before anything loaded.
  function tbc(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }

  tbc('[tbc] TagBundleClipboard.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-TagBundleClipboard/README.md';
  var STYLE_ID = 'tbc-style';

  // The repo-wide color convention: orange for a control that writes, blue for one
  // that only reads. This plugin has one of each, which is unusual here and is the
  // rule read literally rather than a decoration:
  //
  //   ⮺ Tags   reads the entity and puts a bundle in this browser. Blue.
  //   📋 Tags   puts tags into the edit form, which is what the sibling plugins'
  //               orange staging buttons do. Orange.
  //
  // A Bootstrap variant class rather than a color of our own, so the hover, focus and
  // active states come from Stash's theme and stay in step with it. Its `btn-warning`
  // renders white text, unlike stock Bootstrap's dark - checked live, 2026-08-11 - so
  // nothing here overrides the foreground.
  var PASTE_BTN_VARIANT = 'btn-warning';
  var COPY_BTN_VARIANT  = 'btn-primary';   // Stash's blue: copying writes nothing

  var FLASH_MS       = 1500;   // how long a button shows its result before reverting
  var SETTINGS_TTL_MS = 10000; // settings are re-read at most this often

  var DEFAULT_BUNDLES = 5;
  var MIN_BUNDLES = 1;
  var MAX_BUNDLES = 50;

  // ── The six entities ──────────────────────────────────────────────────────
  //
  // Every type that carries a `tags` field *and* has a detail page to copy from and an
  // edit form to paste into. Two of Stash's seven tag-ish types are deliberately
  // absent, and both absences are stated in the README so neither reads as a bug:
  //
  //   Tag          carries `parents`/`children`, not `tags`. A bundle of tags has
  //                nowhere to land on one.
  //   SceneMarker  carries tags, but has no detail page of its own - the same
  //                placement gap that keeps PropagateTagsAndPerformers from giving
  //                its two marker paths a source button.
  //
  // `route` recognizes the page, `one` and `fields` name the entity for the bundle
  // label. Nothing here names a mutation, because this plugin makes none.
  var ENTITIES = {
    scene: {
      key: 'scene', label: 'Scene', plural: 'Scenes',
      one: 'findScene', fields: 'title files { basename }',
      route: /^\/scenes\/(\d+)(?:[/?#]|$)/,
    },
    image: {
      key: 'image', label: 'Image', plural: 'Images',
      one: 'findImage',
      fields: 'title visual_files { ... on ImageFile { basename } ... on VideoFile { basename } }',
      route: /^\/images\/(\d+)(?:[/?#]|$)/,
    },
    gallery: {
      key: 'gallery', label: 'Gallery', plural: 'Galleries',
      one: 'findGallery', fields: 'title files { basename } folder { basename }',
      route: /^\/galleries\/(\d+)(?:[/?#]|$)/,
    },
    performer: {
      key: 'performer', label: 'Performer', plural: 'Performers',
      one: 'findPerformer', fields: 'name',
      route: /^\/performers\/(\d+)(?:[/?#]|$)/,
    },
    studio: {
      key: 'studio', label: 'Studio', plural: 'Studios',
      one: 'findStudio', fields: 'name',
      route: /^\/studios\/(\d+)(?:[/?#]|$)/,
    },
    group: {
      key: 'group', label: 'Group', plural: 'Groups',
      one: 'findGroup', fields: 'name',
      route: /^\/groups\/(\d+)(?:[/?#]|$)/,
    },
  };

  // Which of the six pages is showing, from the route alone.
  function currentRoute() {
    for (var key in ENTITIES) {
      if (!hasOwn(ENTITIES, key)) continue;
      var m = ENTITIES[key].route.exec(location.pathname);
      if (m) return { type: key, id: m[1] };
    }
    return null;
  }

  // `Scene "Cool Shoot" [42]`, as Core names an entity; one with no title by its file, `Untitled Scene cool.mp4 [42]`. The one
  // shape every label in this plugin takes, so a bundle in the picker and an entity in a log line read the same way.
  function entityLabel(type, ent, id) {
    var e = ENTITIES[type], own = (ent && (ent.title || ent.name)) || '';
    return C.entityText(e ? e.label : type, own, own ? '' : C.entityFile(ent)) + ' [' + id + ']';
  }

  // ── Settings ──────────────────────────────────────────────────────────────
  //
  // A key is the storage key: renaming one silently resets it for every install and
  // strands the old value in the config.
  var DEFAULTS = {
    a1MaxBundles: String(DEFAULT_BUNDLES),
    // The two shortcuts, in the Keyboard Shortcuts dialog alone: one or two keys, a space between,
    // as Stash writes its own. Never set means these; set empty turns the shortcut off.
    b1CopyKeys: 't c',
    b2PasteKeys: 't v',
  };
  // Every setting's default, for Core's Reset to Default Settings.
  C.settingDefaults(PLUGIN_ID, function () { return DEFAULTS; });
  // Shown in its box on Stash's settings page from its first paint (Core's `showDefaults`),
  // so the box says the 5 in force rather than standing empty.
  showDefaults(PLUGIN_ID, function () { return { a1MaxBundles: DEFAULTS.a1MaxBundles }; });

  // Stash has no default for a plugin setting - `PluginSettingConfig` carries a
  // display name, a description and a type, and nothing else - so an untouched box
  // reads as empty and the default has to live here. Clamped rather than refused: a
  // number outside the range is a typo, and refusing it would leave the clipboard
  // behaving as if the setting were unset with nothing saying why.
  //
  // **The setting is declared STRING, not NUMBER.** A NUMBER setting renders `0` in the
  // box when nothing is stored - not the 5 it behaves as - and Core's `showDefaults`
  // fills a string box with the default. An emptied box still means 5.
  //
  // **A number that parsed is an answer, even a silly one.** The description promises
  // that a value outside 1 to 50 is *clamped rather than refused*, and 0 is outside it -
  // so only an empty box, or text that is not a number at all, means "unset". Testing
  // `n > 0` conflated the two and answered 5 to a deliberate 0, which is neither what
  // the box says nor what the description promises.
  function maxBundles(s) {
    var n = parseInt((s && s.a1MaxBundles) || '', 10);
    if (isNaN(n)) return DEFAULT_BUNDLES;
    return Math.max(MIN_BUNDLES, Math.min(MAX_BUNDLES, n));
  }

  // **Three of the five shared mechanisms are correctly left alone, and each absence
  // is a rule rather than an omission:**
  //
  //   no lease           - a lease announces a bulk *write*, and this plugin issues no
  //                        mutation at all. Taking one would stand a reactive sibling
  //                        down over a form edit.
  //   no `respecters`    - the flag says "I react to saves and will stand down". This
  //                        plugin reacts to nothing, and registering would be a claim a
  //                        sibling's dialog repeats to the user and that would be false.
  //   no `declares`      - the registry is for two plugins performing the *identical*
  //                        relationship copy, keyed by a path id. There is no
  //                        relationship here: the user picks both ends by hand, so
  //                        there is no path id that would not be a lie.
  //
  // What it does register is the ordering priority, because its buttons genuinely do
  // share a row with two other plugins' - Core's `insertBeforeImportantAction` places them. 5 sits under
  // PropagateTagsAndPerformers' 10 and MergePerformerTagsToScenes' 20, so these land
  // furthest from Save/Delete, which is right for the most casual pair of buttons in
  // the repo.
  coop().order[PLUGIN_ID] = 5;

  // ── Button gating diagnostics ────────────────────────────────────────────
  //
  // Core's `[tbc gate]` channel: off unless `__GTTx__.StashPluginCoop.logButtonVisInfo = true`
  // is typed into the browser console (or Dev Mods' Log Button Visibility to the Browser Console is on), read at call time so it
  // takes effect on the next tick. On the shared object because every plugin here that
  // draws a button into these rows answers to it, and "why is this button missing" is
  // rarely a question about only one of them. `once` prints a channel's line only when it
  // changes: the tick runs every second and on every DOM mutation burst.
  var gate = C.gate('tbc');

  // ── Settings, read ────────────────────────────────────────────────────────

  function loadSettings() {
    return pluginConfig().then(function (data) {
      var raw = ((data.configuration || {}).plugins || {})[PLUGIN_ID] || {};
      var s = {};
      for (var k in DEFAULTS) {
        if (!hasOwn(DEFAULTS, k)) continue;
        s[k] = typeof DEFAULTS[k] === 'boolean' ? !!raw[k]
          : raw[k] == null ? (hasOwn(KEY_SETTINGS, k) ? DEFAULTS[k] : '') : String(raw[k]);
      }
      return s;
    });
  }

  // Read synchronously by the click handlers and refreshed on a timer, the shape
  // MergePerformerTagsToScenes uses. Awaiting a settings query inside a click would put
  // a round trip between the press and the dialog for a value that changes once a year.
  var _defaults = null;
  // A failed read answers the last known settings rather than the defaults, and is kept for the window
  // like any answer: the clipboard limit going back to 5 because one query failed would discard bundles
  // the user asked to keep.
  var settingsRead = C.sharedRead(function () {
    return loadSettings().then(null, function () { return settingsRead.last(); });
  }, SETTINGS_TTL_MS);

  function settings() {
    if (!_defaults) {
      _defaults = {};
      for (var k in DEFAULTS) if (hasOwn(DEFAULTS, k)) _defaults[k] = DEFAULTS[k];
    }
    settingsRead();
    return settingsRead.last() || _defaults;
  }

  function logToConsole(msg) {
    if (logsToConsole(PLUGIN_ID)) console.info('[tbc] ' + msg);
  }

  // ── The clipboard ─────────────────────────────────────────────────────────
  //
  // `localStorage`, not the server and not the system clipboard.
  //
  //   * It is shared by every tab of one browser against one Stash, which is exactly
  //     the case the feature exists for - the source entity open in one tab, the target
  //     in another.
  //   * The system clipboard was rejected on a fact this repo already had written down:
  //     Stash is commonly served over plain HTTP on a LAN, where `navigator.clipboard`
  //     does not exist at all, and `readText` is unavailable to page script in Firefox
  //     regardless. It would also take the clipboard off whatever the user had copied.
  //   * The server was rejected as cost without a matching need: a bundle is scratch
  //     data with a lifetime of minutes, and putting it in the database would mean a
  //     mutation per copy in a plugin whose whole design is that it makes none.
  //
  // What that costs, stated in the settings description rather than hidden: a bundle
  // does not reach another browser, another device, or the database backup.
  var KEY = '__GTTx__.tagClipboard';

  function storage() {
    try { return window.localStorage || null; } catch (e) { return null; }
  }

  // A bundle is *persisted* data that outlives a plugin upgrade and cannot be migrated
  // by anything, so it carries a version and is validated on the way in. Anything that
  // does not parse, or does not look like one of ours, is dropped silently rather than
  // thrown: a key some other page happens to have taken must not break the picker.
  function validBundle(b) {
    return !!b && typeof b === 'object' && b.v === 1 &&
      typeof b.type === 'string' && hasOwn(ENTITIES, b.type) &&
      b.id != null && Array.isArray(b.tags);
  }

  function loadBundles() {
    var store = storage();
    if (!store) return [];
    try {
      var raw = store.getItem(KEY);
      if (!raw) return [];
      var list = JSON.parse(raw);
      if (!Array.isArray(list)) return [];
      return list.filter(validBundle);
    } catch (e) {
      return [];
    }
  }

  function saveBundles(list) {
    var store = storage();
    if (!store) return false;
    try { store.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }

  // Newest last in storage, newest first in the picker. The limit is applied here
  // rather than on read, so lowering the setting does not discard anything until the
  // next copy - which is what the setting's description promises. A copy identical to one
  // already held - the same entity, the same tags - replaces it rather than standing beside
  // it, so it moves to the top with the new time; a copy whose tags differ is kept as well.
  function bundleKey(b) {
    return b.type + '\u0001' + b.id + '\u0001' + b.tags.map(function (t) { return String(t.id); }).sort().join(',');
  }

  function pushBundle(bundle) {
    var key = bundleKey(bundle);
    var list = loadBundles().filter(function (b) { return bundleKey(b) !== key; });
    list.push(bundle);
    var max = maxBundles(settings());
    while (list.length > max) list.shift();
    return saveBundles(list) ? list : null;
  }

  function dropBundle(at) {
    var list = loadBundles();
    for (var i = 0; i < list.length; i++) {
      if (list[i].at === at) { list.splice(i, 1); saveBundles(list); break; }
    }
  }

  function ago(then) {
    var s = Math.max(0, Math.round((Date.now() - then) / 1000));
    if (s < 60) return plural(s, 'second') + ' ago';
    if (s < 3600) return plural(Math.round(s / 60), 'minute') + ' ago';
    if (s < 86400) return plural(Math.round(s / 3600), 'hour') + ' ago';
    return plural(Math.round(s / 86400), 'day') + ' ago';
  }

  // ── The tag hierarchy ─────────────────────────────────────────────────────
  //
  // Fetched by each paste dialog as it opens, and kept until the next one does (`_graph`
  // is dropped there). It buys two things at once, which is why it is one query rather than two:
  // the hover text on a tag row (aliases, parents, children, description) and the
  // ancestor/descendant walks Prune and Roll-Up are defined in terms of.
  //
  // The whole table rather than `findTags(ids:)` for the bundle's own tags, because
  // both of those need tags the bundle does not contain - a parent two levels up, a
  // child the entity happens to carry - and asking for those one round trip at a time
  // would put a chain of queries between a checkbox and its own color. `per_page: -1`
  // is the repo's convention for tags specifically: thousands at most, and the same
  // call NormalizeParentTags makes for the same reason.
  //
  // A failed fetch resolves to null rather than throwing. Everything it feeds degrades
  // cleanly: the hover text falls back to the tag's name, and the two redundancy modes
  // are held disabled while there is no hierarchy to reason about.
  var _graph = null, _graphWait = null;

  // Everything here is for the hover text and for naming a row: the parent edge is
  // what the hover shows and what the child edge is inverted from. No field a tag
  // exclusion is read from: those are the sibling's to evaluate.
  var TAG_GRAPH_QUERY = 'query TBCTagGraph { findTags(filter: { per_page: -1 }) ' +
    '{ tags { id name sort_name description aliases parents { id } } } }';

  function loadTagGraph() {
    // Cached until the next dialog opens, which drops it (`_graph = null` there): a tag
    // deleted or merged since must show as gone.
    if (_graph) return Promise.resolve(_graph);
    if (_graphWait) return _graphWait;
    _graphWait = gqlRequest(TAG_GRAPH_QUERY, null)
      .then(function (data) {
        var tags = ((data.findTags || {}).tags) || [];
        var byId = {}, children = {};
        tags.forEach(function (t) { byId[String(t.id)] = t; });
        // Stash only stores the parent edge, so the child edge is inverted here once
        // rather than queried a second time.
        tags.forEach(function (t) {
          (t.parents || []).forEach(function (p) {
            var k = String(p.id);
            (children[k] || (children[k] = [])).push(String(t.id));
          });
        });
        _graphWait = null;
        _graph = { byId: byId, children: children };
        return _graph;
      }, function () { _graphWait = null; return null; });
    return _graphWait;
  }

  // Every tag whose name or alias is `name`, in any case.
  function tagsAnswering(name) {
    var low = String(name).toLowerCase(), out = [];
    for (var id in _graph.byId) {
      if (!hasOwn(_graph.byId, id)) continue;
      var t = _graph.byId[id];
      if (String(t.name).toLowerCase() === low ||
          (t.aliases || []).some(function (a) { return String(a).toLowerCase() === low; })) out.push(t);
    }
    return out;
  }

  function graphName(id) {
    var t = _graph && _graph.byId[String(id)];
    return t ? t.name : null;
  }

  // Stash sorts a tag by `sort_name` where it is set and by `name` otherwise; the
  // dialog's groups sort the same way so a list here and a list there read alike.
  function sortKey(tag) {
    var g = _graph && _graph.byId[String(tag.id)];
    return String((g && g.sort_name) || tag.name || '').toLowerCase();
  }

  // The hover text on a tag row: a `title`, which Core draws.
  var TIP_DESC_CHARS = 240;   // Core's own cap on a description excerpt
  // Laid out by Core, each name before its value a row (the user, 2026-11-18: "make the 'Tag' and 'Reason:' a different font to distinguish from the following values? Do same in
  // other places with name value"; "do scope (b)").
  function tagTitle(tag) {
    var lines = ['# ' + C.tipEsc(tagText(tag.name, tag.id))];
    var g = _graph && _graph.byId[String(tag.id)];
    if (!g) return lines.join('\n');
    var aliases = tagTipNames(g.aliases);
    if (aliases) lines.push('Also :: ' + C.tipEsc(aliases));
    // Tags as `{ name, id }`, which Core's list names with their synthetic marks; sorted by the stored name.
    var named = function (id) { var n = graphName(id); return n ? { name: n, id: id } : null; };
    var byName = function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; };
    var parents = tagTipNames((g.parents || []).map(function (p) { return named(p.id); })
      .filter(Boolean).sort(byName), true);
    if (parents) lines.push('Parents :: ' + C.tipEsc(parents));
    var children = tagTipNames((_graph.children[String(tag.id)] || []).map(named)
      .filter(Boolean).sort(byName), true);
    if (children) lines.push('Children :: ' + C.tipEsc(children));
    // Capped like Core's own tag tooltip: a hub tag's children or a long description
    // would otherwise make a box taller than the screen.
    var desc = tipText(g.description);
    if (desc) lines.push('', C.tipEsc(desc.length > TIP_DESC_CHARS ? desc.slice(0, TIP_DESC_CHARS) + '…' : desc));
    return lines.join('\n');
  }

  // ── Redundant parent tags: leave them, prune them, or roll up to them ─────
  //
  // The same two operations NormalizeParentTags names, scoped to one paste and applied
  // to the *plan* rather than to the library - nothing here removes a tag the entity
  // already carries, which is what keeps this plugin additive.
  //
  //   prune   a tag being added is dropped when the entity will also carry one of its
  //           descendants: the child already implies the parent.
  //   rollup  every ancestor of a tag being added is added too.
  //
  // They are exact inverses, so the control is one three-way choice rather than two
  // toggles that can contradict each other. It lives in the dialog and not in the
  // settings, because it is a decision about this paste: a setting would need a
  // manifest key, a storage slot and a settings row to hold a value the user wants to
  // change between two presses. It is a module variable so the choice survives closing
  // the dialog, and is deliberately not persisted past a reload - `as they are` is the
  // answer nobody has to think about, and it is where every page starts.
  // ── NormalizeParentTags' two operations, asked for ───────────────────────
  //
  // **Prune and Roll-Up are only offered where `NormalizeParentTags` is loaded in this
  // page, and they are computed by it rather than here.** Both halves are the same
  // decision: these two operations are that plugin's, and a borrowed operation that
  // ignored the owner's "never touch this tag" settings would be worse than not
  // offering it - the user would have one plugin protecting a tag and another quietly
  // acting on it in the same library. So everything is one `prepare()` call:
  //
  //   - a new exclusion filter over there applies here the day it ships, with nothing
  //     to update and nothing to warn about;
  //   - `autoMode` is a **question** rather than a settings read, so however that plugin
  //     keeps its automatic modes, this file does not care;
  //   - the hierarchy query here asks for no field a filter is read from.
  //
  // The cost is a floor: an older sibling has no `api` entry, so both modes are hidden
  // and the log says what to upgrade.
  //
  // Presence is `coop().respecters[NPT_ID]`, which that plugin sets unconditionally at
  // load, and it is what tells "installed but too old" apart from "not on this page" for
  // the message.
  var NPT_ID   = 'NormalizeParentTags';
  var NPT_NAME = 'ᝯㄝₓ Normalize Parent Tags';
  var NPT_API_MIN = '3.2.0';   // the release that publishes `prepare`, for the log line

  function nptPresent() { return !!coop().respecters[NPT_ID]; }

  // The prepared planner for the dialog that is open, or null. Module-level beside
  // `_graph` rather than on the run, because only one dialog is ever open and both are
  // read by the same render path.
  var _npt = null;

  // Its *entity*-level filters (`b1ExcludeEntityWithTagName`, `b2ExcludeOrganized`) are
  // not applied, and that is the API's decision rather than this file's: no entity is
  // passed to `plan`, only tag ids. It is the right answer for the same reason it was
  // when this file made it - they exist to keep an automatic pass off entities the user
  // did not mean it to touch, and here the user opened this dialog, on this entity, by
  // hand. Its per-*type* toggles are available through `plan({ typeFilter: true })` and
  // deliberately not used: unticking a type there is about the cost of a library walk
  // (its own settings page calls Images "usually the largest type and the slowest to
  // scan"), and there is no walk here.

  var MODE_ASIS = 'asis', MODE_PRUNE = 'prune', MODE_ROLLUP = 'rollup';
  var MODES = [
    { key: MODE_ASIS,   label: 'Redundant parents: leave as they are' },
    { key: MODE_PRUNE,  label: 'Redundant parents: prune' },
    { key: MODE_ROLLUP, label: 'Redundant parents: roll up' },
  ];
  var _mode = MODE_ASIS;

  // Not offered where that plugin is already doing it on every save: the dropdown
  // would be choosing between two operations it is about to overrule.
  function redundancyOffered() { return !!_npt && !_npt.autoMode && !!_graph; }

  // ── Styles ────────────────────────────────────────────────────────────────

  var CSS =
    // Kept literally identical to the sibling plugins' CSS wherever the dialogs
    // overlap, down to the hex values. They are separate strings because the plugins
    // share no module, not because they are meant to look different - and two of them
    // did drift, from #202b33 to #30404d, because nothing compared them.
    // `.tests/style.test.js` pins the overlap. #202b33 is
    // Blueprint's dark-gray2, the step Stash's own page uses; every dim gray in these
    // dialogs was chosen against it - the log's #a7b6c2 and #a0b0bc - and they separate
    // better on it than on the lighter #30404d.
    '.tbc-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.tbc-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.tbc-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.tbc-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.tbc-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.tbc-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.tbc-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.tbc-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.tbc-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;' +
    'font-size:var(--gttx-fs-body,.8rem);line-height:1.35;min-height:14rem;}' +
    '.tbc-line{white-space:pre-wrap;word-break:break-word;}' +
    '.tbc-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    '.tbc-ERROR{color:var(--gttx-error,#ff7373);} .tbc-WARN{color:var(--gttx-highlight,#ffc107);} .tbc-TAG{color:var(--gttx-good,#84d68a);}' +
    '.tbc-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.tbc-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.tbc-foot button{margin-right:.5rem;}' +
    '.tbc-selall{margin-left:auto;}' +
    // **`!important`, because a hidden utility that loses a cascade is not one.** Every
    // one of these rules is a single class, so the last one written wins - and this one
    // is written before the strips and rows that set their own `display`. A `-hidden` on
    // one of those did nothing at all, which is how Find & Replace shipped a row that
    // stayed on screen with the checkbox that reveals it switched off.
    '.tbc-hidden{display:none !important;}' +
    // ── The picker's own two panes ──────────────────────────────────────────
    //
    // A fixed `height` rather than the shared `max-height` alone: ticking a checkbox
    // changes the Add button's caption and the counters, and a content-sized modal
    // would resize under the pointer between two ticks. This is the modifier pattern
    // CustomFieldsBulkEditor established - a class beside the pinned rule,
    // never an edit to what the other plugins share - and the same 88vh, because two
    // plugins defining `.tall` differently is exactly the drift `style` exists to stop.
    '.tbc-modal.tbc-tall{height:88vh;}' +
    // `.tbc-cols` rather than `.tbc-panes`: CustomFieldsBulkEditor already has a
    // `.panes` and it is a different layout (padded, `flex: 2 1 auto`, no divider). A
    // name two plugins share has to mean the same thing in both.
    '.tbc-cols{flex:1 1 auto;display:flex;min-height:0;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.tbc-pane{overflow:auto;padding:.5rem 0;}' +
    // The bundle list holds one line each; the tag list holds everything. A quarter
    // and three quarters, rather than the third the two panes started at - the tag
    // pane is where the columns below have to fit.
    '.tbc-pane-bundles{flex:0 0 24%;border-right:1px solid var(--gttx-border,#394b59);}' +
    '.tbc-pane-tags{flex:1 1 auto;}' +
    // Native CSS multi-column, with the pane as the scroll container and the list
    // inside it left at auto height: that is what makes the browser *balance* the
    // rows across however many columns fit, rather than laying out one tall column
    // and overflowing sideways. `column-width` is a minimum - the browser widens the
    // columns to fill the pane - so a wide modal gets fewer, wider columns and a
    // narrow one gets a single column, with no breakpoint of ours to maintain.
    '.tbc-taglist{column-width:20rem;column-gap:1.5rem;padding:0 1rem;}' +
    '.tbc-empty{padding:.5rem 1rem;color:var(--gttx-dim,#a0b0bc);}' +
    // The name on a line of its own, what the bundle holds and its trash can under it: beside a button the name was left a
    // few characters a line, and broke inside its words (seen 2026-12-13).
    '.tbc-bundle{display:flex;flex-wrap:wrap;align-items:center;gap:.15rem .5rem;padding:.35rem 1rem;' +
    'cursor:pointer;border-left:3px solid transparent;}' +
    '.tbc-bundle:hover{background:var(--gttx-raised,#3c4f5d);}' +
    '.tbc-bundle-on{background:var(--gttx-chosen,#404346);border-left-color:var(--gttx-accent,#7cc4ff);}' +
    '.tbc-bundle-name{flex:1 1 100%;word-break:break-word;}' +
    '.tbc-bundle-meta{flex:1 1 auto;color:var(--gttx-dim,#a0b0bc);font-size:var(--gttx-fs-body,.8rem);white-space:nowrap;}' +
    '.tbc-bundle-drop{flex:0 0 auto;padding:.05rem .4rem;line-height:1.3;}' +
    // `break-inside:avoid` is what keeps a row from being split across two columns.
    '.tbc-tagrow{display:flex;align-items:flex-start;gap:8px;padding:3px 4px;margin:0;line-height:20px;' +
    'cursor:pointer;break-inside:avoid;-webkit-column-break-inside:avoid;}' +
    // A long tag name with no space in it overran its column and printed over the
    // next one. Two rules are needed and neither works alone: a flex item will not
    // shrink below the width of its longest *word* unless `min-width:0` releases
    // that floor, and once released the word still needs permission to break
    // mid-word, which only `overflow-wrap:anywhere` gives (`break-word` leaves the
    // item's min-content contribution unchanged, so the column stays too wide).
    // A column box does not clip, so anything that overflows lands on its neighbor.
    '.tbc-tagname,.tbc-have-mark{min-width:0;overflow-wrap:anywhere;word-break:break-word;}' +
    '.tbc-tagname{flex:1 1 auto;}' +
    // Same floor on the row itself: without it the row refuses to be narrower than
    // its widest child and pushes past the column edge before the children are ever
    // asked to wrap.
    // ...but the checkbox is the one child that must not shrink with it: releasing
    // its floor without pinning its basis lets a narrow column squash the box itself.
    '.tbc-tagrow>*{min-width:0;}' +
    '.tbc-tagrow input{flex:0 0 auto;width:13px;height:13px;margin:4px 0 0;}' +
    '.tbc-tagrow:hover{background:var(--gttx-raised,#3c4f5d);}' +
    '.tbc-tagrow-fixed{cursor:default;color:var(--gttx-dim,#a0b0bc);}' +
    '.tbc-tagrow-fixed:hover{background:none;}' +
    '.tbc-have-mark{font-size:var(--gttx-fs-body,.8rem);color:var(--gttx-dim,#a0b0bc);}' +
    // ── One color per reason a box is in the state it is in ────────────────
    //
    // Five states, and the two axes are independent: *ticked* says whether the tag
    // will end up on the entity, and *color* says who decided. Stash's blue is the
    // only one that means "you decided, and it is on"; everything else is the plugin
    // or the entity answering for it.
    //
    //   add     blue,  ticked, live    - you picked it
    //   off     red,   clear,  live    - you unpicked it
    //   rolled  orange, ticked, fixed   - Roll-Up implies it, so it goes on regardless
    //   pruned  gray,  clear,  fixed   - Prune found it redundant
    //   have    gray,  ticked, fixed   - the entity already carries it
    //
    // `accent-color` is the whole mechanism: one property, the browser's own
    // checkbox, no rebuilt control. It is muted on a disabled box, which is the
    // effect wanted anyway - the three fixed states are meant to read as quieter
    // than the two live ones.
    '.tbc-tag-off input{accent-color:var(--gttx-error,#ff7373);}' +
    '.tbc-tag-have input,.tbc-tag-pruned input,.tbc-tag-gone input{accent-color:var(--gttx-dim,#a0b0bc);}' +
    '.tbc-tag-rolled input{accent-color:var(--gttx-highlight,#ffc107);}' +
    '.tbc-tag-rolled,.tbc-tag-rolled .tbc-have-mark{color:var(--gttx-highlight,#ffc107);}' +
    // The redundancy mode, in the footer beside Add - the control that decides what
    // one press covers, the same place CustomFieldsBulkEditor puts its "Apply to".
    '.tbc-mode{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);' +
    'border-radius:3px;padding:.1rem .35rem;font-size:var(--gttx-fs-strong,.85rem);max-width:100%;}' +
    // Highlighted while it is set to something, the same highlight the rolled-up rows wear
    // and the same rule the repo's buttons follow: this is the control that makes
    // the press add or drop a tag the bundle did not name. A <select> has no
    // Bootstrap variant to borrow, so the color has to be written.
    '.tbc-mode-on{border-color:var(--gttx-highlight,#ffc107);color:var(--gttx-highlight,#ffc107);}' +
    // Stash's own .sub-heading is white-space: normal, so this plugin's description
    // would collapse into one paragraph. Scoped to the group we marked, never to
    // .sub-heading at large: another plugin's description is not ours to reflow.
    '.tbc-own-group .sub-heading{white-space:pre-wrap;}' +
    '.tbc-own-group .sub-heading .tbc-p{margin:0 0 .35em;}' +
    '.tbc-own-group .sub-heading .tbc-p:last-child{margin-bottom:0;}' +
    // The box a tag's tooltip opens instead of the browser's own, which cannot hold a
    // picture. Fixed to the viewport and placed from the node, because the logs these
    // open over are `overflow:auto` boxes that would clip a positioned child against
    // their own top edge. `pointer-events:none` is load-bearing: a box that took the
    // pointer would fire mouseleave on the node, close, hand the pointer back and
    // reopen. Unprefixed, like the Reload UI button's id: the plugins all draw this one
    // box and it belongs to none of them.
    '.gttx-tipbox{display:none;position:fixed;left:0;top:0;z-index:2010;' +
    'width:20rem;max-width:90vw;padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);' +
    'border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;' +
    'white-space:pre-wrap;pointer-events:none;text-align:left;font-family:inherit;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-tipbox.gttx-tip-open{display:block;}' +
    '.gttx-tipbox img{display:block;width:100%;max-height:14rem;object-fit:contain;' +
    'margin-bottom:.4rem;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    // A per-setting description shows its first paragraph and hides the rest in a
    // tooltip. The mark is the only thing saying there is one - a hover that opens with
    // no invitation is a hover nobody makes. Built rather than borrowed: a native
    // `title` opens below-right of the pointer, exactly where the arrow sits, so its
    // first line arrives half covered, and its size cannot be reached from CSS.
    //
    // These rules are shared with the sibling plugins and `.tests/style.test.js`
    // compares them with the prefix stripped: keep them byte-identical, or change them
    // all together.
    '.tbc-tipped{position:relative;}' +
    '.tbc-tip{margin-left:.35rem;cursor:pointer;opacity:.65;font-style:normal;' +
    'font-size:1.05em;}' +
    '.tbc-tip:hover,.tbc-tip:focus{opacity:1;outline:none;}' +
    // pointer-events:none is load-bearing, not tidiness. Opened from the setting's
    // name the box lands over the h3, so a box that took the pointer would fire
    // mouseleave on the name, close, hand the pointer back to the name, and reopen -
    // a flicker loop for as long as it is hovered.
    '.tbc-tipbox{display:none;position:absolute;left:0;bottom:calc(100% + .35rem);' +
    'z-index:1500;width:max-content;max-width:100%;padding:.5rem .65rem;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;' +
    'font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.tbc-tipped.tbc-tip-open .tbc-tipbox{display:block;}' +
    // The group description sits in the group header, outside the <Collapse>, so it is
    // on screen at whatever size whether the group is expanded or not. Hiding all but
    // the first paragraph is the only thing that shortens it.
    '.tbc-desc-collapsed .tbc-p:not(:first-child){display:none;}' +
    '.tbc-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    // Our own row under the tab strip, for the detail pages that render no action row
    // (Scene, Gallery, and Image if it is the same). This is the one container the
    // plugin creates itself, so there is no neighbor to measure a gap off and none of
    // `applyButtonSpacing`'s branches apply - the row spaces its own children instead,
    // which is the `column-gap` case that helper already knows to keep its hands off.
    '.tbc-src-row{display:flex;flex-wrap:wrap;column-gap:.5rem;row-gap:.25rem;' +
    'margin:.5rem 0;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── Putting tags into the edit form ───────────────────────────────────────
  //
  // Stash's edit forms do not render their tag list from `formik.values.tag_ids` -
  // `useTagsEdit()` keeps its own copy and calls `setFieldValue` as a side effect - so
  // writing to formik alone would enable Save while leaving the visible chips stale.
  // Going through the control's own `onSelect` does both, and does exactly what a user
  // picking from the dropdown does, which is what makes this portable across six
  // different edit panels without knowing how any of them is wired.
  //
  // The same capture MergePerformerTagsToScenes and PropagateTagsAndPerformers both
  // use, keyed by this plugin's own six-type route rather than by a scene id.
  var _captures = [];
  var CAPTURE_LIMIT = 10;
  var _patchInstalled = false;

  function captureSelect(props) {
    if (!props || !props.isMulti || typeof props.onSelect !== 'function') return;
    var rt = currentRoute();
    _captures.push({ props: props, type: rt && rt.type, id: rt && rt.id, values: props.values || [] });
    if (_captures.length > CAPTURE_LIMIT) _captures.shift();
  }

  // Patches have to be registered before the components they target first render, so
  // this runs at script load; the load-event retry below only covers Stash setting
  // window.PluginApi later than usual.
  function installTagSelectPatch() {
    var api = window.PluginApi;
    if (!api || !api.patch || typeof api.patch.before !== 'function') return false;
    try {
      // A before-patch returns the argument list for the real render, so returning
      // props untouched makes this a pure observer.
      api.patch.before('TagSelect', function (props) { captureSelect(props); return [props]; });
      _patchInstalled = true;
      return true;
    } catch (e) {
      console.warn('[tbc] could not patch TagSelect:', e);
      return false;
    }
  }

  // COMPAT: a Stash with no PluginApi component patching, older than the 0.31.0 this plugin
  // requires (since TBC 0.0.1); remove when never on its own: Stash does not enforce the floor.
  var _warnedNoPatch = false;
  function warnNoPatchOnce() {
    if (_patchInstalled || _warnedNoPatch) return;
    _warnedNoPatch = true;
    console.warn('[tbc] this Stash does not expose PluginApi component patching, so there ' +
      'is no way to put tags into an edit form. The "📋Tags..." button is not shown. ' +
      '"⮺ Tags" still works, and the bundles are waiting for a Stash that can paste them.');
  }

  // Which capture is the control in front of the user: ᝯㄝₓ Core's rule, because getting
  // it wrong is silent in both directions - the wrong control is pasted into, or the right
  // one is read stale after a hand edit. See `pickControl`.
  function findControl(type, id, expectedIds) {
    return pickControl(_captures, function (c) {
      return c.type === type && c.id === id;
    }, expectedIds);
  }

  var _pasted = { type: null, id: null, ids: null, print: null };

  // One control across its renders: its prop names and their plain values, the selection
  // left out. A box the form draws again keeps it; another multi-select drawn on the page
  // - a filter's, a marker form's - differs in it.
  // ponytail: a stranger with the very same props would pass for the form's box; read the
  // box's place in the page if one ever does.
  function printOf(props) {
    return Object.keys(props || {}).sort().map(function (k) {
      var v = props[k];
      if (k === 'values' || k === 'ids') return k;
      return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? k + '=' + v : k;
    }).join('|');
  }

  // What the form is holding right now, which is what a paste is diffed against and
  // what the picker grays out. **The form, never the server**: it reflects a tag the
  // user has just added or removed by hand without saving, which is precisely the state
  // someone pasting into an open editor is in.
  //
  // Returns null where there is no control at all, which the caller reads as "open the
  // Edit tab first" rather than as an empty entity - the two are different facts and
  // conflating them would hide a placement failure behind a normal-looking no-op.
  function formTagIds(type, id) {
    var control = currentControl(type, id);
    if (!control) return null;
    return (control.values || []).map(function (t) { return String(t.id); });
  }

  // The one writer into the form, so an Add and an Undo cannot disagree about what
  // "put this list in the box" means.
  function setFormTags(control, type, id, values) {
    control.props.onSelect(values);
    control.values = values;
    _pasted = { type: type, id: id, ids: values.map(function (t) { return String(t.id); }), print: printOf(control.props) };
  }

  // The paste remembered is what recognises the form's box among the page's captures - until
  // the box itself, drawn last and holding none of it, says the user took it all out by hand.
  // Then it is forgotten, or an older capture still holding it would be read, and written
  // through, as the box: the tags taken out would come back with the next Add.
  function currentControl(type, id) {
    var expected = (_pasted.type === type && _pasted.id === id) ? _pasted.ids : null;
    if (expected) {
      var newest = findControl(type, id, null);
      if (newest && printOf(newest.props) === _pasted.print && !(newest.values || []).some(function (t) {
        return expected.indexOf(String(t.id)) !== -1;
      })) {
        _pasted = { type: null, id: null, ids: null, print: null };
        return newest;
      }
    }
    return findControl(type, id, expected);
  }

  // The staged item's shape mirrors what MergePerformerTagsToScenes has working live:
  // `aliases` and `image_path` empty rather than omitted, on the chance the control's
  // renderer expects the keys to exist even when there is nothing in them.
  //
  // **The diff lives in `picked()`, not here**: it reads the same live control through the
  // same `findControl`, on the same press, and two filters over one list are two places to
  // be right about a rule that has one answer. This appends what it is handed.
  //
  // Returns what the box held *before*, which is the whole of this plugin's undo: it
  // issues no mutation, so taking a paste back is handing the control the exact list
  // it had. A snapshot rather than a diff - the user may edit the box by hand between
  // two presses, and a diff would have to guess which of those edits were ours.
  function pasteTags(type, id, tags) {
    var control = currentControl(type, id);
    if (!control) throw new Error('could not find the tag box - open the Edit tab first');
    var before = (control.values || []).slice();
    var added = tags.map(function (t) {
      return { id: String(t.id), name: t.name, aliases: [], image_path: null };
    });
    if (!added.length) return null;
    setFormTags(control, type, id, before.concat(added));
    return { added: added.length, before: before };
  }

  // ── Copying a bundle ──────────────────────────────────────────────────────

  function tagQueryFor(type) {
    var e = ENTITIES[type];
    return 'query TBCEntityTags($id: ID!) { ' + e.one + '(id: $id) { id ' + e.fields +
      ' tags { id name } } }';
  }

  // The name for the head and the log lines, read by id. Behind the dialog rather
  // than in front of it: the press opens on the route's label alone, so a round trip
  // never sits between the click and the modal. Resolves to null on a failure - a
  // dialog that cannot name its scope keeps the label it opened with.
  function scopeName(type, id) {
    var e = ENTITIES[type];
    if (!e) return Promise.resolve(null);
    // `tagQueryFor` rather than a query of its own: it already reads the fields a
    // label is built from, and the tags it also brings back cost one entity's worth
    // of rows on a read nothing is waiting for.
    return gqlRequest(tagQueryFor(type), { id: String(id) }).then(function (data) {
      var ent = data && data[e.one];
      return ent ? entityLabel(type, ent, id) : null;
    }, function () { return null; });
  }

  function copyBundle(type, id) {
    var e = ENTITIES[type];
    return gqlRequest(tagQueryFor(type), { id: id }).then(function (data) {
      var ent = data && data[e.one];
      if (!ent) throw new Error('that ' + e.label + ' no longer exists');
      var tags = (ent.tags || []).map(function (t) {
        return { id: String(t.id), name: t.name || ('tag ' + t.id) };
      });
      if (!tags.length) return { count: 0 };
      var bundle = {
        v: 1,
        at: Date.now(),
        type: type,
        id: String(id),
        label: entityLabel(type, ent, id),
        tags: tags,
      };
      var list = pushBundle(bundle);
      if (!list) throw new Error('could not write to this browser storage');
      logToConsole('copied ' + plural(tags.length, 'tag') + ' from ' + bundle.label +
        ' - ' + plural(list.length, 'bundle') + ' on the clipboard');
      return { count: tags.length, kept: list.length };
    });
  }

  // ── The paste dialog ──────────────────────────────────────────────────────

  var _active = null;

  // The planner `prepare` hands back is a **snapshot** of the sibling's settings and
  // hierarchy, bound once so that `plan` can be synchronous - which is what lets a
  // checkbox re-plan on the tick rather than on a round trip. The cost of that trade is
  // that a dialog left open does not see a settings change, and this is what pays it.
  //
  // **`visibilitychange` rather than a timer.** Changing those settings means going to
  // Stash's settings page, which is a route: it cannot be done without leaving the
  // entity page in this tab, so the only way to do it with a dialog open is a second
  // tab - and coming back from one is exactly what this event is. A poll would ask a
  // question every few seconds that can only have changed while nobody was looking.
  //
  // `focus` is wired beside it for two Stash *windows* side by side, which the clipboard
  // is meant to be used across and where no tab is ever hidden. It costs one cached
  // answer per stray focus: `prepare` inside the sibling's own settings TTL resolves
  // without a query.
  function wireRefresh(run) {
    run._onShow = function () {
      if (document.hidden) return;
      run.refreshPlanner();
    };
    document.addEventListener('visibilitychange', run._onShow);
    if (window.addEventListener) window.addEventListener('focus', run._onShow);
  }

  function unwireRefresh(run) {
    if (run._onShow) {
      if (document.removeEventListener) {
        document.removeEventListener('visibilitychange', run._onShow);
      }
      if (window.removeEventListener) window.removeEventListener('focus', run._onShow);
    }
    run._onShow = null;
  }

  function openPaste(type, id, label) {
    if (_active) return _active;
    _active = new PasteRun(type, id, label);
    return _active;
  }

  function PasteRun(type, id, label) {
    this.type = type;
    this.id = String(id);
    this.scope = label;
    this.lines = [];
    this.selected = null;     // the bundle's `at`, which is its identity in the list
    this.checked = {};        // tag id -> true, for the selected bundle only
    this._undo = [];          // one snapshot of the form's tag list per Add
    injectStyle();
    this.build();
    // Escape clicks whichever of Close/Cancel the footer shows, so it can never reach a
    // hidden or disabled button; removed in `close()`.
    wireEscape(this, 'tbc');
    wireRefresh(this);
    this.render();
    // The hierarchy is only wanted for the hover text and the two redundancy modes,
    // neither of which the dialog needs to open. It is fetched behind the dialog and
    // the list is redrawn when it lands.
    var self = this;
    // Two reads, neither of which the dialog waits for: the hierarchy is ours and is
    // wanted for the hover text, and the planner is the sibling's. A `prepare` that
    // rejects is that plugin failing to read its own settings or hierarchy, which is
    // its problem to report - here it means only that the two modes stay shut.
    var api = nptApi();
    _npt = null;
    // Read afresh per dialog: a tag deleted or merged since the page loaded must show as gone.
    _graph = null;
    Promise.all([
      loadTagGraph(),
      api ? api.prepare({ entityType: this.type }).then(null, function () { return null; })
          : Promise.resolve(null),
      scopeName(this.type, this.id),
    ]).then(function (r) {
      if (_active !== self) return;
      _npt = r[1];
      if (r[2]) { self.scope = r[2]; self.setTitle(); }
      if (!r[0]) {
        self.log('WARN', 'the tag hierarchy could not be read, so Prune and Roll-Up are ' +
          'unavailable and a tag hover shows its name only');
      } else if (!nptPresent()) {
        self.log('INFO', 'Prune and Roll-Up are not offered: they are ' + NPT_NAME +
          '\'s operations, and it is not running on this page.');
      } else if (!api) {
        // COMPAT: a NormalizeParentTags older than 3.2.0, which publishes no `prepare` (since TBC
        // 0.5.0); remove when never on its own: that plugin is installed and upgraded separately.
        // Installed and running, but from before it published a planner. Naming the
        // version is the whole of the fix, and it is a fact about today rather than a
        // changelog: this dialog cannot compute those two operations itself any more.
        self.log('INFO', 'Prune and Roll-Up are not offered: they are computed by ' +
          NPT_NAME + ', and the copy running here is older than ' + NPT_API_MIN +
          ', which is the release that lets another plugin ask it.');
      } else if (!_npt) {
        self.log('WARN', NPT_NAME + ' could not answer, so Prune and Roll-Up are ' +
          'unavailable. Its own settings or hierarchy read failed - check the console.');
      }
      // Outside that chain on purpose: it is about what happens on Save, so it holds
      // whatever the dropdown is set to.
      self.checkAutoMode();
      self.render();
    });
  }

  // One expression for the head, because the scope it names is filled in behind the
  // open dialog: the press has only the route's `Scene [42]` to go on, and the name
  // arrives with the reads below.
  PasteRun.prototype.setTitle = function () {
    this.titleEl.textContent = PLUGIN_SHORT_NAME + ' - Paste Tags - ' + this.scope;
  };

  PasteRun.prototype.build = function () {
    var self = this;
    this.backdrop = el('div', 'tbc-backdrop');
    // `tbc-tall` is this plugin's own modifier on the shared modal: ticking a checkbox
    // changes the counters and the Add caption, and a content-sized dialog would resize
    // under the pointer between two ticks.
    this.modal = el('div', 'tbc-modal tbc-tall');

    var head = el('div', 'tbc-head');
    this.titleEl = el('div', 'tbc-title', '');
    this.setTitle();
    head.appendChild(this.titleEl);
    this.staleEl = el('div', 'tbc-stale tbc-hidden');
    head.appendChild(this.staleEl);
    // Not the siblings' backup warning, and that is the point rather than an omission:
    // this dialog writes nothing to the library, so telling the user to back up first
    // would be false. What replaces it is the sentence saying where the tags actually go.
    head.appendChild(el('div', 'tbc-note', 'Nothing is written to your library. The tags ' +
      'you add go into the tag box on the form behind this dialog, and Stash\'s own ' +
      'Save is what commits them - closing the form without saving leaves nothing behind.'));
    this.noteEl = el('div', 'tbc-warn');
    head.appendChild(this.noteEl);
    var foldPart1 = head.appendChild(el('div', 'tbc-legend', 'A bundle is named for the entity it was ' +
      'copied from, with its id in brackets. A box you can tick is blue when ' +
      'it is on and red when you have turned it off; a box you cannot tick says who ' +
      'decided instead - gray and ticked for a tag this ' +
      (ENTITIES[this.type] ? ENTITIES[this.type].label : 'entity') +
      ' already carries, gray and clear for one Prune found redundant, orange and ' +
      'ticked for one Roll-Up brings in. Hover a tag for its aliases, parents, ' +
      'children and description.'));
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(this.titleEl, [foldPart1], 'tbc');
    this.modal.appendChild(head);

    this.progressEl = el('div', 'tbc-progress');
    this.modal.appendChild(this.progressEl);

    var panes = el('div', 'tbc-cols');
    this.bundlesEl = el('div', 'tbc-pane tbc-pane-bundles');
    // The pane scrolls; the list inside it is what carries the columns, at auto
    // height, which is what makes the browser balance the rows across them.
    this.tagsPane = el('div', 'tbc-pane tbc-pane-tags');
    this.tagsEl = el('div', 'tbc-taglist');
    this.tagsPane.appendChild(this.tagsEl);
    panes.appendChild(this.bundlesEl);
    panes.appendChild(this.tagsPane);
    this.modal.appendChild(panes);

    this.logEl = el('div', 'tbc-log');
    this.modal.appendChild(this.logEl);

    var foot = el('div', 'tbc-foot');
    // Add leads, matching the siblings' harmonized footer order. The caption is
    // **Add**, not the siblings' Apply N Changes, for the reason CustomFieldsBulkEditor says
    // Apply: there is no plan above to proceed with - the press is the whole action.
    // Orange, not the footer's gray: it is the press that changes the form behind the
    // dialog, and it is the same color as the button that opened it.
    this.addBtn = button('Add');
    this.addBtn.className = 'btn ' + PASTE_BTN_VARIANT + ' btn-sm';
    this.addBtn.addEventListener('click', function () { self.add(); });
    // Beside Add, because it is the control deciding what one press covers - the same
    // place and the same reason as CustomFieldsBulkEditor's "Apply to".
    this.modeSel = C.dropdown('tbc-mode');
    MODES.forEach(function (m) {
      var opt = document.createElement('option');
      opt.value = m.key;
      opt.textContent = m.label;
      self.modeSel.appendChild(opt);
    });
    this.modeSel.value = _mode;
    this.modeSel.title = '# Prune drops a tag the entity will already imply through one ' +
      'of its descendants\nRoll-Up adds every ancestor of a tag you are adding. ' +
      'Either way nothing already on the entity is removed.';
    this.modeSel.addEventListener('change', function () {
      _mode = self.modeSel.value;
      self.render();
    });
    this.copyBtn = button('Copy Log');
    this.copyBtn.title = 'Copy every line of the log as plain text.';
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn = button('Save Log');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('tag-bundle-clipboard', self.lines.join('\n')); });
    this.undoBtn = button('Undo');
    this.undoBtn.addEventListener('click', function () { self.undo(); });
    this.closeBtn = button('Close');
    this.closeBtn.addEventListener('click', function () { self.close(); });
    // Declared so `wireEscape` can look for it without a special case; this dialog
    // has no mid-write state, so it is never shown.
    this.cancelBtn = null;
    foot.appendChild(this.addBtn);
    foot.appendChild(this.modeSel);
    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    foot.appendChild(this.closeBtn);
    foot.appendChild(this.undoBtn);
    foot.appendChild(this.copyBtn);
    foot.appendChild(this.saveLogBtn);
    // At the row's right end, as in the siblings' pick lists. Gray: they only move the
    // ticks, and Add is still the press that changes the form.
    this.unselAllBtn = button('Unselect All');
    this.unselAllBtn.className += ' tbc-selall';
    this.unselAllBtn.title = '# Untick every tag in the bundle that is not already on this entity';
    this.unselAllBtn.addEventListener('click', function () { self.tickAll(false); });
    this.selAllBtn = button('Select All');
    this.selAllBtn.title = '# Tick every tag in the bundle that is not already on this entity';
    this.selAllBtn.addEventListener('click', function () { self.tickAll(true); });
    foot.appendChild(this.unselAllBtn);
    foot.appendChild(this.selAllBtn);
    this.modal.appendChild(foot);

    this.backdrop.appendChild(this.modal);
    document.body.appendChild(this.backdrop);

    checkInstalledVersion(function (installed) {
      self.staleEl.className = 'tbc-stale';
      self.staleEl.textContent = '⚠ This page is still running ' + PLUGIN_SHORT_NAME +
        ' ' + PLUGIN_VERSION + ', but ' + installed + ' is installed. Press Ctrl+Shift+R ' +
        '(⌘+Shift+R on a Mac) to reload it: your browser has cached the older script.';
      staleReloadButton(self.staleEl);
      self.log('WARN', 'the running script is ' + PLUGIN_VERSION + ' and ' + installed +
        ' is installed - reload the page');
    });
  };

  // What that plugin says it will do on its own, the next time Stash saves an entity
  // of this type - which is the click this whole dialog defers to. Add a tag here,
  // press Save, and it rewrites the entity in the same breath. The siblings'
  // `checkSibling` warns about the same collision from the other side, where the write
  // is their own.
  //
  // Two things follow, and the second is the reason this is one method and not two:
  //
  //   - **The dropdown is not offered.** Choosing between Prune and Roll-Up for this
  //     paste is choosing between two operations that plugin is about to overrule
  //     anyway. It already has the answer, applied to every save rather than this one.
  //   - **The warning fires whatever the dropdown said**, because it is about the tags
  //     being added, not about how this dialog chose them.
  //
  // `autoMode` is asked rather than derived: it is 'prune', 'rollup' or null, and what
  // today is two toggles scoped by a per-type switch can become anything over there
  // without this line changing. That is the whole reason the API exists.
  PasteRun.prototype.checkAutoMode = function () {
    if (!_npt || !_npt.autoMode) return;
    var prune = _npt.autoMode === 'prune';
    var e = ENTITIES[this.type];
    this.log('INFO', NPT_NAME + ' is set to ' + (prune ? 'prune' : 'roll up') +
      ' ' + (e ? e.plural : 'entities of this type') + ' automatically, so when you ' +
      'press Save it will ' + (prune
        ? 'remove any tag added here that another tag on the same ' +
          (e ? e.label : 'entity') + ' already implies'
        : 'add every ancestor of the tags added here') +
      '. The redundancy choice below is not offered here for that reason - it is ' +
      'already being made, on every save.');
  };

  PasteRun.prototype.log = function (kind, message) {
    var line = '[' + kind + '] ' + message;
    this.lines.push(line);
    this.logEl.appendChild(idMarks(el('div', 'tbc-line tbc-' + kind, line)));
    while (this.logEl.childNodes.length > linesDrawn()) {
      this.logEl.removeChild(this.logEl.childNodes[0]);
    }
    this.logEl.scrollTop = this.logEl.scrollHeight;
  };

  PasteRun.prototype.copyLog = function () {
    var self = this;
    var orig = this.copyBtn.textContent;
    copyToClipboard(this.lines.join('\n'), function (ok) {
      holdWidth(self.copyBtn);
      self.copyBtn.textContent = ok ? 'Copied' : 'Failed';
      setTimeout(function () { self.copyBtn.textContent = orig; }, FLASH_MS);
    });
  };

  // What the sibling's settings actually change *here*: whether it is about to act on
  // its own, and what its filters do to this bundle. Everything else about those
  // settings is invisible from this dialog, so a change to it must not redraw the list.
  //
  // Taken over the whole bundle rather than the live selection, so that ticking a box
  // between two refreshes is not mistaken for a settings change.
  PasteRun.prototype.planSignature = function () {
    if (!_npt) return 'none';
    var ids = (this._bundle ? this._bundle.tags : []).map(function (t) { return String(t.id); });
    var self = this;
    return JSON.stringify([_npt.autoMode, ['prune', 'rollup'].map(function (m) {
      return _npt.plan({ mode: m, tagIds: ids, entityType: self.type });
    })]);
  };

  // Re-binds the planner, and redraws only if the answer moved. A refresh that changed
  // nothing must not disturb the list: it would reset the scroll position of a long one
  // every time the user glanced at another tab and came back.
  PasteRun.prototype.refreshPlanner = function () {
    var api = nptApi(), self = this;
    if (!api) return;
    var before = this.planSignature();
    api.prepare({ entityType: this.type }).then(function (p) {
      // A refresh that fails keeps the planner it had. Losing both modes because one
      // re-read timed out would be worse than being one settings change behind.
      if (_active !== self || !p) return;
      var was = _npt;
      _npt = p;
      if (self.planSignature() === before) return;
      self.log('INFO', NPT_NAME + '\'s settings changed; the list below has been ' +
        're-planned against them.');
      // Only where it moved: it names what will happen on Save, which is worth
      // repeating when the answer is new and noise when it is not.
      if (p.autoMode !== (was && was.autoMode)) self.checkAutoMode();
      self.render();
    }, function () {});
  };

  PasteRun.prototype.close = function () {
    unwireEscape(this);
    unwireRefresh(this);
    if (this.backdrop && this.backdrop.parentNode) {
      this.backdrop.parentNode.removeChild(this.backdrop);
    }
    if (_active === this) _active = null;
  };

  // Everything the dialog shows is derived from the clipboard and the captured control
  // on every render, rather than tracked: a paste changes what the form holds, dropping
  // a bundle changes the list, and re-deriving is shorter than keeping two views in
  // step. The clipboard is re-read here too, so a bundle copied in another tab while
  // this dialog was open appears the next time anything is clicked.
  PasteRun.prototype.render = function () {
    var self = this;
    var bundles = loadBundles().slice().reverse();   // newest first
    var have = formTagIds(this.type, this.id);
    var haveMap = {};
    (have || []).forEach(function (tid) { haveMap[tid] = true; });

    // A bundle another tab dropped, or pushed out, while this dialog showed it is kept as drawn,
    // ticks and all, until another is picked: Add pastes what is on screen, never a bundle the
    // list fell back to.
    // The same bundle copied again in another tab is replaced under a new time: it is still there,
    // so the selection follows it to its new place rather than calling it gone.
    if (this._bundle && this._bundle.at === this.selected && !bundles.some(function (b) { return b.at === self.selected; })) {
      var again = bundles.filter(function (b) { return bundleKey(b) === bundleKey(self._bundle); })[0];
      if (again) this.selected = again.at;
    }
    var held = this._bundle && this._bundle.at === this.selected &&
      !bundles.some(function (b) { return b.at === self.selected; }) ? this._bundle : null;
    if (this.selected != null && !held && !bundles.some(function (b) { return b.at === self.selected; })) {
      this.selected = null;
    }
    if (this.selected == null && bundles.length) {
      this.selected = bundles[0].at;
      this.checked = {};
    }

    this.bundlesEl.textContent = '';
    if (held) {
      var gone = el('div', 'tbc-bundle tbc-bundle-on');
      gone.appendChild(el('span', 'tbc-bundle-name', held.label));
      gone.appendChild(el('span', 'tbc-bundle-meta', plural(held.tags.length, 'tag') + ' · gone from the clipboard'));
      gone.title = '# Another tab took this bundle off the clipboard\nIt stays here, as you saw it, until you pick another.';
      this.bundlesEl.appendChild(gone);
    }
    if (!bundles.length && !held) {
      this.bundlesEl.appendChild(el('div', 'tbc-empty', 'The clipboard is empty. Press ' +
        '"⮺ Tags" on the detail view of any Scene, Image, Gallery, Performer, Studio ' +
        'or Group to put a bundle on it.'));
    }
    bundles.forEach(function (b) {
      var row = el('div', 'tbc-bundle' + (b.at === self.selected ? ' tbc-bundle-on' : ''));
      row.appendChild(el('span', 'tbc-bundle-name', b.label));
      row.appendChild(el('span', 'tbc-bundle-meta',
        plural(b.tags.length, 'tag') + ' · ' + ago(b.at)));
      // A trash can in a red button (the user, 2026-12-13: "Make the ✕ icon a trashcan icon instead, inside a red button"), drawn
      // as Find Duplicate URLs draws its own: the glyph is text, so Core's `pressTwice`, which swaps the caption, puts it back whole.
      var drop = button('🗑' + C.pressDots('tick'), 'tbc-bundle-drop');
      C.paintButton(drop, 'btn-danger');   // red: it deletes, and nothing brings the bundle back
      // The label is read out as it is; the tooltip is the same words in Core's form.
      drop.setAttribute('aria-label', 'Remove this bundle from the clipboard' + (C.asks('tick') ? ': asks for a second press' : ''));
      drop.title = '# Remove this bundle from the clipboard' + (C.asks('tick') ? '\nAsks for a second press.' : '');
      drop.addEventListener('click', function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        // Beside a row a press selects, and the bundle is in no Undo History: asked as a line's button is (Core's `pressTwice`;
        // the user, 2026-11-25: "(d) Ok").
        if (!C.pressTwice(self, drop, 'tick')) return;
        dropBundle(b.at);
        if (self.selected === b.at) { self.selected = null; self.checked = {}; }
        self.log('INFO', 'dropped ' + b.label + ' from the clipboard');
        self.render();
      });
      row.appendChild(drop);
      row.addEventListener('click', function () {
        if (self.selected === b.at) return;
        self.selected = b.at;
        self.checked = {};
        self.render();
      });
      self.bundlesEl.appendChild(row);
    });

    var bundle = held;
    for (var i = 0; i < bundles.length; i++) if (bundles[i].at === this.selected) bundle = bundles[i];

    this.tagsEl.textContent = '';
    this._bundle = bundle;
    this._rows = (bundle && have !== null) ? this.classify(bundle, haveMap) : [];

    if (!bundle) {
      this.tagsEl.appendChild(el('div', 'tbc-empty', 'Pick a bundle on the left.'));
    } else if (have === null) {
      // A missing control is its own fact, not an empty entity. It means the Edit tab
      // is not open - or that this plugin's guess about which container the button
      // belongs in put it somewhere the form is not.
      this.tagsEl.appendChild(el('div', 'tbc-empty', 'The tag box on this page has not ' +
        'been found. Open the Edit tab and reopen this dialog.'));
    } else if (!bundle.tags.length) {
      this.tagsEl.appendChild(el('div', 'tbc-empty', 'That bundle carries no tags.'));
    } else {
      this._rows.forEach(function (r) { self.tagsEl.appendChild(self.tagRow(r)); });
    }

    // Each is held back when it would change nothing: every box already ticked, or none.
    var own = this.ownRows();
    this.selAllBtn.disabled = own.every(function (r) { return self.checked[r.key] !== false; });
    this.unselAllBtn.disabled = own.every(function (r) { return self.checked[r.key] === false; });

    this.modeSel.value = _mode;
    // Hidden rather than disabled where the sibling is absent: a one-option select is
    // noise, and the log line below is what answers "where did Prune go".
    this.modeSel.className = 'tbc-mode' +
      ((_npt && !_npt.autoMode) ? '' : ' tbc-hidden') +
      (redundancyOffered() && _mode !== MODE_ASIS ? ' tbc-mode-on' : '');
    this.modeSel.disabled = !redundancyOffered();
    this._counts = { bundles: bundles.length, noForm: !!bundle && have === null };
    this.updateCounts();
  };

  // ── What state each tag is in, and why ────────────────────────────────────
  //
  // Five states over two independent facts - will the tag end up on the entity, and
  // who decided. `add` and `off` are the user's and stay live; `have`, `pruned` and
  // `rolled` are decided for them and are fixed.
  //
  // Recomputed on every tick of a checkbox, because Prune and Roll-Up are defined
  // against *the current selection*: unticking one tag can make its parent stop being
  // redundant, and that has to show immediately rather than at the press.
  //
  // Neither mode ever removes a tag the entity already carries. Prune only declines to
  // *add* one, which is what keeps this plugin additive - the sibling that removes
  // them is NormalizeParentTags, with a review dialog and an Undo that reaches the
  // library.
  PasteRun.prototype.classify = function (bundle, haveMap) {
    var self = this;
    var rows = [], byId = {};

    function put(tag, state) {
      var key = String(tag.id);
      if (byId[key]) return byId[key];
      var row = { tag: tag, state: state, key: key };
      byId[key] = row;
      rows.push(row);
      return row;
    }

    bundle.tags.forEach(function (t) {
      var key = String(t.id);
      // A tag deleted or merged since the copy: its id would fail the Save, hand edits and all.
      // A merge leaves its name as an alias of the tag it went into, so the one tag answering
      // to the name stands in for it; none, or two, and it is listed and not added.
      if (_graph && !_graph.byId[key]) {
        var heir = tagsAnswering(t.name);
        if (heir.length !== 1) { put(t, 'gone'); return; }
        t = { id: heir[0].id, name: heir[0].name, was: t.name };
        key = String(t.id);
      }
      if (haveMap[key]) put(t, 'have');
      else put(t, self.checked[key] === false ? 'off' : 'add');
    });

    // Held at `asis` while the hierarchy is unread, and wherever the sibling that owns
    // these two operations is not on the page: there is nothing to be redundant
    // against, and guessing would be worse than the mode simply not applying.
    var mode = redundancyOffered() ? _mode : MODE_ASIS;
    var live = rows.filter(function (r) { return r.state === 'add'; });

    if (mode === MODE_PRUNE) {
      // Planned against everything the entity will carry - its own tags and the ones
      // being added - because that is what makes a parent redundant. Only the *live*
      // rows are then acted on: nothing here ever takes a tag off the target, so a
      // tag it already has appearing in `remove` is that plugin's answer to a
      // question this dialog is not asking.
      var eventual = [];
      for (var k in haveMap) if (hasOwn(haveMap, k)) eventual.push(k);
      live.forEach(function (r) { eventual.push(r.key); });
      var p = _npt.plan({ mode: 'prune', tagIds: eventual, entityType: self.type }) ||
        { remove: [], 'protected': {} };
      var drop = {};
      (p.remove || []).forEach(function (id) { drop[String(id)] = true; });
      live.forEach(function (r) {
        if (drop[r.key]) { r.state = 'pruned'; return; }
        var why = p['protected'][r.key];
        if (why) {
          r.protect = NPT_NAME + ' never removes this tag (' + why + '), so Prune ' +
            'leaves it in place.';
        }
      });
    } else if (mode === MODE_ROLLUP) {
      // Only the tags going *on* are rolled up. An ancestor of something the target
      // already carries is that plugin's business on the next save, not this paste's.
      var liveIds = live.map(function (r) { return r.key; }), onList = {};
      liveIds.forEach(function (id) { onList[id] = true; });
      var up = _npt.plan({ mode: 'rollup', tagIds: liveIds, entityType: self.type }) ||
        { implied: {}, 'protected': {} };
      for (var a in up.implied) {
        if (!hasOwn(up.implied, a) || onList[a]) continue;
        var known = _graph.byId[a];
        if (!known) continue;
        var existing = byId[a];
        // An ancestor the entity already carries reads as already-there, whether it
        // was in the bundle or is only on this list because Roll-Up reached it:
        // already-on-target wins over rolled-up, and it is the truer of the two -
        // Roll-Up has nothing to add where the tag is already on. It wins over
        // protected too, which is why this is decided here rather than read off the
        // plan: that plugin has no way of knowing what the target already holds.
        if (haveMap[a]) { if (!existing) put({ id: a, name: known.name }, 'have'); continue; }
        var block = up['protected'][a];
        if (block) {
          // Protected from being added: it is not rolled up, and if it is not in the
          // bundle it is not listed at all - a row for a tag nothing will do anything
          // with is noise.
          if (existing) existing.protect = NPT_NAME + ' never adds this tag (' + block +
            '), so Roll-Up leaves it out.';
          continue;
        }
        // Roll-Up overrides an unticked box on purpose: the ancestor is implied by
        // a tag that *is* going on, so leaving it out would not honor the mode.
        if (existing) existing.state = 'rolled';
        else put({ id: a, name: known.name }, 'rolled');
      }
    }

    // The user's order: what you can still change first (on, then off), then what was
    // decided for you (Prune/Roll-Up, then already-there). Within a group, Stash's own
    // sort, so a list here reads like a list anywhere else in the app.
    var rank = { add: 0, off: 1, rolled: 2, pruned: 2, have: 3, gone: 4 };
    rows.sort(function (a, b) {
      var d = rank[a.state] - rank[b.state];
      if (d) return d;
      var ka = sortKey(a.tag), kb = sortKey(b.tag);
      return ka < kb ? -1 : (ka > kb ? 1 : 0);
    });
    return rows;
  };

  var STATE_CLASS = {
    add: 'tbc-tag-add', off: 'tbc-tag-off', have: 'tbc-tag-have',
    pruned: 'tbc-tag-pruned', rolled: 'tbc-tag-rolled', gone: 'tbc-tag-gone',
  };
  var TICKED = { add: true, have: true, rolled: true };
  var LIVE   = { add: true, off: true };

  PasteRun.prototype.stateMark = function (state) {
    var what = ENTITIES[this.type] ? ENTITIES[this.type].label : 'entity';
    if (state === 'have') return 'already on this ' + what;
    if (state === 'pruned') return 'pruned';
    if (state === 'rolled') return 'rolled up';
    if (state === 'gone') return 'no longer a tag - not added';
    return null;
  };

  PasteRun.prototype.tagRow = function (r) {
    var self = this;
    var live = !!LIVE[r.state];
    var row = el('label', 'tbc-tagrow ' + STATE_CLASS[r.state] +
      (live ? '' : ' tbc-tagrow-fixed'));
    // Through `tagTip`, which draws it as a `title` and reopens it as a box with the tag's
    // picture above it - which for a list of names being ticked one by one is often the
    // fastest way to tell two of them apart.
    tagTip(row, r.tag.id, tagTitle(r.tag) + (r.protect ? '\n\n' + r.protect : ''));
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.disabled = !live;
    box.checked = !!TICKED[r.state];
    if (live) {
      box.addEventListener('change', function () {
        self.checked[r.key] = !!box.checked;
        // A full render, not just the counters: Prune and Roll-Up both depend on this
        // box, so its neighbors' states and the list's order can change with it.
        self.render();
      });
    }
    row.appendChild(box);
    row.appendChild(tagDecor(el('span', 'tbc-tagname', r.tag.name), r.tag.id));
    if (r.tag.was) row.appendChild(el('span', 'tbc-have-mark', 'in place of "' + r.tag.was + '", merged into it'));
    var mark = this.stateMark(r.state);
    if (mark) row.appendChild(el('span', 'tbc-have-mark', mark));
    return row;
  };

  // The bundle's own tags the user decides on: not the ones the entity already has, and
  // not the ancestors Roll-Up brings, which follow their descendants' ticks. A pruned
  // tag is one of them - its tick still says whether it is wanted.
  PasteRun.prototype.ownRows = function () {
    return (this._rows || []).filter(function (r) {
      return r.state === 'add' || r.state === 'off' || r.state === 'pruned';
    });
  };

  PasteRun.prototype.tickAll = function (on) {
    var self = this;
    this.ownRows().forEach(function (r) { self.checked[r.key] = on; });
    this.render();
  };

  // What Add would put in the box: the live ticks and the tags Roll-Up brings with
  // them, in the order the list shows.
  //
  // **A missing control means nothing is pickable, not that the entity is empty.**
  // `formTagIds` returns null there, `classify` is never run, and `_rows` is empty -
  // where reading the null as "holds no tags" would offer every tag in the bundle,
  // fix nothing, and end in `pasteTags` throwing on the press, over a pane already
  // explaining the real problem.
  PasteRun.prototype.picked = function () {
    return (this._rows || []).filter(function (r) {
      return r.state === 'add' || r.state === 'rolled';
    }).map(function (r) { return r.tag; });
  };

  PasteRun.prototype.count = function (state) {
    var n = 0;
    (this._rows || []).forEach(function (r) { if (r.state === state) n++; });
    return n;
  };

  PasteRun.prototype.updateCounts = function () {
    var c = this._counts || { bundles: 0, noForm: false };
    var n = this.picked().length;
    var parts = [plural(c.bundles, 'bundle') + ' on the clipboard'];
    if (c.noForm) {
      // With no control found there is nothing to compare against, and printing
      // "0 tags already there" would read as an answer rather than as the absence of
      // one.
      parts.push('no tag box on this page to compare against');
    } else {
      parts.push(plural(n, 'tag') + ' to add');
      parts.push(plural(this.count('have'), 'tag') + ' already there');
      var pruned = this.count('pruned');
      if (pruned) parts.push(plural(pruned, 'tag') + ' pruned');
      var rolled = this.count('rolled');
      if (rolled) parts.push(plural(rolled, 'tag') + ' rolled up');
      var gone = this.count('gone');
      if (gone) parts.push(plural(gone, 'tag') + ' no longer a tag');
    }
    this.progressEl.textContent = parts.join(' · ');
    this.addBtn.textContent = n ? ('Add ' + plural(n, 'tag')) : 'Add';
    this.addBtn.disabled = !n;
    this.undoBtn.disabled = !this._undo.length;
    // Green when nothing is left to add: an empty clipboard, no bundle picked, every
    // tag already there, or an Add that has landed. Undo does not take the green away -
    // it is an offer, not something waiting on the user. A missing tag box stays gray:
    // that says "something is wrong", not "nothing to do".
    this.closeBtn.className = 'btn ' + (n || c.noForm ? 'btn-secondary' : 'btn-success') + ' btn-sm';
  };

  PasteRun.prototype.add = function () {
    // Re-derived before the selection is read, not after: the diff is against the form
    // **at the press**, and the box may have been hand-edited since the list was drawn.
    // `render()` is the only thing that reads the control, so re-entering it is what
    // keeps one answer rather than a second copy of the rule here.
    this.render();
    var picked = this.picked();
    if (!picked.length) return;
    var names = picked.map(function (t) { return t.name; }).join(', ');
    try {
      var result = pasteTags(this.type, this.id, picked);
      this._undo.push(result.before);
      this.log('TAG', 'added ' + plural(result.added, 'tag') + ' to ' + this.scope +
        ': ' + names);
      this.log('INFO', 'they are in the form behind this dialog - press Save there to ' +
        'keep them.');
      logToConsole('pasted ' + plural(result.added, 'tag') + ' onto ' + this.scope +
        ' from ' + (this._bundle ? this._bundle.label : 'a bundle'));
    } catch (err) {
      this.log('ERROR', (err && err.message) || String(err));
      this.noteEl.textContent = (err && err.message) || String(err);
    }
    // Re-derived rather than adjusted: the pasted tags are now what the form holds, so
    // the same render that drew them as addable draws them as already there, and a
    // second Add is correctly a no-op.
    this.render();
  };

  // The undo the sibling dialogs cannot have, and the one this dialog can: they write
  // to the library and have to put a mutation back, while this one only ever handed a
  // list to a control, so taking it back is handing the earlier list over.
  //
  // It restores a *snapshot*, so a tag added by hand between two presses goes with it.
  // Said in the log rather than guarded against: reconstructing which of the box's
  // entries were the user's would be guessing, and the form's own Reset is behind this
  // if the snapshot is not what was wanted.
  PasteRun.prototype.undo = function () {
    var before = this._undo.pop();
    if (!before) return;
    var control = currentControl(this.type, this.id);
    if (!control) {
      this.log('ERROR', 'the tag box is no longer on this page, so there is nothing to ' +
        'put back - reopen the Edit tab');
      this.updateCounts();
      return;
    }
    setFormTags(control, this.type, this.id, before);
    this.log('INFO', 'undone - the tag box is back to the ' + plural(before.length, 'tag') +
      ' it held before that Add, including any you had added by hand since');
    logToConsole('undid a paste onto ' + this.scope);
    this.render();
  };

  // ── Is this script the one Stash has installed? ───────────────────────────
  //
  // "Reload plugins" re-reads the plugin folder on the server; it cannot replace a
  // script this page already fetched and executed. So the manifest can say one version
  // while the browser is still running the one before it, and every surface Stash
  // renders - the version beside the plugin name included - shows the new number,
  // because they all come from the manifest over GraphQL. Comparing the two is the
  // only way the script can notice it is the stale one. Core's `installedVersion`
  // resolves to null wherever the answer is unknown, and unknown is not a mismatch.
  function checkInstalledVersion(onMismatch) {
    C.installedVersion(PLUGIN_ID, 'TBCPluginVersion').then(function (installed) {
      if (!installed || installed === PLUGIN_VERSION) return;
      onMismatch(installed);
    });
  }

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // Core's `settingsPage`: the group found by our setting ids with the heading as
  // fallback, the description split and collapsed, each setting's detail behind a tip,
  // the stale-script banner read off the heading, and the README link. `tasks` is empty
  // because this plugin declares none, so no Settings - Tasks group shares our heading.
  var page = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'tbc', keys: ['a1MaxBundles'], tasks: [],
    readmeUrl: README_URL, readmeLabel: 'GTTx-TagBundleClipboard/README.md', injectStyle: injectStyle,
  });

  // Keyboard Shortcuts: the two key sequences, in a dialog of Core's, each box saying what clashes.
  var SHORTCUT_FIELDS = [
    { key: 'b1CopyKeys', label: 'Copy Tags Keys', text: true,
      tip: '# Copy Tags Keys\n' +
        'The keys that press **⮺ Tags**: one or two single keys, a space between, as Stash writes its own - "t c" is T, then C ' +
        'within a second.\n\n' +
        'Empty turns the shortcut off.\n' +
        '---\n' +
        'Nothing fires while you type in a box, or with Ctrl, Alt or Meta held. Change it where it clashes with another ' +
        'plugin\'s keys.',
      aside: function (v, boxes) { return keysProblem(v, boxes.b2PasteKeys && boxes.b2PasteKeys.value); } },
    { key: 'b2PasteKeys', label: 'Paste Tags Keys', text: true,
      tip: '# Paste Tags Keys\n' +
        'The keys that press **📋Tags...** on an Edit tab: one or two single keys, a space between - "t v" is T, then V ' +
        'within a second.\n\n' +
        'Empty turns the shortcut off.\n' +
        '---\n' +
        'In the dialog it opens, Enter presses **Add**.',
      aside: function (v, boxes) { return keysProblem(v, boxes.b1CopyKeys && boxes.b1CopyKeys.value); } },
  ];
  function shortcutSummary(s) {
    var said = function (k) { var ks = keysOf(s[k]); ks = ks === null ? keysOf(DEFAULTS[k]) : ks; return ks.length ? '"' + ks.join(' ') + '"' : 'off'; };
    return 'Copy ' + said('b1CopyKeys') + ', paste ' + said('b2PasteKeys') + '.';
  }
  var SHORTCUTS = C.settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'tbc', key: 'shortcuts', title: 'Keyboard Shortcuts',
    line: 'The keys that press ⮺ Tags and 📋Tags..., or none. Two settings, in a dialog.',
    fields: SHORTCUT_FIELDS, summary: shortcutSummary, settings: settings,
    load: function () { return loadSettings(); },
    saved: function (patch) { var c = settings(); for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; },
  });

  // Decoration in a settings panel, drawn on the same tick as the buttons.
  function settingsTick() {
    var group = page.group();
    page.decorate(group);
    if (group) SHORTCUTS.tick(group);
  }

  // ── Where a button goes ───────────────────────────────────────────────────
  //
  // Core's: the placement PropagateTagsAndPerformers spent six releases getting right against a live
  // Stash (`detailButtonContainer`, `insertBeforeImportantAction`); the reasoning is beside it there and in
  // the repo-root AGENTS.md under "Placing a manual button near Stash's own actions".

  // The detail view's button: Core's `detailButtonContainer` - the navbar where there is one, else
  // this plugin's own row under the tab strip - its reasoning beside it.
  var SRC_ROW_CLASS = 'tbc-src-row';

  function findCopyContainer() {
    return C.detailButtonContainer(SRC_ROW_CLASS);
  }

  // ── The two buttons ───────────────────────────────────────────────────────

  var COPY_BTN_ID  = 'tbc-copy-btn';
  var PASTE_BTN_ID = 'tbc-paste-btn';
  var BTN_CLASS    = 'tbc-btn';

  function clearButtons(id) {
    var node = document.getElementById(id);
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }

  // Deliberately not the shared `button()` helper: that carries `btn-sm`, sized for the
  // dialog's own footer. Stash's own Save/Delete and the sibling plugins' on-page
  // buttons all carry plain `btn btn-<variant>` with no size modifier, so a `btn-sm`
  // button beside them reads smaller in both height and font-size.
  //
  // No margin here on purpose: `applyButtonSpacing` sets them inline from the row's own
  // convention, and a Bootstrap `mx-*` class would outrank it. `align-self:flex-start`
  // opts the button out of a flex row's `align-items: stretch`, so it is the same height
  // whichever row it lands on.
  function buildButton(id, label, variant, title, onClick) {
    var btn = el('button', 'btn ' + variant + ' ' + BTN_CLASS, label);
    btn.type = 'button';
    btn.id = id;
    btn._coopOwner = PLUGIN_ID;  // read by `insertBeforeImportantAction`'s cross-plugin priority scan
    btn._tbcLabel = label;
    btn.title = title;
    btn.style = 'align-self:flex-start;';
    btn.addEventListener('click', function (event) {
      if (event && event.preventDefault) event.preventDefault();
      onClick(btn);
    });
    return btn;
  }

  function flash(btn, text) {
    holdWidth(btn);
    btn.textContent = text;
    setTimeout(function () { btn.textContent = btn._tbcLabel; }, FLASH_MS);
  }

  // An icon and one word, because these two sit in a row where every other button
  // spells out what it does to the whole library and these do neither - one reads an
  // entity, one opens a picker. The icons carry the direction: out to the clipboard,
  // back off it.
  //
  // **The repo's "..." convention applies to an icon caption too**, which was tried
  // the other way round for one release and taken back: the dots mark a caption whose
  // click asks before it acts, and an icon says what the button is about rather than
  // what pressing it commits to. So the paste button keeps them and the copy button
  // has none - it acts immediately and writes nothing.
  var COPY_LABEL  = '⮺ Tags';
  var PASTE_LABEL = '📋Tags...';

  function onCopy(btn) {
    var rt = currentRoute();
    if (!rt) return;
    btn.disabled = true;
    btn.textContent = 'Working…';
    copyBundle(rt.type, rt.id).then(function (r) {
      btn.disabled = false;
      // A tick and the count: "Copied 12 tags" is three times the width of the icon
      // caption it replaces, and the row moved under the pointer for the flash.
      flash(btn, r.count ? ('\u2713 ' + r.count) : 'None');
    }, function (err) {
      btn.disabled = false;
      btn.textContent = btn._tbcLabel;
      console.error('[tbc]', err);
      // Core's notice, not the browser's alert box (the user, 2026-11-03).
      C.notice(PLUGIN_SHORT_NAME, 'Copy Tags failed: ' + (err && err.message ? err.message : err));
    });
  }

  function onPaste(btn) {
    var rt = currentRoute();
    if (!rt) return;
    var e = ENTITIES[rt.type];
    // The dialog is its own feedback and it covers this button, so the caption is
    // restored immediately rather than flashed underneath a modal nobody can see.
    // The scope opens as the route names it, with no round trip between the press and
    // the dialog; `scopeName` fills the entity's own name in behind it.
    openPaste(rt.type, rt.id, e.label + ' [' + rt.id + ']');
  }

  // Both titles open with the words the caption gave up when it took an icon. A
  // pictogram says what a button is about only to someone who already knows; the
  // title is where that is spelled out, and it belongs on the first line rather than
  // buried in the sentence. The same shape as `tagTitle`: a heading, then the detail.
  function copyTitle() {
    return '# Copy Tags\nPut every tag on this entity onto the clipboard as one ' +
      'bundle, ready to paste onto another entity. Nothing is written and nothing ' +
      'is removed.\n\n' + keysLine('copy', '');
  }

  // ── Is there anything to copy? ────────────────────────────────────────────
  //
  // `⮺ Tags` is not drawn while the entity carries no tag - removed rather than
  // disabled, at the user's call over the repo's disabled-with-a-reason rule: a button
  // that can never act on this page is noise in the action row. The question is asked
  // with the click's own query, as the page of an entity is arrived at, and again after a
  // save that names it (`watchSaves`), which is what brings the button back once a save put
  // the first tag on - a save made anywhere on this page, a list's bulk edit included; a
  // change elsewhere is read on the next arrival. Not on a change to the page: during playback the page
  // changes all the time, and asking on each change was a query every two seconds. A
  // read that fails counts as tagged: the button shows and its click says what went
  // wrong. The answer lives per entity, not on the button, since the button may not
  // exist, and it stands while a re-probe is in flight - dropping it for the round trip
  // drew the button into the row and took it out again. Only a page with somewhere to
  // draw the button asks at all.
  var _copyState = {};   // `type:id` -> { empty, stale, probing }
  var _copyRoute = null; // the `type:id` the last tick was on

  function probeCopy(rt) {
    var key = rt.type + ':' + rt.id;
    var st = _copyState[key];
    if (st && (st.probing || !st.stale)) return;
    st = _copyState[key] = { empty: st ? st.empty : false, stale: false, probing: true };
    var e = ENTITIES[rt.type];
    gqlRequest(tagQueryFor(rt.type), { id: String(rt.id) }).then(function (data) {
      var ent = data && data[e.one];
      return ent ? (ent.tags || []).length === 0 : false;
    }, function () { return false; }).then(function (empty) {
      var was = st.empty;
      st.probing = false;
      st.empty = empty;
      if (was !== empty) tick();   // draw or remove now, not on the next second
    });
  }

  // And after anyone's write to an entity asked about - another plugin's, another tab's (the UI audit's F15, 2026-11-23).
  // Marked only: the next tick asks, so a save made in this tab - which `watchSaves` also hears, and ticks for - is asked once.
  if (typeof C.onWritten === 'function') C.onWritten(function (w) {
    Object.keys(_copyState).forEach(function (k) {
      if (w.ids.indexOf(k.slice(k.indexOf(':') + 1)) !== -1) _copyState[k].stale = true;
    });
  });

  function copyEmpty(rt) {
    var st = _copyState[rt.type + ':' + rt.id];
    return !!st && st.empty;
  }

  function pasteTitle() {
    return '# Paste Tags\nPick a bundle from the clipboard and choose which of its ' +
      'tags to add to the tag box on this form. Tags already here cannot be picked, ' +
      'and Stash\'s own Save is what commits what you add.\n\n' +
      keysLine('paste', ' It opens with the newest bundle picked, and Enter adds.');
  }

  // Reconciliation, not tracking: React can tear down and rebuild these rows on a
  // re-render, so there is nothing durable to track. Each tick rebuilds its opinion of
  // which buttons should exist from the route and the containers, and an id keeps a
  // re-render that kept ours from producing a second one.
  function buttonsTick() {
    var rt = currentRoute();
    if (!rt) {
      gate.once('route', 'not on a Scene/Image/Gallery/Performer/Studio/Group page');
      clearButtons(COPY_BTN_ID);
      clearButtons(PASTE_BTN_ID);
      return;
    }
    injectStyle();
    gate.once('route', 'on ' + ENTITIES[rt.type].label + ' [' + rt.id + ']');

    // The copy button, on the detail view.
    var copyBox = findCopyContainer();
    var copy = document.getElementById(COPY_BTN_ID);
    // Arriving at an entity's page asks again; staying on it does not.
    var here = rt.type + ':' + rt.id;
    if (here !== _copyRoute && _copyState[here]) _copyState[here].stale = true;
    _copyRoute = here;
    if (copyBox) probeCopy(rt);
    if (copyBox && copyEmpty(rt)) {
      gate.once('copy', ENTITIES[rt.type].label + ' [' + rt.id + ']' + ' carries no tags - "⮺ Tags" not shown');
      if (copy && copy.parentNode) copy.parentNode.removeChild(copy);
    } else if (!copyBox) {
      gate.once('copy', 'no detail button row or tab strip on ' + ENTITIES[rt.type].label +
        ' - "⮺ Tags" not shown');
      if (copy && copy.parentNode) copy.parentNode.removeChild(copy);
    } else {
      if (copy && (copy.parentNode !== copyBox || copy._tbcEntity !== rt.type + ':' + rt.id)) {
        copy.parentNode.removeChild(copy);
        copy = null;
      }
      if (copy && copy.title !== copyTitle()) copy.title = copyTitle();   // the keys may have changed
      if (!copy) {
        copy = buildButton(COPY_BTN_ID, COPY_LABEL, COPY_BTN_VARIANT, copyTitle(), onCopy);
        copy._tbcEntity = rt.type + ':' + rt.id;
        ensureRowSpacing(copyBox);
        insertBeforeImportantAction(copyBox, copy);
      }
      gate.once('copy', '"⮺ Tags" shown on ' + ENTITIES[rt.type].label + ' [' + rt.id + ']');
    }

    // The paste button, on the edit form. It needs somewhere to put the tags, so a
    // Stash with no component patching gets no button at all rather than one that
    // fails on click - there is nothing to degrade to here that would not be a
    // mutation, which is the one thing this plugin does not do.
    var paste = document.getElementById(PASTE_BTN_ID);
    if (!_patchInstalled) {
      warnNoPatchOnce();
      gate.once('paste', 'PluginApi component patching is unavailable - "📋Tags..." not shown');
      if (paste && paste.parentNode) paste.parentNode.removeChild(paste);
      return;
    }
    var editBox = findEditContainer();
    if (!editBox) {
      gate.once('paste', 'no edit form open on ' + ENTITIES[rt.type].label +
        ' - "📋Tags..." not shown');
      if (paste && paste.parentNode) paste.parentNode.removeChild(paste);
      return;
    }
    if (paste && (paste.parentNode !== editBox || paste._tbcEntity !== rt.type + ':' + rt.id)) {
      paste.parentNode.removeChild(paste);
      paste = null;
    }
    if (paste && paste.title !== pasteTitle()) paste.title = pasteTitle();
    if (!paste) {
      paste = buildButton(PASTE_BTN_ID, PASTE_LABEL, PASTE_BTN_VARIANT, pasteTitle(), onPaste);
      paste._tbcEntity = rt.type + ':' + rt.id;
      ensureRowSpacing(editBox);
      insertBeforeImportantAction(editBox, paste);
    }
    gate.once('paste', '"📋Tags..." shown on ' + ENTITIES[rt.type].label + ' [' + rt.id + ']');
  }

  // ── Wiring ────────────────────────────────────────────────────────────────
  //
  // One tick for both, on Core's page tick and its page changes (`mutations`): a button has
  // to land before the user can click it, and Stash's edit forms re-render on every keystroke.
  function tick() {
    try { settingsTick(); } catch (e) { console.error('[tbc] settings tick:', e); }
    try { buttonsTick(); } catch (e) { console.error('[tbc] buttons tick:', e); }
  }

  // A save that names the entity on screen - Stash's own form, or a sibling's bulk write
  // through the same `fetch` - is what can change whether it carries a tag: once it has
  // landed, the answer is asked again on the next tick.
  // One wrapper for the life of the page, under `__GTTx__`, handing each request to the newest
  // evaluation's handler: Stash's Reload plugins evaluates this script again, and a wrapper a run
  // stacked each time parsed every request once more and kept the old closure's state alive.
  function watchSaves() {
    var ns = window.__GTTx__ || (window.__GTTx__ = {});
    ns.tbcSaveSeen = onSave;
    if (ns.tbcSaveWrap) return;
    ns.tbcSaveWrap = true;
    var inner = window.fetch;
    window.fetch = function (url, opts) {
      var p = inner.apply(this, arguments);
      if (typeof ns.tbcSaveSeen === 'function') ns.tbcSaveSeen(p, opts);
      return p;
    };
  }
  function onSave(p, opts) {
    try {
      var req = opts && typeof opts.body === 'string' ? JSON.parse(opts.body) : null;
      var input = req && /^\s*mutation\b/.test(req.query || '') && req.variables && req.variables.input;
      var ids = input ? input.ids || (input.id != null ? [input.id] : []) : [];
      // Every entity it names that has been asked about, whatever page it was saved from.
      var named = ids.map(String);
      if (named.length) {
        p.then(function () {
          Object.keys(_copyState).forEach(function (k) {
            if (named.indexOf(k.slice(k.indexOf(':') + 1)) !== -1) _copyState[k].stale = true;
          });
          tick();
        }, function () {});
      }
    } catch (e) { /* a body that is not JSON is not a save */ }
  }

  // Keyboard shortcuts, in Stash's own two-key style: the Keyboard Shortcuts settings' keys - `t c` for
  // ⮺ Tags and `t v` for 📋Tags... unless set otherwise - and Enter for Add in the open dialog. Stash binds
  // nothing that starts with `t`; its `c c` (a cover from the player) and `v g` (grid view) start with the
  // defaults' second keys, so a key that completes ours, or an Enter Add takes, stops here and never
  // reaches Stash's handler (Mousetrap, on the document) - its keypress too; keys set otherwise are
  // checked against Stash's own in the dialog (`keysProblem`). Nothing fires while a box takes typing or
  // with Ctrl, Alt or Meta held. One listener for the life of the page, as `watchSaves`.
  var KEY_SEQUENCE_MS = 1000;   // Mousetrap's own wait for a sequence's next key
  var _keyT = 0, _keyPrev = '';
  var KEY_SETTINGS = { b1CopyKeys: 'copy', b2PasteKeys: 'paste' };
  // Stash's own shortcuts (its Mousetrap bindings, 0.31): a sequence that is one of them, or starts
  // with a single key of them, is said in the dialog - the first would take Stash's, the second fire it.
  var STASH_KEYS = ['a', 'c', 'e', 'f', 'g', 'h', 'i', 'k', 'm', 'n', 'o', 'q', 'r', 'u', '?', '/', '.', '+', '-', '`',
    'c c', 'c d', 'd d', 'g z', 'p n', 'p p', 'p r', 's a', 's i', 's n', 's s', 'v g', 'v l', 'v t', 'v w'];
  // A setting as keys: [] for off, null for something that is not one or two single keys.
  function keysOf(v) {
    var t = String(v == null ? '' : v).trim().toLowerCase();
    if (!t) return [];
    var ks = t.split(/\s+/);
    return ks.length <= 2 && ks.every(function (k) { return k.length === 1; }) ? ks : null;
  }
  // The keys in force for `which` ('copy' or 'paste'): the setting, or its default where it is not keys.
  function shortcut(which) {
    var k = which === 'copy' ? 'b1CopyKeys' : 'b2PasteKeys';
    var ks = keysOf(settings()[k]);
    return ks === null ? keysOf(DEFAULTS[k]) : ks;
  }
  function keysLine(which, more) {
    var ks = shortcut(which);
    if (!ks.length) return 'No keyboard shortcut: set one in Keyboard Shortcuts on this plugin\'s settings.';
    return 'Keys: ' + ks.join(' ').toUpperCase() + ' - press ' + ks.map(function (k) { return k.toUpperCase(); }).join(', then ') +
      ', outside a text box.' + more;
  }
  // What is wrong with a value, against Stash's own and the other shortcut; '' where nothing is.
  function keysProblem(v, other) {
    var ks = keysOf(v), os = keysOf(other);
    if (ks === null) return 'Not a shortcut: one or two single keys, a space between - "t c". The default is used.';
    if (!ks.length) return 'Off.';
    var seq = ks.join(' ');
    if (STASH_KEYS.indexOf(seq) !== -1) return 'Stash itself uses "' + seq + '" - this would take it from Stash.';
    if (ks.length === 2 && STASH_KEYS.indexOf(ks[0]) !== -1) return 'Its first key is Stash\'s own "' + ks[0] + '", which fires as you press it.';
    var starting = STASH_KEYS.filter(function (k) { return ks.length === 1 && k.length === 3 && k.charAt(0) === seq; });
    if (starting.length) return 'Stash\'s own "' + starting.join('", "') + '" start with it, and could no longer be pressed.';
    if (os && os.length && (os.join(' ') === seq || os[0] === seq || ks[0] === os.join(' '))) return 'The other shortcut starts the same way - one of them never fires.';
    return '';
  }
  function watchKeys() {
    var ns = window.__GTTx__ || (window.__GTTx__ = {});
    ns.tbcKeySeen = onKey;
    if (ns.tbcKeyWrap || !window.addEventListener) return;
    ns.tbcKeyWrap = true;
    var swallow = false;
    window.addEventListener('keydown', function (ev) {
      swallow = typeof ns.tbcKeySeen === 'function' && ns.tbcKeySeen(ev) === true;
      if (swallow) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('keypress', function (ev) {
      if (swallow) { swallow = false; ev.preventDefault(); ev.stopImmediatePropagation(); }
    }, true);
  }
  function typing(t) {
    var tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    return tag === 'textarea' || tag === 'select' || !!(t && t.isContentEditable) ||
      (tag === 'input' && !/^(checkbox|radio|button|submit|reset)$/i.test(t.type || ''));
  }
  // True where the key was ours and must go no further.
  function onKey(ev) {
    if (ev.ctrlKey || ev.altKey || ev.metaKey || typing(ev.target)) { _keyT = 0; return false; }
    var key = String(ev.key || '').toLowerCase();
    // A modifier's own keydown - Shift before "?", say - is no key of a sequence and leaves it as it is.
    if (/^(shift|capslock|control|alt|meta|os|altgraph)$/.test(key)) return false;
    if (_active) {
      var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
      if (key !== 'enter' || tag === 'button' || tag === 'a' || _active.addBtn.disabled) return false;
      _active.addBtn.click();
      return true;
    }
    var armed = _keyT && Date.now() - _keyT <= KEY_SEQUENCE_MS ? _keyPrev : '';
    var hit = null, starts = false, both = [['copy', shortcut('copy')], ['paste', shortcut('paste')]];
    // A two-key sequence completed wins over a one-key shortcut that is its second key ("y x" over "x").
    both.forEach(function (sc) { if (!hit && sc[1].length === 2 && armed === sc[1][0] && key === sc[1][1]) hit = sc[0]; });
    both.forEach(function (sc) {
      if (hit || !sc[1].length) return;
      if (sc[1].length === 1 && key === sc[1][0]) hit = sc[0];
      else if (sc[1].length === 2 && key === sc[1][0]) starts = true;
    });
    // A first key arms afresh, whatever was armed before it.
    _keyT = !hit && starts ? Date.now() : 0;
    _keyPrev = key;
    if (!hit) return false;
    var btn = document.getElementById(hit === 'copy' ? COPY_BTN_ID : PASTE_BTN_ID);
    // Not one on a tab out of view: Stash keeps the Edit pane mounted after you leave it.
    if (!btn || btn.disabled || btn.offsetParent === null) return false;
    btn.click();
    return true;
  }

  // Patches have to be registered before the components they target first render, so
  // this runs at script load. The load-event retry only covers Stash setting
  // window.PluginApi later than usual.
  installTagSelectPatch();

  if (window.addEventListener) {
    window.addEventListener('load', function () {
      if (!_patchInstalled) installTagSelectPatch();
      tick();
    });
    window.addEventListener('popstate', function () { setTimeout(function () { tick(); }, 300); });
  }
  document.addEventListener('click', function () {
    setTimeout(function () { tick(); }, 0);
    setTimeout(function () { tick(); }, 300);
  }, true);
  // The page watched through Core's shared page tick (`C.pageTick`): on its one-second timer, and on the frame after Stash's page
  // changes.
  C.pageTick(tick, { mutations: true });
  settings();   // warm the settings cache so the first copy knows the bundle limit
  watchSaves();
  watchKeys();
  tick();
}());
