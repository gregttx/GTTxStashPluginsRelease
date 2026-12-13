// Normalize Parent Tags
//
// Requires Stash 0.31.0 or newer.
//
// Two library-wide tasks, declared in the manifest so Stash lists them under
// Settings - Tasks - Plugin Tasks, but handled entirely in the browser: the click
// is caught before it can queue a server-side job (this plugin has no exec, so a
// job could only fail), and a dialog runs the work over /graphql instead.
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
    var NAME = 'ᝯㄝₓ Normalize Parent Tags', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[npt] ' + NO_CORE);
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
  var idCut = C.idCut || function (t) { return t; };
  // Shared with every ᝯㄝₓ plugin, from Core.
  var button = C.button, hide = C.hide;
  var tagText = C.tagText, tagQuoted = C.tagQuoted, tagDecor = C.tagDecor, tagMarksRefresh = C.tagMarksRefresh;
  var foldable = C.foldable, hasOwn = C.hasOwn, el = C.el, byClass = C.byClass, gqlRequest = C.gqlRequest, pluginConfig = C.pluginConfig,
    settingRow = C.settingRow, displayName = C.displayName, mutationSucceeded = C.mutationSucceeded, fakeOk = C.fakeOk,
    wireEscape = C.wireEscape, unwireEscape = C.unwireEscape, ownTaskName = C.ownTaskName, paintButton = C.paintButton,
    paintTaskButtons = C.paintTaskButtons;
  var stripEllipsis = C.stripEllipsis, pickControl = C.pickControl, insertBeforeImportantAction = C.insertBeforeImportantAction,
    findEditContainer = C.findEditContainer,
    applyButtonSpacing = C.applyButtonSpacing,
    coop = C.coop, plural = C.plural, linkTarget = C.linkTarget,
    copyToClipboard = C.copyToClipboard, saveLogFile = C.saveLogFile, droppedLine = C.droppedLine, holdWidth = C.holdWidth,
    tagTip = C.tagTip, tagTipImage = C.tagTipImage,
    cfTipMark = C.cfTipMark, settingsDialog = C.settingsDialog,
    staleReloadButton = C.staleReloadButton,
    splitTerms = C.splitTerms, nameMatchesAny = C.nameMatchesAny;
  var writePluginSettings = C.writePluginSettings, settle = C.settle, settled = C.settled;
  var tagHasDetail = C.tagHasDetail, tagTooltip = C.tagTooltip, lowerId = C.lowerId, partsText = C.partsText;
  var runLog = C.runLog, linesDrawn = C.linesDrawn;   // log lines kept in the DOM; all stay in `lines`

  var PLUGIN_ID   = 'NormalizeParentTags';
  // The settings that name tags, which a tag rename made by a sibling plugin follows, and nothing else of ours (Core's
  // `tagSettings`; the user, 2026-11-03, review 2026-11-02 #57).
  C.tagSettings(PLUGIN_ID, { names: function (key) { return ['b1ExcludeEntityWithTagName'].indexOf(key) !== -1; } });
  var PLUGIN_NAME = 'ᝯㄝₓ Normalize Parent Tags';
  // The name the dialogs wear. `PLUGIN_NAME` is the manifest's, and it has to stay
  // byte-identical to the `.yml` because the settings group and the task rows are
  // found by matching that heading. The same string here, because this one already
  // fits in a title - the constant exists so both heads read from one expression,
  // and so a future shortening is one edit rather than three call sites.
  var PLUGIN_SHORT_NAME = PLUGIN_NAME;
  var SIBLING_ID   = 'MergePerformerTagsToScenes';
  var SIBLING_NAME = 'ᝯㄝₓ Merge Performer Tags To Scenes';

  // The one version that proves anything. Everything the settings page shows is read
  // from the manifest over GraphQL and updates the moment plugins are reloaded, while
  // the browser can go on running a script it cached before the edit - so a heading
  // reading one version over the previous one's behavior is the normal look of a
  // stale script, not a contradiction. This constant travels inside the file, so the
  // line below says which script is actually running. Bump it with the manifest and
  // the yml; the `version` suite fails if the three disagree.
  var PLUGIN_VERSION = '8.0.0';

  // Printed before anything else runs, so a script that loads and then throws is
  // told apart from one that never loaded at all: banner plus error means the new
  // code is running and broken, no banner means the browser is still on the old one.
  // Through whatever the console offers rather than console.info directly: this is
  // the first statement in the file, so a console without it would take the whole
  // plugin down before anything loaded. The sibling's logInfo has always done this.
  function npt(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }

  npt('[npt] NormalizeParentTags.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be newer ' +
    'than the script your browser has cached.');

  // One task does both directions: the mode is per entity-type, chosen in the dialog.
  var TASK_RUN   = 'Normalize Parent Tags...';
  // The run dialog again, every selector offering Off or Unprune (the user, 2026-10-19).
  var TASK_UNPRUNE = 'Unprune Tags...';
  var TASK_MODES = 'Auto-Mode Settings...';
  var TASK_TREE  = 'Show Tag Hierarchy...';
  var TASKS = [TASK_RUN, TASK_UNPRUNE, TASK_MODES, TASK_TREE];

  // Stash renders every plugin task with the same `btn-secondary`; all of these are
  // orange (`PLUGIN_BTN_VARIANT`), the plugin's own color on the Tasks page.
  //
  // Bootstrap variant classes rather than colors of our own, so the hover, focus and
  // active states come from Stash's theme and stay in step with it. Its `btn-warning`
  // renders white text, unlike stock Bootstrap's dark - checked live, 2026-08-11 - so
  // nothing overrides the foreground. `btn-dark` is worth knowing about and not worth
  // using: Stash themes it identically to `btn-secondary`.
  //
  // The orange is pinned to the same string the two siblings use for their own buttons.
  var PLUGIN_BTN_VARIANT   = 'btn-warning';

  var PAGE_SIZE      = 1000;  // entities per find query
  var CHUNK_SIZE     = 100;   // entity ids per bulk mutation

  // Auto-mode (see "Auto normalize on entity updates" below). The lease it takes is
  // measured in the seconds one reaction lasts, not the minutes a library-wide task
  // does, so it gets its own much shorter TTL - a crashed tab must not stand the
  // sibling down for five minutes over a single scene save.
  var AUTO_LEASE_TTL_MS  = 30000;
  var AUTO_SETTINGS_TTL_MS = 10000;  // settings are re-read at most this often
  var AUTO_GRAPH_TTL_MS    = 60000;  // and the tag hierarchy at most this often
  var AUTO_COOLDOWN_MS     = 8000;   // per-entity: how long after our own write we ignore it
  var AUTO_COOLDOWN_MAX    = 2000;   // entries kept before the expired ones are swept

  // ── Entity-types ──────────────────────────────────────────────────────────
  //
  // Processing order is the array order and is deliberate: performers first, so
  // that the scene-fanning auto-merge in MergePerformerTagsToScenes (if it is
  // installed, enabled, and too old to honor our lease) happens before the scene
  // and image passes rather than after them; markers last, since they hang off
  // scenes. Never derive this order from the settings object's key order.
  //
  // `organized` records which types actually have the flag - in Stash 0.31 that is
  // scenes, images, galleries and studios. Flipping one entry here is all it takes
  // if a later Stash adds it elsewhere.
  //
  // `token` is the word this type wears in the auto-mode setting string
  // ("SCENES=PRUNE"). It is not derived from `plural` - "Scene Markers" would spell
  // itself SCENE MARKERS, and the setting is a single line the user may type by hand,
  // where a token with a space in it is a token that cannot be parsed back.
  //
  // `single` is the per-entity update mutation, watched by auto-mode alongside
  // `bulk`. The two names never collide under a \b-anchored regex because Stash
  // capitalizes the type inside the bulk name: "bulkSceneUpdate" does not contain
  // "sceneUpdate", and neither contains "sceneMarkerUpdate".
  var TYPES = [
    { key: 'performers', token: 'PERFORMERS', label: 'Performer', plural: 'Performers',
      find: 'findPerformers', node: 'performers',
      bulk: 'bulkPerformerUpdate', bulkInput: 'BulkPerformerUpdateInput', single: 'performerUpdate',
      organized: false, fields: 'id name' },
    { key: 'studios', token: 'STUDIOS', label: 'Studio', plural: 'Studios',
      find: 'findStudios', node: 'studios',
      bulk: 'bulkStudioUpdate', bulkInput: 'BulkStudioUpdateInput', single: 'studioUpdate',
      organized: true, fields: 'id name' },
    { key: 'groups', token: 'GROUPS', label: 'Group', plural: 'Groups',
      find: 'findGroups', node: 'groups',
      bulk: 'bulkGroupUpdate', bulkInput: 'BulkGroupUpdateInput', single: 'groupUpdate',
      organized: false, fields: 'id name' },
    { key: 'galleries', token: 'GALLERIES', label: 'Gallery', plural: 'Galleries',
      find: 'findGalleries', node: 'galleries',
      bulk: 'bulkGalleryUpdate', bulkInput: 'BulkGalleryUpdateInput', single: 'galleryUpdate',
      // A gallery is a zip (often .cbz) or a folder, and either way the title is
      // optional - so both fallbacks are needed to name one in the log.
      organized: true, fields: 'id title files { basename } folder { basename }' },
    { key: 'scenes', token: 'SCENES', label: 'Scene', plural: 'Scenes',
      find: 'findScenes', node: 'scenes',
      bulk: 'bulkSceneUpdate', bulkInput: 'BulkSceneUpdateInput', single: 'sceneUpdate',
      organized: true, fields: 'id title files { basename }' },
    { key: 'images', token: 'IMAGES', label: 'Image', plural: 'Images',
      find: 'findImages', node: 'images',
      bulk: 'bulkImageUpdate', bulkInput: 'BulkImageUpdateInput', single: 'imageUpdate',
      // Image.files is deprecated in favor of visual_files, which is a union of
      // ImageFile and VideoFile - hence the two inline fragments rather than a
      // plain basename selection. Both implement BaseFile, but naming the concrete
      // types is the form every Stash 0.31 accepts.
      organized: true, pageSize: 500,
      // Why this one type carries a warning in the UI: it is the only one whose size
      // routinely makes a whole-library pass a decision rather than a habit, which is
      // also why it starts Off in the run dialog whatever the setting says.
      note: 'Usually the largest type in a library and the slowest to scan: a ' +
        'whole-library image pass can take a long time.',
      fields: 'id title visual_files { ... on ImageFile { basename } ... on VideoFile { basename } }' },
    { key: 'markers', token: 'MARKERS', label: 'Scene Marker', plural: 'Scene Markers',
      find: 'findSceneMarkers', node: 'scene_markers',
      bulk: 'bulkSceneMarkerUpdate', bulkInput: 'BulkSceneMarkerUpdateInput', single: 'sceneMarkerUpdate',
      organized: false, fields: 'id title primary_tag { id name }' },
  ];

  // ── Cross-plugin cooperation ──────────────────────────────────────────────
  //
  // See "Cross-plugin cooperation: the bulk-edit lease" in the repo-root AGENTS.md.
  // A lease asks reactive plugins in this tab to stand down while we write. It is
  // advisory and always expires, so a crash cannot disable anyone permanently.
  // Taken through Core's `lease`, under this plugin's id.
  function siblingRespectsLeases() {
    return !!coop().respecters[SIBLING_ID];
  }

  // Registered at load, because auto-mode (below) makes this plugin reactive as well
  // as bulk. It is what lets another plugin's bulk run tell "will stand down" apart
  // from "too old to know about leases" - the same signal this plugin's own dialog
  // reads off the sibling. Registering unconditionally, rather than only while an
  // auto-mode is enabled, is deliberate: the flag says this copy honors the
  // protocol, which is true whatever the settings happen to be.
  coop().respecters[PLUGIN_ID] = true;

  // ── The API this plugin publishes ─────────────────────────────────────────
  //
  // Prune and Roll-Up are this plugin's operations, and another plugin offering them
  // has two ways to do it: copy the rules, or call the plugin that owns them. A copy
  // has the failure a copy always has: a filter added here is silently not applied
  // there, and the copy cannot even know it is out of date.
  //
  // So this is the second. It is deliberately small and deliberately shaped to
  // outlive its own settings:
  //
  //   - **`autoMode` is a question, not a setting.** A caller asks what will happen
  //     automatically when Stash saves an entity of a given type, and gets 'prune',
  //     'rollup' or null - whatever keys the settings behind the answer are stored
  //     under, so a renamed key costs no caller a line.
  //   - **Every call takes one options object**, so a field can be added without a
  //     new signature. `entityType` is taken by both calls, and `plan` takes
  //     `typeFilter` to apply the per-type toggle to the plan as well - which no
  //     caller wants today (a hand-picked list is not an entity update) and which
  //     costs nothing to have ready.
  //   - **`version` is a floor, not a handshake.** Callers should feature-detect the
  //     function they want; the number is for a log line telling a user what to
  //     upgrade.
  //
  // What `plan` deliberately does *not* do: the entity-level exclusions (`b1`, `b2`).
  // There is no entity there - a caller passes tag ids, not something Organized can be
  // true of - so `excludes` answers them apart, for the entity the caller has in hand.
  var API_VERSION = 1;

  // Accepts this plugin's own key ('scenes'), or the singular a caller is more likely
  // to have ('scene'). Two vocabularies meeting is not a thing to be strict about.
  function apiType(name) {
    var want = String(name || '').toLowerCase();
    for (var i = 0; i < TYPES.length; i++) {
      var t = TYPES[i];
      if (t.key === want || t.label.toLowerCase() === want ||
          t.plural.toLowerCase() === want) return t;
    }
    return null;
  }

  // Resolves to a bound planner rather than answering one question, because a caller
  // drawing a list re-plans on every tick as the user changes what is selected. The
  // settings and the hierarchy are read once, here, and the returned `plan` is
  // synchronous - a checkbox that had to await a round trip would be worse than no
  // feature at all. Both reads are this plugin's own auto-mode caches, so a page with
  // auto-mode running pays nothing extra.
  function apiPrepare(opts) {
    var o = opts || {};
    var type = apiType(o.entityType);
    var settings = null;
    return autoSettings().then(function (s) {
      settings = s;
      return autoGraph(s);
    }).then(function (graph) {
      var filters = makeFilters(settings, graph);
      var mode = type ? modeOf(settings, type) : MODE_OFF;
      var includes = mode !== MODE_OFF;
      var ctx = { settings: settings, graph: graph, filters: filters };
      return {
        version: API_VERSION,
        entityType: type ? type.key : null,
        includesType: includes,
        // Null where nothing happens on its own to this type - one question rather
        // than two, since a type carries its own mode.
        autoMode: includes ? mode : null,
        plan: function (req) {
          var r = req || {};
          if (r.typeFilter && !includes) return null;
          var mode = r.mode === 'prune' ? 'prune'
            : (r.mode === 'rollup' || r.mode === 'rollUp' ? 'rollup' : null);
          if (!mode) return null;
          var ids = (r.tagIds || []).map(String);
          var present = {};
          ids.forEach(function (id) { present[id] = true; });
          return planTagSet(ids, present, mode, ctx);
        },
        // Whether auto-mode leaves an entity of this type alone by its own exclusions, which `plan`
        // does not apply: Organized (b2), and the exclusion tag (b1) among `tagIds` - a tag setting
        // that names no tag leaves every entity alone, as auto-mode does. `{ organized, tagIds }`.
        excludes: function (ent) {
          var e = ent || {};
          if (settings.b2ExcludeOrganized && type && type.organized && e.organized) return true;
          var x = autoExcludeTagId(graph, settings);
          return x === false || (!!x && (e.tagIds || []).map(String).indexOf(String(x)) !== -1);
        },
        // An Unprunable Tag, by the test Unprune puts back by: its name is one Never Remove Tags Whose Name Contains protects, the custom
        // field or Ignore Auto Tag do not hold it alone, and Roll-Up may add it - so Prune leaves it on beside a tag under it.
        unprunes: function (id) { return !!filters.unprunes(String(id)); },
      };
    });
  }

  coop().api[PLUGIN_ID] = {
    version: API_VERSION, prepare: apiPrepare,
    // What each type does on a save, by its singular name - 'prune', 'rollup' or 'off' - without the hierarchy `prepare`
    // reads: what a sibling checks its own settings against.
    modes: function () {
      return autoSettings().then(function (s) {
        var out = {};
        TYPES.forEach(function (t) { out[settleKey(t)] = modeOf(s, t); });
        return out;
      });
    },
  };

  // ── A loop with Propagate Tags & Performers, refused ──────────────────────
  //
  // A type pruned here on every save, a tag path of that plugin's into it, and its prune filter unticked: it copies a parent
  // tag, this plugin takes it off on that very save, and its next pass copies it again, without end. Such modes are not saved
  // (the user, 2026-11-28: "block the save and explain why, and suggest the best option to fix it"); stored ones are named on
  // both plugins' settings, nothing held. Asked, never worked out here: the paths and the filter are that plugin's own
  // (`loops`). No such plugin, or one that cannot say: nothing is known to loop, and nothing is refused.
  var PTP_ID = 'PropagateTagsAndPerformers', PTP_NAME = '\u176f\u311d\u2093 Propagate Tags & Performers';
  var SKIP_NAME = 'Skip tags ' + PLUGIN_NAME + ' would prune again';
  function ptpApi() {
    var api = coop().api && coop().api[PTP_ID];
    return api && typeof api.loops === 'function' ? api : null;
  }
  // `modes`: each type's key to its mode. Resolves to that plugin's looping paths, `{ id, label, onto }` each.
  function loopsWith(modes) {
    var api = ptpApi();
    var pruned = TYPES.filter(function (t) { return modes[t.key] === MODE_PRUNE; }).map(settleKey);
    if (!api || !pruned.length) return Promise.resolve([]);
    return Promise.resolve().then(function () { return api.loops(pruned); })
      .then(function (l) { return l || []; }, function () { return []; });
  }
  function andList(words) {
    return words.length < 3 ? words.join(' and ') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
  }
  function loopOnto(loops) {
    var onto = [];
    loops.forEach(function (l) { if (onto.indexOf(l.onto) === -1) onto.push(l.onto); });
    return andList(onto);
  }
  // "Tags: Galleries → Images copies parent tags onto images".
  function loopWords(loops) {
    return andList(loops.map(function (l) { return l.label; })) + (loops.length === 1 ? ' copies' : ' copy') +
      ' parent tags onto ' + loopOnto(loops);
  }
  // The button to that plugin's Path Settings, where the filter's box is.
  function loopFixButton() {
    var open = el('button', 'btn btn-primary btn-sm', 'Path Settings...');
    open.type = 'button';
    open.title = 'Open ' + PTP_NAME + '\' Path Settings, where the box is.';
    open.addEventListener('click', function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      var api = ptpApi();
      if (api && typeof api.openPaths === 'function') api.openPaths();
    });
    return open;
  }
  // The stored modes' loop, for the banner: asked once, and again after either plugin's settings are saved here - a settings
  // page at rest asks nothing.
  var _loopState = null;
  function loopChanged() {
    _loopState = null;
    if (_active instanceof ModesDialog) { _active.loopFor = null; _active.refreshSave(); }
    settingsTick();
  }
  var LOOP_ID = 'npt-loop-notice';
  function loopBannerTick(group) {
    if (!group) return;
    if (!_loopState) {
      _loopState = { loops: [] };
      autoSettings().then(function (s) { return loopsWith(s.modes); }).then(function (l) {
        _loopState = { loops: l };
        if (l.length) settingsTick();
      }, function () {});
    }
    var node = document.getElementById(LOOP_ID), loops = _loopState.loops;
    if (!loops.length) { if (node && node.parentNode) node.parentNode.removeChild(node); return; }
    var lead = '\u26a0 Auto-Prune on ' + loopOnto(loops) + ' loops with ' + PTP_NAME + '. ';
    var rest = 'Its ' + (loops.length === 1 ? 'path ' : 'paths ') + loopWords(loops) + ', and this plugin takes them off again, on every save, without end. Tick "' +
      SKIP_NAME + '" in that plugin\'s Path Settings to stop it.';
    if (node && node.parentNode && node._nptText === lead + rest) return;
    if (node && node.parentNode) node.parentNode.removeChild(node);
    var box = el('div', 'npt-loop', lead);
    box.id = LOOP_ID;
    box._nptText = lead + rest;
    box.appendChild(el('span', null, rest));
    box.appendChild(loopFixButton());
    var sub = group.querySelector ? group.querySelector('.sub-heading') : null;
    if (sub && sub.parentNode) sub.parentNode.insertBefore(box, sub); else group.insertBefore(box, group.firstChild);
  }

  // Where this plugin's buttons sit when another's share the row. 15, in the gap between
  // `PropagateTagsAndPerformers` (10) and `MergePerformerTagsToScenes` (20): these two
  // rewrite the *hierarchy* on the scene in front of you rather than pulling metadata in
  // from elsewhere, which is the more consequential pair, so they sit nearer Delete than
  // the propagate buttons and further than the merge one that was there first. No
  // existing number moved, which is what the gaps are for.
  coop().order[PLUGIN_ID] = 15;

  var _standDownAnnounced = false;
  // A live lease, asked when a save goes out, saying nothing: a lease released by the time the
  // reaction runs - an Undo History undo releases its own as its last write lands - still held then.
  // Another's only: this plugin's own writes go by on their name (`NPT_`, the fetch wrapper), so its own lease - an auto reaction's,
  // a task's - has nothing to keep from itself, and a save made under it is a user's, reacted to like any.
  function leaseLive() {
    var now = Date.now();
    return coop().leases.some(function (l) { return !!l && l.until > now && l.owner !== PLUGIN_ID; });
  }

  function autoSuppressed() {
    var c = coop();
    var now = Date.now();
    // Expired leases are dropped rather than honored: a tab that crashed mid-run
    // must not disable auto-mode until the next page reload.
    for (var i = c.leases.length - 1; i >= 0; i--) {
      if (!c.leases[i] || !(c.leases[i].until > now)) c.leases.splice(i, 1);
    }
    var other = c.leases.filter(function (l) { return l.owner !== PLUGIN_ID; })[0];
    if (!other) { _standDownAnnounced = false; return false; }
    if (!_standDownAnnounced) {
      _standDownAnnounced = true;
      console.info('[npt] auto-mode is standing down while ' + other.owner +
        ' applies bulk changes (' + other.label + ')');
    }
    return true;
  }

  // ── Settings ──────────────────────────────────────────────────────────────
  //
  // Read once at the start of each run. Core's one shared read (`pluginConfig`)
  // brings the sibling's settings in the same response - which is exactly what the
  // "will it fight us" check below needs.
  //
  // The a1/d1/d2 prefixes order the three rows Stash draws: `settings:` is a YAML map,
  // so the manifest's order is lost and what the page shows is the keys sorted
  // alphabetically. The b and c keys have no row - they are in the Exclusion Filters
  // dialog. Keys are never shown in the UI, but they *are* the storage key, so renaming
  // one orphans whatever the user had configured under the old name.
  var DEFAULTS = {
    a1AutoModes: '',
    b1ExcludeEntityWithTagName: '',
    b2ExcludeOrganized: false,
    c1ExcludeTagWithIgnoreAutoTag: false,
    // ❌, which a namespace and a ⚡ to-do tag hold in their names (the user, 2026-10-29: plan D), and the
    // custom field a namespace carries.
    c2ExcludeAddTagNameContains: '❌',
    c3ExcludeRemoveTagNameContains: '',
    c4TagNameSeparator: '',
    c5ExcludeAddTagWithCustomFieldName: 'ᱜ╦╦🞮_Tag_Namespace',
    c6ExcludeRemoveTagWithCustomFieldName: '',
    c7UnpruneWhilePruning: true,
    // Never stored: On where Never Remove holds exactly the Important Tag Mark, else Off, decided once and then
    // written (`decideFollow`).
    c8FollowImportantMark: false,
    d1ShowSceneButtons: false,
    d2ShowTagHierarchyButton: true,
  };

  // ── The auto-mode string ──────────────────────────────────────────────────
  //
  // One STRING setting holds all seven types: `SCENES=PRUNE, IMAGES=OFF, ...`. A type
  // is off, pruned or rolled up on its own, which is three states - and a Stash plugin
  // setting is BOOLEAN, NUMBER or STRING, with no tri-state and no repeated group, so
  // seven tri-states either become fourteen checkboxes with an illegal combination in
  // every pair, or one line. It is one line, and the "Auto-Mode Settings..." task is
  // the editor for it: the field is there to be *read* at a glance and edited by hand
  // when someone wants to, not to be the only way in.
  //
  // Parsing is therefore forgiving and formatting is strict. Anything shaped like
  // `<type>=<mode>` is picked out wherever it sits, in any order, in any case, with
  // any separators between the pairs and the singular of a type accepted for its
  // plural; everything else in the string is ignored, and a type nobody mentioned is
  // OFF. What is written back is always the same seven pairs in processing order,
  // joined with ', '.
  // Unprune is a run's only, never an auto-mode: it puts back what Never Remove Tags Whose Name Contains
  // protects, and Prune does that too while Unprune While Pruning is on.
  var MODE_OFF = 'off', MODE_PRUNE = 'prune', MODE_ROLLUP = 'rollup', MODE_UNPRUNE = 'unprune';
  var MODE_TOKEN = { off: 'OFF', prune: 'PRUNE', rollup: 'ROLLUP', unprune: 'UNPRUNE' };
  // The same modes as words. One table, so the selectors, the recap lines and
  // the settings row cannot end up calling Roll-Up three different things.
  var MODE_LABEL = { off: 'Off', prune: 'Prune', rollup: 'Roll-Up', unprune: 'Unprune' };

  // "SCENES", "scene", "Scenes" - all the same type. Nothing else is accepted: a
  // word this does not know is not a typo to guess at, it is a pair to ignore.
  function typeByToken(word) {
    var w = String(word || '').toUpperCase();
    for (var i = 0; i < TYPES.length; i++) {
      if (TYPES[i].token === w || TYPES[i].token === w + 'S') return TYPES[i];
    }
    return null;
  }

  // ROLLUP is what gets written; "roll up", "roll-up" and "roll_up" are accepted
  // because a user typing this by hand is being asked to remember which one it is,
  // and the answer costs one character class.
  var MODE_PAIR = /([A-Za-z]+)\s*=\s*(OFF|PRUNE|ROLL[\s_-]*UP|ROLLUP)/gi;

  function parseAutoModes(raw) {
    var modes = {};
    TYPES.forEach(function (t) { modes[t.key] = MODE_OFF; });
    var text = String(raw == null ? '' : raw), m;
    MODE_PAIR.lastIndex = 0;
    while ((m = MODE_PAIR.exec(text)) !== null) {
      var t = typeByToken(m[1]);
      if (!t) continue;
      var word = m[2].toUpperCase();
      // A type named twice takes its last mention: the string is edited by appending
      // far more often than by rewriting, so the last word is the newest intent.
      modes[t.key] = word === 'OFF' ? MODE_OFF : (word === 'PRUNE' ? MODE_PRUNE : MODE_ROLLUP);
    }
    return modes;
  }

  // A pair this script cannot read - a type or a mode a newer version added, read by a tab left
  // open across the upgrade - keeps the stored value as it is: the canonical rewrite would drop it.
  function hasUnknownPair(raw) {
    var re = /([A-Za-z]+)\s*=\s*([A-Za-z]+)/g, m;
    while ((m = re.exec(String(raw))) !== null) {
      if (!typeByToken(m[1]) || !/^(OFF|PRUNE|ROLL)/i.test(m[2])) return true;
    }
    return false;
  }

  function formatAutoModes(modes) {
    return TYPES.map(function (t) {
      return t.token + '=' + MODE_TOKEN[(modes && modes[t.key]) || MODE_OFF];
    }).join(', ');
  }

  // The setting in words rather than in tokens: `Performers=Off, Scene Markers=Roll
  // Up`, with every type that is not Off in the highlight - the same thing its selector goes
  // highlighted for. Capitalized because this is a value being read, not typed; the stored
  // string stays what `formatAutoModes` writes, and the parser accepts either shape
  // (any case, `roll up`, the singular of a type), so what is shown here would still
  // be understood if somebody typed it back.
  //
  // Spans rather than `textContent`, so each pair can carry its own color.
  function renderModeString(box, modes) {
    while (box.firstChild) box.removeChild(box.firstChild);
    TYPES.forEach(function (t, i) {
      var mode = (modes && modes[t.key]) || MODE_OFF;
      if (i) box.appendChild(el('span', null, ', '));
      box.appendChild(el('span', mode === MODE_OFF ? null : 'npt-modestring-on',
        t.plural + '=' + MODE_LABEL[mode]));
    });
  }

  function modeOf(settings, type) {
    var modes = (settings && settings.modes) || {};
    return modes[type.key] || MODE_OFF;
  }

  // ── Migrating the nine booleans this setting replaced ─────────────────────
  //
  // The same configuration used to be `a1EnablePerformers`...`a7EnableMarkers`
  // saying which types a run covered, and `a8AutoPruneOnUpdate`/`a9AutoRollUpOnUpdate`
  // saying what happened automatically to all of them. The mapping is exact: an
  // enabled type takes whichever single auto-mode was on, and everything else is OFF.
  // Both auto-modes at once was that release's documented no-op - they are inverses -
  // so it migrates to OFF rather than picking one.
  //
  // Renaming a key orphans what the user had; this is the one thing that stops the
  // rename from being a silent reset. It runs once per page, only when the new
  // setting is empty and at least one old key is set, and it writes the result back
  // so the settings page shows it.
  //
  // COMPAT: the a1EnablePerformers..a7EnableMarkers and a8AutoPruneOnUpdate/a9AutoRollUpOnUpdate
  // booleans a1AutoModes replaced (since NormalizeParentTags 4.0.0); remove when never on its
  // own: an install may skip releases.
  var LEGACY_ENABLE = {
    performers: 'a1EnablePerformers', studios: 'a2EnableStudios', groups: 'a3EnableGroups',
    galleries: 'a4EnableGalleries', scenes: 'a5EnableScenes', images: 'a6EnableImages',
    markers: 'a7EnableMarkers',
  };

  function hasLegacySettings(raw) {
    if (raw.a8AutoPruneOnUpdate || raw.a9AutoRollUpOnUpdate) return true;
    for (var k in LEGACY_ENABLE) {
      if (hasOwn(LEGACY_ENABLE, k) && raw[LEGACY_ENABLE[k]]) return true;
    }
    return false;
  }

  function legacyModes(raw) {
    var prune = !!raw.a8AutoPruneOnUpdate, rollup = !!raw.a9AutoRollUpOnUpdate;
    var mode = prune === rollup ? MODE_OFF : (prune ? MODE_PRUNE : MODE_ROLLUP);
    var modes = {};
    TYPES.forEach(function (t) {
      modes[t.key] = raw[LEGACY_ENABLE[t.key]] ? mode : MODE_OFF;
    });
    return modes;
  }

  var _savingModes = false;

  // ── Writing one of our own settings ───────────────────────────────────────
  //
  // **`configurePlugin` REPLACES `plugins.<id>`; it does not merge into it.** Stash's
  // `ConfigureUI` merges explicitly (`utils.MergeMaps`) and `ConfigurePlugin` does
  // not, so the difference is deliberate on both sides and there is nothing to fix
  // upstream. A mutation naming only the key it changes therefore **deletes every
  // other setting this plugin has** - all ten exclusion filters, every time this one
  // is saved, and once more for anybody the migration above ran for.
  //
  // So: read the stored map, apply the patch to a copy, send the whole thing - Core's
  // `writePluginSettings`. The read is per write rather than off the settings cache - a
  // value another tab changed is a value we would otherwise write back over - and this
  // mutation is rare enough that one query is nothing.
  function writeOwnSettings(patch) {
    return writePluginSettings(PLUGIN_ID, patch, 'NPTSaveSettings');
  }

  // Stash's own settings page sends the same mutation, and our fetch hook already
  // notices it and drops the settings cache - so a save made here reaches auto-mode
  // exactly as one made by hand does.
  function saveAutoModes(text) {
    _savingModes = true;
    return writeOwnSettings({ a1AutoModes: text }).then(function (r) {
      _savingModes = false;
      invalidateAutoSettings();
      return r;
    }, function (e) {
      _savingModes = false;
      throw e;
    });
  }

  var _migrated = false;

  // COMPAT: writes back, once, the string those booleans map to
  // (since NormalizeParentTags 4.0.0); remove when LEGACY_ENABLE goes.
  function migrateLegacy(text) {
    if (_migrated) return;
    _migrated = true;
    npt('[npt] migrating the legacy entity and auto-mode settings to "' + text + '".');
    saveAutoModes(text).then(null, function (e) {
      npt('[npt] the migrated auto-mode setting could not be saved (' +
        (e && e.message ? e.message : e) + '). It is being used for this page all the same; ' +
        'set it by hand from the Auto-Mode Settings task if this keeps happening.');
    });
  }

  // The Important Tag Mark of the tag-naming plugin published as `thm`, where it runs; '' where it does not.
  var _mark = '';
  function importantMarkOf(thmRaw) {
    var thm = (window.__GTTx__ || {}).thm;
    if (!thm || typeof thm.settingsOf !== 'function') return '';
    return String(thm.settingsOf(thmRaw).a1ImportantMark || '').trim();
  }
  function ownRemoveTerms(s) {
    return splitTerms(s.c3ExcludeRemoveTagNameContains, (s.c4TagNameSeparator || '').trim());
  }
  // What Never Remove Tags Whose Name Contains protects: with Follow the Important Tag Mark on, the mark
  // first, then the box's own words (the user, 2026-10-20).
  function removeTermsOf(s) {
    var terms = ownRemoveTerms(s), m = s.c8FollowImportantMark && (s.importantMark != null ? s.importantMark : _mark);
    return m && terms.indexOf(m) === -1 ? [m].concat(terms) : terms;
  }
  // Follow's value before it is stored: On only where the two are already the same - where they differ, the
  // user decides (the user, 2026-10-20).
  function followByDefault(s, important) {
    var own = ownRemoveTerms(s);
    return !!important && own.length === 1 && own[0] === important;
  }

  // COMPAT: Never Add's old defaults, the namespace mark ꗈ alone or with ❌ (since NPT 7.2.0); remove when no
  // library saved before NPT 7.10.0 is left. Core's `movedDefaults` reads them as ❌ and writes that once.
  var OLD_DEFAULTS = { c2ExcludeAddTagNameContains: { from: ['ꗈ', 'ꗈ❌'], to: '❌' } };
  // Everything above, applied to one raw settings map: fill in the defaults, migrate
  // if this install predates the string, and hang the parsed modes off the result so
  // nothing downstream parses it twice.
  function settingsFrom(raw, thmRaw) {
    raw = C.movedDefaults(PLUGIN_ID, PLUGIN_SHORT_NAME, raw, OLD_DEFAULTS);
    var s = {};
    for (var k in DEFAULTS) {
      if (!hasOwn(DEFAULTS, k)) continue;
      // A key never stored takes its default; one stored empty stays empty.
      var v = raw[k] == null ? DEFAULTS[k] : raw[k];
      s[k] = typeof DEFAULTS[k] === 'boolean' ? !!v : (v || '');
    }
    // COMPAT: the old booleans, read where a1AutoModes is empty
    // (since NormalizeParentTags 4.0.0); remove when LEGACY_ENABLE goes.
    if (!String(s.a1AutoModes).trim() && hasLegacySettings(raw)) {
      s.a1AutoModes = formatAutoModes(legacyModes(raw));
      migrateLegacy(s.a1AutoModes);
    }
    s.modes = parseAutoModes(s.a1AutoModes);
    s.importantMark = _mark = importantMarkOf(thmRaw);
    if (raw.c8FollowImportantMark == null) s.c8FollowImportantMark = followByDefault(s, s.importantMark);
    return s;
  }

  // Every setting's default, for Core's Reset to Default Settings:
  // Follow the Important Tag Mark's is the rule it starts by, as things stand now.
  // Read off the map, not through `settingsFrom`, which migrates. Where the old auto-mode booleans are still stored,
  // every type Off spelt out: an empty line would bring them back.
  C.settingDefaults(PLUGIN_ID, function (raw, all) {
    var out = {}, thm = (all || {}).TagHarmonizer || null, r = raw || {};
    for (var k in DEFAULTS) if (hasOwn(DEFAULTS, k)) out[k] = DEFAULTS[k];
    if (hasLegacySettings(r)) out.a1AutoModes = formatAutoModes(parseAutoModes(''));
    out.c8FollowImportantMark = followByDefault({ c3ExcludeRemoveTagNameContains: r.c3ExcludeRemoveTagNameContains == null
      ? DEFAULTS.c3ExcludeRemoveTagNameContains : r.c3ExcludeRemoveTagNameContains, c4TagNameSeparator: r.c4TagNameSeparator || '' }, importantMarkOf(thm));
    return out;
  });

  // On Stash's settings page from its first paint, as it reads before it is ever stored.
  C.showDefaults(PLUGIN_ID, function () { return { d2ShowTagHierarchyButton: DEFAULTS.d2ShowTagHierarchyButton }; });

  // Follow the Important Tag Mark, never stored, is written once with the value it reads as - so it stays put
  // when Never Remove is edited later - and Undo History records it as defaults updated, itself (`…Journaled`).
  // Only while still unstored when written.
  var _followDecided = false;
  function decideFollow(value) {
    if (_followDecided) return;
    _followDecided = true;
    pluginConfig(true).then(function (data) {
      var raw = ((data.configuration || {}).plugins || {})[PLUGIN_ID] || {};
      if (raw.c8FollowImportantMark != null) return null;
      return C.writePluginSettings(PLUGIN_ID, { c8FollowImportantMark: value }, 'NPTFollowMarkJournaled').then(function () {
        var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Defaults updated' });
        pass.entries([{ type: 'settings', id: PLUGIN_ID, name: PLUGIN_ID, field: 'settings.c8FollowImportantMark', before: undefined, after: value }]);
        return pass.finish();
      });
    }).catch(function (e) { console.warn('[' + PLUGIN_ID + '] Follow the Important Tag Mark not stored: ' + (e && e.message || e)); });
  }

  // `fresh`: past the answer every plugin shares - a task or dialog opening, which must
  // see a change another tab saved a moment ago.
  function loadSettings(fresh) {
    return pluginConfig(fresh).then(function (data) {
      var all = (data.configuration || {}).plugins || {};
      var raw = all[PLUGIN_ID] || {};
      var s = settingsFrom(raw, all.TagHarmonizer || null);
      if (raw.c8FollowImportantMark == null && s.importantMark) decideFollow(s.c8FollowImportantMark);
      return { settings: s, sibling: all[SIBLING_ID] || null, thm: all.TagHarmonizer || null };
    });
  }

  // ── Tag graph ─────────────────────────────────────────────────────────────

  // `detail` adds the two fields nothing in a run needs: aliases and description,
  // which only the viewer's tooltips read. A description is free text and can be
  // paragraphs long, so asking for it on every prune of a library with thousands of
  // tags would be paying for a payload no code path looks at - the same reasoning
  // that keeps custom_fields conditional below.
  function tagQuery(settings, detail) {
    // sort_name is what Stash sorts by when it is set; it costs one nullable string
    // per tag on a query that is already fetching the whole hierarchy.
    var fields = 'id name sort_name ignore_auto_tag parents { id }';
    // The viewer's card lists them; a run reads them only for its two custom-field filters.
    if (detail || (settings.c5ExcludeAddTagWithCustomFieldName || '').trim() ||
        (settings.c6ExcludeRemoveTagWithCustomFieldName || '').trim()) {
      fields += ' custom_fields';
    }
    if (detail) fields += ' aliases description';
    else if ((settings.b1ExcludeEntityWithTagName || '').trim()) fields += ' aliases';   // `excludeTagFor`
    // per_page: -1 means "no paging, return everything". Right for tags (thousands
    // at most) and wrong for scenes and images, which is why they page instead.
    return 'query NPTTags { findTags(filter: { per_page: -1 }) { tags { ' + fields + ' } } }';
  }

  // The exclusion tag as the setting's 🔗 mark finds it (Core's `tagMark`): its exact name, then
  // the name in any case, then an alias - the last two with a `warn` naming the tag used. An alias
  // of several tags names none of them. Read off the tag list in hand, with none of the SQL LIKE
  // wildcard trouble a name query would bring.
  function excludeTagFor(graph, name) {
    var folded = null, aliased = [], low = name.toLowerCase(), id, t;
    for (id in graph.byId) {
      if (!hasOwn(graph.byId, id)) continue;
      t = graph.byId[id];
      if (t.name === name) return { id: id };
      if (!folded && String(t.name).toLowerCase() === low) folded = id;
      if ((t.aliases || []).some(function (a) { return String(a).toLowerCase() === low; })) aliased.push(id);
    }
    if (folded) return { id: folded, warn: 'No tag is named "' + name + '" in that case; ' + tagQuoted(graph.byId[folded].name, folded) + ' is used instead.' };
    if (aliased.length === 1) {
      return { id: aliased[0], warn: 'No tag is named "' + name + '"; it is an alias of ' + tagQuoted(graph.byId[aliased[0]].name, aliased[0]) + ', which is used instead.' };
    }
    return { why: aliased.length ? '"' + name + '" is an alias of ' + aliased.length + ' tags, so it names none of them'
      : 'No tag is named "' + name + '", by name or alias' };
  }

  function buildGraph(tags) {
    var byId = {}, parents = {};
    tags.forEach(function (t) {
      byId[t.id] = t;
      parents[t.id] = (t.parents || []).map(function (p) { return p.id; });
    });

    // `stack`: the walk's way down, so a loop marks every tag in it, not the two at its closing link (review 2026-11-02).
    var memo = {}, visiting = {}, cyclic = {}, stack = [];

    // Strict ancestors of a tag, transitively, as a set. Stash rejects hierarchy
    // loops on every tag create and update, so `visiting` should never trigger -
    // it is there because the alternative, if a loop ever arrives through a route
    // that skips validation, is an infinite loop in the user's browser.
    function ancestorsOf(id) {
      if (hasOwn(memo, id)) return memo[id];
      var out = {};
      visiting[id] = true;
      stack.push(id);
      (parents[id] || []).forEach(function (pid) {
        if (visiting[pid]) {
          for (var i = stack.lastIndexOf(pid); i >= 0 && i < stack.length; i++) cyclic[stack[i]] = true;
          return;
        }
        if (!hasOwn(byId, pid)) return; // dangling parent id: nothing to imply
        out[pid] = true;
        var up = ancestorsOf(pid);
        for (var k in up) if (hasOwn(up, k)) out[k] = true;
      });
      delete visiting[id];
      stack.pop();
      memo[id] = out;
      return out;
    }

    // Children are only needed by the hierarchy viewer, so the map is built on
    // first use rather than on every run.
    var kids = null;
    function childrenOf(id) {
      if (!kids) {
        kids = {};
        for (var cid in parents) {
          if (!hasOwn(parents, cid)) continue;
          parents[cid].forEach(function (pid) {
            if (!hasOwn(byId, pid)) return;      // dangling parent id
            (kids[pid] = kids[pid] || []).push(cid);
          });
        }
      }
      return kids[id] || [];
    }

    return {
      byId: byId,
      ancestorsOf: ancestorsOf,
      // Only parents Stash still knows about: a dangling id implies nothing and
      // must not be drawn as an edge either.
      parentsOf: function (id) {
        return (parents[id] || []).filter(function (pid) { return hasOwn(byId, pid); });
      },
      childrenOf: childrenOf,
      cyclic: cyclic,
      // Walk everything once so cycles are discovered during the scan rather than
      // whenever an affected entity happens to turn up.
      warmAll: function () { for (var id in byId) if (hasOwn(byId, id)) ancestorsOf(id); },
    };
  }

  function tagLabel(graph, id) {
    var t = graph.byId[id];
    return '"' + ((t && t.name) || 'unknown') + '" [' + id + ']';
  }
  // A tree row's and the inspector's own form, the name unquoted: `Name [12]`.
  function tagCaption(graph, id) {
    var t = graph.byId[id];
    return ((t && t.name) || 'unknown') + ' [' + id + ']';
  }

  // ── Tag tooltips ──────────────────────────────────────────────────────────
  //
  // What a name and an id cannot say: the aliases and description that tell two
  // similarly named tags apart. Two callers - the viewer's rows, where they are the
  // whole point of hovering, and the run dialog's closing recap, where the tags are
  // the only ones a user is deciding about. Neither is worth putting `description` on
  // the run's own tag query for; both fetch it where it is needed. See §5a. The
  // tooltip itself is Core's `tagTooltip`, and `tagHasDetail` says whether a recap's
  // tag has one.

  // One query for the tags a recap names - tens of them, after a scan that read the
  // library - rather than two more fields on every tag in the hierarchy. Resolves to
  // a map, and to an empty one if the query fails: this buys a tooltip, not a run,
  // and an [ERROR] line about it in a log being read for what was written would cost
  // more than a recap that does not hover.
  function loadTagDetail(ids) {
    if (!ids.length) return Promise.resolve({});
    // Through Core's `readByIds`: a tag deleted since only missing from the answer (the user, 2026-11-09).
    return C.readByIds(ids, function (some) {
      return gqlRequest('query NPTTagDetail($ids: [ID!]) { findTags(ids: $ids) { tags { id name aliases description } } }', { ids: some });
    }).then(function (data) {
      var out = {};
      ((((data || {}).findTags || {}).tags) || []).forEach(function (t) { out[t.id] = t; });
      return out;
    }, function () { return {}; });
  }

  // ── Exclusion filters ─────────────────────────────────────────────────────

  function makeFilters(settings, graph) {
    // Trimmed, so stray padding around the separator does not become the
    // separator; trimming to nothing simply means the whitespace default, which is
    // also the only way to ask for a plain space.
    var sep         = (settings.c4TagNameSeparator || '').trim();
    var addCF       = (settings.c5ExcludeAddTagWithCustomFieldName || '').trim();
    var removeCF    = (settings.c6ExcludeRemoveTagWithCustomFieldName || '').trim();
    var addTerms    = splitTerms(settings.c2ExcludeAddTagNameContains, sep);
    var removeTerms = removeTermsOf(settings);

    // Returns why the tag is blocked, or null. A reason string rather than a bare
    // boolean so the hierarchy viewer can say *which* filter is protecting a tag
    // without a second copy of these rules going out of step with this one.
    function blockReason(id, cfName, terms) {
      var t = graph.byId[id];
      if (!t) return 'unknown to Stash';         // never touch it
      if (graph.cyclic[id]) return 'in a hierarchy cycle';
      if (settings.c1ExcludeTagWithIgnoreAutoTag && t.ignore_auto_tag) return 'Ignore Auto Tag';
      // Presence alone excludes; the value is never inspected. hasOwnProperty
      // rather than `in`, or inherited keys like "constructor" match every tag.
      if (cfName && t.custom_fields && hasOwn(t.custom_fields, cfName)) {
        return 'custom field "' + cfName + '"';
      }
      if (terms.length && nameMatchesAny(t.name || '', terms)) return 'name filter';
      return null;
    }

    return {
      canAdd:    function (id) { return !blockReason(id, addCF, addTerms); },
      canRemove: function (id) { return !blockReason(id, removeCF, removeTerms); },
      protections: function (id) {
        return { add: blockReason(id, addCF, addTerms), remove: blockReason(id, removeCF, removeTerms) };
      },
      // What Unprune puts back: a tag whose name Never Remove Tags Whose Name Contains protects - not one kept by
      // the custom field or Ignore Auto Tag - and that Roll-Up may add.
      unprunes: function (id) {
        var t = graph.byId[id];
        return !!t && !!removeTerms.length && nameMatchesAny(t.name || '', removeTerms) && !blockReason(id, addCF, addTerms);
      },
    };
  }

  // ── Planning ──────────────────────────────────────────────────────────────

  // Title is optional on scenes, galleries and images alike, so fall back the way
  // Stash's own UI does rather than logging "untitled" at the user: the file name,
  // and for a gallery that is a folder rather than a zip, the folder name (Core's
  // `displayName`). Which
  // of these fields exists is decided by the type's `fields` - a type that does
  // not ask for files simply has none here.
  // The bare name, as Undo History records it; `entityLabel` is the log's, quoted, with the id.
  function entityName(type, ent) {
    var name = displayName(ent);
    if (!name && type.key === 'markers' && ent.primary_tag) name = ent.primary_tag.name;
    return name || '';
  }
  // Its name is its file's, the entity having no title - so Undo History marks it (the user, 2026-11-16).
  function fileNamed(type, ent) { return (type.key !== 'markers' && !(ent.title || ent.name) && !!C.entityFile(ent)) || undefined; }
  // A line's name for an entity: its title quoted, then its id. With no title, its file bare and the id - `changeParts` says
  // "Untitled" before it (the user, 2026-11-20: "It should read '[<Action>] Untitled Scene ' (in the color of the action) +
  // '<filename> [<id>]' (link color)").
  function entityLabel(type, ent) {
    var own = ent.title || ent.name || (type.key === 'markers' && ent.primary_tag ? ent.primary_tag.name : ''), file = own ? '' : C.entityFile(ent);
    return (own ? C.nameText(own, '') + ' ' : file ? file + ' ' : '') + '[' + ent.id + ']';
  }

  // Ids arrive from GraphQL as strings but are also used as object keys, so compare
  // them as strings rather than trusting both sides to be the same type.
  function indexOfId(ids, id) {
    if (id == null) return -1;
    for (var i = 0; i < ids.length; i++) if (String(ids[i]) === String(id)) return i;
    return -1;
  }

  // Is `a` the better "due to" tag than the incumbent `b`? The lowest-level tag
  // wins: if one is an ancestor of the other it is the higher of the two and
  // loses. Neither being an ancestor of the other (a diamond, or two unrelated
  // children of one parent) is a real tie, broken on lowest id - `for...in` order
  // is not guaranteed, and a log line that shuffles between runs cannot be audited.
  function betterReason(graph, a, b) {
    if (a === b) return false;
    if (hasOwn(graph.ancestorsOf(a), b)) return true;
    if (hasOwn(graph.ancestorsOf(b), a)) return false;
    return lowerId(a, b);
  }

  // Narrow the entity's full implied-tag map to just the tags being written, so a
  // six-figure plan is not carrying an ancestor map per entry.
  function reasonsFor(implied, ids) {
    var out = {};
    ids.forEach(function (tid) { if (hasOwn(implied, tid)) out[tid] = implied[tid]; });
    return out;
  }

  // What Stash orders a tag by: `COALESCE(tags.sort_name, tags.name)`. sort_name is
  // nullable and never shown in the UI - it exists purely to override the name for
  // sorting - so an empty one is no override at all.
  function tagSortKey(graph, id) {
    var t = graph.byId[id];
    if (!t) return '';
    return (t.sort_name || '').trim() || t.name || '';
  }

  // Stash applies its own NATURAL_CI collation to that key: case-insensitive, and
  // numeric runs compared as numbers, so "Volume 2" precedes "Volume 10" instead of
  // following it. Intl.Collator is the closest thing the browser has; where it is
  // missing this degrades to a case-insensitive compare rather than failing, and
  // the id tie-break at the call site keeps the order total either way.
  var collateNames = (function () {
    try {
      if (typeof Intl !== 'undefined' && Intl && Intl.Collator) {
        var c = new Intl.Collator(undefined, { numeric: true, sensitivity: 'accent' });
        return function (a, b) { return c.compare(a, b); };
      }
    } catch (e) { /* fall through to the plain compare */ }
    return function (a, b) {
      var la = String(a).toLowerCase(), lb = String(b).toLowerCase();
      return la === lb ? 0 : (la < lb ? -1 : 1);
    };
  }());

  // Counts entities per tag over a whole plan. A run only ever writes in one
  // direction, so the two lists never need keeping apart here.
  function planTagCounts(plan, dir) {
    var counts = {};
    plan.forEach(function (entry) {
      (dir === 'remove' ? entry.remove : entry.add).forEach(function (tid) {
        counts[tid] = (hasOwn(counts, tid) ? counts[tid] : 0) + 1;
      });
    });
    return counts;
  }

  // The per-entity lines answer "what happened to this entity". This answers
  // "which tags did this run touch, and how widely" - the question actually being
  // asked before trusting a Prune across a whole library, and one that a
  // six-figure log cannot be read for. Ordered the way Stash orders tags, so the
  // line can be read against the tag list in the UI without re-sorting it by eye,
  // with the id as the final tie-break - Stash uses one too, and two tags in
  // different parts of the hierarchy are allowed to share a name.
  // Returned as segments rather than a string: each tag becomes its own span so it
  // can carry the tooltip above, which is what tells two tags with the same name
  // apart without leaving the dialog. `detail` is optional - without it the line is
  // exactly what it always was, which is also what a failed detail query leaves.
  function tagSummaryParts(graph, counts, verb, detail) {
    var ids = [], id;
    for (id in counts) if (hasOwn(counts, id)) ids.push(id);
    if (!ids.length) return null;
    ids.sort(function (a, b) {
      var c = collateNames(tagSortKey(graph, a), tagSortKey(graph, b));
      if (c) return c;
      return lowerId(a, b) ? -1 : 1;
    });
    var parts = [{ text: plural(ids.length, 'tag') + ' ' + verb + ': ' }];
    ids.forEach(function (tid, i) {
      var d = detail && hasOwn(detail, tid) ? detail[tid] : null;
      parts.push({
        text: tagLabel(graph, tid) + ' x' + counts[tid],
        // A link and a tooltip on one segment: the hover says what the tag is, the
        // click goes to it. The count rides inside the link here rather than beside
        // it - unlike the sibling's ", +2 more", `x3` is a fact about this tag.
        href: entityHref('tags', tid),
        title: d && tagHasDetail(d) ? tagTooltip(d, tid, 'unknown') : null,
        tip: tid,
      });
      if (i < ids.length - 1) parts.push({ text: ', ' });
    });
    return parts;
  }

  function summaryTagIds(counts) {
    var ids = [], id;
    for (id in counts) if (hasOwn(counts, id)) ids.push(id);
    return ids;
  }

  // Where an entity of each type lives in Stash's UI, keyed by `TYPES[].key` - which
  // is already the plural the URL uses. A Scene Marker is deliberately absent: it has
  // no page of its own, so a marker's name stays plain text on the line, and nothing
  // else has to know about the exception.
  var ROUTES = {
    scenes: '/scenes/', images: '/images/', galleries: '/galleries/', groups: '/groups/',
    performers: '/performers/', studios: '/studios/', tags: '/tags/',
  };

  function entityHref(key, id) {
    return ROUTES[key] ? ROUTES[key] + id : null;
  }

  // One log line for one tag on one entity, in either direction, as segments rather
  // than a string: everything the line names is a thing with a page, and a plan is
  // read to decide whether a change is right - "which of the two tags called Blonde
  // is that" and "what else is on this scene" are the questions it is read for.
  //
  // The tags are linked as well as the entity, and that is not the sibling's
  // arrangement: `PropagateTagsAndPerformers` hovers a tag to a card instead. This
  // plugin has no cards, and its whole subject is tags - one dead name in the middle
  // of a line about it would be the odd part.
  //
  // `partsText` is what goes into `lines`, so Copy Log hands over exactly the text it
  // always did. `why` is the present tag that implies `tid`, or null for no "due to".
  // `prefix` is the undo's "Undo - ", which belongs to no entity.
  function changeParts(graph, type, id, label, tid, why, prefix) {
    var parts = [];
    if (prefix) parts.push({ text: prefix });
    // The entity carries a card as well as a link: a plan is read to decide whether a
    // change is right, and "what else is on this scene" is half of that. A Scene Marker
    // has neither - no page, and no by-id query in Stash to ask with.
    // No title - `entityLabel` opens with no quote: "Untitled Scene " is the line's own text, in its color, and the link the file and id.
    var untitled = label.charAt(0) !== '"';
    if (untitled) parts.push({ text: C.nameLead(type.label, '') });   // Core's words (the user, 2026-11-20: "Every plugin, through Core")
    parts.push({ text: (untitled ? '' : type.label + ' ') + label, href: entityHref(type.key, id),
      ent: { type: type.key, id: id } });
    parts.push({ text: ' - ' });
    // The tags on the line hover to the same card as the entity does - the recap's own
    // tooltip says what a tag is once per run, and this line is where the decision is
    // actually made. It is the shared card rather than that tooltip because the card
    // carries the tag's picture, and because it is one fetch this plugin does not have
    // to arrange for itself.
    parts.push({ text: 'Tag ' + tagLabel(graph, tid), href: entityHref('tags', tid),
      ent: { type: 'tags', id: tid } });
    if (why) {
      parts.push({ text: ' - due to ' });
      parts.push({ text: tagLabel(graph, why), href: entityHref('tags', why),
        ent: { type: 'tags', id: why } });
    }
    return parts;
  }

  // Every caller logs the same two things about a line, so they say it once.
  function logChange(run, kind, parts) {
    run.log(kind, partsText(parts), parts);
  }

  // Returns { add: [], remove: [], reason: {} } - both lists may be empty. `mode`
  // is 'prune' or 'rollup'; only one direction is ever populated. `reason` maps
  // each tag being written to the present tag that implies it.
  // The planner proper, over a bare set of tag ids rather than an entity: the API
  // above needs the same answer for a tag list that is not on anything yet, and a
  // second copy of these rules living beside this one is the exact drift it exists
  // to stop.
  //
  // `candidates` is the removable list, in the order the caller wants them reported;
  // `present` is everything that counts as being there. They differ for a marker,
  // whose primary tag counts as present - so it can imply the removal of its own
  // ancestors from the marker's other tags - but is never itself added or removed.
  //
  // Always returns a full record, including what it declined to touch and why: the
  // scan wants "is there anything to do", a caller drawing a list wants to explain a
  // tag it is leaving alone, and only one of those can be expressed as `null`.
  function planTagSet(candidates, present, mode, ctx) {
    // Maps an implied tag to the present tag that implies it, rather than to a
    // bare `true`: that tag is the "due to" in the log, and it is what makes a
    // planned change explainable without the reader rebuilding the hierarchy in
    // their head. Where several present tags imply the same ancestor, the lowest
    // one wins - see betterReason.
    var implied = {}, id, k;
    for (id in present) {
      if (!hasOwn(present, id)) continue;
      var anc = ctx.graph.ancestorsOf(id);
      for (k in anc) {
        if (!hasOwn(anc, k)) continue;
        if (!hasOwn(implied, k) || betterReason(ctx.graph, id, implied[k])) implied[k] = id;
      }
    }

    var out = { add: [], remove: [], protected: {}, implied: implied, reason: {} };

    if (mode === 'prune') {
      // Computed against the original tag set, never against a set being mutated as
      // the loop runs: ancestry belongs to the tag graph, not to the entity, so the
      // result does not depend on the order tags are visited.
      candidates.forEach(function (tid) {
        if (!hasOwn(implied, tid)) return;
        var why = ctx.filters.protections(tid).remove;
        if (why) { out.protected[tid] = why; return; }
        out.remove.push(tid);
      });
      // The tag named as the reason is never itself removed here: anything that
      // implied it would be a strictly lower candidate for the same ancestor, and
      // would have won. So a Prune line always points at a tag that survives.
      out.reason = reasonsFor(implied, out.remove);
      return out;
    }

    for (k in implied) {
      if (!hasOwn(implied, k)) continue;
      if (hasOwn(present, k)) continue;
      // A tag the filters reject is skipped on its own; its parents are still
      // added. The filters describe a tag, not a wall in the hierarchy.
      var w = ctx.filters.protections(k).add;
      if (w) { out.protected[k] = w; continue; }
      out.add.push(k);
    }
    out.reason = reasonsFor(implied, out.add);
    return out;
  }

  // A plan entry's `reason` is a list in step with the list it writes - `add`, or
  // `remove` in a Prune - rather than `planTagSet`'s map keyed by tag id. V8 keeps
  // integer-like keys as a holey array as long as the largest id, so nine tags among
  // ids up to 2,000 cost about 4 KB an entry, and a library-wide plan holds a million.
  function planEntity(type, ent, mode, ctx) {
    var s = ctx.settings;
    if (s.b2ExcludeOrganized && type.organized && ent.organized) return null;

    var tagIds = (ent.tags || []).map(function (t) { return t.id; });

    var present = {};
    tagIds.forEach(function (id) { present[id] = true; });
    if (type.key === 'markers' && ent.primary_tag) present[ent.primary_tag.id] = true;

    if (ctx.excludeTagId && present[ctx.excludeTagId]) return null;

    var p = planTagSet(tagIds, present, mode === MODE_UNPRUNE ? MODE_PRUNE : mode, ctx);
    var list = mode === MODE_PRUNE ? p.remove : mode === MODE_ROLLUP ? p.add : [];
    // A one-entity Prune - the entity button's run where its edit cannot be staged - only removes, as the button says.
    var back = mode === MODE_UNPRUNE || (mode === MODE_PRUNE && s.c7UnpruneWhilePruning && !ctx.scoped) ? unpruned(p.implied, present, ctx) : [];
    if (!list.length && !back.length) return null;
    // In step with `remove` then `add` (`reasonOf`); an unpruned tag's reason is the lowest tag implying it.
    var reason = list.map(function (tid) { return p.reason[tid]; }).concat(back.map(function (tid) { return p.implied[tid]; }));
    return mode === MODE_ROLLUP ? { add: list, remove: [], reason: reason } : { add: back, remove: list, reason: reason };
  }

  // The ancestors missing from the entity that Unprune puts back.
  function unpruned(implied, present, ctx) {
    var out = [];
    for (var k in implied) if (hasOwn(implied, k) && !hasOwn(present, k) && ctx.filters.unprunes(k)) out.push(k);
    return out;
  }

  // A plan entry's reason for one of its tags: `reason` runs through `remove`, then `add`.
  function reasonOf(entry, dir, tid) {
    return dir === 'REMOVE' ? entry.reason[entry.remove.indexOf(tid)] : entry.reason[entry.remove.length + entry.add.indexOf(tid)];
  }

  function entityQuery(type, withSort) {
    var filter = withSort
      ? '{ page: $page, per_page: $per, sort: "id", direction: ASC }'
      : '{ page: $page, per_page: $per }';
    return 'query NPT_' + type.find + '($page: Int!, $per: Int!) {' +
      '  ' + type.find + '(filter: ' + filter + ') {' +
      '    count ' + type.node + ' { ' + type.fields + (type.organized ? ' organized' : '') +
      ' tags { id } }' +
      '  }' +
      '}';
  }

  // Pages through one entity-type, appending plan entries as it goes.
  function scanType(type, mode, ctx) {
    var per = type.pageSize || PAGE_SIZE;
    var page = 1;
    var seen = 0;
    var useSort = true;

    function fetchPage() {
      return gqlRequest(entityQuery(type, useSort), { page: page, per: per })
        .catch(function (e) {
          // Sorting by id keeps paging stable, but it is an assumption about every
          // one of seven find queries. If Stash rejects it, page unsorted rather
          // than dropping the whole type.
          if (!useSort || page !== 1) throw e;
          useSort = false;
          ctx.run.log('WARN', type.plural + ' - sorting by id was rejected, paging unsorted: ' + e.message);
          return gqlRequest(entityQuery(type, false), { page: page, per: per });
        });
    }

    function nextPage() {
      if (ctx.run.cancelled) return Promise.resolve();
      return fetchPage().then(function (data) {
        var result = data[type.find] || {};
        var list = result[type.node] || [];
        ctx.run.total[type.key] = result.count || 0;
        list.forEach(function (ent) {
          var delta = planEntity(type, ent, mode, ctx);
          seen++;
          if (!delta) return;
          var label = entityLabel(type, ent);
          ctx.run.plan.push({
            type: type, id: ent.id, label: label, name: entityName(type, ent), file: fileNamed(type, ent),
            add: delta.add, remove: delta.remove, reason: delta.reason,
          });
          delta.remove.forEach(function (tid) {
            logChange(ctx.run, 'REMOVE',
              changeParts(ctx.graph, type, ent.id, label, tid, reasonOf(delta, 'REMOVE', tid)));
          });
          delta.add.forEach(function (tid) {
            logChange(ctx.run, 'ADD',
              changeParts(ctx.graph, type, ent.id, label, tid, reasonOf(delta, 'ADD', tid)));
          });
        });
        ctx.run.scanned[type.key] = seen;
        ctx.run.renderProgress();
        if (!list.length || seen >= (result.count || 0)) return;
        page++;
        return nextPage();
      }, function (e) {
        ctx.run.log('ERROR', type.plural + ' page ' + page + ' - ' + type.find + ' failed: ' + e.message);
        ctx.run.errors++;
      });
    }

    return nextPage();
  }

  // One entity, planned exactly as the library walk plans each of its own - same
  // `planEntity`, same ctx, same plan entry, same log lines. A second planner here is how
  // a button and the task come to disagree about what a scene needs.
  function scanOne(type, id, mode, ctx) {
    return gqlRequest(autoEntityQuery(type), { ids: [String(id)] }).then(function (data) {
      var list = (data[type.find] || {})[type.node] || [];
      ctx.run.total[type.key] = list.length;
      ctx.run.scanned[type.key] = list.length;
      if (!list.length) {
        ctx.run.log('WARN', type.label + ' [' + id + '] could not be read; it may have gone ' +
          'since the button was drawn.');
        ctx.run.renderProgress();
        return;
      }
      list.forEach(function (ent) {
        var delta = planEntity(type, ent, mode, ctx);
        if (!delta) return;
        var label = entityLabel(type, ent);
        ctx.run.plan.push({ type: type, id: ent.id, label: label, name: entityName(type, ent), file: fileNamed(type, ent),
          add: delta.add, remove: delta.remove, reason: delta.reason });
        delta.remove.forEach(function (tid) {
          logChange(ctx.run, 'REMOVE', changeParts(ctx.graph, type, ent.id, label, tid, reasonOf(delta, 'REMOVE', tid)));
        });
        delta.add.forEach(function (tid) {
          logChange(ctx.run, 'ADD', changeParts(ctx.graph, type, ent.id, label, tid, reasonOf(delta, 'ADD', tid)));
        });
      });
      ctx.run.renderProgress();
    }, function (e) {
      ctx.run.log('ERROR', type.label + ' [' + id + '] could not be read: ' + e.message);
      ctx.run.errors++;
    });
  }

  // ── Applying ──────────────────────────────────────────────────────────────

  // Entities needing the same change are updated together: the same redundant
  // parent turns up on thousands of entities, so grouping by delta turns tens of
  // thousands of mutations into a few hundred. Grouping is per type, since each
  // type has its own mutation anyway.
  function buildBatches(plan) {
    var groups = {}, order = [];
    // A Prune that also unprunes holds both: its removals and its additions go in two batches.
    plan.forEach(function (entry) {
      ['REMOVE', 'ADD'].forEach(function (mode) {
        var list = mode === 'REMOVE' ? entry.remove : entry.add;
        if (!list.length) return;
        var tagIds = list.slice().sort();
        var key = entry.type.key + '|' + mode + '|' + tagIds.join(',');
        if (!hasOwn(groups, key)) {
          groups[key] = { type: entry.type, mode: mode, tagIds: tagIds, entries: [] };
          order.push(key);
        }
        groups[key].entries.push(entry);
      });
    });

    var batches = [];
    order.forEach(function (key) {
      var g = groups[key];
      for (var i = 0; i < g.entries.length; i += CHUNK_SIZE) {
        batches.push({
          type: g.type, mode: g.mode, tagIds: g.tagIds,
          entries: g.entries.slice(i, i + CHUNK_SIZE),
        });
      }
    });
    return batches;
  }

  function bulkMutation(type) {
    return 'mutation NPT_' + type.bulk + '($input: ' + type.bulkInput + '!) {' +
      '  ' + type.bulk + '(input: $input) { id }' +
      '}';
  }

  function batchIds(batch) {
    return batch.entries.map(function (e) { return e.id; });
  }

  // Entities in a batch that could not be written are not counted as changed, and
  // the ids are sampled rather than listed: a failed 100-id chunk should not put a
  // hundred ids on one log line.
  function batchFailed(batch, run, verb, e) {
    var ids = batchIds(batch);
    run.log('ERROR', batch.type.plural + ' - ' + verb + ' ' + batch.type.bulk + ' failed for ' +
      ids.length + ' entities (ids ' + ids.slice(0, 5).join(', ') +
      (ids.length > 5 ? ', …' : '') + '): ' + e.message);
    run.errors++;
  }

  // Undo History, which ᝯㄝₓ Core keeps: a batch landed is, per entity, the tags it
  // added or took away - recorded as that delta, which is what an undo checks is still
  // true and what it reverses, whatever else the entity gained since. Library-wide only
  // for the unscoped task: a save's reaction and a button's scoped run keep their images.
  function journalPass(label, libraryWide) {
    return coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: label, libraryWide: !!libraryWide });
  }

  function journalBatch(run, batch, mode) {
    if (!run.journalRun) return;
    run.journalRun.entries(batch.entries.map(function (entry) {
      return { type: batch.type.key, id: String(entry.id), name: entry.name || '', file: entry.file, field: 'tag_ids',
        before: mode === 'ADD' ? [] : batch.tagIds.slice(), after: mode === 'ADD' ? batch.tagIds.slice() : [] };
    }));
  }

  function applyBatch(batch, run, graph) {
    return gqlRequest(bulkMutation(batch.type), {
      input: { ids: batchIds(batch), tag_ids: { ids: batch.tagIds, mode: batch.mode } },
    }).then(function () {
      // Recorded only once the server has taken it, so Undo can never try to
      // reverse a write that never landed.
      batch.run = run.journalRun ? run.journalRun.id : null;
      run.undoable.push(batch);
      journalBatch(run, batch, batch.mode);
      batch.entries.forEach(function (entry) {
        batch.tagIds.forEach(function (tid) {
          // Entities are batched by identical delta, but each carries its own
          // reasons - the same redundant parent is rarely redundant for the same
          // cause twice - so the line is built per entry, not per batch. The batch's
          // ids are sorted, the entry's reasons follow its own list's order.
          logChange(run, batch.mode,
            changeParts(graph, batch.type, entry.id, entry.label, tid, reasonOf(entry, batch.mode, tid)));
          var seen = run.appliedTags[batch.mode];
          seen[tid] = (hasOwn(seen, tid) ? seen[tid] : 0) + 1;
        });
        // An entity in two batches is one entity change.
        if (!entry.landed) { entry.landed = true; run.applied++; }
      });
    }, function (e) {
      // No answer at all - the connection dropped, or the answer was no JSON - may follow a write Stash made: kept for
      // Undo and Undo History, which reverse a delta and so do nothing where it never landed (review 2026-11-02; SFM's
      // "unknown"). By name, as the error may come from another realm; Core's `unanswered`, an answer that was no GraphQL.
      if (e && (e.name === 'TypeError' || e.name === 'SyntaxError' || e.unanswered)) {
        batch.run = run.journalRun ? run.journalRun.id : null;
        run.undoable.push(batch);
        journalBatch(run, batch, batch.mode);
        run.log('WARN', batch.type.plural + ' - ' + batch.mode.toLowerCase() + ' of ' + plural(batch.entries.length, 'entity', 'entities') +
          ': no answer came back (' + (e.message || e.name) + '), so it may have landed. Kept for Undo and in Undo History; Rescan to see.');
      }
      // The whole batch failed, so none of its entities changed and none are
      // logged as changed.
      batchFailed(batch, run, 'apply', e);
      // An entity in two batches is one entity change, failed once.
      batch.entries.forEach(function (entry) { if (!entry.failedOnce) { entry.failedOnce = true; run.failed++; } });
    });
  }

  // The same mutation with ADD and REMOVE swapped. A delta, not a restore: it puts
  // back exactly the tag assignments this batch changed and touches nothing else,
  // which is what lets it run over a library that has moved on since - and equally
  // what stops it from being a substitute for a database backup.
  function undoBatch(batch, run, graph) {
    var mode = batch.mode === 'ADD' ? 'REMOVE' : 'ADD';
    return gqlRequest(bulkMutation(batch.type), {
      input: { ids: batchIds(batch), tag_ids: { ids: batch.tagIds, mode: mode } },
    }).then(function () {
      // Dropped from the record as it is reversed, so a Stop halfway leaves behind
      // exactly the batches that are still applied.
      var at = run.undoable.indexOf(batch);
      if (at !== -1) run.undoable.splice(at, 1);
      // Recorded from the pass that wrote it, reversed, so that run reads as undone in
      // the history rather than staying live beside a second run that cancels it.
      if (run.journalRun && batch.run) {
        batch.entries.forEach(function (entry) {
          // By field: an entity in a REMOVE and an ADD batch has an entry in each, and this undoes one.
          run.journalRun.reverse(batch.run, batch.type.key, String(entry.id), 'tag_ids', batch.tagIds.slice());
        });
      }
      batch.entries.forEach(function (entry) {
        batch.tagIds.forEach(function (tid) {
          // No "due to" clause: the reason explained why the tag was written, and
          // this line is that write being taken back.
          logChange(run, mode,
            changeParts(graph, batch.type, entry.id, entry.label, tid, null, 'Undo - '));
          var back = run.undoneTags[mode];
          back[tid] = (hasOwn(back, tid) ? back[tid] : 0) + 1;
        });
        if (!entry.undoneOnce) { entry.undoneOnce = true; run.undone++; }
      });
    }, function (e) {
      batchFailed(batch, run, 'undo', e);
      batch.entries.forEach(function (entry) { if (!entry.undoFailedOnce) { entry.undoFailedOnce = true; run.undoFailed++; } });
    });
  }

  // Entities, not batch places: one in a REMOVE and an ADD batch is one change to undo.
  function undoableCount(batches) {
    var stamp = {}, n = 0;   // marked once a count, not looked up: a library-wide undo holds tens of thousands
    batches.forEach(function (b) { b.entries.forEach(function (e) { if (e._counted !== stamp) { e._counted = stamp; n++; } }); });
    return n;
  }

  // ── Dialog ────────────────────────────────────────────────────────────────

  var STYLE_ID = 'npt-style';
  var CSS =
    // Kept literally identical to MergePerformerTagsToScenes' TASK_CSS wherever the
    // two dialogs overlap, down to the hex values. They are separate strings because
    // the plugins share no module, not because they are meant to look different;
    // `style` pins the overlap. #202b33 is Blueprint's dark-gray2,
    // the step Stash's page uses; every dim gray in these dialogs was chosen against
    // it - the log's #a7b6c2 and #a0b0bc, and the tree's #3c4f5d hover and #425a6b
    // selection - and they separate better on it than on the lighter #30404d.
    '.npt-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.npt-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.npt-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.npt-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.npt-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    // A loop with the sibling's tag paths, named: on the settings group, and in Auto-Mode Settings' head.
    '.npt-loop{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-highlight,#ffc107);background:rgba(255,193,7,.12);' +
    'color:var(--gttx-highlight,#ffc107);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;font-weight:600;}' +
    '.npt-loop span{font-weight:400;}.npt-loop .btn{margin-left:.6rem;}' +
    '.npt-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.npt-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.npt-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.npt-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    '.npt-line{white-space:pre-wrap;word-break:break-word;}' +
    // An entity named in the log is a link to it. The same blue the siblings' result
    // lines use, underlined only on hover so a log full of them does not read as a
    // page of underlines. It is the color a REMOVE line is already written in, so on
    // those lines the hover and the pointer are the whole affordance - which is the
    // same bargain the tag tooltips took, and better than a rule that only this
    // plugin's copy of the shared chrome would carry.
    '.npt-elink{text-decoration:none;}' +
    '.npt-elink:hover{text-decoration:underline;}' +
    // The box a tag's tooltip opens instead of the browser's own, which cannot hold a
    // picture. Fixed to the viewport and placed from the node, because the logs these
    // open over are `overflow:auto` boxes that would clip a positioned child against
    // their own top edge. `pointer-events:none` is load-bearing: a box that took the
    // pointer would fire mouseleave on the node, close, hand the pointer back and
    // reopen. Unprefixed, like the Reload UI button's id - every plugin that names an
    // entity draws this one box and it belongs to none of them.
    '.gttx-tipbox{display:none;position:fixed;left:0;top:0;z-index:2010;' +
    'width:20rem;max-width:90vw;padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);' +
    'border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;' +
    'white-space:pre-wrap;pointer-events:none;text-align:left;font-family:inherit;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-tipbox.gttx-tip-open{display:block;}' +
    '.gttx-tipbox img{display:block;width:100%;max-height:14rem;object-fit:contain;' +
    'margin-bottom:.4rem;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    // The mark beside a setting that names a custom field. Gray and `cursor:help`,
    // not the tag links' blue: it opens a tooltip and goes nowhere. Shared and
    // unprefixed like the tip box above, and for the same reason - every plugin that
    // names a custom field draws the identical mark.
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
    '.npt-ERROR{color:var(--gttx-error,#ff7373);} .npt-WARN{color:var(--gttx-highlight,#ffc107);} .npt-REMOVE{color:var(--gttx-bad,#ff7b72);}' +
    '.npt-ADD{color:var(--gttx-good,#84d68a);} .npt-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.npt-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.npt-foot button{margin-right:.5rem;}.npt-foot .npt-unselall{margin-left:auto;}' +
    // **`!important`, because a hidden utility that loses a cascade is not one.** Every
    // one of these rules is a single class, so the last one written wins - and this one
    // is written before the strips and rows that set their own `display`. A `-hidden` on
    // one of those did nothing at all, which is how Find & Replace shipped a row that
    // stayed on screen with the checkbox that reveals it switched off.
    '.npt-hidden{display:none !important;}' +
    '.npt-search{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);position:relative;' +
    'display:flex;gap:.5rem;align-items:center;}' +
    // Its own class: `.search` is one rule in every plugin, and only this one's row holds four controls a box.
    '.npt-search-wraps{flex-wrap:wrap;}' +
    '.npt-filter-wrap{flex:1 1 0;display:flex;align-items:center;gap:.35rem;min-width:16rem;}' +
    '.npt-find-wrap{flex:1 1 0;display:flex;align-items:center;gap:.35rem;min-width:22rem;}' +
    '.npt-inputwrap{position:relative;display:flex;align-items:center;flex:1 1 0;}' +
    '.npt-find-input{flex:1 1 auto;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);' +
    'border-radius:3px;padding:.25rem 1.9rem .25rem .5rem;}' +
    '.npt-find-count{color:var(--gttx-dim,#a0b0bc);font-size:var(--gttx-fs-small,.75rem);white-space:nowrap;min-width:9rem;}' +
    '.npt-find-step{padding:.1rem .45rem;line-height:1.2;}' +
    '.npt-histkept{display:flex;align-items:center;gap:.25rem;color:var(--gttx-dim,#a0b0bc);font-size:var(--gttx-fs-small,.75rem);margin:0;white-space:nowrap;}' +
    '.npt-histkept-input{direction:rtl;text-align:right;width:3.2rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);' +
    'border:1px solid var(--gttx-border,#394b59);border-radius:3px;padding:.1rem .35rem;}' +
    '.npt-search-input{flex:1 1 auto;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);' +
    'border-radius:3px;padding:.25rem 1.9rem .25rem .5rem;}' +
    '.npt-clear{position:absolute;right:.35rem;top:50%;transform:translateY(-50%);' +
    'background:none;border:0;color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-title,1.1rem);line-height:1;cursor:pointer;' +
    'padding:0 .35rem;}' +
    '.npt-clear:hover{color:var(--gttx-fg,#f5f8fa);}' +
    '.npt-split{flex:1 1 auto;display:flex;min-height:18rem;overflow:hidden;}' +
    '.npt-tree{flex:2 1 0;overflow:auto;padding:.5rem 0;font-size:var(--gttx-fs-strong,.85rem);}' +
    '.npt-inspect{flex:1 1 0;overflow:auto;padding:.5rem 1rem;border-left:1px solid var(--gttx-border,#394b59);' +
    'font-size:var(--gttx-fs-body,.8rem);min-width:14rem;}' +
    '.npt-row{padding:.1rem 1rem;cursor:pointer;white-space:nowrap;}' +
    '.npt-row:hover{background:var(--gttx-raised,#3c4f5d);}' +
    // A neutral gray, not a blue one: the blue badges on it read 3.85:1 on the old one, 5.3:1 here (the user, 2026-10-29).
    '.npt-row-sel{background:var(--gttx-chosen,#404346);}' +
    // Core's fold arrow (`.gttx-twisty`), its trailing space kept for Copy View, so set to the left of its slot.
    '.npt-twisty{display:inline-block;width:1.1rem;}.npt-row>.npt-twisty{text-align:left;width:1.3rem;}' +
    '.npt-tag-name{font-family:var(--gttx-mono,monospace);}' +
    '.npt-badge{margin-left:.5rem;font-size:var(--gttx-fs-small,.75rem);padding:0 .3rem;border-radius:3px;}' +
    '.npt-b-diamond{color:var(--gttx-accent,#7cc4ff);} .npt-b-repeat{color:var(--gttx-muted,#a7b6c2);font-style:italic;}' +
    '.npt-b-prot{color:var(--gttx-highlight,#ffc107);} .npt-b-cycle{color:var(--gttx-error,#ff7373);} .npt-b-dim{color:var(--gttx-dim,#a0b0bc);}' +
    '.npt-b-keep{color:var(--gttx-highlight,#ffc107);opacity:.65;} .npt-b-keepleaf{color:var(--gttx-bad,#ff7b72);opacity:1;}' +
    '.npt-shield{display:inline-block;width:.8rem;height:.95rem;vertical-align:-.15rem;}' +
    '.npt-shield svg{display:block;width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round;}' +
    '.npt-b-act{cursor:pointer;text-decoration:underline dotted;}' +
    '.npt-b-act:hover{background:var(--gttx-raised,#3c4f5d);}' +
    '.npt-i-link{cursor:pointer;}' +
    '.npt-i-link:hover{color:var(--gttx-accent,#7cc4ff);}' +
    // `display:block` because it is an `<a>`: an inline box would drop the margin
    // under it, and the color is inherited so the link still reads as the heading it
    // is rather than as Stash's blue.
    '.npt-i-title{display:block;font-size:var(--gttx-fs-sub,.95rem);font-weight:600;margin-bottom:.4rem;' +
    'font-family:monospace;color:inherit;text-decoration:none;}' +
    '.npt-i-title:hover{color:var(--gttx-accent,#7cc4ff);}' +
    '.npt-i-pic img{display:block;max-width:100%;max-height:12rem;margin:.2rem 0 .4rem;border-radius:4px;}' +
    '.npt-i-label{color:var(--gttx-accent,#7cc4ff);margin-top:.6rem;}' +
    '.npt-i-body{color:var(--gttx-fg2,#d6dee4);white-space:pre-wrap;word-break:break-word;}' +
    '.npt-i-hint{color:var(--gttx-dim,#a0b0bc);}' +
    // The per-type mode selectors, in the head of the run dialog and as the whole
    // body of the settings one. A grid rather than a flex row: seven labels of very
    // different lengths line their selects up only if the columns are shared. The
    // columns are fixed and packed to the left rather than stretched across the dialog,
    // so each select stays close to the name it sets.
    '.npt-modes{display:grid;grid-template-columns:repeat(auto-fill,12.5rem);' +
    'justify-content:start;gap:.35rem .5rem;margin:.5rem 0;}' +
    // The select sits at the far end of its column so the seven line up, and the
    // label is right-aligned against it: a flexing label puts its text next to the
    // select it names rather than at the opposite end of the row, which is what made
    // the aligned column read as belonging to the next type along.
    '.npt-mode-row{display:flex;align-items:center;gap:.35rem;}' +
    '.npt-mode-name{color:var(--gttx-fg2,#d6dee4);font-size:var(--gttx-fs-strong,.85rem);flex:1;text-align:right;}' +
    // Byte-identical with TagBundleClipboard's .tbc-mode: a mode select in a dialog
    // is the same thing in both, so the shared-CSS suite is right to insist.
    '.npt-mode{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);' +
    'border-radius:3px;padding:.1rem .35rem;font-size:var(--gttx-fs-strong,.85rem);max-width:100%;}' +
    // Highlighted wherever the selector is set to something that writes, the same rule the
    // buttons follow. A <select> has no Bootstrap variant to borrow.
    '.npt-mode-on{border-color:var(--gttx-highlight,#ffc107);color:var(--gttx-highlight,#ffc107);}' +
    // Set All: and its three buttons - beside the keep-this-selection box in the run
    // dialog, under the grid, at its left, in the settings one.
    '.npt-modes-all{display:flex;align-items:center;gap:.35rem;color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-strong,.85rem);}' +
    '.npt-persist-line{display:flex;align-items:center;flex-wrap:wrap;gap:.35rem 1.5rem;' +
    'margin:.35rem 0 0;}' +
    // The run dialog's panel lives in the padded head; the settings dialog's is the
    // whole body, so it brings its own side padding rather than touching the border.
    '.npt-modesbody{padding:.5rem 1rem;}' +
    '.npt-persist{display:flex;align-items:center;gap:.35rem;color:var(--gttx-muted,#a7b6c2);' +
    'font-size:var(--gttx-fs-strong,.85rem);margin:0;}' +
    // The modes in words (`renderModeString`), on the settings row: the page's own font,
    // muted, each type that is not Off in the highlight.
    '.npt-modestring{font-family:var(--font-family-sans-serif,var(--bs-font-sans-serif,sans-serif));font-size:var(--gttx-fs-strong,.85rem);color:var(--gttx-muted,#a7b6c2);' +
    'margin:.25rem 0 .5rem;word-break:break-word;}' +
    // Highlighted for the same reason the selectors are: a type that is not Off is one this
    // plugin writes to by itself. Nothing else on the line is colored - marking the
    // whole of it would mark none of it.
    '.npt-modestring-on{color:var(--gttx-highlight,#ffc107);}' +
    '.npt-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    // Stash's own .sub-heading is white-space: normal, so the newlines in this
    // plugin's description would collapse into one paragraph. Scoped to the group we
    // marked, never to .sub-heading at large: another plugin's description is not
    // ours to reflow, and it may well have been written for the collapse.
    // pre-wrap is the fallback for a description we have not split yet - a blank
    // line renders as a blank line. Once split, the paragraphs are divs and the gap
    // is this margin instead: roughly a third of a line, not a whole one.
    '.npt-own-group .sub-heading{white-space:pre-wrap;}' +
    '.npt-own-group .sub-heading .npt-p{margin:0 0 .35em;}' +
    '.npt-own-group .sub-heading .npt-p:last-child{margin-bottom:0;}' +
    // A per-setting description shows its first paragraph and hides the rest in a
    // tooltip. The mark is the only thing saying there is one - a hover that opens
    // with no invitation is a hover nobody makes.
    //
    // Built rather than borrowed: a native `title` is the browser's, and its font
    // size, its position and its delay cannot be reached from CSS. It opens
    // *below-right* of the pointer, which is exactly where the arrow and the
    // `cursor:help` question mark sit, so the first line arrives half covered. This
    // one opens above the row in a readable size, and - the part `title` could never
    // do - on keyboard focus as well as hover.
    //
    // Anchored on the .sub-heading rather than on the mark, so a mark that has been
    // pushed to the right by a long summary still opens a box that starts at the
    // left of the row and cannot overflow the panel.
    '.npt-tipped{position:relative;}' +
    '.npt-tip{margin-left:.35rem;cursor:pointer;opacity:.65;font-style:normal;' +
    'font-size:1.05em;}' +
    '.npt-tip:hover,.npt-tip:focus{opacity:1;outline:none;}' +
    // pointer-events:none is load-bearing, not tidiness. Opened from the setting's
    // name the box lands over the h3, so a box that took the pointer would fire
    // mouseleave on the name, close, hand the pointer back to the name, and reopen -
    // a flicker loop for as long as it is hovered.
    '.npt-tipbox{display:none;position:absolute;left:0;bottom:calc(100% + .35rem);' +
    'z-index:1500;width:max-content;max-width:100%;padding:.5rem .65rem;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;' +
    'font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.npt-tipped.npt-tip-open .npt-tipbox{display:block;}' +
    // The group description sits in the group header, outside the <Collapse>, so it
    // is on screen at whatever size whether the group is expanded or not. Hiding all
    // but the first paragraph is the only thing that shortens it.
    '.npt-desc-collapsed .npt-p:not(:first-child){display:none;}' +
    '.npt-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    // The value line stands where Stash's own rendering of the raw string was, inside
    // its row, so it takes that row's spacing rather than the dialog's.
    '#npt-modes-line{margin:.1rem 0 .25rem;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── The per-type mode selectors ───────────────────────────────────────────
  //
  // The same seven selectors serve two dialogs: the run, where they say what this
  // pass does, and the settings task, where they say what happens by itself on every
  // save. One widget for both, because a user who has learned one has learned the other
  // and because the two must never disagree about what "Roll-Up" is called.
  //
  // `modes` is mutated in place and is the caller's own object - a run's `this.modes`
  // is what the scan reads, so there is no second copy to keep in step.
  var MODE_OPTIONS = [MODE_OFF, MODE_PRUNE, MODE_ROLLUP].map(function (m) {
    return [m, MODE_LABEL[m]];
  });

  function paintMode(sel) {
    sel.className = 'npt-mode' + (sel.value !== MODE_OFF ? ' npt-mode-on' : '');
  }

  // `quiet` drops the `note` and its marker: the warning is about a whole-library
  // pass, which is the run dialog's business and not the settings dialog's - that one
  // configures what happens as a single entity is saved.
  // `unprune`: the Unprune task's selectors, Off or Unprune.
  function modesPanel(modes, onChange, quiet, unprune) {
    var options = unprune ? [[MODE_OFF, MODE_LABEL.off], [MODE_UNPRUNE, MODE_LABEL.unprune]] : MODE_OPTIONS;
    var wrap = el('div', 'npt-modes');
    var selects = {};
    TYPES.forEach(function (t) {
      var row = el('div', 'npt-mode-row');
      // A type carrying a `note` says so beside its name as well as in the title: a
      // tooltip nobody knows to hover for is not a warning.
      // In the settings dialog each name is a mode that writes on its own as its type is
      // saved, so it wears Core's highlight level; in the run dialog it is only this pass.
      var name = el('span', 'npt-mode-name');
      if (quiet) C.markLevel(name, true);
      name.appendChild(el('span', null, t.plural));
      if (t.note && !quiet) name.appendChild(el('span', 'npt-i-hint', ' (slow)'));
      row.appendChild(name);
      var sel = C.dropdown('npt-mode');
      options.forEach(function (o) {
        var opt = el('option', null, o[1]);
        opt.value = o[0];
        sel.appendChild(opt);
      });
      sel.value = modes[t.key] || MODE_OFF;
      paintMode(sel);
      sel.title = '# ' + t.plural + '\n' + (unprune ? '**Unprune** puts back every tag **Never Remove Tags Whose Name Contains** protects that ' +
        'another tag on the ' + t.label.toLowerCase() + ' implies and the ' + t.label.toLowerCase() + ' lacks.'
        : '**Prune** :: removes a tag another tag on the same ' +
        t.label.toLowerCase() + ' already implies\n**Roll-Up** :: adds every ancestor of the ' +
        'tags it carries') + (t.note && !quiet ? '\n\n' + t.note : '');
      name.title = sel.title;
      sel.addEventListener('change', function () {
        modes[t.key] = sel.value;
        paintMode(sel);
        if (onChange) onChange(t, sel.value);
      });
      row.appendChild(sel);
      wrap.appendChild(row);
      selects[t.key] = sel;
    });
    // Set All: and its buttons, which set every selector at once, returned as `all`
    // for the dialog to place. They go through the same path a hand-moved selector
    // does - `modes`, the paint and one `onChange` - so the run dialog's Rescan and the
    // settings dialog's Save react exactly as they would to seven separate changes.
    var all = el('div', 'npt-modes-all');
    all.appendChild(el('span', null, 'Set All:'));
    var allBtns = (unprune ? [MODE_UNPRUNE, MODE_OFF] : [MODE_PRUNE, MODE_ROLLUP, MODE_OFF]).map(function (m) {
      var b = button(MODE_LABEL[m], 'npt-set-all');
      b.title = 'Set every type to ' + MODE_LABEL[m] + '.';
      b.addEventListener('click', function () {
        TYPES.forEach(function (t) {
          modes[t.key] = m;
          selects[t.key].value = m;
          paintMode(selects[t.key]);
        });
        if (onChange) onChange(null, m);
      });
      all.appendChild(b);
      return b;
    });
    return {
      el: wrap,
      all: all,
      selects: selects,
      // Sets the values without calling `onChange`: this is the dialog telling the
      // selectors what it found, which is not the user changing them.
      set: function (next) {
        TYPES.forEach(function (t) {
          modes[t.key] = (next && next[t.key]) || MODE_OFF;
          selects[t.key].value = modes[t.key];
          paintMode(selects[t.key]);
        });
      },
      enable: function (on) {
        TYPES.forEach(function (t) { selects[t.key].disabled = !on; });
        allBtns.forEach(function (b) { b.disabled = !on; });
      },
    };
  }

  // ── Is this script the one Stash has installed? ───────────────────────────
  //
  // "Reload plugins" re-reads the plugin folder on the server; it cannot replace a
  // script this page already fetched and executed. So the manifest can say one version
  // while the browser is still running the one before it, and every surface Stash
  // renders - the version beside the plugin name included - will show the new number,
  // because they all come from the manifest over GraphQL. Comparing the two is the
  // only way the script can notice it is the stale one.
  //
  // Resolves to null wherever the answer is unknown: a Stash too old for the field, a
  // plugin it cannot see, a failed request. Unknown is not a mismatch, and a run must
  // never be blocked because one more query failed.
  //
  // It catches only what a version bump makes visible. Editing the file without
  // bumping it leaves both numbers equal and this check blind - which is the practical
  // reason the repo bumps the patch digit on every change. The query is Core's
  // `installedVersion`, under this plugin's own operation name.
  //
  // Both dialogs ask the same question and disagree only about the answer: the run
  // dialog holds Apply N Changes back, the viewer says so and carries on. The two quiet
  // outcomes are settled here, on the console next to the load banner - a matching
  // version is the boring case, and neither dialog should spend a line on it.
  function checkInstalledVersion(onMismatch) {
    return C.installedVersion(PLUGIN_ID, 'NPTPluginVersion').then(function (installed) {
      if (!installed) {
        npt('[npt] version check: Stash reported no installed version; running ' +
          PLUGIN_VERSION + '.');
        return;
      }
      if (installed === PLUGIN_VERSION) {
        npt('[npt] version check: running ' + PLUGIN_VERSION + ', which is what is installed.');
        return;
      }
      onMismatch(installed);
    });
  }

  // ── A run ─────────────────────────────────────────────────────────────────

  // An input with the × that empties it, in a wrapper the icon positions against.
  // Pinning the icon to the row instead only works while there is one box on it.
  function clearableInput(inputClass, clearClass, placeholder, title) {
    var wrap = el('div', 'npt-inputwrap');
    var input = el('input', inputClass);
    input.type = 'text';
    input.placeholder = placeholder;
    var clear = el('button', 'npt-clear ' + clearClass + ' npt-hidden', '\u00d7');
    clear.type = 'button';
    clear.title = title;
    wrap.appendChild(input);
    wrap.appendChild(clear);
    return { wrap: wrap, input: input, clear: clear };
  }

  var _active = null;

  function startRun(taskName, scope) {
    if (_active) { _active.focus(); return; }
    // The viewer writes nothing and has no plan, so it is a different object
    // rather than a third mode threaded through the run.
    if (taskName === TASK_TREE) {
      _active = new TreeView(taskName);
      _active.build();
      return;
    }
    if (taskName === TASK_MODES) {
      _active = new ModesDialog(taskName);
      _active.build();
      return;
    }
    _active = new Run(taskName, scope);
    _active.begin();
  }

  // ── What one run covers ───────────────────────────────────────────────────
  //
  // `modes` is the run's own copy, seeded from the auto-mode settings and editable in
  // the dialog. Images are the one type that does not inherit: the settings page has
  // called them "usually the largest type and the slowest to scan", and a library-wide
  // image pass is a decision worth taking per run rather than one to inherit from a
  // setting about what happens when a single image is saved.
  function defaultRunModes(settings) {
    var modes = {};
    TYPES.forEach(function (t) {
      modes[t.key] = t.key === 'images' ? MODE_OFF : modeOf(settings, t);
    });
    return modes;
  }

  // The Unprune task's: every type but Images, which start off here too.
  function unpruneRunModes() {
    var modes = {};
    TYPES.forEach(function (t) { modes[t.key] = t.key === 'images' ? MODE_OFF : MODE_UNPRUNE; });
    return modes;
  }

  // The dialog's own selection, kept across close and reopen only while the box is
  // ticked. In localStorage rather than in the plugin settings: it is one browser's
  // convenience, not a configuration every tab and every user of that Stash shares -
  // and a setting would put a second answer beside the auto-modes. Re-parsed on the
  // way out, so a hand-edited or
  // truncated value can only ever read as OFF.
  var RUN_MODES_KEY = '__GTTx__.nptRunModes';

  function runModesStore() {
    try {
      return window.localStorage || null;
    } catch (e) {
      return null;                       // storage disabled: the box is a convenience
    }
  }

  function storedRunModes() {
    var store = runModesStore();
    if (!store) return null;
    try {
      var v = JSON.parse(store.getItem(RUN_MODES_KEY) || 'null');
      if (!v || typeof v !== 'object' || !v.persist) return null;
      return parseAutoModes(formatAutoModes(v.modes || {}));
    } catch (e) {
      return null;
    }
  }

  function saveRunModes(modes) {
    var store = runModesStore();
    if (!store) return;
    try {
      store.setItem(RUN_MODES_KEY, JSON.stringify({ persist: true, modes: modes }));
    } catch (e) { /* quota, private mode: nothing here is worth an error for */ }
  }

  // ── What the tree's find and filter boxes remember ────────────────────────
  //
  // The last few things found and filtered on, each box its own list, offered back as the
  // browser's own autocomplete - `CustomFieldsBulkEditor`'s mechanism, copied like everything
  // else shared here. A `<datalist>` is the whole control: nothing of ours to build, to place,
  // or to close on a click elsewhere. Each keeps as many as the `kept` box beside it says
  // (the user, 2026-10-28: "Add a LRUs to Find and Filters, same as other editbox with LRU",
  // "next to the each box"), 10 by default; 0 keeps none and empties the list.
  var HISTORY_KEYS = { find: '__GTTx__.nptFindHistory', filter: '__GTTx__.nptFilterHistory' };
  var HISTORY_KEPT_KEY = '__GTTx__.nptHistoryKept';
  var HISTORY_DEFAULT = 10, HISTORY_MAX = 50;

  function readStored(key) {
    var store = runModesStore();
    if (!store) return null;
    try { return JSON.parse(store.getItem(key) || 'null'); } catch (e) { return null; }
  }
  function writeStored(key, v) {
    var store = runModesStore();
    if (store) {
      try { store.setItem(key, JSON.stringify(v)); } catch (e) { /* as above */ }
    }
  }
  // What another version or a hand edit left in the store is read as what it should be: sizes in an object, a list of
  // strings - a string's `slice` and `length` would otherwise pass for a list's.
  function storedKept() {
    var v = readStored(HISTORY_KEPT_KEY);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  }
  function historyKept(box) {
    var n = parseInt(storedKept()[box], 10);
    return isNaN(n) ? HISTORY_DEFAULT : Math.max(0, Math.min(HISTORY_MAX, n));
  }
  function storedHistory(box) {
    var v = readStored(HISTORY_KEYS[box]);
    return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string' && !!x; }).slice(0, historyKept(box)) : [];
  }

  // Newest first, no duplicates, capped. Returns the list so a caller can render it
  // without reading the store back.
  function rememberHistory(box, text) {
    var t = String(text == null ? '' : text).trim();
    if (!t) return null;
    var list = storedHistory(box).filter(function (x) { return x !== t; });
    list.unshift(t);
    list = list.slice(0, historyKept(box));
    writeStored(HISTORY_KEYS[box], list);
    return list;
  }

  // A new size, and the list cut to it there and then: a 0 is how the list is cleared.
  function setHistoryKept(box, value) {
    var kept = storedKept();
    var n = parseInt(value, 10);
    kept[box] = isNaN(n) ? HISTORY_DEFAULT : Math.max(0, Math.min(HISTORY_MAX, n));
    writeStored(HISTORY_KEPT_KEY, kept);
    var list = storedHistory(box);
    writeStored(HISTORY_KEYS[box], list);
    return list;
  }

  function clearRunModes() {
    var store = runModesStore();
    if (!store) return;
    try { store.removeItem(RUN_MODES_KEY); } catch (e) { /* as above */ }
  }

  // `scope` is `{ type, id, label, mode }` or null. A scoped run is the same planner over
  // one named entity: the manual buttons open it, so what a click shows is by construction
  // what the library-wide task would show for that scene. It lives on the run rather than
  // in the call that started it because **Rescan re-enters `begin()`**, and a rescan of a
  // scoped run has to stay scoped.
  function Run(taskName, scope) {
    this.taskName = taskName;
    this.scope = scope || null;
    this.unprune = taskName === TASK_UNPRUNE;
    // All off until the settings arrive. `modesReady` is deliberately not in reset():
    // a Rescan re-enters begin(), and re-seeding the selectors there would throw away
    // the choice the user made and then pressed Rescan to act on.
    this.modes = {};
    TYPES.forEach(function (t) { this.modes[t.key] = MODE_OFF; }, this);
    this.modesReady = false;
    this.reset();
    this.build();
  }

  Run.prototype.reset = function () {
    this.plan = [];
    this.ticks = null;   // the plan's lines with a box each, once the scan has finished (`listPlan`)
    // Set by checkVersion when the running script is not the installed one. Per pass,
    // because a rescan re-checks - the user may have reloaded plugins in between.
    this.stale = false;
    // Counts the passes, so a recap whose tooltip query is still in flight when
    // Rescan is pressed is dropped rather than landing in the next pass's log.
    this.pass = (this.pass || 0) + 1;
    this.scanned = {};
    this.total = {};
    this.errors = 0;
    this.applied = 0;
    // Split by direction, because one run prunes some types and rolls up others:
    // a single map could only be summarized with a verb that was wrong for half of it.
    this.appliedTags = { ADD: {}, REMOVE: {} };
    this.failed = 0;
    // What this dialog has written and can still take back: the batches the server
    // accepted, newest last. Session-scoped like `lines` rather than pass-scoped -
    // rescan() saves it across this call - because a rescan is how a run converges
    // and losing the ability to undo the first pass at that point would be the
    // moment the button was most wanted.
    this.undoable = [];
    this.undone = 0;
    this.undoFailed = 0;
    this.undoneTags = { ADD: {}, REMOVE: {} };
    this.undoTotal = 0;
    this.cancelled = false;
    this.stopped = false;
    // Set when a selector moves after a plan has been made: what is on screen was
    // computed for the previous selection, so Apply N Changes would write something other
    // than what the dialog now says it covers.
    this.selectionDirty = false;
    // `lines` is the export buffer and survives a Rescan, because Copy Log is meant
    // to hand over the whole session - rescan() saves it across this call. It is
    // emptied here rather than kept, so a first run starts clean without the
    // constructor needing a special case. The rendered log survives a Rescan too, so
    // `lines.length` is also what the progress line counts.
    this.lines = [];
    this.pending = [];
    this.state = 'scanning';
  };

  Run.prototype.build = function () {
    injectStyle();
    var self = this;

    this.backdrop = el('div', 'npt-backdrop');
    this.modal = el('div', 'npt-modal');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'npt-head');
    var foldTitle = head.appendChild(el('div', 'npt-title', PLUGIN_SHORT_NAME + ' - ' +
      stripEllipsis(this.taskName) + (this.scope ? ' - ' + this.scope.label : '')));
    // The stale-script warning gets a box of its own, in the same red the settings
    // banner uses, rather than a sentence appended to `noteEl` among the run's other
    // warnings. Every other note here is about the library or another plugin; this one
    // is about the dialog itself running code the user has already replaced, and it is
    // the only one that disables Apply N Changes. It reads as a different kind of thing because
    // it is one.
    this.staleEl = el('div', 'npt-stale npt-hidden', '');
    head.appendChild(this.staleEl);
    // The Undo button reverses this dialog's own writes while it is open. That is
    // not a restore and must never be allowed to read as one, so the backup
    // instruction keeps the position it has always had and the limits are stated
    // beside it rather than left to be discovered.
    head.appendChild(el('div', 'npt-warn',
      'Backing up your database before proceeding is strongly recommended. Undo only reverses what this dialog wrote, ' +
      'while it stays open, and cannot account for changes made elsewhere in the meantime.'));
    // Every name in this log carries a number in brackets and it is always a Stash
    // id, never a count - the counts in the log are written as `x250` or spelled out.
    // Nothing else in the dialog says so, and an id read as "250 of these" is the
    // kind of misreading that gets a Prune approved for the wrong reason.
    var foldPart1 = head.appendChild(el('div', 'npt-legend',
      'Reading the log: the number in brackets after a name is that entity\'s or tag\'s id - ' +
      'Scene "My Scene" [123] is the scene with id 123. Counts are written as x250, never in brackets.'));
    // What this run covers, and in which direction, per type. Seeded from the
    // auto-mode settings once they load (see begin) and editable from here: the
    // settings say what happens by itself, and one run is allowed to differ.
    var foldPart2 = head.appendChild(el('div', 'npt-legend', this.unprune
      ? 'Unprune puts back every tag Never Remove Tags Whose Name Contains protects that another tag on the entity ' +
        'implies and the entity lacks - unless a Never Add filter keeps it off. Every type starts on Unprune, with ' +
        'Images off - change it here and press Rescan.'
      : 'Each type is planned on its own: Prune removes a tag another tag on the same ' +
      'entity already implies, Roll-Up adds every ancestor of the tags it carries, ' +
      'Off leaves the type alone. The selection starts from the auto-modes in ' +
      'the plugin settings, with Images off - change it here and press Rescan.'));
    this.modesPanel = modesPanel(this.modes, function () { self.onModeChange(); }, false, this.unprune);
    // Hidden for a scoped run rather than disabled: these selectors choose what a
    // *library* pass covers, and this pass covers one entity in the direction the button
    // named. See "a control that steers a run" in the repo-root AGENTS.md.
    if (!this.scope) head.appendChild(this.modesPanel.el);
    var line = el('div', 'npt-persist-line');
    // The kept selection is the Normalize dialog's; Unprune starts the same way each time.
    if (!this.unprune) line.appendChild(this.buildPersist());
    if (!this.scope) line.appendChild(this.modesPanel.all);
    head.appendChild(line);
    this.noteEl = el('div', 'npt-note', '');
    head.appendChild(this.noteEl);
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(foldTitle, [foldPart1, foldPart2], 'npt ' + this.taskName);
    this.modal.appendChild(head);

    this.progressEl = el('div', 'npt-progress', 'Starting…');
    this.modal.appendChild(this.progressEl);

    this.logEl = el('div', 'npt-log');
    this.modal.appendChild(this.logEl);

    var foot = el('div', 'npt-foot');
    // Orange: the two buttons that write. See "one color for a plugin wrote this".
    this.proceedBtn = button('Apply', 'npt-proceed');
    this.cancelBtn  = button('Cancel', 'npt-cancel');
    this.stopBtn    = button('Stop', 'npt-stop npt-hidden');
    this.copyBtn    = button('Copy Log', 'npt-copy');
    this.saveLogBtn = button('Save Log', 'npt-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    this.undoBtn    = button('Undo', 'npt-undo npt-hidden');
    [this.proceedBtn, this.undoBtn].forEach(function (b) {
      b.className = b.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    });
    this.rescanBtn  = button('Rescan', 'npt-rescan npt-hidden');
    this.closeBtn   = button('Close', 'npt-close npt-hidden');
    this.proceedBtn.disabled = true;
    this.undoBtn.title = '# Reverse every change this dialog has written, as an add/remove delta\n' +
      'Only what this dialog wrote, and only while it stays open.';
    this.rescanBtn.title = '# Scan the library again and replace the plan with whatever is left to ' +
      'do\nThe log is kept, and so is what **Undo** can still reverse.';

    // Apply, an other write (Core's `pressTwice`): where those ask, on as many lines as its first press found ticked.
    this.proceedBtn.addEventListener('click', function () { if (C.pressTwice(self, self.proceedBtn, 'write', 'apply', self.ticks ? self.ticks.count() : 0)) self.proceed(); });
    this.cancelBtn.addEventListener('click', function () { self.cancel(); });
    this.stopBtn.addEventListener('click', function () { self.stop(); });
    this.copyBtn.addEventListener('click', function () { self.copy(); });
    this.saveLogBtn.addEventListener('click', function () { self.saveLog(); });
    this.undoBtn.addEventListener('click', function () { self.undo(); });
    this.rescanBtn.addEventListener('click', function () { self.rescan(); });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    this.unselAllBtn = button('Unselect All', 'npt-unselall npt-hidden');
    this.selAllBtn = button('Select All', 'npt-selall npt-hidden');
    this.unselAllBtn.addEventListener('click', function () { if (self.ticks && !self.unselAllBtn.disabled) self.ticks.set(false); });
    this.selAllBtn.addEventListener('click', function () { if (self.ticks && !self.selAllBtn.disabled) self.ticks.set(true); });

    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.proceedBtn, this.cancelBtn, this.closeBtn, this.stopBtn, this.undoBtn, this.rescanBtn,
      this.copyBtn, this.saveLogBtn, this.unselAllBtn, this.selAllBtn].forEach(function (b) { foot.appendChild(b); });
    this.modal.appendChild(foot);

    wireEscape(this, 'npt');
    document.body.appendChild(this.backdrop);
  };

  // Ticked, the selection above survives close and reopen; cleared, the next dialog
  // starts from the settings again. Off by default, which is what a user who has
  // never seen this box gets - and the box itself is what says the dialog is capable
  // of remembering, since a preference nobody can see is one nobody can turn off.
  Run.prototype.buildPersist = function () {
    var self = this;
    var row = el('label', 'npt-persist');
    var box = el('input', 'npt-persist-box');
    box.type = 'checkbox';
    box.checked = !!storedRunModes();
    box.addEventListener('change', function () {
      if (box.checked) saveRunModes(self.modes);
      else clearRunModes();
    });
    row.appendChild(box);
    // The one caption every dialog's box of this kind has (the UI audit's B11 and C1, 2026-11-23).
    row.appendChild(el('span', null, 'Remember Choices'));
    row.title = '# Remember Choices\nKeep this selection for the next time this dialog opens.\n---\nKept in this browser, not in the plugin\'s settings.';
    this.persistBox = box;
    return row;
  };

  // A selector moved. Two things follow: the stored selection is kept up to date if
  // the box is ticked, and a plan already on screen stops being something Apply N Changes may
  // act on - it was computed for the previous selection, and the honest next step is
  // the Rescan this makes visible.
  Run.prototype.onModeChange = function () {
    if (this.persistBox && this.persistBox.checked) saveRunModes(this.modes);
    if ((this.state === 'ready' || this.state === 'scanning') && !this.selectionDirty) {
      this.selectionDirty = true;
      this.log('INFO', 'Selection changed. Press Rescan to plan against it - Apply N Changes stays ' +
        'disabled until then, since the plan was made for the previous selection.');
      this.flush();
    }
    this.setState(this.state);
  };

  // Empty hides it. `begin()` clears it on every pass for the same reason it clears
  // the note: a rescan after a reload must not go on claiming the script is stale.
  Run.prototype.showStale = function (msg) {
    this.staleEl.textContent = msg || '';
    if (msg) staleReloadButton(this.staleEl);
    this.show(this.staleEl, !!msg);
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*npt-hidden/g, '') + (visible ? '' : ' npt-hidden');
  };

  Run.prototype.setState = function (state) {
    this.state = state;
    var scanning = state === 'scanning', ready = state === 'ready';
    var applying = state === 'applying', done = state === 'done';
    // Undoing is a write like applying, so it offers Stop and nothing else: Rescan
    // would plan against a library being changed underneath it, and Close would
    // abandon the reversal halfway with no way back to it.
    var undoing = state === 'undoing';
    // Nothing to proceed on: the dialog has scanned and found no work, so there is
    // nothing to abandon and "Cancel" would be answering a question nobody asked.
    // Close is the same act with the honest word on it.
    var nothingToDo = ready && !this.plan.length;
    // Always there: off, saying why, when a press would do nothing here (the UI audit's A5, 2026-11-23).
    this.show(this.proceedBtn, true);
    this.show(this.cancelBtn, (scanning || ready) && !nothingToDo);
    this.show(this.stopBtn, applying || undoing);
    // Offered in ready as well as done: a rescan leaves the dialog holding a fresh
    // plan over a library an earlier pass already changed, and that is exactly when
    // the user is deciding between applying more and taking back what is there.
    this.show(this.undoBtn, (ready || done) && this.undoable.length > 0);
    // Offered in ready as well, but only once a selector has moved: that is the one
    // state where the plan on screen and the selection above it disagree, and Rescan
    // is what settles them.
    this.show(this.rescanBtn, done || (ready && this.selectionDirty));
    this.show(this.closeBtn, done || nothingToDo);
    // The selection is what a pass in flight is acting on - what a write is writing, and
    // what a scan is planning from. Changing it mid-write would describe something the
    // run is not doing, and changing it mid-scan produces a plan built half from each.
    if (this.modesPanel) this.modesPanel.enable(!scanning && !applying && !undoing);
    // Undo is deliberately not gated on `stale`: it reverses writes this dialog has
    // already made, and stranding the user with changes they cannot take back would
    // be a worse outcome than the mismatch it is protecting them from.
    this.show(this.unselAllBtn, ready && !!this.ticks);
    this.show(this.selAllBtn, ready && !!this.ticks);
    this.syncTicks();
    // Green when nothing is left to write: an empty plan, or a pass that has run. Undo
    // does not take the green away - it is an offer, not something waiting on the user.
    // Errors, a stopped pass, a moved selector and a stale script stay gray: those say
    // "something is wrong", not "nothing to do".
    paintButton(this.closeBtn, (nothingToDo || done) && !this.errors && !this.stopped &&
      !this.stale && !this.selectionDirty ? 'btn-success' : 'btn-secondary');
    this.spin(scanning || applying || undoing);
  };

  // Apply N Changes, Select All and Unselect All, as the ticks stand: Apply N Changes needs a line ticked, each of the two a line it would change.
  Run.prototype.syncTicks = function () {
    var ready = this.state === 'ready', n = this.ticks ? this.ticks.count() : 0, all = this.ticks ? this.ticks.total() : 0;
    this.proceedBtn.disabled = !ready || !this.plan.length || this.stale || this.selectionDirty || (!!this.ticks && !n);
    // `Apply N Changes`, the count what a press writes (the UI audit's B9; the user, 2026-11-23: "use Apply N Changes
    // consistently everywhere").
    var writes = !ready ? 0 : this.ticks ? n : this.plan.length, caption = (writes ? 'Apply ' + plural(writes, 'Change') : 'Apply') + C.pressDots('write');
    if (this.proceedBtn.textContent !== caption) this.proceedBtn.textContent = caption;
    var st = this.state;
    this.proceedBtn.title = st === 'scanning' ? 'The plan is still being read.'
      : st === 'applying' || st === 'undoing' ? 'Not while this dialog is writing.'
        : st === 'done' ? 'Written. Rescan plans again from the library as it is now.'
          : this.stale ? 'This page is running an older script than Stash has installed. Reload first.'
            : this.selectionDirty ? 'The selection above has changed since this plan was made. Rescan first.'
              : !this.plan.length ? 'Nothing to change.'
                : this.ticks && !n ? 'Nothing is ticked.' : this.ticks && n < all
                  ? 'Write the ' + plural(n, 'change') + ' ticked of ' + all + '.' : 'Write the ' + plural(writes, 'change') + ' listed.';
    this.selAllBtn.disabled = !ready || !this.ticks || n === all;
    this.unselAllBtn.disabled = !ready || !this.ticks || !n;
    this.selAllBtn.title = this.selAllBtn.disabled && this.ticks && n === all ? 'Every line is ticked already.' : 'Tick every line of the plan, on every page.';
    this.unselAllBtn.title = this.unselAllBtn.disabled && this.ticks && !n ? 'No line is ticked.' : 'Untick every line of the plan, on every page.';
  };

  // The plan's lines take the log's place, a box each (Core's `tickList`; the user, 2026-11-12: "Do all of them"): the ADD
  // and REMOVE lines drawn leave the log, and every one is reached a page at a time, ticked. Each entity's changes stand
  // alone - a line unticked changes no other entity's - so nothing is planned again.
  Run.prototype.listPlan = function () {
    var self = this;
    Array.prototype.slice.call(this.logEl.childNodes).forEach(function (n) {
      if (/(^|\s)npt-(ADD|REMOVE)(\s|$)/.test(String(n.className || ''))) self.logEl.removeChild(n);
    });
    var dir = function (entry, j) { return j < entry.remove.length ? 'REMOVE' : 'ADD'; };
    var tid = function (entry, j) { return j < entry.remove.length ? entry.remove[j] : entry.add[j - entry.remove.length]; };
    this.ticks = C.tickList({ prefix: 'npt', plan: this.plan,
      size: function (entry) { return entry.remove.length + entry.add.length; },
      key: function (entry, j) { return entry.type.key + ':' + entry.id + ':' + dir(entry, j) + ':' + tid(entry, j); },
      fill: function (node, entry, j) {
        node.className += ' npt-' + dir(entry, j);
        node.appendChild(el('span', null, '[' + dir(entry, j) + '] '));
        C.drawParts(node, changeParts(self.graph, entry.type, entry.id, entry.label, tid(entry, j), entry.reason[j]), 'npt');
      },
      change: function () { self.syncTicks(); } });
    this.logEl.appendChild(this.ticks.el);
  };

  // The plan as ticked: each entity a copy holding its ticked removals and additions alone, each with its reason; one left
  // with none dropped. Copies, so the list keeps showing every line as it was ticked.
  function cutPlan(plan, ticks) {
    var out = [];
    plan.forEach(function (entry) {
      var copy = {}, remove = [], add = [], why = [], whyAdd = [];
      for (var k in entry) if (hasOwn(entry, k)) copy[k] = entry[k];
      entry.remove.forEach(function (t, j) { if (ticks.ticked(entry, j)) { remove.push(t); why.push(entry.reason[j]); } });
      entry.add.forEach(function (t, j) {
        var at = entry.remove.length + j;
        if (ticks.ticked(entry, at)) { add.push(t); whyAdd.push(entry.reason[at]); }
      });
      if (!remove.length && !add.length) return;
      copy.remove = remove;
      copy.add = add;
      copy.reason = why.concat(whyAdd);
      out.push(copy);
    });
    return out;
  }

  // The log - its cursor, lines, flush, and the Undo button's disarm - is Core's `runLog`.
  runLog(Run.prototype, 'npt');

  // A run-level warning: into the log, where Copy Log will carry it, and into the
  // dialog head, where it stays visible after the log has scrolled past it. Appends
  // rather than assigns, so a second warning cannot silently replace the first;
  // begin() blanks the head on every pass, so a rescan re-derives both.
  Run.prototype.note = function (msg) {
    this.log('WARN', msg);
    this.noteEl.textContent = this.noteEl.textContent
      ? this.noteEl.textContent + ' ' + msg : msg;
  };

  Run.prototype.logTagSummary = function (counts, verb) {
    // A run that stops before the tag query - no types enabled, settings failed -
    // has no graph to name anything with, and nothing to summarize either.
    if (!this.graph) return Promise.resolve();
    var self = this;
    // A rescan empties the log while the detail query is in flight, and a recap of
    // the pass before it would land in the middle of the new one. The pass token is
    // what makes waiting for a query safe here.
    var pass = this.pass;
    return loadTagDetail(summaryTagIds(counts)).then(function (detail) {
      if (self.pass !== pass) return;
      var parts = tagSummaryParts(self.graph, counts, verb, detail);
      if (parts) self.log('INFO', partsText(parts), parts);
      self.flush();
    });
  };

  Run.prototype.renderProgress = function () {
    var parts = [];
    TYPES.forEach(function (t) {
      if (!hasOwn(this.scanned, t.key) && !hasOwn(this.total, t.key)) return;
      parts.push(t.plural + ' ' + (this.scanned[t.key] || 0) + ' / ' + (this.total[t.key] || 0));
    }, this);

    var summary;
    if (this.state === 'scanning') {
      summary = 'Scanning. ' + plural(this.plan.length, 'change') + ' found';
    } else if (this.state === 'ready') {
      summary = 'Review complete. ' + plural(this.plan.length, 'entity change') +
        ' planned, ' + plural(this.logged || 0, 'log line');
    } else if (this.state === 'applying') {
      summary = 'Applying. ' + this.applied + ' of ' + this.plan.length + ' entities updated';
    } else if (this.state === 'undoing') {
      summary = 'Undoing. ' + this.undone + ' of ' + plural(this.undoTotal, 'change') + ' reversed';
    } else {
      summary = 'Finished. ' + plural(this.applied, 'entity change') + ' applied' +
        (this.failed ? ', ' + this.failed + ' failed' : '') +
        (this.undone ? ', ' + this.undone + ' reversed by Undo' : '');
    }
    if (this.errors) summary += ', ' + plural(this.errors, 'error');
    if ((this.logged || 0) > linesDrawn()) {
      summary += ' - showing the last ' + linesDrawn() + ' of ' + this.logged + ' lines';
    }
    this.progressEl.textContent = parts.length ? summary + '\n' + parts.join('   ') : summary;
  };

  // ── Phase 1: scan ─────────────────────────────────────────────────────────

  Run.prototype.begin = function () {
    var self = this;
    this.setState('scanning');
    // Every pass re-derives the note from freshly loaded settings, so it has to
    // start empty: the warning it carries tells the user to turn the sibling's
    // auto-merge off and rescan, and leaving it up after they have done exactly
    // that says the run is still unsafe when it no longer is.
    this.noteEl.textContent = '';
    this.showStale('');
    this.renderProgress();
    this.log('INFO', PLUGIN_SHORT_NAME + ' - ' + this.taskName + ' - reviewing, nothing will be written yet.');

    // Someone else's lease, held right now. Ours is taken in proceed(), so nothing
    // here can be looking at its own. It is advisory and this is a manual action, so
    // it does not block - but two plugins rewriting the same entities at once is
    // worth saying out loud, and the sibling's library-wide task takes one.
    if (coop().leases.length) {
      this.note('Another plugin is applying bulk changes right now (' +
        coop().leases[0].owner + ' - ' + coop().leases[0].label + '). Running both at once ' +
        'means each may undo part of the other; let it finish first.');
    }

    // Not chained ahead of the scan: it is one small query against a pass that reads
    // the whole library, and holding the scan up for it would buy nothing. It lands
    // long before Apply N Changes is reachable, and setState is re-applied when it does.
    this.checkVersion();

    loadSettings(true).then(function (loaded) {
      self.settings = loaded.settings;
      self.checkSibling(loaded.sibling);

      // Only on the first pass: a Rescan is the user acting on a selection they just
      // made, and re-seeding it from the settings would undo the very change that
      // made them press the button.
      if (!self.modesReady) {
        self.modesReady = true;
        self.modesPanel.set(self.unprune ? unpruneRunModes() : storedRunModes() || defaultRunModes(self.settings));
      }
      // Unprune puts back only what Never Remove Tags Whose Name Contains protects: empty, it has nothing to
      // do, and a run that says "Nothing to change" would read as a clean library (the user, 2026-10-20).
      if (self.unprune && !removeTermsOf(self.settings).length) {
        self.log('ERROR', 'Never Remove Tags Whose Name Contains is empty, so Unprune has nothing to put back. ' +
          'Nothing was scanned. Set it in the Exclusion Filters - to the mark your never-pruned tags carry, ' +
          'such as "✨" - and run the task again.');
        self.errors++;
        self.finishScan(true);
        return;
      }
      self.checkImportantMark();

      // A scoped run covers one entity in one direction, and the selectors are hidden for
      // it - they steer a pass this one cannot reach.
      var types = self.scope ? [self.scope.type]
        : TYPES.filter(function (t) { return self.modes[t.key] !== MODE_OFF; });
      if (!types.length) {
        self.log('WARN', 'Every entity-type is set to Off, so there is nothing to plan. ' +
          'Choose ' + (self.unprune ? 'Unprune' : 'Prune or Roll-Up') + ' for at least one type above, then press Rescan.');
        self.finishScan();
        return;
      }
      if (self.scope) {
        self.log('INFO', 'Scoped to ' + self.scope.label + ', ' +
          MODE_TOKEN[self.scope.mode] + ' only. Every exclusion filter still applies.');
      } else {
        self.log('INFO', 'Included, in processing order: ' +
          types.map(function (t) { return t.plural + ' - ' + MODE_TOKEN[self.modes[t.key]]; })
            .join(', '));
      }

      return gqlRequest(tagQuery(self.settings), null).then(function (data) {
        var tags = ((data.findTags || {}).tags) || [];
        var graph = buildGraph(tags);
        graph.warmAll();
        self.graph = graph;

        var cyclic = Object.keys(graph.cyclic);
        if (cyclic.length) {
          // Under the plain rule every tag in a cycle implies every other one, so
          // all of them would be deleted. Skip them instead.
          self.log('ERROR', 'Cycle detected in the tag hierarchy; these tags will be neither ' +
            'added nor removed: ' + cyclic.map(function (id) { return tagLabel(graph, id); }).join(', '));
          self.errors++;
        }

        var ctx = {
          settings: self.settings, graph: graph, run: self,
          filters: makeFilters(self.settings, graph),
          excludeTagId: null, scoped: !!self.scope,
        };

        var exclName = (self.settings.b1ExcludeEntityWithTagName || '').trim();
        if (exclName) {
          var excl = excludeTagFor(graph, exclName);
          ctx.excludeTagId = excl.id || null;
          if (excl.warn) self.log('WARN', excl.warn);
          if (!ctx.excludeTagId) {
            // Running unfiltered would touch the very entities the user asked to
            // protect, so stop rather than guess.
            self.log('ERROR', excl.why + ', so the ' +
              '"Exclude Entities Carrying This Tag" filter cannot be applied. Nothing was scanned. ' +
              'Fix the name in the plugin settings, or clear it, and run the task again.');
            self.errors++;
            self.finishScan(true);
            return;
          }
          self.log('INFO', 'Excluding entities carrying tag ' + tagLabel(graph, ctx.excludeTagId) + '.');
        }

        var chain = Promise.resolve();
        types.forEach(function (t) {
          chain = chain.then(function () {
            if (self.cancelled) return;
            self.scanned[t.key] = 0;
            self.renderProgress();
            return self.scope
              ? scanOne(t, self.scope.id, self.scope.mode, ctx)
              : scanType(t, self.modes[t.key], ctx);
          });
        });
        return chain.then(function () { self.finishScan(); });
      });
    }).catch(function (e) {
      self.log('ERROR', 'Review failed: ' + (e && e.message ? e.message : e));
      self.errors++;
      self.finishScan();
    });
  };

  // Unprune follows Never Remove Tags Whose Name Contains; the tag-naming plugin published as `thm`, where it
  // runs, names the Important Tag Mark those tags carry. Two different answers are said before anything is
  // planned (the user, 2026-10-19).
  // Following the mark, Never Remove holds it, and there is nothing to say.
  Run.prototype.checkImportantMark = function () {
    var s = this.settings, self = this;
    var unprunes = this.unprune || (s.c7UnpruneWhilePruning && !this.scope &&
      TYPES.some(function (t) { return self.modes[t.key] === MODE_PRUNE; }));
    var important = s.importantMark;
    if (!unprunes || !important || s.c8FollowImportantMark) return;
    var terms = ownRemoveTerms(s);
    if (terms.length === 1 && terms[0] === important) return;
    this.log('WARN', 'Never Remove Tags Whose Name Contains is ' + (terms.length ? '"' + terms.join('", "') + '"' : 'empty') +
      ', and the Important Tag Mark is "' + important + '". Unprune puts back what Never Remove Tags Whose ' +
      'Name Contains protects' + (terms.length ? '' : ' - nothing, while it is empty') + '; set it to "' + important +
      '" in the Exclusion Filters for the marked tags, or turn Follow the Important Tag Mark on there.');
  };

  Run.prototype.checkSibling = function (siblingSettings) {
    if (!siblingSettings) return;
    var on = [];
    // The sibling's own manifest keys, read straight off the shared settings
    // response - so they are its wire names, prefixes and all, not the internal
    // names its source uses. They changed once; both alternatives
    // are accepted here so this check still works against an older copy.
    // COMPAT: the sibling's unprefixed autoMergeOnSceneUpdate / autoMergeOnPerformerUpdate
    // keys (since MergePerformerTagsToScenes 1.1.1); remove when never on its own: a sibling
    // install may skip releases.
    if (siblingSettings.a3AutoMergeOnSceneUpdate || siblingSettings.autoMergeOnSceneUpdate) {
      on.push('Auto-Merge when the Scene is Saved');
    }
    if (siblingSettings.a4AutoMergeOnPerformerUpdate || siblingSettings.autoMergeOnPerformerUpdate) {
      on.push('Auto-Merge when the Performer is Saved');
    }
    if (!on.length) return;

    if (siblingRespectsLeases()) {
      this.log('INFO', SIBLING_NAME + ' has ' + on.join(' and ') +
        ' enabled; it will stand down while changes are applied.');
      return;
    }
    // COMPAT: a sibling copy that predates the bulk-edit lease and never registers as a
    // respecter (since MergePerformerTagsToScenes 1.1.0); remove when never on its own: a
    // sibling install may skip releases.
    this.note(SIBLING_NAME + ' has ' + on.join(' and ') + ' enabled, and this copy ' +
      'is too old to stand down. It will merge performer tags back into entities this run changes. ' +
      'Turn it off for the duration, or press Rescan afterwards.');
  };

  // Called from begin(), so a rescan re-checks: the script cannot change without a
  // page reload, but the *installed* version can, if the user reloads plugins while
  // this dialog is open - which is exactly what they do after noticing the warning.
  Run.prototype.checkVersion = function () {
    var self = this;
    // The plan below would be computed by code that is not what is installed, so
    // Apply N Changes is held back until the page is reloaded. This is the one warning in
    // this dialog that blocks, and the reason is that every other warning is about
    // the library or another plugin, where the user knows more than the dialog does -
    // here the dialog knows something the user cannot see.
    return checkInstalledVersion(function (installed) {
      self.stale = true;
      var msg = '\u26a0 This page is running ' + PLUGIN_SHORT_NAME + ' ' + PLUGIN_VERSION +
        ', but ' + installed + ' is installed. Reload the page (F5) and run the task again; ' +
        'if this warning comes back, hard-refresh with Ctrl+Shift+R (\u2318+Shift+R on a Mac). ' +
        'Apply N Changes stays disabled until the script matches, since the plan would be computed by ' +
        'the older code.';
      // Into the log as well as the box: Copy Log is how a user reports this, and a
      // warning that only exists as chrome is one they cannot paste.
      self.log('WARN', msg);
      self.showStale(msg);
      self.setState(self.state);
    });
  };

  // `halted`: a setting stopped the scan before it read an entity - its ERROR says so, and "Nothing to
  // change" after it would read as a clean library.
  Run.prototype.finishScan = function (halted) {
    this.flush();
    if (this.cancelled) return;
    if (halted) {
      // Said by the ERROR above.
    } else if (!this.plan.length) {
      this.log('INFO', 'Nothing to change.');
    } else {
      this.listPlan();
      this.log('INFO', 'Review complete: ' + plural(this.plan.length, 'entity change') +
        ' planned across ' + plural(buildBatches(this.plan).length, 'request') +
        '. Nothing has been written. Untick what you do not want and press Apply N Changes.');
      this.logTagSummary(planTagCounts(this.plan, 'remove'), 'to remove');
      this.logTagSummary(planTagCounts(this.plan, 'add'), 'to add');
    }
    this.setState('ready');
    this.flush();
  };

  // ── Phase 2: apply ────────────────────────────────────────────────────────

  // Apply and Undo drive their batches identically, and the reasoning is the same for
  // both - which is why it is written once here rather than twice.
  //
  // The lease is renewed per batch and released in every outcome - success, failure,
  // Stop - so a reactive plugin is never left standing down. Undo passes a `(undo)`
  // label; the expiry is the backstop for the one outcome neither can catch, the tab
  // going away mid-run.
  //
  // Every batch is a bulk*Update, which is exactly what this plugin's own auto-mode watches
  // for: the fetch wrapper lets it by on its name (`mutation NPT_…`), or a Prune task with
  // Auto-Prune on would re-plan each batch it had just written - and an Undo would have its
  // reversal put straight back.
  Run.prototype.runBatches = function (batches, leaseLabel, step, verb, finish) {
    var self = this;
    var lease = C.lease(PLUGIN_ID, leaseLabel);
    var i = 0;
    var pass = self.journalRun = journalPass(/\(undo\)$/.test(leaseLabel)
      ? leaseLabel.replace(/\s*\(undo\)$/, ', undone') : leaseLabel, !self.scope);
    function done() {
      self.journalRun = null;
      pass.finish().then(function (line) { if (line) self.log('INFO', line); });
    }

    function nextBatch() {
      if (self.stopped || i >= batches.length) return Promise.resolve();
      lease.renew();
      return step(batches[i++]).then(function () {
        self.renderProgress();
        return nextBatch();
      });
    }

    nextBatch().then(function () {
      lease.release();
      finish.call(self);
      done();
    }, function (e) {
      lease.release();
      self.log('ERROR', verb + ' aborted: ' + (e && e.message ? e.message : e));
      self.errors++;
      finish.call(self);
      done();
    });
  };

  Run.prototype.proceed = function () {
    if (this.state !== 'ready' || !this.plan.length) return;
    var self = this, ticks = this.ticks;
    if (ticks && !ticks.count()) return;
    if (ticks && ticks.count() < ticks.total()) this.plan = cutPlan(this.plan, ticks);
    if (ticks) ticks.freeze(true);
    this.disarmUndo();   // any other button takes back an armed Undo, as Rescan and Close do
    this.setState('applying');
    this.applied = 0;
    this.appliedTags = { ADD: {}, REMOVE: {} };
    this.failed = 0;
    // Held by the state machine today - a stopped run lands in `done` and only a
    // rescan returns it to `ready` - but stated here anyway, the way `undo` states it.
    this.stopped = false;
    this.log('INFO', 'Applying ' + plural(this.plan.length, 'entity change') + ' - ' + new Date().toISOString());

    this.runBatches(buildBatches(this.plan), this.taskName,
      function (b) { return applyBatch(b, self, self.graph); },
      'Apply', Run.prototype.finishApply);
  };

  Run.prototype.finishApply = function () {
    this.log('INFO', 'Finished. ' + plural(this.applied, 'entity change') + ' applied' +
      (this.failed ? ', ' + this.failed + ' failed' : '') +
      (this.stopped ? ' (stopped early; changes already applied stay applied)' : '') +
      '. Press Rescan to review what is left.');
    // Counted from what was written, not from the plan: a failed batch, or a Stop,
    // must not be summarized as though it had landed.
    this.logTagSummary(this.appliedTags.REMOVE, 'removed');
    this.logTagSummary(this.appliedTags.ADD, 'added');
    this.setState('done');
    this.flush();
  };

  // ── Undo ──────────────────────────────────────────────────────────────────
  //
  // Reverses what this dialog has written, newest batch first, by replaying each
  // accepted mutation with ADD and REMOVE swapped. What it is *not* is a restore:
  // it reverses this dialog's own writes and nothing else, it cannot see a change
  // made in between, and it dies with the tab. The head of the dialog says so and
  // the backup instruction stays exactly where it was.
  //
  // Newest first because that is the order that composes: a rescan-and-apply cycle
  // can write to an entity twice, and taking the second write back before the first
  // is the only sequence that lands where the run started.
  // Allowed from ready and done - anywhere the dialog is not itself mid-write. It
  // finishes in done either way: once the writes are reversed, a plan reviewed
  // against the library as it was no longer describes it, so Rescan is the honest
  // next step rather than an Apply N Changes left armed over stale ground.
  Run.prototype.undo = function () {
    if ((this.state !== 'ready' && this.state !== 'done') || !this.undoable.length) return;
    var self = this;

    // A single click here starts a library-wide write, in the one state where the
    // user is most likely to be clicking around - Copy Log, Rescan and Close are
    // its neighbors - so it arms and asks. The count is what makes the prompt worth
    // reading: it is the scope of the reversal, not a generic "are you sure".
    // An other write (Core's `pressTwice`): where those ask, it asks with its count.
    if (!C.pressTwice(this, this.undoBtn, 'write', 'undo ' + plural(undoableCount(this.undoable), 'change'))) return;

    this.setState('undoing');
    this.stopped = false;
    this.undone = 0;
    this.undoFailed = 0;
    // Counted per pass: a pass after a stopped one counts the entities it takes back - every batch's, a Rescan's
    // earlier passes too.
    this.undoable.forEach(function (b) { b.entries.forEach(function (entry) { entry.undoneOnce = entry.undoFailedOnce = false; }); });
    this.undoneTags = { ADD: {}, REMOVE: {} };
    this.undoTotal = undoableCount(this.undoable);
    this.log('INFO', 'Undoing ' + plural(this.undoTotal, 'entity change') + ' - ' + new Date().toISOString());

    // Newest batch first: a rescan-and-apply cycle can write to one entity twice, and
    // taking the second write back before the first is the only order that lands where
    // the run started. An undo is a bulk write like any other, so it announces itself
    // the same way - see runBatches, and note that its name matters more sharply here:
    // an undo writes the inverse delta, so an auto-mode reacting to it would put back
    // exactly what the user just asked to have taken away.
    this.runBatches(this.undoable.slice().reverse(), this.taskName + ' (undo)',
      function (b) { return undoBatch(b, self, self.graph); },
      'Undo', Run.prototype.finishUndo);
  };

  Run.prototype.finishUndo = function () {
    this.log('INFO', 'Undo finished. ' + plural(this.undone, 'entity change') + ' reversed' +
      (this.undoFailed ? ', ' + this.undoFailed + ' could not be' : '') +
      (this.stopped ? ' (stopped early; what was reversed stays reversed)' : '') +
      (this.undoable.length
        ? '. ' + plural(undoableCount(this.undoable), 'change') + (undoableCount(this.undoable) === 1 ? ' is' : ' are') + ' still applied.'
        : '. Everything this dialog wrote has been taken back.'));
    // Undoing a prune puts tags back; undoing a roll-up takes its own additions off
    // again. One run can have done both, so both lines are offered and an empty one
    // prints nothing.
    this.logTagSummary(this.undoneTags.ADD, 'restored');
    this.logTagSummary(this.undoneTags.REMOVE, 'removed again');
    this.setState('done');
    this.flush();
  };

  Run.prototype.stop = function () {
    if (this.state !== 'applying' && this.state !== 'undoing') return;
    this.stopped = true;
    this.log('WARN', 'Stopping after the current request…');
  };

  Run.prototype.cancel = function () {
    this.cancelled = true;
    this.log('INFO', 'Canceled. Nothing was written.');
    this.close();
  };

  // Rescan exists because the whole plan is computed before the first write, so
  // anything that changes tags during phase 2 is invisible to the plan being
  // applied. Rescanning until the plan comes back empty is how a run converges.
  //
  // The rendered log is kept rather than emptied: the "--- Rescan ---" marker
  // separates the passes, and a log that stays until the dialog closes is the whole
  // session on screen - the same thing Copy Log has always handed over.
  Run.prototype.rescan = function () {
    this.disarmUndo();
    if (this.ticks) this.ticks.retire();   // kept in the log, as the lines a rescan follows are
    var lines = this.lines.slice();
    // Carried across the reset for the same reason `lines` is: both are the record
    // of what this dialog has already done, and a rescan starts a pass rather than
    // a session. Converging on an empty plan must not cost the ability to undo the
    // passes that got there.
    var undoable = this.undoable;
    this.reset();
    this.lines = lines;
    this.undoable = undoable;
    this.log('INFO', '--- Rescan ---');
    this.begin();
  };

  Run.prototype.logLines = function () {
    return [droppedLine(this.logDropped)].filter(Boolean).concat(this.lines).join('\n');
  };
  Run.prototype.saveLog = function () {
    this.disarmUndo();
    saveLogFile('normalize-parent-tags', this.logLines());
  };
  Run.prototype.copy = function () {
    this.disarmUndo();
    // The caption flash is the caller's, like every sibling's: the shared helper answers
    // whether the copy landed and says nothing about buttons.
    var self = this;
    copyToClipboard(this.logLines(), function (ok) {
      holdWidth(self.copyBtn);
      self.copyBtn.textContent = ok ? 'Copied' : 'Failed';
      setTimeout(function () { self.copyBtn.textContent = 'Copy Log'; }, 2000);
    });
  };

  // ── Escape ────────────────────────────────────────────────────────────────
  //
  // Escape acts through whichever of Cancel/Close the footer is actually showing,
  // never by calling `close()` itself. The footer is the dialog's own statement of
  // what it will let you do right now, so routing the key through it means the key
  // can never reach a button that is hidden or disabled - and in particular does
  // nothing mid-write, where both are hidden and Stop is the only way out. A key
  // that quietly abandoned a run in flight would be worse than one that does nothing.
  // The hierarchy viewer has only a Close, which this reads without a second copy.
  //
  // Core's `wireEscape`, on `document`, since the modal is not focusable. Removed in
  // `close()` - a dialog that has gone away must not still answer for the page, and the
  // viewer and a run can be open one after the other.

  Run.prototype.close = function () {
    unwireEscape(this);
    this.disarmUndo();
    this.spin(false);
    if (this.flushTimer) { clearTimeout(this.flushTimer); this.flushTimer = null; }
    if (this.backdrop && this.backdrop.parentNode) {
      this.backdrop.parentNode.removeChild(this.backdrop);
    }
    if (_active === this) _active = null;
  };

  // ── The auto-mode settings dialog ─────────────────────────────────────────
  //
  // The editor for the one setting this plugin's `a` block holds. It exists
  // because a tri-state per type is not something Stash's settings page can render:
  // a plugin setting is BOOLEAN, NUMBER or STRING and nothing else, so seven
  // tri-states are one string - and a string is a thing to be typed wrong. The field
  // stays editable by hand and this is what saves anyone from having to use it.
  //
  // It writes a setting, not the library, so it carries no backup instruction: there
  // is nothing here for an Undo to reverse. What it does carry is a warning - a type
  // set to Prune or Roll-Up here is rewritten silently on every save, with no dialog
  // and no review; only Undo History reverses it.
  function ModesDialog(taskName) {
    this.taskName = taskName;
    this.modes = {};
    TYPES.forEach(function (t) { this.modes[t.key] = MODE_OFF; }, this);
    this.saving = false;
    this.stale = false;
    this.stored = null;   // the modes as read, formatted; null until they have been
    this.loops = [];      // the sibling's paths these modes would loop with; null while it is asked
    this.loopFor = null;  // ... and the modes that answer is for, formatted
  }

  // That plugin is asked again whenever the modes shown have moved, and Save waits for its answer.
  ModesDialog.prototype.askLoop = function () {
    var self = this, key = formatAutoModes(this.modes);
    if (this.stored === null || this.loopFor === key) return;
    this.loopFor = key;
    // Nobody to ask, or nothing pruned: answered here, so Save does not wait a turn for it.
    if (!ptpApi() || !TYPES.some(function (t) { return self.modes[t.key] === MODE_PRUNE; })) { this.loops = []; return; }
    this.loops = null;
    loopsWith(this.modes).then(function (l) {
      if (_active !== self || self.loopFor !== key) return;
      self.loops = l;
      self.refreshSave();
    });
  };

  // Save is offered only once a selector has actually moved. A write button that is
  // live before anything has been touched invites a press that stores back exactly
  // what it read - and on a stale tab that press is the one thing this dialog blocks.
  // The comparison is between formatted modes rather than between the stored string
  // and this one, so a hand-typed value naming only some of the types does not read
  // as a change: the selectors show the same seven either way.
  ModesDialog.prototype.refreshSave = function () {
    this.saveBtn.textContent = 'Save' + C.pressDots('write');   // its dots while it asks, as Core's settings stand now
    this.askLoop();
    var loops = this.loops || [];
    this.saveBtn.disabled = this.saving || this.stale || this.stored === null ||
      this.stored === formatAutoModes(this.modes) || this.loops === null || loops.length > 0;
    this.saveBtn.title = this.saving ? 'Saving\u2026' : this.stale ? '# This page is running an older script than Stash has installed\nReload first.'
      : this.stored === null ? '# The stored modes are not read yet'
        : loops.length ? '# Not saved while these modes would loop\nSee the line above.'
          : this.saveBtn.disabled ? '# Nothing to save\nThe modes shown are the ones stored.'
            : '# Store these modes in this plugin\'s settings\nNothing in the library changes.';
    // Modes that would loop with the sibling's paths are not saved, and the line says what stops it, the best first.
    if (this.loopEl) {
      var text = !loops.length ? '' : '\u26a0 Not saved while this would loop. ' + PTP_NAME + (loops.length === 1 ? '\' path ' : '\' paths ') + loopWords(loops) +
        ', and Auto-Prune here takes them off again, on every save, without end. Tick "' + SKIP_NAME +
        '" in that plugin\'s Path Settings first - or leave ' + loopOnto(loops) + ' on Roll-Up or Off.';
      if (this.loopEl._nptText !== text) {
        this.loopEl._nptText = text;
        this.loopEl.textContent = text;
        if (text) this.loopEl.appendChild(loopFixButton());
      }
      this.loopEl.style.display = text ? '' : 'none';
    }
    if (this.exitSync) this.exitSync();
  };

  ModesDialog.prototype.build = function () {
    injectStyle();
    var self = this;

    this.backdrop = el('div', 'npt-backdrop');
    this.modal = el('div', 'npt-modal');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'npt-head');
    head.appendChild(el('div', 'npt-title', PLUGIN_SHORT_NAME + ' - ' + stripEllipsis(this.taskName)));
    head.appendChild(el('div', 'npt-warn',
      'A type set to Prune or Roll-Up here is rewritten whenever Stash saves one - ' +
      'immediately, with no dialog and no review; only ᝯㄝₓ Core\'s Undo History can ' +
      'take it back, and not everything. Off is what a type does ' +
      'until you say otherwise; the tasks are unaffected either way, since the run ' +
      'dialog asks again every time.'));
    head.appendChild(el('div', 'npt-legend',
      'Prune removes a tag another tag on the same entity already implies. Roll-Up ' +
      'adds every ancestor of the tags it carries. The exclusion filters in the plugin ' +
      'settings apply to both.'));
    this.noteEl = el('div', 'npt-note', 'Reading the current setting…');
    head.appendChild(this.noteEl);
    this.loopEl = el('div', 'npt-loop');
    this.loopEl.style.display = 'none';
    head.appendChild(this.loopEl);
    this.modal.appendChild(head);

    var body = el('div', 'npt-modesbody');
    this.panel = modesPanel(this.modes, function () { self.refreshSave(); }, true);
    this.panel.enable(false);
    body.appendChild(this.panel.el);
    body.appendChild(this.panel.all);
    this.modal.appendChild(body);

    var foot = el('div', 'npt-foot');
    // Orange: this is the button that writes. See "one color for a plugin wrote this".
    this.saveBtn   = button('Save' + C.pressDots('write'), 'npt-proceed');
    this.saveBtn.className = this.saveBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.cancelBtn = button('Cancel', 'npt-cancel');
    this.saveBtn.disabled = true;
    this.saveBtn.addEventListener('click', function () { if (C.pressTwice(self, self.saveBtn, 'write', 'save')) self.save(); });
    // The way out says what it declines and asks before it discards (the UI audit's F17 and A3; the user, 2026-11-23: "4. yes." then "Go ahead" for a plugin's hand-built settings dialogs):
    // Cancel once Save is live, Close otherwise; with Core's `leaveGuard`, a first press of Cancel - or Escape - asks.
    self.exitSync = function () {
      if (self.guard && self.guard.armed()) return;
      var word = self.saveBtn.disabled ? 'Close' : 'Cancel';
      if (self.cancelBtn.textContent !== word) self.cancelBtn.textContent = word;
      self.cancelBtn.title = word === 'Cancel' ? '# Close without saving\nWhat was changed here is not kept, so the first press asks.'
        : 'Close. Nothing here differs from what is stored.';
    };
    self.guard = typeof C.leaveGuard === 'function' ? C.leaveGuard(self.cancelBtn, {
      dirty: function () { return !self.saveBtn.disabled; },
      close: function () { self.close(); },
      rest: function () { self.exitSync(); },
    }) : null;
    this.cancelBtn.addEventListener('click', function () { if (self.guard) self.guard.press(); else self.close(); });
    this.exitSync();
    [this.saveBtn, this.cancelBtn].forEach(function (b) { foot.appendChild(b); });
    this.modal.appendChild(foot);

    wireEscape(this, 'npt');
    document.body.appendChild(this.backdrop);
    this.checkVersion();

    loadSettings(true).then(function (loaded) {
      if (_active !== self) return;
      self.stored = formatAutoModes(loaded.settings.modes);
      self.panel.set(loaded.settings.modes);
      self.panel.enable(true);
      self.refreshSave();
      self.noteEl.textContent = '';
    }, function (e) {
      if (_active !== self) return;
      self.noteEl.textContent = 'The current setting could not be read (' +
        (e && e.message ? e.message : e) + '). Saving from here would replace it with ' +
        'whatever is selected above, so Save stays disabled - close this and try again.';
    });
  };

  // The same question the run dialog asks, and it blocks for a sharper reason.
  // Save does not add to this setting, it rewrites the whole string from the types
  // and modes *this* script knows - so a newer installed version that had grown an
  // eighth type, or a third mode, would have it silently dropped by a stale tab. The
  // run dialog at least shows the plan it would write; here the loss is invisible.
  ModesDialog.prototype.checkVersion = function () {
    var self = this;
    return checkInstalledVersion(function (installed) {
      if (_active !== self) return;
      self.stale = true;
      self.saveBtn.disabled = true;
      // Above the note rather than after it: the note reports on reading the setting,
      // and this says the answer will not be written back whatever it says.
      self.noteEl.parentNode.insertBefore(el('div', 'npt-stale',
        '\u26a0 This page is running ' + PLUGIN_SHORT_NAME + ' ' + PLUGIN_VERSION +
        ', but ' + installed + ' is installed. Reload the page (F5); if this warning ' +
        'comes back, hard-refresh with Ctrl+Shift+R (\u2318+Shift+R on a Mac). Save stays ' +
        'disabled until the script matches: it would rewrite the whole setting from the ' +
        'types and modes this older script knows, dropping anything the installed one ' +
        'has added.'), self.noteEl);
    });
  };

  ModesDialog.prototype.focus = function () {
    if (this.modal && this.modal.scrollIntoView) this.modal.scrollIntoView();
  };

  ModesDialog.prototype.save = function () {
    if (this.saving || this.saveBtn.disabled) return;
    var self = this;
    this.saving = true;
    this.saveBtn.disabled = true;
    // Cancel goes with it, and Escape acts through Cancel: this dialog's footer is its
    // own statement of what it will let you do, and mid-write the honest answer is
    // nothing. A key that abandoned a save in flight would leave the user with no
    // report of whether it landed.
    this.cancelBtn.disabled = true;
    this.panel.enable(false);
    this.noteEl.textContent = 'Saving…';
    saveAutoModes(formatAutoModes(this.modes)).then(function () {
      if (_active !== self) return;
      self.close();
    }, function (e) {
      self.saving = false;
      if (_active !== self) return;
      self.refreshSave();
      self.cancelBtn.disabled = false;
      self.panel.enable(true);
      self.noteEl.textContent = 'The setting could not be saved: ' +
        (e && e.message ? e.message : e);
    });
  };

  ModesDialog.prototype.close = function () {
    if (this.guard) this.guard.off();
    unwireEscape(this);
    if (this.backdrop && this.backdrop.parentNode) {
      this.backdrop.parentNode.removeChild(this.backdrop);
    }
    if (_active === this) _active = null;
  };

  // ── Hierarchy viewer ──────────────────────────────────────────────────────
  //
  // A read-only task. It answers the questions the run tasks raise -
  // "which tags does Prune consider redundant", "why was that one left alone",
  // "where are the diamonds" - against the same graph they run on.
  //
  // Deliberately NOT a node-link graph. A real tag DAG is a hairball past a few
  // hundred nodes, and drawing one needs a layout engine this repo has nowhere to
  // put: no build step, no bundler, no runtime dependencies. A tag DAG is also
  // *mostly* a forest, so the tree is the honest shape - and the handful of tags
  // with several parents are marked rather than hidden.

  var TREE_ROW_CAP = 4000;   // rows rendered at once by a search; see renderSearch

  var COUNTS_LABEL = 'Load Counts';
  var REFRESH_COUNTS_LABEL = 'Rescan Counts';

  function TreeView(taskName) {
    this.taskName = taskName;
    this.expanded = {};       // tag id -> true
    this.selected = null;
    this.counts = null;       // tag id -> { scenes, images, galleries, performers }
    this.query = '';
  }

  TreeView.prototype.build = function () {
    injectStyle();
    var self = this;

    this.backdrop = el('div', 'npt-backdrop');
    this.modal = el('div', 'npt-modal');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'npt-head');
    this.headEl = head;
    var foldTitle = head.appendChild(el('div', 'npt-title', PLUGIN_SHORT_NAME + ' - ' + stripEllipsis(this.taskName)));
    this.noteEl = el('div', 'npt-note',
      'Read-only. Nothing here writes anything. Badges reflect the exclusion filters ' +
      'currently set in the plugin settings.');
    head.appendChild(this.noteEl);
    // Rows read "Hair Color [45]" and badges read "2 children", so a number in
    // brackets here is an id and a number outside them is a count. The inspector's
    // list headings follow the same rule - they say "Parents: 3", not "Parents (3)".
    var foldPart1 = head.appendChild(el('div', 'npt-legend',
      'Each row reads Tag name [id]: the number in brackets is the tag\'s id, not a count. ' +
      'Counts sit outside the brackets, in the badges to the right.'));
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(foldTitle, [foldPart1], 'npt inspector');
    this.modal.appendChild(head);

    this.progressEl = el('div', 'npt-progress', 'Loading tags…');
    this.modal.appendChild(this.progressEl);

    // Two different gestures, deliberately side by side. Find *navigates* - it takes
    // you to a tag and shows it where it lives, in context. Filter *reduces* - it
    // throws the tree away and lists the matches flat. Conflating them would cost
    // whichever half the user wanted this time.
    var searchRow = el('div', 'npt-search npt-search-wraps');

    var findWrap = el('div', 'npt-find-wrap');
    var findBox = clearableInput('npt-find-input', 'npt-find-clear',
      'Find tag and jump to it...', 'Clear find');
    this.findEl = findBox.input;
    this.findClearBtn = findBox.clear;
    this.findClearBtn.addEventListener('click', function () {
      self.findEl.value = '';
      self.find(false);
      if (self.findEl.focus) self.findEl.focus();
    });
    this.findEl.addEventListener('input', function () { self.find(false); });
    this.findEl.addEventListener('keydown', function (ev) {
      // Keys an IME is composing with are the IME's: its candidates are chosen with these very keys.
      if (!ev || ev.isComposing || ev.keyCode === 229) return;
      // Enter walks to the next match, the way a find bar is expected to - while there is one to walk to. With the box
      // empty or matching nothing it is left for the box's list of recent finds (Core's `historyBox`), which takes a pick.
      if (ev.key === 'Enter' || ev.keyCode === 13) {
        if (!(self.findEl.value || '').trim() || (self.findMatches && !self.findMatches.length)) return;
        if (ev.preventDefault) ev.preventDefault();
        self.find(1);
        return;
      }
      // ↓ and ↑ walk the matches while there are any; with none they are left to the list of recent finds, which ↓ opens
      // (the user, 2026-10-28: "[next] [previous] (Arrow down/up) for search", the arrows split by state). Plain ones
      // only: Shift+↑ selects text, and Alt+↓ is the browser's key to open the recent finds whatever the box holds.
      var step = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0;
      if (step && !ev.shiftKey && !ev.altKey && !ev.ctrlKey && !ev.metaKey && self.canStep()) {
        if (ev.preventDefault) ev.preventDefault();
        self.find(step);
      }
    });
    this.findHistory = el('datalist');
    this.findHistory.id = 'npt-find-history';
    this.findEl.setAttribute('list', this.findHistory.id);
    // COMPAT: a Core with no `historyBox`, where the box keeps the browser's own list (since GTTxCore 6.58.0); remove when the Core floor is 6.58.0.
    if (typeof C.historyBox === 'function') C.historyBox(this.findEl, this.findHistory, true);
    this.fillHistory(this.findHistory, storedHistory('find'));
    findBox.wrap.appendChild(this.findHistory);
    this.findEl.addEventListener('change', function () {
      var kept = rememberHistory('find', self.findEl.value);
      if (kept) self.fillHistory(self.findHistory, kept);
    });
    this.findCountEl = el('span', 'npt-find-count', '');
    this.findPrevBtn = button('\u25b2', 'npt-find-step npt-find-prev');
    this.findNextBtn = button('\u25bc', 'npt-find-step npt-find-next');
    // An arrow alone names nothing to a screen reader.
    this.findPrevBtn.setAttribute('aria-label', 'Previous match');
    this.findNextBtn.setAttribute('aria-label', 'Next match');
    this.findPrevBtn.addEventListener('click', function () { self.find(-1); });
    this.findNextBtn.addEventListener('click', function () { self.find(1); });
    // Box, kept, arrows, counter (the user, 2026-10-28: "Make kept first, then the arrows, then the counters") - the
    // counter last, so the width it keeps for its longest form pads the row's end, never a gap between controls.
    findWrap.appendChild(findBox.wrap);
    findWrap.appendChild(this.keptBox('find', this.findHistory));
    findWrap.appendChild(this.findPrevBtn);
    findWrap.appendChild(this.findNextBtn);
    findWrap.appendChild(this.findCountEl);
    searchRow.appendChild(findWrap);
    this.syncFindSteps();

    // Both icons only appear once there is something to clear, so neither reads as
    // a control that does something to the tree.
    var filterBox = clearableInput('npt-search-input', 'npt-search-clear',
      'Filter by name...', 'Clear filter');
    this.searchEl = filterBox.input;
    this.clearBtn = filterBox.clear;
    // Recorded on `change` - the browser saying the user has finished with the box, by
    // blurring it or pressing Enter - rather than on `input`, which fires per keystroke
    // and would keep every prefix of one word.
    this.filterHistory = el('datalist');
    this.filterHistory.id = 'npt-filter-history';
    this.searchEl.setAttribute('list', this.filterHistory.id);
    // COMPAT: a Core with no `historyBox`, where the box keeps the browser's own list (since GTTxCore 6.58.0); remove when the Core floor is 6.58.0.
    if (typeof C.historyBox === 'function') C.historyBox(this.searchEl, this.filterHistory, true);
    this.fillHistory(this.filterHistory, storedHistory('filter'));
    filterBox.wrap.appendChild(this.filterHistory);
    this.searchEl.addEventListener('change', function () {
      var kept = rememberHistory('filter', self.searchEl.value);
      if (kept) self.fillHistory(self.filterHistory, kept);
    });
    this.searchEl.addEventListener('input', function () {
      self.setQuery(self.searchEl.value || '');
    });
    this.clearBtn.addEventListener('click', function () {
      self.searchEl.value = '';
      self.setQuery('');
      if (self.searchEl.focus) self.searchEl.focus();
    });
    var filterWrap = el('div', 'npt-filter-wrap');
    filterWrap.appendChild(filterBox.wrap);
    filterWrap.appendChild(this.keptBox('filter', this.filterHistory));
    searchRow.appendChild(filterWrap);
    this.modal.appendChild(searchRow);

    var split = el('div', 'npt-split');
    this.treeEl = el('div', 'npt-tree');
    this.inspectEl = el('div', 'npt-inspect');
    split.appendChild(this.treeEl);
    split.appendChild(this.inspectEl);
    this.modal.appendChild(split);

    var foot = el('div', 'npt-foot');
    this.expandBtn = button('Expand All', 'npt-expand');
    this.collapseBtn = button('Collapse All', 'npt-collapse');
    this.countsBtn = button(COUNTS_LABEL, 'npt-counts');
    this.countsBtn.title = '# Fetch how many scenes, images, galleries and performers carry each tag\nThen show them as a badge on every row. ' +
      'Counts are for the tag itself, **not** for it plus everything under it.\n' +
      '---\n' +
      'One query over the whole tag list, so it is asked for rather than loaded with the tree. Click again to re-fetch.';
    this.copyViewBtn = button('Copy View', 'npt-copy-view');
    this.copyViewBtn.title = '# Copy the tree as it is drawn now\nThe open branches, or the filter\'s matches - as text: ' +
      'one tag per line, indented by depth, with its badges after it.';
    this.rescanBtn = button('Rescan', 'npt-rescan');
    this.rescanBtn.title = '# Read the tag tree, this plugin\'s settings and the synthetic tag marks again\n' +
      'For changes made in another tab since this opened.\n' +
      'Kept :: open branches, the selected tag, the find and filter boxes and the scroll position\n' +
      'Fetched again :: counts, if loaded';
    this.closeBtn = button('Close', 'npt-close');
    this.expandBtn.title = '# Open every branch of the tree, so each tag shows its children\nWith a tag selected: open ' +
      'only the branches leading to it, under each of its parents, and everything under it.';
    this.collapseBtn.title = '# Fold every branch of the tree back to its top-level tags\nWith a tag selected: fold ' +
      'everything but the branches leading to it, under each of its parents; the tag stays open, its own branches folded.';
    this.closeBtn.title = '# Close the hierarchy\nIt only reads, so there is nothing to save.';

    this.expandBtn.addEventListener('click', function () { self.expandAll(true); });
    this.collapseBtn.addEventListener('click', function () { self.expandAll(false); });
    this.countsBtn.addEventListener('click', function () { self.loadCounts(); });
    this.copyViewBtn.addEventListener('click', function () { self.copyView(); });
    this.rescanBtn.addEventListener('click', function () { self.load(true); });
    this.closeBtn.addEventListener('click', function () { self.close(); });

    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.closeBtn, this.rescanBtn, this.copyViewBtn, this.countsBtn, this.expandBtn, this.collapseBtn]
      .forEach(function (b) { foot.appendChild(b); });
    this.modal.appendChild(foot);

    wireEscape(this, 'npt');
    document.body.appendChild(this.backdrop);
    this.checkVersion();
    this.load();
  };

  // Warns and gates nothing. Nothing here writes, so there is nothing to hold back -
  // but the badges and the inspector answer "what would Prune do with this tag" out
  // of the filter rules in *this* script, so a stale tab explains the old behavior
  // with complete confidence. That is the confusion worth heading off, and it is
  // likeliest in a tab left open from before the update rather than the one the user
  // just reloaded.
  TreeView.prototype.checkVersion = function () {
    var self = this;
    return checkInstalledVersion(function (installed) {
      var warn = el('div', 'npt-stale',
        '\u26a0 This page is running ' + PLUGIN_SHORT_NAME + ' ' + PLUGIN_VERSION + ', but ' +
        installed + ' is installed. Reload the page (F5); if this warning comes back, ' +
        'hard-refresh with Ctrl+Shift+R (\u2318+Shift+R on a Mac). Everything below describes ' +
        'the rules in this older script, which may not be what the tasks would do now.');
      // Above the read-only line rather than after it: it qualifies everything that
      // line introduces.
      self.headEl.insertBefore(warn, self.noteEl);
    });
  };

  // Every control in this dialog is live from the moment it is built, but the graph
  // behind them only arrives when load() resolves - and never at all if the tag
  // query fails, in which case the dialog stays open saying so. Nothing that reads
  // the graph may assume it is there.
  TreeView.prototype.ready = function () {
    return !!this.graph;
  };

  // Jumps to a match and centers it, rather than reducing the tree to matches.
  // `step` 1 walks to the following match, -1 to the one before, both wrapping; typing
  // restarts from the first. A stop is a place a match is drawn: a tag under several parents is one stop under each,
  // in the ◆ badge's order - where its sub-tags are drawn first - and a parent in a cycle, never walked into, is none
  // (the user, 2026-10-28: "▲/▼ to move through multiple instances of multi-parents too"). The counter counts tags,
  // and adds the place while it is on one of several: `3 of 17 · ◆ 2 of 3`.
  TreeView.prototype.find = function (step) {
    if (!this.ready()) return;
    var raw = (this.findEl.value || '').trim();
    var q = raw.toLowerCase();
    this.show(this.findClearBtn, !!raw);
    if (!q) {
      this.findMatches = null;
      this.findQuery = '';
      this.findCountEl.textContent = '';
      this.findCountEl.title = '';
      this.syncFindSteps();
      return;
    }

    var g = this.graph;
    if (this.findQuery !== q || !this.findMatches) {
      var hits = [], id, stops = [];
      for (id in g.byId) {
        if (!hasOwn(g.byId, id)) continue;
        if (((g.byId[id].name) || '').toLowerCase().indexOf(q) !== -1) hits.push(id);
      }
      this.sortIds(hits).forEach(function (tid, tag) {
        var places = this.sortIds(g.parentsOf(tid)).filter(function (pid) { return !g.cyclic[pid]; });
        if (places.length < 2) places = [null];
        places.forEach(function (under, i) {
          stops.push({ id: tid, under: under, tag: tag, place: i + 1, places: places.length });
        });
      }, this);
      this.findMatches = stops;
      this.findTags = hits.length;
      this.findQuery = q;
      this.findIndex = 0;
    } else if (step && this.findMatches.length) {
      var n = this.findMatches.length;
      this.findIndex = (this.findIndex + (step < 0 ? n - 1 : 1)) % n;
    }
    this.syncFindSteps();

    if (!this.findMatches.length) {
      this.findCountEl.textContent = 'no match';
      this.findCountEl.title = '';
      return;
    }
    var at = this.findMatches[this.findIndex];
    this.findCountEl.textContent = (at.tag + 1) + ' of ' + this.findTags +
      (at.places > 1 ? ' \u00b7 \u25c6 ' + at.place + ' of ' + at.places : '');
    this.findCountEl.title = '# Tag ' + (at.tag + 1) + ' of the ' + this.findTags + ' whose name contains it' +
      (at.places > 1 ? '\nShown here under parent ' + at.place + ' of its ' + at.places + ', ' + C.tipEsc(tagLabel(g, at.under)) + '.' : '');

    this.jumpTo(at.id, at.under);
  };

  // Whether ↓/↑ and ▲/▼ have places to walk: text in the Find box and, once worked out, two stops or more - one would
  // only land on itself (the user, 2026-10-28: "disable the arrows when applicable"). Unworked - after a Rescan -
  // counts as some: the first step works them out.
  TreeView.prototype.canStep = function () {
    return this.ready() && !!(this.findEl.value || '').trim() && (!this.findMatches || this.findMatches.length > 1);
  };

  TreeView.prototype.syncFindSteps = function () {
    var on = this.canStep(), why = !this.ready() ? 'The tag tree has not loaded.'
      : !(this.findEl.value || '').trim() ? 'Type part of a tag\'s name in the box first.'
      : this.findMatches && this.findMatches.length === 1 ? '# Only one tag name contains it, drawn in one place\nThere is nowhere else to go.'
      : 'No tag name contains it.';
    this.findPrevBtn.disabled = this.findNextBtn.disabled = !on;
    this.findPrevBtn.title = on ? '# Go to the previous place a match is drawn (`\u2191`)\nA tag under several parents is ' +
      'under each in turn - wrapping round from the first to the last.' : why;
    this.findNextBtn.title = on ? '# Go to the next place a match is drawn (`\u2193` or `Enter`)\nA tag under several parents is ' +
      'under each in turn - wrapping round from the last to the first.' : why;
  };

  // The tag that keeps `id` by Orphan Cleanup's custom field - itself or the nearest above it (Core's `fieldKeeper`,
  // as OC's scan asks) - or null; once per tag per load.
  TreeView.prototype.keeperOf = function (id) {
    var g = this.graph, field = this.keepField;
    if (!field || !g) return null;
    if (!hasOwn(this.keeps, id)) {
      this.keeps[id] = C.fieldKeeper(id, function (x) { return g.parentsOf(x); }, function (x) {
        var f = (g.byId[x] || {}).custom_fields;
        return !!f && typeof f === 'object' && hasOwn(f, field);
      });
    }
    return this.keeps[id];
  };

  // The one navigation primitive: open the path, select, redraw, center. `under`
  // picks *which* occurrence of a multi-parent tag to land on - the row drawn
  // beneath that parent - so a jump can name a branch and not just a tag. Find
  // passes null, meaning "wherever it lives", which is its primary parent.
  TreeView.prototype.jumpTo = function (id, under) {
    // A filter would have replaced the tree with a flat list, and neither "show me
    // where this tag lives" nor "show me its other parent" can be answered from
    // one - there are no branches in it to land in. Being taken somewhere implies
    // the context comes back.
    if (this.query) {
      this.searchEl.value = '';
      this.setQuery('');
    }
    if (under) {
      this.revealPath(under);
      this.expanded[under] = true;   // the row we are aiming at is one of its children
    } else {
      this.revealPath(id);
    }
    this.selected = id;
    this.render();
    this.centerOn(id, under);
  };

  // Opens every ancestor between the tag and its root, following the same primary
  // parent the tree draws it under - otherwise the row exists in a branch nobody
  // can see.
  TreeView.prototype.revealPath = function (id) {
    var guard = 0;
    var parent = this.primaryParent(id);
    while (parent && guard++ < 64) {
      this.expanded[parent] = true;
      parent = this.primaryParent(parent);
    }
  };

  // `under` asks for the occurrence drawn beneath that parent; without one, or if
  // that occurrence is not on screen (its parent is in a cycle, so it is never
  // walked into), fall back to the tag's own row rather than scrolling nowhere.
  TreeView.prototype.centerOn = function (id, under) {
    var occ = under && this.occNodes && this.occNodes[id];
    var row = (occ && occ[under]) || (this.rowNodes && this.rowNodes[id]);
    if (!row) return;
    if (row.scrollIntoView) { row.scrollIntoView({ block: 'center' }); return; }
    // Older engines, and anything that does not take scrollIntoView options: put
    // the row half a viewport down by hand rather than leaving it off screen.
    if (typeof row.offsetTop === 'number' && typeof this.treeEl.clientHeight === 'number') {
      this.treeEl.scrollTop = Math.max(0, row.offsetTop - (this.treeEl.clientHeight / 2));
    }
  };

  // The `kept` box beside a find or filter box: how many of its recent entries it keeps. On `change` alone - an `input`
  // per keystroke would cut the list to 1 on the way to typing 15.
  TreeView.prototype.keptBox = function (box, list) {
    var self = this, wrap = el('label', 'npt-histkept');
    var n = el('input', 'npt-histkept-input npt-histkept-' + box);
    n.type = 'number';
    n.min = '0';
    n.max = String(HISTORY_MAX);
    n.value = String(historyKept(box));
    wrap.title = n.title = '# How many previous ' + (box === 'find' ? 'finds' : 'filters') + ' the box offers back as you type\n' +
      'In this browser, at most `' + HISTORY_MAX + '`.\n' +
      '!! Zero keeps none - and setting it to zero also throws away the ones already kept, which is how the list is cleared.';
    n.addEventListener('change', function () {
      self.fillHistory(list, setHistoryKept(box, n.value));
      n.value = String(historyKept(box));
    });
    wrap.appendChild(el('span', null, 'kept'));
    wrap.appendChild(n);
    return wrap;
  };

  TreeView.prototype.fillHistory = function (list, entries) {
    if (!list) return;
    while (list.firstChild) list.removeChild(list.firstChild);
    entries.forEach(function (t) {
      var o = el('option');
      o.value = t;
      list.appendChild(o);
    });
  };

  TreeView.prototype.setQuery = function (raw) {
    if (!this.ready()) return;
    this.query = String(raw == null ? '' : raw).trim();
    this.show(this.clearBtn, !!this.query);
    this.render();
  };

  // Shared with the run dialog's buttons: strips the hidden class and re-adds it,
  // rather than assuming what else is on the element.
  TreeView.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*npt-hidden/g, '') + (visible ? '' : ' npt-hidden');
  };

  TreeView.prototype.focus = function () {
    if (this.modal && this.modal.scrollIntoView) this.modal.scrollIntoView();
  };

  TreeView.prototype.close = function () {
    unwireEscape(this);
    if (this.backdrop && this.backdrop.parentNode) {
      this.backdrop.parentNode.removeChild(this.backdrop);
    }
    if (_active === this) _active = null;
  };

  // `keep` is a Rescan: the same reads, but the reader's place survives them. A branch
  // or selection whose tag is gone is dropped; a root that is new opens, as on first load.
  TreeView.prototype.load = function (keep) {
    var self = this;
    if (this._loading) return;
    this._loading = true;
    this.rescanBtn.disabled = true;
    if (keep) this.progressEl.textContent = 'Rescanning tags…';
    loadSettings(true).then(function (loaded) {
      self.settings = loaded.settings;
      // The synthetic marks come from the marks plugin's own copy of the tags, kept up to a minute: read with ours, or
      // a stash-id added in another tab leaves its tag marked personal through every Rescan.
      // The field Orphan Cleanup keeps by, from OC itself: '' with its filter off, or OC absent or failing.
      var oc = (coop().api || {}).OrphanCleanup;
      var field = oc && typeof oc.keepField === 'function'
        ? Promise.resolve().then(function () { return oc.keepField(); }).then(null, function () { return ''; }) : '';
      return Promise.all([gqlRequest(tagQuery(self.settings, true), null), tagMarksRefresh(), field]);
    }).then(function (res) {
      var data = res[0];
      self.keepField = String(res[2] || '');
      self.keeps = {};
      var tags = ((data.findTags || {}).tags) || [];
      var oldRoots = keep && self.roots ? self.roots : [];
      var top = self.treeEl.scrollTop;
      self.graph = buildGraph(tags);
      self.graph.warmAll();
      self.filters = makeFilters(self.settings, self.graph);
      self.roots = self.computeRoots();
      // Top level open, everything below it closed: a four-level namespace scheme
      // renders in a screenful instead of thousands of rows.
      self.roots.forEach(function (id) { if (oldRoots.indexOf(id) === -1) self.expanded[id] = true; });
      Object.keys(self.expanded).forEach(function (id) { if (!hasOwn(self.graph.byId, id)) delete self.expanded[id]; });
      if (self.selected && !hasOwn(self.graph.byId, self.selected)) self.selected = null;
      self.findMatches = null;   // the next Enter in Find searches the new tree
      self.syncFindSteps();
      self.render();
      if (keep) self.treeEl.scrollTop = top;
      // Show in Tag Hierarchy's tag, selected and in view, under its first parent.
      if (self.jumpOnLoad && hasOwn(self.graph.byId, self.jumpOnLoad)) self.jumpTo(self.jumpOnLoad, null);
      self.jumpOnLoad = null;
      self._loading = false;
      self.rescanBtn.disabled = false;
      if (keep && self.counts) self.loadCounts();
    }, function (e) {
      self._loading = false;
      self.rescanBtn.disabled = false;
      self.progressEl.textContent = (keep ? 'Could not rescan tags: ' : 'Could not load tags: ') +
        (e && e.message ? e.message : e);
    });
  };

  // A root is a tag Stash knows with no parent Stash still knows. Tags inside a
  // cycle have parents but can never be reached from a root, so they are surfaced
  // as roots too rather than being invisible - which is the case where a viewer
  // earns its keep.
  TreeView.prototype.computeRoots = function () {
    var g = this.graph, out = [], id;
    var reachable = {};
    for (id in g.byId) {
      if (!hasOwn(g.byId, id)) continue;
      if (!g.parentsOf(id).length) { out.push(id); reachable[id] = true; }
    }
    for (id in g.byId) {
      if (!hasOwn(g.byId, id)) continue;
      if (g.cyclic[id] && !hasOwn(reachable, id)) out.push(id);
    }
    return this.sortIds(out);
  };

  TreeView.prototype.sortIds = function (ids) {
    var g = this.graph;
    return ids.slice().sort(function (a, b) {
      var c = collateNames(tagSortKey(g, a), tagSortKey(g, b));
      if (c) return c;
      return lowerId(a, b) ? -1 : 1;
    });
  };

  // The parent a multi-parent tag is drawn under: the first in Stash's own order,
  // so the choice is stable between runs. Everywhere else it appears as a repeat.
  TreeView.prototype.primaryParent = function (id) {
    var parents = this.sortIds(this.graph.parentsOf(id));
    return parents.length ? parents[0] : null;
  };

  // With a tag selected, both keep to its lines (the user, 2026-10-28): Expand All opens every branch leading to it -
  // under each of its parents, a diamond's too - and everything under it, leaving the rest as it is; Collapse All folds
  // everything else and its own branches, leaving it open where those paths lead.
  TreeView.prototype.expandAll = function (open) {
    if (!this.ready()) return;
    var g = this.graph, id, sel = this.selected && hasOwn(g.byId, this.selected) ? this.selected : null;
    if (!sel || !open) this.expanded = {};
    if (sel) {
      var anc = g.ancestorsOf(sel);
      for (id in anc) if (hasOwn(anc, id)) this.expanded[id] = true;
      this.expanded[sel] = true;
      if (open) this.descendantsOf(sel).forEach(function (d) { this.expanded[d] = true; }, this);
    } else if (open) {
      for (id in g.byId) if (hasOwn(g.byId, id)) this.expanded[id] = true;
    } else {
      this.roots.forEach(function (rid) { this.expanded[rid] = true; }, this);
    }
    this.render();
    if (sel) this.centerOn(sel, null);
  };

  // What the tree shows, as text: each drawn row, indented by depth, its badges after it.
  TreeView.prototype.copyView = function () {
    if (!this.ready()) return;
    var self = this, lines = this.query ? ['Filter: "' + this.query + '"'] : [], rows = this.treeEl.childNodes;
    for (var i = 0; i < rows.length; i++) if (rows[i]._nptCopy != null) lines.push(rows[i]._nptCopy);
    copyToClipboard(lines.join('\n'), function (ok) {
      holdWidth(self.copyViewBtn);
      self.copyViewBtn.textContent = ok ? 'Copied' : 'Failed';
      setTimeout(function () { self.copyViewBtn.textContent = 'Copy View'; }, 2000);
    });
  };

  // ── Rendering ─────────────────────────────────────────────────────────────

  TreeView.prototype.render = function () {
    if (!this.ready()) return;
    while (this.treeEl.firstChild) this.treeEl.removeChild(this.treeEl.firstChild);
    this.rowNodes = {};   // tag id -> its real row
    this.occNodes = {};   // tag id -> { parent id -> the row drawn under that parent }
    var total = 0, id;
    for (id in this.graph.byId) if (hasOwn(this.graph.byId, id)) total++;

    var shown;
    if (this.query) {
      shown = this.renderSearch();
      this.progressEl.textContent = shown + ' of ' + plural(total, 'tag') + ' match "' + this.query + '".';
    } else {
      shown = 0;
      this.roots.forEach(function (rid) { shown += this.renderNode(rid, 0, null); }, this);
      this.progressEl.textContent = plural(total, 'tag') + ', ' + plural(this.roots.length, 'root') +
        '. ' + plural(shown, 'row') + ' shown - click a tag for what Prune and Roll-Up would do with it.';
    }
    this.renderInspector();
  };

  // Search is flat on purpose: a name match deep in the tree is easier to act on
  // as one row naming its parent than as a path the user has to expand into.
  TreeView.prototype.renderSearch = function () {
    var g = this.graph, hits = [], id;
    // Partial and case-insensitive: this is a find-as-you-type box, not one of the
    // exclusion filters, and nobody types a namespace marker's exact case to locate
    // a tag. The filters themselves stay case-sensitive - they decide what gets
    // written, and matching loosely there would protect or skip tags by accident.
    var q = this.query.toLowerCase();
    for (id in g.byId) {
      if (!hasOwn(g.byId, id)) continue;
      if (((g.byId[id].name) || '').toLowerCase().indexOf(q) !== -1) hits.push(id);
    }
    hits = this.sortIds(hits);
    var capped = hits.length > TREE_ROW_CAP ? hits.slice(0, TREE_ROW_CAP) : hits;
    capped.forEach(function (tid) { this.renderRow(tid, 0, this.primaryParent(tid), true); }, this);
    return capped.length;
  };

  TreeView.prototype.renderNode = function (id, depth, under) {
    var repeat = under !== null && this.primaryParent(id) !== under;
    this.renderRow(id, depth, under, repeat);
    var shown = 1;
    // A repeat is a pointer, not a second copy of the subtree; a cyclic tag is not
    // walked at all, since "children" there can lead back to where we started.
    if (repeat || this.graph.cyclic[id] || !this.expanded[id]) return shown;
    var kids = this.sortIds(this.graph.childrenOf(id));
    kids.forEach(function (kid) { shown += this.renderNode(kid, depth + 1, id); }, this);
    return shown;
  };

  // An outlined shield with a line down its middle, unfilled (the user, 2026-10-29), in the badge's color.
  var SHIELD_SVG = '<svg viewBox="0 0 16 18" aria-hidden="true" focusable="false"><path d="M8 1.2l6.2 2.4v4.8c0 4-2.6 6.8-6.2 ' +
    '8.4C4.4 15.2 1.8 12.4 1.8 8.4V3.6zM8 1.2v15.6"/></svg>';
  function shieldIcon() {
    var s = el('span', 'npt-shield');
    s.innerHTML = SHIELD_SVG;
    return s;
  }

  // A `blockReason` in words, for the ⛔ tooltip: which Exclusion Filter, or why neither task touches the tag.
  // `dir` 'Add' or 'Remove', the pair of settings it comes from.
  function protectionWhy(reason, dir) {
    if (reason === 'Ignore Auto Tag') return 'it is set to Ignore Auto Tag, and Never Add or Remove Tags Set to Ignore Auto Tag is on in the Exclusion Filters';
    if (reason === 'name filter') return 'its name contains a term of Never ' + dir + ' Tags Whose Name Contains, in the Exclusion Filters';
    if (/^custom field /.test(reason)) return 'it carries the ' + reason + ' that Never ' + dir + ' Tags Marked via This Custom Field names, in the Exclusion Filters';
    if (reason === 'in a hierarchy cycle') return 'it is in a hierarchy cycle, which neither task touches';
    return reason;
  }

  TreeView.prototype.renderRow = function (id, depth, under, repeat) {
    var self = this;
    var g = this.graph;
    var t = g.byId[id] || {};
    var kids = g.childrenOf(id);
    var parents = g.parentsOf(id);

    var row = el('div', 'npt-row' + (this.selected === id ? ' npt-row-sel' : ''));
    row.style = 'padding-left:' + (depth * 1.1) + 'rem';

    var twisty = el('span', 'npt-twisty gttx-twisty',
      (repeat || g.cyclic[id] || !kids.length) ? '  ' : (this.expanded[id] ? '▾ ' : '▸ '));
    if (kids.length && !repeat && !g.cyclic[id]) {
      foldable(twisty, !!this.expanded[id], this.expanded[id] ? 'Fold its sub-tags away.' : 'Show the sub-tags under it.');
      twisty.addEventListener('click', function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        self.expanded[id] = !self.expanded[id];
        self.render();
        // The list was drawn anew: the keyboard stays on this arrow.
        if (self.rowNodes[id]) self.rowNodes[id].firstChild.focus({ preventScroll: true });
      });
    }
    row.appendChild(twisty);
    // The tooltip says what the head legend says, at the one place a user hovers to
    // ask: brackets are the tag's id, the same id the run logs it under. It
    // also carries the aliases and description, which is what answers "is this the
    // tag I think it is" without leaving the viewer for the tag page.
    var nameEl = el('span', 'npt-tag-name', idCut(tagCaption(g, id), id));
    // Through `tagTip`, which draws it as a `title` and reopens it as a box with the
    // tag's picture above it wherever the tag has one.
    tagTip(nameEl, id, tagTooltip(t, id, 'unknown'));
    row.appendChild(nameEl);

    var badges = [];
    if (g.cyclic[id]) badges.push({ cls: 'npt-b-cycle', text: '⚠ cycle' });
    if (repeat && under) {
      // Names where the tag really lives, and takes you there: a pointer that
      // cannot be followed is half a pointer.
      badges.push({
        cls: 'npt-b-repeat npt-b-act',
        text: '↩ branch under ' + tagLabel(g, this.primaryParent(id)),
        title: '# This tag has more than one parent\nIts sub-tags are drawn only under its first parent, ' +
          C.tipEsc(tagLabel(g, this.primaryParent(id))) + '. Jump to where this tag\'s sub-tags are drawn.',
        act: function () { self.jumpTo(id, self.primaryParent(id)); },
      });
    }
    if (parents.length > 1) {
      // The count alone leaves the user knowing a tag hangs off three branches and
      // with no way to see the other two. Each click walks to the next parent in
      // Stash's order, from wherever this row sits, so n clicks tour all of them;
      // the tooltip names them, for jumping to one directly.
      var sorted = this.sortIds(parents);
      var here = indexOfId(sorted, under);
      var next = sorted[(here + 1) % sorted.length];
      badges.push({
        cls: 'npt-b-diamond npt-b-act',
        text: '◆ ' + parents.length + ' parents',
        // Laid out by Core, the name before its value a row (the user, 2026-11-18: "make the 'Tag' and 'Reason:' a different font to distinguish from the following values? Do same in
        // other places with name value"; "do scope (b)").
        title: '# ' + C.tipEsc('Jump to it under ' + tagLabel(g, next)) + '\nParents :: ' + C.tipEsc(sorted.map(function (pid) { return tagLabel(g, pid); }).join(', ')),
        act: function () { self.jumpTo(id, next); },
      });
    }
    // ⛔ alone, what it means and why on hover (the user, 2026-10-29); a copied row keeps the words.
    var prot = this.filters.protections(id), never = [];
    if (prot.remove) never.push('Never removed :: Prune leaves this tag on every entity carrying it, even beside a tag under it ' +
      'that already implies it.', 'Why :: ' + C.tipEsc(protectionWhy(prot.remove, 'Remove')) + '.');
    if (prot.add) never.push('Never added :: Roll-Up never adds this tag to an entity as the parent of a tag it carries.',
      'Why :: ' + C.tipEsc(protectionWhy(prot.add, 'Add')) + '.');
    if (never.length) {
      badges.push({ cls: 'npt-b-prot', text: '⛔', title: '# Protected\n' + never.join('\n'),
        copy: [prot.remove ? '⛔ never removed: ' + prot.remove : '', prot.add ? '⛔ never added: ' + prot.add : '']
          .filter(Boolean).join(' | ') });
    }
    // Kept by Orphan Cleanup's custom field, on the tag or above it (the user, 2026-10-29): a drawn shield, red on a
    // leaf - the tags a cleanup would otherwise take - and faint on the rest; the tooltip names the cause.
    var keeper = this.keeperOf(id);
    if (keeper) {
      badges.push({
        cls: 'npt-b-keep' + (kids.length ? '' : ' npt-b-keepleaf'), text: '', shield: true, copy: '🛡 kept by Orphan Cleanup',
        title: '# Kept by Orphan Cleanup\n' + (keeper === id ? 'This tag carries the custom field ' + C.tipEsc(this.keepField) +
          ', which keeps it and every tag under it' : 'Under ' + C.tipEsc(tagLabel(g, keeper)) + ', which carries the custom field ' +
          C.tipEsc(this.keepField)) + ', so no scan lists it as an orphan.',
      });
    }
    // Core's leaf (the user, 2026-10-29), the word in a copied row.
    if (!kids.length) badges.push({ cls: 'npt-b-dim', text: '', leaf: true, copy: 'leaf', title: 'A leaf: no tag under it.' });
    else badges.push({ cls: 'npt-b-dim', text: plural(kids.length, 'child', 'children') });
    if (this.counts && hasOwn(this.counts, id)) {
      var orphan = this.counts[id] === 'unused' && !kids.length;
      badges.push({ cls: 'npt-b-dim', text: this.counts[id] + (orphan ? ', orphan' : ''), title: orphan ? '# Nothing carries this tag and ' +
        'no tag is under it\nOrphan Cleanup lists it, unless its **Exclusion Filters** leave it out.' : '' });
    }

    // The twisty's blank is two no-break spaces, which a text editor shows as something else.
    row._nptCopy = new Array(depth + 1).join('  ') + twisty.textContent.replace(/\u00a0/g, ' ') + (t.name ? tagText(t.name, id) : 'unknown') +
      ' [' + id + ']' + badges.map(function (b) { return ' | ' + (b.copy || b.text); }).join('');
    badges.forEach(function (b) {
      var node = el('span', 'npt-badge ' + b.cls, b.text);
      if (b.shield) node.appendChild(shieldIcon());
      if (b.leaf) node.appendChild(C.leafGlyph(b.title));
      if (b.title) node.title = b.title;
      if (b.act) {
        node.addEventListener('click', function (ev) {
          // Or the row's own handler re-renders underneath the jump, discarding
          // the row it just scrolled to.
          if (ev && ev.stopPropagation) ev.stopPropagation();
          b.act();
        });
      }
      row.appendChild(node);
    });

    row.addEventListener('click', function () {
      self.selected = id;
      self.render();
    });
    // The real row wins over a repeat whichever order they were drawn in - which
    // way round that falls out depends on where the parents sit in the tree, not
    // on their sort order. Every occurrence is addressable by its parent.
    if (!repeat || !hasOwn(this.rowNodes, id)) this.rowNodes[id] = row;
    if (under) {
      if (!hasOwn(this.occNodes, id)) this.occNodes[id] = {};
      this.occNodes[id][under] = row;
    }
    this.treeEl.appendChild(row);
  };

  // ── Inspector ─────────────────────────────────────────────────────────────

  TreeView.prototype.descendantsOf = function (id) {
    var g = this.graph, seen = {}, out = [];
    var stack = g.childrenOf(id).slice();
    while (stack.length) {
      var cur = stack.pop();
      if (hasOwn(seen, cur)) continue;   // diamonds converge; cycles would not stop
      seen[cur] = true;
      out.push(cur);
      g.childrenOf(cur).forEach(function (k) { stack.push(k); });
    }
    return this.sortIds(out);
  };

  TreeView.prototype.renderInspector = function () {
    while (this.inspectEl.firstChild) this.inspectEl.removeChild(this.inspectEl.firstChild);
    var g = this.graph;
    var id = this.selected;
    if (!id || !g.byId[id]) {
      this.inspectEl.appendChild(el('div', 'npt-i-hint', 'Select a tag.'));
      return;
    }

    var self = this;
    function line(cls, text) { self.inspectEl.appendChild(el('div', cls, text)); }
    // Every tag named here is a place to go. The Parents list is the direct answer
    // to "jump to any of the other parents" - the badge tours them one at a time,
    // this picks one out of a list that also names them.
    function list(label, ids) {
      if (!ids.length) return;
      // "Parents: 3", not "Parents (3)". Every other bracketed number in this dialog
      // is an id, and a heading that broke the rule would read as the tag with id 3.
      line('npt-i-label', label + ': ' + ids.length);
      var body = el('div', 'npt-i-body');
      var capped = ids.slice(0, 24);
      capped.forEach(function (tid, i) {
        var link = el('span', 'npt-i-link');
        link.appendChild(tagDecor(el('span', null, idCut(tagCaption(g, tid), tid)), tid));
        link.appendChild(el('span', null, ' ↖'));
        link.title = 'Show this tag in the tree on the left';
        link.addEventListener('click', function () { self.jumpTo(tid, null); });
        body.appendChild(link);
        if (i < capped.length - 1) body.appendChild(el('span', null, ', '));
      });
      if (ids.length > 24) {
        body.appendChild(el('span', null, ', and ' + (ids.length - 24) + ' more'));
      }
      self.inspectEl.appendChild(body);
    }

    // The title is a link to the tag's own page, and by default it opens in a new tab:
    // this viewer is a modal over whatever page you were on, holding a scan of the whole
    // hierarchy, and a navigation in this tab would throw that away to show one tag.
    // ᝯㄝₓ Core's own setting is what decides otherwise, for every link in this repo.
    // An `<a>` rather than a click handler, so middle-click and ctrl-click do what
    // they do everywhere else.
    var title = el('a', 'npt-i-title');
    title.appendChild(tagDecor(el('span', null, idCut(tagCaption(g, id), id)), id));
    title.appendChild(el('span', null, ' 🔗'));
    title.href = '/tags/' + id;
    title.target = linkTarget();
    title.rel = 'noreferrer';
    title.title = 'Open this tag' + (linkTarget() ? ' in a new tab' : '');
    this.inspectEl.appendChild(title);

    // What the row's tooltip says, whole: the picture (Core's, cached, Stash's placeholder none), every alias, the
    // description, and the custom fields. A picture answering after another tag was selected lands in a detached box.
    var t = g.byId[id], pic = el('div', 'npt-i-pic');
    this.inspectEl.appendChild(pic);
    tagTipImage(id).then(function (src) {
      if (!src) return;
      var img = el('img');
      img.src = src;
      img.alt = '';
      pic.appendChild(img);
    });
    var aliases = (t.aliases || []).filter(function (a) { return !!a; });
    if (aliases.length) {
      line('npt-i-label', 'Aliases: ' + aliases.length);
      line('npt-i-body', aliases.join(', '));
    }
    if (t.description) {
      line('npt-i-label', 'Description');
      line('npt-i-body', t.description);
    }
    var cf = t.custom_fields || {}, cfKeys = Object.keys(cf).sort();
    if (cfKeys.length) {
      line('npt-i-label', 'Custom fields: ' + cfKeys.length);
      line('npt-i-body', cfKeys.map(function (k) {
        return k + ': ' + (cf[k] !== null && typeof cf[k] === 'object' ? JSON.stringify(cf[k]) : String(cf[k]));
      }).join('\n'));
    }

    var anc = [], k, ancMap = g.ancestorsOf(id);
    for (k in ancMap) if (hasOwn(ancMap, k)) anc.push(k);
    anc = this.sortIds(anc);
    var desc = this.descendantsOf(id);

    list('Parents', this.sortIds(g.parentsOf(id)));
    list('All ancestors', anc);
    list('Children', this.sortIds(g.childrenOf(id)));
    list('All descendants', desc);

    line('npt-i-label', 'What the tasks would do');
    var prot = this.filters.protections(id);
    if (desc.length) {
      line('npt-i-body', prot.remove
        ? 'Prune would leave this in place - protected: ' + prot.remove + '.'
        : 'Prune removes this from any entity that also carries one of its ' +
          plural(desc.length, 'descendant') + '.');
    } else {
      line('npt-i-body', 'Prune never removes this: it has no descendants, so nothing on an ' +
        'entity can imply it.');
    }
    if (anc.length) {
      line('npt-i-body', 'Roll-Up adds its ' + plural(anc.length, 'ancestor') + ' to every entity ' +
        'carrying this tag.');
    } else {
      line('npt-i-body', 'Roll-Up adds nothing for this tag: it has no ancestors.');
    }
    if (prot.add) line('npt-i-body', 'Roll-Up would never add this tag itself - protected: ' + prot.add + '.');
    if (g.cyclic[id]) {
      line('npt-i-body', 'This tag is in a hierarchy cycle. Both tasks refuse to touch it: under ' +
        'the plain rule every tag in a cycle implies every other, so all of them would be removed.');
    }
  };

  // ── Counts ────────────────────────────────────────────────────────────────

  // Opt-in, because these are per-tag resolver fields: one query over thousands of
  // tags is the expensive thing in this dialog, and the tree is useful without it.
  // depth: 0 is passed explicitly - the count is for the tag itself, not for it plus
  // everything under it, and relying on the server's default would leave the number
  // ambiguous.
  //
  // The button says what a click *does*, before and after: 'Load Counts' while there
  // are none, 'Rescan Counts' once there are - never a status, on the one control whose
  // caption a user reads to find out whether it is still worth pressing.
  TreeView.prototype.loadCounts = function () {
    var self = this;
    if (!this.ready() || this._countsBusy) return;
    this._countsBusy = true;
    this.countsBtn.textContent = 'Loading…';
    gqlRequest(
      'query NPTTagCounts { findTags(filter: { per_page: -1 }) { tags { id ' +
      'scene_count(depth: 0) scene_marker_count(depth: 0) image_count(depth: 0) gallery_count(depth: 0) ' +
      'performer_count(depth: 0) studio_count(depth: 0) group_count(depth: 0) } } }', null
    ).then(function (data) {
      var tags = ((data.findTags || {}).tags) || [];
      self.counts = {};
      tags.forEach(function (t) {
        var parts = [];
        if (t.scene_count) parts.push(t.scene_count + ' scenes');
        if (t.image_count) parts.push(t.image_count + ' images');
        if (t.gallery_count) parts.push(t.gallery_count + ' galleries');
        if (t.performer_count) parts.push(t.performer_count + ' performers');
        // What Orphan Cleanup counts too, so "unused" means what it does there.
        if (t.scene_marker_count) parts.push(t.scene_marker_count + ' markers');
        if (t.studio_count) parts.push(t.studio_count + ' studios');
        if (t.group_count) parts.push(t.group_count + ' groups');
        self.counts[t.id] = parts.length ? parts.join(' · ') : 'unused';
      });
      self.countsBtn.textContent = REFRESH_COUNTS_LABEL;
      self._countsBusy = false;
      self.render();
    }, function (e) {
      self.countsBtn.textContent = 'Counts failed';
      self._countsBusy = false;
      self.progressEl.textContent = 'Counts could not be loaded: ' + (e && e.message ? e.message : e);
      setTimeout(function () {
        self.countsBtn.textContent = self.counts ? REFRESH_COUNTS_LABEL : COUNTS_LABEL;
      }, 3000);
    });
  };

  // ── Auto normalize on entity updates ──────────────────────────────────────
  //
  // The run tasks answer "normalize my whole library, once". The auto-mode setting
  // answers "and keep it that way": every entity Stash saves is re-normalized in the
  // chosen direction, immediately, with no dialog.
  //
  // That is a deliberate departure from everything else in this plugin, where
  // nothing is written without a plan on screen and an Apply N Changes. Auto-Prune deletes
  // tag assignments silently, one save at a time, and there is no dialog Undo out
  // here, because there is no dialog to hang one on - each save's writes are one run
  // in ᝯㄝₓ Core's Undo History, and that is the only way back. The setting
  // descriptions say so; do not soften them.
  //
  // Which entity-types are covered, and in which direction, is the one auto-mode
  // string - so a type is off, pruned or rolled up on its own. Every type starts Off:
  // a fresh install reacts to nothing until the user has said
  // which types they have thought about, and the task dialog starts from the same
  // answer rather than from a second list that could disagree with it.
  //
  // Four things keep this from eating a library:
  //
  // 1. Prune and Roll-Up are exact inverses, and a type carries exactly one of them:
  //    the tri-state cannot express both at once.
  // 2. Our own writes - auto or task - are told by their name (`mutation NPT_…`) and never re-enter.
  // 3. A lease, so *other* reactive plugins stand down while we write. This is what
  //    keeps the sibling's auto-merge from bouncing our prune straight back.
  // 4. A per-entity cooldown, for when 3 is not honored. A plugin older than the
  //    protocol, or a server-side `hooks:` plugin that never sees this window, can
  //    still write back the tags we removed; without the cooldown, prune and that
  //    plugin ping-pong over one entity for as long as the tab is open. After we
  //    write to an entity we ignore further updates to it for AUTO_COOLDOWN_MS,
  //    which caps the exchange at one round and leaves the other plugin's write
  //    standing - the safe direction, since it means fewer deletions, not more.
  //
  // Known gap: `scenesUpdate`/`imagesUpdate` (the array-input plural mutations) are
  // not watched, only the singular and bulk forms. Stash's own UI does not use them
  // for tag edits; if that changes, they need their own branch reading ids out of
  // an array of inputs rather than one `input.ids`.
  //
  // fetch resolves for HTTP 500 and for GraphQL errors returned with HTTP 200, so
  // "the request came back" is not "the edit was saved": Core's `mutationSucceeded`
  // reads a clone of the response - our handler runs before Apollo's, so the body is
  // still unread - before a reaction runs.

  var AUTO_MODES_NAME = 'Auto-mode per entity-type';

  // Settings are re-read on demand and cached, rather than polled on a timer the way
  // the sibling does: an idle tab should cost nothing, and this way a library nobody
  // is editing issues no queries at all.
  var _autoSettings = null, _autoSettingsAt = 0, _autoSettingsPending = null;

  function invalidateAutoSettings() {
    _autoSettings = null;
    _autoSettingsAt = 0;
  }

  function autoSettings() {
    var now = Date.now();
    if (_autoSettings && now - _autoSettingsAt < AUTO_SETTINGS_TTL_MS) {
      return Promise.resolve(_autoSettings);
    }
    // An in-flight read is reused rather than stacking a second query behind it,
    // which is what the throttle exists to stop.
    if (_autoSettingsPending) return _autoSettingsPending;
    _autoSettingsPending = loadSettings().then(function (loaded) {
      _autoSettings = loaded.settings;
      _autoSettingsAt = Date.now();
      _autoSettingsPending = null;
      return _autoSettings;
    }, function (e) {
      _autoSettingsPending = null;
      throw e;
    });
    return _autoSettingsPending;
  }

  // The hierarchy is the expensive read - every tag in the library - and it changes
  // far less often than entities do, so it is cached for longer and invalidated
  // outright whenever a tag mutation goes past (see the fetch wrapper). Without that
  // invalidation a newly created parent would not be honored for a minute.
  var _autoGraph = null, _autoGraphAt = 0, _autoGraphPending = null, _autoGraphGen = 0;

  // A read already in flight was asked before the mutation, so it is not kept either: it still
  // answers whoever is waiting on it, but the next call asks again.
  function invalidateAutoGraph() {
    _autoGraph = null;
    _autoGraphAt = 0;
    _autoGraphPending = null;
    _autoGraphGen++;
    reprobeSoon();
  }

  // **The page in view is planned again once the drops have gone quiet**, a second after the last (the user, 2026-11-28: read
  // "right after a drop"): its buttons then count against the hierarchy as it is, and the read is over before the next page
  // wants it. Quiet, because a bulk edit of tags tells of every write and each read is the whole hierarchy.
  var REPROBE_QUIET_MS = 1000;
  var _reprobeTimer = null;
  function reprobeSoon() {
    if (_reprobeTimer) clearTimeout(_reprobeTimer);
    _reprobeTimer = setTimeout(function () { _reprobeTimer = null; entityCheck = null; entityButtonsTick(); }, REPROBE_QUIET_MS);
  }

  // A tag written by anything - another plugin, another tab - leaves the hierarchy held here out of date (the UI audit's F16,
  // 2026-11-23): dropped, and read again by whoever next asks.
  if (typeof C.onWritten === 'function') C.onWritten(function (w) { if (w.types.indexOf('Tag') !== -1) invalidateAutoGraph(); });

  function autoGraph(settings) {
    var now = Date.now();
    if (_autoGraph && now - _autoGraphAt < AUTO_GRAPH_TTL_MS) return Promise.resolve(_autoGraph);
    if (_autoGraphPending) return _autoGraphPending;
    var gen = _autoGraphGen;
    _autoGraphPending = gqlRequest(tagQuery(settings), null).then(function (data) {
      var graph = buildGraph(((data.findTags || {}).tags) || []);
      graph.warmAll();
      if (gen === _autoGraphGen) {
        _autoGraph = graph;
        _autoGraphAt = Date.now();
        _autoGraphPending = null;
      }
      return graph;
    }, function (e) {
      if (gen === _autoGraphGen) _autoGraphPending = null;
      throw e;
    });
    return _autoGraphPending;
  }

  // Entity ids we have written to recently, as key -> timestamp. See point 4 above.
  var _autoRecent = {};

  function cooledDown(type, id) {
    var at = _autoRecent[type.key + ':' + id];
    return at != null && Date.now() - at < AUTO_COOLDOWN_MS;
  }

  function markWritten(type, ids) {
    var now = Date.now();
    ids.forEach(function (id) { _autoRecent[type.key + ':' + id] = now; });

    // Swept rather than capped: a bulk edit of a large library can put tens of
    // thousands of ids in here, and every one of them expires on its own schedule.
    var keys = Object.keys(_autoRecent);
    if (keys.length <= AUTO_COOLDOWN_MAX) return;
    keys.forEach(function (k) {
      if (now - _autoRecent[k] >= AUTO_COOLDOWN_MS) delete _autoRecent[k];
    });
  }

  // Auto-mode's console lines carry the same "Name" [id] shape as the dialog's, and
  // out here there is no head to put the legend in - so it is said once, before the
  // first line the user ever sees, rather than on every line or not at all. The flag
  // is module-scoped because autoSink() returns a fresh object per reaction.
  var _autoLegendShown = false;
  function autoLegend() {
    if (_autoLegendShown) return;
    _autoLegendShown = true;
    console.info('[' + PLUGIN_ID + '] auto-mode is writing. In the lines below, the number in ' +
      'brackets after a name is that entity\'s or tag\'s id.');
  }

  // Enough of a Run for applyBatch to write into. The dialog's version renders to
  // the DOM and feeds Undo; this one only has a console, which is the whole
  // difference between the two modes and the reason the setting descriptions warn
  // about it. `undoable` is collected and dropped on the floor deliberately -
  // applyBatch pushes to it, and there is no dialog here to offer it from.
  function autoSink() {
    return {
      undoable: [], appliedTags: { ADD: {}, REMOVE: {} }, applied: 0, failed: 0, errors: 0,
      log: function (kind, message) {
        autoLegend();
        var line = '[' + PLUGIN_ID + '] ' + message;
        if (kind === 'ERROR') console.error(line);
        else console.info(line);
      },
    };
  }

  // Every plural find query takes `ids: [ID!]`, markers included, so one query
  // fetches exactly the entities that were touched and planEntity runs against them
  // unchanged. No paging, no count - the caller already knows which ids it wants.
  function autoEntityQuery(type) {
    return 'query NPTAuto_' + type.find + '($ids: [ID!]) {' +
      '  ' + type.find + '(ids: $ids) {' +
      '    ' + type.node + ' { ' + type.fields + (type.organized ? ' organized' : '') +
      ' tags { id } }' +
      '  }' +
      '}';
  }

  var _autoExcludeWarned = false;

  // Resolves b1ExcludeEntityWithTagName against the graph in hand, exactly as
  // begin() does. Returns false when the name is set but matches no tag: running
  // unfiltered would touch the entities the user asked to protect, so the reaction
  // is abandoned instead. The dialog stops the whole run for this; out here there is
  // nothing to stop, so it warns once and keeps refusing quietly.
  function autoExcludeTagId(graph, settings) {
    var name = (settings.b1ExcludeEntityWithTagName || '').trim();
    if (!name) { _autoExcludeWarned = false; return null; }
    var excl = excludeTagFor(graph, name);
    if (excl.id) { _autoExcludeWarned = false; return excl.id; }
    if (!_autoExcludeWarned) {
      _autoExcludeWarned = true;
      console.warn('[npt] ' + excl.why + ', so the ' +
        '"Exclude Entities Carrying This Tag" filter cannot be applied. Auto-mode is doing ' +
        'nothing until that setting is fixed or cleared.');
    }
    return false;
  }

  function autoNormalize(type, ids, leased) {
    var wanted = [], seen = {};
    // A map, not `indexOf`: a bulk edit of 20,000 froze the page for a quarter second (review 2026-11-02).
    ids.forEach(function (id) {
      var sid = String(id);
      if (sid && !seen[sid] && !cooledDown(type, sid)) { seen[sid] = true; wanted.push(sid); }
    });
    if (!wanted.length) return Promise.resolve();

    return autoSettings().then(function (s) {
      // Re-read here rather than only at the call site: settings can have been
      // refreshed between the mutation going out and this running.
      var mode = modeOf(s, type);
      if (mode === MODE_OFF) return;

      // Someone else is rewriting entities in bulk right now. Their writes look
      // exactly like user edits from in here, and normalizing each one as it lands
      // is how two plugins undo each other. Our own lease does not count: our writes
      // never reach this (their name), so a save under it is a user's.
      if (autoSuppressed() || leased) return;

      return autoGraph(s).then(function (graph) {
        var excludeTagId = autoExcludeTagId(graph, s);
        if (excludeTagId === false) return;

        var ctx = {
          settings: s, graph: graph,
          filters: makeFilters(s, graph),
          excludeTagId: excludeTagId,
        };

        return gqlRequest(autoEntityQuery(type), { ids: wanted }).then(function (data) {
          var list = (data[type.find] || {})[type.node] || [];
          var plan = [];
          list.forEach(function (ent) {
            var delta = planEntity(type, ent, mode, ctx);
            if (!delta) return;
            plan.push({
              type: type, id: ent.id, label: entityLabel(type, ent), name: entityName(type, ent), file: fileNamed(type, ent),
              add: delta.add, remove: delta.remove, reason: delta.reason,
            });
          });
          if (!plan.length) return;

          var sink = autoSink();
          // One run in Undo History per save that set it off.
          sink.journalRun = journalPass(AUTO_MODES_NAME + ' - ' + type.plural + ', ' + MODE_TOKEN[mode]);
          var batches = buildBatches(plan);
          // Marked before the write, not after: the window has to cover the time the
          // mutation is in flight, which is exactly when another plugin reacting to
          // it will come back at us.
          markWritten(type, plan.map(function (e) { return String(e.id); }));

          var lease = C.lease(PLUGIN_ID, AUTO_MODES_NAME + ' - ' + type.token + '=' +
            MODE_TOKEN[mode], AUTO_LEASE_TTL_MS);
          var i = 0;
          function nextBatch() {
            if (i >= batches.length) return Promise.resolve();
            lease.renew();
            return applyBatch(batches[i++], sink, graph).then(nextBatch);
          }
          var recorded = function () { if (sink.journalRun) sink.journalRun.finish(); };
          return Promise.resolve().then(nextBatch).then(function () {
            lease.release();
            recorded();
          }, function (e) {
            lease.release();
            recorded();
            throw e;
          });
        });
      });
    }).catch(function (e) {
      console.error('[npt] auto ' + type.plural.toLowerCase() + ': ' +
        (e && e.message ? e.message : e));
    });
  }

  // Called from the fetch wrapper once the mutation is known to have succeeded.
  // Resolves once the reaction is over - written, stood down, or nothing to do.
  // After every other reaction to the same save - Merge Performer Tags' auto-merge first of all: it
  // reads the scene and writes its tags back whole, so reading before it would prune tags it then
  // puts back, and its write landing after the prune would sit out this plugin's cooldown. Waited
  // for, the prune reads the tags as they end up and prunes what the merge brought in too.
  function autoReact(type, ids, leased) {
    if (!ids || !ids.length) return Promise.resolve();
    return settled(settleKey(type), ids.map(String), 30000, PLUGIN_SHORT_NAME).then(function () {
      return autoNormalize(type, ids, leased);
    });
  }

  // The name Core's settling registry keys an entity-type by, the one a reader waits on:
  // `settled('scene', ids)`.
  function settleKey(type) {
    return type.key === 'galleries' ? 'gallery' : type.key.replace(/s$/, '');
  }

  // Built once per type per slot and cached on the type: the wrapper runs on every
  // GraphQL request the page makes, and compiling fourteen regexes each time is a
  // cost paid on queries that were never going to match.
  function autoRe(type, slot) {
    var key = '_re_' + slot;
    if (!type[key]) type[key] = new RegExp('\\b' + type[slot] + '\\b');
    return type[key];
  }

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // Core's `settingsPage` draws what every ᝯㄝₓ plugin's group shares: found by the
  // setting ids Stash derives from the plugin id and each key
  // (`plugin-NormalizeParentTags-a1AutoModes`, SettingsPluginsPanel.tsx), or by its
  // heading on a Stash that sets none - never the Settings → Tasks group headed the
  // same, which holds the task buttons; the description split into paragraphs behind
  // Show more; every "summary\n\ndetail" setting cut to its summary with the rest in a
  // hover box; the red banner when this script is not the installed one; and the
  // README link. Everything below it on this page is this plugin's own: the auto-mode
  // row taken over by its dialog, and the Exclusion Filters row.
  //
  // The README link is the manifest's `url:` with the file name on it, under the
  // description where the eye already is. Stash renders that URL only as an unlabeled
  // chain icon in the header, and a description cannot carry a link: Stash passes it to
  // React as a child, so any <a> in it is escaped and shown as text.
  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-NormalizeParentTags/README.md';
  var page = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'npt', keys: Object.keys(DEFAULTS), tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-NormalizeParentTags/README.md', injectStyle: injectStyle,
  });

  // ── The setting row, taken over by the dialog that edits it ───────────────
  //
  // What Stash renders for a STRING plugin setting, read off `Inputs.tsx` on
  // `develop` (2026-08-18) and confirmed against a live 0.31 page:
  //
  //   <div class="setting" id="plugin-<id>-<key>">     <- ChangeButtonSetting
  //     <div><h3>name</h3><div class="value"><span>RAW</span></div>
  //          <div class="sub-heading">description</div></div>
  //     <div><button>Edit</button></div>               <- opens Stash's own modal
  //   </div>
  //
  // **The id is on the row, not on an input.** A STRING or NUMBER setting goes
  // through `ModalSetting` -> `ChangeButtonSetting`, which puts the id on the row
  // div; only a BOOLEAN puts it on a control (the `Form.Switch`). Reading `.value` off
  // it as though it were a text box, or `display:none` on it, would hide the whole row,
  // heading and description with it.
  //
  // So this replaces the row's two Stash-rendered halves and leaves the rest of it
  // alone: the raw string in `.value` becomes the same line in words, and the Edit
  // button that opens Stash's raw-text modal becomes the button that opens ours.
  //
  //  - **Hidden from JS, and only once ours is in place.** A stylesheet rule would
  //    be shorter and would hide Stash's editor on a page where our own never built,
  //    leaving the setting with no editor at all. Both are re-applied per tick,
  //    because React hands back its own elements on a re-render - the same reason
  //    `paintTaskButtons` repaints every tick.
  //  - **The value comes from the settings cache, not from `.value`.** Our dialog
  //    saves with `configurePlugin` straight from `fetch`, which Stash's React state
  //    never hears about, so its own span would still be showing the old string. The
  //    cache is invalidated by our fetch hook the moment that mutation lands, and the
  //    same hook calls this tick.
  //  - **The button is orange like its twin in Settings - Tasks** (`settingButton`).
  //
  // Stash's modal is still reachable if ours never builds, and a config file can hold
  // anything, so the value is normalized - from the settings rather than from the
  // field, and only once per distinct string, so a save that fails cannot become a
  // loop.
  var FIELD_LINE_ID = 'npt-modes-line';
  var FIELD_BTN_ID  = 'npt-modes-button';
  var _normalizedFrom = null;

  function modeFieldTick() {
    var row = settingRow(PLUGIN_ID, 'a1AutoModes');
    if (!row) return;

    var line = document.getElementById(FIELD_LINE_ID);
    if (!line) {
      line = el('div', 'npt-modestring');
      line.id = FIELD_LINE_ID;
    }
    // Beside Stash's own value rather than inside it: React owns that subtree and
    // reconciles it on every re-render, and a node of ours in the middle of one is
    // the kind of thing that survives until it does not. After the description, where
    // every row says what its settings are (Core's `afterDescription`).
    var slot = byClass(row, 'value');
    C.afterDescription(row, line);
    hide(slot);

    var btn = document.getElementById(FIELD_BTN_ID);
    if (!btn) {
      btn = C.settingButton(TASK_MODES, null, PLUGIN_ID);
      btn.id = FIELD_BTN_ID;
      btn._nptOwn = true;
      btn.addEventListener('click', function (e) {
        if (e.preventDefault) e.preventDefault();
        startRun(TASK_MODES);
      });
    }
    // The first button in the row that is not ours. Stash's row has exactly one; ours
    // carries `_nptOwn`, so a second tick finds theirs rather than ours.
    var edit = [].filter.call(row.querySelectorAll('button'), function (b) { return !b._nptOwn; })[0] || null;
    var btnHost = edit ? edit.parentNode : row;
    if (btn.parentNode !== btnHost) btnHost.appendChild(btn);
    hide(edit);
    C.levelRow(row, true, btn);           // the auto-modes write on their own

    if (!_autoSettings) {
      // Drawn when the answer lands rather than on the next tick: the re-entry is
      // bounded by the cache it just filled, and a second of an empty line where the
      // value used to be is exactly the flicker this replacement must not have.
      if (!_autoSettingsPending) {
        autoSettings().then(function () { modeFieldTick(); }, function () {});
      }
      return;
    }

    var modes = _autoSettings.modes, canon = formatAutoModes(modes);
    // Redrawn only when the value moves: this runs every second, and rebuilding
    // seven spans under the user's pointer for an unchanged value is churn.
    if (line._nptText !== canon) {
      line._nptText = canon;
      renderModeString(line, modes);
    }
    var raw = String(_autoSettings.a1AutoModes || '');
    if (_savingModes || !raw.trim()) return;
    if (raw === canon || raw === _normalizedFrom || hasUnknownPair(raw)) return;
    _normalizedFrom = raw;
    saveAutoModes(canon).then(null, function () {});
  }

  // Re-applied every tick rather than once: React re-renders these panels and hands
  // back its own elements. The task buttons are on a different tab from the settings,
  // so they are painted whether or not our group is showing. A task whose dialog
  // writes is orange; Show Tag Hierarchy only reads, so it is Stash's blue (the user, 2026-12-10: "blue: only reads; orange: writes").
  function settingsTick() {
    var group = page.group();
    page.decorate(group);
    paintTaskButtons(PLUGIN_NAME, TASKS, function (name) { return name === TASK_TREE ? 'btn-primary' : PLUGIN_BTN_VARIANT; });
    modeFieldTick();
    exclusionDialog.tick(group);
    loopBannerTick(group);
    // A button's caption in its setting's name drawn as the button (Core's `btnWords`; the user, 2026-11-17: "a button like frame/text
    // ... Same thing should be done in all similar settings across all our plugins").
    if (group) {
      var rowOf = function (k) { var r = settingRow(PLUGIN_ID, k); return r && r.querySelector ? r.querySelector('h3') : null; };
      C.btnWords(rowOf('d1ShowSceneButtons'), ['Prune', 'Roll-Up']);
      C.btnWords(rowOf('d2ShowTagHierarchyButton'), 'Show in Tag Hierarchy');
    }
  }

  // ── The exclusion filters, one row and a dialog ───────────────────────────
  //
  // Ten settings about what Prune and Roll-Up leave alone are one row of the group, opened
  // into a dialog of Core's (`settingsDialog`): stored each under its own key, so config.yml
  // edits them; each keeps its whole description on hover. The two boxes naming a custom
  // field get its ⓕ beside them.
  var EXCL_FIELDS = [
    { key: 'b1ExcludeEntityWithTagName', label: 'Exclude Entities Carrying This Tag', warn: 'semi',
      text: true, wide: true, tag: true, mark: function (v) { return C.tagMark(v); },
      tip: '# Exclude Entities Carrying This Tag\n' +
        'Enter one tag name. Any entity carrying that tag is **left untouched** by both tasks.\n\n' +
        'Matched by exact name first, then by the name in any case or an alias, as the link beside it finds it - the run names ' +
        'the tag it used.\n' +
        '- The tag must be carried **directly** - a parent of it does not count.\n' +
        '- For markers, carrying it as the primary tag also excludes the marker.' },
    { key: 'b2ExcludeOrganized', label: 'Exclude Entities Marked as Organized', warn: 'semi',
      tip: '# Exclude Entities Marked as Organized\n' +
        'Skip any entity whose Organized flag is set.\n\n' +
        'In Stash 0.31 only scenes, images, galleries and studios have that flag; performers, groups and markers have none, so ' +
        'this setting **cannot skip** them.\n' +
        '---\n' +
        'If a later Stash adds the flag to more types, they are covered without a plugin update.' },
    { key: 'c1ExcludeTagWithIgnoreAutoTag', label: 'Never Add or Remove Tags Set to Ignore Auto Tag', warn: 'semi',
      tip: '# Never Add or Remove Tags Set to Ignore Auto Tag ((off by default))\n' +
        'Tags with "Ignore Auto Tag" enabled are neither added by **Roll-Up** nor removed by **Prune**.\n\nThey ' +
        'still count as present, so they can still imply the removal of their own parents.' },
    { key: 'c2ExcludeAddTagNameContains', label: 'Never Add Tags Whose Name Contains', warn: 'semi',
      text: true, wide: true,
      tip: '# Never Add Tags Whose Name Contains\n' +
        'Enter one or more substrings separated by spaces. **Roll-Up** will not add a tag whose name contains any of them.\n\n' +
        'Matched anywhere in the name, case-sensitive, and any Unicode character can be used - handy for namespace-markers.\n' +
        '---\n' +
        'A substring cannot itself contain a space unless you set a separator below. Skipping a tag does not stop its own ' +
        'parents from being added.' },
    { key: 'c3ExcludeRemoveTagNameContains', label: 'Never Remove Tags Whose Name Contains', warn: 'semi',
      text: true, wide: true,
      tip: '# Never Remove Tags Whose Name Contains\n' +
        'Enter one or more substrings separated by spaces. **Prune** will not remove a tag whose name contains any of them, ' +
        'even when a descendant tag makes it redundant.\n\n' +
        'Matched anywhere in the name, case-sensitive, and any Unicode character can be used - handy for namespace-markers.\n' +
        '---\n' +
        'A substring cannot itself contain a space unless you set a separator below.' },
    { key: 'c8FollowImportantMark', label: 'Follow the Important Tag Mark', warn: 'semi',
      tip: '# Follow the Important Tag Mark\n' +
        'On: **Never Remove Tags Whose Name Contains** also protects the Important Tag Mark, put in front of the words in its ' +
        'box, wherever the plugin that sets the mark is installed - so a new mark is followed without editing the box.\n\n' +
        'Off: only the words in the box, as with no Important Tag Mark on the page.\n' +
        '---\n' +
        'Until you set it, it starts On where the box holds exactly the Important Tag Mark, and Off where the two differ.' },
    { key: 'c7UnpruneWhilePruning', label: 'Unprune While Pruning', warn: 'semi',
      tip: '# Unprune While Pruning\n' +
        'On: a type set to **Prune** - in **Normalize Parent Tags...** or on save - also puts back every tag **Never Remove ' +
        'Tags Whose Name Contains** protects that another tag on the entity implies and the entity lacks, as **Unprune ' +
        'Tags...** does. A Never Add filter still keeps a tag off.\n\n' +
        'Off: **Prune** only removes; **Unprune Tags...** puts them back when run.\n' +
        '---\n' +
        'The **Prune** button on an entity only removes either way.' },
    { key: 'c4TagNameSeparator', label: 'Separator for the Two "Name Contains"', warn: 'semi',
      text: true,
      tip: '# Separator for the Two "Name Contains"\n' +
        'Leave this empty to separate those substrings on spaces.\n\n' +
        'Enter any character - a comma, a pipe, or any Unicode character you do not use in tag names - to separate on that ' +
        'instead, which is how a substring can then contain a space.\n' +
        '---\n' +
        'It is matched literally, so punctuation needs no escaping, and surrounding whitespace is trimmed from each substring.' },
    { key: 'c5ExcludeAddTagWithCustomFieldName', label: 'Never Add Tags Marked via This Custom Field', warn: 'semi',
      text: true, wide: true, cf: true, mark: function (v) { return v ? cfTipMark(v) : null; },
      tip: '# Never Add Tags Marked via This Custom Field\n' +
        'Enter a custom field name. **Roll-Up** will not add a tag that has this custom field.\n\n' +
        'Only the presence of the field matters - its value is ignored, so any value at all excludes the tag. Remove the field ' +
        'from a tag to have it added again.\n' +
        '---\n' +
        'Skipping a tag does not stop its own parents from being added.' },
    { key: 'c6ExcludeRemoveTagWithCustomFieldName', label: 'Never Remove Tags Marked via This Custom Field', warn: 'semi',
      text: true, wide: true, cf: true, mark: function (v) { return v ? cfTipMark(v) : null; },
      tip: '# Never Remove Tags Marked via This Custom Field\n' +
        'Enter a custom field name. **Prune** will not remove a tag that has this custom field, even when a ' +
        'descendant tag makes it redundant.\n\nOnly the presence of the field matters - its value is ' +
        'ignored, so any value at all protects the tag.' },
  ];

  // What the filters say now, in one line: each one that does something, or that none does.
  function exclusionSummary(s) {
    var q = function (k) { return String(s[k] || '').trim(); };
    var words = function (k) {
      return splitTerms(q(k), q('c4TagNameSeparator')).map(function (t) { return '"' + t + '"'; }).join(' or ');
    };
    // A field with its ⓕ after it, as the dialog draws it.
    var cf = function (k) { return { cf: q(k) }; };
    var on = [];
    if (q('b1ExcludeEntityWithTagName')) {
      var exTag = q('b1ExcludeEntityWithTagName');
      on.push(['entities tagged ', { text: '"' + exTag + '"', tag: true, mark: function () { return C.tagMark(exTag); } }]);
    }
    if (s.b2ExcludeOrganized) on.push(['Organized entities']);
    if (s.c1ExcludeTagWithIgnoreAutoTag) on.push(['tags set to Ignore Auto Tag']);
    if (q('c2ExcludeAddTagNameContains')) on.push(['Roll-Up adds no tag whose name contains ' + words('c2ExcludeAddTagNameContains')]);
    var kept = removeTermsOf(s);
    if (kept.length) on.push(['Prune removes no tag whose name contains ' + kept.map(function (t) { return '"' + t + '"'; }).join(' or ')]);
    if (q('c5ExcludeAddTagWithCustomFieldName')) on.push(['Roll-Up adds no tag carrying the custom field ', cf('c5ExcludeAddTagWithCustomFieldName')]);
    if (q('c6ExcludeRemoveTagWithCustomFieldName')) on.push(['Prune removes no tag carrying the custom field ', cf('c6ExcludeRemoveTagWithCustomFieldName')]);
    if (!on.length) return 'Nothing is excluded.';
    // Each exclusion in force in the semi level, as the dialog names them.
    var parts = ['Leaving alone: '];
    on.forEach(function (c, i) { parts = parts.concat(i ? ['; '] : [], C.atLevel(c, 'semi')); });
    return parts.concat('.');
  }

  var exclusionDialog = settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'npt', key: 'exclusions', title: 'Exclusion Filters',
    line: 'Which entities and which tags Prune and Roll-Up leave alone: a tag or Organized on the entity, ' +
      'Ignore Auto Tag, and words in a tag\'s name or a custom field on it, for adding and removing apart. ' +
      'Ten settings, in a dialog.',
    fields: EXCL_FIELDS,
    summary: exclusionSummary,
    settings: function () { return _autoSettings || DEFAULTS; },
    load: function () { return loadSettings(true).then(function (r) { return r.settings; }); },
    saved: function () { invalidateAutoSettings(); return autoSettings(); },
  });

  // The `[npt gate]` console channel Dev Mods' Log Button Visibility switch opens, from Core.
  var gate = C.gate('npt'), gateLog = gate.log, gateLogOnce = gate.once;

  // ── Manual buttons on an entity page ──────────────────────────────────────
  //
  // **Prune Tags and Roll-Up Tags, on the entity's own edit form, disabled with a
  // reason when they would do nothing.** They answer "what would this entity change?"
  // without a run over everything. Every type with a page of its own gets them - a
  // marker has none. Disabled rather than removed: a button that goes away once its work
  // is done closes the row up, and the next click lands on whatever slid under the
  // pointer - Delete, at worst. A disabled button holds the row still.
  //
  // **A click stages into the tag box in front of you and writes nothing.** Stash's own
  // Save is what commits it, exactly as if the tags had been picked from the dropdown by
  // hand - which is why the captions carry no "...": the dots are this repo's mark for a
  // click that opens a dialog first, and a staging button *is* its own plan. Close the
  // form without saving and nothing happened.
  //
  // Where staging is not available - a Stash too old to expose `PluginApi` component
  // patching - the click falls back to the scoped review dialog and the caption grows the
  // dots, resolved per tick rather than at build time. The user opted into the button,
  // not into a particular mechanism.
  // The types with a page: the ones `ROUTES` names, in `TYPES` order.
  var PAGE_TYPES = TYPES.filter(function (t) { return !!ROUTES[t.key]; });

  var PRUNE_BTN_CLASS = 'npt-prune-btn';
  var ROLLUP_BTN_CLASS = 'npt-rollup-btn';
  var ENTITY_BTNS = [
    { mode: MODE_PRUNE, cls: PRUNE_BTN_CLASS, base: 'Prune Tags', busy: 'Removing Tags\u2026',
      none: function (noun) {
        return '# Nothing to prune\nNo tag in the box is implied by a more specific tag ' +
          'on this ' + noun + '.';
      },
      title: function (noun) {
        return '# Take out the tags on this ' + noun + ' that a more specific tag on it ' +
          'already implies\nThey are removed from the tag box in front of you; nothing is ' +
          'written until you press Stash\'s own **Save**.';
      } },
    { mode: MODE_ROLLUP, cls: ROLLUP_BTN_CLASS, base: 'Roll-Up Tags', busy: 'Adding Tags\u2026',
      none: function (noun) {
        return '# Nothing to roll up\nEvery parent this ' + noun + '\'s tags imply is ' +
          'already in the box.';
      },
      title: function (noun) {
        return '# Put in the parent tags this ' + noun + '\'s own tags imply and it does not ' +
          'carry\nThey are added to the tag box in front of you; nothing is written until ' +
          'you press Stash\'s own **Save**.';
      } },
  ];

  // `{ type, id, key }` for the entity page showing, else null. `key` is what a capture,
  // a probe and a staged form are matched on: the type as well as the id, because
  // `/performers/7` and `/scenes/7` are two pages.
  function pageEntity() {
    for (var i = 0; i < PAGE_TYPES.length; i++) {
      var t = PAGE_TYPES[i];
      var m = window.location.pathname.match(new RegExp('^' + ROUTES[t.key] + '(\\d+)(?:[/?#]|$)'));
      if (m) return { type: t, id: m[1], key: t.key + ':' + m[1] };
    }
    return null;
  }

  function pageKey() { var p = pageEntity(); return p ? p.key : null; }

  // ── The entity's own tag control ──────────────────────────────────────────
  //
  // Stash's `TagSelect`, reached through `PluginApi`'s component patching. A
  // before-patch returns the argument list for the real render, so returning props
  // untouched makes this a pure observer.
  var _tagCaptures = [];
  var TAG_CAPTURE_LIMIT = 10;
  var _tagPatchInstalled = false;
  var _warnedNoStaging = false;

  function installTagSelectPatch() {
    var api = window.PluginApi;
    if (!api || !api.patch || typeof api.patch.before !== 'function') return false;
    try {
      api.patch.before('TagSelect', function (props) {
        if (props && props.isMulti && typeof props.onSelect === 'function') {
          // `values` is tracked on the entry rather than read back off props, so it can
          // be corrected the moment we stage into the control instead of waiting for
          // React to re-render and capture it again.
          _tagCaptures.push({ props: props, page: pageKey(), values: props.values || [] });
          if (_tagCaptures.length > TAG_CAPTURE_LIMIT) _tagCaptures.shift();
        }
        return [props];
      });
      _tagPatchInstalled = true;
      return true;
    } catch (e) {
      console.warn('[npt] could not patch TagSelect:', e);
      return false;
    }
  }

  // COMPAT: a Stash whose `PluginApi` cannot patch `TagSelect`, where the buttons open the
  // scoped review dialog instead (since NormalizeParentTags 5.2.0); remove when every Stash
  // this plugin supports is confirmed to patch it.
  function stagingAvailable() { return _tagPatchInstalled; }

  function warnNoStagingOnce() {
    if (_warnedNoStaging) return;
    _warnedNoStaging = true;
    console.warn('[npt] this Stash does not expose PluginApi component patching, so the ' +
      'Prune and Roll-Up buttons cannot put tags into the edit form. They open the review ' +
      'dialog instead, which writes when you press Apply N Changes.');
  }

  // What the box is expected to hold: our own last staged list if we have written to it,
  // otherwise whatever the entity carries on the server. The picking rule is ᝯㄝₓ Core's -
  // newest first, skipping a capture that shares nothing with this, because neither
  // recency nor an exact match is enough on its own. See `pickControl`.
  var _stagedForm = { key: null, ids: null };

  function entityTagControl(expectedIds) {
    var key = pageKey();
    return pickControl(_tagCaptures, function (c) { return c.page === key; }, expectedIds);
  }

  // ── What the buttons are looking at ───────────────────────────────────────
  //
  // `{ key, type, id, label, status, ent, ctx }`. The entity and the hierarchy are read
  // once - the ctx is the same one the auto reaction builds - and the *plan* is
  // re-derived on every tick from whatever the tag box holds right now. That is the
  // `apiPrepare` shape and it is what makes these buttons live: stage a roll-up and the
  // Roll-Up button goes, take a tag out of the box by hand and it comes back.
  var entityCheck = null;

  function checkEntity(check) {
    var type = check.type;
    autoSettings().then(function (s) {
      return autoGraph(s).then(function (graph) {
        var excludeTagId = autoExcludeTagId(graph, s);
        if (excludeTagId === false) throw new Error('the exclusion tag could not be resolved');
        var ctx = { settings: s, graph: graph, filters: makeFilters(s, graph),
          excludeTagId: excludeTagId };
        return gqlRequest(autoEntityQuery(type), { ids: [String(check.id)] })
          .then(function (data) {
            var ent = ((data[type.find] || {})[type.node] || [])[0];
            if (entityCheck !== check) return;
            check.status = 'done';
            check.ent = ent || null;
            check.ctx = ctx;
            gateLog('probed ' + check.label + (ent ? '' : ' - it could not be read'));
            entityButtonsTick();
          });
      });
    }).catch(function (e) {
      if (entityCheck !== check) return;
      check.status = 'done';
      check.ent = null;
      check.why = 'the probe failed: ' + (e && e.message ? e.message : e);
      gateLog('probe failed for ' + check.label + ': ' + check.why);
    });
  }

  // The tag ids the box holds, falling back to the server's where there is no control to
  // read - which is what a Stash without component patching looks like.
  function formTagIds(check) {
    var server = ((check.ent || {}).tags || []).map(function (t) { return String(t.id); });
    if (!stagingAvailable()) return server;
    var expected = _stagedForm.key === check.key ? _stagedForm.ids : server;
    var control = entityTagControl(expected);
    if (!control) return server;
    return (control.values || []).map(function (t) { return String(t.id); });
  }

  // One planner, over an entity whose tags are whatever the form says. `planEntity` is
  // what the library walk and the auto reaction both call, so a button cannot come to
  // disagree with the run behind it.
  function entityPlan(check, mode) {
    if (!check.ent || !check.ctx) return null;
    var ids = formTagIds(check);
    return planEntity(check.type, {
      id: check.ent.id, organized: check.ent.organized,
      tags: ids.map(function (id) { return { id: id }; }),
    }, mode, check.ctx);
  }

  function removeEntityButtons() {
    ENTITY_BTNS.forEach(function (spec) {
      var b = document.querySelector('.' + spec.cls);
      if (b && b.parentNode) b.parentNode.removeChild(b);
    });
  }

  // Display fields for the chips Stash draws in the box. The hierarchy query does not
  // carry them - it reads every tag in the library and does not need them - so they are
  // fetched for the handful being added, on the click, where a round trip is free.
  function tagChips(ids) {
    if (!ids.length) return Promise.resolve([]);
    // By `ids`: a tag filter has no `id` criterion, so asking through one was refused and
    // every chip went out without its picture.
    return C.readByIds(ids, function (some) {
      return gqlRequest('query NPTChips($ids: [ID!]) { findTags(ids: $ids, filter: { per_page: -1 }) { tags { id name aliases image_path } } }', { ids: some });
    })
      .then(function (data) { return (((data || {}).findTags || {}).tags) || []; },
        function () { return []; })
      // **Every id gets a chip, whatever the query answered.** A chip without its picture
      // still selects the right tag; a tag silently dropped because its decoration could
      // not be read is a staged list quietly missing something the button promised. So
      // the query *enriches* a list built from the hierarchy rather than being it.
      .then(function (found) {
        var byId = {};
        found.forEach(function (t) { byId[String(t.id)] = t; });
        return ids.map(function (id) {
          if (byId[id]) return byId[id];
          var t = (entityCheck && entityCheck.ctx) ? entityCheck.ctx.graph.byId[id] : null;
          return { id: id, name: (t && t.name) || id, aliases: [], image_path: null };
        });
      });
  }

  // Resolves to a status string: 'staged' with a count, 'nochange', or 'nocontrol'. `beforeBox`: called once the chips to add
  // are read, the box touched when the promise it returns settles.
  function stageEntity(check, mode, beforeBox) {
    var delta = entityPlan(check, mode);
    if (!delta) return Promise.resolve({ status: 'nochange' });
    var current = formTagIds(check);
    var expected = _stagedForm.key === check.key ? _stagedForm.ids : current;
    var control = entityTagControl(expected);
    if (!control) return Promise.resolve({ status: 'nocontrol' });

    if (mode === MODE_PRUNE) {
      var drop = {};
      delta.remove.forEach(function (id) { drop[String(id)] = true; });
      var kept = (control.values || []).filter(function (t) { return !drop[String(t.id)]; });
      var removed = (control.values || []).length - kept.length;
      if (!removed) return Promise.resolve({ status: 'nochange' });
      control.props.onSelect(kept);
      // Recorded immediately: React will re-render and capture the control again, but
      // this keeps the next tick correct even if it does not.
      control.values = kept;
      _stagedForm = { key: check.key, ids: kept.map(function (t) { return String(t.id); }) };
      return Promise.resolve({ status: 'staged', count: removed });
    }

    var have = {};
    (control.values || []).forEach(function (t) { have[String(t.id)] = true; });
    var wanted = delta.add.map(String).filter(function (id) { return !have[id]; });
    if (!wanted.length) return Promise.resolve({ status: 'nochange' });
    return tagChips(wanted).then(function (chips) {
      return Promise.resolve(beforeBox ? beforeBox() : null).then(function () { return chips; });
    }).then(function (chips) {
      var next = (control.values || []).concat(chips);
      control.props.onSelect(next);
      control.values = next;
      _stagedForm = { key: check.key, ids: next.map(function (t) { return String(t.id); }) };
      return { status: 'staged', count: chips.length };
    });
  }

  // The caption is resolved per tick, not at build time: whether the click opens a dialog
  // depends on whether this Stash can be patched, and a button promising a dialog it no
  // longer opens is worse than no promise at all. `_nptLabel` holds the intended caption,
  // because a click overwrites `textContent` while a flash is in flight.
  var FLASH_MS = 1400, BUSY_PAINT_MS = 30;   // two frames: the working caption is on screen before the box is touched
  var _flashToken = 0;

  // **The button is its own feedback.** A successful Prune leaves nothing to prune, so
  // the very next tick would disable the button and restore its caption - and with it
  // the only thing telling the user the click worked. The flash holds the caption for
  // its own duration; after that the tick has it.
  //
  // **The button keeps its size through the flash.** A caption that grows the button
  // moves every button after it in the row, for the flash's duration, under a pointer
  // that has just clicked there. So Core's `holdWidth` pins the width before the text
  // changes, and the flash captions are kept short enough to fit inside it: a sign and
  // a count, three digits at most in practice, never a word and a number.
  function flash(btn, text) {
    var token = ++_flashToken;
    holdWidth(btn);
    btn.textContent = text;
    btn._nptFlashUntil = Date.now() + FLASH_MS;
    setTimeout(function () {
      btn._nptFlashUntil = 0;
      if (token === _flashToken && btn._nptLabel) btn.textContent = btn._nptLabel;
      entityButtonsTick();
    }, FLASH_MS);
  }

  function buildEntityButton(spec) {
    var btn = el('button', 'btn ' + PLUGIN_BTN_VARIANT + ' ' + spec.cls, spec.base);
    btn.type = 'button';
    btn._coopOwner = PLUGIN_ID;   // read by Core's `insertOrdered`, its cross-plugin priority scan
    btn.addEventListener('click', function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      var check = entityCheck;
      if (!check || check.key !== pageKey() || check.status !== 'done') return;
      if (!stagingAvailable()) {
        if (C.formUnsaved()) return;
        warnNoStagingOnce();
        if (_active) { _active.focus(); return; }
        startRun(TASK_RUN, { type: check.type, id: check.id, label: check.label, mode: spec.mode });
        return;
      }
      btn.disabled = true;
      btn._nptBusy = true;
      // **A word while it works** (the user, 2026-11-28: it "still does not show any word during the cache pause"): off under
      // its own caption, the button said nothing between the press and its count. The box takes its chips in one stroke of
      // Stash's own that can hold the page a second or two on a long list, so the word is given a moment to be drawn first.
      // **A word for each step** (the user, 2026-11-28: "2. Go ahead"): Roll-Up first reads the tags it will add from the
      // server - the reading caption - then puts them in the box; the caption says which of the two the wait is.
      var drawn = function () { btn.textContent = spec.busy; return new Promise(function (ok) { setTimeout(ok, BUSY_PAINT_MS); }); };
      btn.textContent = spec.mode === MODE_ROLLUP ? READING_CAPTION : spec.busy;
      setTimeout(function () {
        stageEntity(check, spec.mode, drawn).then(function (r) {
          btn._nptBusy = false;
          if (r.status === 'staged') {
            flash(btn, (spec.mode === MODE_PRUNE ? '\u2212' : '+') + r.count);
            gateLog(stripEllipsis(spec.base) + ' staged ' + r.count + ' on ' + check.label);
          } else if (r.status === 'nocontrol') {
            flash(btn, 'No box');
          } else {
            flash(btn, 'No change');
          }
          entityButtonsTick();
        }, function (e) {
          btn._nptBusy = false;
          flash(btn, 'Failed');
          console.error('[npt]', e);
        });
      }, BUSY_PAINT_MS);
    });
    return btn;
  }

  // **The form's tag box may still be empty when its row is there**: Stash draws the form, then its chips - a moment later, a
  // second or two for a scene with a hundred tags. A plan made from that empty box says "nothing to do" under the button's own
  // caption (the user, 2026-11-28: it "does not show anything during the pause"). So until the box has once held a tag the
  // server names for this entity, the buttons keep reading - no longer than BOX_WAIT_MS, for a box that never fills. With no
  // box captured at all the plan is the server's, as it was.
  var BOX_WAIT_MS = 8000;
  function boxFilling(check) {
    if (check.boxSeen || !stagingAvailable()) return false;
    var server = ((check.ent || {}).tags || []).map(function (t) { return String(t.id); });
    var control = server.length ? entityTagControl(server) : null;
    if (!control || _stagedForm.key === check.key) { check.boxSeen = !server.length || _stagedForm.key === check.key; return false; }
    if (!check.boxAt) check.boxAt = Date.now();
    var have = {};
    (control.values || []).forEach(function (t) { have[String(t.id)] = true; });
    if (server.some(function (id) { return have[id]; }) || Date.now() - check.boxAt >= BOX_WAIT_MS) { check.boxSeen = true; return false; }
    return true;
  }

  // A button's slot in the row, found or built - wide enough for its caption, the reading one and its working one, so the row
  // holds still when one gives way to another under a pointer.
  var READING_CAPTION = 'Reading Tags\u2026';
  function entityButton(container, spec, dots) {
    var btn = document.querySelector('.' + spec.cls);
    if (btn) return btn;
    btn = buildEntityButton(spec);
    insertBeforeImportantAction(container, btn);
    applyButtonSpacing(container, btn);
    if (!btn.style.minWidth && btn.offsetWidth > 0) {
      var wide = btn.offsetWidth;
      [READING_CAPTION, spec.busy].forEach(function (cap) { btn.textContent = cap; wide = Math.max(wide, btn.offsetWidth); });
      btn.style.minWidth = wide + 'px';
      btn.textContent = spec.base + dots;
    }
    return btn;
  }

  function entityButtonsTick() {
    // **The page first, the setting second.** This tick runs every second on every page
    // in Stash, and asking the server about a setting no page here can use is a query per
    // tab for nothing - the same reasoning ᝯㄝₓ Core's own tick follows. A page that is
    // not an entity's cannot want these buttons, whatever the setting says.
    var page = pageEntity();
    if (!page) { removeEntityButtons(); return; }
    var s = _autoSettings;
    if (!s) { autoSettings().then(function () { entityButtonsTick(); }, function () {}); return; }
    if (!s.d1ShowSceneButtons) {
      gateLogOnce('sc:setting', 'entity buttons: the setting is off');
      removeEntityButtons();
      return;
    }
    gateLogOnce('sc:setting', 'entity buttons: the setting is on');
    // **The read starts with the page, not with the Edit row** (the user, 2026-11-28): the entity and the hierarchy are asked
    // for as the page opens, so the buttons have their answer by the time the Edit tab does. Not in a tab out of sight.
    if (!entityCheck || entityCheck.key !== page.key) {
      if (document.hidden) { removeEntityButtons(); return; }
      entityCheck = { key: page.key, type: page.type, id: page.id,
        label: page.type.label + ' [' + page.id + ']', status: 'pending', ent: null, ctx: null, why: '' };
      checkEntity(entityCheck);
    }
    // The edit form's button row - which is also where the tag box these buttons write
    // into lives. `.edit-buttons` on a Scene, the `.details-edit` without a Delete
    // elsewhere; absent until the Edit tab or form is open.
    var container = findEditContainer();
    if (!container) {
      gateLogOnce('sc:container', 'entity buttons: no edit row yet - the Edit tab or ' +
        'form is not open');
      removeEntityButtons();
      return;
    }
    gateLogOnce('sc:container', 'entity buttons: row found on ' + page.type.label + ' [' + page.id + ']');

    var label = entityCheck.label, noun = page.type.label.toLowerCase();
    var dots = stagingAvailable() ? '' : '...';
    // While the entity and the hierarchy are read both buttons stand in the row, off, saying so: a row that fills a second
    // late reads as buttons that are not there.
    var reading = entityCheck.status !== 'done' || boxFilling(entityCheck);
    ENTITY_BTNS.forEach(function (spec) {
      var btn = entityButton(container, spec, dots);
      btn._nptLabel = spec.base + dots;
      if (reading) {
        btn.disabled = true;
        btn.title = 'Reading this ' + noun + '\'s tags and the tag hierarchy\u2026';
        if (!btn._nptBusy && !(btn._nptFlashUntil > Date.now()) && btn.textContent !== READING_CAPTION) btn.textContent = READING_CAPTION;
        return;
      }
      var delta = entityPlan(entityCheck, spec.mode);
      var n = delta ? (spec.mode === MODE_PRUNE ? delta.remove.length : delta.add.length) : 0;
      gateLogOnce('sc:' + spec.mode, spec.base + ', ' + label + ': ' +
        (n ? 'ENABLED - ' + plural(n, 'tag') : 'disabled' +
          (entityCheck.why ? ' - ' + entityCheck.why : ' - nothing to do')));
      // The count is on the title rather than the caption: a caption is a cross-plugin
      // contract - the siblings' dedup matches on button text - and a number in it would
      // change on every edit of the box.
      // With no box to stage into, the click's dialog writes this entity: gray while the Edit form holds unsaved edits (Core's
      // `formUnsaved`) - a Save after it would put them back (the user, 2026-11-11: "same thing should happen to buttons which save
      // immediately").
      var unsaved = !!n && !!dots && !!C.formUnsaved();
      var title = unsaved ? C.UNSAVED_TIP : !n ? (entityCheck.why || spec.none(noun))
        : spec.title(noun) + '\n\n' + plural(n, 'tag') + ' in the box right now.' +
          (dots ? '\n---\nThis Stash cannot be patched to reach the box, so the click opens the ' +
            'review dialog instead.' : '');
      btn.title = title;
      // Not while a stage or its flash is in flight: that caption is this button's own
      // feedback, and the button stays as the click left it until the flash is over.
      if (!btn._nptBusy && !(btn._nptFlashUntil > Date.now())) {
        btn.disabled = !n || unsaved;
        if (btn.textContent !== btn._nptLabel) btn.textContent = btn._nptLabel;
      }
    });
  }

  // ── Show in Tag Hierarchy, on a tag's page ────────────────────────────────
  //
  // Before Delete on the tag's navbar (the user, 2026-10-29): the tree opened with the tag selected and in view, under its
  // first parent. Read-only, so Stash's blue; gone where Show in Tag Hierarchy Button on a Tag is off.
  var TREE_BTN_CLASS = 'npt-tree-btn';
  function treeButtonTick() {
    var m = /^\/tags\/(\d+)(?:[/?#]|$)/.exec(window.location.pathname || '');
    var showing = document.querySelector('.' + TREE_BTN_CLASS);
    if (m && !_autoSettings) { autoSettings().then(function () { treeButtonTick(); }, function () {}); return; }
    var row = m && _autoSettings.d2ShowTagHierarchyButton ? C.detailButtonContainer('npt-tree-row') : null;
    if (showing && (!row || showing.parentNode !== row)) { if (showing.parentNode) showing.parentNode.removeChild(showing); showing = null; }
    if (!row) return;
    var btn = showing || el('button', 'btn btn-primary ' + TREE_BTN_CLASS, 'Show in Tag Hierarchy');
    btn._nptTag = m[1];
    if (showing) return;
    btn.type = 'button';
    btn._coopOwner = PLUGIN_ID;   // read by Core's `insertOrdered`, its cross-plugin priority scan
    btn.style = 'align-self:flex-start;';
    btn.title = '# Open **Show Tag Hierarchy** with this tag selected and in view\nUnder its first parent, where it has ' +
      'several.\n---\nRead-only: it changes nothing.';
    btn.addEventListener('click', function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      showInTree(btn._nptTag);
    });
    insertBeforeImportantAction(row, btn);
  }
  function showInTree(id) {
    if (_active instanceof TreeView) {
      if (_active.graph && hasOwn(_active.graph.byId, id)) _active.jumpTo(id, null);
      else { _active.jumpOnLoad = id; _active.load(true); }
      _active.focus();
      return;
    }
    if (_active) { _active.focus(); return; }
    _active = new TreeView(TASK_TREE);
    _active.jumpOnLoad = id;
    _active.build();
  }

  function npTick() {
    settingsTick();
    try { entityButtonsTick(); } catch (e) {
      if (window.console && console.error) console.error('[npt]', e);
    }
    try { treeButtonTick(); } catch (e) {
      if (window.console && console.error) console.error('[npt]', e);
    }
  }

  // The rest of the wiring: a banner in a settings panel is not something that has to
  // land before the user can click it, and a second of delay after a re-render costs
  // nothing. The timer plus the navigation hooks are enough, and they cannot fight a
  // React re-render.
  if (window.addEventListener) {
    window.addEventListener('load', function () { npTick(); });
    window.addEventListener('popstate', function () { setTimeout(npTick, 300); });
  }
  // Twice, because the checkbox is a controlled input: the click hands off to React,
  // which sets its state and re-renders, so a synchronous read still sees the old
  // value. The 0ms tick lands after that in the normal case and makes the notice
  // feel immediate; the 300ms one covers a slow render.
  document.addEventListener('click', function () {
    // Not for each box a Shift-click range clicks (Core's `ranging`): the Shift-click itself has asked for both, and thousands of
    // ticks held the page for a quarter of a minute (the live suite, 2026-12-11, a range over 4,000 boxes).
    if (C && C.ranging && C.ranging()) return;
    setTimeout(npTick, 0);
    setTimeout(npTick, 300);
  }, true);
  // On Core's shared page tick, and on the frame after Stash's page changes: a banner in a settings panel can arrive a second
  // late, and a button in the row the user is already looking at cannot.
  C.pageTick(npTick, { mutations: true });
  npTick();
  // The tag control is captured through a component patch, and `PluginApi` may not be on
  // the page yet at script bottom. Tried again on load, like the sibling's.
  if (!installTagSelectPatch() && window.addEventListener) {
    window.addEventListener('load', function () { installTagSelectPatch(); });
  }

  // ── Task interception ─────────────────────────────────────────────────────
  //
  // Layer 1: capture-phase click. React attaches its handlers to the root
  // container, which is a descendant of document, so a capture listener here runs
  // first and stopPropagation keeps PluginTasks' onPluginTaskClicked - and its
  // misleading "added job to queue" toast - from ever running.
  //
  // The button is only ours if it carries one of our task names AND sits inside a
  // SettingGroup headed with the plugin name; another plugin is free to declare a
  // task with the same name. When the group cannot be identified the click is left
  // alone on purpose: layer 2 still blocks it, keyed on the plugin id the mutation
  // itself carries, which is the authoritative check. That test is Core's `ownTaskName`.
  document.addEventListener('click', function (event) {
    var target = event.target;
    var btn = target && target.closest ? target.closest('button') : null;
    if (!btn) return;
    var taskName = ownTaskName(btn, PLUGIN_NAME, TASKS);
    if (!taskName) return;
    event.preventDefault();
    event.stopPropagation();
    startRun(taskName);
  }, true);

  // Layer 2: backstop for a click layer 1 did not recognize. The mutation is
  // answered from here with a synthesized success (Core's `fakeOk`) rather than being
  // forwarded, so the server never tries to exec a plugin that has nothing to exec.

  var _fetch = window.fetch;
  window.fetch = function (url, opts) {
    // The task backstop stays first: the
    // mutation has to be *answered* rather than forwarded, and a task click is a
    // user action whether or not a write happens to be in flight.
    if (typeof url === 'string' && url.indexOf('/graphql') !== -1 && opts && opts.body) {
      try {
        var parsed = JSON.parse(opts.body);
        var vars = parsed.variables || {};
        if (/\brunPluginTask\b/.test(parsed.query || '') && vars.plugin_id === PLUGIN_ID) {
          startRun(vars.task_name || TASK_RUN);
          return Promise.resolve(fakeOk({ data: { runPluginTask: PLUGIN_ID + '-handled-in-browser' } }));
        }
      } catch (e) {
        // Not JSON, or no variables - nothing to match on; fall through.
      }
    }

    var p = _fetch.apply(this, arguments);
    if (typeof url !== 'string' || url.indexOf('/graphql') === -1 ||
        !opts || !opts.body) {
      return p;
    }

    try {
      var req = JSON.parse(opts.body);
      var q = req.query || '';
      var v = req.variables || {};
      // Our own writes go by on their name, and only they: a tag edit, a settings save or a user's save made while one is
      // in flight is read like any other.
      if (/^\s*mutation NPT_/.test(q)) return p;

      // Any tag mutation invalidates the cached hierarchy. Cheap to test, and
      // without it a parent added in another tab is ignored for up to a minute.
      if (/\btag(s)?(Create|Update|Destroy|Merge)\b/.test(q) || /\bbulkTagUpdate\b/.test(q)) {
        invalidateAutoGraph();
      }

      // Our own settings being saved. Auto-mode caches them for
      // AUTO_SETTINGS_TTL_MS, so without this, turning a mode on and immediately
      // saving an entity would be governed by the old settings for up to ten
      // seconds. Two details: re-read only once the mutation has landed, or the old
      // values come straight back and are cached for another ten seconds; and scope
      // it to our own plugin_id, since the settings page saves each plugin in its
      // own mutation.
      if (/\bconfigurePlugin\b/.test(q) && v.plugin_id === PLUGIN_ID) {
        mutationSucceeded(p).then(function (ok) {
          if (!ok) return;
          invalidateAutoSettings();
          // The hierarchy too: it carries aliases only while an exclusion tag is set (`tagQuery`).
          invalidateAutoGraph();
          _loopState = null;
          settingsTick();
        });
      }
      // That plugin's settings saved: its paths or its filter may have moved, and with them whether these modes loop. A turn
      // later, once its own caches have let go of what they held.
      if (/\bconfigurePlugin\b/.test(q) && v.plugin_id === PTP_ID) {
        mutationSucceeded(p).then(function (ok) { if (ok) setTimeout(loopChanged, 0); });
      }

      // One type at most can match: Stash capitalizes the type inside the bulk name,
      // so no \b-anchored single name is a substring of a bulk one.
      TYPES.forEach(function (type) {
        var bulk = autoRe(type, 'bulk').test(q);
        if (!bulk && !autoRe(type, 'single').test(q)) return;
        // `$input`, or the variables themselves where Stash's page spells the input out of
        // separate variables named like its fields - `SceneMarkerUpdate` does.
        var input = v.input || v;
        var ids = bulk
          ? input.ids
          : (input.id != null ? [input.id] : null);
        if (!ids || !ids.length) return;
        // Whether to stand down for someone else's lease is decided inside
        // autoNormalize, once the settings say an auto-mode is actually on - asking
        // here would announce "standing down" for a plugin that is not running.
        //
        // Registered now, synchronously, on Core's settling registry, so a sibling reading
        // this entity after the save - Scene Variants' offer - waits for the prune or
        // roll-up rather than reading the tags it is about to change. Only where this type's
        // auto-mode is on, or not known yet (the settings are read asynchronously, and the
        // reaction ends at once if it turns out off); released whatever the reaction does -
        // writes, stands down for a lease, finds nothing, fails.
        var reacting = !_autoSettings || modeOf(_autoSettings, type) !== MODE_OFF, leased = leaseLive();
        var dones = reacting ? ids.map(function (id) { return settle(settleKey(type), String(id), PLUGIN_SHORT_NAME); }) : [];
        var release = function () { dones.forEach(function (d) { d(); }); };
        mutationSucceeded(p).then(function (ok) {
          if (!ok) { release(); return; }
          autoReact(type, ids, leased).then(release, release);
        }, release);
      });
    } catch (e) {
      // Not JSON, or no variables - nothing to match on.
    }
    return p;
  };
})();
